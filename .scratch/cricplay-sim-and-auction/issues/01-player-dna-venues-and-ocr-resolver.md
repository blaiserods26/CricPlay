# 01: Seeded Player DNA, Venue Profiles & OCR Fallback Resolver

**What to build:** Replace slot- and hash-based player ratings with a curated IPL player pool (4 batting stats, 4 bowling stats, 1 fielding stat, role, handedness, bowling style, wicketkeeper flag, overseas flag, auction set, base price, and traits), venue profiles (par score, pitch type, boundary factor, and dew chance), a seeded deterministic PRNG, and a player resolver that fuzzy-matches OCR-uploaded names to curated profiles while generating deterministic archetype fallbacks for unknown names.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Curated player pool covers at least 120 IPL players across all auction sets with balanced 0–99 stats, roles, handedness, bowling styles, wicketkeeper flags, overseas flags, and primary/secondary traits (no single overall rating drives behavior).
- [x] Static player DNA is strictly separated from mutable per-match player state.
- [x] Venue profiles cover all IPL grounds with distinct par scores, pitch types, boundary factors, and second-innings dew probabilities.
- [x] Seeded PRNG produces identical sequences for the same seed and distinct sequences for different seeds.
- [x] Player resolver fuzzy-matches minor OCR typos (e.g., missing/swapped letters) to curated players and deterministically generates valid archetype fallback profiles for unrecognized custom names.
- [x] Automated unit tests verify deterministic PRNG behavior, curated player schema validity, OCR fuzzy matching, and fallback generation.
