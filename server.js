const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const { resolvePlayer, resolveVenue, getTraitsCatalog, getCuratedPlayers } = require('./engine/playerResolver');
const { getEligibleBowlers } = require('./engine/rules');
const { createRng } = require('./engine/rng');
const {
  createMatchState,
  selectIncomingBatter,
  startSecondInnings,
  finalizeMatch,
  getScorecard,
  getMatchSnapshot,
} = require('./engine/matchReducer');
const { simulateNextBall, getPhase } = require('./engine/ballResolver');
const { evaluateMatchModifiers } = require('./engine/chemistry');
const { createCommentaryEngine, generateBroadcastDeskSummary } = require('./engine/commentary');
const { calculateWinProbability, getBallDelayMs, computeNextBallOdds } = require('./engine/winProbability');
const {
  initPointsTable,
  recordLeagueMatch,
  getSortedStandings,
  simulateSuperOver,
  createPlayoffBracket,
  advancePlayoffBracket,
  computeTournamentLeaderboards,
} = require('./engine/tournament');
const {
  createAuctionState,
  openNextLot,
  placeBid,
  passLot,
  closeCurrentLot,
  runAiBidderStep,
  analyzeSquad,
  toggleTeamReadyToFinish,
  getAuctionSnapshot,
} = require('./engine/auctionManager');
const {
  createJsonFileStorageAdapter,
  createRoomStore,
} = require('./engine/roomStore');

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static('public'));

app.get('/how-to-play', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'how-to-play.html'));
});

const DEFAULT_SQUADS_PATH = path.join(__dirname, 'data', 'squads.json');
app.get('/api/default-squads', (req, res) => {
  try {
    const squads = JSON.parse(fs.readFileSync(DEFAULT_SQUADS_PATH, 'utf8'));
    res.json(squads);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load IPL 2026 squads' });
  }
});

app.get('/api/traits', (req, res) => {
  res.json(getTraitsCatalog());
});

app.get('/health', (req, res) => {
  res.status(200).json({ ok: true, uptimeSec: Math.round(process.uptime()) });
});

app.get('/api/config', (req, res) => {
  res.json({ gaMeasurementId: (process.env.GA_MEASUREMENT_ID || '').trim() });
});

app.get('/api/players', (req, res) => {
  res.json(getCuratedPlayers());
});

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 50e6 });

// ─── IPL Team Metadata (WCAG-readable colors on dark UI) ───
const IPL_TEAMS = {
  'Chennai Super Kings':          { short: 'CSK',  ground: 'M.A. Chidambaram Stadium, Chennai',      color: '#f9cd05' },
  'Royal Challengers Bengaluru':  { short: 'RCB',  ground: 'M. Chinnaswamy Stadium, Bengaluru',      color: '#f43f5e' },
  'Mumbai Indians':               { short: 'MI',   ground: 'Wankhede Stadium, Mumbai',               color: '#3b82f6' },
  'Kolkata Knight Riders':        { short: 'KKR',  ground: 'Eden Gardens, Kolkata',                  color: '#b388ff' },
  'Rajasthan Royals':             { short: 'RR',   ground: 'Sawai Mansingh Stadium, Jaipur',         color: '#f472b6' },
  'Sunrisers Hyderabad':          { short: 'SRH',  ground: 'Rajiv Gandhi Intl Stadium, Hyderabad',   color: '#fb923c' },
  'Delhi Capitals':               { short: 'DC',   ground: 'Arun Jaitley Stadium, Delhi',            color: '#60a5fa' },
  'Punjab Kings':                 { short: 'PBKS', ground: 'IS Bindra Stadium, Mohali',              color: '#ef4444' },
  'Gujarat Titans':               { short: 'GT',   ground: 'Narendra Modi Stadium, Ahmedabad',       color: '#e2e8f0' },
  'Lucknow Super Giants':         { short: 'LSG',  ground: 'BRSABV Ekana Stadium, Lucknow',          color: '#38bdf8' },
};

// ─── Deep RoomStore with Atomic JSON Persistence ───
const SNAPSHOT_PATH = process.env.ROOMS_SNAPSHOT_PATH || path.join(__dirname, 'data', 'rooms_snapshot.json');
const roomStore = createRoomStore(createJsonFileStorageAdapter(SNAPSHOT_PATH));
const hydratedCount = roomStore.hydrateAll();
if (hydratedCount > 0) {
  console.log(`💾 Restored ${hydratedCount} saved room(s) from ${SNAPSHOT_PATH}`);
}

function generateSchedule(teamNames) {
  const matches = [];
  let matchNum = 1;
  for (let i = 0; i < teamNames.length; i++) {
    for (let j = i + 1; j < teamNames.length; j++) {
      const tA = teamNames[i], tB = teamNames[j];
      const gA = IPL_TEAMS[tA]?.ground || 'Neutral Venue';
      const gB = IPL_TEAMS[tB]?.ground || 'Neutral Venue';
      matches.push({ num: matchNum++, teamA: tA, teamB: tB, ground: gA, phase: 'league', label: `Match ${matchNum - 1}` });
      matches.push({ num: matchNum++, teamA: tB, teamB: tA, ground: gB, phase: 'league', label: `Match ${matchNum - 1}` });
    }
  }
  for (let i = matches.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [matches[i], matches[j]] = [matches[j], matches[i]];
  }
  matches.forEach((m, i) => { m.num = i + 1; m.label = `Match ${i + 1}`; });
  return matches;
}

function formatDeliveryPill(ev) {
  if (ev.wicket) return 'W';
  if (ev.extraType === 'WD') return ev.runs.total > 1 ? `Wd+${ev.runs.total - 1}` : 'Wd';
  if (ev.extraType === 'NB') return ev.runs.batter > 0 ? `Nb+${ev.runs.batter}` : 'Nb';
  if (ev.extraType === 'B') return `${ev.runs.total}b`;
  if (ev.extraType === 'LB') return `${ev.runs.total}lb`;
  return String(ev.runs.batter);
}

