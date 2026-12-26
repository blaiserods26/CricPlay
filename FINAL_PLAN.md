# CricPlay — Unified Master Plan

**Goal:** Evolve CricPlay from a procedural over-by-over simulator into a fast, strategic, real-time multiplayer IPL T20 franchise game built on two tightly connected loops:

1. **A Causal Ball-by-Ball Match Engine** where player DNA, traits, matchups, partnerships, and live captaincy tactics produce authentic T20 cricket.
2. **A Live Multiplayer Auction** where friends manage a purse to draft complementary squads using scannable stats, trait trade-offs, and synergy previews.

**Stack:** Node.js, Express, Socket.IO, in-memory room state (with optional JSON snapshot persistence), Vanilla HTML/CSS/JS, inline SVG visuals, Tesseract.js (OCR), and optional async `@google/genai` broadcast commentary.

---

## 1. Core Design & Engineering Principles

- **Attributes = capability; Traits = tendency; Chemistry = context; Execution = resolution.** Never collapse a player into a single overall rating.
- **Every trait has an upside and an exploitable counter.** No trait grants free runs or guaranteed wickets.
- **Zero-stall multiplayer.** Tactical controls must be non-blocking or backed by short timers (8–10s) with smart AI fallbacks so matches never drag.
- **Single authoritative reducer.** Every delivery emits a structured, sequenced event; scorecards, NRR, commentary, charts, and standings all derive from that single state.
- **Deterministic & testable.** Every match runs on a seeded PRNG so any bug or edge case can be replayed identically and balance can be verified across 10,000 simulated matches.
- **OCR backward compatibility.** Custom squads uploaded via screenshots continue to work seamlessly through a fuzzy-matching Player Resolver with archetype fallbacks.

---

## 2. Lean Architecture & Project Structure

Refactor simulation and auction logic out of `server.js` into ~11 cohesive, Socket.IO-independent modules so every engine piece is unit-testable:

```text
CricPlay/
├── server.js                      # Rooms, auth/validation, timers, Socket.IO transport
├── data/
│   ├── players.json               # ~120–150 curated IPL players (4+4+1 stats + traits)
│   ├── venues.json                # IPL venues (parScore, pitchType, boundaryFactor, dewChance)
│   └── traits.json                # Trait & synergy metadata for UI tooltips + engine
├── engine/
│   ├── rng.js                     # Seeded PRNG (mulberry32 / xoshiro)
│   ├── playerResolver.js          # Curated lookup, fuzzy OCR matcher, archetype fallback DNA
│   ├── chemistry.js               # Partnership, bowling-unit & squad synergy/anti-synergy evaluators
│   ├── ballResolver.js            # 4-stage causal delivery resolver + duelState memory
│   ├── matchReducer.js            # Authoritative state reducer, scorecard, FoW, partnerships
│   ├── rules.js                   # Extras, free hits, legal-bowler checks, NRR, Super Over
│   ├── commentary.js              # Causal offline narrator + LRU cooldown + optional Gemini desk
│   ├── winProbability.js          # Venue-calibrated win probability + MVP / Player of the Match
│   ├── tournament.js              # Round-robin schedule, points table, 4-match IPL playoffs, caps
│   └── auctionManager.js          # Live auction state machine, valuation, AI auto-bidders, squad analysis
├── public/
│   ├── index.html
│   ├── client.js                  # Lobby, OCR upload, auction UI
│   ├── match.js                   # Ball-by-ball scoreboard, tactics, scorecards, SVG charts
│   └── style.css
└── tests/
    ├── rules.test.js              # Extras, free hits, partial overs, NRR, Super Over
    ├── identity.test.js           # Controlled batter/bowler matchup & synergy behavior tests
    ├── auction.test.js            # Purse guardrails, max-bid, anti-sniping, no double-sell
    └── calibrate.js               # 10,000-match distribution benchmark script
```

---

## 3. Unified Player DNA, Traits & Chemistry

### 3.1 Compact Player Schema (`data/players.json`)

