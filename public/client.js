/* CricPlay Client - Core */
const socket = io();
const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

let myId = null, roomCode = null, isHost = false, teamMeta = {}, myTeam = null, mySquad = [], myXI = [], myImpact = [];
let roomConfig = { maxOvers: 20, maxOversPerBowler: 4, maxOverseasXI: 4, purseCr: 120, minSquad: 18, maxSquad: 25, maxOverseas: 8, impactSubEnabled: true };

// Persistent stable playerToken so refreshing or returning restores team & host ownership
function getPlayerToken() {
  let tok = localStorage.getItem('cp_player_token');
  if (!tok) {
    tok = 'tok_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('cp_player_token', tok);
  }
  return tok;
}
const myPlayerToken = getPlayerToken();

// Populate saved name & Resume Last Room banner on load
(function initResumeBanner() {
  const savedName = localStorage.getItem('cp_name');
  if (savedName && $('#landingName')) $('#landingName').value = savedName;
  const lastRoom = localStorage.getItem('cp_last_room');
  if (lastRoom && $('#resumeRoomBanner')) {
    $('#resumeRoomBanner').style.display = 'flex';
    $('#resumeRoomText').textContent = `Room ${lastRoom}`;
    $('#btnResumeLastRoom').onclick = () => {
      const name = ($('#landingName')?.value || savedName || 'Player').trim();
      localStorage.setItem('cp_name', name);
      socket.emit('join-room', { code: lastRoom, playerName: name, playerToken: myPlayerToken });
    };
  }
})();

function getRoomConfigFromUI() {
  const maxOvers = parseInt($('#cfgOvers')?.value || '20', 10);
  const purseCr = Number($('#cfgPurse')?.value || '120');
  const [minSquad, maxSquad] = ($('#cfgSquadSize')?.value || '18-25').split('-').map(Number);
  const maxOverseasXI = parseInt($('#cfgMaxOsXI')?.value || '4', 10);
  const maxOverseas = parseInt($('#cfgMaxOsSquad')?.value || '8', 10);
  const impactSubEnabled = ($('#cfgImpactSub')?.value || 'true') === 'true';
  return { maxOvers, purseCr, minSquad, maxSquad, maxOverseasXI, maxOverseas, impactSubEnabled };
}

// ─── Screen Nav & Mobile Drawer (Variant B) ───
function syncMobileDrawerMeta() {
  const codeText = $('#roomCodeDisplay')?.textContent?.trim();
  const playerText = $('#playerBadge')?.textContent?.trim();
  if ($('#drawerRoomRow')) {
    $('#drawerRoomRow').style.display = codeText ? 'flex' : 'none';
    if ($('#drawerRoomCode')) $('#drawerRoomCode').textContent = codeText || '';
  }
  if ($('#drawerPlayerRow')) {
    $('#drawerPlayerRow').style.display = playerText ? 'flex' : 'none';
    if ($('#drawerPlayerName')) $('#drawerPlayerName').textContent = playerText || '';
  }
  const onMatch = $('#screenMatch')?.classList.contains('active');
  if ($('#drawerHubBtn')) $('#drawerHubBtn').style.display = onMatch ? 'flex' : 'none';
  if ($('#drawerSfxBtn') && $('#btnToggleSfx')) {
    $('#drawerSfxBtn').textContent = `${$('#btnToggleSfx').textContent} (Sound)`;
  }
}

function setMobileDrawer(open) {
  const drawer = $('#mobileDrawer');
  const backdrop = $('#mobileDrawerBackdrop');
  const btn = $('#btnMobileMenu');
  if (!drawer || !backdrop) return;
  if (open) syncMobileDrawerMeta();
  drawer.classList.toggle('open', open);
  backdrop.classList.toggle('open', open);
  if (btn) btn.setAttribute('aria-expanded', String(open));
}

