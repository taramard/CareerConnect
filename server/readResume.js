// readResume.js (Adila, US-26)
// Prints the text inside ONE resume file (PDF or DOCX) and exits.
//   usage: node readResume.js <full path of the file>
// resumeText.js runs it in its own short-lived process for every resume, so
// nothing can be kept in memory from one file to the next (the PDF reader was
// handing back the text of the previous file).
//
// If pdf-parse cannot open a PDF (or finds no text in it), pdfFallback.js reads it instead.
//
// Exit code 3 = the reading libraries (pdf-parse, mammoth) are not installed.

const fs = require('fs');
const path = require('path');
const { fallbackPdfText } = require('./pdfFallback');

(async () => {
  const file = process.argv[2];
  const ext = path.extname(file || '').toLowerCase();

  let reader = null;
  try {
    if (ext === '.pdf') reader = require('pdf-parse');
    else if (ext === '.docx') reader = require('mammoth');
  } catch (err) {
    process.exit(3);
  }
  if (!reader) return; // not a PDF or DOCX: no text

  const raw = fs.readFileSync(file);
  // an exactly sized copy of the file (small files are otherwise cut out of a shared block of memory)
  const buffer = Buffer.from(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  let text = '';
  if (ext === '.pdf') {
    try {
      text = (await reader(buffer)).text;
    } catch (err) {
      text = ''; // pdf-parse cannot open some valid PDFs ("bad XRef entry"): the simple reader below tries
    }
    if (!String(text || '').trim()) text = fallbackPdfText(buffer);
  } else {
    text = (await reader.extractRawText({ buffer })).value;
  }
  process.stdout.write(String(text || ''));
})().catch(() => process.exit(1));