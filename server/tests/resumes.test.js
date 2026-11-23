// resumes.test.js (Adila)
// Unit tests for uploading and managing resumes (US-04): file type and size checks,
// several resumes with a default, rename, change the default, delete, and who may
// reach whose resumes (routes /upload, /resumes, /resume/... in resume_b.js).
//
// The uploaded test files are saved in server/uploads; the tests delete them at the end.
//
// HOW TO RUN: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createUser, getUserByEmail } = require('../db');
const { signToken } = require('../auth');
const app = require('../resume_b'); // exports the app without opening port 3001

const server = app.listen(0);
const base = `http://localhost:${server.address().port}`;

// remove only the files made by these tests (their names contain "at04")
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const startingFiles = new Set(fs.readdirSync(UPLOADS_DIR));
test.after(() => {
  server.close();
  for (const name of fs.readdirSync(UPLOADS_DIR)) {
    if (!startingFiles.has(name) && name.includes('at04')) fs.rmSync(path.join(UPLOADS_DIR, name), { force: true });
  }
});

function makeUser(username, accountType = 'jobseeker') {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  return { email, token: signToken(getUserByEmail(email)) };
}

const auth = owner => ({ Authorization: `Bearer ${owner.token}` });
const url = (email, rest = '') => `${base}/resume/${encodeURIComponent(email)}${rest}`;

// Sends a file the way the profile page does (form fields: resume and userId).
function upload(owner, { name = 'at04-cv.pdf', bytes = '%PDF-1.4 test', userId = owner.email, token = owner.token } = {}) {
  const form = new FormData();
  form.append('userId', userId);
  form.append('resume', new Blob([bytes]), name);
  return fetch(`${base}/upload`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
}

async function listOf(owner) {
  const res = await fetch(`${base}/resumes/${encodeURIComponent(owner.email)}`, { headers: auth(owner) });
  return (await res.json()).resumes;
}

const storedFiles = () => fs.readdirSync(UPLOADS_DIR).filter(name => name.includes('at04'));

// ===== AT-04.1: reject an invalid resume file ===========================

test('AT-04.1: a file that is not a PDF or DOCX is rejected (400) and not saved', async () => {
  const user = makeUser('invalidtype');
  const res = await upload(user, { name: 'at04-photo.png', bytes: 'not a resume' });
  assert.strictEqual(res.status, 400);
  assert.strictEqual((await res.json()).error, 'Only PDF and DOCX files are allowed.');
  assert.deepStrictEqual(await listOf(user), []);
  assert.ok(!storedFiles().some(name => name.endsWith('at04-photo.png')));
});

test('AT-04.1: an old .doc file is rejected too (400)', async () => {
  const user = makeUser('olddoc');
  const res = await upload(user, { name: 'at04-old.doc', bytes: 'old word file' });
  assert.strictEqual(res.status, 400);
  assert.deepStrictEqual(await listOf(user), []);
});

test('AT-04.1: a file over 5 MB is rejected (400) and not saved', async () => {
  const user = makeUser('bigfile');
  const res = await upload(user, { name: 'at04-big.pdf', bytes: Buffer.alloc(5 * 1024 * 1024 + 1024, 'a') });
  assert.strictEqual(res.status, 400);
  assert.ok((await res.json()).error);
  assert.deepStrictEqual(await listOf(user), []);
});

test('AT-04.1: sending no file is rejected (400)', async () => {
  const user = makeUser('nofile');
  const form = new FormData();
  form.append('userId', user.email);
  const res = await fetch(`${base}/upload`, { method: 'POST', headers: auth(user), body: form });
  assert.strictEqual(res.status, 400);
  assert.strictEqual((await res.json()).error, 'No file was uploaded.');
});

// ===== AT-04.2: several resumes, the first one becomes the default =======

test('AT-04.2: the first resume is the default, the second one is not', async () => {
  const user = makeUser('multi');
  const first = await upload(user, { name: 'at04-first.pdf' });
  const second = await upload(user, { name: 'at04-second.docx' });
  assert.strictEqual(first.status, 200);
  assert.strictEqual(second.status, 200);
  assert.strictEqual((await first.json()).resume.isDefault, true);
  assert.strictEqual((await second.json()).resume.isDefault, false);

  const resumes = await listOf(user);
  assert.strictEqual(resumes.length, 2);
  assert.deepStrictEqual(resumes.map(r => r.isDefault), [true, false]);
});

test('AT-04.2: an uploaded file can be downloaded back by its owner', async () => {
  const user = makeUser('download');
  const { resume } = await (await upload(user, { name: 'at04-get.pdf', bytes: '%PDF-1.4 hello' })).json();
  const res = await fetch(url(user.email, `/${resume.id}/file`), { headers: auth(user) });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(await res.text(), '%PDF-1.4 hello');
});

// ===== AT-04.3: rename and set a different resume as default ============

test('AT-04.3: a resume can be renamed (only the display name changes)', async () => {
  const user = makeUser('renamer');
  const { resume } = await (await upload(user, { name: 'at04-old-name.pdf' })).json();
  const res = await fetch(url(user.email, `/${resume.id}/rename`), {
    method: 'PATCH', headers: { ...auth(user), 'Content-Type': 'application/json' },
    body: JSON.stringify({ newName: '  My best resume.pdf  ' })
  });
  assert.strictEqual(res.status, 200);
  const renamed = (await res.json()).resume;
  assert.strictEqual(renamed.originalName, 'My best resume.pdf'); // trimmed
  assert.strictEqual(renamed.storedName, resume.storedName);       // the file on disk is the same
});

test('AT-04.3: an empty new name is rejected (400) and the name stays', async () => {
  const user = makeUser('emptyname');
  const { resume } = await (await upload(user, { name: 'at04-keep.pdf' })).json();
  const res = await fetch(url(user.email, `/${resume.id}/rename`), {
    method: 'PATCH', headers: { ...auth(user), 'Content-Type': 'application/json' },
    body: JSON.stringify({ newName: '   ' })
  });
  assert.strictEqual(res.status, 400);
  assert.strictEqual((await listOf(user))[0].originalName, 'at04-keep.pdf');
});

test('AT-04.3: setting another resume as default moves the default (only one at a time)', async () => {
  const user = makeUser('switcher');
  await upload(user, { name: 'at04-a.pdf' });
  const second = (await (await upload(user, { name: 'at04-b.pdf' })).json()).resume;
  const res = await fetch(url(user.email, `/${second.id}/default`), { method: 'POST', headers: auth(user) });
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await res.json()).resume.isDefault, true);
  assert.deepStrictEqual((await listOf(user)).map(r => r.isDefault), [false, true]);
});

