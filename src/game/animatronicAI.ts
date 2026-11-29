import type { FutureEntityAgent } from './ai';
import {
  areRoomsConnected,
  getConnectedRooms,
  getNextRoomToward,
  getRoomDistanceToDoor,
  getRoomDistanceToVent,
  getRoomWalkPath,
  getRoomWaypoint,
} from './mapConfig';
import type {
  AnimatronicBehaviorProfile,
  AnimatronicMode,
  AnimatronicRole,
  AnimatronicSnapshot,
  AnimatronicVariant,
  CameraFeedId,
  DoorSide,
  GameState,
  RoomId,
} from './types';

export type AnimatronicAudioCue =
  | {
      kind: 'step';
      side: DoorSide | 'center';
      distanceNorm: number;
      position: [number, number, number];
    }
  | { kind: 'door_blocked'; side: DoorSide }
  | { kind: 'spotted_at_door'; side: DoorSide }
  | { kind: 'vent_warning'; side: DoorSide }
  | { kind: 'vent_crawl'; side: DoorSide; progress: number }
  | { kind: 'vent_blocked'; side: DoorSide }
  | {
      kind: 'attack_started';
      side: DoorSide;
      variant: AnimatronicVariant;
      attackerId: string;
      attackerName: string;
    }
  | { kind: 'jumpscare_complete' };

export interface RoomOccupancyContext {
  occupiedRooms: ReadonlySet<CameraFeedId>;
  ventBusy: boolean;
  anyAttacking?: boolean;
  onCongestedNeighbors?: (neighbors: CameraFeedId[]) => void;
}

const LEFT_DOOR_STANCE: [number, number, number] = [-3.05, 0.0, -0.22];
const RIGHT_DOOR_STANCE: [number, number, number] = [3.05, 0.0, -0.22];
const OFFICE_ATTACK_END: [number, number, number] = [0.0, 0.0, 0.02];

function computePathLength(points: [number, number, number][]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = points[i][1] - points[i - 1][1];
    const dz = points[i][2] - points[i - 1][2];
    total += Math.hypot(dx, dy, dz);
  }
  return Math.max(0.01, total);
}

function samplePath(
  points: [number, number, number][],
  progress: number,
): { pos: [number, number, number]; yaw: number } {
  if (points.length === 0) {
    return { pos: [0, 0, 0], yaw: 0 };
  }
  if (points.length === 1) {
    return { pos: [...points[0]] as [number, number, number], yaw: 0 };
  }

  const clamped = Math.max(0, Math.min(1, progress));
  const totalLen = computePathLength(points);
  const targetDist = clamped * totalLen;

  let accum = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (accum + segLen >= targetDist || i === points.length - 1) {
      const localT = segLen > 0.0001 ? Math.max(0, Math.min(1, (targetDist - accum) / segLen)) : 1;
      const x = a[0] + (b[0] - a[0]) * localT;
      const y = a[1] + (b[1] - a[1]) * localT;
      const z = a[2] + (b[2] - a[2]) * localT;
      const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
      return { pos: [x, y, z], yaw };
    }
    accum += segLen;
  }

  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  return {
    pos: [...last] as [number, number, number],
    yaw: Math.atan2(last[0] - prev[0], last[2] - prev[2]),
  };
}

function clampAggressiveness(level: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.max(0, Math.min(20, Math.round(level)));
}

/**
 * Agente animatronico por grafo de nodos con:
 * - Movimiento estricto entre habitaciones conectadas en mapConfig.ts
 * - Perfiles de comportamiento diferenciados:
 *   - 'standard' (Corvus-07): acecho clasico de pasillos, congelamiento temporal en camara
 *   - 'unseen_stalker' (Umbra-11): solo se mueve cuando NO lo miras por camara; se paraliza al instante en CCTV
 *   - 'vent_prefer' (Vesper-04 / Skitter-09): prioriza rutas hacia CAM_4A y ataques por ductos
 *   - 'lure_light_reactive' (Lumen-02): responde con gran intensidad a la caja de musica y luces de pasillo
 * - Exclusion mutua de habitaciones y proteccion anti-atasco entre los 5 agentes
 */
export class NodeAnimatronicAgent implements FutureEntityAgent {
  readonly id: string;
  readonly name: string;
  readonly role: AnimatronicRole;
  readonly behavior: AnimatronicBehaviorProfile;
  readonly variant: AnimatronicVariant;
  readonly activeNight: number;
  readonly defaultStartRoom: CameraFeedId;

