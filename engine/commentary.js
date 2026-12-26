/**
 * Two-Tier Commentary Engine:
 * Tier 1: Causal Offline Narrator with 20-phrase LRU cooldown cache (100% of balls).
 * Tier 2: Optional Async Gemini Broadcast Desk (Innings Break & Post-Match only, non-blocking).
 */

const ZONE_LABELS = {
  fine_leg: 'fine leg',
  square_leg: 'deep square leg',
  midwicket: 'deep midwicket',
  long_on: 'long-on',
  long_off: 'long-off',
  extra_cover: 'extra cover',
  point: 'backward point',
  third_man: 'third man',
};

const SHOT_LABELS = {
  defensive_block: 'defensive push',
  drive: 'crisp drive',
  pull_hook: 'pull shot',
  cut: 'square cut',
  sweep: 'sweep',
  lofted_slog: 'mighty heave',
  flick: 'wristy flick',
  scoop_360: 'inventive scoop',
};

const LENGTH_LABELS = {
  yorker: 'toe-crushing yorker',
  wide_yorker: 'wide yorker outside off',
  good_length: 'hard length delivery',
  bouncer: 'sharp bouncer',
  slower_ball: 'deceptive slower ball',
  stock_spin: 'flighted stock ball',
  variation: 'tricky variation',
  full_toss: 'low full toss',
  slot_full: 'juicy slot ball',
  short_hittable: 'short drag-down',
};

const PHRASE_POOLS = {
  six: [
    { id: 'six_1', fn: c => `MASSIVE SIX! ${c.batter} launches the ${c.length} with a ${c.shot} high over ${c.zone}!` },
    { id: 'six_2', fn: c => `Into the stands! ${c.batter} connects cleanly off ${c.bowler} and sends it soaring over ${c.zone}.` },
    { id: 'six_3', fn: c => `Clean strike! ${c.bowler} offers a ${c.length} and ${c.batter} dispatches it for six over ${c.zone}.` },
    { id: 'six_4', fn: c => `Out of the park! A monstrous ${c.shot} by ${c.batter} clears ${c.zone} with ease.` },
    { id: 'six_5', fn: c => `Crowd catch! ${c.batter} punishes ${c.bowler}'s ${c.length} straight into the tiers at ${c.zone}.` },
    { id: 'six_6', fn: c => `Six more! ${c.batter} picks the ${c.length} early and deposits it deep beyond ${c.zone}.` },
  ],
  four: [
    { id: 'four_1', fn: c => `FOUR! ${c.batter} threads the ${c.shot} past the ring through ${c.zone}.` },
    { id: 'four_2', fn: c => `Races away! ${c.batter} latches onto ${c.bowler}'s ${c.length} and hammers it to ${c.zone}.` },
    { id: 'four_3', fn: c => `Classy boundary! Placed to perfection by ${c.batter} into the ${c.zone} rope.` },
    { id: 'four_4', fn: c => `Four runs! No chance for the fielder as ${c.batter}'s ${c.shot} rockets through ${c.zone}.` },
    { id: 'four_5', fn: c => `Punished! ${c.bowler} misses the mark with a ${c.length} and ${c.batter} cashes in through ${c.zone}.` },
    { id: 'four_6', fn: c => `Pierces the gap! ${c.batter} times the ${c.shot} sweetly to the ${c.zone} fence.` },
  ],
  wicket: [
    { id: 'wkt_1', fn: c => `OUT! ${c.bowler} strikes with a ${c.length}! ${c.batter} departs (${c.dismissal}).` },
    { id: 'wkt_2', fn: c => `BIG BREAKTHROUGH! ${c.batter} walks back (${c.dismissal}) after attempting a ${c.shot}.` },
    { id: 'wkt_3', fn: c => `GONE! ${c.bowler}'s ${c.length} does the trick — ${c.batter} ${c.dismissal}!` },
    { id: 'wkt_4', fn: c => `TIMBER / TAKEN! Huge moment as ${c.batter} falls (${c.dismissal}) off ${c.bowler}.` },
    { id: 'wkt_5', fn: c => `WICKET! The ${c.shot} goes wrong against ${c.bowler}'s ${c.length} — ${c.batter} ${c.dismissal}.` },
    { id: 'wkt_6', fn: c => `Got 'em! ${c.bowler} celebrates as ${c.batter} is dismissed (${c.dismissal}).` },
  ],
  extra: [
    { id: 'ext_1', fn: c => `${c.extraLabel} from ${c.bowler} — ${c.totalRuns} extra run(s) added to the total.` },
    { id: 'ext_2', fn: c => `Strays off target! ${c.extraLabel} called against ${c.bowler} (+${c.totalRuns}).` },
    { id: 'ext_3', fn: c => `Bonus runs for the batting side: ${c.extraLabel} off ${c.bowler}.` },
    { id: 'ext_4', fn: c => `Not ideal from ${c.bowler} — ${c.extraLabel} gifts ${c.totalRuns} run(s).` },
  ],
  dot: [
    { id: 'dot_1', fn: c => `Dot ball! ${c.bowler} nails the ${c.length} and keeps ${c.batter} quiet.` },
    { id: 'dot_2', fn: c => `Tight stuff from ${c.bowler}. ${c.batter} can only play a ${c.shot} straight to the fielder at ${c.zone}.` },
    { id: 'dot_3', fn: c => `No run! Pressure builds as ${c.batter} fails to pierce the ring at ${c.zone}.` },
    { id: 'dot_4', fn: c => `Superb ${c.length} by ${c.bowler} — ${c.batter} is beaten on the stroke.` },
    { id: 'dot_5', fn: c => `Cleanly fielded at ${c.zone}; ${c.bowler} concedes nothing off that ${c.length}.` },
    { id: 'dot_6', fn: c => `Dot! ${c.batter} respects ${c.bowler}'s ${c.length}.` },
  ],
  runs: [
    { id: 'run_1', fn: c => `${c.totalRuns} run(s) — ${c.batter} works the ${c.length} with a ${c.shot} into ${c.zone}.` },
    { id: 'run_2', fn: c => `Good running! ${c.batter} nudges ${c.bowler} into ${c.zone} for ${c.totalRuns}.` },
    { id: 'run_3', fn: c => `Strike rotated nicely: ${c.batter} picks up ${c.totalRuns} toward ${c.zone}.` },
    { id: 'run_4', fn: c => `${c.batter} plays a controlled ${c.shot} off the ${c.length} for ${c.totalRuns}.` },
    { id: 'run_5', fn: c => `Smart cricket — ${c.totalRuns} tucked away into the gap at ${c.zone}.` },
    { id: 'run_6', fn: c => `${c.bowler} bowls a ${c.length}, ${c.batter} guides it to ${c.zone} for ${c.totalRuns}.` },
  ],
};

