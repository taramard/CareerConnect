// job-recommendations.test.js (Elsa)
// Unit tests for AI job recommendations 

// Uses a fake AI backend, never calls Groq directly
// To run write in terminal: npm test

process.env.DB_FILE = ':memory:'; // fake db for testing

const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const express = require('express');

// Fake AI backend -----------------------------------------------------------------------
// aiCalls is what it was sent
// aiReply is what it answers
let aiCalls = [];
let aiReply = () => ({ status: 200, body: { recommendations: [] } });
const fakeAI = http.createServer((req, res) => {
  let body = '';
  req.on('data', chunk => { body += chunk; });
  req.on('end', () => {
    const payload = JSON.parse(body || '{}');
    aiCalls.push(payload);
    const { status, body: answer } = aiReply(payload);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(answer));
  });
});
fakeAI.listen(0);
process.env.RECOMMEND_AI_URL = `http://localhost:${fakeAI.address().port}/api/job-recommendations`;

// Loaded after the reccomend ai url is set so it uses the fake AI
const { createUser, getUserByEmail, createJob, addResume, closeJob, db } = require('../db');
const { signToken } = require('../auth');

// Creates test server on random port
const app = express();
app.use(express.json());
app.use('/api', require('../recommendations').router);
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
test.after(() => { server.close(); fakeAI.close(); });

// Creates user and returns id for calls
function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, token: signToken(user) };
}

// Takes calls and returns response
function api(urlPath, { method = 'GET', token, body } = {}) {
  return fetch(base + urlPath, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
}

// Adds a resume with text already read (no file needed)
function giveResume(user, text) {
  const resume = addResume(user.id, { originalName: 'cv.pdf', storedName: `cv-${user.id}-${Date.now()}.pdf`, size: 100 });
  db.prepare('UPDATE resumes SET resume_text = ? WHERE id = ?').run(text, resume.id);
}

// A date n days from today, as year month day
function daysFromNow(n) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

// Reset the fake ai before each test
test.beforeEach(() => {
  aiCalls = [];
  aiReply = () => ({ status: 200, body: { recommendations: [] } });
});

// Test Data of 3 users, 6 jobs -----------------------------------------------------------------------
const annika = makeUser('Annika', 'jobseeker'); // preferences and resume included
const ursula = makeUser('Ursula', 'jobseeker'); // no preferences, no resume
const elsa = makeUser('Elsa', 'recruiter');

const webDev = createJob({ title: 'Web Developer', company: 'Boss', location: 'Montreal', type: 'Full-time', skills: ['JavaScript'], postedAt: daysFromNow(-1), recruiterId: elsa.id });
const dataAnalyst = createJob({ title: 'Data Analyst', company: 'Boss', location: 'Remote', type: 'Internship', skills: ['SQL'], postedAt: daysFromNow(-2), recruiterId: elsa.id });
const designer = createJob({ title: 'Designer', company: 'Boss', location: 'Toronto', type: 'Contract', postedAt: daysFromNow(-3), recruiterId: elsa.id });
const closedJob = createJob({ title: 'Closed Job', company: 'Boss', location: 'Montreal', postedAt: daysFromNow(-1), recruiterId: elsa.id });
closeJob(closedJob.id);
const expiredJob = createJob({ title: 'Expired Job', company: 'Boss', location: 'Montreal', deadline: daysFromNow(-1), postedAt: daysFromNow(-1), recruiterId: elsa.id });
const appliedJob = createJob({ title: 'Applied Job', company: 'Boss', location: 'Montreal', postedAt: daysFromNow(-1), recruiterId: elsa.id });
db.prepare("INSERT INTO applications (job_id, user_id, resume_name, resume_file) VALUES (?, ?, 'cv.pdf', 'x.pdf')").run(appliedJob.id, annika.id);

// Test preferences from quiz -----------------------------------------------------------------------

test('preferences: a job seeker can save them and sees them again when they return', async () => {
  const save = await api('/preferences', { method: 'PUT', token: annika.token, body: {
    titles: ['Web Developer', '  Data Analyst ', 'Web Developer'], locations: ['Montreal', 'Remote'], jobTypes: ['Full-time', 'Internship']
  } }); 
  assert.strictEqual(save.status, 200);

  const body = await (await api('/preferences', { token: annika.token })).json();
  assert.deepStrictEqual(body.preferences.titles, ['Web Developer', 'Data Analyst']); 
  assert.deepStrictEqual(body.preferences.locations, ['Montreal', 'Remote']);
  assert.deepStrictEqual(body.preferences.jobTypes, ['Full-time', 'Internship']);
});

test('preferences: editing replaces the old ones', async () => {
  const user = makeUser('Editor', 'jobseeker');
  await api('/preferences', { method: 'PUT', token: user.token, body: { titles: ['Designer'], jobTypes: ['Contract'] } });
  await api('/preferences', { method: 'PUT', token: user.token, body: { titles: ['Nurse'], locations: [], jobTypes: ['Part-time'] } });
  const { preferences } = await (await api('/preferences', { token: user.token })).json();
  assert.deepStrictEqual(preferences.titles, ['Nurse']);
  assert.deepStrictEqual(preferences.jobTypes, ['Part-time']);
});

test('preferences: nothing selected is rejected with a clear message', async () => {
  const res = await api('/preferences', { method: 'PUT', token: ursula.token, body: { titles: ['  '], locations: [], jobTypes: [] } });
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /choose at least one/);
  assert.strictEqual((await (await api('/preferences', { token: ursula.token })).json()).preferences, null); // nothing saved
});