  aggressiveness: number;
  currentRoom: CameraFeedId;
  targetRoom: CameraFeedId | null = null;
  mode: AnimatronicMode = 'idle';
  doorSide: DoorSide | null = null;
  ventBranch: DoorSide | null = null;
  ventProgress = 0;
  waitTimer = 0;
  freezeTimer = 0;
  blockedTimer = 0;
  walkProgress = 0;
  attackProgress = 0;

  worldPosition: [number, number, number];
  worldYaw = 0;

  private preFreezeMode: 'idle' | 'walking' | 'at_door' = 'idle';
  private activePath: [number, number, number][] = [];
  private activePathLength = 1;
  private doorApproachT = 0;
  private ventDuration = 7.2;
  private ventCrawlAccum = 0;
  private ventBlockedEmitted = false;
  private stepAccum = 0;
  private rngState = 4242;
  private pendingCue: AnimatronicAudioCue | null = null;
  private wasWatched = false;
  private spottedByLight = false;

  constructor(options: {
    id?: string;
    name?: string;
    role?: AnimatronicRole;
    behavior?: AnimatronicBehaviorProfile;
    variant?: AnimatronicVariant;
    activeNight?: number;
    aggressiveness?: number;
    startRoom?: CameraFeedId;
    seed?: number;
  } = {}) {
    this.id = options.id ?? 'corvus_07';
    this.name = options.name ?? 'Corvus-07';
    this.role = options.role ?? 'hallway';
    this.behavior =
      options.behavior ?? (this.role === 'vent' ? 'vent_prefer' : 'standard');
    this.variant =
      options.variant ?? (this.role === 'vent' ? 'vesper' : 'corvus');
    this.activeNight = options.activeNight ?? 1;
    this.aggressiveness = clampAggressiveness(options.aggressiveness ?? 9);
    this.defaultStartRoom = options.startRoom ?? (this.role === 'vent' ? 'CAM_3B' : 'CAM_1A');
    this.currentRoom = this.defaultStartRoom;
    this.rngState = options.seed ?? 4242;
    this.worldPosition = [...getRoomWaypoint(this.currentRoom)];
    this.reset(options.seed ?? 4242);
  }

  setAggressiveness(level: number): void {
    this.aggressiveness = clampAggressiveness(level);
    if (this.mode === 'idle' && this.aggressiveness > 0) {
      this.waitTimer = Math.min(this.waitTimer, this.computeNextWaitTimer());
    }
  }

  nudgeOutOfCongestion(): void {
    if (this.mode === 'idle' && this.aggressiveness > 0) {
      this.waitTimer = Math.min(this.waitTimer, 0.28);
    }
  }

  reset(seed = 4242): void {
    this.rngState = seed >>> 0 || 4242;
    this.currentRoom = this.defaultStartRoom;
    this.targetRoom = null;
    this.mode = 'idle';
    this.preFreezeMode = 'idle';
    this.doorSide = null;
    this.ventBranch = null;
    this.ventProgress = 0;
    this.ventCrawlAccum = 0;
    this.ventBlockedEmitted = false;
    this.walkProgress = 0;
    this.attackProgress = 0;
    this.freezeTimer = 0;
    this.blockedTimer = 0;
    this.doorApproachT = 0;
    this.stepAccum = 0;
    this.pendingCue = null;
    this.wasWatched = false;
    this.spottedByLight = false;
    this.activePath = [getRoomWaypoint(this.currentRoom)];
    this.activePathLength = 1;
    this.worldPosition = [...getRoomWaypoint(this.currentRoom)];
    this.worldYaw = 0;
    this.waitTimer = this.computeNextWaitTimer();
  }

