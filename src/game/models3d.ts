import * as THREE from 'three';
import { EnemyType, RelicId, CharacterClass, PowerDropKind } from './types';
import { getPaintedPbr, PaintedPbrId } from './charTextures';

// Shared reusable primitives for low GPU memory and fast pooling
const sharedSphereLow = new THREE.SphereGeometry(1, 10, 8);
const sharedSphereMed = new THREE.SphereGeometry(1, 16, 12);
const sharedCyl = new THREE.CylinderGeometry(1, 1, 1, 12);
const sharedCone = new THREE.ConeGeometry(1, 1, 10);
const sharedBox = new THREE.BoxGeometry(1, 1, 1);
const sharedOcta = new THREE.OctahedronGeometry(1, 0);
const sharedDodeca = new THREE.DodecahedronGeometry(1, 0);
const sharedRing = new THREE.RingGeometry(0.76, 1.0, 32);
const sharedShadowDisc = new THREE.CircleGeometry(1, 24);
const sharedPlane = new THREE.PlaneGeometry(1, 1);

// ============================================================================
// HYPERREALISTIC PROCEDURAL PBR TEXTURE SUITE (TANGENT-SPACE NORMALS + ROUGH)
// Zero external asset fetches — crisp PoE 2 / GTA 6 micro-surface detail!
// ============================================================================
export type SurfacePbrKind = 'metal' | 'chitin' | 'stone' | 'flesh' | 'cloth' | 'leather' | 'bone';

interface SurfacePbrMaps {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function seededNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeat = 2
): THREE.CanvasTexture {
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
      // 3x3 Sobel filter for crisp OpenGL tangent-space normals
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
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(out, 0, 0);

  const tex = new THREE.CanvasTexture(outC);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.needsUpdate = true;
  return tex;
}

function buildSurfacePbrMaps(kind: SurfacePbrKind): SurfacePbrMaps {
  const size = 256;
  const hC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  hC.width = hC.height = rC.width = rC.height = size;
  const h = hC.getContext('2d')!;
  const r = rC.getContext('2d')!;
  const rand = seededNoise(
    kind === 'metal' ? 101 : kind === 'chitin' ? 202 : kind === 'stone' ? 303 : kind === 'flesh' ? 404 : kind === 'cloth' ? 505 : kind === 'leather' ? 606 : 707
  );

  h.fillStyle = '#808080';
  h.fillRect(0, 0, size, size);
  r.fillStyle = kind === 'metal' ? '#606060' : kind === 'chitin' ? '#707070' : kind === 'flesh' ? '#8c8c8c' : '#c8c8c8';
  r.fillRect(0, 0, size, size);

  if (kind === 'metal') {
    for (let y = 0; y < size; y++) {
      const tone = 112 + Math.floor(rand() * 34);
      h.fillStyle = `rgb(${tone},${tone},${tone})`;
      h.fillRect(0, y, size, 1);
      const rt = 68 + Math.floor(rand() * 52);
      r.fillStyle = `rgb(${rt},${rt},${rt})`;
      r.fillRect(0, y, size, 1);
    }
    // Hammered dimples & combat micro-scratches
    for (let i = 0; i < 120; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 4 + rand() * 14;
      const g = h.createRadialGradient(x, y, 0, x, y, rad);
      const dark = rand() > 0.35;
      g.addColorStop(0, dark ? 'rgba(65,65,65,0.28)' : 'rgba(205,205,205,0.22)');
      g.addColorStop(1, 'rgba(128,128,128,0)');
      h.fillStyle = g;
      h.beginPath();
      h.arc(x, y, rad, 0, Math.PI * 2);
      h.fill();
    }
    for (let i = 0; i < 95; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 14 + rand() * 58;
      const ang = (rand() - 0.5) * 0.6;
      h.strokeStyle = rand() > 0.5 ? 'rgba(230,230,230,0.34)' : 'rgba(35,35,35,0.36)';
      h.lineWidth = 0.8 + rand() * 1.1;
      h.beginPath();
      h.moveTo(x, y);
      h.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      h.stroke();
      r.strokeStyle = 'rgba(42,42,42,0.5)';
      r.beginPath();
      r.moveTo(x, y);
      r.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      r.stroke();
    }
  } else if (kind === 'chitin') {
    // Layered organic exoskeleton scales & wet crevices
    for (let row = 0; row < 12; row++) {
      const ry = (row / 12) * size;
      h.fillStyle = 'rgba(22,22,22,0.6)';
      h.fillRect(0, ry, size, 3);
      h.fillStyle = 'rgba(218,218,218,0.45)';
      h.fillRect(0, ry + 3, size, 4);
      r.fillStyle = 'rgba(40,40,40,0.55)';
      r.fillRect(0, ry + 4, size, 11);
      r.fillStyle = 'rgba(185,185,185,0.6)';
      r.fillRect(0, ry, size, 3);
    }
    for (let i = 0; i < 240; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 2 + rand() * 9;
      h.fillStyle = rand() > 0.4 ? 'rgba(180,180,180,0.18)' : 'rgba(45,45,45,0.22)';
      h.beginPath();
      h.arc(x, y, rad, 0, Math.PI * 2);
      h.fill();
    }
  } else if (kind === 'stone') {
    for (let i = 0; i < 360; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 4 + rand() * 22;
      const v = rand() > 0.5 ? 165 + Math.floor(rand() * 75) : 35 + Math.floor(rand() * 60);
      h.fillStyle = `rgba(${v},${v},${v},0.22)`;
      h.beginPath();
      h.arc(x, y, rad, 0, Math.PI * 2);
      h.fill();
      const rv = 155 + Math.floor(rand() * 88);
      r.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
      r.beginPath();
      r.arc(x, y, rad, 0, Math.PI * 2);
      r.fill();
    }
    for (let i = 0; i < 52; i++) {
      let cx = rand() * size;
      let cy = rand() * size;
      h.strokeStyle = 'rgba(18,18,18,0.65)';
      h.lineWidth = 1.2 + rand() * 1.4;
      h.beginPath();
      h.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (rand() - 0.5) * 32;
        cy += (rand() - 0.5) * 32;
        h.lineTo(cx, cy);
      }
      h.stroke();
    }
  } else if (kind === 'flesh') {
    // Striated sinew, veins & slick wet organic pores
    for (let i = 0; i < 200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 16 + rand() * 44;
      const ang = (rand() - 0.5) * 0.45 + Math.PI * 0.5;
      h.strokeStyle = rand() > 0.42 ? 'rgba(205,205,205,0.24)' : 'rgba(32,32,32,0.34)';
      h.lineWidth = 1.6 + rand() * 2.4;
      h.beginPath();
      h.moveTo(x, y);
      h.quadraticCurveTo(x + (rand() - 0.5) * 14, y + len * 0.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      h.stroke();
      const rv = 68 + Math.floor(rand() * 88);
      r.strokeStyle = `rgba(${rv},${rv},${rv},0.35)`;
      r.lineWidth = 3;
      r.beginPath();
      r.moveTo(x, y);
      r.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      r.stroke();
    }
  } else if (kind === 'cloth') {
    for (let y = 0; y < size; y += 4) {
      h.fillStyle = (y / 4) % 2 === 0 ? 'rgba(180,180,180,0.26)' : 'rgba(78,78,78,0.24)';
      h.fillRect(0, y, size, 2);
    }
    for (let x = 0; x < size; x += 4) {
      h.fillStyle = (x / 4) % 2 === 0 ? 'rgba(195,195,195,0.22)' : 'rgba(65,65,65,0.22)';
      h.fillRect(x, 0, 2, size);
    }
  } else if (kind === 'leather') {
    for (let i = 0; i < 650; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 1.8 + rand() * 4.2;
      h.fillStyle = rand() > 0.45 ? 'rgba(195,195,195,0.26)' : 'rgba(42,42,42,0.3)';
      h.beginPath();
      h.arc(x, y, rad, 0, Math.PI * 2);
      h.fill();
      const rv = 115 + Math.floor(rand() * 85);
      r.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
      r.beginPath();
      r.arc(x, y, rad * 1.2, 0, Math.PI * 2);
      r.fill();
    }
  } else {
    // Bone: porous striated ridges
    for (let i = 0; i < 180; i++) {
      const x = rand() * size;
      const y = rand() * size;
      h.fillStyle = rand() > 0.5 ? 'rgba(215,215,215,0.22)' : 'rgba(48,48,48,0.26)';
      h.fillRect(x, y, 2 + rand() * 4, 10 + rand() * 34);
    }
  }

  const bumpMap = new THREE.CanvasTexture(hC);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(rC);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  roughnessMap.needsUpdate = true;

  const normalMap = heightCanvasToNormalTexture(
    hC,
    kind === 'stone' ? 3.2 : kind === 'chitin' ? 2.8 : kind === 'flesh' ? 2.5 : 2.1,
    2
  );

  return { normalMap, roughnessMap, bumpMap };
}

const pbrCache = new Map<SurfacePbrKind, SurfacePbrMaps>();
export function getSurfacePbr(kind: SurfacePbrKind): SurfacePbrMaps | null {
  if (typeof document === 'undefined') return null;
  let cached = pbrCache.get(kind);
  if (!cached) {
    cached = buildSurfacePbrMaps(kind);
    pbrCache.set(kind, cached);
  }
  return cached;
}

const brushedMetalBump =
  typeof document !== 'undefined' ? getSurfacePbr('metal')?.bumpMap ?? null : null;

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(3, 5, 10, 0.78)');
  grad.addColorStop(0.45, 'rgba(4, 6, 12, 0.44)');
  grad.addColorStop(0.76, 'rgba(4, 6, 12, 0.14)');
  grad.addColorStop(1, 'rgba(4, 6, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const contactShadowMat = new THREE.MeshBasicMaterial({
  map: typeof document !== 'undefined' ? createContactShadowTexture() : null,
  color: 0xffffff,
  transparent: true,
  opacity: 0.92,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
});

function createContactShadow(radius: number): THREE.Mesh {
  const m = new THREE.Mesh(sharedShadowDisc, contactShadowMat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.028;
  m.scale.setScalar(radius * 1.18);
  m.renderOrder = 1;
  return m;
}

function enableShadows(root: THREE.Object3D, cast = true, receive = true): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material !== contactShadowMat) {
      obj.castShadow = cast;
      obj.receiveShadow = receive;
    }
  });
}

export type PbrMat = THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;

function makePbrMat(
  color: number,
  options?: {
    roughness?: number;
    metalness?: number;
    emissive?: number;
    emissiveIntensity?: number;
    side?: THREE.Side;
    transparent?: boolean;
    opacity?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    bumpScale?: number;
    normalScale?: number;
    useMetalBump?: boolean;
    surface?: SurfacePbrKind;
    painted?: PaintedPbrId;
    sheen?: number;
    sheenColor?: number;
    tintMultiply?: boolean;
  }
): PbrMat {
  const paintedSet = options?.painted ? getPaintedPbr(options.painted) : null;
  const inferSurface = (): SurfacePbrKind | undefined => {
    if (options?.surface) return options.surface;
    if (options?.useMetalBump || (options?.metalness ?? 0) >= 0.6) return 'metal';
    if ((options?.clearcoat ?? 0) > 0.15) return 'chitin';
    if ((options?.roughness ?? 0.68) >= 0.88) return 'stone';
    return 'leather';
  };
  const surf = paintedSet ? undefined : inferSurface();
  const maps = surf ? getSurfacePbr(surf) : null;
  const usePhysical =
    (options?.clearcoat !== undefined && options.clearcoat > 0) ||
    (options?.sheen !== undefined && options.sheen > 0);
  const baseParams: THREE.MeshStandardMaterialParameters = {
    color: paintedSet && !options?.tintMultiply ? 0xffffff : color,
    roughness: options?.roughness ?? 0.68,
    metalness: options?.metalness ?? 0.08,
    emissive: options?.emissive ?? 0x000000,
    emissiveIntensity: options?.emissiveIntensity ?? 0,
    side: options?.side ?? THREE.FrontSide,
    transparent: options?.transparent ?? false,
    opacity: options?.opacity ?? 1,
    envMapIntensity: 1.25,
  };
  if (paintedSet) {
    baseParams.map = paintedSet.map;
    baseParams.normalMap = paintedSet.normalMap;
    const ns = options?.normalScale ?? 1.05;
    baseParams.normalScale = new THREE.Vector2(ns, ns);
    baseParams.roughnessMap = paintedSet.roughnessMap;
  } else if (maps) {
    baseParams.normalMap = maps.normalMap;
    const ns = options?.normalScale ?? (surf === 'stone' ? 0.95 : surf === 'chitin' ? 0.88 : surf === 'metal' ? 0.58 : 0.72);
    baseParams.normalScale = new THREE.Vector2(ns, ns);
    baseParams.roughnessMap = maps.roughnessMap;
  } else if (options?.useMetalBump && brushedMetalBump) {
    baseParams.bumpMap = brushedMetalBump;
    baseParams.bumpScale = options.bumpScale ?? 0.04;
  }
  if (usePhysical) {
    return new THREE.MeshPhysicalMaterial({
      ...baseParams,
      clearcoat: options?.clearcoat ?? 0,
      clearcoatRoughness: options?.clearcoatRoughness ?? 0.16,
      sheen: options?.sheen ?? 0,
      sheenColor: new THREE.Color(options?.sheenColor ?? 0x94a3b8),
    });
  }
  return new THREE.MeshStandardMaterial(baseParams);
}

