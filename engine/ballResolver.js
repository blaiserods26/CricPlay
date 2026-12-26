const { createRng } = require('./rng');
const { getEligibleBowlers } = require('./rules');
const { evaluateMatchModifiers } = require('./chemistry');
const {
  createMatchState,
  setCurrentBowler,
  applyDelivery,
  startSecondInnings,
  finalizeMatch,
} = require('./matchReducer');

const WAGON_ZONES = [
  'fine_leg',
  'square_leg',
  'midwicket',
  'long_on',
  'long_off',
  'extra_cover',
  'point',
  'third_man',
];

const SHOT_ZONES = {
  defensive_block: ['extra_cover', 'long_off', 'midwicket'],
  drive: ['long_off', 'extra_cover', 'long_on'],
  pull_hook: ['square_leg', 'midwicket', 'fine_leg'],
  cut: ['point', 'third_man', 'extra_cover'],
  sweep: ['square_leg', 'fine_leg', 'midwicket'],
  lofted_slog: ['midwicket', 'long_on', 'long_off', 'square_leg'],
  flick: ['midwicket', 'square_leg', 'long_on'],
  scoop_360: ['fine_leg', 'third_man', 'square_leg'],
};

function isSpinnerStyle(bowlStyle) {
  return bowlStyle && (
    bowlStyle.includes('SPIN') ||
    bowlStyle.includes('ORTHODOX') ||
    bowlStyle.includes('WRIST')
  );
}

function getPhase(legalBalls) {
  const overNum = Math.floor(legalBalls / 6) + 1;
  if (overNum <= 6) return 'powerplay';
  if (overNum >= 16) return 'death';
  return 'middle';
}

function ensureDuelState(state, rng) {
  if (!state.duel) {
    const dewChance = state.venue?.dewChance ?? 0.5;
    state.duel = {
      dewInSecondInnings: rng.chance(dewChance),
      lastLengths: [],
      consecutiveDots: 0,
      lastStrikerId: null,
      bowlerComposure: {},
    };
  }
  return state.duel;
}

