// AT-10: unit tests for the AI resume feedback backend (server/resume-api, Flask). (Donya)
//  Unit tests for US-10
// run with `npm test` from the server folder.
//
// The backend is Python/Flask, not an Express router, so instead of mounting
// a router we start app.py as a child process and send real HTTP requests to it.
// GROQ_API_KEY is set to a fake value and MOCK_AI makes app.py return canned
// results, so these tests never call Groq and never cost anything.
//
// Two servers are started:
//   - OK server   (MOCK_AI=ok):   the AI "works"
//   - FAIL server (MOCK_AI=fail): the AI "is down"

const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT_OK = 5001;
const PORT_FAIL = 5002;
const ENDPOINT = '/api/resume-feedback';
const FIELD = 'resume';
const API_KEY_ENV = 'GROQ_API_KEY';
const FRIENDLY_ERROR = "We couldn't generate feedback right now. Please try again.";
// ----------------------------------------------------------------------------

const RESUME_API_DIR = path.join(__dirname, '..', 'resume-api');
const BASE_OK = `http://localhost:${PORT_OK}`;
const BASE_FAIL = `http://localhost:${PORT_FAIL}`;

// Use the venv's python if it exists (Windows and Mac/Linux paths), else system python.
const venvPython = process.platform === 'win32'
  ? path.join(RESUME_API_DIR, 'venv', 'Scripts', 'python.exe')
  : path.join(RESUME_API_DIR, 'venv', 'bin', 'python');
const python = fs.existsSync(venvPython) ? venvPython : 'python';

const procs = [];

function startServer(port, mockMode) {
  const proc = spawn(python, ['app.py'], {
    cwd: RESUME_API_DIR,
    env: {
      ...process.env,
      [API_KEY_ENV]: 'fake-key-for-tests',
      MOCK_AI: mockMode,
      PORT: String(port)
    },
    stdio: ['ignore', 'inherit', 'inherit']
  });
  procs.push(proc);
}

async function waitForServer(base, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await fetch(base + '/');   // any response (even 404) means Flask is up
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw new Error('Flask server did not start in time');
}

test.before(async () => {
  startServer(PORT_OK, 'ok');
  startServer(PORT_FAIL, 'fail');
  await Promise.all([waitForServer(BASE_OK), waitForServer(BASE_FAIL)]);
});

test.after(() => {
  procs.forEach((p) => p.kill());
});

// Sends a file upload (multipart form) to the feedback route.
function upload(base, filename, content, mimeType) {
  const form = new FormData();
  form.append(FIELD, new Blob([content], { type: mimeType }), filename);
  return fetch(base + ENDPOINT, { method: 'POST', body: form });
}

// Builds a small but real .docx using python-docx (already installed in the venv).
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
function makeDocx() {
  const file = path.join(os.tmpdir(), 'at-10-resume.docx');
  const code = [
    'import sys, docx',
    'd = docx.Document()',
    "d.add_paragraph('Jane Doe. Software developer with 3 years of experience building web apps.')",
    'd.save(sys.argv[1])'
  ].join('\n');
  execFileSync(python, ['-c', code, file]);
  return fs.readFileSync(file);
}

// ===== AT-10.1: get AI feedback on an uploaded resume =======================

test('AT-10.1 a valid resume returns strengths, gaps and suggested wording within 30s', async () => {
  const start = Date.now();
  const res = await upload(BASE_OK, 'resume.docx', makeDocx(), DOCX_MIME);
  const elapsed = Date.now() - start;

  assert.strictEqual(res.status, 200);
  const body = await res.json();
  for (const key of ['strengths', 'weaknesses', 'suggestions']) {
    assert.ok(Array.isArray(body[key]) && body[key].length > 0, `missing or empty "${key}"`);
  }
  assert.ok(elapsed < 30000, `took ${elapsed}ms, must be under 30000ms`);
});

