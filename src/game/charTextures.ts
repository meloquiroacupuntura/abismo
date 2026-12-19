import * as THREE from 'three';

export type PaintedPbrId =
  | 'skin_light'
  | 'skin_warm'
  | 'hair_blonde'
  | 'hair_auburn'
  | 'hair_brown'
  | 'hair_raven'
  | 'cloth_archer'
  | 'cloth_gunslinger'
  | 'cloth_assassin'
  | 'cloth_priest'
  | 'cloth_priest_accent'
  | 'cloth_archer_accent'
  | 'cloth_crimson'
  | 'leather_dark'
  | 'leather_brown'
  | 'steel_dark'
  | 'steel_bright'
  | 'gold_ornate'
  | 'wood_walnut'
  | 'stalker_chitin'
  | 'stalker_flesh'
  | 'golem_granite'
  | 'golem_moss'
  | 'cultist_robe'
  | 'bomber_basalt'
  | 'wisp_astral'
  | 'knight_plate'
  | 'spider_shell'
  | 'spider_venom'
  | 'wraith_shroud'
  | 'slime_gel'
  | 'brute_hide'
  | 'bone_aged'
  | 'boss_obsidian'
  | 'boss_crimson_armor'
  | 'obelisk_rune';

export interface PaintedPbrSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const cache = new Map<PaintedPbrId, PaintedPbrSet>();
let maxAnisotropyCached = 4;

export function setCharTextureMaxAnisotropy(val: number): void {
  maxAnisotropyCached = Math.max(1, Math.min(val || 4, 8));
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function heightToNormal(heightCanvas: HTMLCanvasElement, strength: number, repeat: number): THREE.CanvasTexture {
  const size = heightCanvas.width;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, size, size).data;
  const outC = document.createElement('canvas');
  outC.width = outC.height = size;
  const outCtx = outC.getContext('2d')!;
  const out = outCtx.createImageData(size, size);
  const dst = out.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return src[(wy * size + wx) * 4] / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      dst[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(out, 0, 0);

  const tex = new THREE.CanvasTexture(outC);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = maxAnisotropyCached;
  tex.needsUpdate = true;
  return tex;
}

function finalizeTex(c: HTMLCanvasElement, isColor: boolean, repeat: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = maxAnisotropyCached;
  tex.needsUpdate = true;
  return tex;
}

function drawWeave(
  a: CanvasRenderingContext2D,
  h: CanvasRenderingContext2D,
  r: CanvasRenderingContext2D,
  size: number,
  base: string,
  warp: string,
  weft: string,
  step: number
): void {
  a.fillStyle = base;
  a.fillRect(0, 0, size, size);
  h.fillStyle = '#787878';
  h.fillRect(0, 0, size, size);
  r.fillStyle = '#d4d4d4';
  r.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += step) {
    a.fillStyle = (y / step) % 2 === 0 ? warp : weft;
    a.fillRect(0, y, size, step * 0.45);
    h.fillStyle = (y / step) % 2 === 0 ? 'rgba(205,205,205,0.34)' : 'rgba(55,55,55,0.28)';
    h.fillRect(0, y, size, step * 0.45);
  }
  for (let x = 0; x < size; x += step) {
    a.fillStyle = (x / step) % 2 === 0 ? weft : warp;
    a.fillRect(x, 0, step * 0.45, size);
    h.fillStyle = (x / step) % 2 === 0 ? 'rgba(215,215,215,0.28)' : 'rgba(48,48,48,0.24)';
    h.fillRect(x, 0, step * 0.45, size);
  }
}

function drawOrganicBlotches(
  a: CanvasRenderingContext2D,
  h: CanvasRenderingContext2D,
  r: CanvasRenderingContext2D,
  rand: () => number,
  size: number,
  count: number,
  lightCol: string,
  darkCol: string,
  minRad: number,
  maxRad: number
): void {
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = minRad + rand() * (maxRad - minRad);
    const bright = rand() > 0.46;
    const ga = a.createRadialGradient(x, y, 0, x, y, rad);
    ga.addColorStop(0, bright ? lightCol : darkCol);
    ga.addColorStop(1, 'rgba(0,0,0,0)');
    a.fillStyle = ga;
    a.beginPath();
    a.arc(x, y, rad, 0, Math.PI * 2);
    a.fill();

    const gh = h.createRadialGradient(x, y, 0, x, y, rad);
    gh.addColorStop(0, bright ? 'rgba(210,210,210,0.26)' : 'rgba(30,30,30,0.28)');
    gh.addColorStop(1, 'rgba(128,128,128,0)');
    h.fillStyle = gh;
    h.beginPath();
    h.arc(x, y, rad, 0, Math.PI * 2);
    h.fill();

    r.fillStyle = bright ? 'rgba(165,165,165,0.12)' : 'rgba(85,85,85,0.16)';
    r.beginPath();
    r.arc(x, y, rad * 0.7, 0, Math.PI * 2);
    r.fill();
  }
}

