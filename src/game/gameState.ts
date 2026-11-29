import { DEFAULT_MUSIC_BOX_ROOM, MUSIC_BOX_DISTANT_ROOMS } from './mapConfig';
import { clampNight } from './progression';
import type {
  AnimatronicSnapshot,
  AnimatronicVariant,
  CameraFeedId,
  DoorSide,
  GameState,
  GraphicsQuality,
  HudSnapshot,
  QualityPresetConfig,
  RunStatsSnapshot,
  SavedCampaignProgress,
} from './types';

/** Maximum horizontal look angle from center (radians, ~53 degrees each side) */
export const MAX_OFFICE_YAW_RAD = 0.92;
export const MIN_OFFICE_YAW_RAD = -0.92;

/** Shift duration: 330 seconds (5m 30s = 55s per in-game hour from 12 AM to 6 AM) */
export const DEFAULT_SHIFT_DURATION_SECONDS = 330;

/** Night intro briefing duration before gameplay starts */
export const NIGHT_INTRO_DURATION_SECONDS = 2.6;

/** Per-door toggle cooldown (seconds) to prevent spamming open/close */
export const DOOR_COOLDOWN_SECONDS = 2.5;

/** Extended forced lockout when leaving doors closed triggers thermal overload */
export const OVERHEAT_LOCKOUT_SECONDS = 6.0;

export const HEAT_COOL_RATE = 12.0;
export const HEAT_ONE_DOOR_RATE = 4.5;
export const HEAT_BOTH_DOORS_RATE = 14.5;

/** Music box sound lure playback duration & recharge cooldown */
export const MUSIC_BOX_DURATION_SECONDS = 6.0;
export const MUSIC_BOX_COOLDOWN_SECONDS = 14.0;

/** Tactile pneumatic duct damper cooldown */
export const VENT_TOGGLE_COOLDOWN_SECONDS = 0.5;

export const QUALITY_PRESETS: Record<GraphicsQuality, QualityPresetConfig> = {
  low: {
    id: 'low',
    label: 'Baja',
    maxPixelRatio: 0.9,
    shadowsEnabled: false,
    shadowMapSize: 512,
    postProcessingEnabled: false,
    bloomEnabled: false,
    antialias: false,
    fogDensity: 0.048,
    dustEnabled: false,
    anisotropyCap: 1,
  },
  medium: {
    id: 'medium',
    label: 'Media',
    maxPixelRatio: 1.35,
    shadowsEnabled: true,
    shadowMapSize: 512,
    postProcessingEnabled: true,
    bloomEnabled: false,
    antialias: false,
    fogDensity: 0.055,
    dustEnabled: true,
    anisotropyCap: 4,
  },
  high: {
    id: 'high',
    label: 'Alta',
    maxPixelRatio: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    postProcessingEnabled: true,
    bloomEnabled: true,
    antialias: true,
    fogDensity: 0.058,
    dustEnabled: true,
    anisotropyCap: 8,
  },
};

export function clampOfficeYaw(yaw: number): number {
  if (!Number.isFinite(yaw)) return 0;
  return Math.max(MIN_OFFICE_YAW_RAD, Math.min(MAX_OFFICE_YAW_RAD, yaw));
}

export function applySwipeDeltaToYaw(
  currentTargetYaw: number,
  deltaPxX: number,
  viewportWidthPx: number,
  sensitivity = 1.65,
): number {
  const safeWidth = Math.max(320, viewportWidthPx);
  const deltaRad = (deltaPxX / safeWidth) * Math.PI * sensitivity;
  return clampOfficeYaw(currentTargetYaw + deltaRad);
}

export function dampValue(
  current: number,
  target: number,
  lambda: number,
  dt: number,
): number {
  const safeDt = Math.max(0, Math.min(dt, 0.05));
  return current + (target - current) * (1 - Math.exp(-lambda * safeDt));
}

export function formatHourLabel(
  elapsedSeconds: number,
  shiftDurationSeconds = DEFAULT_SHIFT_DURATION_SECONDS,
): string {
  const safeDuration = Math.max(1, shiftDurationSeconds);
  const progress = Math.max(0, Math.min(1, elapsedSeconds / safeDuration));
  const hourIndex = Math.min(6, Math.floor(progress * 6));
  if (hourIndex === 0) return '12:00 AM';
  return `${hourIndex}:00 AM`;
}

