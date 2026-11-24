// profile-photo.test.js (Adila)
// Unit tests for the job seeker's profile picture (US-24):
// uploading (type and size checks), replacing, removing, no picture = initials, and who may
// change or see it (POST/GET/DELETE /api/profile/:userId/photo in resume_b.js and
// GET /api/candidates/:userId/photo in candidates.js).
//
// The pictures are tiny files saved in server/uploads; the tests delete them at the end.
//
// HOW TO RUN: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const fs = require('fs');
const path = require('path');
const { db, createUser, getUserByEmail } = require('../db');
const { signToken } = require('../auth');
const profileApp = require('../resume_b'); // exports the app without opening port 3001
const candidatesRouter = require('../candidates');

const profileServer = profileApp.listen(0);
const profileBase = `http://localhost:${profileServer.address().port}/api/profile`;

const candidatesApp = express();
candidatesApp.use(express.json());
candidatesApp.use('/api/candidates', candidatesRouter);
const candidatesServer = candidatesApp.listen(0);
const candidatesBase = `http://localhost:${candidatesServer.address().port}/api/candidates`;

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const startingFiles = new Set(fs.readdirSync(UPLOADS_DIR));
test.after(() => {
  profileServer.close();
  candidatesServer.close();
  // remove only the pictures made by these tests
  for (const name of fs.readdirSync(UPLOADS_DIR)) {
    if (!startingFiles.has(name) && name.startsWith('photo-')) fs.rmSync(path.join(UPLOADS_DIR, name), { force: true });
  }
});

function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, email, token: signToken(user) };
}

// the first bytes of real PNG / JPG / WebP files (enough to be recognised)
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(32)]);

function upload(owner, { bytes = PNG, name = 'me.png', token = owner.token, email = owner.email } = {}) {
  const form = new FormData();
  form.append('photo', new Blob([bytes]), name);
  return fetch(`${profileBase}/${encodeURIComponent(email)}/photo`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form
  });
}

function getPhoto(owner, { token = owner.token, email = owner.email } = {}) {
  return fetch(`${profileBase}/${encodeURIComponent(email)}/photo`, { headers: { Authorization: `Bearer ${token}` } });
}

async function hasPhoto(owner) {
  const res = await fetch(`${profileBase}/${encodeURIComponent(owner.email)}`, { headers: { Authorization: `Bearer ${owner.token}` } });
  return (await res.json()).hasPhoto;
}

const photoFileOf = owner => db.prepare('SELECT photo_file AS file FROM profiles WHERE user_id = ?').get(owner.id).file;

// ===== TEST DATA ========================================================

const ana = makeUser('ana', 'jobseeker');
const ben = makeUser('ben', 'jobseeker');
const recruiter = makeUser('rec', 'recruiter');

// ===== AT-24 ============================================================

test('AT-24.4: without a picture there is none to show (the page shows the initials)', async () => {
  assert.strictEqual(await hasPhoto(ana), false);
  assert.strictEqual((await getPhoto(ana)).status, 404);
});

test('AT-24.1: a valid picture is uploaded and can be fetched back', async () => {
  const res = await upload(ana);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(await hasPhoto(ana), true);

  const photo = await getPhoto(ana);
  assert.strictEqual(photo.status, 200);
  assert.strictEqual(photo.headers.get('content-type'), 'image/png');
  assert.deepStrictEqual(Buffer.from(await photo.arrayBuffer()), PNG);
});

test('AT-24.1: JPG and WebP pictures are accepted too', async () => {
  const jpg = makeUser('jay', 'jobseeker');
  assert.strictEqual((await upload(jpg, { bytes: JPG, name: 'me.jpg' })).status, 200);
  assert.strictEqual((await getPhoto(jpg)).headers.get('content-type'), 'image/jpeg');

  const webp = makeUser('wen', 'jobseeker');
  assert.strictEqual((await upload(webp, { bytes: WEBP, name: 'me.webp' })).status, 200);
  assert.strictEqual((await getPhoto(webp)).headers.get('content-type'), 'image/webp');
});

test('AT-24.2: a file that is not a PNG, JPG or WebP picture is rejected (400)', async () => {
  const gif = await upload(ben, { bytes: Buffer.from('GIF89a......'), name: 'me.gif' });
  assert.strictEqual(gif.status, 400);
  assert.match((await gif.json()).error, /PNG, JPG and WebP/);

  const text = await upload(ben, { bytes: Buffer.from('just some text'), name: 'me.png' }); // renamed text file
  assert.strictEqual(text.status, 400);

  const pdf = await upload(ben, { bytes: Buffer.from('%PDF-1.4'), name: 'cv.pdf' });
  assert.strictEqual(pdf.status, 400);

  assert.strictEqual(await hasPhoto(ben), false); // nothing was saved
});

test('AT-24.2: a picture over 2 MB is rejected (413) and not saved', async () => {
  const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);
  const res = await upload(ben, { bytes: big });
  assert.strictEqual(res.status, 413);
  assert.match((await res.json()).error, /2 MB/);
  assert.strictEqual(await hasPhoto(ben), false);
});

test('US-24: no file at all is rejected (400)', async () => {
  const res = await fetch(`${profileBase}/${encodeURIComponent(ben.email)}/photo`, {
    method: 'POST', headers: { Authorization: `Bearer ${ben.token}` }, body: new FormData()
  });
  assert.strictEqual(res.status, 400);
});

