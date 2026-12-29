// @ts-check

/** @template T */
export class RingDeque {
  /** @param {{ initialCapacity?: number, maxCapacity?: number, overflow?: 'grow' | 'drop-oldest' | 'throw' }} [options] */
  constructor({ initialCapacity = 16, maxCapacity = 0, overflow = 'grow' } = {}) {
    if (!['grow', 'drop-oldest', 'throw'].includes(overflow)) throw new RangeError('Invalid overflow mode');
    if (maxCapacity < 0) throw new RangeError('maxCapacity must be non-negative');
    let capacity = 1; while (capacity < Math.max(1, initialCapacity)) capacity <<= 1;
    if (maxCapacity > 0 && capacity > maxCapacity) capacity = 2 ** Math.floor(Math.log2(maxCapacity));
    this.buffer = Array(capacity).fill(undefined); this.head = 0; this.tail = 0; this._size = 0; this.mask = capacity - 1; this.maxCapacity = maxCapacity; this.overflow = overflow;
  }
  get size() { return this._size; }
  get capacity() { return this.buffer.length; }
  get isEmpty() { return this._size === 0; }
  _grow() { const next = this.maxCapacity ? Math.min(this.capacity * 2, this.maxCapacity) : this.capacity * 2; if (next <= this.capacity) throw new RangeError('Deque reached maxCapacity'); const b = Array(next).fill(undefined); for (let i = 0; i < this._size; i++) b[i] = this.buffer[(this.head + i) & this.mask]; this.buffer = b; this.head = 0; this.tail = this._size; this.mask = next - 1; }
  _room() { if (this.maxCapacity && this._size >= this.maxCapacity) { if (this.overflow === 'throw') throw new RangeError('Deque is full'); if (this.overflow === 'drop-oldest') { this.shift(); return; } } if (this._size >= this.capacity) this._grow(); }
  push(value) { this._room(); this.buffer[this.tail] = value; this.tail = (this.tail + 1) & this.mask; this._size++; return this._size; }
  pushFront(value) { this._room(); this.head = (this.head - 1) & this.mask; this.buffer[this.head] = value; this._size++; return this._size; }
  shift() { if (!this._size) return undefined; const value = this.buffer[this.head]; this.buffer[this.head] = undefined; this.head = (this.head + 1) & this.mask; this._size--; return value; }
  pop() { if (!this._size) return undefined; this.tail = (this.tail - 1) & this.mask; const value = this.buffer[this.tail]; this.buffer[this.tail] = undefined; this._size--; return value; }
  peek() { return this._size ? this.buffer[this.head] : undefined; }
  peekBack() { return this._size ? this.buffer[(this.tail - 1) & this.mask] : undefined; }
  clear() { this.buffer.fill(undefined); this.head = this.tail = this._size = 0; }
  toArray() { const out = Array(this._size); for (let i = 0; i < this._size; i++) out[i] = this.buffer[(this.head + i) & this.mask]; return out; }
  *[Symbol.iterator]() { for (let i = 0; i < this._size; i++) yield this.buffer[(this.head + i) & this.mask]; }
}

export class LruTtlCache {
  /** @param {{ maxSize?: number, ttlMs?: number, now?: () => number }} [options] */
  constructor({ maxSize = 256, ttlMs = 0, now = () => Date.now() } = {}) { if (maxSize < 1) throw new RangeError('maxSize must be at least 1'); this.maxSize = maxSize; this.ttlMs = ttlMs; this.now = now; this.map = new Map(); this.hits = 0; this.misses = 0; this.evictions = 0; this.expirations = 0; }
  get size() { return this.map.size; }
  _expired(entry) { return entry.expiresAt !== 0 && entry.expiresAt <= this.now(); }
  get(key) { const entry = this.map.get(key); if (!entry) { this.misses++; return undefined; } if (this._expired(entry)) { this.map.delete(key); this.expirations++; this.misses++; return undefined; } this.map.delete(key); this.map.set(key, entry); this.hits++; return entry.value; }
  set(key, value, ttlMs) { const ttl = ttlMs ?? this.ttlMs; const entry = { value, expiresAt: ttl > 0 ? this.now() + ttl : 0 }; this.map.delete(key); this.map.set(key, entry); if (this.map.size > this.maxSize) { this.map.delete(this.map.keys().next().value); this.evictions++; } return this; }
  has(key) { const entry = this.map.get(key); if (!entry) return false; if (this._expired(entry)) { this.map.delete(key); this.expirations++; return false; } return true; }
  delete(key) { return this.map.delete(key); }
  clear() { this.map.clear(); }
  prune() { let count = 0; for (const [key, entry] of this.map) if (this._expired(entry)) { this.map.delete(key); count++; } this.expirations += count; return count; }
  stats() { return { hits: this.hits, misses: this.misses, evictions: this.evictions, expirations: this.expirations, size: this.map.size }; }
}