Designed to be **deep enough for realistic simulation** yet **scannable on a 10-second auction bid clock**:

```json
{
  "id": "chris_gayle",
  "name": "Chris Gayle",
  "role": "BAT",
  "hand": "LHB",
  "bowlStyle": "OFF_SPIN",
  "isWK": false,
  "overseas": true,
  "basePriceCr": 2.0,
  "set": "MARQUEE",
  "stats": {
    "bat": { "pwr": 96, "con": 74, "plc": 62, "clt": 86 },
    "bowl": { "wkt": 42, "ecn": 55, "dth": 30, "var": 48 },
    "fld": 68
  },
  "traits": ["DESTROYER", "POWERPLAY_ENFORCER"]
}
```

| Group | Stat | Code | Simulation Impact |
| :--- | :--- | :---: | :--- |
| **Batting** | **Power** | `pwr` | Boundary-clearing distance (4s/6s), especially on larger grounds. |
| **Batting** | **Consistency** | `con` | Contact reliability; reduces cheap dismissals and mistimed edges. |
| **Batting** | **Placement** | `plc` | Gap-finding for 1s, 2s, 3s, and strike rotation; cuts dot-ball %. |
| **Batting** | **Clutch** | `clt` | Composure under pressure (Overs 16–20, RRR > 10, Playoffs, Super Overs). |
| **Bowling** | **Wicket-Taking** | `wkt` | Base threat for beaten edges, bowled, LBW, and mistimed lofts. |
| **Bowling** | **Economy** | `ecn` | Line/length discipline, dot-ball pressure, and boundary suppression. |
| **Bowling** | **Death Control** | `dth` | Execution accuracy in Overs 16–20 (yorkers/wide lines; resists `Attack`). |
| **Bowling** | **Variation** | `var` | Pace-off/disguise effectiveness vs. set batters (20+ balls) and under dew. |
| **Fielding** | **Fielding** | `fld` | Catch conversion, boundary saves, and run-out/stumping accuracy. |

**Separation of DNA vs. Match State:** Static `players.json` definitions are never mutated. Per-match dynamic state (`eyeIn`, `confidence`, `fatigue`, `bowlerComposure`, `recentDeliveries`) lives strictly inside `matchState`.

### 3.2 OCR Fallback Resolver (`engine/playerResolver.js`)

When a host creates a room via screenshot OCR:
1. Normalize name and fuzzy-match against `data/players.json` (handles minor OCR typos like `"Jos Butter"` → `"Jos Buttler"`).
2. For unknown/custom names, deterministically generate a balanced archetype profile using lineup-role hints + seeded hash so custom squads still participate fully in traits, bowling eligibility, and chemistry.

### 3.3 Player Traits (1 Primary + Optional Secondary)

Every trait shifts **decision tendencies and matchup dynamics** with a built-in counter:

#### Batting Traits
| Trait | Upside | Exploitable Counter / Trade-Off |
| :--- | :--- | :--- |
| **Destroyer** | Favors lofted boundaries; punishes slot balls and missed yorkers (`+PWR` impact on clean contact). | Higher mistime/wicket risk; higher dot %; vulnerable to accurate wide yorkers. |
| **Sheet Anchor** | Prioritizes low-risk rotation (`1s`/`2s`), halts collapses, strong `CON`. | Lower natural boundary intent; can fall behind if RRR > 12 without a partner accelerating. |
| **Powerplay Enforcer** | Attacks field restrictions in Overs 1–6 (`PWR` + `PLC` surge). | Loses control after Over 7, especially against middle-over spin. |
| **Death Finisher** | Raises attacking execution & `CLT` in Overs 16–20 and tight chases. | Less comfortable rebuilding if forced in before Over 10. |
| **Spin Basher** | Attacks spinners comfortably (`+` contact & boundary intent vs. spin). | Elevated wicket risk against Express Pace and short-ball plans. |
| **360° Unorthodox** | Expands shot zones to beat defensive `Boundary Riders` / `Contain` fields. | Innovative scoops/ramps carry elevated mistime/edge risk. |

