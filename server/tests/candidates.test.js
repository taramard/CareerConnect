// candidates.test.js (Adila)
// Unit tests for US-11: a recruiter opening a job seeker's profile
// (GET /api/candidates/:userId) and the visibility rules that go with it.
//
// HOW TO RUN: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const fs = require('fs');
const path = require('path');
const { db, createUser, getUserByEmail, createJob, addResume } = require('../db');
const { signToken } = require('../auth');
const candidatesRouter = require('../candidates');

const app = express();
app.use(express.json());
app.use('/api/candidates', candidatesRouter);
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api/candidates`;
test.after(() => server.close());

function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, token: signToken(user) };
}

function api(path, { token } = {}) {
  return fetch(base + path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
}

// Saves a profile row for a job seeker (what the profile page does).
function saveProfile(userId, { fullName, location, linkedin, description, visibility }) {
  db.prepare(`
    INSERT INTO profiles (user_id, full_name, location, phone, linkedin, visibility, description)
    VALUES (?, ?, ?, '', ?, ?, ?)`
  ).run(userId, fullName, location, linkedin, visibility, description);
}

// ===== TEST DATA ========================================================

// The resume preview streams real files from server/uploads, so the tests
// create two tiny ones and remove them when they are done.
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const pdfFile = 'test-preview-olivia.pdf';
const applicationPdf = 'test-preview-application.pdf';
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.writeFileSync(path.join(UPLOADS_DIR, pdfFile), '%PDF-1.4 test');
fs.writeFileSync(path.join(UPLOADS_DIR, applicationPdf), '%PDF-1.4 application');
test.after(() => {
  fs.rmSync(path.join(UPLOADS_DIR, pdfFile), { force: true });
  fs.rmSync(path.join(UPLOADS_DIR, applicationPdf), { force: true });
});

const alice = makeUser('alice', 'recruiter');
const bob = makeUser('bob', 'recruiter');

// Alice has one job posting; "applied" seekers apply to it.
const aliceJob = createJob({
  recruiterId: alice.id, title: 'Marketing Lead', company: 'Acme', location: 'Montreal'
});

const openSeeker = makeUser('open', 'jobseeker');
saveProfile(openSeeker.id, {
  fullName: 'Olivia Open', location: 'Montreal, QC', linkedin: 'https://linkedin.com/in/olivia',
  description: 'I love marketing.', visibility: 'employers'
});
addResume(openSeeker.id, { originalName: 'olivia-cv.pdf', storedName: pdfFile, size: 100 });

const hiddenSeeker = makeUser('hidden', 'jobseeker');
saveProfile(hiddenSeeker.id, {
  fullName: 'Hugo Hidden', location: 'Laval, QC', linkedin: '', description: '', visibility: 'hidden'
});

const appliedSeeker = makeUser('applied', 'jobseeker');
saveProfile(appliedSeeker.id, {
  fullName: 'Ana Applied', location: 'Quebec, QC', linkedin: '', description: 'Only for employers I apply to.',
  visibility: 'applied'
});
db.prepare('INSERT INTO applications (job_id, user_id, resume_name, resume_file) VALUES (?, ?, ?, ?)')
  .run(aliceJob.id, appliedSeeker.id, 'cv.pdf', applicationPdf);

const noProfileSeeker = makeUser('newbie', 'jobseeker'); // never saved a profile

// ===== TESTS ============================================================

// "Employers can find you": any recruiter can open it and sees the profile info
test('a profile set to "employers" opens for any recruiter, with its info', async () => {
  const res = await api(`/${openSeeker.id}`, { token: bob.token });
  assert.strictEqual(res.status, 200);
  const { candidate } = await res.json();
  assert.strictEqual(candidate.fullName, 'Olivia Open');
  assert.strictEqual(candidate.location, 'Montreal, QC');
  assert.strictEqual(candidate.linkedin, 'https://linkedin.com/in/olivia');
  assert.strictEqual(candidate.description, 'I love marketing.');
  assert.deepStrictEqual(candidate.resume, { name: 'olivia-cv.pdf' });
});

// A job seeker who never saved a profile still opens (default is "employers")
test('a job seeker without a saved profile opens with their username', async () => {
  const res = await api(`/${noProfileSeeker.id}`, { token: alice.token });
  assert.strictEqual(res.status, 200);
  const { candidate } = await res.json();
  assert.strictEqual(candidate.fullName, 'newbie');
  assert.strictEqual(candidate.description, '');
  assert.strictEqual(candidate.resume, null);
});

// AT-11.2: a hidden profile cannot be opened
test('AT-11.2 a hidden profile cannot be opened (403)', async () => {
  const res = await api(`/${hiddenSeeker.id}`, { token: alice.token });
  assert.strictEqual(res.status, 403);
  const data = await res.json();
  assert.strictEqual(data.candidate, undefined); // no profile info leaked
});

// AT-11.4: job seekers cannot use the candidate routes
test('AT-11.4 a job seeker cannot open a candidate profile (403)', async () => {
  const res = await api(`/${openSeeker.id}`, { token: noProfileSeeker.token });
  assert.strictEqual(res.status, 403);
});

// AT-11.5: "Only employers you apply to" opens for the recruiter they applied to
test('AT-11.5 an applied-only profile opens for the recruiter they applied to', async () => {
  const res = await api(`/${appliedSeeker.id}`, { token: alice.token });
  assert.strictEqual(res.status, 200);
  const { candidate } = await res.json();
  assert.strictEqual(candidate.fullName, 'Ana Applied');
});

// AT-11.6: ...and is refused for any other recruiter
test('AT-11.6 an applied-only profile is refused for other recruiters (403)', async () => {
  const res = await api(`/${appliedSeeker.id}`, { token: bob.token });
  assert.strictEqual(res.status, 403);
});

// Opened from an applicant card: shows the resume they applied with, not the default one
test('with ?application= the profile shows the resume they applied with', async () => {
  const application = db.prepare('SELECT id FROM applications WHERE user_id = ?').get(appliedSeeker.id);
  const res = await api(`/${appliedSeeker.id}?application=${application.id}`, { token: alice.token });
  assert.strictEqual(res.status, 200);
  const { candidate } = await res.json();
  assert.deepStrictEqual(candidate.resume, { name: 'cv.pdf', applicationId: application.id });
});

// An application to ANOTHER recruiter's job must not leak: falls back to no/default resume
test('?application= of another recruiter is ignored', async () => {
  const application = db.prepare('SELECT id FROM applications WHERE user_id = ?').get(appliedSeeker.id);
  const res = await api(`/${openSeeker.id}?application=${application.id}`, { token: bob.token });
  assert.strictEqual(res.status, 200);
  const { candidate } = await res.json();
  assert.deepStrictEqual(candidate.resume, { name: 'olivia-cv.pdf' }); // default, not the application
});

// Resume preview (shown inside the page)
test('the resume preview sends the PDF to show inline', async () => {
  const res = await api(`/${openSeeker.id}/resume/view`, { token: bob.token });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.headers.get('content-type'), 'application/pdf');
  assert.ok(res.headers.get('content-disposition').startsWith('inline'));
});

test('the resume preview with ?application= sends the file they applied with', async () => {
  const application = db.prepare('SELECT id FROM applications WHERE user_id = ?').get(appliedSeeker.id);
  const res = await api(`/${appliedSeeker.id}/resume/view?application=${application.id}`, { token: alice.token });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(await res.text(), '%PDF-1.4 application');
});

test('the resume preview follows the visibility rules (hidden 403, applied-only 403 for others)', async () => {
  const hidden = await api(`/${hiddenSeeker.id}/resume/view`, { token: alice.token });
  assert.strictEqual(hidden.status, 403);
  const other = await api(`/${appliedSeeker.id}/resume/view`, { token: bob.token });
  assert.strictEqual(other.status, 403);
});

test('the resume preview is refused for job seekers and for non-PDF files', async () => {
  const seeker = await api(`/${openSeeker.id}/resume/view`, { token: noProfileSeeker.token });
  assert.strictEqual(seeker.status, 403);

  // a Word resume cannot be previewed (415)
  const wordSeeker = makeUser('wordy', 'jobseeker');
  addResume(wordSeeker.id, { originalName: 'cv.docx', storedName: 'test-preview-word.docx', size: 10 });
  const word = await api(`/${wordSeeker.id}/resume/view`, { token: alice.token });
  assert.strictEqual(word.status, 415);
});

test('not logged in is refused (401)', async () => {
  const res = await api(`/${openSeeker.id}`);
  assert.strictEqual(res.status, 401);
});

test('an unknown id is 404 and a bad id is 400', async () => {
  const missing = await api('/9999', { token: alice.token });
  assert.strictEqual(missing.status, 404);
  const bad = await api('/abc', { token: alice.token });
  assert.strictEqual(bad.status, 400);
});

test('a recruiter account is not a candidate (404)', async () => {
  const res = await api(`/${bob.id}`, { token: alice.token });
  assert.strictEqual(res.status, 404);
});

test('the resume download follows the same rules (hidden -> 403, none -> 404)', async () => {
  const hidden = await api(`/${hiddenSeeker.id}/resume`, { token: alice.token });
  assert.strictEqual(hidden.status, 403);
  const none = await api(`/${noProfileSeeker.id}/resume`, { token: alice.token });
  assert.strictEqual(none.status, 404);
});