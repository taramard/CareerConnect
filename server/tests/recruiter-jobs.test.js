// recruiter-jobs.test.js (Adila)
// Unit tests for the recruiter job features:
//   - US-16: the recruiter dashboard list (GET /api/jobs/mine); AT-16.1 to AT-16.3
//   - US-05: posting, editing and closing jobs (POST, PUT, PATCH /close); AT-05.1 to AT-05.4
//   - US-22: archiving and restoring jobs (PATCH /close, PATCH /restore) AT-22.1 to AT-22.4
//
// HOW TO RUN: open a terminal in the server folder and type: npm test
// CI also runs this automatically on every push / pull request.
//
// HOW TO WRITE YOUR OWN TEST FILE (for teammates):
//   1. Make a new file in this folder named <feature>.test.js
//      (the ".test.js" ending is how Node finds it automatically).
//   2. Copy the setup section below (the part between the two big lines).
//   3. Write test("what should happen", async () => { ... }) blocks.
//   Each test file gets its own empty, throwaway database, so you can't
//   break real data or other people's tests.

// ===== SETUP (copy this part into your own test file) ===================

// IMPORTANT: this must come BEFORE db.js is loaded. It tells db.js to use
// a temporary in-memory database instead of the real careerconnect.db.
process.env.DB_FILE = ':memory:';

const test = require('node:test');        // Node's built-in test tool
const assert = require('node:assert');    // checks like "this should equal that"
const express = require('express');
const { createUser, getUserByEmail, createJob } = require('../db');
const { signToken } = require('../auth');
const jobsRouter = require('../jobSearch'); // the routes we are testing