#### Bowling Traits
| Trait | Upside | Exploitable Counter / Trade-Off |
| :--- | :--- | :--- |
| **New-Ball Swing** | High movement and wicket/dot threat in Overs 1–6. | Loses bite after Over 12; higher boundary risk at death. |
| **Death Specialist** | Elite yorker/wide-line execution and `ECN`/`WKT` in Overs 16–20. | Standard/average threat in the Powerplay. |
| **Choke Artist** | Dominates Overs 7–15; amplifies dot-ball pressure. | Effectiveness drops significantly when 2nd-innings Dew is active. |
| **Express Pace** | High bounce/speed; extra threat vs. `Spin Basher` and tailenders. | Higher wide and boundary risk when execution misses. |
| **Partnership Breaker** | Elevated wicket threat vs. set batters (20+ balls faced) via variations. | Higher base economy (`+` boundary exposure). |

### 3.4 Partnership, Bowling-Unit & Squad Synergies (`engine/chemistry.js`)

Synergies activate only when relevant players are active and are capped by a maximum synergy budget (diminishing returns, never unconditional free runs):

- **Blitzkrieg (`Destroyer` + `Destroyer` / `Powerplay Enforcer`):** Boundaries drop the bowler's `bowlerComposure`, creating explosive overs; momentum resets immediately on a wicket.
- **Fire & Ice (`Sheet Anchor` + `Destroyer` / `Death Finisher`):** Anchor absorbs dot pressure (`-` rash-shot risk for the aggressor) while the aggressor keeps the run rate healthy.
- **Left-Right Disruption (`LHB` + `RHB`):** Slight execution/control penalty to the bowler from shifting lines.
- **Collapse Penalty (Anti-Synergy):** Playing 4+ `Destroyer`/`Enforcer` batters with zero `Sheet Anchor` triggers a 2-over **Panic** debuff if 2 wickets fall in the Powerplay.
- **Twin Threat (2 `New-Ball Swing` or `Express Pace` openers):** Dot pressure from Over 1 carries into Over 2 (`+` Powerplay wicket threat).
- **The Spin Chokehold (2 `Choke Artists` in Overs 7–15):** Two consecutive overs under 6 runs apply a **Squeeze** debuff (`+` rash-shot wicket risk).
- **Death Lock (`Death Specialist` + `Partnership Breaker` in Overs 16–20):** Neutralizes batting `Death Finisher` surge and suppresses sixes in the final 4 overs.

---

## 4. 4-Stage Causal Ball-by-Ball Match Engine

Replaces flat probability rolls with a **single unified causal pipeline** (`engine/ballResolver.js`) driven by a seeded PRNG:

```mermaid
flowchart LR
    A[Match State + duelState + Venue] --> B[1. Bowler Plan & Execution]
    B --> C[2. Batter Intent & Shot]
    C --> D[3. Contact & Wagon Zone]
    D --> E[4. Field, Running & Extras]
    E --> F[Delivery Event -> matchReducer]
```

### Stage 1: Bowler Plan & Execution
- Select delivery (`yorker`, `wide_yorker`, `good_length`, `bouncer`, `slower_ball`, `stock_spin`, `variation`) from bowler's `bowlStyle`, traits, phase, and captain's active plan.
- Run an execution check (`ecn`, `dth`, `var`, `bowlerComposure`, dew, fatigue).
- **Execution misses create real cricket consequences:** missed yorker → hittable low full toss; missed bouncer → wide or pull bait; poor slower ball → slot ball.

### Stage 2: Batter Intent & Shot Selection
- Determine batter intent (`defend`, `rotate`, `balanced`, `attack`, `slog`) from traits, captain's live intent toggle, phase, RRR, `eyeIn`, and `consecutiveDots`.
- Pick a plausible shot for the actual delivery (`defensive_block`, `drive`, `pull_hook`, `cut`, `sweep`, `lofted_slog`, `flick`, `scoop_360`).