if ($('#btnMobileMenu')) $('#btnMobileMenu').onclick = () => setMobileDrawer(!$('#mobileDrawer')?.classList.contains('open'));
if ($('#btnCloseMobileDrawer')) $('#btnCloseMobileDrawer').onclick = () => setMobileDrawer(false);
if ($('#mobileDrawerBackdrop')) $('#mobileDrawerBackdrop').onclick = () => setMobileDrawer(false);
if ($('#drawerHomeBtn')) $('#drawerHomeBtn').onclick = () => { setMobileDrawer(false); showScreen('landing'); };
if ($('#drawerSfxBtn')) $('#drawerSfxBtn').onclick = () => { $('#btnToggleSfx')?.click(); syncMobileDrawerMeta(); };
if ($('#drawerHubBtn')) $('#drawerHubBtn').onclick = () => {
  setMobileDrawer(false);
  const sidebar = document.querySelector('.match-sidebar');
  if (sidebar) sidebar.scrollIntoView({ behavior: 'smooth', block: 'start' });
};
// Open How to Play in a new tab if currently inside an active room so the live socket session is never interrupted
$$('.how-to-play-link').forEach(link => {
  link.addEventListener('click', (e) => {
    setMobileDrawer(false);
    if (roomCode) {
      e.preventDefault();
      window.open(link.getAttribute('href') || '/how-to-play', '_blank', 'noopener');
    }
  });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#mobileDrawer')?.classList.contains('open')) setMobileDrawer(false);
});

// ─── Optional Free Google Analytics 4 (loaded only if GA_MEASUREMENT_ID is set on server) ───
let gaReady = false;
function trackEvent(eventName, params = {}) {
  if (!gaReady || typeof window.gtag !== 'function') return;
  try { window.gtag('event', eventName, params); } catch (_) {}
}
(function initAnalytics() {
  fetch('/api/config').then(r => r.json()).then(({ gaMeasurementId }) => {
    if (!gaMeasurementId || !/^G-[A-Z0-9]+$/i.test(gaMeasurementId)) return;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', gaMeasurementId, { anonymize_ip: true });
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`;
    document.head.appendChild(s);
    gaReady = true;
  }).catch(() => {});
})();

function showScreen(id) {
  $$('.screen').forEach(s => s.classList.remove('active'));
  const el = $(`#screen${id.charAt(0).toUpperCase()+id.slice(1)}`);
  if (el) el.classList.add('active');
  setMobileDrawer(false);
  syncMobileDrawerMeta();
  trackEvent('screen_view', { screen_name: id });
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function toast(msg, type='info') {
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  $('#toastContainer').appendChild(t);
  setTimeout(() => { t.style.animation='toastOut .3s forwards'; setTimeout(()=>t.remove(),300); }, 3000);
}

// ─── Particles ───
(function(){
  const c=['var(--accent)','var(--accent2)','var(--impact)','var(--green)'];
  for(let i=0;i<15;i++){const p=document.createElement('div');p.className='particle';const s=Math.random()*5+2;
  p.style.cssText=`width:${s}px;height:${s}px;background:${c[i%4]};left:${Math.random()*100}%;top:${Math.random()*100}%;animation-delay:${Math.random()*20}s;animation-duration:${15+Math.random()*15}s`;
  $('#bgParticles').appendChild(p);}
})();

// ─── Landing ───
$('#btnShowJoin').onclick = () => { $('#joinPanel').style.display = $('#joinPanel').style.display==='none'?'flex':'none'; };
$('#btnCreateRoom').onclick = () => {
  const name = $('#landingName').value.trim();
  if(!name) return toast('Enter your name','error');
  localStorage.setItem('cp_name', name);
  showScreen('Create');
};
$('#btnJoinRoom').onclick = () => {
  const name = $('#landingName').value.trim();
  const code = $('#joinCode').value.trim().toUpperCase();
  if(!name) return toast('Enter your name','error');
  if(!code||code.length<4) return toast('Enter room code','error');
  localStorage.setItem('cp_name', name);
  socket.emit('join-room', { code, playerName: name, playerToken: myPlayerToken });
};
if ($('#joinCode')) {
  $('#joinCode').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); $('#btnJoinRoom').click(); }
  });
}
if ($('#landingName')) {
  $('#landingName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && $('#joinPanel')?.style.display !== 'none') {
      e.preventDefault();
      $('#btnJoinRoom').click();
    }
  });
}

// ─── Create Room: 3-Mode Selector & Manual Player Search Builder (OCR removed) ───
const IPL_TEAM_NAMES = [
  'Chennai Super Kings', 'Royal Challengers Bengaluru', 'Mumbai Indians',
  'Kolkata Knight Riders', 'Rajasthan Royals', 'Sunrisers Hyderabad',
  'Delhi Capitals', 'Punjab Kings', 'Gujarat Titans', 'Lucknow Super Giants'
];

let allCuratedPlayers = [];
let manualTeams = {};
let activeManualTeam = IPL_TEAM_NAMES[0];

