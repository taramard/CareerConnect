// notifications.test.js (Elsa)

// Unit tests for Notifications and Reminders:
//   - recruiter gets new applicant when someone applies
//   - job seeker gets interview invitation or status update when the status changes
//   - deadline reminders for saved jobs, posting expiring reminders for recruiters
//   - applying after the deadline is blocked
//   - notifications are private and can be marked as read

// HOW TO RUN: open a terminal in the server folder and type: npm test
// (setup copied from Adila's recruiter-jobs.test.js)

process.env.DB_FILE = ':memory:'; // fake db for testing

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { createUser, getUserByEmail, createJob, addResume, db } = require('../db');
const { signToken } = require('../auth');

// Creates test server on random port
const app = express();
app.use(express.json());
app.use('/api/applications', require('../applications'));
app.use('/api', require('../notifications').router);
app.use('/api/candidates', require('../candidates'));
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;

// Applying copies the resume file, so we have a testresume
const UPLOADS = path.join(__dirname, '..', 'uploads');
const testFile = 'notifications-test-resume.pdf';
fs.writeFileSync(path.join(UPLOADS, testFile), '%PDF test');
test.after(() => {
  server.close();
  // Adila: delete the test resume and ONLY the copies made by this test
  // (they are listed in the test database). The old version deleted every
  // "application-" file in uploads, including real resumes of the app.
  const copies = db.prepare('SELECT resume_file AS file FROM applications').all().map(row => row.file);
  for (const file of [testFile, ...copies]) {
    fs.rmSync(path.join(UPLOADS, file), { force: true });
  }
});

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
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
}

// Returns notifications for a user
async function notificationsOf(user) {
  return (await api('/notifications', { token: user.token })).json();
}

// A date N days from today in Montreal, as Year-Month-Day
function daysFromNow(n) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());

  const year = Number(parts.find(p => p.type === 'year').value);
  const month = Number(parts.find(p => p.type === 'month').value);
  const day = Number(parts.find(p => p.type === 'day').value);

  const date = new Date(Date.UTC(year, month - 1, day + n));

  return date.toISOString().slice(0, 10);
}

// Test Data: 3 users, 4 jobs, 1 resume -----------------------------------------------------------------------

const elsa = makeUser('Elsa', 'recruiter');
const annie = makeUser('Annika', 'jobseeker');
const ursie = makeUser('Ursula', 'jobseeker');
const annieResume = addResume(annie.id, { originalName: 'annie_CV.pdf', storedName: testFile, size: 9 });
const ursieResume = addResume(ursie.id, { originalName: 'ursie_CV.pdf', storedName: 'ursie_test_resume.pdf', size: 9});

const devJob = createJob({ title: 'Web Dev', company: 'Boss', location: 'Montreal', recruiterId: elsa.id });
const soonJob = createJob({ title: 'Java Dev', company: 'Boss', location: 'Montreal', recruiterId: elsa.id, deadline: daysFromNow(2) });
const laterJob = createJob({ title: 'Data Analyst', company: 'Boss', location: 'Laval', recruiterId: elsa.id, deadline: daysFromNow(30) });
const threeDaysJob = createJob({ title: 'Three Day Job', company: 'Boss', location: 'Montreal', recruiterId: elsa.id, deadline: daysFromNow(3) });
const oneDayJob = createJob({ title: 'One Day Job', company: 'Boss', location: 'Montreal', recruiterId: elsa.id, deadline: daysFromNow(1) });
const pastJob = createJob({ title: 'Scuba Diver', company: 'Boss', location: 'Rigaud', recruiterId: elsa.id, deadline: daysFromNow(-2) });
 
// Tests ---------------------------------------------------------------------------------------------------
 
test('US-21 AT-21.1 applying sends the recruiter a new applicant notification', async () => {
  const res = await api('/applications', { method: 'POST', token: annie.token, body: { jobId: devJob.id, resumeId: annieResume.id } });
  assert.strictEqual(res.status, 201);
 
  const { notifications } = await notificationsOf(elsa);
  const n = notifications.find(item => item.type === 'new_applicant' && item.jobId === devJob.id);
  assert.ok(n, 'recruiter should have a new_applicant notification');
  assert.match(n.message, /Annika applied to Web Dev/);
});
 
test('US-21 AT-21.1 changing application status sends an interview notification', async () => {
  const application = (await (await api('/applications/mine', { token: annie.token })).json()).applications[0];
  await api(`/applications/${application.id}`, { method: 'PATCH', token: elsa.token, body: { status: 'Interview' } });
 
  const { notifications } = await notificationsOf(annie);
  assert.strictEqual(notifications[0].type, 'interview');
  assert.match(notifications[0].message, /Boss wants to interview you for Web Dev/);
});
 
test('US-21 AT-21.1 other status changes send one status update, and unchanged status sends nothing', async () => {
  const application = (await (await api('/applications/mine', { token: annie.token })).json()).applications[0];
  await api(`/applications/${application.id}`, { method: 'PATCH', token: elsa.token, body: { status: 'Offered' } });
  await api(`/applications/${application.id}`, { method: 'PATCH', token: elsa.token, body: { status: 'Offered' } }); // same again
 
  const { notifications } = await notificationsOf(annie);
  const updates = notifications.filter(n => n.type === 'status_update');
  assert.strictEqual(updates.length, 1, 'only one update for two identical changes');
  assert.match(updates[0].message, /is now: Offered/);
});
 
