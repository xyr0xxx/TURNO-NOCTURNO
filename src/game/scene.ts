import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AnimatronicRig, SharedAnimatronicAssets } from './animatronicModel';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { QUALITY_PRESETS, dampValue } from './gameState';
import { computeEffectivePixelRatio } from './performance';
import type { AnimatronicVisualState } from './ai';
import type {
  AnimatronicVariant,
  DoorSide,
  GraphicsQuality,
  OfficeSystemsState,
} from './types';

export type InteractiveTargetKind =
  | 'door-left'
  | 'door-right'
  | 'light-left'
  | 'light-right'
  | 'vent-left'
  | 'vent-right'
  | 'monitor';

const HorrorPostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignetteDarkness: { value: 1.05 },
    uVignetteOffset: { value: 0.92 },
    uGrainIntensity: { value: 0.055 },
    uCrtMode: { value: 0.0 },
    uGlitchBurst: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignetteDarkness;
    uniform float uVignetteOffset;
    uniform float uGrainIntensity;
    uniform float uCrtMode;
    uniform float uGlitchBurst;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float hash11(float p) {
      p = fract(p * 0.1031);
      p *= p + 33.33;
      p *= p + p;
      return fract(p);
    }

    void main() {
      vec2 uv = vUv;
      vec2 centered = uv - 0.5;
      float r2 = dot(centered, centered);

      // Distorsion de lente CRT en modo camara
      vec2 sampleUv = mix(uv, 0.5 + centered * (1.0 + 0.11 * r2), uCrtMode);

      // Distorsion horizontal / desgarro de sincronia VHS en camaras
      if (uCrtMode > 0.01) {
        float barY = fract(uTime * 0.28);
        float barMask = smoothstep(0.08, 0.0, abs(sampleUv.y - barY));
        float rowNoise = hash11(floor(sampleUv.y * 180.0) + floor(uTime * 24.0)) - 0.5;
        float tearAmp = (0.002 + barMask * 0.012 + uGlitchBurst * 0.035) * uCrtMode;
        sampleUv.x += rowNoise * tearAmp;
      }

      float fringe = mix(0.0008, 0.0042 + uGlitchBurst * 0.008, uCrtMode);
      float r = texture2D(tDiffuse, sampleUv + vec2(fringe, 0.0)).r;
      float g = texture2D(tDiffuse, sampleUv).g;
      float b = texture2D(tDiffuse, sampleUv - vec2(fringe, 0.0)).b;
      vec3 col = vec3(r, g, b);

      // Ruido estatico, lineas de escaneo y parpadeo CCTV
      if (uCrtMode > 0.01) {
        float scan = sin(sampleUv.y * 460.0 + uTime * 18.0) * 0.065;
        col -= scan * uCrtMode;

        // Banda de interferencia movil
        float roll = smoothstep(0.06, 0.0, abs(sampleUv.y - fract(uTime * 0.28)));
        float snow = hash12(sampleUv * 1280.0 + fract(uTime * 31.7) * 200.0) - 0.5;
        col += snow * (0.14 + roll * 0.22 + uGlitchBurst * 0.55) * uCrtMode;

        // Parpadeo de brillo realista
        float flicker = 0.92 + 0.12 * hash11(floor(uTime * 16.0));
        col *= mix(1.0, flicker, uCrtMode);
        col *= mix(vec3(1.0), vec3(0.84, 1.05, 0.88), uCrtMode);
      }

      // Grano cinematografico sutil en la oficina
      float grain = hash12(sampleUv * 1024.0 + fract(uTime * 17.3) * 100.0) - 0.5;
      col += grain * uGrainIntensity;

      // Viñeta
      float dist = length(centered);
      float vig = smoothstep(0.86, uVignetteOffset * 0.42, dist * (uVignetteDarkness + uCrtMode * 0.26));
      col *= mix(0.20, 1.0, vig);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class OfficeSceneManager {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly isSoftwareGl: boolean;
  readonly interactables: THREE.Object3D[] = [];

  private readonly textures: ProceduralTextureSet;
  private readonly sharedRigAssets: SharedAnimatronicAssets;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly geoCache = new Map<string, THREE.BufferGeometry>();
  private readonly matCache = new Map<string, THREE.Material>();
  private readonly envRT: THREE.WebGLRenderTarget;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private postPass: ShaderPass | null = null;
  private postEnabled = true;
  private glitchBurst = 0;
  private currentQuality: GraphicsQuality;
  private resolutionScale = 1.0;

  // Dynamic animated meshes & lights
  private fanBladesGroup!: THREE.Group;
  private ventTurbineGroup!: THREE.Group;
  private leftDoorGroup!: THREE.Group;
  private rightDoorGroup!: THREE.Group;
  private dustPoints!: THREE.Points;
  private leftDoorClosedAmt = 0;
  private rightDoorClosedAmt = 0;

  private overheadLight!: THREE.SpotLight;
  private deskLampLight!: THREE.PointLight;
  private monitorGlowLight!: THREE.PointLight;
  private hemiLight!: THREE.HemisphereLight;
  private officeKeySpot!: THREE.SpotLight;
  private jumpscareLight!: THREE.PointLight;
  private leftHallLight!: THREE.SpotLight;
  private rightHallLight!: THREE.SpotLight;
  private cctvRoomLight!: THREE.PointLight;

  private leftDoorBtnMat!: THREE.MeshStandardMaterial;
  private leftLightBtnMat!: THREE.MeshStandardMaterial;
  private rightDoorBtnMat!: THREE.MeshStandardMaterial;
  private rightLightBtnMat!: THREE.MeshStandardMaterial;
  private leftDarknessVeil!: THREE.Mesh;
  private rightDarknessVeil!: THREE.Mesh;
  private leftVeilMat!: THREE.MeshBasicMaterial;
  private rightVeilMat!: THREE.MeshBasicMaterial;
  private crtScreenMat!: THREE.MeshStandardMaterial;
  private lampBulbMat!: THREE.MeshStandardMaterial;
  private leftVentShutter!: THREE.Mesh;
  private rightVentShutter!: THREE.Mesh;
  private leftVentBeaconMat!: THREE.MeshStandardMaterial;
  private rightVentBeaconMat!: THREE.MeshStandardMaterial;
  private leftVentSealedAmt = 0;
  private rightVentSealedAmt = 0;
  private readonly animatronicRigs = new Map<AnimatronicVariant, AnimatronicRig>();

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  constructor(container: HTMLElement, initialQuality: GraphicsQuality) {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.currentQuality = initialQuality;
    const preset = QUALITY_PRESETS[initialQuality];

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && preset.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    const initialDpr = computeEffectivePixelRatio({
      devicePixelRatio: window.devicePixelRatio || 1,
      maxPresetPixelRatio: preset.maxPixelRatio,
      resolutionScale: this.resolutionScale,
      isSoftwareGl: this.isSoftwareGl,
    });
    this.renderer.setPixelRatio(initialDpr);
    this.renderer.setSize(container.clientWidth || 800, container.clientHeight || 450);
    const shadowsActive = !this.isSoftwareGl && preset.shadowsEnabled;
    this.renderer.shadowMap.enabled = shadowsActive;
    this.renderer.shadowMap.autoUpdate = shadowsActive;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070a);
    this.scene.fog = new THREE.FogExp2(0x05070a, preset.fogDensity);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(Math.min(maxAniso, preset.anisotropyCap));
    this.sharedRigAssets = new SharedAnimatronicAssets(this.textures);

    this.buildLighting(preset.shadowMapSize, shadowsActive);
    this.buildOfficeArchitecture();
    this.buildDeskAndProps();
    this.buildChair();
    this.buildDustParticles(preset.dustEnabled);
    this.buildAllEightRooms();

    const variants: AnimatronicVariant[] = ['corvus', 'vesper', 'umbra', 'skitter', 'lumen'];
    for (const variant of variants) {
      const rig = new AnimatronicRig(this.textures, variant, this.sharedRigAssets);
      this.animatronicRigs.set(variant, rig);
      this.scene.add(rig.root);
    }
  }

  private getBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `box:${w}:${h}:${d}`;
    let geo = this.geoCache.get(key) as THREE.BoxGeometry | undefined;
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      this.geoCache.set(key, geo);
    }
    return geo;
  }

  private getCylGeo(rt: number, rb: number, h: number, segs: number): THREE.CylinderGeometry {
    const key = `cyl:${rt}:${rb}:${h}:${segs}`;
    let geo = this.geoCache.get(key) as THREE.CylinderGeometry | undefined;
    if (!geo) {
      geo = new THREE.CylinderGeometry(rt, rb, h, segs);
      this.geoCache.set(key, geo);
    }
    return geo;
  }

  private getSphereGeo(r: number, ws: number, hs: number): THREE.SphereGeometry {
    const key = `sph:${r}:${ws}:${hs}`;
    let geo = this.geoCache.get(key) as THREE.SphereGeometry | undefined;
    if (!geo) {
      geo = new THREE.SphereGeometry(r, ws, hs);
      this.geoCache.set(key, geo);
    }
    return geo;
  }

  private getPlaneGeo(w: number, h: number): THREE.PlaneGeometry {
    const key = `pln:${w}:${h}`;
    let geo = this.geoCache.get(key) as THREE.PlaneGeometry | undefined;
    if (!geo) {
      geo = new THREE.PlaneGeometry(w, h);
      this.geoCache.set(key, geo);
    }
    return geo;
  }

  private getSharedMat<T extends THREE.Material>(key: string, factory: () => T): T {
    let mat = this.matCache.get(key) as T | undefined;
    if (!mat) {
      mat = factory();
      this.matCache.set(key, mat);
    }
    return mat;
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  triggerCameraGlitch(strength = 1.0): void {
    this.glitchBurst = Math.max(this.glitchBurst, strength);
  }

  setupPostProcessing(camera: THREE.Camera, quality: GraphicsQuality): void {
    const preset = QUALITY_PRESETS[quality];
    this.postEnabled = !this.isSoftwareGl && preset.postProcessingEnabled;
    if (this.isSoftwareGl) return;

    const w = this.renderer.domElement.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.clientHeight || window.innerHeight;
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.addPass(new RenderPass(this.scene, camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(w / 2), Math.floor(h / 2)),
      0.28,
      0.38,
      0.84,
    );
    this.bloomPass.enabled = preset.bloomEnabled;
    this.composer.addPass(this.bloomPass);

    this.postPass = new ShaderPass(HorrorPostShader);
    this.composer.addPass(this.postPass);
    this.composer.setSize(w, h);
  }

  private syncPixelRatioAndSize(): void {
    const preset = QUALITY_PRESETS[this.currentQuality];
    const dpr = computeEffectivePixelRatio({
      devicePixelRatio: window.devicePixelRatio || 1,
      maxPresetPixelRatio: preset.maxPixelRatio,
      resolutionScale: this.resolutionScale,
      isSoftwareGl: this.isSoftwareGl,
    });
    this.renderer.setPixelRatio(dpr);
    this.composer?.setPixelRatio(dpr);
    const w = this.renderer.domElement.parentElement?.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.parentElement?.clientHeight || window.innerHeight;
    this.resize(w, h);
  }

  setResolutionScale(scale: number): void {
    const next = Math.max(0.65, Math.min(1.0, scale));
    if (Math.abs(next - this.resolutionScale) < 0.005) return;
    this.resolutionScale = next;
    this.syncPixelRatioAndSize();
  }

  applyQuality(quality: GraphicsQuality): void {
    this.currentQuality = quality;
    this.resolutionScale = 1.0;
    const preset = QUALITY_PRESETS[quality];
    const shadowsActive = !this.isSoftwareGl && preset.shadowsEnabled;

    this.renderer.shadowMap.enabled = shadowsActive;
    this.renderer.shadowMap.autoUpdate = shadowsActive;
    this.officeKeySpot.castShadow = shadowsActive;
    if (this.officeKeySpot.shadow.mapSize.width !== preset.shadowMapSize) {
      this.officeKeySpot.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.officeKeySpot.shadow.map?.dispose();
      this.officeKeySpot.shadow.map = null;
    }

    this.textures.setAnisotropy(preset.anisotropyCap);
    if (this.dustPoints) {
      this.dustPoints.visible = preset.dustEnabled;
    }

    this.postEnabled = !this.isSoftwareGl && preset.postProcessingEnabled;
    if (this.bloomPass) {
      this.bloomPass.enabled = !this.isSoftwareGl && preset.bloomEnabled;
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = preset.fogDensity;
    }
    this.syncPixelRatioAndSize();
  }

  resize(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.renderer.setSize(safeW, safeH);
    this.composer?.setSize(safeW, safeH);
    this.bloomPass?.resolution.set(Math.floor(safeW / 2), Math.floor(safeH / 2));
  }

  private buildLighting(shadowSize: number, shadowsActive: boolean): void {
    this.hemiLight = new THREE.HemisphereLight(0x243852, 0x0d0a08, 0.0);
    this.scene.add(this.hemiLight);

    // Focused inward office key spotlight so zero light spills outside into unlit door corridors
    this.officeKeySpot = new THREE.SpotLight(0xffcb8c, 1.55, 3.25, Math.PI / 3.1, 0.72, 1.85);
    this.officeKeySpot.position.set(0.22, 2.78, -0.68);
    this.officeKeySpot.target.position.set(0, 0.65, -1.32);
    this.officeKeySpot.castShadow = shadowsActive;
    this.officeKeySpot.shadow.mapSize.set(shadowSize, shadowSize);
    this.officeKeySpot.shadow.camera.near = 0.25;
    this.officeKeySpot.shadow.camera.far = 5.4;
    this.officeKeySpot.shadow.bias = -0.0005;
    this.officeKeySpot.shadow.normalBias = 0.02;
    this.scene.add(this.officeKeySpot.target);
    this.scene.add(this.officeKeySpot);

    this.overheadLight = new THREE.SpotLight(0xffba73, 2.35, 3.15, Math.PI / 3.1, 0.7, 1.8);
    this.overheadLight.position.set(0, 2.58, -0.98);
    this.overheadLight.target.position.set(0, 0.45, -1.25);
    this.scene.add(this.overheadLight.target);
    this.scene.add(this.overheadLight);

    this.deskLampLight = new THREE.PointLight(0xff9b4d, 0.65, 2.1, 2.2);
    this.deskLampLight.position.set(0.75, 1.35, -1.25);
    this.scene.add(this.deskLampLight);

    this.monitorGlowLight = new THREE.PointLight(0x4be38e, 0.95, 2.0, 2.2);
    this.monitorGlowLight.position.set(-0.46, 1.15, -1.05);
    this.scene.add(this.monitorGlowLight);

    this.jumpscareLight = new THREE.PointLight(0xffb8a0, 0, 3.2, 1.5);
    this.jumpscareLight.position.set(0, 1.52, 0.55);
    this.scene.add(this.jumpscareLight);

    // Wide hallway spotlights aimed across each doorway, window, and corridor
    this.leftHallLight = new THREE.SpotLight(0xd9e8ff, 0, 10.5, Math.PI / 2.5, 0.56, 1.15);
    this.leftHallLight.position.set(-2.68, 2.45, -0.15);
    this.leftHallLight.target.position.set(-3.65, 0.85, -1.05);
    this.scene.add(this.leftHallLight.target);
    this.scene.add(this.leftHallLight);

    this.rightHallLight = new THREE.SpotLight(0xd9e8ff, 0, 10.5, Math.PI / 2.5, 0.56, 1.15);
    this.rightHallLight.position.set(2.68, 2.45, -0.15);
    this.rightHallLight.target.position.set(3.65, 0.85, -1.05);
    this.scene.add(this.rightHallLight.target);
    this.scene.add(this.rightHallLight);

    // Luz dinamica unica compartida para todas las camaras CCTV (optimizacion shader Android)
    this.cctvRoomLight = new THREE.PointLight(0xffb56b, 0, 10.5, 1.5);
    this.cctvRoomLight.position.set(0, 2.75, -5.2);
    this.scene.add(this.cctvRoomLight);
  }

  private buildOfficeArchitecture(): void {
    const floorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.floorColor,
        roughnessMap: this.textures.floorRoughness,
        roughness: 0.7,
        metalness: 0.06,
      }),
    );

    const wallMat = this.getSharedMat('wallMat', () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.wallColor,
        bumpMap: this.textures.wallBump,
        bumpScale: 0.018,
        roughness: 0.84,
        metalness: 0.04,
      }),
    );

    const ceilingMat = this.getSharedMat(
      'ceilingMat',
      () => new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.9, metalness: 0.08 }),
    );

    const steelMat = this.getSharedMat('steelMat', () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.metalColor,
        roughnessMap: this.textures.metalRoughness,
        roughness: 0.42,
        metalness: 0.78,
      }),
    );

    const darkFrameMat = this.getSharedMat(
      'darkFrameMat',
      () => new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.48, metalness: 0.72 }),
    );

    const glassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x3b4d5c,
        roughness: 0.14,
        metalness: 0.05,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      }),
    );

    // Pitch-dark doorway/window blackout veils outside each wall when hall lights are OFF
    this.leftVeilMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x020305,
      }),
    );
    this.rightVeilMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x020305,
      }),
    );
    const veilGeo = this.getPlaneGeo(3.2, 3.08);
    this.leftDarknessVeil = new THREE.Mesh(veilGeo, this.leftVeilMat);
    this.leftDarknessVeil.position.set(-2.7, 1.54, -0.8);
    this.leftDarknessVeil.rotation.y = Math.PI / 2;
    this.scene.add(this.leftDarknessVeil);

    this.rightDarknessVeil = new THREE.Mesh(veilGeo, this.rightVeilMat);
    this.rightDarknessVeil.position.set(2.7, 1.54, -0.8);
    this.rightDarknessVeil.rotation.y = -Math.PI / 2;
    this.scene.add(this.rightDarknessVeil);

    // Continuous building floor & ceiling spanning all 8 rooms + office
    const floor = new THREE.Mesh(this.getPlaneGeo(20, 18), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -4.6);
    floor.receiveShadow = true;
    this.scene.add(floor);

    const ceiling = new THREE.Mesh(this.getPlaneGeo(20, 18), ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 3.1, -4.6);
    this.scene.add(ceiling);

    // Front wall (z = -2.2) & Back wall (z = +2.4) of Office
    const officeWallGeo = this.getBoxGeo(5.2, 3.1, 0.16);
    const frontWall = new THREE.Mesh(officeWallGeo, wallMat);
    frontWall.position.set(0, 1.55, -2.2);
    frontWall.receiveShadow = true;
    this.scene.add(frontWall);

    const backWall = new THREE.Mesh(officeWallGeo, wallMat);
    backWall.position.set(0, 1.55, 2.4);
    this.scene.add(backWall);

    this.buildSideWallWithDoorAndWindow('left', -2.6, wallMat, darkFrameMat, glassMat, steelMat);
    this.buildSideWallWithDoorAndWindow('right', 2.6, wallMat, darkFrameMat, glassMat, steelMat);

    const ventMat = this.getSharedMat('ventMat', () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.ventColor,
        roughness: 0.44,
        metalness: 0.72,
      }),
    );

    // Office Vent Grille on left-rear wall connecting to CAM_4A
    const ventGrille = new THREE.Mesh(this.getBoxGeo(0.06, 0.54, 0.72), ventMat);
    ventGrille.position.set(-2.5, 0.55, 1.45);
    this.scene.add(ventGrille);

    // Dual Upper Front-Wall Ventilation Ducts with Motorized Seal Shutters & Warning Beacons
    const ventVoidMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.95, metalness: 0.1 }),
    );
    const frameGeo = this.getBoxGeo(0.68, 0.48, 0.08);
    const recessGeo = this.getBoxGeo(0.56, 0.36, 0.09);
    const slatGeo = this.getBoxGeo(0.54, 0.025, 0.03);
    const shutterGeo = this.getBoxGeo(0.56, 0.36, 0.035);
    const beaconGeo = this.getSphereGeo(0.042, 10, 8);
    for (const side of ['left', 'right'] as const) {
      const vx = side === 'left' ? -2.02 : 2.02;
      const ductGroup = new THREE.Group();
      ductGroup.position.set(vx, 2.52, -2.09);

      const frame = new THREE.Mesh(frameGeo, darkFrameMat);
      frame.userData.interactiveKind = (side === 'left' ? 'vent-left' : 'vent-right') as InteractiveTargetKind;
      ductGroup.add(frame);
      this.interactables.push(frame);

      const recess = new THREE.Mesh(recessGeo, ventVoidMat);
      recess.position.z = 0.005;
      ductGroup.add(recess);

      for (const sy of [-0.11, -0.04, 0.03, 0.1]) {
        const slat = new THREE.Mesh(slatGeo, steelMat);
        slat.position.set(0, sy, 0.042);
        slat.rotation.x = 0.25;
        ductGroup.add(slat);
      }

      const shutter = new THREE.Mesh(shutterGeo, steelMat);
      shutter.position.set(0, 0.38, 0.055);
      shutter.userData.interactiveKind = (side === 'left' ? 'vent-left' : 'vent-right') as InteractiveTargetKind;
      ductGroup.add(shutter);
      this.interactables.push(shutter);

      const beaconMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x333942,
          emissive: 0x1a2028,
          emissiveIntensity: 0.6,
          roughness: 0.25,
        }),
      );
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(0, -0.26, 0.055);
      ductGroup.add(beacon);

      if (side === 'left') {
        this.leftVentShutter = shutter;
        this.leftVentBeaconMat = beaconMat;
      } else {
        this.rightVentShutter = shutter;
        this.rightVentBeaconMat = beaconMat;
      }
      this.scene.add(ductGroup);
    }

    // Office Posters
    const poster1 = new THREE.Mesh(
      this.getPlaneGeo(0.88, 1.16),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: this.textures.posterCelebrate, roughness: 0.65 })),
    );
    poster1.position.set(-1.35, 1.72, -2.11);
    this.scene.add(poster1);

    const poster2 = new THREE.Mesh(
      this.getPlaneGeo(0.68, 0.85),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: this.textures.posterRules, roughness: 0.72 })),
    );
    poster2.position.set(1.18, 1.78, -2.11);
    this.scene.add(poster2);

    // Breaker box & vertical conduit clear of poster
    const breakerGroup = new THREE.Group();
    breakerGroup.position.set(2.02, 0.92, -2.08);
    const boxBody = new THREE.Mesh(this.getBoxGeo(0.42, 0.56, 0.12), darkFrameMat);
    breakerGroup.add(boxBody);
    const conduit = new THREE.Mesh(this.getCylGeo(0.028, 0.028, 2.0, 10), darkFrameMat);
    conduit.position.set(0, 1.1, -0.02);
    breakerGroup.add(conduit);
    const statusLed = new THREE.Mesh(
      this.getSphereGeo(0.018, 8, 8),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x38d97c, emissive: 0x38d97c, emissiveIntensity: 1.8 })),
    );
    statusLed.position.set(0.12, 0.18, 0.065);
    breakerGroup.add(statusLed);
    this.scene.add(breakerGroup);

    // Overhead Lamp Fixture
    const lampGroup = new THREE.Group();
    lampGroup.position.set(0, 3.1, -0.9);
    const rod = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8)), darkFrameMat);
    rod.position.y = -0.21;
    lampGroup.add(rod);
    const shade = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.32, 0.22, 16, 1, true)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x20242a, roughness: 0.45, metalness: 0.75, side: THREE.DoubleSide })),
    );
    shade.position.y = -0.45;
    lampGroup.add(shade);
    this.lampBulbMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffdfaa, emissive: 0xffc878, emissiveIntensity: 2.2, roughness: 0.2 }),
    );
    const bulb = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.065, 12, 10)), this.lampBulbMat);
    bulb.position.y = -0.52;
    lampGroup.add(bulb);
    this.scene.add(lampGroup);
  }

  private buildSideWallWithDoorAndWindow(
    side: DoorSide,
    wallX: number,
    wallMat: THREE.Material,
    frameMat: THREE.Material,
    glassMat: THREE.Material,
    steelMat: THREE.Material,
  ): void {
    const sign = side === 'left' ? -1 : 1;
    const innerFaceX = wallX - sign * 0.1;

    const frontPillar = new THREE.Mesh(this.getBoxGeo(0.16, 3.1, 0.28), wallMat);
    frontPillar.position.set(wallX, 1.55, -2.06);
    this.scene.add(frontPillar);

    const underWindow = new THREE.Mesh(this.getBoxGeo(0.16, 0.95, 0.96), wallMat);
    underWindow.position.set(wallX, 0.475, -1.47);
    this.scene.add(underWindow);

    const aboveWindow = new THREE.Mesh(this.getBoxGeo(0.16, 0.85, 0.96), wallMat);
    aboveWindow.position.set(wallX, 2.675, -1.47);
    this.scene.add(aboveWindow);

    const windowGlass = new THREE.Mesh(this.getPlaneGeo(0.9, 1.26), glassMat);
    windowGlass.rotation.y = side === 'left' ? Math.PI / 2 : -Math.PI / 2;
    windowGlass.position.set(wallX, 1.6, -1.47);
    this.scene.add(windowGlass);

    const sill = new THREE.Mesh(this.getBoxGeo(0.24, 0.06, 0.98), frameMat);
    sill.position.set(wallX, 0.95, -1.47);
    this.scene.add(sill);

    const midPillar = new THREE.Mesh(this.getBoxGeo(0.18, 3.1, 0.34), wallMat);
    midPillar.position.set(wallX, 1.55, -0.84);
    this.scene.add(midPillar);

    const doorHeader = new THREE.Mesh(this.getBoxGeo(0.18, 0.72, 1.12), wallMat);
    doorHeader.position.set(wallX, 2.74, -0.13);
    this.scene.add(doorHeader);

    const jambGeo = this.getBoxGeo(0.22, 2.4, 0.08);
    const jambFront = new THREE.Mesh(jambGeo, frameMat);
    jambFront.position.set(wallX, 1.2, -0.68);
    this.scene.add(jambFront);
    const jambBack = new THREE.Mesh(jambGeo, frameMat);
    jambBack.position.set(wallX, 1.2, 0.42);
    this.scene.add(jambBack);

    const rearWall = new THREE.Mesh(this.getBoxGeo(0.16, 3.1, 1.98), wallMat);
    rearWall.position.set(wallX, 1.55, 1.41);
    this.scene.add(rearWall);

    const doorGroup = new THREE.Group();
    doorGroup.position.set(wallX - sign * 0.02, 2.38, -0.13);
    const doorSlab = new THREE.Mesh(this.getBoxGeo(0.09, 2.38, 1.06), steelMat);
    doorSlab.position.y = 1.19;
    doorSlab.castShadow = true;
    doorSlab.receiveShadow = true;
    doorGroup.add(doorSlab);
    const ribGeo = this.getBoxGeo(0.12, 0.06, 1.02);
    for (const ry of [0.65, 1.25, 1.85]) {
      const rib = new THREE.Mesh(ribGeo, frameMat);
      rib.position.y = ry;
      doorGroup.add(rib);
    }
    this.scene.add(doorGroup);
    if (side === 'left') this.leftDoorGroup = doorGroup;
    else this.rightDoorGroup = doorGroup;

    const panelGroup = new THREE.Group();
    panelGroup.position.set(innerFaceX, 1.22, -0.84);
    const panelPlate = new THREE.Mesh(this.getBoxGeo(0.05, 0.42, 0.22), frameMat);
    panelGroup.add(panelPlate);

    const doorBtnMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x992222, emissive: 0x550808, emissiveIntensity: 1.1, roughness: 0.35 }),
    );
    const lightBtnMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc2c6cf, emissive: 0x222630, emissiveIntensity: 0.6, roughness: 0.35 }),
    );

    const btnGeo = this.getBoxGeo(0.055, 0.12, 0.12);
    const doorBtn = new THREE.Mesh(btnGeo, doorBtnMat);
    doorBtn.position.set(-sign * 0.035, 0.09, 0);
    doorBtn.userData.interactiveKind = (side === 'left' ? 'door-left' : 'door-right') as InteractiveTargetKind;
    panelGroup.add(doorBtn);
    this.interactables.push(doorBtn);

    const lightBtn = new THREE.Mesh(btnGeo, lightBtnMat);
    lightBtn.position.set(-sign * 0.035, -0.09, 0);
    lightBtn.userData.interactiveKind = (side === 'left' ? 'light-left' : 'light-right') as InteractiveTargetKind;
    panelGroup.add(lightBtn);
    this.interactables.push(lightBtn);

    if (side === 'left') {
      this.leftDoorBtnMat = doorBtnMat;
      this.leftLightBtnMat = lightBtnMat;
    } else {
      this.rightDoorBtnMat = doorBtnMat;
      this.rightLightBtnMat = lightBtnMat;
    }

    this.scene.add(panelGroup);
  }

  private buildDeskAndProps(): void {
    const deskGroup = new THREE.Group();
    deskGroup.position.set(0, 0, -1.32);

    const deskTopMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.deskColor,
        bumpMap: this.textures.deskBump,
        bumpScale: 0.008,
        roughness: 0.58,
        metalness: 0.08,
      }),
    );
    const deskMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x22262d, roughness: 0.42, metalness: 0.72 }),
    );
    const chromeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb9c0c9, roughness: 0.22, metalness: 0.9 }),
    );

    const deskShadow = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(2.9, 1.4)),
      this.trackMat(
        new THREE.MeshBasicMaterial({ map: this.textures.contactShadow, transparent: true, opacity: 0.55, depthWrite: false }),
      ),
    );
    deskShadow.rotation.x = -Math.PI / 2;
    deskShadow.position.y = 0.012;
    deskGroup.add(deskShadow);

    const top = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.48, 0.075, 0.92)), deskTopMat);
    top.position.y = 0.78;
    top.castShadow = true;
    top.receiveShadow = true;
    deskGroup.add(top);

    const pedGeo = this.trackGeo(new THREE.BoxGeometry(0.46, 0.74, 0.82));
    const leftPed = new THREE.Mesh(pedGeo, deskMetalMat);
    leftPed.position.set(-0.96, 0.37, 0);
    leftPed.castShadow = true;
    leftPed.receiveShadow = true;
    deskGroup.add(leftPed);

    const rightPed = new THREE.Mesh(pedGeo, deskMetalMat);
    rightPed.position.set(0.96, 0.37, 0);
    rightPed.castShadow = true;
    rightPed.receiveShadow = true;
    deskGroup.add(rightPed);

    const handleGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.022, 0.03));
    for (const px of [-0.96, 0.96]) {
      for (const py of [0.24, 0.48, 0.65]) {
        const handle = new THREE.Mesh(handleGeo, chromeMat);
        handle.position.set(px, py, 0.425);
        deskGroup.add(handle);
      }
    }

    const modesty = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.48, 0.52, 0.04)), deskMetalMat);
    modesty.position.set(0, 0.48, -0.34);
    deskGroup.add(modesty);

    // CRT Monitor
    const crtGroup = new THREE.Group();
    crtGroup.position.set(-0.48, 0.818, -0.05);
    crtGroup.rotation.y = 0.24;

    const crtPlasticMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3a3b38, roughness: 0.62, metalness: 0.12 }),
    );
    const crtBase = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.42, 0.04, 0.34)), crtPlasticMat);
    crtBase.position.y = 0.02;
    crtGroup.add(crtBase);

    const crtBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.52, 0.42, 0.36)), crtPlasticMat);
    crtBody.position.set(0, 0.25, 0);
    crtBody.castShadow = true;
    crtGroup.add(crtBody);

    const crtBack = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.36, 0.3, 0.18)), crtPlasticMat);
    crtBack.position.set(0, 0.24, -0.22);
    crtGroup.add(crtBack);

    this.crtScreenMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.monitorScreen,
        emissive: 0x2fd678,
        emissiveMap: this.textures.monitorScreen,
        emissiveIntensity: 1.05,
        roughness: 0.22,
        metalness: 0.1,
      }),
    );
    const screen = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.42, 0.32)), this.crtScreenMat);
    screen.position.set(0, 0.26, 0.183);
    screen.userData.interactiveKind = 'monitor' as InteractiveTargetKind;
    crtGroup.add(screen);
    this.interactables.push(screen);

    const monLed = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.01, 8, 8)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x4be38e, emissive: 0x4be38e, emissiveIntensity: 2 })),
    );
    monLed.position.set(0.19, 0.075, 0.185);
    crtGroup.add(monLed);

    deskGroup.add(crtGroup);

    // Analog Desk Fan
    const fanGroup = new THREE.Group();
    fanGroup.position.set(0.44, 0.818, 0.06);
    fanGroup.rotation.y = -0.25;

    const fanBlackMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.36, metalness: 0.65 }),
    );
    const fanBase = new THREE.Mesh(this.getCylGeo(0.11, 0.14, 0.04, 16), fanBlackMat);
    fanBase.position.y = 0.02;
    fanGroup.add(fanBase);

    const fanNeck = new THREE.Mesh(this.getCylGeo(0.022, 0.028, 0.18, 10), fanBlackMat);
    fanNeck.position.set(0, 0.12, -0.02);
    fanNeck.rotation.x = 0.12;
    fanGroup.add(fanNeck);

    const motor = new THREE.Mesh(this.getCylGeo(0.055, 0.055, 0.14, 14), fanBlackMat);
    motor.rotation.x = Math.PI / 2;
    motor.position.set(0, 0.25, -0.02);
    fanGroup.add(motor);

    const cageRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.19, 0.008, 8, 24)), chromeMat);
    cageRing.position.set(0, 0.25, 0.055);
    fanGroup.add(cageRing);

    const cageRingBack = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.175, 0.006, 8, 24)), chromeMat);
    cageRingBack.position.set(0, 0.25, 0.015);
    fanGroup.add(cageRingBack);

    this.fanBladesGroup = new THREE.Group();
    this.fanBladesGroup.position.set(0, 0.25, 0.042);
    const hub = new THREE.Mesh(this.getCylGeo(0.03, 0.03, 0.03, 12), chromeMat);
    hub.rotation.x = Math.PI / 2;
    this.fanBladesGroup.add(hub);

    const bladeGeo = this.getBoxGeo(0.045, 0.15, 0.006);
    for (let i = 0; i < 4; i += 1) {
      const pivot = new THREE.Group();
      pivot.rotation.z = (i * Math.PI) / 2;
      const blade = new THREE.Mesh(bladeGeo, fanBlackMat);
      blade.position.y = 0.085;
      blade.rotation.y = 0.35;
      pivot.add(blade);
      this.fanBladesGroup.add(pivot);
    }
    fanGroup.add(this.fanBladesGroup);
    deskGroup.add(fanGroup);

    // Soda Cup, Papers, Phone
    const cupGroup = new THREE.Group();
    cupGroup.position.set(0.04, 0.818, 0.18);
    const cupBody = new THREE.Mesh(
      this.getCylGeo(0.052, 0.038, 0.15, 14),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x9b2424, roughness: 0.45 })),
    );
    cupBody.position.y = 0.075;
    cupGroup.add(cupBody);
    const cupLid = new THREE.Mesh(
      this.getCylGeo(0.056, 0.054, 0.015, 14),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0xe6e1d6, roughness: 0.35 })),
    );
    cupLid.position.y = 0.152;
    cupGroup.add(cupLid);
    const straw = new THREE.Mesh(
      this.getCylGeo(0.005, 0.005, 0.09, 8),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0xd94848, roughness: 0.3 })),
    );
    straw.position.set(0.012, 0.185, 0);
    straw.rotation.z = -0.2;
    cupGroup.add(straw);
    deskGroup.add(cupGroup);

    const paperMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xd2cbb8, roughness: 0.88 }));
    const sheetGeo = this.getBoxGeo(0.22, 0.004, 0.28);
    const sheet1 = new THREE.Mesh(sheetGeo, paperMat);
    sheet1.position.set(-0.04, 0.822, -0.06);
    sheet1.rotation.y = 0.14;
    deskGroup.add(sheet1);

    const sheet2 = new THREE.Mesh(sheetGeo, paperMat);
    sheet2.position.set(0.02, 0.827, -0.04);
    sheet2.rotation.y = -0.22;
    deskGroup.add(sheet2);

    const phoneGroup = new THREE.Group();
    phoneGroup.position.set(0.84, 0.818, -0.04);
    phoneGroup.rotation.y = -0.35;
    const phoneBase = new THREE.Mesh(
      this.getBoxGeo(0.24, 0.06, 0.2),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.55 })),
    );
    phoneBase.position.y = 0.03;
    phoneGroup.add(phoneBase);
    const handset = new THREE.Mesh(
      this.getBoxGeo(0.06, 0.04, 0.21),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.45 })),
    );
    handset.position.set(-0.07, 0.075, 0);
    phoneGroup.add(handset);
    deskGroup.add(phoneGroup);

    this.scene.add(deskGroup);
  }

  private buildChair(): void {
    const chairGroup = new THREE.Group();
    chairGroup.position.set(0, 0, 0.92);

    const leatherMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1d1a19, roughness: 0.68, metalness: 0.08 }),
    );
    const frameMat = this.getSharedMat(
      'darkFrameMat',
      () => new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.48, metalness: 0.72 }),
    );

    const stem = new THREE.Mesh(this.getCylGeo(0.035, 0.045, 0.45, 10), frameMat);
    stem.position.y = 0.25;
    chairGroup.add(stem);

    const legGeo = this.getBoxGeo(0.04, 0.03, 0.34);
    for (let i = 0; i < 5; i += 1) {
      const leg = new THREE.Mesh(legGeo, frameMat);
      const angle = (i * Math.PI * 2) / 5;
      leg.position.set(Math.sin(angle) * 0.16, 0.04, Math.cos(angle) * 0.16);
      leg.rotation.y = angle;
      chairGroup.add(leg);
    }

    const seat = new THREE.Mesh(this.getBoxGeo(0.56, 0.09, 0.54), leatherMat);
    seat.position.y = 0.48;
    chairGroup.add(seat);

    const backrest = new THREE.Mesh(this.getBoxGeo(0.52, 0.68, 0.09), leatherMat);
    backrest.position.set(0, 0.85, 0.25);
    backrest.rotation.x = 0.08;
    chairGroup.add(backrest);

    const armGeo = this.getBoxGeo(0.065, 0.04, 0.38);
    const leftArm = new THREE.Mesh(armGeo, leatherMat);
    leftArm.position.set(-0.31, 0.69, 0.02);
    chairGroup.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, leatherMat);
    rightArm.position.set(0.31, 0.69, 0.02);
    chairGroup.add(rightArm);

    this.scene.add(chairGroup);
  }

  private buildDustParticles(enabled: boolean): void {
    // Subtle suspended dust particles in the office air (zero runtime allocation)
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 4.8;
      positions[i * 3 + 1] = 0.35 + Math.random() * 2.4;
      positions[i * 3 + 2] = -2.0 + Math.random() * 3.8;
    }
    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = this.trackMat(
      new THREE.PointsMaterial({
        color: 0xe6dcc8,
        size: 0.024,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    const pts = new THREE.Points(geo, mat);
    pts.visible = enabled;
    this.dustPoints = pts;
    this.scene.add(pts);
  }

  private addArchwayWall(
    x: number,
    zCenter: number,
    length: number,
    axis: 'x' | 'z',
    doorCenter: number,
    doorWidth: number,
    wallMat: THREE.Material,
  ): void {
    // Builds a wall along 'z' (at fixed x) or along 'x' (at fixed z) with an open doorway
    const halfLen = length / 2;
    const start = zCenter - halfLen;
    const end = zCenter + halfLen;
    const doorStart = doorCenter - doorWidth / 2;
    const doorEnd = doorCenter + doorWidth / 2;
    const thickness = 0.16;

    const addSeg = (segStart: number, segEnd: number, y: number, h: number) => {
      const segLen = segEnd - segStart;
      if (segLen <= 0.05) return;
      const mid = (segStart + segEnd) / 2;
      if (axis === 'z') {
        const m = new THREE.Mesh(this.getBoxGeo(thickness, h, segLen), wallMat);
        m.position.set(x, y, mid);
        this.scene.add(m);
      } else {
        const m = new THREE.Mesh(this.getBoxGeo(segLen, h, thickness), wallMat);
        m.position.set(mid, y, x);
        this.scene.add(m);
      }
    };

    addSeg(start, doorStart, 1.55, 3.1);
    addSeg(doorEnd, end, 1.55, 3.1);
    addSeg(doorStart, doorEnd, 2.75, 0.7);
  }

  private buildAllEightRooms(): void {
    const wallMat = this.getSharedMat('wallMat', () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.wallColor,
        bumpMap: this.textures.wallBump,
        bumpScale: 0.018,
        roughness: 0.84,
        metalness: 0.04,
      }),
    );
    const darkMetalMat = this.getSharedMat(
      'darkMetalMat',
      () => new THREE.MeshStandardMaterial({ color: 0x2b313a, roughness: 0.42, metalness: 0.76 }),
    );
    const steelBrushedMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9aa3ad,
        roughnessMap: this.textures.metalRoughness,
        roughness: 0.28,
        metalness: 0.86,
      }),
    );
    const crateMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4c3928, roughness: 0.82, metalness: 0.05 }),
    );
    const woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3f2b1f, roughness: 0.72, metalness: 0.08 }),
    );

    // ---- STRUCTURAL DIVIDING WALLS WITH REAL CONNECTED DOORWAYS ----
    // 1. Pasillo Izquierdo (x=-4.8..-2.6, z=-5.4..2.4) & Comedor (x=-2.6..2.6, z=-8.2..-2.2)
    // Dividing wall x=-2.6 from z=-8.2 to -2.2 (doorway to West Hall/Storage)
    this.addArchwayWall(-2.6, -5.2, 6.0, 'z', -4.3, 1.4, wallMat);
    // Dividing wall x=+2.6 from z=-8.2 to -2.2 (doorway to East Hall/Kitchen)
    this.addArchwayWall(2.6, -5.2, 6.0, 'z', -4.3, 1.4, wallMat);

    // North ends of Pasillo Izquierdo & Pasillo Derecho + corner seals
    this.addArchwayWall(-3.7, -5.4, 2.2, 'x', -3.7, 1.2, wallMat);
    this.addArchwayWall(3.7, -5.4, 2.2, 'x', 3.7, 1.2, wallMat);
    const northCornerWest = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.4, 3.1, 0.18)), wallMat);
    northCornerWest.position.set(-3.7, 1.55, -8.2);
    this.scene.add(northCornerWest);
    const northCornerEast = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.4, 3.1, 0.18)), wallMat);
    northCornerEast.position.set(3.7, 1.55, -8.2);
    this.scene.add(northCornerEast);

    // Outer West Wall at x=-4.8 (z=-7.6..2.4): doorways to Almacen (z=-5.4) and Ventilacion (z=-0.8)
    const westWallN = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 3.1, 2.0)), wallMat);
    westWallN.position.set(-4.8, 1.55, -7.1);
    this.scene.add(westWallN);
    const westWallMid = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 3.1, 3.1)), wallMat);
    westWallMid.position.set(-4.8, 1.55, -3.15);
    this.scene.add(westWallMid);
    const westWallS = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 3.1, 2.6)), wallMat);
    westWallS.position.set(-4.8, 1.55, 1.2);
    this.scene.add(westWallS);
    // Door headers on x=-4.8
    const westHdr1 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 0.7, 1.4)), wallMat);
    westHdr1.position.set(-4.8, 2.75, -5.4);
    this.scene.add(westHdr1);
    const westHdr2 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 1.2, 1.5)), wallMat);
    westHdr2.position.set(-4.8, 2.5, -0.85);
    this.scene.add(westHdr2);

    // Outer East Wall at x=+4.8 (z=-7.8..2.4): doorways to Cocina (z=-5.5) and Baño (z=-1.0)
    const eastWallN = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 3.1, 1.8)), wallMat);
    eastWallN.position.set(4.8, 1.55, -7.2);
    this.scene.add(eastWallN);
    const eastWallMid = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 3.1, 2.9)), wallMat);
    eastWallMid.position.set(4.8, 1.55, -3.25);
    this.scene.add(eastWallMid);
    const eastWallS = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 3.1, 2.7)), wallMat);
    eastWallS.position.set(4.8, 1.55, 1.15);
    this.scene.add(eastWallS);
    const eastHdr1 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 0.7, 1.6)), wallMat);
    eastHdr1.position.set(4.8, 2.75, -5.5);
    this.scene.add(eastHdr1);
    const eastHdr2 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 0.7, 1.6)), wallMat);
    eastHdr2.position.set(4.8, 2.75, -1.0);
    this.scene.add(eastHdr2);

    // South enclosure for corridors & Office rear
    const southOuter = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(10.0, 3.1, 0.18)), wallMat);
    southOuter.position.set(0, 1.55, 2.45);
    this.scene.add(southOuter);

    const exitMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x7a1818, emissive: 0xba2424, emissiveIntensity: 1.8 }),
    );
    for (const ex of [-3.7, 3.7]) {
      const signMesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.38, 0.14, 0.06)), exitMat);
      signMesh.position.set(ex, 2.55, 2.33);
      this.scene.add(signMesh);
    }

    // ---- 1. CAM_1A: ESCENARIO (x: -2.6..2.6, z: -11.8..-8.2) ----
    const stageBack = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.4, 3.1, 0.18)), wallMat);
    stageBack.position.set(0, 1.55, -11.8);
    this.scene.add(stageBack);
    const stageLeft = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 3.1, 3.8)), wallMat);
    stageLeft.position.set(-2.6, 1.55, -10.0);
    this.scene.add(stageLeft);
    const stageRight = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 3.1, 3.8)), wallMat);
    stageRight.position.set(2.6, 1.55, -10.0);
    this.scene.add(stageRight);

    // Raised stage deck
    const stagePlatform = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.9, 0.42, 3.2)), woodMat);
    stagePlatform.position.set(0, 0.21, -10.2);
    this.scene.add(stagePlatform);

    // Red Velvet Stage Curtains
    const curtainMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.curtainColor,
        bumpMap: this.textures.curtainBump,
        bumpScale: 0.03,
        roughness: 0.88,
      }),
    );
    const curtainBack = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.8, 2.6, 0.12)), curtainMat);
    curtainBack.position.set(0, 1.72, -11.6);
    this.scene.add(curtainBack);
    const curtainLeft = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.55, 2.6, 0.32)), curtainMat);
    curtainLeft.position.set(-2.22, 1.72, -8.85);
    this.scene.add(curtainLeft);
    const curtainRight = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.55, 2.6, 0.32)), curtainMat);
    curtainRight.position.set(2.22, 1.72, -8.85);
    this.scene.add(curtainRight);

    // Stage Stars & Mic Stands + Speakers (sin animatronicos)
    const starMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf7e17e, emissive: 0xc99f36, emissiveIntensity: 0.9 }),
    );
    const starGeo = this.trackGeo(new THREE.OctahedronGeometry(0.11, 0));
    for (const [sx, sy] of [[-1.1, 2.45], [0, 2.62], [1.15, 2.38], [-0.55, 2.15], [0.65, 2.18]]) {
      const star = new THREE.Mesh(starGeo, starMat);
      star.position.set(sx, sy, -11.48);
      this.scene.add(star);
    }
    const standBaseGeo = this.getCylGeo(0.14, 0.16, 0.03, 12);
    const standPoleGeo = this.getCylGeo(0.015, 0.015, 1.15, 8);
    const micHeadGeo = this.getSphereGeo(0.04, 8, 8);
    for (const mx of [-0.95, 0, 0.95]) {
      const standBase = new THREE.Mesh(standBaseGeo, darkMetalMat);
      standBase.position.set(mx, 0.435, -9.85);
      this.scene.add(standBase);
      const pole = new THREE.Mesh(standPoleGeo, darkMetalMat);
      pole.position.set(mx, 1.02, -9.85);
      this.scene.add(pole);
      const micHead = new THREE.Mesh(micHeadGeo, steelBrushedMat);
      micHead.position.set(mx, 1.62, -9.85);
      this.scene.add(micHead);
    }
    const spkGeo = this.getBoxGeo(0.42, 0.34, 0.36);
    for (const spX of [-1.7, 1.7]) {
      const spk = new THREE.Mesh(spkGeo, darkMetalMat);
      spk.position.set(spX, 0.59, -9.15);
      spk.rotation.y = spX < 0 ? 0.3 : -0.3;
      this.scene.add(spk);
    }

    // ---- 2. CAM_1B: COMEDOR (x: -2.6..2.6, z: -8.2..-2.2) ----
    const tableMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xbcb5a2, roughness: 0.6 }));
    const clothMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x7d1f24, roughness: 0.78 }));
    const chairSeatMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x222730, roughness: 0.65 }));
    const blueHatMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x2f6eb5, roughness: 0.5 }));
    const goldHatMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xd4a437, roughness: 0.5 }));

    const tTopGeo = this.getBoxGeo(2.6, 0.06, 0.95);
    const clothGeo = this.getBoxGeo(2.45, 0.02, 0.85);
    const tLegGeo = this.getCylGeo(0.025, 0.025, 0.72, 8);
    const cSeatGeo = this.getBoxGeo(0.36, 0.05, 0.36);
    const cBackGeo = this.getBoxGeo(0.36, 0.42, 0.05);
    const hatGeo = this.trackGeo(new THREE.ConeGeometry(0.065, 0.16, 10));

    for (const tz of [-6.8, -4.7]) {
      const tableGroup = new THREE.Group();
      tableGroup.position.set(0, 0, tz);
      const tTop = new THREE.Mesh(tTopGeo, tableMat);
      tTop.position.y = 0.74;
      tableGroup.add(tTop);
      const cloth = new THREE.Mesh(clothGeo, clothMat);
      cloth.position.y = 0.775;
      tableGroup.add(cloth);
      for (const lx of [-1.1, 1.1]) {
        for (const lz of [-0.36, 0.36]) {
          const leg = new THREE.Mesh(tLegGeo, darkMetalMat);
          leg.position.set(lx, 0.36, lz);
          tableGroup.add(leg);
        }
      }
      // Chairs & party hats along table (reusing shared hat materials & geometries)
      for (const cx of [-0.95, -0.32, 0.32, 0.95]) {
        for (const sideZ of [-0.62, 0.62]) {
          const seat = new THREE.Mesh(cSeatGeo, chairSeatMat);
          seat.position.set(cx, 0.44, sideZ);
          tableGroup.add(seat);
          const back = new THREE.Mesh(cBackGeo, chairSeatMat);
          back.position.set(cx, 0.66, sideZ + (sideZ < 0 ? -0.16 : 0.16));
          tableGroup.add(back);
        }
        const hat = new THREE.Mesh(hatGeo, cx < 0 ? blueHatMat : goldHatMat);
        hat.position.set(cx, 0.86, 0.08);
        tableGroup.add(hat);
      }
      this.scene.add(tableGroup);
    }

    // ---- 3. CAM_2A: COCINA (x: 4.8..8.6, z: -7.8..-3.6) ----
    const kitchenBack = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.9, 3.1, 0.18)), wallMat);
    kitchenBack.position.set(6.7, 1.55, -7.8);
    this.scene.add(kitchenBack);
    const kitchenEast = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 3.1, 4.3)), wallMat);
    kitchenEast.position.set(8.6, 1.55, -5.7);
    this.scene.add(kitchenEast);
    this.addArchwayWall(6.7, -3.6, 3.8, 'x', 6.7, 1.2, wallMat); // doorway to Bathroom/East side

    // Stainless steel counters & stove & fridge
    const counter = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.6, 0.88, 0.72)), steelBrushedMat);
    counter.position.set(6.8, 0.44, -7.3);
    this.scene.add(counter);

    const prepIsland = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.5, 0.85, 0.82)), steelBrushedMat);
    prepIsland.position.set(6.6, 0.425, -5.5);
    this.scene.add(prepIsland);

    const pot = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.16, 0.15, 0.22, 14)), steelBrushedMat);
    pot.position.set(6.35, 0.96, -5.5);
    this.scene.add(pot);

    const fridge = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.85, 2.2, 0.85)), steelBrushedMat);
    fridge.position.set(8.05, 1.1, -6.7);
    this.scene.add(fridge);

    const hood = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.4, 0.45, 0.75)), darkMetalMat);
    hood.position.set(6.6, 2.25, -7.3);
    this.scene.add(hood);

    // ---- 4 & 5. PASILLOS IZQUIERDO & DERECHO (CAM_2B & CAM_3A) ----
    const pipeGeo = this.trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 7.6, 10));
    const leftPipe = new THREE.Mesh(pipeGeo, darkMetalMat);
    leftPipe.rotation.x = Math.PI / 2;
    leftPipe.position.set(-3.7, 2.85, -1.5);
    this.scene.add(leftPipe);

    const rightPipe = new THREE.Mesh(pipeGeo, darkMetalMat);
    rightPipe.rotation.x = Math.PI / 2;
    rightPipe.position.set(3.7, 2.85, -1.5);
    this.scene.add(rightPipe);

    const crateGeo = this.trackGeo(new THREE.BoxGeometry(0.65, 0.65, 0.65));
    const barrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 0.85, 14));
    const leftCrate = new THREE.Mesh(crateGeo, crateMat);
    leftCrate.position.set(-4.2, 0.325, -1.6);
    this.scene.add(leftCrate);
    const leftBarrel = new THREE.Mesh(barrelGeo, darkMetalMat);
    leftBarrel.position.set(-4.15, 0.425, -2.7);
    this.scene.add(leftBarrel);

    const rightCrate = new THREE.Mesh(crateGeo, crateMat);
    rightCrate.position.set(4.2, 0.325, -1.55);
    this.scene.add(rightCrate);
    const rightBarrel = new THREE.Mesh(barrelGeo, darkMetalMat);
    rightBarrel.position.set(4.15, 0.425, -2.6);
    this.scene.add(rightBarrel);

    // ---- 6. CAM_3B: ALMACEN (x: -8.4..-4.8, z: -7.6..-3.2) ----
    const storeNorth = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.8, 3.1, 0.18)), wallMat);
    storeNorth.position.set(-6.6, 1.55, -7.6);
    this.scene.add(storeNorth);
    const storeWest = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 3.1, 4.6)), wallMat);
    storeWest.position.set(-8.4, 1.55, -5.4);
    this.scene.add(storeWest);
    this.addArchwayWall(-6.6, -3.2, 3.6, 'x', -6.6, 1.2, wallMat); // Connects to Ventilation (CAM_4A)

    // Shelving racks & spare-parts boxes (sin animatronicos)
    const shelfGroup = new THREE.Group();
    shelfGroup.position.set(-7.6, 0, -5.6);
    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 2.2, 0.06));
    for (const sx of [-0.45, 0.45]) {
      for (const sz of [-1.2, 1.2]) {
        const post = new THREE.Mesh(postGeo, darkMetalMat);
        post.position.set(sx, 1.1, sz);
        shelfGroup.add(post);
      }
    }
    const plankGeo = this.trackGeo(new THREE.BoxGeometry(0.95, 0.04, 2.5));
    for (const sy of [0.35, 1.05, 1.75]) {
      const plank = new THREE.Mesh(plankGeo, darkMetalMat);
      plank.position.y = sy;
      shelfGroup.add(plank);
    }
    for (const [bx, by, bz] of [[0, 0.57, -0.6], [0, 1.27, 0.55], [0, 1.97, -0.4]]) {
      const box = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.55, 0.42, 0.55)), crateMat);
      box.position.set(bx, by, bz);
      shelfGroup.add(box);
    }
    this.scene.add(shelfGroup);

    const workbench = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.6, 0.82, 0.72)), woodMat);
    workbench.position.set(-6.4, 0.41, -7.05);
    this.scene.add(workbench);

    // ---- 7. CAM_4A: VENTILACION (x: -8.4..-4.8, z: -3.2..1.4) ----
    const ventMat = this.getSharedMat('ventMat', () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.ventColor,
        roughness: 0.44,
        metalness: 0.72,
      }),
    );
    const ventWest = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 2.4, 4.8)), ventMat);
    ventWest.position.set(-8.4, 1.2, -0.9);
    this.scene.add(ventWest);
    const ventSouth = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.8, 2.4, 0.18)), ventMat);
    ventSouth.position.set(-6.6, 1.2, 1.4);
    this.scene.add(ventSouth);
    const ventTopBaffle = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.6, 0.16, 4.6)), ventMat);
    ventTopBaffle.position.set(-6.6, 2.35, -0.9);
    this.scene.add(ventTopBaffle);

    // Giant spinning ventilation duct turbine
    this.ventTurbineGroup = new THREE.Group();
    this.ventTurbineGroup.position.set(-6.6, 1.2, 1.2);
    const ventRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.75, 0.06, 10, 24)), darkMetalMat);
    this.ventTurbineGroup.add(ventRing);
    const ventBladeGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 1.38, 0.03));
    for (let i = 0; i < 3; i += 1) {
      const b = new THREE.Mesh(ventBladeGeo, steelBrushedMat);
      b.rotation.z = (i * Math.PI) / 3;
      this.ventTurbineGroup.add(b);
    }
    this.scene.add(this.ventTurbineGroup);

    // ---- 8. CAM_4B: BAÑO (x: 4.8..8.6, z: -3.6..1.4) ----
    const bathWallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.bathTileColor,
        bumpMap: this.textures.bathTileBump,
        bumpScale: 0.02,
        roughness: 0.35,
        metalness: 0.05,
      }),
    );
    const bathEast = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 3.1, 5.0)), bathWallMat);
    bathEast.position.set(8.6, 1.55, -1.1);
    this.scene.add(bathEast);
    const bathSouth = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.8, 3.1, 0.18)), bathWallMat);
    bathSouth.position.set(6.7, 1.55, 1.4);
    this.scene.add(bathSouth);

    // Bathroom stalls
    const stallMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x3b494e, roughness: 0.55, metalness: 0.25 }));
    for (const sz of [-2.4, -0.9, 0.6]) {
      const divider = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.35, 1.9, 0.06)), stallMat);
      divider.position.set(7.85, 1.05, sz);
      this.scene.add(divider);
    }
    for (const dz of [-1.65, -0.15]) {
      const stallDoor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 1.8, 0.95)), stallMat);
      stallDoor.position.set(7.2, 1.02, dz);
      stallDoor.rotation.y = dz < -1 ? 0.35 : -0.15;
      this.scene.add(stallDoor);
    }

    // Sinks & Mirror along west/north bathroom counter
    const sinkCounter = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.4, 0.85, 0.55)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0xd0d4d6, roughness: 0.28 })),
    );
    sinkCounter.position.set(6.1, 0.425, -3.15);
    this.scene.add(sinkCounter);
    const mirror = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.25, 0.85, 0.04)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x7d8f94, roughness: 0.12, metalness: 0.88 })),
    );
    mirror.position.set(6.1, 1.55, -3.48);
    this.scene.add(mirror);
  }

  raycastInteractable(
    clientX: number,
    clientY: number,
    camera: THREE.Camera,
  ): InteractiveTargetKind | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, camera);
    const hits = this.raycaster.intersectObjects(this.interactables, false);
    if (hits.length === 0) return null;
    const kind = hits[0].object.userData.interactiveKind as InteractiveTargetKind | undefined;
    return kind ?? null;
  }

  updateVisualState(options: {
    dt: number;
    elapsed: number;
    systems: OfficeSystemsState;
    lampMultiplier: number;
    animatronics?: AnimatronicVisualState[];
    ventWarningSide?: DoorSide | null;
  }): void {
    const {
      dt,
      elapsed,
      systems,
      lampMultiplier,
      animatronics = [],
      ventWarningSide = null,
    } = options;

    for (const item of animatronics) {
      const rig = this.animatronicRigs.get(item.variant);
      if (!rig) continue;

      const inDarkness =
        !systems.monitorOpen &&
        item.mode !== 'attacking' &&
        ((item.position[0] < -2.35 && !systems.leftLightOn) ||
          (item.position[0] > 2.35 && !systems.rightLightOn));

      rig.updateVisual({
        dt,
        elapsed,
        position: item.position,
        yaw: item.yaw,
        mode: item.mode,
        aggressiveness: item.aggressiveness,
        inDarkness,
        isLured: item.isLured,
      });
    }

    const targetLeft = systems.leftDoorClosed ? 1 : 0;
    const targetRight = systems.rightDoorClosed ? 1 : 0;
    this.leftDoorClosedAmt = dampValue(this.leftDoorClosedAmt, targetLeft, 18, dt);
    this.rightDoorClosedAmt = dampValue(this.rightDoorClosedAmt, targetRight, 18, dt);
    this.leftDoorGroup.position.y = (1 - this.leftDoorClosedAmt) * 2.38;
    this.rightDoorGroup.position.y = (1 - this.rightDoorClosedAmt) * 2.38;

    // Animated pneumatic steel duct shutters & warning beacons
    this.leftVentSealedAmt = dampValue(this.leftVentSealedAmt, systems.sealedVent === 'left' ? 1 : 0, 20, dt);
    this.rightVentSealedAmt = dampValue(this.rightVentSealedAmt, systems.sealedVent === 'right' ? 1 : 0, 20, dt);
    this.leftVentShutter.position.y = (1 - this.leftVentSealedAmt) * 0.38;
    this.rightVentShutter.position.y = (1 - this.rightVentSealedAmt) * 0.38;

    const alertBlink = Math.sin(elapsed * 16) > 0 ? 1 : 0.2;
    if (ventWarningSide === 'left') {
      this.leftVentBeaconMat.emissive.setHex(systems.sealedVent === 'left' ? 0xf59e0b : 0xff2222);
      this.leftVentBeaconMat.emissiveIntensity = 3.2 * alertBlink;
    } else if (systems.sealedVent === 'left') {
      this.leftVentBeaconMat.emissive.setHex(0x22c55e);
      this.leftVentBeaconMat.emissiveIntensity = 1.8;
    } else {
      this.leftVentBeaconMat.emissive.setHex(0x1e242d);
      this.leftVentBeaconMat.emissiveIntensity = 0.4;
    }

    if (ventWarningSide === 'right') {
      this.rightVentBeaconMat.emissive.setHex(systems.sealedVent === 'right' ? 0xf59e0b : 0xff2222);
      this.rightVentBeaconMat.emissiveIntensity = 3.2 * alertBlink;
    } else if (systems.sealedVent === 'right') {
      this.rightVentBeaconMat.emissive.setHex(0x22c55e);
      this.rightVentBeaconMat.emissiveIntensity = 1.8;
    } else {
      this.rightVentBeaconMat.emissive.setHex(0x1e242d);
      this.rightVentBeaconMat.emissiveIntensity = 0.4;
    }

    if (systems.fanRunning) {
      this.fanBladesGroup.rotation.z -= dt * 22;
    }
    this.ventTurbineGroup.rotation.z += dt * 4.5;

    this.overheadLight.intensity = 2.35 * lampMultiplier;
    this.officeKeySpot.intensity = 1.55 * (0.65 + 0.35 * lampMultiplier);
    this.lampBulbMat.emissiveIntensity = 2.2 * lampMultiplier;

    const attacker = animatronics.find((a) => a.mode === 'attacking');
    if (attacker) {
      const scareHex =
        attacker.variant === 'umbra'
          ? 0xd8a8ff
          : attacker.variant === 'skitter'
            ? 0xa8ff99
            : attacker.variant === 'lumen'
              ? 0xfff0aa
              : attacker.variant === 'vesper'
                ? 0x99f2ff
                : 0xffbba0;
      this.jumpscareLight.color.setHex(scareHex);
      this.jumpscareLight.intensity = 3.2 + Math.sin(elapsed * 55) * 1.1;
    } else {
      this.jumpscareLight.intensity = 0;
    }

    // Oscuridad total fuera de las puertas mientras estamos en la oficina (solo se ve al prender la luz)
    const inOfficeView = !systems.monitorOpen;
    this.hemiLight.intensity = inOfficeView ? 0.0 : 0.34;
    this.scene.environmentIntensity = inOfficeView ? 0.015 : 0.75;

    this.leftDarknessVeil.visible = inOfficeView && !systems.leftLightOn;
    this.rightDarknessVeil.visible = inOfficeView && !systems.rightLightOn;

    if (inOfficeView) {
      this.cctvRoomLight.intensity = 0;
    } else {
      const cam = systems.activeCamera;
      if (cam === 'CAM_1A') {
        this.cctvRoomLight.color.setHex(0xd47cff);
        this.cctvRoomLight.position.set(0, 2.75, -9.8);
        this.cctvRoomLight.distance = 11.0;
        this.cctvRoomLight.intensity = 2.9 + Math.sin(elapsed * 2.2) * 0.35;
      } else if (cam === 'CAM_1B') {
        this.cctvRoomLight.color.setHex(0xffb56b);
        this.cctvRoomLight.position.set(0, 2.75, -5.2);
        this.cctvRoomLight.distance = 10.0;
        this.cctvRoomLight.intensity = 1.65;
      } else if (cam === 'CAM_2A') {
        this.cctvRoomLight.color.setHex(0xd6f0ff);
        this.cctvRoomLight.position.set(6.7, 2.75, -5.7);
        this.cctvRoomLight.distance = 8.5;
        this.cctvRoomLight.intensity = 1.65 + Math.sin(elapsed * 29) * 0.14;
      } else if (cam === 'CAM_2B') {
        this.cctvRoomLight.color.setHex(0x9bb2cc);
        this.cctvRoomLight.position.set(-3.7, 2.65, -2.5);
        this.cctvRoomLight.distance = 9.0;
        this.cctvRoomLight.intensity = 1.55;
      } else if (cam === 'CAM_3A') {
        this.cctvRoomLight.color.setHex(0x9bb2cc);
        this.cctvRoomLight.position.set(3.7, 2.65, -2.5);
        this.cctvRoomLight.distance = 9.0;
        this.cctvRoomLight.intensity = 1.55;
      } else if (cam === 'CAM_3B') {
        this.cctvRoomLight.color.setHex(0xffaa52);
        this.cctvRoomLight.position.set(-6.6, 2.35, -5.4);
        this.cctvRoomLight.distance = 8.5;
        this.cctvRoomLight.intensity = 1.55;
      } else if (cam === 'CAM_4A') {
        this.cctvRoomLight.color.setHex(0x4f99d9);
        this.cctvRoomLight.position.set(-6.6, 1.65, -0.6);
        this.cctvRoomLight.distance = 8.0;
        this.cctvRoomLight.intensity = 1.5;
      } else {
        this.cctvRoomLight.color.setHex(0xc2e6dd);
        this.cctvRoomLight.position.set(6.7, 2.75, -1.1);
        this.cctvRoomLight.distance = 8.5;
        this.cctvRoomLight.intensity = 1.55 + (Math.sin(elapsed * 43) > 0.92 ? -0.65 : 0);
      }
    }

    const buzz = 0.92 + Math.sin(elapsed * 54) * 0.08;
    this.leftHallLight.intensity = systems.leftLightOn ? 18.0 * buzz : 0;
    this.rightHallLight.intensity = systems.rightLightOn ? 18.0 * buzz : 0;

    this.leftDoorBtnMat.emissive.setHex(
      systems.overheatLockout ? 0xc27814 : systems.leftDoorClosed ? 0x20bb44 : 0x7a1212,
    );
    this.rightDoorBtnMat.emissive.setHex(
      systems.overheatLockout ? 0xc27814 : systems.rightDoorClosed ? 0x20bb44 : 0x7a1212,
    );
    this.leftLightBtnMat.emissive.setHex(systems.leftLightOn ? 0xd9e8ff : 0x1a1e26);
    this.rightLightBtnMat.emissive.setHex(systems.rightLightOn ? 0xd9e8ff : 0x1a1e26);

    this.glitchBurst = Math.max(0, this.glitchBurst - dt * 4.2);

    if (this.postPass) {
      this.postPass.uniforms.uTime.value = elapsed;
      this.postPass.uniforms.uCrtMode.value = systems.monitorOpen ? 1.0 : 0.0;
      this.postPass.uniforms.uGlitchBurst.value = this.glitchBurst;
    }
  }

  render(camera: THREE.Camera): void {
    if (this.composer && this.postEnabled && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, camera);
    }
  }

  dispose(): void {
    this.interactables.length = 0;
    for (const rig of this.animatronicRigs.values()) {
      rig.dispose();
    }
    this.animatronicRigs.clear();
    this.sharedRigAssets.dispose();
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const geo of this.geoCache.values()) {
      geo.dispose();
    }
    this.geoCache.clear();
    for (const mat of this.materials) {
      mat.dispose();
    }
    for (const mat of this.matCache.values()) {
      mat.dispose();
    }
    this.matCache.clear();
    this.textures.dispose();
    this.envRT.dispose();
    this.bloomPass?.dispose();
    this.postPass?.dispose();
    this.composer?.dispose();
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
