const test = require('node:test');
const assert = require('node:assert/strict');
const { createRng } = require('../engine/rng');
const { createMatchState } = require('../engine/matchReducer');
const { simulateMatch, simulateNextBall, WAGON_ZONES } = require('../engine/ballResolver');

const XI_MI = [
  'Rohit Sharma', 'Ishan Kishan', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya',
  'Tim David', 'Romario Shepherd', 'Gerald Coetzee', 'Jasprit Bumrah', 'Akash Madhwal', 'Piyush Chawla',
];

const XI_CSK = [
  'Ruturaj Gaikwad', 'Rachin Ravindra', 'Ajinkya Rahane', 'Daryl Mitchell', 'Shivam Dube',
  'Ravindra Jadeja', 'MS Dhoni', 'Mitchell Santner', 'Shardul Thakur', 'Deepak Chahar', 'Matheesha Pathirana',
];

test('4-stage causal resolver emits structured delivery, batting, zone, elevation, and fielding data', () => {
  const state = simulateMatch({
    matchId: 'causal_1',
    seed: 'causal-seed-1',
    teamA: 'Mumbai Indians',
    teamB: 'Chennai Super Kings',
    battingFirst: 'Mumbai Indians',
    bowlingFirst: 'Chennai Super Kings',
    battingFirstXI: XI_MI,
    bowlingFirstXI: XI_CSK,
    ground: 'Wankhede Stadium, Mumbai',
  });

  assert.equal(state.status, 'completed');
  assert.ok(state.events.length > 100);

  const sample = state.events[0];
  assert.ok(sample.delivery.type);
  assert.ok(['perfect', 'good', 'missed'].includes(sample.delivery.executionQuality));
  assert.ok(sample.batting.intent);
  assert.ok(sample.batting.shot);
  assert.ok(['middled', 'timed', 'mistimed', 'edged', 'beaten'].includes(sample.batting.contact));
  assert.ok(WAGON_ZONES.includes(sample.batting.zone));
  assert.ok(['ground', 'lofted', 'skyed'].includes(sample.batting.elevation));
  assert.ok(sample.fielding.preset);
});

test('Same seed replays the exact same sequence of delivery events', () => {
  const cfg = {
    matchId: 'replay_test',
    seed: 'exact-replay-42',
    teamA: 'Mumbai Indians',
    teamB: 'Chennai Super Kings',
    battingFirst: 'Mumbai Indians',
    bowlingFirst: 'Chennai Super Kings',
    battingFirstXI: XI_MI,
    bowlingFirstXI: XI_CSK,
    ground: 'M. Chinnaswamy Stadium, Bengaluru',
  };

  const matchA = simulateMatch(cfg);
  const matchB = simulateMatch(cfg);

  assert.equal(matchA.events.length, matchB.events.length);
  assert.deepEqual(matchA.events, matchB.events);
  assert.equal(matchA.resultText, matchB.resultText);
});

test('Outcomes across seeded matches include 0, 1, 2, 3, 4, 6, extras (WD/NB/B/LB), and missed-execution consequences', () => {
  const seenRuns = new Set();
  const seenExtras = new Set();
  const seenDismissals = new Set();
  let sawMissedFullTossOrShort = false;

  for (let i = 0; i < 8; i++) {
    const state = simulateMatch({
      matchId: `variety_${i}`,
      seed: `variety-seed-${i}`,
      teamA: 'Mumbai Indians',
      teamB: 'Chennai Super Kings',
      battingFirst: 'Mumbai Indians',
      bowlingFirst: 'Chennai Super Kings',
      battingFirstXI: XI_MI,
      bowlingFirstXI: XI_CSK,
      ground: 'Eden Gardens, Kolkata',
    });

    for (const ev of state.events) {
      if (!ev.extraType && !ev.wicket) seenRuns.add(ev.runs.batter);
      if (ev.extraType) seenExtras.add(ev.extraType);
      if (ev.wicket) seenDismissals.add(ev.wicket.type);
      if (
        ev.delivery.executionQuality === 'missed' &&
        (ev.delivery.actualLength === 'full_toss' ||
          ev.delivery.actualLength === 'slot_full' ||
          ev.delivery.actualLength === 'short_hittable')
      ) {
        sawMissedFullTossOrShort = true;
      }
    }
  }

  for (const r of [0, 1, 2, 3, 4, 6]) {
    assert.ok(seenRuns.has(r), `Expected to observe ${r} runs across seeded matches`);
  }
  for (const ex of ['WD', 'NB', 'B', 'LB']) {
    assert.ok(seenExtras.has(ex), `Expected to observe extra ${ex} across seeded matches`);
  }
  assert.ok(seenDismissals.size >= 3, `Expected diverse dismissals, got ${[...seenDismissals]}`);
  assert.equal(sawMissedFullTossOrShort, true);
});

