// Application analytics for job seekers: application history, a breakdown of
// application statuses, and job-search activity over time.

// Route (mounted at /api/dashboard in server.js):
//   GET /api/dashboard/summary?email=a@b.com

// Reads the "applications" table (see schema.sql), joined with jobs and resumes.

const express = require('express');
const { db, getUserByEmail } = require('./db'); // SQLite database

const router = express.Router();

// The statuses a recruiter can set, in the order they are shown.
const STATUSES = ['Applied', 'Under Review', 'Interview', 'Offered', 'Rejected'];
const WEEKS_SHOWN = 8;
const DAY_MS = 24 * 60 * 60 * 1000;

// Prepared on the first request (not at startup) so the rest of the site still
// runs even if the applications table has not been created yet.
let historyQuery = null;
function getHistoryQuery() {
  if (!historyQuery) {
    historyQuery = db.prepare(`
      SELECT a.id, a.job_id, a.status, a.applied_at,
             j.title, j.company, j.location,
             r.original_name AS resume_name
      FROM applications a
      LEFT JOIN jobs j    ON j.id = a.job_id
      LEFT JOIN resumes r ON r.id = a.resume_id
      WHERE a.user_id = ?
      ORDER BY a.applied_at DESC, a.id DESC`);
  }
  return historyQuery;
}

// Monday 00:00 (server's local time) of the week that contains "date".
function startOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday = 0
  return d;
}

// Turns the database rows into everything the dashboard shows.
// "now" can be passed in so the function is easy to test.
function buildStats(rows, now = new Date()) {
  const applications = rows.map(row => ({
    id: row.id,
    jobId: row.job_id,
    jobAvailable: Boolean(row.title),
    jobTitle: row.title || 'Job no longer available',
    company: row.company || '',
    location: row.location || '',
    status: row.status,
    appliedAt: row.applied_at,
    resumeName: row.resume_name || null
  }));

  const total = applications.length;
  const times = applications.map(a => new Date(a.appliedAt).getTime());

  // Status breakdown. Any status we don't know about is counted as "Other"
  // so nothing silently disappears.
  const counts = new Map(STATUSES.map(status => [status, 0]));
  let other = 0;
  applications.forEach(a => {
    if (counts.has(a.status)) counts.set(a.status, counts.get(a.status) + 1);
    else other++;
  });
  const percent = count => (total ? Math.round((count / total) * 100) : 0);
  const statuses = STATUSES.map(status => ({
    status, count: counts.get(status), percent: percent(counts.get(status))
  }));
  if (other > 0) statuses.push({ status: 'Other', count: other, percent: percent(other) });

  // Activity: applications per week for the last WEEKS_SHOWN weeks (Monday to Sunday).
  const thisWeekStart = startOfWeek(now);
  const weekly = [];
  for (let i = WEEKS_SHOWN - 1; i >= 0; i--) {
    const start = new Date(thisWeekStart);
    start.setDate(start.getDate() - 7 * i);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    weekly.push({
      start: start.toISOString(),
      label: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      count: times.filter(t => t >= start.getTime() && t < end.getTime()).length
    });
  }

  // Headline numbers
  const responded = applications.filter(a => a.status !== 'Applied').length;
  const weeksActive = total
    ? Math.max(1, Math.ceil((now.getTime() - Math.min(...times)) / (7 * DAY_MS)))
    : 1;

  return {
    totals: {
      total,
      thisWeek: times.filter(t => t >= thisWeekStart.getTime()).length,
      last30Days: times.filter(t => t >= now.getTime() - 30 * DAY_MS).length,
      avgPerWeek: total ? Math.round((total / weeksActive) * 10) / 10 : 0,
      // Share of applications that have moved past "Applied" (null if there are none)
      responseRate: total ? Math.round((responded / total) * 100) : null
    },
    statuses,
    weekly,
    applications
  };
}

// GET /api/dashboard/summary?email=a@b.com
router.get('/summary', (req, res) => {
  const email = String(req.query.email || '');
  if (!email) {
    return res.status(400).json({ error: 'Email is required.' });
  }

  const user = getUserByEmail(email);
  if (!user) {
    return res.status(404).json({ error: 'User not found. Please log in again.' });
  }
  if (user.account_type !== 'jobseeker') {
    return res.status(403).json({ error: 'The application dashboard is only for job seeker accounts.' });
  }

  try {
    res.json(buildStats(getHistoryQuery().all(user.id)));
  } catch (error) {
    console.error('Dashboard error:', error.message);
    res.status(500).json({ error: 'Could not load your dashboard. Is the applications table set up?' });
  }
});

module.exports = router;
module.exports.buildStats = buildStats; // exported for testing