import React, { useMemo, useState } from 'react';
import { useGame } from '../context/GameContext';

const MANUAL_TEAMS_LIST = [
  'Chennai Super Kings', 'Mumbai Indians', 'Royal Challengers Bengaluru', 'Kolkata Knight Riders',
  'Rajasthan Royals', 'Sunrisers Hyderabad', 'Delhi Capitals', 'Punjab Kings', 'Gujarat Titans', 'Lucknow Super Giants',
];

export function CreateRoomScreen() {
  const { playerName, playerToken, playersCatalog, emit, toast } = useGame();

  const [maxOvers, setMaxOvers] = useState(20);
  const [purseCr, setPurseCr] = useState(120);
  const [squadSize, setSquadSize] = useState('18-25');
  const [maxOverseasXI, setMaxOverseasXI] = useState(4);
  const [maxOverseas, setMaxOverseas] = useState(8);
  const [impactSubEnabled, setImpactSubEnabled] = useState(true);

  const [showManual, setShowManual] = useState(false);
  const [activeManualTeam, setActiveManualTeam] = useState(MANUAL_TEAMS_LIST[0]);
  const [manualSearch, setManualSearch] = useState('');
  const [manualTeams, setManualTeams] = useState({ 'Mumbai Indians': [], 'Chennai Super Kings': [] });

  const buildConfig = () => {
    const [minSquad, maxSquad] = squadSize.split('-').map(Number);
    return { maxOvers, purseCr, minSquad, maxSquad, maxOverseasXI, maxOverseas, impactSubEnabled };
  };

  const handleModeAuction = async () => {
    try {
      const res = await fetch('/api/default-squads');
      const defaultSquads = await res.json();
      emit('create-room', {
        playerName: playerName || 'Player',
        playerToken,
        geminiKey: '',
        teams: defaultSquads,
        mode: 'auction',
        config: buildConfig(),
      });
    } catch {
      toast('Failed to initialize Auction room', 'error');
    }
  };

  const handleModePrebuilt = async () => {
    try {
      const res = await fetch('/api/default-squads');
      const defaultSquads = await res.json();
      emit('create-room', {
        playerName: playerName || 'Player',
        playerToken,
        geminiKey: '',
        teams: defaultSquads,
        mode: 'prebuilt',
        config: buildConfig(),
      });
    } catch {
      toast('Failed to load IPL 2026 squads', 'error');
    }
  };

  const assignedNames = useMemo(() => {
    const set = new Set();
    Object.values(manualTeams).forEach(arr => arr.forEach(n => set.add(n)));
    return set;
  }, [manualTeams]);

  const filteredPlayers = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    return playersCatalog
      .filter(p => !q || `${p.name} ${p.role} ${(p.traits || []).join(' ')}`.toLowerCase().includes(q))
      .slice(0, 45);
  }, [playersCatalog, manualSearch]);

  const addPlayerToManual = (name) => {
    setManualTeams(prev => {
      const cur = prev[activeManualTeam] || [];
      if (cur.includes(name) || assignedNames.has(name)) return prev;
      return { ...prev, [activeManualTeam]: [...cur, name] };
    });
  };

  const removePlayerFromManual = (team, name) => {
    setManualTeams(prev => ({ ...prev, [team]: (prev[team] || []).filter(n => n !== name) }));
  };

  const handleAutofill15 = () => {
    const available = playersCatalog.filter(p => !assignedNames.has(p.name));
    setManualTeams(prev => {
      const cur = [...(prev[activeManualTeam] || [])];
      while (cur.length < 15 && available.length > 0) cur.push(available.shift().name);
      return { ...prev, [activeManualTeam]: cur };
    });
  };

  const readyTeamsCount = Object.values(manualTeams).filter(arr => arr.length >= 11).length;

  const handleCreateManualRoom = () => {
    const validTeams = {};
    for (const [team, list] of Object.entries(manualTeams)) {
      if (list.length >= 11) validTeams[team] = list;
    }
    if (Object.keys(validTeams).length < 2) {
      return toast('Build at least 2 teams with 11+ players each', 'error');
    }
    emit('create-room', {
      playerName: playerName || 'Player',
      playerToken,
      geminiKey: '',
      teams: validTeams,
      mode: 'manual',
      config: buildConfig(),
    });
  };

  return (
    <div className="section">
      <div className="section-header">
        <div className="step-badge">1</div>
        <div>
          <h2>Create Room — Customize Rules &amp; Choose Mode</h2>
          <p className="section-desc">Configure overs, auction purse, overseas limits, and Impact Sub rules, then pick how you want to set up teams.</p>
        </div>
      </div>

      <div className="room-config-panel">
        <div className="rc-field">
          <label htmlFor="cfgOvers">Overs / Innings</label>
          <select id="cfgOvers" className="tactic-select" value={maxOvers} onChange={e => setMaxOvers(Number(e.target.value))}>
            <option value={5}>5 Overs (Super Blitz)</option>
            <option value={10}>10 Overs (T10)</option>
            <option value={15}>15 Overs</option>
            <option value={20}>20 Overs (T20 / IPL)</option>
          </select>
        </div>
        <div className="rc-field">
          <label htmlFor="cfgPurse">Auction Purse (₹ Cr)</label>
          <input id="cfgPurse" type="number" min={20} max={500} step={5} className="tactic-select" value={purseCr} onChange={e => setPurseCr(Number(e.target.value))} />
        </div>
        <div className="rc-field">
          <label htmlFor="cfgSquadSize">Auction Squad Size</label>
          <select id="cfgSquadSize" className="tactic-select" value={squadSize} onChange={e => setSquadSize(e.target.value)}>
            <option value="13-15">13–15 (Quick)</option>
            <option value="15-18">15–18 (Standard)</option>
            <option value="18-25">18–25 (Official IPL)</option>
          </select>
        </div>
        <div className="rc-field">
          <label htmlFor="cfgMaxOsXI">Max Overseas (XI)</label>
          <select id="cfgMaxOsXI" className="tactic-select" value={maxOverseasXI} onChange={e => setMaxOverseasXI(Number(e.target.value))}>
            <option value={4}>4 (Official IPL)</option>
            <option value={5}>5 Overseas</option>
            <option value={11}>Unlimited</option>
          </select>
        </div>
        <div className="rc-field">
          <label htmlFor="cfgMaxOsSquad">Max Overseas (Auction)</label>
          <select id="cfgMaxOsSquad" className="tactic-select" value={maxOverseas} onChange={e => setMaxOverseas(Number(e.target.value))}>
            <option value={6}>6 Overseas</option>
            <option value={8}>8 (Official IPL)</option>
            <option value={12}>12 Overseas</option>
          </select>
        </div>
        <div className="rc-field">
          <label htmlFor="cfgImpactSub">Impact Sub Rule</label>
          <select id="cfgImpactSub" className="tactic-select" value={String(impactSubEnabled)} onChange={e => setImpactSubEnabled(e.target.value === 'true')}>
            <option value="true">Enabled (1 / Team)</option>
            <option value="false">Disabled</option>
          </select>
        </div>
      </div>

      <div className="create-mode-grid">
        <div className="mode-card">
          <div className="mode-icon">🔨</div>
          <h3>Live Multiplayer Auction</h3>
          <p className="section-desc">Official IPL Auction rules: ₹{purseCr} Cr purse, {squadSize} squad, max {maxOverseas} overseas ({maxOverseasXI} in XI), Pass-to-Hammer clock, Synergy Previews &amp; AI franchises.</p>
          <button className="btn btn-primary" onClick={handleModeAuction}>Start Auction Room →</button>
        </div>

        <div className="mode-card">
          <div className="mode-icon">🏏</div>
          <h3>Prebuilt IPL 2026 Teams</h3>
          <p className="section-desc">Jump straight into team selection and match day using all 10 official IPL 2026 squads.</p>
          <button className="btn btn-secondary" onClick={handleModePrebuilt}>Use Prebuilt Squads →</button>
        </div>

        <div className="mode-card">
          <div className="mode-icon">🔍</div>
          <h3>Build Teams Manually</h3>
          <p className="section-desc">Search our curated IPL player database to assemble custom rosters for 2+ teams.</p>
          <button className="btn btn-secondary" onClick={() => setShowManual(s => !s)}>
            {showManual ? 'Hide Team Builder' : 'Open Team Builder →'}
          </button>
        </div>
      </div>

      {showManual && (
        <div className="manual-builder">
          <div className="manual-builder-header">
            <h3>🔍 Manual Squad Builder</h3>
            <div className="manual-team-selector">
              <label htmlFor="manualTeamSelect" className="dim">Active Team:</label>
              <select
                id="manualTeamSelect"
                className="tactic-select"
                value={activeManualTeam}
                onChange={e => {
                  const t = e.target.value;
                  setActiveManualTeam(t);
                  setManualTeams(prev => (prev[t] ? prev : { ...prev, [t]: [] }));
                }}
              >
                {MANUAL_TEAMS_LIST.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <button className="btn btn-secondary btn-small" onClick={handleAutofill15}>⚡ Autofill 15</button>
            </div>
          </div>

          <div className="manual-builder-grid">
            <div className="manual-search-pane">
              <input
                type="text"
                className="search-input"
                style={{ width: '100%' }}
                placeholder="Search IPL players by name, role, or trait (e.g. Bumrah, WK, Destroyer)..."
                value={manualSearch}
                onChange={e => setManualSearch(e.target.value)}
              />
              <div className="manual-search-results">
                {filteredPlayers.map(p => {
                  const taken = assignedNames.has(p.name);
                  return (
                    <div key={p.id} className={`manual-player-row ${taken ? 'taken' : ''}`}>
                      <span>
                        <strong>{p.name}</strong>{p.overseas ? ' ✈️' : ''} <span className={`role-tag ${p.role}`}>{p.role}</span>
                      </span>
                      <button className="btn btn-secondary btn-small" disabled={taken} onClick={() => addPlayerToManual(p.name)}>
                        {taken ? 'Added' : '+ Add'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="manual-rosters-pane">
              <h4>Custom Teams ({readyTeamsCount} ready with 11+ players)</h4>
              {Object.entries(manualTeams).map(([team, list]) => (
                <div key={team} className={`manual-team-box ${team === activeManualTeam ? 'active' : ''}`}>
                  <div className="manual-team-box-head">
                    <strong>{team}</strong>
                    <span className="dim">{list.length} players</span>
                  </div>
                  <div className="manual-chip-wrap">
                    {list.length === 0 ? <span className="dim">No players added yet</span> : list.map(name => (
                      <span key={name} className="manual-chip">
                        {name}
                        <button onClick={() => removePlayerFromManual(team, name)}>×</button>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-primary btn-lg" onClick={handleCreateManualRoom}>Create Room with Custom Teams →</button>
          </div>
        </div>
      )}
    </div>
  );
}
