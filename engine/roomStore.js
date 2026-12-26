const fs = require('fs');
const path = require('path');
const { createRng } = require('./rng');
const { createCommentaryEngine } = require('./commentary');
const { getMatchSnapshot } = require('./matchReducer');
const { getSortedStandings, computeTournamentLeaderboards } = require('./tournament');
const { getAuctionSnapshot } = require('./auctionManager');

/**
 * Persistence Adapters (single Persistence Adapter Seam for RoomStore).
 */
function createMemoryStorageAdapter() {
  const store = new Map();
  return {
    loadAll() {
      const out = {};
      for (const [k, v] of store.entries()) {
        out[k] = JSON.parse(v);
      }
      return out;
    },
    saveRoom(code, snapshot) {
      store.set(code, JSON.stringify(snapshot));
    },
    deleteRoom(code) {
      store.delete(code);
    },
  };
}

function createJsonFileStorageAdapter(filePath) {
  function readFileSafe() {
    try {
      if (!fs.existsSync(filePath)) return {};
      const raw = fs.readFileSync(filePath, 'utf8');
      if (!raw.trim()) return {};
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeAtomic(allRooms) {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(allRooms, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  return {
    loadAll() {
      return readFileSafe();
    },
    saveRoom(code, snapshot) {
      const all = readFileSafe();
      all[code] = snapshot;
      writeAtomic(all);
    },
    deleteRoom(code) {
      const all = readFileSafe();
      if (code in all) {
        delete all[code];
        writeAtomic(all);
      }
    },
  };
}

function serializeRoom(room) {
  const players = {};
  for (const [token, p] of Object.entries(room.players || {})) {
    players[token] = {
      token,
      name: p.name,
      team: p.team,
      xi: p.xi || [],
      impact: p.impact || [],
      startingOverseasCount: p.startingOverseasCount || 0,
      ready: Boolean(p.ready),
      isAI: Boolean(p.isAI),
    };
  }

  let serializedMatch = null;
  if (room.currentMatch) {
    const m = room.currentMatch;
    serializedMatch = {
      num: m.num,
      label: m.label,
      stage: m.stage || null,
      teamA: m.teamA,
      teamB: m.teamB,
      ground: m.ground,
      phase: m.phase,
      toss: m.toss,
      tossResolved: Boolean(m.tossResolved),
      battingFirst: m.battingFirst || null,
      bowlingFirst: m.bowlingFirst || null,
      teamAConfirmed: Boolean(m.teamAConfirmed),
      teamBConfirmed: Boolean(m.teamBConfirmed),
      innings1Started: Boolean(m.innings1Started),
      innings2Started: Boolean(m.innings2Started),
      impactAConfirmed: Boolean(m.impactAConfirmed),
      impactBConfirmed: Boolean(m.impactBConfirmed),
      impactUsed: m.impactUsed || {},
      tactics: m.tactics || null,
      seed: m.seed || null,
      rngState: m.rng && typeof m.rng.getState === 'function' ? m.rng.getState() : (m.rngState ?? null),
      engineState: m.engineState || null,
      result: m.result || null,
      winner: m.winner || null,
      loser: m.loser || null,
    };
  }

  let serializedAuction = null;
  if (room.auction) {
    const a = room.auction;
    serializedAuction = {
      ...a,
      soldPlayerIds: Array.isArray(a.soldPlayerIds) ? a.soldPlayerIds : [...(a.soldPlayerIds || [])],
    };
  }

  return {
    version: 1,
    savedAt: Date.now(),
    id: room.id,
    hostToken: room.hostToken,
    geminiKey: room.geminiKey || '',
    mode: room.mode || 'standard',
    config: room.config,
    useAuction: Boolean(room.useAuction),
    aiTeamsCount: room.aiTeamsCount || 0,
    phase: room.phase,
    speedMode: room.speedMode || '1x',
    isPaused: Boolean(room.isPaused),
    pausedBy: room.pausedBy || null,
    teams: room.teams || {},
    teamOwners: room.teamOwners || {},
    players,
    schedule: room.schedule || [],
    playoffBracket: room.playoffBracket || [],
    inPlayoffs: Boolean(room.inPlayoffs),
    currentMatchIdx: room.currentMatchIdx || 0,
    currentMatch: serializedMatch,
    pointsTable: room.pointsTable || {},
    matchResults: room.matchResults || [],
    completedSnapshots: room.completedSnapshots || [],
    auction: serializedAuction,
  };
}

function hydrateRoom(raw) {
  if (!raw || !raw.id) return null;

  const players = {};
  for (const [token, p] of Object.entries(raw.players || {})) {
    players[token] = {
      ...p,
      token,
      socketId: null,
      connected: Boolean(p.isAI),
    };
  }

  let currentMatch = null;
  if (raw.currentMatch) {
    const m = raw.currentMatch;
    currentMatch = {
      ...m,
      tossTimer: null,
      rng: m.seed ? createRng(m.seed, m.rngState) : null,
      narrator: createCommentaryEngine({ cooldownSize: 20 }),
      loopActive: false,
    };
  }

  let auction = null;
  if (raw.auction) {
    auction = {
      ...raw.auction,
      soldPlayerIds: new Set(raw.auction.soldPlayerIds || []),
    };
  }

  const shouldStartPaused = raw.phase === 'match-day' || raw.phase === 'auction';

  return {
    id: raw.id,
    hostToken: raw.hostToken,
    geminiKey: raw.geminiKey || '',
    mode: raw.mode || 'standard',
    config: raw.config || { maxOvers: 20, maxOversPerBowler: 4, maxOverseasXI: 4, purseCr: 120, minSquad: 18, maxSquad: 25, maxOverseas: 8, impactSubEnabled: true },
    useAuction: Boolean(raw.useAuction),
    aiTeamsCount: raw.aiTeamsCount || 0,
    phase: raw.phase || 'lobby',
    speedMode: raw.speedMode || '1x',
    isPaused: shouldStartPaused ? true : Boolean(raw.isPaused),
    pausedBy: shouldStartPaused ? (raw.pausedBy || 'Server Restart') : (raw.pausedBy || null),
    pauseResumeResolver: null,
    teams: raw.teams || {},
    teamOwners: raw.teamOwners || {},
    players,
    schedule: raw.schedule || [],
    playoffBracket: raw.playoffBracket || [],
    inPlayoffs: Boolean(raw.inPlayoffs),
    currentMatchIdx: raw.currentMatchIdx || 0,
    currentMatch,
    pointsTable: raw.pointsTable || {},
    matchResults: raw.matchResults || [],
    completedSnapshots: raw.completedSnapshots || [],
    auction,
    auctionTimer: null,
    socketToToken: {},
  };
}

/**
 * Deep RoomStore module managing room lifecycle, stable playerToken identity,
 * auto-pause on empty room, and full save/hydrate across a single Persistence Adapter Seam.
 */
function createRoomStore(storageAdapter = createMemoryStorageAdapter()) {
  const rooms = {};

  function hydrateAll() {
    const loaded = storageAdapter.loadAll();
    let count = 0;
    for (const [code, raw] of Object.entries(loaded || {})) {
      const hydrated = hydrateRoom(raw);
      if (hydrated) {
        rooms[code] = hydrated;
        count++;
      }
    }
    return count;
  }

  function genCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let c = '';
    for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
    return rooms[c] ? genCode() : c;
  }

  function saveRoom(code) {
    const room = rooms[code];
    if (!room) return;
    storageAdapter.saveRoom(code, serializeRoom(room));
  }

  function deleteRoom(code) {
    delete rooms[code];
    storageAdapter.deleteRoom(code);
  }

  function createRoom({ code = null, hostToken, hostSocketId, playerName, geminiKey = '', teams, mode = 'standard', config, initialPhase = 'lobby', pointsTable = {} }) {
    const roomCode = code || genCode();
    const token = hostToken || `tok_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    rooms[roomCode] = {
      id: roomCode,
      hostToken: token,
      geminiKey,
      mode,
      config,
      useAuction: mode === 'auction',
      aiTeamsCount: 0,
      phase: initialPhase,
      speedMode: '1x',
      isPaused: false,
      pausedBy: null,
      pauseResumeResolver: null,
      teams,
      teamOwners: {},
      players: {
        [token]: {
          token,
          socketId: hostSocketId,
          connected: true,
          name: playerName,
          team: null,
          xi: [],
          impact: [],
          startingOverseasCount: 0,
          ready: false,
          isAI: false,
        },
      },
      socketToToken: hostSocketId ? { [hostSocketId]: token } : {},
      schedule: [],
      playoffBracket: [],
      inPlayoffs: false,
      currentMatchIdx: 0,
      currentMatch: null,
      pointsTable,
      matchResults: [],
      completedSnapshots: [],
      auction: null,
      auctionTimer: null,
    };

    saveRoom(roomCode);
    return { room: rooms[roomCode], token };
  }

  function getRoom(code) {
    return code ? rooms[String(code).toUpperCase()] || null : null;
  }

  function getTokenBySocket(code, socketId) {
    const room = getRoom(code);
    if (!room || !socketId) return null;
    return room.socketToToken[socketId] || null;
  }

  function getPlayerBySocket(code, socketId) {
    const room = getRoom(code);
    const token = getTokenBySocket(code, socketId);
    if (!room || !token) return null;
    return room.players[token] || null;
  }

  function isHostSocket(code, socketId) {
    const room = getRoom(code);
    const token = getTokenBySocket(code, socketId);
    return Boolean(room && token && room.hostToken === token);
  }

  function joinOrRebind({ code, playerToken, socketId, playerName }) {
    const room = getRoom(code);
    if (!room) return { ok: false, error: 'Room not found' };

    // 1. Returning player with existing playerToken -> rebind socket & restore ownership!
    if (playerToken && room.players[playerToken]) {
      const p = room.players[playerToken];
      if (p.socketId && room.socketToToken[p.socketId] === playerToken) {
        delete room.socketToToken[p.socketId];
      }
      p.socketId = socketId;
      p.connected = true;
      if (playerName) p.name = playerName;
      if (socketId) room.socketToToken[socketId] = playerToken;
      saveRoom(room.id);
      return {
        ok: true,
        rejoined: true,
        room,
        token: playerToken,
        isHost: room.hostToken === playerToken,
        player: p,
      };
    }

    // 2. New player joining during lobby or team-select
    if (room.phase !== 'lobby' && room.phase !== 'team-select') {
      // Allow spectator rejoin if game already started
      const spectToken = playerToken || `spec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      if (socketId) room.socketToToken[socketId] = spectToken;
      return {
        ok: true,
        rejoined: true,
        spectator: true,
        room,
        token: spectToken,
        isHost: false,
        player: null,
      };
    }

    const teamNames = Object.keys(room.teams || {});
    if (Object.keys(room.players).length >= teamNames.length) {
      return { ok: false, error: 'Room is full' };
    }

    const token = playerToken || `tok_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    room.players[token] = {
      token,
      socketId,
      connected: true,
      name: playerName || 'Player',
      team: null,
      xi: [],
      impact: [],
      startingOverseasCount: 0,
      ready: false,
      isAI: false,
    };
    if (socketId) room.socketToToken[socketId] = token;
    saveRoom(room.id);
    return {
      ok: true,
      rejoined: false,
      room,
      token,
      isHost: room.hostToken === token,
      player: room.players[token],
    };
  }

  function getConnectedHumanCount(code) {
    const room = getRoom(code);
    if (!room) return 0;
    return Object.values(room.players).filter(p => !p.isAI && p.connected).length;
  }

  function handleDisconnect(code, socketId) {
    const room = getRoom(code);
    if (!room) return { autoPaused: false, deleted: false };

    const token = room.socketToToken[socketId];
    delete room.socketToToken[socketId];
    const player = token ? room.players[token] : null;

    if (player && !player.isAI) {
      player.connected = false;
      player.socketId = null;
    }

    // If still in lobby with zero humans and not saved with progress, keep or clean up
    const connectedHumans = getConnectedHumanCount(code);
    if (room.phase === 'lobby' && connectedHumans === 0 && room.matchResults.length === 0) {
      deleteRoom(code);
      return { autoPaused: false, deleted: true, playerName: player?.name || 'Player' };
    }

    // Auto-pause active match or auction when the last human leaves!
    let autoPaused = false;
    if (connectedHumans === 0 && (room.phase === 'match-day' || room.phase === 'auction')) {
      room.isPaused = true;
      room.pausedBy = 'All players disconnected';
      autoPaused = true;
    }

    saveRoom(code);
    return { autoPaused, deleted: false, playerName: player?.name || 'Player' };
  }

  function getRejoinPayload(code, playerToken) {
    const room = getRoom(code);
    if (!room) return null;
    const player = playerToken ? room.players[playerToken] : null;
    const match = room.currentMatch;
    return {
      code: room.id,
      phase: room.phase,
      isHost: Boolean(playerToken && room.hostToken === playerToken),
      config: room.config,
      myTeam: player?.team || null,
      myXI: player?.xi || [],
      myImpact: player?.impact || [],
      mySquad: player?.team ? (room.teams[player.team] || []) : [],
      teams: Object.keys(room.teams || {}),
      isPaused: room.isPaused,
      pausedBy: room.pausedBy,
      speedMode: room.speedMode,
      schedule: room.schedule,
      playoffBracket: room.playoffBracket,
      pointsTable: getSortedStandings(room.pointsTable),
      leaderboards: computeTournamentLeaderboards(room.completedSnapshots),
      matchResults: room.matchResults,
      auctionSnapshot: room.auction ? getAuctionSnapshot(room.auction, player?.team || null) : null,
      matchSnapshot: match?.engineState ? getMatchSnapshot(match.engineState) : null,
      currentMatchMeta: match ? {
        num: match.num,
        label: match.label,
        teamA: match.teamA,
        teamB: match.teamB,
        ground: match.ground,
        toss: match.toss,
        tossResolved: match.tossResolved,
        battingFirst: match.battingFirst,
        bowlingFirst: match.bowlingFirst,
        result: match.result,
      } : null,
    };
  }

  return {
    rooms,
    hydrateAll,
    createRoom,
    getRoom,
    saveRoom,
    deleteRoom,
    getTokenBySocket,
    getPlayerBySocket,
    isHostSocket,
    joinOrRebind,
    getConnectedHumanCount,
    handleDisconnect,
    getRejoinPayload,
  };
}

module.exports = {
  createMemoryStorageAdapter,
  createJsonFileStorageAdapter,
  createRoomStore,
};
