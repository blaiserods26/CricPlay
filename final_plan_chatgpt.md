# CricPlay — Final Product & Engineering Plan

**Document purpose:** Consolidated product and technical plan for evolving CricPlay into a real-time multiplayer IPL-style T20 tournament simulator with player traits, team chemistry, a live auction, tactical match simulation, and a richer match-day experience.

**Current stack:** Node.js, Express, Socket.IO, in-memory room/match state, vanilla HTML/CSS/JavaScript, and Tesseract.js for squad OCR.

**Core product idea:** CricPlay is not just a cricket score generator. It is a multiplayer team-building and cricket strategy game. Users compete in an auction, assemble squads with distinct player identities, and then see those players behave in recognizable ways on the field.

---

## 1. Product vision and design principles

CricPlay should combine three experiences:

1. **Auction and squad building:** Every team has a limited purse and must decide which players to buy, which roles to prioritize, and how to create a balanced squad.
2. **Player identity and team chemistry:** Players have attributes that describe their ability, traits that describe their behaviour, and synergies that make combinations of players work differently.
3. **A stateful T20 match simulation:** The match engine simulates the interaction between batters, bowlers, fielders, pitch conditions, tactics, and the match situation.

### Non-negotiable design principles

- **Player identity must be visible in gameplay.** Chris Gayle should not feel like a generic batter with a high Power rating. His traits should make him naturally seek attacking options and give him an exceptional ability to clear the boundary when he makes good contact.
- **Traits influence decisions, not just score probabilities.** A Hard Hitter should prefer aggressive shots and accept more risk. An Anchor should favour control, strike rotation, and lower-risk options.
- **Attributes describe capability; traits describe tendencies.** A player can be highly capable but cautious, or aggressive but inconsistent.
- **The match is stateful.** Recent deliveries, batter settledness, partnership situation, fatigue, form, pressure, field settings, and bowling plans should influence subsequent decisions.
- **Uncertainty remains part of cricket.** No player should be guaranteed a boundary or a wicket. However, randomness should resolve uncertain execution and events, not replace cricket behaviour with an undifferentiated roll.
- **Team quality is more than the sum of individual ratings.** Role coverage, complementary traits, bowling combinations, and squad depth matter.
- **Multiplayer decisions must be quick.** Tactical choices should add strategy without stopping a tournament for long periods.
- **The server is authoritative.** One server-side match state drives the scorecard, commentary, graphs, standings, and every connected client's UI.

---

## 2. Overall system model

CricPlay should be organized around five connected systems:

| System | Responsibility |
|---|---|
| Player Database | Defines player roles, attributes, traits, handedness, bowling style, and auction information. |
| Trait & Chemistry Engine | Applies individual behaviour and situational combinations between players. |
| Auction Engine | Manages nomination, bidding, purse limits, squad rules, and player allocation. |
| Match Simulation Engine | Resolves cricketing decisions, delivery execution, fielding, scoring, wickets, and match rules. |
| Match Presentation & Tournament Engine | Broadcasts events, renders scorecards and highlights, calculates standings/NRR, and manages playoffs. |

### High-level flow

```mermaid
flowchart TD
    A[Create Multiplayer Lobby] --> B[Configure Auction Rules]
    B --> C[Generate Player Pool]
    C --> D[Live Player Auction]
    D --> E[Squad Validation and Team Analysis]
    E --> F[Playing XI and Impact Sub Selection]
    F --> G[Match Setup: Venue, Toss, Conditions]
    G --> H[Match Situation Analyzer]
    H --> I[Player Behaviour and Tactical Decisions]
    I --> J[Delivery and Shot Interaction]
    J --> K[Execution and Outcome Resolution]
    K --> L[Authoritative Match State]
    L --> M[Scorecard, Commentary, Highlights, Win Probability]
    M --> N[Socket.IO Broadcast]
    N --> O[All Lobby Clients]
```

---

## 3. Player DNA: the foundation of CricPlay

Each player definition should contain four distinct concepts:

1. **Attributes:** What the player is capable of doing.
2. **Traits:** How the player tends to approach the game and what trade-offs they accept.
3. **Role:** Where and how the player is intended to contribute to a team.
4. **Match state:** How the player is currently performing in a particular match or tournament.

Do not merge these into one overall rating. A single overall rating can be shown in the UI as a summary, but it must not drive the simulation by itself.

### 3.1 Attribute scale

Use a consistent **0–100 scale** for attributes. A rating of 50 should represent an ordinary/average player in the CricPlay player pool, not necessarily a professional-world average. Tune the scale against the actual pool of players in the game.

Avoid giving every player a high value in every attribute. Specialization and weaknesses are essential to meaningful auction decisions.

### 3.2 Batting attributes

| Attribute | What it represents | Main gameplay influence |
|---|---|---|
| Power | Ability to generate distance on clean contact | Boundary-clearing potential, especially sixes |
| Timing | Ability to make clean and well-timed contact | Contact quality and mistiming frequency |
| Technique | Ability to handle different lines, lengths, pace, and movement | Shot execution under difficult conditions |
| Consistency | Reliability of execution | Reduces extreme execution errors; does not remove risk |
| Placement | Ability to direct the ball into gaps | Finding singles, twos, and controlled boundaries |
| Strike Rotation | Ability to keep the scoreboard moving | Singles, twos, and rotating strike |
| Shot Range | Ability to play a wide range of shots | Available and executable shot options |
| Against Pace | Effectiveness against pace bowling | Matchup performance against pace styles |
| Against Spin | Effectiveness against spin bowling | Matchup performance against spin styles |
| Temperament | Ability to manage pressure | Decision quality and execution under pressure |
| Running | Speed, judgement, and coordination between wickets | Converting singles to twos and twos to threes; run-out exposure |

**Keep attributes distinct:** Power is not Timing; Timing is not Placement; Consistency is not Temperament. They should affect different stages of the delivery resolution.

### 3.3 Bowling attributes

| Attribute | What it represents | Main gameplay influence |
|---|---|---|
| Pace | Raw delivery speed | Bounce, batter reaction time, and pace-based plans |
| Accuracy | Ability to land the ball in the intended area | Difference between intended and actual line/length |
| Swing | Ability to move the ball in the air | Movement with suitable ball/conditions |
| Seam | Ability to generate movement off the surface | Deviation after pitching |
| Spin | Ability to generate turn and variation | Turn and deception on suitable surfaces |
| Variation | Ability to disguise and execute different deliveries | Slower balls, cutters, changes of pace, and variations |
| Yorker Execution | Ability to land yorkers accurately | Death-over plans and lower-risk scoring options when executed |
| Slower-Ball Execution | Ability to execute pace-off deliveries | Deception and mistiming opportunities |
| Control | Ability to maintain a consistent plan and limit scoring opportunities | Dot-ball pressure, line/length discipline, and economy |
| Wicket Threat | Ability to create dismissal opportunities | Attacking plans and quality of wicket-taking options |
| Stamina | Ability to maintain execution through a spell | Fatigue effects and consistency across overs |
| Temperament | Composure under pressure | Execution in high-pressure overs and close finishes |