// ===== AT-04.4: deleting the default resume =============================

test('AT-04.4: deleting the default resume says so, and no other resume is default yet', async () => {
  const user = makeUser('deldefault');
  const first = (await (await upload(user, { name: 'at04-d1.pdf' })).json()).resume;
  await upload(user, { name: 'at04-d2.pdf' });

  const res = await fetch(url(user.email, `/${first.id}`), { method: 'DELETE', headers: auth(user) });
  assert.strictEqual(res.status, 200);
  const body = await res.json();
  assert.strictEqual(body.wasDefault, true); // the page uses this to ask for a new default
  assert.strictEqual(body.remaining.length, 1);
  assert.strictEqual(body.remaining[0].isDefault, false);
});

test('AT-04.4: the user can then choose a new default from the remaining resumes', async () => {
  const user = makeUser('newdefault');
  const first = (await (await upload(user, { name: 'at04-n1.pdf' })).json()).resume;
  const second = (await (await upload(user, { name: 'at04-n2.pdf' })).json()).resume;
  await fetch(url(user.email, `/${first.id}`), { method: 'DELETE', headers: auth(user) });
  await fetch(url(user.email, `/${second.id}/default`), { method: 'POST', headers: auth(user) });
  assert.deepStrictEqual((await listOf(user)).map(r => r.isDefault), [true]);
});

test('AT-04.4: deleting a resume that is not the default does not ask for a new one', async () => {
  const user = makeUser('delother');
  await upload(user, { name: 'at04-o1.pdf' });
  const second = (await (await upload(user, { name: 'at04-o2.pdf' })).json()).resume;
  const res = await fetch(url(user.email, `/${second.id}`), { method: 'DELETE', headers: auth(user) });
  const body = await res.json();
  assert.strictEqual(body.wasDefault, false);
  assert.strictEqual(body.remaining.length, 1);
  assert.strictEqual(body.remaining[0].isDefault, true);
});

