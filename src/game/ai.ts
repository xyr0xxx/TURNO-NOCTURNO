import {
  NodeAnimatronicAgent,
  type AnimatronicAudioCue,
  type RoomOccupancyContext,
} from './animatronicAI';
import {
  CAMERA_ROOM_IDS,
  getConnectedRooms,
  getRoomWaypoint,
} from './mapConfig';
import { getNightAggressivenessProfile } from './progression';
import type {
  AmbientEvent,
  AmbientEventKind,
  AnimatronicMode,
  AnimatronicSnapshot,
  AnimatronicVariant,
  CameraFeedId,
  DoorSide,
  GameState,
  RoomId,
} from './types';

/**
 * Interfaz extensible para agentes animatronicos que navegan el grafo
 * de habitaciones definido en BUILDING_MAP_CONFIG.
 */
export interface FutureEntityAgent {
  readonly id: string;
  readonly activeNight: number;
  currentRoom: RoomId;
  reset(seed?: number): void;
  update(dt: number, state: GameState, occupancy?: RoomOccupancyContext): void;
}

export interface AnimatronicVisualState {
  id: string;
  variant: AnimatronicVariant;
  position: [number, number, number];
  yaw: number;
  mode: AnimatronicMode;
  aggressiveness: number;
  isLured: boolean;
}

/**
 * Director de IA y Tension Atmosferica.
 * Coordina a los 5 animatronicos originales garantizando exclusion mutua de habitaciones
 * y cero bloqueos permanentes entre nodos conectados:
 * - Corvus-07 ('standard'): centinela clasico de pasillos (CAM 1A)
 * - Vesper-04 ('vent_prefer'): reptador ligero hacia ductos (CAM 3B)
 * - Umbra-11 ('unseen_stalker'): solo avanza cuando NO lo miras por camara (CAM 4B)
 * - Skitter-09 ('vent_prefer'): prefiere activamente la ventilacion (CAM 2A)
 * - Lumen-02 ('lure_light_reactive'): reacciona con fuerza al señuelo y a las luces (CAM 1B)
 */
export class AIDirector {
  readonly primaryAnimatronic: NodeAnimatronicAgent;
  readonly ventAnimatronic: NodeAnimatronicAgent;
  readonly unseenAnimatronic: NodeAnimatronicAgent;
  readonly skitterAnimatronic: NodeAnimatronicAgent;
  readonly lumenAnimatronic: NodeAnimatronicAgent;

  private agents: NodeAnimatronicAgent[] = [];
  private turnCursor = 0;
  private nextEventTimer = 5.5;
  private lampFlickerTimer = 0;
  private lampFlickerIntensity = 1;
  private rngState = 1337;

  constructor(aggressiveness?: number, ventAggressiveness?: number, night = 1) {
    const profile = getNightAggressivenessProfile(night);
    this.primaryAnimatronic = new NodeAnimatronicAgent({
      id: 'corvus_07',
      name: 'Corvus-07',
      role: 'hallway',
      behavior: 'standard',
      variant: 'corvus',
      activeNight: 1,
      aggressiveness: aggressiveness ?? profile.corvus,
      startRoom: 'CAM_1A',
      seed: 4242,
    });
    this.ventAnimatronic = new NodeAnimatronicAgent({
      id: 'vesper_04',
      name: 'Vesper-04',
      role: 'vent',
      behavior: 'vent_prefer',
      variant: 'vesper',
      activeNight: 1,
      aggressiveness: ventAggressiveness ?? profile.vesper,
      startRoom: 'CAM_3B',
      seed: 7373,
    });
    this.unseenAnimatronic = new NodeAnimatronicAgent({
      id: 'umbra_11',
      name: 'Umbra-11',
      role: 'hallway',
      behavior: 'unseen_stalker',
      variant: 'umbra',
      activeNight: 1,
      aggressiveness: aggressiveness ?? profile.umbra,
      startRoom: 'CAM_4B',
      seed: 9191,
    });
    this.skitterAnimatronic = new NodeAnimatronicAgent({
      id: 'skitter_09',
      name: 'Skitter-09',
      role: 'vent',
      behavior: 'vent_prefer',
      variant: 'skitter',
      activeNight: 1,
      aggressiveness: ventAggressiveness ?? profile.skitter,
      startRoom: 'CAM_2A',
      seed: 5517,
    });
    this.lumenAnimatronic = new NodeAnimatronicAgent({
      id: 'lumen_02',
      name: 'Lumen-02',
      role: 'hallway',
      behavior: 'lure_light_reactive',
      variant: 'lumen',
      activeNight: 1,
      aggressiveness: aggressiveness ?? profile.lumen,
      startRoom: 'CAM_1B',
      seed: 8421,
    });

    this.agents.push(
      this.primaryAnimatronic,
      this.ventAnimatronic,
      this.unseenAnimatronic,
      this.skitterAnimatronic,
      this.lumenAnimatronic,
    );
  }