function getBowlerComposure(duel, bowlerId) {
  if (typeof duel.bowlerComposure[bowlerId] !== 'number') {
    duel.bowlerComposure[bowlerId] = 65;
  }
  return duel.bowlerComposure[bowlerId];
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Phase-aware AI bowler selection derived from player DNA profiles.
 */
function chooseAutoBowler(state, rng) {
  const inn = state.innings[state.inningsNum];
  const bowlingXI = state.squads[inn.bowlingTeam];
  const legalBallsMap = {};
  for (const [pid, bw] of Object.entries(inn.bowlers)) {
    legalBallsMap[pid] = bw.legalBalls;
  }
  const eligible = getEligibleBowlers(
    bowlingXI,
    legalBallsMap,
    inn.lastBowlerId,
    state.rules.maxOversPerBowler
  );
  if (eligible.length === 0) return bowlingXI[0].id;

  const phase = getPhase(inn.legalBalls);
  const scored = eligible.map(p => {
    const b = p.stats.bowl;
    const spinner = isSpinnerStyle(p.bowlStyle);
    let score = b.wkt * 0.45 + b.ecn * 0.45;
    if (phase === 'powerplay') {
      score += spinner ? -8 : 12;
      if (p.traits.includes('NEW_BALL_SWING')) score += 16;
      if (p.traits.includes('EXPRESS_PACE')) score += 8;
    } else if (phase === 'middle') {
      score += spinner ? 14 : 0;
      score += b.var * 0.2;
      if (p.traits.includes('CHOKE_ARTIST')) score += 14;
      if (p.traits.includes('PARTNERSHIP_BREAKER')) score += 10;
    } else {
      score += b.dth * 0.55;
      if (p.traits.includes('DEATH_SPECIALIST')) score += 20;
      if (spinner && state.inningsNum === 2 && state.duel?.dewInSecondInnings) score -= 12;
    }
    // Slight preference to spread workload evenly
    const oversBowled = (legalBallsMap[p.id] || 0) / 6;
    score -= oversBowled * 3;
    return { id: p.id, score: Math.max(1, score) };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, Math.min(2, scored.length));
  return top.length === 1 || rng.chance(0.72) ? top[0].id : top[1].id;
}

/**
 * STAGE 1: Bowler Plan & Execution
 */
function resolveStage1Bowler({ bowler, phase, plan, bowlingIntent, dewActive, composure, pitchType, rng, mods }) {
  const spinner = isSpinnerStyle(bowler.bowlStyle);
  const bStats = bowler.stats.bowl;

  const deliveryWeights = spinner
    ? {
        stock_spin: phase === 'middle' ? 50 : 38,
        variation: 26 + (bStats.var - 65) * 0.3,
        good_length: 16,
        wide_yorker: phase === 'death' ? 14 : 4,
      }
    : {
        good_length: phase === 'powerplay' ? 46 : phase === 'middle' ? 38 : 14,
        yorker: phase === 'death' ? 34 : 6,
        wide_yorker: phase === 'death' ? 24 : 5,
        bouncer: phase === 'middle' ? 18 : 12,
        slower_ball: phase === 'death' ? 24 : phase === 'middle' ? 16 : 6,
      };

  // Apply captain bowling plan bias
  if (plan === 'WIDE_YORKERS' && !spinner) {
    deliveryWeights.wide_yorker = (deliveryWeights.wide_yorker || 0) + 32;
    deliveryWeights.yorker = (deliveryWeights.yorker || 0) + 12;
  } else if (plan === 'ATTACK_STUMPS') {
    deliveryWeights.good_length = (deliveryWeights.good_length || 0) + 22;
    if (!spinner) deliveryWeights.yorker = (deliveryWeights.yorker || 0) + 14;
  } else if (plan === 'PACE_OFF') {
    if (spinner) deliveryWeights.variation = (deliveryWeights.variation || 0) + 26;
    else deliveryWeights.slower_ball = (deliveryWeights.slower_ball || 0) + 34;
  } else if (plan === 'SHORT' && !spinner) {
    deliveryWeights.bouncer = (deliveryWeights.bouncer || 0) + 36;
  }

  if (mods?.deliveryWeightAdjust) {
    mods.deliveryWeightAdjust(deliveryWeights);
  }

  const deliveryType = rng.weightedPick(deliveryWeights);
  const intendedLine = deliveryType === 'wide_yorker'
    ? 'wide_off'
    : (bowlingIntent === 'STRIKE' ? 'stumps' : 'outside_off');

  // Execution check
  const relevantSkill = phase === 'death'
    ? (bStats.dth * 0.6 + bStats.ecn * 0.4)
    : (deliveryType === 'slower_ball' || deliveryType === 'variation')
      ? (bStats.var * 0.55 + bStats.ecn * 0.45)
      : (bStats.ecn * 0.6 + bStats.wkt * 0.4);

  let execScore = relevantSkill + (composure - 65) * 0.25 + (mods?.bowlerExecDelta || 0);
  if (dewActive) {
    execScore -= spinner ? 12 : 5;
  }
  if (pitchType === 'slow' && spinner) execScore += 6;
  if (pitchType === 'fast' && !spinner) execScore += 5;
  if (pitchType === 'flat') execScore -= 4;

  const roll = rng.next() * 100;
  const perfectThreshold = clamp(execScore * 0.36, 10, 48);
  const goodThreshold = clamp(execScore * 0.96, 52, 91);

  let executionQuality = 'good';
  let actualLength = deliveryType;
  let extraType = null;

  if (roll < perfectThreshold) {
    executionQuality = 'perfect';
  } else if (roll < goodThreshold) {
    executionQuality = 'good';
  } else {
    executionQuality = 'missed';
    // Missed execution produces realistic cricket consequences
    const wideBias = dewActive ? 0.42 : 0.28;
    if (deliveryType === 'wide_yorker') {
      if (rng.chance(wideBias + 0.22)) extraType = 'WD';
      else actualLength = 'slot_full';
    } else if (deliveryType === 'yorker') {
      if (rng.chance(0.16)) extraType = 'NB';
      actualLength = 'full_toss';
    } else if (deliveryType === 'bouncer') {
      if (rng.chance(wideBias + 0.14)) extraType = 'WD';
      else actualLength = 'short_hittable';
    } else if (deliveryType === 'slower_ball' || deliveryType === 'variation') {
      if (rng.chance(0.12)) extraType = 'WD';
      else actualLength = 'slot_full';
    } else {
      if (rng.chance(0.08)) extraType = 'NB';
      else if (rng.chance(wideBias * 0.65)) extraType = 'WD';
      else actualLength = 'slot_full';
    }
  }

  return {
    deliveryType,
    intendedLine,
    actualLength,
    executionQuality,
    isSpinner: spinner,
    extraType,
  };
}

/**
 * STAGE 2: Batter Intent & Shot Selection
 */
function resolveStage2Batter({
  batter,
  eyeIn,
  battingIntent,
  phase,
  rrr,
  consecutiveDots,
  isFreeHit,
  stage1,
  rng,
  mods,
}) {
  const bStats = batter.stats.bat;
  let aggression = 50 + (bStats.pwr - 75) * 0.45 + (mods?.aggressionDelta || 0);

  if (battingIntent === 'CONSOLIDATE') aggression -= 18;
  else if (battingIntent === 'ATTACK') aggression += 18;

  if (phase === 'powerplay') aggression += 8;
  else if (phase === 'death') aggression += 18;

  if (eyeIn < 5) aggression -= 10;
  else if (eyeIn >= 20) aggression += 10;

  if (consecutiveDots >= 3) aggression += 12;
  if (isFreeHit) aggression += 24;

  if (rrr !== null) {
    if (rrr > 12) aggression += 18;
    else if (rrr > 9.5) aggression += 8;
    else if (rrr < 6.5) aggression -= 12;
  }

  // Punish missed deliveries naturally
  if (stage1.actualLength === 'full_toss' || stage1.actualLength === 'slot_full' || stage1.actualLength === 'short_hittable') {
    aggression += 14;
  }

  aggression = clamp(aggression, 10, 96);

  let intent = 'balanced';
  const r = rng.next() * 100;
  if (r < aggression * 0.35) intent = 'slog';
  else if (r < aggression * 0.85) intent = 'attack';
  else if (r < 92) intent = 'rotate';
  else intent = 'defend';

  // Plausible shots based on actual delivery
  const len = stage1.actualLength;
  const shotWeights = {};
  if (intent === 'defend') {
    shotWeights.defensive_block = 70;
    shotWeights.drive = 18;
    shotWeights.flick = 12;
  } else if (len === 'bouncer' || len === 'short_hittable') {
    shotWeights.pull_hook = intent === 'slog' || intent === 'attack' ? 58 : 32;
    shotWeights.cut = 24;
    shotWeights.defensive_block = intent === 'rotate' ? 24 : 8;
    shotWeights.scoop_360 = intent === 'slog' ? 14 : 4;
  } else if (len === 'yorker' || len === 'wide_yorker') {
    shotWeights.drive = 36;
    shotWeights.flick = 26;
    shotWeights.defensive_block = 22;
    shotWeights.scoop_360 = intent === 'slog' ? 18 : 5;
  } else if (stage1.isSpinner) {
    shotWeights.drive = 26;
    shotWeights.sweep = 26;
    shotWeights.lofted_slog = intent === 'slog' ? 42 : intent === 'attack' ? 24 : 8;
    shotWeights.flick = 18;
    shotWeights.cut = 12;
  } else if (len === 'full_toss' || len === 'slot_full') {
    shotWeights.lofted_slog = intent === 'slog' || intent === 'attack' ? 52 : 20;
    shotWeights.drive = 32;
    shotWeights.flick = 16;
  } else {
    shotWeights.drive = 34;
    shotWeights.flick = 22;
    shotWeights.cut = 18;
    shotWeights.lofted_slog = intent === 'slog' ? 32 : intent === 'attack' ? 16 : 5;
    shotWeights.scoop_360 = intent === 'slog' ? 10 : 2;
  }

  if (mods?.shotWeightAdjust) {
    mods.shotWeightAdjust(shotWeights, stage1);
  }

  const shot = rng.weightedPick(shotWeights);
  return { intent, shot, aggression };
}

/**
 * STAGE 3: Contact Quality & Wagon Wheel Trajectory
 */
function resolveStage3Contact({
  batter,
  bowler,
  eyeIn,
  stage1,
  stage2,
  pitchType,
  dewActive,
  setupBonus,
  rng,
  mods,
}) {
  const bat = batter.stats.bat;
  const bowl = bowler.stats.bowl;

  let batSkill = bat.con * 0.45 + bat.plc * 0.30 + bat.pwr * 0.15 + bat.clt * 0.10;
  let bowlSkill = bowl.wkt * 0.50 + bowl.var * 0.25 + bowl.ecn * 0.25;

  // Eye-in progression: new batters (0–4 balls) are vulnerable; set batters (20+) are locked in
  if (eyeIn < 5) batSkill -= (5 - eyeIn) * 2.2;
  else if (eyeIn >= 20) batSkill += 6.5;

  if (stage1.executionQuality === 'perfect') bowlSkill += 12;
  else if (stage1.executionQuality === 'missed') batSkill += 13;

  if (setupBonus) bowlSkill += 7;
  if (pitchType === 'flat') batSkill += 5;
  else if (pitchType === 'slow') bowlSkill += stage1.isSpinner ? 6 : 2;
  else if (pitchType === 'fast') bowlSkill += stage1.isSpinner ? -2 : 5;

  if (dewActive) {
    batSkill += stage1.isSpinner ? 6 : 2;
  }

  const edgeDelta = (batSkill - bowlSkill) + (mods?.contactDelta || 0);
  const riskFactor = stage2.intent === 'slog' ? 1.45
    : stage2.intent === 'attack' ? 1.18
    : stage2.intent === 'defend' ? 0.55
    : 0.85;

  const weights = {
    middled: clamp((25 + edgeDelta * 0.55) * (stage2.intent === 'slog' || stage2.intent === 'attack' ? 1.28 : 0.90), 5, 62),
    timed: clamp(42 + edgeDelta * 0.35, 14, 60),
    mistimed: clamp((13 - edgeDelta * 0.20) * riskFactor, 3, 30),
    edged: clamp((7.0 - edgeDelta * 0.15) * riskFactor, 2, 20),
    beaten: clamp((11 - edgeDelta * 0.20) * (stage1.executionQuality === 'perfect' ? 1.30 : 0.85), 2, 26),
  };

  if (mods?.contactWeightAdjust) {
    mods.contactWeightAdjust(weights);
  }

  const contact = rng.weightedPick(weights);
  const candidateZones = SHOT_ZONES[stage2.shot] || WAGON_ZONES;
  const zone = contact === 'edged'
    ? rng.pick(['third_man', 'point', 'fine_leg'])
    : rng.pick(candidateZones);

  let elevation = 'ground';
  if (stage2.shot === 'lofted_slog' || stage2.shot === 'scoop_360' || (stage2.intent === 'slog' && contact !== 'beaten')) {
    elevation = contact === 'mistimed' || contact === 'edged' ? 'skyed' : 'lofted';
  } else if (contact === 'mistimed' && rng.chance(0.42)) {
    elevation = 'skyed';
  } else if (contact === 'middled' && (stage2.intent === 'attack' || stage2.intent === 'balanced') && rng.chance(stage2.intent === 'attack' ? 0.55 : 0.25)) {
    elevation = 'lofted';
  }

  return { contact, zone, elevation };
}

/**
 * STAGE 4: Field Resolution, Running & Extras
 */
function resolveStage4Field({
  batter,
  bowler,
  bowlingXI,
  venue,
  fieldPreset,
  isFreeHit,
  stage1,
  stage2,
  stage3,
  dewActive,
  rng,
  mods,
}) {
  // Handle wide immediately (batter didn't hit it)
  if (stage1.extraType === 'WD') {
    const extraRuns = rng.chance(0.08) ? 1 : 0;
    return {
      extraType: 'WD',
      batterRuns: 0,
      extraRuns,
      wicket: null,
      fielding: { preset: fieldPreset, action: 'wide' },
    };
  }

  const extraType = stage1.extraType; // 'NB' or null
  const boundaryFactor = venue?.boundaryFactor || 1.0;
  const fieldCandidates = bowlingXI.filter(p => p.id !== bowler.id);
  const fielder = rng.pick(fieldCandidates) || bowler;
  const wk = bowlingXI.find(p => p.isWK) || fielder;
  const fielderSkill = (fielder.stats?.fld || 75) - (dewActive ? 6 : 0);

  const catchModifier = fieldPreset === 'ATTACKING' ? 1.18
    : fieldPreset === 'BOUNDARY_RIDERS' ? 0.96
    : 1.0;
  const boundaryModifier = fieldPreset === 'BOUNDARY_RIDERS' ? 0.84
    : fieldPreset === 'ATTACKING' ? 1.16
    : 1.0;
  const wicketMod = mods?.wicketMult || 1.0;

  let batterRuns = 0;
  let outExtraType = extraType;
  let extraRuns = 0;
  let wicket = null;
  let action = 'stopped';

  if (stage3.contact === 'beaten') {
    const dismissalChance = clamp(
      (stage1.executionQuality === 'perfect' ? 0.17 : 0.08) * wicketMod,
      0.02,
      0.32
    );
    if (!isFreeHit && extraType !== 'NB' && rng.chance(dismissalChance)) {
      const wType = stage1.isSpinner
        ? rng.weightedPick([['bowled', 38], ['lbw', 37], ['stumped', 25]])
        : rng.weightedPick([['bowled', 58], ['lbw', 42]]);
      wicket = {
        type: wType,
        fielderName: wType === 'stumped' ? wk.name : null,
      };
      action = wType;
    } else if (!extraType && rng.chance(0.11)) {
      outExtraType = rng.chance(0.7) ? 'LB' : 'B';
      extraRuns = rng.chance(0.85) ? 1 : 2;
      action = outExtraType === 'LB' ? 'leg_bye' : 'bye';
    } else {
      batterRuns = 0;
      action = 'dot';
    }
  } else if (stage3.contact === 'edged') {
    const catchChance = clamp(0.20 * catchModifier * (fielderSkill / 75) * wicketMod, 0.05, 0.44);
    if (!isFreeHit && extraType !== 'NB' && rng.chance(catchChance)) {
      const isBehind = rng.chance(0.55);
      wicket = {
        type: isBehind ? 'caught behind' : 'caught',
        fielderName: isBehind ? wk.name : fielder.name,
      };
      action = 'catch_taken';
    } else if (rng.chance(0.28 * boundaryModifier)) {
      batterRuns = 4;
      action = 'edge_four';
    } else {
      batterRuns = rng.weightedPick([[0, 35], [1, 45], [2, 20]]);
      action = 'edge_safe';
    }
  } else if (stage3.contact === 'mistimed') {
    if (stage3.elevation === 'skyed' || stage3.elevation === 'lofted') {
      const catchChance = clamp(0.22 * catchModifier * (fielderSkill / 75) * wicketMod, 0.06, 0.46);
      if (!isFreeHit && extraType !== 'NB' && rng.chance(catchChance)) {
        wicket = { type: 'caught', fielderName: fielder.name };
        action = 'catch_taken';
      } else {
        batterRuns = rng.weightedPick([[0, 22], [1, 48], [2, 24], [4, 6]]);
        action = 'dropped_or_safe';
      }
    } else {
      batterRuns = rng.weightedPick([[0, 52], [1, 38], [2, 10]]);
      action = 'fielded';
    }
  } else if (stage3.contact === 'timed') {
    const fourChance = clamp(
      (0.12 + (batter.stats.bat.plc - 75) * 0.003) * boundaryModifier * (1 / boundaryFactor) * (mods?.fourMult || 1),
      0.04,
      0.34
    );
    if (rng.chance(fourChance)) {
      batterRuns = 4;
      action = 'pierced_gap_four';
    } else {
      batterRuns = rng.weightedPick([
        [0, fieldPreset === 'ATTACKING' ? 38 : 32],
        [1, 50],
        [2, 15],
        [3, 3],
      ]);
      // Occasional tight run-out chance on 2s/3s
      if (batterRuns >= 2 && rng.chance(0.015 * (fielderSkill / 75))) {
        wicket = { type: 'run out', fielderName: fielder.name };
        batterRuns = Math.max(0, batterRuns - 1);
        action = 'run_out';
      } else {
        action = 'rotated';
      }
    }
  } else {
    // 'middled'
    const pwrScore = batter.stats.bat.pwr;
    if (stage3.elevation === 'lofted') {
      const sixChance = clamp(
        (0.50 + (pwrScore - 78) * 0.013) * (1 / boundaryFactor) * boundaryModifier * (mods?.sixMult || 1),
        0.16,
        0.82
      );
      if (rng.chance(sixChance)) {
        batterRuns = 6;
        action = 'clean_six';
      } else if (rng.chance(0.52)) {
        batterRuns = 4;
        action = 'one_bounce_four';
      } else {
        batterRuns = rng.weightedPick([[1, 40], [2, 48], [3, 12]]);
        action = 'deep_fielded';
      }
    } else {
      const fourChance = clamp(
        (0.36 + (pwrScore - 75) * 0.007) * boundaryModifier * (1 / boundaryFactor) * (mods?.fourMult || 1),
        0.14,
        0.72
      );
      if (rng.chance(fourChance)) {
        batterRuns = 4;
        action = 'cracked_four';
      } else {
        batterRuns = rng.weightedPick([[1, 54], [2, 36], [3, 10]]);
        action = 'boundary_save';
      }
    }
  }

  return {
    extraType: outExtraType,
    batterRuns,
    extraRuns,
    wicket,
    fielding: {
      preset: fieldPreset,
      fielderName: fielder.name,
      action,
    },
  };
}

/**
 * Resolves and applies the next single delivery to matchState via the 4-stage causal pipeline.
 * Accepts optional tactics and trait/synergy modifiers hook (used by Ticket 04 & 07).
 */
function simulateNextBall(state, rng, tactics = {}, getModifiers = evaluateMatchModifiers) {
  const inn = state.innings[state.inningsNum];
  if (!inn || inn.isComplete) return null;

  const duel = ensureDuelState(state, rng);

  // Select bowler at start of over
  if (inn.legalBalls % 6 === 0 && !inn.currentBowlerId) {
    const requestedBowler = tactics.queuedBowlerId;
    let chosenBowlerId = null;
    if (requestedBowler) {
      try {
        setCurrentBowler(state, requestedBowler);
        chosenBowlerId = requestedBowler;
      } catch (_) {
        chosenBowlerId = null;
      }
    }
    if (!chosenBowlerId) {
      const autoId = chooseAutoBowler(state, rng);
      setCurrentBowler(state, autoId);
    }
  }

  const battingXI = state.squads[inn.battingTeam] || [];
  const bowlingXI = state.squads[inn.bowlingTeam] || [];

  const striker = state.playerDna[inn.strikerId] || battingXI.find(p => p.id === inn.strikerId);
  const nonStriker = state.playerDna[inn.nonStrikerId] || battingXI.find(p => p.id === inn.nonStrikerId);
  const bowler = state.playerDna[inn.currentBowlerId] || bowlingXI.find(p => p.id === inn.currentBowlerId);
  if (!striker || !bowler) return null;
  const strikerState = state.playerStates[inn.strikerId];

  if (duel.lastStrikerId !== inn.strikerId) {
    duel.lastLengths = [];
    duel.lastStrikerId = inn.strikerId;
  }

  const phase = getPhase(inn.legalBalls);
  const dewActive = state.inningsNum === 2 && duel.dewInSecondInnings;
  const ballsRemaining = state.rules.maxOvers * 6 - inn.legalBalls;
  const rrr = (inn.target !== null && ballsRemaining > 0)
    ? ((inn.target - inn.runs) / ballsRemaining) * 6
    : null;

  const composure = getBowlerComposure(duel, bowler.id);
  const eyeIn = strikerState?.eyeIn || 0;

  const mods = typeof getModifiers === 'function'
    ? getModifiers({ state, inn, striker, nonStriker, bowler, phase, dewActive, rrr, eyeIn, duel })
    : {};

  // Detect bowler setup: 2 identical lengths followed by a change of length
  const recent2 = duel.lastLengths.slice(-2);
  const setupReady = recent2.length === 2 && recent2[0] === recent2[1];

  const stage1 = resolveStage1Bowler({
    bowler,
    phase,
    plan: tactics.bowlingPlan || 'AUTO',
    bowlingIntent: tactics.bowlingIntent || 'BALANCED',
    dewActive,
    composure,
    pitchType: state.venue?.pitchType || 'balanced',
    rng,
    mods,
  });

  const setupBonus = setupReady && stage1.actualLength !== recent2[0];

  const stage2 = resolveStage2Batter({
    batter: striker,
    eyeIn,
    battingIntent: tactics.battingIntent || 'BALANCED',
    phase,
    rrr,
    consecutiveDots: duel.consecutiveDots,
    isFreeHit: inn.isFreeHit,
    stage1,
    rng,
    mods,
  });

  const stage3 = resolveStage3Contact({
    batter: striker,
    bowler,
    eyeIn,
    stage1,
    stage2,
    pitchType: state.venue?.pitchType || 'balanced',
    dewActive,
    setupBonus,
    rng,
    mods,
  });

  const stage4 = resolveStage4Field({
    batter: striker,
    bowler,
    bowlingXI,
    venue: state.venue,
    fieldPreset: tactics.fieldPreset || 'RING',
    isFreeHit: inn.isFreeHit,
    stage1,
    stage2,
    stage3,
    dewActive,
    rng,
    mods,
  });

  const event = applyDelivery(state, {
    bowlerId: bowler.id,
    extraType: stage4.extraType,
    batterRuns: stage4.batterRuns,
    extraRuns: stage4.extraRuns,
    wicket: stage4.wicket,
    delivery: {
      type: stage1.deliveryType,
      intendedLine: stage1.intendedLine,
      actualLength: stage1.actualLength,
      executionQuality: stage1.executionQuality,
      isSpinner: stage1.isSpinner,
      dewActive,
      setupBonus,
    },
    batting: {
      intent: stage2.intent,
      shot: stage2.shot,
      contact: stage3.contact,
      zone: stage3.zone,
      elevation: stage3.elevation,
    },
    fielding: stage4.fielding,
  });

  event.activeSynergies = mods?.activeSynergies || [];

  // Update short-term duel memory
  duel.lastLengths.push(stage1.actualLength);
  if (duel.lastLengths.length > 4) duel.lastLengths.shift();

  if (event.runs.total === 0 && !event.wicket) {
    duel.consecutiveDots += 1;
    duel.bowlerComposure[bowler.id] = clamp(composure + 2, 20, 95);
  } else if (event.wicket) {
    duel.consecutiveDots = 0;
    duel.bowlerComposure[bowler.id] = clamp(composure + 10, 20, 95);
  } else if (event.runs.batter >= 4) {
    duel.consecutiveDots = 0;
    const drop = event.runs.batter === 6 ? 7 : 4;
    duel.bowlerComposure[bowler.id] = clamp(composure - drop - (mods?.extraComposureDrop || 0), 20, 95);
  } else {
    duel.consecutiveDots = 0;
  }

  return event;
}

/**
 * Simulates a full 2-innings match deterministically using a single seeded PRNG.
 */
function simulateMatch(config, getModifiers = evaluateMatchModifiers) {
  const state = createMatchState(config);
  const rng = createRng(config.seed || 'default-seed');

  while (!state.innings[1].isComplete) {
    simulateNextBall(state, rng, config.tactics || {}, getModifiers);
  }

  startSecondInnings(state);

  while (!state.innings[2].isComplete) {
    simulateNextBall(state, rng, config.tactics || {}, getModifiers);
  }

  finalizeMatch(state);
  return state;
}

module.exports = {
  WAGON_ZONES,
  chooseAutoBowler,
  simulateNextBall,
  simulateMatch,
  ensureDuelState,
  getPhase,
};
