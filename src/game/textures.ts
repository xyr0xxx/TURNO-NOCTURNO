import * as THREE from 'three';

export interface ProceduralTextureSet {
  floorColor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  wallColor: THREE.CanvasTexture;
  wallBump: THREE.CanvasTexture;
  metalColor: THREE.CanvasTexture;
  metalRoughness: THREE.CanvasTexture;
  deskColor: THREE.CanvasTexture;
  deskBump: THREE.CanvasTexture;
  curtainColor: THREE.CanvasTexture;
  curtainBump: THREE.CanvasTexture;
  bathTileColor: THREE.CanvasTexture;
  bathTileBump: THREE.CanvasTexture;
  ventColor: THREE.CanvasTexture;
  posterCelebrate: THREE.CanvasTexture;
  posterRules: THREE.CanvasTexture;
  monitorScreen: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  porcelainColor: THREE.CanvasTexture;
  tatteredClothColor: THREE.CanvasTexture;
  rustedEndoColor: THREE.CanvasTexture;
  setAnisotropy: (cap: number) => void;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to acquire 2D context for procedural texture');
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  options: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    anisotropy?: number;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (options.repeatX !== undefined && options.repeatY !== undefined) {
    tex.repeat.set(options.repeatX, options.repeatY);
  }
  if (options.anisotropy) {
    tex.anisotropy = Math.max(1, options.anisotropy);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const created: THREE.CanvasTexture[] = [];
  const anisoTracked: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture, trackAniso = true): THREE.CanvasTexture => {
    created.push(t);
    if (trackAniso) anisoTracked.push(t);
    return t;
  };