// ============================================================================
// KATARINA-STYLE CURVED SERRATED DAGGER (SHARED BY HELD & THROWN BLADES!)
// ============================================================================
function createKatarinaBladeGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // Start at hilt tang bottom
  shape.moveTo(0.0, -0.045);
  // Sweeping sharp belly curving forward & upward like Katarina's Noxian curved daggers
  shape.quadraticCurveTo(0.28, -0.095, 0.56, -0.05);
  shape.quadraticCurveTo(0.76, -0.015, 0.92, 0.085); // Razor-curved upturned tip
  // Back to dorsal spine with 3 aggressive serrated notches near the guard!
  shape.quadraticCurveTo(0.72, 0.088, 0.52, 0.072);
  shape.lineTo(0.45, 0.115); // Serration tooth 3
  shape.lineTo(0.41, 0.068);
  shape.lineTo(0.32, 0.125); // Serration tooth 2
  shape.lineTo(0.28, 0.066);
  shape.lineTo(0.18, 0.132); // Serration tooth 1 (largest near hilt)
  shape.lineTo(0.13, 0.062);
  shape.lineTo(0.0, 0.055);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.center();
  // Re-shift so base sits at x = 0.08 and blade extends forward along +X
  geo.translate(0.45, 0.015, 0);
  geo.computeVertexNormals();
  return geo;
}

function createKatarinaGuardGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  // Ornate Noxian winged crimson-gold crossguard silhouette
  s.moveTo(-0.04, 0.0);
  s.lineTo(0.02, 0.15);
  s.lineTo(0.08, 0.21);
  s.lineTo(0.05, 0.07);
  s.lineTo(0.13, 0.0);
  s.lineTo(0.05, -0.07);
  s.lineTo(0.08, -0.21);
  s.lineTo(0.02, -0.15);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.048,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.024);
  geo.computeVertexNormals();
  return geo;
}

const katarinaBladeGeo = createKatarinaBladeGeometry();
const katarinaGuardGeo = createKatarinaGuardGeometry();

const katarinaSteelMat = new THREE.MeshPhysicalMaterial({
  color: 0xe6edf6,
  roughness: 0.2,
  metalness: 0.96,
  clearcoat: 0.85,
  clearcoatRoughness: 0.1,
  normalMap: getSurfacePbr('metal')?.normalMap ?? null,
  normalScale: new THREE.Vector2(0.55, 0.55),
  roughnessMap: getSurfacePbr('metal')?.roughnessMap ?? null,
  envMapIntensity: 1.65,
  emissive: 0x6b1114,
  emissiveIntensity: 0.34,
});

const katarinaCrimsonEdgeMat = new THREE.MeshStandardMaterial({
  color: 0xff8a5b,
  emissive: 0xf94d1e,
  emissiveIntensity: 2.35, // Triggers crisp selective UnrealBloom flame edge!
  roughness: 0.14,
  metalness: 0.4,
});

const katarinaGoldGuardMat = new THREE.MeshPhysicalMaterial({
  color: 0xd9ad58,
  roughness: 0.24,
  metalness: 0.94,
  clearcoat: 0.45,
  normalMap: getSurfacePbr('metal')?.normalMap ?? null,
  normalScale: new THREE.Vector2(0.45, 0.45),
  envMapIntensity: 1.45,
});

const katarinaLeatherGripMat = new THREE.MeshStandardMaterial({
  color: 0x26141a,
  roughness: 0.86,
  metalness: 0.06,
  normalMap: getSurfacePbr('leather')?.normalMap ?? null,
  normalScale: new THREE.Vector2(0.7, 0.7),
});

export interface KatarinaDaggerResult {
  group: THREE.Group;
  edgeStrip: THREE.Mesh;
  flameAura: THREE.Mesh;
}

export function createKatarinaDaggerGroup(isThrown = false): KatarinaDaggerResult {
  const group = new THREE.Group();

  // Wrapped dark-crimson leather grip
  const grip = new THREE.Mesh(sharedCyl, katarinaLeatherGripMat);
  grip.rotation.z = Math.PI / 2;
  grip.scale.set(0.028, 0.26, 0.036);
  grip.position.x = -0.14;
  group.add(grip);

  // Brass wrap bands along handle
  for (const bx of [-0.21, -0.14, -0.07]) {
    const band = new THREE.Mesh(sharedCyl, katarinaGoldGuardMat);
    band.rotation.z = Math.PI / 2;
    band.scale.set(0.032, 0.022, 0.04);
    band.position.x = bx;
    group.add(band);
  }

  // Sharp Noxian diamond pommel
  const pommel = new THREE.Mesh(sharedOcta, katarinaGoldGuardMat);
  pommel.scale.set(0.058, 0.042, 0.042);
  pommel.position.x = -0.29;
  group.add(pommel);

  // Ornate winged crossguard
  const guard = new THREE.Mesh(katarinaGuardGeo, katarinaGoldGuardMat);
  guard.position.x = -0.02;
  group.add(guard);

  // Curved serrated high-metalness blade
  const blade = new THREE.Mesh(katarinaBladeGeo, katarinaSteelMat);
  blade.position.x = 0.01;
  group.add(blade);

  // Heated crimson fuller / glowing ember edge streak
  const edgeStrip = new THREE.Mesh(
    sharedBox,
    isThrown ? katarinaCrimsonEdgeMat.clone() : katarinaCrimsonEdgeMat
  );
  edgeStrip.scale.set(0.68, 0.028, 0.048);
  edgeStrip.position.set(0.42, -0.018, 0);
  edgeStrip.rotation.z = 0.08;
  group.add(edgeStrip);

  // Flame shimmer aura ribbon (additive, zero depth write)
  const flameAura = new THREE.Mesh(
    sharedPlane,
    new THREE.MeshBasicMaterial({
      color: 0xdc2626,
      transparent: true,
      opacity: isThrown ? 0.56 : 0.34,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  flameAura.scale.set(0.95, 0.3, 1);
  flameAura.position.set(0.48, 0.04, 0);
  if (isThrown) {
    flameAura.rotation.x = -Math.PI / 2;
  }
  group.add(flameAura);

  return { group, edgeStrip, flameAura };
}

// ============================================================================
// VISIBLE EQUIPPED RELIC RIG (WINGS + RUNIC HALO)
// ============================================================================
export interface RelicRig {
  root: THREE.Group;
  gladeGroup: THREE.Group;
  frostGroup: THREE.Group;
  gladeWingL: THREE.Group;
  gladeWingR: THREE.Group;
  gladeHalo: THREE.Group;
  frostWingL: THREE.Group;
  frostWingR: THREE.Group;
  frostHalo: THREE.Group;
}

function createWingMesh(
  isFrost: boolean,
  sideSign: number
): THREE.Group {
  const wing = new THREE.Group();
  wing.position.set(-0.22, 0.34, sideSign * 0.14);

  const strutMat = makePbrMat(isFrost ? 0x94a3b8 : 0x6b522c, {
    roughness: 0.28,
    metalness: 0.9,
    useMetalBump: true,
  });

  const primaryMat = makePbrMat(isFrost ? 0x1e3a5f : 0x1c2823, {
    roughness: isFrost ? 0.16 : 0.52,
    metalness: isFrost ? 0.72 : 0.28,
    clearcoat: isFrost ? 0.85 : 0.25,
    clearcoatRoughness: 0.12,
    emissive: isFrost ? 0x0284c7 : 0x065f46,
    emissiveIntensity: isFrost ? 0.55 : 0.35,
  });

  const tipMat = makePbrMat(isFrost ? 0x7dd3fc : 0x34d399, {
    roughness: 0.18,
    metalness: 0.4,
    emissive: isFrost ? 0x38bdf8 : 0x10b981,
    emissiveIntensity: isFrost ? 1.2 : 0.88,
    transparent: isFrost,
    opacity: isFrost ? 0.88 : 1,
  });

  // Main articulated leading bone/frame spar sweeping up & out
  const spar = new THREE.Mesh(sharedBox, strutMat);
  spar.scale.set(0.065, 0.92, 0.065);
  spar.position.set(-0.16, 0.36, sideSign * 0.38);
  spar.rotation.x = sideSign * 0.78;
  spar.rotation.z = 0.28;
  wing.add(spar);

  // Layered feathers (Glade) or crystalline glacier blade-plumes (Frost)
  const count = isFrost ? 6 : 5;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const len = (isFrost ? 1.18 : 1.02) - t * 0.36;
    const width = isFrost ? 0.14 : 0.17;
    const fGeo = isFrost ? sharedOcta : sharedBox;
    const feather = new THREE.Mesh(fGeo, i % 2 === 0 ? primaryMat : tipMat);
    if (isFrost) {
      feather.scale.set(0.04, len * 0.55, width);
    } else {
      feather.scale.set(0.042, len, width);
    }
    feather.position.set(
      -0.28 - t * 0.12,
      0.56 - t * 0.52,
      sideSign * (0.36 + t * 0.68 - Math.pow(t, 2) * 0.28)
    );
    feather.rotation.x = sideSign * (0.95 - t * 0.46);
    feather.rotation.z = 0.36 + t * 0.24;
    wing.add(feather);
  }

  // Secondary lower crest strut
  const innerCrest = new THREE.Mesh(sharedOcta, tipMat);
  innerCrest.scale.set(0.04, 0.36, 0.11);
  innerCrest.position.set(-0.22, -0.05, sideSign * 0.46);
  innerCrest.rotation.x = sideSign * 0.48;
  innerCrest.rotation.z = 0.58;
  wing.add(innerCrest);

  return wing;
}

function createRunicHalo(isFrost: boolean): THREE.Group {
  const halo = new THREE.Group();
  halo.position.set(-0.28, 0.58, 0);
  halo.rotation.y = Math.PI / 2;

  const metalMat = makePbrMat(isFrost ? 0xbae6fd : 0xd4a94e, {
    roughness: 0.22,
    metalness: 0.92,
    emissive: isFrost ? 0x38bdf8 : 0xb45309,
    emissiveIntensity: isFrost ? 1.15 : 0.72,
  });

  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.028, 8, 32),
    metalMat
  );
  halo.add(outerRing);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.41, 0.015, 6, 24),
    metalMat
  );
  halo.add(innerRing);

  const shardCount = isFrost ? 8 : 6;
  for (let i = 0; i < shardCount; i++) {
    const a = (i / shardCount) * Math.PI * 2;
    const shard = new THREE.Mesh(sharedOcta, metalMat);
    shard.scale.set(0.048, isFrost ? 0.14 : 0.11, 0.036);
    shard.position.set(Math.cos(a) * 0.56, Math.sin(a) * 0.56, 0);
    shard.rotation.z = a - Math.PI / 2;
    halo.add(shard);
  }

  return halo;
}

function buildRelicRig(): RelicRig {
  const root = new THREE.Group();

  const gladeGroup = new THREE.Group();
  const gladeWingL = createWingMesh(false, -1);
  const gladeWingR = createWingMesh(false, 1);
  const gladeHalo = createRunicHalo(false);
  gladeGroup.add(gladeWingL, gladeWingR, gladeHalo);
  gladeGroup.visible = false;

  const frostGroup = new THREE.Group();
  const frostWingL = createWingMesh(true, -1);
  const frostWingR = createWingMesh(true, 1);
  const frostHalo = createRunicHalo(true);
  frostGroup.add(frostWingL, frostWingR, frostHalo);
  frostGroup.visible = false;

  root.add(gladeGroup, frostGroup);
  return {
    root,
    gladeGroup,
    frostGroup,
    gladeWingL,
    gladeWingR,
    gladeHalo,
    frostWingL,
    frostWingR,
    frostHalo,
  };
}

export function applyHeroRelic(rig: HeroRig, relicId: RelicId | null): void {
  if (rig.equippedRelic === relicId) return;
  rig.equippedRelic = relicId;
  rig.relicRig.gladeGroup.visible = relicId === 'glade_wings';
  rig.relicRig.frostGroup.visible = relicId === 'frost_wings';
}

// ============================================================================
// HERO RIG (FULL DARK PBR REALISM — AION 2)
// ============================================================================
export interface HeroRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  upperBody: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftFoot: THREE.Group;
  rightFoot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  headGroup: THREE.Group;
  ponytail: THREE.Group;
  cloakOrScarf: THREE.Mesh;
  // Visible equipped relic wings + runic halo
  relicRig: RelicRig;
  equippedRelic: RelicId | null;
  // Archer specifics
  bowGroup?: THREE.Group;
  bowUpperLimb?: THREE.Group;
  bowLowerLimb?: THREE.Group;
  bowStringGeo?: THREE.BufferGeometry;
  nockedArrow?: THREE.Group;
  arrowChargeMat?: THREE.MeshStandardMaterial;
  // Gunslinger specifics
  leftFlash?: THREE.Group;
  rightFlash?: THREE.Group;
  // Assassin specifics (Katarina curved serrated daggers!)
  leftDaggerFlame?: THREE.Mesh;
  rightDaggerFlame?: THREE.Mesh;
  // Priest specifics (Winged Golden Staff & Celestial Halo — matte by default, glows only on E/R!)
  priestHalo?: THREE.Group;
  priestHaloMat?: THREE.MeshStandardMaterial;
  circletGemMat?: THREE.MeshStandardMaterial;
  staffCrystal?: THREE.Mesh;
  staffCrystalMat?: THREE.MeshStandardMaterial;
  // Diegetic combat rings & shields
  shieldDome: THREE.Mesh;
  skillQRing: THREE.Mesh;
  skillERing: THREE.Mesh;
  skillRRing: THREE.Mesh;
  slowRing: THREE.Mesh;
  buffDmgRing: THREE.Mesh;
  buffSpdRing: THREE.Mesh;
  // Hit flash materials
  flashMaterials: PbrMat[];
  baseEmissives: THREE.Color[];
  baseEmissiveIntensities: number[];
}

