// home-page.test.js (Donya)
// Unit tests for the main page: "New jobs" + "Recommended for you"
// Run in terminal (in the server folder) with: npm test
//
// A fake AI server is started inside this file, so no Python/Groq is needed.
// It counts how many times it was called and remembers which jobs it was sent.

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database)
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');

// Fake AI server ----------------------------------------------------------------------------------------
// Must start BEFORE recommendations.js is loaded, because it reads RECOMMEND_AI_URL when it loads.
let aiMode = 'ok';        // 'ok' = answers, 'fail' = AI is down
let aiCalls = 0;          // how many times the AI was called
let lastJobsSent = [];    // the jobs Node sent to the AI on the last call
let extraIds = [];        // job ids the AI "makes up" on top of the real ones

const fakeAi = express();
fakeAi.use(express.json({ limit: '2mb' }));
fakeAi.post('/api/job-recommendations', (req, res) => {
  aiCalls++;
  lastJobsSent = req.body.jobs || [];
  if (aiMode === 'fail') {
    return res.status(502).json({ error: "We couldn't load your recommendations right now. Please try again." });
  }
  const recommendations = lastJobsSent.map(job => ({ job_id: job.id, match_score: 8, reason: 'Matches your preferred role.' }));
  extraIds.forEach(id => recommendations.push({ job_id: id, match_score: 10, reason: 'Made up by the AI.' }));
  res.json({ recommendations });
});
const aiServer = fakeAi.listen(0);
process.env.RECOMMEND_AI_URL = `http://localhost:${aiServer.address().port}/api/job-recommendations`;

// Load the real code (after the two env lines above) -----------------------------------------------------
const { createUser, getUserByEmail, createJob, closeJob } = require('../db');
const { signToken } = require('../auth');
const jobsRouter = require('../jobSearch');
const { router: recommendationsRouter } = require('../recommendations');

// Test server with the same paths as server.js
const app = express();
app.use(express.json());
app.use('/api/jobs', jobsRouter);
app.use('/api', recommendationsRouter);
const server = app.listen(0);
const base = `http://localhost:${server.address().port}`;
test.after(() => { server.close(); aiServer.close(); });

// Helpers -----------------------------------------------------------------------------------------------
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

const recruiter = makeUser('recruiter1', 'recruiter');
const seeker = makeUser('seeker1', 'jobseeker');            // will have preferences
const newSeeker = makeUser('seeker2', 'jobseeker');         // no preferences, no resume
const PREFS = { titles: ['Web Developer'], locations: ['Montreal'], jobTypes: ['Full-time'] };

// Adds one job with a set posted date (so the order is predictable). Returns its id.
function addJob(title, postedAt) {
  const job = createJob({
    recruiterId: recruiter.id,
    title,
    company: 'Boss Inc',
    location: 'Montreal',
    type: 'Full-time',
    category: 'Tech',
    description: 'A test job.',
    postedAt,
    skills: ['JavaScript']
  });
  return job.id;
}

// 7 open jobs (Job 1 = oldest, Job 7 = newest) + 1 archived (closed) job that is the newest of all.
// In this app "archived" = status 'closed' (the DB only allows 'open' or 'closed').
let archivedId = null;
function seedJobs() {
  if (archivedId !== null) return; // only once
  for (let i = 1; i <= 7; i++) addJob(`Job ${i}`, `2026-11-0${i}`);
  archivedId = addJob('Archived Job', '2026-11-20');
  closeJob(archivedId);
}

// Tests (they run in order, top to bottom) ---------------------------------------------------------------

test('AT-28.8: no active postings shows "no jobs" (empty list, no AI call)', async () => {
  // Runs first, before any job exists
  const jobsRes = await api('/api/jobs');
  assert.strictEqual(jobsRes.status, 200);
  const jobsData = await jobsRes.json();
  assert.strictEqual(jobsData.jobs.length, 0);

  await api('/api/preferences', { method: 'PUT', token: seeker.token, body: PREFS });
  const recRes = await api('/api/recommendations', { token: seeker.token });
  assert.strictEqual(recRes.status, 200);
  const recData = await recRes.json();
  assert.deepStrictEqual(recData.recommendations, []);
  assert.strictEqual(aiCalls, 0); // nothing to recommend, so the AI is not called
});

