// AT-RF: unit tests for the AI resume feedback backend (server/resume-api, Flask).
//  Unit tests for US-10
// run with `npm test` from the server folder.
//
// Your backend is Python/Flask, not an Express router, so instead of mounting
// a router we start app.py as a child process and send real HTTP requests to it.
// GROQ_API_KEY is set to a fake value, so these tests never call Groq and
// never cost anything. They only check the validation paths (bad uploads).

const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 5001;                       
const ENDPOINT = '/api/resume-feedback';
const FIELD = 'resume';                  
const API_KEY_ENV = 'GROQ_API_KEY';      
// ----------------------------------------------------------------------------

const RESUME_API_DIR = path.join(__dirname, '..', 'resume-api');
const BASE = `http://localhost:${PORT}`;

// Use the venv's python if it exists (Windows and Mac/Linux paths), else system python.
const venvPython = process.platform === 'win32'
  ? path.join(RESUME_API_DIR, 'venv', 'Scripts', 'python.exe')
  : path.join(RESUME_API_DIR, 'venv', 'bin', 'python');
const python = fs.existsSync(venvPython) ? venvPython : 'python';

let proc;

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await fetch(BASE + '/');   // any response (even 404) means Flask is up
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw new Error('Flask server did not start in time');
}

test.before(async () => {
  proc = spawn(python, ['app.py'], {
    cwd: RESUME_API_DIR,
    env: { ...process.env, [API_KEY_ENV]: 'fake-key-for-tests' },
    stdio: 'ignore'
  });
  await waitForServer();
});

test.after(() => {
  if (proc) proc.kill();
});

// Sends a file upload (multipart form) to the feedback route.
function upload(filename, content, mimeType) {
  const form = new FormData();
  form.append(FIELD, new Blob([content], { type: mimeType }), filename);
  return fetch(BASE + ENDPOINT, { method: 'POST', body: form });
}

// ===== TESTS ================================================================

test('AT-RF.1 POST with no file is refused (400)', async () => {
  const res = await fetch(BASE + ENDPOINT, { method: 'POST' });
  assert.strictEqual(res.status, 400);
  const body = await res.json();
  assert.ok(body.error);
});

test('AT-RF.2 unsupported file type (.png) is refused (400)', async () => {
  const res = await upload('photo.png', 'not a resume', 'image/png');
  assert.strictEqual(res.status, 400);
});

test('AT-RF.3 old .doc format is refused (400)', async () => {
  const res = await upload('resume.doc', 'old word file', 'application/msword');
  assert.strictEqual(res.status, 400);
});

test('AT-RF.4 file under the wrong field name is refused (400)', async () => {
  const form = new FormData();
  form.append('file', new Blob(['x'], { type: 'application/pdf' }), 'resume.pdf');
  const res = await fetch(BASE + ENDPOINT, { method: 'POST', body: form });
  assert.strictEqual(res.status, 400);
});

test('AT-RF.5 file over 5MB is refused (413)', async () => {
  const big = Buffer.alloc(5 * 1024 * 1024 + 1024, 'a');
  const res = await upload('big.pdf', big, 'application/pdf');
  assert.strictEqual(res.status, 413);
});

test('AT-RF.6 corrupt file named .pdf gives a clean 422, not a crash', async () => {
  const res = await upload('fake.pdf', 'this is definitely not a real pdf', 'application/pdf');
  assert.strictEqual(res.status, 422);
  const body = await res.json();
  assert.ok(body.error);
});

test('AT-RF.7 corrupt file named .docx gives a clean 422, not a crash', async () => {
  const res = await upload('fake.docx', 'not a real docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.strictEqual(res.status, 422);
});

test('AT-RF.8 GET on the feedback route is not allowed (405)', async () => {
  const res = await fetch(BASE + ENDPOINT);
  assert.strictEqual(res.status, 405);
});