import { readFileSync } from 'node:fs';
import { buildPipeline, retrieve, answerFor } from '../src/pipeline.js';
import { evaluate } from '../src/eval.js';
import { chunkAll } from '../src/chunk.js';
import { rrf } from '../src/fuse.js';

const book = JSON.parse(readFileSync(new URL('../data/book.json', import.meta.url)));
const t0 = Date.now();
const pipeline = buildPipeline(book.docs);
const buildMs = Date.now() - t0;
console.log(`docs ${book.docs.length}, chunks ${pipeline.chunks.length}, index built in ${buildMs} ms`);

// offsets must map back to the source text exactly
let bad = 0;
for (const c of pipeline.chunks.slice(0, 400)) {
  const doc = book.docs.find((d) => d.id === c.docId);
  if (doc.text.slice(c.start, c.end) !== c.text) bad++;
}
console.log(bad === 0 ? 'offsets ok' : `OFFSET MISMATCH on ${bad} chunks`);

// RRF is order preserving for a single list
const single = rrf([[{ index: 3 }, { index: 1 }, { index: 2 }]]);
console.log(single.map((s) => s.index).join(',') === '3,1,2' ? 'rrf ok' : 'RRF BROKEN');

const r = retrieve(pipeline, 'how does the borrow checker stop two mutable borrows', { limit: 5 });
console.log('top hits:', r.results.map((x) => `${x.docId}(${x.fusedScore.toFixed(4)})`).join(' '));

const ans = answerFor(pipeline, 'what happens when a variable goes out of scope');
console.log('answer sentences:', ans.sentences.length);
for (const s of ans.sentences) console.log(' -', s.docId, JSON.stringify(s.text.slice(0, 110)));

const bm = evaluate((q, depth) => retrieve(pipeline, q, { limit: depth }).results);
console.log(`bm25+trigram: hit@5 ${(bm.hit5 * 100).toFixed(1)}%  MRR ${bm.mrr.toFixed(3)}  recall@5 ${(bm.recall5 * 100).toFixed(1)}%`);
const lexicalOnly = evaluate((q, depth) => retrieve(pipeline, q, { limit: depth, useTrigram: false }).results);
console.log(`bm25 only:    hit@5 ${(lexicalOnly.hit5 * 100).toFixed(1)}%  MRR ${lexicalOnly.mrr.toFixed(3)}  recall@5 ${(lexicalOnly.recall5 * 100).toFixed(1)}%`);
const misses = bm.perQuery.filter((p) => p.rank === 0 || p.rank > 5);
console.log('misses:', misses.map((m) => `${m.q} -> rank ${m.rank}`).join(' | ') || 'none');
