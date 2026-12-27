const { resolvePlayer, resolveVenue, createPlayerMatchState } = require('./playerResolver');
const {
  formatOvers,
  isDismissalAllowedOnFreeHit,
  getEligibleBowlers,
  calculatePlayerOfTheMatch,
} = require('./rules');

function normalizeXI(xi) {
  return (xi || []).map((entry, idx) =>
    typeof entry === 'string' ? resolvePlayer(entry, idx) : entry
  );
}

function createInningsState({ battingTeam, bowlingTeam, battingXI, bowlingXI, target = null }) {
  const batters = {};
  const battingOrder = battingXI.map(p => {
    batters[p.id] = {
      playerId: p.id,
      name: p.name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      batted: false,
      dismissed: false,
      dismissalType: null,
      dismissalText: 'not out',
      bowlerId: null,
      fielderName: null,
    };
    return p.id;
  });

  const bowlers = {};
  const bowlingOrder = bowlingXI.map(p => {
    bowlers[p.id] = {
      playerId: p.id,
      name: p.name,
      legalBalls: 0,
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
      currentOverRuns: 0,
      currentOverLegalBalls: 0,
    };
    return p.id;
  });

  const strikerId = battingOrder[0] || null;
  const nonStrikerId = battingOrder[1] || null;
  if (strikerId) batters[strikerId].batted = true;
  if (nonStrikerId) batters[nonStrikerId].batted = true;

  return {
    battingTeam,
    bowlingTeam,
    target,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    isAllOut: false,
    isComplete: false,
    extras: {
      total: 0,
      wides: 0,
      noBalls: 0,
      byes: 0,
      legByes: 0,
    },
    strikerId,
    nonStrikerId,
    nextBatterIdx: 2,
    currentBowlerId: null,
    lastBowlerId: null,
    isFreeHit: false,
    battingOrder,
    bowlingOrder,
    batters,
    bowlers,
    fallOfWickets: [],
    partnerships: [],
    currentPartnership: {
      wicketNum: 1,
      batters: [strikerId, nonStrikerId].filter(Boolean),
      runs: 0,
      balls: 0,
    },
    overs: [],
  };
}

function createMatchState({
  matchId = 'match_1',
  roomId = 'local',
  seed = 'default-seed',
  teamA,
  teamB,
  battingFirst,
  bowlingFirst,
  battingFirstXI,
  bowlingFirstXI,
  ground = 'Neutral Venue',
  maxOvers = 20,
  maxWickets = 10,
  maxOversPerBowler = 4,
}) {
  const batFirstDna = normalizeXI(battingFirstXI);
  const bowlFirstDna = normalizeXI(bowlingFirstXI);
  const venue = resolveVenue(ground);

  const playerDna = {};
  const playerStates = {};
  for (const p of [...batFirstDna, ...bowlFirstDna]) {
    playerDna[p.id] = p;
    playerStates[p.id] = createPlayerMatchState(p);
  }

  return {
    matchId,
    roomId,
    seed,
    teamA: teamA || battingFirst,
    teamB: teamB || bowlingFirst,
    battingFirst,
    bowlingFirst,
    venue,
    rules: {
      maxOvers,
      maxWickets,
      maxOversPerBowler,
    },
    sequence: 0,
    status: 'in_progress',
    inningsNum: 1,
    squads: {
      [battingFirst]: batFirstDna,
      [bowlingFirst]: bowlFirstDna,
    },
    playerDna,
    playerStates,
    innings: {
      1: createInningsState({
        battingTeam: battingFirst,
        bowlingTeam: bowlingFirst,
        battingXI: batFirstDna,
        bowlingXI: bowlFirstDna,
        target: null,
      }),
      2: null,
    },
    events: [],
    winner: null,
    loser: null,
    isTie: false,
    resultText: null,
    playerOfTheMatch: null,
  };
}

function getActiveInnings(state) {
  return state.innings[state.inningsNum];
}