function buildTeamMeta(teamNames) {
  const meta = {};
  teamNames.forEach(t => { if (IPL_TEAMS[t]) meta[t] = IPL_TEAMS[t]; });
  return meta;
}

function getPlayersInfo(room) {
  const info = {};
  for (const [token, p] of Object.entries(room.players)) {
    info[token] = { name: p.name, team: p.team, ready: p.ready, isAI: Boolean(p.isAI), connected: Boolean(p.connected) };
  }
  return info;
}

function getTakenTeams(room) {
  const taken = {};
  for (const [team, token] of Object.entries(room.teamOwners)) {
    taken[team] = room.players[token]?.name || 'AI Franchise';
  }
  return taken;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function sanitizeRoomConfig(raw = {}) {
  const maxOvers = Math.max(2, Math.min(50, parseInt(raw.maxOvers, 10) || 20));
  const maxOversPerBowler = Math.max(1, Math.min(maxOvers, parseInt(raw.maxOversPerBowler, 10) || Math.ceil(maxOvers / 5)));
  const maxOverseasXI = Math.max(1, Math.min(11, parseInt(raw.maxOverseasXI, 10) || 4));
  const purseCr = Math.max(20, Math.min(500, Number(raw.purseCr) || 120));
  const minSquad = Math.max(11, Math.min(25, parseInt(raw.minSquad, 10) || 18));
  const maxSquad = Math.max(minSquad, Math.min(25, parseInt(raw.maxSquad, 10) || 25));
  const maxOverseas = Math.max(maxOverseasXI, Math.min(25, parseInt(raw.maxOverseas, 10) || 8));
  const impactSubEnabled = raw.impactSubEnabled !== false;
  return { maxOvers, maxOversPerBowler, maxOverseasXI, purseCr, minSquad, maxSquad, maxOverseas, impactSubEnabled };
}

function emitAuctionState(code) {
  const room = roomStore.getRoom(code);
  if (!room || !room.auction) return;
  for (const p of Object.values(room.players)) {
    if (p.isAI || !p.socketId) continue;
    io.to(p.socketId).emit('auction:state', getAuctionSnapshot(room.auction, p.team));
  }
}

function clearAuctionTimer(room) {
  if (room?.auctionTimer) {
    clearInterval(room.auctionTimer);
    room.auctionTimer = null;
  }
}

function startAuctionClock(code) {
  const room = roomStore.getRoom(code);
  if (!room || !room.auction || !room.auction.currentLot || room.isPaused) return;
  clearAuctionTimer(room);

  room.auctionTimer = setInterval(() => {
    const r = roomStore.getRoom(code);
    if (!r || !r.auction || !r.auction.currentLot || r.isPaused) {
      clearAuctionTimer(r);
      return;
    }
    if (r.auction.currentLot.clockSec <= 8) {
      const aiBid = runAiBidderStep(r.auction);
      if (aiBid && aiBid.ok) {
        emitAuctionState(code);
        return;
      }
    }

    r.auction.currentLot.clockSec -= 1;
    if (r.auction.currentLot.clockSec <= 0) {
      const outcome = closeCurrentLot(r.auction);
      clearAuctionTimer(r);
      roomStore.saveRoom(code);
      io.to(code).emit('auction:lot-closed', { outcome });
      emitAuctionState(code);
      setTimeout(() => advanceAuctionLot(code), 1800);
    } else {
      io.to(code).emit('auction:tick', { clockSec: r.auction.currentLot.clockSec });
    }
  }, 1000);
}

function finishAuctionAndMoveToSquadBuild(code) {
  const room = roomStore.getRoom(code);
  if (!room || !room.auction) return;
  clearAuctionTimer(room);
  room.isPaused = false;
  room.pausedBy = null;
  for (const t of Object.values(room.auction.teams)) {
    room.teams[t.name] = t.roster.map(p => p.name);
    const ownerToken = room.teamOwners[t.name];
    if (ownerToken && room.players[ownerToken]?.isAI) {
      room.players[ownerToken].xi = t.roster.slice(0, 11).map(p => p.name);
      room.players[ownerToken].impact = t.roster.slice(11, 14).map(p => ({ name: p.name, role: 'batting' }));
      room.players[ownerToken].ready = true;
    }
  }
  room.phase = 'squad-build';
  roomStore.saveRoom(code);
  io.to(code).emit('auction:complete', {
    teams: room.auction.teams,
    reason: room.auction.completionReason || 'completed',
  });
  for (const pdata of Object.values(room.players)) {
    if (pdata.isAI || !pdata.socketId) continue;
    const squadNames = room.teams[pdata.team] || [];
    const squadDna = squadNames.map((n, i) => resolvePlayer(n, i));
    io.to(pdata.socketId).emit('phase-squad-build', {
      teamName: pdata.team,
      squad: squadNames,
      analysis: analyzeSquad(squadDna),
    });
  }
}

function advanceAuctionLot(code) {
  const room = roomStore.getRoom(code);
  if (!room || !room.auction) return;
  const lot = openNextLot(room.auction);
  if (!lot) {
    finishAuctionAndMoveToSquadBuild(code);
    return;
  }
  roomStore.saveRoom(code);
  emitAuctionState(code);
  startAuctionClock(code);
}

// ─── Socket.IO Events ───
io.on('connection', (socket) => {
  // CREATE ROOM
  socket.on('create-room', ({ playerName, playerToken = null, geminiKey = '', teams, mode = 'standard', config = {} }) => {
    const teamNames = Object.keys(teams);
    const initialPhase = mode === 'prebuilt' ? 'team-select' : 'lobby';
    const roomConfig = sanitizeRoomConfig(config);
    const { room, token } = roomStore.createRoom({
      hostToken: playerToken,
      hostSocketId: socket.id,
      playerName: playerName || 'Host',
      geminiKey,
      teams,
      mode,
      config: roomConfig,
      initialPhase,
      pointsTable: initPointsTable(teamNames),
    });

    socket.join(room.id);
    socket.roomCode = room.id;
    socket.playerToken = token;

    socket.emit('room-created', {
      code: room.id,
      playerToken: token,
      teams: teamNames,
      teamMeta: buildTeamMeta(teamNames),
      mode,
      config: roomConfig,
      phase: initialPhase,
      takenTeams: getTakenTeams(room),
    });
  });

  // JOIN OR REJOIN ROOM (with stable playerToken!)
  socket.on('join-room', ({ code, playerName, playerToken = null }) => {
    const upper = code?.toUpperCase();
    const res = roomStore.joinOrRebind({
      code: upper,
      playerToken,
      socketId: socket.id,
      playerName,
    });
    if (!res.ok) return socket.emit('error-msg', res.error);

    const { room, token, rejoined } = res;
    socket.join(upper);
    socket.roomCode = upper;
    socket.playerToken = token;

    const teamNames = Object.keys(room.teams || {});
    socket.emit('room-joined', {
      code: upper,
      playerToken: token,
      isHost: res.isHost,
      teams: teamNames,
      teamMeta: buildTeamMeta(teamNames),
      config: room.config,
      phase: room.phase,
      takenTeams: getTakenTeams(room),
      rejoined,
    });
    io.to(upper).emit('players-updated', getPlayersInfo(room));

    if (rejoined && room.phase !== 'lobby') {
      socket.emit('room:rejoin-state', roomStore.getRejoinPayload(upper, token));
    }
  });

  // START GAME (host only)
  socket.on('start-game', ({ useAuction, aiTeamsCount = 0 } = {}) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    if (!room || !roomStore.isHostSocket(code, socket.id)) return;
    if (Object.keys(room.players).length < 2 && aiTeamsCount === 0) {
      return socket.emit('error-msg', 'Need at least 2 players (or enable AI franchises)');
    }
    room.useAuction = typeof useAuction === 'boolean' ? useAuction : Boolean(room.useAuction);
    room.aiTeamsCount = Math.max(0, Math.min(8, Number(aiTeamsCount) || 0));
    room.phase = 'team-select';
    roomStore.saveRoom(code);
    io.to(code).emit('phase-changed', {
      phase: 'team-select',
      teams: Object.keys(room.teams),
      takenTeams: getTakenTeams(room),
      useAuction: room.useAuction,
    });
  });

  // SELECT TEAM
  socket.on('select-team', ({ teamName }) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !pdata || room.phase !== 'team-select') return;
    if (room.teamOwners[teamName] && room.teamOwners[teamName] !== pdata.token) {
      return socket.emit('error-msg', 'Team already taken');
    }
    if (pdata.team) delete room.teamOwners[pdata.team];
    pdata.team = teamName;
    room.teamOwners[teamName] = pdata.token;
    roomStore.saveRoom(code);
    io.to(code).emit('team-selected', { playerToken: pdata.token, teamName, takenTeams: getTakenTeams(room) });
  });

  // CONFIRM TEAMS -> AUCTION or SQUAD BUILD
  socket.on('confirm-teams', ({ aiTeamsCount } = {}) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    if (!room || !roomStore.isHostSocket(code, socket.id)) return;
    if (typeof aiTeamsCount === 'number' && aiTeamsCount >= 0) {
      room.aiTeamsCount = Math.min(8, aiTeamsCount);
    }
    const allPicked = Object.values(room.players).every(p => p.team);
    if (!allPicked) return socket.emit('error-msg', 'Not all players have selected a team');
    const totalTeamsAfterAi = Object.keys(room.players).length + (room.aiTeamsCount || 0);
    if (totalTeamsAfterAi < 2) {
      return socket.emit('error-msg', 'Need at least 2 teams (invite a friend or add AI Franchises)');
    }

    if (room.aiTeamsCount > 0) {
      const unclaimed = Object.keys(room.teams).filter(t => !room.teamOwners[t]).slice(0, room.aiTeamsCount);
      for (const tName of unclaimed) {
        const aiToken = `ai_${tName.replace(/\s+/g, '_').toLowerCase()}`;
        room.players[aiToken] = {
          token: aiToken,
          socketId: null,
          connected: true,
          name: `${IPL_TEAMS[tName]?.short || tName} (AI)`,
          team: tName,
          xi: (room.teams[tName] || []).slice(0, 11),
          impact: (room.teams[tName] || []).slice(11, 14).map(n => ({ name: n, role: 'batting' })),
          ready: !room.useAuction,
          isAI: true,
        };
        room.teamOwners[tName] = aiToken;
      }
    }

    if (room.useAuction) {
      room.phase = 'auction';
      room.isPaused = false;
      const auctionTeams = Object.values(room.players).map(p => ({
        id: p.team,
        name: p.team,
        isAI: Boolean(p.isAI),
      }));
      room.auction = createAuctionState({
        roomId: room.id,
        seed: `${room.id}-auction-${Date.now()}`,
        teams: auctionTeams,
        config: {
          purseCr: room.config.purseCr,
          minSquad: room.config.minSquad,
          maxSquad: room.config.maxSquad,
          maxOverseas: room.config.maxOverseas,
          maxOverseasXI: room.config.maxOverseasXI,
        },
      });
      roomStore.saveRoom(code);
      io.to(code).emit('phase-changed', { phase: 'auction' });
      advanceAuctionLot(code);
      return;
    }

    room.phase = 'squad-build';
    roomStore.saveRoom(code);
    for (const pdata of Object.values(room.players)) {
      if (pdata.isAI || !pdata.socketId) continue;
      const squad = room.teams[pdata.team] || [];
      const squadDna = squad.map((n, i) => resolvePlayer(n, i));
      io.to(pdata.socketId).emit('phase-squad-build', {
        teamName: pdata.team,
        squad,
        analysis: analyzeSquad(squadDna),
      });
    }
  });

  // AUCTION BID, PASS & HOST-ONLY PAUSE
  socket.on('auction:toggle-pause', () => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    if (!room || room.phase !== 'auction' || !room.auction) return;
    if (!roomStore.isHostSocket(code, socket.id)) {
      return socket.emit('error-msg', 'Only the room owner can pause or resume the auction');
    }
    room.isPaused = !room.isPaused;
    room.pausedBy = room.isPaused ? 'Room Owner' : null;
    if (room.isPaused) {
      clearAuctionTimer(room);
    } else {
      startAuctionClock(code);
    }
    roomStore.saveRoom(code);
    io.to(code).emit('auction:pause-state', { isPaused: room.isPaused, pausedBy: room.pausedBy });
  });

  socket.on('auction:bid', ({ amountCr = null } = {}) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !room.auction || !pdata?.team) return;
    if (room.isPaused) return socket.emit('error-msg', 'Auction is paused by the room owner');
    const res = placeBid(room.auction, pdata.team, amountCr);
    if (!res.ok) return socket.emit('error-msg', res.error);
    emitAuctionState(code);
  });

  socket.on('auction:pass', () => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !room.auction || !pdata?.team) return;
    if (room.isPaused) return socket.emit('error-msg', 'Auction is paused by the room owner');
    const res = passLot(room.auction, pdata.team);
    if (!res.ok) return socket.emit('error-msg', res.error);
    if (res.earlyHammer) {
      clearAuctionTimer(room);
      roomStore.saveRoom(code);
      io.to(code).emit('auction:lot-closed', { outcome: res.result });
      emitAuctionState(code);
      setTimeout(() => advanceAuctionLot(code), 1500);
    } else {
      emitAuctionState(code);
    }
  });

  // AUCTION COLLECTIVE SKIP / READY TO FINISH (once all teams hit 15+ players or lack funds to bid)
  socket.on('auction:ready-finish', () => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !room.auction || !pdata?.team) return;
    const res = toggleTeamReadyToFinish(room.auction, pdata.team);
    if (!res.ok) return socket.emit('error-msg', res.error);
    roomStore.saveRoom(code);
    if (res.allReady) {
      finishAuctionAndMoveToSquadBuild(code);
    } else {
      io.to(code).emit('auction:skip-vote', {
        teamId: pdata.team,
        playerName: pdata.name,
        voted: res.voted,
        readyCount: res.readyTeamIds.length,
        humanCount: res.humanCount,
      });
      emitAuctionState(code);
    }
  });

  // SUBMIT SQUAD
  socket.on('submit-squad', ({ xi, impact }) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !pdata) return;
    const maxOsXI = room.config?.maxOverseasXI ?? 4;
    const xiDna = (xi || []).map((n, i) => resolvePlayer(n, i));
    if (xiDna.length !== 11) return socket.emit('error-msg', 'Playing XI must contain exactly 11 players');
    const overseasInXI = xiDna.filter(p => p.overseas).length;
    if (overseasInXI > maxOsXI) {
      return socket.emit('error-msg', `Room Rule: Max ${maxOsXI} overseas players allowed in Playing XI (selected ${overseasInXI})`);
    }
    pdata.xi = xi;
    pdata.startingOverseasCount = overseasInXI;
    pdata.impact = impact || [];
    pdata.ready = true;
    roomStore.saveRoom(code);
    io.to(code).emit('players-updated', getPlayersInfo(room));

    const allReady = Object.values(room.players).every(p => p.ready);
    if (allReady) {
      room.phase = 'match-day';
      const activeTeams = Object.values(room.players).map(p => p.team);
      room.schedule = generateSchedule(activeTeams);
      room.pointsTable = initPointsTable(activeTeams);
      room.currentMatchIdx = 0;
      room.inPlayoffs = false;
      room.playoffBracket = [];
      roomStore.saveRoom(code);
      io.to(code).emit('schedule-ready', {
        schedule: room.schedule,
        pointsTable: getSortedStandings(room.pointsTable),
      });
      startNextMatch(code);
    }
  });

  // TOSS DECISION
  socket.on('toss:decide', ({ decision }) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const match = room?.currentMatch;
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !match || match.tossResolved) return;
    if (pdata?.team !== match.toss.winner) return;
    if (decision !== 'bat' && decision !== 'bowl') return;
    resolveTossDecision(code, decision);
  });

  // POST-TOSS LINEUP UPDATE & CONFIRM
  socket.on('update-lineup', ({ xi, impact }) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !pdata) return;
    const maxOsXI = room.config?.maxOverseasXI ?? 4;
    const xiDna = (xi || []).map((n, i) => resolvePlayer(n, i));
    const overseasInXI = xiDna.filter(p => p.overseas).length;
    if (overseasInXI > maxOsXI) {
      return socket.emit('error-msg', `Room Rule: Max ${maxOsXI} overseas players allowed in Playing XI (selected ${overseasInXI})`);
    }
    pdata.xi = xi;
    pdata.startingOverseasCount = overseasInXI;
    if (impact) pdata.impact = impact;
    roomStore.saveRoom(code);
    socket.emit('lineup-updated', { xi });
  });

  socket.on('confirm-lineup', () => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const match = room?.currentMatch;
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !match) return;
    if (pdata?.team === match.teamA) match.teamAConfirmed = true;
    if (pdata?.team === match.teamB) match.teamBConfirmed = true;
    if (match.teamAConfirmed && match.teamBConfirmed && !match.innings1Started) {
      match.innings1Started = true;
      startInnings(code, 1);
    }
  });

  // ZERO-STALL LIVE CAPTAINCY CONTROLS
  socket.on('tactic:update', ({ battingIntent, bowlingIntent, fieldPreset, bowlingPlan }) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const match = room?.currentMatch;
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !match || !match.engineState || !pdata) return;
    const inn = match.engineState.innings[match.engineState.inningsNum];
    if (!inn) return;

    if (pdata.team === inn.battingTeam && battingIntent) match.tactics.battingIntent = battingIntent;
    if (pdata.team === inn.bowlingTeam) {
      if (bowlingIntent) match.tactics.bowlingIntent = bowlingIntent;
      if (fieldPreset) match.tactics.fieldPreset = fieldPreset;
      if (bowlingPlan) match.tactics.bowlingPlan = bowlingPlan;
    }
    io.to(code).emit('tactic:updated', match.tactics);
  });

  socket.on('bowler:queue', ({ bowlerId, bowlingPlan }) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const match = room?.currentMatch;
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !match || !match.engineState || !pdata) return;
    const inn = match.engineState.innings[match.engineState.inningsNum];
    if (!inn || pdata.team !== inn.bowlingTeam) return;

    const bowlingXI = match.engineState.squads[inn.bowlingTeam];
    const legalMap = {};
    for (const [pid, bw] of Object.entries(inn.bowlers)) legalMap[pid] = bw.legalBalls;
    const eligible = getEligibleBowlers(bowlingXI, legalMap, inn.currentBowlerId || inn.lastBowlerId, room.config?.maxOversPerBowler ?? 4);
    if (!eligible.some(p => p.id === bowlerId)) {
      return socket.emit('error-msg', 'Selected bowler is not eligible for the next over');
    }
    match.tactics.queuedBowlerId = bowlerId;
    if (bowlingPlan) match.tactics.bowlingPlan = bowlingPlan;
    socket.emit('bowler:queued', { bowlerId, bowlingPlan: match.tactics.bowlingPlan });
    if (typeof match.bowlerSelectResolver === 'function') {
      const resolve = match.bowlerSelectResolver;
      match.bowlerSelectResolver = null;
      resolve();
    }
  });

  // SELECT NEXT BATTER ON WICKET (5s timer window)
  socket.on('batter:select', ({ batterId }) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const match = room?.currentMatch;
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !match || !match.engineState || !pdata) return;
    const inn = match.engineState.innings[match.engineState.inningsNum];
    if (!inn || pdata.team !== inn.battingTeam) return;
    const res = selectIncomingBatter(match.engineState, batterId);
    if (!res.ok) return socket.emit('error-msg', res.error);
    io.to(code).emit('match:batter-selected', { batterId: res.batterId, name: match.engineState.playerDna[res.batterId]?.name });
    if (typeof match.batterSelectResolver === 'function') {
      const resolve = match.batterSelectResolver;
      match.batterSelectResolver = null;
      resolve();
    }
  });

  // HOST SPEED CONTROL
  socket.on('speed:set', ({ speedMode }) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    if (!room || !roomStore.isHostSocket(code, socket.id)) return;
    if (!['0.5x', '1x', '2x', 'over', 'instant'].includes(speedMode)) return;
    room.speedMode = speedMode;
    roomStore.saveRoom(code);
    io.to(code).emit('speed:updated', { speedMode });
  });

  // PLAY / PAUSE INNINGS OR RESUME AFTER RESTART
  socket.on('match:toggle-pause', () => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const match = room?.currentMatch;
    if (!room) return;
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    const isPlaying = pdata && match && (pdata.team === match.teamA || pdata.team === match.teamB);
    if (!isPlaying && !roomStore.isHostSocket(code, socket.id)) return;

    room.isPaused = !room.isPaused;
    room.pausedBy = room.isPaused ? (pdata?.name || 'Player') : null;
    roomStore.saveRoom(code);
    io.to(code).emit('match:pause-state', {
      isPaused: room.isPaused,
      pausedBy: room.pausedBy,
    });

    if (!room.isPaused) {
      if (room.phase === 'auction' && room.auction && !room.auctionTimer) {
        startAuctionClock(code);
      } else if (typeof room.pauseResumeResolver === 'function') {
        const resolve = room.pauseResumeResolver;
        room.pauseResumeResolver = null;
        resolve();
      } else if (match?.engineState && !match.loopActive) {
        // Re-enter innings loop cleanly after a server restart!
        startInnings(code, match.engineState.inningsNum, { resuming: true });
      }
    }
  });

  // SPECTATOR REACTIONS
  socket.on('spectator:predict', ({ team }) => {
    const code = socket.roomCode;
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!code) return;
    io.to(code).emit('spectator:prediction', { name: pdata?.name || 'Spectator', team });
  });

  socket.on('spectator:react', ({ emoji }) => {
    const code = socket.roomCode;
    if (!code) return;
    const allowed = ['🔥', '🦆', '💀', '👏', '🤯', '🏏'];
    if (!allowed.includes(emoji)) return;
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    io.to(code).emit('spectator:reaction', { name: pdata?.name || 'Fan', emoji });
  });

  // IMPACT SUB
  socket.on('activate-impact', ({ subIn, subOut }) => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const match = room?.currentMatch;
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !match || !pdata) return;
    if (room.config?.impactSubEnabled === false) {
      return socket.emit('error-msg', 'Impact Sub is disabled for this room');
    }
    if (match.impactUsed?.[pdata.team]) {
      return socket.emit('error-msg', 'Impact Sub already used in this match');
    }
    const startingXI = (pdata.xi || []).map((n, i) => resolvePlayer(n, i));
    const subInDna = resolvePlayer(subIn, 0);
    const maxOsXI = room.config?.maxOverseasXI ?? 4;
    if (subInDna.overseas && startingXI.filter(p => p.overseas).length >= maxOsXI) {
      return socket.emit('error-msg', `IPL Rule: Cannot bring in an overseas Impact Sub when starting XI already has ${maxOsXI} overseas players.`);
    }
    const idx = pdata.xi.indexOf(subOut);
    if (idx >= 0) {
      pdata.xi[idx] = subIn;
      pdata.impact = pdata.impact.filter(p => p.name !== subIn);
      match.impactUsed = match.impactUsed || {};
      match.impactUsed[pdata.team] = { subIn, subOut };
      roomStore.saveRoom(code);
      socket.emit('impact-applied', { xi: pdata.xi, subIn, subOut });
      io.to(code).emit('impact:activated', { team: pdata.team, subIn, subOut });
    }
  });

  socket.on('confirm-impact', () => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    const match = room?.currentMatch;
    const pdata = roomStore.getPlayerBySocket(code, socket.id);
    if (!room || !match) return;
    if (pdata?.team === match.teamA) match.impactAConfirmed = true;
    if (pdata?.team === match.teamB) match.impactBConfirmed = true;
    if (match.impactAConfirmed && match.impactBConfirmed && !match.innings2Started) {
      match.innings2Started = true;
      startInnings(code, 2);
    }
  });

  // NEXT MATCH
  socket.on('next-match', () => {
    const code = socket.roomCode;
    const room = roomStore.getRoom(code);
    if (!room || !roomStore.isHostSocket(code, socket.id)) return;
    startNextMatch(code);
  });

  // DISCONNECT -> Auto-pause & save when last human leaves!
  socket.on('disconnect', () => {
    const code = socket.roomCode;
    if (!code) return;
    const room = roomStore.getRoom(code);
    const disc = roomStore.handleDisconnect(code, socket.id);
    if (disc.deleted) {
      clearAuctionTimer(room);
      return;
    }
    if (disc.autoPaused) {
      clearAuctionTimer(room);
      io.to(code).emit('match:pause-state', { isPaused: true, pausedBy: 'All players disconnected' });
    }
    if (room) {
      io.to(code).emit('player-left', { name: disc.playerName });
      io.to(code).emit('players-updated', getPlayersInfo(room));
    }
  });
});

