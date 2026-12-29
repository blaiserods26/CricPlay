import React, { useEffect, useState } from 'react';
import { useGame } from '../context/GameContext';

const MARQUEE_LOTS = [
  { name: 'Jasprit Bumrah', role: 'BOWL', trait: 'Death Specialist', bid: '₹18.50 Cr' },
  { name: 'Virat Kohli', role: 'BAT', trait: 'Sheet Anchor', bid: '₹21.00 Cr' },
  { name: 'Suryakumar Yadav', role: 'BAT', trait: '360° Destroyer', bid: '₹16.75 Cr' },
  { name: 'MS Dhoni', role: 'WK', trait: 'Clutch Finisher', bid: '₹14.25 Cr' },
];

export function LandingScreen() {
  const { playerName, setPlayerName, lastRoom, playerToken, emit, setScreen, toast } = useGame();
  const [showJoin, setShowJoin] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [lotIdx, setLotIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setLotIdx(prev => (prev + 1) % MARQUEE_LOTS.length);
    }, 2800);
    return () => clearInterval(id);
  }, []);

  const lot = MARQUEE_LOTS[lotIdx];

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
    <div className="vb-home-stage">
      {/* Atmospheric Night Stadium Floodlights & Backlit Batsman Backdrop */}
      <div className="stadium-beams" aria-hidden="true">
        <div className="beam beam-left" />
        <div className="beam beam-right" />
        <svg className="vb-backdrop-svg" viewBox="0 0 1000 380" fill="none">
          <path d="M 180 330 Q 590 215 1000 120 L 1000 380 L 180 380 Z" fill="rgba(15, 29, 58, 0.45)" />
          <path d="M 220 345 Q 610 238 1000 155" stroke="rgba(56, 189, 248, 0.3)" strokeWidth="2" />
          <line x1="740" y1="210" x2="728" y2="108" stroke="#1e3a5f" strokeWidth="5" />
          <rect x="706" y="88" width="42" height="22" rx="4" transform="rotate(-14 727 99)" fill="#e0f2fe" opacity="0.88" />
          <circle cx="727" cy="99" r="44" fill="rgba(56, 189, 248, 0.22)" />
          <line x1="900" y1="162" x2="890" y2="76" stroke="#1e3a5f" strokeWidth="4.5" />
          <rect x="872" y="60" width="36" height="18" rx="4" transform="rotate(-14 890 69)" fill="#e0f2fe" opacity="0.82" />
          <circle cx="890" cy="69" r="36" fill="rgba(56, 189, 248, 0.18)" />
        </svg>
      </div>

      {/* Centered Cinematic Broadcast Header */}
      <div className="vb-hero-banner">
        <div className="live-pill-badge" style={{ margin: '0 auto 12px' }}>
          <span className="live-dot" />
          IPL 2026 · Multiplayer Engine
        </div>
        <h2 className="vb-hero-h1">
          Bid. Captain. <span className="vb-dom-word">Dominate.</span>
        </h2>
        <p className="vb-hero-sub">
          Outbid friends in live IPL auctions, build tactical Playing XIs with trait synergies, and command ball-by-ball T20 thrillers under stadium lights.
        </p>
        <div className="vb-banner-links">
          <a href="/how-to-play" className="vb-htp-pill">
            📖 How to Play &amp; Rules Guide →
          </a>
        </div>
      </div>

      {/* Variant B: 3-Column Symmetrical Arena (Auction Left · Glowing Play Card Center · Live Match Right) */}
      <div className="vb-arena-3col">
        {/* LEFT: Animated Live IPL Auction Gavel Podium */}
        <div className="vb-showcase-card">
          <div className="vb-sc-head">
            <span className="vb-sc-title">🔨 Live IPL Auction</span>
            <span className="vb-pill-live">● LIVE</span>
          </div>

          <svg className="vb-card-svg" viewBox="0 0 240 138" aria-label="Glowing auction gavel striking podium">
            <defs>
              <linearGradient id="gavelBlueGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#e0f2fe" />
                <stop offset="55%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>
            {/* Translucent Player Bid Cards Behind */}
            <rect x="18" y="42" width="32" height="44" rx="5" fill="rgba(37,99,235,0.14)" stroke="rgba(56,189,248,0.28)" />
            <rect x="56" y="30" width="34" height="46" rx="5" fill="rgba(37,99,235,0.18)" stroke="rgba(56,189,248,0.34)" />
            <rect x="156" y="34" width="34" height="44" rx="5" fill="rgba(37,99,235,0.16)" stroke="rgba(56,189,248,0.3)" />
            <rect x="196" y="48" width="28" height="40" rx="5" fill="rgba(37,99,235,0.12)" stroke="rgba(56,189,248,0.24)" />
            {/* Glowing Circular Sound Podium */}
            <ellipse className="vb-podium-ring" cx="118" cy="108" rx="68" ry="18" fill="none" stroke="#38bdf8" strokeWidth="2" />
            <ellipse cx="118" cy="108" rx="54" ry="14" fill="rgba(37,99,235,0.38)" stroke="#7dd3fc" strokeWidth="1.8" />
            <ellipse cx="118" cy="103" rx="40" ry="10" fill="#0f254a" stroke="#38bdf8" strokeWidth="1.6" />
            {/* Swinging Gavel */}
            <g className="vb-gavel-arm">
              <line x1="188" y1="118" x2="122" y2="60" stroke="#1e3a8a" strokeWidth="8" strokeLinecap="round" />
              <line x1="188" y1="118" x2="122" y2="60" stroke="#7dd3fc" strokeWidth="2.5" strokeLinecap="round" />
              <g transform="translate(118 54) rotate(-38)">
                <rect x="-24" y="-13" width="48" height="26" rx="6" fill="url(#gavelBlueGrad)" stroke="#ffffff" strokeWidth="1.2" />
                <rect x="-27" y="-15" width="7" height="30" rx="3" fill="#1d4ed8" stroke="#7dd3fc" strokeWidth="1" />
                <rect x="20" y="-15" width="7" height="30" rx="3" fill="#1d4ed8" stroke="#7dd3fc" strokeWidth="1" />
              </g>
            </g>
          </svg>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
              <strong style={{ fontSize: '1.02rem', color: '#ffffff' }}>{lot.name}</strong>
              <strong style={{ fontSize: '1.02rem', color: '#38bdf8' }}>{lot.bid}</strong>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, fontSize: '0.78rem', color: 'var(--text2)' }}>
              <span className="vb-role-pill">{lot.role}</span>
              <span>· {lot.trait}</span>
            </div>
            <div className="bid-progress-track">
              <div className="bid-progress-fill" />
            </div>
          </div>
        </div>

        {/* CENTER: Glowing Electric-Blue Play Console Card */}
        <div className="vb-play-card">
          {lastRoom && (
            <div className="vb-resume-row">
              <div>
                <div className="vb-saved-label">
                  <span className="vb-pulse-green" /> Saved Session Found
                </div>
                <div className="vb-room-id-txt">👥 Room {lastRoom}</div>
              </div>
              <button className="btn btn-primary btn-small" onClick={handleResume}>
                ▶ Resume Room
              </button>
            </div>
          )}

          <div className="input-group" style={{ marginBottom: 16 }}>
            <label htmlFor="landingName" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              👤 Your Captain Name
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                id="landingName"
                placeholder="Enter your name"
                autoComplete="off"
                style={{ paddingRight: 36 }}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && showJoin && joinCode.trim().length >= 4) {
                    e.preventDefault();
                    handleJoin();
                  }
                }}
              />
              <span className="vb-input-pencil" aria-hidden="true">✎</span>
            </div>
          </div>

          <div className="vb-cta-row">
            <button className="btn btn-primary btn-lg" onClick={handleCreate}>
              + Create Room ›
            </button>
            <button className="btn btn-secondary btn-lg" onClick={() => setShowJoin(s => !s)}>
              ↪ Join Room
            </button>
          </div>

          {showJoin && (
            <div className="join-panel" style={{ marginTop: 14 }}>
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

        {/* RIGHT: Animated Live Match Stadium (Bowled Ball -> Batsman SIX!) */}
        <div className="vb-showcase-card">
          <div className="vb-sc-head">
            <div>
              <div className="vb-sc-title">📊 Live Match</div>
              <div className="dim">4-Stage Causal Sim</div>
            </div>
            <span className="vb-pill-progress">In Progress</span>
          </div>

          <svg className="vb-card-svg" viewBox="0 0 240 138" aria-label="Night stadium with bowled ball hit for SIX">
            <defs>
              <linearGradient id="vbSkyStreak" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="55%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#ffffff" />
              </linearGradient>
            </defs>
            {/* Stadium Bowl & Floodlights */}
            <path d="M 4 118 Q 120 80 236 118 L 236 138 L 4 138 Z" fill="rgba(15, 36, 74, 0.72)" />
            <path d="M 10 92 Q 120 112 230 92" stroke="rgba(56,189,248,0.45)" strokeWidth="1.5" fill="none" />
            <rect x="26" y="42" width="22" height="12" rx="3" fill="#e0f2fe" opacity="0.9" />
            <rect x="192" y="42" width="22" height="12" rx="3" fill="#e0f2fe" opacity="0.9" />
            {/* Bowled Incoming Ball */}
            <circle className="vb-bowl-ball" r="3.8" fill="#ffffff" stroke="#38bdf8" strokeWidth="1.4" />
            {/* Glowing SIX! Trajectory */}
            <path className="vb-six-streak" d="M 96 104 Q 134 26 210 22" fill="none" stroke="url(#vbSkyStreak)" strokeWidth="3.2" strokeLinecap="round" />
            <circle className="vb-six-ball-fly" r="4.8" fill="#ffffff" stroke="#38bdf8" strokeWidth="1.8" />
            <text className="vb-six-word" x="150" y="48" textAnchor="middle" fill="#ffffff" fontSize="24" fontWeight="900">SIX!</text>
            {/* Celebrating Batsman Silhouette */}
            <g className="vb-celebrate-arms">
              <circle cx="112" cy="96" r="6.5" fill="#030712" stroke="#38bdf8" strokeWidth="1.2" />
              <path d="M 104 104 L 120 104 L 123 136 L 101 136 Z" fill="#030712" stroke="#38bdf8" strokeWidth="1" />
              <line x1="106" y1="106" x2="92" y2="82" stroke="#030712" strokeWidth="4.5" strokeLinecap="round" />
              <line x1="118" y1="106" x2="132" y2="82" stroke="#030712" strokeWidth="4.5" strokeLinecap="round" />
              <line x1="132" y1="82" x2="140" y2="62" stroke="#7dd3fc" strokeWidth="3.5" strokeLinecap="round" />
            </g>
          </svg>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8 }}>
            <div>
              <strong style={{ fontSize: '0.96rem', color: '#ffffff', display: 'block' }}>Dynamic Ball Physics</strong>
              <span className="dim">Traits · Dew · Field Setup</span>
            </div>
            <div style={{ textAlign: 'right' }}>
              <strong style={{ fontSize: '1.1rem', color: '#38bdf8', display: 'block' }}>259+</strong>
              <span className="dim">IPL 2026 Players</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Unified Feature Bar + Play Like a Pro Script */}
      <footer className="vb-bottom-bar">
        <div className="vb-bb-item">
          <span className="vb-bb-icon">🔨</span>
          <div>
            <h4>Real IPL Auction Rules</h4>
            <p>₹120 Cr purse, dynamic increments, selective AI bidders, and live squad intel.</p>
          </div>
        </div>
        <div className="vb-bb-item">
          <span className="vb-bb-icon">📈</span>
          <div>
            <h4>Live Captaincy Impact</h4>
            <p>Set batting tempo, bowling plans, field presets, and 3s/5s tactical switches.</p>
          </div>
        </div>
        <div className="vb-bb-item">
          <span className="vb-bb-icon">💾</span>
          <div>
            <h4>Save &amp; Resume Rooms</h4>
            <p>Pause anytime, reconnect seamlessly, and finish full IPL playoffs with friends.</p>
          </div>
        </div>
        <div className="vb-pro-script">Play Like a Pro</div>
      </footer>
    </div>
  );
}
