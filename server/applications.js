// applications.js (ELSA)
// Job application and submission tracking

const express = require('express');
const fs = require('fs');
const path = require('path');
const { db, getJobById, getResume } = require('./db');
const { requireAuth } = require('./auth');
const { notify } = require('./notifications'); // (NEW) notifications

const router = express.Router();
const UPLOADS_DIR = path.join(__dirname, 'uploads');

// Application statuses (5 possible values that recruiter can change)
const STATUSES = ['Applied', 'Under Review', 'Interview', 'Offered', 'Rejected'];

// Tara (US-12): today's date (Year-Month-Day) in the server's own time zone.
// toISOString() gives the UTC date, which in Montreal is already tomorrow after 7 or 8 pm,
// so a job due "today" was blocked a few hours early.
function localToday() {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// SQL call to get application info from DB
const SELECT_APPLICATION = `
  SELECT a.id, a.status, a.applied_at AS appliedAt, a.resume_name AS resumeName, a.resume_file AS resumeFile,
         a.user_id AS userId, u.username AS applicantName, u.email AS applicantEmail,
         j.id AS jobId, j.title AS jobTitle, j.company, j.location, j.status AS jobStatus,
         j.recruiter_id AS recruiterId
  FROM applications a
  JOIN jobs j  ON j.id = a.job_id
  JOIN users u ON u.id = a.user_id`;

// SQL queries for applications
const queries = {
  insert:       db.prepare('INSERT INTO applications (job_id, user_id, resume_name, resume_file) VALUES (?, ?, ?, ?)'),
  byId:         db.prepare(`${SELECT_APPLICATION} WHERE a.id = ?`),
  byJobAndUser: db.prepare(`${SELECT_APPLICATION} WHERE a.job_id = ? AND a.user_id = ?`),
  // Tara (US-20): newest submission first (applied_at is YYYY-MM-DD, id breaks ties on the same day)
  forUser:      db.prepare(`${SELECT_APPLICATION} WHERE a.user_id = ? ORDER BY a.applied_at DESC, a.id DESC`),
  forJob:       db.prepare(`${SELECT_APPLICATION} WHERE a.job_id = ? ORDER BY a.id`),
  setStatus:    db.prepare('UPDATE applications SET status = ? WHERE id = ?'),
  // Tara (US-20): status history (one row per status change)
  addHistory:   db.prepare('INSERT INTO application_status_history (application_id, status) VALUES (?, ?)'),
  historyFor:   db.prepare(`SELECT status, changed_at AS changedAt FROM application_status_history
                            WHERE application_id = ? ORDER BY changed_at, id`)
};

// Tara (US-20): updates the status and records the change in the history, together
const changeStatus = db.transaction((applicationId, status) => {
  queries.setStatus.run(status, applicationId);
  queries.addHistory.run(applicationId, status);
});

// Authentication to make sure user is Logged in
router.use(requireAuth);

// Applying to the job (job seeker) --------------------------------------------------------
router.post('/', (req, res) => {
  if (req.user.accountType !== 'jobseeker') {
    return res.status(403).json({ error: 'Only job seekers can apply to jobs.' });
  }

  // Make sure the job exists and is available
  const job = getJobById(Number(req.body.jobId));
  if (!job) return res.status(404).json({ error: 'Job not found.' });
  if (job.status === 'closed') return res.status(400).json({ error: 'This job is closed' });

  // Elsa (NEW)- Make sure the deadline hasn't passed
  if (job.deadline && job.deadline < localToday()) {
    return res.status(400).json({ error: 'The deadline for this job has passed.' });
  }
  
  // Make sure user hasn't applied already
  if (queries.byJobAndUser.get(job.id, req.user.id)) {
    return res.status(409).json({ error: 'You have already applied to this job.' });
  }

  // The resume has to be one of the users uploaded resumes
  const resume = getResume(req.user.id, Number(req.body.resumeId));
  if (!resume) return res.status(404).json({ error: 'Resume not found' });

  // Tara (US-12): the resume's file must still be in the uploads folder, otherwise copying it
  // crashed the server (500) and the page wrongly said it could not reach the server
  const resumePath = path.join(UPLOADS_DIR, resume.storedName);
  if (!fs.existsSync(resumePath)) {
    return res.status(404).json({ error: 'The file for this resume is missing. Please upload it again on your profile.' });
  }

  // Copy the resume file (given new name; the random part keeps two copies made in the same millisecond apart)
  const copyName = `application-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${path.extname(resume.storedName)}`;
  fs.copyFileSync(resumePath, path.join(UPLOADS_DIR, copyName));

  // INSERTS APPLICATION INTO DB
  const id = queries.insert.run(job.id, req.user.id, resume.originalName, copyName).lastInsertRowid;
  // New applicant notification for recruiter
  if(job.recruiterId){
    const applicant = queries.byId.get(id);
    notify(job.recruiterId, 'new_applicant', `${applicant.applicantName} applied to ${job.title}.`, job.id);
  }
  
  res.status(201).json({
    message: `Application submitted! ${job.company} will receive your name, email and resume.`,
    application: queries.byId.get(id)
  });
});

// Lists all applications (job seeker) ---------------------------------------------------------
router.get('/mine', (req, res) => {
  res.json({ applications: queries.forUser.all(req.user.id) });
});

// Applicants for a job posting (recruiter) ----------------------------------------------
router.get('/job/:jobId', (req, res) => {
  const job = getJobById(Number(req.params.jobId));
  if (!job) return res.status(404).json({ error: 'Job not found.' });
  if (job.recruiterId !== req.user.id) {
    return res.status(403).json({ error: "You don't have access to this job posting." });
  }
  // Tara (US-18): optional filters ?status=Interview&from=2026-11-01&to=2026-11-30
  const { status, from, to } = req.query;
  const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/; // same YYYY-MM-DD format as applied_at
  // Tara (US-18): the date must also exist ("2026-02-31" or "2026-13-45" have the right
  // format but are not real dates). A real date reads back the same once turned into a Date.
  const isRealDate = text => {
    if (!DATE_FORMAT.test(text)) return false;
    const date = new Date(`${text}T00:00:00Z`);
    return !isNaN(date) && date.toISOString().slice(0, 10) === text;
  };

  if (status && !STATUSES.includes(status)) {
    return res.status(400).json({ error: 'Status must be one of: ' + STATUSES.join(', ') });
  }
  if ((from && !isRealDate(from)) || (to && !isRealDate(to))) {
    return res.status(400).json({ error: 'Dates must be real dates in YYYY-MM-DD format.' });
  }
  if (from && to && from > to) {
    return res.status(400).json({ error: 'The "from" date must be before the "to" date.' });
  }

  // All applications of this job
  const all = queries.forJob.all(job.id);
  // Adila (US-11): how many applicants in total and per status, for the counters.
  // They count ALL applicants, so they stay the same when the list is filtered.
  const counts = { total: all.length };
  STATUSES.forEach(s => { counts[s] = 0; });
  all.forEach(app => { counts[app.status] += 1; });

  // Tara (US-18): keep only the applications that match the filters
  // (appliedAt is YYYY-MM-DD, so comparing the text compares the dates; both ends are included)
  const applications = all.filter(app =>
    (!status || app.status === status) &&
    (!from || app.appliedAt >= from) &&
    (!to || app.appliedAt <= to));

  res.json({ applications, statuses: STATUSES, counts });
});

// Change the status of an application (recruiter) ---------------------------------------------
router.patch('/:id', (req, res) => {
  const application = queries.byId.get(Number(req.params.id));
  if (!application) return res.status(404).json({ error: 'Application not found.' });
  if (application.recruiterId !== req.user.id) {
    return res.status(403).json({ error: "You don't have access to this application." });
  }
  if (!STATUSES.includes(req.body.status)) {
    return res.status(400).json({ error: 'Status must be one of: ' + STATUSES.join(', ') });
  }
  // Updates the status in the DB (Tara, US-20: and saves it in the history if it changed)
  if (req.body.status !== application.status) {
    changeStatus(application.id, req.body.status);
  }

  // (NEW) NOTIFICATION to job seeker if status changed
  if (req.body.status !== application.status) {
    if (req.body.status === 'Interview') {
      notify(application.userId, 'interview',
        `${application.company} wants to interview you for ${application.jobTitle}.`, application.jobId);
    } else {
      notify(application.userId, 'status_update',
        `Your application for ${application.jobTitle} at ${application.company} is now: ${req.body.status}.`, application.jobId);
    }
  }
  
  res.json({ application: queries.byId.get(application.id) });
});

// Status history of one application (job seeker who applied) -------------------------
// Tara (US-20): returns every step, oldest first, starting with the day they applied:
//   { history: [{ status: 'Applied', changedAt: '2026-11-02' }, { status: 'Interview', changedAt: '2026-11-05T14:03:00.000Z' }] }
router.get('/:id/history', (req, res) => {
  const application = queries.byId.get(Number(req.params.id));
  if (!application) return res.status(404).json({ error: 'Application not found.' });
  if (application.userId !== req.user.id) {
    return res.status(403).json({ error: "You don't have access to this application." });
  }

  const history = [{ status: 'Applied', changedAt: application.appliedAt }, ...queries.historyFor.all(application.id)];

  // Applications changed before the history existed: show the current status without a date
  const last = history[history.length - 1];
  if (last.status !== application.status) {
    history.push({ status: application.status, changedAt: null });
  }

  res.json({ history });
});

// Downloading the resume file (both) ------------------------------------)
router.get('/:id/resume', (req, res) => {
  const application = queries.byId.get(Number(req.params.id));
  if (!application) return res.status(404).json({ error: 'Application not found.' });
  if (application.userId !== req.user.id && application.recruiterId !== req.user.id) {
    return res.status(403).json({ error: "You don't have access to this resume." });
  }
  // Tara (US-13): if the file is gone from the uploads folder, send a clear message.
  // res.download used to answer with an error page that showed the server's folder path.
  const filePath = path.join(UPLOADS_DIR, application.resumeFile);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'The resume file for this application is missing.' });
  }
  // Download with original name
  const ext = path.extname(application.resumeFile);
  const downloadName = application.resumeName.endsWith(ext) ? application.resumeName : application.resumeName + ext;
  res.download(filePath, downloadName);
});

module.exports = router;