Only relevant attributes need to be populated for each bowling style. A specialist spinner should not receive a meaningful Pace rating merely to fill every field.

### 3.4 Fielding attributes

| Attribute | What it represents | Main gameplay influence |
|---|---|---|
| Catching | Ability to take catches | Catch completion and dropped-catch risk |
| Ground Fielding | Ability to stop and collect the ball | Boundary saves and preventing extra runs |
| Throwing | Accuracy and speed of throws | Run-out chances and quality of returns |
| Agility | Reactions and movement | Range, dives, and recovery |
| Wicketkeeping | Specialist keeping ability | Catches, stumpings, and byes prevention |

### 3.5 Roles are not traits

A player's **role** describes squad usage; a **trait** describes their behaviour.

Suggested batting roles:

- Opener
- Top-order batter
- Middle-order batter
- Finisher
- Wicketkeeper-batter
- Batting allrounder

Suggested bowling roles:

- New-ball pacer
- Middle-overs spinner
- Death bowler
- Strike bowler
- Control bowler
- Bowling allrounder

Players can have more than one useful role, but the squad validator should identify whether a team has enough coverage across the full innings.

---

## 4. Player traits and their mechanical effects

Traits are the main source of player personality. They influence intent, shot selection, delivery selection, risk tolerance, and situational decisions. They should not directly add a fixed number of runs or apply a simple permanent multiplier to six probability.

Each player should initially have:

- **One primary trait** — the defining behaviour.
- **One secondary trait** — a supporting behaviour.
- **Optional signature trait** — reserved for a limited set of special/iconic players, if needed.

Start with a manageable trait library. Add more only when each trait creates a distinct gameplay effect.

### 4.1 Batting traits

| Trait | Behaviour and benefits | Drawbacks / counters |
|---|---|---|
| **Hard Hitter** | Favours aggressive shots, lofted shots, and boundary attempts when the delivery is hittable. High power is especially valuable on clean contact. | Takes more attacking risks, can mistime against good execution, and can be contained by accurate yorkers, wide lines, and disciplined bowling. |
| **Anchor** | Prioritizes wicket preservation, technique, and strike rotation. Builds an innings and can stabilize a partnership after wickets. | Lower natural boundary intent; can fall behind the required rate if not supported by an aggressor or if acceleration is delayed. |
| **Finisher** | Raises attacking intent late in an innings or chase; stronger at converting opportunities into late-over scoring. | Less suited to rebuilding after an early collapse; may be less effective when required to bat for a long time from the start. |
| **Aggressive Opener** | Attacks Powerplay field restrictions and looks to disrupt the new-ball bowlers. | Higher early-dismissal exposure against swing, seam, and accurate new-ball bowling. |
| **360° Player** | Has a broad shot range and can attack unconventional areas, making field placement more difficult. | Innovative options can be harder to execute and may create additional mistiming risk. |
| **Classical Stroke Player** | Favours conventional shots, timing, and placement; performs well when the ball is in a good hitting area. | Can be challenged by unusual pace changes, wide lines, and plans that deny conventional scoring areas. |
| **Spin Destroyer** | More willing and capable to attack spin, use sweeps/lofts, and disrupt spin control. | May have a weaker relative matchup against high-quality pace or movement. |
| **Pace Dominator** | Comfortable attacking pace and using pace-on deliveries to generate scoring. | Can be less comfortable against changes of pace, cutters, and spin. |
| **Calculated Aggressor** | Selects attacking opportunities based on match state; can accelerate without attacking every ball. | May accelerate too late if pressure or the required rate rises quickly. |
| **One-Dimensional Hitter** | Extremely effective against a preferred delivery zone or type. | Easier to plan against when a bowler identifies and repeatedly targets the weakness. |
| **Clutch Performer** | Maintains decision quality and composure in close finishes and high-pressure moments. | Provides little special advantage in low-pressure situations; should not become a guaranteed-match-winner trait. |
| **Inconsistent Genius** | Can produce exceptional, unusual, high-impact shots and innings. | Wider performance swings, more execution errors, and less predictable innings. |

### 4.2 Bowling traits

| Trait | Behaviour and benefits | Drawbacks / counters |
|---|---|---|
| **Swing Merchant** | Prioritizes swing and attacking new-ball plans when conditions support movement. | Less effective when conditions or ball state do not support swing. |
| **Express Pacer** | Uses high pace and bounce to challenge the batter's reaction and shot control. | Can be expensive when line/length control is poor or the pitch is flat. |
| **Yorker Specialist** | Prefers accurate yorkers in suitable death-over situations. | A poorly executed yorker can become a hittable full toss or slot ball. |
| **Death Operator** | Better at selecting and executing plans in the final overs. | May be less effective in the Powerplay or when asked to bowl outside their strongest phase. |
| **Powerplay Predator** | Attacks early with swing, seam, bounce, and wicket-taking fields. | Less specialized for middle/death containment. |
| **Mystery Spinner** | Uses disguise and variation to make the batter uncertain. | Higher execution variability; can be punished if the batter reads the delivery. |
| **Attacking Leg Spinner** | Looks for wickets through turn, flight, pace changes, and attacking lines. | Can concede boundaries, especially when the batter attacks well or conditions are unfavourable. |
| **Control Spinner** | Prioritizes line, length, and dot-ball pressure. | May create fewer attacking wicket opportunities than an attacking spinner. |
| **Off-Spin Enforcer** | Uses control and matchup-aware angles to restrict scoring and attack suitable batters. | Can be targeted by strong spin hitters or favourable handedness/matchups. |
| **Slower-Ball Specialist** | Uses pace-off deliveries and disguise to disrupt timing. | Vulnerable when the batter anticipates the change of pace or the slower ball is poorly executed. |
| **Hit-the-Deck Bowler** | Targets hard lengths, bounce, and discomfort. | Can be expensive on low-bounce or flat pitches and against strong pull/hook players. |
| **Big Match Bowler** | Maintains composure and execution in high-pressure situations. | No major bonus in routine situations; should not override a clear technical mismatch. |

### 4.3 Trait implementation rules

- A trait changes **preferences and decisions first**. For example, Hard Hitter increases the tendency to select aggressive shot options when a delivery is hittable.
- Attributes affect **execution quality**. For example, Power affects distance on good contact; Timing affects contact quality; Consistency affects execution reliability.
- Traits have clear counters. For example, Hard Hitter can be challenged by accurate yorkers, wide lines, and slower-ball deception.
- Trait effects are contextual. A Finisher should receive most of their advantage late in an innings, not automatically from the first ball.
- Do not directly add a fixed number of runs for a trait.
- Do not apply unlimited stacking. Multiple similar traits should have diminishing returns.
- Keep a player's stable DNA separate from temporary form, confidence, fatigue, and settledness.

