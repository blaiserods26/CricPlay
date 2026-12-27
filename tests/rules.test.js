const test = require('node:test');
const assert = require('node:assert/strict');
const {
  formatOvers,
  calculateInningsOversForNRR,
  calculateNRR,
  getEligibleBowlers,
} = require('../engine/rules');
const {
  createMatchState,
  setCurrentBowler,
  applyDelivery,
  selectIncomingBatter,
  startSecondInnings,
  finalizeMatch,
  getScorecard,
  getMatchSnapshot,
} = require('../engine/matchReducer');

const XI_A = [
  'Rohit Sharma', 'Ishan Kishan', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya',
  'Tim David', 'Romario Shepherd', 'Gerald Coetzee', 'Jasprit Bumrah', 'Akash Madhwal', 'Piyush Chawla',
];

const XI_B = [
  'Ruturaj Gaikwad', 'Rachin Ravindra', 'Ajinkya Rahane', 'Daryl Mitchell', 'Shivam Dube',
  'Ravindra Jadeja', 'MS Dhoni', 'Mitchell Santner', 'Shardul Thakur', 'Deepak Chahar', 'Matheesha Pathirana',
];

function makeMatch(overrides = {}) {
  return createMatchState({
    matchId: 'test_match_1',
    seed: 'seed-1',
    teamA: 'Mumbai Indians',
    teamB: 'Chennai Super Kings',
    battingFirst: 'Mumbai Indians',
    bowlingFirst: 'Chennai Super Kings',
    battingFirstXI: XI_A,
    bowlingFirstXI: XI_B,
    ground: 'Wankhede Stadium, Mumbai',
    ...overrides,
  });
}

test('Overs formatting and NRR math handle partial overs and all-outs accurately', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(1), '0.1');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(110), '18.2');

  // All out in 15.0 overs -> counted as 20.0 overs for NRR
  assert.equal(calculateInningsOversForNRR({ legalBalls: 90, isAllOut: true }), 20);
  // Chase finished in 18.2 overs (not all out) -> counted as 110/6 overs
  assert.equal(calculateInningsOversForNRR({ legalBalls: 110, isAllOut: false }), 110 / 6);

  const nrr = calculateNRR({
    forRuns: 180,
    forOversDecimal: 20,
    againstRuns: 160,
    againstOversDecimal: 20,
  });
  assert.equal(nrr, 1.0);
});

test('Extras, free-hit transitions, and bowler-conceded runs follow T20 rules', () => {
  const state = makeMatch();
  const inn = state.innings[1];
  const bowlerId = 'deepak_chahar';
  setCurrentBowler(state, bowlerId);

  // 1. Wide: +1 run, 0 legal balls, bowler concedes 1, batter balls = 0
  const ev1 = applyDelivery(state, { bowlerId, extraType: 'WD' });
  assert.equal(ev1.sequence, 1);
  assert.equal(ev1.isLegal, false);
  assert.equal(inn.runs, 1);
  assert.equal(inn.legalBalls, 0);
  assert.equal(inn.batters[inn.strikerId].balls, 0);
  assert.equal(inn.bowlers[bowlerId].runsConceded, 1);
  assert.equal(inn.bowlers[bowlerId].wides, 1);

  // 2. No-ball + 4 batter runs: +5 total, 0 legal balls, activates free hit
  const ev2 = applyDelivery(state, { bowlerId, extraType: 'NB', batterRuns: 4 });
  assert.equal(ev2.sequence, 2);
  assert.equal(ev2.isLegal, false);
  assert.equal(ev2.nextFreeHit, true);
  assert.equal(inn.runs, 6);
  assert.equal(inn.legalBalls, 0);
  assert.equal(inn.bowlers[bowlerId].runsConceded, 6);

  // 3. Free hit ball: bowled dismissal MUST be disallowed!
  const ev3 = applyDelivery(state, {
    bowlerId,
    batterRuns: 0,
    wicket: { type: 'bowled' },
  });
  assert.equal(ev3.wasFreeHit, true);
  assert.equal(ev3.wicket, null, 'Bowled dismissal must be blocked on a free hit');
  assert.equal(inn.wickets, 0);
  assert.equal(inn.legalBalls, 1);
  assert.equal(inn.isFreeHit, false);

  // 4. Leg-bye (2 runs): increments legal balls, does NOT charge bowler or credit batter runs
  const bowlerRunsBefore = inn.bowlers[bowlerId].runsConceded;
  const batterRunsBefore = inn.batters[inn.strikerId].runs;
  const ev4 = applyDelivery(state, { bowlerId, extraType: 'LB', extraRuns: 2 });
  assert.equal(ev4.isLegal, true);
  assert.equal(inn.legalBalls, 2);
  assert.equal(inn.runs, 8);
  assert.equal(inn.extras.legByes, 2);
  assert.equal(inn.bowlers[bowlerId].runsConceded, bowlerRunsBefore);
  assert.equal(inn.batters[inn.strikerId].runs, batterRunsBefore);

  // 5. No-ball then Run Out on Free Hit: run out IS allowed on a free hit!
  applyDelivery(state, { bowlerId, extraType: 'NB', batterRuns: 0 });
  const ev6 = applyDelivery(state, {
    bowlerId,
    batterRuns: 0,
    wicket: { type: 'run out', fielderName: 'Ravindra Jadeja' },
  });
  assert.equal(ev6.wasFreeHit, true);
  assert.ok(ev6.wicket, 'Run out must be allowed on a free hit');
  assert.equal(inn.wickets, 1);
  assert.equal(inn.bowlers[bowlerId].wickets, 0, 'Run out does not credit bowler with a wicket');
});

