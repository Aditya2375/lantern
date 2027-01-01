// Extractive synthesis: the answer is built out of sentences that already exist
// in the corpus, each one carrying the document and character range it came from.

import { splitSentences } from './chunk.js';
import { tokenize, queryTerms } from './tokenize.js';

// The book is markdown: emphasis markers and inline code leak into a quoted
// sentence and make an extractive answer look like a broken paste.
function clean(text) {
  return String(text)
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(^|\s)_([^_\n]{1,120})_(?=\s|$|[.,;:!?])/g, '$1$2')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function rankSentences(chunks, ranked, idf, query, limit = 4) {
  const terms = queryTerms(query);
  const scored = [];
  for (const item of ranked.slice(0, 6)) {
    const chunk = chunks[item.index];
    const norm = item.score || 1;
    for (const s of splitSentences(chunk.text)) {
      const tokens = new Set(tokenize(s.text));
      let matched = 0;
      let weight = 0;
      for (const [term, qty] of terms) {
        if (tokens.has(term)) {
          matched++;
          weight += (idf.get(term) || 1) * qty;
        }
      }
      if (!matched) continue;
      const coverage = matched / Math.max(1, terms.size);
      const lengthPenalty = 1 / (1 + Math.abs(s.text.length - 180) / 320);
      const score = weight * (0.55 + 0.45 * coverage) * lengthPenalty * (1 + 0.35 * (norm / (ranked[0].score || 1)));
      scored.push({
        text: clean(s.text),
        start: chunk.start + s.start,
        end: chunk.start + s.end,
        docId: chunk.docId,
        docTitle: chunk.docTitle,
        chunk: chunk.index,
        score,
      });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  const chosen = [];
  const seen = new Set();
  for (const s of scored) {
    const key = s.text.toLowerCase().replace(/\W+/g, ' ').trim().slice(0, 90);
    if (seen.has(key)) continue;
    seen.add(key);
    chosen.push(s);
    if (chosen.length >= limit) break;
  }
  // Present in reading order: the strongest chapter first, then by position
  // inside it. A plain comparator on (doc, start) is not transitive, so the
  // chapter order is decided first and used as the primary key.
  const docScore = new Map();
  for (const s of chosen) docScore.set(s.docId, Math.max(docScore.get(s.docId) || 0, s.score));
  chosen.sort((a, b) => {
    if (a.docId === b.docId) return a.start - b.start;
    return (docScore.get(b.docId) || 0) - (docScore.get(a.docId) || 0);
  });
  return chosen;
}

export function buildPrompt(query, sentences) {
  const context = sentences
    .map((s, i) => `[${i + 1}] ${s.docTitle}: ${s.text}`)
    .join('\n\n');
  return [
    'Answer the question using only the numbered passages. Cite the passage number after each claim.',
    '',
    'Passages:',
    context,
    '',
    `Question: ${query}`,
    'Answer:',
  ].join('\n');
}