async function ensurePlayersLoaded() {
  if (allCuratedPlayers.length > 0) return allCuratedPlayers;
  const res = await fetch('/api/players');
  if (!res.ok) throw new Error('Failed to load players');
  allCuratedPlayers = await res.json();
  return allCuratedPlayers;
}

function getAssignedPlayerNames() {
  const assigned = new Set();
  for (const list of Object.values(manualTeams)) {
    for (const n of list) assigned.add(n);
  }
  return assigned;
}

function renderManualBuilder() {
  const sel = $('#manualTeamSelect');
  if (sel && sel.options.length === 0) {
    sel.innerHTML = IPL_TEAM_NAMES.map(t => `<option value="${t}">${t}</option>`).join('');
    sel.value = activeManualTeam;
    sel.onchange = () => { activeManualTeam = sel.value; renderManualBuilder(); };
  }

  const query = ($('#manualPlayerSearch')?.value || '').trim().toLowerCase();
  const assigned = getAssignedPlayerNames();
  const filtered = allCuratedPlayers.filter(p => {
    if (!query) return true;
    const hay = `${p.name} ${p.role} ${p.bowlStyle} ${(p.traits || []).join(' ')}`.toLowerCase();
    return hay.includes(query);
  }).slice(0, 40);

  const resEl = $('#manualSearchResults');
  if (resEl) {
    resEl.innerHTML = filtered.map(p => {
      const isTaken = assigned.has(p.name);
      return `
        <div class="manual-player-row ${isTaken ? 'taken' : ''}">
          <div>
            <strong>${p.name}</strong>${p.overseas ? ' ✈️' : ''}
            <div class="dim">${p.role} • ${p.hand} • ${(p.traits || []).map(t => t.replace(/_/g, ' ')).join(', ')}</div>
          </div>
          <button class="btn btn-secondary btn-small" ${isTaken ? 'disabled' : ''} data-add-player="${p.name}">
            ${isTaken ? 'Added' : '+ Add'}
          </button>
        </div>`;
    }).join('');
    resEl.querySelectorAll('[data-add-player]').forEach(btn => {
      btn.onclick = () => {
        const pName = btn.dataset.addPlayer;
        if (!manualTeams[activeManualTeam]) manualTeams[activeManualTeam] = [];
        if (manualTeams[activeManualTeam].length >= 25) return toast('Max 25 players per team', 'error');
        manualTeams[activeManualTeam].push(pName);
        renderManualBuilder();
      };
    });
  }

  const rostersEl = $('#manualRostersList');
  let readyCount = 0;
  if (rostersEl) {
    const entries = Object.entries(manualTeams).filter(([, list]) => list.length > 0);
    rostersEl.innerHTML = entries.length === 0
      ? '<p class="dim">Search and add players on the left to build at least 2 teams (11+ players each).</p>'
      : entries.map(([team, list]) => {
          if (list.length >= 11) readyCount++;
          return `
            <div class="manual-team-box ${team === activeManualTeam ? 'active' : ''}">
              <div class="manual-team-box-head">
                <strong>${team} (${list.length})</strong>
                <span class="${list.length >= 11 ? 'an-good' : 'an-warn'}">${list.length >= 11 ? 'Ready ✓' : `Need ${11 - list.length} more`}</span>
              </div>
              <div class="manual-chip-wrap">
                ${list.map(n => `<span class="manual-chip">${n} <button data-rm-team="${team}" data-rm-player="${n}">×</button></span>`).join('')}
              </div>
            </div>`;
        }).join('');
    rostersEl.querySelectorAll('[data-rm-player]').forEach(btn => {
      btn.onclick = () => {
        const t = btn.dataset.rmTeam, p = btn.dataset.rmPlayer;
        manualTeams[t] = (manualTeams[t] || []).filter(x => x !== p);
        renderManualBuilder();
      };
    });
  }
  if ($('#manualReadyTeamsCount')) $('#manualReadyTeamsCount').textContent = String(readyCount);
}

if ($('#btnModeAuction')) {
  $('#btnModeAuction').onclick = async () => {
    const name = localStorage.getItem('cp_name') || 'Player';
    try {
      const res = await fetch('/api/default-squads');
      const squads = await res.json();
      socket.emit('create-room', { playerName: name, playerToken: myPlayerToken, geminiKey: '', teams: squads, mode: 'auction', config: getRoomConfigFromUI() });
    } catch (e) {
      toast('Failed to start auction room', 'error');
    }
  };
}

