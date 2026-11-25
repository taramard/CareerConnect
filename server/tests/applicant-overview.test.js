// applicant-overview.test.js (Adila)
// Unit tests for US-11: the applicant counters and status lists a recruiter
// sees for one of their job postings (GET /api/applications/job/:jobId).
// AT-11.7 to AT-11.12 (the other AT-11.x are in candidates.test.js).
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

// AT-11.7: the counters show the total and the number for each status
test('AT-11.7 counters show the total and each status', async () => {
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

// AT-11.8: a job with no applicants has all counters at zero
test('AT-11.8 job with no applicants has zero counters', async () => {
  const res = await api(`/job/${emptyJob.id}`, { token: alice.token });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.counts.total, 0);
  assert.strictEqual(data.counts.Applied, 0);
  assert.deepStrictEqual(data.applications, []);
});

// AT-11.9: every application carries its status, so the page can filter by status
test('AT-11.9 each application has a status for the filter', async () => {
  const res = await api(`/job/${aliceJob.id}`, { token: alice.token });
  const data = await res.json();
  const interview = data.applications.filter(a => a.status === 'Interview');
  assert.strictEqual(interview.length, 1);
  assert.deepStrictEqual(data.statuses, ['Applied', 'Under Review', 'Interview', 'Offered', 'Rejected']);
});

// AT-11.10: changing a status updates the counters
test('AT-11.10 changing a status updates the counters', async () => {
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

// AT-11.11: another recruiter cannot see these applicants
test('AT-11.11 another recruiter cannot see the applicants', async () => {
  const res = await api(`/job/${aliceJob.id}`, { token: bob.token });
  assert.strictEqual(res.status, 403);
});

// AT-11.12: not logged in -> rejected
test('AT-11.12 logged-out visitor cannot see the applicants', async () => {
  const res = await api(`/job/${aliceJob.id}`);
  assert.strictEqual(res.status, 401);
});

// ===== US-18: filtering the applicants by status and date (Tara's filter) ===========
// The filters are ?status=...&from=YYYY-MM-DD&to=YYYY-MM-DD on the same route.

// Give the five applications different dates (by default they all get today's date).
// By now the statuses are: [0] Under Review, [1] Applied, [2] Interview, [3] Offered, [4] Rejected.
['2026-11-01', '2026-11-10', '2026-11-20', '2026-11-20', '2026-12-05'].forEach((date, i) => {
  db.prepare('UPDATE applications SET applied_at = ? WHERE id = ?').run(date, applicantIds[i]);
});

async function filtered(query, token = alice.token) {
  const res = await api(`/job/${aliceJob.id}${query}`, { token });
  return { res, data: await res.json() };
}
const idsOf = data => data.applications.map(a => a.id);

test('US-18 no filters returns every applicant', async () => {
  const { res, data } = await filtered('');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.applications.length, 5);
});

test('US-18 filtering by status returns only that status', async () => {
  const { data } = await filtered('?status=Interview');
  assert.deepStrictEqual(idsOf(data), [applicantIds[2]]);
});

test('US-18 filtering by a date range includes both end dates', async () => {
  const from = await filtered('?from=2026-11-10');
  assert.deepStrictEqual(idsOf(from.data), applicantIds.slice(1));

  const to = await filtered('?to=2026-11-10');
  assert.deepStrictEqual(idsOf(to.data), applicantIds.slice(0, 2));

  const range = await filtered('?from=2026-11-10&to=2026-11-20');
  assert.deepStrictEqual(idsOf(range.data), applicantIds.slice(1, 4));
});

test('US-18 filters can be combined (status and dates)', async () => {
  const match = await filtered('?status=Interview&from=2026-11-15');
  assert.deepStrictEqual(idsOf(match.data), [applicantIds[2]]);

  const none = await filtered('?status=Interview&to=2026-11-15');
  assert.strictEqual(none.res.status, 200);
  assert.deepStrictEqual(none.data.applications, []); // the page shows its empty-state message
});

test('US-18 the counters still count everyone when the list is filtered', async () => {
  const { data } = await filtered('?status=Rejected');
  assert.strictEqual(data.applications.length, 1);
  assert.strictEqual(data.counts.total, 5);
  assert.strictEqual(data.counts.Applied, 1);
});

test('US-18 a bad status, a bad date, or a backwards range is refused (400)', async () => {
  assert.strictEqual((await filtered('?status=Bogus')).res.status, 400);
  assert.strictEqual((await filtered('?from=11-01-2026')).res.status, 400);
  assert.strictEqual((await filtered('?from=2026-11-20&to=2026-11-10')).res.status, 400);
});

test('US-18 another recruiter still cannot use the filters (403)', async () => {
  const { res } = await filtered('?status=Interview', bob.token);
  assert.strictEqual(res.status, 403);
});