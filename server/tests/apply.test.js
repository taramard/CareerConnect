// apply.test.js (Tara)
// Unit tests for US-12: applying to a job posting (POST /api/applications)
//   - AT-12.1: a job seeker opens a posting and applies with one of their resumes
//   - AT-12.2: applying is blocked when the resume is missing
//   - AT-12.3: the recruiter who owns the posting is notified
//   - AT-12.4: closed, missing and past-deadline postings cannot be applied to
//   - AT-12.5: a job seeker cannot apply twice to the same posting
//   - AT-12.6: only logged-in job seekers can apply
// The Apply section and the confirm checkbox are in the browser, so they are tested manually.

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { createUser, getUserByEmail, createJob, closeJob, addResume, db } = require('../db');
const { signToken } = require('../auth');

const app = express();
app.use(express.json());
app.use('/api/jobs', require('../jobSearch'));
app.use('/api/applications', require('../applications'));
app.use('/api', require('../notifications').router);
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;

// Applying copies the resume file, so a test resume file is needed in uploads.
const UPLOADS = path.join(__dirname, '..', 'uploads');
// Each resume needs its own file name (stored_name is unique).
const testFile = 'apply-test-resume.pdf';
const otherFile = 'apply-test-resume-other.pdf';
const newFile = 'apply-test-resume-new.pdf';
for (const file of [testFile, otherFile, newFile]) {
  fs.writeFileSync(path.join(UPLOADS, file), '%PDF test');
}
test.after(() => {
  server.close();
  // Delete the test resume and ONLY the copies made by this test (listed in the test database).
  const copies = db.prepare('SELECT resume_file AS file FROM applications').all().map(row => row.file);
  for (const file of [testFile, otherFile, newFile, ...copies]) {
    fs.rmSync(path.join(UPLOADS, file), { force: true });
  }
});

function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, token: signToken(user) };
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

// A date N days from today, as Year-Month-Day in the local time zone (same as the server)
function localDate(daysFromToday) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// ----- Test data -----

const recruiter = makeUser('applyrecruiter', 'recruiter');
const seeker = makeUser('applyseeker', 'jobseeker');
const noResumeSeeker = makeUser('noresume', 'jobseeker');
const otherSeeker = makeUser('otherseeker', 'jobseeker');

const resume = addResume(seeker.id, { originalName: 'my_CV.pdf', storedName: testFile, size: 9 });
const otherResume = addResume(otherSeeker.id, { originalName: 'other_CV.pdf', storedName: otherFile, size: 9 });
const lostFileResume = addResume(otherSeeker.id, { originalName: 'lost_CV.pdf', storedName: 'apply-test-missing.pdf', size: 9 });

function addJob(fields = {}) {
  return createJob({ title: 'Web Developer', company: 'Acme', location: 'Montreal', recruiterId: recruiter.id,
    description: 'Build pages', skills: ['html', 'css'], ...fields });
}

function apply(user, jobId, resumeId) {
  return api('/applications', { method: 'POST', token: user && user.token, body: { jobId, resumeId } });
}

function countApplications(jobId) {
  return db.prepare('SELECT COUNT(*) AS n FROM applications WHERE job_id = ?').get(jobId).n;
}

async function notificationsOf(user) {
  return (await (await api('/notifications', { token: user.token })).json()).notifications;
}

// ----- AT-12.1: open a posting and apply -----

test('AT-12.1: a posting opened from the listings shows its details', async () => {
  const job = addJob({ title: 'Details Job', description: 'All about the job', salary: '$60,000' });
  const res = await api(`/jobs/${job.id}`);
  assert.strictEqual(res.status, 200);
  const { job: shown } = await res.json();
  assert.strictEqual(shown.title, 'Details Job');
  assert.strictEqual(shown.description, 'All about the job');
  assert.deepStrictEqual(shown.skills.sort(), ['css', 'html']);
  assert.strictEqual(shown.status, 'open');
});

test('AT-12.1: a job seeker applies with their resume (201) and gets a confirmation', async () => {
  const job = addJob({ company: 'Globex' });
  const res = await apply(seeker, job.id, resume.id);
  assert.strictEqual(res.status, 201);
  const body = await res.json();
  assert.match(body.message, /Globex will receive your name, email and resume/);
  assert.strictEqual(body.application.status, 'Applied');
  assert.strictEqual(body.application.jobId, job.id);
  assert.strictEqual(body.application.resumeName, 'my_CV.pdf');
});

test('AT-12.1: the application shows in My Applications and on the recruiter\'s applicant list', async () => {
  const job = addJob({ title: 'Listed Job' });
  await apply(seeker, job.id, resume.id);

  const mine = await (await api('/applications/mine', { token: seeker.token })).json();
  assert.ok(mine.applications.some(a => a.jobId === job.id && a.jobTitle === 'Listed Job'));

  const applicants = await (await api(`/applications/job/${job.id}`, { token: recruiter.token })).json();
  assert.strictEqual(applicants.applications.length, 1);
  assert.strictEqual(applicants.applications[0].applicantName, 'applyseeker');
});

test('AT-12.1: the resume is copied, so the recruiter can download it', async () => {
  const job = addJob();
  const { application } = await (await apply(seeker, job.id, resume.id)).json();
  const file = db.prepare('SELECT resume_file AS file FROM applications WHERE id = ?').get(application.id).file;
  assert.notStrictEqual(file, testFile);
  assert.ok(fs.existsSync(path.join(UPLOADS, file)));

  const download = await api(`/applications/${application.id}/resume`, { token: recruiter.token });
  assert.strictEqual(download.status, 200);
});

