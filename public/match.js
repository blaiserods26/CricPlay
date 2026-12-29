/* CricPlay Client - Squad Build, Broadcast Match Day, Zero-Stall Tactics & SVG Visuals */

// ─── Traits & Players Catalog (for rich viewport-clamped hover tooltips & Squad Builder) ───
let traitsCatalog = { battingTraits: {}, bowlingTraits: {}, synergies: {} };
let playerDnaByName = new Map();
fetch('/api/traits').then(r => r.json()).then(d => { traitsCatalog = d; }).catch(() => {});
fetch('/api/players').then(r => r.json()).then(list => {
  for (const p of list) playerDnaByName.set(p.name.toLowerCase(), p);
}).catch(() => {});

function getPlayerDna(name) {
  return playerDnaByName.get(String(name || '').toLowerCase()) || {
    id: String(name || '').toLowerCase().replace(/\s+/g, '_'),
    name,
    role: 'BAT',
    hand: 'RHB',
    bowlStyle: 'NONE',
    isWK: false,
    overseas: false,
    stats: { bat: { pwr: 75, con: 75, plc: 75, clt: 75 }, bowl: { wkt: 40, ecn: 45, dth: 40, var: 40 }, fld: 75 },
    traits: [],
  };
}

function renderTraitPill(code, categoryHint = 'bat') {
  const info = traitsCatalog.battingTraits?.[code]
    || traitsCatalog.bowlingTraits?.[code]
    || traitsCatalog.synergies?.[code];
  const name = info?.name || String(code).replace(/_/g, ' ');
  const isBowl = Boolean(traitsCatalog.bowlingTraits?.[code]) || categoryHint === 'bowl';
  const isSyn = Boolean(traitsCatalog.synergies?.[code]) || categoryHint === 'synergy';
  const cls = isSyn ? 'synergy' : isBowl ? 'bowl' : '';
  return `<span class="trait-pill ${cls}" data-trait-code="${code}">${name}</span>`;
}

// Viewport-clamped floating tooltip (never overflows header, edges, or scroll containers)
document.addEventListener('mouseover', (e) => {
  const pill = e.target.closest?.('.trait-pill[data-trait-code]');
  const tip = $('#floatingTooltip');
  if (!pill || !tip) return;
  const code = pill.dataset.traitCode;
  const info = traitsCatalog.battingTraits?.[code]
    || traitsCatalog.bowlingTraits?.[code]
    || traitsCatalog.synergies?.[code];
  const name = info?.name || String(code).replace(/_/g, ' ');
  const up = info?.upside || info?.effect || 'Active trait bonus';
  const down = info?.counter || info?.trigger || 'Situational counter';

  tip.innerHTML = `<div class="tt-title">${name}</div><div class="tt-up">▲ ${up}</div><div class="tt-down">▼ ${down}</div>`;
  tip.style.display = 'block';

  const rect = pill.getBoundingClientRect();
  const tipW = tip.offsetWidth || 245;
  const tipH = tip.offsetHeight || 92;
  const pad = 12;
  let left = rect.left + (rect.width / 2) - (tipW / 2);
  left = Math.max(pad, Math.min(window.innerWidth - tipW - pad, left));
  let top = rect.top - tipH - 8;
  if (top < pad) top = rect.bottom + 8;
  if (top + tipH > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - tipH - pad);

  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
});
document.addEventListener('mouseout', (e) => {
  const pill = e.target.closest?.('.trait-pill[data-trait-code]');
  const tip = $('#floatingTooltip');
  if (pill && tip && !pill.contains(e.relatedTarget)) {
    tip.style.display = 'none';
  }
});

function renderStatBars(statsObj, color) {
  if (!statsObj) return '';
  return Object.entries(statsObj).map(([k, v]) => `
    <div class="stat-bar-row">
      <span class="stat-code">${k.toUpperCase()}</span>
      <div class="stat-track"><div class="stat-fill" style="width:${v}%;background:${color};"></div></div>
      <strong class="stat-num">${v}</strong>
    </div>`).join('');
}

// ─── Web Audio SFX (Lightweight, zero external assets) ───
let sfxEnabled = true;
let audioCtx = null;
function playSfx(type) {
  if (!sfxEnabled) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    const now = audioCtx.currentTime;
    if (type === 'six') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.18);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now); osc.stop(now + 0.26);
    } else if (type === 'four') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.12);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now); osc.stop(now + 0.17);
    } else if (type === 'wicket') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.28);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.start(now); osc.stop(now + 0.33);
    }
  } catch (_) {}
}

if ($('#btnToggleSfx')) {
  $('#btnToggleSfx').onclick = () => {
    sfxEnabled = !sfxEnabled;
    $('#btnToggleSfx').textContent = sfxEnabled ? '🔊 SFX' : '🔇 Muted';
  };
}

// ─── Squad Build (Variant A: Tactical Dugout War Room + Reorderable Batting Order + IPL OS Rules) ───
let sbRoleFilter = 'ALL';
let sbXiList = [];      // ordered array of squad player objects
let sbImpList = [];     // up to 3 squad player objects
let sbDragIdx = null;

function isBowlerDna(dna) {
  return (dna.bowlStyle && dna.bowlStyle !== 'NONE') || dna.role === 'BOWL' || dna.role === 'AR';
}

function computeXiSynergies(list) {
  const cnt = (t) => list.filter(p => (p.dna.traits || []).includes(t)).length;
  const syns = [];
  if (cnt('SHEET_ANCHOR') >= 1 && (cnt('DESTROYER') + cnt('DEATH_FINISHER')) >= 1) syns.push('FIRE_AND_ICE');
  if ((cnt('DESTROYER') + cnt('POWERPLAY_ENFORCER')) >= 2) syns.push('BLITZKRIEG');
  if ((cnt('NEW_BALL_SWING') + cnt('EXPRESS_PACE')) >= 2) syns.push('TWIN_THREAT');
  if (cnt('CHOKE_ARTIST') >= 2) syns.push('SPIN_CHOKEHOLD');
  if (cnt('DEATH_SPECIALIST') >= 1 && cnt('PARTNERSHIP_BREAKER') >= 1) syns.push('DEATH_LOCK');
  if ((cnt('DESTROYER') + cnt('POWERPLAY_ENFORCER')) >= 4 && cnt('SHEET_ANCHOR') === 0) syns.push('COLLAPSE_PENALTY');
  return syns;
}

function renderMiniScoutBars(dna) {
  const showBowl = dna.role === 'BOWL';
  const src = showBowl
    ? [['WKT', dna.stats.bowl.wkt, '#ce93d8'], ['ECN', dna.stats.bowl.ecn, '#ce93d8'], ['DTH', dna.stats.bowl.dth, '#ce93d8'], ['VAR', dna.stats.bowl.var, '#ce93d8']]
    : dna.role === 'AR'
      ? [['PWR', dna.stats.bat.pwr, '#ffb74d'], ['CON', dna.stats.bat.con, '#ffb74d'], ['WKT', dna.stats.bowl.wkt, '#ce93d8'], ['ECN', dna.stats.bowl.ecn, '#ce93d8']]
      : [['PWR', dna.stats.bat.pwr, '#ffb74d'], ['CON', dna.stats.bat.con, '#ffb74d'], ['PLC', dna.stats.bat.plc, '#4fc3f7'], ['CLT', dna.stats.bat.clt, '#66bb6a']];
  return `<div class="sb-mini-bars">${src.map(([k, v, c]) => `
    <div class="sb-mbar">
      <div class="sb-mbar-top"><span>${k}</span><strong>${v}</strong></div>
      <div class="stat-track"><div class="stat-fill" style="width:${v}%;background:${c};"></div></div>
    </div>`).join('')}</div>`;
}

