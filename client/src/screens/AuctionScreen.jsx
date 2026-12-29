import React, { useState } from 'react';
import { useGame } from '../context/GameContext';
import { TraitPill } from '../components/TraitPill';

export function AuctionScreen() {
  const { auctionState, auctionClock, auctionPaused, auctionPausedBy, myTeam, isHost, roomConfig, emit } = useGame();
  const [intelTab, setIntelTab] = useState('mine');

  if (!auctionState) {
    return (
      <div className="section">
        <div className="waiting-others">
          <div className="spinner" />
          <p>Loading live auction room...</p>
        </div>
      </div>
    );
  }

  const lot = auctionState.currentLot;
  const teams = auctionState.teams || [];
  const myTeamObj = teams.find(t => t.id === myTeam);
  const others = teams.filter(t => t.id !== myTeam);
  const soldLog = [...(auctionState.soldLog || [])].reverse();
  const unsoldLog = [...(auctionState.unsoldLog || [])].reverse();

  const humanCount = teams.filter(t => !t.isAI).length;
  const readyIds = auctionState.readyToFinishTeamIds || [];
  const iAmReady = readyIds.includes(myTeam);

  const canBid = lot && !auctionPaused && lot.highestBidderId !== myTeam && !lot.passedTeamIds.includes(myTeam) && lot.maxAllowedBidCr >= lot.requiredNextBidCr;
  const canPass = lot && !auctionPaused && lot.highestBidderId !== myTeam && !lot.passedTeamIds.includes(myTeam);

  return (
    <div className="section auction-layout">
      <div className="auction-main">
        <div className="auction-header-bar">
          <div>
            <h2>🔨 Live IPL Auction</h2>
            <div className="dim" style={{ marginTop: 2 }}>
              Room Rules: {roomConfig.maxOvers} Overs • ₹{roomConfig.purseCr} Cr Purse • Squad {roomConfig.minSquad}–{roomConfig.maxSquad} • Max {roomConfig.maxOverseas} OS ({roomConfig.maxOverseasXI} in XI)
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {auctionPaused && <span className="paused-badge">⏸ Paused by {auctionPausedBy || 'Owner'}</span>}
            {isHost && (
              <button
                className={`btn btn-small ${auctionPaused ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => emit('auction:toggle-pause')}
              >
                {auctionPaused ? '▶ Resume Auction' : '⏸ Pause Auction'}
              </button>
            )}
            <div className="auction-clock">{auctionClock}s</div>
          </div>
        </div>

        {lot && (
          <div className="auction-lot-card">
            <div className="lot-top">
              <div>
                <span className="lot-set-badge">{lot.player.set}</span>
                <h2>{lot.player.name}{lot.player.overseas ? ' ✈️' : ''}</h2>
                <p className="section-desc">
                  {lot.player.role} • {lot.player.hand} • {lot.player.bowlStyle} • Base ₹{lot.basePriceCr} Cr
                </p>
              </div>
              <div className="lot-bid-box">
                <div className="lot-bid-label">Current Bid</div>
                <div className="lot-bid-amount">
                  ₹{(lot.highestBidderId ? lot.currentBidCr : lot.basePriceCr).toFixed(2)} Cr
                </div>
                <div className="lot-bid-leader">
                  {lot.highestBidderId ? `Highest: ${lot.highestBidderId}` : 'Opening Bid'}
                </div>
              </div>
            </div>

            <div className="lot-stats-grid">
              <div className="stat-pill">PWR <strong>{lot.player.stats.bat.pwr}</strong></div>
              <div className="stat-pill">CON <strong>{lot.player.stats.bat.con}</strong></div>
              <div className="stat-pill">PLC <strong>{lot.player.stats.bat.plc}</strong></div>
              <div className="stat-pill">CLT <strong>{lot.player.stats.bat.clt}</strong></div>
              <div className="stat-pill">WKT <strong>{lot.player.stats.bowl.wkt}</strong></div>
              <div className="stat-pill">ECN <strong>{lot.player.stats.bowl.ecn}</strong></div>
              <div className="stat-pill">DTH <strong>{lot.player.stats.bowl.dth}</strong></div>
              <div className="stat-pill">VAR <strong>{lot.player.stats.bowl.var}</strong></div>
              <div className="stat-pill">FLD <strong>{lot.player.stats.fld}</strong></div>
            </div>

            <div className="lot-traits">
              {(lot.player.traits || []).map(t => (
                <TraitPill key={t} code={t} categoryHint={lot.player.role === 'BOWL' ? 'bowl' : 'bat'} />
              ))}
            </div>

            {(lot.synergyPreviews || []).length > 0 && (
              <div className="lot-synergy-previews">
                {lot.synergyPreviews.map(s => <span key={s} className="synergy-preview-badge">🔥 {s}</span>)}
              </div>
            )}

            <div className="auction-actions">
              <button className="btn btn-primary btn-lg" disabled={!canBid} onClick={() => emit('auction:bid', {})}>
                Bid ₹{lot.requiredNextBidCr.toFixed(2)} Cr
              </button>
              <button className="btn btn-secondary btn-lg" disabled={!canPass} onClick={() => emit('auction:pass')}>
                Pass
              </button>
              {auctionState.allMinSquadMet && (
                <button
                  className="btn btn-primary"
                  style={{ background: '#22c55e', color: '#0b101b' }}
                  disabled={iAmReady}
                  onClick={() => emit('auction:ready-finish')}
                >
                  {iAmReady
                    ? `✅ Ready (${readyIds.length}/${humanCount})`
                    : `✅ Ready to Start Tournament (${readyIds.length}/${humanCount})`}
                </button>
              )}
              <span className="max-bid-hint">Max Allowed: ₹{lot.maxAllowedBidCr.toFixed(2)} Cr</span>
            </div>
          </div>
        )}

        {/* Auction Intel Panel (No upcoming spoilers!) */}
        <div className="auction-intel-panel">
          <div className="sc-tabs">
            <button className={`sc-tab ${intelTab === 'mine' ? 'active' : ''}`} onClick={() => setIntelTab('mine')}>🏏 My Squad</button>
            <button className={`sc-tab ${intelTab === 'others' ? 'active' : ''}`} onClick={() => setIntelTab('others')}>🏟️ Other Teams</button>
            <button className={`sc-tab ${intelTab === 'sold' ? 'active' : ''}`} onClick={() => setIntelTab('sold')}>✅ Sold ({soldLog.length})</button>
            <button className={`sc-tab ${intelTab === 'unsold' ? 'active' : ''}`} onClick={() => setIntelTab('unsold')}>⏭️ Unsold ({unsoldLog.length})</button>
          </div>

          <div className="auc-tab-panel">
            {intelTab === 'mine' && (
              (myTeamObj?.roster || []).length === 0
                ? <p className="dim">You have not purchased any players yet.</p>
                : myTeamObj.roster.map(p => (
                  <div key={p.id} className="auc-list-row">
                    <span><strong>{p.name}</strong>{p.overseas ? ' ✈️' : ''} <span className={`role-tag ${p.role}`}>{p.role}</span></span>
                    <span className="dim">₹{(p.boughtPriceCr ?? p.basePriceCr).toFixed(2)} Cr</span>
                  </div>
                ))
            )}

            {intelTab === 'others' && others.map(t => (
              <div key={t.id} className="auc-other-box">
                <div className="auc-other-head">
                  <strong>{t.name}{t.isAI ? ' 🤖' : ''}</strong>
                  <span className="dim">₹{t.purseCr.toFixed(2)} Cr • {t.rosterCount} players (OS {t.overseasCount})</span>
                </div>
                <div className="auc-other-chips">
                  {(t.roster || []).length === 0
                    ? <span className="dim">No players yet</span>
                    : t.roster.map(p => <span key={p.id} className="manual-chip">{p.name}{p.overseas ? '✈️' : ''} ({p.role})</span>)}
                </div>
              </div>
            ))}

            {intelTab === 'sold' && (
              soldLog.length === 0
                ? <p className="dim">No players sold yet.</p>
                : soldLog.map((s, i) => (
                  <div key={i} className="auc-list-row">
                    <span><strong>{s.playerName}</strong>{s.overseas ? ' ✈️' : ''} <span className={`role-tag ${s.role}`}>{s.role}</span></span>
                    <span>→ <strong>{s.teamName}</strong> (₹{s.priceCr.toFixed(2)} Cr)</span>
                  </div>
                ))
            )}

            {intelTab === 'unsold' && (
              unsoldLog.length === 0
                ? <p className="dim">No unsold players yet.</p>
                : unsoldLog.map((u, i) => (
                  <div key={i} className="auc-list-row">
                    <span><strong>{u.playerName}</strong>{u.overseas ? ' ✈️' : ''} <span className={`role-tag ${u.role}`}>{u.role}</span></span>
                    <span className="dim">Base ₹{u.basePriceCr.toFixed(2)} Cr</span>
                  </div>
                ))
            )}
          </div>
        </div>
      </div>

      <aside className="auction-sidebar">
        <h3>Franchise Purses</h3>
        <div>
          {teams.map(t => (
            <div key={t.id} className={`auction-team-row ${t.id === myTeam ? 'mine' : ''}`}>
              <div><strong>{t.name}</strong>{t.isAI ? ' 🤖' : ''}</div>
              <div>₹{t.purseCr.toFixed(2)} Cr • {t.rosterCount}/{auctionState.rules.maxSquad} (OS {t.overseasCount})</div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
