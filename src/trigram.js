// Character trigram cosine. Catches morphology, typos and identifier variants
// that a word index misses. It is lexical too; it is not a semantic model.

export function trigrams(text) {
  const clean = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ')} `;
  const counts = new Map();
  for (let i = 0; i + 3 <= clean.length; i++) {
    const g = clean.slice(i, i + 3);
    counts.set(g, (counts.get(g) || 0) + 1);
  }
  return counts;
}

export function buildTrigramIndex(chunks) {
  return chunks.map((c) => {
    const counts = trigrams(c.text);
    let norm = 0;
    for (const v of counts.values()) norm += v * v;
    return { counts, norm: Math.sqrt(norm) || 1 };
  });
}

export function trigramScore(queryCounts, queryNorm, entry) {
  let dot = 0;
  for (const [g, qv] of queryCounts) {
    const cv = entry.counts.get(g);
    if (cv) dot += qv * cv;
  }
  return dot / (queryNorm * entry.norm);
}

export function searchTrigrams(index, query, limit = 50) {
  const counts = trigrams(query);
  let norm = 0;
  for (const v of counts.values()) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  const scored = index.map((entry, i) => ({ index: i, score: trigramScore(counts, norm, entry) }));
  scored.sort((a, b) => b.score - a.score);
  return scored.filter((s) => s.score > 0.02).slice(0, limit);
}
