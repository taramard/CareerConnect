// jobSearch.js (AMREEN)
// Job search using a "word bank": a list of related words/synonyms that lets a
// search for "dev" also find "developer", "js" find "javascript", etc.
// Jobs live in the "jobs" and "job_skills" tables of the SQLite database (see db.js).

const express = require('express');
const { getAllJobs, getJobById, getJobsByRecruiter, createJob, updateJob, closeJob, reopenJob, HOURS_PER_YEAR } = require('./db'); // SQLite database
// Adila - verifies the request actually comes from a logged-in user before
// handing back a recruiter's own job postings (see server/auth.js).
const { requireAuth } = require('./auth');

const router = express.Router();

// Pulls every job card (with its skills) from the database.
function readJobs() {
  return getAllJobs();
}

// --- THE WORD BANK ---------------------------------------------------------

// Words that carry no meaning in a search ("a job in montreal" -> "montreal").
const STOP_WORDS = new Set([
  'a', 'an', 'at', 'the', 'in', 'of', 'for', 'and', 'or', 'to', 'job', 'jobs',
  'work', 'position', 'role', 'with', 'near', 'i', 'am', 'looking'
]);

// Related words. Searching any key also searches its list.
// Add as many as you like: this is what makes the search feel "smart".
const WORD_BANK = {
  dev: ['developer', 'development', 'engineer', 'programmer'],
  developer: ['dev', 'engineer', 'programmer', 'software'],
  engineer: ['developer', 'engineering'],
  programmer: ['developer', 'software', 'engineer'],
  software: ['developer', 'engineer', 'programmer'],
  js: ['javascript', 'node', 'react'],
  javascript: ['js', 'node', 'react'],
  node: ['nodejs', 'javascript', 'express'],
  frontend: ['front-end', 'web', 'react', 'html', 'css', 'ui'],
  backend: ['back-end', 'node', 'express', 'sql', 'server'],
  fullstack: ['full', 'stack', 'web'],
  web: ['website', 'html', 'css', 'javascript', 'frontend', 'js'],
  data: ['analyst', 'analytics', 'sql', 'python', 'machine'],
  analyst: ['analytics', 'data'],
  ml: ['machine', 'learning', 'ai', 'pytorch'],
  ai: ['machine', 'learning', 'ml'],
  design: ['designer', 'ux', 'ui', 'figma'],
  designer: ['design', 'ux', 'ui', 'figma'],
  ux: ['design', 'ui', 'user'],
  ui: ['design', 'ux', 'interface'],
  security: ['cybersecurity', 'cyber', 'infosec'],
  cyber: ['cybersecurity', 'security'],
  cloud: ['aws', 'devops', 'docker', 'kubernetes'],
  devops: ['cloud', 'aws', 'docker', 'kubernetes', 'ci/cd'],
  mobile: ['ios', 'android', 'swift', 'kotlin', 'app'],
  ios: ['swift', 'mobile'],
  android: ['kotlin', 'mobile'],
  intern: ['internship', 'co-op', 'coop', 'student'],
  internship: ['intern', 'co-op', 'coop', 'student'],
  coop: ['co-op', 'intern', 'internship'],
  student: ['intern', 'internship', 'junior'],
  junior: ['entry', 'graduate', 'intern'],
  support: ['customer', 'help', 'service'],
  marketing: ['social', 'seo', 'campaign', 'content'],
  qa: ['testing', 'tester', 'quality'],
  tester: ['qa', 'testing', 'quality'],
  remote: ['home', 'anywhere']
};

// --- SEARCH LOGIC ----------------------------------------------------------

// Lowercase, strip accents (é -> e), and keep letters/numbers/+/#/-//.
function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