test('US-21 AT-21.2 recruiter invitation sends an interview notification to the candidate', async () => {
  const res = await api(`/candidates/${ursie.id}/invite`, {
    method: 'POST',
    token: elsa.token,
    body: { jobId: devJob.id }
  });

  assert.strictEqual(res.status, 201);

  const { notifications } = await notificationsOf(ursie);
  const invitation = notifications.find(
    n => n.type === 'interview' && n.jobId === devJob.id
  );

  assert.ok(invitation, 'candidate should receive an interview notification');
  assert.match(invitation.message, /Boss invited you to interview for Web Dev/);
});

// Deadline and Expiration Reminders -------------------------------------------------------------------
 
test('applying after the deadline is blocked', async () => {
  const res = await api('/applications', {
    method: 'POST',
    token: annie.token,
    body: { jobId: pastJob.id, resumeId: annieResume.id }
  });

  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /deadline/);
});
 
test('US-21 AT-21.3 a saved job closing in 2 days sends one deadline reminder', async () => {
  await api(`/saved-jobs/${soonJob.id}`, { method: 'POST', token: annie.token });
  await api(`/saved-jobs/${laterJob.id}`, { method: 'POST', token: annie.token }); // 30 days away, no reminder yet
  await api(`/saved-jobs/${threeDaysJob.id}`, { method: 'POST', token: annie.token }); // 3 days away, not yet due
  await api(`/saved-jobs/${oneDayJob.id}`, { method: 'POST', token: annie.token }); // 1 day away: the exact two-day reminder date was missed

  await notificationsOf(annie); // opening notifications twice
  const { notifications } = await notificationsOf(annie);
  const reminders = notifications.filter(n => n.type === 'deadline');
  assert.strictEqual(reminders.length, 1, '...still only one reminder');
  assert.strictEqual(reminders[0].jobId, soonJob.id);
  assert.ok(!reminders.some(n => n.jobId === threeDaysJob.id), 'no reminder is sent 3 days before the deadline');
  assert.ok(!reminders.some(n => n.jobId === oneDayJob.id), 'the reminder is not created 1 day before the deadline');
});

test('US-21 AT-21.3 no deadline reminder is sent for a saved job the user already applied to', async () => {
  const fresh = createJob({ title: 'Support', company: 'Boss', location: 'Laval', recruiterId: elsa.id, deadline: daysFromNow(1) });
  await api(`/saved-jobs/${fresh.id}`, { method: 'POST', token: annie.token });
  await api('/applications', { method: 'POST', token: annie.token, body: { jobId: fresh.id, resumeId: annieResume.id } });
 
  const { notifications } = await notificationsOf(annie);
  assert.ok(!notifications.some(n => n.type === 'deadline' && n.jobId === fresh.id));
});

test('recruiter gets only one posting expiring reminder for an open job closing soon', async () => {
  await notificationsOf(elsa);
  const { notifications } = await notificationsOf(elsa);
  const expiring = notifications.filter(n => n.type === 'expiring' && n.jobId === soonJob.id);
  assert.strictEqual(expiring.length, 1);
  assert.ok(!notifications.some(n => n.type === 'expiring' && n.jobId === laterJob.id), 'not for a job 30 days away');
});
 
// Saved Jobs and Privacy -------------------------------------------------------------------------------------
// Only job seekers can save jobs/unsave them
test('save or unsave works, and recruiters cannot save jobs', async () => {
  assert.strictEqual((await (await api(`/saved-jobs/${devJob.id}`, { token: ursie.token })).json()).saved, false);
  await api(`/saved-jobs/${devJob.id}`, { method: 'POST', token: ursie.token });
  assert.strictEqual((await (await api(`/saved-jobs/${devJob.id}`, { token: ursie.token })).json()).saved, true);
  await api(`/saved-jobs/${devJob.id}`, { method: 'DELETE', token: ursie.token });
  assert.strictEqual((await (await api(`/saved-jobs/${devJob.id}`, { token: ursie.token })).json()).saved, false);
 
  const res = await api(`/saved-jobs/${devJob.id}`, { method: 'POST', token: elsa.token });
  assert.strictEqual(res.status, 403);
});
 
// Privacy and Read Status --------------------------------------------------------------------------------------

// Notifications are private and must be logged in
test('US-21 AT-21.4 notifications need a login, and users only see their own', async () => {
  // Requests without a login must be rejected.
  assert.strictEqual((await api('/notifications')).status, 401);

  // Create a new user who has not received any notifications.
  const nobody = makeUser('Nora', 'jobseeker');

  // Nora should not see notifications belonging to Ursula or other users.
  const { notifications } = await notificationsOf(nobody);
  assert.strictEqual(notifications.length, 0);
});
 
// Marking as read
test('US-21 AT-21.4 marking notifications as read sets the unread count to 0', async () => {
  assert.ok((await notificationsOf(annie)).unread > 0);
  await api('/notifications/read', { method: 'PATCH', token: annie.token });
  assert.strictEqual((await notificationsOf(annie)).unread, 0);
});
