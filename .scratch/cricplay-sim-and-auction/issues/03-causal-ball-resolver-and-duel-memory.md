# 03: 4-Stage Causal Ball Resolver & Duel Memory

**What to build:** Replace the flat weighted outcome roll with a single unified 4-stage causal delivery resolver (Bowler Plan & Execution → Batter Intent & Shot Selection → Contact Quality & 8-Sector Wagon Wheel / Elevation → Field Preset, Running & Extras) driven by the seeded PRNG, short-term duel memory, venue profiles, and second-innings dew, wired into live match simulation.

**Blocked by:** 01: Seeded Player DNA, Venue Profiles & OCR Fallback Resolver, 02: Authoritative Ball-by-Ball Reducer, Rules Engine & Exact NRR

**Status:** resolved

- [x] Every ball resolves sequentially through bowler plan & execution, batter intent & shot selection, contact quality & wagon-wheel zone/elevation, and field preset & running resolution using a single causal model.
- [x] Bowler execution misses create authentic cricket outcomes (e.g., missed yorkers become hittable low full tosses; missed bouncers become wides or pull opportunities).
- [x] Short-term duel memory tracks recent delivery lengths, consecutive dot balls, bowler composure, and batter eye-in (vulnerable early, locked in after 20+ balls), visibly influencing subsequent decisions and execution.
- [x] Outcomes support 0, 1, 2, 3, 4, 6, all standard dismissal types, and extras (wides, no-balls, byes, leg-byes) consistent with the active field preset and venue boundary factor.
- [x] Second-innings dew (rolled from venue dew chance) reduces spinner control/effectiveness and increases wides and boundary frequency.
- [x] Given the same seed, squads, venue, and tactical inputs, replaying a match reproduces the exact same sequence of delivery events.
