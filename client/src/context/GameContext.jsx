import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';

const GameContext = createContext(null);

function getOrCreatePlayerToken() {
  let tok = localStorage.getItem('cp_player_token');
  if (!tok) {
    tok = 'tok_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('cp_player_token', tok);
  }
  return tok;
}

const DEFAULT_CONFIG = {
  maxOvers: 20,
  maxOversPerBowler: 4,
  maxOverseasXI: 4,
  purseCr: 120,
  minSquad: 18,
  maxSquad: 25,
  maxOverseas: 8,
  impactSubEnabled: true,
};

export function GameProvider({ children }) {
  const socketRef = useRef(null);
  const audioCtxRef = useRef(null);
  const gaReadyRef = useRef(false);

  const [playerToken] = useState(getOrCreatePlayerToken);
  const [playerName, setPlayerNameState] = useState(() => localStorage.getItem('cp_name') || '');
  const [lastRoom] = useState(() => localStorage.getItem('cp_last_room') || '');
  const [screen, setScreenState] = useState('landing');
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const sfxRef = useRef(true);
  useEffect(() => { sfxRef.current = sfxEnabled; }, [sfxEnabled]);

  const [toasts, setToasts] = useState([]);
  const [traitsCatalog, setTraitsCatalog] = useState({ battingTraits: {}, bowlingTraits: {}, synergies: {} });
  const [playersCatalog, setPlayersCatalog] = useState([]);
  const [floatingTip, setFloatingTip] = useState(null);

  // Room & Lobby state
  const [roomCode, setRoomCode] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [roomMode, setRoomMode] = useState('prebuilt');
  const [roomConfig, setRoomConfig] = useState(DEFAULT_CONFIG);
  const [teamMeta, setTeamMeta] = useState({});
  const [teams, setTeams] = useState([]);
  const [takenTeams, setTakenTeams] = useState({});
  const [lobbyPlayers, setLobbyPlayers] = useState([]);

  // Auction state
  const [auctionState, setAuctionState] = useState(null);
  const [auctionClock, setAuctionClock] = useState(10);
  const [auctionPaused, setAuctionPaused] = useState(false);
  const [auctionPausedBy, setAuctionPausedBy] = useState('');

  // Squad Build state
  const [myTeam, setMyTeam] = useState('');
  const [mySquad, setMySquad] = useState([]);
  const [myXI, setMyXI] = useState([]);
  const [myImpact, setMyImpact] = useState([]);
  const [squadAnalysis, setSquadAnalysis] = useState(null);
  const [squadSubmitted, setSquadSubmitted] = useState(false);

  // Match Day state
  const [matchPhase, setMatchPhase] = useState('toss');
  const [schedule, setSchedule] = useState([]);
  const [pointsTable, setPointsTable] = useState([]);
  const [playoffs, setPlayoffs] = useState([]);
  const [leaderboards, setLeaderboards] = useState(null);
  const [currentMatchNum, setCurrentMatchNum] = useState(null);
  const [tossData, setTossData] = useState(null);
  const [waitingToss, setWaitingToss] = useState(false);

  const [liveMatch, setLiveMatch] = useState({
    inningsNum: 1,
    battingTeam: '',
    bowlingTeam: '',
    target: null,
    venue: null,
    runs: 0,
    wickets: 0,
    overs: '0.0',
    winProbability: { batting: 50, bowling: 50 },
    striker: null,
    nonStriker: null,
    bowler: null,
    strikerDna: null,
    nonStrikerDna: null,
    bowlerDna: null,
    bowlerComposure: 65,
    thisOverPills: [],
    activeSynergies: [],
    nextBallOdds: null,
    milestones: [],
    commentaryFeed: [],
    scorecard: null,
    wagonShots: [],
    pitchPoints: [],
    lastPitchLength: 'Good Length',
    wormSeries: { 1: [], 2: [] },
    manhattanSeries: { 1: [], 2: [] },
    eligibleBowlers: [],
    tactics: { battingIntent: 'BALANCED', bowlingIntent: 'BALANCED', fieldPreset: 'RING', bowlingPlan: 'AUTO' },
    speedMode: '1x',
    isPaused: false,
    pausedBy: '',
    reactionFeed: '',
  });
  const [quickPrompt, setQuickPrompt] = useState(null);
  const [breakData, setBreakData] = useState(null);
  const [waitingImpact, setWaitingImpact] = useState(false);
  const [resultData, setResultData] = useState(null);
  const [punditDesk, setPunditDesk] = useState({ innings_break: null, match_end: null });
  const [tournamentWinner, setTournamentWinner] = useState('');

  // Keep refs for socket closures
  const myTeamRef = useRef(myTeam);
  useEffect(() => { myTeamRef.current = myTeam; }, [myTeam]);

  const setPlayerName = useCallback((name) => {
    setPlayerNameState(name);
    if (name.trim()) localStorage.setItem('cp_name', name.trim());
  }, []);

  const toast = useCallback((msg, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3200);
  }, []);

  const trackEvent = useCallback((eventName, params = {}) => {
    if (!gaReadyRef.current || typeof window.gtag !== 'function') return;
    try { window.gtag('event', eventName, params); } catch (_) {}
  }, []);

  const setScreen = useCallback((next) => {
    setScreenState(next);
    setFloatingTip(null);
    trackEvent('screen_view', { screen_name: next });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [trackEvent]);

  const playSfx = useCallback((type) => {
    if (!sfxRef.current) return;
    try {
      audioCtxRef.current = audioCtxRef.current || new (window.AudioContext || window.webkitAudioContext)();
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      const now = ctx.currentTime;
      if (type === 'six') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.18);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.start(now); osc.stop(now + 0.26);
      } else if (type === 'four') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(620, now + 0.12);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.start(now); osc.stop(now + 0.17);
      } else if (type === 'wicket') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.28);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        osc.start(now); osc.stop(now + 0.33);
      }
    } catch (_) {}
  }, []);

  const playerDnaByName = useMemo(() => {
    const map = new Map();
    for (const p of playersCatalog) map.set(p.name.toLowerCase(), p);
    return map;
  }, [playersCatalog]);

  const getPlayerDna = useCallback((name) => {
    return playerDnaByName.get(String(name || '').toLowerCase()) || {
      id: String(name || '').toLowerCase().replace(/\s+/g, '_'),
      name,
      role: 'BAT',
      hand: 'RHB',
      bowlStyle: 'NONE',
      isWK: false,
      overseas: false,
      stats: { bat: { pwr: 75, con: 75, plc: 75, clt: 75 }, bowl: { wkt: 40, ecn: 45, dth: 40, var: 40 }, fld: 75 },
      traits: [],
    };
  }, [playerDnaByName]);

  // Load catalogs & optional GA4
  useEffect(() => {
    fetch('/api/traits').then(r => r.json()).then(setTraitsCatalog).catch(() => {});
    fetch('/api/players').then(r => r.json()).then(setPlayersCatalog).catch(() => {});
    fetch('/api/config').then(r => r.json()).then(({ gaMeasurementId }) => {
      if (!gaMeasurementId || !/^G-[A-Z0-9]+$/i.test(gaMeasurementId)) return;
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());
      window.gtag('config', gaMeasurementId, { anonymize_ip: true });
      const s = document.createElement('script');
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`;
      document.head.appendChild(s);
      gaReadyRef.current = true;
    }).catch(() => {});
  }, []);

  // Quick decision prompt countdown timer
  useEffect(() => {
    if (!quickPrompt || quickPrompt.sec <= 0) return;
    const t = setTimeout(() => {
      setQuickPrompt(prev => (prev && prev.sec > 1 ? { ...prev, sec: prev.sec - 1 } : null));
    }, 1000);
    return () => clearTimeout(t);
  }, [quickPrompt]);

  // Socket.IO connection & listeners
  useEffect(() => {
    const socket = io();
    socketRef.current = socket;

    socket.on('error-msg', (msg) => toast(msg, 'error'));

    socket.on('room-created', (data) => {
      setRoomCode(data.code);
      setIsHost(true);
      setTeamMeta(data.teamMeta || {});
      setRoomMode(data.mode || 'prebuilt');
      if (data.config) setRoomConfig(data.config);
      localStorage.setItem('cp_last_room', data.code);
      trackEvent('room_created', { mode: data.mode || 'standard', overs: data.config?.maxOvers || 20 });

      if (data.phase === 'team-select') {
        setTeams(data.teams || []);
        setTakenTeams(data.takenTeams || {});
        setScreen('teamSelect');
        toast(`Room ${data.code} created (${data.config?.maxOvers || 20} overs)! Pick your team.`, 'success');
      } else {
        setScreen('lobby');
        toast(`Room ${data.code} created!`, 'success');
      }
    });

    socket.on('room-joined', (data) => {
      setRoomCode(data.code);
      setIsHost(Boolean(data.isHost));
      setTeamMeta(data.teamMeta || {});
      if (data.config) setRoomConfig(data.config);
      localStorage.setItem('cp_last_room', data.code);
      trackEvent('room_joined', { phase: data.phase || 'lobby' });

      if (data.phase === 'team-select') {
        setTeams(data.teams || []);
        setTakenTeams(data.takenTeams || {});
        setScreen('teamSelect');
        toast('Joined room! Pick your team.', 'success');
      } else if (data.phase === 'lobby') {
        setScreen('lobby');
        toast(`Joined Room ${data.code}!`, 'success');
      }
    });

    socket.on('lobby-update', ({ players }) => setLobbyPlayers(players || []));

    socket.on('phase-team-select', ({ teams: tList, teamMeta: meta, takenTeams: taken }) => {
      if (meta) setTeamMeta(meta);
      setTeams(tList || []);
      setTakenTeams(taken || {});
      setScreen('teamSelect');
    });

    socket.on('team-selected', ({ playerToken: tok, teamName, takenTeams: taken }) => {
      if (tok === playerToken) setMyTeam(teamName);
      setTakenTeams(taken || {});
    });

    socket.on('auction:state', (snap) => {
      setAuctionState(snap);
      if (snap?.currentLot) setAuctionClock(snap.currentLot.clockSec);
      setScreen('auction');
    });

    socket.on('auction:tick', ({ clockSec }) => setAuctionClock(clockSec));

    socket.on('auction:pause-state', ({ isPaused, pausedBy }) => {
      setAuctionPaused(Boolean(isPaused));
      setAuctionPausedBy(pausedBy || 'Owner');
    });

    socket.on('auction:lot-closed', ({ outcome }) => {
      if (outcome.type === 'sold') {
        toast(`SOLD! ${outcome.player.name} → ${outcome.teamName} for ₹${outcome.priceCr} Cr`, 'success');
      } else {
        toast(`UNSOLD: ${outcome.player.name}`, 'info');
      }
    });

    socket.on('phase-squad-build', ({ teamName, squad, analysis }) => {
      setMyTeam(teamName);
      setMySquad(squad || []);
      setMyXI([]);
      setMyImpact([]);
      setSquadAnalysis(analysis || null);
      setSquadSubmitted(false);
      setScreen('squadBuild');
    });

    socket.on('schedule-ready', ({ schedule: sched, pointsTable: pt }) => {
      setSchedule(sched || []);
      setPointsTable(pt || []);
      setScreen('match');
    });

    socket.on('playoffs:started', ({ playoffBracket, pointsTable: pt, leaderboards: lb }) => {
      setPlayoffs(playoffBracket || []);
      if (pt) setPointsTable(pt);
      if (lb) setLeaderboards(lb);
      toast('🏆 IPL Playoffs have begun!', 'success');
    });

    socket.on('match-toss', (data) => {
      if (data.pointsTable) setPointsTable(data.pointsTable);
      if (data.match?.num) setCurrentMatchNum(data.match.num);
      setTossData(data);
      setWaitingToss(false);
      setMatchPhase('toss');
      setScreen('match');
      const isMyMatch = data.match && (data.match.teamA === myTeamRef.current || data.match.teamB === myTeamRef.current);
      if (!data.awaitingDecision && !isMyMatch) {
        socket.emit('confirm-lineup');
      }
    });

    socket.on('innings-start', ({ inningsNum, battingTeam, bowlingTeam, target, venue, eligibleBowlers }) => {
      setMatchPhase('live');
      setQuickPrompt(null);
      setLiveMatch(prev => ({
        ...prev,
        inningsNum,
        battingTeam,
        bowlingTeam,
        target,
        venue,
        runs: 0,
        wickets: 0,
        overs: '0.0',
        winProbability: { batting: 50, bowling: 50 },
        striker: null,
        nonStriker: null,
        bowler: null,
        thisOverPills: [],
        activeSynergies: [],
        milestones: [],
        commentaryFeed: [],
        scorecard: null,
        wagonShots: [],
        pitchPoints: [],
        lastPitchLength: 'Good Length',
        wormSeries: inningsNum === 1 ? { 1: [], 2: [] } : prev.wormSeries,
        manhattanSeries: inningsNum === 1 ? { 1: [], 2: [] } : prev.manhattanSeries,
        eligibleBowlers: eligibleBowlers || [],
        isPaused: false,
        pausedBy: '',
      }));
    });

    socket.on('match:ball', (data) => {
      const { event, pill, commentary, milestones, winProbability, activeSynergies,
        thisOverPills, striker, nonStriker, bowler, strikerDna, nonStrikerDna, bowlerDna,
        bowlerComposure, nextBallOdds, tactics, scorecard } = data;

      if (event.wicket) playSfx('wicket');
      else if (event.runs.batter === 6) playSfx('six');
      else if (event.runs.batter === 4) playSfx('four');

      setLiveMatch(prev => {
        const nextWagon = event.batting?.zone && (event.runs.batter > 0 || event.wicket)
          ? [...prev.wagonShots.slice(-34), { zone: event.batting.zone, runs: event.runs.batter, wicket: Boolean(event.wicket) }]
          : prev.wagonShots;
        const nextPitch = event.delivery?.actualLength
          ? [...prev.pitchPoints.slice(-23), { length: event.delivery.actualLength, line: event.delivery.intendedLine, wicket: Boolean(event.wicket), runs: event.runs.batter }]
          : prev.pitchPoints;
        const nextComm = [{
          id: `${event.sequence || Date.now()}-${Math.random()}`,
          over: event.scoreAfter.overs,
          pill,
          text: commentary,
          isWicket: Boolean(event.wicket),
          isBoundary: event.runs.batter >= 4,
        }, ...prev.commentaryFeed].slice(0, 60);

        return {
          ...prev,
          runs: event.scoreAfter.runs,
          wickets: event.scoreAfter.wickets,
          overs: event.scoreAfter.overs,
          winProbability: winProbability || prev.winProbability,
          striker: striker || prev.striker,
          nonStriker: nonStriker || prev.nonStriker,
          bowler: bowler || prev.bowler,
          strikerDna: strikerDna || prev.strikerDna,
          nonStrikerDna: nonStrikerDna || prev.nonStrikerDna,
          bowlerDna: bowlerDna || prev.bowlerDna,
          bowlerComposure: bowlerComposure ?? prev.bowlerComposure,
          thisOverPills: thisOverPills || [],
          activeSynergies: activeSynergies || [],
          nextBallOdds: nextBallOdds || prev.nextBallOdds,
          milestones: (milestones && milestones.length) ? milestones : prev.milestones,
          commentaryFeed: nextComm,
          scorecard: scorecard || prev.scorecard,
          wagonShots: nextWagon,
          pitchPoints: nextPitch,
          lastPitchLength: event.delivery?.actualLength ? event.delivery.actualLength.replace(/_/g, ' ') : prev.lastPitchLength,
          tactics: tactics ? { ...prev.tactics, ...tactics } : prev.tactics,
        };
      });
    });

    socket.on('match:over-end', ({ inningsNum, overNum, runsThisOver, totalRuns, wicketsThisOver, eligibleBowlers }) => {
      setLiveMatch(prev => ({
        ...prev,
        eligibleBowlers: eligibleBowlers || prev.eligibleBowlers,
        wormSeries: {
          ...prev.wormSeries,
          [inningsNum]: [...(prev.wormSeries[inningsNum] || []), { over: overNum, runs: totalRuns, wickets: wicketsThisOver }],
        },
        manhattanSeries: {
          ...prev.manhattanSeries,
          [inningsNum]: [...(prev.manhattanSeries[inningsNum] || []), { over: overNum, runs: runsThisOver }],
        },
      }));
    });

    socket.on('speed:updated', ({ speedMode }) => {
      setLiveMatch(prev => ({ ...prev, speedMode }));
    });

    socket.on('match:pause-state', ({ isPaused, pausedBy }) => {
      setLiveMatch(prev => ({ ...prev, isPaused: Boolean(isPaused), pausedBy: pausedBy || 'Player' }));
    });

    socket.on('tactic:updated', (tactics) => {
      if (tactics) setLiveMatch(prev => ({ ...prev, tactics: { ...prev.tactics, ...tactics } }));
    });

    socket.on('spectator:reaction', ({ name, emoji }) => {
      setLiveMatch(prev => ({ ...prev, reactionFeed: `${name} ${emoji}` }));
    });

    socket.on('match:select-bowler-prompt', ({ durationSec, bowlingTeam, eligibleBowlers }) => {
      if (myTeamRef.current !== bowlingTeam) return;
      setQuickPrompt({ type: 'bowler', sec: durationSec, items: eligibleBowlers || [] });
    });
    socket.on('match:select-bowler-close', () => setQuickPrompt(null));

    socket.on('match:select-batter-prompt', ({ durationSec, battingTeam, currentIncomingId, availableBatters }) => {
      if (myTeamRef.current !== battingTeam) return;
      setQuickPrompt({ type: 'batter', sec: durationSec, currentIncomingId, items: availableBatters || [] });
    });
    socket.on('match:select-batter-close', () => setQuickPrompt(null));

    socket.on('match:pundit-desk', ({ stage, text, source }) => {
      setPunditDesk(prev => ({ ...prev, [stage]: { text, source } }));
    });

    socket.on('innings-break', (data) => {
      setBreakData(data);
      setWaitingImpact(false);
      setPunditDesk(prev => ({ ...prev, innings_break: null }));
      setMatchPhase('break');
      const isMyMatch = data.battingTeam === myTeamRef.current || data.bowlingTeam === myTeamRef.current;
      if (!isMyMatch) socket.emit('confirm-impact');
    });

    socket.on('match-result', (data) => {
      if (data.pointsTable) setPointsTable(data.pointsTable);
      if (data.playoffBracket) setPlayoffs(data.playoffBracket);
      if (data.leaderboards) setLeaderboards(data.leaderboards);
      if (data.matchResults) {
        setSchedule(prev => prev.map(m => {
          const found = data.matchResults.find(r => r.num === m.num);
          return found ? { ...m, result: found.result } : m;
        }));
      }
      setPunditDesk(prev => ({ ...prev, match_end: null }));
      setResultData(data);
      setMatchPhase('result');
    });

    socket.on('tournament-complete', ({ pointsTable: pt, playoffBracket, leaderboards: lb, winner }) => {
      if (pt) setPointsTable(pt);
      if (playoffBracket) setPlayoffs(playoffBracket);
      if (lb) setLeaderboards(lb);
      setTournamentWinner(winner || '');
      setMatchPhase('tournament');
    });

    socket.on('room:rejoin-state', (payload) => {
      if (!payload) return;
      setIsHost(Boolean(payload.isHost));
      if (payload.config) setRoomConfig(payload.config);
      if (payload.myTeam) setMyTeam(payload.myTeam);
      if (payload.myXI?.length) setMyXI(payload.myXI);
      if (payload.myImpact?.length) setMyImpact(payload.myImpact);
      if (payload.schedule) setSchedule(payload.schedule);
      if (payload.pointsTable) setPointsTable(payload.pointsTable);
      if (payload.playoffBracket) setPlayoffs(payload.playoffBracket);
      if (payload.leaderboards) setLeaderboards(payload.leaderboards);

      if (payload.phase === 'auction' && payload.auctionSnapshot) {
        setAuctionState(payload.auctionSnapshot);
        setAuctionPaused(Boolean(payload.isPaused));
        setAuctionPausedBy(payload.pausedBy || 'Saved');
        setScreen('auction');
        toast('🔄 Restored live auction session!', 'success');
      } else if (payload.phase === 'squad-build') {
        setMySquad(payload.mySquad || []);
        setScreen('squadBuild');
        toast('🔄 Restored your Squad Builder!', 'success');
      } else if (payload.phase === 'match-day') {
        if (payload.currentMatchMeta?.num) setCurrentMatchNum(payload.currentMatchMeta.num);
        setScreen('match');
        const snap = payload.matchSnapshot;
        if (snap) {
          const sc = snap.inningsNum === 2 && snap.scorecard2 ? snap.scorecard2 : snap.scorecard1;
          if (snap.status === 'completed') {
            setResultData({ result: snap.resultText || 'Match Completed', hasNextMatch: true });
            setMatchPhase('result');
          } else if (sc) {
            setMatchPhase('live');
            setLiveMatch(prev => ({
              ...prev,
              inningsNum: snap.inningsNum,
              battingTeam: sc.battingTeam,
              bowlingTeam: sc.bowlingTeam,
              target: sc.target || null,
              venue: snap.venue || null,
              runs: sc.runs,
              wickets: sc.wickets,
              overs: sc.overs,
              scorecard: sc,
              isPaused: Boolean(payload.isPaused),
              pausedBy: payload.pausedBy || 'Saved',
            }));
          }
        }
        toast('🔄 Restored saved match session!', 'success');
      }
    });

    return () => { socket.disconnect(); };
  }, [playerToken, playSfx, setScreen, toast, trackEvent]);

  const emit = useCallback((event, payload) => {
    socketRef.current?.emit(event, payload);
  }, []);

  const value = {
    socket: socketRef.current,
    emit,
    playerToken,
    playerName,
    setPlayerName,
    lastRoom,
    screen,
    setScreen,
    sfxEnabled,
    setSfxEnabled,
    toasts,
    toast,
    traitsCatalog,
    playersCatalog,
    getPlayerDna,
    floatingTip,
    setFloatingTip,
    roomCode,
    isHost,
    roomMode,
    roomConfig,
    setRoomConfig,
    teamMeta,
    teams,
    takenTeams,
    lobbyPlayers,
    auctionState,
    auctionClock,
    auctionPaused,
    auctionPausedBy,
    myTeam,
    mySquad,
    myXI,
    setMyXI,
    myImpact,
    setMyImpact,
    squadAnalysis,
    squadSubmitted,
    setSquadSubmitted,
    matchPhase,
    schedule,
    pointsTable,
    playoffs,
    leaderboards,
    currentMatchNum,
    tossData,
    waitingToss,
    setWaitingToss,
    liveMatch,
    setLiveMatch,
    quickPrompt,
    setQuickPrompt,
    breakData,
    waitingImpact,
    setWaitingImpact,
    resultData,
    punditDesk,
    tournamentWinner,
  };

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame() {
  return useContext(GameContext);
}