### Stage 3: Contact Quality & Trajectory
- Resolve contact (`middled`, `timed`, `mistimed`, `edged`, `beaten`) using batter `con`/`pwr`/`plc`/`clt`, bowler `wkt`/`var`, pitch type, and trait matchups.
- Output a **wagon-wheel zone** (8 sectors) and **elevation** (`ground`, `lofted`, `skyed`).

### Stage 4: Field Resolution, Running & Extras
- Compare `zone` + `elevation` against active **Field Preset** (`Attacking`, `Ring`, `Boundary Riders`, `Leg-Side Trap`), venue `boundaryFactor`, and fielder `fld` to resolve catches, drops, boundary saves, `0/1/2/3/4/6`, or run-outs.
- **Extras & Rules (`engine/rules.js`):**
  - `WD` and `NB` award +1 run without incrementing `legalBalls`.
  - `NB` sets `isFreeHit = true` on the next legal ball (blocks bowled/caught/LBW/stumped; boosts attacking intent).
  - `BYE` and `LB` increment `legalBalls` and credit team extras without crediting batter runs or bowler runs conceded.
  - Full dismissal support (`bowled`, `caught`, `caught behind`, `lbw`, `stumped`, `run out`, `hit wicket`).
  - `over.deliveries[]` stores every ball so multiple wickets or hat-tricks in one over are preserved.

### Short-Term `duelState` & Venue Context (`data/venues.json`)
- Track per-matchup `lastLengths[]` (set-ups like 2 short balls → full inswinger), `consecutiveDots`, `bowlerComposure`, and `batterEyeIn` (vulnerable balls 1–5; locked in after ball 20).
- Replace hardcoded `170` par with venue-specific `parScore`, `pitchType` (`flat`/`slow`/`fast`/`balanced`), `boundaryFactor`, and `dewChance` (dew weakens spinners and increases wides/boundaries in Innings 2).

### Exact Internal Over Representation & NRR
- Store `legalBalls` as an integer (never a float). Format display overs as `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`.
- **NRR formula:** If `isAllOut === true`, denominator = `20.0` overs; otherwise denominator = `legalBalls / 6`.

---

## 5. Zero-Stall Multiplayer Controls & Broadcast Presentation

### 5.1 Zero-Stall Captaincy Controls

| Phase | Control | Anti-Stall Design |
| :--- | :--- | :--- |
| **Toss** | Winner sees Pitch + Dew report and chooses **Bat** or **Bowl**. | 10s server timer; AI picks optimal choice on timeout. |
| **Live Intent** | Batting (`Consolidate` / `Balanced` / `Attack`) & Bowling (`Contain` / `Balanced` / `Strike`). | Non-blocking toggle; applies on next delivery. |
| **Bowler Queue** | Bowling captain queues **Next Bowler** + **Plan** (`Attack Stumps`, `Wide Yorkers`, `Pace Off`, `Short`) *while the current over is playing*. | Zero pause between overs; phase-aware AI picks if nothing is queued. |
| **Field Presets** | Toggle `Attacking`, `Ring`, `Boundary Riders`, `Leg-Side Trap` anytime. | Non-blocking; applies on next delivery. |
| **Impact Sub** | 1 Impact Sub per team per match; can be queued live during play. | Executes cleanly at next wicket or end of over (optional prompt at innings break if unused). |
| **Spectators** | Non-playing lobby members see live feed, submit quick Win Predictions, and send emoji reactions (`🔥`, `🦆`, `💀`). | Lightweight Socket.IO broadcast. |

### 5.2 Adaptive Pacing & Authoritative Socket.IO Events
- Stream `match:ball` events with monotonically increasing `sequence` numbers and drama-scaled pacing: Dot/1/2 (`450ms`), 4/6 (`1100ms`), Wicket/Milestone (`2000ms`).
- Host speed controls: `1x Live` | `2x Fast` | `Over-by-Over` | `Skip to Result`.
- Reconnecting clients receive `match:snapshot` (complete authoritative state) so no client ever desyncs.
- Core events: `match:start`, `match:toss`, `match:ball`, `match:over-end`, `match:wicket`, `match:milestone`, `match:innings-break`, `match:result`, `match:snapshot`, plus `tactic:update` and `bowler:queue`.

