// application-history.test.js (Tara, US-20)
// Unit tests for US-20: a job seeker sees every application they submitted,
// newest first, and can open one to see its status changes with dates.
//   GET   /api/applications/mine
//   GET   /api/applications/:id/history
//   PATCH /api/applications/:id   (recruiter changes the status -> saved in the history)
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

// Adds an application straight into the database, with a chosen date and status
const insertApplication = db.prepare(
  'INSERT INTO applications (job_id, user_id, resume_name, resume_file, status, applied_at) VALUES (?, ?, ?, ?, ?, ?)');
function apply(job, seeker, appliedAt, status = 'Applied') {
  return insertApplication.run(job.id, seeker.id, 'cv.pdf', 'cv-copy.pdf', status, appliedAt).lastInsertRowid;
}

function setStatus(applicationId, status, token = recruiter.token) {
  return api(`/${applicationId}`, { method: 'PATCH', token, body: { status } });
}

async function historyOf(applicationId, token = sam.token) {
  const res = await api(`/${applicationId}/history`, { token });
  return { status: res.status, ...(await res.json()) };
}

// ===== TEST DATA ========================================================

const recruiter = makeUser('recruiter', 'recruiter');
const sam = makeUser('sam', 'jobseeker');
const other = makeUser('other', 'jobseeker');
const newbie = makeUser('newbie', 'jobseeker'); // never applied anywhere

function makeJob(title, company) {
  return createJob({
    recruiterId: recruiter.id, title, company, location: 'Montreal',
    type: 'Full-time', category: 'Technology', description: 'A job.'
  });
}
const backend = makeJob('Backend Developer', 'Acme');
const designer = makeJob('Designer', 'Globex');
const analyst = makeJob('Data Analyst', 'Initech');
const tester = makeJob('QA Tester', 'Umbrella');

// Added out of order on purpose, so the sorting is really tested.
// Two on the same day: the one added last comes first.
const octApp = apply(backend, sam, '2026-10-01');
const novApp = apply(designer, sam, '2026-11-10');
const sameDayFirst = apply(analyst, sam, '2026-10-20', 'Interview'); // status set before history existed
const sameDaySecond = apply(tester, sam, '2026-10-20');
apply(backend, other, '2026-11-11', 'Rejected'); // someone else's application

// ===== AT-20.1 the list shows title, company, date and status ============

test('AT-20.1 each application shows job title, company, submission date and status', async () => {
  const res = await api('/mine', { token: sam.token });
  assert.strictEqual(res.status, 200);
  const { applications } = await res.json();

  const designerApp = applications.find(a => a.id === novApp);
  assert.strictEqual(designerApp.jobTitle, 'Designer');
  assert.strictEqual(designerApp.company, 'Globex');
  assert.strictEqual(designerApp.appliedAt, '2026-11-10');
  assert.strictEqual(designerApp.status, 'Applied');
});

test('AT-20.1 the list only has the logged-in seeker\'s own applications', async () => {
  const { applications } = await (await api('/mine', { token: sam.token })).json();
  assert.strictEqual(applications.length, 4);
  assert.ok(applications.every(a => a.userId === sam.id));
});

test('AT-20.1 the list shows the current status after the recruiter changes it', async () => {
  const appId = apply(makeJob('Support Agent', 'Hooli'), other, '2026-11-01');
  await setStatus(appId, 'Offered');
  const { applications } = await (await api('/mine', { token: other.token })).json();
  assert.strictEqual(applications.find(a => a.id === appId).status, 'Offered');
});

// ===== AT-20.2 sorted by submission date, newest first ====================

test('AT-20.2 the list is sorted by submission date, newest first', async () => {
  const { applications } = await (await api('/mine', { token: sam.token })).json();
  assert.deepStrictEqual(applications.map(a => a.id), [novApp, sameDaySecond, sameDayFirst, octApp]);
});

// ===== AT-20.3 selecting an application shows its status changes ==========

test('AT-20.3 a new application has one step: Applied, on the day it was sent', async () => {
  const appId = apply(makeJob('Intern', 'Acme'), sam, '2026-11-12');
  const result = await historyOf(appId);
  assert.strictEqual(result.status, 200);
  assert.deepStrictEqual(result.history, [{ status: 'Applied', changedAt: '2026-11-12' }]);
});

test('AT-20.3 each status change is added in order, with its date', async () => {
  const before = Date.now();
  for (const status of ['Under Review', 'Interview', 'Offered']) {
    assert.strictEqual((await setStatus(octApp, status)).status, 200);
  }
  const { history } = await historyOf(octApp);

  assert.deepStrictEqual(history.map(step => step.status), ['Applied', 'Under Review', 'Interview', 'Offered']);
  assert.strictEqual(history[0].changedAt, '2026-10-01');
  history.slice(1).forEach(step => {
    const time = Date.parse(step.changedAt);
    assert.ok(time >= before - 1000 && time <= Date.now() + 1000, `${step.status} has today's date and time`);
  });
});