---

## 5. Player identity in the match engine

This section addresses the most important simulation concern: a player like Chris Gayle must not behave like a generic batter who happens to have a high Power rating.

### 5.1 The correct delivery sequence

The engine should not start by choosing between `0, 1, 2, 4, 6, W`.

It should follow this process:

1. **Read match context:** innings, over, target, wickets, required rate, batter, bowler, pitch, field, partnership, and recent deliveries.
2. **Choose batter intent:** defend, rotate, attack, target a matchup, or take a high-risk option.
3. **Select a shot:** based on the batter's traits, skills, the delivery type, and the field.
4. **Choose the bowler's plan:** delivery type, line, length, pace, variation, and intended target, based on bowler traits and captaincy.
5. **Resolve execution:** determine how close the bowler gets to the intended delivery and how well the batter executes the chosen shot.
6. **Resolve contact and trajectory:** determine whether the ball is beaten, defended, edged, mistimed, middled, lofted, or placed into a gap.
7. **Resolve fielding and running:** apply fielder attributes, field placement, boundary geometry, and running decisions.
8. **Emit a structured cricket event:** update the authoritative match state from that event.

Randomness still exists, but it is used to model uncertainty in execution, contact, fielding, and running. It is not the only mechanism choosing the cricket outcome.

### 5.2 Example: Chris Gayle

An illustrative profile might look like:

```js
{
  id: "player_chris_gayle",
  name: "Chris Gayle",
  role: ["opener", "batter"],
  battingHand: "left",
  attributes: {
    power: 99,
    timing: 89,
    technique: 85,
    consistency: 78,
    placement: 82,
    strikeRotation: 65,
    shotRange: 90,
    againstPace: 88,
    againstSpin: 92,
    temperament: 82,
    running: 70
  },
  traits: {
    primary: "hard_hitter",
    secondary: "aggressive_opener"
  }
}
```

These values are **illustrative game ratings**, not verified historical statistics. Actual profiles should be curated and calibrated.

Expected behaviour:

- Against a hittable full delivery in his hitting zone, Gayle is much more likely to choose an attacking lofted shot than an Anchor would.
- His Power and Timing make good contact more dangerous and increase boundary-clearing potential.
- Against a well-executed yorker, he may be unable to get underneath the ball; a dot, squeezed single, or wicket can result.
- Against a short delivery, his preferred pull/hook options can create a boundary opportunity but also a mistimed catch.
- A bowler who repeatedly denies his preferred hitting zones should be able to contain him.

The goal is **high likelihood of characteristic behaviour, not guaranteed sixes**.

### 5.3 Shot selection model

Build a `shotSelection` module with a defined catalogue of shots:

- Defensive block
- Straight drive
- Cover drive
- On drive
- Pull
- Hook
- Cut
- Late cut
- Sweep
- Reverse sweep
- Lofted drive
- Lofted slog
- Flick/clip
- Ramp or scoop
- Innovative 360-degree options

Each shot should define:

- Suitable line and length ranges.
- Preferred delivery pace/type.
- Contact difficulty.
- Scoring areas.
- Boundary potential.
- Dismissal risks.
- Which batter attributes and traits affect it.

The engine should first identify plausible shots for the delivery, then rank/select among those shots using player preferences, attributes, intent, and context. Do not let a batter select a shot that is nonsensical for the delivery unless it is an intentionally risky improvisation.

### 5.4 Bowler delivery planning

Bowling should also be a decision process rather than a single `Pacer` or `Spinner` label.

Delivery options can include:

- Yorker
- Wide yorker
- Full delivery
- Good length
- Back of a length
- Short ball
- Slower ball
- Cutter
- Swing/seam delivery
- Off-spin or leg-spin delivery
- Flighted or flatter spin delivery

The bowler's traits determine preferred plans. Attributes determine execution. The batter's traits and weaknesses influence the response.

For example, a Yorker Specialist in the death overs should favour yorkers and wide yorkers. However, the actual delivery may miss its target, becoming a full toss or slot ball. That execution error creates a meaningful opportunity for a Hard Hitter.

### 5.5 Match state and memory

Maintain state such as:

```js
{
  playerId: "player_123",
  form: 72,
  confidence: 78,
  fatigue: 12,
  batting: {
    runs: 0,
    balls: 0,
    settledness: 0,
    recentDeliveries: [],
    currentIntent: "balanced"
  },
  bowling: {
    legalBalls: 0,
    runsConceded: 0,
    wickets: 0,
    fatigue: 0
  }
}
```

State should affect decisions gradually and within controlled bounds. For example, a batter facing many dot balls may increase their intent, while a new batter after a wicket may initially prioritize settling in.

### 5.6 Sequence realism and anti-repetition

Use historical T20 ball-by-ball data to calibrate realistic sequences and conditional scoring patterns. A context-conditioned sequence model (for example, a second-order transition model) can help represent the influence of recent deliveries, wickets, and match phase.

Use historical data to learn patterns such as:

- Scoring distributions by phase and wicket state.
- Typical sequences after a wicket.
- How scoring changes after consecutive dot balls.
- Differences between Powerplay, middle overs, and death overs.
- How different batter/bowler styles behave in comparable situations.

Do not replay complete real overs or fixed scripts. Extract statistical patterns and behavioural relationships, then resolve them against the current players and tactics. The source dataset may not contain line, length, shot type, or contact quality for every delivery, so do not claim to infer those fields unless another reliable data source supplies them.

Use deterministic random seeds for reproducibility and maintain recent sequence fingerprints to reduce repeated patterns within a match or tournament.

---

## 6. Player chemistry and synergy system

Chemistry is one of CricPlay's main differentiators. Player combinations should create tactical advantages and trade-offs, not unconditional rating bonuses.

Implement three levels:

1. **Partnership synergy:** Active pair of batters at the crease.
2. **Bowling-unit synergy:** Complementary bowlers used across an innings or a phase.
3. **Squad synergy:** Overall role and skill balance across the team.

### 6.1 Batting partnership synergies

| Combination | Synergy name | Intended effect | Trade-off / limit |
|---|---|---|---|
| Hard Hitter + Hard Hitter | Twin Assault | Boundary pressure can build; a boundary by one batter can increase the other's confidence and attacking intent. | Higher shared risk of a quick collapse against accurate bowling; strike rotation may be neglected. |
| Hard Hitter + Anchor | Platform & Destroyer | Anchor stabilizes the innings and rotates strike while the hitter attacks favourable deliveries. | The Anchor may become isolated if the hitter is dismissed early; acceleration may depend heavily on the hitter. |
| Anchor + Anchor | Stable Partnership | Better wicket preservation and strike rotation; useful after early wickets. | Lower boundary pressure and risk of falling behind the required rate. |
| Finisher + Anchor | Late Acceleration | Anchor protects the innings while the Finisher attacks later. | Less useful if the Anchor cannot stay long enough or the match requires early acceleration. |
| 360° Player + Hard Hitter | Unpredictable Attack | More shot-area options and harder field placement decisions. | Innovative options can create execution errors. |
| Finisher + Finisher | Double Finish | Strong late-innings acceleration potential. | Weak rebuilding capacity if both arrive early after a collapse. |
| Left-hand + Right-hand batter | Left-Right Disruption | Can force bowling and field changes and disrupt a consistent line/angle. | Small situational advantage only; should not be a large universal scoring bonus. |

