import React, { useState } from 'react';
import { useGame } from '../context/GameContext';

export function TournamentHub() {
  const { pointsTable, schedule, playoffs, leaderboards, currentMatchNum, teamMeta } = useGame();
  const [hubTab, setHubTab] = useState('points');

  return (
    <aside className="match-sidebar">
      <div className="hub-tabs">
        <button className={`hub-tab ${hubTab === 'points' ? 'active' : ''}`} onClick={() => setHubTab('points')}>📊 Table</button>
        <button className={`hub-tab ${hubTab === 'schedule' ? 'active' : ''}`} onClick={() => setHubTab('schedule')}>📅 Fixtures</button>
        <button className={`hub-tab ${hubTab === 'playoffs' ? 'active' : ''}`} onClick={() => setHubTab('playoffs')}>🏆 Playoffs</button>
        <button className={`hub-tab ${hubTab === 'caps' ? 'active' : ''}`} onClick={() => setHubTab('caps')}>🧢 Caps</button>
      </div>

      {hubTab === 'points' && (
        <div className="sidebar-section">
          <h3>📊 Points Table</h3>
          <div id="pointsTableContainer">
            {pointsTable.length > 0 ? (
              <table className="pts-table">
                <thead>
                  <tr><th>Team</th><th>P</th><th>W</th><th>L</th><th>Pts</th><th>NRR</th></tr>
                </thead>
                <tbody>
                  {pointsTable.map(r => (
                    <tr key={r.team}>
                      <td>{r.team}</td>
                      <td>{r.played}</td>
                      <td>{r.won}</td>
                      <td>{r.lost}</td>
                      <td><strong>{r.pts}</strong></td>
                      <td>{r.nrr >= 0 ? '+' : ''}{r.nrr.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="section-desc">Standings will appear once league begins.</p>}
          </div>
        </div>
      )}

      {hubTab === 'schedule' && (
        <div className="sidebar-section">
          <h3>📅 Schedule</h3>
          <div className="schedule-list">
            {schedule.map(m => {
              const m1 = teamMeta[m.teamA] || { short: m.teamA.substring(0, 3) };
              const m2 = teamMeta[m.teamB] || { short: m.teamB.substring(0, 3) };
              return (
                <div key={m.num} className={`sched-item ${m.num === currentMatchNum ? 'current' : ''}`}>
                  <span>{m.num}. {m1.short} vs {m2.short}</span>
                  {m.result && <span className="sched-result">{m.result}</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {hubTab === 'playoffs' && (
        <div className="sidebar-section">
          <h3>🏆 IPL Playoffs</h3>
          {playoffs.length > 0 ? playoffs.map((p, idx) => (
            <div key={idx} className="sched-item">
              <strong>{p.label}:</strong> {p.teamA || 'TBD'} vs {p.teamB || 'TBD'} {p.winner ? `→ 🏆 ${p.winner}` : ''}
            </div>
          )) : <p className="section-desc">Top 4 qualify after league stage.</p>}
        </div>
      )}

      {hubTab === 'caps' && (
        <div className="sidebar-section">
          <h3>🧢 Orange / Purple / MVP</h3>
          {leaderboards ? (
            <div>
              <h4><span className="cap-emoji cap-orange">🧢</span> Orange Cap</h4>
              {(leaderboards.orangeCap || []).slice(0, 3).map(p => (
                <div key={p.name}><span className="cap-emoji cap-orange">🧢</span> {p.name}: <strong>{p.runs}</strong> runs</div>
              ))}
              <h4 style={{ marginTop: 10 }}><span className="cap-emoji cap-purple">🧢</span> Purple Cap</h4>
              {(leaderboards.purpleCap || []).slice(0, 3).map(p => (
                <div key={p.name}><span className="cap-emoji cap-purple">🧢</span> {p.name}: <strong>{p.wickets}</strong> wkts</div>
              ))}
              <h4 style={{ marginTop: 10 }}>⭐ MVP</h4>
              {(leaderboards.mvpLeaderboard || []).slice(0, 3).map(p => (
                <div key={p.name}>⭐ {p.name}: <strong>{p.points}</strong> pts</div>
              ))}
            </div>
          ) : <p className="section-desc">Stats appear after Match 1.</p>}
        </div>
      )}
    </aside>
  );
}
