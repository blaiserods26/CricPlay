/**
 * Player Traits & Chemistry/Synergy Evaluator.
 * Traits modify decisions, matchups, and execution with built-in counters.
 * Synergies activate conditionally and are capped by a synergy budget.
 */

function hasTrait(player, trait) {
  return Boolean(player && Array.isArray(player.traits) && player.traits.includes(trait));
}

function isSpinner(player) {
  const s = player?.bowlStyle || '';
  return s.includes('SPIN') || s.includes('ORTHODOX') || s.includes('WRIST');
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Evaluates all active batting/bowling traits and partnership/unit synergies for a single delivery.
 */
function evaluateMatchModifiers({ state, inn, striker, nonStriker, bowler, phase, dewActive, rrr, eyeIn }) {
  let aggressionDelta = 0;
  let contactDelta = 0;
  let bowlerExecDelta = 0;
  let wicketMult = 1.0;
  let fourMult = 1.0;
  let sixMult = 1.0;
  let extraComposureDrop = 0;
  const activeSynergies = [];

  const overNum = Math.floor((inn?.legalBalls || 0) / 6) + 1;
  const bowlerIsSpinner = isSpinner(bowler);
  const battingXI = state?.squads?.[inn?.battingTeam] || [];
  const bowlingXI = state?.squads?.[inn?.bowlingTeam] || [];

  // ─── Unit & Partnership Synergies ───
  const hasDeathLock = phase === 'death' &&
    bowlingXI.some(p => hasTrait(p, 'DEATH_SPECIALIST')) &&
    bowlingXI.some(p => hasTrait(p, 'PARTNERSHIP_BREAKER'));

  // 1. Blitzkrieg
  const strikerAggressive = hasTrait(striker, 'DESTROYER') || hasTrait(striker, 'POWERPLAY_ENFORCER');
  const nonStrikerAggressive = hasTrait(nonStriker, 'DESTROYER') || hasTrait(nonStriker, 'POWERPLAY_ENFORCER');
  if (strikerAggressive && nonStrikerAggressive) {
    activeSynergies.push({ id: 'BLITZKRIEG', name: 'Blitzkrieg', type: 'batting' });
    aggressionDelta += 5;
    extraComposureDrop += 4;
  }

  // 2. Fire & Ice
  const strikerIsAnchor = hasTrait(striker, 'SHEET_ANCHOR');
  const nonStrikerIsAnchor = hasTrait(nonStriker, 'SHEET_ANCHOR');
  const strikerIsFinisherOrDestroyer = hasTrait(striker, 'DESTROYER') || hasTrait(striker, 'DEATH_FINISHER');
  const nonStrikerIsFinisherOrDestroyer = hasTrait(nonStriker, 'DESTROYER') || hasTrait(nonStriker, 'DEATH_FINISHER');
  if ((strikerIsAnchor && nonStrikerIsFinisherOrDestroyer) || (nonStrikerIsAnchor && strikerIsFinisherOrDestroyer)) {
    activeSynergies.push({ id: 'FIRE_AND_ICE', name: 'Fire & Ice', type: 'batting' });
    if (strikerIsFinisherOrDestroyer) {
      wicketMult *= 0.86;
      contactDelta += 3;
    }
  }

  // 3. Left-Right Disruption
  if (striker && nonStriker && striker.hand !== nonStriker.hand) {
    activeSynergies.push({ id: 'LEFT_RIGHT_DISRUPTION', name: 'Left-Right Disruption', type: 'batting' });
    bowlerExecDelta -= 4;
  }

  // 4. Collapse Penalty (Anti-Synergy)
  const aggressiveCount = battingXI.filter(p => hasTrait(p, 'DESTROYER') || hasTrait(p, 'POWERPLAY_ENFORCER')).length;
  const anchorCount = battingXI.filter(p => hasTrait(p, 'SHEET_ANCHOR')).length;
  const ppWickets = (inn?.fallOfWickets || []).filter(f => f.legalBalls <= 36).length;
  if (aggressiveCount >= 4 && anchorCount === 0 && ppWickets >= 2 && overNum <= 8) {
    activeSynergies.push({ id: 'COLLAPSE_PENALTY', name: 'Collapse Penalty', type: 'anti_synergy' });
    wicketMult *= 1.22;
    contactDelta -= 5;
  }

  // 5. Twin Threat
  const openingPacers = bowlingXI.filter(p => hasTrait(p, 'NEW_BALL_SWING') || hasTrait(p, 'EXPRESS_PACE')).length;
  if (phase === 'powerplay' && openingPacers >= 2) {
    activeSynergies.push({ id: 'TWIN_THREAT', name: 'Twin Threat', type: 'bowling' });
    bowlerExecDelta += 4;
    wicketMult *= 1.12;
  }

  // 6. The Spin Chokehold
  const chokeCount = bowlingXI.filter(p => hasTrait(p, 'CHOKE_ARTIST')).length;
  const recentOvers = (inn?.overs || []).slice(-2);
  const twoTightOvers = recentOvers.length === 2 && recentOvers.every(o => o.runsThisOver < 6);
  if (phase === 'middle' && chokeCount >= 2 && twoTightOvers) {
    activeSynergies.push({ id: 'SPIN_CHOKEHOLD', name: 'The Spin Chokehold', type: 'bowling' });
    wicketMult *= 1.22;
    contactDelta -= 4;
  }

  // 7. Death Lock
  if (hasDeathLock) {
    activeSynergies.push({ id: 'DEATH_LOCK', name: 'Death Lock', type: 'bowling' });
    sixMult *= 0.84;
  }

  // ─── Batting Traits ───
  if (hasTrait(striker, 'DESTROYER')) {
    aggressionDelta += 16;
    sixMult *= 1.28;
    fourMult *= 1.12;
    wicketMult *= 1.18;
    if (hasTrait(bowler, 'DEATH_SPECIALIST') && phase === 'death') {
      contactDelta -= 6;
    }
  }

  if (hasTrait(striker, 'SHEET_ANCHOR')) {
    aggressionDelta -= 14;
    wicketMult *= 0.72;
    sixMult *= 0.74;
    contactDelta += 6;
    if (rrr !== null && rrr > 12) {
      aggressionDelta -= 6;
    }
  }

  if (hasTrait(striker, 'POWERPLAY_ENFORCER')) {
    if (phase === 'powerplay') {
      aggressionDelta += 12;
      contactDelta += 6;
      fourMult *= 1.18;
      sixMult *= 1.15;
    } else if (bowlerIsSpinner) {
      contactDelta -= 6;
      wicketMult *= 1.12;
    }
  }

  if (hasTrait(striker, 'DEATH_FINISHER')) {
    if (phase === 'death' || (rrr !== null && rrr > 9.5)) {
      if (!hasDeathLock) {
        aggressionDelta += 14;
        contactDelta += 7;
        sixMult *= 1.25;
        fourMult *= 1.15;
      }
    } else if (overNum < 10) {
      contactDelta -= 6;
      wicketMult *= 1.16;
    }
  }

  if (hasTrait(striker, 'SPIN_BASHER')) {
    if (bowlerIsSpinner) {
      aggressionDelta += 10;
      contactDelta += 8;
      sixMult *= 1.24;
      fourMult *= 1.18;
      wicketMult *= 0.82;
    } else if (hasTrait(bowler, 'EXPRESS_PACE')) {
      contactDelta -= 7;
      wicketMult *= 1.20;
    }
  }

  if (hasTrait(striker, 'UNORTHODOX_360')) {
    fourMult *= 1.14;
    wicketMult *= 1.12;
  }

  // ─── Bowling Traits ───
  if (hasTrait(bowler, 'NEW_BALL_SWING')) {
    if (phase === 'powerplay') {
      bowlerExecDelta += 8;
      contactDelta -= 6;
      wicketMult *= 1.22;
    } else if (overNum > 12) {
      bowlerExecDelta -= 6;
      fourMult *= 1.15;
      sixMult *= 1.15;
    }
  }

  if (hasTrait(bowler, 'DEATH_SPECIALIST')) {
    if (phase === 'death') {
      bowlerExecDelta += 12;
      contactDelta -= 7;
      wicketMult *= 1.18;
      sixMult *= 0.80;
    }
  }

  if (hasTrait(bowler, 'CHOKE_ARTIST')) {
    if (phase === 'middle') {
      bowlerExecDelta += 9;
      contactDelta -= 6;
      fourMult *= 0.86;
    }
    if (dewActive) {
      bowlerExecDelta -= 10;
      contactDelta += 5;
    }
  }

  if (hasTrait(bowler, 'EXPRESS_PACE')) {
    if (striker?.role === 'BOWL') {
      contactDelta -= 7;
      wicketMult *= 1.24;
    }
    bowlerExecDelta -= 3; // slight wide/boundary risk on misses
  }

  if (hasTrait(bowler, 'PARTNERSHIP_BREAKER')) {
    if (eyeIn >= 20) {
      wicketMult *= 1.32;
      contactDelta -= 5;
    }
    fourMult *= 1.10;
    sixMult *= 1.08;
  }

  // Cap total synergy/trait multipliers to prevent runaway stacking
  return {
    aggressionDelta: clamp(aggressionDelta, -25, 28),
    contactDelta: clamp(contactDelta, -16, 16),
    bowlerExecDelta: clamp(bowlerExecDelta, -18, 18),
    wicketMult: clamp(wicketMult, 0.55, 1.75),
    fourMult: clamp(fourMult, 0.65, 1.45),
    sixMult: clamp(sixMult, 0.55, 1.55),
    extraComposureDrop,
    activeSynergies,
    deliveryWeightAdjust(weights) {
      if (hasTrait(bowler, 'DEATH_SPECIALIST') && phase === 'death' && !bowlerIsSpinner) {
        weights.yorker = (weights.yorker || 0) + 22;
        weights.wide_yorker = (weights.wide_yorker || 0) + 18;
      }
      if (hasTrait(bowler, 'EXPRESS_PACE') && !bowlerIsSpinner) {
        weights.bouncer = (weights.bouncer || 0) + 18;
      }
    },
    shotWeightAdjust(shotWeights, stage1) {
      if (hasTrait(striker, 'UNORTHODOX_360')) {
        shotWeights.scoop_360 = (shotWeights.scoop_360 || 0) + 22;
      }
      if (hasTrait(striker, 'DESTROYER') && (stage1.actualLength === 'slot_full' || stage1.actualLength === 'full_toss')) {
        shotWeights.lofted_slog = (shotWeights.lofted_slog || 0) + 28;
      }
    },
  };
}

/**
 * Computes private synergy previews unlocked if a team drafts `candidate` onto `currentRoster`.
 * Used by the Auction UI and AI auto-bidders.
 */
function getSynergyPreviewsForCandidate(currentRoster, candidate) {
  const previews = [];
  if (!candidate || !Array.isArray(currentRoster)) return previews;

  const roster = currentRoster.filter(Boolean);

  if (hasTrait(candidate, 'DESTROYER') || hasTrait(candidate, 'POWERPLAY_ENFORCER')) {
    const partner = roster.find(p => hasTrait(p, 'DESTROYER') || hasTrait(p, 'POWERPLAY_ENFORCER'));
    if (partner) previews.push(`Unlocks Blitzkrieg with ${partner.name}`);
  }

  if (hasTrait(candidate, 'SHEET_ANCHOR')) {
    const partner = roster.find(p => hasTrait(p, 'DESTROYER') || hasTrait(p, 'DEATH_FINISHER'));
    if (partner) previews.push(`Unlocks Fire & Ice with ${partner.name}`);
  } else if (hasTrait(candidate, 'DESTROYER') || hasTrait(candidate, 'DEATH_FINISHER')) {
    const anchor = roster.find(p => hasTrait(p, 'SHEET_ANCHOR'));
    if (anchor) previews.push(`Unlocks Fire & Ice with ${anchor.name}`);
  }

  if (hasTrait(candidate, 'NEW_BALL_SWING') || hasTrait(candidate, 'EXPRESS_PACE')) {
    const pacer = roster.find(p => hasTrait(p, 'NEW_BALL_SWING') || hasTrait(p, 'EXPRESS_PACE'));
    if (pacer) previews.push(`Unlocks Twin Threat with ${pacer.name}`);
  }

  if (hasTrait(candidate, 'CHOKE_ARTIST')) {
    const choke = roster.find(p => hasTrait(p, 'CHOKE_ARTIST'));
    if (choke) previews.push(`Unlocks Spin Chokehold with ${choke.name}`);
  }

  if (hasTrait(candidate, 'DEATH_SPECIALIST')) {
    const pb = roster.find(p => hasTrait(p, 'PARTNERSHIP_BREAKER'));
    if (pb) previews.push(`Unlocks Death Lock with ${pb.name}`);
  } else if (hasTrait(candidate, 'PARTNERSHIP_BREAKER')) {
    const ds = roster.find(p => hasTrait(p, 'DEATH_SPECIALIST'));
    if (ds) previews.push(`Unlocks Death Lock with ${ds.name}`);
  }

  return previews;
}

module.exports = {
  evaluateMatchModifiers,
  getSynergyPreviewsForCandidate,
  hasTrait,
};
