// Adila
// Handles resume uploads. Stores files in /uploads and metadata in resumes table in DB
// Each user can keep multiple resumes, rename/delete them, and mark one as
// their default.
// SQL DB modifications by ELSA

// Set up
const express = require('express');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Functions to comunicate with DB - ELSA
const {
  db, getUserByEmail, listResumes, getResume, addResume,
  renameResume, setDefaultResume, deleteResume, setCompanyName, setUsername, toPublicUser
} = require('./db'); // SQLite database
const { requireAuth } = require('./auth'); // verifies who's actually logged in
const { ensureResumeText } = require('./resumeText'); // Adila (US-26)
const photos = require('./profilePhoto'); // Adila (US-24)

const app = express();
const PORT = 3001;

// Set up for the profile page




// Define where uploaded files get saved and where the database lives
const UPLOADS_DIR = path.join(__dirname, 'uploads');
// ELSA - const DATA_FILE = path.join(__dirname, 'resumes.json');

// Allow the front end (served from a different port/file) to call this server.
app.use(cors());
app.use(express.json());

// ELSA - database pull/get
// Identify User by their email, if DNE then 404 error
// Adila - this used to just trust whatever userId was in the URL/body.
// Now it also checks that req.user (set by requireAuth, from the
// verified login token) actually matches that account, so one logged-in
// user can't reach another user's resumes just by knowing their email.
function findUserOr404(req, res) {
  const requestedId = req.params.userId || req.body.userId;
  const user = getUserByEmail(requestedId);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return null;
  }
  if (!req.user || req.user.email !== user.email) {
    res.status(403).json({ error: "You don't have access to this account." });
    return null;
  }
  return user;
}

// --- Configure file storage ---

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    // Remove any folder parts ("../../") and odd characters from the name,
    // so the file can only ever be saved inside the uploads folder.
    const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');

    // Prefix with a timestamp + random bytes so files never collide, even
    // when a user has several resumes with similar names.
    const uniqueName = Date.now() + '-' + crypto.randomBytes(4).toString('hex') + '-' + safeName;
    cb(null, uniqueName);
  }
});

const allowedTypes = ['.pdf', '.docx'];

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF and DOCX files are allowed.'));
    }
  }
});

// --- Routes ---
// Modified by ELSA to include DB

// Upload a new resume. Expects multipart/form-data with fields:
//   resume: the file
//   userId: the user's email
// Adila - requireAuth runs first so req.user exists before multer even
// touches the uploaded file.
app.post('/upload', requireAuth, upload.single('resume'), (req, res) => {
  if (!req.body.userId) {
    return res.status(400).json({ error: 'Missing userId.' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'No file was uploaded.' });
  }

  const user = findUserOr404(req, res);
  if (!user) {
    fs.unlinkSync(req.file.path); // don't keep files for accounts that don't exist
    return;
  }

  // Save a row in the resumes table (first one becomes the default)
  const newResume = addResume(user.id, {
    originalName: req.file.originalname,
    storedName: req.file.filename,
    size: req.file.size
  });

  // Adila (US-26): read the text inside the file for the recruiters' keyword filter.
  // Done in the background, an unreadable file must never make the upload fail.
  ensureResumeText(newResume.id).catch(() => {});

  res.json({ message: 'Resume uploaded successfully.', resume: newResume });
});

// List every resume a user has.
// Adila - added requireAuth + ownership check; this used to return
// anyone's resume list to anyone who knew their email.
app.get('/resumes/:userId', requireAuth, (req, res) => {
  const user = findUserOr404(req, res);
  if (!user) return;
  res.json({ resumes: listResumes(user.id) });
});

// Download one specific resume file.
app.get('/resume/:userId/:resumeId/file', requireAuth, (req, res) => {
  const user = findUserOr404(req, res);
  if (!user) return;

  const resume = getResume(user.id, req.params.resumeId);
  if (!resume) {
    return res.status(404).json({ message: 'Resume not found.' });
  }

  res.download(path.join(UPLOADS_DIR, resume.storedName), resume.originalName);
});

// Rename a resume (changes the display name only, not the stored file).
app.patch('/resume/:userId/:resumeId/rename', requireAuth, (req, res) => {
  const { newName } = req.body;
  if (!newName || !newName.trim()) {
    return res.status(400).json({ error: 'A new name is required.' });
  }

  const user = findUserOr404(req, res);
  if (!user) return;

  if (!getResume(user.id, req.params.resumeId)) {
    return res.status(404).json({ message: 'Resume not found.' });
  }

  const resume = renameResume(user.id, req.params.resumeId, newName.trim());
  res.json({ message: 'Resume renamed successfully.', resume });
});

// Mark a resume as the user's default (clears the default flag on the rest).
app.post('/resume/:userId/:resumeId/default', requireAuth, (req, res) => {
  const user = findUserOr404(req, res);
  if (!user) return;

  if (!getResume(user.id, req.params.resumeId)) {
    return res.status(404).json({ message: 'Resume not found.' });
  }

  const resume = setDefaultResume(user.id, req.params.resumeId);
  res.json({ message: 'Default resume updated.', resume });
});