### 5.3 Broadcast UI (Vanilla JS + Inline SVG)
- **Live Scoreboard Strip:** Score, overs (`legalBalls`), CRR/RRR, Striker*, Non-Striker, Bowler (`O-M-R-W`), "This Over" ball pills, active **Synergy Badges**, and venue-calibrated **Win Probability Bar**.
- **Visuals (Inline SVG):** Mini Pitch Map (delivery lengths), Wagon Wheel (shot zones), Worm Graph (cumulative runs + wicket dots), and Manhattan Chart (runs per over).
- **4-Tab Scorecard:** Batting (with dismissals & SR), Bowling (with economy & extras), Fall of Wickets & Partnerships, and Over-by-Over summary + automated **Player of the Match (MVP)**.

### 5.4 Two-Tier Hybrid Commentary (`engine/commentary.js`)
1. **Tier 1 — Causal Offline Narrator (100% of balls):** Composes commentary from the structured delivery event (`[Delivery/Setup] + [Shot/Contact] + [Field/Result] + [Context]`) with an **LRU cooldown cache** (blocks last 20 phrase IDs) to eliminate repetition.
2. **Tier 2 — Optional Async Gemini Broadcast Desk (2–3 calls/match):** Non-blocking `gemini-2.5-flash` calls at Innings Break and Post-Match fed verified tactical facts from the reducer. Silently falls back to Tier 1 when no API key is configured.

---

## 6. Tournament Engine (`engine/tournament.js`)

- **League Stage:** Double round-robin schedule with IPL venues, Points Table, and exact `legalBalls` NRR.
- **Super Over Tie-Breaker:** Tied matches run a real 1-over, 2-wicket Super Over through the same ball engine (10s captain pick for 3 batters + 1 bowler, AI fallback).
- **4-Match IPL Playoff Bracket:** Top 4 advance automatically to **Qualifier 1** (1v2), **Eliminator** (3v4), **Qualifier 2**, and **Final**.
- **Season Leaderboards:** Orange Cap, Purple Cap, Tournament MVP, and Best Partnership derived from match reducers.

---

## 7. Live Multiplayer Auction & Post-Auction Analysis (`engine/auctionManager.js`)

Built to finish in **20–30 minutes** for a friend lobby while keeping every bid meaningful:

- **Configurable Lobby Defaults:** ₹100 Cr purse, 13–15 squad size (Playing XI + 2–4 Impact/Bench), max 6 Overseas in squad / max 4 in XI.
- **Structured Sets (shuffled internally):** `MARQUEE` → `BATTERS` → `ALL_ROUNDERS` → `WICKETKEEPERS` → `PACERS` → `SPINNERS` → `BUDGET_STEALS`, plus an accelerated unsold round.
- **Fast Bidding Mechanics:**
  - Dynamic increments: `+₹25L` (< ₹2 Cr), `+₹50L` (₹2–5 Cr), `+₹1 Cr` (> ₹5 Cr).
  - **Pass-to-Hammer Shot Clock:** 10s initial timer, resets to 6s on each bid; hammer drops immediately once all other eligible teams click **Pass**.
  - **Auto Max-Bid Guardrail:** `maxAllowedBid = remainingPurse - (openMandatorySlots - 1) * minBasePrice` enforced server-side so no team can brick its roster.
  - Immutable auction event log for reconnects.
- **Personalized Scouting & AI Franchises:**
  - Live player auction card displays `4+4+1` stats, traits + counters, and **private Synergy Preview badges** for each viewing manager (*"Unlocks Fire & Ice with Virat Kohli"*).
  - Team-Fit Valuation (`BaseValue + RoleScarcity + SquadFit + Synergy - Redundancy - PursePressure`) powers both advisory hints and **optional AI Franchise auto-bidders** for small friend lobbies.
