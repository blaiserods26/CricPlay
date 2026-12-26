# 02: Authoritative Ball-by-Ball Reducer, Rules Engine & Exact NRR

**What to build:** Extract match state out of the Socket.IO server into an authoritative, event-sourced ball-by-ball reducer and T20 rules engine that tracks integer legal balls, full extras (wides, no-balls, free hits, byes, leg-byes), multiple wickets in a single over, complete batting and bowling scorecards, Fall of Wickets, partnerships, Player of the Match, legal bowler eligibility, and exact Net Run Rate math.

**Blocked by:** 01: Seeded Player DNA, Venue Profiles & OCR Fallback Resolver

**Status:** resolved

- [x] Every delivery emits a structured event with a monotonically increasing sequence number, and the match reducer is the single source of truth for team score, batter stats, bowler figures, extras, partnerships, and Fall of Wickets.
- [x] Legal deliveries are stored as an integer count and formatted accurately for partial overs (e.g., 18.2 overs never rounds to 19.0).
- [x] Wides and no-balls award +1 run without incrementing legal balls; no-balls activate a free hit on the next legal delivery where bowled, caught, LBW, and stumped dismissals are disallowed; byes and leg-byes increment legal balls without crediting batter runs or bowler runs conceded.
- [x] Multiple wickets in the same over are all recorded individually without overwriting earlier dismissals.
- [x] Bowler eligibility enforces max 4 overs per bowler, no consecutive overs, and derives bowling options from player profiles rather than batting-order slots.
- [x] NRR calculation uses 20.0 overs when a team is all out and exact legal balls divided by 6 when a chase finishes mid-over.
- [x] Automated Player of the Match calculation derives deterministically from final match statistics.
- [x] Automated rules and invariants test suite passes for all extras, free-hit transitions, strike rotation, scorecard reconciliation, bowler limits, and NRR edge cases.
