import React, { useState } from 'react';
import { useGame } from '../context/GameContext';

export function TeamSelectScreen() {
  const { roomCode, teams, teamMeta, takenTeams, myTeam, isHost, emit, toast } = useGame();
  const [aiTeamsCount, setAiTeamsCount] = useState(0);

  const list = teams.length ? teams : Object.keys(teamMeta);

  const copyCode = () => {
    navigator.clipboard?.writeText(roomCode);
    toast('Room code copied!', 'success');
  };

  return (
    <div className="section">
      <div className="section-header" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div className="step-badge">2</div>
          <div>
            <h2>Choose Your Team</h2>
            <p className="section-desc">Share the room code so friends can join &amp; pick a team, or add AI franchises below.</p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--bg2)', padding: '8px 14px', borderRadius: 10, border: '1px solid var(--border)' }}>
          <span className="dim">Room ID:</span>
          <strong style={{ fontSize: '1.15rem', letterSpacing: '0.12em', color: 'var(--accent)' }}>{roomCode || '------'}</strong>
          <button className="btn btn-secondary btn-small" onClick={copyCode}>Copy</button>
        </div>
      </div>

      <div className="team-cards">
        {list.map(t => {
          const meta = teamMeta[t] || { short: t.substring(0, 3).toUpperCase(), ground: '', color: '#f59e0b' };
          const owner = takenTeams[t];
          const isMine = myTeam === t;
          const isTaken = Boolean(owner) && !isMine;

          return (
            <div
              key={t}
              className={`team-card${isMine ? ' selected' : ''}${isTaken ? ' taken' : ''}`}
              style={{ borderColor: isMine ? meta.color : undefined }}
              onClick={() => { if (!isTaken) emit('select-team', { teamName: t }); }}
            >
              <div className="tc-short" style={{ color: meta.color }}>{meta.short}</div>
              <div className="tc-name">{t}</div>
              <div className="tc-ground">{meta.ground}</div>
              <div className={`tc-owner ${owner ? 'filled' : 'empty'}`}>{owner || '\u00A0'}</div>
            </div>
          );
        })}
      </div>

      {isHost && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginTop: 16 }}>
          <label className="option-toggle">
            <span>🤖 Add AI Franchises:</span>
            <select className="tactic-select" value={aiTeamsCount} onChange={e => setAiTeamsCount(Number(e.target.value))}>
              <option value={0}>0 (Humans only)</option>
              <option value={1}>+1 AI Team</option>
              <option value={2}>+2 AI Teams</option>
              <option value={3}>+3 AI Teams (4-team Playoffs)</option>
              <option value={4}>+4 AI Teams</option>
            </select>
          </label>
          <button className="btn btn-primary btn-lg" onClick={() => emit('confirm-teams', { aiTeamsCount })}>
            Lock Teams &amp; Continue →
          </button>
        </div>
      )}
    </div>
  );
}
