// candidates.test.js (Adila)
// Unit tests for US-11: a recruiter opening a job seeker's profile
// (GET /api/candidates/:userId) and the visibility rules that go with it.
// Also US-25: browsing and searching candidates (GET /api/candidates?job=).
//   AT-25.1 and AT-25.2: browsing and searching candidates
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

function api(urlPath, { token } = {}) {
  return fetch(base + urlPath, {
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
const wordFile = 'test-preview-word.docx';
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.writeFileSync(path.join(UPLOADS_DIR, pdfFile), '%PDF-1.4 test');
fs.writeFileSync(path.join(UPLOADS_DIR, applicationPdf), '%PDF-1.4 application');
fs.writeFileSync(path.join(UPLOADS_DIR, wordFile), 'fake docx content');
test.after(() => {
  fs.rmSync(path.join(UPLOADS_DIR, pdfFile), { force: true });
  fs.rmSync(path.join(UPLOADS_DIR, applicationPdf), { force: true });
  fs.rmSync(path.join(UPLOADS_DIR, wordFile), { force: true });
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

// AT-11.1: "Employers can find you": any recruiter can open it and sees the profile info
test('AT-11.1 a profile set to "employers" opens for any recruiter, with its info', async () => {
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
test('US-11: a job seeker without a saved profile opens with their username', async () => {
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

// AT-11.3: opened from an applicant card: shows the resume they applied with, not the default one
test('AT-11.3 with ?application= the profile shows the resume they applied with', async () => {
  const application = db.prepare('SELECT id FROM applications WHERE user_id = ?').get(appliedSeeker.id);
  const res = await api(`/${appliedSeeker.id}?application=${application.id}`, { token: alice.token });
  assert.strictEqual(res.status, 200);
  const { candidate } = await res.json();
  assert.deepStrictEqual(candidate.resume, { name: 'cv.pdf', applicationId: application.id });
});

// An application to ANOTHER recruiter's job must not leak: falls back to no/default resume
test('US-11: ?application= of another recruiter is ignored', async () => {
  const application = db.prepare('SELECT id FROM applications WHERE user_id = ?').get(appliedSeeker.id);
  const res = await api(`/${openSeeker.id}?application=${application.id}`, { token: bob.token });
  assert.strictEqual(res.status, 200);
  const { candidate } = await res.json();
  assert.deepStrictEqual(candidate.resume, { name: 'olivia-cv.pdf' }); // default, not the application
});

// Resume preview (shown inside the page)
test('AT-11.3 the resume preview sends the PDF to show inline', async () => {
  const res = await api(`/${openSeeker.id}/resume/view`, { token: bob.token });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.headers.get('content-type'), 'application/pdf');
  assert.ok(res.headers.get('content-disposition').startsWith('inline'));
});

test('AT-11.3 the resume preview with ?application= sends the file they applied with', async () => {
  const application = db.prepare('SELECT id FROM applications WHERE user_id = ?').get(appliedSeeker.id);
  const res = await api(`/${appliedSeeker.id}/resume/view?application=${application.id}`, { token: alice.token });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(await res.text(), '%PDF-1.4 application');
});

test('US-11: the resume preview follows the visibility rules (hidden 403, applied-only 403 for others)', async () => {
  const hidden = await api(`/${hiddenSeeker.id}/resume/view`, { token: alice.token });
  assert.strictEqual(hidden.status, 403);
  const other = await api(`/${appliedSeeker.id}/resume/view`, { token: bob.token });
  assert.strictEqual(other.status, 403);
});

test('US-11: the resume preview sends a Word (.docx) resume to show inline', async () => {
  const wordSeeker = makeUser('wordy', 'jobseeker');
  addResume(wordSeeker.id, { originalName: 'cv.docx', storedName: wordFile, size: 10 });
  const res = await api(`/${wordSeeker.id}/resume/view`, { token: alice.token });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.ok(res.headers.get('content-disposition').startsWith('inline'));
});

test('US-11: the resume preview is refused for job seekers and for other file types', async () => {
  const seeker = await api(`/${openSeeker.id}/resume/view`, { token: noProfileSeeker.token });
  assert.strictEqual(seeker.status, 403);

  // an old Word (.doc) resume cannot be previewed (415)
  const docSeeker = makeUser('olddoc', 'jobseeker');
  addResume(docSeeker.id, { originalName: 'cv.doc', storedName: 'test-preview-old.doc', size: 10 });
  const doc = await api(`/${docSeeker.id}/resume/view`, { token: alice.token });
  assert.strictEqual(doc.status, 415);
});

test('US-11: not logged in is refused (401)', async () => {
  const res = await api(`/${openSeeker.id}`);
  assert.strictEqual(res.status, 401);
});

test('US-11: an unknown id is 404 and a bad id is 400', async () => {
  const missing = await api('/9999', { token: alice.token });
  assert.strictEqual(missing.status, 404);
  const bad = await api('/abc', { token: alice.token });
  assert.strictEqual(bad.status, 400);
});

test('US-11: a recruiter account is not a candidate (404)', async () => {
  const res = await api(`/${bob.id}`, { token: alice.token });
  assert.strictEqual(res.status, 404);
});

test('US-11: the resume download follows the same rules (hidden -> 403, none -> 404)', async () => {
  const hidden = await api(`/${hiddenSeeker.id}/resume`, { token: alice.token });
  assert.strictEqual(hidden.status, 403);
  const none = await api(`/${noProfileSeeker.id}/resume`, { token: alice.token });
  assert.strictEqual(none.status, 404);
});
// ===== US-25: browsing candidates for a job posting (GET /api/candidates?job=) ======

// Adila (US-25): a job seeker who can be found and who applied to Alice's job
const joiner = makeUser('joiner', 'jobseeker');
saveProfile(joiner.id, {
  fullName: 'Jade Joiner', location: 'Montreal, QC', linkedin: '', description: 'Applied already.', visibility: 'employers'
});
db.prepare('INSERT INTO applications (job_id, user_id, resume_name, resume_file) VALUES (?, ?, ?, ?)')
  .run(aliceJob.id, joiner.id, 'jade.pdf', 'jade.pdf');

async function browse(query, token = alice.token) {
  const res = await api(`?job=${aliceJob.id}${query}`, { token });
  return { res, data: await res.json() };
}
const namesOf = data => data.candidates.map(c => c.fullName);

// AT-25.1: only profiles set to "Employers can find you" appear in the list
test('AT-25.1 the list shows "employers" profiles and never hidden or applied-only ones', async () => {
  const { res, data } = await browse('');
  assert.strictEqual(res.status, 200);
  const names = namesOf(data);
  assert.ok(names.includes('Olivia Open'));
  assert.ok(names.includes('newbie')); // never saved a profile = default "employers", shown by username
  assert.ok(!names.includes('Hugo Hidden'));
  assert.ok(!names.includes('Ana Applied'));
  assert.ok(!names.includes('alice')); // recruiters are not candidates
});

test('AT-25.1 a candidate in the list has only name, location and description (no email)', async () => {
  const { data } = await browse('&q=olivia');
  assert.strictEqual(data.candidates.length, 1);
  const c = data.candidates[0];
  assert.strictEqual(c.id, openSeeker.id);
  assert.strictEqual(c.location, 'Montreal, QC');
  assert.strictEqual(c.description, 'I love marketing.');
  assert.strictEqual(c.email, undefined);
});

// AT-25.2: search by name or location
test('AT-25.2 searching by name or location returns the matching candidates', async () => {
  const byName = await browse('&q=OLIVIA'); // not case sensitive
  assert.deepStrictEqual(namesOf(byName.data), ['Olivia Open']);

  const byLocation = await browse('&q=montreal');
  const names = namesOf(byLocation.data);
  assert.ok(names.includes('Olivia Open') && names.includes('Jade Joiner'));

  // "Quebec, QC" belongs to an applied-only profile, so searching it finds nobody
  const hiddenOne = await browse('&q=quebec');
  assert.strictEqual(hiddenOne.data.candidates.length, 0);
});

test('AT-25.2 a search with no match, or with "%", returns an empty list', async () => {
  const none = await browse('&q=zzzz');
  assert.strictEqual(none.res.status, 200);
  assert.deepStrictEqual(none.data.candidates, []);
  // "%" is just a character, not a wildcard that matches everyone
  const percent = await browse('&q=%25');
  assert.deepStrictEqual(percent.data.candidates, []);
});

test('AT-25.1 the list says who already applied to this job', async () => {
  const { data } = await browse('');
  const jade = data.candidates.find(c => c.id === joiner.id);
  const olivia = data.candidates.find(c => c.id === openSeeker.id);
  assert.strictEqual(jade.applied, true);
  assert.strictEqual(olivia.applied, false);
});

test("AT-25.1 the list needs a job, which has to be the recruiter's own", async () => {
  const noJob = await api('', { token: alice.token });
  assert.strictEqual(noJob.status, 400);
  const unknown = await api('?job=9999', { token: alice.token });
  assert.strictEqual(unknown.status, 404);
  const notYours = await api(`?job=${aliceJob.id}`, { token: bob.token });
  assert.strictEqual(notYours.status, 403);
});

test('AT-25.1 job seekers and logged-out users cannot browse candidates', async () => {
  const seeker = await api(`?job=${aliceJob.id}`, { token: openSeeker.token });
  assert.strictEqual(seeker.status, 403);
  const loggedOut = await api(`?job=${aliceJob.id}`);
  assert.strictEqual(loggedOut.status, 401);
});