  // 1. Grimy Checkered Floor
  const [floorCanvas, fCtx] = makeCanvas(512, 512);
  const tile = 128;
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      const dark = (x + y) % 2 === 0;
      fCtx.fillStyle = dark ? '#181a1f' : '#a8a293';
      fCtx.fillRect(x * tile, y * tile, tile, tile);
      fCtx.strokeStyle = '#0e0f12';
      fCtx.lineWidth = 4;
      fCtx.strokeRect(x * tile, y * tile, tile, tile);
    }
  }
  for (let i = 0; i < 450; i += 1) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const r = 2 + Math.random() * 14;
    fCtx.fillStyle = `rgba(18, 16, 14, ${0.03 + Math.random() * 0.08})`;
    fCtx.beginPath();
    fCtx.arc(gx, gy, r, 0, Math.PI * 2);
    fCtx.fill();
  }
  const floorColor = track(
    configureTexture(floorCanvas, { srgb: true, repeatX: 10, repeatY: 10, anisotropy: maxAnisotropy }),
  );

  const [floorRoughCanvas, frCtx] = makeCanvas(256, 256);
  frCtx.fillStyle = '#999999';
  frCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 300; i += 1) {
    const v = 90 + Math.floor(Math.random() * 110);
    frCtx.fillStyle = `rgb(${v},${v},${v})`;
    frCtx.fillRect(Math.random() * 256, Math.random() * 256, 8 + Math.random() * 18, 8 + Math.random() * 18);
  }
  const floorRoughness = track(
    configureTexture(floorRoughCanvas, { srgb: false, repeatX: 10, repeatY: 10, anisotropy: maxAnisotropy }),
  );

  // 2. Industrial Wall Panel + Classic Checkered Trim Stripe
  const [wallCanvas, wCtx] = makeCanvas(512, 512);
  wCtx.fillStyle = '#2d3138';
  wCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i += 1) {
    const tone = 36 + Math.floor(Math.random() * 26);
    wCtx.fillStyle = `rgba(${tone},${tone + 2},${tone + 5},0.16)`;
    wCtx.fillRect(Math.random() * 512, Math.random() * 512, 4 + Math.random() * 16, 4 + Math.random() * 16);
  }
  wCtx.fillStyle = '#5c1414';
  wCtx.fillRect(0, 300, 512, 14);
  const stripeSize = 32;
  for (let i = 0; i < 16; i += 1) {
    wCtx.fillStyle = i % 2 === 0 ? '#111317' : '#b7b2a4';
    wCtx.fillRect(i * stripeSize, 314, stripeSize, 28);
    wCtx.fillStyle = i % 2 === 1 ? '#111317' : '#b7b2a4';
    wCtx.fillRect(i * stripeSize, 342, stripeSize, 28);
  }
  wCtx.fillStyle = '#5c1414';
  wCtx.fillRect(0, 370, 512, 12);
  wCtx.fillStyle = '#1b1d22';
  wCtx.fillRect(0, 382, 512, 130);
  const wallColor = track(
    configureTexture(wallCanvas, { srgb: true, repeatX: 2, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  const [wallBumpCanvas, wbCtx] = makeCanvas(256, 256);
  wbCtx.fillStyle = '#808080';
  wbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i += 1) {
    const v = 100 + Math.floor(Math.random() * 55);
    wbCtx.fillStyle = `rgb(${v},${v},${v})`;
    wbCtx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  wbCtx.fillStyle = '#b0b0b0';
  wbCtx.fillRect(0, 150, 256, 40);
  const wallBump = track(
    configureTexture(wallBumpCanvas, { srgb: false, repeatX: 2, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  // 3. Brushed Steel / Blast Door Texture
  const [metalCanvas, mCtx] = makeCanvas(256, 256);
  mCtx.fillStyle = '#3b414a';
  mCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = 52 + Math.floor(Math.random() * 22);
    mCtx.fillStyle = `rgb(${shade},${shade + 4},${shade + 9})`;
    mCtx.fillRect(0, y, 256, 1);
  }
  mCtx.fillStyle = '#a87d1a';
  mCtx.fillRect(0, 212, 256, 44);
  mCtx.fillStyle = '#141518';
  for (let x = -44; x < 300; x += 32) {
    mCtx.beginPath();
    mCtx.moveTo(x, 256);
    mCtx.lineTo(x + 18, 256);
    mCtx.lineTo(x + 38, 212);
    mCtx.lineTo(x + 20, 212);
    mCtx.closePath();
    mCtx.fill();
  }
  const metalColor = track(
    configureTexture(metalCanvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  const [metalRoughCanvas, mrCtx] = makeCanvas(256, 256);
  mrCtx.fillStyle = '#707070';
  mrCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const v = 80 + Math.floor(Math.random() * 65);
    mrCtx.fillStyle = `rgb(${v},${v},${v})`;
    mrCtx.fillRect(0, y, 256, 1);
  }
  const metalRoughness = track(
    configureTexture(metalRoughCanvas, { srgb: false, repeatX: 1, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  // 4. Scuffed Dark Laminate Desk Texture
  const [deskCanvas, dCtx] = makeCanvas(512, 256);
  dCtx.fillStyle = '#332822';
  dCtx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y += 3) {
    const r = 45 + Math.floor(Math.random() * 14);
    const g = 34 + Math.floor(Math.random() * 10);
    const b = 28 + Math.floor(Math.random() * 9);
    dCtx.fillStyle = `rgb(${r},${g},${b})`;
    dCtx.fillRect(0, y, 512, 2);
  }
  dCtx.strokeStyle = 'rgba(20, 12, 8, 0.45)';
  dCtx.lineWidth = 4;
  dCtx.beginPath();
  dCtx.arc(380, 165, 24, 0, Math.PI * 2);
  dCtx.stroke();
  const deskColor = track(
    configureTexture(deskCanvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  const [deskBumpCanvas, dbCtx] = makeCanvas(256, 128);
  dbCtx.fillStyle = '#808080';
  dbCtx.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 2) {
    const v = 115 + Math.floor(Math.random() * 25);
    dbCtx.fillStyle = `rgb(${v},${v},${v})`;
    dbCtx.fillRect(0, y, 256, 1);
  }
  const deskBump = track(
    configureTexture(deskBumpCanvas, { srgb: false, repeatX: 1, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  // 5. Stage Velvet Curtains (Show Stage)
  const [curtCanvas, cCtx] = makeCanvas(256, 256);
  for (let x = 0; x < 256; x += 1) {
    const wave = Math.sin((x / 256) * Math.PI * 12) * 0.5 + 0.5;
    const r = Math.floor(68 + wave * 68);
    const g = Math.floor(10 + wave * 12);
    const b = Math.floor(14 + wave * 16);
    cCtx.fillStyle = `rgb(${r},${g},${b})`;
    cCtx.fillRect(x, 0, 1, 256);
  }
  const curtainColor = track(
    configureTexture(curtCanvas, { srgb: true, repeatX: 2, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  const [curtBumpCanvas, cbCtx] = makeCanvas(256, 64);
  for (let x = 0; x < 256; x += 1) {
    const v = Math.floor(90 + (Math.sin((x / 256) * Math.PI * 12) * 0.5 + 0.5) * 140);
    cbCtx.fillStyle = `rgb(${v},${v},${v})`;
    cbCtx.fillRect(x, 0, 1, 64);
  }
  const curtainBump = track(
    configureTexture(curtBumpCanvas, { srgb: false, repeatX: 2, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  // 6. Bathroom Ceramic Tile
  const [bathCanvas, bCtx] = makeCanvas(256, 256);
  bCtx.fillStyle = '#8b9998';
  bCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      const shade = 128 + Math.floor(Math.random() * 24);
      bCtx.fillStyle = `rgb(${shade - 6},${shade + 4},${shade + 3})`;
      bCtx.fillRect(x + 2, y + 2, 28, 28);
    }
  }
  const bathTileColor = track(
    configureTexture(bathCanvas, { srgb: true, repeatX: 2, repeatY: 2, anisotropy: maxAnisotropy }),
  );

  const [bathBumpCanvas, bbCtx] = makeCanvas(256, 256);
  bbCtx.fillStyle = '#404040';
  bbCtx.fillRect(0, 0, 256, 256);
  bbCtx.fillStyle = '#c8c8c8';
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      bbCtx.fillRect(x + 2, y + 2, 28, 28);
    }
  }
  const bathTileBump = track(
    configureTexture(bathBumpCanvas, { srgb: false, repeatX: 2, repeatY: 2, anisotropy: maxAnisotropy }),
  );

  // 7. Ribbed Ventilation Metal Duct
  const [ventCanvas, vCtx] = makeCanvas(256, 256);
  vCtx.fillStyle = '#2d353e';
  vCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    vCtx.fillStyle = y % 32 === 0 ? '#3e4752' : '#242a32';
    vCtx.fillRect(0, y, 256, 14);
  }
  // Rivets
  vCtx.fillStyle = '#6a7480';
  for (let x = 16; x < 256; x += 48) {
    for (let y = 8; y < 256; y += 32) {
      vCtx.beginPath();
      vCtx.arc(x, y, 3, 0, Math.PI * 2);
      vCtx.fill();
    }
  }
  const ventColor = track(
    configureTexture(ventCanvas, { srgb: true, repeatX: 2, repeatY: 2, anisotropy: maxAnisotropy }),
  );

  // 8. Vintage Security Posters
  const [p1Canvas, p1Ctx] = makeCanvas(256, 340);
  p1Ctx.fillStyle = '#1d1c29';
  p1Ctx.fillRect(0, 0, 256, 340);
  p1Ctx.strokeStyle = '#d2b45a';
  p1Ctx.lineWidth = 8;
  p1Ctx.strokeRect(10, 10, 236, 320);
  p1Ctx.fillStyle = '#5a3a22';
  p1Ctx.beginPath();
  p1Ctx.arc(128, 175, 58, 0, Math.PI * 2);
  p1Ctx.fill();
  p1Ctx.beginPath();
  p1Ctx.arc(82, 126, 22, 0, Math.PI * 2);
  p1Ctx.arc(174, 126, 22, 0, Math.PI * 2);
  p1Ctx.fill();
  p1Ctx.fillStyle = '#111';
  p1Ctx.fillRect(105, 86, 46, 34);
  p1Ctx.fillRect(92, 114, 72, 10);
  p1Ctx.fillStyle = '#e5cf7b';
  p1Ctx.font = 'bold 26px monospace';
  p1Ctx.textAlign = 'center';
  p1Ctx.fillText('TURNO NOCTURNO', 128, 56);
  p1Ctx.font = 'bold 16px monospace';
  p1Ctx.fillStyle = '#c8c4b4';
  p1Ctx.fillText('VIGILANCIA 1993', 128, 292);
  const posterCelebrate = track(
    configureTexture(p1Canvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  const [p2Canvas, p2Ctx] = makeCanvas(256, 320);
  p2Ctx.fillStyle = '#c7bfa6';
  p2Ctx.fillRect(0, 0, 256, 320);
  p2Ctx.fillStyle = '#7b1e1e';
  p2Ctx.fillRect(0, 0, 256, 52);
  p2Ctx.fillStyle = '#f2ede0';
  p2Ctx.font = 'bold 20px monospace';
  p2Ctx.textAlign = 'center';
  p2Ctx.fillText('PROTOCOLO', 128, 33);
  p2Ctx.fillStyle = '#22211e';
  p2Ctx.font = 'bold 13px monospace';
  p2Ctx.textAlign = 'left';
  const rules = [
    '1. VIGILAR 8 CAMARAS',
    '2. ENERGIA ILIMITADA',
    '3. CERRAR COMPUERTAS',
    '4. REVISAR CONDUCTOS',
    '5. REVISAR PASILLOS',
    '6. REPORTAR FALLOS',
  ];
  rules.forEach((line, idx) => {
    p2Ctx.fillText(line, 18, 92 + idx * 34);
  });
  const posterRules = track(
    configureTexture(p2Canvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  // 9. CRT Desk Monitor Phosphor Screen
  const [crtCanvas, crtCtx] = makeCanvas(256, 192);
  crtCtx.fillStyle = '#07140d';
  crtCtx.fillRect(0, 0, 256, 192);
  crtCtx.strokeStyle = 'rgba(58, 214, 128, 0.35)';
  crtCtx.lineWidth = 2;
  crtCtx.strokeRect(10, 10, 236, 172);
  crtCtx.fillStyle = '#4be38e';
  crtCtx.font = 'bold 15px monospace';
  crtCtx.fillText('RED CCTV · 8 ZONAS', 22, 38);
  crtCtx.font = '11px monospace';
  crtCtx.fillStyle = '#2fa866';
  crtCtx.fillText('1A ESCENARIO  1B COMEDOR', 22, 68);
  crtCtx.fillText('2A COCINA     2B PAS. IZQ', 22, 90);
  crtCtx.fillText('3A PAS. DER   3B ALMACEN', 22, 112);
  crtCtx.fillText('4A VENTILAC.  4B BANO', 22, 134);
  crtCtx.fillStyle = '#d4b84e';
  crtCtx.fillText('ENERGIA: RED INFINITA', 22, 164);
  const monitorScreen = track(
    configureTexture(crtCanvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  // 10. Radial Contact Shadow
  const [csCanvas, csCtx] = makeCanvas(128, 128);
  const grad = csCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  csCtx.fillStyle = grad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = track(configureTexture(csCanvas, { srgb: true }), false);

  // 11. Cracked Weathered Porcelain Mask Texture
  const [porcCanvas, porcCtx] = makeCanvas(256, 256);
  porcCtx.fillStyle = '#ddd7ca';
  porcCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 380; i += 1) {
    const shade = 165 + Math.floor(Math.random() * 55);
    porcCtx.fillStyle = `rgba(${shade},${shade - 5},${shade - 12},0.12)`;
    porcCtx.beginPath();
    porcCtx.arc(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 18, 0, Math.PI * 2);
    porcCtx.fill();
  }
  // Hairline dark fractures & soot smudges
  porcCtx.strokeStyle = 'rgba(26, 22, 18, 0.65)';
  for (let c = 0; c < 18; c += 1) {
    porcCtx.lineWidth = 0.7 + Math.random() * 1.1;
    let cx = Math.random() * 256;
    let cy = Math.random() * 256;
    porcCtx.beginPath();
    porcCtx.moveTo(cx, cy);
    for (let seg = 0; seg < 6; seg += 1) {
      cx += (Math.random() - 0.5) * 32;
      cy += (Math.random() - 0.5) * 32;
      porcCtx.lineTo(cx, cy);
    }
    porcCtx.stroke();
  }
  const porcelainColor = track(
    configureTexture(porcCanvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  // 12. Stained Tattered Linen / Burlap Cloth Texture
  const [clothCanvas, clothCtx] = makeCanvas(256, 256);
  clothCtx.fillStyle = '#a8a091';
  clothCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    const v = 132 + Math.floor(Math.random() * 38);
    clothCtx.fillStyle = `rgba(${v},${v - 4},${v - 10},0.35)`;
    clothCtx.fillRect(0, y, 256, 1);
  }
  for (let x = 0; x < 256; x += 3) {
    const v = 128 + Math.floor(Math.random() * 42);
    clothCtx.fillStyle = `rgba(${v},${v - 5},${v - 12},0.3)`;
    clothCtx.fillRect(x, 0, 1, 256);
  }
  // Mold, oil, and rust stains
  for (let i = 0; i < 60; i += 1) {
    const r = 6 + Math.random() * 24;
    clothCtx.fillStyle =
      i % 3 === 0 ? 'rgba(62, 34, 18, 0.22)' : 'rgba(28, 30, 22, 0.24)';
    clothCtx.beginPath();
    clothCtx.arc(Math.random() * 256, Math.random() * 256, r, 0, Math.PI * 2);
    clothCtx.fill();
  }
  const tatteredClothColor = track(
    configureTexture(clothCanvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  // 13. Corroded Rusted Endoskeleton Iron Texture
  const [rustCanvas, rustCtx] = makeCanvas(256, 256);
  rustCtx.fillStyle = '#3b322d';
  rustCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i += 1) {
    const pick = Math.random();
    rustCtx.fillStyle =
      pick < 0.45
        ? 'rgba(116, 56, 24, 0.34)'
        : pick < 0.8
          ? 'rgba(26, 22, 20, 0.42)'
          : 'rgba(130, 122, 112, 0.2)';
    rustCtx.fillRect(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 14, 2 + Math.random() * 10);
  }
  const rustedEndoColor = track(
    configureTexture(rustCanvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: maxAnisotropy }),
  );

  return {
    floorColor,
    floorRoughness,
    wallColor,
    wallBump,
    metalColor,
    metalRoughness,
    deskColor,
    deskBump,
    curtainColor,
    curtainBump,
    bathTileColor,
    bathTileBump,
    ventColor,
    posterCelebrate,
    posterRules,
    monitorScreen,
    contactShadow,
    porcelainColor,
    tatteredClothColor,
    rustedEndoColor,
    setAnisotropy: (cap: number) => {
      const clamped = Math.max(1, Math.min(cap, maxAnisotropy));
      for (const tex of anisoTracked) {
        if (tex.anisotropy !== clamped) {
          tex.anisotropy = clamped;
          tex.needsUpdate = true;
        }
      }
    },
    dispose: () => {
      for (const tex of created) {
        tex.dispose();
      }
    },
  };
}