// Splits text into clean words.
function tokenize(text) {
  return normalize(text)
    .replace(/[^a-z0-9+#\-/\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word && !STOP_WORDS.has(word));
}

// Turns the user's words into a Map of word -> weight.
// What the user typed counts fully (1), word-bank extras count half (0.5).
function expandQuery(words) {
  const terms = new Map();
  words.forEach(w => terms.set(w, 1));
  words.forEach(w => {
    (WORD_BANK[w] || []).forEach(extra => {
      if (!terms.has(extra)) terms.set(extra, 0.5);
    });
  });
  return terms;
}

// Does this term appear in the text?
// Words the user typed match anywhere in a word ("evelop" finds "developer").
// Word-bank extras only match the start, and very short terms ("c", "qa") must
// match a whole word to avoid noise.
function termMatches(term, fieldWords, typedByUser) {
  return fieldWords.some(w => {
    if (term.length < 3) return w === term;
    return typedByUser ? w.includes(term) : w.startsWith(term);
  });
}

// How much each part of a job listing is worth when it matches.
const FIELD_WEIGHTS = { title: 5, skills: 3, company: 2, description: 1 };

function scoreJob(job, terms) {
  const fields = {
    title: tokenize(job.title),
    skills: tokenize((job.skills || []).join(' ')),
    company: tokenize(job.company),
    description: tokenize(job.description)
  };

  let score = 0;
  terms.forEach((termWeight, term) => {
    for (const field in FIELD_WEIGHTS) {
      if (termMatches(term, fields[field], termWeight === 1)) {
        score += FIELD_WEIGHTS[field] * termWeight;
      }
    }
  });
  return score;
}

// Used when every typed word was ignored by tokenize ("work", "!!!").
function containsText(job, text) {
  return [job.title, job.company, job.description]
    .some(field => normalize(field).includes(text));
}

// "Montréal, QC" -> "montreal". Only the first non-empty part is used for matching.
function matchesLocation(job, locationQuery) {
  const city = normalize(locationQuery).split(',').map(part => part.trim()).find(Boolean) || '';
  if (!city) return true;
  // Match from the start of a word, so "ON" finds "Toronto, ON" but not "Montréal".
  return ` ${normalize(job.location)}`.replace(/[^a-z0-9]+/g, ' ').includes(` ${city.replace(/[^a-z0-9]+/g, ' ')}`);
}

// For the dropdown filters (category, job type): the job must match exactly.
// An empty choice ("All categories") lets every job through.
function matchesExact(jobValue, wanted) {
  const wantedClean = normalize(wanted).trim();
  if (!wantedClean) return true;
  return normalize(jobValue).trim() === wantedClean;
}

// Tara - Salary range filter
// When a salary filter is set, jobs with no salary listed are left out.
function matchesSalary(job, min, max) {
  if (min === null && max === null) return true;
  if (job.salaryMin === null || job.salaryMax === null) return false;
  if (min !== null && job.salaryMax < min) return false;
  if (max !== null && job.salaryMin > max) return false;
  return true;
}

// Reads a salary from the URL as a yearly number. Hourly wages may have cents and are
// converted with the same hours per year that parseSalary uses.
function readSalaryParam(value, hourly) {
  const clean = String(value || '').replace(/[$,\s]/g, '');
  if (!clean) return null;
  if (hourly) return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * HOURS_PER_YEAR) : NaN;
  return /^\d+$/.test(clean) ? Number(clean) : NaN;
}

// --- ROUTES ----------------------------------------------------------------

// GET /api/jobs?keywords=web dev&location=Montreal&category=Technology&type=Full-time&salaryMin=50000&salaryMax=80000
// Add &salaryUnit=hour to give salaryMin/salaryMax as hourly wages (salaryMin=25).
router.get('/', (req, res) => {
  const keywords = req.query.keywords || '';
  const location = req.query.location || '';
  const category = req.query.category || '';
  const type = req.query.type || '';
  const hourly = req.query.salaryUnit === 'hour';
  const salaryMin = readSalaryParam(req.query.salaryMin, hourly);
  const salaryMax = readSalaryParam(req.query.salaryMax, hourly);

  if (Number.isNaN(salaryMin) || Number.isNaN(salaryMax)) {
    return res.status(400).json({
      error: hourly ? 'Hourly wage must be a number, like 25 or 25.50.' : 'Salary must be a whole number, like 50000.'
    });
  }
  if (salaryMin !== null && salaryMax !== null && salaryMin > salaryMax) {
    return res.status(400).json({ error: 'Minimum salary cannot be higher than maximum salary.' });
  }

  const terms = expandQuery(tokenize(keywords));
  const plainText = normalize(keywords).trim();

  // Filters first: location, category, job type and salary (a job must pass ALL of them)
  let results = readJobs()
    .filter(job => job.status !== 'closed') // Adila - closed postings don't appear in search (US-05, 5.5)
    .filter(job => matchesLocation(job, location))
    .filter(job => matchesExact(job.category, category))
    .filter(job => matchesExact(job.type, type))
    .filter(job => matchesSalary(job, salaryMin, salaryMax));

  if (terms.size > 0) {
    // Keywords: score, drop non-matches, best match first (ties: newest first)
    results = results
      .map(job => ({ ...job, score: scoreJob(job, terms) }))
      .filter(job => job.score > 0)
      .sort((a, b) => b.score - a.score || b.postedAt.localeCompare(a.postedAt));
  } else {
    // No scored words: use plain text if something was typed, newest first.
    if (plainText) {
      results = results.filter(job => containsText(job, plainText));
    }
    results.sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  }

  res.json({ count: results.length, jobs: results });
});

// Adila - GET /api/jobs/mine -> only the jobs posted by the logged-in recruiter (US-16, recruiter dashboard)
router.get('/mine', requireAuth, (req, res) => {
  if (req.user.accountType !== 'recruiter') {
    return res.status(403).json({ error: 'Only recruiters have job postings.' });
  }
  const jobs = getJobsByRecruiter(req.user.id);
  res.json({ count: jobs.length, jobs });
});

// Adila - POST /api/jobs -> creates a new job posting owned by the logged-in recruiter (US-05, 5.2a)
router.post('/', requireAuth, (req, res) => {
  if (req.user.accountType !== 'recruiter') {
    return res.status(403).json({ error: 'Only recruiters can post jobs.' });
  }

  const { title, company, location, type, category, salary, description, skills, deadline } = req.body;

  // 5.4 - required fields, validated before the posting is created
  if (!title || !company || !location) {
    return res.status(400).json({ error: 'Title, company and location are required.' });
  }

  // Elsa - deadline must be a date (Year-Month-Day) for notifications
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
    return res.status(400).json({ error: 'Deadline must be a date (YYYY-MM-DD).' });
  }

  const job = createJob({
    title,
    company,
    location,
    type: type || null,
    category: category || null,
    salary: salary || null,
    description: description || null,
    recruiterId: req.user.id,
    skills: Array.isArray(skills) ? skills : [],
    deadline: deadline || null // Elsa - notifications, last day to apply
  });

  res.status(201).json({ job });
});