  registerAgent(agent: NodeAnimatronicAgent): void {
    this.agents.push(agent);
  }

  getAgents(): readonly NodeAnimatronicAgent[] {
    return this.agents;
  }

  getValidNextRooms(room: RoomId): RoomId[] {
    return getConnectedRooms(room);
  }

  setAnimatronicAggressiveness(level: number, animatronicId?: string): void {
    if (!animatronicId) {
      for (const agent of this.agents) {
        agent.setAggressiveness(level);
      }
      return;
    }
    const found = this.agents.find((a) => a.id === animatronicId);
    found?.setAggressiveness(level);
  }

  isAnyAttacking(): boolean {
    return this.agents.some((a) => a.mode === 'attacking');
  }

  applyNightDifficulty(night: number): void {
    const profile = getNightAggressivenessProfile(night);
    for (const agent of this.agents) {
      agent.setAggressiveness(profile[agent.variant]);
    }
  }

  getAttackState(): {
    id: string;
    name: string;
    variant: AnimatronicVariant;
    position: [number, number, number];
    progress: number;
  } | null {
    const attacker = this.agents.find((a) => a.mode === 'attacking');
    if (!attacker) return null;
    return {
      id: attacker.id,
      name: attacker.name,
      variant: attacker.variant,
      position: attacker.worldPosition,
      progress: attacker.attackProgress,
    };
  }

  getAttackTargetPosition(): [number, number, number] | null {
    const attacker = this.agents.find((a) => a.mode === 'attacking');
    return attacker ? attacker.worldPosition : null;
  }

  getActiveVentWarningSide(): DoorSide | null {
    const crawler = this.agents.find((a) => a.mode === 'in_vent' && a.ventBranch !== null);
    return crawler?.ventBranch ?? null;
  }

  getVisualStates(state: GameState): AnimatronicVisualState[] {
    return this.agents.map((agent) => ({
      id: agent.id,
      variant: agent.variant,
      position: agent.worldPosition,
      yaw: agent.worldYaw,
      mode: agent.mode,
      aggressiveness: agent.aggressiveness,
      isLured: agent.isLuredState(state),
    }));
  }

  getAnimatronicSnapshots(): AnimatronicSnapshot[] {
    return this.agents.map((a) => a.getSnapshot());
  }

  reset(seed = 1337, night?: number): void {
    this.rngState = seed;
    this.turnCursor = 0;
    this.nextEventTimer = 5.0;
    this.lampFlickerTimer = 0;
    this.lampFlickerIntensity = 1;
    this.primaryAnimatronic.reset(seed + 2905);
    this.ventAnimatronic.reset(seed + 6036);
    this.unseenAnimatronic.reset(seed + 7854);
    this.skitterAnimatronic.reset(seed + 4180);
    this.lumenAnimatronic.reset(seed + 7084);
    if (night !== undefined) {
      this.applyNightDifficulty(night);
    }
  }