// Delete a resume. Tells the front end whether it was the default.
app.delete('/resume/:userId/:resumeId', requireAuth, (req, res) => {
  const user = findUserOr404(req, res);
  if (!user) return;

  const removed = getResume(user.id, req.params.resumeId);
  if (!removed) {
    return res.status(404).json({ message: 'Resume not found.' });
  }

  deleteResume(user.id, removed.id);

  const filePath = path.join(UPLOADS_DIR, removed.storedName);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  res.json({
    message: 'Resume deleted successfully.',
    wasDefault: removed.isDefault,
    remaining: listResumes(user.id)
  });
});

// Adila: Express needs all 4 parameters to treat this as an error handler, so "next" stays even though it is unused.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  res.status(400).json({ error: err.message });
});

//=============================================================================
// Donya
// Functions used to support the creation and modification of user profiles
//=============================================================================
//-----------------------------------------PROFILE-----------------------------------------
// ===========================The following code is old that is why its shown as a comment. Will be deleted.
// Send the profile info
// Adila - added requireAuth + ownership check; this was the same bug as
// the resume routes (anyone could read anyone's profile by email).
// app.get('/api/profile/:userId', requireAuth, (req, res) => {//
//   if (req.user.email !== req.params.userId) {
//     return res.status(403).json({ error: "You don't have access to this profile." });
//   }
//   const data = readProfileData();
//   const profile = data[req.params.userId] || {fullName: "", location: "City, Province", phone: "", email: "", visibility: "employers"};
//   res.json(profile);

// });

// // Update the profile info
// // Adila - same fix: only the logged-in owner can update their own profile.
// app.put('/api/profile/:userId', requireAuth, (req, res) => {
//   if (req.user.email !== req.params.userId) {
//     return res.status(403).json({ error: "You don't have access to this profile." });
//   }
//   const data = readProfileData();
//   const {fullName, location, phone, email, visibility} = req.body;
//   if (!fullName || !fullName.trim()){
//     return res.status(400).json({error: "Name is required."});
//   }
//   const profile = {
//     fullName : fullName,
//     location : location,
//     phone : phone,
//     email : email,
//     visibility : visibility
//   };

//   data[req.params.userId] = profile;
//   writeProfileData(data);
//   res.json(profile);
  
// })
//-----------------------------------------PROFILE-----------------------------------------
// Profile queries (Donya). Profiles live in their own table, tied to the user by id.
const profileQueries = {
  get: db.prepare('SELECT * FROM profiles WHERE user_id = ?'),
  save: db.prepare(`
    INSERT INTO profiles (user_id, full_name, location, phone, linkedin, visibility, description)
    VALUES (@userId, @fullName, @location, @phone, @linkedin, @visibility, @description)
    ON CONFLICT(user_id) DO UPDATE SET
      full_name  = excluded.full_name,
      location   = excluded.location,
      phone      = excluded.phone,
      linkedin   = excluded.linkedin,
      visibility = excluded.visibility,
      description = excluded.description`)
};

// Turns a table row into the same shape the front end already uses.
// Email always comes from the users table, so it can't be changed here.
function toProfile(row, user) {
  return {
    fullName: row ? row.full_name : '',
    location: row ? row.location : '',
    phone: row ? row.phone : '',
    linkedin: row ? row.linkedin : '',
    email: user.email,
    visibility: row ? row.visibility : 'employers',
    description: row ? row.description : '', // Adila (US-23)
    hasPhoto: !!(row && row.photo_file) // Adila (US-24)
  };
}

// Send the profile info
app.get('/api/profile/:userId', requireAuth, (req, res) => {
  if (req.user.email !== req.params.userId) {
    return res.status(403).json({ error: "You don't have access to this profile." });
  }
  const user = getUserByEmail(req.params.userId);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }
  res.json(toProfile(profileQueries.get.get(user.id), user));
});

// Update the profile info (creates the row the first time)
app.put('/api/profile/:userId', requireAuth, (req, res) => {
  if (req.user.email !== req.params.userId) {
    return res.status(403).json({ error: "You don't have access to this profile." });
  }
  const user = getUserByEmail(req.params.userId);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const { fullName, location, phone, linkedin, visibility, description } = req.body;
  if (!fullName || !fullName.trim()) {
    return res.status(400).json({ error: 'Name is required.' });
  }

  // The LinkedIn value becomes a clickable link, so only allow http(s) URLs
  const linkedinValue = (linkedin || '').trim();
  if (linkedinValue && !/^https?:\/\//i.test(linkedinValue)) {
    return res.status(400).json({ error: 'LinkedIn must be a web link (https://...).' });
  }

  // Adila (US-23): "About me" description, up to 500 characters.
  // If the request doesn't send one (the visibility dropdown and the edit
  // page don't), keep whatever is already saved.
  const existingProfile = profileQueries.get.get(user.id);
  let descriptionValue = existingProfile ? existingProfile.description : '';
  if (description !== undefined) {
    descriptionValue = String(description).trim();
    if (descriptionValue.length > 500) {
      return res.status(400).json({ error: 'Description must be 500 characters or fewer.' });
    }
  }

  const allowedVisibility = ['employers', 'applied', 'hidden'];
  profileQueries.save.run({
    userId: user.id,
    fullName: fullName.trim(),
    location: (location || '').trim(),
    phone: (phone || '').trim(),
    linkedin: linkedinValue,
    visibility: allowedVisibility.includes(visibility) ? visibility : 'employers',
    description: descriptionValue
  });

  res.json(toProfile(profileQueries.get.get(user.id), user));
});
//=============================================================================
// Adila - Profile picture (US-24)
// POST uploads or replaces the picture, GET sends it, DELETE removes it. Only the owner can use
// these routes (recruiters see a candidate's picture in candidates.js).
//=============================================================================
const photoUpload = multer({
  storage: multer.memoryStorage(), // checked first, saved to the uploads folder only if it is a real picture
  limits: { fileSize: photos.MAX_PHOTO_SIZE }
}).single('photo');

