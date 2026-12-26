# CricPlay — Master Architecture & Implementation Plan

## 1. Vision & Core Architecture

Transform **CricPlay** from a procedural over-by-over simulator into a deeply strategic, real-time multiplayer IPL franchise game built around two tightly connected loops:

1. **The Live Multiplayer Auction:** Friends manage a fixed purse to draft squads based on transparent player stats, traits, and team synergies—not just a single overall rating.
2. **The Causal Ball-by-Ball Match Engine:** Every player's stats, traits, and active partnerships drive a stateful, ball-by-ball simulation where tactical decisions, matchups, and momentum produce authentic T20 cricket.

### Tech Stack Constraints
* **Backend:** Node.js, Express, Socket.IO (`server.js`), in-memory room state (with optional JSON snapshot persistence).
* **Frontend:** Vanilla HTML/CSS/JS (`public/`), inline SVG charts/pitch maps, lightweight Web Audio SFX.
* **AI (`@google/genai`):** Optional async sidecar restricted strictly to 2–3 high-signal broadcast moments per match (Innings Break & Post-Match Wrap). Zero blocking calls in the simulation loop.

---

## 2. Unified Player Data Model (Auction + Simulation)

Both the auction UI and the match engine consume the exact same compact player schema (`data/players.json`), keeping stats scannable on a 10-second bid clock.

```json
{
  "id": "chris_gayle",
  "name": "Chris Gayle",
  "role": "BAT",
  "hand": "LHB",
  "bowlStyle": "OFF_SPIN",
  "overseas": true,
  "basePriceCr": 2.0,
  "set": "MARQUEE",
  "stats": {
    "bat": { "power": 96, "consistency": 74, "placement": 62, "clutch": 86 },
    "bowl": { "wicketTaking": 42, "economy": 55, "deathControl": 30, "variation": 48 }
  },
  "traits": ["DESTROYER"]
}
```

### A. Core Discipline Stats (0–99)

| Discipline | Stat | Code | Simulation Impact |
| :--- | :--- | :---: | :--- |
| **Batting** | **Power** | `PWR` | Drives `4`/`6` frequency and boundary-clearing ability on large grounds. |
| **Batting** | **Consistency** | `CON` | Reduces wicket probability and prevents cheap early dismissals. |
| **Batting** | **Placement** | `PLC` | Controls strike rotation (`1`s and `2`s) and reduces dot-ball percentage. |
| **Batting** | **Clutch** | `CLT` | Scales performance under pressure (Overs 16–20, RRR > 10, Playoffs, Super Overs). |
| **Bowling** | **Wicket-Taking** | `WKT` | Base threat for edges, bowled, LBW, and mistimed lofts. |
| **Bowling** | **Economy** | `ECN` | Dot-ball generation and boundary suppression. |
| **Bowling** | **Death Control** | `DTH` | Accuracy in Overs 16–20 (cuts wides/slot balls, resists `Attack` intent). |
| **Bowling** | **Variation** | `VAR` | Effectiveness against set batters (20+ balls) and resistance to 2nd-innings dew. |

*(All-rounders carry balanced ratings in both groups, naturally making them high-value auction targets.)*

---

### B. Player Traits (Every Upside Has a Trade-Off)

Traits change *how* a player scores or bowls—never acting as free stat buffs.

#### Batting Traits
| Trait | Examples | Upside | Trade-Off (Exploitable Flaw) |
| :--- | :--- | :--- | :--- |
| **Destroyer** | Gayle, Russell, Pooran | `+35%` 6s, `+15%` 4s, punishes missed lengths | `+25%` wicket risk; high dot % (rarely runs 2s) |
| **Sheet Anchor** | Kohli, Gill, Sudharsan | `-35%` wicket risk; `+25%` 1s & 2s; halts collapses | `-30%` 6s; struggles to accelerate if RRR > 12 |
| **Powerplay Enforcer** | Rohit, Head, Warner | Surge in `PWR` & `PLC` during Overs 1–6 | `-15%` control after Over 7 (especially vs spin) |
| **Death Finisher** | Dhoni, Rinku, Klaasen | Huge `PWR` + `CLT` spike in Overs 16–20 & chases | `+20%` wicket risk if forced to bat before Over 10 |
| **Spin Basher** | SKY, Dube | `+30%` boundaries & `-20%` W vs all spinners | `+20%` wicket risk vs Express Pace / short balls |
| **360° Unorthodox** | AB de Villiers, Pant | Ignores defensive `Contain` fields; scores in all zones | `+15%` wicket risk from mistimed scoops/ramps |

