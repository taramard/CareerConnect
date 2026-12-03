
// notifications.js (ELSA)
// Notifications and reminders + saving jobs
// Everything the server does with notifications 

// JOB SEEKER: status_update, interview, deadline
// RECRUITER: new_applicant, expiring

const express = require('express');
const { db, getJobById } = require('./db');
const { requireAuth } = require('./auth');

const router = express.Router();

// How many days before a deadline the reminders are sent
const REMINDER_DAYS = 2;

// Validate saved-job IDs before using them in database queries.
function getValidJobId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function montrealDatePlusDays(days = 0) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());

  const year = Number(parts.find(p => p.type === 'year').value);
  const month = Number(parts.find(p => p.type === 'month').value);
  const day = Number(parts.find(p => p.type === 'day').value);

  const date = new Date(Date.UTC(year, month - 1, day + days));

  return date.toISOString().slice(0, 10);
}

// Database  -------------------------------------------------------------------------------------
const queries = {
  insert:      db.prepare('INSERT INTO notifications (user_id, type, message, job_id) VALUES (?, ?, ?, ?)'),
  forUser:     db.prepare(`SELECT id, type, message, job_id AS jobId, is_read AS isRead, created_at AS createdAt
                           FROM notifications WHERE user_id = ? ORDER BY id DESC`),
  markAllRead: db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?'),
  alreadySent: db.prepare('SELECT 1 FROM notifications WHERE user_id = ? AND type = ? AND job_id = ?'),

  // Saved jobs
  // Return saved jobs for the logged-in user, newest saved first.
  savedForUser: db.prepare(`
    SELECT job_id AS jobId
    FROM saved_jobs
    WHERE user_id = ?
    ORDER BY saved_at DESC, job_id DESC
  `),

  isSaved: db.prepare('SELECT 1 FROM saved_jobs WHERE user_id = ? AND job_id = ?'),
  save:    db.prepare('INSERT OR IGNORE INTO saved_jobs (user_id, job_id) VALUES (?, ?)'),
  unsave:  db.prepare('DELETE FROM saved_jobs WHERE user_id = ? AND job_id = ?'),

  // Open jobs whose deadline is between today and 2 days from now
  savedJobsClosingSoon: db.prepare(`
    SELECT j.id, j.title, j.company, j.deadline
    FROM saved_jobs s JOIN jobs j ON j.id = s.job_id
    WHERE s.user_id = ? AND j.status = 'open'
      AND j.deadline = ?
      AND j.id NOT IN (
        SELECT job_id FROM applications WHERE user_id = s.user_id
      )
  `), // already applied, no reminder

  myPostingsClosingSoon: db.prepare(`
    SELECT id, title, deadline FROM jobs
    WHERE recruiter_id = ? AND status = 'open'
      AND deadline BETWEEN ? AND ?
  `)
};

// Sends a notification to one user
function notify(userId, type, message, jobId) {
  queries.insert.run(userId, type, message, jobId ?? null);
}

// Reminders depend on date, so they're created when the user opens their notifications
// Each one is only sent once, no repeats
function createReminders(user) {
  if (user.accountType === 'jobseeker') {
    for (const job of queries.savedJobsClosingSoon.all(
      user.id,
      montrealDatePlusDays(REMINDER_DAYS)
    )) {
      if (!queries.alreadySent.get(user.id, 'deadline', job.id)) {
        notify(user.id, 'deadline', `${job.title} at ${job.company} closes on ${job.deadline}. You saved this job but haven't applied yet.`, job.id);
      }
    }
  }

  if (user.accountType === 'recruiter') {
    for (const job of queries.myPostingsClosingSoon.all(
      user.id,
      montrealDatePlusDays(0),
      montrealDatePlusDays(REMINDER_DAYS)
    )) {
      if (!queries.alreadySent.get(user.id, 'expiring', job.id)) {
        notify(user.id, 'expiring', `Your posting ${job.title} expires on ${job.deadline}.`, job.id);
      }
    }
  }
}

// Notifications -------------------------------------------------------------------------
// Returns all notifications, new and old, for logged in user
// Creates reminders for saved jobs and expiring postings
// Keeps track of unread notifications

// Get from DB
router.get('/notifications', requireAuth, (req, res) => {
  createReminders(req.user);
  const notifications = queries.forUser.all(req.user.id);
  const unread = notifications.filter(n => !n.isRead).length;
  res.json({ notifications, unread });
});

// Mark as read
router.patch('/notifications/read', requireAuth, (req, res) => {
  queries.markAllRead.run(req.user.id);
  res.json({ unread: 0 });
});

// Saved jobs (job seekers) -----------------------------------------------------------------

// Return the logged-in jobseeker's saved jobs, newest saved first.
router.get('/saved-jobs', requireAuth, (req, res) => {
  if (req.user.accountType !== 'jobseeker') {
    return res.status(403).json({
      error: 'Only job seekers can view saved jobs.'
    });
  }

  const savedRows = queries.savedForUser.all(req.user.id);

  const jobs = savedRows
    .map(row => getJobById(row.jobId))
    .filter(Boolean);

  res.json({ count: jobs.length, jobs });
});

// Get for saved jobs (statuses)
router.get('/saved-jobs/:jobId', requireAuth, (req, res) => {
  if (req.user.accountType !== 'jobseeker') {
    return res.status(403).json({ error: 'Only job seekers can view saved job status.' });
  }

  const jobId = getValidJobId(req.params.jobId);
  if (!jobId) return res.status(400).json({ error: 'Invalid job id.' });

  res.json({ saved: Boolean(queries.isSaved.get(req.user.id, jobId)) });
});

// Save a job
router.post('/saved-jobs/:jobId', requireAuth, (req, res) => {
  if (req.user.accountType !== 'jobseeker') {
    return res.status(403).json({ error: 'Only job seekers can save jobs.' });
  }
  const jobId = getValidJobId(req.params.jobId);
  if (!jobId) return res.status(400).json({ error: 'Invalid job id.' });

  const job = getJobById(jobId);
  if (!job) return res.status(404).json({ error: 'Job not found.' });

  queries.save.run(req.user.id, job.id);
  res.json({ saved: true });
});

// Unsave a job
router.delete('/saved-jobs/:jobId', requireAuth, (req, res) => {
  if (req.user.accountType !== 'jobseeker') {
    return res.status(403).json({ error: 'Only job seekers can remove saved jobs.' });
  }

  const jobId = getValidJobId(req.params.jobId);
  if (!jobId) return res.status(400).json({ error: 'Invalid job id.' });

  queries.unsave.run(req.user.id, jobId);
  res.json({ saved: false });
});

module.exports = { router, notify };