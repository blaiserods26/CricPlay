# CricPlay — Causal Match Simulation, Broadcast UI & Live Auction Spec

Status: ready-for-agent

## Problem Statement

CricPlay's current match simulation feels generic, passive, and disconnected from real T20 cricket. Players have no authentic identities because stats are synthesized solely from batting-order slot and a name hash—moving a bowler up the order turns them into a specialist batter. Every delivery is a flat weighted random roll across six outcomes with no extras, no 3s, no batter settledness, no bowling-style matchups, and no venue-calibrated par scores. Human players have no tactical agency during a match: toss decisions are random, bowlers are picked by hardcoded array index, and Impact Subs can only be swapped at the innings break. Match presentation lacks individual scorecards, fall of wickets, and graphs; multiple wickets in one over overwrite each other; partial final overs are logged as whole overs (skewing Net Run Rate); ties are decided by a coin flip; commentary repeats from four canned templates; and leagues end without playoffs. Finally, squad creation relies only on static presets or screenshot uploads rather than a competitive multiplayer auction.

## Solution

Upgrade CricPlay into a real-time multiplayer IPL-style T20 franchise game built around two tightly connected loops—shipped in order, starting with the **Match Simulation & Broadcast Experience** and followed by the **Live Multiplayer Auction**:

1. **Unified Player DNA, Traits & Chemistry:** Replace hash-based stats with a curated IPL player database using a compact, auction-scannable stat profile (4 batting stats, 4 bowling stats, 1 fielding stat), handedness, bowling style, wicketkeeper flag, 11 trade-off traits, and 7 active partnership/bowling-unit synergies plus a Collapse Penalty anti-synergy. Custom squads uploaded via OCR continue to work via fuzzy matching and deterministic archetype fallbacks.
2. **4-Stage Causal Ball-by-Ball Engine:** Resolve each delivery through a deterministic, seeded causal pipeline (`Bowler Plan & Execution → Batter Intent & Shot → Contact & Wagon Zone → Field, Running & Extras`) with short-term duel memory, venue profiles, full extras and free hits, exact integer legal-ball NRR math, Super Over tie-breakers, and a 4-match IPL Playoff bracket.
3. **Zero-Stall Multiplayer Tactics & Broadcast UI:** Give captains meaningful live decisions without slowing down lobbies—a 10-second toss choice with AI fallback, non-blocking live Batting/Bowling Intent and Field Preset toggles, an in-over Bowler Queue with zero pause between overs, and a live Impact Sub. Stream sequenced ball-by-ball events with adaptive pacing, host speed controls, a 4-tab scorecard, inline SVG charts (Worm, Manhattan, Mini Pitch Map, Wagon Wheel), venue-calibrated win probability, an LRU-cooled offline causal narrator, and optional async Gemini pundit summaries.
4. **Live Multiplayer Auction & Post-Auction Squad Analysis:** Let friends draft balanced squads from structured IPL sets under a configurable purse and overseas cap, using a fast Pass-to-Hammer shot clock, dynamic bid increments, server-enforced max-bid guardrails, personalized synergy previews, optional AI franchise auto-bidders, and a pre-tournament squad strength/weakness breakdown.

## User Stories

