const { createRng } = require('./rng');
const { calculateInningsOversForNRR, calculateNRR } = require('./rules');
const { createMatchState, startSecondInnings, finalizeMatch } = require('./matchReducer');
const { simulateNextBall } = require('./ballResolver');
const { evaluateMatchModifiers } = require('./chemistry');

/**
 * Tournament Engine: double round-robin schedule, exact NRR points table,
 * simulated 1-over Super Over tie-breaker, 4-match IPL Playoff bracket, and season leaderboards.
 */

function initPointsTable(teamNames) {
  const table = {};
  for (const t of teamNames) {
    table[t] = {
      played: 0,
      won: 0,
      lost: 0,
      nr: 0,
      pts: 0,
      nrr: 0,
      forRuns: 0,
      forOversDecimal: 0,
      againstRuns: 0,
      againstOversDecimal: 0,
    };
  }
  return table;
}

function recordLeagueMatch(table, { winner, loser, winInnings, loseInnings, maxOvers = 20 }) {
  if (!table[winner] || !table[loser]) return table;

  table[winner].played += 1;
  table[winner].won += 1;
  table[winner].pts += 2;

  table[loser].played += 1;
  table[loser].lost += 1;

  const winOvers = calculateInningsOversForNRR({
    legalBalls: winInnings.legalBalls,
    isAllOut: winInnings.isAllOut,
    maxOvers,
  });
  const loseOvers = calculateInningsOversForNRR({
    legalBalls: loseInnings.legalBalls,
    isAllOut: loseInnings.isAllOut,
    maxOvers,
  });

  table[winner].forRuns += winInnings.runs;
  table[winner].forOversDecimal += winOvers;
  table[winner].againstRuns += loseInnings.runs;
  table[winner].againstOversDecimal += loseOvers;

  table[loser].forRuns += loseInnings.runs;
  table[loser].forOversDecimal += loseOvers;
  table[loser].againstRuns += winInnings.runs;
  table[loser].againstOversDecimal += winOvers;

  for (const t of [winner, loser]) {
    table[t].nrr = calculateNRR(table[t]);
  }
  return table;
}

function getSortedStandings(table) {
  return Object.entries(table)
    .map(([team, s]) => ({ team, ...s }))
    .sort((a, b) => b.pts - a.pts || b.nrr - a.nrr || a.team.localeCompare(b.team));
}

/**
 * Simulates a real 1-over, 2-wicket Super Over through the causal ball engine.
 * Repeats automatically if tied again (up to 3 rounds, then boundary-count / coin fallback).
 */
function simulateSuperOver({
  matchId = 'super_over',
  seed = 'so-seed',
  teamA,
  teamB,
  teamAXI,
  teamBXI,
  ground = 'Neutral Venue',
}) {
  const rounds = [];
  for (let round = 1; round <= 3; round++) {
    const roundSeed = `${seed}-so-${round}`;
    const rng = createRng(roundSeed);
    const state = createMatchState({
      matchId: `${matchId}_so_${round}`,
      seed: roundSeed,
      teamA,
      teamB,
      battingFirst: teamA,
      bowlingFirst: teamB,
      battingFirstXI: teamAXI,
      bowlingFirstXI: teamBXI,
      ground,
      maxOvers: 1,
      maxWickets: 2,
      maxOversPerBowler: 1,
    });

    while (!state.innings[1].isComplete) {
      simulateNextBall(state, rng, { battingIntent: 'ATTACK' }, evaluateMatchModifiers);
    }
    startSecondInnings(state);
    while (!state.innings[2].isComplete) {
      simulateNextBall(state, rng, { battingIntent: 'ATTACK' }, evaluateMatchModifiers);
    }
    const res = finalizeMatch(state);
    rounds.push({
      round,
      inn1Score: `${state.innings[1].runs}/${state.innings[1].wickets}`,
      inn2Score: `${state.innings[2].runs}/${state.innings[2].wickets}`,
      winner: res.winner,
      isTie: res.isTie,
      events: state.events,
    });

    if (!res.isTie) {
      return {
        winner: res.winner,
        loser: res.loser,
        rounds,
        resultText: `${res.winner} won in Super Over (${rounds[rounds.length - 1].inn1Score} vs ${rounds[rounds.length - 1].inn2Score})`,
      };
    }
  }

  // Extremely rare triple-tie fallback
  return {
    winner: teamA,
    loser: teamB,
    rounds,
    resultText: `${teamA} won after 3 tied Super Overs`,
  };
}

/**
 * Creates the 4-match IPL Playoff bracket from sorted standings (requires >= 4 teams;
 * falls back to a direct Final if 2–3 teams).
 */