function getBowlerLegalBallsMap(innings) {
  const map = {};
  for (const [pid, bw] of Object.entries(innings.bowlers)) {
    map[pid] = bw.legalBalls;
  }
  return map;
}

function setCurrentBowler(state, bowlerId) {
  const inn = getActiveInnings(state);
  if (!inn || inn.isComplete) {
    throw new Error('Cannot set bowler on completed innings');
  }
  if (inn.legalBalls % 6 !== 0) {
    throw new Error('Cannot change bowler mid-over');
  }
  const bowlingXI = state.squads[inn.bowlingTeam];
  const eligible = getEligibleBowlers(
    bowlingXI,
    getBowlerLegalBallsMap(inn),
    inn.lastBowlerId,
    state.rules.maxOversPerBowler
  );
  if (!eligible.some(p => p.id === bowlerId)) {
    throw new Error(`Bowler ${bowlerId} is not eligible for this over`);
  }
  inn.currentBowlerId = bowlerId;
  const bw = inn.bowlers[bowlerId];
  bw.currentOverRuns = 0;
  bw.currentOverLegalBalls = 0;
  return bowlerId;
}

function ensureCurrentOver(inn, bowlerId, bowlerName) {
  const overNum = Math.floor(inn.legalBalls / 6) + 1;
  let current = inn.overs[inn.overs.length - 1];
  if (!current || current.overNum !== overNum) {
    current = {
      overNum,
      bowlerId,
      bowlerName,
      deliveries: [],
      runsThisOver: 0,
      wickets: [],
      totalScore: `${inn.runs}/${inn.wickets}`,
      totalOvers: formatOvers(inn.legalBalls),
    };
    inn.overs.push(current);
  }
  return current;
}

function formatDismissalText(type, bowlerName, fielderName) {
  switch (type) {
    case 'bowled':
      return `b ${bowlerName}`;
    case 'lbw':
      return `lbw b ${bowlerName}`;
    case 'caught':
      return fielderName ? `c ${fielderName} b ${bowlerName}` : `c & b ${bowlerName}`;
    case 'caught behind':
      return fielderName ? `c †${fielderName} b ${bowlerName}` : `c behind b ${bowlerName}`;
    case 'stumped':
      return fielderName ? `st †${fielderName} b ${bowlerName}` : `st b ${bowlerName}`;
    case 'run out':
      return fielderName ? `run out (${fielderName})` : 'run out';
    case 'hit wicket':
      return `hit wicket b ${bowlerName}`;
    default:
      return `${type} b ${bowlerName}`;
  }
}

/**
 * Authoritative delivery reducer. Processes one delivery, enforces T20 rules,
 * updates all scorecards/partnerships/FoW, and returns a sequenced delivery event.
 */