1. As a player, I want real IPL players to have distinct batting, bowling, and fielding profiles, so that stars behave authentically instead of being defined by their lineup slot.
2. As a host uploading auction screenshots via OCR, I want recognized player names to fuzzy-match against the curated player database and unknown names to receive sensible archetype-based fallback profiles, so that custom OCR squads work seamlessly in the upgraded engine.
3. As a player, I want every batting and bowling trait to carry both a clear upside and an exploitable counter, so that no single player or trait is unbeatable.
4. As a player, I want a Destroyer batter to look for boundaries and punish missed lengths while remaining vulnerable to accurate wide yorkers, so that player identity is visible ball by ball.
5. As a player, I want a Sheet Anchor batter to rotate strike and stabilize collapses while struggling to accelerate solo at high required run rates, so that lineup balance matters.
6. As a player, I want phase-specialist traits (Powerplay Enforcer, Death Finisher, New-Ball Swing, Choke Artist, Death Specialist) to shine in their intended overs and lose effectiveness outside them, so that batting order and bowling rotation reward cricket knowledge.
7. As a player, I want matchup traits (Spin Basher vs. Express Pace, Partnership Breaker vs. set batters, 360° Unorthodox vs. defensive fields) to create real tactical counters, so that opposition weaknesses can be exploited.
8. As a player, I want active batting partnerships (Blitzkrieg, Fire & Ice, Left-Right Disruption) to trigger visible live synergy effects with realistic trade-offs, so that pairing complementary batters feels rewarding.
9. As a player, I want an overly aggressive lineup with four or more Destroyers/Enforcers and no Sheet Anchor to suffer a Collapse Penalty after early Powerplay wickets, so that reckless all-hitter lineups carry risk.
10. As a player, I want complementary bowling units (Twin Threat, Spin Chokehold, Death Lock) to build sustained pressure across overs, so that bowling attack construction matters as much as batting.
11. As a player, I want each ball to be resolved through bowler plan, execution quality, batter intent, shot selection, contact quality, wagon-wheel zone, and field placement, so that outcomes feel causally connected to cricket rather than a flat random roll.
12. As a player, I want bowler execution misses to produce realistic consequences (missed yorkers becoming low full tosses, missed bouncers becoming wides or pull bait), so that pressure and composure visibly affect the game.
13. As a player, I want short-term duel memory (recent delivery lengths, consecutive dot balls, batter settledness/eye-in, and bowler composure) to influence upcoming balls, so that setups, pressure spells, and momentum swings emerge naturally.
14. As a player, I want wides, no-balls, free hits, byes, leg-byes, and three-run deliveries to be simulated accurately according to T20 rules, so that matches reflect real cricket.
15. As a player, I want all standard dismissal types (bowled, caught, caught behind, LBW, stumped, run out, hit wicket) to respect free-hit and delivery rules, so that dismissals are always rule-correct.
16. As a player, I want multiple wickets or a hat-trick in the same over to all be recorded individually without overwriting each other, so that dramatic overs are preserved accurately.
17. As a player, I want each IPL venue to have its own par score, pitch type, boundary factor, and second-innings dew chance, so that playing at Chinnaswamy feels different from playing at Chepauk or Ekana.
18. As a player, I want second-innings dew to reduce spinner effectiveness and increase wides and boundaries, so that chasing conditions genuinely influence toss and bowling strategy.
19. As a toss-winning captain, I want to see the venue pitch and dew forecast and choose to bat or bowl within a 10-second timer (with smart AI fallback), so that winning the toss is a meaningful decision without stalling the lobby.
20. As a batting captain, I want to toggle team batting intent (Consolidate, Balanced, Attack) live at any time without pausing the match, so that I can steer the innings in real time.
21. As a bowling captain, I want to toggle bowling intent (Contain, Balanced, Strike) and field presets (Attacking, Ring, Boundary Riders, Leg-Side Trap) live at any time, so that I can react to partnerships and match situations immediately.
22. As a bowling captain, I want to queue my next eligible bowler and bowling plan (Attack Stumps, Wide Yorkers, Pace Off, Short) while the current over is still in progress, so that there is zero dead pause between overs.
23. As a bowling captain, I want the server to enforce legal bowler eligibility (max 4 overs, no consecutive overs, derived from player profiles rather than batting-order slots) and auto-select a phase-appropriate bowler if I don't queue one, so that matches never stall or break cricket rules.
24. As a captain, I want to deploy my single Impact Sub at any point during the match (executing cleanly at the next wicket or end of over, with an innings-break prompt if unused), so that I can react tactically just like in the IPL.
25. As a spectator in a multiplayer lobby whose team is not currently playing, I want to watch the live ball-by-ball feed, submit a quick win prediction, and send live emoji reactions, so that I stay engaged between my own matches.
26. As a host, I want simulation speed controls (1x Live, 2x Fast, Over-by-Over, Skip to Result), so that our lobby can savor close finishes and speed through routine matches.
27. As a player, I want live ball-by-ball streaming with adaptive drama-scaled pacing (faster on dots/singles, longer pauses on boundaries, wickets, and milestones), so that every match feels like a real broadcast.
28. As a player, I want a persistent live scoreboard showing score, exact overs, CRR/RRR, striker and non-striker stats, current bowler figures, "This Over" ball pills, active Synergy Badges, and a venue-calibrated Win Probability bar, so that I can read the match state at a glance.
29. As a player, I want a 4-tab scorecard (Batting, Bowling, Fall of Wickets & Partnerships, Extras & Over-by-Over) plus automated Player of the Match calculation, so that I can inspect full match performances.
30. As a player, I want inline SVG broadcast visuals (Mini Pitch Map, Wagon Wheel, Worm Graph, and Manhattan Chart) updated from live match events, so that I can see scoring zones, setups, and momentum shifts visually.
31. As a player, I want varied, context-aware offline ball-by-ball commentary that never repeats recent lines within an innings, so that commentary stays fresh even without an AI key.
32. As a host with an optional Gemini API key, I want non-blocking AI pundit summaries at the innings break and post-match grounded strictly in verified match statistics, while silently falling back to offline commentary if no key is set or the API fails, so that AI enhances the broadcast without ever blocking or hallucinating scores.
33. As a player who temporarily disconnects during a match or auction, I want reconnecting to restore the exact authoritative state via a snapshot and monotonic event sequence, so that my UI never desyncs from the rest of the lobby.
34. As a tournament participant, I want Net Run Rate calculated from exact integer legal balls (counting full 20 overs when a team is all out, and exact balls faced when a chase finishes mid-over), so that league standings are mathematically accurate.
35. As a tournament participant, I want tied matches to be settled by a real simulated 1-over, 2-wicket Super Over (with a 10-second captain pick for 3 batters and 1 bowler, plus AI fallback), so that ties feel thrilling instead of arbitrary.
36. As a tournament participant, I want the top four league teams to advance automatically into a 4-match IPL Playoff bracket (Qualifier 1, Eliminator, Qualifier 2, Final), so that the season builds to a proper championship.
37. As a tournament participant, I want a Tournament Hub displaying Orange Cap, Purple Cap, MVP Leaderboard, and the Playoff Bracket, so that season-long performances are celebrated.
38. As a host setting up a multiplayer auction, I want configurable rules (default ₹100 Cr purse, 13–15 squad size, max 6 Overseas in squad / max 4 in XI) and optional AI Franchise auto-bidders to fill empty seats, so that any group size can run a full IPL-style league.
39. As a manager in the live auction, I want players presented in structured, internally shuffled IPL sets (Marquee, Batters, All-Rounders, Wicketkeepers, Pacers, Spinners, Budget Steals, plus an accelerated unsold round), so that the auction has realistic pacing and finishes in 20–30 minutes.
40. As a manager in the live auction, I want a fast Pass-to-Hammer shot clock (10s initial, resetting to 6s on each bid, hammering immediately when all other eligible teams pass) and dynamic bid increments, so that bidding stays intense without dragging.
41. As a manager in the live auction, I want the server to enforce a Max-Bid guardrail (`remainingPurse - (openMandatorySlots - 1) * minBasePrice`) and atomic player ownership, so that no team can overspend, brick its roster, or double-buy a player.
42. As a manager viewing an auction player card, I want to see the compact 4+4+1 stats, trait upsides/counters, and private personalized Synergy Preview badges showing combos unlocked with my current roster, so that I can make smart bids within 10 seconds.
43. As a manager after the auction ends, I want a squad strength and weakness analysis covering phase batting/bowling, spin/pace balance, wicketkeeper coverage, and overseas compliance while selecting my Playing XI and Impact Subs, so that my auction strategy carries directly into Match 1.

