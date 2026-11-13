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
const { db, getUserById, listResumes } = require('./db');
const { requireAuth } = require('./auth');

const router = express.Router();
const UPLOADS_DIR = path.join(__dirname, 'uploads');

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
    WHERE a.id = ? AND a.user_id = ? AND j.recruiter_id = ?`)
};

// Every route here needs a logged-in RECRUITER.
router.use(requireAuth);
router.use((req, res, next) => {
  if (req.user.accountType !== 'recruiter') {
    return res.status(403).json({ error: 'Only recruiters can view candidate profiles.' });
  }
  next();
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
      resume
    }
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

// GET /api/candidates/5/resume/view?application=12 -> the PDF shown INSIDE the page
// (the download route above forces a download, so it cannot be used in a frame).
// Only PDFs can be previewed; Word files have to be downloaded.
router.get('/:userId/resume/view', (req, res) => {
  const found = findCandidateOr4xx(req, res);
  if (!found) return;

  const resume = resolveResume(found.user.id, req.user.id, req.query.application);
  if (!resume) return res.status(404).json({ error: 'This candidate has no resume.' });
  if (path.extname(resume.file).toLowerCase() !== '.pdf') {
    return res.status(415).json({ error: 'Preview is only available for PDF files.' });
  }

  res.sendFile(path.join(UPLOADS_DIR, resume.file), {
        headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(resume.name)}`, 'X-Content-Type-Options': 'nosniff' }
  }, err => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Resume file not found.' });
  });
});

module.exports = router;