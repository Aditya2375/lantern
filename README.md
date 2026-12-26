# lantern

Retrieval and grounded answers over a real corpus, with every score exposed. No embeddings, no
API key, no server: the whole index is built in the browser tab on load, and every sentence in an
answer is quoted from a document, with the chapter and character range attached.

**Live:** https://aditya2375.github.io/lantern/

- Corpus: *The Rust Programming Language* — 111 chapters, 987,265 characters, MIT OR Apache-2.0
- 2,291 sentence-aligned chunks, 3,868-term index, built in about half a second
- Retrieval: Okapi BM25 + a phrase-proximity boost, then MMR for diversity
- Answers: extractive. Nothing is generated, so nothing can be invented
- Optional: point it at a local model (Ollama) and the same retrieved passages become the prompt,
  which the page shows in full

## Why no embeddings

An embedding model in a browser means a 25–400 MB download before the first query, and a hosted
embedding API means a key and a per-query cost. For a corpus of this size, BM25 over a good
tokenizer beats a small dense retriever on exact technical vocabulary, and it is inspectable: you
can open any result and see which terms scored and how much. The page states its measured
retrieval quality instead of claiming semantic understanding.

That trade is a choice, not a limitation of the design: `src/fuse.js` already carries reciprocal
rank fusion, so adding a dense retriever later is one more ranked list to fuse.

## Measured, not claimed

22 hand-labelled questions over the corpus, run in the tab on every load (`src/eval.js`):

| retriever | hit@5 | MRR | recall@5 |
| --- | --- | --- | --- |
| BM25 + phrase boost | 77.3% | 0.726 | 65.2% |
| BM25 alone | 77.3% | 0.717 | 65.2% |

Two things that sound like they should help and did not, kept here because the numbers are the
point:

- **Indexing the chapter title three times** (a title boost): hit@5 fell from 77.3% to 72.7%.
  Titles are short and generic — "Lifetimes" appears in every chapter about borrowing — so the
  boost pulled in the wrong chunks. Titles are now indexed once, like body text.
- **Reciprocal rank fusion of BM25 with a separate phrase retriever**: MRR fell, because the
  phrase scores are flat across candidates and RRF gave them equal weight. The phrase score now
  multiplies the BM25 score (`score × (1 + 0.35 × proximity)`), which can only reorder chunks that
  BM25 already found.

## How a query works

1. **Tokenise.** Lowercase, split `camelCase` and `snake_case` so `borrowChecker` meets
   `borrow_checker`, drop 60 stopwords, strip plural and verb endings with a small suffix rule.
2. **Chunk.** Sentences are split with offsets, then packed into 720-character windows with 140
   characters of overlap. Every chunk keeps the character range it came from, which is what makes
   the highlight in the reader land on the real paragraph.
3. **Score.** BM25 with `k1 = 1.2`, `b = 0.75` over 2,291 chunks. Per-term contributions are kept,
   which is what the "query terms" panel draws.
4. **Boost.** For the top 120 lexical candidates, find the smallest window that covers the most
   distinct query terms; a tight window multiplies the score.
5. **Diversify.** Maximal marginal relevance over term-set Jaccard, so the top of the list is not
   five overlapping windows of the same paragraph. Chunks that overlap a chosen chunk from the
   same chapter are dropped.
6. **Answer.** Score sentences inside the top candidates by idf-weighted term coverage, penalise
   sentences far from 180 characters, drop near-duplicates, and present them in reading order with
   citations.

## Run it

```bash
git clone https://github.com/Aditya2375/lantern
cd lantern
python3 -m http.server 8000   # then open http://localhost:8000
node tests/retrieval.mjs      # offsets, index build, answers, eval table
```

## Local model

The default answer needs no model. If you want generative answers, run something local:

```bash
OLLAMA_ORIGINS=* ollama serve
ollama pull llama3.2
```

Then set the endpoint and model in the "local model" panel. The page builds the prompt from the
retrieved passages, shows it in full, and streams the reply. Nothing leaves your machine, and no
key is involved.

## Files

| file | job |
| --- | --- |
| `src/tokenize.js` | normalisation, identifier splitting, stopwords, light stemming |
| `src/chunk.js` | sentence split and offset-preserving chunking |
| `src/bm25.js` | inverted index, idf, per-term scoring contributions |
| `src/proximity.js` | smallest-window phrase scoring |
| `src/fuse.js` | reciprocal rank fusion and MMR |
| `src/answer.js` | sentence ranking, citation assembly, prompt building |
| `src/eval.js` | 22 labelled queries and the metrics |
| `src/pipeline.js` | the six steps above, in order |
| `src/app.js` | the page |

## If someone asks how it was built

- **Why BM25 instead of a vector database?** Because the interesting part is the ranking, and BM25
  is one file you can read. It also wins on exact vocabulary, which is most of a technical corpus.
- **How do you know the retrieval is any good?** 22 labelled questions, scored on every page load,
  including the two changes that made it worse.
- **Why extractive answers?** A grounded answer that cannot hallucinate is worth more than a
  fluent one that can, and it makes the citations checkable: click one and the sentence is
  highlighted in its chapter.
- **What breaks at scale?** The index lives in memory (about 20 MB at this size), and the whole
  corpus is downloaded on load. A 100 MB corpus would need a worker, a serialised index and
  streaming — the seams are in `buildPipeline` and `retrieve`.

## Licence

MIT for the code. Corpus: *The Rust Programming Language* by Steve Klabnik and Carol Nichols,
MIT OR Apache-2.0, © The Rust Project Developers, from github.com/rust-lang/book.