**Twin Assault example: Rohit Sharma + Chris Gayle**

If two Hard Hitters are together:

- A boundary by one batter may briefly lift the partnership's confidence.
- The other batter may become more willing to attack a hittable delivery.
- The fielding captain may move to defensive boundary protection.
- Defensive fields may open opportunities for singles and twos.
- Accurate bowling can still build pressure and expose the pair's shared risk tolerance.

Do not simply multiply six probability because both players have the same trait. Make the synergy influence confidence, intent, field response, and risk.

### 6.2 Bowling combinations

| Combination | Synergy name | Intended effect | Trade-off / limit |
|---|---|---|---|
| Control Spinner + Attacking Spinner | Squeeze & Strike | One bowler builds pressure; the other attacks batters who are forced to take risks. | Can be less effective on a flat pitch or under heavy dew. |
| Swing Bowler + Express Pacer | New Ball Assault | Different kinds of movement and pace create early uncertainty. | May leave fewer specialist death options. |
| Yorker Specialist + Slower-Ball Specialist | Death Trap | Different pace and length plans make death overs harder to predict. | Poor execution of either plan can be expensive. |
| Leg Spinner + Off Spinner | Spin Variety | Different angles and turn directions create matchup choices. | Can be less effective if the opposition has strong players of spin. |
| Two Control Bowlers | Run Control | Sustained dot-ball pressure and containment. | May lack wicket-taking threat if both are defensive. |
| Two Express Pacers | Pace Assault | High pace and bounce can unsettle batters. | Can concede heavily if control or pitch conditions are poor. |
| Swing Bowler + Seam Bowler | Movement Duo | Offers different movement patterns in helpful conditions. | Conditions may not support both styles equally. |

### 6.3 Squad-level chemistry

Reward complementary squad construction:

- A mix of anchors, aggressors, and finishers.
- At least one reliable wicketkeeper.
- New-ball options.
- Middle-over spin options.
- Death-over bowling coverage.
- Multiple bowling styles and handedness where useful.
- Allrounders who provide genuine role flexibility.

A squad with six Hard Hitters and five express pacers should be powerful in some situations but have exploitable weaknesses: poor batting stability, limited spin, and potentially inconsistent bowling control.

### 6.4 Synergy implementation rules

- Synergies activate only when relevant players are active or used in the relevant phase.
- Synergies affect intent, confidence, pressure, role coverage, and tactical options; they do not directly add runs.
- Similar traits have diminishing returns.
- Synergies have counters (pitch, dew, opposition matchups, tactics).
- No synergy should be mandatory for winning.
- Keep a maximum effective synergy budget so combinations do not stack into overpowering bonuses.

Suggested module: `chemistryEngine.js`, with separate pair, bowling-unit, and squad evaluators.

---

## 7. Auction system

The auction is a core game mode, not an administrative step. It should reward planning, scarcity awareness, budget discipline, and squad fit.

### 7.1 Initial configurable defaults

These are recommended **CricPlay defaults**, not mandatory official IPL rules:

| Setting | Initial default |
|---|---:|
| Purse per team | 100 Cr |
| Squad size | 18 players |
| Playing XI | 11 players |
| Impact Sub nominations | Up to 3 |
| Minimum base price | 0.5 Cr |
| Auction style | Ascending live bidding |

Make purse, squad size, minimum/maximum players, role limits, overseas-player limits (if used), and Impact Player rules configurable per lobby. Do not hardcode these values in the auction engine.

### 7.2 Auction flow

1. Host creates tournament and configures auction rules.
2. Server creates the player pool and assigns each player a base price.
3. A player is nominated.
4. All teams can inspect the player's attributes, traits, role, strengths, weaknesses, and suggested valuation.
5. Teams place bids.
6. Server validates purse and minimum future roster funds.
7. Bid timer expires; player is sold to the highest valid bidder or marked unsold.
8. Team purse and squad update atomically.
9. Unsold players can return in a later auction round.
10. Auction closes after roster constraints are satisfied or host ends the auction under permitted rules.
11. Each team finalizes its squad, Playing XI, and Impact Sub nominations.

### 7.3 Auction mechanics

- Base price is the opening bid, not the player's final value.
- Use configurable bid increments, potentially increasing at higher price bands.
- Validate all bids on the server.
- Reject a bid if it exceeds available purse or leaves insufficient funds to fill minimum remaining squad slots.
- A player can belong to only one team.
- A player cannot be purchased twice.
- Use an anti-sniping extension: if a valid bid arrives near the auction deadline, add a short extension.
- Provide a deterministic timer owned by the server, not by individual clients.
- Provide a second round for unsold players.
- Maintain an immutable auction event log for disputes and reconnection.

### 7.4 Player auction card

Every nominated player should have a clear scouting card containing:

- Name, role, batting hand, bowling style, and player image if available.
- Overall rating (summary only).
- Attribute bars grouped into batting, bowling, and fielding.
- Primary and secondary traits with short benefit/drawback descriptions.
- Strengths and weaknesses.
- Preferred batting/bowling phase.
- Base price, current bid, highest bidder, and time remaining.
- **Squad fit for the currently viewing team:** role demand, relevant synergies, redundancy, and possible weaknesses this player would address.

Do not expose private bidding intentions of opponents. It is acceptable to show their remaining purse and publicly visible roster/role needs if the lobby wants an open-auction experience.

### 7.5 Auction valuation

Keep three values separate:

1. **Base price:** Auction starting price.
2. **Suggested market value:** Neutral estimate of the player's general value.
3. **Team-specific fit value:** How useful the player is to the current team's squad.

Suggested team valuation concept:

```text
TeamFitValue(player) =
    BasePlayerValue
  + RoleScarcityValue
  + SquadFitValue
  + SynergyValue
  - RoleRedundancyPenalty
  - BudgetPressurePenalty
```

This value is advisory. Actual sale price should emerge from competing bids.

Do not value a player using their overall rating alone. A specialist death bowler may be more valuable to a team lacking death bowling than to a team that already owns two high-quality death operators.

### 7.6 Squad need and purse awareness

Show each team's role requirements and current roster coverage. Example targets (configurable):

| Role coverage | Example requirement |
|---|---:|
| Top-order batters | 3 |
| Middle-order batters | 3 |
| Finishers | 2 |
| Wicketkeepers | 1–2 |
| Specialist pacers | 3 |
| Spinners | 2 |
| Allrounders | 2 |

