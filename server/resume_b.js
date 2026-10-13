// Adila
// Handles resume uploads. Stores files in /uploads and metadata in resumes.json.
// Each user can keep multiple resumes, rename/delete them, and mark one as
// their default.

// Set up
const express = require('express');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = 3001;

// Set up for the profile page

// Define where profile info gets saved
const PROFILE_FILE = path.join(__dirname, 'profile.json');

//
function readProfileData(){
  try{
    return JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf-8'));
  } catch (e){
    return {}
  }
}

function writeProfileData(data){
  fs.writeFileSync( PROFILE_FILE, JSON.stringify(data , null, 2));
}

// Define where uploaded files get saved and where the database lives
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const DATA_FILE = path.join(__dirname, 'resumes.json');

// Allow the front end (served from a different port/file) to call this server.
app.use(cors());
app.use(express.json());

// --- Helpers for reading/writing the "database" file ---

function readResumeData() {
  if (!fs.existsSync(DATA_FILE)) {
    return {};
  }
  const raw = fs.readFileSync(DATA_FILE, 'utf-8');
  return raw ? JSON.parse(raw) : {};
}

function writeResumeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// Finds a specific resume entry for a user (or undefined if it isn't there).
function findResume(data, userId, resumeId) {
  const list = data[userId] || [];
  return list.find((r) => r.id === resumeId);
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

// Upload a new resume. Expects multipart/form-data with fields:
//   resume: the file
//   userId: a string identifying the user
app.post('/upload', upload.single('resume'), (req, res) => {
  const userId = req.body.userId;

  if (!userId) {
    return res.status(400).json({ error: 'Missing userId.' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'No file was uploaded.' });
  }

  const data = readResumeData();
  if (!data[userId]) {
    data[userId] = [];
  }

  const newResume = {
    id: crypto.randomBytes(8).toString('hex'),
    originalName: req.file.originalname,
    storedName: req.file.filename,
    uploadedAt: new Date().toISOString(),
    size: req.file.size,
    // The very first resume a user uploads becomes their default automatically.
    isDefault: data[userId].length === 0
  };

  data[userId].push(newResume);
  writeResumeData(data);

  // Sends response back to front-end
  res.json({
    message: 'Resume uploaded successfully.',
    resume: newResume
  });
});

// List every resume a user has.
app.get('/resumes/:userId', (req, res) => {
  const data = readResumeData();
  const list = data[req.params.userId] || [];
  res.json({ resumes: list });
});

// Download one specific resume file.
app.get('/resume/:userId/:resumeId/file', (req, res) => {
  const data = readResumeData();
  const resume = findResume(data, req.params.userId, req.params.resumeId);

  if (!resume) {
    return res.status(404).json({ message: 'Resume not found.' });
  }

  const filePath = path.join(UPLOADS_DIR, resume.storedName);
  res.download(filePath, resume.originalName);
});

// Rename a resume (changes the display name only, not the stored file).
app.patch('/resume/:userId/:resumeId/rename', (req, res) => {
  const { userId, resumeId } = req.params;
  const { newName } = req.body;

  if (!newName || !newName.trim()) {
    return res.status(400).json({ error: 'A new name is required.' });
  }

  const data = readResumeData();
  const resume = findResume(data, userId, resumeId);

  if (!resume) {
    return res.status(404).json({ message: 'Resume not found.' });
  }

  resume.originalName = newName.trim();
  writeResumeData(data);

  res.json({ message: 'Resume renamed successfully.', resume });
});

// Mark a resume as the user's default (clears the default flag on the rest).
app.post('/resume/:userId/:resumeId/default', (req, res) => {
  const { userId, resumeId } = req.params;
  const data = readResumeData();
  const list = data[userId] || [];
  const resume = list.find((r) => r.id === resumeId);

  if (!resume) {
    return res.status(404).json({ message: 'Resume not found.' });
  }

  list.forEach((r) => { r.isDefault = (r.id === resumeId); });
  writeResumeData(data);

  res.json({ message: 'Default resume updated.', resume });
});

// Delete a resume. Tells the front end whether it was the default, so it
// can prompt the user to pick a new one (or just clear the default state).
app.delete('/resume/:userId/:resumeId', (req, res) => {
  const { userId, resumeId } = req.params;
  const data = readResumeData();
  const list = data[userId] || [];
  const index = list.findIndex((r) => r.id === resumeId);

  if (index === -1) {
    return res.status(404).json({ message: 'Resume not found.' });
  }

  const [removed] = list.splice(index, 1);

  const filePath = path.join(UPLOADS_DIR, removed.storedName);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  writeResumeData(data);

  res.json({
    message: 'Resume deleted successfully.',
    wasDefault: removed.isDefault,
    remaining: list
  });
});

// Basic error handler so Multer errors (bad file type, too large) come back as JSON.
app.use((err, req, res, next) => {
  res.status(400).json({ error: err.message });
});

//-----------------------------------------PROFILE-----------------------------------------
// Send the profile info
app.get('/api/profile/:userId', (req, res) => {
  const data = readProfileData();
  const profile = data[req.params.userId] || {fullName: "Full Name", location: "City, Province", phone: "", email: "", visibility: "employers"};
  res.json(profile);

});

// Update the profile info
app.put('/api/profile/:userId', (req, res) => {
  const data = readProfileData();
  const {fullName, location, phone, email, visibility} = req.body;
  if (!fullName || !fullName.trim()){
    return res.status(400).json({error: "Name is required."});
  }
  const profile = {
    fullName : fullName,
    location : location,
    phone : phone,
    email : email,
    visibility : visibility
  };

  data[req.params.userId] = profile;
  writeProfileData(data);
  res.json(profile);
  
})
app.listen(PORT, () => {
  console.log(`CareerConnect server running at http://localhost:${PORT}`);
});





