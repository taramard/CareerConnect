// profile-description.test.js (Adila)
// Unit tests for the job seeker "About me" description (US-23):
// saving it, the 500-character limit and who is allowed to edit it
// (GET and PUT /api/profile/:userId in resume_b.js).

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
const base = `http://localhost:${server.address().port}/api/profile`;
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

// The PUT route needs a name, so every save sends one.
function save(user, extra) {
  return api(user.email, {
    method: 'PUT', token: user.token, body: { fullName: 'Jane Doe', ...extra }
  });
}

const jane = makeUser('jane', 'jobseeker');
const sam = makeUser('sam', 'jobseeker');

test('AT-23.3: a new profile has an empty description', async () => {
  const res = await api(jane.email, { token: jane.token });
  const data = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.description, '');
});

test('AT-23.1: PUT saves the description (trimmed) and GET still shows it', async () => {
  const putRes = await save(jane, { description: '  I love web dev  ' });
  assert.strictEqual(putRes.status, 200);
  assert.strictEqual((await putRes.json()).description, 'I love web dev');

  const getRes = await api(jane.email, { token: jane.token });
  assert.strictEqual((await getRes.json()).description, 'I love web dev');
});

test('AT-23.1: saving without a description keeps the one already saved', async () => {
  // e.g. changing visibility from the dropdown must not wipe the description
  const res = await save(jane, { visibility: 'hidden' });
  const data = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(data.visibility, 'hidden');
  assert.strictEqual(data.description, 'I love web dev');
});

test('AT-23.2: a description of exactly 500 characters is accepted', async () => {
  const res = await save(jane, { description: 'a'.repeat(500) });
  assert.strictEqual(res.status, 200);
});

test('AT-23.2: a description over 500 characters is rejected (400) and not saved', async () => {
  const res = await save(jane, { description: 'b'.repeat(501) });
  assert.strictEqual(res.status, 400);

  const data = await (await api(jane.email, { token: jane.token })).json();
  assert.strictEqual(data.description, 'a'.repeat(500)); // still the previous one
});

test("AT-23.4: updating another user's profile is refused (403) and changes nothing", async () => {
  const res = await api(jane.email, {
    method: 'PUT', token: sam.token,
    body: { fullName: 'Hacked', description: 'hacked' }
  });
  assert.strictEqual(res.status, 403);

  const data = await (await api(jane.email, { token: jane.token })).json();
  assert.notStrictEqual(data.description, 'hacked');
});

// Adila (US-23 finalization): a logged-out visitor cannot edit a description.
test('AT-23.4: updating a profile without a token is refused (401)', async () => {
  const res = await api(jane.email, {
    method: 'PUT', body: { fullName: 'Nobody', description: 'no token' }
  });
  assert.strictEqual(res.status, 401);
});

// Adila (US-23 finalization): clearing the text brings the placeholder back.
test('AT-23.3: a description with only spaces is saved as empty (placeholder shown)', async () => {
  await save(sam, { description: 'Hello' });
  const res = await save(sam, { description: '   ' });
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await res.json()).description, '');
});