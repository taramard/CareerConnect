// recruiter-profile.test.js (Adila)
// Unit tests for the recruiter profile page (US-17): reading and saving a recruiter's username and company name
// (GET and PUT /api/recruiter-profile/:userId in resume_b.js).

// Run with: npm test (in the server folder).

// IMPORTANT: Uses a temporary in-memory database instead of the real careerconnect.db.
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const { createUser, getUserByEmail } = require('../db');
const { signToken } = require('../auth');
const fs = require('node:fs');
const path = require('node:path');
const app = require('../resume_b'); // exports the app without opening port 3001

// Test server on a random free port.
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api/recruiter-profile`;
test.after(() => server.close());

// Creates a user in the test database; gives back their email and login token.
function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  return { email, token: signToken(getUserByEmail(email)) };
}

// The profile routes use the user's email in the URL.
function api(email, { method = 'GET', token, body } = {}) {
  return fetch(`${base}/${encodeURIComponent(email)}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
}

const alice = makeUser('alice', 'recruiter');
const bob = makeUser('bob', 'recruiter');
const sam = makeUser('sam', 'jobseeker');

// ===== AT-17.1: the recruiter profile is a separate page =================

test('AT-17.1 the recruiter profile has its own page, without the job-seeker resume upload', () => {
  const publicDir = path.join(__dirname, '..', '..', 'public');
  const recruiterPage = fs.readFileSync(path.join(publicDir, 'recruiter-profile.html'), 'utf8');
  const seekerPage = fs.readFileSync(path.join(publicDir, 'profile.html'), 'utf8');
  assert.ok(recruiterPage.includes('id="company-name"'));   // recruiter-only field
  assert.ok(!recruiterPage.includes('type="file"'));        // no resume upload
  assert.ok(seekerPage.includes('type="file"'));            // the job-seeker page has it
});

test('AT-17.1 a job seeker cannot read a recruiter profile (403)', async () => {
  const res = await api(sam.email, { token: sam.token });
  assert.strictEqual(res.status, 403);
});

test('AT-17.1 a job seeker cannot save a recruiter profile (403)', async () => {
  const res = await api(sam.email, {
    method: 'PUT', token: sam.token, body: { companyName: 'Not a recruiter' }
  });
  assert.strictEqual(res.status, 403);
});

// ===== AT-17.2: the page shows the company name and the contact email ====

test('AT-17.2 the profile returns the username, the contact email and no company name at first', async () => {
  const res = await api(alice.email, { token: alice.token });
  const data = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.username, 'alice');
  assert.strictEqual(data.email, alice.email);
  assert.strictEqual(data.companyName, null);
});

test('AT-17.2 the saved company name shows up in the profile', async () => {
  await api(alice.email, { method: 'PUT', token: alice.token, body: { companyName: 'Acme Corp' } });
  const res = await api(alice.email, { token: alice.token });
  assert.strictEqual((await res.json()).companyName, 'Acme Corp');
});

test('AT-17.2 a profile with no account behind the token is not found (404)', async () => {
  // a valid recruiter token whose email has no account in the database
  const ghost = { email: 'ghost@test.com', token: signToken({ id: 999, email: 'ghost@test.com', account_type: 'recruiter' }) };
  const res = await api(ghost.email, { token: ghost.token });
  assert.strictEqual(res.status, 404);
});

// ===== AT-17.3: a recruiter can edit the username and the company name ===

test('AT-17.3 saving the company name trims it and GET shows it', async () => {
  const putRes = await api(alice.email, {
    method: 'PUT', token: alice.token, body: { companyName: '  Acme Corp  ' }
  });
  assert.strictEqual(putRes.status, 200);
  assert.strictEqual((await putRes.json()).companyName, 'Acme Corp');

  const getRes = await api(alice.email, { token: alice.token });
  assert.strictEqual((await getRes.json()).companyName, 'Acme Corp');
});

test('AT-17.3 saving the username changes it and keeps the company name', async () => {
  const res = await api(alice.email, {
    method: 'PUT', token: alice.token, body: { username: 'Alice Recruiter' }
  });
  const data = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.username, 'Alice Recruiter');
  assert.strictEqual(data.companyName, 'Acme Corp'); // company name is untouched
});

test('AT-17.3 an empty username is rejected (400)', async () => {
  const res = await api(alice.email, {
    method: 'PUT', token: alice.token, body: { username: '   ' }
  });
  assert.strictEqual(res.status, 400);
});

test('AT-17.3 a username or company name that is not text is rejected (400)', async () => {
  const res1 = await api(alice.email, { method: 'PUT', token: alice.token, body: { username: 123 } });
  assert.strictEqual(res1.status, 400);
  const res2 = await api(alice.email, { method: 'PUT', token: alice.token, body: { companyName: { a: 1 } } });
  assert.strictEqual(res2.status, 400);
});

// ===== AT-17.4: a recruiter can only view and edit their own profile =====

test('AT-17.4 reading a profile without a token is refused (401)', async () => {
  const res = await api(alice.email);
  assert.strictEqual(res.status, 401);
});

test('AT-17.4 saving a profile without a token is refused (401)', async () => {
  const res = await api(alice.email, { method: 'PUT', body: { companyName: 'No token' } });
  assert.strictEqual(res.status, 401);
});

test("AT-17.4 reading another recruiter's profile is refused (403)", async () => {
  const res = await api(alice.email, { token: bob.token });
  assert.strictEqual(res.status, 403);
});

test("AT-17.4 saving another recruiter's profile is refused (403) and nothing changes", async () => {
  const res = await api(alice.email, {
    method: 'PUT', token: bob.token, body: { companyName: 'Hacked' }
  });
  assert.strictEqual(res.status, 403);
  const check = await api(alice.email, { token: alice.token });
  assert.strictEqual((await check.json()).companyName, 'Acme Corp');
});