test('AT-20.3 saving the same status again does not add a step', async () => {
  const appId = apply(makeJob('Writer', 'Acme'), sam, '2026-11-05');
  await setStatus(appId, 'Interview');
  await setStatus(appId, 'Interview');
  const { history } = await historyOf(appId);
  assert.deepStrictEqual(history.map(step => step.status), ['Applied', 'Interview']);
});

test('AT-20.3 an application can go back to an earlier status', async () => {
  const appId = apply(makeJob('Editor', 'Acme'), sam, '2026-11-06');
  await setStatus(appId, 'Under Review');
  await setStatus(appId, 'Applied');
  const { history } = await historyOf(appId);
  assert.deepStrictEqual(history.map(step => step.status), ['Applied', 'Under Review', 'Applied']);
});

test('AT-20.3 a status set before the history existed is shown without a date', async () => {
  const { history } = await historyOf(sameDayFirst);
  assert.deepStrictEqual(history, [
    { status: 'Applied', changedAt: '2026-10-20' },
    { status: 'Interview', changedAt: null }
  ]);
});

test('AT-20.3 a refused status change (bad status, other recruiter) is not added', async () => {
  const appId = apply(makeJob('Cook', 'Acme'), sam, '2026-11-07');
  const otherRecruiter = makeUser('otherRecruiter', 'recruiter');
  assert.strictEqual((await setStatus(appId, 'Hired')).status, 400);
  assert.strictEqual((await setStatus(appId, 'Interview', otherRecruiter.token)).status, 403);
  const { history } = await historyOf(appId);
  assert.deepStrictEqual(history.map(step => step.status), ['Applied']);
});

test('AT-20.3 deleting the job also deletes the history (no leftover rows)', async () => {
  const job = makeJob('Temp', 'Acme');
  const appId = apply(job, sam, '2026-11-08');
  await setStatus(appId, 'Rejected');
  db.prepare('DELETE FROM jobs WHERE id = ?').run(job.id);
  const left = db.prepare('SELECT COUNT(*) AS n FROM application_status_history WHERE application_id = ?').get(appId);
  assert.strictEqual(left.n, 0);
});

// ===== AT-20.4 empty state ================================================

test('AT-20.4 a job seeker with no applications gets an empty list', async () => {
  const res = await api('/mine', { token: newbie.token });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual((await res.json()).applications, []);
});

// ===== Access rules =======================================================

// ===== US-14: Track job application status ================================

test('AT-14.1 a job seeker can retrieve all of their applications', async () => {
  const res = await api('/mine', { token: sam.token });
  assert.strictEqual(res.status, 200);

  const { applications } = await res.json();
  assert.ok(applications.length >= 4);
  assert.ok(applications.some(a => a.id === novApp));
  assert.ok(applications.some(a => a.id === octApp));
});

test('AT-14.2 each application includes its current status as text', async () => {
  const res = await api('/mine', { token: sam.token });
  const { applications } = await res.json();

  const designerApp = applications.find(a => a.id === novApp);
  assert.strictEqual(typeof designerApp.status, 'string');
  assert.strictEqual(designerApp.status, 'Applied');
});

test('AT-14.4 each application includes its submission date', async () => {
  const res = await api('/mine', { token: sam.token });
  const { applications } = await res.json();

  const designerApp = applications.find(a => a.id === novApp);
  assert.strictEqual(designerApp.appliedAt, '2026-11-10');
});

test('AT-14.5 each application includes its job posting information', async () => {
  const res = await api('/mine', { token: sam.token });
  const { applications } = await res.json();

  const designerApp = applications.find(a => a.id === novApp);
  assert.strictEqual(designerApp.jobId, designer.id);
  assert.strictEqual(designerApp.jobTitle, 'Designer');
});

test("AT-14.6 a job seeker cannot see another job seeker's applications", async () => {
  const res = await api('/mine', { token: sam.token });
  const { applications } = await res.json();

  assert.ok(applications.every(a => a.userId === sam.id));
  assert.ok(!applications.some(a => a.userId === other.id));
});

test('AT-14.6 a recruiter cannot access the job seeker application list (403)', async () => {
  const res = await api('/mine', { token: recruiter.token });
  assert.strictEqual(res.status, 403);
});

test('AT-14.6 a logged-out user cannot access the application list (401)', async () => {
  const res = await api('/mine');
  assert.strictEqual(res.status, 401);
});

test('AT-20.5 another job seeker cannot see the history (403)', async () => {
  assert.strictEqual((await historyOf(novApp, other.token)).status, 403);
});

test('the recruiter cannot use the job seeker\'s history route (403)', async () => {
  assert.strictEqual((await historyOf(novApp, recruiter.token)).status, 403);
});

test('logged out: the list and the history are refused (401)', async () => {
  assert.strictEqual((await api('/mine')).status, 401);
  assert.strictEqual((await api(`/${novApp}/history`)).status, 401);
});

test('an unknown application gives 404', async () => {
  assert.strictEqual((await historyOf(99999)).status, 404);
});
