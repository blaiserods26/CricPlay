const { createRng } = require('./rng');
const { getCuratedPlayers } = require('./playerResolver');
const { getSynergyPreviewsForCandidate, hasTrait } = require('./chemistry');
const { isBowlerProfile } = require('./rules');

const SET_ORDER = [
  'MARQUEE',
  'BATTERS',
  'ALL_ROUNDERS',
  'WICKETKEEPERS',
  'PACERS',
  'SPINNERS',
  'BUDGET_STEALS',
];

function roundCr(val) {
  return Math.round(val * 100) / 100;
}

function getBidIncrement(currentBidCr) {
  if (currentBidCr < 2.0) return 0.2;
  if (currentBidCr < 5.0) return 0.25;
  if (currentBidCr < 10.0) return 0.5;
  return 1.0;
}

function shuffleWithRng(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createAuctionState({
  roomId = 'local',
  seed = 'auction-seed',
  teams = [], // [{ id, name, isAI }]
  config = {},
  playerPool = null,
}) {
  const rng = createRng(seed);
  // Official IPL Auction defaults (configurable per room)
  const minSquad = config.minSquad ?? 18;
  const maxSquad = config.maxSquad ?? 25;
  const skipMinSquad = config.skipMinSquad ?? Math.min(15, minSquad);
  const rules = {
    purseCr: config.purseCr ?? 120,
    minSquad,
    maxSquad,
    skipMinSquad,
    maxOverseas: config.maxOverseas ?? 8,
    maxOverseasXI: config.maxOverseasXI ?? 4,
    minBasePriceCr: config.minBasePriceCr ?? 0.5,
    initialClockSec: config.initialClockSec ?? 10,
    bidResetClockSec: config.bidResetClockSec ?? 6,
  };

  const sourcePool = playerPool || getCuratedPlayers();
  const orderedQueue = [];
  for (const setName of SET_ORDER) {
    const inSet = sourcePool.filter(p => p.set === setName);
    orderedQueue.push(...shuffleWithRng(inSet, rng));
  }

  const teamStates = {};
  for (const t of teams) {
    teamStates[t.id] = {
      id: t.id,
      name: t.name,
      isAI: Boolean(t.isAI),
      purseCr: rules.purseCr,
      roster: [],
      overseasCount: 0,
    };
  }

  return {
    roomId,
    seed,
    rules,
    status: 'active', // 'active' | 'accelerated' | 'completed'
    completionReason: null,
    queue: orderedQueue,
    queueIdx: 0,
    unsold: [],
    soldLog: [],
    soldPlayerIds: new Set(),
    readyToFinishTeamIds: [],
    teams: teamStates,
    currentLot: null,
    eventLog: [],
    sequence: 0,
  };
}

function getMaxAllowedBid(auction, teamId, player = null) {
  const team = auction.teams[teamId];
  if (!team) return 0;
  const { maxSquad, minSquad, maxOverseas, minBasePriceCr } = auction.rules;

  if (team.roster.length >= maxSquad) return 0;
  if (player && player.overseas && team.overseasCount >= maxOverseas) return 0;

  const openMandatorySlots = Math.max(1, minSquad - team.roster.length);
  const reserve = Math.max(0, (openMandatorySlots - 1) * minBasePriceCr);
  return Math.max(0, roundCr(team.purseCr - reserve));
}

function getSkipMinSquad(auction) {
  return auction.rules?.skipMinSquad ?? Math.min(15, auction.rules?.minSquad ?? 18);
}

function getRemainingFuturePlayers(auction) {
  const remaining = [];
  for (let i = auction.queueIdx; i < auction.queue.length; i++) {
    const p = auction.queue[i];
    if (p && !auction.soldPlayerIds.has(p.id)) remaining.push(p);
  }
  if (auction.status === 'active') {
    for (const p of (auction.unsold || [])) {
      if (p && !auction.soldPlayerIds.has(p.id)) remaining.push(p);
    }
  }
  return remaining;
}

function canTeamBidAnyRemaining(auction, teamId, { includeCurrentLot = true } = {}) {
  const team = auction.teams[teamId];
  if (!team) return false;
  if (team.roster.length >= auction.rules.maxSquad) return false;

  if (includeCurrentLot && auction.currentLot) {
    const lot = auction.currentLot;
    if (lot.highestBidderId === teamId) return true;
    if (!lot.passedTeamIds.includes(teamId)) {
      const required = getRequiredNextBid(lot);
      if (getMaxAllowedBid(auction, teamId, lot.player) >= required) return true;
    }
  }

  const futurePlayers = getRemainingFuturePlayers(auction);
  for (const p of futurePlayers) {
    if (getMaxAllowedBid(auction, teamId, p) >= p.basePriceCr) return true;
  }
  return false;
}

function canAnyTeamBidRemaining(auction, { includeCurrentLot = true } = {}) {
  return Object.keys(auction.teams).some(teamId =>
    canTeamBidAnyRemaining(auction, teamId, { includeCurrentLot })
  );
}

function openNextLot(auction) {
  if (auction.status === 'completed') return null;

  while (auction.queueIdx < auction.queue.length && auction.soldPlayerIds.has(auction.queue[auction.queueIdx].id)) {
    auction.queueIdx++;
  }

  if (auction.queueIdx >= auction.queue.length) {
    // Move to accelerated unsold round once
    if (auction.status === 'active' && auction.unsold.length > 0) {
      auction.status = 'accelerated';
      auction.queue = auction.unsold;
      auction.unsold = [];
      auction.queueIdx = 0;
    } else {
      auction.status = 'completed';
      auction.completionReason = auction.completionReason || 'pool_exhausted';
      auction.currentLot = null;
      return null;
    }
  }

  // Auto-skip if no team has sufficient funds to bid on any remaining player
  const remainingPlayers = getRemainingFuturePlayers(auction);
  if (remainingPlayers.length > 0 && !canAnyTeamBidRemaining(auction, { includeCurrentLot: false })) {
    auction.status = 'completed';
    auction.completionReason = 'insufficient_funds';
    auction.currentLot = null;
    auction.sequence += 1;
    auction.eventLog.push({
      sequence: auction.sequence,
      type: 'auction_skipped',
      reason: 'insufficient_funds',
    });
    return null;
  }

  const player = auction.queue[auction.queueIdx++];
  auction.currentLot = {
    player,
    basePriceCr: player.basePriceCr,
    currentBidCr: 0,
    highestBidderId: null,
    passedTeamIds: [],
    clockSec: auction.rules.initialClockSec,
  };
  auction.sequence += 1;
  auction.eventLog.push({
    sequence: auction.sequence,
    type: 'lot_open',
    playerId: player.id,
    basePriceCr: player.basePriceCr,
  });
  return auction.currentLot;
}

function getRequiredNextBid(lot) {
  if (!lot) return 0;
  if (!lot.highestBidderId) return lot.basePriceCr;
  return roundCr(lot.currentBidCr + getBidIncrement(lot.currentBidCr));
}

function placeBid(auction, teamId, explicitAmount = null) {
  const lot = auction.currentLot;
  if (!lot) return { ok: false, error: 'No active lot' };
  const team = auction.teams[teamId];
  if (!team) return { ok: false, error: 'Unknown team' };
  if (lot.highestBidderId === teamId) return { ok: false, error: 'Already highest bidder' };
  if (lot.passedTeamIds.includes(teamId)) return { ok: false, error: 'Team already passed this lot' };
  if (auction.soldPlayerIds.has(lot.player.id)) return { ok: false, error: 'Player already sold' };

  const requiredBid = getRequiredNextBid(lot);
  const amount = explicitAmount !== null ? roundCr(explicitAmount) : requiredBid;
  if (amount < requiredBid) {
    return { ok: false, error: `Minimum bid is ₹${requiredBid} Cr` };
  }

  const maxAllowed = getMaxAllowedBid(auction, teamId, lot.player);
  if (amount > maxAllowed) {
    return { ok: false, error: `Exceeds max allowed bid (₹${maxAllowed} Cr)` };
  }

  lot.currentBidCr = amount;
  lot.highestBidderId = teamId;
  lot.clockSec = auction.rules.bidResetClockSec;

  // Placing a bid withdraws any active skip vote from this team so their active bid cannot be aborted
  if (auction.readyToFinishTeamIds && auction.readyToFinishTeamIds.includes(teamId)) {
    auction.readyToFinishTeamIds = auction.readyToFinishTeamIds.filter(id => id !== teamId);
  }

  auction.sequence += 1;
  const ev = {
    sequence: auction.sequence,
    type: 'bid',
    playerId: lot.player.id,
    teamId,
    amountCr: amount,
    clockSec: lot.clockSec,
  };
  auction.eventLog.push(ev);
  return { ok: true, event: ev, lot };
}

function areAllOtherEligibleTeamsPassed(auction) {
  const lot = auction.currentLot;
  if (!lot) return true;
  const required = getRequiredNextBid(lot);
  for (const team of Object.values(auction.teams)) {
    if (team.id === lot.highestBidderId) continue;
    if (lot.passedTeamIds.includes(team.id)) continue;
    if (getMaxAllowedBid(auction, team.id, lot.player) >= required) {
      return false;
    }
  }
  return true;
}

function passLot(auction, teamId) {
  const lot = auction.currentLot;
  if (!lot) return { ok: false, error: 'No active lot' };
  if (!auction.teams[teamId]) return { ok: false, error: 'Unknown team' };
  if (lot.highestBidderId === teamId) return { ok: false, error: 'Highest bidder cannot pass' };

  if (!lot.passedTeamIds.includes(teamId)) {
    lot.passedTeamIds.push(teamId);
  }

  const earlyHammer = areAllOtherEligibleTeamsPassed(auction);
  return { ok: true, earlyHammer, result: earlyHammer ? closeCurrentLot(auction) : null };
}

function closeCurrentLot(auction) {
  const lot = auction.currentLot;
  if (!lot) return null;

  let outcome;
  if (lot.highestBidderId) {
    const winner = auction.teams[lot.highestBidderId];
    if (auction.soldPlayerIds.has(lot.player.id)) {
      throw new Error(`Invariant violation: player ${lot.player.id} already sold`);
    }
    winner.purseCr = roundCr(winner.purseCr - lot.currentBidCr);
    winner.roster.push({ ...lot.player, boughtPriceCr: lot.currentBidCr });
    if (lot.player.overseas) winner.overseasCount += 1;
    auction.soldPlayerIds.add(lot.player.id);
    auction.soldLog = auction.soldLog || [];
    auction.soldLog.push({
      playerId: lot.player.id,
      playerName: lot.player.name,
      role: lot.player.role,
      overseas: lot.player.overseas,
      teamId: winner.id,
      teamName: winner.name,
      priceCr: lot.currentBidCr,
    });

    outcome = {
      type: 'sold',
      player: lot.player,
      teamId: winner.id,
      teamName: winner.name,
      priceCr: lot.currentBidCr,
    };
  } else {
    auction.unsold.push(lot.player);
    outcome = {
      type: 'unsold',
      player: lot.player,
    };
  }

  auction.sequence += 1;
  auction.eventLog.push({ sequence: auction.sequence, ...outcome, playerId: lot.player.id });
  auction.currentLot = null;

  // Auto-complete auction if every team has reached maxSquad OR no team has sufficient funds for any remaining player
  const allFull = Object.values(auction.teams).every(t => t.roster.length >= auction.rules.maxSquad);
  if (allFull) {
    auction.status = 'completed';
    auction.completionReason = 'all_squads_full';
  } else {
    const remainingPlayers = getRemainingFuturePlayers(auction);
    if (remainingPlayers.length > 0 && !canAnyTeamBidRemaining(auction, { includeCurrentLot: false })) {
      auction.status = 'completed';
      auction.completionReason = 'insufficient_funds';
      auction.sequence += 1;
      auction.eventLog.push({
        sequence: auction.sequence,
        type: 'auction_skipped',
        reason: 'insufficient_funds',
      });
    }
  }

  return outcome;
}

/**
 * Selective team-fit valuation formula for AI franchise bidders & scouting hints.
 * AI teams respect role targets, overseas caps, and franchise preferences so they pass on
 * unneeded players instead of bidding on every lot.
 */
function calculateTeamFitValue(auction, teamId, player) {
  const team = auction.teams[teamId];
  if (!team) return 0;

  const maxAllowed = getMaxAllowedBid(auction, teamId, player);
  if (maxAllowed < player.basePriceCr) return 0;

  const batAvg = (player.stats.bat.pwr + player.stats.bat.con + player.stats.bat.plc + player.stats.bat.clt) / 4;
  const bowlAvg = (player.stats.bowl.wkt + player.stats.bowl.ecn + player.stats.bowl.dth + player.stats.bowl.var) / 4;
  const peak = player.role === 'AR' ? (batAvg * 0.55 + bowlAvg * 0.55) : Math.max(batAvg, bowlAvg);

  // Count current role composition
  const wks = team.roster.filter(p => p.isWK).length;
  const spinners = team.roster.filter(p => p.bowlStyle && (p.bowlStyle.includes('SPIN') || p.bowlStyle.includes('ORTHODOX') || p.bowlStyle.includes('WRIST'))).length;
  const pacers = team.roster.filter(p => p.bowlStyle === 'FAST' || p.bowlStyle === 'FAST_MED').length;
  const batters = team.roster.filter(p => p.role === 'BAT').length;
  const allRounders = team.roster.filter(p => p.role === 'AR').length;

  const slotsNeeded = Math.max(0, auction.rules.minSquad - team.roster.length);
  const remainingLots = Math.max(1, auction.queue.length - auction.queueIdx);
  const mustFillNow = auction.status === 'accelerated' || (slotsNeeded > 0 && remainingLots <= slotsNeeded * 2);

  // Hard selectivity during normal rounds: pass if role quota is already filled (unless elite marquee star)
  const isElite = player.set === 'MARQUEE' || peak >= 84;
  if (!mustFillNow && !isElite) {
    if (player.isWK && wks >= 2) return 0;
    if (player.role === 'BAT' && batters >= 6) return 0;
    if (player.role === 'AR' && allRounders >= 4) return 0;
    if (player.role === 'BOWL' && player.bowlStyle?.includes('SPIN') && spinners >= 3) return 0;
    if (player.role === 'BOWL' && (player.bowlStyle === 'FAST' || player.bowlStyle === 'FAST_MED') && pacers >= 5) return 0;
  }

  // Deterministic franchise taste per (team, player) so different AI teams target different players
  const tasteRng = createRng(`${auction.seed}:${teamId}:${player.id}`);
  const interestRoll = tasteRng.next();
  if (!mustFillNow && !isElite && interestRoll < 0.42) {
    return 0; // AI franchise decides to skip this player and save purse
  }

  const tasteMult = 0.78 + tasteRng.next() * 0.36; // 0.78x – 1.14x
  let baseVal = player.basePriceCr + Math.max(0, (peak - 70) * 0.44);
  if (player.set === 'MARQUEE') baseVal += 3.5;

  let squadFit = 0;
  if (player.isWK && wks === 0) squadFit += 2.4;
  if (isBowlerProfile(player) && (pacers + spinners) < 5) squadFit += 1.8;
  if (player.role === 'BAT' && batters < 4) squadFit += 1.4;

  const previews = getSynergyPreviewsForCandidate(team.roster, player);
  const synergyBonus = Math.min(2.5, previews.length * 1.0);

  let redundancy = 0;
  if (player.isWK && wks >= 2) redundancy += 3.0;
  if (player.role === 'BAT' && batters >= 5) redundancy += 1.8;

  const slotsLeft = Math.max(1, auction.rules.minSquad - team.roster.length);
  const avgPerSlot = team.purseCr / slotsLeft;
  const pursePressure = avgPerSlot < 4.5 ? (4.5 - avgPerSlot) * 0.9 : 0;

  let val = roundCr((baseVal + squadFit + synergyBonus - redundancy - pursePressure) * tasteMult);
  if (mustFillNow && slotsNeeded > 0) {
    val = Math.max(val, player.basePriceCr);
  }
  return Math.min(maxAllowed, Math.max(0, val));
}

/**
 * Runs one round of AI Franchise auto-bidder decisions on the active lot.
 */
function runAiBidderStep(auction) {
  const lot = auction.currentLot;
  if (!lot) return null;

  const required = getRequiredNextBid(lot);
  let bestAi = null;
  let bestValuation = 0;

  for (const team of Object.values(auction.teams)) {
    if (!team.isAI) continue;
    if (team.id === lot.highestBidderId || lot.passedTeamIds.includes(team.id)) continue;
    const maxAllowed = getMaxAllowedBid(auction, team.id, lot.player);
    if (maxAllowed < required) {
      passLot(auction, team.id);
      continue;
    }
    const val = calculateTeamFitValue(auction, team.id, lot.player);
    if (val >= required && val > bestValuation) {
      bestValuation = val;
      bestAi = team;
    } else if (val < required) {
      passLot(auction, team.id);
    }
  }

  if (bestAi) {
    return placeBid(auction, bestAi.id, required);
  }
  return null;
}

/**
 * Post-Auction Squad Strength & Weakness Analyzer.
 */
function analyzeSquad(roster) {
  const players = roster || [];
  const wks = players.filter(p => p.isWK);
  const bowlers = players.filter(isBowlerProfile);
  const spinners = players.filter(p => p.bowlStyle && (p.bowlStyle.includes('SPIN') || p.bowlStyle.includes('ORTHODOX') || p.bowlStyle.includes('WRIST')));
  const pacers = players.filter(p => p.bowlStyle === 'FAST' || p.bowlStyle === 'FAST_MED');
  const overseas = players.filter(p => p.overseas);
  const anchors = players.filter(p => hasTrait(p, 'SHEET_ANCHOR'));
  const destroyers = players.filter(p => hasTrait(p, 'DESTROYER') || hasTrait(p, 'POWERPLAY_ENFORCER'));
  const deathBowlers = players.filter(p => hasTrait(p, 'DEATH_SPECIALIST'));
  const finishers = players.filter(p => hasTrait(p, 'DEATH_FINISHER'));

  const strengths = [];
  const weaknesses = [];

  if (destroyers.length >= 2 && anchors.length >= 1) strengths.push('Balanced batting core (Fire & Ice potential)');
  if (deathBowlers.length >= 1) strengths.push('Strong death-over bowling coverage');
  if (spinners.length >= 2 && pacers.length >= 2) strengths.push('Well-rounded pace and spin attack');
  if (finishers.length >= 2) strengths.push('Deep finishing firepower');

  if (wks.length === 0) weaknesses.push('No specialist wicketkeeper in squad');
  if (bowlers.length < 5) weaknesses.push('Short on bowling options (< 5 bowlers)');
  if (spinners.length === 0) weaknesses.push('No specialist spinner for middle overs');
  if (deathBowlers.length === 0) weaknesses.push('No specialist death bowler');
  if (destroyers.length >= 4 && anchors.length === 0) weaknesses.push('Collapse risk: high-aggression lineup with zero Sheet Anchors');

  return {
    counts: {
      total: players.length,
      wicketkeepers: wks.length,
      bowlers: bowlers.length,
      pacers: pacers.length,
      spinners: spinners.length,
      overseas: overseas.length,
    },
    strengths,
    weaknesses,
  };
}

function validatePlayingXI(xiPlayers, { maxOverseasXI = 4 } = {}) {
  const errors = [];
  if (!Array.isArray(xiPlayers) || xiPlayers.length !== 11) {
    errors.push(`Playing XI must contain exactly 11 players (got ${xiPlayers?.length || 0})`);
  }
  const overseasCount = (xiPlayers || []).filter(p => p.overseas).length;
  if (overseasCount > maxOverseasXI) {
    errors.push(`Max ${maxOverseasXI} overseas players allowed in XI (got ${overseasCount})`);
  }
  const bowlers = (xiPlayers || []).filter(isBowlerProfile).length;
  if (bowlers < 5) {
    errors.push(`Playing XI needs at least 5 bowling options (got ${bowlers})`);
  }
  const wks = (xiPlayers || []).filter(p => p.isWK).length;
  if (wks < 1) {
    errors.push('Playing XI needs at least 1 wicketkeeper');
  }
  return { valid: errors.length === 0, errors };
}

function areAllTeamsAtMinSquad(auction) {
  return Object.values(auction.teams).every(t => t.roster.length >= auction.rules.minSquad);
}

function areAllTeamsAtSkipMinSquad(auction) {
  const skipMin = getSkipMinSquad(auction);
  return Object.values(auction.teams).every(t => t.roster.length >= skipMin);
}

function getSkipAuctionStatus(auction) {
  const skipMinSquad = getSkipMinSquad(auction);
  const teams = Object.values(auction.teams);
  const allAtSkipMin = teams.every(t => t.roster.length >= skipMinSquad);
  let teamsAtSkipMinCount = 0;
  let teamsWithInsufficientFunds = 0;
  let allEligible = teams.length > 0;

  for (const t of teams) {
    const meetsMin = t.roster.length >= skipMinSquad;
    const isFull = t.roster.length >= auction.rules.maxSquad;
    const canBid = canTeamBidAnyRemaining(auction, t.id);
    if (meetsMin) teamsAtSkipMinCount++;
    if (!isFull && !canBid) teamsWithInsufficientFunds++;
    if (!meetsMin && canBid) allEligible = false;
  }

  const noTeamCanAffordAnyRemaining = teams.length > 0 && !canAnyTeamBidRemaining(auction);
  let skipReason = null;
  if (allEligible) {
    if (noTeamCanAffordAnyRemaining) skipReason = 'insufficient_funds';
    else if (allAtSkipMin) skipReason = 'min_squad';
    else skipReason = 'mixed';
  }

  return {
    skipMinSquad,
    canSkipAuction: allEligible,
    allSkipMinSquadMet: allAtSkipMin,
    noTeamCanAffordAnyRemaining,
    skipReason,
    teamsAtSkipMinCount,
    teamsWithInsufficientFunds,
  };
}

function canSkipAuction(auction) {
  return getSkipAuctionStatus(auction).canSkipAuction;
}

function toggleTeamReadyToFinish(auction, teamId) {
  const team = auction.teams[teamId];
  if (!team) return { ok: false, error: 'Unknown team' };
  if (team.isAI) return { ok: false, error: 'AI teams cannot vote to skip' };
  if (auction.status === 'completed') return { ok: false, error: 'Auction already completed' };

  const skipStatus = getSkipAuctionStatus(auction);
  if (!skipStatus.canSkipAuction) {
    return {
      ok: false,
      error: `All teams must draft at least ${skipStatus.skipMinSquad} players (or have insufficient funds to bid) first`,
    };
  }

  auction.readyToFinishTeamIds = auction.readyToFinishTeamIds || [];
  const idx = auction.readyToFinishTeamIds.indexOf(teamId);
  let voted;
  if (idx >= 0) {
    auction.readyToFinishTeamIds.splice(idx, 1);
    voted = false;
  } else {
    auction.readyToFinishTeamIds.push(teamId);
    voted = true;
  }

  const humanTeams = Object.values(auction.teams).filter(t => !t.isAI);
  const allHumansReady = humanTeams.length > 0 && humanTeams.every(t => auction.readyToFinishTeamIds.includes(t.id));
  if (allHumansReady) {
    auction.status = 'completed';
    auction.completionReason = 'collective_skip';
    auction.currentLot = null;
    auction.sequence += 1;
    auction.eventLog.push({
      sequence: auction.sequence,
      type: 'auction_skipped',
      reason: 'collective_skip',
      votedTeamIds: [...auction.readyToFinishTeamIds],
    });
  }
  return {
    ok: true,
    voted,
    allReady: allHumansReady,
    readyTeamIds: [...auction.readyToFinishTeamIds],
    humanCount: humanTeams.length,
  };
}

function getAuctionSnapshot(auction, viewingTeamId = null) {
  const lot = auction.currentLot;
  const viewingTeam = viewingTeamId ? auction.teams[viewingTeamId] : null;
  const allMinSquadMet = areAllTeamsAtMinSquad(auction);
  const skipStatus = getSkipAuctionStatus(auction);
  const readyIds = [...(auction.readyToFinishTeamIds || [])];
  const humanTeamCount = Object.values(auction.teams).filter(t => !t.isAI).length;
  return {
    roomId: auction.roomId,
    status: auction.status,
    completionReason: auction.completionReason || null,
    sequence: auction.sequence,
    rules: auction.rules,
    allMinSquadMet,
    ...skipStatus,
    humanTeamCount,
    readyToFinishTeamIds: readyIds,
    unsoldCount: auction.unsold.length,
    soldLog: [...(auction.soldLog || [])],
    unsoldLog: (auction.unsold || []).map(p => ({
      playerId: p.id,
      playerName: p.name,
      role: p.role,
      overseas: p.overseas,
      basePriceCr: p.basePriceCr,
    })),
    currentLot: lot ? {
      player: lot.player,
      basePriceCr: lot.basePriceCr,
      currentBidCr: lot.currentBidCr,
      requiredNextBidCr: getRequiredNextBid(lot),
      highestBidderId: lot.highestBidderId,
      passedTeamIds: [...lot.passedTeamIds],
      clockSec: lot.clockSec,
      synergyPreviews: viewingTeam ? getSynergyPreviewsForCandidate(viewingTeam.roster, lot.player) : [],
      maxAllowedBidCr: viewingTeam ? getMaxAllowedBid(auction, viewingTeamId, lot.player) : 0,
    } : null,
    teams: Object.values(auction.teams).map(t => {
      const canBidRemaining = canTeamBidAnyRemaining(auction, t.id);
      const isFull = t.roster.length >= auction.rules.maxSquad;
      return {
        id: t.id,
        name: t.name,
        isAI: t.isAI,
        purseCr: t.purseCr,
        rosterCount: t.roster.length,
        overseasCount: t.overseasCount,
        roster: t.roster,
        canBidRemaining,
        insufficientFunds: !isFull && !canBidRemaining,
        meetsSkipMin: t.roster.length >= skipStatus.skipMinSquad,
        votedSkip: readyIds.includes(t.id),
      };
    }),
  };
}

module.exports = {
  SET_ORDER,
  getBidIncrement,
  createAuctionState,
  getMaxAllowedBid,
  getSkipMinSquad,
  canTeamBidAnyRemaining,
  canAnyTeamBidRemaining,
  openNextLot,
  getRequiredNextBid,
  placeBid,
  passLot,
  closeCurrentLot,
  calculateTeamFitValue,
  runAiBidderStep,
  analyzeSquad,
  validatePlayingXI,
  areAllTeamsAtMinSquad,
  areAllTeamsAtSkipMinSquad,
  getSkipAuctionStatus,
  canSkipAuction,
  toggleTeamReadyToFinish,
  getAuctionSnapshot,
};