## Implementation Decisions

### Build Order & Delivery Phasing
- **Simulation & Broadcast first, Auction second:** Deliver in five vertical slices—(1) Data Foundation, Cricket Integrity & Deterministic Test Harness, (2) 4-Stage Causal Match Engine, Traits & Chemistry + 10,000-match calibration, (3) Zero-Stall Captaincy & Broadcast UI, (4) Live Multiplayer Auction & Post-Auction Squad Analysis, and (5) Optional Async Gemini Broadcast Desk, Web Audio SFX & JSON room-state persistence.

### Architecture & Module Boundaries
- Refactor domain logic out of the HTTP/Socket.IO server into ~10–11 cohesive, transport-independent modules: a seeded PRNG, Player Resolver (curated lookup + OCR fuzzy matcher + archetype fallback), Chemistry Evaluator, 4-Stage Ball Resolver, Authoritative Match Reducer, Rules Engine, Commentary Engine, Win Probability & MVP Calculator, Tournament Engine, and Auction Manager.
- The server transport layer owns rooms, authentication/ownership checks, timers, and Socket.IO broadcasting; it never computes cricket outcomes inline.
- The frontend remains vanilla HTML/CSS/JS with inline SVG visuals (no framework migration); it renders server events and sends validated commands without simulating outcomes locally.

