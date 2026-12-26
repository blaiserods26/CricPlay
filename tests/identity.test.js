const test = require('node:test');
const assert = require('node:assert/strict');
const { createRng } = require('../engine/rng');
const { resolvePlayer } = require('../engine/playerResolver');
const { createMatchState } = require('../engine/matchReducer');
const { simulateNextBall } = require('../engine/ballResolver');
const { evaluateMatchModifiers, getSynergyPreviewsForCandidate } = require('../engine/chemistry');

const BOWLING_XI = [
  'Ruturaj Gaikwad', 'Rachin Ravindra', 'Ajinkya Rahane', 'Daryl Mitchell', 'Shivam Dube',
  'Ravindra Jadeja', 'MS Dhoni', 'Mitchell Santner', 'Shardul Thakur', 'Deepak Chahar', 'Matheesha Pathirana',
];

function runBatterTrial(batterName, bowlerName, { overNum = 1, balls = 120, seedPrefix = 'trial' } = {}) {
  const xi = [
    batterName, 'Virat Kohli', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya',
    'Ravindra Jadeja', 'MS Dhoni', 'Mitchell Santner', 'Shardul Thakur', 'Deepak Chahar', 'Jasprit Bumrah',
  ];
  const bowlXI = [
    bowlerName, ...BOWLING_XI.filter(n => n !== bowlerName).slice(0, 10),
  ];

  let totalRuns = 0;
  let sixes = 0;
  let wickets = 0;
  let faced = 0;

  for (let i = 0; i < 40; i++) {
    const state = createMatchState({
      matchId: `${seedPrefix}_${i}`,
      seed: `${seedPrefix}-${i}`,
      battingFirst: 'Team A',
      bowlingFirst: 'Team B',
      battingFirstXI: xi,
      bowlingFirstXI: bowlXI,
      ground: 'Neutral Venue',
    });
    const inn = state.innings[1];
    inn.legalBalls = (overNum - 1) * 6;
    const bowlerDna = resolvePlayer(bowlerName, 8);
    inn.currentBowlerId = bowlerDna.id;
    const rng = createRng(`${seedPrefix}-${i}`);

    for (let b = 0; b < 6; b++) {
      if (inn.isComplete) break;
      // Keep target batter on strike and same bowler for controlled comparison
      inn.strikerId = state.squads['Team A'][0].id;
      inn.currentBowlerId = bowlerDna.id;
      const ev = simulateNextBall(state, rng, {}, evaluateMatchModifiers);
      if (!ev) break;
      faced++;
      totalRuns += ev.runs.batter;
      if (ev.runs.batter === 6) sixes++;
      if (ev.wicket) {
        wickets++;
        break;
      }
    }
  }
  return { totalRuns, sixes, wickets, faced, sr: (totalRuns / Math.max(1, faced)) * 100 };
}

test('Destroyer (Chris Gayle) hits significantly more sixes and higher wicket risk than Sheet Anchor (Virat Kohli)', () => {
  const gayle = runBatterTrial('Chris Gayle', 'Deepak Chahar', { overNum: 4, seedPrefix: 'gayle-vs-chahar' });
  const kohli = runBatterTrial('Virat Kohli', 'Deepak Chahar', { overNum: 4, seedPrefix: 'kohli-vs-chahar' });

  assert.ok(gayle.sixes > kohli.sixes, `Expected Gayle sixes (${gayle.sixes}) > Kohli sixes (${kohli.sixes})`);
  assert.ok(gayle.wickets >= kohli.wickets, `Expected Gayle wickets (${gayle.wickets}) >= Kohli wickets (${kohli.wickets})`);
});

test('Death Specialist (Jasprit Bumrah) counters Destroyer in death overs compared to regular pacer', () => {
  const vsBumrah = runBatterTrial('Chris Gayle', 'Jasprit Bumrah', { overNum: 18, seedPrefix: 'gayle-bumrah-death' });
  const vsDeshpande = runBatterTrial('Chris Gayle', 'Tushar Deshpande', { overNum: 18, seedPrefix: 'gayle-desh-death' });

  assert.ok(vsBumrah.totalRuns < vsDeshpande.totalRuns, `Expected Bumrah (${vsBumrah.totalRuns}) < Deshpande (${vsDeshpande.totalRuns})`);
});

test('Death Finisher (Rinku Singh) performs stronger in overs 16-20 than in Powerplay', () => {
  const death = runBatterTrial('Rinku Singh', 'Tushar Deshpande', { overNum: 18, seedPrefix: 'rinku-death' });
  const pp = runBatterTrial('Rinku Singh', 'Tushar Deshpande', { overNum: 2, seedPrefix: 'rinku-pp' });

  assert.ok(death.sr > pp.sr, `Expected Rinku death SR (${death.sr.toFixed(1)}) > PP SR (${pp.sr.toFixed(1)})`);
});

test('Synergy evaluator activates Fire & Ice, Blitzkrieg, Collapse Penalty, and Auction Previews accurately', () => {
  const kohli = resolvePlayer('Virat Kohli', 0);
  const gayle = resolvePlayer('Chris Gayle', 1);
  const russell = resolvePlayer('Andre Russell', 2);
  const rohit = resolvePlayer('Rohit Sharma', 3);
  const salt = resolvePlayer('Phil Salt', 4);
  const bumrah = resolvePlayer('Jasprit Bumrah', 8);

  const fireAndIce = evaluateMatchModifiers({
    state: { squads: { A: [kohli, gayle], B: [bumrah] } },
    inn: { battingTeam: 'A', bowlingTeam: 'B', legalBalls: 24, fallOfWickets: [], overs: [] },
    striker: gayle,
    nonStriker: kohli,
    bowler: bumrah,
    phase: 'powerplay',
    dewActive: false,
    rrr: null,
    eyeIn: 10,
  });
  assert.ok(fireAndIce.activeSynergies.some(s => s.id === 'FIRE_AND_ICE'));
  assert.ok(fireAndIce.activeSynergies.some(s => s.id === 'LEFT_RIGHT_DISRUPTION'));

  const collapse = evaluateMatchModifiers({
    state: { squads: { A: [gayle, russell, rohit, salt], B: [bumrah] } },
    inn: {
      battingTeam: 'A',
      bowlingTeam: 'B',
      legalBalls: 18,
      fallOfWickets: [{ legalBalls: 6 }, { legalBalls: 14 }],
      overs: [],
    },
    striker: russell,
    nonStriker: salt,
    bowler: bumrah,
    phase: 'powerplay',
    dewActive: false,
    rrr: null,
    eyeIn: 2,
  });
  assert.ok(collapse.activeSynergies.some(s => s.id === 'COLLAPSE_PENALTY'));

  const previews = getSynergyPreviewsForCandidate([kohli], gayle);
  assert.ok(previews.some(p => p.includes('Fire & Ice')));
});