if ($('#btnShowManualBuilder')) {
  $('#btnShowManualBuilder').onclick = async () => {
    try {
      await ensurePlayersLoaded();
      $('#manualBuilder').style.display = 'block';
      renderManualBuilder();
    } catch (e) {
      toast('Failed to load player database', 'error');
    }
  };
}

if ($('#manualPlayerSearch')) {
  $('#manualPlayerSearch').oninput = () => renderManualBuilder();
}

if ($('#btnManualAutofill')) {
  $('#btnManualAutofill').onclick = () => {
    if (!manualTeams[activeManualTeam]) manualTeams[activeManualTeam] = [];
    const assigned = getAssignedPlayerNames();
    const available = allCuratedPlayers.filter(p => !assigned.has(p.name));
    while (manualTeams[activeManualTeam].length < 15 && available.length > 0) {
      manualTeams[activeManualTeam].push(available.shift().name);
    }
    renderManualBuilder();
  };
}

if ($('#btnCreateManualRoom')) {
  $('#btnCreateManualRoom').onclick = () => {
    const name = localStorage.getItem('cp_name') || 'Player';
    const validTeams = {};
    for (const [team, list] of Object.entries(manualTeams)) {
      if (list.length >= 11) validTeams[team] = list;
    }
    if (Object.keys(validTeams).length < 2) {
      return toast('Build at least 2 teams with 11+ players each', 'error');
    }
    socket.emit('create-room', { playerName: name, playerToken: myPlayerToken, geminiKey: '', teams: validTeams, mode: 'manual', config: getRoomConfigFromUI() });
  };
}

// ─── Socket Events ───
socket.on('connect', () => { myId = socket.id; });
socket.on('error-msg', msg => toast(msg, 'error'));

socket.on('room-created', data => {
  roomCode=data.code; isHost=true; teamMeta=data.teamMeta||{};
  localStorage.setItem('cp_last_room', roomCode);
  if (data.config) roomConfig = data.config;
  trackEvent('room_created', { mode: data.mode || 'standard', overs: roomConfig.maxOvers });
  $('#roomBadge').style.display='inline-block'; $('#roomCodeDisplay').textContent=roomCode;
  $('#playerBadge').style.display='inline-block'; $('#playerBadge').textContent=localStorage.getItem('cp_name');
  if ($('#teamSelectRoomCode')) $('#teamSelectRoomCode').textContent = roomCode;
  if ($('#auctionRulesSubtitle') && roomConfig) {
    $('#auctionRulesSubtitle').textContent = `Room Rules: ${roomConfig.maxOvers} Overs • ₹${roomConfig.purseCr} Cr Purse • Squad ${roomConfig.minSquad}–${roomConfig.maxSquad} • Max ${roomConfig.maxOverseas} OS (${roomConfig.maxOverseasXI} in XI)`;
  }
  if (data.phase === 'team-select') {
    showScreen('TeamSelect');
    renderTeamCards(data.teams, data.takenTeams || {});
    if ($('#tsHostControls')) $('#tsHostControls').style.display = 'flex';
    toast(`Room ${roomCode} created (${roomConfig.maxOvers} overs)! Pick your team.`,'success');
    return;
  }
  showScreen('Lobby'); $('#lobbyCode').textContent=roomCode;
  $('#btnStartGame').style.display='inline-flex';
  if($('#hostLobbyOptions')) $('#hostLobbyOptions').style.display='flex';
  if($('#chkUseAuction')) $('#chkUseAuction').checked = (data.mode === 'auction');
  toast(`Room ${roomCode} created (${data.mode === 'auction' ? 'Live Auction' : 'Standard'} • ${roomConfig.maxOvers} ov)!`,'success');
});

