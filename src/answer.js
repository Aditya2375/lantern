// Extractive synthesis: the answer is built out of sentences that already exist
// in the corpus, each one carrying the document and character range it came from.

import { splitSentences } from './chunk.js';
import { tokenize, queryTerms } from './tokenize.js';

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
        text: s.text.trim(),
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
  // present in reading order, which is how a person would answer
  chosen.sort((a, b) => (a.docId === b.docId ? a.start - b.start : a.score - b.score < 0 ? -1 : 1));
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
