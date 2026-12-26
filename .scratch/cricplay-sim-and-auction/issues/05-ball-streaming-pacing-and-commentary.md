# 05: Ball-by-Ball Streaming, Adaptive Pacing, Reconnect Sync & Offline Causal Commentary

**What to build:** Upgrade live match broadcasting from over-by-over dumps to sequenced ball-by-ball streaming with drama-scaled pacing, host speed controls (1x Live, 2x Fast, Over-by-Over, Skip to Result), full snapshot reconnection sync, venue-calibrated Win Probability, and a causal offline narrator with an LRU cooldown cache so commentary stays varied and never repeats recent lines.

**Blocked by:** 02: Authoritative Ball-by-Ball Reducer, Rules Engine & Exact NRR, 03: 4-Stage Causal Ball Resolver & Duel Memory

**Status:** resolved

- [x] Live matches stream versioned, sequenced ball events (with over-end, wicket, milestone, innings-break, and result events) paced by drama (faster on dots/singles, longer on boundaries, wickets, and milestones).
- [x] Host can switch simulation speed live between 1x Live, 2x Fast, Over-by-Over, and Skip to Result without corrupting state or skipping score updates.
- [x] Reconnecting clients immediately receive an authoritative match snapshot and resume in exact sequence sync with the rest of the lobby.
- [x] Venue-calibrated Win Probability updates dynamically using venue par score, wickets in hand, phase, and required run rate (no hardcoded 170 par).
- [x] Offline causal narrator composes ball commentary directly from structured delivery fields (setup, delivery, shot, contact, field result, match context) and blocks the last 20 used phrase IDs via an LRU cooldown cache.
- [x] Automated protocol tests verify monotonic sequence ordering, speed-mode completion, snapshot reconnect restoration, and commentary non-repetition.
