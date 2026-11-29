import { getRoomWaypoint } from './mapConfig';
import type {
  AmbientEvent,
  AnimatronicVariant,
  CameraFeedId,
  DoorSide,
  GamePhase,
} from './types';

export type UiSoundKind =
  | 'click'
  | 'confirm'
  | 'toggle'
  | 'quality'
  | 'back'
  | 'disabled';

interface PositionalOptions {
  refDistance?: number;
  maxDistance?: number;
  rolloffFactor?: number;
  fallbackPan?: number;
}

const OFFICE_EYE_POS: [number, number, number] = [0, 1.32, 0.85];
const BREAKER_POS: [number, number, number] = [2.02, 0.92, -2.08];
const FAN_POS: [number, number, number] = [0.44, 1.07, -1.26];
const VENT_GRILLE_POS: [number, number, number] = [-2.5, 0.55, 1.45];
const CRT_DESK_POS: [number, number, number] = [-0.48, 1.05, -1.35];

function getDoorPos(side: DoorSide): [number, number, number] {
  return side === 'left' ? [-2.7, 1.35, -0.15] : [2.7, 1.35, -0.15];
}

function getVentDuctPos(side: DoorSide): [number, number, number] {
  return side === 'left' ? [-2.02, 2.52, -2.09] : [2.02, 2.52, -2.09];
}

