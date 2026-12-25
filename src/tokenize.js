// Tokenising for a technical corpus: code identifiers matter as much as prose.

const STOP = new Set(('a an and are as at be been but by can could did do does for from had has have how i if in into is it its ' +
  'may might must no not of on or our out over should so than that the their them then there these they this to up us was we were ' +
  'what when where which while who why will with would you your').split(' '));

export function normalize(text) {
  return text.toLowerCase().replace(/[`*_]/g, ' ').replace(/[^a-z0-9<>\-.\s]/g, ' ');
}

// Split camelCase and snake_case so borrowChecker and borrow_checker meet.
function splitIdentifiers(token) {
  return token
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-.]+/g, ' ')
    .toLowerCase()
    .split(' ')
    .filter(Boolean);
}

// A deliberately small suffix stripper. Porter would be better and longer; this
// covers plural and verb forms without mangling technical vocabulary.
export function stem(word) {
  if (word.length <= 3) return word;
  for (const [suffix, replacement] of [['ies', 'y'], ['sses', 'ss'], ['ing', ''], ['edly', ''], ['ed', ''], ['ly', ''], ['es', ''], ['s', '']]) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 3) {
      const out = word.slice(0, -suffix.length) + replacement;
      if (out.length >= 3) return out;
    }
  }
  return word;
}

export function tokenize(text) {
  const out = [];
  for (const raw of normalize(text).split(/\s+/)) {
    if (!raw) continue;
    for (const part of splitIdentifiers(raw)) {
      const clean = part.replace(/^[.\-]+|[.\-]+$/g, '');
      if (!clean || STOP.has(clean) || clean.length < 2) continue;
      out.push(stem(clean));
    }
  }
  return out;
}

export function queryTerms(text) {
  const counts = new Map();
  for (const t of tokenize(text)) counts.set(t, (counts.get(t) || 0) + 1);
  return counts;
}

export const stopwords = STOP;