export function createInitialGameState(
  options: {
    quality?: GraphicsQuality;
    muted?: boolean;
    night?: number;
    autostart?: boolean;
    showNightIntro?: boolean;
    debugMode?: boolean;
  } = {},
): GameState {
  const phase = options.autostart
    ? 'playing'
    : options.showNightIntro
      ? 'night_intro'
      : 'title';

  return {
    phase,
    outcome: 'none',
    night: clampNight(options.night ?? 1),
    nightIntroTimer: phase === 'night_intro' ? NIGHT_INTRO_DURATION_SECONDS : 0,
    shiftDurationSeconds: DEFAULT_SHIFT_DURATION_SECONDS,
    elapsedSeconds: 0,
    infinitePower: true,
    debugMode: options.debugMode ?? false,
    yaw: 0,
    targetYaw: 0,
    systems: {
      leftDoorClosed: false,
      rightDoorClosed: false,
      leftDoorCooldown: 0,
      rightDoorCooldown: 0,
      doorOverheat: 0,
      overheatLockout: false,
      leftLightOn: false,
      rightLightOn: false,
      musicBoxRoom: null,
      musicBoxActiveTimer: 0,
      musicBoxCooldown: 0,
      sealedVent: null,
      ventCooldown: 0,
      monitorOpen: false,
      activeCamera: 'CAM_1A',
      fanRunning: true,
    },
    quality: options.quality ?? 'medium',
    muted: options.muted ?? false,
    doorToggles: 0,
    cameraSwitches: 0,
    lastSnapshot: null,
  };
}

export function resetForNewShift(
  state: GameState,
  options: { night?: number; showIntro?: boolean } = {},
): GameState {
  const nextNight = clampNight(options.night ?? state.night);
  const showIntro = options.showIntro ?? false;
  return createInitialGameState({
    quality: state.quality,
    muted: state.muted,
    night: nextNight,
    autostart: !showIntro,
    showNightIntro: showIntro,
    debugMode: state.debugMode,
  });
}

export function stepNightIntro(state: GameState, rawDt: number): GameState {
  if (state.phase !== 'night_intro') return state;
  const dt = Math.max(0, Math.min(rawDt, 0.05));
  const nextTimer = Math.max(0, state.nightIntroTimer - dt);
  if (nextTimer <= 0) {
    return {
      ...state,
      phase: 'playing',
      nightIntroTimer: 0,
    };
  }
  return {
    ...state,
    nightIntroTimer: nextTimer,
  };
}

export function beginShiftFromIntro(state: GameState): GameState {
  if (state.phase !== 'night_intro') return state;
  return {
    ...state,
    phase: 'playing',
    nightIntroTimer: 0,
  };
}

export function buildRunSnapshot(
  state: GameState,
  attacker?: { id: string; name: string; variant: AnimatronicVariant } | null,
): RunStatsSnapshot {
  return {
    night: state.night,
    hourReached: formatHourLabel(state.elapsedSeconds, state.shiftDurationSeconds),
    doorToggles: state.doorToggles,
    cameraSwitches: state.cameraSwitches,
    elapsedSeconds: Math.round(state.elapsedSeconds),
    attackerId: attacker?.id ?? null,
    attackerName: attacker?.name ?? null,
    attackerVariant: attacker?.variant ?? null,
  };
}

export function toggleDebugMode(state: GameState, forceValue?: boolean): GameState {
  const nextDebug = forceValue ?? !state.debugMode;
  if (nextDebug === state.debugMode) return state;
  return {
    ...state,
    debugMode: nextDebug,
  };
}

export function triggerJumpscareDefeat(
  state: GameState,
  attacker?: { id: string; name: string; variant: AnimatronicVariant } | null,
): GameState {
  if (state.phase === 'gameover') return state;
  const lostState: GameState = {
    ...state,
    phase: 'gameover',
    outcome: 'jumpscare',
    systems: {
      ...state.systems,
      monitorOpen: false,
      leftLightOn: false,
      rightLightOn: false,
    },
  };
  lostState.lastSnapshot = buildRunSnapshot(lostState, attacker);
  return lostState;
}

export function canToggleDoor(state: GameState, side: DoorSide): boolean {
  if (state.phase !== 'playing' || state.systems.monitorOpen) return false;
  if (state.systems.overheatLockout) return false;
  const cd = side === 'left' ? state.systems.leftDoorCooldown : state.systems.rightDoorCooldown;
  return cd <= 0;
}

export function toggleDoor(state: GameState, side: DoorSide): GameState {
  if (!canToggleDoor(state, side)) {
    return state;
  }
  const nextSystems = { ...state.systems };
  if (side === 'left') {
    nextSystems.leftDoorClosed = !nextSystems.leftDoorClosed;
    nextSystems.leftDoorCooldown = DOOR_COOLDOWN_SECONDS;
  } else {
    nextSystems.rightDoorClosed = !nextSystems.rightDoorClosed;
    nextSystems.rightDoorCooldown = DOOR_COOLDOWN_SECONDS;
  }
  return {
    ...state,
    systems: nextSystems,
    doorToggles: state.doorToggles + 1,
  };
}

