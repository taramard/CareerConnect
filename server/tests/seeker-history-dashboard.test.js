// seeker-history-dashboard.test.js (Tara, US-19 + US-20)
// Unit tests for the job seeker's application history and dashboard:
//   GET /api/applications/mine          (sorted newest first)
//   GET /api/applications/:id/history   (status changes with dates)
//   GET /api/dashboard/summary          (only the logged-in seeker's applications)
//
// HOW TO RUN: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const { db, createUser, getUserByEmail, createJob } = require('../db');
const { signToken } = require('../auth');

const app = express();
app.use(express.json());
app.use('/api/applications', require('../applications'));
app.use('/api/dashboard', require('../analytics'));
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

function makeJob(title) {
  return createJob({
    recruiterId: recruiter.id, title, company: 'Acme', location: 'Montreal',
    type: 'Full-time', category: 'Technology', description: 'A job.'
  });
}

const insertApplication = db.prepare(
  'INSERT INTO applications (job_id, user_id, resume_name, resume_file, status, applied_at) VALUES (?, ?, ?, ?, ?, ?)');
function apply(job, seeker, appliedAt, status = 'Applied') {
  return insertApplication.run(job.id, seeker.id, 'cv.pdf', 'cv-copy.pdf', status, appliedAt).lastInsertRowid;
}

// ===== TEST DATA ========================================================

const recruiter = makeUser('recruiter', 'recruiter');
const sam = makeUser('sam', 'jobseeker');
const other = makeUser('other', 'jobseeker');
const newbie = makeUser('newbie', 'jobseeker'); // never applied

const jobA = makeJob('Job A');
const jobB = makeJob('Job B');
const jobC = makeJob('Job C');

// Inserted out of order on purpose, to check the sorting
const oldApp = apply(jobA, sam, '2026-10-01');
const newApp = apply(jobB, sam, '2026-11-10');
const midApp = apply(jobC, sam, '2026-10-20', 'Interview'); // changed before history existed
apply(jobA, other, '2026-11-11', 'Rejected');

// ===== HISTORY LIST =====================================================

test('history list is sorted by submission date, newest first', async () => {
  const res = await api('/applications/mine', { token: sam.token });
  assert.strictEqual(res.status, 200);
  const { applications } = await res.json();
  assert.deepStrictEqual(applications.map(a => a.id), [newApp, midApp, oldApp]);
  // each one has what the list shows
  const first = applications[0];
  assert.strictEqual(first.jobTitle, 'Job B');
  assert.strictEqual(first.company, 'Acme');
  assert.strictEqual(first.appliedAt, '2026-11-10');
  assert.strictEqual(first.status, 'Applied');
});

test('a seeker with no applications gets an empty list', async () => {
  const res = await api('/applications/mine', { token: newbie.token });
  assert.deepStrictEqual((await res.json()).applications, []);
});

// ===== STATUS HISTORY ===================================================

test('status history starts with the day they applied', async () => {
  const res = await api(`/applications/${oldApp}/history`, { token: sam.token });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual((await res.json()).history, [{ status: 'Applied', changedAt: '2026-10-01' }]);
});

test('each status change by the recruiter is added with its date', async () => {
  for (const status of ['Under Review', 'Interview', 'Interview']) { // same status twice = no new step
    const res = await api(`/applications/${oldApp}`, { method: 'PATCH', token: recruiter.token, body: { status } });
    assert.strictEqual(res.status, 200);
  }
  const { history } = await (await api(`/applications/${oldApp}/history`, { token: sam.token })).json();
  assert.deepStrictEqual(history.map(h => h.status), ['Applied', 'Under Review', 'Interview']);
  assert.ok(!Number.isNaN(Date.parse(history[1].changedAt)), 'change has a real date');
});

test('a status set before history existed is shown without a date', async () => {
  const { history } = await (await api(`/applications/${midApp}/history`, { token: sam.token })).json();
  assert.deepStrictEqual(history, [
    { status: 'Applied', changedAt: '2026-10-20' },
    { status: 'Interview', changedAt: null }
  ]);
});

test('another user cannot see the status history', async () => {
  const res = await api(`/applications/${oldApp}/history`, { token: other.token });
  assert.strictEqual(res.status, 403);
});

test('status history needs a login', async () => {
  const res = await api(`/applications/${oldApp}/history`);
  assert.strictEqual(res.status, 401);
});

// ===== DASHBOARD ========================================================

test('dashboard only counts the logged-in seeker\'s applications', async () => {
  const res = await api('/dashboard/summary', { token: sam.token });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.totals.total, 3);
  const count = Object.fromEntries(data.statuses.map(s => [s.status, s.count]));
  assert.strictEqual(count.Interview, 2);
  assert.strictEqual(count.Applied, 1);
  assert.strictEqual(count.Rejected, 0); // "other" was rejected, not sam
  assert.strictEqual(data.weekly.length, 8);
});

test('dashboard ignores an email in the address', async () => {
  const res = await api('/dashboard/summary?email=other@test.com', { token: sam.token });
  assert.strictEqual((await res.json()).totals.total, 3);
});

test('dashboard needs a login and a job seeker account', async () => {
  assert.strictEqual((await api('/dashboard/summary')).status, 401);
  assert.strictEqual((await api('/dashboard/summary', { token: recruiter.token })).status, 403);
});

test('dashboard for a seeker with no applications has total 0', async () => {
  const data = await (await api('/dashboard/summary', { token: newbie.token })).json();
  assert.strictEqual(data.totals.total, 0);
  assert.strictEqual(data.totals.responseRate, null);
});