// ─── Match Flow Helpers ───
function resolveTossDecision(code, decision) {
  const room = roomStore.getRoom(code);
  const match = room?.currentMatch;
  if (!room || !match || match.tossResolved) return;
  if (match.tossTimer) { clearTimeout(match.tossTimer); match.tossTimer = null; }
  match.tossResolved = true;
  match.toss.decision = decision;
  match.battingFirst = decision === 'bat'
    ? match.toss.winner
    : (match.toss.winner === match.teamA ? match.teamB : match.teamA);
  match.bowlingFirst = match.battingFirst === match.teamA ? match.teamB : match.teamA;

  const ownerA = room.players[room.teamOwners[match.teamA]];
  const ownerB = room.players[room.teamOwners[match.teamB]];
  match.teamAConfirmed = Boolean(ownerA?.isAI);
  match.teamBConfirmed = Boolean(ownerB?.isAI);
  roomStore.saveRoom(code);

  io.to(code).emit('match-toss', {
    match: { num: match.num, label: match.label, teamA: match.teamA, teamB: match.teamB, ground: match.ground, phase: match.phase },
    toss: match.toss,
    venue: resolveVenue(match.ground),
    battingFirst: match.battingFirst,
    bowlingFirst: match.bowlingFirst,
    pointsTable: getSortedStandings(room.pointsTable),
    awaitingDecision: false,
  });

  if (match.teamAConfirmed && match.teamBConfirmed && !match.innings1Started) {
    match.innings1Started = true;
    startInnings(code, 1);
  }
}