export function createHeroModel(cls: CharacterClass): HeroRig {
  const group = new THREE.Group();
  group.add(createContactShadow(1.02));

  const bodyGroup = new THREE.Group();
  bodyGroup.scale.setScalar(1.42);
  group.add(bodyGroup);

  const isArcher = cls === 'archer';
  const isAssassin = cls === 'assassin';
  const isPriest = cls === 'priest';
  const flashMaterials: PbrMat[] = [];

  const reg = <T extends PbrMat>(mat: T): T => {
    flashMaterials.push(mat);
    return mat;
  };

  // Realistic painted PBR materials for ALL 4 hero classes (albedo map + normal + roughness)
  const skinMat = reg(
    makePbrMat(0xffffff, {
      painted: isPriest || isAssassin ? 'skin_light' : 'skin_warm',
      roughness: isPriest ? 0.78 : 0.72,
      metalness: 0.01,
      normalScale: 0.65,
    })
  );
  const hairMat = reg(
    makePbrMat(0xffffff, {
      painted: isPriest ? 'hair_blonde' : isAssassin ? 'hair_auburn' : isArcher ? 'hair_brown' : 'hair_raven',
      roughness: isPriest ? 0.68 : 0.56,
      metalness: isPriest ? 0.06 : 0.12,
      normalScale: 0.95,
    })
  );
  const bootMat = reg(
    makePbrMat(0xffffff, {
      painted: isPriest ? 'cloth_priest' : isArcher ? 'leather_brown' : 'leather_dark',
      roughness: isPriest ? 1.0 : 0.66,
      metalness: isPriest ? 0.0 : 0.14,
      normalScale: 1.0,
    })
  );
  const leggingMat = reg(
    makePbrMat(0xffffff, {
      painted: isPriest ? 'cloth_priest' : isAssassin ? 'cloth_assassin' : isArcher ? 'cloth_archer' : 'cloth_gunslinger',
      roughness: isPriest ? 1.0 : 0.88,
      metalness: isPriest ? 0.0 : 0.04,
      normalScale: 0.95,
      sheen: isPriest ? 0 : 0.35,
    })
  );
  const tunicMat = reg(
    makePbrMat(0xffffff, {
      painted: isPriest ? 'cloth_priest' : isAssassin ? 'cloth_assassin' : isArcher ? 'cloth_archer' : 'cloth_gunslinger',
      roughness: isPriest ? 1.0 : 0.82,
      metalness: isPriest ? 0.0 : 0.04,
      normalScale: 1.05,
      sheen: isPriest ? 0 : 0.45,
    })
  );
  const accentClothMat = reg(
    makePbrMat(0xffffff, {
      painted: isPriest ? 'cloth_priest_accent' : isAssassin ? 'cloth_assassin' : isArcher ? 'cloth_archer_accent' : 'cloth_crimson',
      roughness: isPriest ? 0.96 : 0.88,
      metalness: isPriest ? 0.0 : 0.04,
      side: THREE.DoubleSide,
      normalScale: 1.0,
      sheen: isPriest ? 0 : 0.45,
    })
  );
  const armorMetalMat = reg(
    makePbrMat(0xffffff, {
      painted: isPriest ? 'gold_ornate' : isAssassin ? 'gold_ornate' : isArcher ? 'gold_ornate' : 'steel_bright',
      roughness: isPriest ? 0.46 : 0.24,
      metalness: isPriest ? 0.62 : 0.92,
      clearcoat: isPriest ? 0.0 : 0.4,
      clearcoatRoughness: 0.18,
      normalScale: 0.9,
    })
  );
  let circletGemMat: THREE.MeshStandardMaterial | undefined;
  const cobaltWingMat = reg(
    makePbrMat(0x3b64b8, {
      painted: 'steel_dark',
      tintMultiply: true,
      roughness: 0.24,
      metalness: 0.9,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.22,
      clearcoat: 0.65,
      clearcoatRoughness: 0.15,
      normalScale: 0.95,
    })
  );
  const filigreeVioletMat = reg(
    makePbrMat(0x73529c, {
      painted: 'steel_dark',
      tintMultiply: true,
      roughness: 0.34,
      metalness: 0.78,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.12,
      normalScale: 1.0,
    })
  );
  const darkLeatherMat = reg(
    makePbrMat(0xffffff, {
      painted: isPriest ? 'gold_ornate' : isArcher ? 'leather_brown' : 'leather_dark',
      roughness: isPriest ? 0.56 : 0.82,
      metalness: isPriest ? 0.42 : 0.08,
      normalScale: 1.05,
    })
  );

  // ---- LEGS, KNEES & SLIM ATHLETIC BOOTS ----
  const buildLeg = (zOffset: number): { hip: THREE.Group; knee: THREE.Group; foot: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(0, 0.88, zOffset);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.102, 0.072, 0.48, 12),
      leggingMat
    );
    thigh.position.y = -0.24;
    hip.add(thigh);

    if (isAssassin) {
      const sideSign = zOffset > 0 ? 1 : -1;
      const plate = new THREE.Mesh(sharedBox, filigreeVioletMat);
      plate.scale.set(0.115, 0.31, 0.036);
      plate.position.set(0.025, -0.22, sideSign * 0.088);
      hip.add(plate);

      const trim = new THREE.Mesh(sharedBox, armorMetalMat);
      trim.scale.set(0.13, 0.028, 0.044);
      trim.position.set(0.025, -0.07, sideSign * 0.09);
      hip.add(trim);
    }

    const knee = new THREE.Group();
    knee.position.set(0, -0.45, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(sharedSphereLow, isAssassin ? armorMetalMat : darkLeatherMat);
    kneeCap.scale.set(0.072, 0.064, 0.068);
    kneeCap.position.set(0.014, 0, 0);
    knee.add(kneeCap);

    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.084, 0.074, 0.052, 12),
      armorMetalMat
    );
    cuff.position.y = -0.02;
    knee.add(cuff);

    const bootShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.074, 0.058, 0.40, 12),
      bootMat
    );
    bootShaft.position.y = -0.22;
    knee.add(bootShaft);

    const footPivot = new THREE.Group();
    footPivot.position.set(0, -0.41, 0);
    knee.add(footPivot);

    const foot = new THREE.Mesh(sharedSphereLow, bootMat);
    foot.scale.set(0.145, 0.048, 0.064);
    foot.position.set(0.068, -0.012, 0);
    footPivot.add(foot);

    const toeCap = new THREE.Mesh(sharedSphereLow, isAssassin ? armorMetalMat : darkLeatherMat);
    toeCap.scale.set(0.068, 0.04, 0.054);
    toeCap.position.set(0.155, -0.016, 0);
    footPivot.add(toeCap);

    return { hip, knee, foot: footPivot };
  };

  const legL = buildLeg(-0.125);
  const legR = buildLeg(0.125);
  const leftLeg = legL.hip;
  const rightLeg = legR.hip;
  const leftKnee = legL.knee;
  const rightKnee = legR.knee;
  const leftFoot = legL.foot;
  const rightFoot = legR.foot;
  bodyGroup.add(leftLeg, rightLeg);

  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, isAssassin ? 0.28 : 0.325, isAssassin ? 0.36 : 0.46, 16, 1, false),
    tunicMat
  );
  skirt.position.y = isAssassin ? 0.87 : 0.84;
  bodyGroup.add(skirt);

  // ---- UPPER BODY (athletic V-taper human silhouette) ----
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 1.02, 0);
  bodyGroup.add(upperBody);

  // Mount visible equipped Relic Wings + Halo directly behind the hero's shoulders
  const relicRig = buildRelicRig();
  upperBody.add(relicRig.root);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.168, 0.178, 0.082, 16),
    darkLeatherMat
  );
  belt.position.y = 0.02;
  upperBody.add(belt);

  const buckle = new THREE.Mesh(sharedBox, armorMetalMat);
  buckle.scale.set(0.044, 0.076, 0.095);
  buckle.position.set(0.162, 0.02, 0);
  upperBody.add(buckle);

  const bodice = new THREE.Mesh(
    new THREE.CylinderGeometry(0.212, 0.146, 0.49, 16),
    tunicMat
  );
  bodice.position.y = 0.28;
  bodice.scale.set(0.76, 1, 1.02);
  upperBody.add(bodice);

  const harness = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.158, 0.27, 16),
    isAssassin ? filigreeVioletMat : darkLeatherMat
  );
  harness.position.set(0.012, 0.33, 0);
  harness.scale.set(0.79, 1, 1.0);
  upperBody.add(harness);

  const clasp = new THREE.Mesh(sharedOcta, isAssassin ? cobaltWingMat : armorMetalMat);
  clasp.scale.set(0.032, 0.062, 0.042);
  clasp.position.set(0.184, 0.35, 0);
  upperBody.add(clasp);

  // Detailed PBR Belt Pouches & Hip Tassets
  for (const side of [-1, 1]) {
    const pouch = new THREE.Mesh(sharedBox, darkLeatherMat);
    pouch.scale.set(0.085, 0.11, 0.095);
    pouch.position.set(0.04, -0.02, side * 0.22);
    upperBody.add(pouch);

    const tasset = new THREE.Mesh(sharedBox, isAssassin ? filigreeVioletMat : isPriest ? accentClothMat : darkLeatherMat);
    tasset.scale.set(0.11, 0.26, 0.16);
    tasset.position.set(0.06, -0.14, side * 0.19);
    tasset.rotation.x = side * 0.18;
    upperBody.add(tasset);

    const tassetTrim = new THREE.Mesh(sharedBox, armorMetalMat);
    tassetTrim.scale.set(0.03, 0.24, 0.15);
    tassetTrim.position.set(0.11, -0.14, side * 0.19);
    tassetTrim.rotation.x = side * 0.18;
    upperBody.add(tassetTrim);
  }

  // Sculpted Gorget / Collar Ring
  const gorget = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.028, 8, 18), armorMetalMat);
  gorget.rotation.x = Math.PI / 2;
  gorget.position.set(0.02, 0.49, 0);
  upperBody.add(gorget);

  // Detailed PBR Shoulder Pauldrons
  for (const side of [-1, 1]) {
    if (isAssassin) {
      const baseP = new THREE.Mesh(sharedDodeca, armorMetalMat);
      baseP.scale.set(0.16, 0.13, 0.18);
      baseP.position.set(0, 0.46, side * 0.28);
      upperBody.add(baseP);

      const wingMain = new THREE.Mesh(sharedCone, cobaltWingMat);
      wingMain.scale.set(0.075, 0.56, 0.16);
      wingMain.position.set(-0.02, 0.72, side * 0.36);
      wingMain.rotation.x = side * -0.34;
      wingMain.rotation.z = 0.12;
      upperBody.add(wingMain);

      const wingBack = new THREE.Mesh(sharedCone, filigreeVioletMat);
      wingBack.scale.set(0.065, 0.42, 0.14);
      wingBack.position.set(-0.1, 0.64, side * 0.39);
      wingBack.rotation.x = side * -0.45;
      wingBack.rotation.z = 0.3;
      upperBody.add(wingBack);
    } else {
      const pauldron = new THREE.Mesh(sharedSphereLow, isArcher ? accentClothMat : darkLeatherMat);
      pauldron.scale.set(0.155, 0.12, 0.165);
      pauldron.position.set(0, 0.44, side * 0.27);
      upperBody.add(pauldron);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.018, 6, 14), armorMetalMat);
      rim.rotation.y = Math.PI / 2;
      rim.position.set(0, 0.41, side * 0.27);
      upperBody.add(rim);

      const trim = new THREE.Mesh(sharedSphereLow, armorMetalMat);
      trim.scale.set(0.082, 0.058, 0.092);
      trim.position.set(0.052, 0.46, side * 0.292);
      upperBody.add(trim);
    }
  }

  // Flowing cloak or Gunslinger crimson scarf
  const cloakOrScarf = new THREE.Mesh(
    isArcher || isAssassin
      ? new THREE.CylinderGeometry(
          0.22,
          isAssassin ? 0.54 : 0.44,
          isAssassin ? 1.15 : 0.96,
          14,
          1,
          true,
          Math.PI * 0.52,
          Math.PI * 0.96
        )
      : new THREE.BoxGeometry(0.74, 0.072, 0.24),
    accentClothMat
  );
  if (isArcher || isAssassin) {
    cloakOrScarf.position.set(-0.08, isAssassin ? -0.02 : 0.04, 0);
    cloakOrScarf.rotation.z = isAssassin ? -0.26 : -0.22;
  } else {
    cloakOrScarf.position.set(-0.44, 0.38, 0);
    cloakOrScarf.rotation.z = 0.24;
  }
  upperBody.add(cloakOrScarf);

  // ---- HEAD & HAIR (realistic 1:6.8 human head-to-body ratio, not bobble/Lego!) ----
  const headGroup = new THREE.Group();
  headGroup.position.set(0.02, 0.65, 0);
  headGroup.scale.setScalar(0.82);
  upperBody.add(headGroup);

  const neck = new THREE.Mesh(sharedCyl, skinMat);
  neck.scale.set(0.062, 0.18, 0.062);
  neck.position.y = -0.10;
  headGroup.add(neck);

  const head = new THREE.Mesh(sharedSphereMed, skinMat);
  head.scale.set(0.162, 0.196, 0.148);
  head.position.y = 0.06;
  headGroup.add(head);

  const eyeMat = new THREE.MeshBasicMaterial({
    color: isPriest ? 0x38bdf8 : isAssassin ? 0x10b981 : isArcher ? 0x34d399 : 0xf59e0b,
  });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(sharedSphereLow, eyeMat);
    eye.scale.set(0.02, 0.02, 0.024);
    eye.position.set(0.146, 0.078, side * 0.052);
    headGroup.add(eye);
  }

  if (isAssassin) {
    const mask = new THREE.Mesh(
      new THREE.CylinderGeometry(0.168, 0.128, 0.14, 14, 1, false, -Math.PI * 0.48, Math.PI * 0.96),
      darkLeatherMat
    );
    mask.position.set(0.02, 0.0, 0);
    mask.rotation.y = Math.PI * 0.5;
    headGroup.add(mask);

    const goldNoseTrim = new THREE.Mesh(sharedOcta, armorMetalMat);
    goldNoseTrim.scale.set(0.026, 0.032, 0.054);
    goldNoseTrim.position.set(0.174, 0.045, 0);
    headGroup.add(goldNoseTrim);
  }

  const hairCrown = new THREE.Mesh(sharedSphereMed, hairMat);
  hairCrown.scale.set(0.184, 0.205, 0.176);
  hairCrown.position.set(-0.03, 0.095, 0);
  headGroup.add(hairCrown);

  const ponytail = new THREE.Group();
  ponytail.position.set(-0.14, 0.09, 0);
  if (isAssassin) {
    const bang = new THREE.Mesh(sharedCone, hairMat);
    bang.scale.set(0.075, 0.34, 0.075);
    bang.position.set(0.24, 0.02, -0.14);
    bang.rotation.z = -0.35;
    bang.rotation.x = 0.22;
    ponytail.add(bang);

    const mane = new THREE.Mesh(new THREE.ConeGeometry(0.165, 0.78, 10), hairMat);
    mane.position.set(-0.18, -0.26, 0);
    mane.rotation.z = -0.42;
    ponytail.add(mane);
  } else {
    const hairTie = new THREE.Mesh(sharedCyl, armorMetalMat);
    hairTie.rotation.z = Math.PI / 2;
    hairTie.scale.set(0.055, 0.05, 0.055);
    ponytail.add(hairTie);

    const hairTail = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.52, 10), hairMat);
    hairTail.position.set(-0.14, -0.18, 0);
    hairTail.rotation.z = -0.58;
    ponytail.add(hairTail);
  }
  headGroup.add(ponytail);

  if (isArcher) {
    const hood = new THREE.Mesh(sharedSphereLow, accentClothMat);
    hood.scale.set(0.212, 0.222, 0.222);
    hood.position.set(-0.06, 0.11, 0);
    headGroup.add(hood);

    const quiver = new THREE.Mesh(sharedCyl, darkLeatherMat);
    quiver.scale.set(0.076, 0.5, 0.076);
    quiver.position.set(-0.22, 0.25, 0.1);
    quiver.rotation.z = 0.26;
    quiver.rotation.x = 0.18;
    upperBody.add(quiver);

    const fletchMat = makePbrMat(0x6ee7b7, {
      emissive: 0x059669,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    for (let i = 0; i < 4; i++) {
      const fletch = new THREE.Mesh(sharedCone, fletchMat);
      fletch.scale.set(0.028, 0.13, 0.028);
      fletch.position.set(-0.27 + i * 0.018, 0.51, 0.06 + i * 0.028);
      fletch.rotation.z = 0.25;
      upperBody.add(fletch);
    }
  } else if (isPriest) {
    // High Priestess golden circlet + flowing white-gold veil
    const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 8, 20), armorMetalMat);
    circlet.rotation.x = Math.PI / 2 - 0.16;
    circlet.position.set(0.02, 0.17, 0);
    headGroup.add(circlet);

    const circletGemMatRef = new THREE.MeshStandardMaterial({
      color: 0xa68e53,
      emissive: 0xf59e0b,
      emissiveIntensity: 0, // Zero light by default — lights up ONLY during E/R buff!
      roughness: 0.52,
      metalness: 0.35,
    });
    const gem = new THREE.Mesh(sharedOcta, circletGemMatRef);
    gem.scale.set(0.032, 0.055, 0.032);
    gem.position.set(0.195, 0.19, 0);
    headGroup.add(gem);
    circletGemMat = circletGemMatRef;

    const veil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.36, 0.85, 12, 1, true, Math.PI * 0.55, Math.PI * 0.9),
      tunicMat
    );
    veil.position.set(-0.12, -0.22, 0);
    veil.rotation.z = -0.28;
    headGroup.add(veil);

    const sash = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.54, 0.32), accentClothMat);
    sash.position.set(0.08, -0.45, 0);
    headGroup.add(sash);
  } else if (!isAssassin) {
    const hatBrim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.43, 0.04, 20),
      darkLeatherMat
    );
    hatBrim.position.set(-0.01, 0.21, 0);
    hatBrim.rotation.z = 0.08;
    headGroup.add(hatBrim);

    const hatCrown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.21, 0.22, 16),
      darkLeatherMat
    );
    hatCrown.position.set(-0.01, 0.32, 0);
    hatCrown.rotation.z = 0.08;
    headGroup.add(hatCrown);

    const hatBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.215, 0.218, 0.056, 16),
      accentClothMat
    );
    hatBand.position.set(-0.01, 0.25, 0);
    hatBand.rotation.z = 0.08;
    headGroup.add(hatBand);

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.056, 8, 16),
      accentClothMat
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, -0.13, 0);
    headGroup.add(collar);
  }

  // ---- ARTICULATED ARMS ----
  const buildArmRig = (x: number, y: number, z: number): { shoulder: THREE.Group; elbow: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(x, y, z);
    upperBody.add(shoulder);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.058, 0.048, 0.31, 10),
      tunicMat
    );
    upperArm.rotation.z = -Math.PI / 2;
    upperArm.position.set(0.145, 0, 0);
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0.285, 0, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.054, 0.044, 0.27, 10),
      isAssassin ? armorMetalMat : darkLeatherMat
    );
    forearm.rotation.z = -Math.PI / 2;
    forearm.position.set(0.13, 0, 0);
    elbow.add(forearm);

    const bracerRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.052, 0.038, 10),
      armorMetalMat
    );
    bracerRim.rotation.z = -Math.PI / 2;
    bracerRim.position.set(0.225, 0, 0);
    elbow.add(bracerRim);

    const hand = new THREE.Mesh(sharedSphereLow, isAssassin ? darkLeatherMat : skinMat);
    hand.scale.setScalar(0.052);
    hand.position.set(0.282, 0, 0);
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const armL = buildArmRig(isArcher ? 0.1 : 0.05, 0.39, isArcher ? -0.16 : -0.27);
  const armR = buildArmRig(isArcher ? 0.02 : 0.05, 0.39, isArcher ? 0.18 : 0.27);
  const leftArm = armL.shoulder;
  const rightArm = armR.shoulder;
  const leftElbow = armL.elbow;
  const rightElbow = armR.elbow;

  let bowGroup: THREE.Group | undefined;
  let bowUpperLimb: THREE.Group | undefined;
  let bowLowerLimb: THREE.Group | undefined;
  let bowStringGeo: THREE.BufferGeometry | undefined;
  let nockedArrow: THREE.Group | undefined;
  let arrowChargeMat: THREE.MeshStandardMaterial | undefined;
  let leftFlash: THREE.Group | undefined;
  let rightFlash: THREE.Group | undefined;
  let leftDaggerFlame: THREE.Mesh | undefined;
  let rightDaggerFlame: THREE.Mesh | undefined;
  let priestHalo: THREE.Group | undefined;
  let priestHaloMat: THREE.MeshStandardMaterial | undefined;
  let staffCrystal: THREE.Mesh | undefined;
  let staffCrystalMat: THREE.MeshStandardMaterial | undefined;

  if (isArcher) {
    bowGroup = new THREE.Group();
    bowGroup.position.set(0.32, 0, 0.11);
    leftElbow.add(bowGroup);

    const bowWoodMat = makePbrMat(0xffffff, { painted: 'wood_walnut', roughness: 0.76, metalness: 0.04, normalScale: 1.0 });
    const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.32, 10), darkLeatherMat);
    bowGroup.add(riser);

    bowUpperLimb = new THREE.Group();
    bowUpperLimb.position.set(0, 0.14, 0);
    const upperCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.04, 0.28, 0),
      new THREE.Vector3(-0.18, 0.5, 0),
      new THREE.Vector3(-0.24, 0.58, 0),
    ]);
    bowUpperLimb.add(new THREE.Mesh(new THREE.TubeGeometry(upperCurve, 12, 0.03, 8, false), bowWoodMat));
    const tipU = new THREE.Mesh(sharedSphereLow, armorMetalMat);
    tipU.scale.setScalar(0.04);
    tipU.position.set(-0.24, 0.58, 0);
    bowUpperLimb.add(tipU);
    bowGroup.add(bowUpperLimb);

    bowLowerLimb = new THREE.Group();
    bowLowerLimb.position.set(0, -0.14, 0);
    const lowerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.04, -0.28, 0),
      new THREE.Vector3(-0.18, -0.5, 0),
      new THREE.Vector3(-0.24, -0.58, 0),
    ]);
    bowLowerLimb.add(new THREE.Mesh(new THREE.TubeGeometry(lowerCurve, 12, 0.03, 8, false), bowWoodMat));
    const tipL = new THREE.Mesh(sharedSphereLow, armorMetalMat);
    tipL.scale.setScalar(0.04);
    tipL.position.set(-0.24, -0.58, 0);
    bowLowerLimb.add(tipL);
    bowGroup.add(bowLowerLimb);

    bowStringGeo = new THREE.BufferGeometry();
    bowStringGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-0.24, 0.72, 0, -0.24, 0.0, 0, -0.24, -0.72, 0]), 3)
    );
    bowGroup.add(new THREE.Line(bowStringGeo, new THREE.LineBasicMaterial({ color: 0xe2e8f0 })));

    nockedArrow = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.94, 6),
      makePbrMat(0xcfa878, { roughness: 0.75 })
    );
    shaft.rotation.z = -Math.PI / 2;
    shaft.position.x = 0.46;
    nockedArrow.add(shaft);

    arrowChargeMat = new THREE.MeshStandardMaterial({
      color: 0xa7f3d0,
      emissive: 0x10b981,
      emissiveIntensity: 1.0,
      roughness: 0.18,
      metalness: 0.85,
    });
    const arrowHead = new THREE.Mesh(sharedCone, arrowChargeMat);
    arrowHead.rotation.z = -Math.PI / 2;
    arrowHead.scale.set(0.055, 0.18, 0.055);
    arrowHead.position.x = 0.96;
    nockedArrow.add(arrowHead);

    const fletch = new THREE.Mesh(
      sharedBox,
      new THREE.MeshBasicMaterial({ color: 0x34d399 })
    );
    fletch.scale.set(0.16, 0.09, 0.02);
    fletch.position.x = 0.07;
    nockedArrow.add(fletch);

    nockedArrow.position.set(-0.24, 0, 0);
    bowGroup.add(nockedArrow);
  } else if (isAssassin) {
    // Dual realistic Katarina-style curved serrated daggers!
    const dL = createKatarinaDaggerGroup(false);
    dL.group.position.set(0.28, 0.02, 0);
    dL.group.rotation.y = -0.18;
    dL.group.scale.setScalar(1.06);
    leftElbow.add(dL.group);
    leftDaggerFlame = dL.flameAura;

    const dR = createKatarinaDaggerGroup(false);
    dR.group.position.set(0.28, 0.02, 0);
    dR.group.rotation.y = 0.18;
    dR.group.scale.setScalar(1.06);
    rightElbow.add(dR.group);
    rightDaggerFlame = dR.flameAura;
  } else if (isPriest) {
    // High Priestess Winged Golden Staff + Solar Crystal Orb + Floating Celestial Halo!
    const staffGroup = new THREE.Group();
    staffGroup.position.set(0.26, 0.05, 0);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.03, 1.85, 10),
      armorMetalMat
    );
    pole.position.set(0.06, 0.32, 0);
    pole.rotation.z = -0.22;
    staffGroup.add(pole);

    const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.034, 8, 20), armorMetalMat);
    cradle.position.set(0.24, 1.24, 0);
    staffGroup.add(cradle);

    for (const s of [-1, 1]) {
      const wingFin = new THREE.Mesh(sharedBox, armorMetalMat);
      wingFin.scale.set(0.04, 0.44, 0.16);
      wingFin.position.set(0.24, 1.32, s * 0.32);
      wingFin.rotation.x = s * 0.62;
      wingFin.rotation.z = -0.18;
      staffGroup.add(wingFin);
    }

    staffCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x9c8652,
      emissive: 0xfbbf24,
      emissiveIntensity: 0, // Zero light by default — blazes ONLY during E/R buff!
      roughness: 0.54,
      metalness: 0.2,
    });
    staffCrystal = new THREE.Mesh(sharedOcta, staffCrystalMat);
    staffCrystal.scale.set(0.14, 0.2, 0.14);
    staffCrystal.position.set(0.24, 1.26, 0);
    staffGroup.add(staffCrystal);
    rightElbow.add(staffGroup);

    // Floating Golden Celestial Halo above head — muted antique bronze-gold, glows ONLY on E/R!
    priestHalo = new THREE.Group();
    priestHalo.position.set(0, 0.48, 0);
    priestHalo.rotation.x = Math.PI / 2;
    priestHaloMat = new THREE.MeshStandardMaterial({
      color: 0x998047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0,
      roughness: 0.62,
      metalness: 0.48,
    });
    priestHalo.add(new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.026, 8, 28), priestHaloMat));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const tick = new THREE.Mesh(sharedOcta, priestHaloMat);
      tick.scale.set(0.032, 0.08, 0.025);
      tick.position.set(Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0);
      tick.rotation.z = a - Math.PI / 2;
      priestHalo.add(tick);
    }
    headGroup.add(priestHalo);
  } else {
    // Gunslinger Dual Silver & Walnut Revolvers (real painted metal & walnut grain!)
    const steelMat = makePbrMat(0xffffff, {
      painted: 'steel_bright',
      roughness: 0.2,
      metalness: 0.94,
      normalScale: 0.9,
    });
    const walnutMat = makePbrMat(0xffffff, { painted: 'wood_walnut', roughness: 0.8, metalness: 0.04, normalScale: 1.0 });

    const buildRevolver = (elbow: THREE.Group): THREE.Group => {
      const gun = new THREE.Group();
      gun.position.set(0.28, 0.02, 0);

      const grip = new THREE.Mesh(sharedBox, walnutMat);
      grip.scale.set(0.095, 0.19, 0.058);
      grip.position.set(-0.02, -0.075, 0);
      grip.rotation.z = -0.28;
      gun.add(grip);

      const drum = new THREE.Mesh(sharedCyl, steelMat);
      drum.rotation.z = Math.PI / 2;
      drum.scale.set(0.055, 0.13, 0.055);
      drum.position.set(0.085, 0.03, 0);
      gun.add(drum);

      const barrel = new THREE.Mesh(sharedBox, steelMat);
      barrel.scale.set(0.39, 0.064, 0.048);
      barrel.position.set(0.26, 0.05, 0);
      gun.add(barrel);

      const flashGroup = new THREE.Group();
      flashGroup.position.set(0.51, 0.05, 0);

      const coreFlash = new THREE.Mesh(
        sharedSphereLow,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 })
      );
      coreFlash.scale.set(0.22, 0.12, 0.12);
      flashGroup.add(coreFlash);

      const spikeMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.92,
      });
      const forwardSpike = new THREE.Mesh(sharedCone, spikeMat);
      forwardSpike.rotation.z = -Math.PI / 2;
      forwardSpike.scale.set(0.16, 0.56, 0.16);
      forwardSpike.position.x = 0.2;
      flashGroup.add(forwardSpike);

      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Mesh(sharedCone, spikeMat);
        blade.scale.set(0.075, 0.34, 0.075);
        blade.rotation.x = (i / 4) * Math.PI * 2;
        blade.position.set(0.03, Math.cos(blade.rotation.x) * 0.16, Math.sin(blade.rotation.x) * 0.16);
        flashGroup.add(blade);
      }

      flashGroup.visible = false;
      gun.add(flashGroup);
      elbow.add(gun);
      return flashGroup;
    };

    leftFlash = buildRevolver(leftElbow);
    rightFlash = buildRevolver(rightElbow);
  }

  // ---- DIEGETIC SHIELDS & SKILL RINGS ----
  const shieldDome = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.18, 1),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.2,
      wireframe: true,
      depthWrite: false,
    })
  );
  shieldDome.position.y = 1.05;
  shieldDome.visible = false;
  group.add(shieldDome);

  const makeGroundRing = (color: number, scale: number): THREE.Mesh => {
    const r = new THREE.Mesh(
      sharedRing,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    r.rotation.x = -Math.PI / 2;
    r.position.y = 0.07;
    r.scale.setScalar(scale);
    r.visible = false;
    group.add(r);
    return r;
  };

  const skillQRing = makeGroundRing(isPriest ? 0x34d399 : isArcher ? 0x10b981 : 0xf97316, 1.35);
  const skillERing = makeGroundRing(isPriest ? 0xfbbf24 : 0xd4a94e, 1.55);
  const skillRRing = makeGroundRing(isPriest ? 0xfde047 : isAssassin ? 0xdc2626 : isArcher ? 0x38bdf8 : 0xef4444, 1.9);
  const slowRing = makeGroundRing(0x84cc16, 0.92);
  slowRing.position.y = 0.05;
  const buffDmgRing = makeGroundRing(0xf59e0b, 1.24);
  buffDmgRing.position.y = 0.06;
  const buffSpdRing = makeGroundRing(0x38bdf8, 1.44);
  buffSpdRing.position.y = 0.055;

  enableShadows(bodyGroup, true, true);

  return {
    group,
    bodyGroup,
    upperBody,
    leftLeg,
    rightLeg,
    leftKnee,
    rightKnee,
    leftFoot,
    rightFoot,
    leftArm,
    rightArm,
    leftElbow,
    rightElbow,
    headGroup,
    ponytail,
    cloakOrScarf,
    relicRig,
    equippedRelic: null,
    bowGroup,
    bowUpperLimb,
    bowLowerLimb,
    bowStringGeo,
    nockedArrow,
    arrowChargeMat,
    leftFlash,
    rightFlash,
    leftDaggerFlame,
    rightDaggerFlame,
    priestHalo,
    priestHaloMat,
    circletGemMat,
    staffCrystal,
    staffCrystalMat,
    shieldDome,
    skillQRing,
    skillERing,
    skillRRing,
    slowRing,
    buffDmgRing,
    buffSpdRing,
    flashMaterials,
    baseEmissives: flashMaterials.map((m) => m.emissive.clone()),
    baseEmissiveIntensities: flashMaterials.map((m) => m.emissiveIntensity),
  };
}