export function toggleHallLight(
  state: GameState,
  side: DoorSide,
  forceValue?: boolean,
): GameState {
  if (state.phase !== 'playing' || state.systems.monitorOpen) {
    return state;
  }
  const nextSystems = { ...state.systems };
  if (side === 'left') {
    const nextVal = forceValue ?? !nextSystems.leftLightOn;
    nextSystems.leftLightOn = nextVal;
    if (nextVal) nextSystems.rightLightOn = false;
  } else {
    const nextVal = forceValue ?? !nextSystems.rightLightOn;
    nextSystems.rightLightOn = nextVal;
    if (nextVal) nextSystems.leftLightOn = false;
  }
  return {
    ...state,
    systems: nextSystems,
  };
}

export function resolveMusicBoxTarget(
  activeCamera: CameraFeedId,
  monitorOpen: boolean,
): CameraFeedId {
  if (monitorOpen && MUSIC_BOX_DISTANT_ROOMS.includes(activeCamera)) {
    return activeCamera;
  }
  return DEFAULT_MUSIC_BOX_ROOM;
}

export function canActivateMusicBox(state: GameState): boolean {
  if (state.phase !== 'playing') return false;
  return state.systems.musicBoxActiveTimer <= 0 && state.systems.musicBoxCooldown <= 0;
}

export function activateMusicBox(
  state: GameState,
  explicitRoom?: CameraFeedId,
): GameState {
  if (!canActivateMusicBox(state)) {
    return state;
  }
  const targetRoom =
    explicitRoom && MUSIC_BOX_DISTANT_ROOMS.includes(explicitRoom)
      ? explicitRoom
      : resolveMusicBoxTarget(state.systems.activeCamera, state.systems.monitorOpen);

  return {
    ...state,
    systems: {
      ...state.systems,
      musicBoxRoom: targetRoom,
      musicBoxActiveTimer: MUSIC_BOX_DURATION_SECONDS,
      musicBoxCooldown: MUSIC_BOX_COOLDOWN_SECONDS,
    },
  };
}

export function canToggleVentSeal(state: GameState): boolean {
  if (state.phase !== 'playing') return false;
  return state.systems.ventCooldown <= 0;
}

export function toggleVentSeal(state: GameState, side: DoorSide): GameState {
  if (!canToggleVentSeal(state)) {
    return state;
  }
  const nextSealed = state.systems.sealedVent === side ? null : side;
  return {
    ...state,
    systems: {
      ...state.systems,
      sealedVent: nextSealed,
      ventCooldown: VENT_TOGGLE_COOLDOWN_SECONDS,
    },
  };
}

export function toggleMonitor(state: GameState, forceValue?: boolean): GameState {
  if (state.phase !== 'playing') {
    return state;
  }
  const nextOpen = forceValue ?? !state.systems.monitorOpen;
  return {
    ...state,
    systems: {
      ...state.systems,
      monitorOpen: nextOpen,
      leftLightOn: nextOpen ? false : state.systems.leftLightOn,
      rightLightOn: nextOpen ? false : state.systems.rightLightOn,
    },
  };
}

export function selectCameraFeed(
  state: GameState,
  cameraId: CameraFeedId,
): GameState {
  if (state.phase !== 'playing' || !state.systems.monitorOpen) {
    return state;
  }
  if (state.systems.activeCamera === cameraId) return state;
  return {
    ...state,
    systems: {
      ...state.systems,
      activeCamera: cameraId,
    },
    cameraSwitches: state.cameraSwitches + 1,
  };
}

