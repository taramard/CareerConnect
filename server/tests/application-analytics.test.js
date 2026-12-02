// application-analytics.test.js (Tara, US-19)
// Unit tests for US-19: the job seeker dashboard shows how many applications
// are in each status and how many were sent each week, only for the
// logged-in job seeker.
//   GET /api/dashboard/summary   (server/analytics.js)
//   buildStats(rows, now)        (the counting, tested directly with a fixed date)
//
// HOW TO RUN: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const { db, createUser, getUserByEmail, createJob } = require('../db');
const { signToken } = require('../auth');
const analyticsRouter = require('../analytics');
const { buildStats } = require('../analytics');

const app = express();
app.use(express.json());
app.use('/api/dashboard', analyticsRouter);
app.use('/api/applications', require('../applications')); // to change a status like a recruiter
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
test.after(() => server.close());

function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, token: signToken(user) };
}

function api(path, { method = 'GET', token, body } = {}) {
  return fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
}

async function summary(token) {
  const res = await api('/dashboard/summary', { token });
  return { status: res.status, ...(await res.json()) };
}

// statuses list -> { Applied: 2, Interview: 1, ... }
function countsOf(statuses) {
  return Object.fromEntries(statuses.map(s => [s.status, s.count]));
}

// ===== TEST DATA (for the API tests) ======================================

const recruiter = makeUser('recruiter', 'recruiter');
const sam = makeUser('sam', 'jobseeker');
const other = makeUser('other', 'jobseeker');
const newbie = makeUser('newbie', 'jobseeker'); // never applied anywhere

// Today's date in local time as YYYY-MM-DD (SQLite's date('now') is UTC, which
// is already tomorrow on a late Sunday evening and would make the tests flaky)
const now = new Date();
const TODAY = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

const insertApplication = db.prepare(
  'INSERT INTO applications (job_id, user_id, resume_name, resume_file, status, applied_at) VALUES (?, ?, ?, ?, ?, ?)');
function apply(seeker, status) {
  const job = createJob({
    recruiterId: recruiter.id, title: 'Job', company: 'Acme', location: 'Montreal',
    type: 'Full-time', category: 'Technology', description: 'A job.'
  });
  return insertApplication.run(job.id, seeker.id, 'cv.pdf', 'cv-copy.pdf', status, TODAY).lastInsertRowid;
}

// sam: 2 Applied, 1 Interview, 1 Rejected. other: 3 Offered (must never show up for sam).
const samApps = ['Applied', 'Applied', 'Interview', 'Rejected'].map(status => apply(sam, status));
['Offered', 'Offered', 'Offered'].forEach(status => apply(other, status));

// ===== TEST DATA (for buildStats) =========================================

// "Today" for the buildStats tests: Friday Nov 13 2026, noon (server's local time).
// This week starts Monday Nov 9, and the 8 weeks shown start Monday Sep 21.
const NOW = new Date(2026, 10, 13, 12, 0, 0);

let nextId = 1;
function row(status, appliedAt) {
  return { id: nextId++, job_id: 1, status, applied_at: appliedAt, title: 'Job', company: 'Acme', location: 'Montreal', resume_name: 'cv.pdf' };
}

// ===== AT-19.1 number of applications per status ==========================

test('AT-19.1 the dashboard shows the number of applications per status', async () => {
  const data = await summary(sam.token);
  assert.strictEqual(data.status, 200);
  assert.deepStrictEqual(countsOf(data.statuses), {
    Applied: 2, 'Under Review': 0, Interview: 1, Offered: 0, Rejected: 1
  });
});

test('AT-19.1 every status is listed in the same order, even with a count of 0', () => {
  const stats = buildStats([row('Interview', '2026-11-10')], NOW);
  assert.deepStrictEqual(stats.statuses.map(s => s.status),
    ['Applied', 'Under Review', 'Interview', 'Offered', 'Rejected']);
});

test('AT-19.1 each status has its percent of all applications (rounded)', () => {
  const stats = buildStats([
    row('Applied', '2026-11-10'), row('Interview', '2026-11-10'), row('Rejected', '2026-11-10')
  ], NOW);
  const percents = Object.fromEntries(stats.statuses.map(s => [s.status, s.percent]));
  assert.deepStrictEqual(percents, { Applied: 33, 'Under Review': 0, Interview: 33, Offered: 0, Rejected: 33 });
});

test('AT-19.1 an unknown status is counted as "Other" instead of disappearing', () => {
  const stats = buildStats([row('Applied', '2026-11-10'), row('Withdrawn', '2026-11-10')], NOW);
  const otherRow = stats.statuses.find(s => s.status === 'Other');
  assert.deepStrictEqual(otherRow, { status: 'Other', count: 1, percent: 50 });
});

