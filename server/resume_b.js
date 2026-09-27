// Adila
// Handles resume uploads. Stores files in /uploads and metadata in resumes.json.

//Set up
const express = require('express');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3001;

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

// --- Configure file storage ---

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    // Remove any folder parts ("../../") and odd characters from the name,
    // so the file can only ever be saved inside the uploads folder.
    const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');

    // Prefix with a timestamp so multiple users' files don't overwrite each other.
    const uniqueName = Date.now() + '-' + safeName;
    cb(null, uniqueName);
  }
});

const allowedTypes = ['.pdf', '.doc', '.docx'];

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, DOC, and DOCX files are allowed.'));
    }
  }
});

// --- Routes ---

// Upload a resume. Expects multipart/form-data with fields:
//   resume: the file
//   userId: a string identifying the user (temporary, until real login exists)
app.post('/upload', upload.single('resume'), (req, res) => {
  const userId = req.body.userId;

  if (!userId) {
    return res.status(400).json({ error: 'Missing userId.' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'No file was uploaded.' });
  }

  const data = readResumeData();

  // If this user already had a resume, delete the old file so they don't pile up.
  const existing = data[userId];
  if (existing) {
    const oldPath = path.join(UPLOADS_DIR, existing.storedName);
    if (fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }

  // Saves/updates the user's entry in resumes.json
  data[userId] = {
    originalName: req.file.originalname,
    storedName: req.file.filename,
    uploadedAt: new Date().toISOString(),
    size: req.file.size
  };

  writeResumeData(data);

  // Sends response back to front-end
  res.json({
    message: 'Resume uploaded successfully.',
    resume: data[userId]
  });
});

// Get the current resume info for a user.
app.get('/resume/:userId', (req, res) => {
  const data = readResumeData();
  const resume = data[req.params.userId];

  if (!resume) {
    return res.status(404).json({ message: 'No resume found for this user.' });
  }

  res.json({ resume });
});

// Download the actual resume file for a user.
app.get('/resume/:userId/file', (req, res) => {
  const data = readResumeData();
  const resume = data[req.params.userId];

  if (!resume) {
    return res.status(404).json({ message: 'No resume found for this user.' });
  }

  const filePath = path.join(UPLOADS_DIR, resume.storedName);
  res.download(filePath, resume.originalName);
});

// Basic error handler so Multer errors (bad file type, too large) come back as JSON.
app.use((err, req, res, next) => {
  res.status(400).json({ error: err.message });
});

app.listen(PORT, () => {
  console.log(`CareerConnect server running at http://localhost:${PORT}`);
});