export function stepShiftSimulation(state: GameState, rawDt: number): GameState {
  if (state.phase !== 'playing') return state;

  const dt = Math.max(0, Math.min(rawDt, 0.05));
  if (dt === 0) return state;

  const nextYaw = clampOfficeYaw(dampValue(state.yaw, state.targetYaw, 14, dt));
  const nextElapsed = state.elapsedSeconds + dt;

  let leftDoorClosed = state.systems.leftDoorClosed;
  let rightDoorClosed = state.systems.rightDoorClosed;
  let leftDoorCooldown = Math.max(0, state.systems.leftDoorCooldown - dt);
  let rightDoorCooldown = Math.max(0, state.systems.rightDoorCooldown - dt);
  let doorOverheat = state.systems.doorOverheat;
  let overheatLockout = state.systems.overheatLockout;

  if (overheatLockout) {
    // Puertas forzadas a abrir durante el enfriamiento por sobrecarga
    leftDoorClosed = false;
    rightDoorClosed = false;
    doorOverheat = Math.max(0, doorOverheat - HEAT_COOL_RATE * 1.45 * dt);
    if (leftDoorCooldown <= 0 && rightDoorCooldown <= 0 && doorOverheat <= 15) {
      overheatLockout = false;
    }
  } else {
    const closedCount = (leftDoorClosed ? 1 : 0) + (rightDoorClosed ? 1 : 0);
    const heatDelta =
      closedCount === 2
        ? HEAT_BOTH_DOORS_RATE
        : closedCount === 1
          ? HEAT_ONE_DOOR_RATE
          : -HEAT_COOL_RATE;
    doorOverheat = Math.max(0, Math.min(100, doorOverheat + heatDelta * dt));

    if (doorOverheat >= 100) {
      // Consecuencia por dejar puertas cerradas sin ventilar: disparo termico
      leftDoorClosed = false;
      rightDoorClosed = false;
      leftDoorCooldown = OVERHEAT_LOCKOUT_SECONDS;
      rightDoorCooldown = OVERHEAT_LOCKOUT_SECONDS;
      overheatLockout = true;
    }
  }

  let musicBoxRoom = state.systems.musicBoxRoom;
  let musicBoxActiveTimer = Math.max(0, state.systems.musicBoxActiveTimer - dt);
  let musicBoxCooldown = state.systems.musicBoxCooldown;
  if (musicBoxActiveTimer <= 0) {
    musicBoxRoom = null;
    musicBoxCooldown = Math.max(0, musicBoxCooldown - dt);
  }
  const ventCooldown = Math.max(0, state.systems.ventCooldown - dt);

  const nextSystems = {
    ...state.systems,
    leftDoorClosed,
    rightDoorClosed,
    leftDoorCooldown,
    rightDoorCooldown,
    doorOverheat,
    overheatLockout,
    musicBoxRoom,
    musicBoxActiveTimer,
    musicBoxCooldown,
    ventCooldown,
  };

  if (nextElapsed >= state.shiftDurationSeconds) {
    const wonState: GameState = {
      ...state,
      elapsedSeconds: state.shiftDurationSeconds,
      yaw: nextYaw,
      phase: 'gameover',
      outcome: 'victory',
      systems: {
        ...nextSystems,
        monitorOpen: false,
      },
    };
    wonState.lastSnapshot = buildRunSnapshot(wonState);
    return wonState;
  }

  return {
    ...state,
    elapsedSeconds: nextElapsed,
    yaw: nextYaw,
    systems: nextSystems,
  };
}

export function toHudSnapshot(
  state: GameState,
  animatronics: AnimatronicSnapshot[] = [],
  progress?: SavedCampaignProgress,
): HudSnapshot {
  return {
    phase: state.phase,
    outcome: state.outcome,
    night: state.night,
    hourLabel: formatHourLabel(state.elapsedSeconds, state.shiftDurationSeconds),
    infinitePower: state.infinitePower,
    debugMode: state.debugMode,
    monitorOpen: state.systems.monitorOpen,
    activeCamera: state.systems.activeCamera,
    leftDoorClosed: state.systems.leftDoorClosed,
    rightDoorClosed: state.systems.rightDoorClosed,
    leftDoorCooldown: Number(state.systems.leftDoorCooldown.toFixed(1)),
    rightDoorCooldown: Number(state.systems.rightDoorCooldown.toFixed(1)),
    doorOverheat: Math.round(state.systems.doorOverheat),
    overheatLockout: state.systems.overheatLockout,
    leftLightOn: state.systems.leftLightOn,
    rightLightOn: state.systems.rightLightOn,
    musicBoxRoom: state.systems.musicBoxRoom,
    musicBoxActiveTimer: Number(state.systems.musicBoxActiveTimer.toFixed(1)),
    musicBoxCooldown: Number(state.systems.musicBoxCooldown.toFixed(1)),
    sealedVent: state.systems.sealedVent,
    ventCooldown: Number(state.systems.ventCooldown.toFixed(1)),
    quality: state.quality,
    muted: state.muted,
    yawNormalized: state.yaw / MAX_OFFICE_YAW_RAD,
    animatronics,
    lastSnapshot: state.lastSnapshot,
    nightIntroTimer: Number(state.nightIntroTimer.toFixed(1)),
    highestUnlockedNight: progress?.highestUnlockedNight ?? state.night,
    completedNights: progress?.completedNights ?? [],
  };
}
