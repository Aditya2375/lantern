// lantern — the page. Retrieval lives in src/pipeline.js; this file renders it.

import { buildPipeline, retrieve, answerFor } from './pipeline.js';
import { evaluate } from './eval.js';

const $ = (sel, root = document) => root.querySelector(sel);
const fmt = (n, d = 0) => Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  pipeline: null,
  docs: new Map(),
  query: '',
  result: null,
  mode: 'extractive',
  model: null,
  lastAnswer: null,
};

/* ---------- boot ---------- */

async function boot() {
  const t0 = performance.now();
  const res = await fetch('data/book.json');
  const book = await res.json();
  for (const d of book.docs) state.docs.set(d.id, d);
  const pipeline = buildPipeline(book.docs);
  state.pipeline = pipeline;
  const ms = Math.round(performance.now() - t0);
  $('#meter').textContent = `${fmt(pipeline.chunks.length)} chunks · ${fmt(pipeline.bm25.idf.size)} terms · indexed in ${ms} ms`;
  $('#s-docs').textContent = fmt(book.docs.length);
  $('#s-chunks').textContent = fmt(pipeline.chunks.length);
  $('#s-terms').textContent = fmt(pipeline.bm25.idf.size);
  $('#s-avg').textContent = `${fmt(pipeline.bm25.avgdl)} tok`;
  $('#index-built').textContent = `${ms} ms`;
  $('#index-note').textContent = `Built from ${fmt(book.docs.reduce((n, d) => n + d.text.length, 0))} characters. Chunks are sentence-aligned, 720 characters with 140 of overlap, and every chunk keeps the character range it came from so citations can be highlighted in place.`;
  runEvals();
  await ask('how does the borrow checker prevent data races');
}

/* ---------- query ---------- */

async function ask(query) {
  state.query = query;
  $('#q').value = query;
  const t0 = performance.now();
  const result = answerFor(state.pipeline, query, { limit: 4 });
  const ms = performance.now() - t0;
  state.result = result;
  $('#results-meta').textContent = `${result.retrieved.results.length} of ${fmt(state.pipeline.chunks.length)} chunks · ${ms.toFixed(0)} ms`;
  renderAnswer();
  renderResults();
  renderScores();
  renderTerms();
  $('#prompt').textContent = result.prompt;
  selectResult(0, false);
}

/* ---------- answer ---------- */

function renderAnswer() {
  const el = $('#answer');
  const note = $('#answer-note');
  const result = state.result;
  if (!result || !result.sentences.length) {
    el.innerHTML = '<p class="answer-empty">Nothing in the corpus matched that. Try different words.</p>';
    note.textContent = '';
    return;
  }
  if (state.mode === 'extractive') {
    const citations = new Map();
    let n = 0;
    const html = result.sentences.map((s) => {
      const key = `${s.docId}:${s.start}`;
      if (!citations.has(key)) citations.set(key, ++n);
      return `<p>${esc(s.text)}<span class="cite" data-key="${key}" title="${esc(s.docTitle)}" tabindex="0" role="button" aria-label="show source ${citations.get(key)}">[${citations.get(key)}]</span></p>`;
    }).join('');
    el.innerHTML = html;
    note.innerHTML = `Assembled from ${result.sentences.length} sentences in ${new Set(result.sentences.map((s) => s.docId)).size} chapters. No text was generated; every clause above exists in the corpus. <a href="#" id="show-sources">show sources</a>`;
    const link = $('#show-sources');
    if (link) link.addEventListener('click', (e) => { e.preventDefault(); openCitation(result.sentences[0]); });
    el.querySelectorAll('.cite').forEach((c) => {
      const open = () => {
        const sentence = result.sentences.find((s) => `${s.docId}:${s.start}` === c.dataset.key);
        if (sentence) openCitation(sentence);
      };
      c.addEventListener('click', open);
      c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
  } else {
    el.innerHTML = state.model && state.model.text
      ? state.model.text.split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join('')
      : '<p class="answer-empty">Turn on a local model below, or stay on cited sentences.</p>';
    note.textContent = state.model && state.model.status ? state.model.status : '';
  }
}

function openCitation(sentence) {
  const doc = state.docs.get(sentence.docId);
  if (!doc) return;
  const idx = state.pipeline.chunks.findIndex((c) => c.docId === sentence.docId && c.start <= sentence.start && c.end >= sentence.end);
  renderReader(doc, { start: sentence.start, end: sentence.end }, idx >= 0 ? state.pipeline.chunks[idx] : null);
  $('#reader').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ---------- results ---------- */

function renderResults() {
  const el = $('#results');
  const results = state.result.retrieved.results;
  el.innerHTML = results.map((r, i) => {
    const max = results[0].fusedScore || 1;
    const bars = Array.from({ length: 12 }, (_, b) => `<i style="width:${Math.max(2, (r.fusedScore / max) * 8).toFixed(1)}px;opacity:${b < Math.round((r.fusedScore / max) * 12) ? 0.75 : 0.12}"></i>`).join('');
    return `<div class="result" data-i="${i}" tabindex="0" role="button" aria-label="passage ${i + 1}: ${esc(r.docTitle)}">
      <div class="result-top">
        <div class="result-title">${esc(r.docTitle)}</div>
        <div class="result-rank">#${i + 1} · score ${r.fusedScore.toFixed(4)}</div>
      </div>
      <div class="result-text">${esc(r.text.replace(/\s+/g, ' ').slice(0, 320))}</div>
      <div class="result-scores">
        <span>bm25 <b>${r.ranks[0] ? 'rank ' + r.ranks[0] : '—'}</b></span>
        <span>phrase <b>${r.ranks[1] ? 'rank ' + r.ranks[1] : '—'}</b></span>
        <span>chars <b>${r.start}–${r.end}</b></span>
      </div>
      <div class="bars">${bars}</div>
    </div>`;
  }).join('');
  el.querySelectorAll('.result').forEach((node) => {
    node.addEventListener('click', () => selectResult(Number(node.dataset.i), true));
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectResult(Number(node.dataset.i), true); }
    });
  });
}

