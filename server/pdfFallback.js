// pdfFallback.js (Adila, US-26)
// A small PDF text reader used ONLY when the main reader (pdf-parse) cannot open a file.
// It handles the common simple case: text stored as ordinary strings in the page content,
// compressed with Flate and/or ASCII85 (what programs like ReportLab write). It cannot read
// PDFs with embedded fonts that hide the letters (those need pdf-parse) or scanned pictures.

const zlib = require('zlib');

// ASCII85: groups of 5 characters -> 4 bytes ('z' = four zero bytes, '~>' = end)
function ascii85Decode(text) {
  const out = [];
  const body = text.replace(/\s+/g, '').replace(/^<~/, '').split('~>')[0];
  let group = [];
  for (const ch of body) {
    if (ch === 'z' && group.length === 0) { out.push(0, 0, 0, 0); continue; }
    group.push(ch.charCodeAt(0) - 33);
    if (group.length === 5) {
      let value = 0;
      for (const digit of group) value = value * 85 + digit;
      out.push((value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255);
      group = [];
    }
  }
  if (group.length > 1) { // last, shorter group
    const size = group.length;
    while (group.length < 5) group.push(84);
    let value = 0;
    for (const digit of group) value = value * 85 + digit;
    const bytes = [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
    out.push(...bytes.slice(0, size - 1));
  }
  return Buffer.from(out);
}

// Undoes the filters listed in the stream's dictionary, in order. Gives null if one is not supported.
function decodeStream(dict, data) {
  const filters = (dict.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/) || [, ''])[1].match(/\/(\w+)/g) || [];
  let bytes = data;
  for (const filter of filters.map(f => f.slice(1))) {
    try {
      if (filter === 'ASCII85Decode' || filter === 'A85') bytes = ascii85Decode(bytes.toString('latin1'));
      else if (filter === 'FlateDecode' || filter === 'Fl') bytes = zlib.inflateSync(bytes, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
      else return null;
    } catch (err) {
      return null;
    }
  }
  return bytes;
}

// Reads one "(...)" string starting at text[start] === '('. Gives { value, end }.
function readLiteral(text, start) {
  let depth = 0;
  let value = '';
  let i = start;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') {
      const next = text[++i];
      const octal = /^[0-7]{1,3}/.exec(text.slice(i, i + 3));
      if (octal) { value += String.fromCharCode(parseInt(octal[0], 8)); i += octal[0].length - 1; }
      else value += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[next] ?? next;
    } else if (ch === '(') {
      if (depth++ > 0) value += ch;
    } else if (ch === ')') {
      if (--depth === 0) return { value, end: i + 1 };
      value += ch;
    } else value += ch;
  }
  return { value, end: i };
}

// The words shown by one page content (everything between BT and ET)
function textOfContent(content) {
  const pieces = [];
  const blocks = content.match(/BT[\s\S]*?ET/g) || [];
  for (const block of blocks) {
    let i = 0;
    while (i < block.length) {
      const ch = block[i];
      if (ch === '(') { // (text) Tj
        const { value, end } = readLiteral(block, i);
        pieces.push(value);
        i = end;
      } else if (ch === '[') { // [(Hel) -20 (lo)] TJ : big negative gaps are spaces
        const close = block.indexOf(']', i);
        let j = i + 1;
        const limit = close === -1 ? block.length : close;
        while (j < limit) {
          if (block[j] === '(') {
            const { value, end } = readLiteral(block, j);
            pieces.push(value);
            j = end;
          } else {
            const gap = /^-?\d+(\.\d+)?/.exec(block.slice(j, j + 12));
            if (gap) { if (parseFloat(gap[0]) < -200) pieces.push(' '); j += gap[0].length; } else j++;
          }
        }
        i = limit + 1;
      } else i++;
      if (pieces.length && /\b(Td|TD|T\*|Tm|ET)\b/.test(block.slice(i, i + 3))) pieces.push(' ');
    }
    pieces.push('\n');
  }
  return pieces.join('');
}

// Gives the text of a PDF (a Buffer), or '' when nothing can be read.
function fallbackPdfText(buffer) {
  const file = buffer.toString('latin1');
  const texts = [];
  const streamPattern = /<<([\s\S]*?)>>\s*stream\r?\n/g;
  let match;
  while ((match = streamPattern.exec(file)) !== null) {
    const start = match.index + match[0].length;
    const end = file.indexOf('endstream', start);
    if (end === -1) break;
    const decoded = decodeStream(match[1], Buffer.from(file.slice(start, end), 'latin1'));
    streamPattern.lastIndex = end;
    if (!decoded) continue;
    const content = decoded.toString('latin1');
    if (content.includes('BT')) texts.push(textOfContent(content));
  }
  return texts.join(' ').replace(/\s+/g, ' ').trim();
}

module.exports = { fallbackPdfText, ascii85Decode };