// ============================================================================
// ENEMY RIGS (FULL DARK PBR REALISM + PROCEDURAL ATTACK ANCHORS)
// ============================================================================
export interface EnemyRig {
  group: THREE.Group;
  type: EnemyType;
  body: THREE.Group;
  limbA?: THREE.Object3D;
  limbB?: THREE.Object3D;
  coreMesh?: THREE.Mesh;
  dangerRing?: THREE.Mesh;
  miniBossRing: THREE.Mesh;
  miniBossCrown: THREE.Mesh;
  iceCrystalOverlay: THREE.Mesh;
  flashMaterials: PbrMat[];
  baseColors: THREE.Color[];
  baseEmissives: THREE.Color[];
  baseEmissiveIntensities: number[];
}

export function createEnemyModel(type: EnemyType): EnemyRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const flashMaterials: PbrMat[] = [];
  const reg = <T extends PbrMat>(m: T): T => {
    flashMaterials.push(m);
    return m;
  };

  let limbA: THREE.Object3D | undefined;
  let limbB: THREE.Object3D | undefined;
  let coreMesh: THREE.Mesh | undefined;
  let dangerRing: THREE.Mesh | undefined;

  if (type === 'stalker') {
    group.add(createContactShadow(0.66));
    const chitinMat = reg(makePbrMat(0xffffff, { painted: 'stalker_chitin', roughness: 0.34, metalness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.14, normalScale: 1.25 }));
    const fleshMat = reg(makePbrMat(0xffffff, { painted: 'stalker_flesh', roughness: 0.56, metalness: 0.08, clearcoat: 0.25, normalScale: 1.15 }));
    const boneMat = reg(makePbrMat(0xffffff, { painted: 'bone_aged', roughness: 0.44, metalness: 0.05, normalScale: 0.9 }));
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

    const torso = new THREE.Mesh(sharedSphereMed, chitinMat);
    torso.scale.set(0.62, 0.36, 0.4);
    torso.position.set(0, 0.54, 0);
    body.add(torso);

    // Armored dorsal carapace ridge + curved bone spines
    const carapace = new THREE.Mesh(sharedDodeca, chitinMat);
    carapace.scale.set(0.46, 0.18, 0.32);
    carapace.position.set(-0.08, 0.72, 0);
    body.add(carapace);

    for (let i = 0; i < 4; i++) {
      const spike = new THREE.Mesh(sharedCone, boneMat);
      spike.scale.set(0.065, 0.32 - i * 0.03, 0.065);
      spike.position.set(-0.34 + i * 0.2, 0.86, 0);
      spike.rotation.z = 0.42;
      body.add(spike);
    }

    // Segmented tail with barbed tip
    const tail = new THREE.Mesh(sharedCone, fleshMat);
    tail.scale.set(0.11, 0.75, 0.11);
    tail.position.set(-0.74, 0.64, 0);
    tail.rotation.z = 1.18;
    body.add(tail);

    const head = new THREE.Mesh(sharedDodeca, chitinMat);
    head.scale.set(0.35, 0.24, 0.27);
    head.position.set(0.56, 0.58, 0);
    body.add(head);

    // Mandibles & fangs
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(sharedSphereLow, eyeMat);
      eye.scale.setScalar(0.052);
      eye.position.set(0.8, 0.64, s * 0.11);
      body.add(eye);
      const fang = new THREE.Mesh(sharedCone, boneMat);
      fang.scale.set(0.045, 0.2, 0.045);
      fang.position.set(0.86, 0.48, s * 0.12);
      fang.rotation.z = -2.35;
      body.add(fang);
    }

    const frontLegs = new THREE.Group();
    frontLegs.position.set(0.3, 0.42, 0);
    for (const s of [-1, 1]) {
      const upper = new THREE.Mesh(sharedCyl, fleshMat);
      upper.scale.set(0.085, 0.34, 0.085);
      upper.position.set(0.06, -0.1, s * 0.3);
      upper.rotation.z = 0.32;
      frontLegs.add(upper);
      const claw = new THREE.Mesh(sharedCone, boneMat);
      claw.scale.set(0.08, 0.32, 0.08);
      claw.position.set(0.12, -0.34, s * 0.34);
      claw.rotation.z = Math.PI + 0.18;
      frontLegs.add(claw);
    }
    body.add(frontLegs);
    limbA = frontLegs;

    const backLegs = new THREE.Group();
    backLegs.position.set(-0.34, 0.42, 0);
    for (const s of [-1, 1]) {
      const upper = new THREE.Mesh(sharedCyl, fleshMat);
      upper.scale.set(0.095, 0.36, 0.095);
      upper.position.set(-0.04, -0.1, s * 0.28);
      upper.rotation.z = -0.25;
      backLegs.add(upper);
      const claw = new THREE.Mesh(sharedCone, boneMat);
      claw.scale.set(0.08, 0.32, 0.08);
      claw.position.set(-0.08, -0.35, s * 0.31);
      claw.rotation.z = Math.PI - 0.15;
      backLegs.add(claw);
    }
    body.add(backLegs);
    limbB = backLegs;
  } else if (type === 'golem') {
    group.add(createContactShadow(1.26));
    const graniteMat = reg(makePbrMat(0xffffff, { painted: 'golem_granite', roughness: 0.9, metalness: 0.1, normalScale: 1.4 }));
    const mossStoneMat = reg(makePbrMat(0xffffff, { painted: 'golem_moss', roughness: 0.94, metalness: 0.04, normalScale: 1.25 }));
    const runeMat = new THREE.MeshStandardMaterial({
      color: 0xffd27a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.2,
      roughness: 0.16,
      metalness: 0.4,
    });

    const pelvis = new THREE.Mesh(sharedDodeca, graniteMat);
    pelvis.scale.set(0.58, 0.34, 0.68);
    pelvis.position.y = 0.85;
    body.add(pelvis);

    const chest = new THREE.Mesh(sharedDodeca, graniteMat);
    chest.scale.set(0.8, 0.9, 0.96);
    chest.position.y = 1.5;
    body.add(chest);

    // Sculpted mossy shoulder boulders + glowing rune trim
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Mesh(sharedDodeca, mossStoneMat);
      shoulder.scale.set(0.52, 0.46, 0.54);
      shoulder.position.set(0.04, 2.04, s * 0.9);
      body.add(shoulder);
      const shard = new THREE.Mesh(sharedOcta, runeMat);
      shard.scale.set(0.11, 0.24, 0.11);
      shard.position.set(0.08, 2.38, s * 0.88);
      body.add(shard);
    }

    coreMesh = new THREE.Mesh(sharedOcta, runeMat);
    coreMesh.scale.set(0.28, 0.38, 0.28);
    coreMesh.position.set(0.62, 1.52, 0);
    body.add(coreMesh);

    const head = new THREE.Mesh(sharedDodeca, graniteMat);
    head.scale.set(0.4, 0.36, 0.44);
    head.position.set(0.18, 2.32, 0);
    body.add(head);

    const brow = new THREE.Mesh(sharedBox, mossStoneMat);
    brow.scale.set(0.28, 0.12, 0.46);
    brow.position.set(0.44, 2.42, 0);
    body.add(brow);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(sharedSphereLow, runeMat);
      eye.scale.setScalar(0.065);
      eye.position.set(0.5, 2.3, s * 0.14);
      body.add(eye);
    }

    const leftFist = new THREE.Group();
    leftFist.position.set(0.1, 1.75, -0.98);
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, 1.15, 7), graniteMat);
    armL.position.set(0.14, -0.52, 0);
    leftFist.add(armL);
    const knuckleL = new THREE.Mesh(sharedDodeca, mossStoneMat);
    knuckleL.scale.set(0.38, 0.32, 0.38);
    knuckleL.position.set(0.16, -1.08, 0);
    leftFist.add(knuckleL);
    body.add(leftFist);
    limbA = leftFist;

    const rightFist = new THREE.Group();
    rightFist.position.set(0.1, 1.75, 0.98);
    const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, 1.15, 7), graniteMat);
    armR.position.set(0.14, -0.52, 0);
    rightFist.add(armR);
    const knuckleR = new THREE.Mesh(sharedDodeca, mossStoneMat);
    knuckleR.scale.set(0.38, 0.32, 0.38);
    knuckleR.position.set(0.16, -1.08, 0);
    rightFist.add(knuckleR);
    body.add(rightFist);
    limbB = rightFist;

    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.82, 8), graniteMat);
      leg.position.set(0, 0.41, s * 0.46);
      body.add(leg);
    }
  } else if (type === 'cultist') {
    group.add(createContactShadow(0.76));
    const robeMat = reg(makePbrMat(0xffffff, { painted: 'cultist_robe', roughness: 0.88, metalness: 0.06, sheen: 0.65, sheenColor: 0xa855f7, normalScale: 1.1 }));
    const trimMat = reg(makePbrMat(0xffffff, { painted: 'gold_ornate', roughness: 0.38, metalness: 0.8, normalScale: 0.85 }));
    const boneMat = reg(makePbrMat(0xffffff, { painted: 'bone_aged', roughness: 0.46, metalness: 0.1, normalScale: 0.95 }));
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0xf3e8ff,
      emissive: 0xa855f7,
      emissiveIntensity: 2.35,
      roughness: 0.12,
      metalness: 0.25,
    });

    const robe = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.58, 0.05),
          new THREE.Vector2(0.42, 0.55),
          new THREE.Vector2(0.28, 1.05),
          new THREE.Vector2(0.32, 1.4),
          new THREE.Vector2(0.18, 1.56),
        ],
        14
      ),
      robeMat
    );
    body.add(robe);

    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.52, 0.36, 12), trimMat);
    mantle.position.y = 1.4;
    body.add(mantle);

    const hood = new THREE.Mesh(sharedCone, robeMat);
    hood.scale.set(0.36, 0.62, 0.36);
    hood.position.set(-0.05, 1.84, 0);
    hood.rotation.z = 0.24;
    body.add(hood);

    const mask = new THREE.Mesh(sharedSphereLow, boneMat);
    mask.scale.set(0.15, 0.22, 0.17);
    mask.position.set(0.15, 1.66, 0);
    body.add(mask);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(sharedSphereLow, orbMat);
      eye.scale.setScalar(0.036);
      eye.position.set(0.27, 1.69, s * 0.06);
      body.add(eye);
    }

    // Ornate staff holding floating arcane orb
    const staff = new THREE.Mesh(sharedCyl, trimMat);
    staff.scale.set(0.036, 1.9, 0.036);
    staff.position.set(0.62, 0.95, 0.18);
    staff.rotation.z = -0.1;
    body.add(staff);

    coreMesh = new THREE.Mesh(sharedOcta, orbMat);
    coreMesh.scale.setScalar(0.24);
    coreMesh.position.set(0.7, 1.95, 0.18);
    body.add(coreMesh);
  } else if (type === 'bomber') {
    group.add(createContactShadow(0.8));
    const basaltMat = reg(makePbrMat(0xffffff, { painted: 'bomber_basalt', roughness: 0.88, metalness: 0.16, normalScale: 1.45 }));
    const magmaMat = new THREE.MeshStandardMaterial({
      color: 0xffb35c,
      emissive: 0xf94d1e,
      emissiveIntensity: 2.55,
      roughness: 0.18,
      metalness: 0.15,
    });

    coreMesh = new THREE.Mesh(sharedSphereMed, magmaMat);
    coreMesh.scale.set(0.58, 0.62, 0.58);
    coreMesh.position.y = 0.86;
    body.add(coreMesh);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const plate = new THREE.Mesh(sharedDodeca, basaltMat);
      plate.scale.set(0.28, 0.34, 0.24);
      plate.position.set(Math.cos(a) * 0.48, 0.86 + (i % 2) * 0.16, Math.sin(a) * 0.48);
      plate.rotation.y = -a;
      body.add(plate);
    }

    // Volcanic dorsal horn spikes
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(sharedCone, basaltMat);
      horn.scale.set(0.14, 0.5, 0.14);
      horn.position.set(-0.08, 1.56, s * 0.26);
      horn.rotation.x = s * 0.45;
      body.add(horn);
    }

    const legs = new THREE.Group();
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.44, 7), basaltMat);
      leg.position.set(0, 0.22, s * 0.28);
      legs.add(leg);
    }
    body.add(legs);
    limbA = legs;

    dangerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 1.0, 28),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    dangerRing.rotation.x = -Math.PI / 2;
    dangerRing.position.y = 0.06;
    dangerRing.scale.setScalar(5.5);
    dangerRing.visible = false;
    group.add(dangerRing);
  } else if (type === 'wisp') {
    group.add(createContactShadow(0.48));
    const coreMat = reg(
      makePbrMat(0xffffff, {
        painted: 'wisp_astral',
        roughness: 0.16,
        metalness: 0.35,
        emissive: 0x0ea5e9,
        emissiveIntensity: 2.15,
        normalScale: 1.0,
      })
    );
    const wingMat = reg(
      makePbrMat(0xffffff, {
        painted: 'steel_bright',
        roughness: 0.22,
        metalness: 0.92,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.52,
        normalScale: 0.85,
      })
    );
    coreMesh = new THREE.Mesh(sharedOcta, coreMat);
    coreMesh.scale.set(0.42, 0.62, 0.42);
    coreMesh.position.y = 1.4;
    body.add(coreMesh);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.06, 8, 22), wingMat);
    halo.position.y = 1.4;
    halo.rotation.x = Math.PI * 0.4;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const blade = new THREE.Mesh(sharedOcta, wingMat);
      blade.scale.set(0.08, 0.28, 0.06);
      blade.position.set(Math.cos(a) * 0.68, Math.sin(a) * 0.68, 0);
      blade.rotation.z = a;
      halo.add(blade);
    }
    body.add(halo);
    limbA = halo;
  } else if (type === 'knight') {
    group.add(createContactShadow(0.94));
    const steelMat = reg(makePbrMat(0xffffff, { painted: 'knight_plate', roughness: 0.26, metalness: 0.9, clearcoat: 0.45, normalScale: 1.15 }));
    const trimMat = reg(makePbrMat(0xffffff, { painted: 'cloth_crimson', roughness: 0.72, metalness: 0.14, normalScale: 1.0 }));
    const goldMat = reg(makePbrMat(0xffffff, { painted: 'gold_ornate', roughness: 0.28, metalness: 0.88, normalScale: 0.9 }));

    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.78, 8), steelMat);
      leg.position.set(0, 0.39, s * 0.22);
      body.add(leg);
    }

    const torso = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.32, 0.72),
          new THREE.Vector2(0.42, 1.05),
          new THREE.Vector2(0.5, 1.48),
          new THREE.Vector2(0.34, 1.66),
        ],
        10
      ),
      steelMat
    );
    torso.scale.set(0.75, 1, 1.05);
    body.add(torso);

    // Tattered cape
    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.25, 0.74), trimMat);
    cape.position.set(-0.38, 1.0, 0);
    cape.rotation.z = -0.22;
    body.add(cape);

    const helm = new THREE.Mesh(sharedDodeca, steelMat);
    helm.scale.set(0.33, 0.38, 0.33);
    helm.position.y = 1.94;
    body.add(helm);

    const visor = new THREE.Mesh(sharedBox, new THREE.MeshBasicMaterial({ color: 0xf97316 }));
    visor.scale.set(0.1, 0.055, 0.28);
    visor.position.set(0.28, 1.96, 0);
    body.add(visor);

    const plume = new THREE.Mesh(sharedCone, trimMat);
    plume.scale.set(0.14, 0.48, 0.28);
    plume.position.set(-0.1, 2.28, 0);
    plume.rotation.z = 0.42;
    body.add(plume);

    for (const s of [-1, 1]) {
      const sh = new THREE.Mesh(sharedDodeca, steelMat);
      sh.scale.set(0.28, 0.24, 0.28);
      sh.position.set(0, 1.58, s * 0.54);
      body.add(sh);
      const ridge = new THREE.Mesh(sharedCone, goldMat);
      ridge.scale.set(0.08, 0.26, 0.08);
      ridge.position.set(0, 1.84, s * 0.56);
      ridge.rotation.x = s * 0.35;
      body.add(ridge);
    }

    // Ornate tower shield on off-hand with gold border & embossed cross
    const shield = new THREE.Mesh(sharedBox, steelMat);
    shield.scale.set(0.1, 0.92, 0.62);
    shield.position.set(0.26, 1.15, -0.56);
    body.add(shield);

    const shieldV = new THREE.Mesh(sharedBox, goldMat);
    shieldV.scale.set(0.12, 0.76, 0.09);
    shieldV.position.set(0.28, 1.15, -0.56);
    body.add(shieldV);

    const shieldH = new THREE.Mesh(sharedBox, goldMat);
    shieldH.scale.set(0.12, 0.09, 0.46);
    shieldH.position.set(0.28, 1.24, -0.56);
    body.add(shieldH);

    const shieldBoss = new THREE.Mesh(sharedSphereLow, goldMat);
    shieldBoss.scale.set(0.09, 0.12, 0.12);
    shieldBoss.position.set(0.32, 1.24, -0.56);
    body.add(shieldBoss);

    const swordArm = new THREE.Group();
    swordArm.position.set(0.15, 1.4, 0.58);
    const guard = new THREE.Mesh(sharedBox, goldMat);
    guard.scale.set(0.12, 0.42, 0.14);
    guard.position.set(0.2, 0, 0);
    swordArm.add(guard);
    const blade = new THREE.Mesh(
      sharedBox,
      makePbrMat(0xffffff, {
        painted: 'steel_bright',
        roughness: 0.18,
        metalness: 0.96,
        clearcoat: 0.65,
        emissive: 0xf94d1e,
        emissiveIntensity: 0.95,
      })
    );
    blade.scale.set(1.38, 0.15, 0.06);
    blade.position.set(0.84, 0, 0);
    swordArm.add(blade);
    body.add(swordArm);
    limbA = swordArm;
  } else if (type === 'spider') {
    group.add(createContactShadow(0.76));
    const shellMat = reg(makePbrMat(0xffffff, { painted: 'spider_shell', roughness: 0.28, metalness: 0.32, clearcoat: 0.72, clearcoatRoughness: 0.12, normalScale: 1.35 }));
    const venomMat = reg(
      makePbrMat(0xffffff, {
        painted: 'spider_venom',
        roughness: 0.2,
        metalness: 0.1,
        clearcoat: 0.85,
        emissive: 0x65a30d,
        emissiveIntensity: 0.92,
        normalScale: 1.15,
      })
    );

    const abdomen = new THREE.Mesh(sharedSphereMed, venomMat);
    abdomen.scale.set(0.6, 0.44, 0.46);
    abdomen.position.set(-0.38, 0.48, 0);
    body.add(abdomen);

    const head = new THREE.Mesh(sharedDodeca, shellMat);
    head.scale.set(0.35, 0.28, 0.32);
    head.position.set(0.34, 0.42, 0);
    body.add(head);

    // Cluster of toxic glowing spider eyes + fangs
    for (const s of [-1, 1]) {
      const eye1 = new THREE.Mesh(sharedSphereLow, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      eye1.scale.setScalar(0.048);
      eye1.position.set(0.6, 0.48, s * 0.1);
      body.add(eye1);
      const eye2 = new THREE.Mesh(sharedSphereLow, new THREE.MeshBasicMaterial({ color: 0xa3e635 }));
      eye2.scale.setScalar(0.032);
      eye2.position.set(0.56, 0.54, s * 0.18);
      body.add(eye2);
      const fang = new THREE.Mesh(sharedCone, shellMat);
      fang.scale.set(0.055, 0.24, 0.055);
      fang.position.set(0.64, 0.3, s * 0.11);
      fang.rotation.z = -2.4;
      body.add(fang);
    }

    const legGroupA = new THREE.Group();
    const legGroupB = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      for (const s of [-1, 1]) {
        const legPivot = new THREE.Group();
        const femur = new THREE.Mesh(sharedCyl, shellMat);
        femur.scale.set(0.055, 0.52, 0.055);
        femur.position.set(-0.26 + i * 0.22, 0.48, s * 0.42);
        femur.rotation.x = s * 1.1;
        legPivot.add(femur);
        const tibia = new THREE.Mesh(sharedCone, shellMat);
        tibia.scale.set(0.045, 0.62, 0.045);
        tibia.position.set(-0.26 + i * 0.22, 0.22, s * 0.72);
        tibia.rotation.x = s * -0.25 + Math.PI;
        legPivot.add(tibia);
        if ((i + (s > 0 ? 1 : 0)) % 2 === 0) legGroupA.add(legPivot);
        else legGroupB.add(legPivot);
      }
    }
    body.add(legGroupA, legGroupB);
    limbA = legGroupA;
    limbB = legGroupB;
  } else if (type === 'wraith') {
    group.add(createContactShadow(0.76));
    const shroudMat = reg(makePbrMat(0xffffff, { painted: 'wraith_shroud', roughness: 0.9, metalness: 0.06, sheen: 0.75, sheenColor: 0x60a5fa, normalScale: 1.15 }));
    const boneMat = reg(makePbrMat(0xffffff, { painted: 'bone_aged', roughness: 0.48, metalness: 0.08, normalScale: 0.95 }));
    const glowMat = reg(
      makePbrMat(0xc084fc, {
        roughness: 0.14,
        metalness: 0.65,
        emissive: 0xa855f7,
        emissiveIntensity: 2.1,
      })
    );

    const shroud = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.66, 0.18),
          new THREE.Vector2(0.5, 0.78),
          new THREE.Vector2(0.36, 1.45),
          new THREE.Vector2(0.24, 1.92),
        ],
        12
      ),
      shroudMat
    );
    body.add(shroud);

    const hood = new THREE.Mesh(sharedSphereLow, shroudMat);
    hood.scale.set(0.3, 0.36, 0.3);
    hood.position.set(0.08, 2.04, 0);
    body.add(hood);

    const skull = new THREE.Mesh(sharedSphereLow, boneMat);
    skull.scale.set(0.16, 0.2, 0.17);
    skull.position.set(0.18, 1.96, 0);
    body.add(skull);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(sharedSphereLow, glowMat);
      eye.scale.setScalar(0.038);
      eye.position.set(0.32, 2.0, s * 0.065);
      body.add(eye);
    }

    const scytheArm = new THREE.Group();
    scytheArm.position.set(0.2, 1.5, 0.48);
    const pole = new THREE.Mesh(sharedCyl, boneMat);
    pole.scale.set(0.042, 1.95, 0.042);
    pole.rotation.z = -0.85;
    pole.position.set(0.45, 0, 0);
    scytheArm.add(pole);

    const crescent = new THREE.Mesh(sharedCone, glowMat);
    crescent.scale.set(0.16, 0.98, 0.06);
    crescent.position.set(1.02, 0.48, 0);
    crescent.rotation.z = 0.65;
    scytheArm.add(crescent);
    body.add(scytheArm);
    limbA = scytheArm;
    coreMesh = crescent;
  } else if (type === 'slime') {
    group.add(createContactShadow(0.72));
    const jellyMat = reg(
      makePbrMat(0xffffff, {
        painted: 'slime_gel',
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 0.92,
        clearcoatRoughness: 0.08,
        emissive: 0x15803d,
        emissiveIntensity: 0.4,
        transparent: true,
        opacity: 0.86,
        normalScale: 0.95,
      })
    );
    const blob = new THREE.Mesh(sharedSphereMed, jellyMat);
    blob.scale.set(0.72, 0.56, 0.72);
    blob.position.y = 0.46;
    body.add(blob);
    coreMesh = blob;

    // Inner toxic glowing nucleus visible through slime body
    const nucleus = new THREE.Mesh(
      sharedOcta,
      new THREE.MeshBasicMaterial({ color: 0xbef264, transparent: true, opacity: 0.85 })
    );
    nucleus.scale.setScalar(0.24);
    nucleus.position.y = 0.44;
    body.add(nucleus);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(sharedSphereLow, new THREE.MeshBasicMaterial({ color: 0x052e16 }));
      eye.scale.setScalar(0.085);
      eye.position.set(0.58, 0.54, s * 0.23);
      body.add(eye);
    }
  } else if (type === 'brute') {
    group.add(createContactShadow(1.38));
    const hideMat = reg(makePbrMat(0xffffff, { painted: 'brute_hide', roughness: 0.68, metalness: 0.04, clearcoat: 0.18, normalScale: 1.35 }));
    const armorMat = reg(makePbrMat(0xffffff, { painted: 'knight_plate', roughness: 0.3, metalness: 0.88, clearcoat: 0.4, normalScale: 1.15 }));
    const boneMat = reg(makePbrMat(0xffffff, { painted: 'bone_aged', roughness: 0.42, normalScale: 0.95 }));
    const loinMat = reg(makePbrMat(0xffffff, { painted: 'leather_dark', roughness: 0.84, normalScale: 1.0 }));

    const torso = new THREE.Mesh(sharedSphereMed, hideMat);
    torso.scale.set(0.98, 1.08, 1.1);
    torso.position.y = 1.58;
    body.add(torso);

    // Belt + leather battle loincloth
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.98, 0.34, 12), loinMat);
    belt.position.y = 0.95;
    body.add(belt);

    const chestPlate = new THREE.Mesh(sharedBox, armorMat);
    chestPlate.scale.set(0.28, 0.62, 1.25);
    chestPlate.position.set(0.75, 1.72, 0);
    body.add(chestPlate);

    const head = new THREE.Mesh(sharedDodeca, hideMat);
    head.scale.set(0.48, 0.44, 0.5);
    head.position.set(0.32, 2.58, 0);
    body.add(head);

    for (const s of [-1, 1]) {
      const tusk = new THREE.Mesh(sharedCone, boneMat);
      tusk.scale.set(0.095, 0.38, 0.095);
      tusk.position.set(0.72, 2.48, s * 0.25);
      tusk.rotation.z = -0.82;
      body.add(tusk);
      const browHorn = new THREE.Mesh(sharedCone, boneMat);
      browHorn.scale.set(0.11, 0.42, 0.11);
      browHorn.position.set(0.22, 2.94, s * 0.36);
      browHorn.rotation.x = s * 0.55;
      body.add(browHorn);
    }

    const clubArm = new THREE.Group();
    clubArm.position.set(0.18, 1.92, 1.15);
    const club = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.14, 2.05, 8), armorMat);
    club.rotation.z = -Math.PI * 0.42;
    club.position.set(0.82, -0.25, 0);
    clubArm.add(club);
    for (let i = 0; i < 4; i++) {
      const spike = new THREE.Mesh(sharedCone, boneMat);
      spike.scale.set(0.08, 0.28, 0.08);
      spike.position.set(1.42, -0.45 + (i % 2) * 0.35, (i < 2 ? -1 : 1) * 0.34);
      spike.rotation.x = (i < 2 ? -1 : 1) * Math.PI * 0.5;
      clubArm.add(spike);
    }
    body.add(clubArm);
    limbA = clubArm;

    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.88, 10), hideMat);
      leg.position.set(0, 0.44, s * 0.54);
      body.add(leg);

      // Iron shin greaves + shoulder tusk spikes
      const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.39, 0.42, 8), armorMat);
      greave.position.set(0.02, 0.24, s * 0.54);
      body.add(greave);

      const sSpike = new THREE.Mesh(sharedCone, boneMat);
      sSpike.scale.set(0.16, 0.58, 0.16);
      sSpike.position.set(-0.08, 2.38, s * 0.96);
      sSpike.rotation.x = s * 0.42;
      body.add(sSpike);
    }
  } else {
    group.add(createContactShadow(1.12));
    const obsMat = reg(makePbrMat(0xffffff, { painted: 'obelisk_rune', roughness: 0.48, metalness: 0.58, normalScale: 1.25 }));
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      emissive: 0xa855f7,
      emissiveIntensity: 1.9,
      roughness: 0.16,
      metalness: 0.35,
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.12, 0.42, 8), obsMat);
    base.position.y = 0.21;
    body.add(base);

    const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.66, 2.7, 6), obsMat);
    obelisk.position.y = 1.68;
    body.add(obelisk);

    coreMesh = new THREE.Mesh(sharedOcta, crystalMat);
    coreMesh.scale.set(0.56, 0.94, 0.56);
    coreMesh.position.y = 3.5;
    body.add(coreMesh);
  }

  const miniBossRing = new THREE.Mesh(
    sharedRing,
    new THREE.MeshBasicMaterial({
      color: 0xd4a94e,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  miniBossRing.rotation.x = -Math.PI / 2;
  miniBossRing.position.y = 0.08;
  miniBossRing.scale.setScalar(1.48);
  miniBossRing.visible = false;
  group.add(miniBossRing);

  const miniBossCrown = new THREE.Mesh(
    sharedOcta,
    new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xd97706,
      emissiveIntensity: 1.1,
      roughness: 0.2,
      metalness: 0.85,
    })
  );
  miniBossCrown.scale.set(0.24, 0.38, 0.24);
  miniBossCrown.position.y = 2.95;
  miniBossCrown.visible = false;
  group.add(miniBossCrown);

  // Frozen crystal cage overlay shown when hit by Archer R freeze!
  const iceCrystalOverlay = new THREE.Mesh(
    new THREE.OctahedronGeometry(type === 'golem' || type === 'brute' ? 1.45 : 0.92, 0),
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.72,
      roughness: 0.12,
      metalness: 0.35,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );
  iceCrystalOverlay.position.y = type === 'golem' || type === 'brute' ? 1.4 : 0.9;
  iceCrystalOverlay.visible = false;
  group.add(iceCrystalOverlay);

  enableShadows(body, true, true);

  return {
    group,
    type,
    body,
    limbA,
    limbB,
    coreMesh,
    dangerRing,
    miniBossRing,
    miniBossCrown,
    iceCrystalOverlay,
    flashMaterials,
    baseColors: flashMaterials.map((m) => m.color.clone()),
    baseEmissives: flashMaterials.map((m) => m.emissive.clone()),
    baseEmissiveIntensities: flashMaterials.map((m) => m.emissiveIntensity),
  };
}

