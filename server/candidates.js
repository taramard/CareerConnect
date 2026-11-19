// candidates.js (Adila, US-11)
// Lets a RECRUITER open a job seeker's profile, following the visibility
// setting the job seeker chose on their profile page:
//   'employers' -> any recruiter can open it
//   'applied'   -> only a recruiter whose job posting the job seeker applied to
//   'hidden'    -> nobody can open it
// Job seekers can never use these routes.
//
// Mounted in server.js as /api/candidates.

const express = require('express');
const path = require('path');
const { db, getUserById, listResumes, getJobById } = require('./db');
const { requireAuth } = require('./auth');
const { notify } = require('./notifications'); // Adila (US-25): tells the candidate they were invited
const { ensureResumeText } = require('./resumeText'); // Adila (US-26): text of the resumes, for the keyword filter
const photos = require('./profilePhoto'); // Adila (US-24): profile pictures

const router = express.Router();
const UPLOADS_DIR = path.join(__dirname, 'uploads');

// Adila (US-25): the name shown for a candidate = the name on their profile, else their username
const NAME_SQL = "COALESCE(NULLIF(p.full_name, ''), u.username)";

const queries = {
  profile: db.prepare('SELECT * FROM profiles WHERE user_id = ?'),
  // did this job seeker apply to any job posted by this recruiter?
  appliedToRecruiter: db.prepare(`
    SELECT 1 FROM applications a
    JOIN jobs j ON j.id = a.job_id
    WHERE a.user_id = ? AND j.recruiter_id = ?
    LIMIT 1`),
  // one application of this job seeker to one of THIS recruiter's jobs
  applicationOf: db.prepare(`
    SELECT a.id, a.resume_name AS resumeName, a.resume_file AS resumeFile FROM applications a
    JOIN jobs j ON j.id = a.job_id
    WHERE a.id = ? AND a.user_id = ? AND j.recruiter_id = ?`),

  // Adila (US-25): job seekers a recruiter can browse = visibility "Employers can find you"
  // ('employers', also the default for someone who never saved a profile).
  // Hidden and "only employers I apply to" profiles never appear. Search = name or location.
  browse: db.prepare(`
    SELECT u.id, ${NAME_SQL} AS fullName, COALESCE(p.location, '') AS location,
           COALESCE(p.description, '') AS description
    FROM users u LEFT JOIN profiles p ON p.user_id = u.id
    WHERE u.account_type = 'jobseeker'
      AND COALESCE(p.visibility, 'employers') = 'employers'
      AND (${NAME_SQL} LIKE ? ESCAPE '\\' OR COALESCE(p.location, '') LIKE ? ESCAPE '\\')
    ORDER BY ${NAME_SQL} COLLATE NOCASE
    LIMIT ?`),
  // Adila (US-26): the resume a keyword search looks in = the default one, else the first uploaded
  resumeOf: db.prepare('SELECT id FROM resumes WHERE user_id = ? ORDER BY is_default DESC, uploaded_at, id LIMIT 1'),
  // who already applied to this job (so the list can say "Already applied")
  applicantsOfJob: db.prepare('SELECT user_id AS userId FROM applications WHERE job_id = ?'),

  // Adila (US-25): invitations to interview (table "invitations")
  invitationOf: db.prepare('SELECT id, status, created_at AS createdAt FROM invitations WHERE job_id = ? AND user_id = ?'),
  insertInvitation: db.prepare('INSERT INTO invitations (job_id, user_id, recruiter_id) VALUES (?, ?, ?)'),
  applicationFor: db.prepare('SELECT id FROM applications WHERE job_id = ? AND user_id = ?')
};

// Every route here needs a logged-in RECRUITER.
router.use(requireAuth);
router.use((req, res, next) => {
  if (req.user.accountType !== 'recruiter') {
    return res.status(403).json({ error: 'Only recruiters can view candidate profiles.' });
  }
  next();
});

// Adila (US-25): GET /api/candidates?job=3&q=montreal&keywords=python%20sql -> { candidates: [...] }
// The list a recruiter browses for one of THEIR job postings. ?q= searches name or location.
// Adila (US-26): ?keywords= keeps only the candidates whose resume contains ALL the words
// (not case-sensitive, whole words only: "java" does not match "javascript"). Each candidate says if they already applied to this job.
const MAX_LIST = 100;
const MAX_KEYWORDS = 10;

// Adila (US-26): true if the text contains the word as a whole word (letters and digits on
// either side make it part of a longer word). Works for "c++", "node.js" and accents too.
function hasWord(text, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(text);
}