function applyDelivery(state, input) {
  const inn = getActiveInnings(state);
  if (!inn || inn.isComplete) {
    throw new Error('Cannot apply delivery to a completed innings');
  }

  const bowlerId = input.bowlerId || inn.currentBowlerId;
  if (!bowlerId || !inn.bowlers[bowlerId]) {
    throw new Error('Valid bowlerId is required');
  }
  if (inn.legalBalls % 6 === 0 && inn.currentBowlerId !== bowlerId) {
    setCurrentBowler(state, bowlerId);
  }

  const strikerId = inn.strikerId;
  const nonStrikerId = inn.nonStrikerId;
  const batter = inn.batters[strikerId];
  const bowler = inn.bowlers[bowlerId];
  const strikerState = state.playerStates[strikerId];
  const bowlerState = state.playerStates[bowlerId];

  const extraType = input.extraType || null; // 'WD' | 'NB' | 'B' | 'LB' | null
  const batterRuns = Math.max(0, Math.floor(input.batterRuns || 0));
  const extraRuns = Math.max(0, Math.floor(input.extraRuns || 0));

  const wasFreeHit = inn.isFreeHit;
  let isLegal = true;
  let penaltyRuns = 0;
  let bowlerRunsThisBall = 0;
  let teamExtrasThisBall = 0;
  let batterFacedBall = true;
  let nextFreeHit = false;

  if (extraType === 'WD') {
    isLegal = false;
    penaltyRuns = 1;
    teamExtrasThisBall = 1 + extraRuns;
    bowlerRunsThisBall = 1 + extraRuns;
    batterFacedBall = false;
    inn.extras.wides += teamExtrasThisBall;
    bowler.wides += 1;
    nextFreeHit = wasFreeHit; // Wide on a free hit keeps free hit active
  } else if (extraType === 'NB') {
    isLegal = false;
    penaltyRuns = 1;
    teamExtrasThisBall = 1;
    bowlerRunsThisBall = 1 + batterRuns;
    batterFacedBall = true;
    inn.extras.noBalls += 1;
    bowler.noBalls += 1;
    nextFreeHit = true; // Next legal delivery is a free hit
  } else if (extraType === 'B') {
    isLegal = true;
    teamExtrasThisBall = extraRuns;
    bowlerRunsThisBall = 0; // Byes do not count against bowler
    batterFacedBall = true;
    inn.extras.byes += extraRuns;
    nextFreeHit = false;
  } else if (extraType === 'LB') {
    isLegal = true;
    teamExtrasThisBall = extraRuns;
    bowlerRunsThisBall = 0; // Leg-byes do not count against bowler
    batterFacedBall = true;
    inn.extras.legByes += extraRuns;
    nextFreeHit = false;
  } else {
    isLegal = true;
    teamExtrasThisBall = 0;
    bowlerRunsThisBall = batterRuns;
    batterFacedBall = true;
    nextFreeHit = false;
  }

  const totalRunsThisBall = (extraType === 'WD' || extraType === 'B' || extraType === 'LB')
    ? teamExtrasThisBall
    : batterRuns + penaltyRuns;

  const currentOver = ensureCurrentOver(inn, bowlerId, bowler.name);
  const deliveryIndexInOver = currentOver.deliveries.length + 1;

  // Update team & extras totals
  inn.runs += totalRunsThisBall;
  inn.extras.total += teamExtrasThisBall;

  // Update batter stats
  if (batterFacedBall) {
    batter.balls += 1;
    if (strikerState) {
      strikerState.batting.balls += 1;
      strikerState.eyeIn += 1;
    }
  }
  if (extraType !== 'WD' && extraType !== 'B' && extraType !== 'LB') {
    batter.runs += batterRuns;
    if (batterRuns === 4) batter.fours += 1;
    if (batterRuns === 6) batter.sixes += 1;
    if (strikerState) {
      strikerState.batting.runs += batterRuns;
      if (batterRuns === 4) strikerState.batting.fours += 1;
      if (batterRuns === 6) strikerState.batting.sixes += 1;
    }
  }

  // Update bowler stats
  bowler.runsConceded += bowlerRunsThisBall;
  bowler.currentOverRuns += bowlerRunsThisBall;
  if (bowlerState) bowlerState.bowling.runsConceded += bowlerRunsThisBall;

  if (isLegal) {
    inn.legalBalls += 1;
    bowler.legalBalls += 1;
    bowler.currentOverLegalBalls += 1;
    if (bowlerState) bowlerState.bowling.legalBalls += 1;
  }

  // Update partnership
  inn.currentPartnership.runs += totalRunsThisBall;
  if (isLegal) inn.currentPartnership.balls += 1;

  // Resolve wicket (respecting free-hit rules)
  let resolvedWicket = null;
  if (input.wicket && input.wicket.type) {
    const allowed = !wasFreeHit || isDismissalAllowedOnFreeHit(input.wicket.type);
    if (allowed) {
      const wType = input.wicket.type;
      const fielderName = input.wicket.fielderName || null;
      const outBatterId = (wType === 'run out' && input.wicket.outBatterId === nonStrikerId)
        ? nonStrikerId
        : strikerId;
      const outBatter = inn.batters[outBatterId];
      const dismissalText = formatDismissalText(wType, bowler.name, fielderName);

      inn.wickets += 1;
      outBatter.dismissed = true;
      outBatter.dismissalType = wType;
      outBatter.dismissalText = dismissalText;
      outBatter.bowlerId = wType === 'run out' ? null : bowlerId;
      outBatter.fielderName = fielderName;

      if (wType !== 'run out') {
        bowler.wickets += 1;
        if (bowlerState) bowlerState.bowling.wickets += 1;
      }

      resolvedWicket = {
        type: wType,
        batterId: outBatterId,
        batterName: outBatter.name,
        bowlerId: wType === 'run out' ? null : bowlerId,
        bowlerName: bowler.name,
        fielderName,
        dismissalText,
      };

      inn.fallOfWickets.push({
        wicketNum: inn.wickets,
        runs: inn.runs,
        legalBalls: inn.legalBalls,
        overs: formatOvers(inn.legalBalls),
        batterId: outBatterId,
        batterName: outBatter.name,
        dismissalText,
      });

      currentOver.wickets.push(resolvedWicket);

      // Close current partnership and start next if wickets remain
      inn.partnerships.push({ ...inn.currentPartnership });

      if (inn.wickets < state.rules.maxWickets && inn.nextBatterIdx < inn.battingOrder.length) {
        const incomingId = inn.battingOrder[inn.nextBatterIdx++];
        inn.batters[incomingId].batted = true;
        if (outBatterId === nonStrikerId) {
          inn.nonStrikerId = incomingId;
        } else {
          inn.strikerId = incomingId;
        }
        inn.currentPartnership = {
          wicketNum: inn.wickets + 1,
          batters: [inn.strikerId, inn.nonStrikerId].filter(Boolean),
          runs: 0,
          balls: 0,
        };
      }
    }
  }

  // Strike rotation from runs ran (excludes boundary 4/6 and penalty 1 on WD/NB)
  const runsRan = extraType === 'WD' || extraType === 'B' || extraType === 'LB'
    ? extraRuns
    : batterRuns;
  if (runsRan % 2 === 1 && !resolvedWicket) {
    const tmp = inn.strikerId;
    inn.strikerId = inn.nonStrikerId;
    inn.nonStrikerId = tmp;
  }

  inn.isFreeHit = nextFreeHit;

  // Check innings completion
  const reachedTarget = inn.target !== null && inn.runs >= inn.target;
  const allOut = inn.wickets >= state.rules.maxWickets;
  const oversFinished = inn.legalBalls >= state.rules.maxOvers * 6;

  if (allOut) inn.isAllOut = true;
  if (reachedTarget || allOut || oversFinished) {
    inn.isComplete = true;
    if (!resolvedWicket) {
      inn.partnerships.push({ ...inn.currentPartnership });
    }
  }

  // Check over completion
  const isOverComplete = isLegal && inn.legalBalls % 6 === 0;
  if (isOverComplete) {
    if (bowler.currentOverLegalBalls === 6 && bowler.currentOverRuns === 0) {
      bowler.maidens += 1;
      if (bowlerState) bowlerState.bowling.maidens += 1;
    }
    inn.lastBowlerId = bowlerId;
    inn.currentBowlerId = null;
    if (!inn.isComplete) {
      const tmp = inn.strikerId;
      inn.strikerId = inn.nonStrikerId;
      inn.nonStrikerId = tmp;
    }
  }

  // Build authoritative delivery event
  state.sequence += 1;
  const event = {
    type: 'delivery',
    matchId: state.matchId,
    sequence: state.sequence,
    innings: state.inningsNum,
    overNum: currentOver.overNum,
    deliveryIndex: deliveryIndexInOver,
    batterId: strikerId,
    batterName: batter.name,
    nonStrikerId,
    bowlerId,
    bowlerName: bowler.name,
    isLegal,
    wasFreeHit,
    nextFreeHit: inn.isFreeHit,
    extraType,
    runs: {
      batter: (extraType === 'WD' || extraType === 'B' || extraType === 'LB') ? 0 : batterRuns,
      extras: teamExtrasThisBall,
      total: totalRunsThisBall,
    },
    wicket: resolvedWicket,
    delivery: input.delivery || null,
    batting: input.batting || null,
    fielding: input.fielding || null,
    scoreAfter: {
      runs: inn.runs,
      wickets: inn.wickets,
      legalBalls: inn.legalBalls,
      overs: formatOvers(inn.legalBalls),
    },
    isOverComplete,
    isInningsComplete: inn.isComplete,
  };

  currentOver.deliveries.push(event);
  currentOver.runsThisOver += totalRunsThisBall;
  currentOver.totalScore = `${inn.runs}/${inn.wickets}`;
  currentOver.totalOvers = formatOvers(inn.legalBalls);

  state.events.push(event);
  return event;
}

