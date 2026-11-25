// candidate-keywords.test.js (Adila)
// Unit tests for US-26: a recruiter filtering the candidates they browse by words
// found in the resumes (GET /api/candidates?job=..&keywords=..), and the saving of
// the resume text (resumeText.js). AT-26.1 to AT-26.6.
//
// The text of each resume is put straight in the database here, so these tests do
// not need real PDF/DOCX files. Reading real files is checked by hand (see the PR).
//
// HOW TO RUN: open a terminal in the server folder and type: npm test

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const { db, createUser, getUserByEmail, createJob, addResume } = require('../db');
const { signToken } = require('../auth');
const { ensureResumeText, extractText } = require('../resumeText');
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

// A job seeker with one resume whose text is already saved (text = null: not read yet).
function makeSeeker(username, { text, visibility = 'employers', withResume = true }) {
  const seeker = makeUser(username, 'jobseeker');
  db.prepare(`
    INSERT INTO profiles (user_id, full_name, location, phone, linkedin, visibility, description)
    VALUES (?, ?, 'Montreal', '', '', ?, '')`
  ).run(seeker.id, username, visibility);
  if (withResume) {
    const resume = addResume(seeker.id, { originalName: `${username}.pdf`, storedName: `kw-${username}.pdf`, size: 10 });
    db.prepare('UPDATE resumes SET resume_text = ? WHERE id = ?').run(text, resume.id);
    seeker.resumeId = resume.id;
  }
  return seeker;
}