function selectResult(i, scroll) {
  const r = state.result.retrieved.results[i];
  if (!r) return;
  document.querySelectorAll('.result').forEach((n) => n.classList.toggle('active', Number(n.dataset.i) === i));
  const doc = state.docs.get(r.docId);
  if (!doc) return;
  const sentence = (state.result.sentences || []).find((s) => s.docId === r.docId && s.start >= r.start && s.end <= r.end);
  renderReader(doc, sentence ? { start: sentence.start, end: sentence.end } : null, r);
  if (scroll) $('#reader').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ---------- reader ---------- */

function renderReader(doc, hit, chunk) {
  $('#reader-title').textContent = doc.title;
  $('#reader-meta').textContent = `${fmt(doc.text.length)} chars · ${doc.id}`;
  const marks = [];
  if (chunk) marks.push({ start: chunk.start, end: chunk.end, cls: 'band' });
  if (hit) marks.push({ start: hit.start, end: hit.end, cls: 'hit' });
  marks.sort((a, b) => a.start - b.start);
  let html = '';
  let cursor = 0;
  // The cited sentence sits inside the retrieved chunk, so the two highlights
  // nest: the band is the chunk, the hit is the sentence inside it.
  const bands = marks.filter((m) => m.cls === 'band');
  const hits = marks.filter((m) => m.cls === 'hit');
  for (const b of bands) {
    if (b.start < cursor) continue;
    html += esc(doc.text.slice(cursor, b.start));
    const inner = hits.find((h) => h.start >= b.start && h.end <= b.end);
    if (inner) {
      html += `<mark class="band">${esc(doc.text.slice(b.start, inner.start))}<mark class="hit">${esc(doc.text.slice(inner.start, inner.end))}</mark>${esc(doc.text.slice(inner.end, b.end))}</mark>`;
    } else {
      html += `<mark class="band">${esc(doc.text.slice(b.start, b.end))}</mark>`;
    }
    cursor = b.end;
  }
  for (const h of hits) {
    if (h.start < cursor) continue;
    html += esc(doc.text.slice(cursor, h.start));
    html += `<mark class="hit">${esc(doc.text.slice(h.start, h.end))}</mark>`;
    cursor = h.end;
  }
  html += esc(doc.text.slice(cursor));
  const reader = $('#reader');
  reader.innerHTML = `<div class="reader-body">${html}</div>`;
  const mark = reader.querySelector('mark.hit');
  if (mark) reader.scrollTop = Math.max(0, mark.offsetTop - 120);
}

/* ---------- score table ---------- */

function renderScores() {
  const rows = state.result.retrieved.fused.slice(0, 12).map((item, i) => {
    const chunk = state.pipeline.chunks[item.index];
    const bm = state.result.retrieved.lexical.find((l) => l.index === item.index);
    const tr = state.result.retrieved.phrase.find((l) => l.index === item.index);
    return `<tr class="clickable" data-i="${i}">
      <td>${i + 1}</td>
      <td>${esc(chunk.docTitle)}</td>
      <td class="num">${bm ? bm.score.toFixed(3) : '—'}</td>
      <td class="num">${tr ? tr.score.toFixed(3) : '—'}</td>
      <td class="num">${item.score.toFixed(4)}</td>
      <td class="num">${item.ranks[0] || '—'} / ${item.ranks[1] || '—'}</td>
    </tr>`;
  }).join('');
  $('#score-table').innerHTML = rows;
}

function renderTerms() {
  const el = $('#term-panel');
  const top = state.result.retrieved.results[0];
  if (!top || !top.terms.length) { el.innerHTML = '<p class="note">No term matched the top hit.</p>'; return; }
  const max = top.terms[0].score || 1;
  el.innerHTML = top.terms.slice(0, 8).map((t) => `
    <div class="term-row">
      <span>${esc(t.term)}</span>
      <span class="bar"><i style="width:${Math.max(2, (t.score / max) * 100).toFixed(1)}%"></i></span>
      <span class="n">${t.score.toFixed(2)}</span>
    </div>`).join('') + `<p class="note">BM25 contribution of each query term to “${esc(top.docTitle)}”. Rare terms count more: the idf weight is <code>ln(1 + (N − df + 0.5)/(df + 0.5))</code>.</p>`;
}

/* ---------- evals ---------- */

function runEvals() {
  const pipeline = state.pipeline;
  const run = (opts) => evaluate((q, depth) => retrieve(pipeline, q, { limit: depth, ...opts }).results);
  const rows = [
    { name: 'bm25 + phrase (shown)', r: run({}) },
    { name: 'bm25 only', r: run({ useTrigram: false }) },
  ];
  $('#eval-table').innerHTML = rows.map(({ name, r }) => `
    <tr><td>${name}</td><td class="num">${(r.hit5 * 100).toFixed(1)}%</td><td class="num">${r.mrr.toFixed(3)}</td><td class="num">${(r.recall5 * 100).toFixed(1)}%</td></tr>`).join('');
}

/* ---------- local model ---------- */

async function askModel() {
  if (!state.result) return;
  const endpoint = $('#endpoint').value.replace(/\/$/, '');
  const model = $('#model').value.trim();
  state.mode = 'model';
  state.model = { text: '', status: `waiting for ${model} at ${endpoint}…` };
  renderAnswer();
  try {
    const res = await fetch(`${endpoint}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: state.result.prompt, stream: true }),
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    state.model.text = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const json = JSON.parse(line);
          if (json.response) { state.model.text += json.response; renderAnswer(); }
          if (json.done) state.model.status = `${model}, ${json.eval_count || 0} tokens, generated locally`;
        } catch { /* partial line */ }
      }
    }
    if (!state.model.text) state.model.status = 'The model returned nothing. Check the model name.';
  } catch (err) {
    state.model.text = '';
    state.model.status = `Could not reach a model at ${endpoint}. Start Ollama with OLLAMA_ORIGINS=* and check the port. (${err.message})`;
  }
  renderAnswer();
}

/* ---------- wiring ---------- */

$('#ask-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#q').value.trim();
  if (q && state.pipeline) ask(q);
});

document.querySelectorAll('#mode-tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#mode-tabs button').forEach((x) => x.classList.toggle('on', x === b));
  state.mode = b.dataset.mode;
  if (state.mode === 'model') askModel();
  else renderAnswer();
}));

$('#save-model').addEventListener('click', () => {
  if (state.mode !== 'model') {
    document.querySelector('#mode-tabs button[data-mode="model"]').click();
  } else {
    askModel();
  }
});

boot().catch((err) => {
  $('#meter').textContent = 'index failed';
  $('#answer').innerHTML = `<p class="answer-empty">Could not load the corpus: ${esc(err.message)}</p>`;
});
