// invitations.test.js (Adila)
// Unit tests for US-25: a recruiter inviting a job seeker to interview
// (POST /api/candidates/:userId/invite and GET /api/candidates/:userId/invitation).
//   AT-25.3: an invitation sends a notification to the candidate
//   AT-25.4: the same candidate cannot be invited twice for the same job
//   AT-25.5: invitations that are not allowed are refused
//
// HOW TO RUN: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const { db, createUser, getUserByEmail, createJob, addResume } = require('../db');
const { signToken } = require('../auth');
const candidatesRouter = require('../candidates');

const app = express();
app.use(express.json());
app.use('/api/candidates', candidatesRouter);
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api/candidates`;
test.after(() => server.close());

function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, token: signToken(user) };
}

function invite(userId, jobId, { token } = {}) {
  return fetch(`${base}/${userId}/invite`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jobId })
  });
}

function invitationState(userId, jobId, { token } = {}) {
  return fetch(`${base}/${userId}/invitation?job=${jobId}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
}

// Fake resume row (the invitation does not open the file, it only checks one exists)
function giveResume(userId, name) {
  addResume(userId, { originalName: `${name}.pdf`, storedName: `test-invite-${name}.pdf`, size: 10 });
}

function setVisibility(userId, visibility) {
  db.prepare("INSERT INTO profiles (user_id, full_name, visibility) VALUES (?, '', ?)").run(userId, visibility);
}

const notificationsOf = userId =>
  db.prepare('SELECT type, message, job_id AS jobId FROM notifications WHERE user_id = ?').all(userId);

// ===== TEST DATA ========================================================

const alice = makeUser('alice', 'recruiter');
const bob = makeUser('bob', 'recruiter');

const aliceJob = createJob({ recruiterId: alice.id, title: 'Marketing Lead', company: 'Acme', location: 'Montreal' });
const bobJob = createJob({ recruiterId: bob.id, title: 'Designer', company: 'Bobco', location: 'Laval' });
const closedJob = createJob({ recruiterId: alice.id, title: 'Old Job', company: 'Acme', location: 'Montreal' });
db.prepare("UPDATE jobs SET status = 'closed' WHERE id = ?").run(closedJob.id);

const olivia = makeUser('olivia', 'jobseeker');  giveResume(olivia.id, 'olivia');
const nora = makeUser('nora', 'jobseeker');      giveResume(nora.id, 'nora');
const hugo = makeUser('hugo', 'jobseeker');      giveResume(hugo.id, 'hugo');   setVisibility(hugo.id, 'hidden');
const ana = makeUser('ana', 'jobseeker');        giveResume(ana.id, 'ana');
const noResume = makeUser('noresume', 'jobseeker');

db.prepare('INSERT INTO applications (job_id, user_id, resume_name, resume_file) VALUES (?, ?, ?, ?)')
  .run(aliceJob.id, ana.id, 'cv.pdf', 'test-invite-ana.pdf');

// ===== AT-25.3: the candidate is notified ===============================

test('AT-25.3: inviting a candidate saves the invitation and notifies them', async () => {
  const res = await invite(olivia.id, aliceJob.id, { token: alice.token });
  assert.strictEqual(res.status, 201);
  const { invitation } = await res.json();
  assert.strictEqual(invitation.status, 'pending');

  const notifications = notificationsOf(olivia.id);
  assert.strictEqual(notifications.length, 1);
  assert.strictEqual(notifications[0].type, 'interview');
  assert.strictEqual(notifications[0].message, 'Acme invited you to interview for Marketing Lead.');
  assert.strictEqual(notifications[0].jobId, aliceJob.id);
});

test('AT-25.3: the profile page can see that the candidate was invited', async () => {
  const state = await (await invitationState(olivia.id, aliceJob.id, { token: alice.token })).json();
  assert.strictEqual(state.applied, false);
  assert.strictEqual(state.invitation.status, 'pending');

  const other = await (await invitationState(nora.id, aliceJob.id, { token: alice.token })).json();
  assert.strictEqual(other.invitation, null);
});

test('AT-25.3: the profile page is told when the candidate already applied', async () => {
  const state = await (await invitationState(ana.id, aliceJob.id, { token: alice.token })).json();
  assert.strictEqual(state.applied, true);
});

// ===== AT-25.4: no second invitation ====================================

test('AT-25.4: the same candidate cannot be invited twice for the same job', async () => {
  const res = await invite(olivia.id, aliceJob.id, { token: alice.token });
  assert.strictEqual(res.status, 409);
  assert.strictEqual(notificationsOf(olivia.id).length, 1); // still only one notification
});

// ===== AT-25.5: refused invitations =====================================

test('AT-25.5: a hidden profile cannot be invited', async () => {
  const res = await invite(hugo.id, aliceJob.id, { token: alice.token });
  assert.strictEqual(res.status, 403);
  assert.strictEqual(notificationsOf(hugo.id).length, 0);
});

test('AT-25.5: a candidate without a resume cannot be invited', async () => {
  const res = await invite(noResume.id, aliceJob.id, { token: alice.token });
  assert.strictEqual(res.status, 400);
});

test('AT-25.5: a candidate who already applied cannot be invited', async () => {
  const res = await invite(ana.id, aliceJob.id, { token: alice.token });
  assert.strictEqual(res.status, 409);
});

test("AT-25.5: a recruiter cannot invite for another recruiter's job", async () => {
  const res = await invite(nora.id, bobJob.id, { token: alice.token });
  assert.strictEqual(res.status, 403);
  assert.strictEqual(notificationsOf(nora.id).length, 0);
});

test('AT-25.5: a closed job posting cannot be used for invitations', async () => {
  const res = await invite(nora.id, closedJob.id, { token: alice.token });
  assert.strictEqual(res.status, 400);
});

test('AT-25.5: an unknown job is a 404 and a missing job is a 400', async () => {
  assert.strictEqual((await invite(nora.id, 9999, { token: alice.token })).status, 404);
  assert.strictEqual((await invite(nora.id, undefined, { token: alice.token })).status, 400);
});

test('AT-25.5: an unknown candidate is a 404', async () => {
  const res = await invite(9999, aliceJob.id, { token: alice.token });
  assert.strictEqual(res.status, 404);
});

test('AT-25.5: a job seeker cannot send invitations', async () => {
  const res = await invite(nora.id, aliceJob.id, { token: olivia.token });
  assert.strictEqual(res.status, 403);
});

test('AT-25.5: a logged-out visitor cannot send invitations', async () => {
  const res = await invite(nora.id, aliceJob.id);
  assert.strictEqual(res.status, 401);
});

test('AT-25.5: nothing was saved by the refused invitations', () => {
  const rows = db.prepare('SELECT user_id AS userId FROM invitations').all();
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].userId, olivia.id);
});