test('AT-04.4: deleting a resume also deletes its file from the uploads folder', async () => {
  const user = makeUser('delfile');
  const { resume } = await (await upload(user, { name: 'at04-gone.pdf' })).json();
  assert.ok(fs.existsSync(path.join(UPLOADS_DIR, resume.storedName)));
  await fetch(url(user.email, `/${resume.id}`), { method: 'DELETE', headers: auth(user) });
  assert.ok(!fs.existsSync(path.join(UPLOADS_DIR, resume.storedName)));
});

// ===== AT-04.5: another user cannot reach my resumes ====================

test('AT-04.5: another user cannot list, download, rename, set default or delete my resumes (403)', async () => {
  const owner = makeUser('owner');
  const other = makeUser('intruder');
  const { resume } = await (await upload(owner, { name: 'at04-private.pdf' })).json();
  const json = { ...auth(other), 'Content-Type': 'application/json' };

  const attempts = [
    fetch(`${base}/resumes/${encodeURIComponent(owner.email)}`, { headers: auth(other) }),
    fetch(url(owner.email, `/${resume.id}/file`), { headers: auth(other) }),
    fetch(url(owner.email, `/${resume.id}/rename`), { method: 'PATCH', headers: json, body: JSON.stringify({ newName: 'hacked.pdf' }) }),
    fetch(url(owner.email, `/${resume.id}/default`), { method: 'POST', headers: auth(other) }),
    fetch(url(owner.email, `/${resume.id}`), { method: 'DELETE', headers: auth(other) })
  ];
  for (const res of await Promise.all(attempts)) assert.strictEqual(res.status, 403);

  // nothing changed
  const resumes = await listOf(owner);
  assert.strictEqual(resumes.length, 1);
  assert.strictEqual(resumes[0].originalName, 'at04-private.pdf');
});

test('AT-04.5: uploading into another user\'s account is refused (403) and the file is not kept', async () => {
  const owner = makeUser('victim');
  const other = makeUser('uploader');
  const res = await upload(other, { name: 'at04-planted.pdf', userId: owner.email });
  assert.strictEqual(res.status, 403);
  assert.deepStrictEqual(await listOf(owner), []);
  assert.ok(!storedFiles().some(name => name.endsWith('at04-planted.pdf')));
});

test('AT-04.5: logged out, every resume route is refused (401)', async () => {
  const owner = makeUser('loggedout');
  const { resume } = await (await upload(owner, { name: 'at04-lo.pdf' })).json();
  const attempts = [
    upload(owner, { token: null }),
    fetch(`${base}/resumes/${encodeURIComponent(owner.email)}`),
    fetch(url(owner.email, `/${resume.id}/file`)),
    fetch(url(owner.email, `/${resume.id}`), { method: 'DELETE' })
  ];
  for (const res of await Promise.all(attempts)) assert.strictEqual(res.status, 401);
  assert.strictEqual((await listOf(owner)).length, 1);
});

// ===== AT-04.x: other cases =============================================

test('US-04: an unknown resume is 404 for download, rename, default and delete', async () => {
  const user = makeUser('unknownresume');
  const json = { ...auth(user), 'Content-Type': 'application/json' };
  const attempts = [
    fetch(url(user.email, '/9999/file'), { headers: auth(user) }),
    fetch(url(user.email, '/9999/rename'), { method: 'PATCH', headers: json, body: JSON.stringify({ newName: 'x.pdf' }) }),
    fetch(url(user.email, '/9999/default'), { method: 'POST', headers: auth(user) }),
    fetch(url(user.email, '/9999'), { method: 'DELETE', headers: auth(user) })
  ];
  for (const res of await Promise.all(attempts)) assert.strictEqual(res.status, 404);
});

test('US-04: another user\'s resume id inside my own account is 404 (not found, not leaked)', async () => {
  const owner = makeUser('idowner');
  const other = makeUser('idother');
  const { resume } = await (await upload(owner, { name: 'at04-mine.pdf' })).json();
  const res = await fetch(url(other.email, `/${resume.id}`), { method: 'DELETE', headers: auth(other) });
  assert.strictEqual(res.status, 404);
  assert.strictEqual((await listOf(owner)).length, 1);
});

test('US-04: a file name with folder parts is cleaned and saved inside the uploads folder', async () => {
  const user = makeUser('traversal');
  const res = await upload(user, { name: '../../at04-escape.pdf' });
  assert.strictEqual(res.status, 200);
  const { resume } = await res.json();
  assert.ok(!resume.storedName.includes('/') && !resume.storedName.includes('..'));
  assert.ok(fs.existsSync(path.join(UPLOADS_DIR, resume.storedName)));
});