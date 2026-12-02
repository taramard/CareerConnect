// invitations.js (Adila, US-25)
// What a JOB SEEKER can do with the interview invitations that recruiters send them
// (the recruiter's side, sending the invitation, is in candidates.js):
//   GET  /api/invitations/mine          -> their invitations: [{ id, jobId, status }]
//   POST /api/invitations/:id/accept    -> they become an applicant with status "Interview"
//   POST /api/invitations/:id/decline   -> the recruiter is told, nothing else changes
// An invitation can be answered only once.
//
// Mounted in server.js as /api/invitations.

const express = require('express');
const fs = require('fs');
const path = require('path');
const { db, getJobById, listResumes, localToday } = require('./db');
const { requireAuth } = require('./auth');
const { notify } = require('./notifications');

const router = express.Router();
const UPLOADS_DIR = path.join(__dirname, 'uploads');

const queries = {
  mine: db.prepare('SELECT id, job_id AS jobId, status FROM invitations WHERE user_id = ? ORDER BY id DESC'),
  byId: db.prepare(`SELECT id, job_id AS jobId, user_id AS userId, recruiter_id AS recruiterId, status
                    FROM invitations WHERE id = ?`),
  setStatus: db.prepare('UPDATE invitations SET status = ? WHERE id = ?'),
  applicationFor: db.prepare('SELECT id, status FROM applications WHERE job_id = ? AND user_id = ?'),
  // Tara (US-20): applied_at is given the local date (the table's default is the UTC date)
  insertApplication: db.prepare(`INSERT INTO applications (job_id, user_id, resume_name, resume_file, status, applied_at)
                                 VALUES (?, ?, ?, ?, 'Interview', ?)`),
  setInterview: db.prepare("UPDATE applications SET status = 'Interview' WHERE id = ?"),
  // same history table as the recruiter's status changes (Tara, US-20)
  addHistory: db.prepare("INSERT INTO application_status_history (application_id, status) VALUES (?, 'Interview')"),
  displayName: db.prepare(`SELECT COALESCE(NULLIF(p.full_name, ''), u.username) AS name
                           FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`)
};

router.use(requireAuth);
router.use((req, res, next) => {
  if (req.user.accountType !== 'jobseeker') {
    return res.status(403).json({ error: 'Only job seekers have interview invitations.' });
  }
  next();
});

// GET /api/invitations/mine
router.get('/mine', (req, res) => {
  res.json({ invitations: queries.mine.all(req.user.id) });
});

// Finds an invitation that belongs to this job seeker and has not been answered yet.
// Sends the error itself and returns null when the answer is no.
function findPendingOr4xx(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid invitation id.' });
    return null;
  }
  const invitation = queries.byId.get(id);
  if (!invitation) {
    res.status(404).json({ error: 'Invitation not found.' });
    return null;
  }
  if (invitation.userId !== req.user.id) {
    res.status(403).json({ error: "You don't have access to this invitation." });
    return null;
  }
  if (invitation.status !== 'pending') {
    res.status(409).json({ error: `You already ${invitation.status} this invitation.` });
    return null;
  }
  return invitation;
}

// Saves the answer and the application together, so nothing is half done
const saveAccepted = db.transaction((invitation, userId, resume, copyName, existing) => {
  if (existing) {
    // they applied on their own after being invited: just move them to Interview
    if (existing.status !== 'Interview') {
      queries.setInterview.run(existing.id);
      queries.addHistory.run(existing.id);
    }
  } else {
    const applicationId = queries.insertApplication.run(invitation.jobId, userId, resume.originalName, copyName, localToday()).lastInsertRowid;
    queries.addHistory.run(applicationId);
  }
  queries.setStatus.run('accepted', invitation.id);
});

// POST /api/invitations/7/accept
router.post('/:id/accept', (req, res) => {
  const invitation = findPendingOr4xx(req, res);
  if (!invitation) return;

  const job = getJobById(invitation.jobId);
  if (!job || job.status === 'closed') {
    return res.status(400).json({ error: 'This job posting is closed.' });
  }

  const existing = queries.applicationFor.get(job.id, req.user.id);
  let resume = null;
  let copyName = null;
  if (!existing) {
    // the recruiter saw their default resume, so that is the one used (same copy rule as applying)
    const resumes = listResumes(req.user.id);
    resume = resumes.find(r => r.isDefault) || resumes[0];
    if (!resume) {
      return res.status(400).json({ error: 'Upload a resume on your profile first, so the recruiter can see it.' });
    }
    const source = path.join(UPLOADS_DIR, resume.storedName);
    if (!fs.existsSync(source)) {
      return res.status(400).json({ error: 'Your resume file could not be found. Please upload it again.' });
    }
    copyName = 'application-' + Date.now() + path.extname(resume.storedName);
    fs.copyFileSync(source, path.join(UPLOADS_DIR, copyName));
  }

  saveAccepted(invitation, req.user.id, resume, copyName, existing);

  const { name } = queries.displayName.get(req.user.id);
  notify(invitation.recruiterId, 'new_applicant',
    `${name} accepted your invitation to interview for ${job.title}. They are now in your applicants with status Interview.`, job.id);

  res.json({ invitation: { id: invitation.id, jobId: job.id, status: 'accepted' } });
});

// POST /api/invitations/7/decline
router.post('/:id/decline', (req, res) => {
  const invitation = findPendingOr4xx(req, res);
  if (!invitation) return;

  const job = getJobById(invitation.jobId);
  queries.setStatus.run('declined', invitation.id);

  const { name } = queries.displayName.get(req.user.id);
  notify(invitation.recruiterId, 'status_update',
    `${name} declined your invitation to interview for ${job.title}.`, job.id);

  res.json({ invitation: { id: invitation.id, jobId: job.id, status: 'declined' } });
});

module.exports = router;
