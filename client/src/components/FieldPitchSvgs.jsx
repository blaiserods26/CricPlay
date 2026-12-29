import React from 'react';

const ZONE_ANGLES = {
  fine_leg: 225, square_leg: 180, midwicket: 135, long_on: 100,
  long_off: 80, extra_cover: 45, point: 0, third_man: 315,
};

const FIELD_POSITIONS = {
  ATTACKING: [[86,58],[94,64],[102,74],[104,92],[56,66],[52,92],[74,108],[114,50],[46,112]],
  RING: [[108,68],[110,96],[92,114],[66,114],[48,96],[50,68],[66,46],[96,46],[80,128]],
  BOUNDARY_RIDERS: [[132,54],[136,104],[104,136],[56,136],[26,104],[28,56],[60,28],[108,34],[80,104]],
  LEG_SIDE_TRAP: [[42,48],[30,72],[26,98],[40,124],[66,136],[56,82],[56,104],[108,82],[100,56]],
};

const LENGTH_Y = {
  yorker: 135, wide_yorker: 135, full_toss: 142, slot_full: 118,
  good_length: 88, stock_spin: 95, variation: 92, slower_ball: 102,
  bouncer: 45, short_hittable: 58,
};

const LINE_X = { leg: 42, stumps: 60, outside_off: 74, wide_off: 90 };

export function FieldPitchSvgs({ fieldPreset = 'RING', wagonShots = [], pitchPoints = [], lastPitchLength = 'Good Length', wormSeries, manhattanSeries }) {
  const cx = 80, cy = 80, r = 68;
  const fielders = FIELD_POSITIONS[fieldPreset] || FIELD_POSITIONS.RING;

  const s1 = wormSeries?.[1] || [];
  const s2 = wormSeries?.[2] || [];
  const maxRuns = Math.max(100, ...s1.map(d => d.runs), ...s2.map(d => d.runs));
  const w = 300, h = 120, pad = 12;
  const activeBars = (manhattanSeries?.[2]?.length ? manhattanSeries[2] : manhattanSeries?.[1]) || [];

  const toPolyline = (series) => {
    if (!series.length) return '';
    return `${pad},${h + pad} ` + series.map(d =>
      `${(pad + (d.over / 20) * w).toFixed(1)},${(h + pad - (d.runs / maxRuns) * h).toFixed(1)}`
    ).join(' ');
  };

  return (
    <div className="svg-visuals-grid">
      <div className="svg-card">
        <h4>Field Setup &amp; Wagon</h4>
        <svg viewBox="0 0 160 160" width="142" height="142">
          <circle cx={cx} cy={cy} r={r} fill="#14331d" stroke="#2d6a3e" strokeWidth="2" />
          <circle cx={cx} cy={cy} r={r * 0.52} fill="none" stroke="#2d6a3e" strokeDasharray="3 3" />
          <rect x={cx - 4} y={cy - 12} width="8" height="24" fill="#c7a97b" rx="2" />
          {fielders.map(([fx, fy], idx) => (
            <circle key={idx} cx={fx} cy={fy} r="3.2" fill="#ffffff" stroke="#0b101b" strokeWidth="1" opacity="0.9" />
          ))}
          {wagonShots.map((s, idx) => {
            const deg = (ZONE_ANGLES[s.zone] ?? 90) + ((s.runs * 7) % 18 - 9);
            const rad = (deg * Math.PI) / 180;
            const dist = s.runs === 6 ? r : s.runs === 4 ? r * 0.92 : s.runs >= 2 ? r * 0.65 : r * 0.42;
            const x2 = cx + Math.cos(rad) * dist;
            const y2 = cy + Math.sin(rad) * dist;
            const col = s.wicket ? '#ef4444' : s.runs === 6 ? '#38bdf8' : s.runs === 4 ? '#60a5fa' : '#e2e8f0';
            return (
              <line key={idx} x1={cx} y1={cy} x2={x2.toFixed(1)} y2={y2.toFixed(1)} stroke={col} strokeWidth={s.runs >= 4 ? 2.2 : 1.2} opacity="0.85" />
            );
          })}
        </svg>
        <div className="dim">Field: {fieldPreset.replace(/_/g, ' ')}</div>
      </div>

      <div className="svg-card">
        <h4>Pitch Area</h4>
        <svg viewBox="0 0 120 160" width="112" height="142">
          <rect x="20" y="10" width="80" height="140" fill="#c7a97b" rx="4" stroke="#8d6e63" />
          <line x1="20" y1="130" x2="100" y2="130" stroke="#fff" strokeWidth="1.5" />
          {pitchPoints.map((p, i) => {
            const x = (LINE_X[p.line] || 60) + ((i * 5) % 9 - 4);
            const y = (LENGTH_Y[p.length] || 90) + ((i * 3) % 7 - 3);
            const col = p.wicket ? '#e53935' : p.runs >= 4 ? '#ffb300' : '#1e88e5';
            return <circle key={i} cx={x} cy={y} r="4" fill={col} stroke="#fff" strokeWidth="0.8" />;
          })}
        </svg>
        <div className="dim">{lastPitchLength}</div>
      </div>

      <div className="svg-card wide">
        <h4>Worm &amp; Manhattan</h4>
        <svg viewBox="0 0 320 140" width="100%" height="142">
          <rect x="0" y="0" width="320" height="140" fill="rgba(255,255,255,0.03)" rx="6" />
          {activeBars.map((b, i) => {
            const x = pad + ((b.over - 1) / 20) * w;
            const bh = Math.min(h - 10, (b.runs / 25) * (h * 0.5));
            return <rect key={i} x={x.toFixed(1)} y={(h + pad - bh).toFixed(1)} width="10" height={bh.toFixed(1)} fill="rgba(79,195,247,0.28)" rx="2" />;
          })}
          {s1.length > 0 && <polyline fill="none" stroke="#ffb74d" strokeWidth="2.2" points={toPolyline(s1)} />}
          {s1.filter(d => d.wickets > 0).map((d, i) => (
            <circle key={`w1-${i}`} cx={(pad + (d.over / 20) * w).toFixed(1)} cy={(h + pad - (d.runs / maxRuns) * h).toFixed(1)} r="3.5" fill="#ff5252" />
          ))}
          {s2.length > 0 && <polyline fill="none" stroke="#66bb6a" strokeWidth="2.2" points={toPolyline(s2)} />}
          {s2.filter(d => d.wickets > 0).map((d, i) => (
            <circle key={`w2-${i}`} cx={(pad + (d.over / 20) * w).toFixed(1)} cy={(h + pad - (d.runs / maxRuns) * h).toFixed(1)} r="3.5" fill="#ff5252" />
          ))}
        </svg>
      </div>
    </div>
  );
}