### Player DNA, Traits & Chemistry
- **Compact stat schema (0–99):** Batting (`pwr`, `con`, `plc`, `clt`), Bowling (`wkt`, `ecn`, `dth`, `var`), Fielding (`fld`), plus `role`, `hand`, `bowlStyle`, `isWK`, `overseas`, `basePriceCr`, `set`, and up to 2 traits (1 primary + optional secondary).
- **Strict state separation:** Static player DNA is immutable; per-match dynamic state (`eyeIn`, `confidence`, `fatigue`, `bowlerComposure`, `recentDeliveries`) lives exclusively in the match state.
- **Trait & synergy discipline:** 6 batting traits (`Destroyer`, `Sheet Anchor`, `Powerplay Enforcer`, `Death Finisher`, `Spin Basher`, `360° Unorthodox`) and 5 bowling traits (`New-Ball Swing`, `Death Specialist`, `Choke Artist`, `Express Pace`, `Partnership Breaker`) influence decisions, execution, and matchups rather than adding flat runs. Seven synergies (`Blitzkrieg`, `Fire & Ice`, `Left-Right Disruption`, `Twin Threat`, `Spin Chokehold`, `Death Lock`) plus the `Collapse Penalty` anti-synergy activate only when relevant players are active and are bounded by a maximum synergy cap with diminishing returns.

### Causal Match Engine, State & Rules
- **Single unified 4-stage pipeline:** Resolve every delivery sequentially through (1) Bowler Plan & Execution, (2) Batter Intent & Shot Selection, (3) Contact Quality & 8-sector Wagon Wheel / Elevation, and (4) Field Preset Resolution, Running & Extras. Do not mix competing probability formulas alongside the causal pipeline.
- **Short-term duel memory:** Track `lastLengths`, `consecutiveDots`, `bowlerComposure`, and `batterEyeIn` per active matchup.
- **Authoritative event reducer:** Every delivery produces a structured, versioned delivery event containing a monotonic `sequence` number, delivery/shot/contact/zone/elevation details, runs breakdown (batter vs. extras), `isLegal`, `wicket`, and `scoreAfter`. Scorecards, partnerships, fall of wickets, milestones, and over summaries derive strictly from this reducer.
- **Exact over & NRR math:** Store `legalBalls` as an integer and `isAllOut` as a boolean. Format display overs as `floor(legalBalls / 6).legalBalls % 6`. Compute NRR using `20.0` overs when `isAllOut` is true and `legalBalls / 6` otherwise.
- **Venue profiles:** Load venue-specific `parScore`, `pitchType`, `boundaryFactor`, and `dewChance` from structured venue data rather than hardcoding a global par of 170.
- **Ties & Playoffs:** Ties invoke the same ball engine under Super Over rules (1 over, 2 wickets). Top 4 league finishers automatically enter Qualifier 1, Eliminator, Qualifier 2, and Final.

### Multiplayer Protocol, Pacing & Commentary
- **Versioned Socket.IO contract:** Emit structured match events (`match:start`, `match:toss`, `match:ball`, `match:over-end`, `match:wicket`, `match:milestone`, `match:innings-break`, `match:result`, `match:snapshot`) and accept validated commands (`tactic:update`, `bowler:queue`, `impact:activate`, `toss:decide`, `speed:set`). Reject stale or unauthorized commands server-side.
- **Zero-stall timers:** Toss (10s) and Super Over picks (10s) fall back to AI on timeout. Batting/Bowling Intent, Field Presets, and Bowler Queue are non-blocking and apply on the next ball or over.
- **Adaptive pacing:** Server paces `match:ball` broadcasts by event drama (`450ms` dot/1/2, `1100ms` 4/6, `2000ms` wicket/milestone) scaled by the host speed setting (`1x`, `2x`, `Over`, `Instant`).
- **Two-tier commentary:** Tier 1 composes every ball offline from structured delivery fields with a 20-phrase LRU cooldown cache. Tier 2 optionally invokes `gemini-2.5-flash` asynchronously at Innings Break and Post-Match only, passing verified reducer facts and degrading silently on missing key or error.