// ============================================================================
// BOSS RIG (DARK PBR OBSIDIAN TITAN — DYNAMIC MAP TINTING)
// ============================================================================
export interface BossRig {
  group: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  crownGroup: THREE.Group;
  auraRing: THREE.Mesh;
  coreMesh: THREE.Mesh;
  shieldDome: THREE.Mesh;
  armorTintMats: PbrMat[];
  emissiveCoreMats: PbrMat[];
  flashMaterials: PbrMat[];
  baseEmissives: THREE.Color[];
  baseEmissiveIntensities: number[];
}

export function createBossModel(): BossRig {
  const group = new THREE.Group();
  group.add(createContactShadow(2.75));

  const body = new THREE.Group();
  group.add(body);

  const flashMaterials: PbrMat[] = [];
  const armorTintMats: PbrMat[] = [];
  const emissiveCoreMats: PbrMat[] = [];

  const reg = <T extends PbrMat>(m: T, isArmor = false, isCore = false): T => {
    flashMaterials.push(m);
    if (isArmor) armorTintMats.push(m);
    if (isCore) emissiveCoreMats.push(m);
    return m;
  };

  const obsidianMat = reg(
    makePbrMat(0xffffff, { painted: 'boss_obsidian', roughness: 0.3, metalness: 0.84, clearcoat: 0.58, clearcoatRoughness: 0.14, normalScale: 1.25 })
  );
  const accentArmorMat = reg(
    makePbrMat(0xffffff, { painted: 'boss_crimson_armor', roughness: 0.26, metalness: 0.88, clearcoat: 0.55, normalScale: 1.15 }),
    true
  );
  const coreMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffeba8,
      emissive: 0xf94d1e,
      emissiveIntensity: 2.75,
      roughness: 0.14,
      metalness: 0.55,
    }),
    false,
    true
  );

  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.58, 1.55, 10), obsidianMat);
    leg.position.set(0, 0.78, s * 0.75);
    body.add(leg);
  }

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 0.88, 2.0, 12), obsidianMat);
  torso.position.y = 2.35;
  torso.scale.set(0.86, 1, 1.18);
  body.add(torso);

  for (let i = 0; i < 3; i++) {
    const rib = new THREE.Mesh(sharedBox, accentArmorMat);
    rib.scale.set(0.35, 0.22, 1.8 - i * 0.2);
    rib.position.set(0.75, 2.0 + i * 0.42, 0);
    body.add(rib);
  }

  const coreMesh = new THREE.Mesh(sharedOcta, coreMat);
  coreMesh.scale.set(0.62, 0.84, 0.62);
  coreMesh.position.set(0.92, 2.45, 0);
  body.add(coreMesh);

  for (const s of [-1, 1]) {
    const pauldron = new THREE.Mesh(sharedDodeca, accentArmorMat);
    pauldron.scale.set(0.78, 0.68, 0.88);
    pauldron.position.set(0, 3.25, s * 1.52);
    body.add(pauldron);

    const horn = new THREE.Mesh(sharedCone, obsidianMat);
    horn.scale.set(0.24, 1.15, 0.24);
    horn.position.set(0, 4.05, s * 1.85);
    horn.rotation.x = s * 0.42;
    body.add(horn);
  }

  const helm = new THREE.Mesh(sharedDodeca, obsidianMat);
  helm.scale.set(0.62, 0.68, 0.58);
  helm.position.set(0.22, 3.74, 0);
  body.add(helm);

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(sharedSphereLow, new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    eye.scale.set(0.12, 0.09, 0.11);
    eye.position.set(0.76, 3.8, s * 0.22);
    body.add(eye);

    const helmHorn = new THREE.Mesh(sharedCone, accentArmorMat);
    helmHorn.scale.set(0.18, 0.98, 0.18);
    helmHorn.position.set(0.15, 4.42, s * 0.48);
    helmHorn.rotation.x = s * 0.55;
    helmHorn.rotation.z = -0.25;
    body.add(helmHorn);
  }

  const leftArm = new THREE.Group();
  leftArm.position.set(0.15, 3.05, -1.72);
  const armL = new THREE.Mesh(sharedBox, obsidianMat);
  armL.scale.set(0.62, 1.9, 0.62);
  armL.position.set(0.25, -0.85, 0);
  leftArm.add(armL);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.15, 3.05, 1.72);
  const armR = new THREE.Mesh(sharedBox, obsidianMat);
  armR.scale.set(0.62, 1.9, 0.62);
  armR.position.set(0.25, -0.85, 0);
  rightArm.add(armR);

  const blade = new THREE.Mesh(sharedBox, coreMat);
  blade.scale.set(2.55, 0.24, 0.14);
  blade.position.set(1.5, -1.55, 0);
  rightArm.add(blade);
  body.add(rightArm);

  const crownGroup = new THREE.Group();
  crownGroup.position.y = 4.9;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const shard = new THREE.Mesh(sharedOcta, accentArmorMat);
    shard.scale.set(0.2, 0.42, 0.2);
    shard.position.set(Math.cos(a) * 1.32, 0, Math.sin(a) * 1.32);
    crownGroup.add(shard);
  }
  body.add(crownGroup);

  const auraRing = new THREE.Mesh(
    sharedRing,
    new THREE.MeshBasicMaterial({
      color: 0xdc2626,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.12;
  auraRing.scale.setScalar(3.1);
  group.add(auraRing);

  const shieldDome = new THREE.Mesh(
    new THREE.IcosahedronGeometry(3.4, 1),
    new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.26,
      wireframe: true,
      depthWrite: false,
    })
  );
  shieldDome.position.y = 2.4;
  shieldDome.visible = false;
  group.add(shieldDome);

  enableShadows(body, true, true);

  return {
    group,
    body,
    leftArm,
    rightArm,
    crownGroup,
    auraRing,
    coreMesh,
    shieldDome,
    armorTintMats,
    emissiveCoreMats,
    flashMaterials,
    baseEmissives: flashMaterials.map((m) => m.emissive.clone()),
    baseEmissiveIntensities: flashMaterials.map((m) => m.emissiveIntensity),
  };
}

