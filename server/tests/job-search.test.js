// Unit tests for US-06: search and filter job listings (GET /api/jobs, GET /api/jobs/filters)
//   - AT-06.1: keyword search, each filter, and combined filters
//   - AT-06.2: empty results and error messages
//   - AT-06.3: clearing one filter, and resetting all filters
//   - AT-06.4: closed postings never appear
// The buttons and the "No jobs found" text are in the browser, so they are tested manually.

// IMPORTANT: this must come BEFORE db.js is loaded (temporary in-memory database).
process.env.DB_FILE = ':memory:';

const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const { createUser, getUserByEmail, createJob, closeJob, reopenJob, parseSalary } = require('../db');
const { signToken } = require('../auth');
const jobsRouter = require('../jobSearch');

const app = express();
app.use(express.json());
app.use('/api/jobs', jobsRouter);
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api/jobs`;
test.after(() => server.close());

function makeUser(username, accountType) {
  const email = `${username}@test.com`;
  createUser({ username, email, passwordHash: 'x', accountType });
  const user = getUserByEmail(email);
  return { id: user.id, token: signToken(user) };
}

// ----- Sample jobs -----

const recruiter = makeUser('searchrecruiter', 'recruiter');
const seeker = makeUser('searchseeker', 'jobseeker');

function addJob(fields) {
  return createJob({ category: 'Other', skills: [], recruiterId: recruiter.id, ...fields });
}

addJob({ title: 'Frontend Developer', company: 'Acme', location: 'Montréal, QC', type: 'Full-time',
  category: 'Technology', salary: '$60,000 - $80,000', description: 'Build pages for shoppers', postedAt: '2026-01-05' });
addJob({ title: 'Backend Developer', company: 'Globex', location: 'Toronto, ON', type: 'Full-time',
  category: 'Technology', salary: '$90,000 - $110,000', description: 'Maintain payment services', postedAt: '2026-01-04' });
addJob({ title: 'Mobile Developer', company: 'Initech', location: 'Montréal, QC', type: 'Contract',
  category: 'Technology', salary: '$65,000 - $75,000', description: 'Ship phone releases', postedAt: '2026-01-03' });
addJob({ title: 'Chef', company: 'Bistro', location: 'Laval, QC', type: 'part-time',
  salary: '$25/hour', description: 'Cook meals', postedAt: '2026-01-02' });
addJob({ title: 'Nurse', company: 'Clinic', location: 'Montréal, QC', type: 'full-time',
  description: 'Care for patients', postedAt: '2026-01-01' }); // no salary listed
const closedJob = addJob({ title: 'Closed Pilot', company: 'Skyways', location: 'Halifax, NS', type: 'Seasonal',
  category: 'Aviation', salary: '$95,000', description: 'Fly planes', postedAt: '2026-01-06' });
closeJob(closedJob.id);

const ALL_OPEN = ['Frontend Developer', 'Backend Developer', 'Mobile Developer', 'Chef', 'Nurse']; // newest first

// ----- Helpers -----

async function search(params = {}) {
  const res = await fetch(`${base}?${new URLSearchParams(params)}`);
  return { status: res.status, body: await res.json() };
}

// Checks that a search returns exactly these job titles (in any order).
async function expectTitles(params, expected) {
  const { status, body } = await search(params);
  assert.strictEqual(status, 200);
  assert.deepStrictEqual(body.jobs.map(job => job.title).sort(), [...expected].sort());
  assert.strictEqual(body.count, expected.length);
}

async function expectError(params, message) {
  const { status, body } = await search(params);
  assert.strictEqual(status, 400);
  assert.match(body.error, message);
}

// ----- AT-06.1: keyword search -----

test('AT-06.1: keyword matches the job title', () =>
  expectTitles({ keywords: 'frontend' }, ['Frontend Developer']));

test('AT-06.1: keyword matches the company name', () =>
  expectTitles({ keywords: 'globex' }, ['Backend Developer']));

test('AT-06.1: keyword matches the description', () =>
  expectTitles({ keywords: 'shoppers' }, ['Frontend Developer']));

test('AT-06.1: keyword ignores capitals', () =>
  expectTitles({ keywords: 'ACME' }, ['Frontend Developer']));

test('AT-06.1: keyword matches the middle of a word', () =>
  expectTitles({ keywords: 'evelop' }, ['Frontend Developer', 'Backend Developer', 'Mobile Developer']));

test('AT-06.1: the word bank finds related words ("programmer" finds developers)', () =>
  expectTitles({ keywords: 'programmer' }, ['Frontend Developer', 'Backend Developer', 'Mobile Developer']));

test('AT-06.1: a word-bank extra only matches the start of a word', async () => {
  // "mobile" adds "app", which must not match the middle of "wrapped"
  const job = addJob({ title: 'Florist', company: 'Petals', location: 'Regina, SK', description: 'Sell wrapped roses' });
  try {
    await expectTitles({ keywords: 'mobile' }, ['Mobile Developer']);
  } finally {
    closeJob(job.id);
  }
});

test('AT-06.1: a title match is listed before a description match', async () => {
  const job = addJob({ title: 'Assistant', company: 'Cafe', location: 'Regina, SK', description: 'Help the chef', postedAt: '2026-02-01' });
  try {
    const { body } = await search({ keywords: 'chef' });
    assert.deepStrictEqual(body.jobs.map(j => j.title), ['Chef', 'Assistant']);
  } finally {
    closeJob(job.id);
  }
});

test('AT-06.1: an ignored word only returns jobs that contain it', () =>
  expectTitles({ keywords: 'for' }, ['Frontend Developer', 'Nurse']));

// ----- AT-06.1: each filter -----

test('AT-06.1: location filter works without the accent', () =>
  expectTitles({ location: 'montreal' }, ['Frontend Developer', 'Mobile Developer', 'Nurse']));

test('AT-06.1: location filter works with the accent', () =>
  expectTitles({ location: 'Montréal, QC' }, ['Frontend Developer', 'Mobile Developer', 'Nurse']));

test('AT-06.1: location filter accepts a province ("ON" does not match "Montréal")', () =>
  expectTitles({ location: 'ON' }, ['Backend Developer']));

test('AT-06.1: location filter skips an empty part before the comma', () =>
  expectTitles({ location: ',ON' }, ['Backend Developer']));

test('AT-06.1: job type filter ignores capitals', () =>
  expectTitles({ type: 'Full-time' }, ['Frontend Developer', 'Backend Developer', 'Nurse']));

test('AT-06.1: category filter', () =>
  expectTitles({ category: 'Technology' }, ['Frontend Developer', 'Backend Developer', 'Mobile Developer']));

test('AT-06.1: minimum salary filter leaves out lower and unlisted salaries', () =>
  expectTitles({ salaryMin: '78000' }, ['Frontend Developer', 'Backend Developer']));

test('AT-06.1: maximum salary filter leaves out higher and unlisted salaries', () =>
  expectTitles({ salaryMax: '62000' }, ['Frontend Developer', 'Chef']));

test('AT-06.1: salary range filter keeps jobs that overlap the range', () =>
  expectTitles({ salaryMin: '76000', salaryMax: '85000' }, ['Frontend Developer']));

test('AT-06.1: salary limits are inclusive', () =>
  expectTitles({ salaryMin: '80000', salaryMax: '90000' }, ['Frontend Developer', 'Backend Developer']));

test('AT-06.1: hourly pay is compared as a yearly salary ($25/hour = $52,000)', () =>
  expectTitles({ salaryMin: '52000', salaryMax: '52000' }, ['Chef']));

test('AT-06.1: hourly wage filter finds hourly jobs and converts yearly salaries', async () => {
  await expectTitles({ salaryMin: '25', salaryMax: '25', salaryUnit: 'hour' }, ['Chef']);
  await expectTitles({ salaryMin: '45', salaryUnit: 'hour' }, ['Backend Developer']); // $93,600 a year
});

test('AT-06.1: hourly pay is understood in its usual short forms', () => {
  for (const text of ['$25/hour', '$25 hourly', '25$/h', '$25/H', '$25/hr', '25 hrs', '$25 per h']) {
    assert.deepStrictEqual(parseSalary(text), { min: 52000, max: 52000 }, text);
  }
  assert.deepStrictEqual(parseSalary('$60,000 with health benefits'), { min: 60000, max: 60000 });
});

test('AT-06.1: a "25$/h" job does not appear under a lower maximum wage', async () => {
  const job = addJob({ title: 'Barista', company: 'Beans', location: 'Regina, SK', salary: '25$/h' });
  try {
    await expectTitles({ salaryMax: '21', salaryUnit: 'hour' }, []);
    await expectTitles({ salaryMin: '25', salaryMax: '25', salaryUnit: 'hour' }, ['Chef', 'Barista']);
  } finally {
    closeJob(job.id);
  }
});

test('AT-06.1: hourly wage filter accepts cents', () =>
  expectTitles({ salaryMax: '25.50', salaryUnit: 'hour' }, ['Chef']));

test('AT-06.1: hourly wage filter combines with the other filters', () =>
  expectTitles({ ...COMBINED, salaryMin: '35', salaryUnit: 'hour' }, ['Frontend Developer']));

test('AT-06.1: /filters merges job types that differ only by capitals', async () => {
  const body = await (await fetch(`${base}/filters`)).json();
  assert.deepStrictEqual(body.types, ['Contract', 'Full-time', 'Part-time']);
  assert.deepStrictEqual(body.categories, ['Other', 'Technology']);
});

// ----- AT-06.1: combined filters -----

// Every filter here is needed: the AT-06.3 tests remove them one at a time.
const COMBINED = { keywords: 'developer', location: 'Montreal', type: 'Full-time', salaryMin: '70000' };

test('AT-06.1: combined filters only return jobs that match all of them', () =>
  expectTitles(COMBINED, ['Frontend Developer']));

test('AT-06.1: a job that fails just one of the combined filters is left out', () =>
  expectTitles({ ...COMBINED, salaryMin: '85000' }, []));

// ----- AT-06.2: empty results and errors -----

test('AT-06.2: no match returns an empty list (200), not an error', () =>
  expectTitles({ keywords: 'zzzz' }, []));

test('AT-06.2: a keyword made only of symbols does not return every job', () =>
  expectTitles({ keywords: '!!!' }, []));

test('AT-06.2: an unknown location returns an empty list', () =>
  expectTitles({ location: 'Atlantis' }, []));

test('AT-06.2: a salary that is not a number is rejected (400)', async () => {
  await expectError({ salaryMin: 'abc' }, /whole number/);
  await expectError({ salaryMax: 'abc' }, /whole number/);
});

test('AT-06.2: an invalid hourly wage is rejected (400)', async () => {
  await expectError({ salaryMin: 'abc', salaryUnit: 'hour' }, /Hourly wage/);
  await expectError({ salaryMin: '30', salaryMax: '20', salaryUnit: 'hour' }, /cannot be higher/);
});

test('AT-06.2: a negative salary is rejected (400)', () =>
  expectError({ salaryMin: '-5' }, /whole number/));

test('AT-06.2: a minimum salary above the maximum is rejected (400)', () =>
  expectError({ salaryMin: '90000', salaryMax: '50000' }, /cannot be higher/));

// ----- AT-06.3: clearing filters -----

// The same search without one filter, like clicking the x on its chip.
function without(name) {
  const params = { ...COMBINED };
  delete params[name];
  return params;
}

test('AT-06.3: clearing the job type keeps the other filters', () =>
  expectTitles(without('type'), ['Frontend Developer', 'Mobile Developer']));

test('AT-06.3: clearing the location keeps the other filters', () =>
  expectTitles(without('location'), ['Frontend Developer', 'Backend Developer']));

test('AT-06.3: clearing the keyword and salary keeps the other filters', () =>
  expectTitles({ location: COMBINED.location, type: COMBINED.type }, ['Frontend Developer', 'Nurse']));

test('AT-06.3: resetting all filters returns every open job, newest first', async () => {
  const { body } = await search();
  assert.deepStrictEqual(body.jobs.map(job => job.title), ALL_OPEN);
});

test('AT-06.3: empty filters count as cleared', () =>
  expectTitles({ keywords: '', location: '', category: '', type: '', salaryMin: '', salaryMax: '' }, ALL_OPEN));

// ----- AT-06.4: closed postings -----

test('AT-06.4: a closed job is not found by keyword', () =>
  expectTitles({ keywords: 'pilot' }, []));

test('AT-06.4: a closed job is not found by any filter', async () => {
  await expectTitles({ location: 'Halifax' }, []);
  await expectTitles({ type: 'Seasonal' }, []);
  await expectTitles({ category: 'Aviation' }, []);
  await expectTitles({ salaryMin: '95000', salaryMax: '95000' }, ['Backend Developer']);
});

test('AT-06.4: closed jobs do not add options to /filters', async () => {
  const body = await (await fetch(`${base}/filters`)).json();
  assert.ok(!body.types.includes('Seasonal'));
  assert.ok(!body.categories.includes('Aviation'));
});

test('AT-06.4: a reopened job can be found again, and closing hides it again', async () => {
  reopenJob(closedJob.id);
  try {
    await expectTitles({ keywords: 'pilot' }, ['Closed Pilot']);
  } finally {
    closeJob(closedJob.id);
  }
  await expectTitles({ keywords: 'pilot' }, []);
});

// ----- Integration checklist: roles -----

test('US-06: search works logged out, but posting a job needs a login (401) and a recruiter (403)', async () => {
  assert.strictEqual((await search()).status, 200);

  const post = (headers) => fetch(base, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ title: 'X', company: 'X', location: 'X' })
  });
  assert.strictEqual((await post({})).status, 401);
  assert.strictEqual((await post({ Authorization: `Bearer ${seeker.token}` })).status, 403);
});
