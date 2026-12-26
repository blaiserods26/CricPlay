# 09: Live Multiplayer Auction Engine & Bidding Room UI

**What to build:** Build the end-to-end live multiplayer IPL auction—configurable purse and squad rules (default ₹100 Cr, 13–15 squad size, max 6 Overseas in squad / 4 in XI), structured internally shuffled IPL sets, dynamic bid increments, a Pass-to-Hammer shot clock (10s initial, 6s reset on bid, instant hammer when all other eligible teams pass), server-enforced Max-Bid guardrails, atomic player ownership, an accelerated unsold round, reconnectable event log, and the Auction Room UI with scannable 4+4+1 player cards and purse/slot dashboards.

**Blocked by:** 01: Seeded Player DNA, Venue Profiles & OCR Fallback Resolver

**Status:** resolved

- [x] Host can launch a room in Live Auction mode alongside existing default-squad and OCR-upload modes, with configurable purse, squad size, and overseas limits.
- [x] Players are auctioned in structured sets (Marquee, Batters, All-Rounders, Wicketkeepers, Pacers, Spinners, Budget Steals) followed by an accelerated unsold round.
- [x] Server enforces dynamic bid increments (+₹25L under ₹2 Cr, +₹50L for ₹2–5 Cr, +₹1 Cr above ₹5 Cr), Pass-to-Hammer early close, anti-sniping 6s reset, atomic ownership (no double-selling), and the Max-Bid guardrail so no team can go negative or fail to fill mandatory slots.
- [x] Auction Room UI displays the active player's 4+4+1 stats, role, handedness, bowling style, trait upsides/counters, live bid/timer, Pass/Bid controls, and each team's remaining purse and roster slots.
- [x] Reconnecting clients restore exact auction state from the authoritative server log.
- [x] Automated auction tests verify Max-Bid guardrails, concurrent bid race handling, Pass-to-Hammer timing via injectable clock, unsold recycling, and zero double-sell invariants.