The role targets can overlap because an allrounder may cover multiple functions. The squad validator must count actual capabilities, not merely labels.

Display budget warnings such as:

> You have spent 65% of your purse and still need 8 players. Your remaining budget may limit the quality of your bowling attack.

### 7.7 Auction dashboard

Each team should have a live dashboard showing:

- Remaining purse and spent purse.
- Number of players bought and remaining squad slots.
- Players owned by role.
- Role coverage gaps.
- Batting depth.
- Bowling phase coverage: Powerplay, middle overs, death overs.
- Left/right-hand balance.
- Wicketkeeping coverage.
- Current chemistry/synergies.
- Redundancy warnings.

---

## 8. Post-auction squad analysis

Do not start the tournament immediately after the last player is sold. Give teams a squad analysis and XI-building stage.

### 8.1 Team rating dimensions

Use multiple category ratings rather than one simple average:

- Batting strength.
- Powerplay batting.
- Middle-over batting.
- Death-over batting.
- Batting depth.
- Pace bowling.
- Spin bowling.
- Powerplay bowling.
- Middle-over bowling.
- Death bowling.
- Fielding.
- Allrounder flexibility.
- Trait/chemistry synergy.
- Role coverage and bench depth.

An overall team score can be displayed as a summary, but category scores and weaknesses must remain visible.

### 8.2 Squad analysis examples

Strengths:
- Excellent top order.
- Strong death bowling.
- Complementary Anchor + Hard Hitter combinations.

Weaknesses:
- Limited spin variety.
- No specialist death bowler.
- Too many players with similar aggressive traits.
- Dependence on one high-quality finisher.

### 8.3 Playing XI selection

Allow teams to select:

- Playing XI of 11.
- Impact Sub candidates according to lobby rules.
- Batting order.
- Wicketkeeper.
- Captain and vice-captain.
- Bowling options and likely role assignments.

Validate that the XI has enough bowling options and satisfies the configured tournament rules.

---

## 9. Multiplayer tactical decisions

Users should have meaningful influence during a match without turning every ball into a vote.

### 9.1 Toss

The toss-winning captain chooses Bat or Bowl. Present relevant pitch, venue, and dew information. If the captain does not respond before the timer expires, use a sensible default selected by the engine.

### 9.2 Batting intent

Use three simple team/captain-controlled modes:

| Mode | Intended behaviour | Trade-off |
|---|---|---|
| Conservative | Prioritize wicket preservation and rotation | Lower boundary intent; risk of falling behind the rate |
| Balanced | Adapt to player traits and match situation | No extreme advantage |
| Aggressive | Seek boundaries and exploit loose deliveries | Higher risk of mistiming and wickets |

The selected mode is an input to individual player behaviour, not an override of the player's identity. A Hard Hitter remains more aggressive than an Anchor under the same setting.

### 9.3 Bowling decisions

Before each over, the captain can:

- Select an eligible bowler.
- Choose a broad strategy: Defensive, Attack Stumps, Pace Variations, Yorker Plan, or Spin Pressure.
- Optionally choose an attacking or defensive field preset.

The bowler's profile determines execution. A Yorker Specialist is more capable of executing yorkers than a bowler without the relevant skill/trait.

### 9.4 Field presets

Start with three presets:

- Attacking: more catching/wicket-taking opportunities, but more boundary exposure.
- Balanced: default field.
- Defensive: protects boundaries but can concede singles and reduce catching opportunities.

Do not simulate exact player positions in the first version. Apply realistic modifiers to fielding areas, boundary protection, singles, catches, and misfields.

### 9.5 Impact Player

Allow each team to nominate candidates before the match. Define the actual substitution rules in lobby configuration and enforce them server-side. For the IPL-style rules preset, use the appropriate one-substitution-per-team framework and its limitations. A casual mode can have configurable alternatives.

Potential strategic uses:

- Bring in a batter to strengthen a chase.
- Bring in a bowler to defend a total.
- Add a specialist spinner for middle overs.
- Add a finisher when a team needs late acceleration.

Do not allow unlimited swapping or returning players unless the chosen rules explicitly permit it.

### 9.6 Timers and authority

Suggested initial decision windows:

| Decision | Timer |
|---|---:|
| Toss | 15 seconds |
| Bowler selection | 10 seconds |
| Batting intent | 8 seconds |
| Bowling strategy | 8 seconds |
| Impact Sub | 15 seconds |

For teams controlled by multiple lobby members, designate one captain as the final decision-maker. Others can suggest or vote, but the captain's validated selection is sent to the engine.

The server should validate every decision against the current match sequence, innings, over, and legal-bowler rules. Expired or stale commands must be rejected.

---

## 10. Match simulation engine

### 10.1 Simulation philosophy

Build a **stateful player-behaviour and delivery-interaction engine**. Do not use a direct weighted random roll as the primary match model.

The delivery resolver still needs uncertainty because cricket is unpredictable. However, the probability distribution should emerge from the interaction of:

- Batter intent and shot selection.
- Batter attributes and traits.
- Bowler plan, attributes, and traits.
- Delivery execution.
- Batter anticipation and execution.
- Pitch and conditions.
- Field placement and fielders.
- Recent match state and pressure.

### 10.2 Delivery flow

```mermaid
flowchart TD
    A[Current Match State] --> B[Situation Analyzer]
    B --> C[Batter Behaviour and Intent]
    B --> D[Captain and Bowler Plan]
    C --> E[Shot Selection]
    D --> F[Delivery Selection]
    E --> G[Delivery/Shot Interaction]
    F --> G
    G --> H[Execution and Contact]
    H --> I[Trajectory and Fielding]
    I --> J[Running and Extras]
    J --> K[Structured Delivery Event]
    K --> L[Match State Reducer]
    L --> A
```

### 10.3 Delivery execution and outcome

Represent a delivery with intermediate state such as:

- Intended line and length.
- Actual line and length.
- Delivery type.
- Pace and movement.
- Batter's selected shot.
- Shot suitability.
- Timing/contact quality.
- Ball trajectory and direction.
- Fielding opportunity.
- Running decision.

Outcome categories include:

- Dot ball.
- One, two, three.
- Four or six.
- Wicket.
- Wide, no-ball, bye, leg-bye, overthrow, or other permitted extra event.

Three runs should be supported. Do not force the outcome into only `0, 1, 2, 4, 6, W`.

### 10.4 Extras and rules

Implement extras as proper delivery events, not as simple additions after the scoring roll.

- Wides and no-balls do not count as legal deliveries.
- Byes and leg-byes count as legal deliveries.
- No-balls award the applicable penalty and can include additional runs.
- Free-hit state must continue correctly according to the selected rules.
- Track batter runs, extras, and bowler-conceded runs separately.
- Model run-outs, catches, stumpings, bowled, LBW, hit wicket, and other supported dismissal types with the relevant restrictions.

The rules engine should be separate from the behaviour engine so that an IPL-style rules preset and a casual custom mode can share the same simulator.

