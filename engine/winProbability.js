/**
 * Venue-calibrated Win Probability calculator and drama-scaled ball pacing helper.
 */

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function calculateWinProbability({
  inningsNum,
  runs,
  wickets,
  legalBalls,
  target = null,
  venue = null,
  maxOvers = 20,
  maxWickets = 10,
  dewActive = false,
}) {
  const parScore = venue?.parScore || 175;
  const maxBalls = maxOvers * 6;
  const oversBowled = legalBalls / 6;
  const oversLeft = Math.max(0, (maxBalls - legalBalls) / 6);
  const wicketsLeft = Math.max(0, maxWickets - wickets);

  if (inningsNum === 1) {
    if (wicketsLeft === 0 || oversLeft === 0) {
      const diff = runs - parScore;
      const batProb = clamp(50 + diff * 0.75, 5, 95);
      return { batting: Math.round(batProb), bowling: Math.round(100 - batProb) };
    }
    const parPerOver = parScore / maxOvers;
    const projected = runs + oversLeft * parPerOver * (0.35 + 0.65 * (wicketsLeft / maxWickets));
    const batProb = clamp(50 + (projected - parScore) * 0.45 - wickets * 2.0, 5, 95);
    return { batting: Math.round(batProb), bowling: Math.round(100 - batProb) };
  }

  // Innings 2 chase
  const runsNeeded = (target || parScore + 1) - runs;
  if (runsNeeded <= 0) return { batting: 100, bowling: 0 };
  if (wicketsLeft === 0 || oversLeft === 0) return { batting: 0, bowling: 100 };

  const rrr = runsNeeded / oversLeft;
  const parRrr = (parScore / maxOvers) + (dewActive ? 0.6 : 0);
  const lateWeight = oversLeft <= 4 ? 16 : 11.5;
  const wicketWeight = oversLeft <= 4 ? 9 : 6.5;

  const batProb = clamp(
    50 - (rrr - parRrr) * lateWeight + (wicketsLeft - 5) * wicketWeight,
    1,
    99
  );
  return { batting: Math.round(batProb), bowling: Math.round(100 - batProb) };
}

/**
 * Adaptive drama-scaled ball delay in milliseconds based on host speed mode.
 * Modes: '0.5x' (Slow) | '1x' (Broadcast Pace) | '2x' (Fast Forward) | 'over' | 'instant'
 */
function getBallDelayMs(event, speedMode = '1x', milestones = []) {
  if (speedMode === 'instant') return 0;
  if (speedMode === 'over') return event.isOverComplete ? 900 : 0;

  let base = 1600;
  if (event.wicket || (milestones && milestones.length > 0)) {
    base = 3600;
  } else if (event.runs && event.runs.batter >= 4) {
    base = 2600;
  }

  if (speedMode === '0.5x') return Math.round(base * 1.75);
  return speedMode === '2x' ? Math.round(base * 0.38) : base;
}

/**
 * Computes transparent next-ball outcome probabilities (0, 1-3, 4, 6, W) and trait attribution chips
 * for the live broadcast UI.
 */