function drawScales(
  a: CanvasRenderingContext2D,
  h: CanvasRenderingContext2D,
  r: CanvasRenderingContext2D,
  rand: () => number,
  size: number,
  baseCol: string,
  edgeHi: string,
  edgeLo: string,
  rows: number,
  cols: number,
  speckleCol?: string
): void {
  a.fillStyle = baseCol;
  a.fillRect(0, 0, size, size);
  h.fillStyle = '#3c3c3c';
  h.fillRect(0, 0, size, size);
  r.fillStyle = '#707070';
  r.fillRect(0, 0, size, size);

  const cellW = size / cols;
  const cellH = size / rows;
  for (let row = -1; row <= rows; row++) {
    const offX = (row % 2 === 0 ? 0 : cellW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const cx = col * cellW + offX + (rand() - 0.5) * 3;
      const cy = row * cellH + (rand() - 0.5) * 2;
      const rx = cellW * 0.58;
      const ry = cellH * 0.64;

      const ga = a.createRadialGradient(cx, cy - ry * 0.25, 2, cx, cy, rx);
      ga.addColorStop(0, edgeHi);
      ga.addColorStop(0.75, baseCol);
      ga.addColorStop(1, edgeLo);
      a.fillStyle = ga;
      a.beginPath();
      a.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      a.fill();
      a.strokeStyle = edgeLo;
      a.lineWidth = 2.2;
      a.stroke();

      const gh = h.createRadialGradient(cx, cy - ry * 0.2, 2, cx, cy, rx);
      gh.addColorStop(0, 'rgba(245,245,245,0.92)');
      gh.addColorStop(0.72, 'rgba(135,135,135,0.65)');
      gh.addColorStop(1, 'rgba(18,18,18,0.92)');
      h.fillStyle = gh;
      h.beginPath();
      h.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      h.fill();

      r.fillStyle = `rgb(${55 + Math.floor(rand() * 45)},${55 + Math.floor(rand() * 45)},${55 + Math.floor(rand() * 45)})`;
      r.beginPath();
      r.ellipse(cx, cy, rx * 0.78, ry * 0.78, 0, 0, Math.PI * 2);
      r.fill();

      if (speckleCol && rand() > 0.72) {
        a.fillStyle = speckleCol;
        a.beginPath();
        a.arc(cx + (rand() - 0.5) * rx * 0.5, cy + (rand() - 0.5) * ry * 0.4, 2.2 + rand() * 2.8, 0, Math.PI * 2);
        a.fill();
      }
    }
  }
}

function drawStoneCracks(
  a: CanvasRenderingContext2D,
  h: CanvasRenderingContext2D,
  r: CanvasRenderingContext2D,
  rand: () => number,
  size: number,
  crackCount: number,
  crackColor: string,
  crackWidth: number,
  glowColor?: string
): void {
  for (let i = 0; i < crackCount; i++) {
    let x = rand() * size;
    let y = rand() * size;
    a.beginPath();
    h.beginPath();
    a.moveTo(x, y);
    h.moveTo(x, y);
    const segs = 4 + Math.floor(rand() * 6);
    for (let s = 0; s < segs; s++) {
      x += (rand() - 0.5) * 68;
      y += (rand() - 0.5) * 68;
      a.lineTo(x, y);
      h.lineTo(x, y);
    }
    if (glowColor) {
      a.strokeStyle = glowColor;
      a.lineWidth = crackWidth * 2.6;
      a.stroke();
    }
    a.strokeStyle = crackColor;
    a.lineWidth = crackWidth;
    a.stroke();

    h.strokeStyle = '#0e0e0e';
    h.lineWidth = crackWidth + 2.2;
    h.stroke();

    r.strokeStyle = glowColor ? '#262626' : '#f0f0f0';
    r.lineWidth = crackWidth + 2;
    r.stroke();
  }
}