function selectIncomingBatter(state, chosenBatterId) {
  const inn = getActiveInnings(state);
  if (!inn || inn.isComplete) return { ok: false, error: 'Innings not active' };
  const chosen = inn.batters[chosenBatterId];
  if (!chosen || chosen.dismissed) return { ok: false, error: 'Batter not available' };

  // Identify the newly arrived batter (0 balls faced) and swap with chosen unbatted player
  const striker = inn.batters[inn.strikerId];
  const nonStriker = inn.batters[inn.nonStrikerId];
  const replaceSlot = (striker && striker.balls === 0 && !striker.dismissed)
    ? 'strikerId'
    : (nonStriker && nonStriker.balls === 0 && !nonStriker.dismissed)
      ? 'nonStrikerId'
      : null;

  if (!replaceSlot) return { ok: false, error: 'No new batter slot available to swap' };
  if (inn[replaceSlot] === chosenBatterId) return { ok: true, batterId: chosenBatterId };
  if (chosen.batted) return { ok: false, error: 'Batter has already batted' };

  const currentIncomingId = inn[replaceSlot];
  const currIdx = inn.battingOrder.indexOf(currentIncomingId);
  const chosenIdx = inn.battingOrder.indexOf(chosenBatterId);
  if (currIdx < 0 || chosenIdx < 0) return { ok: false, error: 'Batter not in batting order' };

  // Swap positions in battingOrder and transfer active crease slot
  inn.battingOrder[currIdx] = chosenBatterId;
  inn.battingOrder[chosenIdx] = currentIncomingId;
  inn.batters[currentIncomingId].batted = false;
  inn.batters[chosenBatterId].batted = true;
  inn[replaceSlot] = chosenBatterId;

  if (inn.currentPartnership) {
    inn.currentPartnership.batters = [inn.strikerId, inn.nonStrikerId].filter(Boolean);
  }
  return { ok: true, batterId: chosenBatterId };
}