test('Duel memory tracks recent lengths, eye-in, consecutive dots, and bowler composure', () => {
  const state = createMatchState({
    matchId: 'duel_test',
    seed: 'duel-seed',
    teamA: 'Mumbai Indians',
    teamB: 'Chennai Super Kings',
    battingFirst: 'Mumbai Indians',
    bowlingFirst: 'Chennai Super Kings',
    battingFirstXI: XI_MI,
    bowlingFirstXI: XI_CSK,
    ground: 'Wankhede Stadium, Mumbai',
  });
  const rng = createRng('duel-seed');

  for (let i = 0; i < 12; i++) {
    simulateNextBall(state, rng);
  }

  assert.ok(state.duel);
  assert.ok(state.duel.lastLengths.length > 0 && state.duel.lastLengths.length <= 4);
  const bowlerIds = Object.keys(state.duel.bowlerComposure);
  assert.ok(bowlerIds.length >= 2);
  const totalEyeIn = Object.values(state.playerStates).reduce((sum, ps) => sum + ps.eyeIn, 0);
  assert.ok(totalEyeIn >= 10, `Expected batter eyeIn to accumulate, got ${totalEyeIn}`);
});

test('Second-innings dew increases wides and scoring rate compared to dry conditions', () => {
  let dewRuns = 0;
  let dewWides = 0;
  let dryRuns = 0;
  let dryWides = 0;
  const N = 30;

  for (let i = 0; i < N; i++) {
    const baseCfg = {
      matchId: `dew_${i}`,
      seed: `dew-seed-${i}`,
      teamA: 'Mumbai Indians',
      teamB: 'Chennai Super Kings',
      battingFirst: 'Mumbai Indians',
      bowlingFirst: 'Chennai Super Kings',
      battingFirstXI: XI_MI,
      bowlingFirstXI: XI_CSK,
      ground: 'M.A. Chidambaram Stadium, Chennai',
    };

    const sDew = createMatchState(baseCfg);
    sDew.duel = { dewInSecondInnings: true, lastLengths: [], consecutiveDots: 0, lastStrikerId: null, bowlerComposure: {} };
    sDew.inningsNum = 1;
    // Simulate 2nd innings directly with target 300 so both play full 20 overs
    sDew.innings[1].isComplete = true;
    sDew.innings[1].runs = 299;
    const rngDew = createRng(`dew-inn2-${i}`);
    const { startSecondInnings } = require('../engine/matchReducer');
    startSecondInnings(sDew);
    while (!sDew.innings[2].isComplete) simulateNextBall(sDew, rngDew);
    dewRuns += sDew.innings[2].runs;
    dewWides += sDew.innings[2].extras.wides;

    const sDry = createMatchState(baseCfg);
    sDry.duel = { dewInSecondInnings: false, lastLengths: [], consecutiveDots: 0, lastStrikerId: null, bowlerComposure: {} };
    sDry.innings[1].isComplete = true;
    sDry.innings[1].runs = 299;
    const rngDry = createRng(`dew-inn2-${i}`);
    startSecondInnings(sDry);
    while (!sDry.innings[2].isComplete) simulateNextBall(sDry, rngDry);
    dryRuns += sDry.innings[2].runs;
    dryWides += sDry.innings[2].extras.wides;
  }

  assert.ok(dewWides > dryWides, `Expected dew wides (${dewWides}) > dry wides (${dryWides})`);
  assert.ok(dewRuns > dryRuns, `Expected dew runs (${dewRuns}) > dry runs (${dryRuns})`);
});
