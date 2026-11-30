// applicant-overview.test.js (Adila)
// Unit tests for US-11: the applicant counters and status lists a recruiter
// sees for one of their job postings (GET /api/applications/job/:jobId).
// AT-11.7 to AT-11.12 (the other AT-11.x are in candidates.test.js).
// Also US-18 (Tara): filtering the applicants by status and date, AT-18.1 to AT-18.4.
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
// AT-18.1 status, AT-18.2 date range, AT-18.3 combine and clear, AT-18.4 empty state.
// The filter bar itself (dropdown, date pickers, Clear filters button) is tested manually.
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

// ----- AT-18.1: filter by status -----

test('AT-18.1: filtering by status returns only that status', async () => {
  const { res, data } = await filtered('?status=Interview');
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(idsOf(data), [applicantIds[2]]);
  assert.ok(data.applications.every(a => a.status === 'Interview'));
});

test('AT-18.1: each status can be used as a filter', async () => {
  const expected = { 'Under Review': [0], Applied: [1], Interview: [2], Offered: [3], Rejected: [4] };
  for (const [status, positions] of Object.entries(expected)) {
    const { data } = await filtered(`?status=${encodeURIComponent(status)}`);
    assert.deepStrictEqual(idsOf(data), positions.map(i => applicantIds[i]), status);
  }
});

test('AT-18.1: a wrong or lowercase status is refused (400)', async () => {
  for (const status of ['Bogus', 'interview', 'Hired']) {
    const { res, data } = await filtered(`?status=${status}`);
    assert.strictEqual(res.status, 400, status);
    assert.match(data.error, /Status must be one of/);
  }
});

// ----- AT-18.2: filter by a date range -----

test('AT-18.2: "from" only returns applications on or after that date', async () => {
  const { data } = await filtered('?from=2026-11-10');
  assert.deepStrictEqual(idsOf(data), applicantIds.slice(1));
});

test('AT-18.2: "to" only returns applications on or before that date', async () => {
  const { data } = await filtered('?to=2026-11-10');
  assert.deepStrictEqual(idsOf(data), applicantIds.slice(0, 2));
});

test('AT-18.2: a date range includes both end dates', async () => {
  const { data } = await filtered('?from=2026-11-10&to=2026-11-20');
  assert.deepStrictEqual(idsOf(data), applicantIds.slice(1, 4));
});

test('AT-18.2: the same "from" and "to" date returns that one day', async () => {
  const { res, data } = await filtered('?from=2026-11-20&to=2026-11-20');
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(idsOf(data), applicantIds.slice(2, 4));
});

test('AT-18.2: a badly written date is refused (400)', async () => {
  for (const query of ['?from=11-01-2026', '?to=2026/11/01', '?from=2026-11-01T00:00', '?to=yesterday']) {
    const { res, data } = await filtered(query);
    assert.strictEqual(res.status, 400, query);
    assert.match(data.error, /YYYY-MM-DD/);
  }
});

test('AT-18.2: a date that does not exist is refused (400)', async () => {
  for (const query of ['?from=2026-02-31', '?to=2026-13-01', '?from=2026-11-00', '?to=2026-04-31']) {
    const { res } = await filtered(query);
    assert.strictEqual(res.status, 400, query);
  }
  // 29 February exists in a leap year only
  assert.strictEqual((await filtered('?from=2028-02-29')).res.status, 200);
  assert.strictEqual((await filtered('?from=2026-02-29')).res.status, 400);
});

test('AT-18.2: a backwards range ("from" after "to") is refused (400)', async () => {
  const { res, data } = await filtered('?from=2026-11-20&to=2026-11-10');
  assert.strictEqual(res.status, 400);
  assert.match(data.error, /"from" date/);
});

// ----- AT-18.3: combine and clear -----

test('AT-18.3: status and dates can be combined', async () => {
  const match = await filtered('?status=Interview&from=2026-11-15');
  assert.deepStrictEqual(idsOf(match.data), [applicantIds[2]]);

  const all3 = await filtered('?status=Offered&from=2026-11-15&to=2026-11-30');
  assert.deepStrictEqual(idsOf(all3.data), [applicantIds[3]]);
});

test('AT-18.3: with no filters (after "Clear filters"), every applicant is returned', async () => {
  const { res, data } = await filtered('');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.applications.length, 5);
});

test('AT-18.3: empty filters are ignored, like no filters', async () => {
  const { res, data } = await filtered('?status=&from=&to=');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.applications.length, 5);
});

test('AT-18.3: the counters still count everyone when the list is filtered', async () => {
  const { data } = await filtered('?status=Rejected&from=2026-12-01');
  assert.strictEqual(data.applications.length, 1);
  assert.strictEqual(data.counts.total, 5);
  assert.strictEqual(data.counts.Applied, 1);
  assert.strictEqual(data.counts.Interview, 1);
});

// ----- AT-18.4: empty state -----

test('AT-18.4: when nothing matches, the answer is an empty list (200), so the page shows its message', async () => {
  const none = await filtered('?status=Interview&to=2026-11-15');
  assert.strictEqual(none.res.status, 200);
  assert.deepStrictEqual(none.data.applications, []);
  assert.strictEqual(none.data.counts.total, 5); // the job still has applicants

  const future = await filtered('?from=2030-01-01');
  assert.deepStrictEqual(future.data.applications, []);
});

// ----- Who can use the filters -----

test('AT-18.1: another recruiter cannot use the filters (403)', async () => {
  const { res } = await filtered('?status=Interview', bob.token);
  assert.strictEqual(res.status, 403);
});

test('AT-18.1: a logged-out visitor cannot use the filters (401)', async () => {
  const res = await api(`/job/${aliceJob.id}?status=Interview`);
  assert.strictEqual(res.status, 401);
});

test('AT-18.1: filtering an unknown job gives 404', async () => {
  const res = await api('/job/999999?status=Interview', { token: alice.token });
  assert.strictEqual(res.status, 404);
});