router.get('/', async (req, res) => {
  const jobId = Number.parseInt(req.query.job, 10);
  if (!Number.isInteger(jobId)) {
    return res.status(400).json({ error: 'Choose a job posting to browse candidates for.' });
  }
  const job = getJobById(jobId);
  if (!job) return res.status(404).json({ error: 'Job not found.' });
  if (job.recruiterId !== req.user.id) {
    return res.status(403).json({ error: "You don't have access to this job posting." });
  }

  // search text: "%" and "_" are plain characters here, not wildcards
  const text = String(req.query.q || '').trim().slice(0, 100);
  const pattern = '%' + text.replace(/[\\%_]/g, '\\$&') + '%';

  // Adila (US-26): the words to look for in the resumes
  const keywords = String(req.query.keywords || '').toLowerCase()
    .split(/\s+/).filter(Boolean).slice(0, MAX_KEYWORDS).map(word => word.slice(0, 50));

  const applied = new Set(queries.applicantsOfJob.all(job.id).map(row => row.userId));
  // with keywords, look at every candidate first and cut the list to 100 afterwards
  let found = queries.browse.all(pattern, pattern, keywords.length ? 1000 : MAX_LIST);

  if (keywords.length) {
    const kept = [];
    for (const candidate of found) {
      const resume = queries.resumeOf.get(candidate.id);
      if (!resume) continue; // no resume, nothing to search in
      const resumeText = (await ensureResumeText(resume.id)).toLowerCase();
      if (keywords.every(word => hasWord(resumeText, word))) kept.push(candidate);
    }
    found = kept.slice(0, MAX_LIST);
  }

  res.json({ candidates: found.map(c => ({ ...c, applied: applied.has(c.id) })) });
});

// Finds the job seeker and decides if this recruiter may see them.
// Sends the error itself and returns null when the answer is no.
function findCandidateOr4xx(req, res) {
  const id = Number.parseInt(req.params.userId, 10);
  if (!Number.isInteger(id) || String(id) !== req.params.userId) {
    res.status(400).json({ error: 'Invalid candidate id.' });
    return null;
  }

  const user = getUserById(id);
  if (!user || user.account_type !== 'jobseeker') {
    res.status(404).json({ error: 'Candidate not found.' });
    return null;
  }

  // A job seeker who never saved a profile is treated as 'employers' (the default).
  const profile = queries.profile.get(id);
  const visibility = profile ? profile.visibility : 'employers';

  if (visibility === 'hidden') {
    res.status(403).json({ error: 'This profile is private.' });
    return null;
  }
  if (visibility === 'applied' && !queries.appliedToRecruiter.get(id, req.user.id)) {
    res.status(403).json({ error: 'This candidate only shares their profile with employers they applied to.' });
    return null;
  }

  return { user, profile };
}

// The resume shown on the profile: the default one, or the first one uploaded.
function pickResume(userId) {
  const resumes = listResumes(userId);
  return resumes.find(r => r.isDefault) || resumes[0] || null;
}

// Which resume the recruiter sees: the one they applied with (?application=12),
// otherwise the candidate's default resume. Returns null if there is none.
function resolveResume(userId, recruiterId, applicationQuery) {
  const applicationId = Number.parseInt(applicationQuery, 10);
  const application = Number.isInteger(applicationId)
    ? queries.applicationOf.get(applicationId, userId, recruiterId)
    : null;
  if (application) {
    return { name: application.resumeName, file: application.resumeFile, applicationId: application.id };
  }
  const defaultResume = pickResume(userId);
  return defaultResume ? { name: defaultResume.originalName, file: defaultResume.storedName } : null;
}

// GET /api/candidates/5 -> { candidate: {...} }
router.get('/:userId', (req, res) => {
  const found = findCandidateOr4xx(req, res);
  if (!found) return;
  const { user, profile } = found;

  // Opened from an applicant card (?application=12): the resume they applied with.
  // Otherwise their default resume.
  const chosen = resolveResume(user.id, req.user.id, req.query.application);
  const resume = chosen
    ? (chosen.applicationId ? { name: chosen.name, applicationId: chosen.applicationId } : { name: chosen.name })
    : null;

  res.json({
    candidate: {
      id: user.id,
      fullName: (profile && profile.full_name) || user.username,
      location: profile ? profile.location : '',
      linkedin: profile ? profile.linkedin : '',
      description: profile ? profile.description : '',
      hasPhoto: !!(profile && profile.photo_file), // Adila (US-24)
      resume
    }
  });
});