function drawMetalSurface(
  a: CanvasRenderingContext2D,
  h: CanvasRenderingContext2D,
  r: CanvasRenderingContext2D,
  rand: () => number,
  size: number,
  baseHex: string,
  hiHex: string,
  loHex: string,
  scratches: number,
  rivets = false,
  bloodHex?: string
): void {
  a.fillStyle = baseHex;
  a.fillRect(0, 0, size, size);
  h.fillStyle = '#808080';
  h.fillRect(0, 0, size, size);
  r.fillStyle = '#5c5c5c';
  r.fillRect(0, 0, size, size);

  // Brushed anisotropic bands
  for (let y = 0; y < size; y += 2) {
    const shade = rand();
    a.fillStyle = shade > 0.5 ? hiHex : loHex;
    a.globalAlpha = 0.08 + rand() * 0.14;
    a.fillRect(0, y, size, 1.5);
    const rv = 48 + Math.floor(rand() * 72);
    r.fillStyle = `rgb(${rv},${rv},${rv})`;
    r.fillRect(0, y, size, 1.5);
  }
  a.globalAlpha = 1;

  // Hammered armor dents & forged mottling
  drawOrganicBlotches(a, h, r, rand, size, 95, 'rgba(255,255,255,0.09)', 'rgba(0,0,0,0.16)', 8, 36);

  // Plate seam border
  a.strokeStyle = 'rgba(0,0,0,0.52)';
  a.lineWidth = 6;
  a.strokeRect(10, 10, size - 20, size - 20);
  a.strokeStyle = hiHex;
  a.globalAlpha = 0.45;
  a.lineWidth = 2.5;
  a.strokeRect(14, 14, size - 28, size - 28);
  a.globalAlpha = 1;
  h.strokeStyle = '#181818';
  h.lineWidth = 6;
  h.strokeRect(10, 10, size - 20, size - 20);

  if (rivets) {
    const positions = [28, size / 2, size - 28];
    for (const px of positions) {
      for (const py of [28, size - 28]) {
        a.fillStyle = hiHex;
        a.beginPath();
        a.arc(px, py, 7, 0, Math.PI * 2);
        a.fill();
        a.strokeStyle = '#111';
        a.lineWidth = 2;
        a.stroke();
        h.fillStyle = '#efefef';
        h.beginPath();
        h.arc(px, py, 7, 0, Math.PI * 2);
        h.fill();
      }
    }
    for (const py of [size / 2]) {
      for (const px of [28, size - 28]) {
        a.fillStyle = hiHex;
        a.beginPath();
        a.arc(px, py, 7, 0, Math.PI * 2);
        a.fill();
        a.strokeStyle = '#111';
        a.lineWidth = 2;
        a.stroke();
        h.fillStyle = '#efefef';
        h.beginPath();
        h.arc(px, py, 7, 0, Math.PI * 2);
        h.fill();
      }
    }
  }

  // Deep battle scratches
  for (let i = 0; i < scratches; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 18 + rand() * 88;
    const ang = (rand() - 0.5) * 1.8;
    const isLight = rand() > 0.35;
    a.strokeStyle = isLight ? 'rgba(240,248,255,0.42)' : 'rgba(10,12,18,0.52)';
    a.lineWidth = 0.8 + rand() * 1.8;
    a.beginPath();
    a.moveTo(x, y);
    a.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    a.stroke();

    h.strokeStyle = isLight ? 'rgba(240,240,240,0.5)' : 'rgba(15,15,15,0.65)';
    h.lineWidth = 1.4;
    h.beginPath();
    h.moveTo(x, y);
    h.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    h.stroke();

    r.strokeStyle = '#282828';
    r.beginPath();
    r.moveTo(x, y);
    r.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    r.stroke();
  }

  if (bloodHex) {
    for (let i = 0; i < 24; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 5 + rand() * 24;
      const g = a.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, bloodHex);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      a.fillStyle = g;
      a.beginPath();
      a.arc(x, y, rad, 0, Math.PI * 2);
      a.fill();
    }
  }
}

function applyBakedAoAndGrain(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D,
  pxSize: number,
  rand: () => number
): void {
  const aImg = aCtx.getImageData(0, 0, pxSize, pxSize);
  const hImg = hCtx.getImageData(0, 0, pxSize, pxSize);
  const rImg = rCtx.getImageData(0, 0, pxSize, pxSize);
  const ad = aImg.data;
  const hd = hImg.data;
  const rd = rImg.data;

  const total = pxSize * pxSize;
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const hVal = hd[p] / 255; // 0 = deep crevice, 1 = raised ridge
    const grain = (rand() - 0.5) * 14;
    // Baked ambient occlusion darkens crevices and highlights micro-ridges gently
    const ao = 0.78 + hVal * 0.3;
    ad[p] = Math.max(0, Math.min(255, Math.round(ad[p] * ao + grain * 0.75)));
    ad[p + 1] = Math.max(0, Math.min(255, Math.round(ad[p + 1] * ao + grain * 0.72)));
    ad[p + 2] = Math.max(0, Math.min(255, Math.round(ad[p + 2] * ao + grain * 0.72)));

    // Fine surface micro-bump grain for close-up Blender-like tactility
    hd[p] = hd[p + 1] = hd[p + 2] = Math.max(0, Math.min(255, Math.round(hd[p] + grain * 0.85)));

    // Crevices stay slightly rougher while ridges catch specular highlights
    const roughShift = (0.5 - hVal) * 38 + grain * 0.6;
    const nextR = Math.max(24, Math.min(252, Math.round(rd[p] + roughShift)));
    rd[p] = rd[p + 1] = rd[p + 2] = nextR;
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
}

