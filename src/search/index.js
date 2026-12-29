// @ts-check
import { BitSet } from '../collections/index.js';
import { fuzzyScore, stripDiacritics } from '../text/index.js';

/** @typedef {string | number} SearchId */
/** @typedef {string | Array<{ text: string, weight?: number }> | Record<string, string>} SearchText */

/** @param {string} value */
function normalize(value) { return stripDiacritics(value).toLowerCase(); }
/** @param {string} text @param {number} minGram @param {number} maxGram @returns {Set<string>} */
function terms(text, minGram, maxGram) {
  const result = new Set(); const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (const word of words) { result.add(`t:${word}`); for (let i = 1; i <= word.length; i += 1) result.add(`p:${word.slice(0, i)}`); }
  for (let size = minGram; size <= maxGram; size += 1) for (let i = 0; i + size <= text.length; i += 1) result.add(`g:${text.slice(i, i + size)}`);
  return result;
}

/** @param {{ maxDocs?: number, minGram?: number, maxGram?: number }} [options] */
export function createSearchIndex({ maxDocs = 4096, minGram = 2, maxGram = 3 } = {}) {
  if (!Number.isInteger(maxDocs) || maxDocs < 1 || !Number.isInteger(minGram) || minGram < 1 || !Number.isInteger(maxGram) || maxGram < minGram) throw new RangeError('Invalid search index options');
  /** @type {Map<SearchId, number>} */ const slots = new Map(); const ids = new Array(maxDocs); const docs = new Array(maxDocs); /** @type {number[]} */ const free = [];
  /** @type {Map<string, BitSet>} */ const postings = new Map(); let size = 0;
  const remove = (id) => { const slot = slots.get(id); if (slot === undefined) return false; for (const term of docs[slot].terms) postings.get(term)?.clear(slot); slots.delete(id); ids[slot] = undefined; docs[slot] = undefined; free.push(slot); size -= 1; return true; };
  const add = (id, textOrFields) => {
    if (slots.has(id)) throw new RangeError('Document id already exists');
    if (size >= maxDocs) throw new RangeError('Search index is full');
    let fields; if (typeof textOrFields === 'string') fields = [{ text: textOrFields, weight: 1 }]; else if (Array.isArray(textOrFields)) fields = textOrFields; else fields = Object.entries(textOrFields).map(([text, value]) => ({ text: value, weight: 1 }));
    let text = ''; /** @type {Set<string>} */ const docTerms = new Set();
    for (const field of fields) { if (!field || typeof field.text !== 'string' || (field.weight !== undefined && typeof field.weight !== 'number')) throw new TypeError('Invalid search field'); const normalized = normalize(field.text); text += `${normalized} `; for (const term of terms(normalized, minGram, maxGram)) docTerms.add(term); }
    const slot = free.length ? /** @type {number} */ (free.pop()) : slots.size + free.length;
    slots.set(id, slot); ids[slot] = id; docs[slot] = { text, terms: docTerms }; size += 1;
    for (const term of docTerms) { let posting = postings.get(term); if (!posting) { posting = new BitSet(maxDocs); postings.set(term, posting); } posting.set(slot); }
  };
  return {
    add,
    remove,
    update(id, textOrFields) { if (slots.has(id)) remove(id); add(id, textOrFields); },
    clear() { slots.clear(); size = 0; free.length = 0; for (let i = 0; i < maxDocs; i += 1) { ids[i] = undefined; docs[i] = undefined; free.push(maxDocs - i - 1); } postings.clear(); },
    get size() { return size; },
    search(query, { limit = 20, fuzzyFallback = true } = {}) {
      if (!Number.isInteger(limit) || limit < 0) throw new RangeError('Invalid search limit');
      const normalized = normalize(query); const queryTerms = [...terms(normalized, minGram, maxGram)].filter((term) => postings.has(term));
      /** @type {number[]} */ let candidates = [];
      if (queryTerms.length) { const first = /** @type {BitSet} */ (postings.get(queryTerms[0])); for (let slot = 0; slot < maxDocs; slot += 1) { if (!first.has(slot)) continue; let matched = true; for (let t = 1; t < queryTerms.length && matched; t += 1) { const words = first.words; const other = /** @type {BitSet} */ (postings.get(queryTerms[t])); if ((words[slot >>> 5] & other.words[slot >>> 5] & (1 << (slot & 31))) === 0) matched = false; } if (matched && docs[slot]) candidates.push(slot); } }
      if (candidates.length === 0 && fuzzyFallback) for (let slot = 0; slot < maxDocs; slot += 1) if (docs[slot]) candidates.push(slot);
      const results = candidates.map((slot) => { const doc = docs[slot]; let score = fuzzyScore(normalized, doc.text); for (const token of normalized.split(/\s+/u).filter(Boolean)) { if (doc.text.includes(token)) score += 100; else if (doc.text.includes(token.slice(0, 2))) score += 10; } return { id: /** @type {SearchId} */ (ids[slot]), score }; });
      results.sort((a, b) => b.score - a.score || (typeof a.id === typeof b.id ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : typeof a.id === 'number' ? -1 : 1)); return results.slice(0, limit);
    }
  };
}