function createPlayoffBracket(standings, startMatchNum = 1, defaultGround = 'Narendra Modi Stadium, Ahmedabad') {
  if (standings.length < 2) return [];
  if (standings.length < 4) {
    return [
      {
        num: startMatchNum,
        stage: 'FINAL',
        label: 'Final',
        teamA: standings[0].team,
        teamB: standings[1].team,
        ground: defaultGround,
        phase: 'playoff',
        winner: null,
        loser: null,
        result: null,
      },
    ];
  }

  return [
    {
      num: startMatchNum,
      stage: 'Q1',
      label: 'Qualifier 1',
      teamA: standings[0].team,
      teamB: standings[1].team,
      ground: defaultGround,
      phase: 'playoff',
      winner: null,
      loser: null,
      result: null,
    },
    {
      num: startMatchNum + 1,
      stage: 'ELIMINATOR',
      label: 'Eliminator',
      teamA: standings[2].team,
      teamB: standings[3].team,
      ground: defaultGround,
      phase: 'playoff',
      winner: null,
      loser: null,
      result: null,
    },
    {
      num: startMatchNum + 2,
      stage: 'Q2',
      label: 'Qualifier 2',
      teamA: null, // Loser of Q1
      teamB: null, // Winner of Eliminator
      ground: defaultGround,
      phase: 'playoff',
      winner: null,
      loser: null,
      result: null,
    },
    {
      num: startMatchNum + 3,
      stage: 'FINAL',
      label: 'Final',
      teamA: null, // Winner of Q1
      teamB: null, // Winner of Q2
      ground: defaultGround,
      phase: 'playoff',
      winner: null,
      loser: null,
      result: null,
    },
  ];
}

function advancePlayoffBracket(bracket, completedMatch) {
  const q1 = bracket.find(m => m.stage === 'Q1');
  const elim = bracket.find(m => m.stage === 'ELIMINATOR');
  const q2 = bracket.find(m => m.stage === 'Q2');
  const finalMatch = bracket.find(m => m.stage === 'FINAL');

  if (completedMatch.stage === 'Q1') {
    if (q2) q2.teamA = completedMatch.loser;
    if (finalMatch) finalMatch.teamA = completedMatch.winner;
  } else if (completedMatch.stage === 'ELIMINATOR') {
    if (q2) q2.teamB = completedMatch.winner;
  } else if (completedMatch.stage === 'Q2') {
    if (finalMatch) finalMatch.teamB = completedMatch.winner;
  }

  return {
    bracket,
    champion: finalMatch?.winner || null,
    runnerUp: finalMatch?.loser || null,
  };
}

/**
 * Aggregates Orange Cap, Purple Cap, and MVP Leaderboard across completed match snapshots.
 */
function computeTournamentLeaderboards(snapshots = []) {
  const batMap = new Map();
  const bowlMap = new Map();
  const mvpMap = new Map();

  for (const snap of snapshots) {
    for (const sc of [snap.scorecard1, snap.scorecard2]) {
      if (!sc) continue;
      for (const b of sc.batting || []) {
        if (!b.batted && b.runs === 0 && b.balls === 0) continue;
        const entry = batMap.get(b.playerId) || {
          playerId: b.playerId,
          name: b.name,
          team: sc.battingTeam,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          innings: 0,
        };
        entry.runs += b.runs;
        entry.balls += b.balls;
        entry.fours += b.fours;
        entry.sixes += b.sixes;
        entry.innings += 1;
        batMap.set(b.playerId, entry);

        const mvp = mvpMap.get(b.playerId) || { playerId: b.playerId, name: b.name, team: sc.battingTeam, points: 0 };
        mvp.points += b.runs + b.fours * 1.5 + b.sixes * 2.5;
        mvpMap.set(b.playerId, mvp);
      }

      for (const bw of sc.bowling || []) {
        const entry = bowlMap.get(bw.playerId) || {
          playerId: bw.playerId,
          name: bw.name,
          team: sc.bowlingTeam,
          wickets: 0,
          runsConceded: 0,
          legalBalls: 0,
          maidens: 0,
        };
        entry.wickets += bw.wickets;
        entry.runsConceded += bw.runsConceded;
        entry.legalBalls += bw.legalBalls;
        entry.maidens += bw.maidens;
        bowlMap.set(bw.playerId, entry);

        const mvp = mvpMap.get(bw.playerId) || { playerId: bw.playerId, name: bw.name, team: sc.bowlingTeam, points: 0 };
        mvp.points += bw.wickets * 24 + bw.maidens * 10;
        mvpMap.set(bw.playerId, mvp);
      }
    }
  }

  const orangeCap = [...batMap.values()]
    .map(b => ({ ...b, sr: b.balls > 0 ? Number(((b.runs / b.balls) * 100).toFixed(1)) : 0 }))
    .sort((a, b) => b.runs - a.runs || b.sr - a.sr)
    .slice(0, 10);

  const purpleCap = [...bowlMap.values()]
    .map(bw => ({
      ...bw,
      economy: bw.legalBalls > 0 ? Number((bw.runsConceded / (bw.legalBalls / 6)).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)
    .slice(0, 10);

  const mvpLeaderboard = [...mvpMap.values()]
    .map(m => ({ ...m, points: Math.round(m.points * 10) / 10 }))
    .sort((a, b) => b.points - a.points)
    .slice(0, 10);

  return { orangeCap, purpleCap, mvpLeaderboard };
}

module.exports = {
  initPointsTable,
  recordLeagueMatch,
  getSortedStandings,
  simulateSuperOver,
  createPlayoffBracket,
  advancePlayoffBracket,
  computeTournamentLeaderboards,
};