function computeNextBallOdds({ striker, bowler, activeSynergies = [], tactics = {}, phase = 'middle', dewActive = false }) {
  let dot = 28;
  let rotate = 40;
  let four = 14;
  let six = 10;
  let wkt = 8;
  const impacts = [];

  const sTraits = striker?.traits || [];
  const bTraits = bowler?.traits || [];
  const synIds = (activeSynergies || []).map(s => s.id);
  const isSpin = bowler?.bowlStyle && (bowler.bowlStyle.includes('SPIN') || bowler.bowlStyle.includes('ORTHODOX') || bowler.bowlStyle.includes('WRIST'));

  if (striker?.stats?.bat) {
    six += Math.round((striker.stats.bat.pwr - 78) * 0.25);
    four += Math.round((striker.stats.bat.plc - 78) * 0.18);
    wkt -= Math.round((striker.stats.bat.con - 78) * 0.12);
  }
  if (bowler?.stats?.bowl) {
    wkt += Math.round((bowler.stats.bowl.wkt - 78) * 0.15);
    dot += Math.round((bowler.stats.bowl.ecn - 78) * 0.2);
  }

  if (sTraits.includes('DESTROYER')) { six += 4; four += 2; wkt += 2; rotate -= 3; impacts.push({ label: 'Destroyer', delta: '+4% 6s, +2% W', good: true }); }
  if (sTraits.includes('SHEET_ANCHOR')) { wkt -= 3; rotate += 5; six -= 3; impacts.push({ label: 'Sheet Anchor', delta: '-3% W, +5% 1-3s', good: true }); }
  if (sTraits.includes('POWERPLAY_ENFORCER') && phase === 'powerplay') { four += 3; six += 2; dot -= 3; impacts.push({ label: 'PP Enforcer', delta: '+3% 4s, +2% 6s', good: true }); }
  if (sTraits.includes('DEATH_FINISHER') && phase === 'death') { six += 4; four += 2; dot -= 3; impacts.push({ label: 'Death Finisher', delta: '+4% 6s, +2% 4s', good: true }); }
  if (sTraits.includes('SPIN_BASHER') && isSpin) { six += 3; four += 3; wkt -= 2; impacts.push({ label: 'Spin Basher', delta: '+6% Boundaries vs Spin', good: true }); }
  if (sTraits.includes('UNORTHODOX_360')) { four += 2; wkt += 1; impacts.push({ label: '360° Unorthodox', delta: '+2% 4s, +1% W', good: true }); }

  if (bTraits.includes('NEW_BALL_SWING') && phase === 'powerplay') { wkt += 3; dot += 3; four -= 2; impacts.push({ label: 'New-Ball Swing', delta: '+3% W, +3% Dots', good: false }); }
  if (bTraits.includes('DEATH_SPECIALIST') && phase === 'death') { six -= 4; wkt += 2; dot += 3; impacts.push({ label: 'Death Specialist', delta: '-4% 6s, +2% W', good: false }); }
  if (bTraits.includes('CHOKE_ARTIST') && phase === 'middle') { dot += 4; four -= 2; impacts.push({ label: 'Choke Artist', delta: '+4% Dots, -2% 4s', good: false }); }
  if (bTraits.includes('EXPRESS_PACE')) { wkt += 2; impacts.push({ label: 'Express Pace', delta: '+2% W threat', good: false }); }
  if (bTraits.includes('PARTNERSHIP_BREAKER')) { wkt += 2; four += 1; impacts.push({ label: 'Partnership Breaker', delta: '+2% W, +1% 4s', good: false }); }

  if (synIds.includes('FIRE_AND_ICE')) { wkt -= 2; rotate += 2; impacts.push({ label: 'Fire & Ice', delta: '-2% W risk', good: true }); }
  if (synIds.includes('BLITZKRIEG')) { six += 2; four += 1; impacts.push({ label: 'Blitzkrieg', delta: '+3% Boundaries', good: true }); }
  if (synIds.includes('DEATH_LOCK')) { six -= 3; impacts.push({ label: 'Death Lock', delta: '-3% 6s', good: false }); }
  if (synIds.includes('COLLAPSE_PENALTY')) { wkt += 3; impacts.push({ label: 'Collapse Penalty', delta: '+3% W risk', good: false }); }
  if (dewActive && isSpin) { four += 2; dot -= 3; impacts.push({ label: 'Dew Factor', delta: 'Wet ball hurts spin', good: true }); }

  if (tactics.battingIntent === 'ATTACK') { six += 3; four += 2; wkt += 2; dot -= 4; rotate -= 3; }
  else if (tactics.battingIntent === 'CONSOLIDATE') { six -= 4; four -= 3; wkt -= 3; rotate += 6; dot += 4; }

  if (tactics.fieldPreset === 'BOUNDARY_RIDERS') { four -= 3; six -= 2; rotate += 5; }
  else if (tactics.fieldPreset === 'ATTACKING') { wkt += 3; four += 3; rotate -= 4; dot -= 2; }

  const raw = [
    Math.max(6, dot),
    Math.max(12, rotate),
    Math.max(4, four),
    Math.max(3, six),
    Math.max(3, wkt),
  ];
  const total = raw.reduce((a, b) => a + b, 0);
  const pct = raw.map(v => Math.round((v / total) * 100));
  pct[1] += 100 - pct.reduce((a, b) => a + b, 0);

  return { dot: pct[0], rotate: pct[1], four: pct[2], six: pct[3], wkt: pct[4], impacts };
}

module.exports = {
  calculateWinProbability,
  getBallDelayMs,
  computeNextBallOdds,
};