test('preferences: an unknown job type or too many choices is rejected', async () => {
  const badType = await api('/preferences', { method: 'PUT', token: ursula.token, body: { jobTypes: ['Volunteer'] } });
  assert.strictEqual(badType.status, 400);
  const tooMany = await api('/preferences', { method: 'PUT', token: ursula.token, body: { titles: ['a', 'b', 'c', 'd', 'e', 'f'] } });
  assert.strictEqual(tooMany.status, 400);
  const notAList = await api('/preferences', { method: 'PUT', token: ursula.token, body: { titles: 'Web Developer' } });
  assert.strictEqual(notAList.status, 400);
});

// Job Seeker only  ------------------------------------------------------------

test('only a logged-in job seeker can see and change their own preferences and recommendations', async () => {
  assert.strictEqual((await api('/preferences')).status, 401);
  assert.strictEqual((await api('/recommendations')).status, 401);
  assert.strictEqual((await api('/preferences', { token: elsa.token })).status, 403); // recruiter
  assert.strictEqual((await api('/recommendations', { token: elsa.token })).status, 403);

  // Ursula only ever gets her own (empty) preferences, never Annika's
  const { preferences } = await (await api('/preferences', { token: ursula.token })).json();
  assert.strictEqual(preferences, null);
});

// Recommendations ------------------------------------------------------------------------

// Nothing on Account, ai not called
test('no preferences and no resume: asks to add them, and the AI is NOT called', async () => {
  const res = await api('/recommendations', { token: ursula.token });
  assert.strictEqual(res.status, 400);
  const body = await res.json();
  assert.strictEqual(body.code, 'missing_info');
  assert.match(body.error, /preferences or upload a resume/);
  assert.strictEqual(aiCalls.length, 0);
});

// When preferences and resume are included, Ai calls and answers
test('works with only a resume, and with only preferences', async () => {
  const resumeOnly = makeUser('ResumeOnly', 'jobseeker');
  giveResume(resumeOnly, 'Junior developer. JavaScript, Node.js, SQL.');
  const res1 = await (await api('/recommendations', { token: resumeOnly.token })).json();
  assert.deepStrictEqual(res1.basedOn, { preferences: false, resume: true });
  assert.strictEqual(aiCalls[0].preferences, null);
  assert.match(aiCalls[0].resume_text, /JavaScript/);

  const prefsOnly = makeUser('PrefsOnly', 'jobseeker');
  await api('/preferences', { method: 'PUT', token: prefsOnly.token, body: { titles: ['Designer'] } });
  const res2 = await (await api('/recommendations', { token: prefsOnly.token })).json();
  assert.deepStrictEqual(res2.basedOn, { preferences: true, resume: false });
  assert.strictEqual(aiCalls[1].resume_text, null);
  assert.deepStrictEqual(aiCalls[1].preferences.titles, ['Designer']);
});

