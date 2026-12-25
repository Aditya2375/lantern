// The whole retrieval stack in one place: chunk, index, search, fuse, answer.

import { chunkAll } from './chunk.js';
import { buildIndex, search as bm25Search } from './bm25.js';
import { searchProximity } from './proximity.js';
import { mmr } from './fuse.js';
import { rankSentences, buildPrompt } from './answer.js';
import { tokenize, queryTerms } from './tokenize.js';

// How much a tight phrase match is allowed to move a chunk up.
const PHRASE_WEIGHT = 0.35;

export function buildPipeline(docs) {
  const chunks = chunkAll(docs);
  const bm25 = buildIndex(chunks, tokenize);
  return { docs, chunks, bm25 };
}

export function retrieve(pipeline, query, { limit = 10, useTrigram = true } = {}) {
  const terms = queryTerms(query);
  const lexical = bm25Search(pipeline.bm25, terms, 200);
  // The phrase view only looks at the lexical shortlist, which keeps it cheap,
  // and it boosts rather than replaces: a chunk that already scores well and
  // also has the query terms close together moves up; nothing else is pushed out.
  const phrase = useTrigram ? searchProximity(pipeline.chunks, lexical.slice(0, 120), terms) : [];
  const phraseByIndex = new Map(phrase.map((p) => [p.index, p.score]));
  const bm25Rank = new Map(lexical.map((item, i) => [item.index, i + 1]));
  const phraseRank = new Map(phrase.map((item, i) => [item.index, i + 1]));
  const fused = lexical.map((item) => ({
    index: item.index,
    score: item.score * (1 + PHRASE_WEIGHT * (phraseByIndex.get(item.index) || 0)),
    ranks: { 0: bm25Rank.get(item.index), 1: phraseRank.get(item.index) || 0 },
  }));
  fused.sort((a, b) => b.score - a.score);

  // MMR needs a cheap similarity between two chunks: Jaccard over their terms.
  const termSets = new Map();
  const termsOf = (i) => {
    let set = termSets.get(i);
    if (!set) { set = new Set(tokenize(pipeline.chunks[i].text)); termSets.set(i, set); }
    return set;
  };
  const similarity = (i, j) => {
    const a = termsOf(i), b = termsOf(j);
    let shared = 0;
    const [small, large] = a.size < b.size ? [a, b] : [b, a];
    for (const t of small) if (large.has(t)) shared++;
    return shared / (a.size + b.size - shared);
  };

  const diversified = mmr(fused, similarity, 0.72, limit * 2);
  // Adjacent chunks from the same chapter overlap on purpose; a results list
  // should not show the same paragraph twice.
  const kept = [];
  for (const item of diversified) {
    const chunk = pipeline.chunks[item.index];
    const clash = kept.some((k) => {
      const other = pipeline.chunks[k.index];
      return other.docId === chunk.docId && chunk.start < other.end && other.start < chunk.end;
    });
    if (!clash) kept.push(item);
    if (kept.length >= limit) break;
  }
  const out = kept.map((item) => ({
    index: item.index,
    docId: pipeline.chunks[item.index].docId,
    docTitle: pipeline.chunks[item.index].docTitle,
    text: pipeline.chunks[item.index].text,
    start: pipeline.chunks[item.index].start,
    end: pipeline.chunks[item.index].end,
    fusedScore: item.score,
    ranks: item.ranks,
    phraseScore: (phrase.find((p) => p.index === item.index) || {}).score || 0,
    terms: (lexical.find((l) => l.index === item.index) || {}).terms || [],
  }));
  return { lexical, phrase, fused, results: out, terms: Array.from(terms.entries()) };
}

export function answerFor(pipeline, query, { limit = 4 } = {}) {
  const retrieved = retrieve(pipeline, query, { limit: 12 });
  const sentences = rankSentences(pipeline.chunks, retrieved.fused, pipeline.bm25.idf, query, limit);
  return { retrieved, sentences, prompt: buildPrompt(query, sentences) };
}

export { evaluate } from './eval.js';