// ============================================================================
// SHRINES, XP CRYSTALS, HEAL DROPS, REWARD CHESTS & ACCESS CARDS
// ============================================================================
export interface ShrineRig {
  group: THREE.Group;
  crystal: THREE.Group;
  ringOuter: THREE.Group;
  ringMid: THREE.Group;
  ringInner: THREE.Group;
  haloRing: THREE.Mesh;
  light: THREE.PointLight;
  coreMat: THREE.MeshStandardMaterial;
}

export function createShrineModel(isFrozen = false): ShrineRig {
  const group = new THREE.Group();
  const stoneMat = makePbrMat(0xffffff, {
    painted: isFrozen ? 'golem_granite' : 'obelisk_rune',
    roughness: isFrozen ? 0.55 : 0.72,
    metalness: isFrozen ? 0.25 : 0.22,
    normalScale: 1.2,
  });
  const metalRingMat = makePbrMat(0xffffff, {
    painted: isFrozen ? 'steel_bright' : 'gold_ornate',
    roughness: 0.24,
    metalness: 0.92,
    emissive: isFrozen ? 0x0284c7 : 0xb45309,
    emissiveIntensity: 0.32,
    normalScale: 0.9,
  });
  const runeAccent = isFrozen ? 0x38bdf8 : 0x34d399;
  const coreMat = new THREE.MeshStandardMaterial({
    color: isFrozen ? 0xe0f2fe : 0xd1fae5,
    emissive: runeAccent,
    emissiveIntensity: 2.35,
    roughness: 0.14,
    metalness: 0.35,
  });

  // Two-tier carved stone altar plinth
  const step1 = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.75, 0.34, 8), stoneMat);
  step1.position.y = 0.17;
  group.add(step1);

  const step2 = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.9, 0.38, 8), stoneMat);
  step2.position.y = 0.52;
  group.add(step2);

  // 4 carved flanking corner rune pylons
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.65, 4), stoneMat);
    pylon.position.set(Math.cos(a) * 1.98, 1.0, Math.sin(a) * 1.98);
    pylon.rotation.y = -a;
    group.add(pylon);
    const tip = new THREE.Mesh(sharedOcta, coreMat);
    tip.scale.set(0.14, 0.22, 0.14);
    tip.position.set(Math.cos(a) * 1.98, 1.98, Math.sin(a) * 1.98);
    group.add(tip);
  }

  // FLOATING RUNIC OBELISK (distinctive multi-part silhouette!)
  const crystal = new THREE.Group();
  crystal.position.y = 2.65;

  const obeliskShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.72, 2.15, 4), stoneMat);
  obeliskShaft.rotation.y = Math.PI / 4;
  crystal.add(obeliskShaft);

  const obeliskApex = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.85, 4), stoneMat);
  obeliskApex.rotation.y = Math.PI / 4;
  obeliskApex.position.y = 1.5;
  crystal.add(obeliskApex);

  const obeliskBottom = new THREE.Mesh(new THREE.ConeGeometry(0.72, 0.92, 4), stoneMat);
  obeliskBottom.rotation.z = Math.PI;
  obeliskBottom.rotation.y = Math.PI / 4;
  obeliskBottom.position.y = -1.53;
  crystal.add(obeliskBottom);

  // Glowing inlaid energy bands around floating obelisk
  for (const by of [-0.55, 0.0, 0.55]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.62 - by * 0.12, 0.055, 6, 4), coreMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = by;
    crystal.add(band);
  }
  group.add(crystal);

  // 3 Counter-rotating tilted runic metallic rings with orbiting shard nodes
  const makeRingAssembly = (radius: number, tube: number, nodeCount: number): THREE.Group => {
    const rg = new THREE.Group();
    rg.position.y = 2.65;
    const torus = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 36), metalRingMat);
    rg.add(torus);
    for (let i = 0; i < nodeCount; i++) {
      const a = (i / nodeCount) * Math.PI * 2;
      const node = new THREE.Mesh(sharedOcta, coreMat);
      node.scale.set(0.11, 0.18, 0.11);
      node.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      node.rotation.z = a - Math.PI / 2;
      rg.add(node);
    }
    return rg;
  };

  const ringOuter = makeRingAssembly(2.1, 0.07, 4);
  ringOuter.rotation.set(Math.PI * 0.34, 0, 0);
  group.add(ringOuter);

  const ringMid = makeRingAssembly(1.58, 0.055, 3);
  ringMid.rotation.set(-Math.PI * 0.28, Math.PI * 0.3, 0);
  group.add(ringMid);

  const ringInner = makeRingAssembly(1.16, 0.042, 2);
  ringInner.rotation.set(Math.PI * 0.45, -Math.PI * 0.2, 0);
  group.add(ringInner);

  const haloRing = new THREE.Mesh(
    sharedRing,
    new THREE.MeshBasicMaterial({
      color: runeAccent,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  haloRing.rotation.x = -Math.PI / 2;
  haloRing.position.y = 0.08;
  haloRing.scale.setScalar(3.1);
  group.add(haloRing);

  const light = new THREE.PointLight(runeAccent, 2.8, 18, 1.5);
  light.position.y = 2.8;
  group.add(light);

  enableShadows(group, true, true);
  return { group, crystal, ringOuter, ringMid, ringInner, haloRing, light, coreMat };
}

export interface XpCrystalRig {
  group: THREE.Group;
  spire: THREE.Group;
  beaconRing: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
}

export function createXpCrystalModel(): XpCrystalRig {
  const group = new THREE.Group();
  const spire = new THREE.Group();
  group.add(spire);

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x5eead4,
    emissive: 0x10b981,
    emissiveIntensity: 1.75,
    roughness: 0.14,
    metalness: 0.35,
  });

  const mainCrystal = new THREE.Mesh(sharedOcta, coreMat);
  mainCrystal.scale.set(0.24, 0.56, 0.24);
  spire.add(mainCrystal);

  const shardL = new THREE.Mesh(sharedOcta, coreMat);
  shardL.scale.set(0.13, 0.34, 0.13);
  shardL.position.set(-0.18, -0.1, 0.08);
  shardL.rotation.z = 0.42;
  spire.add(shardL);

  const shardR = new THREE.Mesh(sharedOcta, coreMat);
  shardR.scale.set(0.12, 0.3, 0.12);
  shardR.position.set(0.17, -0.12, -0.09);
  shardR.rotation.z = -0.38;
  spire.add(shardR);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x34f5c5,
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beaconRing = new THREE.Mesh(sharedRing, ringMat);
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.06;
  beaconRing.scale.setScalar(0.55);
  group.add(beaconRing);

  return { group, spire, beaconRing, coreMat, ringMat };
}

