// Second retriever: how tightly do the query terms cluster inside the chunk?
// A chunk where "data race" sits three words apart beats one that mentions both
// words in different paragraphs. Cheap, and a different view from BM25.

import { tokenize } from './tokenize.js';

export function proximityScore(tokens, terms) {
  const wanted = new Set(terms);
  const positions = new Map();
  tokens.forEach((t, i) => {
    if (!wanted.has(t)) return;
    let arr = positions.get(t);
    if (!arr) { arr = []; positions.set(t, arr); }
    arr.push(i);
  });
  if (!positions.size) return 0;
  const found = positions.size;
  const coverage = found / wanted.size;
  const all = [];
  for (const [term, arr] of positions) for (const p of arr) all.push([p, term]);
  all.sort((a, b) => a[0] - b[0]);
  const seen = new Map();
  let best = Infinity;
  let left = 0;
  for (let right = 0; right < all.length; right++) {
    const [pos, term] = all[right];
    seen.set(term, (seen.get(term) || 0) + 1);
    while (seen.size === found) {
      const width = pos - all[left][0] + 1;
      if (width < best) best = width;
      const lterm = all[left][1];
      const c = seen.get(lterm) - 1;
      if (c === 0) seen.delete(lterm); else seen.set(lterm, c);
      left++;
    }
  }
  const tightness = 1 / (1 + (best === Infinity ? 40 : best) / 12);
  return coverage * tightness;
}

export function searchProximity(chunks, candidates, queryTerms) {
  const terms = Array.from(queryTerms.keys());
  if (!terms.length) return [];
  return candidates
    .map(({ index }) => ({ index, score: proximityScore(tokenize(chunks[index].text), terms) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
}
