// A labelled query set over the shipped corpus, so retrieval quality is a number
// and not a feeling. expect = document ids that contain the answer.

export const QUERIES = [
  { q: 'how does ownership prevent data races', expect: ['ch04-01-what-is-ownership', 'ch04-02-references-and-borrowing', 'ch16-03-shared-state'] },
  { q: 'what happens when a variable goes out of scope', expect: ['ch04-01-what-is-ownership'] },
  { q: 'difference between String and str', expect: ['ch04-01-what-is-ownership', 'ch08-02-strings'] },
  { q: 'how do I define a struct with named fields', expect: ['ch05-01-defining-structs'] },
  { q: 'method syntax with self', expect: ['ch05-03-method-syntax'] },
  { q: 'match expressions and patterns', expect: ['ch06-02-match', 'ch18-01-what-is-a-pattern'] },
  { q: 'how to handle a missing value with Option', expect: ['ch06-01-defining-an-enum', 'ch06-02-match'] },
  { q: 'error handling with Result and the question mark operator', expect: ['ch09-02-recoverable-errors-with-result', 'ch09-03-to-panic-or-not-to-panic'] },
  { q: 'generic types with trait bounds', expect: ['ch10-01-syntax', 'ch10-02-traits'] },
  { q: 'lifetimes and dangling references', expect: ['ch10-03-lifetime-syntax'] },
  { q: 'how to write an integration test', expect: ['ch11-03-test-organization', 'ch11-01-writing-tests'] },
  { q: 'closure capturing the environment', expect: ['ch13-01-closures'] },
  { q: 'iterator adaptors map and filter', expect: ['ch13-02-iterators'] },
  { q: 'smart pointer Rc reference counting', expect: ['ch15-04-rc'] },
  { q: 'interior mutability with RefCell', expect: ['ch15-05-interior-mutability'] },
  { q: 'sharing state between threads with Mutex and Arc', expect: ['ch16-03-shared-state'] },
  { q: 'async await and futures', expect: ['ch17-01-futures-and-syntax', 'ch17-03-more-futures'] },
  { q: 'trait objects for dynamic dispatch', expect: ['ch17-02-trait-objects'] },
  { q: 'pattern matching on enums with if let', expect: ['ch06-03-if-let', 'ch18-01-what-is-a-pattern'] },
  { q: 'how to build a command line program', expect: ['ch12-01-accepting-command-line-arguments', 'ch12-02-reading-a-file'] },
  { q: 'unsafe code and raw pointers', expect: ['ch19-01-unsafe-rust'] },
  { q: 'macros with macro_rules', expect: ['ch19-05-macros'] },
];

export function evaluate(runQuery, queries = QUERIES, depth = 10) {
  const perQuery = [];
  let hit5 = 0, mrr = 0, recall5 = 0;
  for (const item of queries) {
    const results = runQuery(item.q, depth);
    const docs = results.map((r) => r.docId);
    let rank = -1;
    for (let i = 0; i < docs.length; i++) {
      if (item.expect.includes(docs[i])) { rank = i + 1; break; }
    }
    const top5 = new Set(docs.slice(0, 5));
    const found5 = item.expect.filter((d) => top5.has(d)).length;
    if (rank > 0 && rank <= 5) hit5++;
    if (rank > 0) mrr += 1 / rank;
    recall5 += found5 / item.expect.length;
    perQuery.push({ q: item.q, rank, doc: rank > 0 ? docs[rank - 1] : null, recall: found5 / item.expect.length });
  }
  return {
    count: queries.length,
    hit5: hit5 / queries.length,
    mrr: mrr / queries.length,
    recall5: recall5 / queries.length,
    perQuery,
  };
}