### Live Auction Engine
- Server-authoritative state machine with structured sets, dynamic increments (`+₹25L` / `+₹50L` / `+₹1 Cr`), Pass-to-Hammer clock (`10s` initial, `6s` reset on bid, instant hammer when all other eligible teams pass), atomic ownership updates, Max-Bid guardrail, and an immutable event log for reconnects.
- Team-fit valuation (`BaseValue + RoleScarcity + SquadFit + Synergy - Redundancy - PursePressure`) powers optional AI franchise bidders and client-side personalized Synergy Preview badges without exposing opponents' private strategies.

## Testing Decisions

### What Makes a Good Test
- Tests verify **external behavior and invariants** through top-level public engine interfaces—never internal helper details or private state mutations.
- All randomness is injected via the seeded PRNG seam so tests are 100% deterministic and any failing match or auction can be replayed identically from its seed and command log.

### Testing Seams & Coverage
1. **Top-Level Engine Boundary + Seeded RNG (Primary Seam):**
   - **Rules & Reducer tests:** Verify extras (`WD`, `NB`, `B`, `LB`), free-hit dismissal restrictions, integer `legalBalls` formatting, multiple wickets in one over, partial final overs, all-out NRR math, bowler eligibility limits, scorecard reconciliation against team totals, Super Over tie-breaking, and 4-match playoff bracket progression.
   - **Player Identity & Chemistry tests:** Run controlled seeded matchups (e.g., Destroyer vs. Anchor on identical deliveries, Destroyer vs. accurate Death Specialist, Finisher in Powerplay vs. Death, Spin Basher vs. Express Pace, Fire & Ice vs. Blitzkrieg, Collapse Penalty trigger) to confirm distinct, counterable behavior.
   - **Calibration Benchmark (10,000 seeded matches):** Validate realistic T20 distributions and percentiles (first/second-innings totals, wickets per innings, extras per innings, phase run rates, boundary/six rates by archetype, chase win percentages, tie frequency).
   - **Auction Engine tests:** Verify Max-Bid guardrail (purse can never go negative and mandatory slots remain fillable), no double-selling, Pass-to-Hammer early close, dynamic increments, unsold round recycling, and AI bidder legality.
2. **Optional AI Commentary Provider Seam:**
   - Stub or omit the async AI callback to verify that match simulation never blocks on network I/O and silently falls back to the offline narrator when no API key is provided or the provider throws.
3. **Injectable Clock / Socket.IO Protocol Seam:**
   - Verify server timer fallbacks (toss timeout, auction shot clock expiry, anti-sniping reset), stale/unauthorized command rejection, monotonic `sequence` ordering, and `match:snapshot` reconnect restoration without real `setTimeout` waits.

### Prior Art
- There are currently no automated tests in the repository; this spec establishes the project's initial deterministic test suite and calibration harness.

## Out of Scope

- Migrating the frontend to React, Vue, or another UI framework (staying on vanilla HTML/CSS/JS + inline SVG).
- Introducing an external database (Postgres/MongoDB) or user authentication/account system (staying on in-memory rooms with optional lightweight JSON snapshot persistence).
- Ball-by-ball LLM commentary or letting an LLM determine any match event, score, or wicket.
- Full 2D/3D physics simulation, exact XY fielder coordinate tracking, DRS reviews, or rain/DLS interruptions.
- Multi-season franchise contracts, player transfers, or injury/training career modes.

## Further Notes

- Consolidated from prior design explorations and aligned with the unified master plan.
- Player ratings in the initial curated database are game-balanced approximations for T20 fun and auction trade-offs rather than literal historical averages; expect to tune weights using the 10,000-match calibration benchmark in Phase 2.