function startNextMatch(code) {
  const room = roomStore.getRoom(code);
  if (!room) return;

  let match = room.inPlayoffs
    ? room.playoffBracket.find(m => !m.result && m.teamA && m.teamB)
    : room.schedule[room.currentMatchIdx];

  if (!match && !room.inPlayoffs) {
    const standings = getSortedStandings(room.pointsTable);
    room.inPlayoffs = true;
    room.playoffBracket = createPlayoffBracket(standings, room.schedule.length + 1);
    match = room.playoffBracket[0];
    roomStore.saveRoom(code);
    io.to(code).emit('playoffs:started', {
      playoffBracket: room.playoffBracket,
      pointsTable: standings,
      leaderboards: computeTournamentLeaderboards(room.completedSnapshots),
    });
  }

  if (!match) {
    const standings = getSortedStandings(room.pointsTable);
    const finalMatch = room.playoffBracket.find(m => m.stage === 'FINAL');
    roomStore.saveRoom(code);
    io.to(code).emit('tournament-complete', {
      pointsTable: standings,
      playoffBracket: room.playoffBracket,
      leaderboards: computeTournamentLeaderboards(room.completedSnapshots),
      winner: finalMatch?.winner || standings[0]?.team,
    });
    return;
  }

  const venue = resolveVenue(match.ground);
  const tossWinner = Math.random() > 0.5 ? match.teamA : match.teamB;
  match.toss = { winner: tossWinner, decision: null };
  match.tossResolved = false;
  match.innings1Started = false;
  match.innings2Started = false;
  match.impactAConfirmed = false;
  match.impactBConfirmed = false;
  match.impactUsed = {};
  match.loopActive = false;
  match.tactics = {
    battingIntent: 'BALANCED',
    bowlingIntent: 'BALANCED',
    fieldPreset: 'RING',
    bowlingPlan: 'AUTO',
    queuedBowlerId: null,
  };
  room.currentMatch = match;
  roomStore.saveRoom(code);

  const winnerOwner = room.players[room.teamOwners[tossWinner]];
  const aiOptimalDecision = venue.dewChance >= 0.55 ? 'bowl' : 'bat';

  if (winnerOwner?.isAI) {
    resolveTossDecision(code, aiOptimalDecision);
    return;
  }

  io.to(code).emit('match-toss', {
    match: { num: match.num, label: match.label, teamA: match.teamA, teamB: match.teamB, ground: match.ground, phase: match.phase },
    toss: match.toss,
    venue,
    battingFirst: null,
    bowlingFirst: null,
    pointsTable: getSortedStandings(room.pointsTable),
    awaitingDecision: true,
    decisionTimerSec: 10,
  });

  match.tossTimer = setTimeout(() => {
    resolveTossDecision(code, aiOptimalDecision);
  }, 10000);
}

