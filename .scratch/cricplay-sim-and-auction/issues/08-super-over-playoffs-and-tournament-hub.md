# 08: Super Over Tie-Breaker, 4-Match IPL Playoffs & Tournament Hub

**What to build:** Replace the coin-flip tie-breaker with a real simulated 1-over, 2-wicket Super Over (with a 10-second captain pick for 3 batters and 1 bowler plus AI fallback), automatically advance the top four league teams into a 4-match IPL Playoff bracket (Qualifier 1, Eliminator, Qualifier 2, Final), and add a Tournament Hub UI showing Orange Cap, Purple Cap, MVP Leaderboard, and the Playoff Bracket.

**Blocked by:** 02: Authoritative Ball-by-Ball Reducer, Rules Engine & Exact NRR, 05: Ball-by-Ball Streaming, Adaptive Pacing, Reconnect Sync & Offline Causal Commentary

**Status:** resolved

- [x] Tied matches trigger a simulated 1-over, 2-wicket Super Over through the same causal ball engine, with a 10-second captain selection for 3 batters and 1 bowler (AI fallback on timeout) and repeat Super Over handling if tied again.
- [x] After the league stage finishes, the top 4 teams by points and exact NRR automatically enter Qualifier 1 (1v2), Eliminator (3v4), Qualifier 2 (loser Q1 vs winner Eliminator), and the Final (winner Q1 vs winner Q2).
- [x] Tournament Hub displays live Orange Cap (top run scorers), Purple Cap (top wicket takers), MVP Leaderboard, and interactive Playoff Bracket status derived from match reducers.
- [x] Automated tournament tests verify Super Over resolution, tie-break standings with exact NRR, playoff seeding and advancement, and season award calculations.
