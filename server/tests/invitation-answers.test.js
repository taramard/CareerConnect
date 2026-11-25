// invitation-answers.test.js (Adila)
// Unit tests for US-25: a job seeker answering an interview invitation
// (GET /api/invitations/mine, POST /api/invitations/:id/accept and /decline).
//   AT-25.6: accepting sets the application to "Interview" and notifies the recruiter
//   AT-25.7: declining notifies the recruiter and changes no status
//   AT-25.8: only the invited job seeker can answer, and only once
//
// HOW TO RUN: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const fs = require('fs');
const path = require('path');
const { db, createUser, getUserByEmail, createJob, addResume } = require('../db');
const { signToken } = require('../auth');
const invitationsRouter = require('../invitations');

const app = express();
app.use(express.json());
app.use('/api/invitations', invitationsRouter);
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api/invitations`;

// The accept route copies the resume into uploads, so the test creates a tiny
// resume and removes it, and ONLY the copies made here (they are listed in the
// test database), when it is done.
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const resumeFile = 'test-answer-resume.pdf';
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.writeFileSync(path.join(UPLOADS_DIR, resumeFile), '%PDF-1.4 test');
test.after(() => {
  server.close();
  const copies = db.prepare('SELECT resume_file AS file FROM applications').all().map(row => row.file);
  for (const file of [resumeFile, ...copies]) {
    fs.rmSync(path.join(UPLOADS_DIR, file), { force: true });
  }
});

function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, token: signToken(user) };
}

function call(method, urlPath, { token } = {}) {
  return fetch(base + urlPath, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
}

// An invitation as the recruiter's invite button would have saved it
function makeInvitation(jobId, userId, recruiterId) {
  return Number(db.prepare('INSERT INTO invitations (job_id, user_id, recruiter_id) VALUES (?, ?, ?)')
    .run(jobId, userId, recruiterId).lastInsertRowid);
}

const statusOf = invitationId => db.prepare('SELECT status FROM invitations WHERE id = ?').get(invitationId).status;
const applicationsOf = userId => db.prepare('SELECT * FROM applications WHERE user_id = ?').all(userId);
const notificationsOf = userId => db.prepare('SELECT type, message FROM notifications WHERE user_id = ?').all(userId);

// ===== TEST DATA ========================================================

const alice = makeUser('alice', 'recruiter');
const jobA = createJob({ recruiterId: alice.id, title: 'Marketing Lead', company: 'Acme', location: 'Montreal' });
const jobB = createJob({ recruiterId: alice.id, title: 'Designer', company: 'Acme', location: 'Montreal' });
const jobC = createJob({ recruiterId: alice.id, title: 'Analyst', company: 'Acme', location: 'Montreal' });
const jobD = createJob({ recruiterId: alice.id, title: 'Writer', company: 'Acme', location: 'Montreal' });
const closedJob = createJob({ recruiterId: alice.id, title: 'Old Job', company: 'Acme', location: 'Montreal' });
db.prepare("UPDATE jobs SET status = 'closed' WHERE id = ?").run(closedJob.id);

const olivia = makeUser('olivia', 'jobseeker');
addResume(olivia.id, { originalName: 'olivia-cv.pdf', storedName: resumeFile, size: 13 });
db.prepare("INSERT INTO profiles (user_id, full_name) VALUES (?, 'Olivia Open')").run(olivia.id);

const nora = makeUser('nora', 'jobseeker');
addResume(nora.id, { originalName: 'nora-cv.pdf', storedName: 'test-answer-nora.pdf', size: 13 });

const noResume = makeUser('noresume', 'jobseeker');
const applied = makeUser('applied', 'jobseeker');
addResume(applied.id, { originalName: 'applied-cv.pdf', storedName: 'test-answer-applied.pdf', size: 13 });

// ===== AT-25.6: accepting ===============================================

test('AT-25.6: accepting creates an application with status Interview and tells the recruiter', async () => {
  const invitationId = makeInvitation(jobA.id, olivia.id, alice.id);

  const res = await call('POST', `/${invitationId}/accept`, { token: olivia.token });
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await res.json()).invitation.status, 'accepted');
  assert.strictEqual(statusOf(invitationId), 'accepted');

  const applications = applicationsOf(olivia.id);
  assert.strictEqual(applications.length, 1);
  assert.strictEqual(applications[0].job_id, jobA.id);
  assert.strictEqual(applications[0].status, 'Interview');
  // it uses the default resume, copied for the recruiter like a normal application
  assert.strictEqual(applications[0].resume_name, 'olivia-cv.pdf');
  assert.ok(applications[0].resume_file.startsWith('application-'));
  assert.ok(fs.existsSync(path.join(UPLOADS_DIR, applications[0].resume_file)));

  // the step is in the status history (Tara's table)
  const history = db.prepare('SELECT status FROM application_status_history WHERE application_id = ?').all(applications[0].id);
  assert.strictEqual(history.length, 1);
  assert.strictEqual(history[0].status, 'Interview');

  const notifications = notificationsOf(alice.id);
  assert.strictEqual(notifications.length, 1);
  assert.strictEqual(notifications[0].type, 'new_applicant');
  assert.ok(notifications[0].message.startsWith('Olivia Open accepted your invitation to interview for Marketing Lead.'));
});

test('AT-25.6: accepting when they already applied only moves the application to Interview', async () => {
  db.prepare('INSERT INTO applications (job_id, user_id, resume_name, resume_file) VALUES (?, ?, ?, ?)')
    .run(jobB.id, applied.id, 'applied-cv.pdf', resumeFile);
  const invitationId = makeInvitation(jobB.id, applied.id, alice.id);

  const res = await call('POST', `/${invitationId}/accept`, { token: applied.token });
  assert.strictEqual(res.status, 200);

  const applications = applicationsOf(applied.id);
  assert.strictEqual(applications.length, 1);          // no second application
  assert.strictEqual(applications[0].status, 'Interview');
});

test("AT-25.3: GET /mine lists the job seeker's invitations with their status", async () => {
  const res = await call('GET', '/mine', { token: olivia.token });
  assert.strictEqual(res.status, 200);
  const { invitations } = await res.json();
  assert.strictEqual(invitations.length, 1);
  assert.strictEqual(invitations[0].jobId, jobA.id);
  assert.strictEqual(invitations[0].status, 'accepted');

  // another job seeker sees none of them
  const other = await (await call('GET', '/mine', { token: nora.token })).json();
  assert.strictEqual(other.invitations.length, 0);
});

// ===== AT-25.7: declining ===============================================

test('AT-25.7: declining tells the recruiter and creates no application', async () => {
  const before = notificationsOf(alice.id).length;
  const invitationId = makeInvitation(jobC.id, nora.id, alice.id);

  const res = await call('POST', `/${invitationId}/decline`, { token: nora.token });
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await res.json()).invitation.status, 'declined');
  assert.strictEqual(statusOf(invitationId), 'declined');
  assert.strictEqual(applicationsOf(nora.id).length, 0);

  const notifications = notificationsOf(alice.id);
  assert.strictEqual(notifications.length, before + 1);
  assert.strictEqual(notifications[notifications.length - 1].message, 'nora declined your invitation to interview for Analyst.');
});

test('AT-25.7: declining leaves an existing application status as it was', async () => {
  db.prepare('INSERT INTO applications (job_id, user_id, resume_name, resume_file) VALUES (?, ?, ?, ?)')
    .run(jobD.id, nora.id, 'nora-cv.pdf', resumeFile);
  const invitationId = makeInvitation(jobD.id, nora.id, alice.id);

  const res = await call('POST', `/${invitationId}/decline`, { token: nora.token });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(applicationsOf(nora.id).find(a => a.job_id === jobD.id).status, 'Applied');
});

// ===== AT-25.8: who can answer, and when ================================

test('AT-25.8: another job seeker cannot answer someone else\'s invitation', async () => {
  const invitationId = makeInvitation(jobB.id, noResume.id, alice.id);
  const res = await call('POST', `/${invitationId}/accept`, { token: olivia.token });
  assert.strictEqual(res.status, 403);
  assert.strictEqual(statusOf(invitationId), 'pending');
  assert.strictEqual(applicationsOf(olivia.id).length, 1); // only the one from the first test
});

test('AT-25.8: an invitation can be answered only once', async () => {
  const [accepted] = db.prepare("SELECT id FROM invitations WHERE status = 'accepted'").all();
  assert.strictEqual((await call('POST', `/${accepted.id}/accept`, { token: olivia.token })).status, 409);
  assert.strictEqual((await call('POST', `/${accepted.id}/decline`, { token: olivia.token })).status, 409);
});

test('AT-25.8: recruiters and logged-out visitors cannot answer', async () => {
  const invitationId = makeInvitation(jobA.id, noResume.id, alice.id);
  assert.strictEqual((await call('POST', `/${invitationId}/accept`, { token: alice.token })).status, 403);
  assert.strictEqual((await call('POST', `/${invitationId}/accept`)).status, 401);
  assert.strictEqual((await call('GET', '/mine')).status, 401);
  assert.strictEqual((await call('GET', '/mine', { token: alice.token })).status, 403);
});

test('AT-25.8: an unknown invitation is 404 and a bad id is 400', async () => {
  assert.strictEqual((await call('POST', '/9999/accept', { token: olivia.token })).status, 404);
  assert.strictEqual((await call('POST', '/abc/decline', { token: olivia.token })).status, 400);
});

test('AT-25.6: accepting is refused when the job is closed or the resume is missing', async () => {
  const closedInvitation = makeInvitation(closedJob.id, olivia.id, alice.id);
  assert.strictEqual((await call('POST', `/${closedInvitation}/accept`, { token: olivia.token })).status, 400);
  assert.strictEqual(statusOf(closedInvitation), 'pending');

  const [noResumeInvitation] = db.prepare('SELECT id FROM invitations WHERE user_id = ?').all(noResume.id);
  assert.strictEqual((await call('POST', `/${noResumeInvitation.id}/accept`, { token: noResume.token })).status, 400);
  assert.strictEqual(statusOf(noResumeInvitation.id), 'pending');
  assert.strictEqual(applicationsOf(noResume.id).length, 0);
});