$$('[data-sb-role]').forEach(btn => {
  btn.onclick = () => {
    $$('[data-sb-role]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    sbRoleFilter = btn.dataset.sbRole;
    renderSquadBuild();
  };
});

socket.on('phase-squad-build', async ({ teamName, squad, analysis }) => {
  myTeam = teamName;
  if (playerDnaByName.size === 0) {
    try {
      const list = await fetch('/api/players').then(r => r.json());
      for (const p of list) playerDnaByName.set(p.name.toLowerCase(), p);
    } catch (_) {}
  }
  mySquad = squad.map((name, i) => ({ id: 'p' + i, name, dna: getPlayerDna(name), status: 'available' }));
  sbXiList = [];
  sbImpList = [];
  myXI = [];
  myImpact = [];
  showScreen('SquadBuild');
  if ($('#btnSubmitSquad')) $('#btnSubmitSquad').style.display = 'inline-flex';
  if ($('#waitingOthers')) $('#waitingOthers').style.display = 'none';
  if (analysis && $('#squadAnalysisBox')) {
    const strengths = (analysis.strengths || []).map(s => `<span class="an-good">✓ ${s}</span>`).join('');
    const weaknesses = (analysis.weaknesses || []).map(w => `<span class="an-warn">⚠ ${w}</span>`).join('');
    $('#squadAnalysisBox').style.display = 'flex';
    $('#squadAnalysisBox').innerHTML = `<strong>Squad Analysis:</strong> ${strengths} ${weaknesses}`;
  }
  renderSquadBuild();
});

function renderSquadBuild() {
  const search = ($('#sbSearch')?.value || '').toLowerCase();
  const osInXI = sbXiList.filter(p => p.dna.overseas).length;
  const wkInXI = sbXiList.filter(p => p.dna.isWK).length;
  const bowlInXI = sbXiList.filter(p => isBowlerDna(p.dna)).length;
  const syns = computeXiSynergies(sbXiList);

  const maxOsXI = roomConfig?.maxOverseasXI ?? 4;
  if ($('#sbXICount')) $('#sbXICount').textContent = sbXiList.length;
  if ($('#sbImpCount')) $('#sbImpCount').textContent = sbImpList.length;
  if ($('#sbImpOsHint')) {
    $('#sbImpOsHint').textContent = roomConfig?.impactSubEnabled === false
      ? 'Impact Sub disabled for this room'
      : osInXI >= maxOsXI
        ? `${maxOsXI} OS in XI → Only Indian Impact Subs allowed`
        : 'Overseas Impact Sub eligible';
  }

  // Live IPL Compliance Bar
  if ($('#sbComplianceBar')) {
    $('#sbComplianceBar').innerHTML = `
      <span class="cpill ok">${roomConfig?.maxOvers || 20} Overs</span>
      <span class="cpill ${sbXiList.length === 11 ? 'ok' : 'warn'}">XI: ${sbXiList.length}/11</span>
      <span class="cpill ${sbImpList.length === 3 ? 'ok' : 'warn'}">Impact: ${sbImpList.length}/3</span>
      <span class="cpill ${osInXI <= maxOsXI ? 'ok' : 'bad'}">✈️ Overseas in XI: ${osInXI}/${maxOsXI}</span>
      <span class="cpill ${wkInXI >= 1 ? 'ok' : 'warn'}">🧤 WK: ${wkInXI}</span>
      <span class="cpill ${bowlInXI >= 5 ? 'ok' : 'warn'}">⚾ Bowlers: ${bowlInXI}/5+</span>
      ${syns.map(s => renderTraitPill(s, 'synergy')).join('')}`;
  }

  // Left: Scouting Pool Cards
  const pool = $('#sbPool');
  if (pool) {
    pool.innerHTML = '';
    const filtered = mySquad.filter(p => {
      if (sbRoleFilter !== 'ALL' && p.dna.role !== sbRoleFilter) return false;
      if (search) {
        const hay = `${p.name} ${p.dna.role} ${p.dna.bowlStyle} ${(p.dna.traits || []).join(' ')}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    filtered.forEach(p => {
      const inXi = sbXiList.some(x => x.id === p.id);
      const inImp = sbImpList.some(x => x.id === p.id);
      const card = document.createElement('div');
      card.className = `sb-scout-card${inXi ? ' in-xi' : ''}${inImp ? ' in-imp' : ''}`;
      const traitsHtml = (p.dna.traits || []).map(t => renderTraitPill(t, p.dna.role === 'BOWL' ? 'bowl' : 'bat')).join('');
      const osImpBlocked = !inXi && !inImp && p.dna.overseas && osInXI >= maxOsXI;

      card.innerHTML = `
        <div class="sb-card-top">
          <strong>${p.name}${p.dna.overseas ? ' ✈️' : ''}</strong>
          <span class="role-tag ${p.dna.role}">${p.dna.role}</span>
        </div>
        <div class="dim" style="margin:2px 0 5px;">${p.dna.hand} • ${p.dna.bowlStyle}</div>
        <div class="pill-wrap">${traitsHtml}</div>
        ${renderMiniScoutBars(p.dna)}
        <div class="sb-card-actions">
          ${(!inXi && !inImp)
            ? `<button class="btn btn-primary btn-small add-xi-btn" style="flex:1">+ XI</button>
               <button class="btn btn-secondary btn-small add-imp-btn" ${osImpBlocked ? 'disabled title="IPL Rule: 4 Overseas in XI blocks Overseas Impact Sub"' : ''}>+ Impact</button>`
            : `<button class="btn btn-secondary btn-small rm-btn" style="flex:1">Remove (${inXi ? 'XI' : 'IMP'})</button>`}
        </div>`;

      if (!inXi && !inImp) {
        card.querySelector('.add-xi-btn').onclick = () => {
          if (sbXiList.length >= 11) return toast('Playing XI is full (11/11)', 'error');
          if (p.dna.overseas && osInXI >= maxOsXI) return toast(`Room Rule: Max ${maxOsXI} Overseas players in Playing XI`, 'error');
          sbXiList.push(p);
          p.status = 'xi';
          renderSquadBuild();
        };
        card.querySelector('.add-imp-btn').onclick = () => {
          if (sbImpList.length >= 3) return toast('Impact Subs full (3/3)', 'error');
          if (p.dna.overseas && osInXI >= maxOsXI) return toast(`Room Rule: Cannot use Overseas Impact Sub with ${maxOsXI} Overseas in XI`, 'error');
          sbImpList.push(p);
          p.status = 'impact';
          renderSquadBuild();
        };
      } else {
        card.querySelector('.rm-btn').onclick = () => {
          sbXiList = sbXiList.filter(x => x.id !== p.id);
          sbImpList = sbImpList.filter(x => x.id !== p.id);
          p.status = 'available';
          renderSquadBuild();
        };
      }
      pool.appendChild(card);
    });
  }

  // Right: Reorderable Batting Order (#1..#11) with Drag & Drop + ↑/↓
  const xiSlots = $('#sbXISlots');
  if (xiSlots) {
    xiSlots.innerHTML = '';
    const phaseTitle = (i) => i === 0 ? 'Powerplay Openers (#1–2)' : i === 2 ? 'Middle Order (#3–5)' : i === 5 ? 'Finishers & All-Rounders (#6–7)' : i === 7 ? 'Bowling Attack (#8–11)' : null;
    for (let i = 0; i < 11; i++) {
      const sep = phaseTitle(i);
      if (sep) {
        const sepEl = document.createElement('div');
        sepEl.className = 'sb-phase-sep';
        sepEl.textContent = sep;
        xiSlots.appendChild(sepEl);
      }
      const pl = sbXiList[i];
      const row = document.createElement('div');
      if (pl) {
        row.className = 'sb-xi-row';
        row.draggable = true;
        row.ondragstart = () => { sbDragIdx = i; row.classList.add('dragging'); };
        row.ondragend = () => { row.classList.remove('dragging'); };
        row.ondragover = (e) => { e.preventDefault(); row.classList.add('drag-over'); };
        row.ondragleave = () => { row.classList.remove('drag-over'); };
        row.ondrop = (e) => {
          e.preventDefault();
          row.classList.remove('drag-over');
          if (sbDragIdx === null || sbDragIdx === i) return;
          const [moved] = sbXiList.splice(sbDragIdx, 1);
          sbXiList.splice(i, 0, moved);
          sbDragIdx = null;
          renderSquadBuild();
        };
        const traitsHtml = (pl.dna.traits || []).map(t => renderTraitPill(t, pl.dna.role === 'BOWL' ? 'bowl' : 'bat')).join('');
        row.innerHTML = `
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            <span class="slot-number">${i + 1}</span>
            <div style="min-width:0;">
              <div style="font-size:0.86rem;font-weight:700;">${pl.name}${pl.dna.overseas ? ' ✈️' : ''} <span class="role-tag ${pl.dna.role}">${pl.dna.role}</span></div>
              <div class="pill-wrap" style="margin:2px 0 0;">${traitsHtml}</div>
            </div>
          </div>
          <div style="display:flex;gap:4px;flex-shrink:0;">
            <button class="tactic-btn move-up" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button class="tactic-btn move-dn" ${i === sbXiList.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="tactic-btn rm-xi" style="color:#ff8a80;">×</button>
          </div>`;
        row.querySelector('.move-up').onclick = () => { [sbXiList[i], sbXiList[i - 1]] = [sbXiList[i - 1], sbXiList[i]]; renderSquadBuild(); };
        row.querySelector('.move-dn').onclick = () => { [sbXiList[i], sbXiList[i + 1]] = [sbXiList[i + 1], sbXiList[i]]; renderSquadBuild(); };
        row.querySelector('.rm-xi').onclick = () => { sbXiList.splice(i, 1); pl.status = 'available'; renderSquadBuild(); };
      } else {
        row.className = 'lineup-slot empty';
        row.innerHTML = `<span class="slot-number">${i + 1}</span><span class="slot-empty-text">Empty Batting Slot</span>`;
      }
      xiSlots.appendChild(row);
    }
  }

  // Impact Subs (1..3)
  const impSlots = $('#sbImpSlots');
  if (impSlots) {
    impSlots.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const pl = sbImpList[i];
      const row = document.createElement('div');
      if (pl) {
        const blockedBy4Os = pl.dna.overseas && osInXI >= 4;
        row.className = 'sb-xi-row';
        row.style.borderColor = blockedBy4Os ? '#ef5350' : 'rgba(186,104,200,0.45)';
        row.innerHTML = `
          <div><strong style="color:#ce93d8;">IMP ${i + 1}:</strong> ${pl.name}${pl.dna.overseas ? ' ✈️' : ''} <span class="role-tag ${pl.dna.role}">${pl.dna.role}</span> ${blockedBy4Os ? '<span style="color:#ef5350;font-size:0.74rem;">(Blocked: 4 OS in XI)</span>' : ''}</div>
          <button class="tactic-btn rm-imp" style="color:#ff8a80;">×</button>`;
        row.querySelector('.rm-imp').onclick = () => { sbImpList.splice(i, 1); pl.status = 'available'; renderSquadBuild(); };
      } else {
        row.className = 'lineup-slot empty';
        row.innerHTML = `<span class="slot-number">${i + 1}</span><span class="slot-empty-text">Empty Impact Slot</span>`;
      }
      impSlots.appendChild(row);
    }
  }
}

$('#sbSearch').oninput = renderSquadBuild;
$('#btnAutofillSquad').onclick = () => {
  if (!mySquad || !mySquad.length) return;
  sbXiList = [];
  sbImpList = [];
  mySquad.forEach(p => { p.status = 'available'; });

  const maxOsXI = roomConfig?.maxOverseasXI ?? 4;
  // IPL-legal autofill: max overseas in Playing XI per room config
  let osCount = 0;
  for (const p of mySquad) {
    if (sbXiList.length >= 11) break;
    if (p.dna.overseas && osCount >= maxOsXI) continue;
    sbXiList.push(p);
    p.status = 'xi';
    if (p.dna.overseas) osCount++;
  }
  for (const p of mySquad) {
    if (sbImpList.length >= 3) break;
    if (p.status !== 'available') continue;
    if (osCount >= maxOsXI && p.dna.overseas) continue;
    sbImpList.push(p);
    p.status = 'impact';
  }
  renderSquadBuild();
};

$('#btnSubmitSquad').onclick = () => {
  if (sbXiList.length !== 11) return toast('Select exactly 11 players for XI', 'error');
  const maxOsXI = roomConfig?.maxOverseasXI ?? 4;
  const osInXI = sbXiList.filter(p => p.dna.overseas).length;
  if (osInXI > maxOsXI) return toast(`Room Rule: Max ${maxOsXI} Overseas players allowed in Playing XI`, 'error');

  const xi = sbXiList.map(p => p.name);
  const impact = sbImpList.map(p => ({ name: p.name, role: 'batting' }));
  myXI = xi;
  myImpact = impact;
  socket.emit('submit-squad', { xi, impact });
  $('#btnSubmitSquad').style.display = 'none';
  $('#waitingOthers').style.display = 'block';
};

// ─── Match Day State & Visual Buffers ───
let currentSchedule = [], currentPointsTable = [], currentPlayoffs = [], currentLeaderboards = null;
let currentBattingTeam = '', currentBowlingTeam = '';
let wormSeries = { 1: [], 2: [] };
let manhattanSeries = { 1: [], 2: [] };
let wagonShots = [];
let pitchPoints = [];

// Sidebar Tournament Hub Tabs
$$('.hub-tab').forEach(btn => {
  btn.onclick = () => {
    $$('.hub-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const target = btn.dataset.hub;
    ['Points', 'Schedule', 'Playoffs', 'Caps'].forEach(k => {
      const el = $(`#hub${k}`);
      if (el) el.style.display = k.toLowerCase() === target ? 'block' : 'none';
    });
  };
});

// 4-Tab Scorecard Switcher
$$('.sc-tab').forEach(btn => {
  btn.onclick = () => {
    $$('.sc-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const target = btn.dataset.sc;
    ['Comm', 'Bat', 'Bowl', 'Fow'].forEach(k => {
      const el = $(`#sc${k}`);
      if (el) el.style.display = k.toLowerCase() === target ? 'block' : 'none';
    });
  };
});

// Host Speed Controls & Play/Pause
$$('.speed-btn').forEach(btn => {
  btn.onclick = () => {
    socket.emit('speed:set', { speedMode: btn.dataset.speed });
  };
});
socket.on('speed:updated', ({ speedMode }) => {
  $$('.speed-btn').forEach(b => b.classList.toggle('active', b.dataset.speed === speedMode));
});

if ($('#btnPauseMatch')) {
  $('#btnPauseMatch').onclick = () => socket.emit('match:toggle-pause');
}
socket.on('match:pause-state', ({ isPaused, pausedBy }) => {
  const btn = $('#btnPauseMatch');
  const badge = $('#pausedBadge');
  if (btn) {
    btn.textContent = isPaused ? '▶ Resume' : '⏸ Pause';
    btn.classList.toggle('btn-primary', isPaused);
    btn.classList.toggle('btn-secondary', !isPaused);
  }
  if (badge) {
    badge.style.display = isPaused ? 'inline-block' : 'none';
    badge.textContent = isPaused ? `⏸ Paused by ${pausedBy || 'Player'}` : '';
  }
});

// Zero-Stall Captaincy Controls
let activeFieldPreset = 'RING';
$$('[data-bat-intent]').forEach(btn => {
  btn.onclick = () => {
    $$('[data-bat-intent]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    socket.emit('tactic:update', { battingIntent: btn.dataset.batIntent });
  };
});
$$('[data-bowl-intent]').forEach(btn => {
  btn.onclick = () => {
    $$('[data-bowl-intent]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    socket.emit('tactic:update', { bowlingIntent: btn.dataset.bowlIntent });
  };
});
$$('[data-field]').forEach(btn => {
  btn.onclick = () => {
    $$('[data-field]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeFieldPreset = btn.dataset.field;
    if ($('#activeFieldLabel')) $('#activeFieldLabel').textContent = `Field: ${activeFieldPreset.replace(/_/g, ' ')}`;
    renderWagonWheel();
    socket.emit('tactic:update', { fieldPreset: activeFieldPreset });
  };
});
socket.on('tactic:updated', (tactics) => {
  if (tactics?.fieldPreset) {
    activeFieldPreset = tactics.fieldPreset;
    if ($('#activeFieldLabel')) $('#activeFieldLabel').textContent = `Field: ${activeFieldPreset.replace(/_/g, ' ')}`;
    renderWagonWheel();
  }
});
if ($('#selNextBowler')) {
  $('#selNextBowler').onchange = () => {
    const bowlerId = $('#selNextBowler').value;
    if (bowlerId) socket.emit('bowler:queue', { bowlerId, bowlingPlan: $('#selBowlPlan')?.value || 'AUTO' });
  };
}
if ($('#selBowlPlan')) {
  $('#selBowlPlan').onchange = () => {
    socket.emit('tactic:update', { bowlingPlan: $('#selBowlPlan').value });
  };
}

// Spectator Emoji Reactions
$$('.react-btn').forEach(btn => {
  btn.onclick = () => socket.emit('spectator:react', { emoji: btn.dataset.emoji });
});
socket.on('spectator:reaction', ({ name, emoji }) => {
  if ($('#reactionFeed')) $('#reactionFeed').textContent = `${name} ${emoji}`;
});

// ─── Schedule & Toss ───
socket.on('schedule-ready', ({ schedule, pointsTable }) => {
  currentSchedule = schedule; currentPointsTable = pointsTable;
  showScreen('Match'); renderSidebar();
});

socket.on('playoffs:started', ({ playoffBracket, pointsTable, leaderboards }) => {
  currentPlayoffs = playoffBracket; currentPointsTable = pointsTable; currentLeaderboards = leaderboards;
  renderSidebar();
  toast('🏆 IPL Playoffs have begun!', 'success');
});

socket.on('match-toss', ({ match, toss, venue, battingFirst, bowlingFirst, pointsTable, awaitingDecision }) => {
  currentPointsTable = pointsTable; renderSidebar(match.num);
  hideAllPhases(); $('#phaseToss').style.display = 'block';
  $('#matchHeader').textContent = `${match.label || 'Match ' + match.num}: ${match.teamA} vs ${match.teamB}`;
  $('#matchVenue').textContent = `🏟️ ${match.ground}`;
  if (venue && $('#tossVenueReport')) {
    $('#tossVenueReport').innerHTML = `Pitch: <strong>${venue.pitchType.toUpperCase()}</strong> • Par: <strong>${venue.parScore}</strong> • Dew Chance: <strong>${Math.round(venue.dewChance * 100)}%</strong>`;
  }

  if (awaitingDecision) {
    $('#tossResult').textContent = `${toss.winner} won the toss! Waiting for decision (10s)...`;
    $('#lineupEdit').style.display = 'none';
    $('#waitingToss').style.display = 'none';
    $('#tossDecisionBtns').style.display = toss.winner === myTeam ? 'flex' : 'none';
    return;
  }

  $('#tossDecisionBtns').style.display = 'none';
  $('#tossResult').textContent = `${toss.winner} won the toss and elected to ${toss.decision}`;
  const isMyMatch = (match.teamA === myTeam || match.teamB === myTeam);
  if (isMyMatch) {
    $('#lineupEdit').style.display = 'block';
    $('#waitingToss').style.display = 'none';
    renderTossLineup();
  } else {
    $('#lineupEdit').style.display = 'none';
    $('#waitingToss').style.display = 'none';
    socket.emit('confirm-lineup');
  }
});

if ($('#btnTossBat')) $('#btnTossBat').onclick = () => socket.emit('toss:decide', { decision: 'bat' });
if ($('#btnTossBowl')) $('#btnTossBowl').onclick = () => socket.emit('toss:decide', { decision: 'bowl' });

function swapTossLineup(slotIdx, newPlayerName) {
  const oldPlayerName = myXI[slotIdx];
  if (oldPlayerName === newPlayerName) return;
  const existingIdx = myXI.indexOf(newPlayerName);
  if (existingIdx >= 0) {
    myXI[slotIdx] = newPlayerName;
    myXI[existingIdx] = oldPlayerName;
  } else {
    myXI[slotIdx] = newPlayerName;
    const oldP = mySquad.find(p => p.name === oldPlayerName);
    const newP = mySquad.find(p => p.name === newPlayerName);
    if (oldP && newP) { const s = newP.status; newP.status = 'xi'; oldP.status = s; }
  }
  renderTossLineup();
}

function renderTossLineup() {
  const c = $('#tossXISlots'); c.innerHTML = '';
  myXI.forEach((name, i) => {
    const d = document.createElement('div');
    d.className = 'lineup-slot filled';
    d.style.cssText = 'display:flex;align-items:center;gap:10px;margin-bottom:8px;';
    const opts = mySquad.map(p => `<option value="${p.name}" ${p.name === name ? 'selected' : ''}>${p.name} (${p.status.toUpperCase()})</option>`).join('');
    d.innerHTML = `<span class="slot-number">${i + 1}</span><select class="toss-player-select" style="flex:1;padding:6px 10px;border-radius:6px;background:var(--bg2);color:var(--text1);border:1px solid var(--border);">${opts}</select>`;
    d.querySelector('select').onchange = e => swapTossLineup(i, e.target.value);
    c.appendChild(d);
  });
}

$('#btnConfirmLineup').onclick = () => {
  const impact = mySquad.filter(p => p.status === 'impact').map(p => ({ name: p.name, role: 'batting' }));
  socket.emit('update-lineup', { xi: myXI, impact });
  socket.emit('confirm-lineup');
  $('#lineupEdit').style.display = 'none';
  $('#waitingToss').style.display = 'block';
};

// ─── Live Ball-by-Ball Broadcast ───
function updateBowlerDropdown(eligible) {
  const sel = $('#selNextBowler');
  if (!sel || !eligible) return;
  sel.innerHTML = `<option value="">Auto Next Bowler</option>` +
    eligible.map(b => `<option value="${b.id}">Queue: ${b.name}</option>`).join('');
}

socket.on('innings-start', ({ inningsNum, battingTeam, bowlingTeam, target, venue, eligibleBowlers }) => {
  currentBattingTeam = battingTeam;
  currentBowlingTeam = bowlingTeam;
  if (inningsNum === 1) { wormSeries = { 1: [], 2: [] }; manhattanSeries = { 1: [], 2: [] }; }
  wagonShots = []; pitchPoints = [];

  hideAllPhases(); $('#phaseLive').style.display = 'block';
  $('#commentaryFeed').innerHTML = '';
  $('#milestoneBanner').style.display = 'none';
  $('#inningsLabel').textContent = `${inningsNum === 1 ? '1st' : '2nd'} Innings — ${battingTeam} batting`;
  $('#scoreTeamA').innerHTML = `<div class="st-name">${battingTeam}</div><div class="st-score" id="liveScore">0/0</div><div class="st-overs" id="liveOvers">0.0 ov</div>`;
  $('#scoreTeamB').innerHTML = `<div class="st-name">${bowlingTeam}</div><div class="st-score">${target ? 'Target: ' + target : 'Bowling'}</div><div class="st-overs">${venue?.shortName || ''}</div>`;
  $('#winProbContainer').style.display = 'block';
  if ($('#hostSpeedBar')) $('#hostSpeedBar').style.display = isHost ? 'flex' : 'none';
  if ($('#btnPauseMatch')) {
    $('#btnPauseMatch').textContent = '⏸ Pause';
    $('#btnPauseMatch').classList.remove('btn-primary');
    $('#btnPauseMatch').classList.add('btn-secondary');
  }
  if ($('#pausedBadge')) $('#pausedBadge').style.display = 'none';

  const isBatting = myTeam === battingTeam;
  const isBowling = myTeam === bowlingTeam;
  if ($('#tacticsBar')) {
    $('#tacticsBar').style.display = (isBatting || isBowling) ? 'flex' : 'none';
    $('#battingTacticGroup').style.display = isBatting ? 'flex' : 'none';
    $('#bowlingTacticGroup').style.display = isBowling ? 'flex' : 'none';
  }
  updateBowlerDropdown(eligibleBowlers);
  renderWagonWheel(); renderPitchMap(); renderWormGraph();
});

socket.on('match:ball', (data) => {
  const {
    event, pill, commentary, milestones, winProbability, activeSynergies,
    thisOverPills, striker, nonStriker, bowler,
    strikerDna, nonStrikerDna, bowlerDna, bowlerComposure, nextBallOdds, tactics, scorecard
  } = data;

  $('#liveScore').textContent = `${event.scoreAfter.runs}/${event.scoreAfter.wickets}`;
  $('#liveOvers').textContent = `${event.scoreAfter.overs} ov`;

  if (tactics?.fieldPreset && tactics.fieldPreset !== activeFieldPreset) {
    activeFieldPreset = tactics.fieldPreset;
    if ($('#activeFieldLabel')) $('#activeFieldLabel').textContent = `Field: ${activeFieldPreset.replace(/_/g, ' ')}`;
  }

  if (winProbability) {
    $('#winProbBattingBar').style.width = `${winProbability.batting}%`;
    $('#winProbBowlingBar').style.width = `${winProbability.bowling}%`;
    $('#winProbBattingText').textContent = `${currentBattingTeam} ${winProbability.batting}%`;
    $('#winProbBowlingText').textContent = `${winProbability.bowling}% ${currentBowlingTeam}`;
  }

  // Variant A Left Column: Striker & Non-Striker Cards with Stats + Hoverable Traits
  if (striker && $('#strikerCard')) {
    const traitsHtml = (strikerDna?.traits || []).map(t => renderTraitPill(t, 'bat')).join('');
    $('#strikerCard').innerHTML = `
      <div class="dna-header">
        <strong>${striker.name}* <span class="dim">(${strikerDna?.hand || 'RHB'})</span></strong>
        <span class="dna-score gold">${striker.runs}(${striker.balls})</span>
      </div>
      <div class="pill-wrap">${traitsHtml}</div>
      ${renderStatBars(strikerDna?.stats?.bat, '#ffb74d')}`;
  }
  if (nonStriker && $('#nonStrikerCard')) {
    const traitsHtml = (nonStrikerDna?.traits || []).map(t => renderTraitPill(t, 'bat')).join('');
    $('#nonStrikerCard').innerHTML = `
      <div class="dna-header">
        <strong>${nonStriker.name} <span class="dim">(${nonStrikerDna?.hand || 'RHB'})</span></strong>
        <span class="dna-score">${nonStriker.runs}(${nonStriker.balls})</span>
      </div>
      <div class="pill-wrap">${traitsHtml}</div>
      ${renderStatBars(nonStrikerDna?.stats?.bat, '#4fc3f7')}`;
  }

  // Variant A Right Column: Current Bowler Card
  if (bowler && $('#bowlerCard')) {
    const ovStr = `${Math.floor(bowler.legalBalls / 6)}.${bowler.legalBalls % 6}`;
    const traitsHtml = (bowlerDna?.traits || []).map(t => renderTraitPill(t, 'bowl')).join('');
    $('#bowlerCard').innerHTML = `
      <div class="dna-header">
        <strong>${bowler.name}</strong>
        <span class="dna-score purple">${ovStr}-${bowler.maidens}-${bowler.runsConceded}-${bowler.wickets}</span>
      </div>
      <div class="dim" style="margin-bottom:6px;">${bowlerDna?.bowlStyle || ''} • Composure ${bowlerComposure ?? 65}/100</div>
      <div class="pill-wrap">${traitsHtml}</div>
      ${renderStatBars(bowlerDna?.stats?.bowl, '#ba68c8')}`;
  }

  // This Over & Active Synergies (hoverable)
  $('#stripThisOver').innerHTML = (thisOverPills || []).map(p => {
    const cls = p === '4' ? 'four' : p === '6' ? 'six' : p === 'W' ? 'wicket' : p === '0' ? 'dot' : '';
    return `<span class="ball mini ${cls}">${p}</span>`;
  }).join('');
  $('#stripSynergies').innerHTML = (activeSynergies || []).length
    ? activeSynergies.map(s => renderTraitPill(s.id, 'synergy')).join('')
    : `<span class="dim">No active synergy right now</span>`;

  // Next-Ball Outcome Chances Bar + Trait Impact Attribution
  if (nextBallOdds && $('#liveOddsBar')) {
    $('#liveOddsBar').innerHTML = `
      <div style="width:${nextBallOdds.dot}%;background:#394968;">0: ${nextBallOdds.dot}%</div>
      <div style="width:${nextBallOdds.rotate}%;background:#2e7d32;">1-3: ${nextBallOdds.rotate}%</div>
      <div style="width:${nextBallOdds.four}%;background:#0288d1;">4: ${nextBallOdds.four}%</div>
      <div style="width:${nextBallOdds.six}%;background:#ef6c00;">6: ${nextBallOdds.six}%</div>
      <div style="width:${nextBallOdds.wkt}%;background:#c62828;">W: ${nextBallOdds.wkt}%</div>`;
    if ($('#liveOddsImpacts')) {
      $('#liveOddsImpacts').innerHTML = (nextBallOdds.impacts || []).map(i =>
        `<span class="odds-chip ${i.good ? 'good' : 'bad'}"><strong>${i.label}:</strong> ${i.delta}</span>`
      ).join('');
    }
  }

  // Audio SFX
  if (event.wicket) playSfx('wicket');
  else if (event.runs.batter === 6) playSfx('six');
  else if (event.runs.batter === 4) playSfx('four');

  // Milestones
  if (milestones && milestones.length > 0) {
    $('#milestoneBanner').style.display = 'block';
    $('#milestoneBanner').textContent = `🌟 ${milestones.map(m => m.label).join(' • ')}`;
  }

  // Commentary feed (ball-by-ball)
  const feed = $('#commentaryFeed');
  const row = document.createElement('div');
  row.className = `ball-comm-row${event.wicket ? ' is-wicket' : event.runs.batter >= 4 ? ' is-boundary' : ''}`;
  const pillCls = pill === '4' ? 'four' : pill === '6' ? 'six' : pill === 'W' ? 'wicket' : pill === '0' ? 'dot' : '';
  row.innerHTML = `<span class="comm-over">${event.scoreAfter.overs}</span><span class="ball mini ${pillCls}">${pill}</span><span class="comm-text">${commentary}</span>`;
  feed.prepend(row);
  if (feed.children.length > 60) feed.lastChild.remove();

  // Update inline SVG visuals
  if (event.batting?.zone && (event.runs.batter > 0 || event.wicket)) {
    wagonShots.push({ zone: event.batting.zone, runs: event.runs.batter, wicket: Boolean(event.wicket) });
    if (wagonShots.length > 35) wagonShots.shift();
    renderWagonWheel();
  }
  if (event.delivery?.actualLength) {
    if ($('#activePitchLabel')) $('#activePitchLabel').textContent = event.delivery.actualLength.replace(/_/g, ' ');
    pitchPoints.push({ length: event.delivery.actualLength, line: event.delivery.intendedLine, wicket: Boolean(event.wicket), runs: event.runs.batter });
    if (pitchPoints.length > 24) pitchPoints.shift();
    renderPitchMap();
  }
  if (scorecard) renderScorecardTabs(scorecard);
});

socket.on('match:over-end', ({ inningsNum, overNum, runsThisOver, totalRuns, wicketsThisOver, eligibleBowlers }) => {
  wormSeries[inningsNum].push({ over: overNum, runs: totalRuns, wickets: wicketsThisOver });
  manhattanSeries[inningsNum].push({ over: overNum, runs: runsThisOver });
  renderWormGraph();
  updateBowlerDropdown(eligibleBowlers);
});

// ─── 3s Next Bowler & 5s Next Batter Live Selection Prompts ───
let promptCountdownTimer = null;
function clearQuickPrompt() {
  if (promptCountdownTimer) { clearInterval(promptCountdownTimer); promptCountdownTimer = null; }
  if ($('#quickDecisionBanner')) $('#quickDecisionBanner').style.display = 'none';
}

socket.on('match:select-bowler-prompt', ({ durationSec, bowlingTeam, eligibleBowlers }) => {
  if (myTeam !== bowlingTeam || !$('#quickDecisionBanner')) return;
  clearQuickPrompt();
  let sec = durationSec;
  const banner = $('#quickDecisionBanner');
  banner.style.display = 'block';
  banner.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <strong>⚾ Select Next Bowler</strong>
      <span class="qd-timer" id="qdTimer">${sec}s</span>
    </div>
    <div class="qd-btn-wrap">
      ${(eligibleBowlers || []).map(b => `<button class="tactic-btn qd-bowler-btn" data-bid="${b.id}">${b.name} <span class="dim">(${b.oversBowled}/${b.maxOvers} ov)</span></button>`).join('')}
    </div>`;
  banner.querySelectorAll('.qd-bowler-btn').forEach(btn => {
    btn.onclick = () => {
      socket.emit('bowler:queue', { bowlerId: btn.dataset.bid, bowlingPlan: $('#selBowlPlan')?.value || 'AUTO' });
      clearQuickPrompt();
    };
  });
  promptCountdownTimer = setInterval(() => {
    sec--;
    if ($('#qdTimer')) $('#qdTimer').textContent = `${Math.max(0, sec)}s`;
    if (sec <= 0) clearQuickPrompt();
  }, 1000);
});
socket.on('match:select-bowler-close', clearQuickPrompt);

socket.on('match:select-batter-prompt', ({ durationSec, battingTeam, currentIncomingId, availableBatters }) => {
  if (myTeam !== battingTeam || !$('#quickDecisionBanner')) return;
  clearQuickPrompt();
  let sec = durationSec;
  const banner = $('#quickDecisionBanner');
  banner.style.display = 'block';
  banner.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <strong>🏏 Wicket! Choose Next Batter</strong>
      <span class="qd-timer" id="qdTimer">${sec}s</span>
    </div>
    <div class="qd-btn-wrap">
      ${(availableBatters || []).map(b => `<button class="tactic-btn ${b.id === currentIncomingId ? 'active' : ''} qd-batter-btn" data-pid="${b.id}">${b.name} <span class="role-tag ${b.role}">${b.role}</span></button>`).join('')}
    </div>`;
  banner.querySelectorAll('.qd-batter-btn').forEach(btn => {
    btn.onclick = () => {
      socket.emit('batter:select', { batterId: btn.dataset.pid });
      clearQuickPrompt();
    };
  });
  promptCountdownTimer = setInterval(() => {
    sec--;
    if ($('#qdTimer')) $('#qdTimer').textContent = `${Math.max(0, sec)}s`;
    if (sec <= 0) clearQuickPrompt();
  }, 1000);
});
socket.on('match:select-batter-close', clearQuickPrompt);

socket.on('match:pundit-desk', ({ stage, text, source }) => {
  const el = stage === 'innings_break' ? $('#breakPunditDesk') : $('#resultPunditDesk');
  if (el) {
    el.style.display = 'block';
    el.innerHTML = `<strong>🎙️ Broadcast Desk (${source === 'ai' ? 'Gemini AI' : 'Analyst'}):</strong> ${text}`;
  }
});

// ─── Inline SVG Renderers ───
const ZONE_ANGLES = {
  fine_leg: 225, square_leg: 180, midwicket: 135, long_on: 100,
  long_off: 80, extra_cover: 45, point: 0, third_man: 315,
};
const FIELD_POSITIONS = {
  ATTACKING: [[86,58],[94,64],[102,74],[104,92],[56,66],[52,92],[74,108],[114,50],[46,112]],
  RING: [[108,68],[110,96],[92,114],[66,114],[48,96],[50,68],[66,46],[96,46],[80,128]],
  BOUNDARY_RIDERS: [[132,54],[136,104],[104,136],[56,136],[26,104],[28,56],[60,28],[108,34],[80,104]],
  LEG_SIDE_TRAP: [[42,48],[30,72],[26,98],[40,124],[66,136],[56,82],[56,104],[108,82],[100,56]],
};
function renderWagonWheel() {
  const svg = $('#svgWagonWheel');
  if (!svg) return;
  const cx = 80, cy = 80, r = 68;
  let html = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#14331d" stroke="#2d6a3e" stroke-width="2"/>`;
  html += `<circle cx="${cx}" cy="${cy}" r="${r * 0.52}" fill="none" stroke="#2d6a3e" stroke-dasharray="3 3"/>`;
  html += `<rect x="${cx - 4}" y="${cy - 12}" width="8" height="24" fill="#c7a97b" rx="2"/>`;
  // Plot active field setup dots
  const fielders = FIELD_POSITIONS[activeFieldPreset] || FIELD_POSITIONS.RING;
  for (const [fx, fy] of fielders) {
    html += `<circle cx="${fx}" cy="${fy}" r="3.2" fill="#ffffff" stroke="#0b101b" stroke-width="1" opacity="0.9"/>`;
  }
  for (const s of wagonShots) {
    const deg = (ZONE_ANGLES[s.zone] ?? 90) + ((s.runs * 7) % 18 - 9);
    const rad = (deg * Math.PI) / 180;
    const dist = s.runs === 6 ? r : s.runs === 4 ? r * 0.92 : s.runs >= 2 ? r * 0.65 : r * 0.42;
    const x2 = cx + Math.cos(rad) * dist;
    const y2 = cy + Math.sin(rad) * dist;
    const col = s.wicket ? '#ff4d4f' : s.runs === 6 ? '#ffb74d' : s.runs === 4 ? '#4fc3f7' : '#a5d6a7';
    html += `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${col}" stroke-width="${s.runs >= 4 ? 2.2 : 1.2}" opacity="0.85"/>`;
  }
  svg.innerHTML = html;
}

const LENGTH_Y = {
  yorker: 135, wide_yorker: 135, full_toss: 142, slot_full: 118,
  good_length: 88, stock_spin: 95, variation: 92, slower_ball: 102,
  bouncer: 45, short_hittable: 58,
};
const LINE_X = { leg: 42, stumps: 60, outside_off: 74, wide_off: 90 };
function renderPitchMap() {
  const svg = $('#svgPitchMap');
  if (!svg) return;
  let html = `<rect x="20" y="10" width="80" height="140" fill="#c7a97b" rx="4" stroke="#8d6e63"/>`;
  html += `<line x1="20" y1="130" x2="100" y2="130" stroke="#fff" stroke-width="1.5"/>`;
  for (let i = 0; i < pitchPoints.length; i++) {
    const p = pitchPoints[i];
    const x = (LINE_X[p.line] || 60) + ((i * 5) % 9 - 4);
    const y = (LENGTH_Y[p.length] || 90) + ((i * 3) % 7 - 3);
    const col = p.wicket ? '#e53935' : p.runs >= 4 ? '#ffb300' : '#1e88e5';
    html += `<circle cx="${x}" cy="${y}" r="4" fill="${col}" stroke="#fff" stroke-width="0.8"/>`;
  }
  svg.innerHTML = html;
}

function renderWormGraph() {
  const svg = $('#svgWormGraph');
  if (!svg) return;
  const maxRuns = Math.max(100, ...wormSeries[1].map(d => d.runs), ...wormSeries[2].map(d => d.runs));
  const w = 300, h = 120, pad = 12;
  let html = `<rect x="0" y="0" width="320" height="140" fill="rgba(255,255,255,0.03)" rx="6"/>`;

  // Manhattan bars (active innings)
  const activeBars = manhattanSeries[2].length ? manhattanSeries[2] : manhattanSeries[1];
  for (const b of activeBars) {
    const x = pad + ((b.over - 1) / 20) * w;
    const bh = Math.min(h - 10, (b.runs / 25) * (h * 0.5));
    html += `<rect x="${x.toFixed(1)}" y="${(h + pad - bh).toFixed(1)}" width="10" height="${bh.toFixed(1)}" fill="rgba(79,195,247,0.28)" rx="2"/>`;
  }

  // Worm lines
  const drawLine = (series, color) => {
    if (!series.length) return '';
    const pts = series.map(d => `${(pad + (d.over / 20) * w).toFixed(1)},${(h + pad - (d.runs / maxRuns) * h).toFixed(1)}`);
    let s = `<polyline fill="none" stroke="${color}" stroke-width="2.2" points="${pad},${h + pad} ${pts.join(' ')}"/>`;
    for (const d of series) {
      if (d.wickets > 0) {
        const cx = pad + (d.over / 20) * w;
        const cy = h + pad - (d.runs / maxRuns) * h;
        s += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.5" fill="#ff5252"/>`;
      }
    }
    return s;
  };
  html += drawLine(wormSeries[1], '#ffb74d');
  html += drawLine(wormSeries[2], '#66bb6a');
  svg.innerHTML = html;
}

function renderScorecardTabs(sc) {
  const batRows = sc.batting.filter(b => b.batted).map(b =>
    `<tr><td>${b.name}${b.dismissed ? '' : '*'}</td><td class="dim">${b.dismissalText}</td><td><strong>${b.runs}</strong></td><td>${b.balls}</td><td>${b.fours}</td><td>${b.sixes}</td><td>${b.strikeRate}</td></tr>`
  ).join('');
  $('#scBat').innerHTML = `<table class="pts-table"><tr><th>Batter</th><th>Dismissal</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr>${batRows}</table><p class="dim" style="margin-top:6px;">Extras: ${sc.extras.total} (Wd ${sc.extras.wides}, Nb ${sc.extras.noBalls}, B ${sc.extras.byes}, Lb ${sc.extras.legByes})</p>`;

  const bowlRows = sc.bowling.map(bw =>
    `<tr><td>${bw.name}</td><td>${bw.overs}</td><td>${bw.maidens}</td><td>${bw.runsConceded}</td><td><strong>${bw.wickets}</strong></td><td>${bw.economy}</td></tr>`
  ).join('');
  $('#scBowl').innerHTML = `<table class="pts-table"><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Econ</th></tr>${bowlRows}</table>`;

  const fowHtml = (sc.fallOfWickets || []).map(f => `<span class="fow-chip">${f.wicketNum}-${f.runs} (${f.batterName}, ${f.overs})</span>`).join(' ');
  $('#scFow').innerHTML = `<div class="fow-list">${fowHtml || 'No wickets fallen yet.'}</div>`;
}

// ─── Innings Break, Result & Tournament ───
socket.on('innings-break', ({ score, battingTeam, bowlingTeam }) => {
  hideAllPhases(); $('#phaseBreak').style.display = 'block';
  $('#breakScore').textContent = `${battingTeam}: ${score}`;
  $('#breakPunditDesk').style.display = 'none';
  const isMyMatch = (battingTeam === myTeam || bowlingTeam === myTeam);
  if (isMyMatch) {
    renderImpactSwap();
    $('#impactActivation').style.display = 'block';
    $('#btnConfirmImpact').style.display = 'inline-flex';
    $('#waitingImpact').style.display = 'none';
  } else {
    $('#impactActivation').style.display = 'none';
    socket.emit('confirm-impact');
  }
});

function renderImpactSwap() {
  const c = $('#impactSwap'); c.innerHTML = '';
  if (myImpact.length === 0) { c.innerHTML = '<p style="color:var(--text3)">No impact subs available</p>'; return; }
  const startingOs = myXI.filter(n => getPlayerDna(n).overseas).length;
  const outOpts = myXI.map(n => `<option value="${n}">${n}${getPlayerDna(n).overseas ? ' ✈️' : ''}</option>`).join('');
  const inOpts = myImpact.map(i => {
    const dna = getPlayerDna(i.name);
    const blocked = dna.overseas && startingOs >= 4;
    return `<option value="${i.name}" ${blocked ? 'disabled' : ''}>${i.name}${dna.overseas ? ' ✈️' : ''}${blocked ? ' (Blocked: 4 OS in XI)' : ''}</option>`;
  }).join('');
  c.innerHTML = `<div class="swap-row"><span class="swap-label">Sub In:</span><select id="swapInSingle"><option value="">-- Don't use --</option>${inOpts}</select><span class="swap-label">for</span><select id="swapOutSingle">${outOpts}</select></div>`;
}

$('#btnConfirmImpact').onclick = () => {
  const subIn = $('#swapInSingle')?.value;
  const subOut = $('#swapOutSingle')?.value;
  if (subIn && subOut) {
    socket.emit('activate-impact', { subIn, subOut });
    const idx = myXI.indexOf(subOut);
    if (idx >= 0) myXI[idx] = subIn;
  }
  socket.emit('confirm-impact');
  $('#btnConfirmImpact').style.display = 'none';
  $('#waitingImpact').style.display = 'block';
};

socket.on('match-result', ({ result, playerOfTheMatch, innings1, innings2, pointsTable, playoffBracket, leaderboards, matchResults, hasNextMatch }) => {
  currentPointsTable = pointsTable || currentPointsTable;
  if (playoffBracket) currentPlayoffs = playoffBracket;
  if (leaderboards) currentLeaderboards = leaderboards;
  (matchResults || []).forEach(r => { const m = currentSchedule.find(s => s.num === r.num); if (m) m.result = r.result; });
  renderSidebar();
  hideAllPhases(); $('#phaseResult').style.display = 'block';
  $('#resultText').textContent = result;
  $('#resultScores').innerHTML = `${innings1.team}: <strong>${innings1.score}</strong> &nbsp;|&nbsp; ${innings2.team}: <strong>${innings2.score}</strong>`;
  if (playerOfTheMatch && $('#potmBadge')) {
    $('#potmBadge').style.display = 'inline-block';
    $('#potmBadge').textContent = `🏅 Player of the Match: ${playerOfTheMatch.name} (${playerOfTheMatch.summary})`;
  }
  $('#resultPunditDesk').style.display = 'none';
  if (hasNextMatch) {
    $('#btnNextMatch').style.display = isHost ? 'inline-flex' : 'none';
    $('#waitingNextMatch').style.display = isHost ? 'none' : 'inline-flex';
  } else {
    $('#btnNextMatch').style.display = 'none';
    $('#waitingNextMatch').style.display = 'none';
  }
});

$('#btnNextMatch').onclick = () => { socket.emit('next-match'); $('#btnNextMatch').style.display = 'none'; };

socket.on('tournament-complete', ({ pointsTable, playoffBracket, leaderboards, winner }) => {
  currentPointsTable = pointsTable; currentPlayoffs = playoffBracket || []; currentLeaderboards = leaderboards;
  renderSidebar();
  hideAllPhases(); $('#phaseTournament').style.display = 'block';
  $('#winnerName').textContent = winner;
});

function renderSidebar(currentMatchNum) {
  const ptc = $('#pointsTableContainer');
  if (currentPointsTable.length) {
    let html = '<table class="pts-table"><tr><th>Team</th><th>P</th><th>W</th><th>L</th><th>Pts</th><th>NRR</th></tr>';
    currentPointsTable.forEach(r => { html += `<tr><td>${r.team}</td><td>${r.played}</td><td>${r.won}</td><td>${r.lost}</td><td><strong>${r.pts}</strong></td><td>${r.nrr >= 0 ? '+' : ''}${r.nrr.toFixed(2)}</td></tr>`; });
    html += '</table>'; ptc.innerHTML = html;
  }
  const sc = $('#scheduleContainer'); sc.innerHTML = '';
  const list = document.createElement('div'); list.className = 'schedule-list';
  currentSchedule.forEach(m => {
    const d = document.createElement('div'); d.className = `sched-item${m.num === currentMatchNum ? ' current' : ''}`;
    const m1 = teamMeta[m.teamA] || { short: m.teamA.substring(0, 3) };
    const m2 = teamMeta[m.teamB] || { short: m.teamB.substring(0, 3) };
    d.innerHTML = `<span>${m.num}. ${m1.short} vs ${m2.short}</span>${m.result ? `<span class="sched-result">${m.result}</span>` : ''}`;
    list.appendChild(d);
  });
  sc.appendChild(list);

  if (currentPlayoffs.length && $('#playoffsContainer')) {
    $('#playoffsContainer').innerHTML = currentPlayoffs.map(p =>
      `<div class="sched-item"><strong>${p.label}:</strong> ${p.teamA || 'TBD'} vs ${p.teamB || 'TBD'} ${p.winner ? `→ 🏆 ${p.winner}` : ''}</div>`
    ).join('');
  }
  if (currentLeaderboards && $('#capsContainer')) {
    const orange = (currentLeaderboards.orangeCap || []).slice(0, 3).map(p => `<div><span class="cap-emoji cap-orange">🧢</span> ${p.name}: <strong>${p.runs}</strong> runs</div>`).join('');
    const purple = (currentLeaderboards.purpleCap || []).slice(0, 3).map(p => `<div><span class="cap-emoji cap-purple">🧢</span> ${p.name}: <strong>${p.wickets}</strong> wkts</div>`).join('');
    const mvp = (currentLeaderboards.mvpLeaderboard || []).slice(0, 3).map(p => `<div>⭐ ${p.name}: <strong>${p.points}</strong> pts</div>`).join('');
    $('#capsContainer').innerHTML = `<h4><span class="cap-emoji cap-orange">🧢</span> Orange Cap</h4>${orange}<h4><span class="cap-emoji cap-purple">🧢</span> Purple Cap</h4>${purple}<h4>⭐ MVP</h4>${mvp}`;
  }
}

// ─── Full Session Rejoin Hydration (Restores Exact Phase & Match State After Disconnect/Restart) ───
socket.on('room:rejoin-state', (payload) => {
  if (!payload) return;
  isHost = Boolean(payload.isHost);
  if (payload.config) roomConfig = payload.config;
  if (payload.myTeam) myTeam = payload.myTeam;
  if (payload.myXI?.length) myXI = payload.myXI;
  if (payload.myImpact?.length) myImpact = payload.myImpact;
  if (payload.schedule) currentSchedule = payload.schedule;
  if (payload.pointsTable) currentPointsTable = payload.pointsTable;
  if (payload.playoffBracket) currentPlayoffs = payload.playoffBracket;
  if (payload.leaderboards) currentLeaderboards = payload.leaderboards;

  if (payload.phase === 'auction' && payload.auctionSnapshot) {
    auctionPaused = Boolean(payload.isPaused);
    if ($('#auctionPausedBadge')) {
      $('#auctionPausedBadge').textContent = `⏸ Paused (${payload.pausedBy || 'Saved'})`;
    }
    if (typeof renderAuctionState === 'function') {
      renderAuctionState(payload.auctionSnapshot);
    } else {
      showScreen('Auction');
    }
    toast('🔄 Restored live auction session!', 'success');
    return;
  }

  if (payload.phase === 'squad-build') {
    mySquad = (payload.mySquad || []).map((name, i) => ({ id: 'p' + i, name, dna: getPlayerDna(name), status: 'available' }));
    sbXiList = myXI.map(n => mySquad.find(p => p.name === n)).filter(Boolean);
    sbImpList = myImpact.map(im => mySquad.find(p => p.name === im.name)).filter(Boolean);
    showScreen('SquadBuild');
    renderSquadBuild();
    toast('🔄 Restored your Squad Builder!', 'success');
    return;
  }

  if (payload.phase === 'match-day') {
    showScreen('Match');
    renderSidebar(payload.currentMatchMeta?.num);
    if (payload.matchSnapshot) {
      const snap = payload.matchSnapshot;
      const sc = snap.inningsNum === 2 && snap.scorecard2 ? snap.scorecard2 : snap.scorecard1;
      if (snap.status === 'completed') {
        hideAllPhases(); $('#phaseResult').style.display = 'block';
        $('#resultText').textContent = snap.resultText || 'Match Completed';
        if (isHost) $('#btnNextMatch').style.display = 'inline-flex';
      } else if (sc) {
        currentBattingTeam = sc.battingTeam;
        currentBowlingTeam = sc.bowlingTeam;
        hideAllPhases(); $('#phaseLive').style.display = 'block';
        $('#inningsLabel').textContent = `${snap.inningsNum === 1 ? '1st' : '2nd'} Innings — ${sc.battingTeam} batting`;
        $('#scoreTeamA').innerHTML = `<div class="st-name">${sc.battingTeam}</div><div class="st-score" id="liveScore">${sc.runs}/${sc.wickets}</div><div class="st-overs" id="liveOvers">${sc.overs} ov</div>`;
        $('#scoreTeamB').innerHTML = `<div class="st-name">${sc.bowlingTeam}</div><div class="st-score">${sc.target ? 'Target: ' + sc.target : 'Bowling'}</div><div class="st-overs">${snap.venue?.shortName || ''}</div>`;
        if ($('#hostSpeedBar')) $('#hostSpeedBar').style.display = isHost ? 'flex' : 'none';
        renderScorecardTabs(sc);
        if (payload.isPaused && $('#btnPauseMatch')) {
          $('#btnPauseMatch').textContent = '▶ Resume';
          $('#btnPauseMatch').classList.add('btn-primary');
          $('#btnPauseMatch').classList.remove('btn-secondary');
          if ($('#pausedBadge')) {
            $('#pausedBadge').style.display = 'inline-block';
            $('#pausedBadge').textContent = `⏸ Paused (${payload.pausedBy || 'Saved'}) — Click Resume`;
          }
        }
      }
      toast('🔄 Resumed saved match session! Click ▶ Resume to continue.', 'success');
    }
  }
});

function hideAllPhases() { ['phaseToss', 'phaseLive', 'phaseBreak', 'phaseResult', 'phaseTournament'].forEach(id => { $('#' + id).style.display = 'none'; }); }