test('AT-28.1: "New jobs" are newest first, with title, company, location and posted date', async () => {
  seedJobs();
  const res = await api('/api/jobs');
  assert.strictEqual(res.status, 200);
  const { jobs } = await res.json();

  // The 6 newest open jobs, newest first
  assert.deepStrictEqual(jobs.slice(0, 6).map(j => j.title), ['Job 7', 'Job 6', 'Job 5', 'Job 4', 'Job 3', 'Job 2']);
  for (const job of jobs) {
    assert.ok(job.title && job.company && job.location && job.postedAt, `job ${job.id} is missing a field`);
  }
});

test('AT-28.2: "New jobs" are visible to logged-out visitors and recruiters, each with an id for its link', async () => {
  seedJobs();
  for (const token of [undefined, recruiter.token]) {
    const res = await api('/api/jobs', { token });
    assert.strictEqual(res.status, 200);
    const { jobs } = await res.json();
    assert.ok(jobs.length > 0);
    assert.ok(jobs.every(job => job.id !== undefined && job.id !== null)); // used for job.html?id=...
  }
});

test('AT-28.3: a job seeker gets up to 10 recommendations, each with a short reason', async () => {
  seedJobs();
  await api('/api/preferences', { method: 'PUT', token: seeker.token, body: PREFS });
  const res = await api('/api/recommendations', { token: seeker.token });
  assert.strictEqual(res.status, 200);
  const { recommendations } = await res.json();

  assert.ok(recommendations.length >= 1, 'no recommendations');
  assert.ok(recommendations.length <= 10, `got ${recommendations.length}, the story says up to 10`);
  for (const rec of recommendations) {
    assert.ok(rec.title && rec.jobId !== undefined);
    assert.ok(typeof rec.reason === 'string' && rec.reason.length > 0);
  }
});

test('AT-28.4: visitors (401) and recruiters (403) do not get recommendations', async () => {
  seedJobs();
  const callsBefore = aiCalls;
  assert.strictEqual((await api('/api/recommendations')).status, 401);
  assert.strictEqual((await api('/api/recommendations', { token: recruiter.token })).status, 403);
  assert.strictEqual(aiCalls, callsBefore); // the AI was never asked
});

test('AT-28.5: no preferences and no resume returns a prompt (missing_info) and makes no AI call', async () => {
  seedJobs();
  const callsBefore = aiCalls;
  const res = await api('/api/recommendations', { token: newSeeker.token });
  assert.strictEqual(res.status, 400);
  const body = await res.json();
  assert.strictEqual(body.code, 'missing_info');
  assert.strictEqual(aiCalls, callsBefore);
});

test('AT-28.6: AI down gives a short friendly error, and "New jobs" still loads', async () => {
  seedJobs();
  aiMode = 'fail';
  try {
    const recRes = await api('/api/recommendations', { token: seeker.token });
    assert.strictEqual(recRes.status, 502);
    const body = await recRes.json();
    assert.strictEqual(body.error, "We couldn't load your recommendations right now. Please try again.");
    assert.ok(!/groq|key|simulated|ECONN/i.test(JSON.stringify(body))); // no technical details

    const jobsRes = await api('/api/jobs');
    assert.strictEqual(jobsRes.status, 200);
    assert.ok((await jobsRes.json()).jobs.length > 0);
  } finally {
    aiMode = 'ok';
  }
});

test('AT-28.7: archived postings are never shown in either section', async () => {
  seedJobs();

  // New jobs
  const { jobs } = await (await api('/api/jobs')).json();
  assert.ok(!jobs.some(job => job.id === archivedId), 'archived job shown in New jobs');

  // Recommendations: never sent to the AI, and dropped even if the AI makes it up
  extraIds = [archivedId];
  try {
    const { recommendations } = await (await api('/api/recommendations', { token: seeker.token })).json();
    assert.ok(!lastJobsSent.some(job => job.id === archivedId), 'archived job was sent to the AI');
    assert.ok(!recommendations.some(rec => rec.jobId === archivedId), 'archived job shown in Recommended');
  } finally {
    extraIds = [];
  }
});