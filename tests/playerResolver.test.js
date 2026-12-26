const test = require('node:test');
const assert = require('node:assert/strict');
const { createRng } = require('../engine/rng');
const {
  resolvePlayer,
  createPlayerMatchState,
  resolveVenue,
  getCuratedPlayers,
  getVenues,
  getTraitsCatalog,
} = require('../engine/playerResolver');

test('Seeded PRNG produces identical sequences for same seed and distinct for different seeds', () => {
  const rngA = createRng('match-001');
  const rngB = createRng('match-001');
  const rngC = createRng('match-002');

  const seqA = Array.from({ length: 20 }, () => rngA.next());
  const seqB = Array.from({ length: 20 }, () => rngB.next());
  const seqC = Array.from({ length: 20 }, () => rngC.next());

  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);

  for (const val of seqA) {
    assert.ok(val >= 0 && val < 1, `Expected [0, 1), got ${val}`);
  }

  const pickRng = createRng(42);
  for (let i = 0; i < 50; i++) {
    const n = pickRng.int(1, 6);
    assert.ok(Number.isInteger(n) && n >= 1 && n <= 6);
  }
});

test('Curated player pool has >= 120 valid, immutable players across all auction sets', () => {
  const players = getCuratedPlayers();
  const traits = getTraitsCatalog();
  const validTraits = new Set([
    ...Object.keys(traits.battingTraits),
    ...Object.keys(traits.bowlingTraits),
  ]);
  const validRoles = new Set(['BAT', 'WK', 'AR', 'BOWL']);
  const validHands = new Set(['RHB', 'LHB']);
  const validBowlStyles = new Set([
    'NONE', 'FAST', 'FAST_MED', 'OFF_SPIN', 'LEG_SPIN', 'LEFT_ARM_ORTHODOX', 'LEFT_ARM_WRIST',
  ]);
  const expectedSets = [
    'MARQUEE', 'BATTERS', 'ALL_ROUNDERS', 'WICKETKEEPERS', 'PACERS', 'SPINNERS', 'BUDGET_STEALS',
  ];

  assert.ok(players.length >= 120, `Expected >= 120 players, got ${players.length}`);
  assert.ok(Object.isFrozen(players), 'Curated players array must be frozen');

  const ids = new Set();
  const seenSets = new Set();

  for (const p of players) {
    assert.ok(!ids.has(p.id), `Duplicate player id: ${p.id}`);
    ids.add(p.id);
    seenSets.add(p.set);

    assert.ok(validRoles.has(p.role), `Invalid role ${p.role} for ${p.name}`);
    assert.ok(validHands.has(p.hand), `Invalid hand ${p.hand} for ${p.name}`);
    assert.ok(validBowlStyles.has(p.bowlStyle), `Invalid bowlStyle ${p.bowlStyle} for ${p.name}`);
    assert.equal(typeof p.isWK, 'boolean');
    assert.equal(typeof p.overseas, 'boolean');
    assert.ok(p.basePriceCr >= 0.5, `Invalid basePriceCr for ${p.name}`);
    assert.ok(Object.isFrozen(p.stats.bat), 'Player stats must be deeply frozen');

    for (const k of ['pwr', 'con', 'plc', 'clt']) {
      const v = p.stats.bat[k];
      assert.ok(Number.isInteger(v) && v >= 0 && v <= 99, `Bad bat.${k}=${v} for ${p.name}`);
    }
    for (const k of ['wkt', 'ecn', 'dth', 'var']) {
      const v = p.stats.bowl[k];
      assert.ok(Number.isInteger(v) && v >= 0 && v <= 99, `Bad bowl.${k}=${v} for ${p.name}`);
    }
    assert.ok(Number.isInteger(p.stats.fld) && p.stats.fld >= 0 && p.stats.fld <= 99);

    assert.ok(p.traits.length >= 1 && p.traits.length <= 2, `Expected 1-2 traits for ${p.name}`);
    for (const t of p.traits) {
      assert.ok(validTraits.has(t), `Unknown trait ${t} on ${p.name}`);
    }
  }

  for (const s of expectedSets) {
    assert.ok(seenSets.has(s), `Missing auction set ${s}`);
  }
});

test('Venue profiles cover all 10 IPL grounds with distinct parameters and neutral fallback', () => {
  const venues = getVenues();
  assert.ok(venues.length >= 11);

  const chinnaswamy = resolveVenue('M. Chinnaswamy Stadium, Bengaluru');
  const chepauk = resolveVenue('M.A. Chidambaram Stadium, Chennai');
  const ekana = resolveVenue('BRSABV Ekana Stadium, Lucknow');
  const neutral = resolveVenue('Unknown Local Park');

  assert.equal(chinnaswamy.pitchType, 'flat');
  assert.ok(chinnaswamy.parScore > chepauk.parScore);
  assert.ok(chinnaswamy.boundaryFactor < ekana.boundaryFactor);
  assert.equal(chepauk.pitchType, 'slow');
  assert.equal(neutral.id, 'neutral');
});

test('Player resolver handles exact lookup, OCR fuzzy typos, and deterministic fallbacks', () => {
  const kohli = resolvePlayer('Virat Kohli', 0);
  assert.equal(kohli.resolution, 'curated');
  assert.equal(kohli.id, 'virat_kohli');
  assert.ok(kohli.traits.includes('SHEET_ANCHOR'));

  // OCR typo in default RR squad ("Jos Butter" -> "Jos Buttler")
  const buttler = resolvePlayer('Jos Butter', 1);
  assert.equal(buttler.resolution, 'fuzzy');
  assert.equal(buttler.name, 'Jos Buttler');
  assert.equal(buttler.isWK, true);

  // Another OCR typo ("Suryakurnar Yadav" -> "Suryakumar Yadav")
  const sky = resolvePlayer('Suryakurnar Yadav', 2);
  assert.equal(sky.resolution, 'fuzzy');
  assert.equal(sky.name, 'Suryakumar Yadav');

  // Unknown custom player -> deterministic archetype fallback
  const customA = resolvePlayer('Rohan Deshmukh', 8);
  const customB = resolvePlayer('Rohan Deshmukh', 8);
  assert.equal(customA.resolution, 'generated');
  assert.equal(customA.role, 'BOWL');
  assert.notEqual(customA.bowlStyle, 'NONE');
  assert.deepEqual(customA, customB);
});

test('Static player DNA is strictly separated from mutable per-match player state', () => {
  const bumrah = resolvePlayer('Jasprit Bumrah', 8);
  const matchState = createPlayerMatchState(bumrah);

  matchState.eyeIn = 12;
  matchState.bowling.wickets = 3;
  matchState.batting.runs = 14;

  const bumrahAgain = resolvePlayer('Jasprit Bumrah', 8);
  assert.equal(bumrahAgain.stats.bowl.wkt, bumrah.stats.bowl.wkt);
  assert.equal(bumrahAgain.eyeIn, undefined);
  assert.equal(matchState.playerId, 'jasprit_bumrah');
  assert.equal(matchState.bowling.wickets, 3);
});