test('AT-10.1 edge: POST with no file is refused (400)', async () => {
  const res = await fetch(BASE_OK + ENDPOINT, { method: 'POST' });
  assert.strictEqual(res.status, 400);
  const body = await res.json();
  assert.ok(body.error);
});

test('AT-10.1 edge: unsupported file type (.png) is refused (400)', async () => {
  const res = await upload(BASE_OK, 'photo.png', 'not a resume', 'image/png');
  assert.strictEqual(res.status, 400);
});

test('AT-10.1 edge: old .doc format is refused (400)', async () => {
  const res = await upload(BASE_OK, 'resume.doc', 'old word file', 'application/msword');
  assert.strictEqual(res.status, 400);
});

test('AT-10.1 edge: file under the wrong field name is refused (400)', async () => {
  const form = new FormData();
  form.append('file', new Blob(['x'], { type: 'application/pdf' }), 'resume.pdf');
  const res = await fetch(BASE_OK + ENDPOINT, { method: 'POST', body: form });
  assert.strictEqual(res.status, 400);
});

test('AT-10.1 edge: file over 5MB is refused (413)', async () => {
  const boundary = `----CareerConnectBoundary${Date.now()}`;
  const big = Buffer.alloc(5 * 1024 * 1024 + 1024, 'a');

  const header = Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${FIELD}"; filename="big.pdf"\r\n` +
    `Content-Type: application/pdf\r\n\r\n`
  );

  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  const body = Buffer.concat([header, big, footer]);

  const res = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: PORT_OK,
      path: ENDPOINT,
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': body.length
      }
    }, resolve);

    req.on('error', reject);
    req.end(body);
  });

  assert.strictEqual(res.statusCode, 413);
});

test('AT-10.1 edge: corrupt file named .pdf gives a clean 422, not a crash', async () => {
  const res = await upload(BASE_OK, 'fake.pdf', 'this is definitely not a real pdf', 'application/pdf');
  assert.strictEqual(res.status, 422);
  const body = await res.json();
  assert.ok(body.error);
});

test('AT-10.1 edge: corrupt file named .docx gives a clean 422, not a crash', async () => {
  const res = await upload(BASE_OK, 'fake.docx', 'not a real docx', DOCX_MIME);
  assert.strictEqual(res.status, 422);
});

test('AT-10.1 edge: GET on the feedback route is not allowed (405)', async () => {
  const res = await fetch(BASE_OK + ENDPOINT);
  assert.strictEqual(res.status, 405);
});

// ===== AT-10.2: AI failure shows a friendly error and the user can retry ====

test('AT-10.2 AI failure returns the friendly message with no technical details', async () => {
  const res = await upload(BASE_FAIL, 'resume.docx', makeDocx(), DOCX_MIME);

  assert.strictEqual(res.status, 502);
  const body = await res.json();
  assert.strictEqual(body.error, FRIENDLY_ERROR);

  // no stack trace, API key or other technical details anywhere in the response
  const raw = JSON.stringify(body);
  assert.ok(!/traceback|stack|exception|simulated|fake-key-for-tests/i.test(raw), 'response leaks technical details');
});

test('AT-10.2 the user can send the request again after a failure', async () => {
  const docx = makeDocx();
  const first = await upload(BASE_FAIL, 'resume.docx', docx, DOCX_MIME);
  const second = await upload(BASE_FAIL, 'resume.docx', docx, DOCX_MIME);

  // the server is still up and answers the same clean error both times
  assert.strictEqual(first.status, 502);
  assert.strictEqual(second.status, 502);
  assert.strictEqual((await second.json()).error, FRIENDLY_ERROR);
});

test('AT-10.2 once the AI service is back, a new request returns feedback', async () => {
  // the OK server stands in for "service restored"
  const res = await upload(BASE_OK, 'resume.docx', makeDocx(), DOCX_MIME);
  assert.strictEqual(res.status, 200);
  const body = await res.json();
  assert.ok(body.strengths && body.weaknesses && body.suggestions);
});