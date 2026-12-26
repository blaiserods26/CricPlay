# 04: Player Traits, Synergies & 10,000-Match Calibration Harness

**What to build:** Activate all 6 batting traits, 5 bowling traits, 7 partnership and bowling-unit synergies, and the Collapse Penalty anti-synergy inside the causal ball resolver, and validate player identity and realistic T20 distributions with controlled matchup tests and a 10,000-match seeded calibration benchmark.

**Blocked by:** 03: 4-Stage Causal Ball Resolver & Duel Memory

**Status:** resolved

- [x] All 6 batting traits (Destroyer, Sheet Anchor, Powerplay Enforcer, Death Finisher, Spin Basher, 360° Unorthodox) and 5 bowling traits (New-Ball Swing, Death Specialist, Choke Artist, Express Pace, Partnership Breaker) modify decisions, matchups, and execution with both their defined upside and exploitable counter.
- [x] Active batting synergies (Blitzkrieg, Fire & Ice, Left-Right Disruption) and bowling-unit synergies (Twin Threat, Spin Chokehold, Death Lock) activate only when qualifying players are active, respect a capped synergy budget with diminishing returns, and report active synergy badges in match state.
- [x] Collapse Penalty anti-synergy triggers a 2-over Panic debuff when a lineup with 4+ Destroyers/Enforcers and zero Sheet Anchors loses 2 wickets in the Powerplay.
- [x] Controlled player-identity tests verify measurable behavioral differences (e.g., Destroyer vs. Anchor on identical deliveries, Destroyer countered by Death Specialist, Death Finisher stronger in overs 16–20 than Powerplay, Spin Basher vs. Express Pace, Fire & Ice vs. Blitzkrieg).
- [x] A 10,000-match seeded calibration benchmark reports realistic T20 score distributions, wickets per innings, phase run rates, extras per innings, boundary/six rates by archetype, chase win percentages, and tie rates without runaway outliers.
