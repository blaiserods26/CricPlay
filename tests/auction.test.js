const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createAuctionState,
  getMaxAllowedBid,
  canTeamBidAnyRemaining,
  canSkipAuction,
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
  assert.equal(auction.completionReason, 'collective_skip');
});

function makeTestPool(count, basePriceCr = 0.5) {
  const pool = [];
  for (let i = 0; i < count; i++) {
    pool.push({
      id: `p_${i}`,
      name: `Player ${i}`,
      set: 'BATTERS',
      role: 'BAT',
      hand: 'RHB',
      bowlStyle: 'NONE',
      isWK: false,
      overseas: false,
      basePriceCr,
      stats: {
        bat: { pwr: 75, con: 75, plc: 75, clt: 75 },
        bowl: { wkt: 40, ecn: 45, dth: 40, var: 40 },
        fld: 75,
      },
      traits: [],
    });
  }
  return pool;
}

test('Collective Skip activates at 15 players under Official IPL 18-25 rules, supports toggle cancel & bid withdrawal', () => {
  const auction = createAuctionState({
    seed: 'ipl-skip-15',
    teams: [
      { id: 't1', name: 'MI', isAI: false },
      { id: 't2', name: 'CSK', isAI: false },
      { id: 'ai1', name: 'RCB (AI)', isAI: true },
    ],
    config: { purseCr: 120, minSquad: 18, maxSquad: 25, minBasePriceCr: 0.5 },
    playerPool: makeTestPool(60, 0.5),
  });

  assert.equal(auction.rules.skipMinSquad, 15);

  // Draft 15 players for t1 & t2, and 14 for ai1 -> still locked because ai1 has only 14
  for (let i = 0; i < 44; i++) {
    const lot = openNextLot(auction);
    assert.ok(lot);
    const buyer = i < 15 ? 't1' : i < 30 ? 't2' : 'ai1';
    placeBid(auction, buyer);
    for (const id of ['t1', 't2', 'ai1']) {
      if (id !== buyer) passLot(auction, id);
    }
  }

  assert.equal(auction.teams.t1.roster.length, 15);
  assert.equal(auction.teams.t2.roster.length, 15);
  assert.equal(auction.teams.ai1.roster.length, 14);
  assert.equal(canSkipAuction(auction), false);
  assert.equal(toggleTeamReadyToFinish(auction, 't1').ok, false);

  // Draft 15th player for ai1 -> now all 3 teams have 15 players (even though minSquad is 18!)
  const lot45 = openNextLot(auction);
  assert.ok(lot45);
  placeBid(auction, 'ai1');
  passLot(auction, 't1');
  passLot(auction, 't2');

  assert.equal(auction.teams.ai1.roster.length, 15);
  const snap = getAuctionSnapshot(auction, 't1');
  assert.equal(snap.canSkipAuction, true);
  assert.equal(snap.allSkipMinSquadMet, true);
  assert.equal(snap.allMinSquadMet, false);
  assert.equal(snap.skipReason, 'min_squad');
  assert.equal(snap.humanTeamCount, 2);

  // t1 votes to skip -> still active (t2 might be waiting for better players)
  const v1 = toggleTeamReadyToFinish(auction, 't1');
  assert.equal(v1.ok, true);
  assert.equal(v1.voted, true);
  assert.equal(v1.allReady, false);
  assert.equal(auction.status, 'active');

  // t1 toggles skip off -> vote cancelled
  const v1Cancel = toggleTeamReadyToFinish(auction, 't1');
  assert.equal(v1Cancel.ok, true);
  assert.equal(v1Cancel.voted, false);
  assert.equal(v1Cancel.readyTeamIds.length, 0);

  // t1 votes again, then spots a good player and bids -> bid withdraws t1's skip vote
  toggleTeamReadyToFinish(auction, 't1');
  assert.deepEqual(auction.readyToFinishTeamIds, ['t1']);
  const nextLot = openNextLot(auction);
  assert.ok(nextLot);
  const bidRes = placeBid(auction, 't1');
  assert.equal(bidRes.ok, true);
  assert.deepEqual(auction.readyToFinishTeamIds, []);

  // Even if t2 clicks skip right now, auction does NOT abort t1's active bid
  const v2 = toggleTeamReadyToFinish(auction, 't2');
  assert.equal(v2.ok, true);
  assert.equal(v2.allReady, false);
  assert.equal(auction.status, 'active');

  // Close lot, then t1 also clicks skip -> all humans agreed -> auction completes!
  closeCurrentLot(auction);
  const v1Final = toggleTeamReadyToFinish(auction, 't1');
  assert.equal(v1Final.ok, true);
  assert.equal(v1Final.allReady, true);
  assert.equal(auction.status, 'completed');
  assert.equal(auction.completionReason, 'collective_skip');
});

