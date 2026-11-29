import { useEffect, useMemo, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { GameViewport, type GameControllerHandle } from './components/GameViewport';
import { NightIntroOverlay } from './components/NightIntroOverlay';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { createInitialGameState, toHudSnapshot } from './game/gameState';
import { hasSavedProgress, loadSavedProgress, loadSavedQuality } from './game/progression';
import type { GraphicsQuality, HudSnapshot } from './game/types';

function detectDefaultQuality(): GraphicsQuality {
  if (typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) {
    return 'medium';
  }
  return 'high';
}

export default function App() {
  const autostart = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  }, []);

  const initialQuality = useMemo(() => loadSavedQuality(detectDefaultQuality()), []);
  const controllerRef = useRef<GameControllerHandle | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => {
    const progress = loadSavedProgress();
    return toHudSnapshot(
      createInitialGameState({
        quality: initialQuality,
        autostart,
        night: autostart ? 1 : progress.currentNight,
      }),
      [],
      progress,
    );
  });
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);

  useEffect(() => {
    const checkOrientation = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsPortraitMobile(w < 640 && h > w);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    return () => window.removeEventListener('resize', checkOrientation);
  }, []);

  const hasProgress = hasSavedProgress({
    currentNight: hud.night,
    highestUnlockedNight: hud.highestUnlockedNight,
    completedNights: hud.completedNights,
  });

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#05070a]">
      <GameViewport
        initialQuality={initialQuality}
        autostart={autostart}
        controllerRef={controllerRef}
        onHudUpdate={setHud}
      />

      {hud.phase === 'title' && (
        <TitleOverlay
          quality={hud.quality}
          muted={hud.muted}
          savedNight={hud.night}
          hasProgress={hasProgress}
          completedNights={hud.completedNights}
          onContinue={() => controllerRef.current?.continueCampaign()}
          onNewGame={() => controllerRef.current?.startNewGame()}
          onChangeQuality={(q) => controllerRef.current?.setQuality(q)}
          onToggleMute={() => controllerRef.current?.toggleMute()}
        />
      )}

      {hud.phase === 'night_intro' && (
        <NightIntroOverlay
          night={hud.night}
          remainingSeconds={hud.nightIntroTimer}
          onSkip={() => controllerRef.current?.skipNightIntro()}
        />
      )}

      {hud.phase === 'playing' && (
        <GameHUD
          hud={hud}
          onToggleDoor={(side) => controllerRef.current?.toggleDoor(side)}
          onToggleLight={(side) => controllerRef.current?.toggleLight(side)}
          onActivateMusicBox={() => controllerRef.current?.activateMusicBox()}
          onToggleVentSeal={(side) => controllerRef.current?.toggleVentSeal(side)}
          onToggleMonitor={() => controllerRef.current?.toggleMonitor()}
          onSelectCamera={(id) => controllerRef.current?.selectCamera(id)}
          onToggleMute={() => controllerRef.current?.toggleMute()}
          onToggleDebug={() => controllerRef.current?.toggleDebug()}
          onSetAggressiveness={(lvl, id) => controllerRef.current?.setAggressiveness(lvl, id)}
          onPause={() => controllerRef.current?.pauseGame()}
        />
      )}

      <StatusModal
        phase={hud.phase}
        outcome={hud.outcome}
        night={hud.night}
        quality={hud.quality}
        muted={hud.muted}
        snapshot={hud.lastSnapshot}
        onResume={() => controllerRef.current?.resumeGame()}
        onNextNight={() => controllerRef.current?.startNextNight()}
        onRestart={() => controllerRef.current?.restartShift()}
        onReturnTitle={() => controllerRef.current?.returnToTitle()}
        onChangeQuality={(q) => controllerRef.current?.setQuality(q)}
        onToggleMute={() => controllerRef.current?.toggleMute()}
      />

      {/* Non-blocking Android portrait orientation hint */}
      {isPortraitMobile && (
        <div
          role="status"
          className="fixed top-2 left-1/2 -translate-x-1/2 z-40 pointer-events-none bg-[#12161d]/95 border border-[#c98b32] px-3 py-1.5 rounded text-[11px] font-mono text-[#f2e8cf] whitespace-nowrap"
        >
          Gira el dispositivo a horizontal para mejor control
        </div>
      )}
    </main>
  );
}