- **Post-Auction Squad Analysis:** Before Match 1, show each team's category strengths/weaknesses (Powerplay/Middle/Death batting & bowling, spin/pace balance, WK & overseas compliance) while locking their Playing XI and Impact Subs.

---

## 8. Phased Implementation Roadmap (Simulation First → Auction Next)

Each phase ships a working, playable upgrade with automated tests.

### Phase 1 — Data Foundation, Cricket Integrity & Test Harness
- [ ] Create `data/players.json` (~120–150 IPL players), `data/venues.json`, and `data/traits.json`.
- [ ] Build `engine/rng.js` (seeded PRNG) and `engine/playerResolver.js` (curated lookup + OCR fuzzy-match + fallback DNA).
- [ ] Build `engine/matchReducer.js` and `engine/rules.js`: integer `legalBalls`, exact NRR, `over.deliveries[]`, full batting/bowling scorecards, Fall of Wickets, partnerships, and `match:snapshot`.
- [ ] Add Toss decision (10s timer + AI fallback), Super Over tie-breaker, 4-match IPL Playoff Bracket, and automated Player of the Match.
- [ ] Add `tests/rules.test.js` covering extras, free hits, partial overs, all-outs, and NRR invariants.

### Phase 2 — 4-Stage Causal Match Engine, Traits & Chemistry
- [ ] Implement `engine/ballResolver.js` (Bowler Plan/Execution → Batter Intent/Shot → Contact/Zone → Field/Running) + `duelState` memory (`eyeIn`, `consecutiveDots`, `bowlerComposure`, `lastLengths`).
- [ ] Implement all 11 Traits and `engine/chemistry.js` (7 synergies + Collapse Penalty anti-synergy).
- [ ] Implement `engine/commentary.js` (Tier 1 Causal Offline Narrator with 20-line LRU cooldown) and `engine/winProbability.js` (venue-calibrated).
- [ ] Build `tests/identity.test.js` (controlled matchup verification) and `tests/calibrate.js` (10,000-match T20 distribution benchmark: average scores, wicket rates, phase run rates, chase win %, extras).

### Phase 3 — Zero-Stall Captaincy & Broadcast Match UI
- [ ] Migrate Socket.IO match flow to `match:ball` streaming with monotonic `sequence` numbers, reconnect `match:snapshot`, adaptive ball pacing, and Host speed controls (`1x / 2x / Over / Instant`).
- [ ] Add zero-stall captaincy UI: non-blocking Intent & Field toggles, in-over Bowler Queue + Plan, Live Impact Sub, and Spectator predictions/reactions.
- [ ] Upgrade `public/match.js`: live scoreboard strip with Synergy Badges, 4-tab scorecard, inline SVG Worm Graph, Manhattan Chart, Mini Pitch Map, and Wagon Wheel.
- [ ] Add Tournament Hub (Orange Cap, Purple Cap, MVP Leaderboard, Playoff Bracket).

### Phase 4 — Live Multiplayer Auction & Squad Analysis
- [ ] Implement `engine/auctionManager.js` (structured sets, Pass-to-Hammer clock, dynamic increments, server-side Max-Bid guardrail, AI auto-bidders, immutable event log).
- [ ] Build Auction Room UI in `public/` with `4+4+1` stat cards, trait trade-off tooltips, team purse/slot dashboard, and personalized Synergy Preview badges.
- [ ] Add Post-Auction Squad Strength/Weakness Analyzer and Playing XI / Overseas / WK validator.
- [ ] Add `tests/auction.test.js` verifying purse invariants, concurrent bids, and reconnect state.

### Phase 5 — Broadcast Polish & Optional AI Desk
- [ ] Add optional async Gemini (`gemini-2.5-flash`) Innings Break and Post-Match pundit summaries fed verified reducer stats.
- [ ] Add lightweight Web Audio SFX (crowd roar on 6/W, timber rattle, bat crack) and optional JSON room-state persistence for server restarts.