// A tiny test server that only has the jobs routes, on a random free port
// (so it never clashes with the real server on port 3000).
const app = express();
app.use(express.json());
app.use('/api/jobs', jobsRouter);
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api/jobs`;
test.after(() => server.close()); // shut the test server down when done

// Creates a user in the test database and gives back their id and a login
// token, so tests can act as "logged in as this person".
function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, token: signToken(user) };
}

// Sends a request to the test server. Pass a token to be logged in, and a
// body for POST/PUT requests.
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

// Two recruiters and one job seeker, so we can test who is allowed to do what.
const alice = makeUser('alice', 'recruiter');
const bob = makeUser('bob', 'recruiter');
const sam = makeUser('sam', 'jobseeker');

// One job for each recruiter.
const aliceJob = createJob({
  title: 'Alice Dev', company: 'AliceCo', location: 'Montreal', recruiterId: alice.id
});
createJob({
  title: 'Bob Dev', company: 'BobCo', location: 'Toronto', recruiterId: bob.id
});

// ===== US-16: recruiter dashboard list (GET /api/jobs/mine) =============
// Tests AT-16.1 to AT-16.3

test("AT-16.1: GET /mine returns only the logged-in recruiter's jobs", async () => {
  const res = await api('/mine', { token: alice.token });
  const data = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.count, 1);                    // Alice has 1 job, not Bob's
  assert.strictEqual(data.jobs[0].title, 'Alice Dev');
});

// Adila - the Edit and Archive buttons need the job id and status from this list
test('AT-16.2: GET /mine gives the id and status used by the Edit and Archive buttons', async () => {
  const job = createJob({
    title: 'Dashboard Job', company: 'AliceCo', location: 'Montreal', recruiterId: alice.id
  });
  let res = await api('/mine', { token: alice.token });
  let data = await res.json();
  let listed = data.jobs.find(j => j.id === job.id);
  assert.ok(listed);
  assert.strictEqual(listed.status, 'open');

  // after Archive (close), the same job shows up as closed so the dashboard offers Restore
  await api(`/${job.id}/close`, { method: 'PATCH', token: alice.token });
  res = await api('/mine', { token: alice.token });
  data = await res.json();
  listed = data.jobs.find(j => j.id === job.id);
  assert.strictEqual(listed.status, 'closed');
});

test('AT-16.3: GET /mine without a token is refused (401)', async () => {
  const res = await api('/mine');
  assert.strictEqual(res.status, 401);
});

test('AT-16.3: GET /mine as a job seeker is refused (403)', async () => {
  const res = await api('/mine', { token: sam.token });
  assert.strictEqual(res.status, 403);
});

// ===== US-05: create, edit and close jobs ===============================

test('AT-05.4: POST / without a title is rejected (400)', async () => {
  // Title, company and location are required.
  const res = await api('/', {
    method: 'POST', token: alice.token,
    body: { company: 'AliceCo', location: 'Montreal' }
  });
  assert.strictEqual(res.status, 400);
});

test('AT-05.1: POST / creates a job owned by the recruiter, with salary', async () => {
  const res = await api('/', {
    method: 'POST', token: alice.token,
    body: { title: 'Designer', company: 'AliceCo', location: 'Montreal', salary: '$25/hour' }
  });
  const data = await res.json();
  assert.strictEqual(res.status, 201);                   // 201 = created
  assert.strictEqual(data.job.recruiterId, alice.id);    // the job belongs to Alice
  assert.strictEqual(data.job.salary, '$25/hour');
});

test('AT-05.1: POST / as a job seeker is refused (403)', async () => {
  const res = await api('/', {
    method: 'POST', token: sam.token,
    body: { title: 'X', company: 'Y', location: 'Z' }
  });
  assert.strictEqual(res.status, 403);
});

test('AT-05.2: PUT /:id by the owner updates the job', async () => {
  const res = await api(`/${aliceJob.id}`, {
    method: 'PUT', token: alice.token,
    body: { title: 'Alice Senior Dev', company: 'AliceCo', location: 'Montreal' }
  });
  const data = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.job.title, 'Alice Senior Dev');
});

test('AT-05.2: PUT /:id by another recruiter is refused (403)', async () => {
  // Bob must not be able to edit Alice's job.
  const res = await api(`/${aliceJob.id}`, {
    method: 'PUT', token: bob.token,
    body: { title: 'Hacked', company: 'BobCo', location: 'Toronto' }
  });
  assert.strictEqual(res.status, 403);
});

test('AT-05.2: PATCH /:id/close by another recruiter is refused (403)', async () => {
  const res = await api(`/${aliceJob.id}/close`, { method: 'PATCH', token: bob.token });
  assert.strictEqual(res.status, 403);
});

// Adila (US-05 finalization): the posting keeps every field the form sends.
test('AT-05.1: POST / saves title, company, location, description, type, salary and deadline', async () => {
  const res = await api('/', {
    method: 'POST', token: alice.token,
    body: {
      title: 'Full Posting', company: 'AliceCo', location: 'Montreal',
      description: 'Build and test web pages.', type: 'Internship',
      salary: '$20/hour', deadline: '2027-01-31'
    }
  });
  const data = await res.json();
  assert.strictEqual(res.status, 201);
  assert.strictEqual(data.job.description, 'Build and test web pages.');
  assert.strictEqual(data.job.type, 'Internship');
  assert.strictEqual(data.job.salary, '$20/hour');
  assert.strictEqual(data.job.deadline, '2027-01-31');
});

test('AT-05.1: POST / without a token is refused (401)', async () => {
  const res = await api('/', { method: 'POST', body: { title: 'X', company: 'Y', location: 'Z' } });
  assert.strictEqual(res.status, 401);
});

test('AT-05.1: a salary range is optional', async () => {
  const res = await api('/', {
    method: 'POST', token: alice.token,
    body: { title: 'No Salary', company: 'AliceCo', location: 'Montreal' }
  });
  assert.strictEqual(res.status, 201);
});

test('AT-05.4: POST / without a company or a location is rejected (400)', async () => {
  const noCompany = await api('/', {
    method: 'POST', token: alice.token, body: { title: 'X', location: 'Montreal' }
  });
  assert.strictEqual(noCompany.status, 400);
  const noLocation = await api('/', {
    method: 'POST', token: alice.token, body: { title: 'X', company: 'AliceCo' }
  });
  assert.strictEqual(noLocation.status, 400);
});

test('AT-05.4: POST / with a deadline that is not a date is rejected (400)', async () => {
  const res = await api('/', {
    method: 'POST', token: alice.token,
    body: { title: 'X', company: 'AliceCo', location: 'Montreal', deadline: 'next friday' }
  });
  assert.strictEqual(res.status, 400);
});

test('AT-05.4: PUT /:id without a title is rejected (400)', async () => {
  const res = await api(`/${aliceJob.id}`, {
    method: 'PUT', token: alice.token, body: { company: 'AliceCo', location: 'Montreal' }
  });
  assert.strictEqual(res.status, 400);
});

test('AT-05.2: PUT /:id for a job that does not exist is 404', async () => {
  const res = await api('/99999', {
    method: 'PUT', token: alice.token,
    body: { title: 'X', company: 'AliceCo', location: 'Montreal' }
  });
  assert.strictEqual(res.status, 404);
});

test('AT-05.2: PUT /:id as a job seeker is refused (403)', async () => {
  const res = await api(`/${aliceJob.id}`, {
    method: 'PUT', token: sam.token,
    body: { title: 'X', company: 'Y', location: 'Z' }
  });
  assert.strictEqual(res.status, 403);
});

test('AT-05.3: a closed job no longer appears in search results', async () => {
  // Alice closes her own job...
  const closeRes = await api(`/${aliceJob.id}/close`, { method: 'PATCH', token: alice.token });
  assert.strictEqual(closeRes.status, 200);
  assert.strictEqual((await closeRes.json()).job.status, 'closed');

  // ...and it should disappear from the public search.
  const search = await (await api('/')).json();
  assert.ok(!search.jobs.some(job => job.id === aliceJob.id));
});
// ===== US-22: archive (close) and restore a job =========================
// Archiving a job is the existing /close endpoint. These tests run after the
// "closed job" test above, so aliceJob is already archived here.

test('AT-22.3: PATCH /:id/restore by another recruiter is refused (403)', async () => {
  const res = await api(`/${aliceJob.id}/restore`, { method: 'PATCH', token: bob.token });
  assert.strictEqual(res.status, 403);
});

test('AT-22.3: PATCH /:id/restore by a job seeker is refused (403)', async () => {
  const res = await api(`/${aliceJob.id}/restore`, { method: 'PATCH', token: sam.token });
  assert.strictEqual(res.status, 403);
});

test('AT-22.3: PATCH /:id/restore for a job that does not exist is 404', async () => {
  const res = await api('/99999/restore', { method: 'PATCH', token: alice.token });
  assert.strictEqual(res.status, 404);
});

test('AT-22.2: the owner restores a job and it appears in search again', async () => {
  const res = await api(`/${aliceJob.id}/restore`, { method: 'PATCH', token: alice.token });
  const data = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.job.status, 'open');

  const search = await (await api('/')).json();
  assert.ok(search.jobs.some(job => job.id === aliceJob.id));
});

test('AT-22.1: an archived job stays in /mine as closed, a restored one as open', async () => {
  // Archive again, then check the dashboard list still returns it with status closed.
  await api(`/${aliceJob.id}/close`, { method: 'PATCH', token: alice.token });
  let mine = await (await api('/mine', { token: alice.token })).json();
  assert.strictEqual(mine.jobs.find(job => job.id === aliceJob.id).status, 'closed');

  await api(`/${aliceJob.id}/restore`, { method: 'PATCH', token: alice.token });
  mine = await (await api('/mine', { token: alice.token })).json();
  assert.strictEqual(mine.jobs.find(job => job.id === aliceJob.id).status, 'open');
});

// Adila (US-22 finalization): archiving is refused for anyone who does not own the job.
test('AT-22.3: PATCH /:id/close by another recruiter or a job seeker is refused (403)', async () => {
  const job = createJob({
    title: 'Owner Only', company: 'AliceCo', location: 'Montreal', recruiterId: alice.id
  });
  const byBob = await api(`/${job.id}/close`, { method: 'PATCH', token: bob.token });
  assert.strictEqual(byBob.status, 403);
  const bySam = await api(`/${job.id}/close`, { method: 'PATCH', token: sam.token });
  assert.strictEqual(bySam.status, 403);
});

// Adila (US-22 finalization): an archived posting is hidden from the public search.
test('AT-22.4: an archived posting does not appear in the public search', async () => {
  const job = createJob({
    title: 'Hidden Soon', company: 'AliceCo', location: 'Montreal', recruiterId: alice.id
  });
  let search = await (await api('/')).json();
  assert.ok(search.jobs.some(j => j.id === job.id));     // visible while open

  await api(`/${job.id}/close`, { method: 'PATCH', token: alice.token });
  search = await (await api('/')).json();
  assert.ok(!search.jobs.some(j => j.id === job.id));    // gone once archived
});