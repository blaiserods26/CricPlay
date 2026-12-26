/**
 * Seeded deterministic PRNG (Mulberry32) for reproducible matches, auctions, and tests.
 */

function hashSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (input >>> 0) || 1;
  }
  const str = String(input ?? 'cricplay-default-seed');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function createRng(seed, initialState = null) {
  let state = (typeof initialState === 'number' && Number.isFinite(initialState))
    ? (initialState >>> 0)
    : hashSeed(seed);

  function next() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function float(min = 0, max = 1) {
    return min + next() * (max - min);
  }

  function int(min, max) {
    return Math.floor(float(min, max + 1));
  }

  function chance(probability) {
    return next() < probability;
  }

  function pick(items) {
    if (!items || items.length === 0) return undefined;
    return items[Math.floor(next() * items.length)];
  }

  function weightedPick(entries) {
    const list = Array.isArray(entries) ? entries : Object.entries(entries);
    if (list.length === 0) return undefined;
    let total = 0;
    for (const [, w] of list) {
      if (w > 0) total += w;
    }
    if (total <= 0) return list[0][0];
    let r = next() * total;
    for (const [key, w] of list) {
      if (w <= 0) continue;
      r -= w;
      if (r <= 0) return key;
    }
    return list[list.length - 1][0];
  }

  return {
    seed: hashSeed(seed),
    getState: () => state >>> 0,
    next,
    float,
    int,
    chance,
    pick,
    weightedPick,
  };
}

module.exports = { createRng, hashSeed };
