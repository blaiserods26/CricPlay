import React from 'react';
import { useGame } from '../context/GameContext';

export function TraitPill({ code, categoryHint = 'bat' }) {
  const { traitsCatalog, setFloatingTip } = useGame();
  const info = traitsCatalog.battingTraits?.[code]
    || traitsCatalog.bowlingTraits?.[code]
    || traitsCatalog.synergies?.[code];
  const name = info?.name || String(code).replace(/_/g, ' ');
  const isBowl = Boolean(traitsCatalog.bowlingTraits?.[code]) || categoryHint === 'bowl';
  const isSyn = Boolean(traitsCatalog.synergies?.[code]) || categoryHint === 'synergy';
  const cls = isSyn ? 'synergy' : isBowl ? 'bowl' : '';

  const showTip = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const tipW = 248;
    const tipH = 96;
    const pad = 12;
    let left = rect.left + rect.width / 2 - tipW / 2;
    left = Math.max(pad, Math.min(window.innerWidth - tipW - pad, left));
    let top = rect.top - tipH - 8;
    if (top < pad) top = rect.bottom + 8;
    if (top + tipH > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - tipH - pad);

    setFloatingTip({
      name,
      up: info?.upside || info?.effect || 'Active trait bonus',
      down: info?.counter || info?.trigger || 'Situational counter',
      left: Math.round(left),
      top: Math.round(top),
    });
  };

  return (
    <span
      className={`trait-pill ${cls}`}
      onMouseEnter={showTip}
      onMouseLeave={() => setFloatingTip(null)}
    >
      {name}
    </span>
  );
}

export function FloatingTooltip() {
  const { floatingTip } = useGame();
  if (!floatingTip) return null;
  return (
    <div
      id="floatingTooltip"
      style={{ display: 'block', left: `${floatingTip.left}px`, top: `${floatingTip.top}px` }}
    >
      <div className="tt-title">{floatingTip.name}</div>
      <div className="tt-up">▲ {floatingTip.up}</div>
      <div className="tt-down">▼ {floatingTip.down}</div>
    </div>
  );
}