socket.on('room-joined', data => {
  roomCode=data.code; isHost = Boolean(data.isHost); teamMeta=data.teamMeta||{};
  localStorage.setItem('cp_last_room', roomCode);
  if (data.config) roomConfig = data.config;
  trackEvent('room_joined', { phase: data.phase || 'lobby' });
  $('#roomBadge').style.display='inline-block'; $('#roomCodeDisplay').textContent=roomCode;
  $('#playerBadge').style.display='inline-block'; $('#playerBadge').textContent=localStorage.getItem('cp_name');
  if ($('#teamSelectRoomCode')) $('#teamSelectRoomCode').textContent = roomCode;
  if ($('#auctionRulesSubtitle') && roomConfig) {
    $('#auctionRulesSubtitle').textContent = `Room Rules: ${roomConfig.maxOvers} Overs • ₹${roomConfig.purseCr} Cr Purse • Squad ${roomConfig.minSquad}–${roomConfig.maxSquad} • Max ${roomConfig.maxOverseas} OS (${roomConfig.maxOverseasXI} in XI)`;
  }
  if (data.phase === 'team-select') {
    showScreen('TeamSelect');
    renderTeamCards(data.teams, data.takenTeams || {});
    toast('Joined room! Pick your team.','success');
    return;
  }
  showScreen('Lobby'); $('#lobbyCode').textContent=roomCode;
  toast('Joined room!','success');
});

socket.on('players-updated', players => {
  const c=$('#lobbyPlayersList'); c.innerHTML='';
  for(const[sid,p]of Object.entries(players)){
    const d=document.createElement('div');d.className='player-card';
    d.innerHTML=`<div class="p-name">${p.name}${sid===myId?' (You)':''}</div><div class="p-team">${p.team||'No team'}</div><div class="p-ready ${p.ready?'yes':'no'}">${p.ready?'Ready':'Waiting'}</div>`;
    c.appendChild(d);
  }
});

socket.on('player-left', ({name}) => toast(`${name} left the room`,'info'));

$('#btnStartGame').onclick = () => {
  const useAuction = Boolean($('#chkUseAuction')?.checked);
  const aiTeamsCount = parseInt($('#selAiTeams')?.value || '0', 10);
  socket.emit('start-game', { useAuction, aiTeamsCount });
};
$('#btnCopyCode').onclick = () => { navigator.clipboard.writeText(roomCode); toast('Code copied!','success'); };

// ─── Team Selection & Auction Room ───
socket.on('phase-changed', ({phase, teams, takenTeams}) => {
  if(phase==='team-select'){
    showScreen('TeamSelect');
    if ($('#teamSelectRoomCode')) $('#teamSelectRoomCode').textContent = roomCode || '------';
    renderTeamCards(teams, takenTeams);
    if(isHost && $('#tsHostControls')) $('#tsHostControls').style.display='flex';
  } else if (phase==='auction') {
    showScreen('Auction');
  }
});

if ($('#btnCopyCodeTS')) {
  $('#btnCopyCodeTS').onclick = () => { navigator.clipboard.writeText(roomCode); toast('Room ID copied!','success'); };
}

let auctionPaused = false;
function syncAuctionPauseUI() {
  if ($('#btnAuctionPause')) {
    $('#btnAuctionPause').style.display = isHost ? 'inline-flex' : 'none';
    $('#btnAuctionPause').textContent = auctionPaused ? '▶ Resume Auction' : '⏸ Pause Auction';
    $('#btnAuctionPause').classList.toggle('btn-primary', auctionPaused);
    $('#btnAuctionPause').classList.toggle('btn-secondary', !auctionPaused);
  }
  if ($('#auctionPausedBadge')) {
    $('#auctionPausedBadge').style.display = auctionPaused ? 'inline-block' : 'none';
  }
}

socket.on('auction:pause-state', ({ isPaused, pausedBy }) => {
  auctionPaused = Boolean(isPaused);
  if ($('#auctionPausedBadge')) {
    $('#auctionPausedBadge').textContent = `⏸ Paused (${pausedBy || 'Room Owner'})`;
  }
  syncAuctionPauseUI();
  if ($('#btnAuctionBid')) $('#btnAuctionBid').disabled = auctionPaused;
  if ($('#btnAuctionPass')) $('#btnAuctionPass').disabled = auctionPaused;
});

if ($('#btnAuctionPause')) {
  $('#btnAuctionPause').onclick = () => socket.emit('auction:toggle-pause');
}