function createCommentaryEngine({ cooldownSize = 20 } = {}) {
  const recentIds = [];

  function pickTemplate(pool, seedIndex = 0) {
    const available = pool.filter(item => !recentIds.includes(item.id));
    const candidates = available.length > 0 ? available : pool;
    const chosen = candidates[Math.abs(seedIndex) % candidates.length];
    recentIds.push(chosen.id);
    if (recentIds.length > cooldownSize) recentIds.shift();
    return chosen;
  }

  function narrateDelivery(event) {
    const ctx = {
      batter: event.batterName || 'Batter',
      bowler: event.bowlerName || 'Bowler',
      length: LENGTH_LABELS[event.delivery?.actualLength] || 'delivery',
      shot: SHOT_LABELS[event.batting?.shot] || 'stroke',
      zone: ZONE_LABELS[event.batting?.zone] || 'the outfield',
      dismissal: event.wicket?.dismissalText || 'out',
      totalRuns: event.runs?.total || 0,
      extraLabel: event.extraType === 'WD' ? 'Wide'
        : event.extraType === 'NB' ? 'No-ball (Free Hit next!)'
        : event.extraType === 'B' ? 'Byes'
        : event.extraType === 'LB' ? 'Leg-byes' : 'Extra',
    };

    let pool = PHRASE_POOLS.runs;
    if (event.wicket) pool = PHRASE_POOLS.wicket;
    else if (event.extraType) pool = PHRASE_POOLS.extra;
    else if (event.runs.batter === 6) pool = PHRASE_POOLS.six;
    else if (event.runs.batter === 4) pool = PHRASE_POOLS.four;
    else if (event.runs.total === 0) pool = PHRASE_POOLS.dot;

    const chosen = pickTemplate(pool, event.sequence || 0);
    let line = chosen.fn(ctx);

    if (event.wasFreeHit && !event.wicket && event.runs.batter >= 4) {
      line = `FREE HIT CASHED IN! ${line}`;
    } else if (event.delivery?.setupBonus && event.wicket) {
      line += ' Classic bowling setup!';
    }

    return { phraseId: chosen.id, text: line };
  }

  function detectMilestones(state, event) {
    const milestones = [];
    const inn = state.innings[event.innings];
    if (!inn) return milestones;

    const batter = inn.batters[event.batterId];
    if (batter && event.runs.batter > 0) {
      const prevRuns = batter.runs - event.runs.batter;
      if (prevRuns < 50 && batter.runs >= 50) {
        milestones.push({ type: 'FIFTY', player: batter.name, label: `FIFTY for ${batter.name}! (${batter.runs} off ${batter.balls})` });
      }
      if (prevRuns < 100 && batter.runs >= 100) {
        milestones.push({ type: 'CENTURY', player: batter.name, label: `CENTURY for ${batter.name}! (${batter.runs} off ${batter.balls})` });
      }
    }

    if (event.wicket && event.wicket.bowlerId) {
      const bowler = inn.bowlers[event.wicket.bowlerId];
      if (bowler && bowler.wickets === 5) {
        milestones.push({ type: 'FIVE_FOR', player: bowler.name, label: `5-WICKET HAUL for ${bowler.name}!` });
      }
      // Hat-trick check: last 3 legal/wicket deliveries by this bowler in state.events
      const bowlerEvents = state.events
        .filter(e => e.innings === event.innings && e.bowlerId === event.wicket.bowlerId && e.isLegal)
        .slice(-3);
      if (bowlerEvents.length === 3 && bowlerEvents.every(e => e.wicket && e.wicket.bowlerId === event.wicket.bowlerId)) {
        milestones.push({ type: 'HAT_TRICK', player: bowler.name, label: `HAT-TRICK for ${bowler.name}!` });
      }
    }

    return milestones;
  }

  return {
    narrateDelivery,
    detectMilestones,
    getRecentPhraseIds: () => [...recentIds],
  };
}

