# 07: Zero-Stall Multiplayer Captaincy & Spectator Interactions

**What to build:** Add live, zero-stall tactical controls for playing captains—10-second Toss choice with venue pitch and dew forecast (AI fallback), non-blocking Batting/Bowling Intent and Field Preset toggles, an in-over Bowler Queue + Plan so there is zero pause between overs, live single-use Impact Sub activation—plus spectator win predictions and live emoji reactions for non-playing lobby members.

**Blocked by:** 03: 4-Stage Causal Ball Resolver & Duel Memory, 05: Ball-by-Ball Streaming, Adaptive Pacing, Reconnect Sync & Offline Causal Commentary

**Status:** resolved

- [x] Toss-winning captain receives the venue pitch/dew forecast and can choose Bat or Bowl within a 10-second server timer; missing the timer triggers an optimal AI fallback automatically.
- [x] Batting captain can toggle Consolidate / Balanced / Attack and bowling captain can toggle Contain / Balanced / Strike and Field Presets (Attacking, Ring, Boundary Riders, Leg-Side Trap) live without pausing play; changes take effect on the next delivery.
- [x] Bowling captain can queue the next eligible bowler and bowling plan (Attack Stumps, Wide Yorkers, Pace Off, Short) during the current over; if unqueued, phase-aware AI selects a legal bowler with zero delay between overs.
- [x] Each team can activate its single Impact Sub live during the match (executing cleanly at the next wicket or end of over, with an innings-break prompt if unused), enforced server-side.
- [x] Server validates team ownership, match phase, and sequence freshness, safely rejecting stale or unauthorized tactical commands.
- [x] Non-playing lobby spectators can submit a quick win prediction and broadcast live emoji reactions during the match.
- [x] Automated tests using the injectable clock seam verify timeout fallbacks, stale command rejection, bowler queue validation, and single Impact Sub enforcement.