function renderAuctionState(snap) {
  if (!snap) return;
  showScreen('Auction');
  syncAuctionPauseUI();
  const lot = snap.currentLot;
  if (lot) {
    $('#auctionClock').textContent = `${lot.clockSec}s`;
    $('#lotSet').textContent = lot.player.set;
    $('#lotName').textContent = lot.player.name + (lot.player.overseas ? ' ✈️' : '');
    $('#lotMeta').textContent = `${lot.player.role} • ${lot.player.hand} • ${lot.player.bowlStyle} • Base ₹${lot.basePriceCr} Cr`;
    $('#lotBidAmount').textContent = lot.highestBidderId ? `₹${lot.currentBidCr.toFixed(2)} Cr` : `₹${lot.basePriceCr.toFixed(2)} Cr`;
    $('#lotBidLeader').textContent = lot.highestBidderId ? `Highest: ${lot.highestBidderId}` : 'Opening Bid';
    const b = lot.player.stats.bat, bw = lot.player.stats.bowl;
    $('#lotStatsGrid').innerHTML = `
      <div class="stat-pill">PWR <strong>${b.pwr}</strong></div>
      <div class="stat-pill">CON <strong>${b.con}</strong></div>
      <div class="stat-pill">PLC <strong>${b.plc}</strong></div>
      <div class="stat-pill">CLT <strong>${b.clt}</strong></div>
      <div class="stat-pill">WKT <strong>${bw.wkt}</strong></div>
      <div class="stat-pill">ECN <strong>${bw.ecn}</strong></div>
      <div class="stat-pill">DTH <strong>${bw.dth}</strong></div>
      <div class="stat-pill">VAR <strong>${bw.var}</strong></div>
      <div class="stat-pill">FLD <strong>${lot.player.stats.fld}</strong></div>`;
    $('#lotTraits').innerHTML = (lot.player.traits || []).map(t => `<span class="trait-pill" data-trait-code="${t}">${t.replace(/_/g, ' ')}</span>`).join('');
    $('#lotSynergyPreviews').innerHTML = (lot.synergyPreviews || []).map(s => `<span class="synergy-preview-badge">🔥 ${s}</span>`).join('');
    const cantAffordLot = lot.maxAllowedBidCr < lot.requiredNextBidCr;
    $('#btnAuctionBid').textContent = `Bid ₹${lot.requiredNextBidCr.toFixed(2)} Cr`;
    $('#btnAuctionBid').disabled = auctionPaused || lot.highestBidderId === myTeam || lot.passedTeamIds.includes(myTeam) || cantAffordLot;
    $('#btnAuctionPass').disabled = auctionPaused || lot.highestBidderId === myTeam || lot.passedTeamIds.includes(myTeam);
    $('#lotMaxBidHint').textContent = cantAffordLot
      ? `Insufficient funds for this lot (Max Allowed: ₹${lot.maxAllowedBidCr.toFixed(2)} Cr)`
      : `Max Allowed: ₹${lot.maxAllowedBidCr.toFixed(2)} Cr`;
  }

  const skipMin = snap.skipMinSquad ?? Math.min(15, snap.rules?.minSquad ?? 18);
  const teams = snap.teams || [];
  $('#auctionTeamsBoard').innerHTML = teams.map(t => {
    const badges = [];
    if (t.votedSkip) badges.push('<span class="auc-badge auc-badge-skip">✅ Skip Ready</span>');
    else if (t.insufficientFunds) badges.push('<span class="auc-badge auc-badge-nofunds">💸 No Funds</span>');
    else if (t.meetsSkipMin) badges.push(`<span class="auc-badge auc-badge-min">✓ ${skipMin}+</span>`);
    return `
      <div class="auction-team-row ${t.id === myTeam ? 'mine' : ''}">
        <div class="auction-team-top">
          <strong>${t.name}${t.isAI ? ' 🤖' : ''}</strong>
          <span class="auc-badge-wrap">${badges.join('')}</span>
        </div>
        <div>₹${t.purseCr.toFixed(2)} Cr • ${t.rosterCount}/${snap.rules.maxSquad} (OS ${t.overseasCount})</div>
      </div>`;
  }).join('');

  // Collective Skip to Tournament control (activates at 15+ players per team OR insufficient funds)
  const skipBar = $('#auctionSkipBar');
  const skipHint = $('#auctionSkipHint');
  const readyBtn = $('#btnAuctionReadyFinish');
  const myTeamObj = teams.find(t => t.id === myTeam);
  if (readyBtn) {
    const canSkip = Boolean(snap.canSkipAuction ?? snap.allMinSquadMet);
    const humanCount = snap.humanTeamCount ?? teams.filter(t => !t.isAI).length;
    const readyIds = snap.readyToFinishTeamIds || [];
    const readyCount = readyIds.length;
    const iAmReady = Boolean(myTeam && readyIds.includes(myTeam));

    if (canSkip) {
      if (skipBar) {
        skipBar.classList.add('unlocked');
        skipBar.classList.toggle('voted', iAmReady);
      }
      readyBtn.disabled = !myTeam || Boolean(myTeamObj?.isAI);
      readyBtn.className = iAmReady ? 'btn btn-skip-voted' : 'btn btn-skip-active';
      readyBtn.textContent = iAmReady
        ? `✅ Voted to Skip (${readyCount}/${humanCount}) — Cancel`
        : `⏭️ Skip to Tournament (${readyCount}/${humanCount})`;
      if (skipHint) {
        if (snap.skipReason === 'insufficient_funds') {
          skipHint.textContent = `No teams have sufficient funds to bid — click Skip to Tournament (${readyCount}/${humanCount} agreed).`;
        } else if (snap.skipReason === 'mixed') {
          skipHint.textContent = `All teams have ${skipMin}+ players or lack bidding funds — every player must click to skip (${readyCount}/${humanCount} agreed).`;
        } else {
          skipHint.textContent = `All teams have ${skipMin}+ players! Every player must click Skip to Tournament to proceed (${readyCount}/${humanCount} agreed).`;
        }
      }
    } else {
      if (skipBar) {
        skipBar.classList.remove('unlocked', 'voted');
      }
      const atMinCount = snap.teamsAtSkipMinCount ?? teams.filter(t => t.rosterCount >= skipMin).length;
      readyBtn.disabled = true;
      readyBtn.className = 'btn btn-secondary';
      readyBtn.textContent = `🔒 Skip to Tournament (${atMinCount}/${teams.length} at ${skipMin}+)`;
      if (skipHint) {
        skipHint.textContent = `Unlocks once all teams have ${skipMin}+ players or lack funds to bid. Every player must agree.`;
      }
    }
  }

  // Auction Intel Tabs: My Squad, Other Teams, Sold, Unsold (no upcoming spoilers)
  if ($('#aucTabMine')) {
    const mine = myTeamObj?.roster || [];
    $('#aucTabMine').innerHTML = mine.length === 0
      ? '<p class="dim">You have not purchased any players yet.</p>'
      : mine.map(p => `<div class="auc-list-row"><span><strong>${p.name}</strong>${p.overseas ? ' ✈️' : ''} <span class="role-tag ${p.role}">${p.role}</span></span><span class="dim">₹${(p.boughtPriceCr ?? p.basePriceCr).toFixed(2)} Cr</span></div>`).join('');
  }
  if ($('#aucTabOthers')) {
    const others = teams.filter(t => t.id !== myTeam);
    $('#aucTabOthers').innerHTML = others.map(t => `
      <div class="auc-other-box">
        <div class="auc-other-head"><strong>${t.name}${t.isAI ? ' 🤖' : ''}</strong><span class="dim">₹${t.purseCr.toFixed(2)} Cr • ${t.rosterCount} players (OS ${t.overseasCount})</span></div>
        <div class="auc-other-chips">${(t.roster || []).map(p => `<span class="manual-chip">${p.name}${p.overseas ? '✈️' : ''} (${p.role})</span>`).join('') || '<span class="dim">No players yet</span>'}</div>
      </div>`).join('');
  }
  if ($('#aucSoldCount')) $('#aucSoldCount').textContent = String((snap.soldLog || []).length);
  if ($('#aucTabSold')) {
    const sold = [...(snap.soldLog || [])].reverse();
    $('#aucTabSold').innerHTML = sold.length === 0
      ? '<p class="dim">No players sold yet.</p>'
      : sold.map(s => `<div class="auc-list-row"><span><strong>${s.playerName}</strong>${s.overseas ? ' ✈️' : ''} <span class="role-tag ${s.role}">${s.role}</span></span><span>→ <strong>${s.teamName}</strong> (₹${s.priceCr.toFixed(2)} Cr)</span></div>`).join('');
  }
  if ($('#aucUnsoldCount')) $('#aucUnsoldCount').textContent = String((snap.unsoldLog || []).length);
  if ($('#aucTabUnsold')) {
    const unsold = [...(snap.unsoldLog || [])].reverse();
    $('#aucTabUnsold').innerHTML = unsold.length === 0
      ? '<p class="dim">No unsold players yet.</p>'
      : unsold.map(u => `<div class="auc-list-row"><span><strong>${u.playerName}</strong>${u.overseas ? ' ✈️' : ''} <span class="role-tag ${u.role}">${u.role}</span></span><span class="dim">Base ₹${u.basePriceCr.toFixed(2)} Cr</span></div>`).join('');
  }
}

