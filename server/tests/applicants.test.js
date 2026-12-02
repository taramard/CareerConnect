// applicants.test.js (Tara)
// Unit tests for US-13: a recruiter views the applicants of their posting and updates their status
//   - AT-13.1: the owner sees each applicant's name, application date and resume
//   - AT-13.2: a status change is visible to the job seeker (My Applications and a notification)
//   - AT-13.3: only the recruiter who owns the posting can view or manage its applicants
//   - AT-13.4: the recruiter can set each status, and a wrong status is refused
// The applicants page (list, dropdown, "Saved") is in the browser, so it is tested manually.
// Applying itself is tested in apply.test.js (US-12), so here the applications are added
// straight into the test database.

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { createUser, getUserByEmail, createJob, db } = require('../db');
const { signToken } = require('../auth');

const app = express();
app.use(express.json());
app.use('/api/applications', require('../applications'));
app.use('/api', require('../notifications').router);
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;

// Each application points to its own resume file in uploads (deleted after the tests).
const UPLOADS = path.join(__dirname, '..', 'uploads');
const testFiles = [];
test.after(() => {
  server.close();
  for (const file of testFiles) {
    fs.rmSync(path.join(UPLOADS, file), { force: true });
  }
});

function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, username, email, token: signToken(user) };
}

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

// ----- Test data -----

const recruiter = makeUser('applicantsrecruiter', 'recruiter');
const otherRecruiter = makeUser('applicantsother', 'recruiter');
const seeker = makeUser('applicantsseeker', 'jobseeker');
const secondSeeker = makeUser('applicantssecond', 'jobseeker');

function addJob(title = 'Web Developer') {
  return createJob({ title, company: 'Acme', location: 'Montreal', recruiterId: recruiter.id,
    description: 'Build pages', skills: ['html'] });
}

// Adds an application with its own resume file (createFile: false = the file is missing)
let fileNumber = 0;
function addApplication(job, user, { createFile = true } = {}) {
  const file = `applicants-test-${++fileNumber}.pdf`;
  testFiles.push(file);
  if (createFile) fs.writeFileSync(path.join(UPLOADS, file), '%PDF test');
  const id = db.prepare('INSERT INTO applications (job_id, user_id, resume_name, resume_file) VALUES (?, ?, ?, ?)')
    .run(job.id, user.id, `${user.username}_CV.pdf`, file).lastInsertRowid;
  return Number(id);
}

function listApplicants(jobId, token) {
  return api(`/applications/job/${jobId}`, { token });
}

function setStatus(applicationId, status, token = recruiter.token) {
  return api(`/applications/${applicationId}`, { method: 'PATCH', token, body: { status } });
}

function statusInDb(applicationId) {
  return db.prepare('SELECT status FROM applications WHERE id = ?').get(applicationId).status;
}

async function notificationsOf(user) {
  return (await (await api('/notifications', { token: user.token })).json()).notifications;
}

// ----- AT-13.1: list of applicants -----

test('AT-13.1: the owner sees each applicant with name, email, application date and resume', async () => {
  const job = addJob('List Job');
  addApplication(job, seeker);
  addApplication(job, secondSeeker);

  const res = await listApplicants(job.id, recruiter.token);
  assert.strictEqual(res.status, 200);
  const { applications } = await res.json();
  assert.deepStrictEqual(applications.map(a => a.applicantName).sort(), ['applicantssecond', 'applicantsseeker']);

  const today = db.prepare("SELECT date('now') AS d").get().d;
  const first = applications.find(a => a.applicantName === 'applicantsseeker');
  assert.strictEqual(first.applicantEmail, 'applicantsseeker@test.com');
  assert.strictEqual(first.appliedAt, today);
  assert.strictEqual(first.resumeName, 'applicantsseeker_CV.pdf');
  assert.strictEqual(first.status, 'Applied');
});

test('AT-13.1: the resume link downloads the applicant\'s resume with its original name', async () => {
  const job = addJob();
  const id = addApplication(job, seeker);
  const res = await api(`/applications/${id}/resume`, { token: recruiter.token });
  assert.strictEqual(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /applicantsseeker_CV\.pdf/);
  assert.strictEqual(await res.text(), '%PDF test');
});

test('AT-13.1: the resume link also works with ?token= (used by the link on the page)', async () => {
  const job = addJob();
  const id = addApplication(job, seeker);
  const res = await fetch(`${base}/applications/${id}/resume?token=${encodeURIComponent(recruiter.token)}`);
  assert.strictEqual(res.status, 200);
});

test('AT-13.1: a missing resume file gives a clear message (404), not an error page with the server path', async () => {
  const job = addJob();
  const id = addApplication(job, seeker, { createFile: false });
  const res = await api(`/applications/${id}/resume`, { token: recruiter.token });
  assert.strictEqual(res.status, 404);
  const body = await res.json();
  assert.match(body.error, /resume file for this application is missing/);
  assert.doesNotMatch(JSON.stringify(body), /uploads|ENOENT/);
});

test('AT-13.1: a posting with no applicants gives an empty list', async () => {
  const job = addJob('Empty Job');
  const body = await (await listApplicants(job.id, recruiter.token)).json();
  assert.deepStrictEqual(body.applications, []);
  assert.strictEqual(body.counts.total, 0);
});

test('AT-13.1: the list only has this posting\'s applicants', async () => {
  const job = addJob('Job A');
  const other = addJob('Job B');
  addApplication(job, seeker);
  addApplication(other, secondSeeker);
  const { applications } = await (await listApplicants(job.id, recruiter.token)).json();
  assert.deepStrictEqual(applications.map(a => a.applicantName), ['applicantsseeker']);
});

// ----- AT-13.2: the job seeker sees the change -----

