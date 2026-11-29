export type GamePhase = 'title' | 'night_intro' | 'playing' | 'paused' | 'gameover';

export type GameOutcome = 'none' | 'victory' | 'jumpscare';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type DoorSide = 'left' | 'right';

export type AnimatronicRole = 'hallway' | 'vent';

export type AnimatronicBehaviorProfile =
  | 'standard'
  | 'unseen_stalker'
  | 'vent_prefer'
  | 'lure_light_reactive';

export type AnimatronicVariant = 'corvus' | 'vesper' | 'umbra' | 'skitter' | 'lumen';

export type AnimatronicMode =
  | 'idle'
  | 'walking'
  | 'frozen'
  | 'at_door'
  | 'in_vent'
  | 'attacking';

export type CameraFeedId =
  | 'CAM_1A'
  | 'CAM_1B'
  | 'CAM_2A'
  | 'CAM_2B'
  | 'CAM_3A'
  | 'CAM_3B'
  | 'CAM_4A'
  | 'CAM_4B';

export type RoomId = 'OFFICE' | CameraFeedId;

export interface RoomNodeConfig {
  id: RoomId;
  cameraId: CameraFeedId | null;
  code: string;
  name: string;
  zone: string;
  connections: RoomId[];
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  waypoint?: [number, number, number];
  camera?: {
    position: [number, number, number];
    lookAt: [number, number, number];
    fov: number;
  };
  minimap: {
    x: number; // 0..100 percentage inside SVG minimap
    y: number; // 0..100 percentage inside SVG minimap
    w: number;
    h: number;
  };
}

export interface QualityPresetConfig {
  id: GraphicsQuality;
  label: string;
  maxPixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: 512 | 1024 | 2048;
  postProcessingEnabled: boolean;
  bloomEnabled: boolean;
  antialias: boolean;
  fogDensity: number;
  dustEnabled: boolean;
  anisotropyCap: number;
}

export interface OfficeSystemsState {
  leftDoorClosed: boolean;
  rightDoorClosed: boolean;
  leftDoorCooldown: number;
  rightDoorCooldown: number;
  doorOverheat: number;
  overheatLockout: boolean;
  leftLightOn: boolean;
  rightLightOn: boolean;
  musicBoxRoom: CameraFeedId | null;
  musicBoxActiveTimer: number;
  musicBoxCooldown: number;
  sealedVent: DoorSide | null;
  ventCooldown: number;
  monitorOpen: boolean;
  activeCamera: CameraFeedId;
  fanRunning: boolean;
}

export interface AnimatronicSnapshot {
  id: string;
  name: string;
  role: AnimatronicRole;
  behavior: AnimatronicBehaviorProfile;
  variant: AnimatronicVariant;
  aggressiveness: number;
  mode: AnimatronicMode;
  currentRoom: CameraFeedId;
  targetRoom: CameraFeedId | null;
  doorSide: DoorSide | null;
  ventBranch: DoorSide | null;
  ventProgress: number;
  waitTimer: number;
  freezeTimer: number;
  walkProgress: number;
}

export interface SavedCampaignProgress {
  currentNight: number;
  highestUnlockedNight: number;
  completedNights: number[];
}

export interface RunStatsSnapshot {
  night: number;
  hourReached: string;
  doorToggles: number;
  cameraSwitches: number;
  elapsedSeconds: number;
  attackerId: string | null;
  attackerName: string | null;
  attackerVariant: AnimatronicVariant | null;
}

export interface GameState {
  phase: GamePhase;
  outcome: GameOutcome;
  night: number;
  nightIntroTimer: number;
  shiftDurationSeconds: number;
  elapsedSeconds: number;
  infinitePower: boolean;
  debugMode: boolean;
  yaw: number;
  targetYaw: number;
  systems: OfficeSystemsState;
  quality: GraphicsQuality;
  muted: boolean;
  doorToggles: number;
  cameraSwitches: number;
  lastSnapshot: RunStatsSnapshot | null;
}

export interface HudSnapshot {
  phase: GamePhase;
  outcome: GameOutcome;
  night: number;
  hourLabel: string;
  infinitePower: boolean;
  debugMode: boolean;
  monitorOpen: boolean;
  activeCamera: CameraFeedId;
  leftDoorClosed: boolean;
  rightDoorClosed: boolean;
  leftDoorCooldown: number;
  rightDoorCooldown: number;
  doorOverheat: number;
  overheatLockout: boolean;
  leftLightOn: boolean;
  rightLightOn: boolean;
  musicBoxRoom: CameraFeedId | null;
  musicBoxActiveTimer: number;
  musicBoxCooldown: number;
  sealedVent: DoorSide | null;
  ventCooldown: number;
  quality: GraphicsQuality;
  muted: boolean;
  yawNormalized: number;
  animatronics: AnimatronicSnapshot[];
  lastSnapshot: RunStatsSnapshot | null;
  nightIntroTimer: number;
  highestUnlockedNight: number;
  completedNights: number[];
}

export type AmbientEventKind =
  | 'lamp_flicker'
  | 'distant_thud'
  | 'vent_rattle'
  | 'corridor_hum';

export interface AmbientEvent {
  kind: AmbientEventKind;
  side: DoorSide | 'center';
  intensity: number;
}
