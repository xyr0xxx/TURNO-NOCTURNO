import * as THREE from 'three';
import { dampValue } from './gameState';
import type { ProceduralTextureSet } from './textures';
import type { AnimatronicMode, AnimatronicVariant } from './types';

interface VariantPalette {
  endoColor: number;
  shellColor: number;
  accentColor: number;
  maskColor: number;
  eyeColor: number;
  eyeEmissive: number;
  coreColor: number;
  coreEmissive: number;
  scale: [number, number, number];
}

const VARIANT_PALETTES: Record<AnimatronicVariant, VariantPalette> = {
  corvus: {
    endoColor: 0x3b424c,
    shellColor: 0x212933,
    accentColor: 0x8f6b32,
    maskColor: 0xc8c0ae,
    eyeColor: 0xffb347,
    eyeEmissive: 0xff8c1a,
    coreColor: 0x994b1e,
    coreEmissive: 0xc95214,
    scale: [1.0, 1.0, 1.0],
  },
  vesper: {
    endoColor: 0x52616e,
    shellColor: 0x192c34,
    accentColor: 0x4b8796,
    maskColor: 0xaabec4,
    eyeColor: 0x6ef3ff,
    eyeEmissive: 0x1ed6ff,
    coreColor: 0x197b94,
    coreEmissive: 0x14b4d9,
    scale: [0.86, 0.82, 0.86],
  },
  umbra: {
    endoColor: 0x24212b,
    shellColor: 0x141219,
    accentColor: 0x5d4578,
    maskColor: 0xd8d3cb,
    eyeColor: 0xd89eff,
    eyeEmissive: 0xb048ff,
    coreColor: 0x622496,
    coreEmissive: 0x8c30e6,
    scale: [0.94, 1.08, 0.9],
  },
  skitter: {
    endoColor: 0x443a33,
    shellColor: 0x5a3420,
    accentColor: 0x9c6d38,
    maskColor: 0x3b4039,
    eyeColor: 0x8cff7a,
    eyeEmissive: 0x4ae632,
    coreColor: 0x2f692a,
    coreEmissive: 0x3ec736,
    scale: [0.88, 0.78, 0.94],
  },
  lumen: {
    endoColor: 0x4a4236,
    shellColor: 0x6b1e24,
    accentColor: 0xc99634,
    maskColor: 0xe2d2aa,
    eyeColor: 0xfff0a6,
    eyeEmissive: 0xffcf40,
    coreColor: 0xd49c24,
    coreEmissive: 0xffbe2e,
    scale: [0.98, 0.98, 0.98],
  },
};

/**
 * Modelos 3D articulados originales (Corvus-07, Vesper-04, Umbra-11, Skitter-09 y Lumen-02).
 * Pivote en el centro de los pies (y = 0) para apoyar siempre al ras del suelo o tarima.
 * Cada variante posee piezas distintivas y animaciones procedurales propias.
 */
export class AnimatronicRig {
  readonly root: THREE.Group;
  readonly variant: AnimatronicVariant;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly pelvisPivot: THREE.Group;
  private readonly torsoPivot: THREE.Group;
  private readonly headPivot: THREE.Group;
  private readonly jawPivot: THREE.Group;

  private readonly leftShoulderPivot: THREE.Group;
  private readonly leftElbowPivot: THREE.Group;
  private readonly rightShoulderPivot: THREE.Group;
  private readonly rightElbowPivot: THREE.Group;

  private readonly leftHipPivot: THREE.Group;
  private readonly leftKneePivot: THREE.Group;
  private readonly rightHipPivot: THREE.Group;
  private readonly rightKneePivot: THREE.Group;

  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly chestCoreMat: THREE.MeshStandardMaterial;
  private readonly palette: VariantPalette;

  private walkCyclePhase = 0;
  private walkBlend = 0;
  private currentYaw = 0;