function startSecondInnings(state) {
  const inn1 = state.innings[1];
  if (!inn1 || !inn1.isComplete) {
    throw new Error('Cannot start 2nd innings before 1st innings completes');
  }
  // Ensure any Impact Subs added to squads are registered in playerDna & playerStates
  for (const team of [state.bowlingFirst, state.battingFirst]) {
    for (const p of state.squads[team] || []) {
      if (!state.playerDna[p.id]) state.playerDna[p.id] = p;
      if (!state.playerStates[p.id]) state.playerStates[p.id] = createPlayerMatchState(p);
    }
  }
  state.inningsNum = 2;
  state.innings[2] = createInningsState({
    battingTeam: state.bowlingFirst,
    bowlingTeam: state.battingFirst,
    battingXI: state.squads[state.bowlingFirst],
    bowlingXI: state.squads[state.battingFirst],
    target: inn1.runs + 1,
  });
  return state.innings[2];
}

function finalizeMatch(state) {
  const inn1 = state.innings[1];
  const inn2 = state.innings[2];
  if (!inn1 || !inn2 || !inn2.isComplete) {
    throw new Error('Cannot finalize match before both innings complete');
  }

  if (inn2.runs >= inn1.runs + 1) {
    state.winner = inn2.battingTeam;
    state.loser = inn1.battingTeam;
    state.isTie = false;
    state.resultText = `${state.winner} won by ${state.rules.maxWickets - inn2.wickets} wickets`;
  } else if (inn2.runs < inn1.runs) {
    state.winner = inn1.battingTeam;
    state.loser = inn2.battingTeam;
    state.isTie = false;
    state.resultText = `${state.winner} won by ${inn1.runs - inn2.runs} runs`;
  } else {
    state.winner = null;
    state.loser = null;
    state.isTie = true;
    state.resultText = 'Match tied';
  }

  state.status = 'completed';
  state.playerOfTheMatch = calculatePlayerOfTheMatch(state);

  return {
    winner: state.winner,
    loser: state.loser,
    isTie: state.isTie,
    resultText: state.resultText,
    playerOfTheMatch: state.playerOfTheMatch,
  };
}