test('AT-13.2: after a status change, My Applications shows the new status', async () => {
  const job = addJob('Visible Job');
  const id = addApplication(job, seeker);
  assert.strictEqual((await setStatus(id, 'Under Review')).status, 200);

  const { applications } = await (await api('/applications/mine', { token: seeker.token })).json();
  assert.strictEqual(applications.find(a => a.id === id).status, 'Under Review');
});

test('AT-13.2: the job seeker is notified of the new status', async () => {
  const job = addJob('Notify Job');
  const id = addApplication(job, seeker);
  await setStatus(id, 'Offered');
  const mine = (await notificationsOf(seeker)).filter(n => n.jobId === job.id);
  assert.strictEqual(mine.length, 1);
  assert.strictEqual(mine[0].type, 'status_update');
  assert.match(mine[0].message, /Notify Job at Acme is now: Offered/);
});

test('AT-13.2: moving to Interview sends an interview notification', async () => {
  const job = addJob('Interview Job');
  const id = addApplication(job, seeker);
  await setStatus(id, 'Interview');
  const mine = (await notificationsOf(seeker)).filter(n => n.jobId === job.id);
  assert.strictEqual(mine.length, 1);
  assert.strictEqual(mine[0].type, 'interview');
  assert.match(mine[0].message, /Acme wants to interview you for Interview Job/);
});

test('AT-13.2: saving the same status again sends no notification', async () => {
  const job = addJob();
  const id = addApplication(job, seeker);
  await setStatus(id, 'Rejected');
  await setStatus(id, 'Rejected');
  assert.strictEqual((await notificationsOf(seeker)).filter(n => n.jobId === job.id).length, 1);
});

test('AT-13.2: only the applicant is notified, not other job seekers', async () => {
  const job = addJob();
  const id = addApplication(job, seeker);
  addApplication(job, secondSeeker);
  await setStatus(id, 'Under Review');
  assert.ok(!(await notificationsOf(secondSeeker)).some(n => n.jobId === job.id));
});

// ----- AT-13.3: only the owner -----

test('AT-13.3: another recruiter cannot see the applicants (403)', async () => {
  const job = addJob();
  addApplication(job, seeker);
  assert.strictEqual((await listApplicants(job.id, otherRecruiter.token)).status, 403);
});

test('AT-13.3: a job seeker, even one who applied, cannot see the applicants (403)', async () => {
  const job = addJob();
  addApplication(job, seeker);
  assert.strictEqual((await listApplicants(job.id, seeker.token)).status, 403);
});

test('AT-13.3: another recruiter or the job seeker cannot change the status (403), and it stays the same', async () => {
  const job = addJob();
  const id = addApplication(job, seeker);
  assert.strictEqual((await setStatus(id, 'Offered', otherRecruiter.token)).status, 403);
  assert.strictEqual((await setStatus(id, 'Offered', seeker.token)).status, 403);
  assert.strictEqual(statusInDb(id), 'Applied');
  assert.ok(!(await notificationsOf(seeker)).some(n => n.jobId === job.id));
});

test('AT-13.3: another recruiter cannot download the applicant\'s resume (403)', async () => {
  const job = addJob();
  const id = addApplication(job, seeker);
  assert.strictEqual((await api(`/applications/${id}/resume`, { token: otherRecruiter.token })).status, 403);
  assert.strictEqual((await api(`/applications/${id}/resume`, { token: secondSeeker.token })).status, 403);
});

test('AT-13.3: logged out, the list, the status change and the resume are refused (401)', async () => {
  const job = addJob();
  const id = addApplication(job, seeker);
  assert.strictEqual((await listApplicants(job.id, null)).status, 401);
  assert.strictEqual((await setStatus(id, 'Offered', null)).status, 401);
  assert.strictEqual((await api(`/applications/${id}/resume`)).status, 401);
  assert.strictEqual(statusInDb(id), 'Applied');
});

test('AT-13.3: an unknown posting or application gives 404', async () => {
  assert.strictEqual((await listApplicants(999999, recruiter.token)).status, 404);
  assert.strictEqual((await listApplicants('abc', recruiter.token)).status, 404);
  assert.strictEqual((await setStatus(999999, 'Offered')).status, 404);
  assert.strictEqual((await api('/applications/999999/resume', { token: recruiter.token })).status, 404);
});

// ----- AT-13.4: updating the status -----

test('AT-13.4: the recruiter can set each of the five statuses', async () => {
  const job = addJob();
  const id = addApplication(job, seeker);
  for (const status of ['Under Review', 'Interview', 'Offered', 'Rejected', 'Applied']) {
    const res = await setStatus(id, status);
    assert.strictEqual(res.status, 200, status);
    assert.strictEqual((await res.json()).application.status, status);
    assert.strictEqual(statusInDb(id), status);
  }
});

test('AT-13.4: the new status shows in the applicant list and its counters', async () => {
  const job = addJob();
  const id = addApplication(job, seeker);
  addApplication(job, secondSeeker);
  await setStatus(id, 'Interview');
  const body = await (await listApplicants(job.id, recruiter.token)).json();
  assert.strictEqual(body.applications.find(a => a.id === id).status, 'Interview');
  assert.strictEqual(body.counts.Interview, 1);
  assert.strictEqual(body.counts.Applied, 1);
});

test('AT-13.4: a wrong, lowercase or missing status is refused (400) and nothing changes', async () => {
  const job = addJob();
  const id = addApplication(job, seeker);
  for (const status of ['Hired', 'interview', '', undefined]) {
    const res = await setStatus(id, status);
    assert.strictEqual(res.status, 400, String(status));
    assert.match((await res.json()).error, /Status must be one of/);
  }
  assert.strictEqual(statusInDb(id), 'Applied');
  assert.ok(!(await notificationsOf(seeker)).some(n => n.jobId === job.id));
});