test('Multiple wickets in the same over are all preserved and scorecard reconciles', () => {
  const state = makeMatch();
  const bowlerId = 'matheesha_pathirana';
  setCurrentBowler(state, bowlerId);

  applyDelivery(state, { bowlerId, batterRuns: 0, wicket: { type: 'bowled' } });
  applyDelivery(state, { bowlerId, batterRuns: 0, wicket: { type: 'caught', fielderName: 'MS Dhoni' } });
  applyDelivery(state, { bowlerId, batterRuns: 0, wicket: { type: 'lbw' } });
  applyDelivery(state, { bowlerId, batterRuns: 1 });
  applyDelivery(state, { bowlerId, batterRuns: 2 });
  applyDelivery(state, { bowlerId, batterRuns: 0 });

  const inn = state.innings[1];
  assert.equal(inn.overs.length, 1);
  assert.equal(inn.overs[0].wickets.length, 3, 'All 3 wickets in the over must be preserved');
  assert.equal(inn.fallOfWickets.length, 3);
  assert.equal(inn.bowlers[bowlerId].wickets, 3);

  const sc = getScorecard(state, 1);
  const sumBatterRuns = sc.batting.reduce((acc, b) => acc + b.runs, 0);
  assert.equal(sumBatterRuns + sc.extras.total, sc.runs, 'Scorecard runs + extras must equal team total');
});

test('Bowler eligibility derives from player DNA profiles and enforces max overs & no consecutive overs', () => {
  const state = makeMatch();
  const bowlingXI = state.squads['Chennai Super Kings'];

  // MS Dhoni is WK with bowlStyle NONE -> should NOT be in eligible bowlers
  const initialEligible = getEligibleBowlers(bowlingXI, {}, null, 4);
  assert.ok(!initialEligible.some(p => p.id === 'ms_dhoni'));
  assert.ok(initialEligible.some(p => p.id === 'ravindra_jadeja'));
  assert.ok(initialEligible.some(p => p.id === 'matheesha_pathirana'));

  // Cannot bowl consecutive overs
  const afterChahar = getEligibleBowlers(bowlingXI, { deepak_chahar: 6 }, 'deepak_chahar', 4);
  assert.ok(!afterChahar.some(p => p.id === 'deepak_chahar'));

  // Cannot exceed 4 overs (24 legal balls)
  const afterMax = getEligibleBowlers(bowlingXI, { deepak_chahar: 24 }, 'ravindra_jadeja', 4);
  assert.ok(!afterMax.some(p => p.id === 'deepak_chahar'));
});

test('Full 2-innings short match finalizes cleanly with partial chase overs and deterministic MVP', () => {
  const state = makeMatch({ maxOvers: 1, maxWickets: 10 });
  // Innings 1: 1 over, 10 runs
  setCurrentBowler(state, 'deepak_chahar');
  for (let i = 0; i < 6; i++) {
    applyDelivery(state, { bowlerId: 'deepak_chahar', batterRuns: i === 0 ? 4 : i === 1 ? 6 : 0 });
  }
  assert.equal(state.innings[1].isComplete, true);
  assert.equal(state.innings[1].runs, 10);

  // Innings 2: chase 11 in 2 balls (0.2 overs)
  startSecondInnings(state);
  setCurrentBowler(state, 'jasprit_bumrah');
  applyDelivery(state, { bowlerId: 'jasprit_bumrah', batterRuns: 6 });
  applyDelivery(state, { bowlerId: 'jasprit_bumrah', batterRuns: 6 });

  assert.equal(state.innings[2].isComplete, true);
  assert.equal(state.innings[2].legalBalls, 2);
  assert.equal(formatOvers(state.innings[2].legalBalls), '0.2');

  const result = finalizeMatch(state);
  assert.equal(result.winner, 'Chennai Super Kings');
  assert.equal(result.resultText, 'Chennai Super Kings won by 10 wickets');
  assert.ok(result.playerOfTheMatch);
  assert.equal(result.playerOfTheMatch.playerId, 'ruturaj_gaikwad');

  const snap = getMatchSnapshot(state);
  assert.equal(snap.sequence, 8);
  assert.equal(snap.scorecard2.overs, '0.2');
});

