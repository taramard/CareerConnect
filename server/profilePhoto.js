// profilePhoto.js (Adila, US-24)
// Helpers for the job seeker's profile picture: which files are allowed, how to
// check that a file really is a picture, and where the picture is saved
// (profiles.photo_file = name of the file inside server/uploads).

const path = require('path');
const { db } = require('./db');

const UPLOADS_DIR = path.join(__dirname, 'uploads');
const MAX_PHOTO_SIZE = 2 * 1024 * 1024; // 2 MB

// allowed picture types: file extension -> content type
const PHOTO_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
};

// Looks at the first bytes of the file, so a file only RENAMED to .png is refused.
// Gives the real extension ('.png', '.jpg', '.webp') or null.
function sniffExtension(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return '.jpg';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return '.webp';
  return null;
}

const queries = {
  get: db.prepare('SELECT photo_file AS file FROM profiles WHERE user_id = ?'),
  // creates the profile row if the job seeker never saved a profile (every other column has a default)
  set: db.prepare(`
    INSERT INTO profiles (user_id, photo_file) VALUES (?, ?)
    ON CONFLICT(user_id) DO UPDATE SET photo_file = excluded.photo_file`),
  // Adila: removing the picture puts NULL back (the page shows the initials again)
  clear: db.prepare('UPDATE profiles SET photo_file = NULL WHERE user_id = ?')
};

// name of the file of this user's picture, or null
function getPhotoFile(userId) {
  const row = queries.get.get(userId);
  return row && row.file ? row.file : null;
}

function setPhotoFile(userId, file) {
  queries.set.run(userId, file);
}

// Adila: forgets the picture of this user (the caller deletes the file itself)
function clearPhotoFile(userId) {
  queries.clear.run(userId);
}

function photoContentType(file) {
  return PHOTO_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

module.exports = { UPLOADS_DIR, MAX_PHOTO_SIZE, PHOTO_TYPES, sniffExtension, getPhotoFile, setPhotoFile, clearPhotoFile, photoContentType };