/**
 * Motor de audio procedural 3D posicional (Web Audio API):
 * - AudioListener orientado dinamicamente segun el giro (yaw) del jugador
 * - PannerNode 3D para zumbidos electricos, pasos lejanos, ventilacion y camaras CCTV
 * - Musica de menu atmosferica procedural + sonidos tactiles de interfaz
 * - Limpieza automatica de nodos one-shot para evitar fugas de memoria en Android
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Ambient continuous buses
  private humGain: GainNode | null = null;
  private humPanner: PannerNode | null = null;
  private fanAirGain: GainNode | null = null;
  private fanMotorGain: GainNode | null = null;
  private fanPanner: PannerNode | null = null;
  private ventAirGain: GainNode | null = null;
  private ventAirFilter: BiquadFilterNode | null = null;
  private ventPanner: PannerNode | null = null;
  private lightBuzzGain: GainNode | null = null;
  private lightPanner: PannerNode | null = null;
  private lightStereoFallback: StereoPannerNode | null = null;

  // CCTV camera static & room hum
  private cctvStaticGain: GainNode | null = null;
  private cctvFilter: BiquadFilterNode | null = null;
  private cctvRoomHumGain: GainNode | null = null;
  private cctvRoomHumOsc: OscillatorNode | null = null;
  private crtDeskWhineGain: GainNode | null = null;

  // Menu music bus & scheduler
  private menuMusicGain: GainNode | null = null;
  private menuDroneGain: GainNode | null = null;
  private menuDroneOscA: OscillatorNode | null = null;
  private menuDroneOscB: OscillatorNode | null = null;
  private menuSchedulerId: number | null = null;
  private menuStepIndex = 0;
  private menuMusicTargetGain = 0;

  // Shared noise buffers
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;

  // Persistent sources for clean disposal
  private fanAirSource: AudioBufferSourceNode | null = null;
  private ventAirSource: AudioBufferSourceNode | null = null;
  private cctvStaticSource: AudioBufferSourceNode | null = null;
  private fanOsc: OscillatorNode | null = null;
  private humOsc: OscillatorNode | null = null;
  private humHarmonicOsc: OscillatorNode | null = null;
  private buzzOsc: OscillatorNode | null = null;
  private crtWhineOsc: OscillatorNode | null = null;

  private dripTimer = 0;
  private cameraServoTimer = 0;
  private muted = false;
  private initialized = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(this.ctx, 2.0);
      this.pinkNoiseBuffer = this.createPinkNoiseBuffer(this.ctx, 2.5);
      this.updateListenerOrientation(0);
      this.startAmbientLoops();
      this.startMenuMusicLoop();
      this.initialized = true;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private updateListenerOrientation(yaw: number): void {
    if (!this.ctx) return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);

    if ('positionX' in listener && listener.positionX) {
      listener.positionX.setTargetAtTime(OFFICE_EYE_POS[0], now, 0.03);
      listener.positionY.setTargetAtTime(OFFICE_EYE_POS[1], now, 0.03);
      listener.positionZ.setTargetAtTime(OFFICE_EYE_POS[2], now, 0.03);
      listener.forwardX.setTargetAtTime(fx, now, 0.03);
      listener.forwardY.setTargetAtTime(0, now, 0.03);
      listener.forwardZ.setTargetAtTime(fz, now, 0.03);
      listener.upX.setTargetAtTime(0, now, 0.03);
      listener.upY.setTargetAtTime(1, now, 0.03);
      listener.upZ.setTargetAtTime(0, now, 0.03);
    } else if (typeof (listener as AudioListener & { setPosition?: (...args: number[]) => void }).setPosition === 'function') {
      const legacy = listener as AudioListener & {
        setPosition: (x: number, y: number, z: number) => void;
        setOrientation: (fx: number, fy: number, fz: number, ux: number, uy: number, uz: number) => void;
      };
      legacy.setPosition(OFFICE_EYE_POS[0], OFFICE_EYE_POS[1], OFFICE_EYE_POS[2]);
      legacy.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  private createPanner(
    pos: [number, number, number],
    opts: PositionalOptions = {},
  ): PannerNode | null {
    if (!this.ctx || typeof this.ctx.createPanner !== 'function') return null;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = opts.refDistance ?? 1.8;
    panner.maxDistance = opts.maxDistance ?? 22;
    panner.rolloffFactor = opts.rolloffFactor ?? 1.15;
    panner.positionX.value = pos[0];
    panner.positionY.value = pos[1];
    panner.positionZ.value = pos[2];
    return panner;
  }

  private setPannerPosition(panner: PannerNode | null, pos: [number, number, number]): void {
    if (!panner || !this.ctx) return;
    const now = this.ctx.currentTime;
    panner.positionX.setTargetAtTime(pos[0], now, 0.04);
    panner.positionY.setTargetAtTime(pos[1], now, 0.04);
    panner.positionZ.setTargetAtTime(pos[2], now, 0.04);
  }

  private attachOneShotCleanup(
    source: AudioScheduledSourceNode,
    nodes: AudioNode[],
  ): void {
    source.onended = () => {
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          // Ignore already disconnected nodes
        }
      }
    };
  }

  private createPositionalDestination(
    pos: [number, number, number],
    opts: PositionalOptions = {},
  ): { target: AudioNode; cleanupNode: AudioNode | null } {
    if (!this.ctx || !this.masterGain) {
      throw new Error('AudioContext not ready');
    }
    const panner = this.createPanner(pos, opts);
    if (panner) {
      panner.connect(this.masterGain);
      return { target: panner, cleanupNode: panner };
    }
    if (typeof this.ctx.createStereoPanner === 'function') {
      const stereo = this.ctx.createStereoPanner();
      const pan =
        opts.fallbackPan ??
        Math.max(-0.85, Math.min(0.85, pos[0] / 4));
      stereo.pan.value = pan;
      stereo.connect(this.masterGain);
      return { target: stereo, cleanupNode: stereo };
    }
    return { target: this.masterGain, cleanupNode: null };
  }

  private startAmbientLoops(): void {
    if (!this.ctx || !this.masterGain || !this.pinkNoiseBuffer || !this.whiteNoiseBuffer) return;

    // 1. Zumbido electrico 60/120Hz localizado en la caja electrica derecha
    const humOsc = this.ctx.createOscillator();
    const humHarmonic = this.ctx.createOscillator();
    const humFilter = this.ctx.createBiquadFilter();
    const humGain = this.ctx.createGain();
    humOsc.type = 'sawtooth';
    humOsc.frequency.value = 59.5;
    humHarmonic.type = 'triangle';
    humHarmonic.frequency.value = 119;
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 165;
    humGain.gain.value = 0.036;
    humOsc.connect(humFilter);
    humHarmonic.connect(humFilter);
    humFilter.connect(humGain);
    this.humPanner = this.createPanner(BREAKER_POS, { refDistance: 2.2, maxDistance: 12, rolloffFactor: 0.9 });
    if (this.humPanner) {
      humGain.connect(this.humPanner);
      this.humPanner.connect(this.masterGain);
    } else {
      humGain.connect(this.masterGain);
    }
    humOsc.start();
    humHarmonic.start();
    this.humOsc = humOsc;
    this.humHarmonicOsc = humHarmonic;
    this.humGain = humGain;

    // 2. Ventilador de escritorio posicional (derecha del monitor)
    const fanOsc = this.ctx.createOscillator();
    const fanMotorGain = this.ctx.createGain();
    fanOsc.type = 'triangle';
    fanOsc.frequency.value = 104;
    fanMotorGain.gain.value = 0;

    const fanAir = this.ctx.createBufferSource();
    fanAir.buffer = this.pinkNoiseBuffer;
    fanAir.loop = true;
    const fanFilter = this.ctx.createBiquadFilter();
    fanFilter.type = 'bandpass';
    fanFilter.frequency.value = 340;
    fanFilter.Q.value = 0.7;
    const fanAirGain = this.ctx.createGain();
    fanAirGain.gain.value = 0;

    this.fanPanner = this.createPanner(FAN_POS, { refDistance: 1.5, maxDistance: 10, rolloffFactor: 1.0 });
    const fanOut = this.fanPanner ?? this.masterGain;
    if (this.fanPanner) {
      this.fanPanner.connect(this.masterGain);
    }
    fanOsc.connect(fanMotorGain);
    fanMotorGain.connect(fanOut);
    fanAir.connect(fanFilter);
    fanFilter.connect(fanAirGain);
    fanAirGain.connect(fanOut);
    fanOsc.start();
    fanAir.start();
    this.fanOsc = fanOsc;
    this.fanMotorGain = fanMotorGain;
    this.fanAirSource = fanAir;
    this.fanAirGain = fanAirGain;

    // 3. Flujo continuo de ventilacion metalica posicional (rejilla trasera / ductos)
    const ventAir = this.ctx.createBufferSource();
    ventAir.buffer = this.pinkNoiseBuffer;
    ventAir.loop = true;
    const ventAirFilter = this.ctx.createBiquadFilter();
    ventAirFilter.type = 'bandpass';
    ventAirFilter.frequency.value = 210;
    ventAirFilter.Q.value = 1.4;
    const ventAirGain = this.ctx.createGain();
    ventAirGain.gain.value = 0.022;
    this.ventPanner = this.createPanner(VENT_GRILLE_POS, { refDistance: 1.8, maxDistance: 14, rolloffFactor: 1.0 });
    if (this.ventPanner) {
      ventAir.connect(ventAirFilter);
      ventAirFilter.connect(ventAirGain);
      ventAirGain.connect(this.ventPanner);
      this.ventPanner.connect(this.masterGain);
    } else {
      ventAir.connect(ventAirFilter);
      ventAirFilter.connect(ventAirGain);
      ventAirGain.connect(this.masterGain);
    }
    ventAir.start();
    this.ventAirSource = ventAir;
    this.ventAirFilter = ventAirFilter;
    this.ventAirGain = ventAirGain;

    // 4. Zumbido fluorescente posicional de pasillos (luz izq/der)
    const buzzOsc = this.ctx.createOscillator();
    const buzzFilter = this.ctx.createBiquadFilter();
    const buzzGain = this.ctx.createGain();
    buzzOsc.type = 'sawtooth';
    buzzOsc.frequency.value = 120;
    buzzFilter.type = 'bandpass';
    buzzFilter.frequency.value = 340;
    buzzFilter.Q.value = 1.6;
    buzzGain.gain.value = 0;
    buzzOsc.connect(buzzFilter);
    buzzFilter.connect(buzzGain);
    this.lightPanner = this.createPanner(getDoorPos('left'), { refDistance: 2.0, maxDistance: 12 });
    if (this.lightPanner) {
      buzzGain.connect(this.lightPanner);
      this.lightPanner.connect(this.masterGain);
    } else if (typeof this.ctx.createStereoPanner === 'function') {
      const sp = this.ctx.createStereoPanner();
      buzzGain.connect(sp);
      sp.connect(this.masterGain);
      this.lightStereoFallback = sp;
    } else {
      buzzGain.connect(this.masterGain);
    }
    buzzOsc.start();
    this.buzzOsc = buzzOsc;
    this.lightBuzzGain = buzzGain;

    // 5. Zumbido sutil del monitor CRT en escritorio (izquierda)
    const crtWhine = this.ctx.createOscillator();
    const crtWhineGain = this.ctx.createGain();
    crtWhine.type = 'sine';
    crtWhine.frequency.value = 1562;
    crtWhineGain.gain.value = 0.005;
    const crtPanner = this.createPanner(CRT_DESK_POS, { refDistance: 1.3, maxDistance: 6 });
    crtWhine.connect(crtWhineGain);
    if (crtPanner) {
      crtWhineGain.connect(crtPanner);
      crtPanner.connect(this.masterGain);
    } else {
      crtWhineGain.connect(this.masterGain);
    }
    crtWhine.start();
    this.crtWhineOsc = crtWhine;
    this.crtDeskWhineGain = crtWhineGain;

    // 6. Estatica + ruido ambiental por habitacion en el monitor CCTV
    const cctvStatic = this.ctx.createBufferSource();
    cctvStatic.buffer = this.whiteNoiseBuffer;
    cctvStatic.loop = true;
    const cctvFilter = this.ctx.createBiquadFilter();
    cctvFilter.type = 'bandpass';
    cctvFilter.frequency.value = 1950;
    cctvFilter.Q.value = 0.65;
    const cctvStaticGain = this.ctx.createGain();
    cctvStaticGain.gain.value = 0;
    cctvStatic.connect(cctvFilter);
    cctvFilter.connect(cctvStaticGain);
    cctvStaticGain.connect(this.masterGain);
    cctvStatic.start();
    this.cctvStaticSource = cctvStatic;
    this.cctvFilter = cctvFilter;
    this.cctvStaticGain = cctvStaticGain;

    const cctvHumOsc = this.ctx.createOscillator();
    const cctvHumGain = this.ctx.createGain();
    cctvHumOsc.type = 'sawtooth';
    cctvHumOsc.frequency.value = 72;
    const cctvHumLP = this.ctx.createBiquadFilter();
    cctvHumLP.type = 'lowpass';
    cctvHumLP.frequency.value = 210;
    cctvHumGain.gain.value = 0;
    cctvHumOsc.connect(cctvHumLP);
    cctvHumLP.connect(cctvHumGain);
    cctvHumGain.connect(this.masterGain);
    cctvHumOsc.start();
    this.cctvRoomHumOsc = cctvHumOsc;
    this.cctvRoomHumGain = cctvHumGain;
  }

  private startMenuMusicLoop(): void {
    if (!this.ctx || !this.masterGain) return;

    const menuBus = this.ctx.createGain();
    menuBus.gain.value = 0;
    menuBus.connect(this.masterGain);
    this.menuMusicGain = menuBus;

    // Dark analog ambient drone pad (D2 + A2 slightly detuned)
    const droneA = this.ctx.createOscillator();
    const droneB = this.ctx.createOscillator();
    const droneFilter = this.ctx.createBiquadFilter();
    const droneGain = this.ctx.createGain();
    droneA.type = 'sawtooth';
    droneA.frequency.value = 73.42; // D2
    droneB.type = 'triangle';
    droneB.frequency.value = 110.35; // A2 slightly detuned
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 220;
    droneGain.gain.value = 0.085;
    droneA.connect(droneFilter);
    droneB.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(menuBus);
    droneA.start();
    droneB.start();
    this.menuDroneOscA = droneA;
    this.menuDroneOscB = droneB;
    this.menuDroneGain = droneGain;

    // Sparse eerie minor music-box motif (D minor: D4, F4, A4, Bb4, A4, E4, F4, C#4)
    const motif = [293.66, 349.23, 440.0, 466.16, 440.0, 329.63, 349.23, 277.18];
    this.menuSchedulerId = window.setInterval(() => {
      if (!this.ctx || !this.menuMusicGain || this.muted) return;
      if (this.menuMusicTargetGain <= 0.01) return;
      if (this.ctx.state !== 'running') return;

      const now = this.ctx.currentTime;
      const idx = this.menuStepIndex % motif.length;
      this.menuStepIndex += 1;

      const freq = motif[idx];
      const osc = this.ctx.createOscillator();
      const sub = this.ctx.createOscillator();
      const noteGain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(freq * 0.5, now);

      noteGain.gain.setValueAtTime(0.0001, now);
      noteGain.gain.linearRampToValueAtTime(0.075, now + 0.04);
      noteGain.gain.exponentialRampToValueAtTime(0.0008, now + 1.35);

      osc.connect(noteGain);
      sub.connect(noteGain);
      noteGain.connect(this.menuMusicGain);
      this.attachOneShotCleanup(osc, [osc, sub, noteGain]);

      osc.start(now);
      sub.start(now);
      osc.stop(now + 1.4);
      sub.stop(now + 1.4);
    }, 820);
  }

  updateContinuousState(options: {
    dt: number;
    phase: GamePhase;
    yaw: number;
    fanRunning: boolean;
    lightActive: boolean;
    lightSide?: DoorSide | null;
    monitorOpen: boolean;
    activeCamera: CameraFeedId;
    ventAlertSide?: DoorSide | null;
  }): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const isPlaying = options.phase === 'playing';

    this.updateListenerOrientation(options.yaw);

    // Menu / Intro / Pause dark ambient score
    this.menuMusicTargetGain =
      options.phase === 'title'
        ? 0.68
        : options.phase === 'night_intro' || options.phase === 'paused'
          ? 0.28
          : 0;
    if (this.menuMusicGain) {
      this.menuMusicGain.gain.setTargetAtTime(this.menuMusicTargetGain, now, 0.25);
    }

    if (this.humGain) {
      const humTarget = isPlaying ? (options.monitorOpen ? 0.018 : 0.036) : 0.014;
      this.humGain.gain.setTargetAtTime(humTarget, now, 0.12);
    }

    if (this.crtDeskWhineGain) {
      const whineTarget = isPlaying && !options.monitorOpen ? 0.006 : 0;
      this.crtDeskWhineGain.gain.setTargetAtTime(whineTarget, now, 0.08);
    }

    if (this.fanAirGain && this.fanMotorGain) {
      const activeFan = isPlaying && options.fanRunning;
      const scale = activeFan ? (options.monitorOpen ? 0.3 : 1.0) : 0;
      this.fanAirGain.gain.setTargetAtTime(0.052 * scale, now, 0.1);
      this.fanMotorGain.gain.setTargetAtTime(0.018 * scale, now, 0.1);
    }

    if (this.ventAirGain && this.ventAirFilter) {
      const viewingVent = isPlaying && options.monitorOpen && options.activeCamera === 'CAM_4A';
      const ventTarget = isPlaying
        ? viewingVent
          ? 0.075
          : options.ventAlertSide
            ? 0.044
            : 0.022
        : 0;
      this.ventAirGain.gain.setTargetAtTime(ventTarget, now, 0.12);
      this.ventAirFilter.frequency.setTargetAtTime(viewingVent ? 165 : 225, now, 0.12);
      if (this.ventPanner) {
        if (options.ventAlertSide) {
          this.setPannerPosition(this.ventPanner, getVentDuctPos(options.ventAlertSide));
        } else {
          this.setPannerPosition(this.ventPanner, VENT_GRILLE_POS);
        }
      }
    }

    if (this.lightBuzzGain) {
      const targetBuzz = isPlaying && options.lightActive ? 0.095 : 0;
      this.lightBuzzGain.gain.setTargetAtTime(targetBuzz, now, 0.03);
      if (options.lightSide) {
        if (this.lightPanner) {
          this.setPannerPosition(this.lightPanner, getDoorPos(options.lightSide));
        } else if (this.lightStereoFallback) {
          this.lightStereoFallback.pan.setTargetAtTime(
            options.lightSide === 'left' ? -0.75 : 0.75,
            now,
            0.04,
          );
        }
      }
    }

    if (this.cctvStaticGain && this.cctvFilter && this.cctvRoomHumGain && this.cctvRoomHumOsc) {
      const activeCctv = isPlaying && options.monitorOpen;
      this.cctvStaticGain.gain.setTargetAtTime(activeCctv ? 0.042 : 0, now, 0.05);
      this.cctvRoomHumGain.gain.setTargetAtTime(
        activeCctv ? (options.activeCamera === 'CAM_4A' ? 0.048 : 0.024) : 0,
        now,
        0.08,
      );

      const freq =
        options.activeCamera === 'CAM_4A'
          ? 900
          : options.activeCamera === 'CAM_2A'
            ? 1450
            : options.activeCamera === 'CAM_4B'
              ? 1720
              : 2150;
      this.cctvFilter.frequency.setTargetAtTime(freq, now, 0.08);
      const humFreq =
        options.activeCamera === 'CAM_4A'
          ? 52
          : options.activeCamera === 'CAM_2A'
            ? 84
            : 66;
      this.cctvRoomHumOsc.frequency.setTargetAtTime(humFreq, now, 0.08);
    }

    if (isPlaying && options.monitorOpen) {
      this.cameraServoTimer -= options.dt;
      if (this.cameraServoTimer <= 0) {
        this.cameraServoTimer = 4.2 + Math.random() * 3.8;
        this.playCameraServoPan(0.6);
      }
    }

    // Goteo posicional al vigilar Baño (CAM_4B) o Cocina (CAM_2A)
    if (
      isPlaying &&
      options.monitorOpen &&
      (options.activeCamera === 'CAM_4B' || options.activeCamera === 'CAM_2A')
    ) {
      this.dripTimer -= options.dt;
      if (this.dripTimer <= 0) {
        this.dripTimer = 1.8 + Math.random() * 2.4;
        this.playWaterDrip(options.activeCamera);
      }
    }
  }

  private playCameraServoPan(intensity = 1.0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.linearRampToValueAtTime(285, now + 0.14);
    filter.type = 'bandpass';
    filter.frequency.value = 540;
    gain.gain.setValueAtTime(0.025 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    this.attachOneShotCleanup(osc, [osc, filter, gain]);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  private playWaterDrip(camId: CameraFeedId): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pos = getRoomWaypoint(camId);
    const { target, cleanupNode } = this.createPositionalDestination(pos, {
      refDistance: 2.8,
      maxDistance: 20,
      rolloffFactor: 0.7,
    });
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const baseFreq = 980 + Math.random() * 420;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.65, now + 0.055);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    osc.connect(gain);
    gain.connect(target);
    this.attachOneShotCleanup(osc, cleanupNode ? [osc, gain, cleanupNode] : [osc, gain]);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playUiSound(kind: UiSoundKind = 'click'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (kind === 'confirm') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.075);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(this.masterGain);
      this.attachOneShotCleanup(osc, [osc, gain]);
      osc.start(now);
      osc.stop(now + 0.12);
      return;
    }

    if (kind === 'quality') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.05);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(this.masterGain);
      this.attachOneShotCleanup(osc, [osc, gain]);
      osc.start(now);
      osc.stop(now + 0.08);
      return;
    }

    if (kind === 'back') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(290, now + 0.06);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(this.masterGain);
      this.attachOneShotCleanup(osc, [osc, gain]);
      osc.start(now);
      osc.stop(now + 0.09);
      return;
    }

    if (kind === 'disabled') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.setValueAtTime(135, now + 0.045);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(this.masterGain);
      this.attachOneShotCleanup(osc, [osc, gain]);
      osc.start(now);
      osc.stop(now + 0.11);
      return;
    }

    // 'click' or 'toggle'
    const pitch = kind === 'toggle' ? 860 : 720;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.42, now + 0.038);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.masterGain);
    this.attachOneShotCleanup(osc, [osc, gain]);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playDoorSlam(closed: boolean, side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pos = getDoorPos(side);
    const { target, cleanupNode } = this.createPositionalDestination(pos, {
      refDistance: 2.2,
      maxDistance: 15,
    });

    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(closed ? 118 : 82, now);
    subOsc.frequency.exponentialRampToValueAtTime(24, now + 0.28);
    subGain.gain.setValueAtTime(0.55, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    subOsc.connect(subGain);
    subGain.connect(target);
    this.attachOneShotCleanup(subOsc, [subOsc, subGain]);
    subOsc.start(now);
    subOsc.stop(now + 0.34);

    const clangOsc = this.ctx.createOscillator();
    const clangGain = this.ctx.createGain();
    clangOsc.type = 'square';
    clangOsc.frequency.setValueAtTime(closed ? 215 : 175, now);
    clangOsc.frequency.exponentialRampToValueAtTime(92, now + 0.14);
    const clangFilter = this.ctx.createBiquadFilter();
    clangFilter.type = 'bandpass';
    clangFilter.frequency.value = 480;
    clangGain.gain.setValueAtTime(0.17, now);
    clangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    clangOsc.connect(clangFilter);
    clangFilter.connect(clangGain);
    clangGain.connect(target);
    this.attachOneShotCleanup(clangOsc, [clangOsc, clangFilter, clangGain]);
    clangOsc.start(now);
    clangOsc.stop(now + 0.2);

    if (this.pinkNoiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(closed ? 950 : 1350, now);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.24);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.24, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(target);
      this.attachOneShotCleanup(
        noise,
        cleanupNode ? [noise, filter, nGain, cleanupNode] : [noise, filter, nGain],
      );
      noise.start(now);
      noise.stop(now + 0.26);
    } else if (cleanupNode) {
      this.attachOneShotCleanup(subOsc, [subOsc, subGain, cleanupNode]);
    }
  }

  playButtonClick(pitch = 720): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.35, now + 0.038);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.masterGain);
    this.attachOneShotCleanup(osc, [osc, gain]);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playCameraToggle(open: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (this.whiteNoiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.whiteNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = open ? 2200 : 1200;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(open ? 0.2 : 0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      this.attachOneShotCleanup(noise, [noise, filter, gain]);
      noise.start(now);
      noise.stop(now + 0.19);
    }
    this.playButtonClick(open ? 960 : 540);
    if (open) {
      this.playCameraServoPan(0.9);
    }
  }

  playCameraSwitch(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (this.whiteNoiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.whiteNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1850;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      this.attachOneShotCleanup(noise, [noise, filter, gain]);
      noise.start(now);
      noise.stop(now + 0.12);
    }
    this.playButtonClick(1320);
    this.playCameraServoPan(1.0);
  }

  playShiftCompleteChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.24;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(gain);
      gain.connect(this.masterGain);
      this.attachOneShotCleanup(osc, [osc, gain]);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }

  playAmbientEvent(ev: AmbientEvent): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    if (ev.kind === 'distant_thud') {
      const pos: [number, number, number] =
        ev.side === 'left'
          ? [-5.8, 1.0, -5.0]
          : ev.side === 'right'
            ? [6.0, 1.0, -5.0]
            : [0.0, 1.0, -8.5];
      const { target, cleanupNode } = this.createPositionalDestination(pos, {
        refDistance: 2.5,
        maxDistance: 22,
        rolloffFactor: 0.9,
      });
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(68, now);
      osc.frequency.exponentialRampToValueAtTime(24, now + 0.38);
      gain.gain.setValueAtTime(0.28 * ev.intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(gain);
      gain.connect(target);
      this.attachOneShotCleanup(osc, cleanupNode ? [osc, gain, cleanupNode] : [osc, gain]);
      osc.start(now);
      osc.stop(now + 0.44);
    } else if (ev.kind === 'vent_rattle' && this.pinkNoiseBuffer) {
      const side: DoorSide = ev.side === 'right' ? 'right' : 'left';
      const pos = ev.side === 'center' ? VENT_GRILLE_POS : getVentDuctPos(side);
      const { target, cleanupNode } = this.createPositionalDestination(pos, {
        refDistance: 2.2,
        maxDistance: 16,
      });
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 460;
      filter.Q.value = 3.2;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.15 * ev.intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(target);
      this.attachOneShotCleanup(
        noise,
        cleanupNode ? [noise, filter, gain, cleanupNode] : [noise, filter, gain],
      );
      noise.start(now);
      noise.stop(now + 0.38);
    }
  }

  playAnimatronicStep(
    posOrSide: [number, number, number] | DoorSide | 'center',
    distanceNorm: number,
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const worldPos: [number, number, number] = Array.isArray(posOrSide)
      ? posOrSide
      : posOrSide === 'left'
        ? [-3.8, 0, -2.8]
        : posOrSide === 'right'
          ? [3.8, 0, -2.8]
          : [0, 0, -6.0];

    const { target, cleanupNode } = this.createPositionalDestination(worldPos, {
      refDistance: 2.4,
      maxDistance: 20,
      rolloffFactor: 1.05,
    });

    const vol = 0.09 + distanceNorm * 0.18;

    // 1. Heavy metallic footstep thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(92 + Math.random() * 14, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.15);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(target);

    // 2. Mechanical servo joint click
    const click = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(420 + Math.random() * 80, now);
    click.frequency.exponentialRampToValueAtTime(160, now + 0.045);
    clickGain.gain.setValueAtTime(vol * 0.18, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    click.connect(clickGain);
    clickGain.connect(target);

    this.attachOneShotCleanup(
      osc,
      cleanupNode ? [osc, gain, click, clickGain, cleanupNode] : [osc, gain, click, clickGain],
    );
    osc.start(now);
    click.start(now);
    osc.stop(now + 0.19);
    click.stop(now + 0.06);
  }

  playDoorBlockedThud(side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const { target, cleanupNode } = this.createPositionalDestination(getDoorPos(side), {
      refDistance: 2.2,
      maxDistance: 15,
    });

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.25);
    gain.gain.setValueAtTime(0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(target);
    this.attachOneShotCleanup(osc, cleanupNode ? [osc, gain, cleanupNode] : [osc, gain]);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playDoorCooldownRejected(side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const { target, cleanupNode } = this.createPositionalDestination(getDoorPos(side), {
      refDistance: 2.2,
      maxDistance: 12,
    });

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.setValueAtTime(125, now + 0.055);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(target);
    this.attachOneShotCleanup(osc, cleanupNode ? [osc, gain, cleanupNode] : [osc, gain]);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playOverloadAlarm(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const { target, cleanupNode } = this.createPositionalDestination(BREAKER_POS, {
      refDistance: 2.4,
      maxDistance: 14,
    });

    for (let i = 0; i < 3; i += 1) {
      const t = now + i * 0.24;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(640, t);
      osc.frequency.linearRampToValueAtTime(360, t + 0.18);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
      osc.connect(gain);
      gain.connect(target);
      this.attachOneShotCleanup(osc, [osc, gain]);
      osc.start(t);
      osc.stop(t + 0.22);
    }

    if (this.pinkNoiseBuffer) {
      const steam = this.ctx.createBufferSource();
      steam.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1100;
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.28, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      steam.connect(filter);
      filter.connect(sGain);
      sGain.connect(target);
      this.attachOneShotCleanup(
        steam,
        cleanupNode ? [steam, filter, sGain, cleanupNode] : [steam, filter, sGain],
      );
      steam.start(now);
      steam.stop(now + 0.75);
    }
  }

  playDoorSpottedSting(side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const { target, cleanupNode } = this.createPositionalDestination(getDoorPos(side), {
      refDistance: 2.4,
      maxDistance: 16,
    });

    const pairs: Array<[number, number]> = [
      [295, 240],
      [415, 345],
    ];
    pairs.forEach(([f1, f2], idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f1, now);
      osc.frequency.exponentialRampToValueAtTime(f2, now + 0.42);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(gain);
      gain.connect(target);
      this.attachOneShotCleanup(
        osc,
        idx === pairs.length - 1 && cleanupNode ? [osc, gain, cleanupNode] : [osc, gain],
      );
      osc.start(now);
      osc.stop(now + 0.5);
    });
  }

  playMusicBoxLure(roomId: CameraFeedId = 'CAM_1A'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pos = getRoomWaypoint(roomId);
    const { target, cleanupNode } = this.createPositionalDestination(pos, {
      refDistance: 4.5,
      maxDistance: 28,
      rolloffFactor: 0.65,
    });
    const melody = [659.25, 587.33, 523.25, 493.88, 523.25, 659.25, 587.33, 440.0];
    melody.forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.64;
      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.56);
      osc.connect(gain);
      overtone.connect(gain);
      gain.connect(target);
      this.attachOneShotCleanup(
        osc,
        idx === melody.length - 1 && cleanupNode
          ? [osc, overtone, gain, cleanupNode]
          : [osc, overtone, gain],
      );
      osc.start(t);
      overtone.start(t);
      osc.stop(t + 0.58);
      overtone.stop(t + 0.58);
    });
  }

  playVentWarning(side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const { target, cleanupNode } = this.createPositionalDestination(getVentDuctPos(side), {
      refDistance: 2.0,
      maxDistance: 16,
    });

    for (let i = 0; i < 2; i += 1) {
      const t = now + i * 0.22;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(260, t + 0.16);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      osc.connect(gain);
      gain.connect(target);
      this.attachOneShotCleanup(
        osc,
        i === 1 && cleanupNode ? [osc, gain, cleanupNode] : [osc, gain],
      );
      osc.start(t);
      osc.stop(t + 0.2);
    }
    this.playVentCrawl(side, 0.35);
  }

  playVentCrawl(side: DoorSide, progress: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const ductEnd = getVentDuctPos(side);
    const interpPos: [number, number, number] = [
      -5.5 + (ductEnd[0] + 5.5) * progress,
      1.2 + (ductEnd[1] - 1.2) * progress,
      -0.6 + (ductEnd[2] + 0.6) * progress,
    ];
    const { target, cleanupNode } = this.createPositionalDestination(interpPos, {
      refDistance: 2.2,
      maxDistance: 16,
    });

    if (this.pinkNoiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620 + progress * 280;
      filter.Q.value = 3.5;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.16 + progress * 0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(target);
      this.attachOneShotCleanup(
        noise,
        cleanupNode ? [noise, filter, gain, cleanupNode] : [noise, filter, gain],
      );
      noise.start(now);
      noise.stop(now + 0.28);
    }
  }

  playVentSealToggle(sealed: boolean, side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const { target, cleanupNode } = this.createPositionalDestination(getVentDuctPos(side), {
      refDistance: 2.2,
      maxDistance: 15,
    });

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(sealed ? 190 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(sealed ? 72 : 210, now + 0.14);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(target);
    this.attachOneShotCleanup(osc, cleanupNode ? [osc, gain, cleanupNode] : [osc, gain]);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playVentBlocked(side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const { target, cleanupNode } = this.createPositionalDestination(getVentDuctPos(side), {
      refDistance: 2.2,
      maxDistance: 15,
    });

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(target);
    this.attachOneShotCleanup(osc, cleanupNode ? [osc, gain, cleanupNode] : [osc, gain]);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playNightStartChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (const [idx, freq] of [196.0, 293.66].entries()) {
      const t = now + idx * 0.18;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
      osc.connect(gain);
      gain.connect(this.masterGain);
      this.attachOneShotCleanup(osc, [osc, gain]);
      osc.start(t);
      osc.stop(t + 0.78);
    }
  }

  playJumpscareScream(variant: AnimatronicVariant = 'corvus'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const specsByVariant: Record<
      AnimatronicVariant,
      Array<[number, number, OscillatorType, number]>
    > = {
      corvus: [
        [320, 860, 'sawtooth', 0.24],
        [465, 1080, 'square', 0.2],
        [120, 58, 'sawtooth', 0.24],
      ],
      vesper: [
        [680, 1620, 'sawtooth', 0.22],
        [940, 1940, 'square', 0.18],
        [210, 420, 'triangle', 0.2],
      ],
      umbra: [
        [510, 285, 'sawtooth', 0.23],
        [540, 302, 'sawtooth', 0.22],
        [75, 42, 'sine', 0.3],
      ],
      skitter: [
        [880, 1340, 'square', 0.2],
        [1160, 720, 'sawtooth', 0.2],
        [190, 95, 'square', 0.22],
      ],
      lumen: [
        [440, 880, 'sawtooth', 0.22],
        [622, 1244, 'sawtooth', 0.2],
        [932, 466, 'square', 0.18],
      ],
    };

    const layers = specsByVariant[variant];
    for (const [freqStart, freqEnd, type, vol] of layers) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + 0.2);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqStart * 0.78), now + 1.2);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      this.attachOneShotCleanup(osc, [osc, gain]);
      osc.start(now);
      osc.stop(now + 1.3);
    }

    if (this.whiteNoiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.whiteNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value =
        variant === 'vesper' || variant === 'skitter' ? 2450 : variant === 'umbra' ? 1250 : 1800;
      filter.Q.value = variant === 'lumen' ? 1.4 : 0.8;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.4, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      this.attachOneShotCleanup(noise, [noise, filter, nGain]);
      noise.start(now);
      noise.stop(now + 1.25);
    }
  }

  dispose(): void {
    if (this.menuSchedulerId !== null) {
      window.clearInterval(this.menuSchedulerId);
      this.menuSchedulerId = null;
    }
    const sources: Array<{ stop?: () => void; disconnect?: () => void } | null> = [
      this.fanOsc,
      this.humOsc,
      this.humHarmonicOsc,
      this.buzzOsc,
      this.crtWhineOsc,
      this.cctvRoomHumOsc,
      this.menuDroneOscA,
      this.menuDroneOscB,
      this.fanAirSource,
      this.ventAirSource,
      this.cctvStaticSource,
    ];
    for (const s of sources) {
      try {
        s?.stop?.();
      } catch {
        // Ignore already stopped
      }
      try {
        s?.disconnect?.();
      } catch {
        // Ignore already disconnected
      }
    }
    const nodes: Array<AudioNode | null> = [
      this.humGain,
      this.humPanner,
      this.fanAirGain,
      this.fanMotorGain,
      this.fanPanner,
      this.ventAirGain,
      this.ventAirFilter,
      this.ventPanner,
      this.lightBuzzGain,
      this.lightPanner,
      this.lightStereoFallback,
      this.cctvStaticGain,
      this.cctvFilter,
      this.cctvRoomHumGain,
      this.crtDeskWhineGain,
      this.menuDroneGain,
      this.menuMusicGain,
      this.masterGain,
    ];
    for (const n of nodes) {
      try {
        n?.disconnect();
      } catch {
        // Ignore
      }
    }
    this.pinkNoiseBuffer = null;
    this.whiteNoiseBuffer = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