### 10.5 Match situation and narrative state

Track derived states such as:

- Aggressive start.
- Early collapse.
- Rebuilding innings.
- Stable partnership.
- Dot-ball pressure.
- Momentum shift.
- Death assault.
- Defending a low total.
- Close chase.

These states should influence intent and tactical selection. They must not force a wicket, boundary, or predetermined match script.

### 10.6 Pitch, venue, and conditions

Each venue should include:

- Pitch pace/bounce.
- Batting friendliness.
- Spin assistance.
- Seam assistance.
- Boundary dimensions or a boundary-size category.
- Historical first-innings and second-innings scoring baselines, where available.
- Dew likelihood and impact.

Use venue-specific and conditions-aware par scores rather than a hardcoded 170. Keep initial venue numbers configurable and calibrate them against data. Dew should influence grip, spin execution, and fielding, and may make the chase different from the first innings.

### 10.7 Bowler allocation

Replace hardcoded XI indexes with player capabilities and bowling eligibility.

The engine must enforce:

- Maximum overs per bowler according to configured rules.
- No consecutive overs where required.
- Only eligible players can bowl.
- Bowling options are derived from profiles, not batting-order slots.
- The system selects a sensible automatic bowler if a captain's timer expires.

### 10.8 Deterministic simulation

Every match should have a seed and an ordered event sequence. Given the same seed, player profiles, match conditions, and tactical decisions, the engine should reproduce the same match. This is essential for debugging and replaying edge cases.

---

## 11. Match state, scorecards, and event model

One authoritative state reducer should process every delivery event. Scorecards, standings, commentary, NRR, graphs, and highlights should be derived from this state or its event history.

### 11.1 Core match state

Track:

- Match ID, room ID, seed, and sequence number.
- Innings number and innings state.
- Batting team and bowling team.
- Runs, wickets, legal balls, target, and extras.
- Striker and non-striker.
- Batter statistics.
- Bowler statistics.
- Partnerships.
- Fall of wickets.
- Current bowler and overs bowled by each bowler.
- Free-hit state.
- Tactical decisions.
- Player match states.
- Venue and conditions.
- Match result and awards.

### 11.2 Internal over representation

Store legal deliveries as an integer count, never as a floating-point over value.

```js
function formatOvers(legalBalls) {
  const overs = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${overs}.${balls}`;
}
```

This prevents partial overs from being incorrectly represented as completed overs. NRR calculations need their own rules-aware implementation; when a team is all out, use the applicable full-overs quota according to the competition rules.

### 11.3 Scorecard data

Batting scorecard:

- Batter.
- Runs.
- Balls.
- Fours.
- Sixes.
- Strike rate.
- Dismissal description.
- Not-out status.

Bowling scorecard:

- Bowler.
- Legal overs/balls.
- Maidens.
- Runs conceded.
- Wickets.
- Economy.
- Wides.
- No-balls.

Additional information:

- Extras breakdown.
- Fall of wickets.
- Partnerships.
- Over-by-over totals.
- Milestones.
- Player of the Match calculation.

A `wickets[]` collection must preserve multiple wicket events in an over; never store only one dismissal description per over.

### 11.4 Suggested delivery event

```js
{
  type: "delivery",
  matchId: "match_001",
  sequence: 42,
  innings: 1,
  overIndex: 16,
  deliveryIndex: 2,

  batterId: "player_123",
  bowlerId: "player_456",

  delivery: {
    type: "wide_yorker",
    intendedLine: "outside_off",
    intendedLength: "yorker",
    actualExecution: "good"
  },

  batting: {
    intent: "aggressive",
    shot: "cover_drive",
    timing: "late",
    contact: "outside_edge"
  },

  runs: {
    batter: 2,
    extras: 0,
    total: 2,
    extrasBreakdown: {}
  },

  isLegal: true,
  wicket: null,

  scoreAfter: {
    runs: 142,
    wickets: 4,
    legalBalls: 98
  },

  commentaryTags: ["edge", "running", "pressure"]
}
```

The event is illustrative. The final schema should be versioned and validated.

---

## 12. Commentary and match-day presentation

### 12.1 Ball-by-ball live scoreboard

Keep a persistent scoreboard with:

- Team score and wickets.
- Overs and legal balls.
- Target and runs required.
- Current run rate and required run rate.
- Current batters and their runs/balls/strike rates.
- Current bowler and figures.
- Partnership runs and balls.
- Last six deliveries.
- Current match phase and key tactical state.

### 12.2 Ball-by-ball events and pacing

Move from over-only updates to structured per-delivery events. The UI should render each ball, with short animations for ordinary deliveries and more prominent moments for boundaries, wickets, milestones, and match-winning events.

The server should not rely on client-side animation timing to determine match state. Simulation can emit events at a controlled pace; clients animate those events independently while keeping sequence numbers.

### 12.3 Scorecard tabs

Build four views:

1. Batting.
2. Bowling.
3. Fall of wickets and partnerships.
4. Extras and over-by-over summary.

### 12.4 Graphs

Use vanilla SVG or Canvas initially; no need to introduce a frontend framework.

- **Worm graph:** cumulative runs by over for both teams.
- **Run-rate graph:** current run rate and required run rate over time.
- **Win-probability graph:** estimate from current match state; update at over breaks and major events.

Win probability can initially use Monte Carlo continuation runs from the current state, using a lightweight number of seeded simulations per update. It must never alter the actual match result.

### 12.5 Commentary engine

Use a hybrid architecture:

**Every delivery — offline contextual commentary**

Compose commentary from structured event information: delivery type, shot, contact, direction, fielding action, runs, wicket, batter identity, bowler identity, and match situation. Maintain a phrase/template cooldown to avoid repetition.

**Major moments — optional AI-assisted commentary**

Use the LLM only for selected moments such as major wickets, milestones, unusual overs, innings summaries, and match reports. Pass verified event facts and validate score/names/statistics before displaying. The LLM must never determine match events or scores.

**Match end — analyst summary**

Generate an innings review, tactical analysis, award explanation, and match report from the final structured statistics.

---

## 13. Tournament engine

### 13.1 League stage

- Generate a double round-robin schedule.
- Assign venues and conditions.
- Track points, wins, losses, ties/no-results, runs scored/conceded, overs faced/bowled, and NRR.
- Calculate NRR with the exact configured competition rules.
- Ensure abandoned or shortened matches follow a defined rules policy.

### 13.2 Ties and Super Over

Replace the 50/50 coin flip with a simulated Super Over using the same player behaviour and delivery engine, but a dedicated rules configuration. If the Super Over is tied, continue according to the selected competition rules.

### 13.3 Playoffs

Support the four-team IPL-style playoff structure:

- Qualifier 1: 1st vs 2nd.
- Eliminator: 3rd vs 4th.
- Qualifier 2: loser of Qualifier 1 vs winner of Eliminator.
- Final: winner of Qualifier 1 vs winner of Qualifier 2.

Make the playoff format configurable if CricPlay later supports different tournament sizes.

### 13.4 Awards and season records

- Champion and runner-up.
- Orange Cap / top run scorer.
- Purple Cap / top wicket taker.
- Most Valuable Player.
- Best Emerging Player.
- Best strike rate / economy, if desired.
- Best partnership.
- Best individual innings and bowling performance.
- Auction bargain and most expensive signing.

---

## 14. Suggested Node.js project structure

Keep the existing Express/Socket.IO application. Refactor simulation responsibilities out of `server.js` rather than replacing the stack.

```text
CricPlay/
├── server.js
├── engine/
│   ├── players/
│   │   ├── playerDatabase.js
│   │   ├── attributes.js
│   │   ├── traits.js
│   │   ├── traitEffects.js
│   │   └── playerMatchState.js
│   ├── chemistry/
│   │   ├── synergyDatabase.js
│   │   ├── partnershipSynergy.js
│   │   ├── bowlingSynergy.js
│   │   └── squadChemistry.js
│   ├── auction/
│   │   ├── auctionManager.js
│   │   ├── biddingEngine.js
│   │   ├── playerValuation.js
│   │   ├── purseManager.js
│   │   ├── squadValidator.js
│   │   └── auctionState.js
│   ├── simulation/
│   │   ├── matchEngine.js
│   │   ├── matchState.js
│   │   ├── situationAnalyzer.js
│   │   ├── battingBehaviour.js
│   │   ├── bowlingBehaviour.js
│   │   ├── shotSelection.js
│   │   ├── deliveryPlanner.js
│   │   ├── executionResolver.js
│   │   ├── fieldingResolver.js
│   │   ├── extrasResolver.js
│   │   └── rulesEngine.js
│   ├── statistics/
│   │   ├── scorecard.js
│   │   ├── partnerships.js
│   │   ├── milestones.js
│   │   ├── nrr.js
│   │   ├── winProbability.js
│   │   └── playerOfMatch.js
│   ├── presentation/
│   │   ├── commentaryComposer.js
│   │   ├── phraseLibrary.js
│   │   └── highlights.js
│   └── tournament/
│       ├── scheduleGenerator.js
│       ├── pointsTable.js
│       ├── playoffManager.js
│       └── awards.js
├── data/
│   ├── players.json
│   ├── traits.json
│   ├── synergies.json
│   ├── venues.json
│   └── simulationBaselines.json
├── scripts/
│   └── processHistoricalData.js
├── public/
│   ├── index.html
│   ├── client.js
│   ├── match.js
│   └── style.css
└── tests/
    ├── playerTraits.test.js
    ├── chemistry.test.js
    ├── auction.test.js
    ├── deliveryEngine.test.js
    ├── scorecard.test.js
    ├── rules.test.js
    └── tournament.test.js
