/**
 * 10,000-match seeded T20 calibration benchmark.
 * Run via: node tests/calibrate.js [count]
 */
const { simulateMatch } = require('../engine/ballResolver');
const { evaluateMatchModifiers } = require('../engine/chemistry');

const XI_MI = [
  'Rohit Sharma', 'Ishan Kishan', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya',
  'Tim David', 'Romario Shepherd', 'Gerald Coetzee', 'Jasprit Bumrah', 'Akash Madhwal', 'Piyush Chawla',
];
const XI_CSK = [
  'Ruturaj Gaikwad', 'Rachin Ravindra', 'Ajinkya Rahane', 'Daryl Mitchell', 'Shivam Dube',
  'Ravindra Jadeja', 'MS Dhoni', 'Mitchell Santner', 'Shardul Thakur', 'Deepak Chahar', 'Matheesha Pathirana',
];
const VENUES = [
  'Wankhede Stadium, Mumbai',
  'M.A. Chidambaram Stadium, Chennai',
  'M. Chinnaswamy Stadium, Bengaluru',
  'Eden Gardens, Kolkata',
  'Narendra Modi Stadium, Ahmedabad',
  'BRSABV Ekana Stadium, Lucknow',
];

const count = parseInt(process.argv[2] || '10000', 10);
const t0 = Date.now();

let inn1Runs = 0;
let inn2Runs = 0;
let inn1Wkts = 0;
let inn2Wkts = 0;
let totalExtras = 0;
let totalFours = 0;
let totalSixes = 0;
let chaseWins = 0;
let ties = 0;
const inn1Dist = [];

for (let i = 0; i < count; i++) {
  const venue = VENUES[i % VENUES.length];
  const state = simulateMatch(
    {
      matchId: `cal_${i}`,
      seed: `calibration-${i}`,
      teamA: 'Mumbai Indians',
      teamB: 'Chennai Super Kings',
      battingFirst: i % 2 === 0 ? 'Mumbai Indians' : 'Chennai Super Kings',
      bowlingFirst: i % 2 === 0 ? 'Chennai Super Kings' : 'Mumbai Indians',
      battingFirstXI: i % 2 === 0 ? XI_MI : XI_CSK,
      bowlingFirstXI: i % 2 === 0 ? XI_CSK : XI_MI,
      ground: venue,
    },
    evaluateMatchModifiers
  );

  const i1 = state.innings[1];
  const i2 = state.innings[2];
  inn1Runs += i1.runs;
  inn2Runs += i2.runs;
  inn1Wkts += i1.wickets;
  inn2Wkts += i2.wickets;
  totalExtras += i1.extras.total + i2.extras.total;
  inn1Dist.push(i1.runs);

  if (state.isTie) ties++;
  else if (state.winner === i2.battingTeam) chaseWins++;

  for (const ev of state.events) {
    if (ev.runs.batter === 4) totalFours++;
    if (ev.runs.batter === 6) totalSixes++;
  }
}

inn1Dist.sort((a, b) => a - b);
const p10 = inn1Dist[Math.floor(count * 0.1)];
const p50 = inn1Dist[Math.floor(count * 0.5)];
const p90 = inn1Dist[Math.floor(count * 0.9)];
const elapsedMs = Date.now() - t0;

console.log(`=== CricPlay Calibration (${count} matches in ${elapsedMs}ms) ===`);
console.log(`Avg 1st Innings: ${(inn1Runs / count).toFixed(1)}/${(inn1Wkts / count).toFixed(1)} (P10=${p10}, P50=${p50}, P90=${p90})`);
console.log(`Avg 2nd Innings: ${(inn2Runs / count).toFixed(1)}/${(inn2Wkts / count).toFixed(1)}`);
console.log(`Avg Extras/Innings: ${(totalExtras / (count * 2)).toFixed(2)}`);
console.log(`Avg 4s/Match: ${(totalFours / count).toFixed(1)} | Avg 6s/Match: ${(totalSixes / count).toFixed(1)}`);
console.log(`Chase Win %: ${((chaseWins / count) * 100).toFixed(1)}% | Ties: ${((ties / count) * 100).toFixed(2)}%`);
