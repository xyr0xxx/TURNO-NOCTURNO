import * as THREE from 'three';
import { dampValue } from './gameState';
import type { ProceduralTextureSet } from './textures';
import type { AnimatronicMode, AnimatronicVariant } from './types';

interface VariantPalette {
  endoTint: number;
  clothColor: number;
  clothPatchColor: number;
  accentColor: number;
  maskColor: number;
  eyeColor: number;
  eyeEmissive: number;
  coreColor: number;
  coreEmissive: number;
  scale: [number, number, number];
  pelvisBaseY: number;
}

const VARIANT_PALETTES: Record<AnimatronicVariant, VariantPalette> = {
  // Referencia 1: Mascara palida sonriente de porcelana, ropa gris-beige rasgada, espirales dorsales y garras aguja
  corvus: {
    endoTint: 0x6b564a,
    clothColor: 0x8d8879,
    clothPatchColor: 0x645e52,
    accentColor: 0x7c573c,
    maskColor: 0xded8cc,
    eyeColor: 0xeae4d3,
    eyeEmissive: 0xc9bfa8,
    coreColor: 0x7a3d1e,
    coreEmissive: 0x9c491b,
    scale: [1.0, 1.0, 1.0],
    pelvisBaseY: 0.88,
  },
  // Referencia 2: Cabeza cosida en cuello largo inclinado, mandibula con dientes aguja, torso parcheado verde/ocre y 4 patas mecanicas
  vesper: {
    endoTint: 0x624e43,
    clothColor: 0x787255,
    clothPatchColor: 0x5c4632,
    accentColor: 0x7e5a3b,
    maskColor: 0xded2cc,
    eyeColor: 0xd6f4ff,
    eyeEmissive: 0x9ce3ff,
    coreColor: 0x2c6878,
    coreEmissive: 0x2299b8,
    scale: [0.92, 0.9, 0.94],
    pelvisBaseY: 0.74,
  },
  // Referencia 3: Muneca segmentada tipo cienpies con mejillas rosadas sucias, rastas grises, ojos dispares y doble mandibula cableada
  umbra: {
    endoTint: 0x56463e,
    clothColor: 0x7f8574,
    clothPatchColor: 0x755557,
    accentColor: 0x6a534a,
    maskColor: 0xd8ded4,
    eyeColor: 0xefe9ff,
    eyeEmissive: 0xcab0ff,
    coreColor: 0x542c75,
    coreEmissive: 0x7839b3,
    scale: [0.96, 1.06, 0.94],
    pelvisBaseY: 0.93,
  },
  // Referencia 4: Craneo esqueletico con ojo lente mecanico y cuenca vacia con pestañas de alambre, costillas oxidadas y trapos
  skitter: {
    endoTint: 0x6b5040,
    clothColor: 0x857862,
    clothPatchColor: 0x5c4f3f,
    accentColor: 0x875f42,
    maskColor: 0xd4cbb8,
    eyeColor: 0xdaf7cf,
    eyeEmissive: 0x8ef279,
    coreColor: 0x456b2e,
    coreEmissive: 0x4fb336,
    scale: [0.94, 0.9, 0.94],
    pelvisBaseY: 0.86,
  },
  // Variante 5 cohesionada: Mascara de porcelana agrietada con bocinas acusticas oxidadas y filamento expuesto en caja toracica
  lumen: {
    endoTint: 0x664d3e,
    clothColor: 0x6b3532,
    clothPatchColor: 0x4e3f35,
    accentColor: 0x9e7438,
    maskColor: 0xe0d6bf,
    eyeColor: 0xfff1b5,
    eyeEmissive: 0xffcf54,
    coreColor: 0xd49628,
    coreEmissive: 0xffba33,
    scale: [0.98, 0.99, 0.98],
    pelvisBaseY: 0.89,
  },
};

/**
 * Pool compartido de geometrias y materiales neutros reutilizados entre los 5 animatronicos
 * para mantener bajos los draw calls y buffers WebGL en Android.
 */
export class SharedAnimatronicAssets {
  private readonly geoCache = new Map<string, THREE.BufferGeometry>();
  readonly darkSocketMat: THREE.MeshStandardMaterial;
  readonly shadowDiscMat: THREE.MeshBasicMaterial;
  readonly rustedSteelMat: THREE.MeshStandardMaterial;
  readonly copperWireMat: THREE.MeshStandardMaterial;
  readonly blackCableMat: THREE.MeshStandardMaterial;
  readonly toothBoneMat: THREE.MeshStandardMaterial;
  readonly steelNeedleMat: THREE.MeshStandardMaterial;
  readonly dreadHairMat: THREE.MeshStandardMaterial;
  readonly blushCheekMat: THREE.MeshStandardMaterial;
  readonly lensGlassMat: THREE.MeshStandardMaterial;

  constructor(textures: ProceduralTextureSet) {
    this.darkSocketMat = new THREE.MeshStandardMaterial({
      color: 0x040507,
      roughness: 0.96,
      metalness: 0.04,
    });
    this.shadowDiscMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
    });
    this.rustedSteelMat = new THREE.MeshStandardMaterial({
      color: 0x735c4f,
      map: textures.rustedEndoColor,
      roughnessMap: textures.metalRoughness,
      roughness: 0.56,
      metalness: 0.78,
    });
    this.copperWireMat = new THREE.MeshStandardMaterial({
      color: 0x693a24,
      roughness: 0.45,
      metalness: 0.72,
    });
    this.blackCableMat = new THREE.MeshStandardMaterial({
      color: 0x121317,
      roughness: 0.88,
      metalness: 0.08,
    });
    this.toothBoneMat = new THREE.MeshStandardMaterial({
      color: 0xc2b79c,
      roughness: 0.58,
      metalness: 0.14,
    });
    this.steelNeedleMat = new THREE.MeshStandardMaterial({
      color: 0x9aa0a8,
      roughness: 0.28,
      metalness: 0.9,
    });
    this.dreadHairMat = new THREE.MeshStandardMaterial({
      color: 0x575b4f,
      map: textures.tatteredClothColor,
      roughness: 0.95,
      metalness: 0.02,
    });
    this.blushCheekMat = new THREE.MeshStandardMaterial({
      color: 0x8c4b4b,
      map: textures.porcelainColor,
      roughness: 0.68,
      metalness: 0.04,
    });
    this.lensGlassMat = new THREE.MeshStandardMaterial({
      color: 0xc8d2d8,
      roughness: 0.14,
      metalness: 0.62,
    });
  }

  getGeometry(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let geo = this.geoCache.get(key);
    if (!geo) {
      geo = factory();
      this.geoCache.set(key, geo);
    }
    return geo;
  }

  dispose(): void {
    for (const geo of this.geoCache.values()) {
      geo.dispose();
    }
    this.geoCache.clear();
    this.darkSocketMat.dispose();
    this.shadowDiscMat.dispose();
    this.rustedSteelMat.dispose();
    this.copperWireMat.dispose();
    this.blackCableMat.dispose();
    this.toothBoneMat.dispose();
    this.steelNeedleMat.dispose();
    this.dreadHairMat.dispose();
    this.blushCheekMat.dispose();
    this.lensGlassMat.dispose();
  }
}

/**
 * Modelos 3D articulados de terror industrial-porcelana (Corvus-07, Vesper-04, Umbra-11, Skitter-09 y Lumen-02).
 * Pivote en el centro de los pies (y = 0) para apoyar siempre al ras del suelo o tarima.
 */
export class AnimatronicRig {
  readonly root: THREE.Group;
  readonly variant: AnimatronicVariant;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly shared: SharedAnimatronicAssets;
  private readonly ownsShared: boolean;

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

  // Patas traseras adicionales para Vesper-04 (estilo aracnido de la referencia 2)
  private readonly rearLeftLegPivot: THREE.Group | null = null;
  private readonly rearRightLegPivot: THREE.Group | null = null;

  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly chestCoreMat: THREE.MeshStandardMaterial;
  private readonly palette: VariantPalette;

  private walkCyclePhase = 0;
  private walkBlend = 0;
  private currentYaw = 0;

