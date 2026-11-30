// recommendations.js (ELSA)
// AI job recommendations and job preferences
// Sends the preferences, resume and newest jobs to the ai backend

const express = require('express');
const { db } = require('./db');
const { requireAuth } = require('./auth');
const { ensureResumeText } = require('./resumeText'); // Resume text

const router = express.Router();

// Constants --------------------------------------------------------------------------------------------
// Can modify the Max jobs and max results if needed !!!!!!!!!!!!!
const AI_URL = process.env.RECOMMEND_AI_URL || 'http://localhost:5001/api/job-recommendations';
const TIME_LIMIT_MS = 30000; // Time limit for response 30s
const MAX_JOBS = 50; // Only the 50 newest jobs are sent to the ai
const MAX_RESULTS = 10; // Top 10 shown)
const MAX_RESUME_CHARS = 6000; // Shortens resume for the ai
const MAX_DESCRIPTION_CHARS = 300; // Shortens job descriptions for the ai

// Quiz options
const JOB_TYPES = ['Full-time', 'Part-time', 'Internship', 'Co-op' , 'Contract'];
const MAX_CHOICES = 5; // Max 5 titles and 5 locations

const AI_ERROR = "We couldn't load your recommendations right now. Please try again.";

// Database  --------------------------------------------------------------------------------------------
const queries = {
  getPrefs:  db.prepare('SELECT titles, locations, job_types FROM job_preferences WHERE user_id = ?'),
  savePrefs: db.prepare(`
    INSERT INTO job_preferences (user_id, titles, locations, job_types) VALUES (?, ?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET
      titles = excluded.titles, locations = excluded.locations,
      job_types = excluded.job_types, updated_at = datetime('now')`), // Replaces old preferences

  // Default resume, else the first uploaded (same as Adila's keyword search)
  resumeOf: db.prepare('SELECT id FROM resumes WHERE user_id = ? ORDER BY is_default DESC, uploaded_at, id LIMIT 1'),

  // Open jobs, deadline not passed, not applied to yet. Newest first
  jobsToSend: db.prepare(`
    SELECT id, title, company, location, type, category, description
    FROM jobs
    WHERE status = 'open'
      AND (deadline IS NULL OR deadline >= date('now'))
      AND id NOT IN (SELECT job_id FROM applications WHERE user_id = ?)
    ORDER BY posted_at DESC, id DESC
    LIMIT ?`),
  skillsOf: db.prepare('SELECT skill FROM job_skills WHERE job_id = ?')
};

// Get the saved preferences, null if the quiz was never done
function getPreferences(userId) {
  const row = queries.getPrefs.get(userId);
  if (!row) return null;
  return {
    titles: JSON.parse(row.titles),
    locations: JSON.parse(row.locations),
    jobTypes: JSON.parse(row.job_types)
  };
}

// Cleans a list from the quiz (trims, removes empty and repeated values)
function cleanList(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.some(item => typeof item !== 'string')) return null; // Not a list of text
  return [...new Set(list.map(item => item.trim()).filter(Boolean))];
}

// Preferences (quiz) --------------------------------------------------------------------------------

// Get preferences
router.get('/preferences', requireAuth, (req, res) => {
  if (req.user.accountType !== 'jobseeker') {
    return res.status(403).json({ error: 'Only job seekers can set job preferences.' });
  }
  res.json({ preferences: getPreferences(req.user.id), jobTypes: JOB_TYPES });
});

// Save or edit preferences
router.put('/preferences', requireAuth, (req, res) => {
  if (req.user.accountType !== 'jobseeker') {
    return res.status(403).json({ error: 'Only job seekers can set job preferences.' });
  }
  const titles = cleanList(req.body.titles);
  const locations = cleanList(req.body.locations);
  const jobTypes = cleanList(req.body.jobTypes);

  // Error catches
  if (!titles || !locations || !jobTypes) {
    return res.status(400).json({ error: 'Invalid preferences.' });
  }
  if (titles.length === 0 && locations.length === 0 && jobTypes.length === 0) { // Nothing selected
    return res.status(400).json({ error: 'Please choose at least one job title, location or job type.' });
  }
  if (titles.length > MAX_CHOICES || locations.length > MAX_CHOICES) {
    return res.status(400).json({ error: `Choose up to ${MAX_CHOICES} job titles and ${MAX_CHOICES} locations.` });
  }
  if ([...titles, ...locations].some(item => item.length > 60)) {
    return res.status(400).json({ error: 'Each job title or location must be 60 characters or less.' });
  }
  if (jobTypes.some(type => !JOB_TYPES.includes(type))) {
    return res.status(400).json({ error: `Job types can only be: ${JOB_TYPES.join(', ')}.` });
  }

  // Saved as JSON lists
  queries.savePrefs.run(req.user.id, JSON.stringify(titles), JSON.stringify(locations), JSON.stringify(jobTypes));
  res.json({ message: 'Preferences saved.', preferences: getPreferences(req.user.id) });
});

