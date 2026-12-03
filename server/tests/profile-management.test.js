// Unit tests for US-03: Manage my profile (Donya)
// Routes tested: GET / PUT /api/profile/:userId  (server/resume_b.js)
// Note: :userId is the user's EMAIL, not their number id.
// Run: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js (or resume_b.js) is loaded.
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const { createUser, getUserByEmail } = require('../db');
const { signToken } = require('../auth');
const app = require('../resume_b'); // resume_b.js exports the whole app

const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api/profile`;
test.after(() => server.close());

function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, email, token: signToken(user) };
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

// Shortcuts: the profile URL for a user, and saving / reading their profile
const url = u => `/${encodeURIComponent(u.email)}`;
const save = (u, body) => api(url(u), { method: 'PUT', token: u.token, body });
const load = async (u, token = u.token) => (await api(url(u), { token })).json();

function validProfile(overrides = {}) {
  return {
    fullName: 'Donya Tester',
    location: 'Montreal, QC',
    phone: '514-555-0100',
    linkedin: 'https://linkedin.com/in/donya',
    visibility: 'employers',
    ...overrides
  };
}

// ===================== AT-03.1: Create and edit profile ==============

test('AT-03.1 profile includes name, location, contact email and picture status', async () => {
  const u = makeUser('fields', 'jobseeker');
  const put = await save(u, validProfile());
  assert.strictEqual(put.status, 200);

  const p = await load(u);
  assert.strictEqual(p.fullName, 'Donya Tester');
  assert.strictEqual(p.location, 'Montreal, QC');
  assert.strictEqual(p.email, u.email);
  assert.strictEqual(typeof p.hasPhoto, 'boolean');
});

test('AT-03.1 a job seeker can create, view and then edit their profile', async () => {
  const u = makeUser('editor', 'jobseeker');

  await save(u, validProfile());
  assert.strictEqual((await load(u)).location, 'Montreal, QC');

  const edit = await save(u, validProfile({ fullName: 'Donya Edited', location: 'Toronto, ON' }));
  assert.strictEqual(edit.status, 200);

  const p = await load(u);
  assert.strictEqual(p.fullName, 'Donya Edited');
  assert.strictEqual(p.location, 'Toronto, ON');
});

test('AT-03.1 viewing a profile that was never saved gives empty fields, not an error', async () => {
  const u = makeUser('brandnew', 'jobseeker');
  const res = await api(url(u), { token: u.token });
  assert.strictEqual(res.status, 200);
  const p = await res.json();
  assert.strictEqual(p.fullName, '');
  assert.strictEqual(p.email, u.email);
});


test('AT-03.1 contact email is the login email and cannot be changed from the profile', async () => {
  const u = makeUser('twoemails', 'jobseeker');
  const put = await save(u, validProfile({ email: 'someone.else@example.com' }));
  assert.strictEqual(put.status, 200);

  const p = await load(u);
  assert.strictEqual(p.email, u.email);
});

// ========= AT-03.2: Required fields validated, changes persist =========

test('AT-03.2 saving with an empty name is refused (400) with a clear error', async () => {
  const u = makeUser('noname', 'jobseeker');
  const res = await save(u, validProfile({ fullName: '   ' }));
  assert.strictEqual(res.status, 400);
  assert.strictEqual((await res.json()).error, 'Name is required.');
});

test('AT-03.2 a LinkedIn value that is not a web link is refused (400)', async () => {
  const u = makeUser('badlink', 'jobseeker');
  // eslint-disable-next-line no-script-url -- test data on purpose: the server must refuse it
  const res = await save(u, validProfile({ linkedin: 'javascript:alert(1)' }));
  assert.strictEqual(res.status, 400);
});

test('AT-03.2 a refused save does not change the stored profile', async () => {
  const u = makeUser('nochange', 'jobseeker');
  await save(u, validProfile());
  await save(u, validProfile({ fullName: '', location: 'Ottawa, ON' }));
  assert.strictEqual((await load(u)).location, 'Montreal, QC');
});

test('AT-03.2 saved changes are still there after logging out and back in', async () => {
  const u = makeUser('persist', 'jobseeker');
  await save(u, validProfile({ location: 'Quebec City, QC' }));

  // "Log back in" = a brand new token for the same user
  const newToken = signToken(getUserByEmail(u.email));
  const p = await load(u, newToken);
  assert.strictEqual(p.location, 'Quebec City, QC');
  assert.strictEqual(p.fullName, 'Donya Tester');
});

// ========= AT-03.3: Placeholder avatar (shared with US-24) ============
// Backend side only: hasPhoto is false, so the page shows the default avatar.
// The upload / visual side is tested in US-24.

test('AT-03.3 with no uploaded picture, hasPhoto is false (page shows the placeholder)', async () => {
  const u = makeUser('nopic', 'jobseeker');
  await save(u, validProfile());
  assert.strictEqual((await load(u)).hasPhoto, false);
});

// ================= Edge cases: auth, wrong user, not found =============

test('GET profile without a token is refused (401)', async () => {
  const u = makeUser('noauth_get', 'jobseeker');
  const res = await api(url(u));
  assert.strictEqual(res.status, 401);
});

test('PUT profile without a token is refused (401)', async () => {
  const u = makeUser('noauth_put', 'jobseeker');
  const res = await api(url(u), { method: 'PUT', body: validProfile() });
  assert.strictEqual(res.status, 401);
});

test("a user cannot read someone else's profile (403)", async () => {
  const owner = makeUser('owner_r', 'jobseeker');
  const other = makeUser('intruder_r', 'jobseeker');
  const res = await api(url(owner), { token: other.token });
  assert.strictEqual(res.status, 403);
});

test("a user cannot edit someone else's profile (403)", async () => {
  const owner = makeUser('owner_w', 'jobseeker');
  const other = makeUser('intruder_w', 'jobseeker');
  const res = await api(url(owner), { method: 'PUT', token: other.token, body: validProfile() });
  assert.strictEqual(res.status, 403);
});

test('a valid token for an account that no longer exists gets 404', async () => {
  const ghost = { id: 999999, email: 'ghost@test.com', username: 'ghost', accountType: 'jobseeker' };
  const res = await api(`/${encodeURIComponent(ghost.email)}`, { token: signToken(ghost) });
  assert.strictEqual(res.status, 404);
});