export interface HealDropRig {
  group: THREE.Group;
  orbGroup: THREE.Group;
  ring: THREE.Mesh;
}

export function createHealDropModel(): HealDropRig {
  const group = new THREE.Group();
  const orbGroup = new THREE.Group();
  group.add(orbGroup);

  const orb = new THREE.Mesh(
    sharedSphereMed,
    new THREE.MeshStandardMaterial({
      color: 0x6ee7b7,
      emissive: 0x10b981,
      emissiveIntensity: 1.5,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.88,
    })
  );
  orb.scale.setScalar(0.42);
  orbGroup.add(orb);

  const crossMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const barV = new THREE.Mesh(sharedBox, crossMat);
  barV.scale.set(0.14, 0.56, 0.14);
  orbGroup.add(barV);

  const barH = new THREE.Mesh(sharedBox, crossMat);
  barH.scale.set(0.56, 0.14, 0.14);
  orbGroup.add(barH);

  const ring = new THREE.Mesh(
    sharedRing,
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.scale.setScalar(0.85);
  group.add(ring);

  return { group, orbGroup, ring };
}

export interface RewardChestRig {
  group: THREE.Group;
  chestBody: THREE.Group;
  trimMat: THREE.MeshStandardMaterial;
  beamMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
}

export function createRewardChestModel(): RewardChestRig {
  const group = new THREE.Group();
  const chestBody = new THREE.Group();
  group.add(chestBody);

  const woodMat = makePbrMat(0x2d1e15, { roughness: 0.72, metalness: 0.15 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xe5b95c,
    emissive: 0xd97706,
    emissiveIntensity: 0.9,
    roughness: 0.22,
    metalness: 0.92,
  });

  const base = new THREE.Mesh(sharedBox, woodMat);
  base.scale.set(1.18, 0.65, 0.82);
  base.position.y = 0.325;
  chestBody.add(base);

  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 1.22, 10, 1, false, 0, Math.PI), woodMat);
  lid.rotation.z = Math.PI / 2;
  lid.position.y = 0.65;
  chestBody.add(lid);

  const bandL = new THREE.Mesh(sharedBox, trimMat);
  bandL.scale.set(0.14, 0.95, 0.88);
  bandL.position.set(-0.34, 0.48, 0);
  chestBody.add(bandL);

  const bandR = bandL.clone();
  bandR.position.x = 0.34;
  chestBody.add(bandR);

  const clasp = new THREE.Mesh(sharedOcta, trimMat);
  clasp.scale.set(0.14, 0.22, 0.14);
  clasp.position.set(0, 0.56, 0.45);
  chestBody.add(clasp);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.85, 8.5, 10, 1, true), beamMat);
  beam.position.y = 4.25;
  group.add(beam);

  const ring = new THREE.Mesh(
    sharedRing,
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  ring.scale.setScalar(1.38);
  group.add(ring);

  enableShadows(chestBody, true, true);
  return { group, chestBody, trimMat, beamMat, ring };
}