#### Bowling Traits
| Trait | Examples | Upside | Trade-Off (Exploitable Flaw) |
| :--- | :--- | :--- | :--- |
| **New-Ball Swing** | Boult, Bhuvneshwar | `+30%` W & dot boost in Overs 1–6 | Loses bite after Over 12 (`+20%` boundary risk at death) |
| **Death Specialist** | Bumrah, Pathirana | Massive `ECN` + `WKT` boost in Overs 16–20 | Standard/average threat in the Powerplay |
| **Choke Artist** | Narine, Rashid Khan | Dominates Overs 7–15; doubles dot-ball pressure | `-25%` effectiveness when Dew is active in Innings 2 |
| **Express Pace** | Archer, Mark Wood | Extra `WKT` threat vs `Spin Basher` & tailenders | Higher boundary & wide risk on execution misses |
| **Partnership Breaker** | Harshal, Shardul | `+35%` W threat vs set batters (20+ balls faced) | Higher base economy (`+15%` 4s/6s conceded) |

---

### C. Partnership & Unit Synergies

Synergies reward smart squad construction and display live on the scoreboard (`🔥 Blitzkrieg Active!`).

#### Batting Combos (Active while both are at the crease)
* **Blitzkrieg (`Destroyer` + `Destroyer` / `Powerplay Enforcer`):** Boundaries from either batter drop the bowler's composure (`-10%` `ECN` & `DTH` for the rest of the over), creating explosive overs. High variance—momentum resets immediately on a wicket.
* **Fire & Ice (`Sheet Anchor` + `Destroyer` / `Death Finisher`):** The Anchor absorbs dot pressure (`-15%` wicket risk for the aggressive partner), while the aggressor keeps the run rate healthy.
* **Left-Right Disruption (`LHB` + `RHB`):** Applies `-8%` control penalty to the bowler due to constantly shifting lines.
* **Collapse Penalty (Anti-Synergy):** Fielding 4+ `Destroyers`/`Enforcers` with zero `Sheet Anchors` triggers a 2-over **Panic** debuff (`+20%` wicket risk) if 2 wickets fall in the Powerplay.

#### Bowling Unit Combos (Active across spells / Playing XI)
* **Twin Threat (2 `New-Ball Swing` or `Express Pace` openers):** Dot-ball pressure from Over 1 carries directly into Over 2 (`+15%` Powerplay wicket threat).
* **The Spin Chokehold (2 `Choke Artists` in Overs 7–15):** Two consecutive overs under 6 runs apply a **Squeeze** debuff (`+25%` rash-shot wicket risk on batters).
* **Death Lock (`Death Specialist` + `Partnership Breaker` in Overs 16–20):** Cancels out the batting side's `Death Finisher` bonus and suppresses sixes in the final 4 overs.

---

## 3. Live Multiplayer Auction System

Designed to finish in **20–30 minutes** for a friend lobby while preserving authentic IPL auction drama.

### Lobby Rules & Guardrails
* **Purse & Squad Size:** **₹100 Cr** purse to draft **13–15 players** (Playing XI + 2–4 Impact Subs/Bench).
* **Overseas Cap:** Max 6 Overseas per squad, **max 4 Overseas** in the Playing XI.
* **Structured Sets (Shuffled Internally):**
  1. `MARQUEE` (8 superstars)
  2. `BATTERS`
  3. `ALL_ROUNDERS`
  4. `WICKETKEEPERS`
  5. `PACERS`
  6. `SPINNERS`
  7. `BUDGET_STEALS` (uncapped / value picks)
* **Dynamic Bid Increments:** `+₹25L` (< ₹2 Cr), `+₹50L` (₹2–5 Cr), `+₹1 Cr` (> ₹5 Cr).
* **Zero-Stall Shot Clock:** 10s initial timer, resets to 6s on each new bid. Includes a **"Pass"** button—hammer drops immediately once all other eligible teams pass.
* **Auto Max-Bid Guardrail:** Server calculates `maxAllowedBid = remainingPurse - (openMandatorySlots - 1) * minBasePrice` so no player can accidentally brick their squad.
* **Optional AI Franchises:** Fill empty slots (for 6- or 8-team leagues) using a lightweight valuation formula (`baseValue + roleNeed + synergyBonus - pursePressure`).
* **Personalized Synergy Preview (Client UI):** While a player is on the block, each manager sees private badges showing which combos that player unlocks with their *current* roster (e.g., *"Unlocks Fire & Ice with Virat Kohli"*).

### Socket.IO Auction Events
* `auction:start` → Server initializes sets, purses, and emits `auction:lot-open` with player card + timer.
* `auction:bid` → Client sends `{ roomId, teamId, amount }`; server validates purse/max-bid, updates highest bidder, resets clock, broadcasts `auction:bid-update`.
* `auction:pass` → Marks team as passed for current lot; triggers early hammer if all others passed.
* `auction:lot-closed` → Awards player (or marks Unsold for accelerated round), updates purses/rosters, advances to next lot after 3s.