  constructor(
    textures: ProceduralTextureSet,
    variant: AnimatronicVariant = 'corvus',
    sharedAssets?: SharedAnimatronicAssets,
  ) {
    this.variant = variant;
    this.palette = VARIANT_PALETTES[variant];
    this.ownsShared = !sharedAssets;
    this.shared = sharedAssets ?? new SharedAnimatronicAssets(textures);

    this.root = new THREE.Group();
    this.root.name = `animatronic_${variant}`;
    this.root.scale.set(...this.palette.scale);

    // Materiales PBR sucios, agrietados, oxidados y textiles rasgados
    const endoSteelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.endoTint,
        map: textures.rustedEndoColor,
        roughnessMap: textures.metalRoughness,
        roughness: 0.56,
        metalness: 0.78,
      }),
    );
    const clothRagMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.clothColor,
        map: textures.tatteredClothColor,
        roughness: 0.92,
        metalness: 0.04,
      }),
    );
    const clothPatchMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.clothPatchColor,
        map: textures.tatteredClothColor,
        roughness: 0.9,
        metalness: 0.06,
      }),
    );
    const accentRustMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.accentColor,
        map: textures.rustedEndoColor,
        roughness: 0.48,
        metalness: 0.76,
      }),
    );
    const porcelainMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.maskColor,
        map: textures.porcelainColor,
        roughness: 0.44,
        metalness: 0.06,
      }),
    );

    const darkSocketMat = this.shared.darkSocketMat;
    const copperMat = this.shared.copperWireMat;
    const cableMat = this.shared.blackCableMat;
    const toothMat = this.shared.toothBoneMat;
    const needleMat = this.shared.steelNeedleMat;
    const dreadMat = this.shared.dreadHairMat;

    this.eyeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.eyeColor,
        emissive: this.palette.eyeEmissive,
        emissiveIntensity: 1.75,
        roughness: 0.16,
      }),
    );
    this.chestCoreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.palette.coreColor,
        emissive: this.palette.coreEmissive,
        emissiveIntensity: variant === 'lumen' ? 1.5 : 0.45,
        roughness: 0.28,
      }),
    );

    // Sombra de contacto en el suelo (y = 0.016)
    const shadowDisc = new THREE.Mesh(
      this.sharedGeo('shadowDisc', () => new THREE.PlaneGeometry(1.05, 1.05)),
      this.shared.shadowDiscMat,
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.016;
    this.root.add(shadowDisc);

    // Pelvis (anclada segun postura de variante para que pies toquen y = 0)
    this.pelvisPivot = new THREE.Group();
    this.pelvisPivot.position.set(0, this.palette.pelvisBaseY, 0);
    this.root.add(this.pelvisPivot);

    const pelvisFrame = new THREE.Mesh(
      this.sharedGeo('pelvisFrame', () => new THREE.BoxGeometry(0.32, 0.13, 0.21)),
      endoSteelMat,
    );
    pelvisFrame.castShadow = true;
    this.pelvisPivot.add(pelvisFrame);

    // Trapo rasgado en cintura/cadera
    const pelvisRag = new THREE.Mesh(
      this.sharedGeo('pelvisRag', () => new THREE.CylinderGeometry(0.18, 0.21, 0.17, 10)),
      clothRagMat,
    );
    pelvisRag.scale.set(1.08, 1, 0.78);
    pelvisRag.position.y = -0.02;
    this.pelvisPivot.add(pelvisRag);

    // Piernas principales (articuladas y delgadas con engranajes expuestos)
    const legScale = variant === 'vesper' ? 0.84 : 1.0;
    const leftLeg = this.buildLeg(
      variant === 'vesper' ? -0.18 : -0.13,
      legScale,
      endoSteelMat,
      clothRagMat,
      accentRustMat,
      cableMat,
    );
    this.leftHipPivot = leftLeg.hip;
    this.leftKneePivot = leftLeg.knee;
    this.pelvisPivot.add(this.leftHipPivot);

    const rightLeg = this.buildLeg(
      variant === 'vesper' ? 0.18 : 0.13,
      legScale,
      endoSteelMat,
      clothPatchMat,
      accentRustMat,
      cableMat,
    );
    this.rightHipPivot = rightLeg.hip;
    this.rightKneePivot = rightLeg.knee;
    this.pelvisPivot.add(this.rightHipPivot);

    // Patas traseras aracnidas exclusivas de Vesper-04 (Referencia 2)
    if (variant === 'vesper') {
      this.rearLeftLegPivot = this.buildSpiderStrut(-0.24, endoSteelMat, accentRustMat, needleMat);
      this.pelvisPivot.add(this.rearLeftLegPivot);
      this.rearRightLegPivot = this.buildSpiderStrut(0.24, endoSteelMat, accentRustMat, needleMat);
      this.pelvisPivot.add(this.rearRightLegPivot);
    }

    // Columna y Torso
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.09, 0);
    this.pelvisPivot.add(this.torsoPivot);

    const spineRod = new THREE.Mesh(
      this.sharedGeo('spineRod', () => new THREE.CylinderGeometry(0.044, 0.052, 0.6, 8)),
      endoSteelMat,
    );
    spineRod.position.y = 0.29;
    this.torsoPivot.add(spineRod);

    // Caja toracica oxidada expuesta (costillas curvas + cables internos)
    this.buildRibcageAndWires(endoSteelMat, copperMat, cableMat, variant);

    // Envoltura textil rasgada o cuerpo segmentado segun variante
    this.buildTorsoStyle(
      variant,
      endoSteelMat,
      clothRagMat,
      clothPatchMat,
      accentRustMat,
      porcelainMat,
      copperMat,
      cableMat,
    );

    // Brazos asimetricos / largos con garras metalicas
    const shoulderSpread = variant === 'umbra' ? 0.25 : 0.27;
    const leftArm = this.buildArm(
      -shoulderSpread,
      'left',
      endoSteelMat,
      clothRagMat,
      accentRustMat,
      needleMat,
      cableMat,
      variant,
    );
    this.leftShoulderPivot = leftArm.shoulder;
    this.leftElbowPivot = leftArm.elbow;
    this.torsoPivot.add(this.leftShoulderPivot);

    const rightArm = this.buildArm(
      shoulderSpread,
      'right',
      endoSteelMat,
      clothPatchMat,
      accentRustMat,
      needleMat,
      cableMat,
      variant,
    );
    this.rightShoulderPivot = rightArm.shoulder;
    this.rightElbowPivot = rightArm.elbow;
    this.torsoPivot.add(this.rightShoulderPivot);

    // Cuello mecanico (Vesper lleva cuello grueso largo hacia adelante como Ref 2)
    if (variant === 'vesper') {
      const neckBase = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.056, 0.068, 0.28, 10)),
        endoSteelMat,
      );
      neckBase.position.set(0, 0.66, 0.08);
      neckBase.rotation.x = 0.62;
      this.torsoPivot.add(neckBase);

      for (const nr of [0.62, 0.68, 0.74]) {
        const ring = new THREE.Mesh(
          this.sharedGeo('neckRing', () => new THREE.TorusGeometry(0.062, 0.012, 6, 12)),
          accentRustMat,
        );
        ring.position.set(0, nr, (nr - 0.56) * 0.68);
        ring.rotation.x = 0.62;
        this.torsoPivot.add(ring);
      }

      this.headPivot = new THREE.Group();
      this.headPivot.position.set(0, 0.76, 0.21);
      this.torsoPivot.add(this.headPivot);
    } else {
      const neckRod = new THREE.Mesh(
        this.sharedGeo('neckRod', () => new THREE.CylinderGeometry(0.042, 0.052, 0.16, 8)),
        endoSteelMat,
      );
      neckRod.position.set(0, 0.65, 0);
      this.torsoPivot.add(neckRod);

      // Cables en el cuello
      for (const nx of [-0.032, 0.032]) {
        const neckWire = new THREE.Mesh(
          this.sharedGeo('neckWire', () => new THREE.CylinderGeometry(0.008, 0.008, 0.18, 5)),
          copperMat,
        );
        neckWire.position.set(nx, 0.65, 0.02);
        neckWire.rotation.z = nx < 0 ? 0.12 : -0.12;
        this.torsoPivot.add(neckWire);
      }

      this.headPivot = new THREE.Group();
      this.headPivot.position.set(0, 0.72, 0.02);
      this.torsoPivot.add(this.headPivot);
    }

    // Cabeza de porcelana agrietada + rasgos unicos de cada referencia
    this.jawPivot = new THREE.Group();
    this.buildHeadForVariant(
      variant,
      porcelainMat,
      endoSteelMat,
      accentRustMat,
      darkSocketMat,
      toothMat,
      needleMat,
      dreadMat,
      copperMat,
      cableMat,
    );
  }

  private buildRibcageAndWires(
    endoMat: THREE.Material,
    copperMat: THREE.Material,
    cableMat: THREE.Material,
    variant: AnimatronicVariant,
  ): void {
    const ribGeo = this.sharedGeo('ribArc', () => new THREE.TorusGeometry(0.145, 0.015, 6, 14, Math.PI * 1.45));
    const ribYs = variant === 'skitter' ? [0.16, 0.24, 0.32, 0.4, 0.48] : [0.18, 0.27, 0.36, 0.45];
    for (const ry of ribYs) {
      const rib = new THREE.Mesh(ribGeo, endoMat);
      rib.rotation.x = Math.PI / 2;
      rib.rotation.z = -Math.PI * 0.22;
      rib.scale.set(1.06, 0.78, 1);
      rib.position.y = ry;
      this.torsoPivot.add(rib);
    }

    // Cables sueltos cruzando la cavidad toracica
    const wireGeo = this.sharedGeo('torsoWire', () => new THREE.CylinderGeometry(0.007, 0.007, 0.38, 5));
    for (let i = 0; i < 4; i += 1) {
      const wire = new THREE.Mesh(wireGeo, i % 2 === 0 ? copperMat : cableMat);
      wire.position.set((i - 1.5) * 0.042, 0.34, 0.04 + (i % 2) * 0.03);
      wire.rotation.z = (i - 1.5) * 0.26;
      wire.rotation.x = (i % 2 === 0 ? 1 : -1) * 0.14;
      this.torsoPivot.add(wire);
    }
  }

  private buildTorsoStyle(
    variant: AnimatronicVariant,
    endoMat: THREE.Material,
    clothRagMat: THREE.Material,
    clothPatchMat: THREE.Material,
    accentRustMat: THREE.Material,
    porcelainMat: THREE.Material,
    copperMat: THREE.Material,
    cableMat: THREE.Material,
  ): void {
    if (variant === 'corvus') {
      // Ref 1: Camisa/trapo rasgado gris-beige dejando costillas oxidadas al aire en el lado derecho + espirales dorsales
      const chestWrap = new THREE.Mesh(
        this.sharedGeo('corvusVest', () => new THREE.CylinderGeometry(0.19, 0.17, 0.42, 10)),
        clothRagMat,
      );
      chestWrap.scale.set(1.05, 1, 0.72);
      chestWrap.position.set(-0.045, 0.41, 0);
      chestWrap.castShadow = true;
      this.torsoPivot.add(chestWrap);

      const tornFlap = new THREE.Mesh(
        this.sharedGeo('tornFlap', () => new THREE.BoxGeometry(0.18, 0.24, 0.16)),
        clothPatchMat,
      );
      tornFlap.position.set(-0.11, 0.25, 0.04);
      tornFlap.rotation.z = 0.14;
      this.torsoPivot.add(tornFlap);

      // Espirales de alambre / muelles oxidados sobresaliendo detras del hombro izquierdo (icono de Ref 1)
      const coilGeo = this.sharedGeo('backCoil', () => new THREE.TorusGeometry(0.115, 0.011, 6, 16));
      for (let c = 0; c < 4; c += 1) {
        const coil = new THREE.Mesh(coilGeo, accentRustMat);
        coil.position.set(-0.15 + c * 0.042, 0.69 + (c % 2) * 0.045, -0.09 - c * 0.014);
        coil.rotation.y = 0.55 + c * 0.14;
        coil.rotation.x = 0.32;
        this.torsoPivot.add(coil);
      }

      // Tenue nucleo oculto entre las costillas
      const core = new THREE.Mesh(
        this.sharedGeo('chestCore_sm', () => new THREE.SphereGeometry(0.045, 10, 8)),
        this.chestCoreMat,
      );
      core.position.set(0.04, 0.41, 0.06);
      this.torsoPivot.add(core);
    } else if (variant === 'vesper') {
      // Ref 2: Chaleco parcheado rasgado en verde oliva/ocre con engranajes oxidados en hombros
      const torsoRag = new THREE.Mesh(
        this.sharedGeo('vesperVest', () => new THREE.BoxGeometry(0.36, 0.36, 0.23)),
        clothRagMat,
      );
      torsoRag.position.set(0, 0.4, 0);
      torsoRag.castShadow = true;
      this.torsoPivot.add(torsoRag);

      const patchPlate = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.16, 0.22, 0.245)),
        clothPatchMat,
      );
      patchPlate.position.set(0.08, 0.42, 0.01);
      patchPlate.rotation.z = -0.08;
      this.torsoPivot.add(patchPlate);

      const core = new THREE.Mesh(
        this.sharedGeo('chestCore_sm', () => new THREE.SphereGeometry(0.045, 10, 8)),
        this.chestCoreMat,
      );
      core.position.set(0, 0.39, 0.08);
      this.torsoPivot.add(core);
    } else if (variant === 'umbra') {
      // Ref 3: Cuerpo segmentado en anillos de metal oxidado + tela mohosa + bracitos de muneca colgando del torso
      const ringSegs = [
        { y: 0.17, r: 0.165, mat: clothRagMat },
        { y: 0.29, r: 0.185, mat: endoMat },
        { y: 0.41, r: 0.205, mat: clothPatchMat },
        { y: 0.53, r: 0.185, mat: clothRagMat },
      ];
      for (const seg of ringSegs) {
        const cyl = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(seg.r, seg.r * 0.94, 0.13, 12)),
          seg.mat,
        );
        cyl.scale.set(1.02, 1, 0.85);
        cyl.position.set(0, seg.y, 0.015);
        cyl.castShadow = true;
        this.torsoPivot.add(cyl);

        const rustRim = new THREE.Mesh(
          this.trackGeo(new THREE.TorusGeometry(seg.r * 0.96, 0.013, 6, 14)),
          accentRustMat,
        );
        rustRim.rotation.x = Math.PI / 2;
        rustRim.scale.set(1.02, 0.85, 1);
        rustRim.position.set(0, seg.y + 0.058, 0.015);
        this.torsoPivot.add(rustRim);
      }

      // Dos bracitos inquietantes de muneca brotando de los costados medios (como Ref 3)
      for (const side of [-1, 1]) {
        const miniArm = new THREE.Group();
        miniArm.position.set(side * 0.19, 0.33, 0.08);
        miniArm.rotation.z = side * 0.42;
        miniArm.rotation.x = -0.35;
        const limb = new THREE.Mesh(
          this.sharedGeo('miniDollArm', () => new THREE.CylinderGeometry(0.022, 0.016, 0.18, 7)),
          porcelainMat,
        );
        limb.position.y = -0.09;
        miniArm.add(limb);
        const hand = new THREE.Mesh(
          this.sharedGeo('miniDollHand', () => new THREE.SphereGeometry(0.022, 7, 6)),
          porcelainMat,
        );
        hand.position.y = -0.185;
        miniArm.add(hand);
        this.torsoPivot.add(miniArm);
      }

      const core = new THREE.Mesh(
        this.sharedGeo('chestCore_sm', () => new THREE.SphereGeometry(0.045, 10, 8)),
        this.chestCoreMat,
      );
      core.position.set(0, 0.42, 0.12);
      this.torsoPivot.add(core);
    } else if (variant === 'skitter') {
      // Ref 4: Caja toracica esqueletica completamente expuesta con hombros de trapo desgarrado y cables colgantes
      const sternum = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.065, 0.34, 0.05)),
        endoMat,
      );
      sternum.position.set(0, 0.37, 0.105);
      sternum.castShadow = true;
      this.torsoPivot.add(sternum);

      for (const sx of [-0.18, 0.18]) {
        const ragShoulder = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.14, 0.13, 0.21)),
          clothRagMat,
        );
        ragShoulder.position.set(sx, 0.52, 0);
        ragShoulder.rotation.z = sx < 0 ? 0.22 : -0.22;
        this.torsoPivot.add(ragShoulder);
      }

      // Tanque / modulo oxidado dorsal con mangueras
      const backModule = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.18, 0.24, 0.1)),
        accentRustMat,
      );
      backModule.position.set(0, 0.42, -0.14);
      this.torsoPivot.add(backModule);

      const core = new THREE.Mesh(
        this.sharedGeo('chestCore_sm', () => new THREE.SphereGeometry(0.045, 10, 8)),
        this.chestCoreMat,
      );
      core.position.set(0, 0.37, 0.04);
      this.torsoPivot.add(core);
    } else {
      // Lumen-02: Chaleco burdeos raido desgarrado en el pecho mostrando filamento de tungsteno entre costillas
      const vestLeft = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.15, 0.4, 0.24)),
        clothRagMat,
      );
      vestLeft.position.set(-0.14, 0.41, 0);
      vestLeft.castShadow = true;
      this.torsoPivot.add(vestLeft);

      const vestRight = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.15, 0.4, 0.24)),
        clothPatchMat,
      );
      vestRight.position.set(0.14, 0.41, 0);
      vestRight.castShadow = true;
      this.torsoPivot.add(vestRight);

      // Rejilla de jaula protectora sobre foco de filamento
      const cageRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.095, 0.012, 6, 14)),
        accentRustMat,
      );
      cageRing.position.set(0, 0.42, 0.13);
      this.torsoPivot.add(cageRing);

      const bulb = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.068, 12, 10)),
        this.chestCoreMat,
      );
      bulb.position.set(0, 0.42, 0.11);
      this.torsoPivot.add(bulb);
    }

    // Hombreras / engranajes oxidados expuestos en todos los modelos
    const cogGeo = this.sharedGeo('shoulderCog', () => new THREE.CylinderGeometry(0.075, 0.075, 0.042, 10));
    for (const sx of [-0.25, 0.25]) {
      const cog = new THREE.Mesh(cogGeo, accentRustMat);
      cog.rotation.z = Math.PI / 2;
      cog.position.set(sx, 0.54, 0);
      this.torsoPivot.add(cog);

      const wireLoop = new THREE.Mesh(
        this.sharedGeo('shoulderWireLoop', () => new THREE.TorusGeometry(0.055, 0.007, 5, 10, Math.PI)),
        sx < 0 ? copperMat : cableMat,
      );
      wireLoop.position.set(sx * 0.9, 0.49, 0.06);
      wireLoop.rotation.x = 0.6;
      this.torsoPivot.add(wireLoop);
    }
  }

  private buildHeadForVariant(
    variant: AnimatronicVariant,
    porcelainMat: THREE.Material,
    endoMat: THREE.Material,
    accentRustMat: THREE.Material,
    darkSocketMat: THREE.Material,
    toothMat: THREE.Material,
    needleMat: THREE.Material,
    dreadMat: THREE.Material,
    copperMat: THREE.Material,
    cableMat: THREE.Material,
  ): void {
    if (variant === 'corvus') {
      // Ref 1: Gran mascara redonda palida agrietada, cuencas negras vacias con pupilas puntiformes, enorme sonrisa creciente
      const cranium = new THREE.Mesh(
        this.sharedGeo('corvusCranium', () => new THREE.SphereGeometry(0.185, 16, 14)),
        porcelainMat,
      );
      cranium.scale.set(1.06, 1.15, 0.92);
      cranium.position.y = 0.2;
      cranium.castShadow = true;
      this.headPivot.add(cranium);

      // Cuencas oculares negras hundidas + diminuta pupila inquietante
      const socketGeo = this.sharedGeo('corvusSocket', () => new THREE.SphereGeometry(0.046, 12, 10));
      const pupilGeo = this.sharedGeo('tinyPupil', () => new THREE.SphereGeometry(0.012, 8, 8));
      for (const ex of [-0.068, 0.068]) {
        const socket = new THREE.Mesh(socketGeo, darkSocketMat);
        socket.scale.set(1, 1.12, 0.55);
        socket.position.set(ex, 0.245, 0.142);
        this.headPivot.add(socket);

        const pupil = new THREE.Mesh(pupilGeo, this.eyeMat);
        pupil.position.set(ex, 0.245, 0.165);
        this.headPivot.add(pupil);
      }

      // Nariz sutil oscura
      const nose = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.018, 0.036, 5)),
        porcelainMat,
      );
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 0.195, 0.178);
      this.headPivot.add(nose);

      // Enorme sonrisa negra creciente en la cara (Ref 1)
      const smileVoid = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.095, 0.026, 8, 16, Math.PI)),
        darkSocketMat,
      );
      smileVoid.rotation.z = Math.PI;
      smileVoid.position.set(0, 0.165, 0.148);
      this.headPivot.add(smileVoid);

      // Mandibula inferior conectada para animacion de apertura
      this.jawPivot.position.set(0, 0.075, 0.04);
      this.headPivot.add(this.jawPivot);

      const lowerChin = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.11, 12, 10)),
        porcelainMat,
      );
      lowerChin.scale.set(1.12, 0.55, 0.78);
      lowerChin.position.set(0, -0.015, 0.07);
      this.jawPivot.add(lowerChin);

      // Dientes pequeños irregulares oscuros/hueso dentro de la sonrisa
      const toothGeo = this.sharedGeo('toothSquare', () => new THREE.BoxGeometry(0.014, 0.022, 0.012));
      for (const tx of [-0.075, -0.045, -0.015, 0.015, 0.045, 0.075]) {
        const upTooth = new THREE.Mesh(toothGeo, toothMat);
        upTooth.position.set(tx, 0.118 + Math.abs(tx) * 0.24, 0.158);
        this.headPivot.add(upTooth);

        const lowTooth = new THREE.Mesh(toothGeo, toothMat);
        lowTooth.position.set(tx, 0.015, 0.118);
        this.jawPivot.add(lowTooth);
      }
      return;
    }

    if (variant === 'vesper') {
      // Ref 2: Cabeza alargada con cicatriz vertical cosida en la frente, mejillas rosadas sucias, dientes aguja
      const skull = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.165, 16, 14)),
        porcelainMat,
      );
      skull.scale.set(0.92, 1.28, 0.98);
      skull.position.y = 0.21;
      skull.castShadow = true;
      this.headPivot.add(skull);

      // Cicatriz de sutura vertical en el centro de la frente (icono de Ref 2)
      const seam = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.012, 0.22, 0.02)),
        darkSocketMat,
      );
      seam.position.set(0, 0.28, 0.152);
      this.headPivot.add(seam);

      const stitchGeo = this.sharedGeo('stitchCross', () => new THREE.BoxGeometry(0.036, 0.008, 0.018));
      for (const sy of [0.22, 0.255, 0.29, 0.325, 0.36]) {
        const st = new THREE.Mesh(stitchGeo, needleMat);
        st.position.set(0, sy, 0.155);
        st.rotation.z = sy * 2.2;
        this.headPivot.add(st);
      }

      // Mejillas sucias sonrosadas
      for (const cx of [-0.095, 0.095]) {
        const cheek = new THREE.Mesh(
          this.sharedGeo('cheekPatch', () => new THREE.SphereGeometry(0.036, 8, 8)),
          this.shared.blushCheekMat,
        );
        cheek.scale.set(1, 0.8, 0.35);
        cheek.position.set(cx, 0.175, 0.138);
        this.headPivot.add(cheek);
      }

      // Ojos: cuenca negra + iris mecanico brillante en el derecho y pupila fina en el izquierdo
      const socketGeo = this.sharedGeo('vesperSocket', () => new THREE.SphereGeometry(0.044, 12, 10));
      for (const ex of [-0.062, 0.062]) {
        const socket = new THREE.Mesh(socketGeo, darkSocketMat);
        socket.scale.set(1, 1.08, 0.55);
        socket.position.set(ex, 0.24, 0.136);
        this.headPivot.add(socket);
      }

      const mechIris = new THREE.Mesh(
        this.sharedGeo('mechIris', () => new THREE.SphereGeometry(0.028, 10, 8)),
        this.shared.lensGlassMat,
      );
      mechIris.position.set(0.062, 0.24, 0.15);
      this.headPivot.add(mechIris);

      const pupilR = new THREE.Mesh(
        this.sharedGeo('tinyPupil', () => new THREE.SphereGeometry(0.012, 8, 8)),
        this.eyeMat,
      );
      pupilR.position.set(0.062, 0.24, 0.172);
      this.headPivot.add(pupilR);

      const pupilL = new THREE.Mesh(
        this.sharedGeo('tinyPupil', () => new THREE.SphereGeometry(0.012, 8, 8)),
        this.eyeMat,
      );
      pupilL.position.set(-0.062, 0.24, 0.16);
      this.headPivot.add(pupilL);

      // Pelos ralos desordenados arriba
      for (let h = -3; h <= 3; h += 1) {
        const wisp = new THREE.Mesh(
          this.sharedGeo('hairWisp', () => new THREE.CylinderGeometry(0.004, 0.002, 0.13, 5)),
          dreadMat,
        );
        wisp.position.set(h * 0.028, 0.41, -0.02 + Math.abs(h) * 0.01);
        wisp.rotation.z = -h * 0.2;
        wisp.rotation.x = -0.25;
        this.headPivot.add(wisp);
      }

      // Boca abierta oscura + mandibula curva articulada + hileras de dientes aguja metalicos
      const mouthVoid = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.11, 10)),
        darkSocketMat,
      );
      mouthVoid.scale.set(1, 1.1, 0.8);
      mouthVoid.position.set(0, 0.1, 0.105);
      this.headPivot.add(mouthVoid);

      this.jawPivot.position.set(0, 0.058, 0.035);
      this.headPivot.add(this.jawPivot);

      const jawRim = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.095, 12, 10)),
        porcelainMat,
      );
      jawRim.scale.set(0.95, 0.42, 0.95);
      jawRim.position.set(0, -0.018, 0.068);
      this.jawPivot.add(jawRim);

      const needleGeo = this.sharedGeo('toothNeedle', () => new THREE.ConeGeometry(0.007, 0.045, 4));
      for (const tx of [-0.056, -0.038, -0.019, 0, 0.019, 0.038, 0.056]) {
        const upNeedle = new THREE.Mesh(needleGeo, needleMat);
        upNeedle.rotation.x = Math.PI;
        upNeedle.position.set(tx, 0.124, 0.146);
        this.headPivot.add(upNeedle);

        const lowNeedle = new THREE.Mesh(needleGeo, needleMat);
        lowNeedle.position.set(tx, 0.012, 0.125);
        this.jawPivot.add(lowNeedle);
      }
      return;
    }

    if (variant === 'umbra') {
      // Ref 3: Cara palida de muneca, mejillas rosadas, rastas grises colgando, ojos dispares, mandibula doble enorme
      const mask = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.175, 16, 14)),
        porcelainMat,
      );
      mask.scale.set(1.02, 1.14, 0.94);
      mask.position.y = 0.21;
      mask.castShadow = true;
      this.headPivot.add(mask);

      // Cejas arqueadas oscuras
      for (const bx of [-0.065, 0.065]) {
        const brow = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.068, 0.016, 0.02)),
          darkSocketMat,
        );
        brow.position.set(bx, 0.305, 0.152);
        brow.rotation.z = bx < 0 ? 0.22 : -0.22;
        this.headPivot.add(brow);
      }

      // Mejillas circulares rosadas desgastadas
      for (const cx of [-0.105, 0.105]) {
        const cheek = new THREE.Mesh(
          this.sharedGeo('cheekPatch', () => new THREE.SphereGeometry(0.036, 8, 8)),
          this.shared.blushCheekMat,
        );
        cheek.scale.set(1.05, 0.95, 0.35);
        cheek.position.set(cx, 0.185, 0.145);
        this.headPivot.add(cheek);
      }

      // Ojo izquierdo (perspectiva del observador): cuenca negra honda con anillo blanco diminuto
      const leftSocket = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.048, 12, 10)),
        darkSocketMat,
      );
      leftSocket.scale.set(1, 1.06, 0.52);
      leftSocket.position.set(-0.068, 0.245, 0.145);
      this.headPivot.add(leftSocket);

      const leftRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.015, 0.004, 6, 12)),
        this.eyeMat,
      );
      leftRing.position.set(-0.068, 0.245, 0.168);
      this.headPivot.add(leftRing);

      // Ojo derecho: globo palido vidrioso con pupila negra central
      const rightSocket = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.046, 12, 10)),
        darkSocketMat,
      );
      rightSocket.scale.set(1, 1.02, 0.52);
      rightSocket.position.set(0.068, 0.245, 0.142);
      this.headPivot.add(rightSocket);

      const rightOrb = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.034, 10, 8)),
        this.shared.lensGlassMat,
      );
      rightOrb.position.set(0.068, 0.245, 0.156);
      this.headPivot.add(rightOrb);

      const rightPupil = new THREE.Mesh(
        this.sharedGeo('tinyPupil', () => new THREE.SphereGeometry(0.012, 8, 8)),
        darkSocketMat,
      );
      rightPupil.position.set(0.068, 0.245, 0.184);
      this.headPivot.add(rightPupil);

      // Rastas/mechas gruesas grises colgando desde las sienes a ambos lados
      this.buildDreadlocks(dreadMat, 0.162, 0.285, 0.25);

      // Boca enorme abierta + cables colgantes internos + doble fila de colmillos
      const throat = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.09, 0.085, 0.14, 10)),
        darkSocketMat,
      );
      throat.scale.set(1, 1, 0.85);
      throat.position.set(0, 0.105, 0.095);
      this.headPivot.add(throat);

      for (const wx of [-0.036, 0, 0.036]) {
        const mouthWire = new THREE.Mesh(
          this.sharedGeo('mouthWire', () => new THREE.CylinderGeometry(0.004, 0.004, 0.11, 5)),
          copperMat,
        );
        mouthWire.position.set(wx, 0.1, 0.13);
        mouthWire.rotation.z = wx * 1.4;
        this.headPivot.add(mouthWire);
      }

      this.jawPivot.position.set(0, 0.065, 0.03);
      this.headPivot.add(this.jawPivot);

      const lowerJaw = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.105, 12, 10)),
        porcelainMat,
      );
      lowerJaw.scale.set(1.02, 0.54, 0.88);
      lowerJaw.position.set(0, -0.022, 0.062);
      this.jawPivot.add(lowerJaw);

      const fangGeo = this.sharedGeo('toothCone', () => new THREE.ConeGeometry(0.011, 0.042, 4));
      for (const tx of [-0.064, -0.038, -0.013, 0.013, 0.038, 0.064]) {
        const uf = new THREE.Mesh(fangGeo, toothMat);
        uf.rotation.x = Math.PI;
        uf.position.set(tx, 0.138, 0.155);
        this.headPivot.add(uf);

        const lf = new THREE.Mesh(fangGeo, toothMat);
        lf.position.set(tx, 0.01, 0.125);
        this.jawPivot.add(lf);
      }
      return;
    }

    if (variant === 'skitter') {
      // Ref 4: Craneo esqueletico con fosa nasal oscura, un ojo lente metalico grande, cuenca izquierda negra con pestañas de alambre y rastas
      const skullTop = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.16, 14, 12)),
        porcelainMat,
      );
      skullTop.scale.set(0.95, 1.15, 0.98);
      skullTop.position.y = 0.225;
      skullTop.castShadow = true;
      this.headPivot.add(skullTop);

      // Pomulos esqueleticos marcados
      const cheekBone = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.26, 0.085, 0.16)),
        porcelainMat,
      );
      cheekBone.position.set(0, 0.16, 0.08);
      this.headPivot.add(cheekBone);

      // Cavidad nasal oscura triangular
      const noseHole = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.022, 0.048, 3)),
        darkSocketMat,
      );
      noseHole.position.set(0, 0.185, 0.162);
      this.headPivot.add(noseHole);

      // Ojo izquierdo (en pantalla izq): gran lente de camara mecanico brillante (Ref 4)
      const camHousing = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.06, 14)),
        accentRustMat,
      );
      camHousing.rotation.x = Math.PI / 2;
      camHousing.position.set(-0.066, 0.245, 0.148);
      this.headPivot.add(camHousing);

      const camGlass = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.036, 12, 10)),
        this.shared.lensGlassMat,
      );
      camGlass.position.set(-0.066, 0.245, 0.165);
      this.headPivot.add(camGlass);

      const camDot = new THREE.Mesh(
        this.sharedGeo('tinyPupil', () => new THREE.SphereGeometry(0.012, 8, 8)),
        this.eyeMat,
      );
      camDot.position.set(-0.066, 0.245, 0.194);
      this.headPivot.add(camDot);

      // Ojo derecho: cuenca negra profunda con alambres/pestañas colgando hacia abajo (Ref 4)
      const emptySocket = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.048, 12, 10)),
        darkSocketMat,
      );
      emptySocket.scale.set(1, 1.08, 0.55);
      emptySocket.position.set(0.068, 0.245, 0.14);
      this.headPivot.add(emptySocket);

      const emptyPupil = new THREE.Mesh(
        this.sharedGeo('tinyPupil', () => new THREE.SphereGeometry(0.012, 8, 8)),
        this.eyeMat,
      );
      emptyPupil.position.set(0.068, 0.245, 0.162);
      this.headPivot.add(emptyPupil);

      for (const lx of [0.042, 0.058, 0.076, 0.092]) {
        const lashWire = new THREE.Mesh(
          this.sharedGeo('lashWire', () => new THREE.CylinderGeometry(0.003, 0.002, 0.075, 4)),
          cableMat,
        );
        lashWire.position.set(lx, 0.185, 0.158);
        lashWire.rotation.z = (lx - 0.068) * 3.8;
        this.headPivot.add(lashWire);
      }

      // Rastas enredadas cayendo desde las sienes por ambos lados
      this.buildDreadlocks(dreadMat, 0.15, 0.285, 0.23);

      // Mandibula esqueletica curva + cavidad bucal oscura + dentadura irregular
      const skMouthVoid = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.072, 0.068, 0.09, 10)),
        darkSocketMat,
      );
      skMouthVoid.position.set(0, 0.095, 0.095);
      this.headPivot.add(skMouthVoid);

      const upperGum = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.092, 0.088, 0.036, 10)),
        porcelainMat,
      );
      upperGum.scale.set(1, 1, 0.85);
      upperGum.position.set(0, 0.12, 0.098);
      this.headPivot.add(upperGum);

      this.jawPivot.position.set(0, 0.072, 0.03);
      this.headPivot.add(this.jawPivot);

      const skJaw = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.092, 10, 8)),
        porcelainMat,
      );
      skJaw.scale.set(0.96, 0.44, 0.94);
      skJaw.position.set(0, -0.02, 0.068);
      this.jawPivot.add(skJaw);

      const toothGeo = this.sharedGeo('toothSquare', () => new THREE.BoxGeometry(0.014, 0.022, 0.012));
      for (const tx of [-0.056, -0.034, -0.011, 0.011, 0.034, 0.056]) {
        const ut = new THREE.Mesh(toothGeo, toothMat);
        ut.position.set(tx, 0.096, 0.145);
        this.headPivot.add(ut);

        const lt = new THREE.Mesh(toothGeo, toothMat);
        lt.position.set(tx, 0.008, 0.126);
        this.jawPivot.add(lt);
      }
      return;
    }

    // Lumen-02: Mascara ovalada dividida de porcelana agrietada, bocinas oxidadas laterales, lagrimales negros y sonrisa cosida
    const lumenMask = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.17, 16, 14)),
      porcelainMat,
    );
    lumenMask.scale.set(0.98, 1.16, 0.94);
    lumenMask.position.y = 0.21;
    lumenMask.castShadow = true;
    this.headPivot.add(lumenMask);

    for (const ex of [-0.066, 0.066]) {
      const socket = new THREE.Mesh(
        this.sharedGeo('corvusSocket', () => new THREE.SphereGeometry(0.046, 12, 10)),
        darkSocketMat,
      );
      socket.scale.set(1, 1.06, 0.55);
      socket.position.set(ex, 0.24, 0.14);
      this.headPivot.add(socket);

      const iris = new THREE.Mesh(
        this.sharedGeo('lumenIris', () => new THREE.SphereGeometry(0.02, 10, 8)),
        this.eyeMat,
      );
      iris.position.set(ex, 0.24, 0.16);
      this.headPivot.add(iris);

      // Lagrimales negros verticales
      const tear = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.016, 0.075, 0.014)),
        darkSocketMat,
      );
      tear.position.set(ex, 0.175, 0.15);
      this.headPivot.add(tear);
    }

    // Bocinas acusticas oxidadas con alambres en ambos lados
    for (const hx of [-0.185, 0.185]) {
      const horn = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.075, 0.13, 12, 1, true)),
        accentRustMat,
      );
      horn.rotation.z = hx < 0 ? Math.PI / 2 : -Math.PI / 2;
      horn.position.set(hx, 0.21, 0.02);
      this.headPivot.add(horn);
    }

    this.jawPivot.position.set(0, 0.07, 0.04);
    this.headPivot.add(this.jawPivot);

    const lumenJaw = new THREE.Mesh(
      this.sharedGeo('jawMesh', () => new THREE.BoxGeometry(0.18, 0.052, 0.14)),
      endoMat,
    );
    lumenJaw.position.set(0, -0.02, 0.07);
    this.jawPivot.add(lumenJaw);

    const toothGeo = this.sharedGeo('toothNeedle', () => new THREE.ConeGeometry(0.007, 0.045, 4));
    for (const tx of [-0.056, -0.028, 0, 0.028, 0.056]) {
      const lt = new THREE.Mesh(toothGeo, needleMat);
      lt.position.set(tx, 0.012, 0.126);
      this.jawPivot.add(lt);
    }
  }

  private buildDreadlocks(
    dreadMat: THREE.Material,
    sideOffset: number,
    topY: number,
    length: number,
  ): void {
    const strandGeo = this.sharedGeo(
      `dread_${length}`,
      () => new THREE.CylinderGeometry(0.014, 0.01, length, 6),
    );
    const zOffsets = [-0.075, -0.025, 0.025, 0.07];
    for (const side of [-1, 1]) {
      zOffsets.forEach((zo, idx) => {
        const strand = new THREE.Mesh(strandGeo, dreadMat);
        strand.position.set(side * (sideOffset + (idx % 2) * 0.018), topY - length * 0.45, zo);
        strand.rotation.z = side * (0.18 + idx * 0.045);
        strand.rotation.x = (idx - 1.5) * 0.08;
        this.headPivot.add(strand);
      });
    }
  }

  private buildLeg(
    hipX: number,
    legScale: number,
    endoMat: THREE.Material,
    clothMat: THREE.Material,
    accentMat: THREE.Material,
    cableMat: THREE.Material,
  ): { hip: THREE.Group; knee: THREE.Group } {
    const hip = new THREE.Group();
    hip.position.set(hipX, -0.04, 0);

    const thighLen = 0.38 * legScale;
    const thighEndo = new THREE.Mesh(
      this.sharedGeo(`thighEndo_${thighLen}`, () => new THREE.CylinderGeometry(0.042, 0.036, thighLen, 8)),
      endoMat,
    );
    thighEndo.position.y = -thighLen * 0.5;
    thighEndo.castShadow = true;
    hip.add(thighEndo);

    // Envoltura textil rasgada parcial en el muslo
    const thighRag = new THREE.Mesh(
      this.sharedGeo(`thighRag_${thighLen}`, () => new THREE.CylinderGeometry(0.068, 0.054, thighLen * 0.65, 8)),
      clothMat,
    );
    thighRag.position.y = -thighLen * 0.38;
    hip.add(thighRag);

    const kneeY = -thighLen - 0.03;
    const kneeCog = new THREE.Mesh(
      this.sharedGeo('kneeCog', () => new THREE.CylinderGeometry(0.056, 0.056, 0.045, 10)),
      accentMat,
    );
    kneeCog.rotation.z = Math.PI / 2;
    kneeCog.position.y = kneeY;
    hip.add(kneeCog);

    const knee = new THREE.Group();
    knee.position.set(0, kneeY, 0);
    hip.add(knee);

    const shinLen = 0.35 * legScale;
    const shinEndo = new THREE.Mesh(
      this.sharedGeo(`shinPiston_${shinLen}`, () => new THREE.CylinderGeometry(0.034, 0.028, shinLen, 8)),
      endoMat,
    );
    shinEndo.position.y = -shinLen * 0.5;
    knee.add(shinEndo);

    const shinWire = new THREE.Mesh(
      this.sharedGeo(`shinWire_${shinLen}`, () => new THREE.CylinderGeometry(0.008, 0.008, shinLen * 0.9, 5)),
      cableMat,
    );
    shinWire.position.set(0.032, -shinLen * 0.5, 0.015);
    knee.add(shinWire);

    // Pie metalico con dedos/garras apoyado exactamente en y = 0
    const footY = -shinLen - 0.03;
    const foot = new THREE.Mesh(
      this.sharedGeo('endoFoot', () => new THREE.BoxGeometry(0.11, 0.055, 0.21)),
      endoMat,
    );
    foot.position.set(0, footY, 0.045);
    knee.add(foot);

    return { hip, knee };
  }

  private buildSpiderStrut(
    hipX: number,
    endoMat: THREE.Material,
    accentMat: THREE.Material,
    needleMat: THREE.Material,
  ): THREE.Group {
    const strut = new THREE.Group();
    strut.position.set(hipX, -0.02, -0.06);

    const upper = new THREE.Mesh(
      this.sharedGeo('spiderUpper', () => new THREE.CylinderGeometry(0.024, 0.02, 0.42, 7)),
      endoMat,
    );
    upper.rotation.z = hipX < 0 ? 0.85 : -0.85;
    upper.rotation.x = -0.32;
    upper.position.set(hipX < 0 ? -0.15 : 0.15, -0.04, -0.08);
    strut.add(upper);

    const gear = new THREE.Mesh(
      this.sharedGeo('spiderGear', () => new THREE.CylinderGeometry(0.046, 0.046, 0.03, 10)),
      accentMat,
    );
    gear.rotation.z = Math.PI / 2;
    gear.position.set(hipX < 0 ? -0.3 : 0.3, -0.12, -0.15);
    strut.add(gear);

    const lower = new THREE.Mesh(
      this.sharedGeo('spiderLower', () => new THREE.CylinderGeometry(0.02, 0.008, 0.62, 7)),
      needleMat,
    );
    lower.rotation.z = hipX < 0 ? -0.14 : 0.14;
    lower.position.set(hipX < 0 ? -0.34 : 0.34, -0.41, -0.17);
    strut.add(lower);

    return strut;
  }

  private buildArm(
    shoulderX: number,
    side: 'left' | 'right',
    endoMat: THREE.Material,
    clothMat: THREE.Material,
    accentMat: THREE.Material,
    needleMat: THREE.Material,
    cableMat: THREE.Material,
    variant: AnimatronicVariant,
  ): { shoulder: THREE.Group; elbow: THREE.Group } {
    const shoulder = new THREE.Group();
    shoulder.position.set(shoulderX, 0.54, 0);

    const armLen = variant === 'umbra' || variant === 'corvus' ? 0.38 : 0.34;
    const upperEndo = new THREE.Mesh(
      this.sharedGeo(`upperEndo_${armLen}`, () => new THREE.CylinderGeometry(0.032, 0.026, armLen, 8)),
      endoMat,
    );
    upperEndo.position.y = -armLen / 2;
    upperEndo.castShadow = true;
    shoulder.add(upperEndo);

    // Manga rota parcial en la parte superior del brazo
    const sleeveRag = new THREE.Mesh(
      this.sharedGeo('sleeveRag', () => new THREE.CylinderGeometry(0.056, 0.046, 0.18, 8)),
      clothMat,
    );
    sleeveRag.position.y = -0.1;
    shoulder.add(sleeveRag);

    const armWire = new THREE.Mesh(
      this.sharedGeo('armWire', () => new THREE.CylinderGeometry(0.006, 0.006, armLen * 0.92, 5)),
      cableMat,
    );
    armWire.position.set(side === 'left' ? -0.028 : 0.028, -armLen * 0.5, 0.02);
    shoulder.add(armWire);

    const elbowJoint = new THREE.Mesh(
      this.sharedGeo('elbowJoint', () => new THREE.CylinderGeometry(0.04, 0.04, 0.038, 10)),
      accentMat,
    );
    elbowJoint.rotation.z = Math.PI / 2;
    elbowJoint.position.y = -armLen - 0.02;
    shoulder.add(elbowJoint);

    const elbow = new THREE.Group();
    elbow.position.set(0, -armLen - 0.02, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(
      this.sharedGeo('forearm', () => new THREE.CylinderGeometry(0.028, 0.022, 0.31, 8)),
      endoMat,
    );
    forearm.position.y = -0.155;
    elbow.add(forearm);

    const palm = new THREE.Mesh(
      this.sharedGeo('palm', () => new THREE.BoxGeometry(0.072, 0.075, 0.05)),
      accentMat,
    );
    palm.position.y = -0.32;
    elbow.add(palm);

    // Garfio asimetrico en brazo izquierdo de Corvus-07 (como Ref 1)
    if (variant === 'corvus' && side === 'left') {
      const hook = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.075, 0.012, 6, 12, Math.PI * 1.15)),
        needleMat,
      );
      hook.rotation.y = Math.PI / 2;
      hook.rotation.z = -0.4;
      hook.position.set(0, -0.39, 0.03);
      elbow.add(hook);
      return { shoulder, elbow };
    }

    // Largas garras aguja metalicas abiertas (Refs 1, 2, 4)
    const clawLen = variant === 'corvus' || variant === 'vesper' ? 0.19 : 0.14;
    const clawGeo = this.sharedGeo(
      `needleClaw_${clawLen}`,
      () => new THREE.ConeGeometry(0.011, clawLen, 5),
    );
    const fingerXs = [-0.028, 0, 0.028];
    fingerXs.forEach((fx, idx) => {
      const claw = new THREE.Mesh(clawGeo, needleMat);
      claw.rotation.x = Math.PI;
      claw.rotation.z = (idx - 1) * 0.22;
      claw.position.set(fx * 1.25, -0.355 - clawLen * 0.45, 0.012);
      elbow.add(claw);
    });

    return { shoulder, elbow };
  }

  private sharedGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
    return this.shared.getGeometry(key, factory);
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

    // Iluminacion inquietante de pupilas puntiformes y nucleo toracico segun estado
    if (inDarkness && !isAttacking) {
      this.eyeMat.emissiveIntensity = 0;
      this.chestCoreMat.emissiveIntensity = 0;
    } else if (isAttacking) {
      this.eyeMat.emissive.setHex(0xff241c);
      this.eyeMat.emissiveIntensity = 4.6 + Math.sin(elapsed * 45) * 1.2;
      this.chestCoreMat.emissive.setHex(0xff2b14);
      this.chestCoreMat.emissiveIntensity = 2.6;
    } else if (isAtDoor) {
      this.eyeMat.emissive.setHex(0xff3026);
      this.eyeMat.emissiveIntensity = 3.2;
      this.chestCoreMat.emissive.setHex(0xd93514);
      this.chestCoreMat.emissiveIntensity = 1.4;
    } else if (isFrozen) {
      this.eyeMat.emissive.setHex(this.palette.eyeEmissive);
      this.eyeMat.emissiveIntensity = 0.85 + (Math.sin(elapsed * 52) > 0.25 ? 1.1 : 0.15);
      this.chestCoreMat.emissive.setHex(this.palette.coreEmissive);
      this.chestCoreMat.emissiveIntensity = 0.45;
    } else if (isLured && this.variant === 'lumen') {
      this.eyeMat.emissive.setHex(0xffe670);
      this.eyeMat.emissiveIntensity = 3.6 + Math.sin(elapsed * 16) * 0.9;
      this.chestCoreMat.emissive.setHex(0xffcc33);
      this.chestCoreMat.emissiveIntensity = 3.2 + Math.sin(elapsed * 14) * 0.8;
    } else {
      this.eyeMat.emissive.setHex(this.palette.eyeEmissive);
      this.eyeMat.emissiveIntensity = 1.75 + Math.sin(elapsed * 3.1) * 0.3;
      this.chestCoreMat.emissive.setHex(this.palette.coreEmissive);
      this.chestCoreMat.emissiveIntensity = this.variant === 'lumen' ? 1.55 : 0.4;
    }

    if (isFrozen) {
      const jitter = Math.sin(elapsed * 58) * (this.variant === 'umbra' ? 0.025 : 0.014);
      this.headPivot.rotation.z = (this.variant === 'umbra' || this.variant === 'corvus' ? 0.36 : 0.18) + jitter;
      this.headPivot.rotation.y = jitter * 0.8;
      this.jawPivot.rotation.x = this.variant === 'umbra' ? 0.32 : 0.2;
      return;
    }

    if (isAttacking) {
      const shake = Math.sin(elapsed * 48);
      const fastShake = Math.sin(elapsed * 72);
      const lunge = Math.cos(elapsed * 32);

      if (this.variant === 'vesper') {
        this.pelvisPivot.position.y = 0.88 + Math.abs(lunge) * 0.06;
        this.torsoPivot.rotation.x = 0.28;
        this.torsoPivot.rotation.y = fastShake * 0.22;
        this.headPivot.rotation.x = -0.22 + fastShake * 0.14;
        this.headPivot.rotation.y = shake * 0.22;
        this.headPivot.rotation.z = fastShake * 0.44;
        this.jawPivot.rotation.x = 0.78 + Math.abs(fastShake) * 0.18;
        this.leftShoulderPivot.rotation.x = -1.72 + lunge * 0.35;
        this.rightShoulderPivot.rotation.x = -1.2 - lunge * 0.35;
        this.leftShoulderPivot.rotation.z = -0.34;
        this.rightShoulderPivot.rotation.z = 0.34;
        this.leftElbowPivot.rotation.x = -0.5;
        this.rightElbowPivot.rotation.x = -0.25;
      } else if (this.variant === 'umbra') {
        this.pelvisPivot.position.y = 0.94 + Math.abs(shake) * 0.02;
        this.torsoPivot.rotation.x = 0.18;
        this.torsoPivot.rotation.y = Math.sin(elapsed * 22) * 0.08;
        this.headPivot.rotation.x = -0.04 + fastShake * 0.07;
        this.headPivot.rotation.y = fastShake * 0.09;
        this.headPivot.rotation.z = 0.56 + fastShake * 0.12;
        this.jawPivot.rotation.x = 0.92 + Math.abs(shake) * 0.1;
        this.leftShoulderPivot.rotation.x = -1.58 + fastShake * 0.12;
        this.rightShoulderPivot.rotation.x = -1.58 - fastShake * 0.12;
        this.leftShoulderPivot.rotation.z = -0.28;
        this.rightShoulderPivot.rotation.z = 0.28;
        this.leftElbowPivot.rotation.x = -0.15;
        this.rightElbowPivot.rotation.x = -0.15;
      } else if (this.variant === 'skitter') {
        this.pelvisPivot.position.y = 0.84 + Math.abs(fastShake) * 0.08;
        this.torsoPivot.rotation.x = 0.34;
        this.torsoPivot.rotation.y = lunge * 0.18;
        this.headPivot.rotation.x = -0.22 + fastShake * 0.12;
        this.headPivot.rotation.y = Math.cos(elapsed * 54) * 0.16;
        this.headPivot.rotation.z = fastShake * 0.24;
        this.jawPivot.rotation.x = 0.4 + Math.abs(fastShake) * 0.48;
        this.leftShoulderPivot.rotation.x = -1.42 + fastShake * 0.35;
        this.rightShoulderPivot.rotation.x = -1.42 - fastShake * 0.35;
        this.leftShoulderPivot.rotation.z = -0.42 + shake * 0.18;
        this.rightShoulderPivot.rotation.z = 0.42 - shake * 0.18;
        this.leftElbowPivot.rotation.x = -0.65;
        this.rightElbowPivot.rotation.x = -0.65;
      } else if (this.variant === 'lumen') {
        this.eyeMat.emissive.setHex(0xffffff);
        this.eyeMat.emissiveIntensity = 5.2 + Math.sin(elapsed * 60) * 1.4;
        this.chestCoreMat.emissive.setHex(0xffdd44);
        this.chestCoreMat.emissiveIntensity = 4.6;
        this.pelvisPivot.position.y = this.palette.pelvisBaseY + Math.abs(lunge) * 0.04;
        this.torsoPivot.rotation.x = 0.14;
        this.torsoPivot.rotation.y = Math.sin(elapsed * 28) * 0.22;
        this.headPivot.rotation.x = -0.1 + shake * 0.08;
        this.headPivot.rotation.y = Math.sin(elapsed * 34) * 0.26;
        this.headPivot.rotation.z = shake * 0.16;
        this.jawPivot.rotation.x = 0.66 + Math.abs(shake) * 0.18;
        this.leftShoulderPivot.rotation.x = -1.38;
        this.rightShoulderPivot.rotation.x = -1.38;
        this.leftShoulderPivot.rotation.z = -0.56 + Math.abs(lunge) * 0.25;
        this.rightShoulderPivot.rotation.z = 0.56 - Math.abs(lunge) * 0.25;
        this.leftElbowPivot.rotation.x = -0.46;
        this.rightElbowPivot.rotation.x = -0.46;
      } else {
        this.pelvisPivot.position.y = this.palette.pelvisBaseY + Math.abs(shake) * 0.05;
        this.torsoPivot.rotation.x = 0.26;
        this.torsoPivot.rotation.y = shake * 0.14;
        this.headPivot.rotation.x = -0.14 + shake * 0.11;
        this.headPivot.rotation.y = Math.cos(elapsed * 42) * 0.15;
        this.headPivot.rotation.z = 0.28 + shake * 0.18;
        this.jawPivot.rotation.x = 0.72 + Math.abs(shake) * 0.16;
        this.leftShoulderPivot.rotation.x = -1.52 + shake * 0.18;
        this.rightShoulderPivot.rotation.x = -1.52 - shake * 0.18;
        this.leftShoulderPivot.rotation.z = -0.22;
        this.rightShoulderPivot.rotation.z = 0.22;
        this.leftElbowPivot.rotation.x = -0.35;
        this.rightElbowPivot.rotation.x = -0.35;
      }
      return;
    }

    // Animaciones inquietantes diferenciadas segun variante
    const isSkitter = this.variant === 'skitter';
    const isUmbra = this.variant === 'umbra';
    const isVesper = this.variant === 'vesper';
    const isLumen = this.variant === 'lumen';

    const idleBreath = Math.sin(elapsed * (isSkitter || isVesper ? 2.9 : 1.7));
    const twitchGate =
      Math.sin(elapsed * (isUmbra ? 1.3 : 0.85)) > 0.88
        ? Math.sin(elapsed * 38) * (isUmbra ? 0.18 : 0.12)
        : 0;
    const idleHeadY = isLumen
      ? Math.sin(elapsed * 1.45) * (isLured ? 0.42 : 0.28)
      : Math.sin(elapsed * 0.7) * 0.18 + twitchGate;
    // Cabeza quebrada/inclinada inquietantemente como en las imagenes de referencia
    const baseTiltZ = isUmbra ? 0.32 : this.variant === 'corvus' ? 0.24 : isVesper ? -0.18 : 0.08;
    const idleHeadZ = baseTiltZ + Math.sin(elapsed * 0.45) * 0.07 + (isAtDoor ? 0.16 : 0);
    const idleJaw = isAtDoor
      ? 0.46 + Math.sin(elapsed * 6) * 0.08
      : isVesper || isUmbra
        ? 0.26 + Math.abs(Math.sin(elapsed * 2.4)) * 0.14
        : 0.1 + Math.max(0, Math.sin(elapsed * 1.2)) * 0.14;

    const stride = Math.sin(this.walkCyclePhase);
    const strideCos = Math.cos(this.walkCyclePhase);
    const walkBob = Math.abs(strideCos) * (isSkitter || isVesper ? 0.055 : 0.042);

    const strideAmp = isSkitter || isVesper ? 0.58 : 0.5;
    const wLeftHipX = stride * strideAmp;
    const wRightHipX = -stride * strideAmp;
    const wLeftKneeX = Math.max(0, -strideCos) * 0.68;
    const wRightKneeX = Math.max(0, strideCos) * 0.68;

    const wLeftShoulderX = -stride * 0.52;
    const wRightShoulderX = stride * 0.52;
    const wElbowX = isSkitter || isVesper ? -0.64 : -0.44;

    const b = this.walkBlend;

    this.pelvisPivot.position.y =
      this.palette.pelvisBaseY + (1 - b) * (idleBreath * 0.012) + b * walkBob;
    this.pelvisPivot.rotation.y = b * (stride * (isSkitter ? 0.14 : 0.08));
    this.pelvisPivot.rotation.z = b * (strideCos * 0.045);

    const torsoLean = isVesper ? 0.34 : isSkitter ? 0.22 : isUmbra ? 0.18 : 0.12;
    this.torsoPivot.rotation.x =
      (1 - b) * (isAtDoor ? torsoLean + 0.14 : torsoLean + idleBreath * 0.025) + b * (torsoLean + 0.1);
    this.torsoPivot.rotation.y =
      (1 - b) * (Math.sin(elapsed * 0.55) * 0.06) + b * (-stride * 0.1);
    this.torsoPivot.rotation.z =
      (1 - b) * (Math.cos(elapsed * 0.65) * 0.035) + b * (-strideCos * 0.04);

    this.headPivot.rotation.x =
      (1 - b) * (isAtDoor ? -0.1 : isVesper ? -0.22 : 0.03 * idleBreath) + b * -0.1;
    this.headPivot.rotation.y = (1 - b) * idleHeadY + b * (stride * 0.08);
    this.headPivot.rotation.z = (1 - b) * idleHeadZ + b * (baseTiltZ * 0.6 + Math.sin(elapsed * 2.1) * 0.05);
    this.jawPivot.rotation.x = (1 - b) * idleJaw + b * (0.24 + Math.abs(stride) * 0.1);

    this.leftHipPivot.rotation.x = b * wLeftHipX;
    this.rightHipPivot.rotation.x = b * wRightHipX;
    this.leftKneePivot.rotation.x = b * wLeftKneeX;
    this.rightKneePivot.rotation.x = b * wRightKneeX;

    if (this.rearLeftLegPivot && this.rearRightLegPivot) {
      this.rearLeftLegPivot.rotation.x = b * (-stride * 0.35);
      this.rearRightLegPivot.rotation.x = b * (stride * 0.35);
    }

    // Brazos caidos asimetricos con garras abiertas
    const armRestL = this.variant === 'corvus' ? -0.28 : isVesper ? -0.52 : -0.22;
    const armRestR = this.variant === 'corvus' ? -0.45 : isVesper ? -0.52 : -0.18;
    this.leftShoulderPivot.rotation.x =
      (1 - b) * (armRestL + idleBreath * 0.04 - (isAtDoor ? 0.38 : 0)) + b * wLeftShoulderX;
    this.rightShoulderPivot.rotation.x =
      (1 - b) * (armRestR - idleBreath * 0.04 - (isAtDoor ? 0.38 : 0)) + b * wRightShoulderX;
    this.leftShoulderPivot.rotation.z = isSkitter || isVesper ? -0.26 : -0.14;
    this.rightShoulderPivot.rotation.z = isSkitter || isVesper ? 0.26 : 0.14;

    this.leftElbowPivot.rotation.x =
      (1 - b) * (this.variant === 'corvus' ? -0.68 : -0.46) + b * (wElbowX - Math.max(0, stride) * 0.15);
    this.rightElbowPivot.rotation.x =
      (1 - b) * (this.variant === 'corvus' ? -0.32 : -0.46) + b * (wElbowX - Math.max(0, -stride) * 0.15);
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const mat of this.materials) {
      mat.dispose();
    }
    if (this.ownsShared) {
      this.shared.dispose();
    }
  }
}
