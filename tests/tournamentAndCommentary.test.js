const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createCommentaryEngine,
  generateBroadcastDeskSummary,
} = require('../engine/commentary');
const { calculateWinProbability, getBallDelayMs } = require('../engine/winProbability');
const {
  initPointsTable,
  recordLeagueMatch,
  getSortedStandings,
  simulateSuperOver,
  createPlayoffBracket,
  advancePlayoffBracket,
  computeTournamentLeaderboards,
} = require('../engine/tournament');
const { simulateMatch } = require('../engine/ballResolver');
const { getMatchSnapshot } = require('../engine/matchReducer');

const XI_MI = [
  'Rohit Sharma', 'Ishan Kishan', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya',
  'Tim David', 'Romario Shepherd', 'Gerald Coetzee', 'Jasprit Bumrah', 'Akash Madhwal', 'Piyush Chawla',
];
const XI_CSK = [
  'Ruturaj Gaikwad', 'Rachin Ravindra', 'Ajinkya Rahane', 'Daryl Mitchell', 'Shivam Dube',
  'Ravindra Jadeja', 'MS Dhoni', 'Mitchell Santner', 'Shardul Thakur', 'Deepak Chahar', 'Matheesha Pathirana',
];

test('Offline causal commentary composes contextual lines and avoids recent repeats via LRU cooldown', () => {
  const narrator = createCommentaryEngine({ cooldownSize: 5 });
  const ids = [];
  for (let i = 1; i <= 6; i++) {
    const out = narrator.narrateDelivery({
      sequence: i,
      batterName: 'Rohit Sharma',
      bowlerName: 'Deepak Chahar',
      runs: { batter: 4, extras: 0, total: 4 },
      delivery: { actualLength: 'slot_full' },
      batting: { shot: 'drive', zone: 'extra_cover' },
    });
    assert.ok(out.text.includes('Rohit Sharma'));
    ids.push(out.phraseId);
  }
  // All 6 four templates should be distinct before wrapping
  assert.equal(new Set(ids).size, 6);
});

test('Async Broadcast Desk uses stubbed AI provider when present and falls back silently on error or missing key', async () => {
  const state = simulateMatch({
    matchId: 'desk_1',
    seed: 'desk-seed',
    battingFirst: 'Mumbai Indians',
    bowlingFirst: 'Chennai Super Kings',
    battingFirstXI: XI_MI,
    bowlingFirstXI: XI_CSK,
    ground: 'Wankhede Stadium, Mumbai',
  });
  const snap = getMatchSnapshot(state);

  // 1. No API key -> silent offline fallback
  const noKey = await generateBroadcastDeskSummary({ stage: 'post_match', snapshot: snap });
  assert.equal(noKey.source, 'offline');
  assert.ok(noKey.text.includes(snap.resultText));

  // 2. Stubbed AI provider succeeds
  const stubbed = await generateBroadcastDeskSummary({
    stage: 'innings_break',
    snapshot: snap,
    aiProvider: async () => 'Clinical batting display at Wankhede!',
  });
  assert.equal(stubbed.source, 'ai');
  assert.equal(stubbed.text, 'Clinical batting display at Wankhede!');

  // 3. Throwing AI provider -> silent offline fallback
  const failed = await generateBroadcastDeskSummary({
    stage: 'post_match',
    snapshot: snap,
    aiProvider: async () => { throw new Error('Network down'); },
  });
  assert.equal(failed.source, 'offline');
  assert.ok(failed.text.length > 10);
});

test('Win probability calibrates to venue par and adaptive pacing scales by drama and host speed', () => {
  const chinnaswamyProb = calculateWinProbability({
    inningsNum: 1, runs: 170, wickets: 6, legalBalls: 120, venue: { parScore: 196 },
  });
  const ekanaProb = calculateWinProbability({
    inningsNum: 1, runs: 170, wickets: 6, legalBalls: 120, venue: { parScore: 162 },
  });
  assert.ok(ekanaProb.batting > chinnaswamyProb.batting, '170 at Ekana should have higher win prob than 170 at Chinnaswamy');

  assert.equal(getBallDelayMs({ runs: { batter: 1 }, wicket: null }, '1x'), 1600);
  assert.equal(getBallDelayMs({ runs: { batter: 6 }, wicket: null }, '1x'), 2600);
  assert.equal(getBallDelayMs({ runs: { batter: 0 }, wicket: { type: 'bowled' } }, '1x'), 3600);
  assert.equal(getBallDelayMs({ runs: { batter: 6 }, wicket: null }, '2x'), 988);
  assert.equal(getBallDelayMs({ runs: { batter: 6 }, wicket: null }, 'instant'), 0);
});

test('Super Over, 4-match IPL Playoff Bracket, and Tournament Leaderboards work end-to-end', () => {
  const so = simulateSuperOver({
    seed: 'so-test-1',
    teamA: 'Mumbai Indians',
    teamB: 'Chennai Super Kings',
    teamAXI: XI_MI,
    teamBXI: XI_CSK,
    ground: 'Wankhede Stadium, Mumbai',
  });
  assert.ok(so.winner === 'Mumbai Indians' || so.winner === 'Chennai Super Kings');
  assert.ok(so.rounds.length >= 1);

  const table = initPointsTable(['MI', 'CSK', 'RCB', 'KKR']);
  recordLeagueMatch(table, {
    winner: 'MI', loser: 'CSK',
    winInnings: { runs: 185, legalBalls: 120, isAllOut: false },
    loseInnings: { runs: 165, legalBalls: 120, isAllOut: false },
  });
  recordLeagueMatch(table, {
    winner: 'RCB', loser: 'KKR',
    winInnings: { runs: 190, legalBalls: 114, isAllOut: false },
    loseInnings: { runs: 188, legalBalls: 120, isAllOut: false },
  });
  const standings = getSortedStandings(table);
  const bracket = createPlayoffBracket(standings, 10);
  assert.equal(bracket.length, 4);
  assert.equal(bracket[0].stage, 'Q1');
  assert.equal(bracket[1].stage, 'ELIMINATOR');

  bracket[0].winner = bracket[0].teamA;
  bracket[0].loser = bracket[0].teamB;
  advancePlayoffBracket(bracket, bracket[0]);
  assert.equal(bracket[2].teamA, bracket[0].loser);
  assert.equal(bracket[3].teamA, bracket[0].winner);

  const matchSnap = getMatchSnapshot(simulateMatch({
    matchId: 'lb_1',
    seed: 'lb-seed',
    battingFirst: 'Mumbai Indians',
    bowlingFirst: 'Chennai Super Kings',
    battingFirstXI: XI_MI,
    bowlingFirstXI: XI_CSK,
  }));
  const boards = computeTournamentLeaderboards([matchSnap]);
  assert.ok(boards.orangeCap.length > 0);
  assert.ok(boards.purpleCap.length > 0);
  assert.ok(boards.mvpLeaderboard.length > 0);
});