function buildOfflinePunditSummary(stage, snapshot) {
  const sc1 = snapshot.scorecard1;
  const sc2 = snapshot.scorecard2;
  if (stage === 'innings_break' && sc1) {
    const topBat = [...sc1.batting].sort((a, b) => b.runs - a.runs)[0];
    const topBowl = [...sc1.bowling].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0];
    const parDiff = sc1.runs - (snapshot.venue?.parScore || 175);
    const tone = parDiff >= 15 ? 'above par' : parDiff <= -15 ? 'below par' : 'right around par';
    return `${sc1.battingTeam} posted ${sc1.runs}/${sc1.wickets} (${sc1.overs} ov) at ${snapshot.venue?.shortName || 'the venue'} — ${tone}. ` +
      (topBat ? `${topBat.name} led with ${topBat.runs}(${topBat.balls}). ` : '') +
      (topBowl ? `${topBowl.name} returned ${topBowl.wickets}/${topBowl.runsConceded}.` : '');
  }
  if (sc1 && sc2) {
    const potm = snapshot.playerOfTheMatch;
    return `${snapshot.resultText}. ${sc1.battingTeam} ${sc1.runs}/${sc1.wickets} vs ${sc2.battingTeam} ${sc2.runs}/${sc2.wickets} (${sc2.overs} ov). ` +
      (potm ? `Player of the Match: ${potm.name} (${potm.summary}).` : '');
  }
  return 'Match analysis ready.';
}

/**
 * Tier 2: Optional Async Gemini Broadcast Desk.
 * Never blocks the match loop; falls back silently to offline summary when unconfigured or on error.
 */
async function generateBroadcastDeskSummary({ stage, snapshot, apiKey = '', aiProvider = null }) {
  const fallback = buildOfflinePunditSummary(stage, snapshot);

  const factsPrompt = `You are a sharp T20 cricket TV pundit. Write 2 concise, punchy sentences for the ${stage} desk using ONLY these verified facts (do not invent any numbers or players):\n${fallback}`;

  try {
    if (typeof aiProvider === 'function') {
      const text = await aiProvider(factsPrompt, { stage, snapshot });
      if (text && typeof text === 'string' && text.trim()) {
        return { source: 'ai', text: text.trim() };
      }
      return { source: 'offline', text: fallback };
    }

    if (!apiKey) {
      return { source: 'offline', text: fallback };
    }

    const { GoogleGenAI } = require('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: factsPrompt,
    });
    const text = response?.text?.trim();
    if (text) return { source: 'ai', text };
  } catch (_) {
    // Silent fallback per spec
  }

  return { source: 'offline', text: fallback };
}

module.exports = {
  createCommentaryEngine,
  buildOfflinePunditSummary,
  generateBroadcastDeskSummary,
};
