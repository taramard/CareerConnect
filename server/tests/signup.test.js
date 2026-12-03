// Unit tests for US-01: Register an account
// Routes tested: POST /api/signup
// Run: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js, auth.js or server.js is loaded.
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const app = require('../server');
const { getUserById } = require('../db');

const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
test.after(() => server.close());

function api(path, { method = 'GET', body } = {}) {
  return fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
}

function validUser(overrides = {}) {
  return {
    username: 'Test User',
    email: 'test-user@test.com',
    password: 'TestPassword123!',
    accountType: 'jobseeker',
    ...overrides
  };
}

// ===================== AT-01.1: Email and password validation =====================

test('AT-01.1 a job seeker can register successfully', async () => {
  const response = await api('/signup', {
    method: 'POST',
    body: validUser({ email: 'role-jobseeker@test.com' })
  });

  const data = await response.json();

  assert.strictEqual(response.status, 201);
  assert.strictEqual(data.username, 'Test User');
  assert.strictEqual(data.email, 'role-jobseeker@test.com');
  assert.strictEqual(data.accountType, 'jobseeker');
  assert.strictEqual(data.companyName, null);
  assert.ok(data.id);
  assert.strictEqual(data.password_hash, undefined);
  assert.strictEqual(data.passwordHash, undefined);
});

test('AT-01.1 a password containing special characters is accepted', async () => {
  const response = await api('/signup', {
    method: 'POST',
    body: validUser({
      email: 'special-password@test.com',
      password: 'Pass!1'
    })
  });

  assert.strictEqual(response.status, 201);
});

test('AT-01.1 registration rejects an invalid email address', async () => {
  const response = await api('/signup', {
    method: 'POST',
    body: validUser({ email: 'invalid-email' })
  });

  assert.strictEqual(response.status, 400);
});

test('AT-01.1 registration rejects an already registered email', async () => {
  await api('/signup', {
    method: 'POST',
    body: validUser({ email: 'duplicate@test.com' })
  });

  const response = await api('/signup', {
    method: 'POST',
    body: validUser({ email: 'duplicate@test.com' })
  });

  assert.strictEqual(response.status, 409);
});

test('AT-01.1 email uniqueness is case-insensitive', async () => {
  await api('/signup', {
    method: 'POST',
    body: validUser({ email: 'CaseTest@test.com' })
  });

  const response = await api('/signup', {
    method: 'POST',
    body: validUser({ email: 'casetest@test.com' })
  });

  assert.strictEqual(response.status, 409);
});

test('AT-01.1 registration rejects a password without a letter', async () => {
  const response = await api('/signup', {
    method: 'POST',
    body: validUser({
      email: 'no-letter@test.com',
      password: '1234'
    })
  });

  assert.strictEqual(response.status, 400);
});

test('AT-01.1 registration rejects a password without a number', async () => {
  const response = await api('/signup', {
    method: 'POST',
    body: validUser({
      email: 'no-number@test.com',
      password: 'Password'
    })
  });

  assert.strictEqual(response.status, 400);
});

test('AT-01.1 registration rejects a password shorter than four characters', async () => {
  const response = await api('/signup', {
    method: 'POST',
    body: validUser({
      email: 'short-password@test.com',
      password: 'A1!'
    })
  });

  assert.strictEqual(response.status, 400);
});

// ===================== AT-01.2: Role selection =====================

test('AT-01.2 a job seeker can register with the jobseeker role', async () => {
  const response = await api('/signup', {
    method: 'POST',
    body: validUser()
  });

  const data = await response.json();

  assert.strictEqual(response.status, 201);
  assert.strictEqual(data.accountType, 'jobseeker');
});

test('AT-01.2 a recruiter can register with the recruiter role', async () => {
  const response = await api('/signup', {
    method: 'POST',
    body: validUser({
      username: 'Recruiter User',
      email: 'recruiter@test.com',
      accountType: 'recruiter',
      companyName: 'Test Company'
    })
  });

  const data = await response.json();

  assert.strictEqual(response.status, 201);
  assert.strictEqual(data.accountType, 'recruiter');
});

// ===================== AT-01.3: Recruiter company name =====================

test('AT-01.3 recruiter registration requires a company name', async () => {
  const response = await api('/signup', {
    method: 'POST',
    body: validUser({
      email: 'no-company@test.com',
      accountType: 'recruiter'
    })
  });

  assert.strictEqual(response.status, 400);
});

test('AT-01.3 recruiter registration rejects a blank company name', async () => {
  const response = await api('/signup', {
    method: 'POST',
    body: validUser({
      email: 'blank-company@test.com',
      accountType: 'recruiter',
      companyName: '   '
    })
  });

  assert.strictEqual(response.status, 400);
});

// ===================== AT-01.4: Password hashing =====================

test('AT-01.4 the database stores a password hash instead of the original password', async () => {
  const password = 'SecurePassword123!';

  const response = await api('/signup', {
    method: 'POST',
    body: validUser({
      email: 'hashed-password@test.com',
      password
    })
  });

  const data = await response.json();
  const storedUser = getUserById(data.id);

  assert.strictEqual(response.status, 201);
  assert.ok(storedUser.password_hash);
  assert.notStrictEqual(storedUser.password_hash, password);
});

// ===================== AT-01.5: Clear error messages and invalid input =====================

test('AT-01.5 registration rejects an invalid account type', async () => {
  const response = await api('/signup', {
    method: 'POST',
    body: validUser({
      email: 'invalid-type@test.com',
      accountType: 'administrator'
    })
  });

  assert.strictEqual(response.status, 400);
});

test('AT-01.5 registration rejects missing required fields', async () => {
  const missingUsername = await api('/signup', {
    method: 'POST',
    body: {
      email: 'missing-username@test.com',
      password: 'TestPassword123!',
      accountType: 'jobseeker'
    }
  });

  const missingEmail = await api('/signup', {
    method: 'POST',
    body: {
      username: 'Missing Email',
      password: 'TestPassword123!',
      accountType: 'jobseeker'
    }
  });

  const missingPassword = await api('/signup', {
    method: 'POST',
    body: {
      username: 'Missing Password',
      email: 'missing-password@test.com',
      accountType: 'jobseeker'
    }
  });

  assert.strictEqual(missingUsername.status, 400);
  assert.strictEqual(missingEmail.status, 400);
  assert.strictEqual(missingPassword.status, 400);
});