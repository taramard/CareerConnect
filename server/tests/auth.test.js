// Unit tests for US-02: Log in and log out
// Routes tested: POST /api/signup, POST /api/login, POST /api/logout
// Run: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js, auth.js or server.js is loaded.
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');
const app = require('../server');
const { requireAuth } = require('../auth');

const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
test.after(() => server.close());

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

async function signup(username, accountType = 'jobseeker') {
  const response = await api('/signup', {
    method: 'POST',
    body: {
      username,
      email: `${username}@test.com`,
      password: 'TestPassword123!',
      accountType,
      ...(accountType === 'recruiter' ? { companyName: 'Test Company' } : {})
    }
  });

  assert.strictEqual(response.status, 201);
  return response.json();
}

async function login(email, password = 'TestPassword123!') {
  return api('/login', {
    method: 'POST',
    body: { email, password }
  });
}

// ===================== AT-02.1: Valid and invalid login ==============

test('AT-02.1 a registered user can log in with valid credentials', async () => {
  const user = await signup('login-valid');

  const response = await login(user.email);
  const data = await response.json();

  assert.strictEqual(response.status, 200);
  assert.strictEqual(data.email, user.email);
  assert.ok(data.token);
  assert.strictEqual(data.password_hash, undefined);
});

test('AT-02.1 incorrect password and unknown email show the same generic error', async () => {
  await signup('login-invalid');

  const wrongPassword = await login('login-invalid@test.com', 'WrongPassword!');
  const unknownEmail = await login('unknown@test.com', 'TestPassword123!');

  const wrongData = await wrongPassword.json();
  const unknownData = await unknownEmail.json();

  assert.strictEqual(wrongPassword.status, 401);
  assert.strictEqual(unknownEmail.status, 401);
  assert.deepStrictEqual(wrongData, unknownData);
  assert.strictEqual(wrongData.error, 'Invalid email or password.');
});

test('AT-02.1 login rejects missing email or password', async () => {
  const noEmail = await api('/login', {
    method: 'POST',
    body: { password: 'TestPassword123!' }
  });

  const noPassword = await api('/login', {
    method: 'POST',
    body: { email: 'missing@test.com' }
  });

  assert.strictEqual(noEmail.status, 400);
  assert.strictEqual(noPassword.status, 400);
});

// ===================== AT-02.2: Token expiration =====================

test('AT-02.2 login token expires after seven days', async () => {
  const user = await signup('login-expiry');

  const response = await login(user.email);
  const data = await response.json();

  const decoded = jwt.decode(data.token);

  assert.ok(decoded.exp);
  assert.strictEqual(decoded.exp - decoded.iat, 7 * 24 * 60 * 60);
});

test('AT-02.2 expired tokens are rejected', async () => {
  const user = await signup('login-expired');

  // Create a correctly signed token that has already expired.
  const { signToken } = require('../auth');
  const expiredToken = jwt.sign(
    {
      id: user.id,
      email: user.email,
      accountType: user.accountType,
      jti: 'expired-test-token'
    },
    process.env.JWT_SECRET || 'careerconnect-dev-secret-change-me',
    { expiresIn: -1 }
  );

  const response = await api('/logout', {
    method: 'POST',
    token: expiredToken
  });

  assert.strictEqual(response.status, 401);
});

// ===================== AT-02.3: Role-based redirect ==================

// The frontend redirects recruiters to recruiter-dashboard.html
// and job seekers to seeker-dashboard.html.
// These tests verify that login returns the correct account type.

test('AT-02.3 recruiter login returns recruiter account type', async () => {
  const user = await signup('login-recruiter', 'recruiter');

  const response = await login(user.email);
  const data = await response.json();

  assert.strictEqual(response.status, 200);
  assert.strictEqual(data.accountType, 'recruiter');
});

test('AT-02.3 job seeker login returns jobseeker account type', async () => {
  const user = await signup('login-seeker', 'jobseeker');

  const response = await login(user.email);
  const data = await response.json();

  assert.strictEqual(response.status, 200);
  assert.strictEqual(data.accountType, 'jobseeker');
});

// ===================== AT-02.4: Protected access ====================

test('AT-02.4 unauthenticated requests to protected routes are rejected', async () => {
  const response = await api('/logout', { method: 'POST' });

  assert.strictEqual(response.status, 401);
});

// ===================== AT-02.5: Logout invalidates token ============

test('AT-02.5 logging out invalidates the current login token', async () => {
  const user = await signup('login-logout');

  const loginResponse = await login(user.email);
  const loginData = await loginResponse.json();

  assert.strictEqual(loginResponse.status, 200);

  const logoutResponse = await api('/logout', {
    method: 'POST',
    token: loginData.token
  });

  assert.strictEqual(logoutResponse.status, 200);

  // The same token must no longer be accepted.
  const secondLogout = await api('/logout', {
    method: 'POST',
    token: loginData.token
  });

  assert.strictEqual(secondLogout.status, 401);
});
