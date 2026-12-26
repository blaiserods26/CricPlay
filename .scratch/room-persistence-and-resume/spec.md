# CricPlay — Room Store, Session Persistence & Save/Resume Spec

Status: resolved

## Problem Statement

CricPlay currently cannot save and resume tournaments, matches, or auctions when players leave or the server restarts. Although a write-only summary snapshot is saved to disk, nothing loads it back on startup. Active match state (scores, overs, scorecards, duel memory, tactics, RNG progression) and active auction state (purses, rosters, lot queue, unsold pool) exist only in volatile memory. Player ownership and host privileges are tied to ephemeral WebSocket connection IDs, so refreshing a browser tab or returning later drops a player's team ownership and captaincy controls. If all human players disconnect mid-innings, the simulation loop keeps running unattended instead of pausing so they can pick up where they left off.

## Solution

Introduce a deep **RoomStore** module behind a single **persistence seam** (backed by an atomic JSON file adapter in production and an in-memory adapter in tests) that makes every CricPlay room resumable across browser refreshes, full-lobby disconnects, and server restarts:

1. **Stable Player Identity:** Assign each browser client a persistent player token (stored in browser storage) so rejoining a room rebinds their new socket connection back to their original player record, host status, team ownership, Playing XI, and captaincy controls.
2. **Full Serializable Snapshots:** Persist complete room state—including custom room rules, team rosters, schedule, points table, completed match histories/scorecards, active mid-innings match state (including deterministic RNG state/step, duel memory, and tactics), and active auction state—at every over completion, auction lot close, and phase transition.
3. **Startup Hydration & Safe Resume:** Automatically load all persisted rooms when the server starts. Any room that was mid-match or mid-auction hydrates cleanly in a **paused** state so nothing advances while nobody is present.
4. **Auto-Pause on Empty Room:** When the last connected human player leaves an active match or live auction, automatically pause the innings or auction clock and persist the snapshot so players can return hours or days later using the same Room ID and resume seamlessly.
5. **Rejoin & Saved Room UX:** Show a one-click "Resume Last Room" shortcut on the landing screen (remembering the user's last Room ID) and restore the exact screen (Team Select, Auction, Squad Build, Toss, Live Match, Innings Break, Match Result, or Tournament Complete) when rejoining.

## User Stories

1. As a player who accidentally refreshes my browser during a live match, I want to automatically rejoin my room with my original team and captaincy controls intact, so that I never lose control of my franchise.
2. As a host who disconnects and reconnects, I want my host privileges (speed controls, next match, start game) restored automatically via my stable player token, so that the tournament does not get stuck without a host.
3. As a group of friends playing a long tournament, I want our room to automatically pause if all human players leave mid-innings, so that overs are not simulated while nobody is watching.
4. As a group of friends returning later the same evening or next day, I want to enter our original Room ID (or click Resume Last Room) and continue from the exact ball, over, scorecard, and tournament standings where we stopped, so that we can finish multi-match seasons across multiple sessions.
5. As a player rejoining a paused match, I want to see the full restored live scoreboard, batter/bowler stats, active synergies, Worm/Manhattan progress, 4-tab scorecard, and recent ball-by-ball commentary immediately, so that I have full context before hitting Resume.
6. As a manager in a live multiplayer auction who disconnects or whose server restarts mid-auction, I want the auction to hydrate in a paused state with every team's exact remaining purse, drafted roster, current lot, and remaining player sets preserved, so that no bid or player sale is ever lost.
7. As a player rejoining during Team Selection or Squad Build, I want my claimed team, saved Playing XI, batting order, and Impact Subs restored automatically, so that I do not have to rebuild my lineup.
8. As a tournament participant, I want all completed match scorecards, Orange Cap, Purple Cap, MVP leaderboards, points table, and IPL Playoff bracket progress to survive server restarts, so that season history is permanently preserved.
9. As a host who customized room rules (overs per innings, auction purse, overseas limits, Impact Sub toggle), I want those exact room rules persisted and restored across reconnects and restarts, so that resumed matches honor the same rules.
10. As a player returning to the landing page, I want a clear "Resume Room" banner showing my last active Room ID and team name, so that I can jump back in with a single click.
11. As a server operator, I want room snapshots written atomically (temp file then rename) so that an unexpected crash or power loss mid-save never corrupts the saved rooms file.
12. As a server operator, I want finished or long-abandoned rooms to be cleanly prunable without breaking active saved rooms, so that saved storage stays tidy over time.

## Implementation Decisions

### Deep Module & Seam Placement
- Introduce one deep **RoomStore** module that owns room lifecycle, stable player-token identity mapping, serialization/hydration, dirty-state persistence, and empty-room auto-pause detection.
- Place one **persistence seam** at RoomStore's storage dependency with two concrete **adapters**:
  - An **atomic JSON file adapter** for production (writes to a temporary file and atomically replaces the snapshot file on disk, ignoring missing or corrupted files safely on first boot).
  - An **in-memory map adapter** for deterministic automated tests (zero disk I/O).
- The HTTP/Socket.IO transport module delegates room lookup, player-token binding, disconnect handling, and persistence calls to RoomStore rather than mutating a raw dictionary inline.

### Stable Player Identity & Reconnection Protocol
- Every client generates and stores a persistent `playerToken` in browser storage and includes it on room creation and join/rejoin commands.
- RoomStore stores player records keyed by `playerToken` (and AI records keyed by stable AI IDs), maintaining a transient mapping from active `socketId` to `playerToken` and tracking each human player's `connected` boolean.
- Team ownership (`teamOwners`) and host identity (`hostToken`) reference `playerToken` rather than `socketId`, guaranteeing ownership survives any number of disconnects or server restarts.
- When a returning `playerToken` rejoins a room, RoomStore rebinds their new `socketId`, marks them `connected`, and returns a full phase-appropriate hydration payload so the client jumps straight to the exact active screen (Lobby, Team Select, Auction, Squad Build, Toss, Live Match, Innings Break, Match Result, or Tournament Complete).

### Full Serializable State & Deterministic RNG Continuation
- Persist complete room state at safe checkpoints: phase transitions, end of every over, auction lot open/close, match completion, and room auto-pause.
- Store only JSON-serializable data inside persisted rooms—no live `setTimeout`/`setInterval` handles, Promise resolvers, or `Set` instances (convert sets such as `soldPlayerIds` to arrays on save and back to `Set` on hydrate).
- For deterministic mid-match resume, persist the seeded PRNG's internal numeric state alongside `matchState` so resuming after a restart continues the exact same deterministic delivery sequence.
- On startup hydration, any room whose phase is `match-day` (mid-innings) or `auction` automatically boots in `isPaused = true` with `pausedBy = 'Server Restart'` so nothing advances until a connected player explicitly clicks Resume.

### Auto-Pause on All Humans Disconnected
- On every socket disconnect, RoomStore marks that player's token as `connected = false` (never deleting their team ownership during an active game).
- If zero human players remain connected while an innings or auction clock is active, RoomStore flips `isPaused = true`, clears any running auction interval, and immediately flushes a snapshot to the persistence adapter.
- When any human player reconnects and clicks Resume, the match loop (re-entered cleanly if the server restarted mid-innings) or auction clock continues from the exact saved ball or lot.

## Testing Decisions

### What Makes a Good Test
- Tests verify **external behavior and invariants** solely through RoomStore's public interface—never inspecting private internal helpers or touching the real filesystem in unit tests.
- All persistence tests run against the **in-memory persistence adapter** at the single persistence seam, plus one focused smoke test for the atomic JSON file adapter using a temporary directory.

### Coverage Through the Persistence Seam
1. **Identity Rebinding:** Creating a room, disconnecting, and rejoining with the same `playerToken` under a new `socketId` preserves host status, claimed team, Playing XI, and captaincy authorization.
2. **Full Save & Hydrate Across Simulated Restart:** Constructing a second `RoomStore` instance over the same storage adapter restores custom room rules, points table, completed match histories/scorecards, mid-innings match state (score, legal balls, batters/bowlers, duel memory, tactics, RNG state), and mid-auction state (purses, rosters, `soldPlayerIds`, remaining sets).
3. **Auto-Pause Invariant:** Disconnecting the last connected human player mid-match automatically pauses the room and persists the snapshot; disconnecting one of two players does not prematurely pause.
4. **Startup Safety:** Hydrating a mid-match or mid-auction room always starts paused so unattended simulation cannot occur on boot.
5. **Atomic File Adapter Integrity:** Saving and reloading via the JSON file adapter round-trips cleanly and handles missing files gracefully.

### Prior Art
- Follows the project's existing `node:test` + `node:assert/strict` unit test conventions used across the engine test suites.

## Out of Scope

- Replacing JSON file persistence with an external database (Postgres, Redis, MongoDB).
- User accounts, passwords, OAuth login, or cross-device cloud sync (identity is scoped to browser-stored `playerToken` + Room ID).
- Mid-ball (sub-delivery) crash recovery—over-boundary and pause-boundary checkpoints are sufficient.
- Multi-server horizontal scaling or distributed pub/sub room locking.

## Further Notes

- This spec implements **Candidate #1 (Deepen the Room Store & Session Persistence module)** from the architecture review.
- Completing this module lays the clean persistence foundation for Candidate #2 (`MatchSession`) if we choose to deepen match orchestration next.