  private nextRandom(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  private buildOccupancyFor(agent: NodeAnimatronicAgent): RoomOccupancyContext {
    const occupiedRooms = new Set<CameraFeedId>();
    let ventBusy = false;
    let anyAttacking = false;

    for (const other of this.agents) {
      if (other === agent) continue;
      if (other.mode === 'attacking') {
        anyAttacking = true;
        continue;
      }
      occupiedRooms.add(other.currentRoom);
      if (other.targetRoom) {
        occupiedRooms.add(other.targetRoom);
      }
      if (other.mode === 'in_vent') {
        ventBusy = true;
      }
    }

    return {
      occupiedRooms,
      ventBusy,
      anyAttacking,
      onCongestedNeighbors: (neighbors) => {
        for (const other of this.agents) {
          if (other !== agent && neighbors.includes(other.currentRoom)) {
            other.nudgeOutOfCongestion();
          }
        }
      },
    };
  }

  private sanitizeRoomOccupancy(): void {
    const claimedCurrent = new Set<CameraFeedId>();
    const claimedTarget = new Set<CameraFeedId>();

    for (const agent of this.agents) {
      if (agent.mode === 'attacking') continue;

      if (claimedCurrent.has(agent.currentRoom)) {
        const freeNeighbor = getConnectedRooms(agent.currentRoom).find(
          (r): r is CameraFeedId =>
            r !== 'OFFICE' && !claimedCurrent.has(r) && !claimedTarget.has(r),
        );
        const fallback =
          freeNeighbor ??
          CAMERA_ROOM_IDS.find((r) => !claimedCurrent.has(r) && !claimedTarget.has(r));
        if (fallback) {
          agent.currentRoom = fallback;
          agent.targetRoom = null;
          agent.mode = 'idle';
          agent.doorSide = null;
          agent.ventBranch = null;
          agent.worldPosition = [...getRoomWaypoint(fallback)];
        }
      }
      claimedCurrent.add(agent.currentRoom);

      if (agent.targetRoom !== null) {
        if (claimedCurrent.has(agent.targetRoom) || claimedTarget.has(agent.targetRoom)) {
          agent.targetRoom = null;
          agent.walkProgress = 0;
          if (agent.mode === 'walking') {
            agent.mode = 'idle';
          }
        } else {
          claimedTarget.add(agent.targetRoom);
        }
      }
    }
  }

  update(dt: number, state: GameState): {
    ambientEvent: AmbientEvent | null;
    animatronicCues: AnimatronicAudioCue[];
    lampMultiplier: number;
  } {
    if (state.phase !== 'playing') {
      return {
        ambientEvent: null,
        animatronicCues: [],
        lampMultiplier: 1,
      };
    }

    const animatronicCues: AnimatronicAudioCue[] = [];
    const count = this.agents.length;
    if (count > 0) {
      this.turnCursor = (this.turnCursor + 1) % count;
      for (let offset = 0; offset < count; offset += 1) {
        const agent = this.agents[(this.turnCursor + offset) % count];
        if (state.night >= agent.activeNight) {
          const occupancy = this.buildOccupancyFor(agent);
          agent.update(dt, state, occupancy);
          const cue = agent.consumeCue();
          if (cue) animatronicCues.push(cue);
        }
      }
      this.sanitizeRoomOccupancy();
    }

    if (this.lampFlickerTimer > 0) {
      this.lampFlickerTimer = Math.max(0, this.lampFlickerTimer - dt);
      const pulse = Math.sin(this.lampFlickerTimer * 68) * Math.cos(this.lampFlickerTimer * 31);
      this.lampFlickerIntensity = pulse > 0 ? 0.96 : 0.28;
    } else {
      this.lampFlickerIntensity = 1;
    }

    this.nextEventTimer -= dt;
    if (this.nextEventTimer > 0) {
      return {
        ambientEvent: null,
        animatronicCues,
        lampMultiplier: this.lampFlickerIntensity,
      };
    }

    const progress = state.elapsedSeconds / Math.max(1, state.shiftDurationSeconds);
    const minWait = Math.max(4.5, 10.5 - progress * 5.0);
    const maxWait = Math.max(8.0, 16.0 - progress * 6.0);
    this.nextEventTimer = minWait + this.nextRandom() * (maxWait - minWait);

    const roll = this.nextRandom();
    let kind: AmbientEventKind = 'lamp_flicker';
    if (roll < 0.34) kind = 'lamp_flicker';
    else if (roll < 0.68) kind = 'distant_thud';
    else if (roll < 0.88) kind = 'vent_rattle';
    else kind = 'corridor_hum';

    const sideRoll = this.nextRandom();
    const side: DoorSide | 'center' =
      sideRoll < 0.4 ? 'left' : sideRoll < 0.8 ? 'right' : 'center';

    if (kind === 'lamp_flicker') {
      this.lampFlickerTimer = 0.28 + this.nextRandom() * 0.45;
    }

    return {
      ambientEvent: {
        kind,
        side,
        intensity: 0.45 + this.nextRandom() * 0.55,
      },
      animatronicCues,
      lampMultiplier: this.lampFlickerIntensity,
    };
  }
}

