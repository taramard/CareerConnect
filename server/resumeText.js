// resumeText.js (Adila, US-26)
// Reads the text inside an uploaded resume (PDF or DOCX) and keeps it in the
// resumes table (column resume_text), so recruiters can filter candidates by
// keywords on the Browse page.
//
// resume_text is:  NULL = not read yet,  '' = read, but no text found (or unreadable file)

const fs = require('fs');
const path = require('path');
const { db } = require('./db');

const UPLOADS_DIR = path.join(__dirname, 'uploads');
const MAX_TEXT_LENGTH = 200000; // plenty for a resume, keeps the database small

const queries = {
  one: db.prepare('SELECT id, stored_name AS storedName, resume_text AS text FROM resumes WHERE id = ?'),
  save: db.prepare('UPDATE resumes SET resume_text = ? WHERE id = ?')
};

// Returns the text of one file, '' if it has none or cannot be read,
// or null if the reading libraries are not installed (nothing is saved then,
// so it is tried again once they are).
async function extractText(storedName) {
  const ext = path.extname(storedName).toLowerCase();
  let reader;
  try {
    if (ext === '.pdf') reader = require('pdf-parse');
    else if (ext === '.docx') reader = require('mammoth');
    else return '';
  } catch (err) {
    return null;
  }

  try {
    const buffer = fs.readFileSync(path.join(UPLOADS_DIR, storedName));
    const text = ext === '.pdf'
      ? (await reader(buffer)).text
      : (await reader.extractRawText({ buffer })).value;
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_LENGTH);
  } catch (err) {
    return ''; // missing or corrupt file: no text, but never a crash
  }
}

// Makes sure resume number `resumeId` has its text saved, and returns it.
// `extractor` is only replaced by the tests.
async function ensureResumeText(resumeId, extractor = extractText) {
  const row = queries.one.get(resumeId);
  if (!row) return '';
  if (row.text !== null) return row.text;
  const text = await extractor(row.storedName);
  if (text === null) return ''; // cannot read files right now: leave it for later
  queries.save.run(text, resumeId);
  return text;
}

module.exports = { extractText, ensureResumeText };