// Recommendations ------------------------------------------------------------------------------------------
// Checks the AI answer before showing it
// Only jobs that exist, score 1-10
// Job descriptions and other details from the database

function checkAnswer(answer, jobs) {
  const list = answer && Array.isArray(answer.recommendations) ? answer.recommendations : [];
  const results = [];

  // Each item must have a valid id and a score
  for (const item of list) {
    if (!item || typeof item !== 'object') continue; // Not a recommendation (check this FIRST)
    const job = jobs.find(j => j.id === Number(item.job_id));
    const score = Math.round(Number(item.match_score));
    if (!job) continue; // Job wasn't sent (made up by AI)
    if (results.some(r => r.jobId === job.id)) continue; // Already added
    if (!(score >= 1 && score <= 10)) continue; // Invalid score

    // Add the job to the results
    results.push({
      jobId: job.id,
      title: job.title,
      company: job.company,
      location: job.location,
      type: job.type,
      matchScore: score,
      reason: typeof item.reason === 'string' && item.reason.trim() ? item.reason.trim().slice(0, 200) : 'Matches your preferences and skills.'
    });
  }

  // Best match first, newer job first if same score
  results.sort((a, b) => b.matchScore - a.matchScore || b.jobId - a.jobId);
  return results.slice(0, MAX_RESULTS);
}

// Get recommendations from the ai backend
router.get('/recommendations', requireAuth, async (req, res) => {
  if (req.user.accountType !== 'jobseeker') {
    return res.status(403).json({ error: 'Only job seekers can get job recommendations.' });
  }

  // Preferences and resume variables
  const preferences = getPreferences(req.user.id);
  const resume = queries.resumeOf.get(req.user.id);
  let resumeText = ''; // New for corrupt files try catch
  if (resume) {
    try {
      resumeText = String((await ensureResumeText(resume.id)) || '').slice(0, MAX_RESUME_CHARS);
    } catch (error) {
      console.error('Resume text failed:', error.message); 
    }
  }  
  const basedOn = { preferences: Boolean(preferences), resume: resumeText.trim() !== '' };

  // Needs either preferences or a resume to send to ai
  if (!basedOn.preferences && !basedOn.resume) {
    return res.status(400).json({ error: 'Set your job preferences or upload a resume to get recommendations.', code: 'missing_info' });
  }

  // Jobs with skills (searches through DB)
  const strip = s => String(s || '').replace(/[<>]/g, ''); // New, chops <> up to prevent injection
  const jobs = queries.jobsToSend.all(req.user.id, MAX_JOBS).map(job => ({
    ...job,
    title: strip(job.title), // To prevent from working for other fields
    company: strip(job.company),
    location: strip(job.location),
    category: strip(job.category),
    skills: queries.skillsOf.all(job.id).map(row => strip(row.skill)), // Same as before onwards
    description: strip(job.description).slice(0, MAX_DESCRIPTION_CHARS)
  }));
  
  if (jobs.length === 0) {
    return res.json({ recommendations: [], basedOn, message: 'There are no open jobs to recommend right now.' });
  }

  // Send to the AI backend 
  let answer;
  try {
    const response = await fetch(AI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        preferences: preferences ? { titles: preferences.titles, locations: preferences.locations, job_types: preferences.jobTypes } : null,
        resume_text: basedOn.resume ? resumeText : null,
        jobs
      }),
      signal: AbortSignal.timeout(TIME_LIMIT_MS) // stop waiting after 30 seconds
    });
    if (!response.ok) throw new Error(`AI backend answered ${response.status}`);
    answer = await response.json();
  } catch (error) {
    console.error('AI recommendations failed:', error.message); // Details only in terminal
    return res.status(502).json({ error: AI_ERROR, code: 'ai_error' });
  }

  // Check the ai answer and return the recommendations
  const recommendations = checkAnswer(answer, jobs);
  res.json({
    recommendations,
    basedOn,
    message: recommendations.length === 0 ? 'No matches right now. Try adding more job titles or locations.' : undefined
  });
});

module.exports = { router };
