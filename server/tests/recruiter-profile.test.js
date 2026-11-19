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

// ===== GET ==============================================================

test('US-17: GET without a token is refused (401)', async () => {
  const res = await api(alice.email);
  assert.strictEqual(res.status, 401);
});

test("US-17: GET another user's profile is refused (403)", async () => {
  const res = await api(alice.email, { token: bob.token });
  assert.strictEqual(res.status, 403);
});

test('US-17: GET returns the recruiter profile, with no company name at first', async () => {
  const res = await api(alice.email, { token: alice.token });
  const data = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.username, 'alice');
  assert.strictEqual(data.companyName, null);
});

// ===== PUT ==============================================================

test('US-17: PUT saves the company name (trimmed) and GET shows it', async () => {
  const putRes = await api(alice.email, {
    method: 'PUT', token: alice.token, body: { companyName: '  Acme Corp  ' }
  });
  assert.strictEqual(putRes.status, 200);
  assert.strictEqual((await putRes.json()).companyName, 'Acme Corp');

  const getRes = await api(alice.email, { token: alice.token });
  assert.strictEqual((await getRes.json()).companyName, 'Acme Corp');
});

test('US-17: PUT updates the username', async () => {
  const res = await api(alice.email, {
    method: 'PUT', token: alice.token, body: { username: 'Alice Recruiter' }
  });
  const data = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.username, 'Alice Recruiter');
  assert.strictEqual(data.companyName, 'Acme Corp'); // company name is untouched
});

test('US-17: PUT with an empty username is rejected (400)', async () => {
  const res = await api(alice.email, {
    method: 'PUT', token: alice.token, body: { username: '   ' }
  });
  assert.strictEqual(res.status, 400);
});

test("US-17: PUT on another user's profile is refused (403)", async () => {
  // Bob must not be able to change Alice's company name.
  const res = await api(alice.email, {
    method: 'PUT', token: bob.token, body: { companyName: 'Hacked' }
  });
  assert.strictEqual(res.status, 403);
});