  constructor(
    textures: ProceduralTextureSet,
    variant: AnimatronicVariant = 'corvus',
  ) {
    this.variant = variant;
    this.palette = VARIANT_PALETTES[variant];

    this.root = new THREE.Group();
    this.root.name = `animatronic_${variant}`;
    this.root.scale.set(...this.palette.scale);

    // Materiales PBR con contraste marcado de rugosidad y metalicidad
    const endoSteelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.endoColor,
        roughnessMap: textures.metalRoughness,
        roughness: 0.34,
        metalness: 0.86,
      }),
    );
    const shellMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.shellColor,
        roughness: variant === 'umbra' ? 0.78 : variant === 'lumen' ? 0.32 : 0.58,
        metalness: variant === 'lumen' ? 0.42 : 0.24,
      }),
    );
    const accentMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.accentColor,
        roughness: 0.34,
        metalness: 0.8,
      }),
    );
    const maskMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.maskColor,
        roughness: variant === 'umbra' ? 0.32 : 0.48,
        metalness: variant === 'skitter' ? 0.45 : 0.14,
      }),
    );
    const darkSocketMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x060709,
        roughness: 0.92,
        metalness: 0.05,
      }),
    );
    this.eyeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.eyeColor,
        emissive: this.palette.eyeEmissive,
        emissiveIntensity: 2.6,
        roughness: 0.18,
      }),
    );
    this.chestCoreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.coreColor,
        emissive: this.palette.coreEmissive,
        emissiveIntensity: 1.45,
        roughness: 0.22,
      }),
    );

    // Sombra de contacto en el suelo (y = 0.016)
    const shadowDisc = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.95, 0.95)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: textures.contactShadow,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
        }),
      ),
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.016;
    this.root.add(shadowDisc);

    // Pelvis (altura base de caderas = 0.88m)
    this.pelvisPivot = new THREE.Group();
    this.pelvisPivot.position.set(0, 0.88, 0);
    this.root.add(this.pelvisPivot);

    const pelvisShell = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.38, 0.15, 0.24)),
      shellMat,
    );
    pelvisShell.castShadow = true;
    this.pelvisPivot.add(pelvisShell);

    const pelvisBelt = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.41, 0.045, 0.26)),
      accentMetalMat,
    );
    pelvisBelt.position.y = 0.05;
    this.pelvisPivot.add(pelvisBelt);

    // Pierna Izquierda y Derecha
    const leftLeg = this.buildLeg(-0.14, endoSteelMat, shellMat, accentMetalMat);
    this.leftHipPivot = leftLeg.hip;
    this.leftKneePivot = leftLeg.knee;
    this.pelvisPivot.add(this.leftHipPivot);

    const rightLeg = this.buildLeg(0.14, endoSteelMat, shellMat, accentMetalMat);
    this.rightHipPivot = rightLeg.hip;
    this.rightKneePivot = rightLeg.knee;
    this.pelvisPivot.add(this.rightHipPivot);

    // Columna y Torso
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.11, 0);
    this.pelvisPivot.add(this.torsoPivot);

    const spineRod = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.055, 0.06, 0.56, 10)),
      endoSteelMat,
    );
    spineRod.position.y = 0.26;
    this.torsoPivot.add(spineRod);

    for (const ry of [0.12, 0.2, 0.28]) {
      const rib = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.115, 0.014, 6, 16)),
        endoSteelMat,
      );
      rib.rotation.x = Math.PI / 2;
      rib.position.y = ry;
      this.torsoPivot.add(rib);
    }

    const chestWidth = variant === 'lumen' ? 0.54 : variant === 'umbra' ? 0.42 : 0.48;
    const chestHull = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(chestWidth, 0.38, 0.29)),
      shellMat,
    );
    chestHull.position.y = 0.42;
    chestHull.castShadow = true;
    this.torsoPivot.add(chestHull);

    // Pectoral central y accesorios dorsales especificos
    const chestRadius = variant === 'lumen' ? 0.165 : 0.13;
    const chestPlate = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(chestRadius, chestRadius * 0.9, 0.055, 16)),
      accentMetalMat,
    );
    chestPlate.rotation.x = Math.PI / 2;
    chestPlate.position.set(0, 0.43, 0.15);
    this.torsoPivot.add(chestPlate);

    const chestCore = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(variant === 'lumen' ? 0.095 : 0.072, 12, 10)),
      this.chestCoreMat,
    );
    chestCore.position.set(0, 0.43, 0.165);
    this.torsoPivot.add(chestCore);

    if (variant === 'umbra') {
      // Espinas dorsales afiladas en la espalda de Umbra-11
      for (const sy of [0.22, 0.34, 0.46, 0.57]) {
        const spike = new THREE.Mesh(
          this.trackGeo(new THREE.ConeGeometry(0.032, 0.16, 5)),
          accentMetalMat,
        );
        spike.rotation.x = -Math.PI / 2.2;
        spike.position.set(0, sy, -0.19);
        this.torsoPivot.add(spike);
      }
    } else if (variant === 'skitter') {
      // Tanque presurizado y tubos de escape de ventilacion en la espalda de Skitter-09
      const canister = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.28, 12)),
        accentMetalMat,
      );
      canister.position.set(0, 0.42, -0.2);
      this.torsoPivot.add(canister);

      for (const ex of [-0.08, 0.08]) {
        const pipe = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 8)),
          endoSteelMat,
        );
        pipe.rotation.x = -0.22;
        pipe.position.set(ex, 0.48, -0.22);
        this.torsoPivot.add(pipe);
      }
    } else if (variant === 'lumen') {
      // Rejilla acustica alrededor del foco pectoral de Lumen-02
      const grilleRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.175, 0.016, 8, 20)),
        endoSteelMat,
      );
      grilleRing.position.set(0, 0.43, 0.17);
      this.torsoPivot.add(grilleRing);
    }

    // Hombreras articuladas
    for (const sx of [-0.28, 0.28]) {
      if (variant === 'umbra') {
        const fin = new THREE.Mesh(
          this.trackGeo(new THREE.ConeGeometry(0.085, 0.24, 4)),
          shellMat,
        );
        fin.position.set(sx, 0.59, 0);
        fin.rotation.z = sx < 0 ? 0.5 : -0.5;
        this.torsoPivot.add(fin);
      } else {
        const pauldron = new THREE.Mesh(
          this.trackGeo(new THREE.SphereGeometry(0.11, 12, 10)),
          accentMetalMat,
        );
        pauldron.scale.set(1.0, 0.72, 1.0);
        pauldron.position.set(sx, 0.56, 0);
        this.torsoPivot.add(pauldron);
      }
    }

    // Brazo Izquierdo y Derecho
    const leftArm = this.buildArm(-0.29, endoSteelMat, shellMat, accentMetalMat, variant);
    this.leftShoulderPivot = leftArm.shoulder;
    this.leftElbowPivot = leftArm.elbow;
    this.torsoPivot.add(this.leftShoulderPivot);

    const rightArm = this.buildArm(0.29, endoSteelMat, shellMat, accentMetalMat, variant);
    this.rightShoulderPivot = rightArm.shoulder;
    this.rightElbowPivot = rightArm.elbow;
    this.torsoPivot.add(this.rightShoulderPivot);

    // Cuello y Cabeza
    const neckRod = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.048, 0.055, 0.16, 10)),
      endoSteelMat,
    );
    neckRod.position.set(0, 0.65, 0);
    this.torsoPivot.add(neckRod);

    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.72, 0.01);
    this.torsoPivot.add(this.headPivot);

    const cranium = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.29, 0.3, 0.28)),
      shellMat,
    );
    cranium.position.y = 0.16;
    cranium.castShadow = true;
    this.headPivot.add(cranium);

    const faceplate = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.27, 0.24, 0.06)),
      maskMat,
    );
    faceplate.position.set(0, 0.17, 0.13);
    this.headPivot.add(faceplate);

    // Rasgos faciales unicos por variante
    if (variant === 'skitter') {
      // Visor triangular de 3 lentes opticos de Skitter-09
      const triCoords: Array<[number, number, number]> = [
        [-0.068, 0.18, 0.032],
        [0.068, 0.18, 0.032],
        [0.0, 0.255, 0.028],
      ];
      for (const [ex, ey, er] of triCoords) {
        const socket = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(er + 0.012, er + 0.012, 0.05, 12)),
          darkSocketMat,
        );
        socket.rotation.x = Math.PI / 2;
        socket.position.set(ex, ey, 0.148);
        this.headPivot.add(socket);

        const eyeLens = new THREE.Mesh(
          this.trackGeo(new THREE.SphereGeometry(er * 0.72, 10, 8)),
          this.eyeMat,
        );
        eyeLens.position.set(ex, ey, 0.168);
        this.headPivot.add(eyeLens);
      }

      // Antenas sensoras de ductos
      for (const ax of [-0.1, 0.1]) {
        const ant = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(0.008, 0.012, 0.22, 6)),
          accentMetalMat,
        );
        ant.position.set(ax, 0.38, -0.02);
        ant.rotation.z = ax < 0 ? 0.28 : -0.28;
        ant.rotation.x = -0.2;
        this.headPivot.add(ant);
      }
    } else if (variant === 'umbra') {
      // Ojos asimetricos + lagrimales oscuros en mascara de porcelana
      const leftSocket = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.05, 14)),
        darkSocketMat,
      );
      leftSocket.rotation.x = Math.PI / 2;
      leftSocket.position.set(-0.068, 0.195, 0.148);
      this.headPivot.add(leftSocket);

      const leftLens = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.028, 10, 8)),
        this.eyeMat,
      );
      leftLens.position.set(-0.068, 0.195, 0.168);
      this.headPivot.add(leftLens);

      // Ojo derecho hendido y estrecho
      const rightSocket = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.085, 0.042, 0.05)),
        darkSocketMat,
      );
      rightSocket.position.set(0.068, 0.195, 0.148);
      rightSocket.rotation.z = -0.18;
      this.headPivot.add(rightSocket);

      const rightLens = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.018, 10, 8)),
        this.eyeMat,
      );
      rightLens.position.set(0.068, 0.195, 0.168);
      this.headPivot.add(rightLens);

      // Lagrimales oscuros en la mascara
      for (const tx of [-0.068, 0.068]) {
        const tear = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.022, 0.085, 0.015)),
          darkSocketMat,
        );
        tear.position.set(tx, 0.125, 0.158);
        this.headPivot.add(tear);
      }

      // Corona astada oscura
      for (const cx of [-0.11, 0.0, 0.11]) {
        const horn = new THREE.Mesh(
          this.trackGeo(new THREE.ConeGeometry(0.026, cx === 0 ? 0.22 : 0.17, 5)),
          endoSteelMat,
        );
        horn.position.set(cx, 0.36, 0.02);
        horn.rotation.z = cx < 0 ? 0.25 : cx > 0 ? -0.25 : 0;
        this.headPivot.add(horn);
      }
    } else if (variant === 'lumen') {
      // Focos gemelos intensos + bocinas acusticas parabolicas laterales
      for (const ex of [-0.068, 0.068]) {
        const rim = new THREE.Mesh(
          this.trackGeo(new THREE.TorusGeometry(0.046, 0.01, 8, 16)),
          accentMetalMat,
        );
        rim.position.set(ex, 0.195, 0.17);
        this.headPivot.add(rim);

        const lens = new THREE.Mesh(
          this.trackGeo(new THREE.SphereGeometry(0.032, 10, 8)),
          this.eyeMat,
        );
        lens.position.set(ex, 0.195, 0.166);
        this.headPivot.add(lens);
      }

      // Bocinas / orejas radar acusticas
      for (const hx of [-0.19, 0.19]) {
        const horn = new THREE.Mesh(
          this.trackGeo(new THREE.ConeGeometry(0.085, 0.14, 12, 1, true)),
          accentMetalMat,
        );
        horn.rotation.z = hx < 0 ? Math.PI / 2 : -Math.PI / 2;
        horn.position.set(hx, 0.19, 0.02);
        this.headPivot.add(horn);
      }

      // Antena superior receptora
      const dome = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.05, 10, 8)),
        accentMetalMat,
      );
      dome.position.set(0, 0.32, 0.0);
      this.headPivot.add(dome);
    } else {
      // Corvus-07 y Vesper-04: cuencas opticas redondas + pico + crestas
      for (const ex of [-0.068, 0.068]) {
        const socket = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.05, 14)),
          darkSocketMat,
        );
        socket.rotation.x = Math.PI / 2;
        socket.position.set(ex, 0.19, 0.148);
        this.headPivot.add(socket);

        const eyeRim = new THREE.Mesh(
          this.trackGeo(new THREE.TorusGeometry(0.045, 0.008, 6, 16)),
          accentMetalMat,
        );
        eyeRim.position.set(ex, 0.19, 0.17);
        this.headPivot.add(eyeRim);

        const eyeLens = new THREE.Mesh(
          this.trackGeo(new THREE.SphereGeometry(0.025, 10, 8)),
          this.eyeMat,
        );
        eyeLens.position.set(ex, 0.19, 0.166);
        this.headPivot.add(eyeLens);
      }

      const beak = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.036, 0.1, 4)),
        accentMetalMat,
      );
      beak.rotation.x = Math.PI / 2;
      beak.rotation.z = Math.PI / 4;
      beak.position.set(0, 0.12, 0.185);
      this.headPivot.add(beak);

      for (const cx of [-0.14, 0.14]) {
        const crest = new THREE.Mesh(
          this.trackGeo(new THREE.ConeGeometry(0.042, 0.19, 5)),
          accentMetalMat,
        );
        crest.position.set(cx, 0.34, 0.04);
        crest.rotation.z = cx < 0 ? 0.38 : -0.38;
        crest.rotation.x = -0.15;
        this.headPivot.add(crest);
      }
    }

    // Mandibula inferior articulada con dientes
    this.jawPivot = new THREE.Group();
    this.jawPivot.position.set(0, 0.06, 0.06);
    this.headPivot.add(this.jawPivot);

    const jawMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.22, 0.06, 0.16)),
      endoSteelMat,
    );
    jawMesh.position.set(0, -0.02, 0.06);
    this.jawPivot.add(jawMesh);

    const toothGeo = this.trackGeo(
      variant === 'skitter'
        ? new THREE.ConeGeometry(0.014, 0.036, 4)
        : new THREE.BoxGeometry(0.018, 0.028, 0.016),
    );
    for (const tx of [-0.065, -0.022, 0.022, 0.065]) {
      const tooth = new THREE.Mesh(toothGeo, maskMat);
      tooth.position.set(tx, 0.02, 0.125);
      this.jawPivot.add(tooth);
    }
  }

  private buildLeg(
    hipX: number,
    endoMat: THREE.Material,
    shellMat: THREE.Material,
    accentMat: THREE.Material,
  ): { hip: THREE.Group; knee: THREE.Group } {
    const hip = new THREE.Group();
    hip.position.set(hipX, -0.04, 0);

    const thighShell = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.072, 0.064, 0.38, 12)),
      shellMat,
    );
    thighShell.position.y = -0.2;
    thighShell.castShadow = true;
    hip.add(thighShell);

    const kneeJoint = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.06, 10, 8)),
      accentMat,
    );
    kneeJoint.position.y = -0.42;
    hip.add(kneeJoint);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const shinEndo = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.048, 0.042, 0.34, 10)),
      endoMat,
    );
    shinEndo.position.y = -0.18;
    knee.add(shinEndo);

    const shinGuard = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.11, 0.24, 0.11)),
      shellMat,
    );
    shinGuard.position.set(0, -0.18, 0.02);
    knee.add(shinGuard);

    // Pie apoyado exactamente en y = 0
    const foot = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.14, 0.07, 0.24)),
      endoMat,
    );
    foot.position.set(0, -0.385, 0.045);
    foot.castShadow = true;
    knee.add(foot);

    return { hip, knee };
  }

  private buildArm(
    shoulderX: number,
    endoMat: THREE.Material,
    shellMat: THREE.Material,
    accentMat: THREE.Material,
    variant: AnimatronicVariant,
  ): { shoulder: THREE.Group; elbow: THREE.Group } {
    const shoulder = new THREE.Group();
    shoulder.position.set(shoulderX, 0.54, 0);

    const armLen = variant === 'umbra' ? 0.38 : 0.32;
    const upperArm = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.052, 0.045, armLen, 10)),
      shellMat,
    );
    upperArm.position.y = -armLen / 2;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbowJoint = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.048, 10, 8)),
      accentMat,
    );
    elbowJoint.position.y = -armLen - 0.02;
    shoulder.add(elbowJoint);

    const elbow = new THREE.Group();
    elbow.position.set(0, -armLen - 0.02, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.044, 0.036, 0.29, 10)),
      endoMat,
    );
    forearm.position.y = -0.145;
    elbow.add(forearm);

    const palm = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.08, 0.08, 0.07)),
      shellMat,
    );
    palm.position.y = -0.31;
    elbow.add(palm);

    const clawLen = variant === 'umbra' ? 0.12 : 0.075;
    const clawGeo = this.trackGeo(new THREE.ConeGeometry(0.012, clawLen, 6));
    for (const fx of [-0.025, 0, 0.025]) {
      const claw = new THREE.Mesh(clawGeo, accentMat);
      claw.rotation.x = Math.PI;
      claw.position.set(fx, -0.34 - clawLen * 0.4, 0.01);
      elbow.add(claw);
    }

    return { shoulder, elbow };
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  updateVisual(options: {
    dt: number;
    elapsed: number;
    position: [number, number, number];
    yaw: number;
    mode: AnimatronicMode;
    aggressiveness: number;
    inDarkness?: boolean;
    isLured?: boolean;
  }): void {
    const {
      dt,
      elapsed,
      position,
      yaw,
      mode,
      aggressiveness,
      inDarkness = false,
      isLured = false,
    } = options;

    if (mode === 'in_vent') {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    this.root.position.set(position[0], position[1], position[2]);

    let diff = yaw - this.currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.currentYaw += diff * (1 - Math.exp(-10 * Math.max(0, Math.min(dt, 0.05))));
    this.root.rotation.y = this.currentYaw;

    const isWalking = mode === 'walking';
    const isFrozen = mode === 'frozen';
    const isAttacking = mode === 'attacking';
    const isAtDoor = mode === 'at_door';

    const targetWalkBlend = isWalking ? 1 : 0;
    this.walkBlend = dampValue(this.walkBlend, targetWalkBlend, 11, dt);

    if (isWalking) {
      const baseMul = this.variant === 'skitter' ? 6.4 : this.variant === 'umbra' ? 5.2 : 4.6;
      const speedMul = baseMul + (aggressiveness / 20) * 2.3;
      this.walkCyclePhase += dt * speedMul;
    }

    // Iluminacion de ojos y nucleo segun estado y variante
    if (inDarkness && !isAttacking) {
      this.eyeMat.emissiveIntensity = 0;
      this.chestCoreMat.emissiveIntensity = 0;
    } else if (isAttacking) {
      this.eyeMat.emissive.setHex(0xff1414);
      this.eyeMat.emissiveIntensity = 4.5 + Math.sin(elapsed * 45) * 1.2;
      this.chestCoreMat.emissive.setHex(0xff2211);
      this.chestCoreMat.emissiveIntensity = 3.2;
    } else if (isAtDoor) {
      this.eyeMat.emissive.setHex(0xff2626);
      this.eyeMat.emissiveIntensity = 3.4;
      this.chestCoreMat.emissive.setHex(0xe03212);
      this.chestCoreMat.emissiveIntensity = 2.0;
    } else if (isFrozen) {
      this.eyeMat.emissive.setHex(
        this.variant === 'umbra' ? 0xc084fc : 0x88c7ff,
      );
      this.eyeMat.emissiveIntensity = 0.8 + (Math.sin(elapsed * 52) > 0.2 ? 1.0 : 0.15);
      this.chestCoreMat.emissive.setHex(this.palette.coreEmissive);
      this.chestCoreMat.emissiveIntensity = 0.7;
    } else if (isLured && this.variant === 'lumen') {
      this.eyeMat.emissive.setHex(0xffe670);
      this.eyeMat.emissiveIntensity = 3.8 + Math.sin(elapsed * 16) * 0.9;
      this.chestCoreMat.emissive.setHex(0xffcc33);
      this.chestCoreMat.emissiveIntensity = 3.4 + Math.sin(elapsed * 14) * 0.8;
    } else {
      this.eyeMat.emissive.setHex(this.palette.eyeEmissive);
      this.eyeMat.emissiveIntensity = 2.55 + Math.sin(elapsed * 3.4) * 0.35;
      this.chestCoreMat.emissive.setHex(this.palette.coreEmissive);
      this.chestCoreMat.emissiveIntensity = 1.4;
    }

    if (isFrozen) {
      const jitter = Math.sin(elapsed * 58) * (this.variant === 'umbra' ? 0.022 : 0.012);
      this.headPivot.rotation.z = (this.variant === 'umbra' ? 0.34 : 0.14) + jitter;
      this.headPivot.rotation.y = jitter * 0.8;
      this.jawPivot.rotation.x = this.variant === 'umbra' ? 0.24 : 0.14;
      return;
    }

    if (isAttacking) {
      const shake = Math.sin(elapsed * 48);
      const fastShake = Math.sin(elapsed * 72);
      const lunge = Math.cos(elapsed * 32);

      if (this.variant === 'vesper') {
        // Vesper-04: pounce ágil con sacudida violenta lateral de cuello y zarpazo asimétrico
        this.pelvisPivot.position.y = 0.84 + Math.abs(lunge) * 0.08;
        this.torsoPivot.rotation.x = 0.34;
        this.torsoPivot.rotation.y = fastShake * 0.24;
        this.headPivot.rotation.x = -0.22 + fastShake * 0.14;
        this.headPivot.rotation.y = shake * 0.22;
        this.headPivot.rotation.z = fastShake * 0.46;
        this.jawPivot.rotation.x = 0.72 + Math.abs(fastShake) * 0.18;
        this.leftShoulderPivot.rotation.x = -1.75 + lunge * 0.35;
        this.rightShoulderPivot.rotation.x = -1.15 - lunge * 0.35;
        this.leftShoulderPivot.rotation.z = -0.34;
        this.rightShoulderPivot.rotation.z = 0.34;
        this.leftElbowPivot.rotation.x = -0.55;
        this.rightElbowPivot.rotation.x = -0.25;
      } else if (this.variant === 'umbra') {
        // Umbra-11: se cierne altísimo con cuello quebrado a un lado, mandíbula desencajada y garras extendidas
        this.pelvisPivot.position.y = 0.94 + Math.abs(shake) * 0.02;
        this.torsoPivot.rotation.x = 0.16;
        this.torsoPivot.rotation.y = Math.sin(elapsed * 22) * 0.08;
        this.headPivot.rotation.x = -0.04 + fastShake * 0.07;
        this.headPivot.rotation.y = fastShake * 0.09;
        this.headPivot.rotation.z = 0.56 + fastShake * 0.12;
        this.jawPivot.rotation.x = 0.88 + Math.abs(shake) * 0.1;
        this.leftShoulderPivot.rotation.x = -1.58 + fastShake * 0.12;
        this.rightShoulderPivot.rotation.x = -1.58 - fastShake * 0.12;
        this.leftShoulderPivot.rotation.z = -0.28;
        this.rightShoulderPivot.rotation.z = 0.28;
        this.leftElbowPivot.rotation.x = -0.15;
        this.rightElbowPivot.rotation.x = -0.15;
      } else if (this.variant === 'skitter') {
        // Skitter-09: salto insectoide agachado con mordiscos rápidos y tijeretazo de brazos
        this.pelvisPivot.position.y = 0.78 + Math.abs(fastShake) * 0.1;
        this.torsoPivot.rotation.x = 0.42;
        this.torsoPivot.rotation.y = lunge * 0.18;
        this.headPivot.rotation.x = -0.28 + fastShake * 0.12;
        this.headPivot.rotation.y = Math.cos(elapsed * 54) * 0.16;
        this.headPivot.rotation.z = fastShake * 0.22;
        this.jawPivot.rotation.x = 0.35 + Math.abs(fastShake) * 0.52;
        this.leftShoulderPivot.rotation.x = -1.35 + fastShake * 0.35;
        this.rightShoulderPivot.rotation.x = -1.35 - fastShake * 0.35;
        this.leftShoulderPivot.rotation.z = -0.42 + shake * 0.18;
        this.rightShoulderPivot.rotation.z = 0.42 - shake * 0.18;
        this.leftElbowPivot.rotation.x = -0.75;
        this.rightElbowPivot.rotation.x = -0.75;
      } else if (this.variant === 'lumen') {
        // Lumen-02: destello cegador con brazos abiertos en agarre frontal y barrido acústico
        this.eyeMat.emissive.setHex(0xffffff);
        this.eyeMat.emissiveIntensity = 5.5 + Math.sin(elapsed * 60) * 1.6;
        this.chestCoreMat.emissive.setHex(0xffdd44);
        this.chestCoreMat.emissiveIntensity = 4.8;
        this.pelvisPivot.position.y = 0.89 + Math.abs(lunge) * 0.04;
        this.torsoPivot.rotation.x = 0.14;
        this.torsoPivot.rotation.y = Math.sin(elapsed * 28) * 0.22;
        this.headPivot.rotation.x = -0.1 + shake * 0.08;
        this.headPivot.rotation.y = Math.sin(elapsed * 34) * 0.26;
        this.headPivot.rotation.z = shake * 0.14;
        this.jawPivot.rotation.x = 0.64 + Math.abs(shake) * 0.18;
        this.leftShoulderPivot.rotation.x = -1.38;
        this.rightShoulderPivot.rotation.x = -1.38;
        this.leftShoulderPivot.rotation.z = -0.58 + Math.abs(lunge) * 0.25;
        this.rightShoulderPivot.rotation.z = 0.58 - Math.abs(lunge) * 0.25;
        this.leftElbowPivot.rotation.x = -0.48;
        this.rightElbowPivot.rotation.x = -0.48;
      } else {
        // Corvus-07: embestida pesada clásica con golpe de mandíbula y hombros adelante
        this.pelvisPivot.position.y = 0.88 + Math.abs(shake) * 0.05;
        this.torsoPivot.rotation.x = 0.26;
        this.torsoPivot.rotation.y = shake * 0.14;
        this.headPivot.rotation.x = -0.14 + shake * 0.11;
        this.headPivot.rotation.y = Math.cos(elapsed * 42) * 0.15;
        this.headPivot.rotation.z = shake * 0.18;
        this.jawPivot.rotation.x = 0.68 + Math.abs(shake) * 0.16;
        this.leftShoulderPivot.rotation.x = -1.52 + shake * 0.18;
        this.rightShoulderPivot.rotation.x = -1.52 - shake * 0.18;
        this.leftShoulderPivot.rotation.z = -0.18;
        this.rightShoulderPivot.rotation.z = 0.18;
        this.leftElbowPivot.rotation.x = -0.35;
        this.rightElbowPivot.rotation.x = -0.35;
      }
      return;
    }

    // Animaciones diferenciadas segun variante
    const isSkitter = this.variant === 'skitter';
    const isUmbra = this.variant === 'umbra';
    const isLumen = this.variant === 'lumen';

    const idleBreath = Math.sin(elapsed * (isSkitter ? 3.1 : 1.9));
    const twitchGate =
      Math.sin(elapsed * (isUmbra ? 1.3 : 0.85)) > 0.9
        ? Math.sin(elapsed * 38) * (isUmbra ? 0.16 : 0.11)
        : 0;
    const idleHeadY = isLumen
      ? Math.sin(elapsed * 1.45) * (isLured ? 0.42 : 0.28)
      : Math.sin(elapsed * 0.7) * 0.16 + twitchGate;
    const idleHeadZ =
      (isUmbra ? 0.26 : Math.sin(elapsed * 0.45) * 0.08) + (isAtDoor ? 0.18 : 0);
    const idleJaw = isAtDoor
      ? 0.34 + Math.sin(elapsed * 6) * 0.06
      : isSkitter
        ? 0.12 + Math.abs(Math.sin(elapsed * 7.5)) * 0.14
        : 0.08 + Math.max(0, Math.sin(elapsed * 1.2)) * 0.12;

    const stride = Math.sin(this.walkCyclePhase);
    const strideCos = Math.cos(this.walkCyclePhase);
    const walkBob = Math.abs(strideCos) * (isSkitter ? 0.06 : 0.045);

    const strideAmp = isSkitter ? 0.62 : 0.52;
    const wLeftHipX = stride * strideAmp;
    const wRightHipX = -stride * strideAmp;
    const wLeftKneeX = Math.max(0, -strideCos) * 0.68;
    const wRightKneeX = Math.max(0, strideCos) * 0.68;

    const wLeftShoulderX = -stride * 0.48;
    const wRightShoulderX = stride * 0.48;
    const wElbowX = isSkitter ? -0.68 : -0.42;

    const b = this.walkBlend;
    const pelvisCrouch = isSkitter ? -0.05 : 0;

    this.pelvisPivot.position.y =
      0.88 + pelvisCrouch + (1 - b) * (idleBreath * 0.012) + b * walkBob;
    this.pelvisPivot.rotation.y = b * (stride * (isSkitter ? 0.13 : 0.08));
    this.pelvisPivot.rotation.z = b * (strideCos * 0.04);

    const torsoLean = isSkitter ? 0.24 : isUmbra ? 0.12 : 0.04;
    this.torsoPivot.rotation.x =
      (1 - b) * (isAtDoor ? 0.18 : torsoLean + idleBreath * 0.025) + b * (torsoLean + 0.1);
    this.torsoPivot.rotation.y =
      (1 - b) * (Math.sin(elapsed * 0.55) * 0.05) + b * (-stride * 0.1);
    this.torsoPivot.rotation.z =
      (1 - b) * (Math.cos(elapsed * 0.65) * 0.03) + b * (-strideCos * 0.04);

    this.headPivot.rotation.x =
      (1 - b) * (isAtDoor ? -0.08 : isSkitter ? -0.14 : 0.03 * idleBreath) + b * -0.06;
    this.headPivot.rotation.y = (1 - b) * idleHeadY + b * (stride * 0.08);
    this.headPivot.rotation.z = (1 - b) * idleHeadZ + b * (Math.sin(elapsed * 2.1) * 0.05);
    this.jawPivot.rotation.x = (1 - b) * idleJaw + b * (0.18 + Math.abs(stride) * 0.09);

    this.leftHipPivot.rotation.x = b * wLeftHipX;
    this.rightHipPivot.rotation.x = b * wRightHipX;
    this.leftKneePivot.rotation.x = b * wLeftKneeX;
    this.rightKneePivot.rotation.x = b * wRightKneeX;

    this.leftShoulderPivot.rotation.x =
      (1 - b) * (-0.18 + idleBreath * 0.04 - (isAtDoor ? 0.35 : 0)) + b * wLeftShoulderX;
    this.rightShoulderPivot.rotation.x =
      (1 - b) * (-0.18 - idleBreath * 0.04 - (isAtDoor ? 0.35 : 0)) + b * wRightShoulderX;
    this.leftShoulderPivot.rotation.z = isSkitter ? -0.22 : -0.1;
    this.rightShoulderPivot.rotation.z = isSkitter ? 0.22 : 0.1;

    this.leftElbowPivot.rotation.x =
      (1 - b) * (isSkitter ? -0.58 : -0.35) + b * (wElbowX - Math.max(0, stride) * 0.15);
    this.rightElbowPivot.rotation.x =
      (1 - b) * (isSkitter ? -0.58 : -0.35) + b * (wElbowX - Math.max(0, -stride) * 0.15);
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const mat of this.materials) {
      mat.dispose();
    }
  }
}