---

## 4. Causal + DNA Ball-by-Ball Match Engine

Replaces flat over-level probability rolls with a **stateful, ball-by-ball causal resolver** that preserves player identity (so Chris Gayle hits dots and sixes, never jogging twos).

### Step 1: Personal Scoring DNA (No Global Average Flattening)
Generate each batter's base outcome vector `{WD, NB, 0, 1, 2, 3, 4, 6, W, BYE_LB}` from their 4 batting stats + primary trait rather than one league-average table. Apply the bowler as a **relative multiplier** on top of the batter's DNA:

$$\text{weight}(x) = \text{batterDNA}(x) \times \frac{\text{bowlerRate}(x)}{\text{leagueAvg}(x)}$$

### Step 2: 4-Stage Causal Resolution
1. **Bowler Intent & Execution:** Select delivery (`yorker`, `good_length`, `bouncer`, `slower_ball`, `stock_spin`, `googly`) based on trait, phase, and captain's plan. Run an execution check—missed yorkers become low full tosses; missed bouncers become wides/pull bait.
2. **Batter Read & Shot Selection:** Batter reacts based on `eyeIn` (`ballsFaced`), intent, and variation read.
3. **Contact & Trajectory:** Produces `contact` (`middled`, `edged`, `mistimed`, `beaten`), `zone` (8-sector wagon wheel), and `elevation` (`ground`, `lofted`, `skyed`).
4. **Field Resolution:** Compare `zone` + `elevation` against the active **Field Preset** (`Attacking`, `Ring`, `Boundary Riders`, `Leg-Side Trap`) to resolve catches, drops, boundaries, or singles.

### Step 3: Short-Term Duel Memory & Venue Context
Track a lightweight `duelState` per active matchup:
* `lastLengths[]` (enables set-ups, e.g., two short balls followed by a full inswinger).
* `consecutiveDots` (builds pressure and forces risky shots).
* `bowlerComposure` (drops after consecutive boundaries, increasing execution error).
* `batterEyeIn` (new batters are vulnerable balls 1–5; locked in after ball 20).
* **Venue Profiles (`data/venues.json`):** Replace hardcoded `170` par with venue-specific `parScore`, `boundaryFactor`, `pitchType` (`flat`/`slow`/`fast`/`balanced`), and `dewChance` (dew weakens spinners and increases wides/boundaries in Innings 2).

### Step 4: Critical Cricket Rules & Edge Cases
* **Extras & Free Hits:** `WD` and `NB` add 1 run without incrementing `legalBalls`. `NB` triggers `isFreeHit = true` on the next legal ball (zeroes out Bowled/Caught/LBW/Stumped; boosts `4`/`6`).
* **Exact NRR Math:** Store `legalBalls` (integer) + `isAllOut` (boolean). If `isAllOut`, NRR denominator = `20.0` overs. If chase finishes mid-over, denominator = `legalBalls / 6`.
* **Per-Ball Event Logs:** Store `over.deliveries = [...]` so multiple wickets or hat-tricks in one over never overwrite each other.
* **Super Over:** Tied matches trigger a 1-over, 2-wicket Super Over (10s captain pick for 3 batters + 1 bowler, AI fallback).
* **IPL Playoff Bracket:** Top 4 league finishers automatically advance to **Qualifier 1** (1v2), **Eliminator** (3v4), **Qualifier 2**, and **Final**.

---

## 5. Zero-Stall Multiplayer Interactivity

Every tactical control is either **non-blocking** or backed by a **short timer (8–12s) with instant AI fallback**.

| Phase | Player Control | Anti-Stall Rule |
| :--- | :--- | :--- |
| **Toss** | Winner sees Pitch + Dew forecast and picks **Bat** or **Bowl**. | 10s timer; AI picks optimal choice if missed. |
| **Live Intent** | Toggle anytime:<br>• Batting: `Consolidate` / `Balanced` / `Attack`<br>• Bowling: `Contain` / `Balanced` / `Strike` | Non-blocking; applies on the next delivery. |
| **Bowler Queue** | Bowling captain queues **Next Bowler** + **Plan** (`Attack Stumps`, `Wide Yorkers`, `Pace Off`, `Short`) *during* the current over. | Zero pause between overs; phase-aware AI picks if nothing is queued. |
| **Field Presets** | Toggle `Attacking`, `Ring`, `Boundary Riders`, `Leg-Side Trap` anytime. | Non-blocking; takes effect next ball. |
| **Live Impact Sub** | Deploy Impact Sub at any point; executes cleanly at next wicket or end of over. | Optional; brief prompt at innings break if unused. |
| **Spectators** | Other room managers can submit quick Win Predictions and float live emoji reactions (`🔥`, `🦆`, `💀`). | Client-side / lightweight Socket.IO broadcast. |

