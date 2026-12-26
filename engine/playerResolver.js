const fs = require('fs');
const path = require('path');
const { createRng, hashSeed } = require('./rng');

const DATA_DIR = path.join(__dirname, '..', 'data');

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const key of Object.keys(obj)) {
      deepFreeze(obj[key]);
    }
  }
  return obj;
}

function loadFrozenJson(filename) {
  const fullPath = path.join(DATA_DIR, filename);
  return deepFreeze(JSON.parse(fs.readFileSync(fullPath, 'utf8')));
}

const CURATED_PLAYERS = loadFrozenJson('players.json');
const VENUES = loadFrozenJson('venues.json');
const TRAITS = loadFrozenJson('traits.json');

function normalizeName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const EXACT_NAME_INDEX = new Map();
for (const player of CURATED_PLAYERS) {
  EXACT_NAME_INDEX.set(normalizeName(player.name), player);
  EXACT_NAME_INDEX.set(player.id, player);
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function clonePlayer(player) {
  return {
    id: player.id,
    name: player.name,
    role: player.role,
    hand: player.hand,
    bowlStyle: player.bowlStyle,
    isWK: player.isWK,
    overseas: player.overseas,
    set: player.set,
    basePriceCr: player.basePriceCr,
    stats: {
      bat: { ...player.stats.bat },
      bowl: { ...player.stats.bowl },
      fld: player.stats.fld,
    },
    traits: [...player.traits],
  };
}

function findFuzzyMatch(normalized) {
  if (!normalized || normalized.length < 3) return null;
  const maxDist = normalized.length >= 6 ? 2 : 1;

  let bestPlayer = null;
  let bestDist = Infinity;

  for (const player of CURATED_PLAYERS) {
    const candidate = normalizeName(player.name);
    if (Math.abs(candidate.length - normalized.length) > maxDist) continue;
    const dist = levenshtein(normalized, candidate);
    if (dist < bestDist && dist <= maxDist) {
      bestDist = dist;
      bestPlayer = player;
      if (dist === 1) break;
    }
  }

  return bestPlayer;
}

const FALLBACK_BAT_TRAITS = [
  'DESTROYER',
  'SHEET_ANCHOR',
  'POWERPLAY_ENFORCER',
  'DEATH_FINISHER',
  'SPIN_BASHER',
  'UNORTHODOX_360',
];

const FALLBACK_BOWL_TRAITS = [
  'NEW_BALL_SWING',
  'DEATH_SPECIALIST',
  'CHOKE_ARTIST',
  'EXPRESS_PACE',
  'PARTNERSHIP_BREAKER',
];

const PACE_STYLES = ['FAST', 'FAST_MED'];
const SPIN_STYLES = ['OFF_SPIN', 'LEG_SPIN', 'LEFT_ARM_ORTHODOX', 'LEFT_ARM_WRIST'];

function generateFallbackPlayer(rawName, lineupIndex = 0) {
  const cleanName = String(rawName || 'Unknown Player').trim() || 'Unknown Player';
  const normalized = normalizeName(cleanName);
  const rng = createRng(hashSeed(`fallback:${normalized}`));

  let role = 'BAT';
  if (lineupIndex >= 7) role = 'BOWL';
  else if (lineupIndex >= 5) role = 'AR';

  const hand = rng.chance(0.32) ? 'LHB' : 'RHB';
  const isSpin = rng.chance(0.42);
  let bowlStyle = 'NONE';
  if (role === 'BOWL' || role === 'AR') {
    bowlStyle = isSpin ? rng.pick(SPIN_STYLES) : rng.pick(PACE_STYLES);
  }

  let bat;
  let bowl;
  let traits;

  if (role === 'BAT') {
    bat = {
      pwr: rng.int(72, 88),
      con: rng.int(72, 86),
      plc: rng.int(70, 86),
      clt: rng.int(68, 84),
    };
    bowl = {
      wkt: rng.int(10, 22),
      ecn: rng.int(15, 28),
      dth: rng.int(10, 20),
      var: rng.int(10, 22),
    };
    traits = [rng.pick(FALLBACK_BAT_TRAITS)];
  } else if (role === 'AR') {
    bat = {
      pwr: rng.int(68, 84),
      con: rng.int(66, 80),
      plc: rng.int(66, 80),
      clt: rng.int(68, 82),
    };
    bowl = {
      wkt: rng.int(66, 80),
      ecn: rng.int(66, 80),
      dth: rng.int(62, 78),
      var: rng.int(64, 80),
    };
    traits = [rng.chance(0.5) ? rng.pick(FALLBACK_BAT_TRAITS) : rng.pick(FALLBACK_BOWL_TRAITS)];
  } else {
    bat = {
      pwr: rng.int(22, 46),
      con: rng.int(24, 46),
      plc: rng.int(22, 44),
      clt: rng.int(26, 48),
    };
    bowl = {
      wkt: rng.int(74, 88),
      ecn: rng.int(72, 86),
      dth: rng.int(68, 86),
      var: rng.int(70, 86),
    };
    const styleTraits = isSpin
      ? ['CHOKE_ARTIST', 'PARTNERSHIP_BREAKER']
      : ['NEW_BALL_SWING', 'DEATH_SPECIALIST', 'EXPRESS_PACE', 'PARTNERSHIP_BREAKER'];
    traits = [rng.pick(styleTraits)];
  }

  const slug = normalized.replace(/\s+/g, '_') || 'unknown_player';

  return {
    id: `custom_${slug}`,
    name: cleanName,
    role,
    hand,
    bowlStyle,
    isWK: false,
    overseas: false,
    set: 'BUDGET_STEALS',
    basePriceCr: 0.5,
    stats: {
      bat,
      bowl,
      fld: rng.int(68, 84),
    },
    traits,
    resolution: 'generated',
  };
}

/**
 * Resolves a player name (curated exact, OCR fuzzy match, or deterministic archetype fallback).
 * Always returns a fresh copy so static DNA is never mutated.
 */
function resolvePlayer(name, lineupIndex = 0) {
  const normalized = normalizeName(name);

  const exact = EXACT_NAME_INDEX.get(normalized);
  if (exact) {
    return { ...clonePlayer(exact), resolution: 'curated' };
  }

  const fuzzy = findFuzzyMatch(normalized);
  if (fuzzy) {
    return { ...clonePlayer(fuzzy), resolution: 'fuzzy', matchedFrom: String(name || '') };
  }

  return generateFallbackPlayer(name, lineupIndex);
}

/**
 * Creates a mutable per-match state object strictly separated from static Player DNA.
 */
function createPlayerMatchState(playerDna) {
  return {
    playerId: playerDna.id,
    name: playerDna.name,
    eyeIn: 0,
    confidence: 50,
    fatigue: 0,
    bowlerComposure: 50,
    recentDeliveries: [],
    batting: {
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      dismissed: false,
      dismissal: null,
    },
    bowling: {
      legalBalls: 0,
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
    },
  };
}

function resolveVenue(groundName) {
  const target = normalizeName(groundName);
  if (target) {
    for (const venue of VENUES) {
      if (venue.id === 'neutral') continue;
      const vName = normalizeName(venue.name);
      const vShort = normalizeName(venue.shortName);
      const vTeam = normalizeName(venue.homeTeam);
      if (
        target === vName ||
        target === vShort ||
        target === venue.id ||
        vName.includes(target) ||
        target.includes(vShort) ||
        (vTeam && target.includes(vTeam))
      ) {
        return { ...venue };
      }
    }
  }
  const neutral = VENUES.find(v => v.id === 'neutral') || VENUES[0];
  return { ...neutral };
}

function getCuratedPlayers() {
  return CURATED_PLAYERS;
}

function getVenues() {
  return VENUES;
}

function getTraitsCatalog() {
  return TRAITS;
}

module.exports = {
  resolvePlayer,
  createPlayerMatchState,
  resolveVenue,
  getCuratedPlayers,
  getVenues,
  getTraitsCatalog,
  normalizeName,
};