test('AT-24.3: a new picture replaces the old one (and the old file is deleted)', async () => {
  const oldFile = photoFileOf(ana);
  assert.ok(fs.existsSync(path.join(UPLOADS_DIR, oldFile)));

  assert.strictEqual((await upload(ana, { bytes: JPG, name: 'new.jpg' })).status, 200);

  const photo = await getPhoto(ana);
  assert.strictEqual(photo.headers.get('content-type'), 'image/jpeg');
  assert.ok(!fs.existsSync(path.join(UPLOADS_DIR, oldFile)));
  assert.notStrictEqual(photoFileOf(ana), oldFile);
});

test('AT-24.5: another user cannot change or read my picture (403)', async () => {
  const change = await upload(ana, { token: ben.token }); // ben tries to upload into ana's account
  assert.strictEqual(change.status, 403);
  const read = await getPhoto(ana, { token: ben.token });
  assert.strictEqual(read.status, 403);
});

test('AT-24.5: not logged in is refused (401)', async () => {
  assert.strictEqual((await upload(ana, { token: 'nope' })).status, 401);
  const res = await fetch(`${profileBase}/${encodeURIComponent(ana.email)}/photo`);
  assert.strictEqual(res.status, 401);
});

test('US-24: saving the profile again keeps the picture', async () => {
  const put = await fetch(`${profileBase}/${encodeURIComponent(ana.email)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ana.token}` },
    body: JSON.stringify({ fullName: 'Ana Test', visibility: 'employers' })
  });
  assert.strictEqual(put.status, 200);
  assert.strictEqual(await hasPhoto(ana), true);
});

test('US-24: a recruiter sees the picture of a candidate whose profile is open', async () => {
  const res = await fetch(`${candidatesBase}/${ana.id}/photo`, { headers: { Authorization: `Bearer ${recruiter.token}` } });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.headers.get('content-type'), 'image/jpeg');

  const profile = await fetch(`${candidatesBase}/${ana.id}`, { headers: { Authorization: `Bearer ${recruiter.token}` } });
  assert.strictEqual((await profile.json()).candidate.hasPhoto, true);
});

test('US-24: a recruiter cannot see the picture of a hidden profile (403) or of a candidate without one (404)', async () => {
  await fetch(`${profileBase}/${encodeURIComponent(ana.email)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ana.token}` },
    body: JSON.stringify({ fullName: 'Ana Test', visibility: 'hidden' })
  });
  const hidden = await fetch(`${candidatesBase}/${ana.id}/photo`, { headers: { Authorization: `Bearer ${recruiter.token}` } });
  assert.strictEqual(hidden.status, 403);

  const none = await fetch(`${candidatesBase}/${ben.id}/photo`, { headers: { Authorization: `Bearer ${recruiter.token}` } });
  assert.strictEqual(none.status, 404);
});

test('US-24: a job seeker cannot use the candidate picture route (403)', async () => {
  const res = await fetch(`${candidatesBase}/${ana.id}/photo`, { headers: { Authorization: `Bearer ${ben.token}` } });
  assert.strictEqual(res.status, 403);
});

// ===== AT-24.6: remove the picture ========================================

function removePhoto(owner, { token = owner.token, email = owner.email } = {}) {
  return fetch(`${profileBase}/${encodeURIComponent(email)}/photo`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${token}` }
  });
}

test('AT-24.6: removing the picture brings the initials back and deletes the file', async () => {
  const cal = makeUser('cal', 'jobseeker');
  assert.strictEqual((await upload(cal)).status, 200);
  const file = photoFileOf(cal);
  assert.ok(fs.existsSync(path.join(UPLOADS_DIR, file)));

  const res = await removePhoto(cal);
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await res.json()).hasPhoto, false);

  assert.strictEqual(await hasPhoto(cal), false);
  assert.strictEqual((await getPhoto(cal)).status, 404);
  assert.ok(!fs.existsSync(path.join(UPLOADS_DIR, file)));
});

test('AT-24.6: a picture can be uploaded again after it was removed', async () => {
  const dee = makeUser('dee', 'jobseeker');
  await upload(dee);
  await removePhoto(dee);
  assert.strictEqual((await upload(dee, { bytes: JPG, name: 'again.jpg' })).status, 200);
  assert.strictEqual(await hasPhoto(dee), true);
});

test('AT-24.6: removing when there is no picture is 404', async () => {
  const eve = makeUser('eve', 'jobseeker');
  assert.strictEqual((await removePhoto(eve)).status, 404);
});

test('AT-24.6: another user cannot remove my picture (403) and it is still there', async () => {
  const fay = makeUser('fay', 'jobseeker');
  const gus = makeUser('gus', 'jobseeker');
  await upload(fay);
  assert.strictEqual((await removePhoto(fay, { token: gus.token })).status, 403);
  assert.strictEqual(await hasPhoto(fay), true);
});

test('AT-24.6: removing the picture while logged out is refused (401)', async () => {
  const hal = makeUser('hal', 'jobseeker');
  await upload(hal);
  assert.strictEqual((await removePhoto(hal, { token: 'nope' })).status, 401);
  assert.strictEqual(await hasPhoto(hal), true);
});