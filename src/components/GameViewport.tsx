import { useEffect, useRef, useState } from 'react';
import { AIDirector } from '../game/ai';
import { AudioEngine } from '../game/audio';
import { CameraSystem } from '../game/cameras';
import {
  activateMusicBox,
  applySwipeDeltaToYaw,
  beginShiftFromIntro,
  canActivateMusicBox,
  canToggleDoor,
  canToggleVentSeal,
  clampOfficeYaw,
  createInitialGameState,
  resetForNewShift,
  selectCameraFeed,
  stepNightIntro,
  stepShiftSimulation,
  toHudSnapshot,
  toggleDebugMode,
  toggleDoor,
  toggleHallLight,
  toggleMonitor,
  toggleVentSeal,
  triggerJumpscareDefeat,
} from '../game/gameState';
import { AdaptiveResolutionController } from '../game/performance';
import {
  advanceProgressOnNightWin,
  hasSavedProgress,
  loadSavedProgress,
  resetCampaignProgress,
  saveCampaignProgress,
  saveGraphicsQuality,
  TOTAL_NIGHTS,
} from '../game/progression';
import { OfficeSceneManager } from '../game/scene';
import type {
  AnimatronicVariant,
  CameraFeedId,
  DoorSide,
  GameState,
  GraphicsQuality,
  HudSnapshot,
} from '../game/types';

export interface GameControllerHandle {
  continueCampaign: () => void;
  startNewGame: () => void;
  startNextNight: () => void;
  skipNightIntro: () => void;
  restartShift: () => void;
  returnToTitle: () => void;
  pauseGame: () => void;
  resumeGame: () => void;
  toggleDoor: (side: DoorSide) => void;
  toggleLight: (side: DoorSide) => void;
  activateMusicBox: () => void;
  toggleVentSeal: (side: DoorSide) => void;
  toggleMonitor: () => void;
  selectCamera: (id: CameraFeedId) => void;
  setQuality: (q: GraphicsQuality) => void;
  toggleMute: () => void;
  toggleDebug: () => void;
  setAggressiveness: (level: number, animatronicId?: string) => void;
}

interface GameViewportProps {
  initialQuality: GraphicsQuality;
  autostart: boolean;
  controllerRef: React.MutableRefObject<GameControllerHandle | null>;
  onHudUpdate: (snapshot: HudSnapshot) => void;
}