```

### Architecture rules

- `server.js` manages rooms, connections, authentication/authorization of commands, and event broadcasting.
- The auction engine owns bidding and purse validation.
- The match engine owns all cricket simulation decisions.
- The state reducer is the single authority for score and player statistics.
- The presentation layer reads structured events; it never changes match state.
- The frontend renders server events and sends commands; it does not simulate outcomes.
- Keep modules testable without Socket.IO or a browser.

---

## 15. Socket.IO event design

Move away from only emitting `over-update`. Use versioned, structured events.

| Event | Purpose |
|---|---|
| `auction:state` | Current auction, purse, and player pool state |
| `auction:nominate` | Nominate a player |
| `auction:bid` | Submit a bid |
| `auction:sold` | Player sold and team/purse updated |
| `auction:unsold` | Player unsold |
| `auction:complete` | Auction completed |
| `squad:update` | Squad and role coverage changed |
| `match:start` | Initialize match |
| `match:toss` | Broadcast toss and decision request |
| `match:decision-request` | Request tactical choice |
| `match:decision-result` | Broadcast validated decision |
| `match:ball` | Individual delivery event |
| `match:over-end` | Over summary |
| `match:wicket` | Dismissal/highlight event |
| `match:milestone` | Fifty, century, hat-trick, etc. |
| `match:innings-break` | Innings transition |
| `match:scorecard-update` | Scorecard snapshot/delta |
| `match:win-probability` | Updated estimate |
| `match:result` | Final result |
| `match:snapshot` | Full state for reconnecting clients |

Every match event should include a monotonically increasing `sequence` number. On reconnect, a client should receive the latest full snapshot and, where retained, events after its last acknowledged sequence.

All client commands must be validated server-side against room membership, team ownership, current phase, current sequence, and applicable rules.

---

## 16. Testing, calibration, and balance

A probability/statistics-driven simulator can appear plausible in one match while behaving badly over an entire tournament. CricPlay needs repeatable simulation benchmarks.

### 16.1 Deterministic test harness

- Every match receives a seed.
- All random operations use a seeded RNG passed through the engine.
- Store the seed, player IDs, profiles, venue, conditions, and tactical decisions for replay.
- Build tests that can replay a failed match exactly.

### 16.2 Engine correctness tests

Test rules and invariants:

- Legal-ball counting for wides/no-balls/byes/leg-byes.
- Correct over formatting for partial overs.
- No more than the allowed overs per bowler.
- No illegal consecutive overs under the selected rules.
- Correct strike changes after runs and over completion.
- Multiple wickets in one over are preserved.
- Correct bowler-conceded runs vs team extras.
- Correct free-hit state.
- Chase completion mid-over.
- All-out handling.
- Scorecard totals reconcile with team score.
- NRR calculations follow competition rules.
- Auction purse can never become negative.
- One player cannot be sold to multiple teams.
- Minimum squad requirements remain financially achievable.

### 16.3 Simulation benchmarks

Run at least 10,000 seeded matches across a range of teams, venues, and tactical settings once the core engine is stable. Track:

- First-innings score distribution.
- Second-innings score distribution.
- Wickets per innings.
- Extras per innings.
- Boundary frequency.
- Six frequency by batter archetype.
- Powerplay, middle-over, and death-over scoring rates.
- Player strike rates by trait.
- Bowler economy and wicket rates by trait.
- Partnership length and score distributions.
- Chase success by target and wickets remaining.
- Tie/Super Over frequency.

Do not tune only for average score. Compare distributions and percentiles too.

### 16.4 Player identity tests

Set up controlled experiments using the same delivery contexts:

- Hard Hitter vs Anchor facing the same delivery.
- Gayle-style Hard Hitter vs an accurate Yorker Specialist.
- Finisher in overs 16–20 vs the same player in the Powerplay.
- Spin Destroyer vs attacking leg spinner.
- Control Spinner + Attacking Spinner vs two attacking spinners.
- Hard Hitter + Hard Hitter vs Anchor + Hard Hitter partnerships.

The goal is to confirm that players and combinations behave differently while remaining vulnerable to counters.

### 16.5 Balance rules

- No trait should be strictly superior in every situation.
- Strong players should still have weaknesses.
- A counter should reduce an advantage, not guarantee failure.
- Synergies must not stack without limits.
- Auctions should create several viable team-building approaches.
- A high-rated team should not automatically win every match.

---

## 17. Implementation roadmap

Build in dependency order. The auction and simulator both depend on stable player definitions, so the player database and trait system must come first.

### Phase 1 — Player data foundation

**Goal:** Establish a reliable player model.

Deliverables:
- Batting, bowling, and fielding attributes.
- Player roles and handedness/bowling style.
- Primary and secondary traits.
- Trait descriptions and effect definitions.
- Curated player profiles for a first group of iconic IPL players.
- Separation of permanent player definition and match state.

Acceptance criteria:
- Player cards can display every relevant attribute and trait.
- Two players with similar overall ratings can have clearly different profiles.
- Player data can be loaded without changing the simulation code.

### Phase 2 — Trait-driven player behaviour

**Goal:** Make players behave differently before adding the auction.

Deliverables:
- Batter intent engine.
- Shot-selection catalogue and suitability evaluation.
- Bowler delivery-plan selection.
- Bowler execution model.
- Player-state variables: form, confidence, fatigue, settledness.
- Trait counters and matchup effects.

Acceptance criteria:
- Hard Hitter and Anchor choose measurably different actions in the same context.
- A Hard Hitter remains vulnerable to well-executed defensive bowling.
- Finisher advantages are strongest in the relevant innings phase.
- Different bowling traits result in different delivery plans.

### Phase 3 — Chemistry and partnership model

**Goal:** Make combinations matter.

Deliverables:
- Batting pair synergies.
- Bowling-unit synergies.
- Squad-level chemistry and redundancy.
- Conditional activation and diminishing returns.

Acceptance criteria:
- Hard Hitter + Anchor behaves differently from Hard Hitter + Hard Hitter.
- A control/attacking spin combination behaves differently from two attacking spinners.
- Chemistry does not directly add guaranteed runs or wickets.

### Phase 4 — Core delivery and scoring correctness

**Goal:** Make the underlying match credible and rule-correct.

Deliverables:
- Stateful delivery resolver.
- Delivery event schema and reducer.
- Extras/free hits.
- Three-run outcomes.
- Full dismissal types supported by chosen rules.
- Accurate batting and bowling figures.
- Fall of wickets and partnerships.
- Legal-ball/over handling and NRR fixes.
- Dynamic venue and pitch baselines.

Acceptance criteria:
- All scorecard totals reconcile from the event history.
- Invalid bowling allocations cannot occur.
- Multiple wickets in an over are correctly recorded.
- Partial overs and all-out innings are calculated correctly.

### Phase 5 — Auction MVP

**Goal:** Let multiplayer teams build squads with limited purses.

Deliverables:
- Configurable purse and squad rules.
- Player nomination.
- Live ascending bidding.
- Server-side purse validation.
- Bid timer and anti-sniping extension.
- Sold/unsold handling and second round.
- Auction event log.
- Player scouting cards.
- Team purse and squad dashboards.

Acceptance criteria:
- No team can overspend or acquire an invalid roster.
- Auction state remains consistent across all clients.
- Reconnecting clients receive the correct current auction state.

### Phase 6 — Squad analysis and match tactics

**Goal:** Make the auction outcome strategically meaningful.

Deliverables:
- Squad fit and role demand indicators.
- Team composition analysis.
- Playing XI and Impact Sub selection.
- Toss decision.
- Captain-controlled bowler selection.
- Batting intent and bowling strategy.
- Automatic defaults after decision timers expire.

Acceptance criteria:
- Teams can understand their squad strengths and weaknesses.
- Tactical decisions change behaviour without bypassing player identity.
- Expired or stale commands are rejected safely.

### Phase 7 — Match-day experience

**Goal:** Make the simulator feel like a live cricket broadcast.

Deliverables:
- Ball-by-ball Socket.IO events.
- Persistent live scoreboard.
- Batting/bowling scorecards.
- Fall-of-wickets and partnership views.
- Last-six-deliveries strip.
- Event-aware offline commentary.
- Milestone and wicket animations.
- Worm and run-rate graphs.

Acceptance criteria:
- Every client sees the same event order and score.
- Commentary reflects structured events and does not contradict the score.
- Reconnection restores the current match state.

### Phase 8 — Tournament completion and stretch features

**Goal:** Complete the IPL-style tournament experience.

Deliverables:
- Dynamic win probability.
- Super Over.
- Playoffs.
- Tournament records and awards.
- Optional AI commentary for major moments and summaries.
- Advanced field settings.
- DRS/DLS only after core rules and match simulation are stable.

Acceptance criteria:
- League standings and NRR are reproducible and rules-correct.
- Tied matches use the configured tie-break process.
- Playoff bracket advances correctly.
- Tournament awards derive from recorded statistics.

---

## 18. Recommended immediate development backlog

The next concrete tasks should be:

1. Define the canonical `Player` JSON schema.
2. Define the first batting and bowling trait catalog in JSON.
3. Curate a small but diverse player pool (not just the highest-rated stars).
4. Implement a player-card preview in the frontend.
5. Implement `traitEffects.js` as a set of behaviour/decision modifiers, not outcome multipliers.
6. Implement a simple batting intent selector and shot selector.
7. Implement a bowler plan selector and delivery execution resolver.
8. Create a deterministic test harness with seeded matches.
9. Test player identity using controlled batter/bowler matchups.
10. Add partnership synergy only after individual player behaviour is working.
11. Add the auction once player data, roles, traits, and squad validation are stable.

Do not start with AI commentary, complex animations, DRS, DLS, or advanced field coordinates. They do not solve the foundational player-identity and match-realism problems.

---

## 19. Final product principles to preserve

CricPlay should consistently deliver the following experience:

- **A player card tells a story.** Before bidding, users can understand how a player plays, where they are strong, and what weaknesses they bring.
- **An auction creates trade-offs.** Users cannot buy everyone. They must choose between star power, role coverage, depth, and chemistry.
- **A team is a combination, not a list.** Good player pairings and bowling combinations create situational advantages.
- **A match reflects player identity.** The Hard Hitter attacks hittable deliveries; the Anchor builds; the Finisher accelerates late; the Yorker Specialist tries to execute yorkers; the Control Spinner builds pressure.
- **Good opponents can counter stars.** No player is invincible, and no trait guarantees a result.
- **Match events drive presentation.** Scorecards, commentary, highlights, graphs, and awards all derive from the same authoritative event history.
- **The simulation is reproducible.** Seeds and event logs make bugs debuggable and balancing measurable.

> **CricPlay's central design rule:** Attributes determine what a player can do. Traits determine what the player tends to attempt. Chemistry determines how players complement one another. Execution determines how well those actions are performed. The match engine resolves what happens next.

That is the foundation on which the auction, multiplayer strategy, and live T20 experience should be built.