socket.on('auction:state', renderAuctionState);

socket.on('auction:skip-vote', ({ teamId, voted, readyCount, humanCount }) => {
  if (voted) {
    toast(`⏭️ ${teamId} voted to skip to tournament (${readyCount}/${humanCount})`, 'info');
  } else {
    toast(`↩️ ${teamId} cancelled skip vote (${readyCount}/${humanCount})`, 'info');
  }
});

socket.on('auction:complete', ({ reason } = {}) => {
  if (reason === 'collective_skip') {
    toast('✅ All players agreed to skip the auction! Moving to Squad Build...', 'success');
  } else if (reason === 'insufficient_funds') {
    toast('💸 Auction ended — no teams have sufficient funds to bid on remaining players!', 'info');
  } else if (reason === 'all_squads_full') {
    toast('✅ All squads are full! Moving to Squad Build...', 'success');
  } else {
    toast('🔨 Auction complete! Moving to Squad Build...', 'success');
  }
});

// Auction Intel Tab Switcher
$$('[data-auc-tab]').forEach(btn => {
  btn.onclick = () => {
    $$('[data-auc-tab]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const target = btn.dataset.aucTab;
    ['Mine', 'Others', 'Sold', 'Unsold'].forEach(k => {
      const el = $(`#aucTab${k}`);
      if (el) el.style.display = k.toLowerCase() === target ? 'block' : 'none';
    });
  };
});

if ($('#btnAuctionReadyFinish')) {
  $('#btnAuctionReadyFinish').onclick = () => socket.emit('auction:ready-finish');
}

socket.on('auction:tick', ({ clockSec }) => {
  if ($('#auctionClock')) $('#auctionClock').textContent = `${clockSec}s`;
});

socket.on('auction:lot-closed', ({ outcome }) => {
  if (outcome.type === 'sold') {
    toast(`SOLD! ${outcome.player.name} → ${outcome.teamName} for ₹${outcome.priceCr} Cr`, 'success');
  } else {
    toast(`UNSOLD: ${outcome.player.name}`, 'info');
  }
});

if ($('#btnAuctionBid')) $('#btnAuctionBid').onclick = () => socket.emit('auction:bid', {});
if ($('#btnAuctionPass')) $('#btnAuctionPass').onclick = () => socket.emit('auction:pass');

socket.on('team-selected', ({playerToken, teamName, takenTeams}) => {
  if(playerToken===myPlayerToken) myTeam=teamName;
  renderTeamCards(Object.keys(teamMeta).length?Object.keys(teamMeta):Object.keys(takenTeams), takenTeams);
});

function renderTeamCards(teams, taken={}) {
  const c=$('#teamCards'); c.innerHTML='';
  teams.forEach(t=>{const d=document.createElement('div');
    const meta=teamMeta[t]||{short:t.substring(0,3).toUpperCase(),ground:'',color:'#ffb74d'};
    const isTaken=taken[t]; const isMine=myTeam===t;
    d.className=`team-card${isMine?' selected':''}${isTaken&&!isMine?' taken':''}`;
    d.style.borderColor=isMine?meta.color:'';
    d.innerHTML=`<div class="tc-short" style="color:${meta.color}">${meta.short}</div><div class="tc-name">${t}</div><div class="tc-ground">${meta.ground}</div><div class="tc-owner ${isTaken ? 'filled' : 'empty'}">${isTaken || '&nbsp;'}</div>`;
    if(!isTaken||isMine) d.onclick=()=>socket.emit('select-team',{teamName:t});
    c.appendChild(d);
  });
}

$('#btnConfirmTeams').onclick = () => {
  const aiCountEl = $('#selAiTeamsTS');
  const aiTeamsCount = aiCountEl ? parseInt(aiCountEl.value || '0', 10) : undefined;
  socket.emit('confirm-teams', { aiTeamsCount });
};

$('#btnDefaultTeams').onclick = async () => {
  const name = localStorage.getItem('cp_name') || 'Player';
  try {
    const res = await fetch('/api/default-squads');
    if (!res.ok) throw new Error('Failed to load squads');
    const defaultSquads = await res.json();
    socket.emit('create-room', { playerName: name, playerToken: myPlayerToken, geminiKey: '', teams: defaultSquads, mode: 'prebuilt', config: getRoomConfigFromUI() });
  } catch (e) {
    console.error(e);
    toast('Failed to load IPL 2027 squads', 'error');
  }
};
