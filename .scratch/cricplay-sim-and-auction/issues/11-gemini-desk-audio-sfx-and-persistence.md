# 11: Optional Async Gemini Broadcast Desk, Web Audio SFX & Room Persistence

**What to build:** Add the optional non-blocking Gemini Broadcast Desk for Innings Break and Post-Match pundit summaries (grounded strictly in verified match reducer facts with silent offline fallback), lightweight Web Audio SFX for key broadcast moments, and optional JSON room-state persistence so active lobbies survive server restarts.

**Blocked by:** 05: Ball-by-Ball Streaming, Adaptive Pacing, Reconnect Sync & Offline Causal Commentary, 06: Broadcast Match UI, 4-Tab Scorecard & Inline SVG Visuals

**Status:** resolved

- [x] When a Gemini API key is configured, the server fires non-blocking async pundit summary requests at Innings Break and Post-Match only (2–3 calls per match), passing verified reducer statistics and tactical facts, and displays them as broadcast desk cards.
- [x] When no API key is present, or if the AI provider errors or times out, the match continues with zero delay and silently falls back to the offline narrator—verified via stubbed AI provider tests.
- [x] Lightweight Web Audio SFX (with a mute toggle in the header) plays subtle audio cues for boundaries, wickets, and milestones without requiring external audio assets.
- [x] Optional JSON snapshot persistence saves room state at phase boundaries and restores active lobbies cleanly on server restart.