---

## 6. Match Presentation, Pacing & Hybrid Commentary

### Adaptive Pacing & Host Controls
* Stream `ball-update` events with drama-scaled delays: Dot/1/2 (`450ms`), Four/Six (`1100ms`), Wicket/Milestone (`2000ms`).
* Host speed toggle: `1x Live` | `2x Fast` | `Over-by-Over` | `Skip to Result`.

### Broadcast UI Components (Vanilla JS + Inline SVG)
* **Live Scoreboard Strip:** Striker*, Non-Striker, Bowler (`O-M-R-W`), "This Over" ball pills, CRR/RRR, active **Synergy Badges**, and **Dynamic Win Probability Bar** (calibrated to venue par).
* **Mini Pitch Map & Wagon Wheel (SVG):** Plots delivery length and shot direction each ball so players *see* setups and field gaps.
* **Full Tabbed Scorecard:** Batting table (with dismissals), Bowling table, Fall of Wickets, and automated **Player of the Match (MVP)** calculation.
* **Worm & Manhattan Graphs (SVG):** Cumulative run comparison with wicket dots, plus runs-per-over bar chart.
* **Tournament Hub:** Orange Cap, Purple Cap, MVP Leaderboard, and Playoff Bracket view.

### Two-Tier Commentary (Zero Repetition)
1. **Tier 1 — Causal Offline Narrator (100% of balls):** Assembles commentary from the structured delivery object (`[Setup/Delivery]` + `[Batter Shot/Contact]` + `[Field Outcome]` + `[Context]`) backed by an **LRU cooldown cache** (last 20 phrase IDs blocked) so lines never repeat within an innings.
2. **Tier 2 — Async Gemini Broadcast Desk (Optional, 2–3 calls/match):** Fires non-blocking `gemini-2.5-flash` calls at Innings Break and Post-Match, fed *emergent tactical facts* extracted from the engine (e.g., *"MI lost 4 wickets to pace-off cutters in overs 13–18; Fire & Ice partnership added 74"*). Silently degrades to Tier 1 if no API key is present.

---

## 7. Phased Implementation Roadmap

### Phase 1: Foundation & Cricket Integrity (Quick Wins)
* [ ] Create `data/players.json` (initial pool of ~120–150 IPL players with 4+4 stats, traits, base prices, and sets) and `data/venues.json`.
* [ ] Refactor match state to track `legalBalls`, `isAllOut`, `deliveries[]`, `battersMap`, `bowlersMap`, and Fall of Wickets.
* [ ] Fix NRR calculation, add automated **Player of the Match**, **Super Over** tie-breaker, and **4-match IPL Playoff Bracket**.
* [ ] Add Toss choice (10s timer) and Host simulation speed controls (`1x / 2x / Over / Instant`).

### Phase 2: Causal Ball-by-Ball Engine & Traits
* [ ] Build the personal DNA + relative bowler multiplier resolver (`engine/ballResolver.js`).
* [ ] Implement extras (`WD`, `NB`, `Free Hit`, `B/LB`), strike rotation, and `duelState` memory (`eyeIn`, `consecutiveDots`, `bowlerComposure`, `lastLengths`).
* [ ] Wire up all 11 Batting/Bowling Traits and 7 Partnership/Unit Synergies with live scoreboard badges.
* [ ] Build the Causal Offline Narrator with LRU anti-repetition cache.

### Phase 3: Live Multiplayer Auction
* [ ] Implement the Socket.IO Auction State Machine (`auctionManager.js`) with sets, shot clock, Pass-to-Hammer, dynamic increments, and Max-Bid guardrails.
* [ ] Build the Auction Room UI with live player stat cards, trait tooltips, team purse tracker, and **personalized Synergy Preview badges**.
* [ ] Add optional AI Franchise auto-bidders for small friend lobbies.

### Phase 4: Broadcast Immersion & Polish
* [ ] Upgrade match UI to `ball-update` streaming with adaptive pacing, "This Over" pills, milestone overlays, and optional Web Audio SFX.
* [ ] Add zero-stall captaincy controls (Intent toggles, in-over Bowler Queue + Plan, Field Presets, Live Impact Sub).
* [ ] Render inline SVG **Worm Graph**, **Manhattan Chart**, **Mini Pitch Map**, and venue-calibrated **Win Probability Bar**.
* [ ] Add Orange/Purple Cap leaderboards, optional async Gemini Innings/Post-Match pundit cards, and JSON room state persistence.