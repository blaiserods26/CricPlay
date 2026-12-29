import React, { useEffect, useMemo, useState } from 'react';
import { useGame } from '../context/GameContext';
import { TraitPill } from '../components/TraitPill';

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

function MiniScoutBars({ dna }) {
  const showBowl = dna.role === 'BOWL';
  const src = showBowl
    ? [['WKT', dna.stats.bowl.wkt, '#ce93d8'], ['ECN', dna.stats.bowl.ecn, '#ce93d8'], ['DTH', dna.stats.bowl.dth, '#ce93d8'], ['VAR', dna.stats.bowl.var, '#ce93d8']]
    : dna.role === 'AR'
      ? [['PWR', dna.stats.bat.pwr, '#ffb74d'], ['CON', dna.stats.bat.con, '#ffb74d'], ['WKT', dna.stats.bowl.wkt, '#ce93d8'], ['ECN', dna.stats.bowl.ecn, '#ce93d8']]
      : [['PWR', dna.stats.bat.pwr, '#ffb74d'], ['CON', dna.stats.bat.con, '#ffb74d'], ['PLC', dna.stats.bat.plc, '#4fc3f7'], ['CLT', dna.stats.bat.clt, '#66bb6a']];

  return (
    <div className="sb-mini-bars">
      {src.map(([k, v, c]) => (
        <div key={k} className="sb-mbar">
          <div className="sb-mbar-top"><span>{k}</span><strong>{v}</strong></div>
          <div className="stat-track"><div className="stat-fill" style={{ width: `${v}%`, background: c }} /></div>
        </div>
      ))}
    </div>
  );
}