export interface AccessCardRig {
  group: THREE.Group;
  cardGroup: THREE.Group;
  ring: THREE.Mesh;
}

export function createAccessCardModel(): AccessCardRig {
  const group = new THREE.Group();
  const cardGroup = new THREE.Group();
  group.add(cardGroup);

  const card = new THREE.Mesh(
    sharedBox,
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.5,
      roughness: 0.18,
      metalness: 0.75,
    })
  );
  card.scale.set(0.56, 0.82, 0.06);
  cardGroup.add(card);

  const border = new THREE.Mesh(
    sharedBox,
    new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xd97706,
      emissiveIntensity: 0.9,
      roughness: 0.22,
      metalness: 0.92,
    })
  );
  border.scale.set(0.64, 0.9, 0.04);
  cardGroup.add(border);

  const ring = new THREE.Mesh(
    sharedRing,
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.07;
  ring.scale.setScalar(0.88);
  group.add(ring);

  return { group, cardGroup, ring };
}

export interface MagnetDropRig {
  group: THREE.Group;
  magnetGroup: THREE.Group;
  ring: THREE.Mesh;
}

export function createMagnetDropModel(): MagnetDropRig {
  const group = new THREE.Group();
  const magnetGroup = new THREE.Group();
  group.add(magnetGroup);

  const arcMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    emissive: 0x1d4ed8,
    emissiveIntensity: 1.4,
    roughness: 0.22,
    metalness: 0.85,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xd97706,
    emissiveIntensity: 1.25,
    roughness: 0.2,
    metalness: 0.9,
  });

  const uArc = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.11, 8, 20, Math.PI), arcMat);
  uArc.rotation.z = Math.PI;
  uArc.position.y = 0.08;
  magnetGroup.add(uArc);

  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(sharedCyl, tipMat);
    leg.scale.set(0.11, 0.24, 0.11);
    leg.position.set(s * 0.32, 0.2, 0);
    magnetGroup.add(leg);
  }

  const ring = new THREE.Mesh(
    sharedRing,
    new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.07;
  ring.scale.setScalar(1.05);
  group.add(ring);

  return { group, magnetGroup, ring };
}

export interface PowerDropRig {
  group: THREE.Group;
  coreGroup: THREE.Group;
  ring: THREE.Mesh;
  kind: PowerDropKind;
}

export function createPowerDropModel(kind: PowerDropKind): PowerDropRig {
  const group = new THREE.Group();
  const coreGroup = new THREE.Group();
  group.add(coreGroup);

  const palette: Record<PowerDropKind, { main: number; emissive: number; accent: number }> = {
    nova_burst: { main: 0xfb923c, emissive: 0xea580c, accent: 0xfef08a },
    frenzy: { main: 0xf43f5e, emissive: 0xbe123c, accent: 0xfda4af },
    shield: { main: 0x22d3ee, emissive: 0x0891b2, accent: 0xe0f2fe },
    freeze_bomb: { main: 0x60a5fa, emissive: 0x1d4ed8, accent: 0xbae6fd },
    cdr_surge: { main: 0xc084fc, emissive: 0x7e22ce, accent: 0xfde047 },
  };
  const pal = palette[kind];

  const mainMat = new THREE.MeshStandardMaterial({
    color: pal.main,
    emissive: pal.emissive,
    emissiveIntensity: 1.55,
    roughness: 0.2,
    metalness: 0.78,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: pal.accent,
    emissive: pal.accent,
    emissiveIntensity: 1.15,
    roughness: 0.16,
    metalness: 0.85,
  });

  if (kind === 'nova_burst') {
    // 360° Radial Burst Star Core with 8 outward firing spikes
    const orb = new THREE.Mesh(sharedOcta, mainMat);
    orb.scale.setScalar(0.26);
    coreGroup.add(orb);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(sharedCone, accentMat);
      spike.scale.set(0.085, 0.34, 0.085);
      spike.position.set(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34);
      spike.rotation.z = -Math.PI / 2;
      spike.rotation.y = -a;
      coreGroup.add(spike);
    }
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 6, 20), accentMat);
    halo.rotation.x = Math.PI / 2;
    coreGroup.add(halo);
  } else if (kind === 'frenzy') {
    // Crimson Fury Twin Blade Crystal
    const gem = new THREE.Mesh(sharedOcta, mainMat);
    gem.scale.set(0.24, 0.44, 0.24);
    coreGroup.add(gem);
    for (const s of [-1, 1]) {
      const fin = new THREE.Mesh(sharedCone, accentMat);
      fin.scale.set(0.08, 0.48, 0.04);
      fin.position.set(s * 0.24, 0.06, 0);
      fin.rotation.z = s * -0.45;
      coreGroup.add(fin);
    }
  } else if (kind === 'shield') {
    // Arcane Aegis Hexagonal Crest Shield
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.26, 0.12, 6), mainMat);
    plate.rotation.x = Math.PI / 2;
    coreGroup.add(plate);
    const crossV = new THREE.Mesh(sharedBox, accentMat);
    crossV.scale.set(0.09, 0.46, 0.16);
    coreGroup.add(crossV);
    const crossH = new THREE.Mesh(sharedBox, accentMat);
    crossH.scale.set(0.36, 0.09, 0.16);
    crossH.position.y = 0.06;
    coreGroup.add(crossH);
  } else if (kind === 'freeze_bomb') {
    // Crystalline Frost Bomb with Orbiting Ice Shards
    const core = new THREE.Mesh(sharedDodeca, mainMat);
    core.scale.setScalar(0.28);
    coreGroup.add(core);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const shard = new THREE.Mesh(sharedOcta, accentMat);
      shard.scale.set(0.08, 0.22, 0.08);
      shard.position.set(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
      shard.rotation.z = a;
      coreGroup.add(shard);
    }
  } else {
    // Temporal Cooldown Reset Chronometer Ring + Diamond
    const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.065, 8, 22), mainMat);
    coreGroup.add(ringOuter);
    const ringInner = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 18), accentMat);
    ringInner.rotation.y = Math.PI / 2;
    coreGroup.add(ringInner);
    const core = new THREE.Mesh(sharedOcta, accentMat);
    core.scale.setScalar(0.16);
    coreGroup.add(core);
  }

  const ring = new THREE.Mesh(
    sharedRing,
    new THREE.MeshBasicMaterial({
      color: pal.main,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  ring.scale.setScalar(1.25);
  group.add(ring);

  return { group, coreGroup, ring, kind };
}
