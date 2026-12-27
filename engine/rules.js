/**
 * T20 Cricket Rules Engine: overs formatting, extras/free-hit rules,
 * legal bowler eligibility, exact NRR math, and Player of the Match.
 */

const FREE_HIT_ALLOWED_DISMISSALS = new Set(['run out']);

function formatOvers(legalBalls) {
  const safe = Math.max(0, Math.floor(legalBalls || 0));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

function legalBallsToDecimalOvers(legalBalls) {
  return Math.max(0, Math.floor(legalBalls || 0)) / 6;
}

function calculateInningsOversForNRR({ legalBalls, isAllOut, maxOvers = 20 }) {
  if (isAllOut) return maxOvers;
  return legalBallsToDecimalOvers(legalBalls);
}

function calculateNRR({ forRuns, forOversDecimal, againstRuns, againstOversDecimal }) {
  if (!forOversDecimal || !againstOversDecimal) return 0;
  return (forRuns / forOversDecimal) - (againstRuns / againstOversDecimal);
}

function isDismissalAllowedOnFreeHit(dismissalType) {
  if (!dismissalType) return true;
  return FREE_HIT_ALLOWED_DISMISSALS.has(String(dismissalType).toLowerCase().trim());
}

function isBowlerProfile(playerDna) {
  if (!playerDna) return false;
  if (playerDna.role === 'BOWL' || playerDna.role === 'AR') return true;
  // Exclude pure batters with occasional part-time bowling (wkt < 60) from primary bowler pool
  if (playerDna.bowlStyle && playerDna.bowlStyle !== 'NONE') {
    const wkt = playerDna.stats?.bowl?.wkt || 0;
    const ecn = playerDna.stats?.bowl?.ecn || 0;
    return wkt >= 60 || ecn >= 64;
  }
  return false;
}

/**
 * Official IPL Impact Player Overseas Rule:
 * - Starting Playing XI can have at most 4 overseas players.
 * - An overseas Impact Sub can ONLY be activated if the team named fewer than 4 overseas players in their starting XI.
 */
function canActivateImpactSub({ startingXI = [], subInDna }) {
  if (!subInDna) return { allowed: false, reason: 'Invalid Impact Sub player' };
  const startingOverseas = startingXI.filter(p => p && p.overseas).length;
  if (subInDna.overseas && startingOverseas >= 4) {
    return {
      allowed: false,
      reason: 'IPL Rule: Cannot bring in an overseas Impact Sub when starting XI already has 4 overseas players.',
    };
  }
  return { allowed: true, reason: null };
}

/**
 * Returns eligible bowlers derived from player DNA profiles (never hardcoded lineup slots).
 * Enforces maxOversPerBowler and no consecutive overs.
 */
function getEligibleBowlers(bowlingXI, bowlerLegalBallsMap = {}, lastBowlerId = null, maxOversPerBowler = 4) {
  const maxBalls = maxOversPerBowler * 6;
  const naturalBowlers = bowlingXI.filter(isBowlerProfile);
  const pool = naturalBowlers.length >= 5
    ? naturalBowlers
    : [...bowlingXI].sort((a, b) => {
        const bowlA = (a.stats?.bowl?.wkt || 0) + (a.stats?.bowl?.ecn || 0);
        const bowlB = (b.stats?.bowl?.wkt || 0) + (b.stats?.bowl?.ecn || 0);
        return bowlB - bowlA;
      }).slice(0, Math.min(6, bowlingXI.length));

  const strict = pool.filter(p => {
    const balls = bowlerLegalBallsMap[p.id] || 0;
    return balls < maxBalls && p.id !== lastBowlerId;
  });
  if (strict.length > 0) return strict;

  // Fallback if a custom short XI exhausted the primary pool
  const anyUnderCap = bowlingXI.filter(p => {
    const balls = bowlerLegalBallsMap[p.id] || 0;
    return balls < maxBalls && p.id !== lastBowlerId;
  });
  if (anyUnderCap.length > 0) return anyUnderCap;

  return bowlingXI.filter(p => p.id !== lastBowlerId);
}

/**
 * Deterministic Player of the Match (MVP) calculation derived strictly from final match stats.
 */
function calculatePlayerOfTheMatch(matchState) {
  const candidates = new Map();

  function ensure(playerId, name, team) {
    if (!candidates.has(playerId)) {
      candidates.set(playerId, {
        playerId,
        name,
        team,
        points: 0,
        runs: 0,
        balls: 0,
        wickets: 0,
        runsConceded: 0,
        legalBallsBowled: 0,
      });
    }
    return candidates.get(playerId);
  }

  for (const innNum of [1, 2]) {
    const inn = matchState.innings?.[innNum];
    if (!inn) continue;

    for (const [pid, b] of Object.entries(inn.batters || {})) {
      if (!b.batted && b.runs === 0 && b.balls === 0) continue;
      const c = ensure(pid, b.name, inn.battingTeam);
      c.runs += b.runs;
      c.balls += b.balls;

      let batPts = b.runs * 1.0 + b.fours * 1.5 + b.sixes * 2.5;
      if (b.runs >= 100) batPts += 25;
      else if (b.runs >= 50) batPts += 15;
      if (b.balls >= 10) {
        const sr = (b.runs / b.balls) * 100;
        if (sr >= 170) batPts += 12;
        else if (sr >= 140) batPts += 6;
        else if (sr < 90) batPts -= 6;
      }
      c.points += batPts;
    }

    for (const [pid, bw] of Object.entries(inn.bowlers || {})) {
      if (bw.legalBalls === 0 && bw.wickets === 0) continue;
      const c = ensure(pid, bw.name, inn.bowlingTeam);
      c.wickets += bw.wickets;
      c.runsConceded += bw.runsConceded;
      c.legalBallsBowled += bw.legalBalls;

      let bowlPts = bw.wickets * 24 + bw.maidens * 10;
      if (bw.wickets >= 5) bowlPts += 25;
      else if (bw.wickets >= 3) bowlPts += 12;
      if (bw.legalBalls >= 12) {
        const econ = bw.runsConceded / (bw.legalBalls / 6);
        if (econ <= 6.0) bowlPts += 12;
        else if (econ <= 7.5) bowlPts += 6;
        else if (econ >= 11.0) bowlPts -= 6;
      }
      c.points += bowlPts;
    }
  }

  let best = null;
  for (const c of candidates.values()) {
    const winBonus = matchState.winner && c.team === matchState.winner ? 5 : 0;
    const total = Math.round((c.points + winBonus) * 10) / 10;
    if (!best || total > best.points || (total === best.points && c.playerId < best.playerId)) {
      const parts = [];
      if (c.runs > 0 || c.balls > 0) parts.push(`${c.runs}(${c.balls})`);
      if (c.legalBallsBowled > 0 || c.wickets > 0) parts.push(`${c.wickets}/${c.runsConceded}`);
      best = {
        playerId: c.playerId,
        name: c.name,
        team: c.team,
        points: total,
        summary: parts.join(' & ') || 'Match impact',
      };
    }
  }

  return best;
}

module.exports = {
  formatOvers,
  legalBallsToDecimalOvers,
  calculateInningsOversForNRR,
  calculateNRR,
  isDismissalAllowedOnFreeHit,
  isBowlerProfile,
  canActivateImpactSub,
  getEligibleBowlers,
  calculatePlayerOfTheMatch,
};
