// job-recommendations-ai.test.js (Elsa)
// Unit tests for the AI job recommendations backend

// Two servers are started for when ai works and when it doesn't
// Run in terminal with: npm test

const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// Servers for working and fail
const PORT_OK = 5003;
const PORT_FAIL = 5004;
const ENDPOINT = '/api/job-recommendations';
const RESUME_API_DIR = path.join(__dirname, '..', 'resume-api');

// Use the venv's python if it exists
const venvPython = process.platform === 'win32'
  ? path.join(RESUME_API_DIR, 'venv', 'Scripts', 'python.exe')
  : path.join(RESUME_API_DIR, 'venv', 'bin', 'python');
const python = fs.existsSync(venvPython) ? venvPython : 'python';

// Start the Flask server
const procs = [];
function startServer(port, mockMode) {
  procs.push(spawn(python, ['app.py'], {
    cwd: RESUME_API_DIR,
    env: { ...process.env, GROQ_API_KEY: 'fake-key-for-tests', MOCK_AI: mockMode, PORT: String(port) },
    stdio: 'ignore'
  }));
}
// Waiting for server to start
async function waitForServer(base, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { await fetch(base + '/'); return; } catch { await new Promise(r => setTimeout(r, 300)); }
  }
  throw new Error('Flask server did not start in time');
}
// Stop the servers 
test.before(async () => {
  startServer(PORT_OK, 'ok');
  startServer(PORT_FAIL, 'fail');
  await Promise.all([waitForServer(`http://localhost:${PORT_OK}`), waitForServer(`http://localhost:${PORT_FAIL}`)]);
});
test.after(() => procs.forEach(p => p.kill()));

function post(port, body) {
  return fetch(`http://localhost:${port}${ENDPOINT}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

// Create sample jobs 
const jobs = [
  { id: 11, title: 'Web Developer', company: 'Boss', location: 'Montreal', type: 'Full-time', skills: ['JavaScript'], description: '' },
  { id: 12, title: 'Data Analyst', company: 'Boss', location: 'Remote', type: 'Internship', skills: ['SQL'], description: '' }
];

// Tests ------------------------------------------------------------------------------------------------
test('returns a score and a reason for the jobs it was sent', async () => {
  const res = await post(PORT_OK, { preferences: { titles: ['Web Developer'] }, resume_text: null, jobs });
  assert.strictEqual(res.status, 200);
  const { recommendations } = await res.json();
  assert.deepStrictEqual(recommendations.map(r => r.job_id), [11, 12]);
  for (const r of recommendations) {
    assert.ok(r.match_score >= 1 && r.match_score <= 10);
    assert.ok(typeof r.reason === 'string' && r.reason.length > 0);
  }
});

test('refuses a request with no jobs, or with no preferences and no resume (400)', async () => {
  assert.strictEqual((await post(PORT_OK, { preferences: { titles: ['x'] }, jobs: [] })).status, 400);
  assert.strictEqual((await post(PORT_OK, { preferences: null, resume_text: '', jobs })).status, 400);
  assert.strictEqual((await fetch(`http://localhost:${PORT_OK}${ENDPOINT}`, { method: 'POST' })).status, 400); // no body
});

test('AI down: friendly message, no technical details (502)', async () => {
  const res = await post(PORT_FAIL, { preferences: { titles: ['Web Developer'] }, jobs });
  assert.strictEqual(res.status, 502);
  const body = await res.json();
  assert.strictEqual(body.error, "We couldn't load your recommendations right now. Please try again.");
  assert.ok(!/simulated|groq|key/i.test(JSON.stringify(body)));
});
