import React, { useState } from 'react';
import { useGame } from '../context/GameContext';

export function LandingScreen() {
  const { playerName, setPlayerName, lastRoom, playerToken, emit, setScreen, toast } = useGame();
  const [showJoin, setShowJoin] = useState(false);
  const [joinCode, setJoinCode] = useState('');

  const handleCreate = () => {
    if (!playerName.trim()) return toast('Enter your name', 'error');
    setPlayerName(playerName.trim());
    setScreen('create');
  };

  const handleJoin = () => {
    const code = joinCode.trim().toUpperCase();
    if (!playerName.trim()) return toast('Enter your name', 'error');
    if (!code || code.length < 4) return toast('Enter room code', 'error');
    setPlayerName(playerName.trim());
    emit('join-room', { code, playerName: playerName.trim(), playerToken });
  };

  const handleResume = () => {
    const name = (playerName || 'Player').trim();
    setPlayerName(name);
    emit('join-room', { code: lastRoom, playerName: name, playerToken });
  };

  return (
    <div className="landing-hero">
      <div className="hero-icon">🏏</div>
      <h2 className="hero-title">
        Welcome to <span className="accent-text">CricPlay</span>
      </h2>
      <p className="hero-desc">
        Run a live IPL multiplayer auction, pick prebuilt IPL 2026 squads, or hand-build custom teams from our player database — then command ball-by-ball T20 matches.
      </p>

      <div className="landing-actions">
        {lastRoom && (
          <div
            id="resumeRoomBanner"
            style={{
              display: 'flex',
              background: 'rgba(245,158,11,0.14)',
              border: '1px solid var(--accent)',
              borderRadius: '12px',
              padding: '12px 16px',
              marginBottom: '14px',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--accent)', fontWeight: 700 }}>SAVED SESSION FOUND</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700 }}>Room {lastRoom}</div>
            </div>
            <button className="btn btn-primary btn-small" onClick={handleResume}>🔄 Resume Room</button>
          </div>
        )}

        <div className="input-group">
          <label htmlFor="landingName">Your Name</label>
          <input
            type="text"
            id="landingName"
            placeholder="Enter your name"
            autoComplete="off"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && showJoin && joinCode.trim().length >= 4) {
                e.preventDefault();
                handleJoin();
              }
            }}
          />
        </div>

        <div className="landing-btns">
          <button className="btn btn-primary btn-lg" onClick={handleCreate}>+ Create Room</button>
          <button className="btn btn-secondary btn-lg" onClick={() => setShowJoin(s => !s)}>→ Join Room</button>
        </div>

        {showJoin && (
          <div className="join-panel">
            <div className="input-group">
              <label htmlFor="joinCode">Room Code</label>
              <input
                type="text"
                id="joinCode"
                placeholder="e.g. ABC123"
                maxLength={6}
                style={{ textTransform: 'uppercase' }}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleJoin();
                  }
                }}
              />
            </div>
            <button className="btn btn-primary" onClick={handleJoin}>Join</button>
          </div>
        )}
      </div>
    </div>
  );
}