test('Impact Sub added to squad before 2nd innings is registered cleanly for batting and bowling', () => {
  const { createRng } = require('../engine/rng');
  const { resolvePlayer } = require('../engine/playerResolver');
  const { simulateNextBall } = require('../engine/ballResolver');

  const state = makeMatch({ maxOvers: 1, maxWickets: 10 });
  const rng = createRng('impact-sub-test');
  while (!state.innings[1].isComplete) simulateNextBall(state, rng);

  // Swap in a brand new Impact Sub bowler (Rashid Khan) who was not in 1st innings XI
  state.squads['Mumbai Indians'][10] = resolvePlayer('Rashid Khan', 10);
  startSecondInnings(state);

  assert.ok(state.playerDna['rashid_khan'], 'Impact Sub must be registered in playerDna');
  assert.ok(state.playerStates['rashid_khan'], 'Impact Sub must be registered in playerStates');

  // Force Impact Sub to bowl in 2nd innings and ensure zero crash
  while (!state.innings[2].isComplete) {
    simulateNextBall(state, rng, { queuedBowlerId: 'rashid_khan' });
  }
  assert.equal(state.innings[2].isComplete, true);
});

test('Official IPL Impact Sub rule blocks overseas sub when starting XI has 4 overseas players', () => {
  const { resolvePlayer } = require('../engine/playerResolver');
  const { canActivateImpactSub } = require('../engine/rules');

  const xiWith4OS = [
    'Rohit Sharma', 'Quinton de Kock', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya',
    'Will Jacks', 'Mitchell Santner', 'Naman Dhir', 'Jasprit Bumrah', 'Trent Boult', 'Deepak Chahar',
  ].map((n, i) => resolvePlayer(n, i));

  const overseasSub = resolvePlayer('Sherfane Rutherford', 0);
  const indianSub = resolvePlayer('Robin Minz', 0);

  const blocked = canActivateImpactSub({ startingXI: xiWith4OS, subInDna: overseasSub });
  assert.equal(blocked.allowed, false);

  const allowedIndian = canActivateImpactSub({ startingXI: xiWith4OS, subInDna: indianSub });
  assert.equal(allowedIndian.allowed, true);

  // Starting XI with only 3 overseas -> overseas Impact Sub IS allowed!
  const xiWith3OS = xiWith4OS.map((p, idx) => idx === 1 ? resolvePlayer('Robin Minz', 1) : p);
  const allowedOS = canActivateImpactSub({ startingXI: xiWith3OS, subInDna: overseasSub });
  assert.equal(allowedOS.allowed, true);
});

test('Part-time pure batsmen are excluded from primary eligible bowlers and selectIncomingBatter swaps incoming 0-ball batter', () => {
  const state = makeMatch();
  const miXI = state.squads['Mumbai Indians'];

  // Tilak Varma & Tim David are pure BATters (low bowling stats) -> must NOT appear in primary eligible bowlers
  const miEligible = getEligibleBowlers(miXI, {}, null, 4);
  assert.ok(!miEligible.some(p => p.id === 'tilak_varma'), 'Pure batter Tilak Varma must not be offered as primary bowler');
  assert.ok(!miEligible.some(p => p.id === 'tim_david'), 'Pure batter Tim David must not be offered as primary bowler');
  assert.ok(miEligible.some(p => p.id === 'jasprit_bumrah'));
  assert.ok(miEligible.some(p => p.id === 'hardik_pandya'));

  // Wicket falls -> default #3 (Suryakumar Yadav) comes in at 0 balls; swap to Hardik Pandya
  setCurrentBowler(state, 'deepak_chahar');
  applyDelivery(state, { bowlerId: 'deepak_chahar', batterRuns: 0, wicket: { type: 'bowled' } });
  const inn = state.innings[1];
  assert.equal(inn.strikerId, 'suryakumar_yadav');

  const swapRes = selectIncomingBatter(state, 'hardik_pandya');
  assert.equal(swapRes.ok, true);
  assert.equal(inn.strikerId, 'hardik_pandya');
  assert.equal(inn.batters['hardik_pandya'].balls, 0);
  // Suryakumar Yadav should still be available to bat later
  assert.equal(Boolean(inn.batters['suryakumar_yadav'].out), false);
  assert.ok(inn.battingOrder.includes('suryakumar_yadav'));
});
