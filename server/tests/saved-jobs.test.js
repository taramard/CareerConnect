
// saved-jobs.test.js (US-09)
// Unit tests for Save Favourite Jobs.
//
// Acceptance criteria:
// AT-09.1: A job can be saved and unsaved with one action.
// AT-09.2: Saved jobs appear on a dedicated Saved Jobs page (API data).
// AT-09.3: Closed jobs remain visible and are clearly marked.
// AT-09.4: A job seeker only sees their own saved jobs.
// AT-09.5: Recruiters cannot access saved jobs.
// AT-09.6: Unauthenticated users cannot access saved jobs.
//
// HOW TO RUN:
// node --test --test-reporter=spec tests/saved-jobs.test.js

process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const { createUser, getUserByEmail, createJob, db } = require('../db');
const { signToken } = require('../auth');

// Create test server
const app = express();
app.use(express.json());
app.use('/api', require('../notifications').router);

const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;

test.after(() => {
  server.close();
});

// Create test users
function makeUser(username, accountType) {
  const email = `${username}@saved-jobs-test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, token: signToken(user) };
}

// Make API requests
function api(urlPath, { method = 'GET', token, body } = {}) {
  return fetch(base + urlPath, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
}

// Test data
const recruiter = makeUser('Recruiter', 'recruiter');
const alice = makeUser('Alice', 'jobseeker');
const bob = makeUser('Bob', 'jobseeker');

const jobOne = createJob({
  title: 'Software Developer',
  company: 'Company A',
  location: 'Montreal',
  recruiterId: recruiter.id
});

const jobTwo = createJob({
  title: 'QA Tester',
  company: 'Company B',
  location: 'Laval',
  recruiterId: recruiter.id
});

const closedJob = createJob({
  title: 'Frontend Developer',
  company: 'Company C',
  location: 'Montreal',
  recruiterId: recruiter.id
});

// AT-09.1: Save and unsave a job with one action
test('US-09 AT-09.1 a job seeker can save and unsave a job', async () => {
  const saveResponse = await api(`/saved-jobs/${jobOne.id}`, {
    method: 'POST',
    token: alice.token
  });

  assert.strictEqual(saveResponse.status, 200);
  assert.deepStrictEqual(await saveResponse.json(), { saved: true });

  const statusResponse = await api(`/saved-jobs/${jobOne.id}`, {
    token: alice.token
  });

  assert.deepStrictEqual(await statusResponse.json(), { saved: true });

  const unsaveResponse = await api(`/saved-jobs/${jobOne.id}`, {
    method: 'DELETE',
    token: alice.token
  });

  assert.strictEqual(unsaveResponse.status, 200);
  assert.deepStrictEqual(await unsaveResponse.json(), { saved: false });

  const finalStatus = await api(`/saved-jobs/${jobOne.id}`, {
    token: alice.token
  });

  assert.deepStrictEqual(await finalStatus.json(), { saved: false });
});

// AT-09.2: Saved jobs are returned for the Saved Jobs page
test('US-09 AT-09.2 saved jobs appear in the saved jobs list', async () => {
  await api(`/saved-jobs/${jobOne.id}`, {
    method: 'POST',
    token: alice.token
  });

  const response = await api('/saved-jobs', { token: alice.token });
  const data = await response.json();

  assert.strictEqual(response.status, 200);
  assert.ok(data.jobs.some(job => job.id === jobOne.id));
  assert.strictEqual(data.count, data.jobs.length);
});

// AT-09.3: Closed jobs remain visible and include their closed status
test('US-09 AT-09.3 closed saved jobs remain visible with closed status', async () => {
  await api(`/saved-jobs/${closedJob.id}`, {
    method: 'POST',
    token: alice.token
  });

  db.prepare("UPDATE jobs SET status = 'closed' WHERE id = ?").run(closedJob.id);

  const response = await api('/saved-jobs', { token: alice.token });
  const data = await response.json();

  const savedClosedJob = data.jobs.find(job => job.id === closedJob.id);

  assert.ok(savedClosedJob, 'closed job should remain in saved jobs');
  assert.strictEqual(savedClosedJob.status, 'closed');
});

// AT-09.4: Each job seeker sees only their own saved jobs
test('US-09 AT-09.4 job seekers only see their own saved jobs', async () => {
  await api(`/saved-jobs/${jobOne.id}`, {
    method: 'POST',
    token: alice.token
  });

  await api(`/saved-jobs/${jobTwo.id}`, {
    method: 'POST',
    token: bob.token
  });

  const aliceResponse = await api('/saved-jobs', { token: alice.token });
  const bobResponse = await api('/saved-jobs', { token: bob.token });

  const aliceJobs = (await aliceResponse.json()).jobs;
  const bobJobs = (await bobResponse.json()).jobs;

  assert.ok(aliceJobs.some(job => job.id === jobOne.id));
  assert.ok(!aliceJobs.some(job => job.id === jobTwo.id));

  assert.ok(bobJobs.some(job => job.id === jobTwo.id));
  assert.ok(!bobJobs.some(job => job.id === jobOne.id));
});

// Access control: recruiters cannot use saved jobs
test('US-09 AT-09.5 recruiters cannot access saved jobs', async () => {
  const listResponse = await api('/saved-jobs', {
    token: recruiter.token
  });

  const saveResponse = await api(`/saved-jobs/${jobOne.id}`, {
    method: 'POST',
    token: recruiter.token
  });

  const statusResponse = await api(`/saved-jobs/${jobOne.id}`, {
    token: recruiter.token
  });

  const deleteResponse = await api(`/saved-jobs/${jobOne.id}`, {
    method: 'DELETE',
    token: recruiter.token
  });

  assert.strictEqual(listResponse.status, 403);
  assert.strictEqual(saveResponse.status, 403);
  assert.strictEqual(statusResponse.status, 403);
  assert.strictEqual(deleteResponse.status, 403);
});

// Authentication: users must be logged in
test('US-09 AT-09.6 unauthenticated users cannot access saved jobs', async () => {
  const response = await api('/saved-jobs');
  assert.strictEqual(response.status, 401);
});

// Invalid job IDs
test('US-09 invalid job IDs are rejected', async () => {
  const getResponse = await api('/saved-jobs/abc', {
    token: alice.token
  });

  const saveResponse = await api('/saved-jobs/abc', {
    method: 'POST',
    token: alice.token
  });

  const deleteResponse = await api('/saved-jobs/abc', {
    method: 'DELETE',
    token: alice.token
  });

  assert.strictEqual(getResponse.status, 400);
  assert.strictEqual(saveResponse.status, 400);
  assert.strictEqual(deleteResponse.status, 400);
});

// A job that does not exist cannot be saved
test('US-09 a nonexistent job cannot be saved', async () => {
  const response = await api('/saved-jobs/999999', {
    method: 'POST',
    token: alice.token
  });

  assert.strictEqual(response.status, 404);
});
