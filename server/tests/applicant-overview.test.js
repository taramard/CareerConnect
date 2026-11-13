// applicant-overview.test.js (Adila)
// Unit tests for US-11: the applicant counters and status lists a recruiter
// sees for one of their job postings (GET /api/applications/job/:jobId).
//
// HOW TO RUN: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const { db, createUser, getUserByEmail, createJob } = require('../db');
const { signToken } = require('../auth');
const applicationsRouter = require('../applications');

const app = express();
app.use(express.json());
app.use('/api/applications', applicationsRouter);
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api/applications`;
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

// ===== TEST DATA ========================================================

const alice = makeUser('alice', 'recruiter');
const bob = makeUser('bob', 'recruiter');

const aliceJob = createJob({
  recruiterId: alice.id, title: 'Marketing Lead', company: 'Acme', location: 'Montreal',
  type: 'Full-time', category: 'Marketing', description: 'Lead marketing.'
});
const emptyJob = createJob({
  recruiterId: alice.id, title: 'Designer', company: 'Acme', location: 'Montreal',
  type: 'Full-time', category: 'Design', description: 'Design things.'
});

// Five applicants to aliceJob: 2 Applied, 1 Interview, 1 Offered, 1 Rejected.
const statuses = ['Applied', 'Applied', 'Interview', 'Offered', 'Rejected'];
const applicantIds = statuses.map((status, i) => {
  const seeker = makeUser(`seeker${i}`, 'jobseeker');
  const result = db.prepare(
    'INSERT INTO applications (job_id, user_id, resume_name, resume_file, status) VALUES (?, ?, ?, ?, ?)'
  ).run(aliceJob.id, seeker.id, 'cv.pdf', 'cv-copy.pdf', status);
  return result.lastInsertRowid;
});

// ===== TESTS ============================================================

// AT-11.1: the counters show the total and the number for each status
test('AT-11.1 counters show the total and each status', async () => {
  const res = await api(`/job/${aliceJob.id}`, { token: alice.token });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.deepStrictEqual(data.counts, {
    total: 5,
    Applied: 2,
    'Under Review': 0,
    Interview: 1,
    Offered: 1,
    Rejected: 1
  });
  assert.strictEqual(data.applications.length, 5);
});

// AT-11.2: a job with no applicants has all counters at zero
test('AT-11.2 job with no applicants has zero counters', async () => {
  const res = await api(`/job/${emptyJob.id}`, { token: alice.token });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.counts.total, 0);
  assert.strictEqual(data.counts.Applied, 0);
  assert.deepStrictEqual(data.applications, []);
});

// AT-11.3: every application carries its status, so the page can filter by tab
test('AT-11.3 each application has a status for the tabs', async () => {
  const res = await api(`/job/${aliceJob.id}`, { token: alice.token });
  const data = await res.json();
  const interview = data.applications.filter(a => a.status === 'Interview');
  assert.strictEqual(interview.length, 1);
  assert.deepStrictEqual(data.statuses, ['Applied', 'Under Review', 'Interview', 'Offered', 'Rejected']);
});

// AT-11.4: changing a status updates the counters
test('AT-11.4 changing a status updates the counters', async () => {
  const patch = await api(`/${applicantIds[0]}`, {
    method: 'PATCH', token: alice.token, body: { status: 'Under Review' }
  });
  assert.strictEqual(patch.status, 200);

  const res = await api(`/job/${aliceJob.id}`, { token: alice.token });
  const data = await res.json();
  assert.strictEqual(data.counts.Applied, 1);
  assert.strictEqual(data.counts['Under Review'], 1);
  assert.strictEqual(data.counts.total, 5);
});

// AT-11.5: another recruiter cannot see these applicants
test('AT-11.5 another recruiter cannot see the applicants', async () => {
  const res = await api(`/job/${aliceJob.id}`, { token: bob.token });
  assert.strictEqual(res.status, 403);
});

// AT-11.6: not logged in -> rejected
test('AT-11.6 logged-out visitor cannot see the applicants', async () => {
  const res = await api(`/job/${aliceJob.id}`);
  assert.strictEqual(res.status, 401);
});