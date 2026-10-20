// jobSearch.js (AMREEN)
// Uploaded by ELSA - temporary older version
// Job search using a "word bank": a list of related words/synonyms that lets a
// search for "dev" also find "developer", "js" find "javascript", etc.
// Jobs live in the "jobs" and "job_skills" tables of the SQLite database (see db.js).

const express = require('express');
const { getAllJobs } = require('./db'); // SQLite database

const router = express.Router();

// Pulls every job card (with its skills) from the database.
function readJobs() {
  return getAllJobs();
}

// --- THE WORD BANK ---------------------------------------------------------

// Words that carry no meaning in a search ("a job in montreal" -> "montreal").
const STOP_WORDS = new Set([
  'a', 'an', 'at', 'the', 'in', 'at', 'of', 'for', 'and', 'or', 'to', 'job', 'jobs',
  'work', 'position', 'role', 'with', 'near', 'I', 'am', 'looking'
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

// Does this term appear in the text? Prefix match so "develop" finds "developer".
// Very short terms ("c", "qa") must match a whole word to avoid noise.
function termMatches(term, fieldWords) {
  return fieldWords.some(w => (term.length < 3 ? w === term : w.startsWith(term)));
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
      if (termMatches(term, fields[field])) {
        score += FIELD_WEIGHTS[field] * termWeight;
      }
    }
  });
  return score;
}

// "Montréal, QC" -> "montreal". Only the city part is used for matching.
function matchesLocation(job, locationQuery) {
  const city = normalize(locationQuery).split(',')[0].trim();
  if (!city) return true;
  return normalize(job.location).includes(city);
}

// --- ROUTE -----------------------------------------------------------------

// GET /api/jobs?keywords=web dev&location=Montreal
router.get('/', (req, res) => {
  const keywords = req.query.keywords || '';
  const location = req.query.location || '';

  const terms = expandQuery(tokenize(keywords));
  let results = readJobs().filter(job => matchesLocation(job, location));

  if (terms.size > 0) {
    results = results
      .map(job => ({ ...job, score: scoreJob(job, terms) }))
      .filter(job => job.score > 0)
      .sort((a, b) => b.score - a.score);
  } else {
    // No keywords: show everything in that location, newest first.
    results.sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  }

  res.json({ count: results.length, jobs: results });
});

module.exports = router;
