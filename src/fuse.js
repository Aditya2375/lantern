// Reciprocal rank fusion: combine retrievers without pretending their scores
// live on the same scale. Then MMR so the top of the list is not five copies of
// the same paragraph.

export function rrf(lists, k = 60) {
  const merged = new Map();
  lists.forEach((list, listIndex) => {
    list.forEach((item, rank) => {
      const entry = merged.get(item.index) || { index: item.index, score: 0, ranks: {} };
      entry.score += 1 / (k + rank + 1);
      entry.ranks[listIndex] = rank + 1;
      merged.set(item.index, entry);
    });
  });
  return Array.from(merged.values()).sort((a, b) => b.score - a.score);
}

export function mmr(candidates, similarity, lambda = 0.72, limit = 12) {
  const chosen = [];
  const pool = candidates.slice();
  while (pool.length && chosen.length < limit) {
    let bestAt = 0;
    let bestValue = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      let maxSim = 0;
      for (const c of chosen) maxSim = Math.max(maxSim, similarity(pool[i].index, c.index));
      const value = lambda * pool[i].score - (1 - lambda) * maxSim;
      if (value > bestValue) { bestValue = value; bestAt = i; }
    }
    chosen.push(pool.splice(bestAt, 1)[0]);
  }
  return chosen;
}