export function GameViewport({
  initialQuality,
  autostart,
  controllerRef,
  onHudUpdate,
}: GameViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onHudUpdateRef = useRef(onHudUpdate);
  onHudUpdateRef.current = onHudUpdate;

  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let sceneMgr: OfficeSceneManager | null = null;
    try {
      sceneMgr = new OfficeSceneManager(container, initialQuality);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al inicializar WebGL.';
      setWebglError(msg);
      return;
    }

    const cameraSys = new CameraSystem(
      (container.clientWidth || 800) / Math.max(1, container.clientHeight || 450),
    );
    sceneMgr.setupPostProcessing(cameraSys.camera, initialQuality);
    if (!sceneMgr.isSoftwareGl) {
      sceneMgr.renderer.compile(sceneMgr.scene, cameraSys.camera);
    }

    let savedProgress = loadSavedProgress();
    const audio = new AudioEngine();
    const adaptiveRes = new AdaptiveResolutionController();

    const unlockOnce = () => {
      audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });
    window.addEventListener('touchstart', unlockOnce, { passive: true });

    const startNight = autostart ? 1 : savedProgress.currentNight;
    const ai = new AIDirector(undefined, undefined, startNight);
    let activeAttacker: { id: string; name: string; variant: AnimatronicVariant } | null = null;
    let state: GameState = createInitialGameState({
      quality: initialQuality,
      autostart,
      night: startNight,
    });
    document.body.dataset.state = state.phase;

    const keysPressed = new Set<string>();
    let lastSyncedHud = toHudSnapshot(state, ai.getAnimatronicSnapshots(), savedProgress);
    let lastHudSyncTime = 0;
    onHudUpdateRef.current(lastSyncedHud);

    const syncHudNow = (force = false) => {
      const animSnapshots = ai.getAnimatronicSnapshots();
      const next = toHudSnapshot(state, animSnapshots, savedProgress);
      const animChanged =
        animSnapshots.length !== lastSyncedHud.animatronics.length ||
        animSnapshots.some((nextAnim, idx) => {
          const prevAnim = lastSyncedHud.animatronics[idx];
          return (
            !prevAnim ||
            prevAnim.currentRoom !== nextAnim.currentRoom ||
            prevAnim.targetRoom !== nextAnim.targetRoom ||
            prevAnim.mode !== nextAnim.mode ||
            prevAnim.ventBranch !== nextAnim.ventBranch ||
            prevAnim.aggressiveness !== nextAnim.aggressiveness ||
            (next.debugMode &&
              (prevAnim.waitTimer !== nextAnim.waitTimer ||
                prevAnim.freezeTimer !== nextAnim.freezeTimer))
          );
        });

      const changed =
        force ||
        animChanged ||
        next.phase !== lastSyncedHud.phase ||
        next.outcome !== lastSyncedHud.outcome ||
        next.night !== lastSyncedHud.night ||
        next.nightIntroTimer !== lastSyncedHud.nightIntroTimer ||
        next.highestUnlockedNight !== lastSyncedHud.highestUnlockedNight ||
        next.completedNights.length !== lastSyncedHud.completedNights.length ||
        next.hourLabel !== lastSyncedHud.hourLabel ||
        next.debugMode !== lastSyncedHud.debugMode ||
        next.monitorOpen !== lastSyncedHud.monitorOpen ||
        next.activeCamera !== lastSyncedHud.activeCamera ||
        next.leftDoorClosed !== lastSyncedHud.leftDoorClosed ||
        next.rightDoorClosed !== lastSyncedHud.rightDoorClosed ||
        next.leftDoorCooldown !== lastSyncedHud.leftDoorCooldown ||
        next.rightDoorCooldown !== lastSyncedHud.rightDoorCooldown ||
        next.doorOverheat !== lastSyncedHud.doorOverheat ||
        next.overheatLockout !== lastSyncedHud.overheatLockout ||
        next.musicBoxRoom !== lastSyncedHud.musicBoxRoom ||
        next.musicBoxActiveTimer !== lastSyncedHud.musicBoxActiveTimer ||
        next.musicBoxCooldown !== lastSyncedHud.musicBoxCooldown ||
        next.sealedVent !== lastSyncedHud.sealedVent ||
        next.ventCooldown !== lastSyncedHud.ventCooldown ||
        next.leftLightOn !== lastSyncedHud.leftLightOn ||
        next.rightLightOn !== lastSyncedHud.rightLightOn ||
        next.quality !== lastSyncedHud.quality ||
        next.muted !== lastSyncedHud.muted ||
        Math.abs(next.yawNormalized - lastSyncedHud.yawNormalized) >= 0.04;

      if (changed) {
        lastSyncedHud = next;
        document.body.dataset.state = state.phase;
        onHudUpdateRef.current(next);
      }
    };

    const handleDoorToggle = (side: DoorSide) => {
      if (ai.isAnyAttacking()) return;
      audio.unlock();
      if (!canToggleDoor(state, side)) {
        if (state.phase === 'playing' && !state.systems.monitorOpen) {
          audio.playDoorCooldownRejected(side);
        }
        return;
      }
      const prev = side === 'left' ? state.systems.leftDoorClosed : state.systems.rightDoorClosed;
      const next = toggleDoor(state, side);
      if (next !== state) {
        state = next;
        audio.playDoorSlam(!prev, side);
        cameraSys.addShake(0.32);
        syncHudNow(true);
      }
    };

    const handleLightToggle = (side: DoorSide) => {
      if (ai.isAnyAttacking()) return;
      audio.unlock();
      const next = toggleHallLight(state, side);
      if (next !== state) {
        state = next;
        audio.playUiSound('toggle');
        syncHudNow(true);
      }
    };

    const handleActivateMusicBox = () => {
      if (ai.isAnyAttacking()) return;
      audio.unlock();
      if (!canActivateMusicBox(state)) {
        if (state.phase === 'playing') {
          audio.playUiSound('disabled');
        }
        return;
      }
      const next = activateMusicBox(state);
      if (next !== state) {
        state = next;
        audio.playUiSound('confirm');
        audio.playMusicBoxLure(next.systems.musicBoxRoom ?? 'CAM_1A');
        syncHudNow(true);
      }
    };

    const handleToggleVentSeal = (side: DoorSide) => {
      if (ai.isAnyAttacking()) return;
      audio.unlock();
      if (!canToggleVentSeal(state)) {
        if (state.phase === 'playing') {
          audio.playUiSound('disabled');
        }
        return;
      }
      const next = toggleVentSeal(state, side);
      if (next !== state) {
        state = next;
        audio.playVentSealToggle(next.systems.sealedVent === side, side);
        cameraSys.addShake(0.18);
        syncHudNow(true);
      }
    };

    const handleMonitorToggle = () => {
      if (ai.isAnyAttacking()) return;
      audio.unlock();
      const next = toggleMonitor(state);
      if (next !== state) {
        state = next;
        if (state.systems.monitorOpen) {
          sceneMgr?.triggerCameraGlitch(1.0);
        }
        audio.playCameraToggle(state.systems.monitorOpen);
        syncHudNow(true);
      }
    };

    const handleSelectCamera = (id: CameraFeedId) => {
      audio.unlock();
      const next = selectCameraFeed(state, id);
      if (next !== state) {
        state = next;
        sceneMgr?.triggerCameraGlitch(1.0);
        audio.playCameraSwitch();
        syncHudNow(true);
      }
    };

    const startNightWithIntro = (night: number) => {
      audio.unlock();
      audio.playUiSound('confirm');
      audio.playNightStartChime();
      activeAttacker = null;
      ai.reset(1337 + night * 197, night);
      state = resetForNewShift(state, { night, showIntro: true });
      keysPressed.clear();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      syncHudNow(true);
    };

    const handleContinueCampaign = () => {
      savedProgress = loadSavedProgress();
      startNightWithIntro(savedProgress.currentNight);
    };

    const handleNewGame = () => {
      savedProgress = resetCampaignProgress();
      startNightWithIntro(1);
    };

    const handleNextNight = () => {
      const nextNight = Math.min(TOTAL_NIGHTS, state.night + 1);
      savedProgress = saveCampaignProgress({
        ...savedProgress,
        currentNight: nextNight,
      });
      startNightWithIntro(nextNight);
    };

    const handleRestartShift = () => {
      startNightWithIntro(state.night);
    };

    const handleSkipNightIntro = () => {
      audio.unlock();
      audio.playUiSound('click');
      state = beginShiftFromIntro(state);
      syncHudNow(true);
    };

    const handleReturnTitle = () => {
      audio.unlock();
      audio.playUiSound('back');
      keysPressed.clear();
      activeAttacker = null;
      savedProgress = loadSavedProgress();
      ai.reset(1337, savedProgress.currentNight);
      state = createInitialGameState({
        quality: state.quality,
        muted: state.muted,
        night: savedProgress.currentNight,
        autostart: false,
        debugMode: state.debugMode,
      });
      syncHudNow(true);
    };

    const handlePause = () => {
      if (state.phase === 'playing' && !ai.isAnyAttacking()) {
        audio.unlock();
        audio.playUiSound('back');
        keysPressed.clear();
        state = { ...state, phase: 'paused' };
        audio.updateContinuousState({
          dt: 0,
          phase: 'paused',
          yaw: state.yaw,
          fanRunning: false,
          lightActive: false,
          lightSide: null,
          monitorOpen: false,
          activeCamera: state.systems.activeCamera,
          ventAlertSide: null,
        });
        syncHudNow(true);
      }
    };

    const handleResume = () => {
      if (state.phase === 'paused') {
        audio.unlock();
        audio.playUiSound('confirm');
        keysPressed.clear();
        state = { ...state, phase: 'playing' };
        syncHudNow(true);
      }
    };

    const handleSetQuality = (q: GraphicsQuality) => {
      audio.unlock();
      audio.playUiSound('quality');
      state = { ...state, quality: q };
      saveGraphicsQuality(q);
      adaptiveRes.reset(1.0);
      sceneMgr?.applyQuality(q);
      syncHudNow(true);
    };

    const handleToggleMute = () => {
      audio.unlock();
      const nextMuted = !state.muted;
      state = { ...state, muted: nextMuted };
      audio.setMuted(nextMuted);
      if (!nextMuted) {
        audio.playUiSound('toggle');
      }
      syncHudNow(true);
    };

    const handleToggleDebug = () => {
      audio.unlock();
      audio.playUiSound('toggle');
      state = toggleDebugMode(state);
      syncHudNow(true);
    };

    const handleSetAggressiveness = (level: number, animatronicId?: string) => {
      audio.unlock();
      audio.playUiSound('click');
      ai.setAnimatronicAggressiveness(level, animatronicId);
      syncHudNow(true);
    };

    controllerRef.current = {
      continueCampaign: handleContinueCampaign,
      startNewGame: handleNewGame,
      startNextNight: handleNextNight,
      skipNightIntro: handleSkipNightIntro,
      restartShift: handleRestartShift,
      returnToTitle: handleReturnTitle,
      pauseGame: handlePause,
      resumeGame: handleResume,
      toggleDoor: handleDoorToggle,
      toggleLight: handleLightToggle,
      activateMusicBox: handleActivateMusicBox,
      toggleVentSeal: handleToggleVentSeal,
      toggleMonitor: handleMonitorToggle,
      selectCamera: handleSelectCamera,
      setQuality: handleSetQuality,
      toggleMute: handleToggleMute,
      toggleDebug: handleToggleDebug,
      setAggressiveness: handleSetAggressiveness,
    };

    const canvasEl = sceneMgr.renderer.domElement;
    let activePointerId: number | null = null;
    let pointerStartX = 0;
    let pointerLastX = 0;
    let totalDragPx = 0;

    const onPointerDown = (e: PointerEvent) => {
      audio.unlock();
      if (state.phase !== 'playing' || activePointerId !== null) return;
      activePointerId = e.pointerId;
      pointerStartX = e.clientX;
      pointerLastX = e.clientX;
      totalDragPx = 0;
      try {
        canvasEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic events
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId || state.phase !== 'playing') return;
      const dx = e.clientX - pointerLastX;
      pointerLastX = e.clientX;
      totalDragPx += Math.abs(dx);
      if (!state.systems.monitorOpen && !ai.isAnyAttacking()) {
        const width = container.clientWidth || window.innerWidth;
        state = {
          ...state,
          targetYaw: applySwipeDeltaToYaw(state.targetYaw, dx, width),
        };
      }
    };

    const onPointerUpOrCancel = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId) return;
      activePointerId = null;
      try {
        canvasEl.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      if (
        e.type === 'pointerup' &&
        state.phase === 'playing' &&
        !state.systems.monitorOpen &&
        !ai.isAnyAttacking() &&
        totalDragPx < 10 &&
        Math.abs(e.clientX - pointerStartX) < 10 &&
        sceneMgr
      ) {
        const hit = sceneMgr.raycastInteractable(e.clientX, e.clientY, cameraSys.camera);
        if (hit === 'door-left') handleDoorToggle('left');
        else if (hit === 'door-right') handleDoorToggle('right');
        else if (hit === 'light-left') handleLightToggle('left');
        else if (hit === 'light-right') handleLightToggle('right');
        else if (hit === 'vent-left') handleToggleVentSeal('left');
        else if (hit === 'vent-right') handleToggleVentSeal('right');
        else if (hit === 'monitor') handleMonitorToggle();
      }
    };

    canvasEl.addEventListener('pointerdown', onPointerDown);
    canvasEl.addEventListener('pointermove', onPointerMove);
    canvasEl.addEventListener('pointerup', onPointerUpOrCancel);
    canvasEl.addEventListener('pointercancel', onPointerUpOrCancel);

    const onKeyDown = (e: KeyboardEvent) => {
      if (state.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        if (hasSavedProgress(savedProgress)) {
          handleContinueCampaign();
        } else {
          handleNewGame();
        }
        return;
      }

      if (state.phase === 'night_intro' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleSkipNightIntro();
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!e.repeat) {
          if (state.phase === 'playing') handlePause();
          else if (state.phase === 'paused') handleResume();
        }
        return;
      }

      if (e.code === 'KeyM' && !e.repeat) {
        handleToggleMute();
        return;
      }

      if ((e.code === 'F3' || e.code === 'KeyB') && !e.repeat) {
        e.preventDefault();
        handleToggleDebug();
        return;
      }

      if (state.phase !== 'playing') return;

      keysPressed.add(e.code);

      if (!e.repeat) {
        if (e.code === 'Space') {
          e.preventDefault();
          handleMonitorToggle();
        } else if (e.code === 'KeyQ') {
          handleDoorToggle('left');
        } else if (e.code === 'KeyE') {
          handleDoorToggle('right');
        } else if (e.code === 'Digit1') {
          handleLightToggle('left');
        } else if (e.code === 'Digit2') {
          handleLightToggle('right');
        } else if (e.code === 'Digit3') {
          handleToggleVentSeal('left');
        } else if (e.code === 'Digit4') {
          handleToggleVentSeal('right');
        } else if (e.code === 'KeyR') {
          handleActivateMusicBox();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressed.delete(e.code);
    };

    const clearInputsOnBlur = () => {
      keysPressed.clear();
      activePointerId = null;
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearInputsOnBlur();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputsOnBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('Se perdió el contexto WebGL del dispositivo.');
    };
    canvasEl.addEventListener('webglcontextlost', onContextLost);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        cameraSys.resize(w, h);
        sceneMgr?.resize(w, h);
      }
    });
    resizeObserver.observe(container);

    let frameId = 0;
    let disposed = false;
    let lastTimeMs = performance.now();
    let totalElapsed = 0;

    function afterDraw(cb: () => void) {
      if (!sceneMgr || disposed) return;
      const gl = sceneMgr.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed || !sceneMgr) return;
      const nowMs = performance.now();
      const rawDt = (nowMs - lastTimeMs) / 1000;
      lastTimeMs = nowMs;
      const dt = Math.max(0, Math.min(rawDt, 0.05));
      totalElapsed += dt;

      let lampMultiplier = 1;

      if (state.phase === 'title') {
        cameraSys.updateTitlePan(dt);
      } else if (state.phase === 'night_intro') {
        cameraSys.updateTitlePan(dt * 0.45);
        const prevPhase = state.phase;
        const prevDeci = Math.floor(state.nightIntroTimer * 10);
        state = stepNightIntro(state, dt);
        if (
          state.phase !== prevPhase ||
          Math.floor(state.nightIntroTimer * 10) !== prevDeci
        ) {
          syncHudNow(state.phase === 'playing');
        }
      } else if (state.phase === 'playing') {
        if (!state.systems.monitorOpen && !ai.isAnyAttacking()) {
          let yawInput = 0;
          if (keysPressed.has('ArrowLeft') || keysPressed.has('KeyA')) yawInput += 1;
          if (keysPressed.has('ArrowRight') || keysPressed.has('KeyD')) yawInput -= 1;
          if (yawInput !== 0) {
            state = {
              ...state,
              targetYaw: clampOfficeYaw(state.targetYaw + yawInput * dt * 2.1),
            };
          }
        }

        const prevPhase = state.phase;
        const prevOverheatLockout = state.systems.overheatLockout;
        state = stepShiftSimulation(state, dt);

        if (!prevOverheatLockout && state.systems.overheatLockout) {
          audio.playOverloadAlarm();
          audio.playDoorSlam(false, 'left');
          audio.playDoorSlam(false, 'right');
          cameraSys.addShake(0.75);
          syncHudNow(true);
        }

        if (prevPhase === 'playing' && state.phase === 'gameover') {
          if (state.outcome === 'victory') {
            savedProgress = saveCampaignProgress(
              advanceProgressOnNightWin(savedProgress, state.night),
            );
            audio.playShiftCompleteChime();
          }
          syncHudNow(true);
        }

        const aiResult = ai.update(dt, state);
        lampMultiplier = aiResult.lampMultiplier;
        if (aiResult.ambientEvent) {
          audio.playAmbientEvent(aiResult.ambientEvent);
        }
        for (const cue of aiResult.animatronicCues) {
          if (cue.kind === 'step') {
            audio.playAnimatronicStep(cue.position, cue.distanceNorm);
          } else if (cue.kind === 'door_blocked') {
            audio.playDoorBlockedThud(cue.side);
            cameraSys.addShake(0.28);
          } else if (cue.kind === 'spotted_at_door') {
            audio.playDoorSpottedSting(cue.side);
            cameraSys.addShake(0.22);
          } else if (cue.kind === 'vent_warning') {
            audio.playVentWarning(cue.side);
            cameraSys.addShake(0.35);
            syncHudNow(true);
          } else if (cue.kind === 'vent_crawl') {
            audio.playVentCrawl(cue.side, cue.progress);
            cameraSys.addShake(0.12 + cue.progress * 0.14);
          } else if (cue.kind === 'vent_blocked') {
            audio.playVentBlocked(cue.side);
            cameraSys.addShake(0.45);
            syncHudNow(true);
          } else if (cue.kind === 'attack_started') {
            activeAttacker = {
              id: cue.attackerId,
              name: cue.attackerName,
              variant: cue.variant,
            };
            state = {
              ...state,
              systems: {
                ...state.systems,
                monitorOpen: false,
                leftLightOn: false,
                rightLightOn: false,
              },
            };
            audio.playJumpscareScream(cue.variant);
            cameraSys.addShake(1.0);
            syncHudNow(true);
          } else if (cue.kind === 'jumpscare_complete') {
            state = triggerJumpscareDefeat(state, activeAttacker ?? ai.getAttackState());
            syncHudNow(true);
          }
        }

        cameraSys.updateGameplayCamera({
          dt,
          yaw: state.yaw,
          monitorOpen: state.systems.monitorOpen,
          activeCamera: state.systems.activeCamera,
          attackState: ai.getAttackState(),
        });

        if (nowMs - lastHudSyncTime >= 110) {
          lastHudSyncTime = nowMs;
          syncHudNow(false);
        }
      }

      const ventWarningSide = ai.getActiveVentWarningSide();
      audio.updateContinuousState({
        dt,
        phase: state.phase,
        yaw: state.yaw,
        fanRunning: state.systems.fanRunning,
        lightActive: state.systems.leftLightOn || state.systems.rightLightOn,
        lightSide: state.systems.leftLightOn
          ? 'left'
          : state.systems.rightLightOn
            ? 'right'
            : null,
        monitorOpen: state.systems.monitorOpen,
        activeCamera: state.systems.activeCamera,
        ventAlertSide: ventWarningSide,
      });

      if (state.phase === 'playing' || state.phase === 'title') {
        const res = adaptiveRes.recordFrame(rawDt, state.quality, sceneMgr.isSoftwareGl);
        if (res.changed) {
          sceneMgr.setResolutionScale(res.scale);
        }
      }

      sceneMgr.updateVisualState({
        dt,
        elapsed: totalElapsed,
        systems: state.systems,
        lampMultiplier,
        animatronics: ai.getVisualStates(state),
        ventWarningSide,
      });

      sceneMgr.render(cameraSys.camera);

      if (sceneMgr.isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controllerRef.current = null;
      resizeObserver.disconnect();
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      canvasEl.removeEventListener('pointermove', onPointerMove);
      canvasEl.removeEventListener('pointerup', onPointerUpOrCancel);
      canvasEl.removeEventListener('pointercancel', onPointerUpOrCancel);
      canvasEl.removeEventListener('webglcontextlost', onContextLost);
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputsOnBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      audio.dispose();
      sceneMgr?.dispose();
    };
  }, [autostart, initialQuality, controllerRef]);

  return (
    <>
      <div
        ref={mountRef}
        data-testid="office-canvas-mount"
        className="fixed inset-0 z-0 bg-[#05070a] touch-none"
      />
      {webglError && (
        <div
          role="alert"
          className="fixed inset-0 z-50 bg-[#07090c] flex items-center justify-center p-6 text-center"
        >
          <div className="max-w-md bg-[#11151d] border border-[#8e2828] rounded p-6">
            <h2 className="text-lg font-mono font-bold text-[#f2ece0] mb-2">
              No se pudo iniciar el motor 3D
            </h2>
            <p className="text-xs font-mono text-[#b8b2a4] mb-4">{webglError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 px-5 rounded bg-[#b87625] text-[#090b0f] font-mono font-bold text-xs uppercase cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        </div>
      )}
    </>
  );
}
