// Okapi BM25 over the chunk set, with per-term contributions kept for the UI.

export function buildIndex(chunks, tokenize, titleWeight = 1) {
  const postings = new Map();
  const lengths = new Int32Array(chunks.length);
  let totalLength = 0;
  chunks.forEach((chunk, i) => {
    // The chapter title is a strong signal on a book-shaped corpus, so it is
    // indexed a couple of extra times rather than being given its own field.
    const tokens = tokenize(chunk.text);
    for (let r = 0; r < titleWeight; r++) tokens.push(...tokenize(chunk.docTitle || ''));
    lengths[i] = tokens.length;
    totalLength += tokens.length;
    const local = new Map();
    for (const t of tokens) local.set(t, (local.get(t) || 0) + 1);
    for (const [term, tf] of local) {
      let list = postings.get(term);
      if (!list) { list = new Map(); postings.set(term, list); }
      list.set(i, tf);
    }
  });
  const N = chunks.length;
  const idf = new Map();
  for (const [term, list] of postings) {
    const df = list.size;
    idf.set(term, Math.log(1 + (N - df + 0.5) / (df + 0.5)));
  }
  return { postings, idf, lengths, avgdl: totalLength / Math.max(1, N), N, k1: 1.2, b: 0.75 };
}

export function search(index, terms, limit = 50) {
  const scores = new Float64Array(index.N);
  const contributions = new Map();
  for (const [term, weight] of terms) {
    const list = index.postings.get(term);
    if (!list) continue;
    const idf = index.idf.get(term);
    for (const [i, tf] of list) {
      const denom = tf + index.k1 * (1 - index.b + index.b * (index.lengths[i] / index.avgdl));
      const contribution = weight * idf * ((tf * (index.k1 + 1)) / denom);
      scores[i] += contribution;
      let arr = contributions.get(i);
      if (!arr) { arr = []; contributions.set(i, arr); }
      arr.push({ term, score: contribution });
    }
  }
  const ranked = [];
  for (let i = 0; i < index.N; i++) if (scores[i] > 0) ranked.push({ index: i, score: scores[i] });
  ranked.sort((a, b) => b.score - a.score);
  for (const r of ranked) {
    const arr = contributions.get(r.index) || [];
    arr.sort((a, b) => b.score - a.score);
    r.terms = arr;
  }
  return ranked.slice(0, limit);
}