function buildPaintedSet(id: PaintedPbrId): PaintedPbrSet {
  const pxSize = 384;
  const size = 256; // logical coordinate space scaled crisply to 384x384
  const aC = document.createElement('canvas');
  const hC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  aC.width = aC.height = hC.width = hC.height = rC.width = rC.height = pxSize;
  const a = aC.getContext('2d')!;
  const h = hC.getContext('2d')!;
  const r = rC.getContext('2d')!;
  const s = pxSize / size;
  a.scale(s, s);
  h.scale(s, s);
  r.scale(s, s);
  const rand = rng(hashId(id));

  let normalStrength = 3.1;
  let repeat = 2;

  switch (id) {
    case 'skin_light':
    case 'skin_warm': {
      const warm = id === 'skin_warm';
      a.fillStyle = warm ? '#d8a484' : '#ecc8b4';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#808080';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#a8a8a8';
      r.fillRect(0, 0, size, size);
      drawOrganicBlotches(
        a,
        h,
        r,
        rand,
        size,
        140,
        warm ? 'rgba(255,212,188,0.22)' : 'rgba(255,232,218,0.2)',
        warm ? 'rgba(170,98,74,0.16)' : 'rgba(195,125,110,0.15)',
        6,
        28
      );
      // Fine skin pores & subtle capillary tone
      for (let i = 0; i < 650; i++) {
        const x = rand() * size;
        const y = rand() * size;
        a.fillStyle = rand() > 0.5 ? 'rgba(180,102,88,0.12)' : 'rgba(255,238,225,0.1)';
        a.fillRect(x, y, 1.5, 1.5);
        h.fillStyle = 'rgba(105,105,105,0.22)';
        h.fillRect(x, y, 1.5, 1.5);
      }
      normalStrength = 1.1;
      repeat = 1;
      break;
    }

    case 'hair_blonde':
    case 'hair_auburn':
    case 'hair_brown':
    case 'hair_raven': {
      const palette =
        id === 'hair_blonde'
          ? ['#caa24b', '#f2da8d', '#7c5d22']
          : id === 'hair_auburn'
            ? ['#8b2214', '#d15a30', '#3d0c06']
            : id === 'hair_brown'
              ? ['#4d2c1b', '#875536', '#21110a']
              : ['#171520', '#3a374d', '#09080d'];
      a.fillStyle = palette[0];
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#787878';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#7a7a7a';
      r.fillRect(0, 0, size, size);
      for (let i = 0; i < 240; i++) {
        const x = rand() * size;
        const sw = 1.2 + rand() * 2.8;
        a.strokeStyle = i % 3 === 0 ? palette[1] : palette[2];
        a.globalAlpha = 0.35 + rand() * 0.45;
        a.lineWidth = sw;
        a.beginPath();
        a.moveTo(x, 0);
        a.bezierCurveTo(x + (rand() - 0.5) * 18, size * 0.33, x + (rand() - 0.5) * 18, size * 0.66, x + (rand() - 0.5) * 10, size);
        a.stroke();

        h.strokeStyle = i % 2 === 0 ? '#dadada' : '#262626';
        h.lineWidth = sw;
        h.beginPath();
        h.moveTo(x, 0);
        h.lineTo(x + (rand() - 0.5) * 10, size);
        h.stroke();
      }
      a.globalAlpha = 1;
      normalStrength = 2.4;
      repeat = 2;
      break;
    }

    case 'cloth_archer': {
      drawWeave(a, h, r, size, '#17422d', 'rgba(38,105,68,0.65)', 'rgba(14,42,28,0.72)', 6);
      drawOrganicBlotches(a, h, r, rand, size, 80, 'rgba(62,140,92,0.16)', 'rgba(8,22,14,0.28)', 8, 34);
      // Stitched leaf-gold embroidery trim
      a.strokeStyle = 'rgba(214,174,78,0.72)';
      a.setLineDash([8, 5]);
      a.lineWidth = 3;
      a.strokeRect(12, 12, size - 24, size - 24);
      a.setLineDash([]);
      normalStrength = 2.2;
      break;
    }

    case 'cloth_archer_accent': {
      drawWeave(a, h, r, size, '#0f5c41', 'rgba(34,135,96,0.65)', 'rgba(8,52,36,0.75)', 5);
      drawOrganicBlotches(a, h, r, rand, size, 65, 'rgba(110,210,165,0.14)', 'rgba(4,24,18,0.25)', 10, 32);
      a.strokeStyle = 'rgba(212,169,78,0.82)';
      a.lineWidth = 4;
      a.beginPath();
      a.moveTo(0, size - 18);
      a.lineTo(size, size - 18);
      a.stroke();
      normalStrength = 2.1;
      break;
    }

    case 'cloth_gunslinger': {
      drawWeave(a, h, r, size, '#232d3f', 'rgba(54,68,94,0.6)', 'rgba(16,20,30,0.72)', 5);
      drawOrganicBlotches(a, h, r, rand, size, 95, 'rgba(125,142,168,0.15)', 'rgba(12,14,22,0.3)', 10, 38);
      a.strokeStyle = 'rgba(165,180,200,0.35)';
      a.setLineDash([6, 6]);
      a.lineWidth = 2;
      a.beginPath();
      a.moveTo(size * 0.5, 0);
      a.lineTo(size * 0.5, size);
      a.stroke();
      a.setLineDash([]);
      normalStrength = 2.0;
      break;
    }

    case 'cloth_crimson': {
      drawWeave(a, h, r, size, '#7f161e', 'rgba(168,36,44,0.65)', 'rgba(64,10,16,0.78)', 5);
      drawOrganicBlotches(a, h, r, rand, size, 60, 'rgba(220,68,78,0.22)', 'rgba(35,4,8,0.3)', 8, 28);
      a.strokeStyle = 'rgba(232,188,108,0.72)';
      a.lineWidth = 3;
      a.beginPath();
      a.moveTo(0, 18);
      a.lineTo(size, 18);
      a.moveTo(0, size - 18);
      a.lineTo(size, size - 18);
      a.stroke();
      break;
    }

    case 'cloth_assassin': {
      drawWeave(a, h, r, size, '#251a2e', 'rgba(68,38,88,0.6)', 'rgba(18,12,24,0.75)', 4);
      // Subtle Noxian diamond damask pattern
      a.strokeStyle = 'rgba(122,68,142,0.38)';
      a.lineWidth = 2;
      const step = 32;
      for (let y = 0; y < size + step; y += step) {
        for (let x = 0; x < size + step; x += step) {
          a.beginPath();
          a.moveTo(x, y - 14);
          a.lineTo(x + 14, y);
          a.lineTo(x, y + 14);
          a.lineTo(x - 14, y);
          a.closePath();
          a.stroke();
        }
      }
      normalStrength = 1.9;
      break;
    }

    case 'cloth_priest': {
      drawWeave(a, h, r, size, '#8f8575', 'rgba(168,156,136,0.52)', 'rgba(108,98,84,0.62)', 5);
      // Muted antique bronze cathedral trim & geometric crosses
      a.strokeStyle = '#9e7e3c';
      a.lineWidth = 5;
      a.strokeRect(10, 10, size - 20, size - 20);
      a.strokeStyle = 'rgba(158,126,60,0.68)';
      a.lineWidth = 2.5;
      for (let x = 64; x < size; x += 64) {
        a.beginPath();
        a.moveTo(x, 0);
        a.lineTo(x, size);
        a.stroke();
      }
      a.fillStyle = 'rgba(158,126,60,0.74)';
      for (const cy of [64, 192]) {
        for (const cx of [64, 192]) {
          a.fillRect(cx - 3, cy - 14, 6, 28);
          a.fillRect(cx - 10, cy - 4, 20, 6);
        }
      }
      normalStrength = 1.9;
      break;
    }

    case 'cloth_priest_accent': {
      drawWeave(a, h, r, size, '#1e3a8a', 'rgba(59,130,246,0.55)', 'rgba(15,28,74,0.75)', 5);
      a.strokeStyle = '#f5d073';
      a.lineWidth = 4;
      for (let i = 0; i < size; i += 64) {
        a.beginPath();
        a.moveTo(i, 0);
        a.lineTo(i + 32, 32);
        a.lineTo(i + 64, 0);
        a.stroke();
      }
      break;
    }

    case 'leather_dark':
    case 'leather_brown': {
      const dark = id === 'leather_dark';
      a.fillStyle = dark ? '#1f191c' : '#4a2e1d';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#787878';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#b4b4b4';
      r.fillRect(0, 0, size, size);
      // Pebbled grain
      for (let i = 0; i < 820; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const rad = 2 + rand() * 4.5;
        a.fillStyle = dark
          ? rand() > 0.5
            ? 'rgba(58,48,54,0.45)'
            : 'rgba(10,8,10,0.45)'
          : rand() > 0.5
            ? 'rgba(118,76,48,0.45)'
            : 'rgba(34,18,10,0.42)';
        a.beginPath();
        a.arc(x, y, rad, 0, Math.PI * 2);
        a.fill();
        h.fillStyle = rand() > 0.45 ? 'rgba(210,210,210,0.34)' : 'rgba(32,32,32,0.38)';
        h.beginPath();
        h.arc(x, y, rad, 0, Math.PI * 2);
        h.fill();
      }
      // Stitched leather seams
      a.strokeStyle = dark ? 'rgba(148,136,120,0.52)' : 'rgba(216,184,124,0.58)';
      a.setLineDash([7, 5]);
      a.lineWidth = 2.4;
      a.strokeRect(14, 14, size - 28, size - 28);
      a.setLineDash([]);
      normalStrength = 2.8;
      break;
    }

    case 'steel_dark':
      drawMetalSurface(a, h, r, rand, size, '#323a4a', '#7c8aa3', '#151922', 64, true);
      normalStrength = 2.4;
      break;

    case 'steel_bright':
      drawMetalSurface(a, h, r, rand, size, '#9ba8b8', '#eef4fc', '#556170', 48, false);
      normalStrength = 2.0;
      break;

    case 'gold_ornate':
      drawMetalSurface(a, h, r, rand, size, '#b88a35', '#ffe38e', '#614312', 30, true);
      normalStrength = 2.2;
      break;

    case 'wood_walnut': {
      a.fillStyle = '#4a2915';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#787878';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#c4c4c4';
      r.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 3) {
        a.strokeStyle = rand() > 0.5 ? 'rgba(105,62,32,0.55)' : 'rgba(32,16,8,0.55)';
        a.lineWidth = 1.5 + rand() * 2;
        a.beginPath();
        a.moveTo(0, y);
        a.bezierCurveTo(size * 0.35, y + (rand() - 0.5) * 14, size * 0.7, y + (rand() - 0.5) * 14, size, y);
        a.stroke();
        h.strokeStyle = rand() > 0.5 ? '#c4c4c4' : '#323232';
        h.lineWidth = 2;
        h.beginPath();
        h.moveTo(0, y);
        h.lineTo(size, y);
        h.stroke();
      }
      break;
    }

    case 'stalker_chitin':
      drawScales(a, h, r, rand, size, '#291f38', '#5e467a', '#0c0814', 9, 8, 'rgba(74,222,128,0.68)');
      normalStrength = 3.5;
      repeat = 2;
      break;

    case 'stalker_flesh': {
      a.fillStyle = '#4f1e36';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#6e6e6e';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#747474';
      r.fillRect(0, 0, size, size);
      for (let i = 0; i < 160; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const len = 24 + rand() * 68;
        a.strokeStyle = rand() > 0.42 ? 'rgba(148,48,88,0.52)' : 'rgba(36,8,20,0.62)';
        a.lineWidth = 2.5 + rand() * 4;
        a.beginPath();
        a.moveTo(x, y);
        a.quadraticCurveTo(x + (rand() - 0.5) * 28, y + len * 0.5, x + (rand() - 0.5) * 12, y + len);
        a.stroke();
        h.strokeStyle = rand() > 0.45 ? '#d8d8d8' : '#242424';
        h.lineWidth = 3.2;
        h.beginPath();
        h.moveTo(x, y);
        h.lineTo(x + (rand() - 0.5) * 12, y + len);
        h.stroke();
      }
      normalStrength = 3.2;
      break;
    }

    case 'golem_granite':
      a.fillStyle = '#535e66';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#888888';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#dedede';
      r.fillRect(0, 0, size, size);
      drawOrganicBlotches(a, h, r, rand, size, 240, 'rgba(130,145,155,0.42)', 'rgba(30,36,42,0.5)', 4, 24);
      // Faint moss veins & golden flecks
      drawOrganicBlotches(a, h, r, rand, size, 35, 'rgba(54,108,62,0.34)', 'rgba(28,58,36,0.2)', 8, 28);
      drawStoneCracks(a, h, r, rand, size, 26, '#14181c', 2.4, 'rgba(245,158,11,0.36)');
      normalStrength = 3.8;
      break;

    case 'golem_moss':
      a.fillStyle = '#2d4d36';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#7c7c7c';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#eaeaea';
      r.fillRect(0, 0, size, size);
      drawOrganicBlotches(a, h, r, rand, size, 220, 'rgba(92,148,82,0.48)', 'rgba(24,42,28,0.55)', 5, 22);
      drawStoneCracks(a, h, r, rand, size, 16, '#101a12', 2.2);
      normalStrength = 3.4;
      break;

    case 'cultist_robe': {
      drawWeave(a, h, r, size, '#241238', 'rgba(84,36,128,0.6)', 'rgba(16,8,28,0.8)', 5);
      drawOrganicBlotches(a, h, r, rand, size, 75, 'rgba(126,34,206,0.24)', 'rgba(8,4,16,0.4)', 8, 32);
      // Painted glowing violet arcane sigils & hem trim
      a.strokeStyle = 'rgba(192,132,252,0.82)';
      a.lineWidth = 3;
      a.beginPath();
      a.arc(size / 2, size / 2, 46, 0, Math.PI * 2);
      a.stroke();
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        a.beginPath();
        a.moveTo(size / 2 + Math.cos(ang) * 26, size / 2 + Math.sin(ang) * 26);
        a.lineTo(size / 2 + Math.cos(ang) * 62, size / 2 + Math.sin(ang) * 62);
        a.stroke();
      }
      a.strokeStyle = 'rgba(216,180,254,0.65)';
      a.setLineDash([8, 4]);
      a.strokeRect(10, 10, size - 20, size - 20);
      a.setLineDash([]);
      normalStrength = 2.4;
      break;
    }

    case 'bomber_basalt':
      a.fillStyle = '#1f110f';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#909090';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#e0e0e0';
      r.fillRect(0, 0, size, size);
      drawOrganicBlotches(a, h, r, rand, size, 160, 'rgba(72,42,36,0.48)', 'rgba(10,6,6,0.62)', 6, 28);
      drawStoneCracks(a, h, r, rand, size, 28, '#ff7b29', 3.4, 'rgba(255,68,18,0.58)');
      normalStrength = 4.0;
      break;

    case 'wisp_astral': {
      a.fillStyle = '#0e4c7c';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#808080';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#383838';
      r.fillRect(0, 0, size, size);
      for (let i = 0; i < 65; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const s = 16 + rand() * 38;
        a.fillStyle = rand() > 0.4 ? 'rgba(125,211,252,0.52)' : 'rgba(56,189,248,0.34)';
        a.beginPath();
        a.moveTo(x, y - s * 0.5);
        a.lineTo(x + s * 0.4, y);
        a.lineTo(x, y + s * 0.5);
        a.lineTo(x - s * 0.4, y);
        a.closePath();
        a.fill();
        h.fillStyle = rand() > 0.5 ? '#eaeaea' : '#3c3c3c';
        h.fill();
      }
      normalStrength = 2.6;
      break;
    }

    case 'knight_plate':
      drawMetalSurface(a, h, r, rand, size, '#373e4d', '#8e9ab0', '#161a24', 95, true, 'rgba(127,29,29,0.55)');
      normalStrength = 2.9;
      break;

    case 'spider_shell':
      drawScales(a, h, r, rand, size, '#1d1424', '#4d3661', '#08040c', 10, 9);
      normalStrength = 3.6;
      break;

    case 'spider_venom':
      drawScales(a, h, r, rand, size, '#4c7c12', '#a3e635', '#1a2e05', 8, 7, 'rgba(217,249,157,0.8)');
      // Warning hourglass toxic marks
      a.fillStyle = 'rgba(239,68,68,0.72)';
      a.beginPath();
      a.moveTo(size * 0.5 - 24, size * 0.35);
      a.lineTo(size * 0.5 + 24, size * 0.35);
      a.lineTo(size * 0.5, size * 0.5);
      a.lineTo(size * 0.5 + 24, size * 0.65);
      a.lineTo(size * 0.5 - 24, size * 0.65);
      a.lineTo(size * 0.5, size * 0.5);
      a.closePath();
      a.fill();
      normalStrength = 3.0;
      break;

    case 'wraith_shroud': {
      drawWeave(a, h, r, size, '#111827', 'rgba(55,65,98,0.55)', 'rgba(8,12,20,0.85)', 4);
      // Spectral tattered wisps
      for (let i = 0; i < 42; i++) {
        const x = rand() * size;
        const g = a.createLinearGradient(x, 0, x, size);
        g.addColorStop(0, 'rgba(15,23,42,0.1)');
        g.addColorStop(0.5, rand() > 0.5 ? 'rgba(139,92,246,0.34)' : 'rgba(56,189,248,0.28)');
        g.addColorStop(1, 'rgba(2,6,23,0.72)');
        a.fillStyle = g;
        a.fillRect(x, 0, 5 + rand() * 12, size);
      }
      normalStrength = 2.2;
      break;
    }

    case 'slime_gel': {
      a.fillStyle = '#1ca64e';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#808080';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#242424';
      r.fillRect(0, 0, size, size);
      drawOrganicBlotches(a, h, r, rand, size, 95, 'rgba(134,239,172,0.52)', 'rgba(20,83,45,0.45)', 6, 30);
      // Internal suspended bubbles
      for (let i = 0; i < 65; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const rad = 3 + rand() * 11;
        a.strokeStyle = 'rgba(220,252,231,0.68)';
        a.lineWidth = 2;
        a.beginPath();
        a.arc(x, y, rad, 0, Math.PI * 2);
        a.stroke();
        a.fillStyle = 'rgba(15,118,55,0.3)';
        a.fill();
        h.fillStyle = '#ececec';
        h.beginPath();
        h.arc(x, y, rad, 0, Math.PI * 2);
        h.fill();
      }
      normalStrength = 2.0;
      break;
    }

    case 'brute_hide': {
      a.fillStyle = '#5c2c27';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#787878';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#9a9a9a';
      r.fillRect(0, 0, size, size);
      drawOrganicBlotches(a, h, r, rand, size, 175, 'rgba(148,76,66,0.38)', 'rgba(38,14,14,0.48)', 6, 32);
      // Muscle striations & battle scars
      for (let i = 0; i < 95; i++) {
        const x = rand() * size;
        const y = rand() * size;
        a.strokeStyle = i % 5 === 0 ? 'rgba(218,162,148,0.45)' : 'rgba(42,14,16,0.45)';
        a.lineWidth = i % 5 === 0 ? 2.4 : 1.5;
        a.beginPath();
        a.moveTo(x, y);
        a.lineTo(x + (rand() - 0.5) * 48, y + 18 + rand() * 38);
        a.stroke();
        h.strokeStyle = i % 5 === 0 ? '#1e1e1e' : '#c8c8c8';
        h.stroke();
      }
      // Tribal war paint bands
      a.strokeStyle = 'rgba(220,208,180,0.48)';
      a.lineWidth = 8;
      a.beginPath();
      a.moveTo(0, size * 0.25);
      a.lineTo(size, size * 0.35);
      a.stroke();
      normalStrength = 3.2;
      break;
    }

    case 'bone_aged': {
      a.fillStyle = '#dfd8c3';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#888888';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#9e9e9e';
      r.fillRect(0, 0, size, size);
      drawOrganicBlotches(a, h, r, rand, size, 95, 'rgba(255,250,235,0.4)', 'rgba(128,108,78,0.34)', 5, 24);
      for (let i = 0; i < 120; i++) {
        const x = rand() * size;
        a.strokeStyle = rand() > 0.5 ? 'rgba(105,88,64,0.35)' : 'rgba(255,252,240,0.35)';
        a.lineWidth = 1 + rand() * 2;
        a.beginPath();
        a.moveTo(x, 0);
        a.lineTo(x + (rand() - 0.5) * 14, size);
        a.stroke();
      }
      normalStrength = 2.4;
      break;
    }

    case 'boss_obsidian':
      drawMetalSurface(a, h, r, rand, size, '#1a1524', '#50426b', '#09060f', 88, true);
      drawStoneCracks(a, h, r, rand, size, 22, '#ff6a28', 2.6, 'rgba(220,38,38,0.45)');
      normalStrength = 3.6;
      break;

    case 'boss_crimson_armor':
      drawMetalSurface(a, h, r, rand, size, '#6e161d', '#dc4c4c', '#29060a', 72, true);
      a.strokeStyle = 'rgba(245,198,92,0.72)';
      a.lineWidth = 4;
      a.strokeRect(20, 20, size - 40, size - 40);
      normalStrength = 3.2;
      break;

    case 'obelisk_rune': {
      a.fillStyle = '#1d222b';
      a.fillRect(0, 0, size, size);
      h.fillStyle = '#787878';
      h.fillRect(0, 0, size, size);
      r.fillStyle = '#a0a0a0';
      r.fillRect(0, 0, size, size);
      drawOrganicBlotches(a, h, r, rand, size, 140, 'rgba(72,86,105,0.42)', 'rgba(10,12,18,0.58)', 6, 26);
      drawStoneCracks(a, h, r, rand, size, 14, '#0c1118', 2.4);
      // Glowing vertical carved runes
      a.strokeStyle = '#6ee7b7';
      a.lineWidth = 4;
      h.strokeStyle = '#080808';
      h.lineWidth = 6;
      for (const rx of [64, 128, 192]) {
        for (let ry = 28; ry < size - 20; ry += 58) {
          a.beginPath();
          a.moveTo(rx, ry);
          a.lineTo(rx, ry + 36);
          a.moveTo(rx - 14, ry + 12);
          a.lineTo(rx, ry + 4);
          a.lineTo(rx + 14, ry + 14);
          a.moveTo(rx - 12, ry + 26);
          a.lineTo(rx + 12, ry + 20);
          a.stroke();

          h.beginPath();
          h.moveTo(rx, ry);
          h.lineTo(rx, ry + 36);
          h.stroke();
        }
      }
      normalStrength = 3.6;
      repeat = 1;
      break;
    }
  }

  a.setTransform(1, 0, 0, 1, 0, 0);
  h.setTransform(1, 0, 0, 1, 0, 0);
  r.setTransform(1, 0, 0, 1, 0, 0);
  applyBakedAoAndGrain(a, h, r, pxSize, rand);

  return {
    map: finalizeTex(aC, true, repeat),
    normalMap: heightToNormal(hC, normalStrength * 1.18, repeat),
    roughnessMap: finalizeTex(rC, false, repeat),
  };
}

export function getPaintedPbr(id: PaintedPbrId): PaintedPbrSet | null {
  if (typeof document === 'undefined') return null;
  let set = cache.get(id);
  if (!set) {
    set = buildPaintedSet(id);
    cache.set(id, set);
  }
  return set;
}