// Adila (US-24): GET /api/candidates/5/photo -> the candidate's profile picture
// (same visibility rules as the profile: hidden profiles have no visible picture either)
router.get('/:userId/photo', (req, res) => {
  const found = findCandidateOr4xx(req, res);
  if (!found) return;

  const file = photos.getPhotoFile(found.user.id);
  if (!file) return res.status(404).json({ error: 'This candidate has no profile picture.' });

  res.sendFile(path.join(UPLOADS_DIR, file), {
    headers: {
      'Content-Type': photos.photoContentType(file),
      'Cache-Control': 'private, no-cache',
      'X-Content-Type-Options': 'nosniff'
    }
  }, err => {
    if (err && !res.headersSent) res.status(404).json({ error: 'This candidate has no profile picture.' });
  });
});

// GET /api/candidates/5/resume -> downloads the candidate's resume file
router.get('/:userId/resume', (req, res) => {
  const found = findCandidateOr4xx(req, res);
  if (!found) return;

  const resume = pickResume(found.user.id);
  if (!resume) return res.status(404).json({ error: 'This candidate has no resume.' });

  res.download(path.join(UPLOADS_DIR, resume.storedName), resume.originalName);
});

// GET /api/candidates/5/resume/view?application=12 -> the resume shown INSIDE the page
// (the download route above forces a download, so it cannot be used in a frame).
// PDFs show in a frame; Word (.docx) files are drawn by the page itself (candidate-profile.js).
// Adila: the old Word format (.doc) cannot be previewed, it has to be downloaded.
const PREVIEW_TYPES = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

router.get('/:userId/resume/view', (req, res) => {
  const found = findCandidateOr4xx(req, res);
  if (!found) return;

  const resume = resolveResume(found.user.id, req.user.id, req.query.application);
  if (!resume) return res.status(404).json({ error: 'This candidate has no resume.' });
  const contentType = PREVIEW_TYPES[path.extname(resume.file).toLowerCase()];
  if (!contentType) {
    return res.status(415).json({ error: 'Preview is only available for PDF and Word (.docx) files.' });
  }

  res.sendFile(path.join(UPLOADS_DIR, resume.file), {
        headers: { 'Content-Type': contentType, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(resume.name)}`, 'X-Content-Type-Options': 'nosniff' }
  }, err => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Resume file not found.' });
  });
});

// Adila (US-25): reads ?job= / body jobId and checks the job is one of THIS recruiter's.
// Sends the error itself and returns null when the answer is no.
function findOwnJobOr4xx(req, res, rawJobId) {
  const jobId = Number.parseInt(rawJobId, 10);
  if (!Number.isInteger(jobId)) {
    res.status(400).json({ error: 'Choose a job posting.' });
    return null;
  }
  const job = getJobById(jobId);
  if (!job) {
    res.status(404).json({ error: 'Job not found.' });
    return null;
  }
  if (job.recruiterId !== req.user.id) {
    res.status(403).json({ error: "You don't have access to this job posting." });
    return null;
  }
  return job;
}

// GET /api/candidates/5/invitation?job=3 -> { applied: false, invitation: null | {status} }
// What the profile page needs to know to show the "Invite to interview" button.
router.get('/:userId/invitation', (req, res) => {
  const found = findCandidateOr4xx(req, res);
  if (!found) return;
  const job = findOwnJobOr4xx(req, res, req.query.job);
  if (!job) return;

  res.json({
    applied: Boolean(queries.applicationFor.get(job.id, found.user.id)),
    invitation: queries.invitationOf.get(job.id, found.user.id) || null
  });
});

// POST /api/candidates/5/invite  { jobId: 3 } -> invites the candidate to interview for that job
// and sends them a notification. The same candidate can be invited only once per job.
router.post('/:userId/invite', (req, res) => {
  const found = findCandidateOr4xx(req, res);
  if (!found) return;
  const job = findOwnJobOr4xx(req, res, (req.body || {}).jobId);
  if (!job) return;
  const { user } = found;

  if (job.status === 'closed') {
    return res.status(400).json({ error: 'This job posting is closed.' });
  }
  if (queries.applicationFor.get(job.id, user.id)) {
    return res.status(409).json({ error: 'This candidate already applied to this job.' });
  }
  if (!pickResume(user.id)) {
    return res.status(400).json({ error: 'This candidate has no resume, so they cannot be invited yet.' });
  }
  if (queries.invitationOf.get(job.id, user.id)) {
    return res.status(409).json({ error: 'You already invited this candidate to this job.' });
  }

  queries.insertInvitation.run(job.id, user.id, req.user.id);
  // existing notification type 'interview' (shown on the job seeker's Notifications tab)
  notify(user.id, 'interview', `${job.company} invited you to interview for ${job.title}.`, job.id);

  res.status(201).json({ invitation: queries.invitationOf.get(job.id, user.id) });
});

module.exports = router;