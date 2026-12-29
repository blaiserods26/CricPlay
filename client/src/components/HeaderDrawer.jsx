import React, { useEffect, useState } from 'react';
import { useGame } from '../context/GameContext';

export function HeaderDrawer() {
  const { roomCode, playerName, screen, setScreen, sfxEnabled, setSfxEnabled } = useGame();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const jumpToHub = () => {
    setDrawerOpen(false);
    const sidebar = document.querySelector('.match-sidebar');
    if (sidebar) sidebar.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const initials = (playerName || 'CP').trim().slice(0, 2).toUpperCase();

  return (
    <>
      <header className="header">
        <div className="header-inner">
          <div className="header-left">
            <button
              className="btn-icon mobile-hamburger"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(o => !o)}
            >
              ☰
            </button>
            <div className="logo" onClick={() => setScreen('landing')}>
              <div className="logo-icon">🏆</div>
              <div className="logo-text">
                <h1>CricPlay</h1>
                <span className="logo-subtitle">IPL 2026 · Multiplayer Engine</span>
              </div>
            </div>
          </div>

          <div className="header-right">
            <a
              href="/how-to-play"
              className="btn btn-secondary btn-small header-htp-link"
              style={{ textDecoration: 'none' }}
            >
              📖 How to Play
            </a>
            <button
              className="btn btn-secondary btn-small"
              id="btnToggleSfx"
              title="Toggle Sound Effects"
              onClick={() => setSfxEnabled(s => !s)}
            >
              {sfxEnabled ? '🔊 SFX' : '🔇 Muted'}
            </button>
            {roomCode && (
              <span className="room-badge">
                Room: <strong>{roomCode}</strong>
              </span>
            )}
            {playerName && (
              <span className="player-avatar-pill" title={playerName}>
                {initials}
                <span className="avatar-online-dot" />
              </span>
            )}
          </div>
        </div>
      </header>

      <div
        className={`mobile-drawer-backdrop ${drawerOpen ? 'open' : ''}`}
        onClick={() => setDrawerOpen(false)}
      />
      <aside className={`mobile-drawer ${drawerOpen ? 'open' : ''}`} aria-label="Mobile Navigation">
        <div className="mobile-drawer-head">
          <strong>🏆 CricPlay Menu</strong>
          <button className="btn-icon" aria-label="Close navigation menu" onClick={() => setDrawerOpen(false)}>
            ✕
          </button>
        </div>
        <div className="mobile-drawer-meta">
          {roomCode && (
            <div className="drawer-meta-row">
              <span className="dim">Room Code</span>
              <strong style={{ color: 'var(--accent)', letterSpacing: '0.08em' }}>{roomCode}</strong>
            </div>
          )}
          {playerName && (
            <div className="drawer-meta-row">
              <span className="dim">Player</span>
              <strong>{playerName}</strong>
            </div>
          )}
        </div>
        <nav className="mobile-drawer-links">
          <button className="drawer-link" onClick={() => { setDrawerOpen(false); setScreen('landing'); }}>
            🏠 Home / Landing
          </button>
          <a className="drawer-link" href="/how-to-play" style={{ textDecoration: 'none' }}>
            📖 How to Play Guide
          </a>
          <button className="drawer-link" onClick={() => setSfxEnabled(s => !s)}>
            {sfxEnabled ? '🔊 SFX Enabled (Mute)' : '🔇 SFX Muted (Unmute)'}
          </button>
          {screen === 'match' && (
            <button className="drawer-link" onClick={jumpToHub}>
              📊 Jump to Points Table &amp; Hub
            </button>
          )}
        </nav>
      </aside>
    </>
  );
}