test('AT-19.1 the counts change when a recruiter changes a status', async () => {
  const res = await api(`/applications/${samApps[0]}`, {
    method: 'PATCH', token: recruiter.token, body: { status: 'Offered' }
  });
  assert.strictEqual(res.status, 200);
  const counts = countsOf((await summary(sam.token)).statuses);
  assert.strictEqual(counts.Applied, 1);
  assert.strictEqual(counts.Offered, 1);
});

test('AT-19.1 response rate is the share of applications that moved past "Applied"', () => {
  const stats = buildStats([
    row('Applied', '2026-11-10'), row('Applied', '2026-11-10'),
    row('Interview', '2026-11-10'), row('Rejected', '2026-11-10')
  ], NOW);
  assert.strictEqual(stats.totals.responseRate, 50);
});

// ===== AT-19.2 applications submitted per week ============================

test('AT-19.2 there are 8 weeks, oldest first, each starting on a Monday', () => {
  const { weekly } = buildStats([row('Applied', '2026-11-10')], NOW);
  assert.strictEqual(weekly.length, 8);
  assert.deepStrictEqual(weekly.map(w => w.label),
    ['Sep 21', 'Sep 28', 'Oct 5', 'Oct 12', 'Oct 19', 'Oct 26', 'Nov 2', 'Nov 9']);
  weekly.forEach(w => {
    const start = new Date(w.start);
    assert.strictEqual(start.getDay(), 1, `${w.label} is a Monday`);
    assert.strictEqual(start.getHours(), 0, `${w.label} starts at midnight`);
  });
});

test('AT-19.2 each application is counted in the week it was submitted', () => {
  const { weekly } = buildStats([
    row('Applied', '2026-11-13'), row('Applied', '2026-11-10'), // this week (Nov 9)
    row('Applied', '2026-11-03'),                               // week of Nov 2
    row('Applied', '2026-09-22')                                // first week shown (Sep 21)
  ], NOW);
  assert.deepStrictEqual(weekly.map(w => w.count), [1, 0, 0, 0, 0, 0, 1, 2]);
});

test('AT-19.6 Monday counts in its own week and Sunday in the week before', () => {
  // Regression: "2026-11-09" used to be read as UTC midnight, which is still
  // Sunday in Montreal, so Monday applications landed in the previous week.
  const { weekly, totals } = buildStats([row('Applied', '2026-11-09'), row('Applied', '2026-11-08')], NOW);
  assert.strictEqual(weekly[7].count, 1, 'Monday Nov 9 -> week of Nov 9');
  assert.strictEqual(weekly[6].count, 1, 'Sunday Nov 8 -> week of Nov 2');
  assert.strictEqual(totals.thisWeek, 1);
});

test('AT-19.2 applications older than 8 weeks are not in the chart but still in the total', () => {
  const { weekly, totals } = buildStats([row('Applied', '2026-09-20'), row('Applied', '2026-11-10')], NOW);
  assert.strictEqual(weekly.reduce((sum, w) => sum + w.count, 0), 1);
  assert.strictEqual(totals.total, 2);
});

test('AT-19.2 "last 30 days" and "average per week" use the submission dates', () => {
  const stats = buildStats([
    row('Applied', '2026-11-10'),
    row('Applied', '2026-10-15'), // 29 days before today -> inside the last 30 days
    row('Applied', '2026-10-13')  // 31 days before today -> outside
  ], NOW);
  assert.strictEqual(stats.totals.last30Days, 2);
  // first application 31.5 days ago -> 5 weeks active -> 3 / 5 = 0.6 per week
  assert.strictEqual(stats.totals.avgPerWeek, 0.6);
});