// Jobs must be new and not previously applied to
test('only active jobs the seeker has not applied to are sent to the AI, newest first', async () => {
  giveResume(annika, 'Web developer with JavaScript and SQL.');
  await api('/recommendations', { token: annika.token });
  const sentIds = aiCalls[0].jobs.map(job => job.id);

  assert.deepStrictEqual(sentIds, [webDev.id, dataAnalyst.id, designer.id]);
  assert.ok(!sentIds.includes(closedJob.id), 'closed job was sent');
  assert.ok(!sentIds.includes(expiredJob.id), 'job past its deadline was sent');
  assert.ok(!sentIds.includes(appliedJob.id), 'already applied job was sent');
  // The AI never gets the user's name, email or id
  assert.ok(!JSON.stringify(aiCalls[0]).includes('annika@test.com'));
});

// Jobs that are repeats or have issues are dropped
test('the AI answer is checked: unknown or repeated jobs are dropped, best match first', async () => {
  aiReply = () => ({ status: 200, body: { recommendations: [
    { job_id: designer.id, match_score: 8, reason: 'You want contract work.' },
    { job_id: 99999, match_score: 10, reason: 'This job does not exist' }, // unknown job
    { job_id: webDev.id, match_score: 10, reason: 'You want to be a Web Developer.' },
    { job_id: webDev.id, match_score: 9, reason: 'Repeated' }, // repeated job
    { job_id: dataAnalyst.id, match_score: 7, reason: 'Partial match' }, // weaker match
    { job_id: appliedJob.id, match_score: 10, reason: 'Already applied' } // never sent
  ] } });

  const body = await (await api('/recommendations', { token: annika.token })).json();
  assert.deepStrictEqual(body.recommendations.map(r => r.jobId), [webDev.id, designer.id, dataAnalyst.id]);
  assert.deepStrictEqual(body.recommendations[0], {
    jobId: webDev.id, title: 'Web Developer', company: 'Boss', location: 'Montreal', type: 'Full-time',
    matchScore: 10, reason: 'You want to be a Web Developer.'
  });
});

// Top 10 recommendations are returned
test('at most 50 jobs are sent and at most 10 recommendations come back', async () => {
  const seeker = makeUser('ManyJobs', 'jobseeker');
  await api('/preferences', { method: 'PUT', token: seeker.token, body: { titles: ['Tester'] } });
  for (let i = 0; i < 55; i++) {
    createJob({ title: `Tester ${i}`, company: 'Boss', location: 'Montreal', postedAt: daysFromNow(0), recruiterId: elsa.id });
  }
  aiReply = (payload) => ({ status: 200, body: {
    recommendations: payload.jobs.map(job => ({ job_id: job.id, match_score: 9, reason: 'Tester role' }))
  } });

  const body = await (await api('/recommendations', { token: seeker.token })).json();
  assert.strictEqual(aiCalls[0].jobs.length, 50);
  assert.strictEqual(body.recommendations.length, 10);
});

// New preferences inputted changes the Ai recommendations
test('AI fails or is down: friendly error, nothing technical and no key', async () => {
  aiReply = () => ({ status: 502, body: { error: 'groq exploded, key gsk_secret' } });
  const failed = await api('/recommendations', { token: annika.token });
  assert.strictEqual(failed.status, 502);
  const text = await failed.text();
  assert.match(text, /couldn't load your recommendations/);
  assert.ok(!/gsk_|groq/i.test(text), 'technical details leaked');

  aiReply = () => ({ status: 200, body: 'not json at all' }); //no recommendations, no crash
  const nonsense = await api('/recommendations', { token: annika.token });
  assert.strictEqual(nonsense.status, 200);
  assert.deepStrictEqual((await nonsense.json()).recommendations, []);
});

test('refreshing after changing preferences uses the new preferences', async () => {
  await api('/preferences', { method: 'PUT', token: annika.token, body: { titles: ['Designer'], jobTypes: ['Contract'] } });
  await api('/recommendations', { token: annika.token });
  assert.deepStrictEqual(aiCalls[0].preferences, { titles: ['Designer'], locations: [], job_types: ['Contract'] });
});