async function search(keywords, token, extra = '') {
  const res = await fetch(`${base}?job=${aliceJob.id}&keywords=${encodeURIComponent(keywords)}${extra}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const body = await res.json();
  return { status: res.status, names: (body.candidates || []).map(c => c.fullName) };
}

// ===== TEST DATA ========================================================

const alice = makeUser('alice', 'recruiter');
const aliceJob = createJob({ recruiterId: alice.id, title: 'Developer', company: 'Acme', location: 'Montreal' });

makeSeeker('pythonsql', { text: 'Backend developer. Skills: Python, SQL, Docker' });
makeSeeker('pythononly', { text: 'Teacher with some PYTHON experience' });
makeSeeker('hiddenpython', { text: 'Python expert', visibility: 'hidden' });
makeSeeker('jsonly', { text: 'Frontend with JavaScript, C++ and Node.js' });
makeSeeker('noresume', { withResume: false });
makeSeeker('notreadyet', { text: null }); // text not read yet and the file does not exist
const jobSeeker = makeUser('seeker', 'jobseeker');

// ===== AT-26 ============================================================

test('AT-26.1: a keyword in a resume finds the candidate (not case-sensitive)', async () => {
  const { status, names } = await search('python', alice.token);
  assert.strictEqual(status, 200);
  assert.deepStrictEqual(names.sort(), ['pythonsql', 'pythononly'].sort());
});

test('AT-26.2: a keyword in no resume gives an empty list', async () => {
  const { status, names } = await search('rust', alice.token);
  assert.strictEqual(status, 200);
  assert.deepStrictEqual(names, []);
});

test('AT-26.3: several keywords must all be in the resume', async () => {
  const { names } = await search('Python SQL', alice.token);
  assert.deepStrictEqual(names, ['pythonsql']);
});

test('AT-26.4: a hidden profile never appears in a keyword search', async () => {
  const { names } = await search('python', alice.token);
  assert.ok(!names.includes('hiddenpython'));
});

test('AT-26.5: a job seeker cannot use the candidate filter (403)', async () => {
  const { status } = await search('python', jobSeeker.token);
  assert.strictEqual(status, 403);
});

// Adila (US-26 finalization): the search word can be typed in any case.
test('AT-26.1: the keyword can be typed in capitals', async () => {
  const { names } = await search('PYTHON', alice.token);
  assert.deepStrictEqual(names.sort(), ['pythonsql', 'pythononly'].sort());
});

// Adila (US-26 finalization): an "applied only" profile is not in the keyword search either.
test('AT-26.4: an "applied only" profile does not appear in a keyword search', async () => {
  makeSeeker('appliedpython', { text: 'Python expert', visibility: 'applied' });
  const { names } = await search('python', alice.token);
  assert.ok(!names.includes('appliedpython'));
});

test('AT-26.2: a candidate without a resume, or whose text could not be read, is left out', async () => {
  const { status, names } = await search('developer', alice.token);
  assert.strictEqual(status, 200);
  assert.ok(!names.includes('noresume'));
  assert.ok(!names.includes('notreadyet'));
});

test('AT-26.2: a keyword matches whole words only (java does not find javascript)', async () => {
  assert.deepStrictEqual((await search('java', alice.token)).names, []);
  assert.deepStrictEqual((await search('javascript', alice.token)).names, ['jsonly']);
  assert.deepStrictEqual((await search('c++ node.js', alice.token)).names, ['jsonly']);
});

test('AT-26.1: keywords can be combined with the name search', async () => {
  const { names } = await search('python', alice.token, '&q=pythonsql');
  assert.deepStrictEqual(names, ['pythonsql']);
});

test('AT-26.1: an empty keywords box lists everyone who can be browsed, as before', async () => {
  const { names } = await search('   ', alice.token);
  assert.ok(names.includes('pythonsql') && names.includes('noresume'));
  assert.ok(!names.includes('hiddenpython'));
});

test('AT-26.1: the default resume is the one searched, not the others', async () => {
  const seeker = makeSeeker('twoResumes', { text: 'Cooking and baking' });
  const second = addResume(seeker.id, { originalName: 'second.pdf', storedName: 'kw-second.pdf', size: 10 });
  db.prepare('UPDATE resumes SET resume_text = ? WHERE id = ?').run('Python wizard', second.id);
  assert.deepStrictEqual((await search('python', alice.token)).names.includes('twoResumes'), false);
  assert.deepStrictEqual((await search('baking', alice.token)).names, ['twoResumes']);
});

// ===== resumeText.js ====================================================

test('AT-26.6: ensureResumeText reads a resume once and saves its text', async () => {
  const seeker = makeSeeker('lazy', { text: null });
  let calls = 0;
  const fake = async () => { calls += 1; return 'Fresh text'; };
  assert.strictEqual(await ensureResumeText(seeker.resumeId, fake), 'Fresh text');
  assert.strictEqual(await ensureResumeText(seeker.resumeId, fake), 'Fresh text');
  assert.strictEqual(calls, 1); // the second time it comes from the database
});

test('AT-26.6: ensureResumeText saves nothing when the files cannot be read right now', async () => {
  const seeker = makeSeeker('later', { text: null });
  assert.strictEqual(await ensureResumeText(seeker.resumeId, async () => null), '');
  const row = db.prepare('SELECT resume_text AS text FROM resumes WHERE id = ?').get(seeker.resumeId);
  assert.strictEqual(row.text, null); // still to do, tried again next time
});

test('AT-26.6: ensureResumeText keeps an empty text for an unreadable file (no retry)', async () => {
  const seeker = makeSeeker('broken', { text: null });
  await ensureResumeText(seeker.resumeId, async () => '');
  const row = db.prepare('SELECT resume_text AS text FROM resumes WHERE id = ?').get(seeker.resumeId);
  assert.strictEqual(row.text, '');
});

test('AT-26.6: ensureResumeText on an unknown resume gives an empty text', async () => {
  assert.strictEqual(await ensureResumeText(999999), '');
});

test('AT-26.6: extractText gives no text for other file types and for missing or outside files', async () => {
  assert.strictEqual(await extractText('notes.txt'), '');
  // a missing file is "no text" ('' ) or, when the reading libraries are not installed, "try again later" (null)
  assert.ok([null, ''].includes(await extractText('does-not-exist.pdf')));
  assert.ok([null, ''].includes(await extractText('../../package.json.pdf'))); // a path outside uploads is never read
});