async function startInnings(code, inningsNum, { resuming = false } = {}) {
  const room = roomStore.getRoom(code);
  const match = room?.currentMatch;
  if (!room || !match) return;
  if (match.loopActive) return;

  const battingTeam = inningsNum === 1 ? match.battingFirst : match.bowlingFirst;
  const bowlingTeam = inningsNum === 1 ? match.bowlingFirst : match.battingFirst;
  const battingInfo = room.players[room.teamOwners[battingTeam]];
  const bowlingInfo = room.players[room.teamOwners[bowlingTeam]];
  if (!battingInfo || !bowlingInfo) return;

  if (!resuming) {
    if (inningsNum === 1) {
      const seed = `${room.id}-m${match.num}-${Date.now()}`;
      match.seed = seed;
      match.rng = createRng(seed);
      match.narrator = createCommentaryEngine({ cooldownSize: 20 });
      match.engineState = createMatchState({
        matchId: `${room.id}_m${match.num}`,
        roomId: room.id,
        seed,
        teamA: match.teamA,
        teamB: match.teamB,
        battingFirst: match.battingFirst,
        bowlingFirst: match.bowlingFirst,
        battingFirstXI: battingInfo.xi,
        bowlingFirstXI: bowlingInfo.xi,
        ground: match.ground,
        maxOvers: room.config?.maxOvers ?? 20,
        maxOversPerBowler: room.config?.maxOversPerBowler ?? 4,
      });
    } else {
      match.engineState.squads[battingTeam] = battingInfo.xi.map((n, i) => resolvePlayer(n, i));
      match.engineState.squads[bowlingTeam] = bowlingInfo.xi.map((n, i) => resolvePlayer(n, i));
      startSecondInnings(match.engineState);
    }
    room.isPaused = false;
    room.pausedBy = null;
    room.pauseResumeResolver = null;
  }

  match.loopActive = true;
  const state = match.engineState;
  const inn = state.innings[inningsNum];
  const target = inningsNum === 2 ? inn.target : null;

  if (!resuming) {
    io.to(code).emit('innings-start', {
      inningsNum,
      battingTeam,
      bowlingTeam,
      target,
      venue: state.venue,
      speedMode: room.speedMode,
      isPaused: false,
      maxOvers: state.rules.maxOvers,
      eligibleBowlers: getEligibleBowlers(state.squads[bowlingTeam], {}, null, state.rules.maxOversPerBowler).map(p => ({
        id: p.id, name: p.name, bowlStyle: p.bowlStyle, traits: p.traits,
      })),
    });
  }

  while (!inn.isComplete) {
    if (room.isPaused) {
      await new Promise(resolve => { room.pauseResumeResolver = resolve; });
    }
    const ev = simulateNextBall(state, match.rng, match.tactics, evaluateMatchModifiers);
    if (!ev) break;

    if (ev.isOverComplete) {
      match.tactics.queuedBowlerId = null;
    }

    const narrated = match.narrator.narrateDelivery(ev);
    const milestones = match.narrator.detectMilestones(state, ev);
    const dewActive = inningsNum === 2 && Boolean(state.duel?.dewInSecondInnings);
    const winProb = calculateWinProbability({
      inningsNum,
      runs: inn.runs,
      wickets: inn.wickets,
      legalBalls: inn.legalBalls,
      target,
      venue: state.venue,
      maxOvers: state.rules.maxOvers,
      dewActive,
    });

    const scorecard = getScorecard(state, inningsNum);
    const currentOver = inn.overs[inn.overs.length - 1];
    const strikerStats = inn.batters[inn.strikerId];
    const nonStrikerStats = inn.batters[inn.nonStrikerId];
    const bowlerStats = inn.bowlers[ev.bowlerId];
    const strikerDna = state.playerDna[inn.strikerId] || null;
    const nonStrikerDna = state.playerDna[inn.nonStrikerId] || null;
    const bowlerDna = state.playerDna[ev.bowlerId] || null;
    const nextBallOdds = computeNextBallOdds({
      striker: strikerDna,
      bowler: bowlerDna,
      activeSynergies: ev.activeSynergies || [],
      tactics: match.tactics,
      phase: getPhase(inn.legalBalls),
      dewActive,
    });

    io.to(code).emit('match:ball', {
      inningsNum,
      event: ev,
      pill: formatDeliveryPill(ev),
      commentary: narrated.text,
      milestones,
      winProbability: winProb,
      activeSynergies: ev.activeSynergies || [],
      thisOverPills: currentOver ? currentOver.deliveries.map(formatDeliveryPill) : [],
      striker: strikerStats,
      nonStriker: nonStrikerStats,
      bowler: bowlerStats,
      strikerDna,
      nonStrikerDna,
      bowlerDna,
      bowlerComposure: state.duel?.bowlerComposure?.[ev.bowlerId] ?? 65,
      nextBallOdds,
      tactics: match.tactics,
      scorecard,
      dewActive,
    });

    if (ev.isOverComplete || inn.isComplete) {
      roomStore.saveRoom(code);
      const legalMap = {};
      for (const [pid, bw] of Object.entries(inn.bowlers)) legalMap[pid] = bw.legalBalls;
      io.to(code).emit('match:over-end', {
        inningsNum,
        overNum: currentOver.overNum,
        runsThisOver: currentOver.runsThisOver,
        totalRuns: inn.runs,
        totalWickets: inn.wickets,
        overs: ev.scoreAfter.overs,
        wicketsThisOver: currentOver.wickets.length,
        eligibleBowlers: getEligibleBowlers(state.squads[bowlingTeam], legalMap, inn.lastBowlerId, state.rules.maxOversPerBowler).map(p => ({
          id: p.id, name: p.name, bowlStyle: p.bowlStyle, traits: p.traits,
        })),
      });
    }

    const delayMs = getBallDelayMs(ev, room.speedMode, milestones);
    if (delayMs > 0) await sleep(delayMs);

    // 5-second Next Batter selection window on wicket (if batting team is human-controlled)
    if (ev.wicket && !inn.isComplete && room.speedMode !== 'instant') {
      const batOwner = room.players[room.teamOwners[battingTeam]];
      if (batOwner && !batOwner.isAI) {
        const incomingId = inn.batters[inn.strikerId]?.balls === 0 ? inn.strikerId : inn.nonStrikerId;
        const availableBatters = inn.battingOrder
          .filter(id => id === incomingId || (!inn.batters[id].batted && !inn.batters[id].dismissed))
          .map(id => ({
            id,
            name: state.playerDna[id]?.name || id,
            role: state.playerDna[id]?.role || 'BAT',
            traits: state.playerDna[id]?.traits || [],
          }));
        if (availableBatters.length > 1) {
          io.to(code).emit('match:select-batter-prompt', {
            durationSec: 5,
            battingTeam,
            currentIncomingId: incomingId,
            availableBatters,
          });
          await new Promise(resolve => {
            match.batterSelectResolver = resolve;
            setTimeout(() => {
              if (match.batterSelectResolver === resolve) {
                match.batterSelectResolver = null;
                resolve();
              }
            }, 5000);
          });
          io.to(code).emit('match:select-batter-close');
        }
      }
    }

    // 3-second Next Bowler selection pause at end of over (if bowling team is human-controlled & unqueued)
    if (ev.isOverComplete && !inn.isComplete && room.speedMode !== 'instant' && !match.tactics.queuedBowlerId) {
      const bowlOwner = room.players[room.teamOwners[bowlingTeam]];
      if (bowlOwner && !bowlOwner.isAI) {
        const legalMap = {};
        for (const [pid, bw] of Object.entries(inn.bowlers)) legalMap[pid] = bw.legalBalls;
        const eligible = getEligibleBowlers(state.squads[bowlingTeam], legalMap, inn.lastBowlerId, state.rules.maxOversPerBowler).map(p => ({
          id: p.id,
          name: p.name,
          bowlStyle: p.bowlStyle,
          oversBowled: Math.floor((legalMap[p.id] || 0) / 6),
          maxOvers: state.rules.maxOversPerBowler,
          traits: p.traits,
        }));
        io.to(code).emit('match:select-bowler-prompt', {
          durationSec: 3,
          bowlingTeam,
          eligibleBowlers: eligible,
        });
        await new Promise(resolve => {
          match.bowlerSelectResolver = resolve;
          setTimeout(() => {
            if (match.bowlerSelectResolver === resolve) {
              match.bowlerSelectResolver = null;
              resolve();
            }
          }, 3000);
        });
        io.to(code).emit('match:select-bowler-close');
      }
    }
  }

  match.loopActive = false;

  if (inningsNum === 1) {
    const snap = getMatchSnapshot(state);
    const ownerA = room.players[room.teamOwners[match.teamA]];
    const ownerB = room.players[room.teamOwners[match.teamB]];
    match.impactAConfirmed = Boolean(ownerA?.isAI);
    match.impactBConfirmed = Boolean(ownerB?.isAI);
    roomStore.saveRoom(code);

    io.to(code).emit('innings-break', {
      inningsNum: 1,
      score: `${inn.runs}/${inn.wickets} (${getScorecard(state, 1).overs} ov)`,
      battingTeam,
      bowlingTeam,
      scorecard1: snap.scorecard1,
    });

    generateBroadcastDeskSummary({ stage: 'innings_break', snapshot: snap, apiKey: room.geminiKey })
      .then(desk => io.to(code).emit('match:pundit-desk', { stage: 'innings_break', ...desk }))
      .catch(() => {});

    if (match.impactAConfirmed && match.impactBConfirmed && !match.innings2Started) {
      match.innings2Started = true;
      startInnings(code, 2);
    }
    return;
  }

  const res = finalizeMatch(state);
  let winner = res.winner;
  let loser = res.loser;
  let resultText = res.resultText;
  let superOver = null;

  if (res.isTie) {
    superOver = simulateSuperOver({
      matchId: state.matchId,
      seed: match.seed,
      teamA: match.battingFirst,
      teamB: match.bowlingFirst,
      teamAXI: state.squads[match.battingFirst],
      teamBXI: state.squads[match.bowlingFirst],
      ground: match.ground,
    });
    winner = superOver.winner;
    loser = superOver.loser;
    resultText = superOver.resultText;
    state.winner = winner;
    state.loser = loser;
    state.resultText = resultText;
  }

  match.result = resultText;
  match.winner = winner;
  match.loser = loser;

  const snap = getMatchSnapshot(state);
  room.completedSnapshots.push(snap);

  if (!room.inPlayoffs) {
    const winInn = winner === match.battingFirst ? state.innings[1] : state.innings[2];
    const loseInn = loser === match.battingFirst ? state.innings[1] : state.innings[2];
    recordLeagueMatch(room.pointsTable, {
      winner,
      loser,
      winInnings: { runs: winInn.runs, legalBalls: winInn.legalBalls, isAllOut: winInn.isAllOut },
      loseInnings: { runs: loseInn.runs, legalBalls: loseInn.legalBalls, isAllOut: loseInn.isAllOut },
      maxOvers: state.rules.maxOvers,
    });
    room.currentMatchIdx++;
  } else {
    advancePlayoffBracket(room.playoffBracket, match);
  }

  room.matchResults.push({ num: match.num, label: match.label, teamA: match.teamA, teamB: match.teamB, result: resultText, winner });
  roomStore.saveRoom(code);

  const standings = getSortedStandings(room.pointsTable);
  const leaderboards = computeTournamentLeaderboards(room.completedSnapshots);

  const hasMoreLeague = !room.inPlayoffs && room.currentMatchIdx < room.schedule.length;
  const hasMorePlayoffs = !room.inPlayoffs || room.playoffBracket.some(m => !m.result);

  io.to(code).emit('match-result', {
    result: resultText,
    winner,
    superOver,
    playerOfTheMatch: state.playerOfTheMatch,
    innings1: { team: match.battingFirst, score: `${state.innings[1].runs}/${state.innings[1].wickets} (${snap.scorecard1.overs})` },
    innings2: { team: match.bowlingFirst, score: `${state.innings[2].runs}/${state.innings[2].wickets} (${snap.scorecard2.overs})` },
    scorecard1: snap.scorecard1,
    scorecard2: snap.scorecard2,
    pointsTable: standings,
    playoffBracket: room.playoffBracket,
    leaderboards,
    matchResults: room.matchResults,
    hasNextMatch: hasMoreLeague || hasMorePlayoffs,
  });

  generateBroadcastDeskSummary({ stage: 'post_match', snapshot: snap, apiKey: room.geminiKey })
    .then(desk => io.to(code).emit('match:pundit-desk', { stage: 'post_match', ...desk }))
    .catch(() => {});
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🏏 CricPlay server running on http://localhost:${PORT}`);
});