// Runs fn with the server's clock in another time zone, then puts it back.
// The clock-change bugs only happen where the clocks change (Montreal), not in UTC (used by CI).
function inTimeZone(timeZone, fn) {
  const before = process.env.TZ;
  process.env.TZ = timeZone;
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

test('AT-19.2 "last 30 days" is today plus the 29 days before, at any time of day', () => {
  // Today is Nov 13, so the oldest day counted is Oct 15 (29 days before), and Oct 14 is not.
  for (const hour of [0, 12, 23]) {
    const atTime = new Date(2026, 10, 13, hour, 30);
    const { totals } = buildStats([row('Applied', '2026-10-15'), row('Applied', '2026-10-14')], atTime);
    assert.strictEqual(totals.last30Days, 1, `at ${hour}:30`);
  }
});

test('AT-19.2 "last 30 days" does not lose a day after a clock change (Montreal time)', () => {
  inTimeZone('America/Toronto', () => {
    // Clocks went back on Sunday Nov 1 2026. Late on Nov 30, Nov 1 is 29 days before: counted.
    const fall = buildStats([row('Applied', '2026-11-01'), row('Applied', '2026-10-31')], new Date(2026, 10, 30, 23, 30));
    assert.strictEqual(fall.totals.last30Days, 1, 'Nov 1 counted, Oct 31 not');
    // Clocks went forward on Sunday Mar 8 2026. Late on Apr 6, Mar 8 is 29 days before: counted.
    const spring = buildStats([row('Applied', '2026-03-08'), row('Applied', '2026-03-07')], new Date(2026, 3, 6, 23, 30));
    assert.strictEqual(spring.totals.last30Days, 1, 'Mar 8 counted, Mar 7 not');
  });
});

test('AT-19.2 the "This week" number matches this week\'s column in the chart', () => {
  const { weekly, totals } = buildStats([
    row('Applied', '2026-11-09'), row('Interview', '2026-11-11'), row('Applied', '2026-11-13'),
    row('Applied', '2026-11-08') // Sunday of last week
  ], NOW);
  assert.strictEqual(totals.thisWeek, 3);
  assert.strictEqual(weekly[7].count, totals.thisWeek);
});

test('AT-19.6 a Monday right after a clock change still counts in its own week (Montreal time)', () => {
  inTimeZone('America/Toronto', () => {
    // Fall: clocks went back on Sunday Nov 1 2026
    const fall = buildStats([row('Applied', '2026-11-02'), row('Applied', '2026-11-01')], new Date(2026, 10, 4, 12));
    assert.strictEqual(fall.weekly[7].label, 'Nov 2');
    assert.strictEqual(fall.weekly[7].count, 1, 'Monday Nov 2 -> week of Nov 2');
    assert.strictEqual(fall.weekly[6].count, 1, 'Sunday Nov 1 -> week of Oct 26');
    // Spring: clocks went forward on Sunday Mar 8 2026
    const spring = buildStats([row('Applied', '2026-03-09'), row('Applied', '2026-03-08')], new Date(2026, 2, 11, 12));
    assert.strictEqual(spring.weekly[7].label, 'Mar 9');
    assert.strictEqual(spring.weekly[7].count, 1, 'Monday Mar 9 -> week of Mar 9');
    assert.strictEqual(spring.weekly[6].count, 1, 'Sunday Mar 8 -> week of Mar 2');
    // Every week shown still starts on a Monday at midnight
    for (const w of [...fall.weekly, ...spring.weekly]) {
      const start = new Date(w.start);
      assert.strictEqual(start.getDay(), 1, w.label);
      assert.strictEqual(start.getHours(), 0, w.label);
    }
  });
});

test('AT-19.2 applications sent today show up in this week\'s column of the API', async () => {
  const data = await summary(sam.token);
  assert.strictEqual(data.weekly.length, 8);
  assert.strictEqual(data.weekly[7].count, 4);
  assert.strictEqual(data.totals.thisWeek, 4);
});

// ===== AT-19.3 only the logged-in job seeker's own applications ==========

test('AT-19.3 metrics only include the logged-in job seeker\'s applications', async () => {
  const samData = await summary(sam.token);
  const otherData = await summary(other.token);
  assert.strictEqual(samData.totals.total, 4);
  assert.strictEqual(otherData.totals.total, 3);
  assert.strictEqual(countsOf(otherData.statuses).Offered, 3);
  assert.ok(samData.applications.every(a => samApps.includes(a.id)));
});

test('AT-19.3 an email in the address is ignored: the login token decides', async () => {
  const res = await api('/dashboard/summary?email=other@test.com', { token: sam.token });
  assert.strictEqual((await res.json()).totals.total, 4);
});

test('AT-19.3 logged out is refused (401)', async () => {
  assert.strictEqual((await summary()).status, 401);
});

test('AT-19.3 a fake token is refused (401)', async () => {
  assert.strictEqual((await summary('not-a-real-token')).status, 401);
});

test('AT-19.5 a recruiter account cannot open the job seeker dashboard (403)', async () => {
  assert.strictEqual((await summary(recruiter.token)).status, 403);
});

// ===== AT-19.4 empty state =================================================

test('AT-19.4 a job seeker with no applications gets total 0 (the page shows the empty message)', async () => {
  const data = await summary(newbie.token);
  assert.strictEqual(data.status, 200);
  assert.strictEqual(data.totals.total, 0);
  assert.deepStrictEqual(data.applications, []);
});

test('AT-19.4 with no applications every number is 0 and response rate is empty', () => {
  const stats = buildStats([], NOW);
  assert.deepStrictEqual(stats.totals, { total: 0, thisWeek: 0, last30Days: 0, avgPerWeek: 0, responseRate: null });
  assert.ok(stats.statuses.every(s => s.count === 0 && s.percent === 0));
  assert.ok(stats.weekly.every(w => w.count === 0));
  assert.strictEqual(stats.weekly.length, 8);
});