// ----- AT-12.2: missing resume -----

test('AT-12.2: a job seeker with no resume cannot apply (404) and nothing is saved', async () => {
  const job = addJob();
  const res = await apply(noResumeSeeker, job.id, undefined);
  assert.strictEqual(res.status, 404);
  assert.match((await res.json()).error, /Resume not found/);
  assert.strictEqual(countApplications(job.id), 0);
});

test('AT-12.2: a job seeker cannot apply with someone else\'s resume (404)', async () => {
  const job = addJob();
  const res = await apply(seeker, job.id, otherResume.id);
  assert.strictEqual(res.status, 404);
  assert.strictEqual(countApplications(job.id), 0);
});

test('AT-12.2: a resume whose file is missing is refused with a clear message (404), not a crash', async () => {
  const job = addJob();
  const res = await apply(otherSeeker, job.id, lostFileResume.id);
  assert.strictEqual(res.status, 404);
  assert.match((await res.json()).error, /upload it again/);
  assert.strictEqual(countApplications(job.id), 0);
});

test('AT-12.2: after uploading a resume, the same job seeker can apply', async () => {
  const job = addJob();
  assert.strictEqual((await apply(noResumeSeeker, job.id, undefined)).status, 404);
  const newResume = addResume(noResumeSeeker.id, { originalName: 'new_CV.pdf', storedName: newFile, size: 9 });
  assert.strictEqual((await apply(noResumeSeeker, job.id, newResume.id)).status, 201);
});

// ----- AT-12.3: recruiter is notified -----

test('AT-12.3: the recruiter who owns the posting is notified of the new application', async () => {
  const job = addJob({ title: 'Notify Job' });
  await apply(seeker, job.id, resume.id);
  const mine = (await notificationsOf(recruiter)).filter(n => n.jobId === job.id);
  assert.strictEqual(mine.length, 1);
  assert.strictEqual(mine[0].type, 'new_applicant');
  assert.match(mine[0].message, /applyseeker applied to Notify Job/);
});

test('AT-12.3: only the owner is notified, not the job seeker or other recruiters', async () => {
  const otherRecruiter = makeUser('otherrecruiter', 'recruiter');
  const job = addJob();
  await apply(seeker, job.id, resume.id);
  assert.ok(!(await notificationsOf(otherRecruiter)).some(n => n.jobId === job.id));
  assert.ok(!(await notificationsOf(seeker)).some(n => n.jobId === job.id));
});

test('AT-12.3: a posting with no recruiter (sample job) still accepts the application', async () => {
  const job = addJob({ recruiterId: null });
  assert.strictEqual((await apply(seeker, job.id, resume.id)).status, 201);
});

// ----- AT-12.4: closed, missing and past-deadline postings -----

test('AT-12.4: a closed posting cannot be applied to (400) and nothing is saved', async () => {
  const job = addJob();
  closeJob(job.id);
  const res = await apply(seeker, job.id, resume.id);
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /closed/);
  assert.strictEqual(countApplications(job.id), 0);
});

test('AT-12.4: a posting that does not exist (deleted) cannot be applied to (404)', async () => {
  assert.strictEqual((await apply(seeker, 999999, resume.id)).status, 404);
  assert.strictEqual((await apply(seeker, 'abc', resume.id)).status, 404);
});

test('AT-12.4: a posting whose deadline has passed cannot be applied to (400)', async () => {
  const job = addJob({ deadline: localDate(-1) });
  const res = await apply(seeker, job.id, resume.id);
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /deadline/);
});

test('AT-12.4: a posting can still be applied to on its deadline day', async () => {
  const job = addJob({ deadline: localDate(0) });
  assert.strictEqual((await apply(seeker, job.id, resume.id)).status, 201);
});

// ----- AT-12.5: no applying twice -----

test('AT-12.5: applying twice to the same posting is refused (409) and only one application is saved', async () => {
  const job = addJob();
  assert.strictEqual((await apply(seeker, job.id, resume.id)).status, 201);
  const again = await apply(seeker, job.id, resume.id);
  assert.strictEqual(again.status, 409);
  assert.match((await again.json()).error, /already applied/);
  assert.strictEqual(countApplications(job.id), 1);
});

test('AT-12.5: a second application does not notify the recruiter again', async () => {
  const job = addJob();
  await apply(seeker, job.id, resume.id);
  await apply(seeker, job.id, resume.id);
  assert.strictEqual((await notificationsOf(recruiter)).filter(n => n.jobId === job.id).length, 1);
});

test('AT-12.5: two job seekers can both apply to the same posting', async () => {
  const job = addJob();
  assert.strictEqual((await apply(seeker, job.id, resume.id)).status, 201);
  assert.strictEqual((await apply(otherSeeker, job.id, otherResume.id)).status, 201);
  assert.strictEqual(countApplications(job.id), 2);
});

// ----- AT-12.6: who can apply -----

test('AT-12.6: applying without logging in is refused (401)', async () => {
  const job = addJob();
  assert.strictEqual((await apply(null, job.id, resume.id)).status, 401);
  assert.strictEqual(countApplications(job.id), 0);
});

test('AT-12.6: a recruiter cannot apply to a job (403)', async () => {
  const job = addJob();
  assert.strictEqual((await apply(recruiter, job.id, resume.id)).status, 403);
  assert.strictEqual(countApplications(job.id), 0);
});
