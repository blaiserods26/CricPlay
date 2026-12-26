const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs');
const {
  createMemoryStorageAdapter,
  createJsonFileStorageAdapter,
  createRoomStore,
} = require('../engine/roomStore');
const { createRng } = require('../engine/rng');
const { createMatchState } = require('../engine/matchReducer');
const { simulateNextBall } = require('../engine/ballResolver');
const { createAuctionState, openNextLot, placeBid, closeCurrentLot } = require('../engine/auctionManager');

const SAMPLE_TEAMS = {
  'Mumbai Indians': [
    'Rohit Sharma', 'Quinton de Kock', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya',
    'Will Jacks', 'Mitchell Santner', 'Naman Dhir', 'Jasprit Bumrah', 'Trent Boult', 'Deepak Chahar',
  ],
  'Chennai Super Kings': [
    'Ruturaj Gaikwad', 'Sanju Samson', 'MS Dhoni', 'Dewald Brevis', 'Shivam Dube',
    'Noor Ahmad', 'Khaleel Ahmed', 'Nathan Ellis', 'Rahul Chahar', 'Matthew Short', 'Anshul Kamboj',
  ],
};

test('Stable playerToken rebinds returning player across disconnects preserving host & team ownership', () => {
  const storage = createMemoryStorageAdapter();
  const store = createRoomStore(storage);

  const { room, token: hostToken } = store.createRoom({
    code: 'SAVE01',
    hostToken: 'tok_host',
    hostSocketId: 'sock_1',
    playerName: 'Host',
    teams: SAMPLE_TEAMS,
    mode: 'prebuilt',
    initialPhase: 'team-select',
    config: { maxOvers: 10, maxOversPerBowler: 2, maxOverseasXI: 4, purseCr: 100, minSquad: 13, maxSquad: 15, maxOverseas: 6, impactSubEnabled: true },
  });

  // Claim team and move to match-day
  room.players[hostToken].team = 'Mumbai Indians';
  room.teamOwners['Mumbai Indians'] = hostToken;
  room.phase = 'match-day';
  store.saveRoom('SAVE01');

  // Disconnect -> should auto-pause since 0 humans left
  const disc = store.handleDisconnect('SAVE01', 'sock_1');
  assert.equal(disc.autoPaused, true);
  assert.equal(room.isPaused, true);
  assert.equal(store.getConnectedHumanCount('SAVE01'), 0);

  // Rejoin with NEW socketId and SAME playerToken
  const rejoin = store.joinOrRebind({
    code: 'SAVE01',
    playerToken: 'tok_host',
    socketId: 'sock_2',
    playerName: 'Host',
  });
  assert.equal(rejoin.ok, true);
  assert.equal(rejoin.rejoined, true);
  assert.equal(rejoin.isHost, true);
  assert.equal(rejoin.player.team, 'Mumbai Indians');
  assert.equal(store.isHostSocket('SAVE01', 'sock_2'), true);
});

