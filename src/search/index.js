// @ts-check
import { BitSet } from '../collections/index.js';
import { fuzzyScore, stripDiacritics } from '../text/index.js';

/** @typedef {string | number} SearchId */
/** @typedef {string | Array<{ text: string, weight?: number }> | Record<string, string>} SearchText */

/** @param {string} value */
function normalize(value) { return stripDiacritics(value).toLowerCase(); }

/** @param {string} text @param {number} minGram @param {number} maxGram @returns {Set<string>} */
function terms(text, minGram, maxGram) {
  const result = new Set();
  const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (let w = 0; w < words.length; w += 1) {
    const word = words[w];
    result.add(`t:${word}`);
    for (let i = 1; i <= word.length; i += 1) result.add(`p:${word.slice(0, i)}`);
  }
  for (let size = minGram; size <= maxGram; size += 1) {
    for (let i = 0; i + size <= text.length; i += 1) result.add(`g:${text.slice(i, i + size)}`);
  }
  return result;
}

/** @param {{ maxDocs?: number, minGram?: number, maxGram?: number }} [options] */
export function createSearchIndex({ maxDocs = 4096, minGram = 2, maxGram = 3 } = {}) {
  if (!Number.isInteger(maxDocs) || maxDocs < 1 || !Number.isInteger(minGram) || minGram < 1 || !Number.isInteger(maxGram) || maxGram < minGram) {
    throw new RangeError('Invalid search index options');
  }
  const wordCount = (maxDocs + 31) >>> 5;
  const intersect = new Uint32Array(wordCount);
  /** @type {Map<SearchId, number>} */ const slots = new Map();
  const ids = new Array(maxDocs);
  const docs = new Array(maxDocs);
  /** @type {number[]} */ const free = [];
  /** @type {Map<string, BitSet>} */ const postings = new Map();
  let size = 0;
  let highWater = 0;

  /** @param {SearchId} id */
  const remove = (id) => {
    const slot = slots.get(id);
    if (slot === undefined) return false;
    const doc = docs[slot];
    for (const term of doc.terms) postings.get(term)?.clear(slot);
    slots.delete(id);
    ids[slot] = undefined;
    docs[slot] = undefined;
    free.push(slot);
    size -= 1;
    return true;
  };

  /** @param {SearchId} id @param {SearchText} textOrFields */
  const add = (id, textOrFields) => {
    if (slots.has(id)) throw new RangeError('Document id already exists');
    if (size >= maxDocs) throw new RangeError('Search index is full');
    let fields;
    if (typeof textOrFields === 'string') fields = [{ text: textOrFields, weight: 1 }];
    else if (Array.isArray(textOrFields)) fields = textOrFields;
    else fields = Object.entries(textOrFields).map(([, value]) => ({ text: value, weight: 1 }));
    let text = '';
    /** @type {Set<string>} */ const docTerms = new Set();
    for (let i = 0; i < fields.length; i += 1) {
      const field = fields[i];
      if (!field || typeof field.text !== 'string' || (field.weight !== undefined && typeof field.weight !== 'number')) {
        throw new TypeError('Invalid search field');
      }
      const normalized = normalize(field.text);
      text += `${normalized} `;
      for (const term of terms(normalized, minGram, maxGram)) docTerms.add(term);
    }
    const slot = free.length ? /** @type {number} */ (free.pop()) : highWater++;
    slots.set(id, slot);
    ids[slot] = id;
    docs[slot] = { text, terms: docTerms };
    size += 1;
    for (const term of docTerms) {
      let posting = postings.get(term);
      if (!posting) {
        posting = new BitSet(maxDocs);
        postings.set(term, posting);
      }
      posting.set(slot);
    }
  };

  return {
    add,
    remove,
    /** @param {SearchId} id @param {SearchText} textOrFields */
    update(id, textOrFields) {
      if (slots.has(id)) remove(id);
      add(id, textOrFields);
    },
    clear() {
      slots.clear();
      size = 0;
      highWater = 0;
      free.length = 0;
      ids.fill(undefined);
      docs.fill(undefined);
      postings.clear();
    },
    get size() { return size; },
    /** @param {string} query @param {{ limit?: number, fuzzyFallback?: boolean }} [options] */
    search(query, { limit = 20, fuzzyFallback = true } = {}) {
      if (!Number.isInteger(limit) || limit < 0) throw new RangeError('Invalid search limit');
      if (limit === 0 || size === 0) return [];
      const normalized = normalize(query);
      const tokens = normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      const queryPostings = [];
      let allMatched = tokens.length > 0;
      for (let i = 0; i < tokens.length; i += 1) {
        const posting = postings.get(`p:${tokens[i]}`);
        if (posting === undefined) {
          allMatched = false;
          break;
        }
        queryPostings.push(posting);
      }
      /** @type {number[]} */ const candidates = [];
      if (allMatched) {
        const activeWords = (highWater + 31) >>> 5;
        const firstWords = queryPostings[0].words;
        for (let w = 0; w < activeWords; w += 1) intersect[w] = firstWords[w];
        let hasAny = queryPostings.length === 1;
        for (let t = 1; t < queryPostings.length; t += 1) {
          const otherWords = queryPostings[t].words;
          let any = 0;
          for (let w = 0; w < activeWords; w += 1) {
            const v = intersect[w] & otherWords[w];
            intersect[w] = v;
            any |= v;
          }
          hasAny = any !== 0;
          if (!hasAny) break;
        }
        if (hasAny) {
          for (let w = 0; w < activeWords; w += 1) {
            let word = intersect[w];
            const base = w << 5;
            while (word !== 0) {
              const lsb = word & -word;
              const slot = base + (31 - Math.clz32(lsb));
              if (slot < highWater && docs[slot] !== undefined) candidates.push(slot);
              word ^= lsb;
            }
          }
        }
      }
      if (candidates.length === 0 && fuzzyFallback) {
        for (let slot = 0; slot < highWater; slot += 1) {
          if (docs[slot] !== undefined) candidates.push(slot);
        }
      }
      if (candidates.length === 0) return [];
      const tokenPrefixes = tokens.map((tok) => tok.slice(0, 2));
      const results = new Array(candidates.length);
      for (let i = 0; i < candidates.length; i += 1) {
        const slot = candidates[i];
        const docText = docs[slot].text;
        let score = fuzzyScore(normalized, docText);
        for (let k = 0; k < tokens.length; k += 1) {
          if (docText.includes(tokens[k])) score += 100;
          else if (docText.includes(tokenPrefixes[k])) score += 10;
        }
        results[i] = { id: /** @type {SearchId} */ (ids[slot]), score };
      }
      results.sort((a, b) =>
        b.score - a.score ||
        (typeof a.id === typeof b.id
          ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
          : (typeof a.id === 'number' ? -1 : 1))
      );
      return results.length > limit ? results.slice(0, limit) : results;
    },
  };
}
