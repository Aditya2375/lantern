// Sentence-aware chunking with exact character offsets, so a citation can be
// highlighted in the original document rather than in a copy of it.

const TARGET = 720;
const OVERLAP = 140;

export function splitSentences(text) {
  const out = [];
  const re = /[^.!?]*[.!?]+["')\]]*\s*/g;
  let match;
  let last = 0;
  while ((match = re.exec(text)) !== null) {
    if (match[0].trim()) out.push({ text: match[0], start: match.index, end: match.index + match[0].length });
    last = match.index + match[0].length;
  }
  if (last < text.length && text.slice(last).trim()) out.push({ text: text.slice(last), start: last, end: text.length });
  return out;
}

export function chunkDocument(doc) {
  const sentences = splitSentences(doc.text);
  const chunks = [];
  let current = [];
  let size = 0;
  const flush = () => {
    if (!current.length) return;
    const start = current[0].start;
    const end = current[current.length - 1].end;
    chunks.push({ docId: doc.id, docTitle: doc.title, index: chunks.length, start, end, text: doc.text.slice(start, end) });
    const kept = [];
    let keptSize = 0;
    for (let i = current.length - 1; i >= 0 && keptSize < OVERLAP; i--) {
      kept.unshift(current[i]);
      keptSize += current[i].text.length;
    }
    current = kept;
    size = keptSize;
  };
  for (const s of sentences) {
    if (size + s.text.length > TARGET && current.length > 1) flush();
    current.push(s);
    size += s.text.length;
  }
  flush();
  return chunks;
}

export function chunkAll(docs) {
  const all = [];
  for (const doc of docs) for (const c of chunkDocument(doc)) all.push(c);
  return all;
}