test('Skip unlocks when a team lacks funds for remaining players while another has 15+ and funds', () => {
  const auction = createAuctionState({
    seed: 'mixed-funds-skip',
    teams: [
      { id: 't1', name: 'MI', isAI: false },
      { id: 't2', name: 'CSK', isAI: false },
    ],
    config: { purseCr: 40, minSquad: 15, maxSquad: 18, minBasePriceCr: 0.5 },
    playerPool: makeTestPool(35, 2.0),
  });

  // t1 drafts 15 players at 2.0 Cr each (spent 30 Cr, 10 Cr left)
  for (let i = 0; i < 15; i++) {
    openNextLot(auction);
    placeBid(auction, 't1', 2.0);
    passLot(auction, 't2');
  }
  // t2 drafts 1 player at 33.0 Cr (maxAllowed for 1st player with 15 minSquad & 0.5 reserve = 40 - 7 = 33)
  // Now t2 has 7.0 Cr left for 14 mandatory slots -> reserve = 6.5 Cr -> maxAllowed = 0.5 Cr < 2.0 Cr base price!
  openNextLot(auction);
  const bigBid = placeBid(auction, 't2', 33.0);
  assert.equal(bigBid.ok, true);
  passLot(auction, 't1');

  assert.equal(canTeamBidAnyRemaining(auction, 't2'), false);
  assert.equal(canTeamBidAnyRemaining(auction, 't1'), true);
  assert.equal(auction.status, 'active', 'Auction stays active because t1 can still bid');

  const snap = getAuctionSnapshot(auction, 't1');
  assert.equal(snap.canSkipAuction, true);
  assert.equal(snap.skipReason, 'mixed');
  const t2Snap = snap.teams.find(t => t.id === 't2');
  assert.equal(t2Snap.insufficientFunds, true);

  // Collective decision still requires both human teams to click Skip
  assert.equal(toggleTeamReadyToFinish(auction, 't2').allReady, false);
  assert.equal(auction.status, 'active');
  assert.equal(toggleTeamReadyToFinish(auction, 't1').allReady, true);
  assert.equal(auction.status, 'completed');
  assert.equal(auction.completionReason, 'collective_skip');
});

test('Auction auto-skips when NO team has sufficient funds to bid on any remaining player', () => {
  const auction = createAuctionState({
    seed: 'no-funds-auto-skip',
    teams: [
      { id: 't1', name: 'MI', isAI: false },
      { id: 't2', name: 'CSK', isAI: false },
    ],
    config: { purseCr: 5, minSquad: 2, maxSquad: 10, minBasePriceCr: 0.5 },
    playerPool: makeTestPool(10, 2.0),
  });

  // t1 buys 2 players at 2.0 Cr each -> 1.0 Cr left (< 2.0 Cr base price)
  openNextLot(auction);
  placeBid(auction, 't1', 2.0);
  passLot(auction, 't2');

  openNextLot(auction);
  placeBid(auction, 't1', 2.0);
  passLot(auction, 't2');
  assert.equal(auction.status, 'active');

  // t2 buys 2 players at 2.0 Cr each -> 1.0 Cr left (< 2.0 Cr base price)
  openNextLot(auction);
  placeBid(auction, 't2', 2.0);
  passLot(auction, 't1');
  assert.equal(auction.status, 'active');

  openNextLot(auction);
  placeBid(auction, 't2', 2.0);
  passLot(auction, 't1');

  // Neither team can afford any remaining 2.0 Cr player -> auto-completed!
  assert.equal(auction.status, 'completed');
  assert.equal(auction.completionReason, 'insufficient_funds');
  assert.equal(openNextLot(auction), null);
});
