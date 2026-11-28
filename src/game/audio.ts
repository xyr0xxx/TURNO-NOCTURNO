import type { AmbientEvent, AnimatronicVariant, CameraFeedId, DoorSide } from './types';

/**
 * Motor de audio procedural realista (Web Audio API):
 * - Flujo de aire del ventilador con ruido rosa filtrado + motor electrico 60/120Hz
 * - Golpe multicapa de puertas blindadas (subgrave + resonancia metalica + piston neumatico)
 * - Estatica realista de monitor CCTV y sonido ambiental diferenciado por habitacion
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private fanAirGain: GainNode | null = null;
  private fanMotorGain: GainNode | null = null;
  private lightBuzzGain: GainNode | null = null;
  private lightPanner: StereoPannerNode | null = null;
  private cctvStaticGain: GainNode | null = null;
  private cctvFilter: BiquadFilterNode | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private fanAirSource: AudioBufferSourceNode | null = null;
  private cctvStaticSource: AudioBufferSourceNode | null = null;
  private fanOsc: OscillatorNode | null = null;
  private humOsc: OscillatorNode | null = null;
  private humHarmonicOsc: OscillatorNode | null = null;
  private buzzOsc: OscillatorNode | null = null;
  private dripTimer = 0;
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
      this.startAmbientLoops();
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

  private startAmbientLoops(): void {
    if (!this.ctx || !this.masterGain || !this.pinkNoiseBuffer || !this.whiteNoiseBuffer) return;

    // 1. Zumbido electrico realista 60Hz + armonico 120Hz de sala de control
    const humOsc = this.ctx.createOscillator();
    const humHarmonic = this.ctx.createOscillator();
    const humFilter = this.ctx.createBiquadFilter();
    const humGain = this.ctx.createGain();
    humOsc.type = 'sawtooth';
    humOsc.frequency.value = 59.5;
    humHarmonic.type = 'triangle';
    humHarmonic.frequency.value = 119;
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 155;
    humGain.gain.value = 0.042;
    humOsc.connect(humFilter);
    humHarmonic.connect(humFilter);
    humFilter.connect(humGain);
    humGain.connect(this.masterGain);
    humOsc.start();
    humHarmonic.start();
    this.humOsc = humOsc;
    this.humHarmonicOsc = humHarmonic;

    // 2. Ventilador de escritorio realista: motor + flujo de aire rosa filtrado
    const fanOsc = this.ctx.createOscillator();
    const fanMotorGain = this.ctx.createGain();
    fanOsc.type = 'triangle';
    fanOsc.frequency.value = 104;
    fanMotorGain.gain.value = 0.018;
    fanOsc.connect(fanMotorGain);
    fanMotorGain.connect(this.masterGain);
    fanOsc.start();
    this.fanOsc = fanOsc;
    this.fanMotorGain = fanMotorGain;

    const fanAir = this.ctx.createBufferSource();
    fanAir.buffer = this.pinkNoiseBuffer;
    fanAir.loop = true;
    const fanFilter = this.ctx.createBiquadFilter();
    fanFilter.type = 'bandpass';
    fanFilter.frequency.value = 340;
    fanFilter.Q.value = 0.7;
    const fanAirGain = this.ctx.createGain();
    fanAirGain.gain.value = 0.045;
    fanAir.connect(fanFilter);
    fanFilter.connect(fanAirGain);
    fanAirGain.connect(this.masterGain);
    fanAir.start();
    this.fanAirSource = fanAir;
    this.fanAirGain = fanAirGain;

    // 3. Zumbido fluorescente ruidoso de pasillos (estereo segun pasillo)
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
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = 0;
      buzzGain.connect(panner);
      panner.connect(this.masterGain);
      this.lightPanner = panner;
    } else {
      buzzGain.connect(this.masterGain);
    }
    buzzOsc.start();
    this.buzzOsc = buzzOsc;
    this.lightBuzzGain = buzzGain;

    // 4. Estatica sutil continua del monitor CCTV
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
  }

  updateContinuousState(options: {
    dt: number;
    playing: boolean;
    fanRunning: boolean;
    lightActive: boolean;
    lightSide?: DoorSide | null;
    monitorOpen: boolean;
    activeCamera: CameraFeedId;
  }): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.fanAirGain && this.fanMotorGain) {
      const activeFan = options.playing && options.fanRunning;
      // Atenuar ligeramente el ventilador de la oficina cuando ves una camara remota
      const scale = activeFan ? (options.monitorOpen ? 0.35 : 1.0) : 0;
      this.fanAirGain.gain.setTargetAtTime(0.052 * scale, now, 0.1);
      this.fanMotorGain.gain.setTargetAtTime(0.018 * scale, now, 0.1);
    }

    if (this.lightBuzzGain) {
      const targetBuzz = options.playing && options.lightActive ? 0.095 : 0;
      this.lightBuzzGain.gain.setTargetAtTime(targetBuzz, now, 0.03);
      if (this.lightPanner && options.lightSide) {
        this.lightPanner.pan.setTargetAtTime(options.lightSide === 'left' ? -0.72 : 0.72, now, 0.04);
      }
    }

    if (this.cctvStaticGain && this.cctvFilter) {
      const targetStatic = options.playing && options.monitorOpen ? 0.042 : 0;
      this.cctvStaticGain.gain.setTargetAtTime(targetStatic, now, 0.05);
      // Ajustar timbre ambiental por habitacion en el feed CCTV
      const freq =
        options.activeCamera === 'CAM_4A'
          ? 920 // conducto metalico mas grave
          : options.activeCamera === 'CAM_2A'
            ? 1450 // cocina
            : 2100;
      this.cctvFilter.frequency.setTargetAtTime(freq, now, 0.08);
    }

    // Goteo realista esporadico al vigilar Baño (CAM_4B) o Cocina (CAM_2A)
    if (
      options.playing &&
      options.monitorOpen &&
      (options.activeCamera === 'CAM_4B' || options.activeCamera === 'CAM_2A')
    ) {
      this.dripTimer -= options.dt;
      if (this.dripTimer <= 0) {
        this.dripTimer = 1.8 + Math.random() * 2.6;
        this.playWaterDrip();
      }
    }
  }

  private playWaterDrip(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const baseFreq = 980 + Math.random() * 420;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.65, now + 0.055);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playDoorSlam(closed: boolean, side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pan = side === 'left' ? -0.68 : 0.68;

    const createPanTarget = (): AudioNode => {
      if (this.ctx?.createStereoPanner) {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = pan;
        panner.connect(this.masterGain!);
        return panner;
      }
      return this.masterGain!;
    };
    const out = createPanTarget();

    // Capa 1: Impacto subgrave de compuerta pesada
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(closed ? 118 : 82, now);
    subOsc.frequency.exponentialRampToValueAtTime(24, now + 0.28);
    subGain.gain.setValueAtTime(0.52, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    subOsc.connect(subGain);
    subGain.connect(out);
    subOsc.start(now);
    subOsc.stop(now + 0.34);

    // Capa 2: Resonancia metalica de chapa de acero
    const clangOsc = this.ctx.createOscillator();
    const clangGain = this.ctx.createGain();
    clangOsc.type = 'square';
    clangOsc.frequency.setValueAtTime(closed ? 215 : 175, now);
    clangOsc.frequency.exponentialRampToValueAtTime(92, now + 0.14);
    const clangFilter = this.ctx.createBiquadFilter();
    clangFilter.type = 'bandpass';
    clangFilter.frequency.value = 480;
    clangGain.gain.setValueAtTime(0.16, now);
    clangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    clangOsc.connect(clangFilter);
    clangFilter.connect(clangGain);
    clangGain.connect(out);
    clangOsc.start(now);
    clangOsc.stop(now + 0.2);

    // Capa 3: Siseo neumatico realista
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
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.26);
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
      noise.start(now);
      noise.stop(now + 0.19);
    }
    this.playButtonClick(open ? 960 : 540);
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
      noise.start(now);
      noise.stop(now + 0.12);
    }
    this.playButtonClick(1320);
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
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }

  playAmbientEvent(ev: AmbientEvent): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pan = ev.side === 'left' ? -0.75 : ev.side === 'right' ? 0.75 : 0;

    if (ev.kind === 'distant_thud') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(68, now);
      osc.frequency.exponentialRampToValueAtTime(24, now + 0.38);
      gain.gain.setValueAtTime(0.18 * ev.intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

      const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      if (panner) {
        panner.pan.value = pan;
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(this.masterGain);
      } else {
        osc.connect(gain);
        gain.connect(this.masterGain);
      }
      osc.start(now);
      osc.stop(now + 0.44);
    } else if (ev.kind === 'vent_rattle' && this.pinkNoiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 460;
      filter.Q.value = 3.2;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.11 * ev.intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.38);
    }
  }

  playAnimatronicStep(side: DoorSide | 'center', distanceNorm: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = 0.05 + distanceNorm * 0.16;
    const pan = side === 'left' ? -0.72 : side === 'right' ? 0.72 : 0;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      osc.connect(gain);
      gain.connect(panner);
      panner.connect(this.masterGain);
    } else {
      osc.connect(gain);
      gain.connect(this.masterGain);
    }
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playDoorBlockedThud(side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pan = side === 'left' ? -0.75 : 0.75;
    const out =
      typeof this.ctx.createStereoPanner === 'function'
        ? (() => {
            const p = this.ctx!.createStereoPanner();
            p.pan.value = pan;
            p.connect(this.masterGain!);
            return p;
          })()
        : this.masterGain;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.25);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playDoorCooldownRejected(side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pan = side === 'left' ? -0.65 : 0.65;
    const out =
      typeof this.ctx.createStereoPanner === 'function'
        ? (() => {
            const p = this.ctx!.createStereoPanner();
            p.pan.value = pan;
            p.connect(this.masterGain!);
            return p;
          })()
        : this.masterGain;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.setValueAtTime(125, now + 0.055);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playOverloadAlarm(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    for (let i = 0; i < 3; i += 1) {
      const t = now + i * 0.24;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(640, t);
      osc.frequency.linearRampToValueAtTime(360, t + 0.18);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
      osc.connect(gain);
      gain.connect(this.masterGain);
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
      sGain.connect(this.masterGain);
      steam.start(now);
      steam.stop(now + 0.75);
    }
  }

  playDoorSpottedSting(side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pan = side === 'left' ? -0.7 : 0.7;
    const out =
      typeof this.ctx.createStereoPanner === 'function'
        ? (() => {
            const p = this.ctx!.createStereoPanner();
            p.pan.value = pan;
            p.connect(this.masterGain!);
            return p;
          })()
        : this.masterGain;

    for (const [f1, f2] of [
      [295, 240],
      [415, 345],
    ]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f1, now);
      osc.frequency.exponentialRampToValueAtTime(f2, now + 0.42);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.5);
    }
  }

  playMusicBoxLure(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Melodia mecanica de caja de musica (8 notas espaciadas en ~5.2s)
    const melody = [659.25, 587.33, 523.25, 493.88, 523.25, 659.25, 587.33, 440.0];
    melody.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.64;
      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.56);
      osc.connect(gain);
      overtone.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      overtone.start(t);
      osc.stop(t + 0.58);
      overtone.stop(t + 0.58);
    });
  }

  playVentWarning(side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pan = side === 'left' ? -0.82 : 0.82;
    const out =
      typeof this.ctx.createStereoPanner === 'function'
        ? (() => {
            const p = this.ctx!.createStereoPanner();
            p.pan.value = pan;
            p.connect(this.masterGain!);
            return p;
          })()
        : this.masterGain;

    // Doble alerta metalica + golpe en conducto
    for (let i = 0; i < 2; i += 1) {
      const t = now + i * 0.22;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(260, t + 0.16);
      gain.gain.setValueAtTime(0.19, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.2);
    }
    this.playVentCrawl(side, 0.35);
  }

  playVentCrawl(side: DoorSide, progress: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pan = side === 'left' ? -0.82 : 0.82;
    const out =
      typeof this.ctx.createStereoPanner === 'function'
        ? (() => {
            const p = this.ctx!.createStereoPanner();
            p.pan.value = pan;
            p.connect(this.masterGain!);
            return p;
          })()
        : this.masterGain;

    if (this.pinkNoiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620 + progress * 280;
      filter.Q.value = 3.5;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.14 + progress * 0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      noise.start(now);
      noise.stop(now + 0.28);
    }
  }

  playVentSealToggle(sealed: boolean, side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pan = side === 'left' ? -0.58 : 0.58;
    const out =
      typeof this.ctx.createStereoPanner === 'function'
        ? (() => {
            const p = this.ctx!.createStereoPanner();
            p.pan.value = pan;
            p.connect(this.masterGain!);
            return p;
          })()
        : this.masterGain;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(sealed ? 190 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(sealed ? 72 : 210, now + 0.14);
    gain.gain.setValueAtTime(0.17, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playVentBlocked(side: DoorSide): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pan = side === 'left' ? -0.78 : 0.78;
    const out =
      typeof this.ctx.createStereoPanner === 'function'
        ? (() => {
            const p = this.ctx!.createStereoPanner();
            p.pan.value = pan;
            p.connect(this.masterGain!);
            return p;
          })()
        : this.masterGain;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(out);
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
      noise.start(now);
      noise.stop(now + 1.25);
    }
  }

  dispose(): void {
    const sources: Array<{ stop?: () => void } | null> = [
      this.fanOsc,
      this.humOsc,
      this.humHarmonicOsc,
      this.buzzOsc,
      this.fanAirSource,
      this.cctvStaticSource,
    ];
    for (const s of sources) {
      try {
        s?.stop?.();
      } catch {
        // Ignore already stopped
      }
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
