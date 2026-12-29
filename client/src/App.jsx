import React from 'react';
import { GameProvider, useGame } from './context/GameContext';
import { HeaderDrawer } from './components/HeaderDrawer';
import { FloatingTooltip } from './components/TraitPill';
import { LandingScreen } from './screens/LandingScreen';
import { CreateRoomScreen } from './screens/CreateRoomScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { TeamSelectScreen } from './screens/TeamSelectScreen';
import { AuctionScreen } from './screens/AuctionScreen';
import { SquadBuildScreen } from './screens/SquadBuildScreen';
import { MatchDayScreen } from './screens/MatchDayScreen';

function AppShell() {
  const { screen, toasts } = useGame();

  return (
    <>
      <HeaderDrawer />
      <main className="main-content">
        <div className="screen active">
          {screen === 'landing' && <LandingScreen />}
          {screen === 'create' && <CreateRoomScreen />}
          {screen === 'lobby' && <LobbyScreen />}
          {screen === 'teamSelect' && <TeamSelectScreen />}
          {screen === 'auction' && <AuctionScreen />}
          {screen === 'squadBuild' && <SquadBuildScreen />}
          {screen === 'match' && <MatchDayScreen />}
        </div>
      </main>

      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className={`toast ${t.type}`}>{t.msg}</div>
        ))}
      </div>
      <FloatingTooltip />
    </>
  );
}

export default function App() {
  return (
    <GameProvider>
      <AppShell />
    </GameProvider>
  );
}
