import React, { useState } from 'react';
import { useGame } from '../context/GameContext';

export function LobbyScreen() {
  const { roomCode, lobbyPlayers, isHost, roomMode, roomConfig, emit, toast } = useGame();
  const [useAuction, setUseAuction] = useState(roomMode === 'auction');
  const [aiTeamsCount, setAiTeamsCount] = useState(0);

  const copyCode = () => {
    navigator.clipboard?.writeText(roomCode);
    toast('Room code copied!', 'success');
  };

  return (
    <div className="section lobby-section">
      <div className="lobby-code-card">
        <p className="lobby-label">Share this code with friends</p>
        <div className="code-display">{roomCode || '------'}</div>
        <button className="btn btn-secondary btn-small" onClick={copyCode}>Copy Code</button>
      </div>

      <div className="lobby-players">
        <h3>Players in Room</h3>
        <div className="players-list">
          {lobbyPlayers.map(p => (
            <div key={p.id} className="player-card">
              <div className="p-name">{p.name}{p.isHost ? ' 👑' : ''}</div>
              <div className="p-team">{p.team || 'No team yet'}</div>
            </div>
          ))}
        </div>
      </div>

      {isHost && (
        <>
          <div className="host-lobby-options">
            <label className="option-toggle">
              <input type="checkbox" checked={useAuction} onChange={e => setUseAuction(e.target.checked)} />
              <span>🔨 Enable Live Multiplayer Auction (₹{roomConfig.purseCr} Cr purse, {roomConfig.minSquad}–{roomConfig.maxSquad} squad, max {roomConfig.maxOverseas} OS)</span>
            </label>
            <label className="option-toggle">
              <span>🤖 Fill empty seats with AI Franchises:</span>
              <select value={aiTeamsCount} onChange={e => setAiTeamsCount(Number(e.target.value))}>
                <option value={0}>0 (Humans only)</option>
                <option value={2}>+2 AI Teams</option>
                <option value={3}>+3 AI Teams (4-team Playoffs)</option>
                <option value={4}>+4 AI Teams</option>
              </select>
            </label>
          </div>
          <button
            className="btn btn-primary btn-lg"
            onClick={() => emit('start-game', { useAuction, aiTeamsCount })}
          >
            Start Game →
          </button>
        </>
      )}
    </div>
  );
}