  private nextRandom(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  private computeNextWaitTimer(): number {
    if (this.aggressiveness <= 0) {
      return 8.0;
    }
    const factor = this.aggressiveness / 20;
    const baseBase =
      this.behavior === 'unseen_stalker'
        ? 9.6
        : this.behavior === 'lure_light_reactive'
          ? 10.2
          : this.role === 'vent'
            ? 11.4
            : 11.5;
    const baseSeconds = baseBase - factor * 7.6;
    const jitter = (this.nextRandom() * 2 - 1) * (baseSeconds * 0.25);
    return Math.max(1.5, baseSeconds + jitter);
  }

  private isWatchedByPlayer(state: GameState): boolean {
    if (state.phase !== 'playing' || !state.systems.monitorOpen) {
      return false;
    }
    if (this.mode === 'in_vent') {
      return false;
    }
    const activeCam = state.systems.activeCamera;
    if (activeCam === this.currentRoom) return true;
    if (this.mode === 'walking' && this.targetRoom === activeCam) return true;
    if (this.mode === 'frozen' && this.targetRoom === activeCam) return true;
    return false;
  }

  private validateInvariants(): void {
    this.aggressiveness = clampAggressiveness(this.aggressiveness);

    if (!Number.isFinite(this.waitTimer) || this.waitTimer < 0) {
      this.waitTimer = 2.0;
    }
    if (!Number.isFinite(this.freezeTimer) || this.freezeTimer < 0) {
      this.freezeTimer = 0;
    }
    if (!Number.isFinite(this.blockedTimer) || this.blockedTimer < 0) {
      this.blockedTimer = 0;
    }
    if (!Number.isFinite(this.walkProgress)) {
      this.walkProgress = 0;
    }
    this.walkProgress = Math.max(0, Math.min(1, this.walkProgress));

    if (!Number.isFinite(this.ventProgress)) {
      this.ventProgress = 0;
    }
    this.ventProgress = Math.max(0, Math.min(1, this.ventProgress));

    if (
      !Number.isFinite(this.worldPosition[0]) ||
      !Number.isFinite(this.worldPosition[1]) ||
      !Number.isFinite(this.worldPosition[2])
    ) {
      this.worldPosition = [...getRoomWaypoint(this.currentRoom)];
    }

    // Nunca permitir objetivo desconectado (evita movimientos imposibles o teletransportes)
    if (this.targetRoom !== null && !areRoomsConnected(this.currentRoom, this.targetRoom)) {
      this.targetRoom = null;
      this.walkProgress = 0;
      this.activePath = [getRoomWaypoint(this.currentRoom)];
      this.activePathLength = 1;
      if (this.mode === 'walking') {
        this.mode = 'idle';
        this.waitTimer = this.computeNextWaitTimer();
      }
    }

    if (this.mode === 'walking' && this.targetRoom === null) {
      this.mode = 'idle';
      this.walkProgress = 0;
      this.waitTimer = this.computeNextWaitTimer();
    }

    if (this.mode === 'at_door' && this.doorSide === null) {
      this.mode = 'idle';
      this.waitTimer = this.computeNextWaitTimer();
    }

    if (this.mode === 'in_vent' && this.ventBranch === null) {
      this.mode = 'idle';
      this.ventProgress = 0;
      this.waitTimer = this.computeNextWaitTimer();
    }
  }

  private chooseNextConnectedRoom(
    attractedHall: CameraFeedId | null,
    musicLureRoom: CameraFeedId | null,
    occupancy?: RoomOccupancyContext,
  ): CameraFeedId | null {
    const allNeighbors = getConnectedRooms(this.currentRoom).filter(
      (id): id is CameraFeedId => id !== 'OFFICE',
    );
    const occupied = occupancy?.occupiedRooms;
    const freeNeighbors = occupied
      ? allNeighbors.filter((id) => !occupied.has(id))
      : allNeighbors;

    if (freeNeighbors.length === 0) {
      if (allNeighbors.length > 0) {
        occupancy?.onCongestedNeighbors?.(allNeighbors);
      }
      return null;
    }

    // Señuelo de caja de musica: guia por nodos conectados disponibles hacia la habitacion lejana
    if (musicLureRoom && musicLureRoom !== this.currentRoom) {
      const lureHop = getNextRoomToward(this.currentRoom, musicLureRoom);
      if (lureHop && freeNeighbors.includes(lureHop)) {
        return lureHop;
      }
    }

    // Lumen-02 ('lure_light_reactive'): si hay una luz de pasillo encendida, navega hacia ella
    if (
      this.behavior === 'lure_light_reactive' &&
      attractedHall &&
      attractedHall !== this.currentRoom
    ) {
      const lightHop = getNextRoomToward(this.currentRoom, attractedHall);
      if (lightHop && freeNeighbors.includes(lightHop)) {
        return lightHop;
      }
    }

    // Skitter-09 / Vesper-04 ('vent_prefer'): prioriza ruta corta a CAM_4A cuando esta libre
    if (
      this.behavior === 'vent_prefer' &&
      this.currentRoom !== 'CAM_4A' &&
      !occupancy?.ventBusy
    ) {
      const ventHop = getNextRoomToward(this.currentRoom, 'CAM_4A');
      if (
        ventHop &&
        freeNeighbors.includes(ventHop) &&
        (this.variant === 'skitter' || this.nextRandom() < 0.78)
      ) {
        return ventHop;
      }
    }

    const aggNorm = this.aggressiveness / 20;
    const scored = freeNeighbors.map((room) => {
      const dist =
        this.role === 'vent' || this.behavior === 'vent_prefer'
          ? getRoomDistanceToVent(room)
          : getRoomDistanceToDoor(room);
      let weight = Math.max(0.25, (5 - dist) * (0.7 + aggNorm * 1.4));
      if (this.behavior === 'vent_prefer' && room === 'CAM_4A') {
        weight += 8.0;
      }
      if (attractedHall && room === attractedHall) {
        weight += this.behavior === 'lure_light_reactive' ? 12.0 : 5.5;
      }
      return { room, weight };
    });

    const totalWeight = scored.reduce((sum, item) => sum + item.weight, 0);
    let pick = this.nextRandom() * totalWeight;
    for (const item of scored) {
      pick -= item.weight;
      if (pick <= 0) return item.room;
    }
    return scored[scored.length - 1].room;
  }

  private startWalkTo(nextRoom: CameraFeedId, fromCustomStart?: [number, number, number]): void {
    if (!areRoomsConnected(this.currentRoom, nextRoom)) {
      return;
    }
    const basePath = getRoomWalkPath(this.currentRoom, nextRoom);
    if (fromCustomStart) {
      basePath[0] = [...fromCustomStart];
    }
    this.targetRoom = nextRoom;
    this.mode = 'walking';
    this.doorSide = null;
    this.ventBranch = null;
    this.ventProgress = 0;
    this.ventBlockedEmitted = false;
    this.spottedByLight = false;
    this.walkProgress = 0;
    this.stepAccum = 0;
    this.activePath = basePath;
    this.activePathLength = computePathLength(basePath);
  }

  private enterDoorStance(side: DoorSide): void {
    this.mode = 'at_door';
    this.doorSide = side;
    this.ventBranch = null;
    this.targetRoom = null;
    this.doorApproachT = 0;
    this.spottedByLight = false;
    this.blockedTimer = 2.6 + this.nextRandom() * 1.1;
    this.waitTimer = Math.max(2.3, 4.5 - (this.aggressiveness / 20) * 1.9 + this.nextRandom() * 1.0);
    const doorPos = side === 'left' ? LEFT_DOOR_STANCE : RIGHT_DOOR_STANCE;
    this.activePath = [[...this.worldPosition], doorPos];
    this.activePathLength = computePathLength(this.activePath);
  }

  private enterVentDuct(branch?: DoorSide): void {
    const preferredBranch: DoorSide =
      branch ??
      (this.variant === 'skitter'
        ? this.nextRandom() < 0.7 ? 'right' : 'left'
        : this.nextRandom() < 0.5 ? 'left' : 'right');
    this.mode = 'in_vent';
    this.ventBranch = preferredBranch;
    this.doorSide = null;
    this.targetRoom = null;
    this.ventProgress = 0;
    this.ventCrawlAccum = 0;
    this.ventBlockedEmitted = false;
    const speedBase = this.variant === 'skitter' ? 7.3 : 8.2;
    this.ventDuration = Math.max(4.9, speedBase - (this.aggressiveness / 20) * 2.4);
    this.waitTimer = this.ventDuration;
    this.pendingCue = { kind: 'vent_warning', side: preferredBranch };
  }

  private triggerRetreatFromDoor(
    side: DoorSide,
    lureTarget?: CameraFeedId | null,
    occupancy?: RoomOccupancyContext,
  ): void {
    const allNeighbors = getConnectedRooms(this.currentRoom).filter(
      (id): id is CameraFeedId => id !== 'OFFICE',
    );
    const occupied = occupancy?.occupiedRooms;
    const validRetreats = occupied
      ? allNeighbors.filter((id) => !occupied.has(id))
      : allNeighbors;

    if (validRetreats.length === 0) {
      // Ninguna habitacion vecina esta libre ahora: esperar brevemente sin colisionar ni atascarse
      if (allNeighbors.length > 0) {
        occupancy?.onCongestedNeighbors?.(allNeighbors);
      }
      this.blockedTimer = 0.45;
      this.waitTimer = Math.max(this.waitTimer, 1.2);
      return;
    }

    const lureHop = lureTarget ? getNextRoomToward(this.currentRoom, lureTarget) : null;
    const preferred =
      (lureHop && validRetreats.includes(lureHop) ? lureHop : null) ??
      validRetreats.find((r) => r === 'CAM_1B') ??
      validRetreats[Math.floor(this.nextRandom() * validRetreats.length)] ??
      null;

    if (!lureTarget) {
      this.pendingCue = { kind: 'door_blocked', side };
    }
    this.doorSide = null;
    this.spottedByLight = false;
    this.blockedTimer = 0;

    if (preferred) {
      const corridorCenter = getRoomWaypoint(this.currentRoom);
      const restOfPath = getRoomWalkPath(this.currentRoom, preferred);
      this.targetRoom = preferred;
      this.mode = 'walking';
      this.walkProgress = 0;
      this.activePath = [[...this.worldPosition], corridorCenter, ...restOfPath.slice(1)];
      this.activePathLength = computePathLength(this.activePath);
    } else {
      this.mode = 'idle';
      this.worldPosition = [...getRoomWaypoint(this.currentRoom)];
      this.waitTimer = this.computeNextWaitTimer();
    }
  }

  private triggerRetreatFromVent(
    side: DoorSide,
    occupancy?: RoomOccupancyContext,
  ): void {
    if (!this.ventBlockedEmitted) {
      this.ventBlockedEmitted = true;
      this.pendingCue = { kind: 'vent_blocked', side };
    }

    const allNeighbors = getConnectedRooms(this.currentRoom).filter(
      (id): id is CameraFeedId => id !== 'OFFICE',
    );
    const occupied = occupancy?.occupiedRooms;
    const validRetreats = occupied
      ? allNeighbors.filter((id) => !occupied.has(id))
      : allNeighbors;

    if (validRetreats.length === 0) {
      if (allNeighbors.length > 0) {
        occupancy?.onCongestedNeighbors?.(allNeighbors);
      }
      // Espera oculto brevemente hasta que CAM_3B o CAM_2B se despejen, sin re-evaluar ataque
      this.ventProgress = 0.99;
      return;
    }

    this.ventBranch = null;
    this.ventProgress = 0;
    this.ventCrawlAccum = 0;
    this.ventBlockedEmitted = false;

    const preferred =
      validRetreats.find((r) => r === 'CAM_3B') ??
      validRetreats[0] ??
      null;

    this.worldPosition = [...getRoomWaypoint(this.currentRoom)];
    if (preferred) {
      this.startWalkTo(preferred);
    } else {
      this.mode = 'idle';
      this.waitTimer = this.computeNextWaitTimer();
    }
  }

  private triggerAttack(side: DoorSide, fromVent = false): void {
    this.mode = 'attacking';
    this.targetRoom = null;
    this.doorSide = side;
    this.ventBranch = fromVent ? side : null;
    this.attackProgress = 0;
    const startPos: [number, number, number] = fromVent
      ? side === 'left'
        ? [-1.85, 1.35, -1.75]
        : [1.85, 1.35, -1.75]
      : side === 'left'
        ? [-2.2, 0.0, -0.15]
        : [2.2, 0.0, -0.15];
    this.worldPosition = startPos;
    this.activePath = [startPos, OFFICE_ATTACK_END];
    this.activePathLength = computePathLength(this.activePath);
    this.pendingCue = {
      kind: 'attack_started',
      side,
      variant: this.variant,
      attackerId: this.id,
      attackerName: this.name,
    };
  }

  private getSideForRoom(room: RoomId): DoorSide | 'center' {
    const x = getRoomWaypoint(room)[0];
    if (x < -1.5) return 'left';
    if (x > 1.5) return 'right';
    return 'center';
  }

  isLuredState(state: GameState): boolean {
    if (this.behavior !== 'lure_light_reactive') return false;
    return (
      state.systems.musicBoxActiveTimer > 0 ||
      (!state.systems.monitorOpen &&
        (state.systems.leftLightOn || state.systems.rightLightOn))
    );
  }

  update(rawDt: number, state: GameState, occupancy?: RoomOccupancyContext): void {
    this.pendingCue = null;
    if (state.phase !== 'playing') return;

    const dt = Math.max(0, Math.min(rawDt, 0.05));
    if (dt === 0) return;

    this.validateInvariants();

    const activeLureRoom =
      state.systems.musicBoxActiveTimer > 0 ? state.systems.musicBoxRoom : null;

    // 1. Estado de ataque (jumpscare en curso)
    if (this.mode === 'attacking') {
      this.attackProgress = Math.min(1, this.attackProgress + dt / 1.35);
      const sampled = samplePath(this.activePath, Math.min(1, this.attackProgress * 1.4));
      this.worldPosition = sampled.pos;
      this.worldYaw = Math.atan2(0 - this.worldPosition[0], 0.85 - this.worldPosition[2]);
      if (this.attackProgress >= 1) {
        this.pendingCue = { kind: 'jumpscare_complete' };
      }
      this.validateInvariants();
      return;
    }

    // Si otro animatronico ya inicio el jumpscare, congelar este agente para evitar ataques dobles
    if (occupancy?.anyAttacking) {
      this.validateInvariants();
      return;
    }

    // 2. Viaje por ducto de ventilacion (Vesper-04 / Skitter-09)
    if (this.mode === 'in_vent' && this.ventBranch) {
      this.ventProgress = Math.min(1, this.ventProgress + dt / Math.max(1.0, this.ventDuration));
      this.waitTimer = Math.max(0, (1 - this.ventProgress) * this.ventDuration);

      const targetX = this.ventBranch === 'left' ? -2.05 : 2.05;
      this.worldPosition = [
        -6.6 + (targetX - -6.6) * this.ventProgress,
        1.1 + this.ventProgress * 1.35,
        -0.35 + (-2.42 - -0.35) * this.ventProgress,
      ];
      this.worldYaw = Math.atan2(targetX - -6.6, -2.42 - -0.35);

      if (!this.ventBlockedEmitted) {
        this.ventCrawlAccum += dt;
        if (this.ventCrawlAccum >= 1.45 && this.ventProgress < 0.95) {
          this.ventCrawlAccum = 0;
          this.pendingCue = {
            kind: 'vent_crawl',
            side: this.ventBranch,
            progress: this.ventProgress,
          };
        }
      }

      if (this.ventProgress >= 1) {
        if (this.ventBlockedEmitted || state.systems.sealedVent === this.ventBranch) {
          this.triggerRetreatFromVent(this.ventBranch, occupancy);
        } else {
          this.triggerAttack(this.ventBranch, true);
        }
      }
      this.validateInvariants();
      return;
    }

    // 3. Comprobacion de mirada por camara
    const watched = this.isWatchedByPlayer(state);
    if (watched) {
      if (this.mode !== 'frozen') {
        this.preFreezeMode =
          this.mode === 'at_door' ? 'at_door' : this.mode === 'walking' ? 'walking' : 'idle';
        this.mode = 'frozen';
      }
      if (this.behavior === 'unseen_stalker') {
        // Umbra-11 se congela al instante mientras lo miras y reanuda en cuanto dejas de mirarlo
        this.freezeTimer = 0.25;
      } else if (!this.wasWatched) {
        this.freezeTimer = Math.max(this.freezeTimer, 2.8 + this.nextRandom() * 0.9);
      } else {
        this.freezeTimer = Math.max(this.freezeTimer, 1.5);
      }
    }
    this.wasWatched = watched;

    if (this.mode === 'frozen') {
      if (!watched) {
        this.freezeTimer = Math.max(0, this.freezeTimer - dt);
        if (this.freezeTimer <= 0) {
          this.mode = this.preFreezeMode;
          if (this.mode === 'at_door') {
            this.waitTimer = Math.max(this.waitTimer, 1.3);
          } else if (this.mode === 'idle') {
            const minRes = this.behavior === 'unseen_stalker' ? 0.55 : 1.0;
            this.waitTimer = Math.max(this.waitTimer, minRes);
          }
        }
      }
      this.validateInvariants();
      return;
    }

    // 4. Estado en puerta (solo pasillos)
    if (this.mode === 'at_door' && this.doorSide) {
      if (activeLureRoom && this.aggressiveness > 0) {
        this.triggerRetreatFromDoor(this.doorSide, activeLureRoom, occupancy);
        this.validateInvariants();
        return;
      }

      this.doorApproachT = Math.min(1, this.doorApproachT + dt * 1.25);
      const sampled = samplePath(this.activePath, this.doorApproachT);
      this.worldPosition = sampled.pos;
      this.worldYaw = this.doorSide === 'left' ? Math.PI / 2 : -Math.PI / 2;

      const lightOnThisSide =
        !state.systems.monitorOpen &&
        ((this.doorSide === 'left' && state.systems.leftLightOn) ||
          (this.doorSide === 'right' && state.systems.rightLightOn));

      if (lightOnThisSide && !this.spottedByLight) {
        this.spottedByLight = true;
        this.pendingCue = { kind: 'spotted_at_door', side: this.doorSide };
      } else if (!lightOnThisSide) {
        this.spottedByLight = false;
      }

      const doorClosed =
        this.doorSide === 'left'
          ? state.systems.leftDoorClosed
          : state.systems.rightDoorClosed;

      if (doorClosed) {
        this.blockedTimer = Math.max(0, this.blockedTimer - dt);
        this.waitTimer = Math.max(this.waitTimer, 1.3);
        if (this.blockedTimer <= 0) {
          this.triggerRetreatFromDoor(this.doorSide, null, occupancy);
        }
      } else {
        const urgency = state.systems.overheatLockout
          ? 1.8
          : lightOnThisSide
            ? this.behavior === 'lure_light_reactive'
              ? 1.9
              : 1.25
            : 1.0;
        this.waitTimer = Math.max(0, this.waitTimer - dt * urgency);
        if (this.waitTimer <= 0) {
          this.triggerAttack(this.doorSide, false);
        }
      }

      this.validateInvariants();
      return;
    }

    // 5. Estado caminando entre dos habitaciones conectadas
    if (this.mode === 'walking' && this.targetRoom) {
      const lureBoost =
        activeLureRoom
          ? this.behavior === 'lure_light_reactive'
            ? 1.55
            : 1.32
          : 1.0;
      const profileSpeed =
        this.behavior === 'unseen_stalker'
          ? 1.18
          : this.behavior === 'vent_prefer'
            ? 1.12
            : 1.0;
      const walkSpeedMetersPerSec =
        (1.45 + (this.aggressiveness / 20) * 0.78) * lureBoost * profileSpeed;

      this.walkProgress = Math.min(
        1,
        this.walkProgress + (walkSpeedMetersPerSec * dt) / Math.max(0.5, this.activePathLength),
      );
      const sampled = samplePath(this.activePath, this.walkProgress);
      this.worldPosition = sampled.pos;
      this.worldYaw = sampled.yaw;

      this.stepAccum += walkSpeedMetersPerSec * dt;
      if (this.stepAccum >= 0.95) {
        this.stepAccum = 0;
        const distFromOffice = Math.hypot(this.worldPosition[0], this.worldPosition[2]);
        const distNorm = Math.max(0, Math.min(1, 1 - distFromOffice / 14));
        this.pendingCue = {
          kind: 'step',
          side: this.getSideForRoom(this.currentRoom),
          distanceNorm: distNorm,
          position: [this.worldPosition[0], this.worldPosition[1], this.worldPosition[2]],
        };
      }

      if (this.walkProgress >= 1) {
        this.currentRoom = this.targetRoom;
        this.targetRoom = null;
        this.walkProgress = 0;
        this.worldPosition = [...getRoomWaypoint(this.currentRoom)];
        this.mode = 'idle';
        this.waitTimer = this.computeNextWaitTimer();
      }
      this.validateInvariants();
      return;
    }

    // 6. Estado idle
    this.mode = 'idle';
    this.worldPosition = [...getRoomWaypoint(this.currentRoom)];
    this.worldYaw =
      this.currentRoom === 'CAM_1A'
        ? 0
        : this.currentRoom === 'CAM_2B'
          ? 0.25
          : this.currentRoom === 'CAM_3A'
            ? -0.25
            : Math.atan2(0 - this.worldPosition[0], 0 - this.worldPosition[2]);

    if (this.aggressiveness <= 0) {
      this.waitTimer = 5.0;
      this.validateInvariants();
      return;
    }

    // Si ya esta en la habitacion de la caja de musica activa, queda entretenido ahi
    if (activeLureRoom && this.currentRoom === activeLureRoom) {
      this.waitTimer = Math.max(this.waitTimer, 0.9);
      this.validateInvariants();
      return;
    }

    const activeHallLight: CameraFeedId | null =
      this.role === 'hallway' && !state.systems.monitorOpen
        ? state.systems.leftLightOn
          ? 'CAM_2B'
          : state.systems.rightLightOn
            ? 'CAM_3A'
            : null
        : null;

    let timerSpeed = state.systems.overheatLockout ? 1.7 : 1.0;
    if (this.behavior === 'unseen_stalker') {
      timerSpeed *= 1.25;
    }
    if (activeLureRoom) {
      timerSpeed *=
        this.behavior === 'lure_light_reactive'
          ? 3.8
          : this.role === 'hallway'
            ? 2.5
            : 1.5;
    } else if (activeHallLight) {
      if (this.behavior === 'lure_light_reactive') {
        timerSpeed *= activeHallLight === this.currentRoom ? 3.2 : 2.35;
      } else if (activeHallLight === this.currentRoom) {
        timerSpeed *= 2.4;
      } else if (areRoomsConnected(this.currentRoom, activeHallLight)) {
        timerSpeed *= 1.65;
      }
    }

    this.waitTimer -= dt * timerSpeed;
    if (this.waitTimer <= 0) {
      const moveChance =
        this.behavior === 'unseen_stalker'
          ? 0.45 + (this.aggressiveness / 20) * 0.55
          : 0.3 + (this.aggressiveness / 20) * 0.7;
      const attracted =
        activeLureRoom !== null ||
        (activeHallLight !== null &&
          (this.behavior === 'lure_light_reactive' ||
            activeHallLight === this.currentRoom ||
            areRoomsConnected(this.currentRoom, activeHallLight)));

      if (!attracted && this.nextRandom() > moveChance) {
        this.waitTimer = 1.5 + this.nextRandom() * 2.0;
        this.validateInvariants();
        return;
      }

      if (
        this.role === 'hallway' &&
        !activeLureRoom &&
        (this.currentRoom === 'CAM_2B' || this.currentRoom === 'CAM_3A')
      ) {
        const doorChance =
          activeHallLight === this.currentRoom
            ? 0.92
            : 0.6 + (this.aggressiveness / 20) * 0.3;
        if (this.nextRandom() <= doorChance) {
          this.enterDoorStance(this.currentRoom === 'CAM_2B' ? 'left' : 'right');
          this.validateInvariants();
          return;
        }
      }

      if (
        (this.role === 'vent' || this.behavior === 'vent_prefer') &&
        !activeLureRoom &&
        !occupancy?.ventBusy &&
        this.currentRoom === 'CAM_4A'
      ) {
        const ventChance =
          this.variant === 'skitter' ? 0.9 : 0.78 + (this.aggressiveness / 20) * 0.2;
        if (this.nextRandom() <= ventChance) {
          this.enterVentDuct();
          this.validateInvariants();
          return;
        }
      }

      const nextRoom = this.chooseNextConnectedRoom(
        activeHallLight,
        activeLureRoom,
        occupancy,
      );
      if (nextRoom) {
        this.startWalkTo(nextRoom);
      } else {
        // Vecinos temporalmente ocupados: reintento rapido sin quedarse atascado
        this.waitTimer = 0.65 + this.nextRandom() * 0.45;
      }
    }

    this.validateInvariants();
  }

  consumeCue(): AnimatronicAudioCue | null {
    const c = this.pendingCue;
    this.pendingCue = null;
    return c;
  }

  getSnapshot(): AnimatronicSnapshot {
    return {
      id: this.id,
      name: this.name,
      role: this.role,
      behavior: this.behavior,
      variant: this.variant,
      aggressiveness: this.aggressiveness,
      mode: this.mode,
      currentRoom: this.currentRoom,
      targetRoom: this.targetRoom,
      doorSide: this.doorSide,
      ventBranch: this.ventBranch,
      ventProgress: Number(this.ventProgress.toFixed(2)),
      waitTimer: Number(
        (this.mode === 'at_door' ? Math.min(this.waitTimer, this.blockedTimer) : this.waitTimer).toFixed(1),
      ),
      freezeTimer: Number(this.freezeTimer.toFixed(1)),
      walkProgress: Number(this.walkProgress.toFixed(2)),
    };
  }
}