test('Full save & hydrate across simulated server restart preserves match state, deterministic RNG, and auction state', () => {
  const storage = createMemoryStorageAdapter();
  const store1 = createRoomStore(storage);

  const { room, token } = store1.createRoom({
    code: 'RESTRT',
    hostToken: 'tok_a',
    hostSocketId: 'sock_a',
    playerName: 'Alice',
    teams: SAMPLE_TEAMS,
    mode: 'standard',
    initialPhase: 'match-day',
    config: { maxOvers: 10, maxOversPerBowler: 2, maxOverseasXI: 4, purseCr: 120, minSquad: 18, maxSquad: 25, maxOverseas: 8, impactSubEnabled: true },
  });

  // Simulate 6 balls of an active match
  const seed = 'resume-seed-99';
  const rng = createRng(seed);
  const engineState = createMatchState({
    matchId: 'RESTRT_m1',
    roomId: 'RESTRT',
    seed,
    teamA: 'Mumbai Indians',
    teamB: 'Chennai Super Kings',
    battingFirst: 'Mumbai Indians',
    bowlingFirst: 'Chennai Super Kings',
    battingFirstXI: SAMPLE_TEAMS['Mumbai Indians'],
    bowlingFirstXI: SAMPLE_TEAMS['Chennai Super Kings'],
    maxOvers: 10,
    maxOversPerBowler: 2,
  });
  for (let i = 0; i < 6; i++) simulateNextBall(engineState, rng);
  const expectedNextBall = simulateNextBall(
    JSON.parse(JSON.stringify(engineState)),
    createRng(seed, rng.getState())
  );

  // Also attach an auction state with a sold player to verify Set serialization
  const auction = createAuctionState({
    roomId: 'RESTRT',
    seed: 'auc-resume',
    teams: [{ id: 'Mumbai Indians', name: 'Mumbai Indians', isAI: false }],
  });
  openNextLot(auction);
  placeBid(auction, 'Mumbai Indians');
  const sold = closeCurrentLot(auction);

  room.currentMatch = {
    num: 1, label: 'Match 1', teamA: 'Mumbai Indians', teamB: 'Chennai Super Kings',
    ground: 'Wankhede Stadium, Mumbai', seed, rng, engineState,
  };
  room.auction = auction;
  room.isPaused = false;
  store1.saveRoom('RESTRT');

  // Simulated server restart: brand new RoomStore reading from same storage adapter!
  const store2 = createRoomStore(storage);
  const hydratedCount = store2.hydrateAll();
  assert.equal(hydratedCount, 1);

  const restored = store2.getRoom('RESTRT');
  assert.ok(restored);
  assert.equal(restored.isPaused, true, 'Hydrated mid-match room must start paused on boot');
  assert.equal(restored.config.maxOvers, 10);
  assert.equal(restored.currentMatch.engineState.innings[1].runs, engineState.innings[1].runs);
  assert.equal(restored.auction.soldPlayerIds instanceof Set, true);
  assert.equal(restored.auction.soldPlayerIds.has(sold.player.id), true);

  // Resuming RNG produces the exact next ball!
  const actualNextBall = simulateNextBall(restored.currentMatch.engineState, restored.currentMatch.rng);
  assert.equal(actualNextBall.runs.total, expectedNextBall.runs.total);
  assert.equal(actualNextBall.delivery.type, expectedNextBall.delivery.type);
});

test('Auto-pause only triggers when the LAST human disconnects', () => {
  const storage = createMemoryStorageAdapter();
  const store = createRoomStore(storage);

  const { room } = store.createRoom({
    code: 'TWO001',
    hostToken: 'tok_1',
    hostSocketId: 's1',
    playerName: 'P1',
    teams: SAMPLE_TEAMS,
    initialPhase: 'lobby',
    config: { maxOvers: 20, maxOversPerBowler: 4, maxOverseasXI: 4, purseCr: 120, minSquad: 18, maxSquad: 25, maxOverseas: 8, impactSubEnabled: true },
  });
  store.joinOrRebind({ code: 'TWO001', playerToken: 'tok_2', socketId: 's2', playerName: 'P2' });
  room.phase = 'match-day';
  room.isPaused = false;

  const firstLeave = store.handleDisconnect('TWO001', 's1');
  assert.equal(firstLeave.autoPaused, false);
  assert.equal(room.isPaused, false);

  const secondLeave = store.handleDisconnect('TWO001', 's2');
  assert.equal(secondLeave.autoPaused, true);
  assert.equal(room.isPaused, true);
});

test('Atomic JSON file persistence adapter round-trips safely and handles missing files', () => {
  const tmpFile = path.join(os.tmpdir(), `cricplay-store-test-${Date.now()}.json`);
  try {
    const adapter = createJsonFileStorageAdapter(tmpFile);
    assert.deepEqual(adapter.loadAll(), {});

    adapter.saveRoom('ABC123', { id: 'ABC123', phase: 'match-day' });
    const loaded = adapter.loadAll();
    assert.equal(loaded.ABC123.phase, 'match-day');

    adapter.deleteRoom('ABC123');
    assert.deepEqual(adapter.loadAll(), {});
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});