// Adila - PUT /api/jobs/:id -> edits a job posting, owner-only (US-05, 5.2b)
router.put('/:id', requireAuth, (req, res) => {
  if (req.user.accountType !== 'recruiter') {
    return res.status(403).json({ error: 'Only recruiters can edit job postings.' });
  }

  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'Invalid job id.' });
  }

  const existing = getJobById(id);
  if (!existing) {
    return res.status(404).json({ error: 'Job not found.' });
  }
  if (existing.recruiterId !== req.user.id) {
    return res.status(403).json({ error: "You don't have access to this job posting." });
  }

  const { title, company, location, type, category, salary, description, skills, deadline } = req.body;
  if (!title || !company || !location) {
    return res.status(400).json({ error: 'Title, company and location are required.' });
  }

  // Elsa - deadline must be a date (Year-Month-Day) for notifications
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
    return res.status(400).json({ error: 'Deadline must be a date (YYYY-MM-DD).' });
  }
  
  const job = updateJob(id, { title, company, location, type, category, salary, description, skills, deadline });
  res.json({ job });
});

// Adila - PATCH /api/jobs/:id/close -> closes a job posting, owner-only (US-05, 5.2c)
router.patch('/:id/close', requireAuth, (req, res) => {
  if (req.user.accountType !== 'recruiter') {
    return res.status(403).json({ error: 'Only recruiters can close job postings.' });
  }

  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'Invalid job id.' });
  }

  const existing = getJobById(id);
  if (!existing) {
    return res.status(404).json({ error: 'Job not found.' });
  }
  if (existing.recruiterId !== req.user.id) {
    return res.status(403).json({ error: "You don't have access to this job posting." });
  }

  const job = closeJob(id);
  res.json({ job });
});

// Adila - PATCH /api/jobs/:id/restore -> restores (reopens) an archived/closed job posting, owner-only (US-22, 22.2)
// Archiving a job is the existing /close endpoint above; this undoes it.
router.patch('/:id/restore', requireAuth, (req, res) => {
  if (req.user.accountType !== 'recruiter') {
    return res.status(403).json({ error: 'Only recruiters can restore job postings.' });
  }

  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'Invalid job id.' });
  }

  const existing = getJobById(id);
  if (!existing) {
    return res.status(404).json({ error: 'Job not found.' });
  }
  if (existing.recruiterId !== req.user.id) {
    return res.status(403).json({ error: "You don't have access to this job posting." });
  }

  const job = reopenJob(id);
  res.json({ job });
});

// GET /api/jobs/filters  -> { categories: [...], types: [...] }
// Built from the jobs in the database, so new categories appear automatically.
// (Must stay ABOVE the "/:id" route, or "filters" would be treated as an id.)
router.get('/filters', (req, res) => {
  const jobs = readJobs().filter(job => job.status !== 'closed');
  // "full-time" and "Full-time" are one option, shown with a capital first letter.
  const unique = (field) => {
    const options = new Map();
    jobs.forEach(job => {
      const value = String(job[field] || '').trim();
      const key = normalize(value);
      if (key && !options.has(key)) {
        options.set(key, value[0].toUpperCase() + value.slice(1));
      }
    });
    return [...options.values()].sort((a, b) => a.localeCompare(b));
  };

  res.json({ categories: unique('category'), types: unique('type') });
});

// GET /api/jobs/3  -> { job: {...} }   (used by the job details page)
router.get('/:id', (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || String(id) !== req.params.id) {
    return res.status(400).json({ error: 'Invalid job id.' });
  }

  const job = getJobById(id);
  if (!job) {
    return res.status(404).json({ error: 'Job not found.' });
  }

  res.json({ job });
});

module.exports = router;
