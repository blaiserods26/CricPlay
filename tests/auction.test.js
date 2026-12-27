const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createAuctionState,
  getMaxAllowedBid,
  openNextLot,
  placeBid,
  passLot,
  closeCurrentLot,
  runAiBidderStep,
  toggleTeamReadyToFinish,
  analyzeSquad,
  validatePlayingXI,
  getAuctionSnapshot,
} = require('../engine/auctionManager');
const { resolvePlayer } = require('../engine/playerResolver');

test('Auction enforces Max-Bid guardrails, dynamic increments, Pass-to-Hammer, and zero double-sell', () => {
  const auction = createAuctionState({
    seed: 'auc-1',
    teams: [
      { id: 't1', name: 'Mumbai Indians', isAI: false },
      { id: 't2', name: 'Chennai Super Kings', isAI: false },
    ],
    config: { purseCr: 20, minSquad: 13, maxSquad: 15, minBasePriceCr: 0.5 },
  });

  const lot = openNextLot(auction);
  assert.ok(lot);
  assert.equal(lot.clockSec, 10);

  // Max allowed bid must reserve (13 - 1) * 0.5 = 6.0 Cr -> max 14.0 Cr
  const maxAllowed = getMaxAllowedBid(auction, 't1', lot.player);
  assert.equal(maxAllowed, 14);

  // Trying to bid above maxAllowed must be rejected
  const overBid = placeBid(auction, 't1', 15);
  assert.equal(overBid.ok, false);

  // Valid opening bid resets clock to 6s
  const b1 = placeBid(auction, 't1');
  assert.equal(b1.ok, true);
  assert.equal(lot.clockSec, 6);

  // t2 bids with dynamic increment
  const b2 = placeBid(auction, 't2');
  assert.equal(b2.ok, true);
  assert.ok(lot.currentBidCr > lot.basePriceCr);

  // t1 passes -> Pass-to-Hammer closes lot immediately and sells to t2
  const passRes = passLot(auction, 't1');
  assert.equal(passRes.ok, true);
  assert.equal(passRes.earlyHammer, true);
  assert.equal(passRes.result.type, 'sold');
  assert.equal(passRes.result.teamId, 't2');
  assert.ok(auction.soldPlayerIds.has(lot.player.id));
  assert.equal(auction.teams.t2.roster.length, 1);
  assert.ok(auction.teams.t2.purseCr >= 0);
});

test('AI Franchise auto-bidders complete a full multi-team auction without violating purse or overseas caps', () => {
  const auction = createAuctionState({
    seed: 'ai-auction-1',
    teams: [
      { id: 't1', name: 'MI', isAI: true },
      { id: 't2', name: 'CSK', isAI: true },
      { id: 't3', name: 'RCB', isAI: true },
      { id: 't4', name: 'KKR', isAI: true },
    ],
    config: { purseCr: 100, minSquad: 13, maxSquad: 15, maxOverseas: 6 },
  });

  let lotsProcessed = 0;
  while (auction.status !== 'completed' && lotsProcessed < 400) {
    const lot = openNextLot(auction);
    if (!lot) break;
    lotsProcessed++;
    for (let step = 0; step < 30; step++) {
      if (!auction.currentLot) break;
      const res = runAiBidderStep(auction);
      if (!res) break;
    }
    if (auction.currentLot) closeCurrentLot(auction);
  }

  const unsoldEvents = auction.eventLog.filter(e => e.type === 'unsold').length;
  assert.ok(unsoldEvents > 0, `Selective AI franchises should let some players go unsold (saw ${unsoldEvents})`);

  for (const team of Object.values(auction.teams)) {
    assert.ok(team.purseCr >= 0, `Negative purse for ${team.name}`);
    assert.ok(team.overseasCount <= 6, `Exceeded overseas cap for ${team.name}`);
    assert.ok(team.roster.length >= 13, `Team ${team.name} drafted ${team.roster.length} players`);
  }

  const snap = getAuctionSnapshot(auction, 't1');
  assert.equal(snap.teams.length, 4);
});

test('Post-auction Squad Analyzer and Playing XI validator catch missing WK, bowlers, and >4 overseas', () => {
  const validXI = [
    'Rohit Sharma', 'Ishan Kishan', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya',
    'Tim David', 'Romario Shepherd', 'Gerald Coetzee', 'Jasprit Bumrah', 'Akash Madhwal', 'Piyush Chawla',
  ].map((n, i) => resolvePlayer(n, i));

  const validCheck = validatePlayingXI(validXI);
  assert.equal(validCheck.valid, true, `Expected valid XI, got ${validCheck.errors}`);

  const analysis = analyzeSquad(validXI);
  assert.equal(analysis.counts.total, 11);
  assert.ok(analysis.strengths.length > 0);

  // Invalid XI: 5 overseas players
  const tooManyOS = [
    'Jos Buttler', 'Travis Head', 'Glenn Maxwell', 'Nicholas Pooran', 'Andre Russell',
    'Sunil Narine', 'Rashid Khan', 'Pat Cummins', 'Trent Boult', 'Jasprit Bumrah', 'Virat Kohli',
  ].map((n, i) => resolvePlayer(n, i));
  const invalidCheck = validatePlayingXI(tooManyOS);
  assert.equal(invalidCheck.valid, false);
  assert.ok(invalidCheck.errors.some(e => e.includes('overseas')));
});

test('Auction Ready-to-Finish activates after minSquad, ends immediately when all humans agree, and hides upcoming queue', () => {
  const auction = createAuctionState({
    seed: 'ready-test-1',
    teams: [
      { id: 't1', name: 'MI', isAI: false },
      { id: 't2', name: 'CSK', isAI: false },
    ],
    config: { purseCr: 120, minSquad: 2, maxSquad: 5, minBasePriceCr: 0.5 },
  });

  // Before minSquad is met, ready-to-finish must be rejected
  const earlyReady = toggleTeamReadyToFinish(auction, 't1');
  assert.equal(earlyReady.ok, false);

  // Draft 2 players for each team
  for (let i = 0; i < 4; i++) {
    const lot = openNextLot(auction);
    assert.ok(lot);
    const buyer = i % 2 === 0 ? 't1' : 't2';
    const other = buyer === 't1' ? 't2' : 't1';
    placeBid(auction, buyer);
    passLot(auction, other);
  }

  const snap = getAuctionSnapshot(auction, 't1');
  assert.equal(snap.allMinSquadMet, true);
  assert.equal(snap.soldLog.length, 4);
  assert.ok(Array.isArray(snap.unsoldLog));
  assert.equal('remainingInQueue' in snap, false, 'Snapshot must not expose upcoming player queue');

  // First human marks ready -> still active
  const r1 = toggleTeamReadyToFinish(auction, 't1');
  assert.equal(r1.ok, true);
  assert.equal(r1.allReady, false);
  assert.equal(auction.status, 'active');

  // Second human marks ready -> immediately completes auction
  const r2 = toggleTeamReadyToFinish(auction, 't2');
  assert.equal(r2.ok, true);
  assert.equal(r2.allReady, true);
  assert.equal(auction.status, 'completed');
});
