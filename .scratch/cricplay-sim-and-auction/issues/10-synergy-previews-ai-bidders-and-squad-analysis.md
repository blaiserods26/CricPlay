# 10: Personalized Synergy Previews, AI Franchise Bidders & Post-Auction Squad Analysis

**What to build:** Enrich the live auction and pre-tournament transition with private client-side Synergy Preview badges on every auction lot, team-fit valuation powering optional AI Franchise auto-bidders for small friend lobbies, and a post-auction Squad Strength/Weakness Analyzer with Playing XI, wicketkeeper, and overseas compliance validation.

**Blocked by:** 04: Player Traits, Synergies & 10,000-Match Calibration Harness, 09: Live Multiplayer Auction Engine & Bidding Room UI

**Status:** resolved

- [x] While a player is on the auction block, each human manager sees private Synergy Preview badges showing which combos that player unlocks with their own current roster (without revealing opponents' private hints).
- [x] Host can enable optional AI Franchise auto-bidders to fill empty seats in 6- or 8-team leagues; AI bidders evaluate lots using team-fit valuation (base value, role scarcity, squad fit, synergy bonus, redundancy penalty, and purse pressure) and obey all server purse/overseas guardrails.
- [x] After the auction closes, each team sees a Squad Strength & Weakness Analyzer covering phase batting/bowling coverage, pace/spin balance, wicketkeeper availability, active synergies, and budget warnings.
- [x] Playing XI selection validates 11 players, max 4 Overseas in the XI, wicketkeeper coverage, and sufficient bowling options before locking squads for Match 1.
- [x] Automated tests verify AI bidder legality across full simulated auctions and squad/XI validation rules.