function getScorecard(state, inningsNum = state.inningsNum) {
  const inn = state.innings[inningsNum];
  if (!inn) return null;

  const batting = inn.battingOrder.map(pid => {
    const b = inn.batters[pid];
    const sr = b.balls > 0 ? Number(((b.runs / b.balls) * 100).toFixed(2)) : 0;
    return { ...b, strikeRate: sr };
  });

  const bowling = inn.bowlingOrder
    .map(pid => inn.bowlers[pid])
    .filter(bw => bw.legalBalls > 0 || bw.wides > 0 || bw.noBalls > 0)
    .map(bw => {
      const econ = bw.legalBalls > 0
        ? Number((bw.runsConceded / (bw.legalBalls / 6)).toFixed(2))
        : 0;
      return {
        playerId: bw.playerId,
        name: bw.name,
        overs: formatOvers(bw.legalBalls),
        legalBalls: bw.legalBalls,
        maidens: bw.maidens,
        runsConceded: bw.runsConceded,
        wickets: bw.wickets,
        wides: bw.wides,
        noBalls: bw.noBalls,
        economy: econ,
      };
    });

  return {
    inningsNum,
    battingTeam: inn.battingTeam,
    bowlingTeam: inn.bowlingTeam,
    runs: inn.runs,
    wickets: inn.wickets,
    legalBalls: inn.legalBalls,
    overs: formatOvers(inn.legalBalls),
    isAllOut: inn.isAllOut,
    isComplete: inn.isComplete,
    target: inn.target,
    extras: { ...inn.extras },
    batting,
    bowling,
    fallOfWickets: [...inn.fallOfWickets],
    partnerships: [...inn.partnerships],
  };
}

function getMatchSnapshot(state) {
  return {
    matchId: state.matchId,
    roomId: state.roomId,
    seed: state.seed,
    sequence: state.sequence,
    status: state.status,
    inningsNum: state.inningsNum,
    venue: state.venue,
    battingFirst: state.battingFirst,
    bowlingFirst: state.bowlingFirst,
    scorecard1: getScorecard(state, 1),
    scorecard2: getScorecard(state, 2),
    winner: state.winner,
    isTie: state.isTie,
    resultText: state.resultText,
    playerOfTheMatch: state.playerOfTheMatch,
  };
}

module.exports = {
  createMatchState,
  setCurrentBowler,
  selectIncomingBatter,
  applyDelivery,
  startSecondInnings,
  finalizeMatch,
  getScorecard,
  getMatchSnapshot,
};