app.post('/api/profile/:userId/photo', requireAuth, (req, res) => {
  const user = findUserOr404(req, res);
  if (!user) return;

  photoUpload(req, res, err => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'The picture must be 2 MB or smaller.' });
      }
      return res.status(400).json({ error: 'Could not read the picture.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Choose a picture first.' });
    }

    // the real file type has to be PNG, JPG or WebP (the extension of the name is not trusted)
    const ext = photos.sniffExtension(req.file.buffer);
    const nameExt = path.extname(req.file.originalname).toLowerCase();
    if (!ext || !photos.PHOTO_TYPES[nameExt]) {
      return res.status(400).json({ error: 'Only PNG, JPG and WebP pictures are allowed.' });
    }

    // save the new file, then forget the old one
    const file = `photo-${user.id}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(photos.UPLOADS_DIR, file), req.file.buffer);
    const oldFile = photos.getPhotoFile(user.id);
    photos.setPhotoFile(user.id, file);
    if (oldFile) fs.rmSync(path.join(photos.UPLOADS_DIR, oldFile), { force: true });

    res.json({ message: 'Profile picture saved.', hasPhoto: true });
  });
});

app.get('/api/profile/:userId/photo', requireAuth, (req, res) => {
  const user = findUserOr404(req, res);
  if (!user) return;

  const file = photos.getPhotoFile(user.id);
  if (!file) return res.status(404).json({ error: 'No profile picture.' });

  res.sendFile(path.join(photos.UPLOADS_DIR, file), {
    headers: {
      'Content-Type': photos.photoContentType(file),
      'Cache-Control': 'private, no-cache',
      'X-Content-Type-Options': 'nosniff'
    }
  }, err => {
    if (err && !res.headersSent) res.status(404).json({ error: 'No profile picture.' });
  });
});

// Adila - DELETE removes the picture: the file is deleted and the page shows the initials again
app.delete('/api/profile/:userId/photo', requireAuth, (req, res) => {
  const user = findUserOr404(req, res);
  if (!user) return;

  const file = photos.getPhotoFile(user.id);
  if (!file) return res.status(404).json({ error: 'No profile picture.' });

  photos.clearPhotoFile(user.id);
  fs.rmSync(path.join(photos.UPLOADS_DIR, file), { force: true });
  res.json({ message: 'Profile picture removed.', hasPhoto: false });
});

//=============================================================================
// Adila - Recruiter profile: company name (US-17, 17.3)
//=============================================================================
app.get('/api/recruiter-profile/:userId', requireAuth, (req, res) => {
  if (req.user.email !== req.params.userId) {
    return res.status(403).json({ error: "You don't have access to this profile." });
  }
  // Only recruiters have a recruiter profile (job seekers use /api/profile)
  if (req.user.accountType !== 'recruiter') {
    return res.status(403).json({ error: 'Only recruiters have a recruiter profile.' });
  }
  const user = getUserByEmail(req.params.userId);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }
  res.json(toPublicUser(user));
});

app.put('/api/recruiter-profile/:userId', requireAuth, (req, res) => {
  if (req.user.email !== req.params.userId) {
    return res.status(403).json({ error: "You don't have access to this profile." });
  }
  if (req.user.accountType !== 'recruiter') {
    return res.status(403).json({ error: 'Only recruiters have a recruiter profile.' });
  }
  let user = getUserByEmail(req.params.userId);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const { companyName, username } = req.body || {};

  // the values must be text (otherwise .trim() would crash the request)
  if ((username !== undefined && typeof username !== 'string') ||
      (companyName !== undefined && typeof companyName !== 'string')) {
    return res.status(400).json({ error: 'Username and company name must be text.' });
  }

  if (username !== undefined) {
    if (!username.trim()) {
      return res.status(400).json({ error: 'Username cannot be empty.' });
    }
    user = setUsername(user.id, username.trim());
  }

  if (companyName !== undefined) {
    user = setCompanyName(user.id, companyName.trim());
  }

  res.json(toPublicUser(user));
});


// Adila - only start listening when run directly (node resume_b.js). Tests
// import this file, and must not open port 3001.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`CareerConnect server running at http://localhost:${PORT}`);
  });
}

module.exports = app;