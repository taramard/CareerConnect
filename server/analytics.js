// Application analytics for job seekers: application history, a breakdown of
// application statuses, and job-search activity over time.

// Route (mounted at /api/dashboard in server.js):
//   GET /api/dashboard/summary   (needs the login token)

// Reads the "applications" table (see schema.sql), joined with jobs.

const express = require('express');
const { db } = require('./db'); // SQLite database
const { requireAuth } = require('./auth');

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
             a.resume_name -- Tara (US-19): applications keep the resume name themselves (there is no resume_id)
      FROM applications a
      LEFT JOIN jobs j ON j.id = a.job_id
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

// Tara (US-19): applied_at is "YYYY-MM-DD". new Date("2026-11-09") reads it as
// midnight UTC, which is still Sunday in Montreal, so Monday applications were
// counted in the week before. This reads it as midnight local time instead.
function toLocalTime(value) {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) return new Date(dateOnly[1], dateOnly[2] - 1, dateOnly[3]).getTime();
  return new Date(value).getTime();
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
  const times = applications.map(a => toLocalTime(a.appliedAt));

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

  // Tara (US-19): "last 30 days" is today plus the 29 days before it, counted in calendar
  // days from local midnight. Counting back 30 x 24 hours from now made the oldest day
  // drop in and out during the day, and a whole day early after a clock change.
  const last30Start = new Date(now);
  last30Start.setHours(0, 0, 0, 0);
  last30Start.setDate(last30Start.getDate() - 29);

  // Headline numbers
  const responded = applications.filter(a => a.status !== 'Applied').length;
  const weeksActive = total
    ? Math.max(1, Math.ceil((now.getTime() - Math.min(...times)) / (7 * DAY_MS)))
    : 1;

  return {
    totals: {
      total,
      thisWeek: times.filter(t => t >= thisWeekStart.getTime()).length,
      last30Days: times.filter(t => t >= last30Start.getTime()).length,
      avgPerWeek: total ? Math.round((total / weeksActive) * 10) / 10 : 0,
      // Share of applications that have moved past "Applied" (null if there are none)
      responseRate: total ? Math.round((responded / total) * 100) : null
    },
    statuses,
    weekly,
    applications
  };
}

// GET /api/dashboard/summary  (Authorization: Bearer <token>)
// Tara (US-19): the user comes from the login token, not from the address, so a job
// seeker can only ever see their own applications.
router.get('/summary', requireAuth, (req, res) => {
  if (req.user.accountType !== 'jobseeker') {
    return res.status(403).json({ error: 'The application dashboard is only for job seeker accounts.' });
  }

  try {
    res.json(buildStats(getHistoryQuery().all(req.user.id)));
  } catch (error) {
    console.error('Dashboard error:', error.message);
    res.status(500).json({ error: 'Could not load your dashboard. Is the applications table set up?' });
  }
});

module.exports = router;
module.exports.buildStats = buildStats; // exported for testing