export function SquadBuildScreen() {
  const {
    mySquad, myXI, setMyXI, myImpact, setMyImpact, squadAnalysis,
    squadSubmitted, setSquadSubmitted, roomConfig, getPlayerDna, emit, toast,
  } = useGame();

  const [roleFilter, setRoleFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [xiList, setXiList] = useState([]);
  const [impList, setImpList] = useState([]);
  const [dragIdx, setDragIdx] = useState(null);

  const squadObjs = useMemo(
    () => mySquad.map((name, i) => ({ id: 'p' + i, name, dna: getPlayerDna(name) })),
    [mySquad, getPlayerDna]
  );

  // Hydrate when rejoining saved squad build
  useEffect(() => {
    if (squadObjs.length && xiList.length === 0 && myXI.length > 0) {
      setXiList(myXI.map(n => squadObjs.find(p => p.name === n)).filter(Boolean));
      setImpList(myImpact.map(im => squadObjs.find(p => p.name === im.name)).filter(Boolean));
    }
  }, [squadObjs, myXI, myImpact, xiList.length]);

  const maxOsXI = roomConfig?.maxOverseasXI ?? 4;
  const osInXI = xiList.filter(p => p.dna.overseas).length;
  const wkInXI = xiList.filter(p => p.dna.isWK).length;
  const bowlInXI = xiList.filter(p => isBowlerDna(p.dna)).length;
  const syns = computeXiSynergies(xiList);

  const filteredPool = useMemo(() => {
    const q = search.trim().toLowerCase();
    return squadObjs.filter(p => {
      if (roleFilter !== 'ALL' && p.dna.role !== roleFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.dna.role} ${p.dna.bowlStyle} ${(p.dna.traits || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [squadObjs, roleFilter, search]);

  const addToXI = (p) => {
    if (xiList.length >= 11) return toast('Playing XI is full (11/11)', 'error');
    if (p.dna.overseas && osInXI >= maxOsXI) return toast(`Room Rule: Max ${maxOsXI} Overseas players in Playing XI`, 'error');
    setXiList(prev => [...prev, p]);
  };

  const addToImp = (p) => {
    if (impList.length >= 3) return toast('Impact Subs full (3/3)', 'error');
    if (p.dna.overseas && osInXI >= maxOsXI) return toast(`Room Rule: Cannot use Overseas Impact Sub with ${maxOsXI} Overseas in XI`, 'error');
    setImpList(prev => [...prev, p]);
  };

  const removePlayer = (id) => {
    setXiList(prev => prev.filter(x => x.id !== id));
    setImpList(prev => prev.filter(x => x.id !== id));
  };

  const moveXI = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= xiList.length) return;
    setXiList(prev => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleDrop = (targetIdx) => {
    if (dragIdx === null || dragIdx === targetIdx) return;
    setXiList(prev => {
      const next = [...prev];
      const [moved] = next.splice(dragIdx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
    setDragIdx(null);
  };

  const handleAutofill = () => {
    const nextXI = [];
    const nextImp = [];
    let osCount = 0;
    const used = new Set();
    for (const p of squadObjs) {
      if (nextXI.length >= 11) break;
      if (p.dna.overseas && osCount >= maxOsXI) continue;
      nextXI.push(p);
      used.add(p.id);
      if (p.dna.overseas) osCount++;
    }
    for (const p of squadObjs) {
      if (nextImp.length >= 3) break;
      if (used.has(p.id)) continue;
      if (osCount >= maxOsXI && p.dna.overseas) continue;
      nextImp.push(p);
      used.add(p.id);
    }
    setXiList(nextXI);
    setImpList(nextImp);
  };

  const handleSubmit = () => {
    if (xiList.length !== 11) return toast('Select exactly 11 players for XI', 'error');
    if (osInXI > maxOsXI) return toast(`Room Rule: Max ${maxOsXI} Overseas players allowed in Playing XI`, 'error');
    const xiNames = xiList.map(p => p.name);
    const impactObjs = impList.map(p => ({ name: p.name, role: 'batting' }));
    setMyXI(xiNames);
    setMyImpact(impactObjs);
    emit('submit-squad', { xi: xiNames, impact: impactObjs });
    setSquadSubmitted(true);
  };

  const phaseTitle = (i) =>
    i === 0 ? 'Powerplay Openers (#1–2)'
      : i === 2 ? 'Middle Order (#3–5)'
      : i === 5 ? 'Finishers & All-Rounders (#6–7)'
      : i === 7 ? 'Bowling Attack (#8–11)' : null;

  return (
    <div className="section">
      <div className="section-header" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div className="step-badge">3</div>
          <div>
            <h2>Build Your Playing XI &amp; Batting Order</h2>
            <p className="section-desc">Compare player stats &amp; hover traits, drag or use ↑/↓ to set batting order. IPL Rule: Max {maxOsXI} Overseas in XI.</p>
          </div>
        </div>
        {!squadSubmitted && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn btn-secondary" onClick={handleAutofill}>⚡ Auto Fill (IPL Legal)</button>
            <button className="btn btn-primary" onClick={handleSubmit}>Lock Squad &amp; Ready Up ✓</button>
          </div>
        )}
      </div>

      <div className="sb-compliance-bar">
        <span className="cpill ok">{roomConfig?.maxOvers || 20} Overs</span>
        <span className={`cpill ${xiList.length === 11 ? 'ok' : 'warn'}`}>XI: {xiList.length}/11</span>
        <span className={`cpill ${impList.length === 3 ? 'ok' : 'warn'}`}>Impact: {impList.length}/3</span>
        <span className={`cpill ${osInXI <= maxOsXI ? 'ok' : 'bad'}`}>✈️ Overseas in XI: {osInXI}/{maxOsXI}</span>
        <span className={`cpill ${wkInXI >= 1 ? 'ok' : 'warn'}`}>🧤 WK: {wkInXI}</span>
        <span className={`cpill ${bowlInXI >= 5 ? 'ok' : 'warn'}`}>⚾ Bowlers: {bowlInXI}/5+</span>
        {syns.map(s => <TraitPill key={s} code={s} categoryHint="synergy" />)}
      </div>

      {squadAnalysis && (
        <div className="squad-analysis-box">
          <strong>Squad Analysis:</strong>
          {(squadAnalysis.strengths || []).map((s, i) => <span key={i} className="an-good">✓ {s}</span>)}
          {(squadAnalysis.weaknesses || []).map((w, i) => <span key={i} className="an-warn">⚠ {w}</span>)}
        </div>
      )}

      <div className="sb-warroom-grid">
        <div className="va-card">
          <div className="sb-pool-controls">
            <div className="sb-role-filters">
              {['ALL', 'BAT', 'WK', 'AR', 'BOWL'].map(role => (
                <button
                  key={role}
                  className={`tactic-btn ${roleFilter === role ? 'active' : ''}`}
                  onClick={() => setRoleFilter(role)}
                >
                  {role}
                </button>
              ))}
            </div>
            <input
              type="text"
              className="search-input"
              placeholder="Search player or trait..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <div className="sb-scout-grid">
            {filteredPool.map(p => {
              const inXi = xiList.some(x => x.id === p.id);
              const inImp = impList.some(x => x.id === p.id);
              const osImpBlocked = !inXi && !inImp && p.dna.overseas && osInXI >= maxOsXI;
              return (
                <div key={p.id} className={`sb-scout-card${inXi ? ' in-xi' : ''}${inImp ? ' in-imp' : ''}`}>
                  <div className="sb-card-top">
                    <strong>{p.name}{p.dna.overseas ? ' ✈️' : ''}</strong>
                    <span className={`role-tag ${p.dna.role}`}>{p.dna.role}</span>
                  </div>
                  <div className="dim" style={{ margin: '2px 0 5px' }}>{p.dna.hand} • {p.dna.bowlStyle}</div>
                  <div className="pill-wrap">
                    {(p.dna.traits || []).map(t => (
                      <TraitPill key={t} code={t} categoryHint={p.dna.role === 'BOWL' ? 'bowl' : 'bat'} />
                    ))}
                  </div>
                  <MiniScoutBars dna={p.dna} />
                  <div className="sb-card-actions">
                    {!inXi && !inImp ? (
                      <>
                        <button className="btn btn-primary btn-small" style={{ flex: 1 }} onClick={() => addToXI(p)}>+ XI</button>
                        <button
                          className="btn btn-secondary btn-small"
                          disabled={osImpBlocked}
                          title={osImpBlocked ? `Max ${maxOsXI} Overseas in XI blocks Overseas Impact Sub` : ''}
                          onClick={() => addToImp(p)}
                        >
                          + Impact
                        </button>
                      </>
                    ) : (
                      <button className="btn btn-secondary btn-small" style={{ flex: 1 }} onClick={() => removePlayer(p.id)}>
                        Remove ({inXi ? 'XI' : 'IMP'})
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="va-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h3 className="va-card-title" style={{ margin: 0 }}>🏏 Batting Order (#1–#11 • Drag or ↑/↓)</h3>
            <span className="dim">{xiList.length}/11</span>
          </div>

          <div>
            {Array.from({ length: 11 }).map((_, i) => {
              const sep = phaseTitle(i);
              const pl = xiList[i];
              return (
                <React.Fragment key={i}>
                  {sep && <div className="sb-phase-sep">{sep}</div>}
                  {pl ? (
                    <div
                      className={`sb-xi-row ${dragIdx === i ? 'dragging' : ''}`}
                      draggable
                      onDragStart={() => setDragIdx(i)}
                      onDragEnd={() => setDragIdx(null)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDrop(i)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                        <span className="slot-number">{i + 1}</span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.86rem', fontWeight: 700 }}>
                            {pl.name}{pl.dna.overseas ? ' ✈️' : ''} <span className={`role-tag ${pl.dna.role}`}>{pl.dna.role}</span>
                          </div>
                          <div className="pill-wrap" style={{ margin: '2px 0 0' }}>
                            {(pl.dna.traits || []).map(t => (
                              <TraitPill key={t} code={t} categoryHint={pl.dna.role === 'BOWL' ? 'bowl' : 'bat'} />
                            ))}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                        <button className="tactic-btn" disabled={i === 0} onClick={() => moveXI(i, -1)}>↑</button>
                        <button className="tactic-btn" disabled={i === xiList.length - 1} onClick={() => moveXI(i, 1)}>↓</button>
                        <button className="tactic-btn" style={{ color: '#ff8a80' }} onClick={() => removePlayer(pl.id)}>×</button>
                      </div>
                    </div>
                  ) : (
                    <div className="lineup-slot empty">
                      <span className="slot-number">{i + 1}</span>
                      <span className="slot-empty-text">Empty Batting Slot</span>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '14px 0 8px' }}>
            <h3 className="va-card-title" style={{ margin: 0 }}>🔄 Impact Subs ({impList.length}/3)</h3>
            <span className="dim">
              {roomConfig?.impactSubEnabled === false
                ? 'Disabled for this room'
                : osInXI >= maxOsXI
                  ? `${maxOsXI} OS in XI → Indian Subs only`
                  : 'Overseas Impact Sub eligible'}
            </span>
          </div>

          <div>
            {Array.from({ length: 3 }).map((_, i) => {
              const pl = impList[i];
              if (!pl) {
                return (
                  <div key={i} className="lineup-slot empty">
                    <span className="slot-number">{i + 1}</span>
                    <span className="slot-empty-text">Empty Impact Slot</span>
                  </div>
                );
              }
              const blocked = pl.dna.overseas && osInXI >= maxOsXI;
              return (
                <div key={pl.id} className="sb-xi-row" style={{ borderColor: blocked ? '#ef5350' : 'rgba(186,104,200,0.45)' }}>
                  <div>
                    <strong style={{ color: '#ce93d8' }}>IMP {i + 1}:</strong> {pl.name}{pl.dna.overseas ? ' ✈️' : ''}{' '}
                    <span className={`role-tag ${pl.dna.role}`}>{pl.dna.role}</span>
                    {blocked && <span style={{ color: '#ef5350', fontSize: '0.74rem' }}> (Blocked: {maxOsXI} OS in XI)</span>}
                  </div>
                  <button className="tactic-btn" style={{ color: '#ff8a80' }} onClick={() => removePlayer(pl.id)}>×</button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {squadSubmitted && (
        <div className="waiting-others">
          <div className="spinner" />
          <p>Waiting for other players to finalize squads...</p>
        </div>
      )}
    </div>
  );
}
