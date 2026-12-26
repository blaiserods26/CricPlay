# 06: Broadcast Match UI, 4-Tab Scorecard & Inline SVG Visuals

**What to build:** Upgrade the match-day frontend into a broadcast-style experience featuring a persistent live scoreboard strip (batters, bowler figures, "This Over" ball pills, active Synergy Badges, venue-calibrated Win Probability bar), a 4-tab scorecard (Batting, Bowling, Fall of Wickets & Partnerships, Over-by-Over + Player of the Match), and live inline SVG visuals (Mini Pitch Map, Wagon Wheel, Worm Graph, and Manhattan Chart).

**Blocked by:** 05: Ball-by-Ball Streaming, Adaptive Pacing, Reconnect Sync & Offline Causal Commentary

**Status:** resolved

- [x] Persistent live scoreboard displays score, exact overs, CRR/RRR, striker and non-striker runs/balls/SR, current bowler figures (O-M-R-W), "This Over" ball pills (including extras and free-hit indicators), active Synergy Badges, and the dynamic Win Probability bar.
- [x] 4-tab scorecard accurately renders Batting (runs, balls, 4s, 6s, SR, dismissal), Bowling (overs, maidens, runs, wickets, econ, wides, no-balls), Fall of Wickets & Partnerships, and Extras + Over-by-Over summary, plus Player of the Match at match end.
- [x] Inline SVG Mini Pitch Map and 8-sector Wagon Wheel update ball-by-ball from structured delivery events.
- [x] Inline SVG Worm Graph (with wicket markers) and Manhattan Chart update over-by-over for both innings.
- [x] Milestone and wicket banners highlight fifties, centuries, hat-tricks, and dismissals cleanly without breaking layout on desktop or mobile viewports.
