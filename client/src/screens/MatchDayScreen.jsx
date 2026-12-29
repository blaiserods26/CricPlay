import React, { useState } from 'react';
import { useGame } from '../context/GameContext';
import { TournamentHub } from '../components/TournamentHub';
import { TraitPill } from '../components/TraitPill';
import { FieldPitchSvgs } from '../components/FieldPitchSvgs';

function StatBars({ statsObj, color }) {
  if (!statsObj) return null;
  return (
    <>
      {Object.entries(statsObj).map(([k, v]) => (
        <div key={k} className="stat-bar-row">
          <span className="stat-code">{k.toUpperCase()}</span>
          <div className="stat-track"><div className="stat-fill" style={{ width: `${v}%`, background: color }} /></div>
          <strong className="stat-num">{v}</strong>
        </div>
      ))}
    </>
  );
}

export function MatchDayScreen() {
  const {
    matchPhase, tossData, waitingToss, setWaitingToss,
    myTeam, mySquad, myXI, setMyXI, myImpact, getPlayerDna, isHost,
    liveMatch, quickPrompt, setQuickPrompt,
    breakData, waitingImpact, setWaitingImpact,
    resultData, punditDesk, tournamentWinner, emit,
  } = useGame();

  const [scTab, setScTab] = useState('comm');
  const [subIn, setSubIn] = useState('');
  const [subOut, setSubOut] = useState(myXI[0] || '');

  const pillClass = (p) => (p === '4' ? 'four' : p === '6' ? 'six' : p === 'W' ? 'wicket' : p === '0' ? 'dot' : '');

  const swapTossLineup = (slotIdx, newName) => {
    const next = [...myXI];
    const oldName = next[slotIdx];
    if (oldName === newName) return;
    const existingIdx = next.indexOf(newName);
    if (existingIdx >= 0) {
      next[slotIdx] = newName;
      next[existingIdx] = oldName;
    } else {
      next[slotIdx] = newName;
    }
    setMyXI(next);
  };

  const handleConfirmTossLineup = () => {
    emit('update-lineup', { xi: myXI, impact: myImpact });
    emit('confirm-lineup');
    setWaitingToss(true);
  };

  const handleConfirmImpact = () => {
    const targetOut = subOut || myXI[0];
    if (subIn && targetOut) {
      emit('activate-impact', { subIn, subOut: targetOut });
      setMyXI(prev => prev.map(n => (n === targetOut ? subIn : n)));
    }
    emit('confirm-impact');
    setWaitingImpact(true);
  };

  const isBatting = myTeam && myTeam === liveMatch.battingTeam;
  const isBowling = myTeam && myTeam === liveMatch.bowlingTeam;
  const startingOs = myXI.filter(n => getPlayerDna(n).overseas).length;
  const sc = liveMatch.scorecard;

  return (
    <div className="match-layout">
      <TournamentHub />

      <div className="match-main">
        {/* ═══ TOSS ═══ */}
        {matchPhase === 'toss' && tossData && (
          <div className="match-phase">
            <div className="toss-card">
              <h2>{tossData.match.label || `Match ${tossData.match.num}`}: {tossData.match.teamA} vs {tossData.match.teamB}</h2>
              <p className="match-venue">🏟️ {tossData.match.ground}</p>
              {tossData.venue && (
                <div className="venue-report">
                  Pitch: <strong>{tossData.venue.pitchType.toUpperCase()}</strong> • Par: <strong>{tossData.venue.parScore}</strong> • Dew Chance: <strong>{Math.round(tossData.venue.dewChance * 100)}%</strong>
                </div>
              )}
              <div className="toss-result">
                {tossData.awaitingDecision
                  ? `${tossData.toss.winner} won the toss! Waiting for decision (10s)...`
                  : `${tossData.toss.winner} won the toss and elected to ${tossData.toss.decision}`}
              </div>

              {tossData.awaitingDecision && tossData.toss.winner === myTeam && (
                <div className="toss-decision-btns">
                  <button className="btn btn-primary" onClick={() => emit('toss:decide', { decision: 'bat' })}>🏏 Elect to Bat</button>
                  <button className="btn btn-secondary" onClick={() => emit('toss:decide', { decision: 'bowl' })}>⚾ Elect to Bowl</button>
                </div>
              )}

              {!tossData.awaitingDecision && (tossData.match.teamA === myTeam || tossData.match.teamB === myTeam) && !waitingToss && (
                <div className="lineup-edit">
                  <h3>📝 Adjust Your XI (Post-Toss)</h3>
                  <p className="section-desc">Swap players based on toss result &amp; conditions</p>
                  <div className="lineup-slots">
                    {myXI.map((name, i) => (
                      <div key={i} className="lineup-slot filled" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                        <span className="slot-number">{i + 1}</span>
                        <select
                          className="tactic-select"
                          style={{ flex: 1 }}
                          value={name}
                          onChange={e => swapTossLineup(i, e.target.value)}
                        >
                          {mySquad.map(pName => <option key={pName} value={pName}>{pName}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>
                  <button className="btn btn-primary" onClick={handleConfirmTossLineup}>Confirm Lineup</button>
                </div>
              )}

              {waitingToss && (
                <div className="waiting-others">
                  <div className="spinner" />
                  <p>Waiting for opponent to confirm lineup...</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══ LIVE BROADCAST ═══ */}
        {matchPhase === 'live' && (
          <div className="match-phase">
            {/* Top Scorebug */}
            <div className="va-scorebug">
              <div>
                <div className="innings-label" style={{ marginBottom: 4 }}>
                  {liveMatch.inningsNum === 1 ? '1st' : '2nd'} Innings — {liveMatch.battingTeam} batting
                </div>
                <div className="scoreboard compact">
                  <div className="score-team">
                    <div className="st-name">{liveMatch.battingTeam}</div>
                    <div className="st-score">{liveMatch.runs}/{liveMatch.wickets}</div>
                    <div className="st-overs">{liveMatch.overs} ov</div>
                  </div>
                  <div className="score-vs">vs</div>
                  <div className="score-team">
                    <div className="st-name">{liveMatch.bowlingTeam}</div>
                    <div className="st-score">{liveMatch.target ? `Target: ${liveMatch.target}` : 'Bowling'}</div>
                    <div className="st-overs">{liveMatch.venue?.shortName || ''}</div>
                  </div>
                </div>
              </div>

              <div className="scorebug-right">
                <div className="live-controls-right">
                  {liveMatch.isPaused && <span className="paused-badge">⏸ Paused by {liveMatch.pausedBy}</span>}
                  <button
                    className={`btn btn-small ${liveMatch.isPaused ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => emit('match:toggle-pause')}
                  >
                    {liveMatch.isPaused ? '▶ Resume' : '⏸ Pause'}
                  </button>
                  {isHost && (
                    <div className="host-speed-bar">
                      {[['0.5x', '0.5x'], ['1x', '1x'], ['2x', '⏩ 2x'], ['over', 'Over'], ['instant', 'Skip']].map(([val, lbl]) => (
                        <button
                          key={val}
                          className={`speed-btn ${liveMatch.speedMode === val ? 'active' : ''}`}
                          onClick={() => emit('speed:set', { speedMode: val })}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="this-over-row">
                  <span className="dim">THIS OVER:</span>
                  <span>
                    {liveMatch.thisOverPills.map((p, i) => (
                      <span key={i} className={`ball mini ${pillClass(p)}`}>{p}</span>
                    ))}
                  </span>
                </div>
              </div>
            </div>

            {/* Win Probability */}
            <div className="win-probability-container">
              <div className="win-prob-label">Venue-Calibrated Win Probability</div>
              <div className="win-prob-bar-wrapper">
                <div className="win-prob-bar batting-team-bar" style={{ width: `${liveMatch.winProbability.batting}%` }} />
                <div className="win-prob-bar bowling-team-bar" style={{ width: `${liveMatch.winProbability.bowling}%` }} />
              </div>
              <div className="win-prob-percentages">
                <span id="winProbBattingText">{liveMatch.battingTeam} {liveMatch.winProbability.batting}%</span>
                <span id="winProbBowlingText">{liveMatch.winProbability.bowling}% {liveMatch.bowlingTeam}</span>
              </div>
            </div>

            {/* Milestone Banner */}
            {liveMatch.milestones.length > 0 && (
              <div className="milestone-banner">🌟 {liveMatch.milestones.map(m => m.label).join(' • ')}</div>
            )}

            {/* 3s Bowler / 5s Batter Quick Decision Banner */}
            {quickPrompt && (
              <div className="quick-decision-banner">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong>{quickPrompt.type === 'bowler' ? '⚾ Select Next Bowler' : '🏏 Wicket! Choose Next Batter'}</strong>
                  <span className="qd-timer">{quickPrompt.sec}s</span>
                </div>
                <div className="qd-btn-wrap">
                  {quickPrompt.type === 'bowler'
                    ? quickPrompt.items.map(b => (
                      <button
                        key={b.id}
                        className="tactic-btn"
                        onClick={() => {
                          emit('bowler:queue', { bowlerId: b.id, bowlingPlan: liveMatch.tactics.bowlingPlan || 'AUTO' });
                          setQuickPrompt(null);
                        }}
                      >
                        {b.name} <span className="dim">({b.oversBowled}/{b.maxOvers} ov)</span>
                      </button>
                    ))
                    : quickPrompt.items.map(b => (
                      <button
                        key={b.id}
                        className={`tactic-btn ${b.id === quickPrompt.currentIncomingId ? 'active' : ''}`}
                        onClick={() => {
                          emit('batter:select', { batterId: b.id });
                          setQuickPrompt(null);
                        }}
                      >
                        {b.name} <span className={`role-tag ${b.role}`}>{b.role}</span>
                      </button>
                    ))}
                </div>
              </div>
            )}

            {/* Captaincy Command Bar (Immediately Below Scoreboard) */}
            {(isBatting || isBowling) && (
              <div className="captaincy-panel captaincy-top-bar">
                <div className="captaincy-top-head">
                  <h3 className="va-card-title" style={{ margin: 0 }}>🎯 Captaincy Controls</h3>
                  <span className="dim">Live impact on next delivery</span>
                </div>

                {isBatting && (
                  <div className="tactic-stack">
                    <div className="dim">Batting Intent</div>
                    <div className="tactic-btn-row">
                      {[['CONSOLIDATE', '🛡️ Consolidate'], ['BALANCED', '⚖️ Balanced'], ['ATTACK', '🔥 Attack']].map(([val, lbl]) => (
                        <button
                          key={val}
                          className={`tactic-btn ${liveMatch.tactics.battingIntent === val ? 'active' : ''}`}
                          onClick={() => emit('tactic:update', { battingIntent: val })}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {isBowling && (
                  <div className="bowling-top-grid">
                    <div className="bowling-ctrl-group">
                      <div className="dim">Bowling Intent</div>
                      <div className="tactic-btn-row">
                        {[['CONTAIN', 'Contain'], ['BALANCED', 'Balanced'], ['STRIKE', 'Strike']].map(([val, lbl]) => (
                          <button
                            key={val}
                            className={`tactic-btn ${liveMatch.tactics.bowlingIntent === val ? 'active' : ''}`}
                            onClick={() => emit('tactic:update', { bowlingIntent: val })}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="bowling-ctrl-group">
                      <div className="dim">Field Setup Preset</div>
                      <div className="tactic-btn-grid">
                        {[['ATTACKING', 'Attacking'], ['RING', 'Ring'], ['BOUNDARY_RIDERS', 'Boundary'], ['LEG_SIDE_TRAP', 'Leg Trap']].map(([val, lbl]) => (
                          <button
                            key={val}
                            className={`tactic-btn ${liveMatch.tactics.fieldPreset === val ? 'active' : ''}`}
                            onClick={() => emit('tactic:update', { fieldPreset: val })}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="bowling-ctrl-group">
                      <div className="dim">Next Over Bowler &amp; Plan</div>
                      <div className="bowling-select-row">
                        <select
                          className="tactic-select full"
                          onChange={e => {
                            if (e.target.value) emit('bowler:queue', { bowlerId: e.target.value, bowlingPlan: liveMatch.tactics.bowlingPlan || 'AUTO' });
                          }}
                        >
                          <option value="">Auto Next Bowler</option>
                          {liveMatch.eligibleBowlers.map(b => (
                            <option key={b.id} value={b.id}>Queue: {b.name}</option>
                          ))}
                        </select>
                        <select
                          className="tactic-select full"
                          value={liveMatch.tactics.bowlingPlan || 'AUTO'}
                          onChange={e => emit('tactic:update', { bowlingPlan: e.target.value })}
                        >
                          <option value="AUTO">Plan: Auto</option>
                          <option value="ATTACK_STUMPS">Attack Stumps</option>
                          <option value="WIDE_YORKERS">Wide Yorkers</option>
                          <option value="PACE_OFF">Pace Off</option>
                          <option value="SHORT">Short Ball</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3-Column Broadcast Arena */}
            <div className="va-arena-grid">
              {/* LEFT: Batters */}
              <div className="va-card">
                <h3 className="va-card-title">🏏 At The Crease</h3>
                {liveMatch.striker && (
                  <div className="player-dna-block">
                    <div className="dna-header">
                      <strong>{liveMatch.striker.name}* <span className="dim">({liveMatch.strikerDna?.hand || 'RHB'})</span></strong>
                      <span className="dna-score gold">{liveMatch.striker.runs}({liveMatch.striker.balls})</span>
                    </div>
                    <div className="pill-wrap">
                      {(liveMatch.strikerDna?.traits || []).map(t => <TraitPill key={t} code={t} categoryHint="bat" />)}
                    </div>
                    <StatBars statsObj={liveMatch.strikerDna?.stats?.bat} color="#38bdf8" />
                  </div>
                )}

                {liveMatch.nonStriker && (
                  <div className="player-dna-block secondary">
                    <div className="dna-header">
                      <strong>{liveMatch.nonStriker.name} <span className="dim">({liveMatch.nonStrikerDna?.hand || 'RHB'})</span></strong>
                      <span className="dna-score">{liveMatch.nonStriker.runs}({liveMatch.nonStriker.balls})</span>
                    </div>
                    <div className="pill-wrap">
                      {(liveMatch.nonStrikerDna?.traits || []).map(t => <TraitPill key={t} code={t} categoryHint="bat" />)}
                    </div>
                    <StatBars statsObj={liveMatch.nonStrikerDna?.stats?.bat} color="#4fc3f7" />
                  </div>
                )}

                <div className="synergies-block">
                  <div className="dim" style={{ marginBottom: 6 }}>ACTIVE SYNERGIES (hover for details)</div>
                  <div className="pill-wrap">
                    {liveMatch.activeSynergies.length > 0
                      ? liveMatch.activeSynergies.map(s => <TraitPill key={s.id} code={s.id} categoryHint="synergy" />)
                      : <span className="dim">No active synergy right now</span>}
                  </div>
                </div>
              </div>

              {/* CENTER: Odds, SVGs, Reactions & Scorecard */}
              <div className="va-card">
                <h3 className="va-card-title">📊 Next-Ball Outcome Chances (Trait-Adjusted)</h3>
                {liveMatch.nextBallOdds && (
                  <>
                    <div className="odds-bar-seg">
                      <div style={{ width: `${liveMatch.nextBallOdds.dot}%`, background: '#394968' }}>0: {liveMatch.nextBallOdds.dot}%</div>
                      <div style={{ width: `${liveMatch.nextBallOdds.rotate}%`, background: '#2e7d32' }}>1-3: {liveMatch.nextBallOdds.rotate}%</div>
                      <div style={{ width: `${liveMatch.nextBallOdds.four}%`, background: '#0288d1' }}>4: {liveMatch.nextBallOdds.four}%</div>
                      <div style={{ width: `${liveMatch.nextBallOdds.six}%`, background: '#ef6c00' }}>6: {liveMatch.nextBallOdds.six}%</div>
                      <div style={{ width: `${liveMatch.nextBallOdds.wkt}%`, background: '#c62828' }}>W: {liveMatch.nextBallOdds.wkt}%</div>
                    </div>
                    <div className="odds-impacts">
                      {(liveMatch.nextBallOdds.impacts || []).map((imp, idx) => (
                        <span key={idx} className={`odds-chip ${imp.good ? 'good' : 'bad'}`}>
                          <strong>{imp.label}:</strong> {imp.delta}
                        </span>
                      ))}
                    </div>
                  </>
                )}

                <FieldPitchSvgs
                  fieldPreset={liveMatch.tactics.fieldPreset || 'RING'}
                  wagonShots={liveMatch.wagonShots}
                  pitchPoints={liveMatch.pitchPoints}
                  lastPitchLength={liveMatch.lastPitchLength}
                  wormSeries={liveMatch.wormSeries}
                  manhattanSeries={liveMatch.manhattanSeries}
                />

                <div className="reaction-bar">
                  {['🔥', '🏏', '👏', '🤯', '🦆', '💀'].map(emoji => (
                    <button key={emoji} className="react-btn" onClick={() => emit('spectator:react', { emoji })}>{emoji}</button>
                  ))}
                  <span className="reaction-feed">{liveMatch.reactionFeed}</span>
                </div>

                <div className="sc-tabs">
                  <button className={`sc-tab ${scTab === 'comm' ? 'active' : ''}`} onClick={() => setScTab('comm')}>🎙️ Live Feed</button>
                  <button className={`sc-tab ${scTab === 'bat' ? 'active' : ''}`} onClick={() => setScTab('bat')}>🏏 Batting</button>
                  <button className={`sc-tab ${scTab === 'bowl' ? 'active' : ''}`} onClick={() => setScTab('bowl')}>⚾ Bowling</button>
                  <button className={`sc-tab ${scTab === 'fow' ? 'active' : ''}`} onClick={() => setScTab('fow')}>📉 FoW</button>
                </div>

                {scTab === 'comm' && (
                  <div className="commentary-feed">
                    {liveMatch.commentaryFeed.map(c => (
                      <div key={c.id} className={`ball-comm-row${c.isWicket ? ' is-wicket' : c.isBoundary ? ' is-boundary' : ''}`}>
                        <span className="comm-over">{c.over}</span>
                        <span className={`ball mini ${pillClass(c.pill)}`}>{c.pill}</span>
                        <span>{c.text}</span>
                      </div>
                    ))}
                  </div>
                )}

                {scTab === 'bat' && sc && (
                  <div id="scBat">
                    <table className="pts-table">
                      <thead><tr><th>Batter</th><th>Dismissal</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>
                      <tbody>
                        {sc.batting.filter(b => b.batted).map(b => (
                          <tr key={b.name}>
                            <td>{b.name}{b.dismissed ? '' : '*'}</td>
                            <td className="dim">{b.dismissalText}</td>
                            <td><strong>{b.runs}</strong></td>
                            <td>{b.balls}</td>
                            <td>{b.fours}</td>
                            <td>{b.sixes}</td>
                            <td>{b.strikeRate}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="dim" style={{ marginTop: 6 }}>
                      Extras: {sc.extras.total} (Wd {sc.extras.wides}, Nb {sc.extras.noBalls}, B {sc.extras.byes}, Lb {sc.extras.legByes})
                    </p>
                  </div>
                )}

                {scTab === 'bowl' && sc && (
                  <div id="scBowl">
                    <table className="pts-table">
                      <thead><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Econ</th></tr></thead>
                      <tbody>
                        {sc.bowling.map(bw => (
                          <tr key={bw.name}>
                            <td>{bw.name}</td>
                            <td>{bw.overs}</td>
                            <td>{bw.maidens}</td>
                            <td>{bw.runsConceded}</td>
                            <td><strong>{bw.wickets}</strong></td>
                            <td>{bw.economy}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {scTab === 'fow' && sc && (
                  <div className="fow-list">
                    {(sc.fallOfWickets || []).length > 0
                      ? sc.fallOfWickets.map((f, i) => <span key={i} className="fow-chip">{f.wicketNum}-{f.runs} ({f.batterName}, {f.overs})</span>)
                      : 'No wickets fallen yet.'}
                  </div>
                )}
              </div>

              {/* RIGHT: Current Bowler */}
              <div className="va-card">
                <h3 className="va-card-title">⚾ Current Bowler</h3>
                {liveMatch.bowler && (
                  <div className="player-dna-block">
                    <div className="dna-header">
                      <strong>{liveMatch.bowler.name}</strong>
                      <span className="dna-score purple">
                        {Math.floor(liveMatch.bowler.legalBalls / 6)}.{liveMatch.bowler.legalBalls % 6}-{liveMatch.bowler.maidens}-{liveMatch.bowler.runsConceded}-{liveMatch.bowler.wickets}
                      </span>
                    </div>
                    <div className="dim" style={{ marginBottom: 6 }}>
                      {liveMatch.bowlerDna?.bowlStyle || ''} • Composure {liveMatch.bowlerComposure}/100
                    </div>
                    <div className="pill-wrap">
                      {(liveMatch.bowlerDna?.traits || []).map(t => <TraitPill key={t} code={t} categoryHint="bowl" />)}
                    </div>
                    <StatBars statsObj={liveMatch.bowlerDna?.stats?.bowl} color="#ba68c8" />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ═══ INNINGS BREAK ═══ */}
        {matchPhase === 'break' && breakData && (
          <div className="match-phase">
            <div className="break-card">
              <h2>🔄 Innings Break</h2>
              <div className="break-score">{breakData.battingTeam}: {breakData.score}</div>
              {punditDesk.innings_break && (
                <div className="pundit-desk">
                  <strong>🎙️ Broadcast Desk ({punditDesk.innings_break.source === 'ai' ? 'Gemini AI' : 'Analyst'}):</strong> {punditDesk.innings_break.text}
                </div>
              )}
              {(breakData.battingTeam === myTeam || breakData.bowlingTeam === myTeam) && !waitingImpact && (
                <>
                  <div className="impact-activation">
                    <h3>Activate Impact Sub</h3>
                    <p className="section-desc">Choose a player from your XI to replace with an impact sub (1 per team)</p>
                    {myImpact.length === 0 ? (
                      <p style={{ color: 'var(--text3)' }}>No impact subs available</p>
                    ) : (
                      <div className="impact-swap">
                        <div className="swap-row">
                          <span className="swap-label">Sub In:</span>
                          <select value={subIn} onChange={e => setSubIn(e.target.value)}>
                            <option value="">-- Don&apos;t use --</option>
                            {myImpact.map(i => {
                              const dna = getPlayerDna(i.name);
                              const blocked = dna.overseas && startingOs >= 4;
                              return (
                                <option key={i.name} value={i.name} disabled={blocked}>
                                  {i.name}{dna.overseas ? ' ✈️' : ''}{blocked ? ' (Blocked: 4 OS in XI)' : ''}
                                </option>
                              );
                            })}
                          </select>
                          <span className="swap-label">for</span>
                          <select value={subOut || myXI[0] || ''} onChange={e => setSubOut(e.target.value)}>
                            {myXI.map(n => <option key={n} value={n}>{n}{getPlayerDna(n).overseas ? ' ✈️' : ''}</option>)}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                  <button className="btn btn-primary" onClick={handleConfirmImpact}>Confirm &amp; Start 2nd Innings</button>
                </>
              )}
              {waitingImpact && (
                <div className="waiting-others">
                  <div className="spinner" />
                  <p>Waiting for opponent...</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══ MATCH RESULT ═══ */}
        {matchPhase === 'result' && resultData && (
          <div className="match-phase">
            <div className="result-card">
              <h2>{resultData.result}</h2>
              {resultData.innings1 && resultData.innings2 && (
                <div className="result-scores">
                  {resultData.innings1.team}: <strong>{resultData.innings1.score}</strong> &nbsp;|&nbsp; {resultData.innings2.team}: <strong>{resultData.innings2.score}</strong>
                </div>
              )}
              {resultData.playerOfTheMatch && (
                <div className="potm-badge" style={{ display: 'inline-block' }}>
                  🏅 Player of the Match: {resultData.playerOfTheMatch.name} ({resultData.playerOfTheMatch.summary})
                </div>
              )}
              {punditDesk.match_end && (
                <div className="pundit-desk">
                  <strong>🎙️ Broadcast Desk ({punditDesk.match_end.source === 'ai' ? 'Gemini AI' : 'Analyst'}):</strong> {punditDesk.match_end.text}
                </div>
              )}
              {resultData.hasNextMatch && isHost && (
                <div style={{ marginTop: 14 }}>
                  <button className="btn btn-primary btn-lg" onClick={() => emit('next-match')}>Next Match →</button>
                </div>
              )}
              {resultData.hasNextMatch && !isHost && (
                <div style={{ color: 'var(--text3)', fontStyle: 'italic', marginTop: 15 }}>
                  Waiting for host to start next match...
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══ TOURNAMENT COMPLETE ═══ */}
        {matchPhase === 'tournament' && (
          <div className="match-phase">
            <div className="trophy-card">
              <div className="trophy-icon">🏆</div>
              <h2>Tournament Champion</h2>
              <h1 className="winner-name">{tournamentWinner}</h1>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
