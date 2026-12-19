import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  getWaveThemesForMap,
  MAPS,
  WORLD_CENTER_X,
  WORLD_CENTER_Y,
  WORLD_HEIGHT,
  WORLD_MARGIN,
  WORLD_WIDTH,
} from './config';
import {
  AccessCardRig,
  applyHeroRelic,
  BossRig,
  createAccessCardModel,
  createBossModel,
  createEnemyModel,
  createHealDropModel,
  createHeroModel,
  createKatarinaDaggerGroup,
  createMagnetDropModel,
  createPowerDropModel,
  createRewardChestModel,
  createShrineModel,
  createXpCrystalModel,
  EnemyRig,
  getSurfacePbr,
  HealDropRig,
  HeroRig,
  KatarinaDaggerResult,
  MagnetDropRig,
  PowerDropRig,
  RewardChestRig,
  ShrineRig,
  XpCrystalRig,
} from './models3d';
import { getPaintedPbr, setCharTextureMaxAnisotropy } from './charTextures';
import {
  AccessCard,
  BossState,
  CharacterClass,
  Enemy,
  EnemyType,
  FloatingText,
  GroundDecal,
  GroundHazard,
  HealDrop,
  LightningArc,
  MagnetDrop,
  MapId,
  MapObjective,
  Particle,
  PlayerState,
  PowerDrop,
  PowerDropKind,
  Projectile,
  RemotePlayerState,
  RewardChest,
  ShockwaveEffect,
  ThornZone,
  WorldLayout,
  XpGem,
} from './types';
import { getTerrainHeightSim } from './worldGen';

export const WORLD_SCALE = 0.05; // 4600px world => 230 3D units (1 unit = 20px)

export function simToWX(x: number): number {
  return (x - WORLD_CENTER_X) * WORLD_SCALE;
}

export function simToWZ(y: number): number {
  return (y - WORLD_CENTER_Y) * WORLD_SCALE;
}

export function wxToSimX(wx: number): number {
  return wx / WORLD_SCALE + WORLD_CENTER_X;
}

export function wzToSimY(wz: number): number {
  return wz / WORLD_SCALE + WORLD_CENTER_Y;
}

export interface RenderFrameState {
  time: number;
  phase: 'lobby' | 'playing' | 'victory' | 'defeat';
  mapId: MapId;
  cameraX: number;
  cameraY: number;
  cameraYaw?: number;
  cameraPitch?: number;
  cameraZoomDist?: number;
  shakeX: number;
  shakeY: number;
  aimWorldX: number;
  aimWorldY: number;
  world: WorldLayout;
  player: PlayerState;
  remotes: RemotePlayerState[];
  enemies: Enemy[];
  boss: BossState;
  projectiles: Projectile[];
  thornZones: ThornZone[];
  lightningArcs: LightningArc[];
  xpGems: XpGem[];
  healDrops: HealDrop[];
  magnetDrops: MagnetDrop[];
  powerDrops: PowerDrop[];
  groundHazards: GroundHazard[];
  rewardChests: RewardChest[];
  accessCards: AccessCard[];
  mapObjective: MapObjective | null;
  shockwaves: ShockwaveEffect[];
  particles: Particle[];
  decals: GroundDecal[];
  floatingTexts: FloatingText[];
  orbitalAngle: number;
  wave: number;
}

// Reusable scratch objects (zero per-frame heap allocations)
const _dummy = new THREE.Object3D();
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _color = new THREE.Color();
const _raycaster = new THREE.Raycaster();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.05);
const _hitFlashColor = new THREE.Color(0xffffff);
const _windupWarnColor = new THREE.Color(0xff4d4d);
const _freezeColor = new THREE.Color(0x7dd3fc);
const _goldenColor = new THREE.Color(0xfbbf24);
const _themeBodyColor = new THREE.Color();
const _themeEmissiveColor = new THREE.Color();
const _targetFogColor = new THREE.Color();
const _targetBgColor = new THREE.Color();
const _targetRimColor = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoft = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSoft;
  } catch {
    return false;
  }
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

function bmpCanvasToNormalMap(bmpCanvas: HTMLCanvasElement, strength: number, repeat: number, maxAniso: number): THREE.CanvasTexture {
  const size = bmpCanvas.width;
  const ctx = bmpCanvas.getContext('2d')!;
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
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * size + x) * 4;
      dst[i] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[i + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[i + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      dst[i + 3] = 255;
    }
  }
  outCtx.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(outC);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = maxAniso;
  return tex;
}

function createTerrainFloorPbr(maxAniso: number, isFrozen: boolean): PbrTextureSet {
  const size = 512;
  const colC = document.createElement('canvas');
  const bmpC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = bmpC.width = rghC.width = size;
  colC.height = bmpC.height = rghC.height = size;
  const col = colC.getContext('2d')!;
  const bmp = bmpC.getContext('2d')!;
  const rgh = rghC.getContext('2d')!;
  const rand = seededRand(isFrozen ? 91827 : 42019);

  col.fillStyle = isFrozen ? '#2e3e50' : '#1b241b';
  col.fillRect(0, 0, size, size);
  bmp.fillStyle = '#707070';
  bmp.fillRect(0, 0, size, size);
  rgh.fillStyle = isFrozen ? '#c8c8c8' : '#ebebeb';
  rgh.fillRect(0, 0, size, size);

  // Seamless terrain blotches (snow drifts & exposed basalt for Frozen; soil & moss for Glade)
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 40;
    let colStr = '';
    let bVal = 120;
    let rVal = 220;
    if (isFrozen) {
      const isSnow = rand() > 0.36;
      const shade = isSnow ? 150 + Math.floor(rand() * 55) : 40 + Math.floor(rand() * 28);
      colStr = isSnow
        ? `rgba(${Math.floor(shade * 0.88)}, ${Math.floor(shade * 0.94)}, ${Math.min(255, Math.floor(shade * 1.06))}, ${0.22 + rand() * 0.24})`
        : `rgba(${shade}, ${shade + 12}, ${shade + 26}, ${0.25 + rand() * 0.25})`;
      bVal = isSnow ? 168 + Math.floor(rand() * 45) : 65 + Math.floor(rand() * 38);
      rVal = isSnow ? 185 + Math.floor(rand() * 45) : 95 + Math.floor(rand() * 40);
    } else {
      const isMoss = rand() > 0.38;
      const shade = 22 + Math.floor(rand() * 30);
      colStr = isMoss
        ? `rgba(${Math.floor(shade * 0.7)}, ${Math.floor(shade * 1.15 + 12)}, ${Math.floor(shade * 0.65)}, ${0.24 + rand() * 0.24})`
        : `rgba(${Math.floor(shade * 1.08 + 10)}, ${Math.floor(shade * 0.82 + 6)}, ${Math.floor(shade * 0.54)}, ${0.24 + rand() * 0.22})`;
      bVal = isMoss ? 150 + Math.floor(rand() * 55) : 78 + Math.floor(rand() * 45);
      rVal = isMoss ? 215 + Math.floor(rand() * 35) : 235 + Math.floor(rand() * 20);
    }

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        col.fillStyle = colStr;
        col.beginPath();
        col.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        col.fill();
        bmp.fillStyle = `rgba(${bVal},${bVal},${bVal},0.18)`;
        bmp.beginPath();
        bmp.arc(x + ox, y + oy, r * 0.85, 0, Math.PI * 2);
        bmp.fill();
        rgh.fillStyle = `rgba(${rVal},${rVal},${rVal},0.22)`;
        rgh.beginPath();
        rgh.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        rgh.fill();
      }
    }
  }

  // Fine surface details (ice cracks/frost needles or moss/twigs)
  for (let i = 0; i < 1400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const ang = rand() * Math.PI * 2;
    const len = 3 + rand() * (isFrozen ? 14 : 8);
    if (isFrozen) {
      col.strokeStyle =
        rand() > 0.35
          ? `rgba(186, 230, 253, ${0.14 + rand() * 0.22})`
          : `rgba(15, 25, 38, ${0.28 + rand() * 0.25})`;
      col.lineWidth = 1;
      bmp.strokeStyle = 'rgba(220,220,220,0.34)';
      bmp.lineWidth = 1;
    } else {
      const pick = rand();
      col.strokeStyle =
        pick < 0.6
          ? `rgba(${30 + Math.floor(rand() * 22)}, ${56 + Math.floor(rand() * 28)}, ${28 + Math.floor(rand() * 16)}, 0.42)`
          : `rgba(${78 + Math.floor(rand() * 28)}, ${58 + Math.floor(rand() * 18)}, ${36 + Math.floor(rand() * 14)}, 0.4)`;
      col.lineWidth = 1.1;
      bmp.strokeStyle = 'rgba(195,195,195,0.3)';
      bmp.lineWidth = 1;
    }
    col.beginPath();
    col.moveTo(x, y);
    col.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    col.stroke();
    bmp.beginPath();
    bmp.moveTo(x, y);
    bmp.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bmp.stroke();
  }

  // GTA 6 / PoE 2 wet dusk rain puddles (mirror-smooth low roughness zones reflecting sky & spells!)
  for (let i = 0; i < 18; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 16 + rand() * 34;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (px + ox + pr < 0 || px + ox - pr > size || py + oy + pr < 0 || py + oy - pr > size) continue;
        const rg = rgh.createRadialGradient(px + ox, py + oy, pr * 0.15, px + ox, py + oy, pr);
        rg.addColorStop(0, isFrozen ? 'rgba(18,18,18,0.88)' : 'rgba(26,26,26,0.84)');
        rg.addColorStop(0.62, isFrozen ? 'rgba(42,42,42,0.55)' : 'rgba(58,58,58,0.48)');
        rg.addColorStop(1, 'rgba(220,220,220,0)');
        rgh.fillStyle = rg;
        rgh.beginPath();
        rgh.arc(px + ox, py + oy, pr, 0, Math.PI * 2);
        rgh.fill();

        const cg = col.createRadialGradient(px + ox, py + oy, 2, px + ox, py + oy, pr * 0.92);
        cg.addColorStop(0, isFrozen ? 'rgba(26,48,72,0.34)' : 'rgba(12,18,22,0.32)');
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        col.fillStyle = cg;
        col.beginPath();
        col.arc(px + ox, py + oy, pr, 0, Math.PI * 2);
        col.fill();

        // Flatten puddle height so water reflects dusk sky cleanly
        bmp.fillStyle = 'rgba(120,120,120,0.45)';
        bmp.beginPath();
        bmp.arc(px + ox, py + oy, pr * 0.65, 0, Math.PI * 2);
        bmp.fill();
      }
    }
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(42, 42);
    tex.anisotropy = maxAniso;
    return tex;
  };
  return {
    map: configure(colC, true),
    bumpMap: configure(bmpC, false),
    normalMap: bmpCanvasToNormalMap(bmpC, 4.2, 42, maxAniso),
    roughnessMap: configure(rghC, false),
  };
}

function createFurrowedBarkPbr(maxAniso: number, isFrozen: boolean): PbrTextureSet {
  const size = 256;
  const colC = document.createElement('canvas');
  const bmpC = document.createElement('canvas');
  colC.width = bmpC.width = size;
  colC.height = bmpC.height = size;
  const col = colC.getContext('2d')!;
  const bmp = bmpC.getContext('2d')!;
  const rand = seededRand(8871);

  col.fillStyle = isFrozen ? '#2e333c' : '#362519';
  col.fillRect(0, 0, size, size);
  bmp.fillStyle = '#808080';
  bmp.fillRect(0, 0, size, size);

  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const w = 2 + rand() * 8;
    const dark = rand() > 0.48;
    col.fillStyle = isFrozen
      ? dark
        ? `rgba(18, 22, 28, ${0.45 + rand() * 0.4})`
        : `rgba(148, 178, 206, ${0.22 + rand() * 0.25})`
      : dark
        ? `rgba(24, 16, 10, ${0.42 + rand() * 0.42})`
        : `rgba(${72 + Math.floor(rand() * 24)}, ${52 + Math.floor(rand() * 16)}, ${34 + Math.floor(rand() * 12)}, ${0.35 + rand() * 0.35})`;
    bmp.fillStyle = dark ? 'rgba(30,30,30,0.65)' : 'rgba(220,220,220,0.5)';

    let cy = 0;
    const drift = (rand() - 0.5) * 14;
    while (cy < size) {
      const seg = 24 + rand() * 44;
      const sx = x + Math.sin(cy * 0.04) * drift;
      col.fillRect(sx, cy, w, seg);
      bmp.fillRect(sx, cy, w, seg);
      cy += seg + rand() * 8;
    }
  }

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bmpC);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.anisotropy = maxAniso;

  return { map, bumpMap };
}

function createWeatheredStonePbr(maxAniso: number, isFrozen: boolean): PbrTextureSet {
  const size = 256;
  const colC = document.createElement('canvas');
  const bmpC = document.createElement('canvas');
  colC.width = bmpC.width = size;
  colC.height = bmpC.height = size;
  const col = colC.getContext('2d')!;
  const bmp = bmpC.getContext('2d')!;
  const rand = seededRand(12031);

  col.fillStyle = isFrozen ? '#23303f' : '#212623';
  col.fillRect(0, 0, size, size);
  bmp.fillStyle = '#383838';
  bmp.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 32) {
    const off = (y / 32) % 2 === 0 ? 0 : 32;
    for (let x = -32; x < size + 32; x += 64) {
      const px = x + off;
      const tone = isFrozen ? 74 + Math.floor(rand() * 32) : 52 + Math.floor(rand() * 22);
      col.fillStyle = isFrozen
        ? `rgb(${tone - 6}, ${tone + 8}, ${tone + 26})`
        : `rgb(${tone - 2}, ${tone + 2}, ${tone})`;
      col.fillRect(px + 2, y + 2, 60, 28);
      const bv = 165 + Math.floor(rand() * 55);
      bmp.fillStyle = `rgb(${bv},${bv},${bv})`;
      bmp.fillRect(px + 2, y + 2, 60, 28);
    }
  }

  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = Math.floor(rand() * 8) * 32 + (rand() - 0.5) * 5;
    col.fillStyle = isFrozen
      ? `rgba(186, 230, 253, ${0.22 + rand() * 0.25})`
      : `rgba(42, 74, 46, ${0.28 + rand() * 0.28})`;
    col.beginPath();
    col.arc(x, y, 2.5 + rand() * 6, 0, Math.PI * 2);
    col.fill();
  }

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 4);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bmpC);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 4);
  bumpMap.anisotropy = maxAniso;

  return {
    map,
    bumpMap,
    normalMap: bmpCanvasToNormalMap(bmpC, 3.8, 4, maxAniso),
  };
}

function createMoteSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.32, 'rgba(220, 238, 255, 0.72)');
  grad.addColorStop(0.7, 'rgba(140, 190, 220, 0.18)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLeafClusterAlphaTexture(isFrozen: boolean): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(9021);
  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i < 40; i++) {
    const a = rand() * Math.PI * 2;
    const dist = rand() * size * 0.34;
    const lx = size * 0.5 + Math.cos(a) * dist;
    const ly = size * 0.5 + Math.sin(a) * dist;
    const leafLen = 24 + rand() * 24;
    const leafWid = 11 + rand() * 10;
    const shade = 0.72 + rand() * 0.4;
    const r = Math.min(255, Math.round((isFrozen ? 155 : 68) * shade));
    const g = Math.min(255, Math.round((isFrozen ? 195 : 138) * shade));
    const b = Math.min(255, Math.round((isFrozen ? 225 : 74) * shade));

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(a + (rand() - 0.5) * 0.7);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.moveTo(-leafLen * 0.5, 0);
    ctx.quadraticCurveTo(0, -leafWid, leafLen * 0.5, 0);
    ctx.quadraticCurveTo(0, leafWid, -leafLen * 0.5, 0);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFernFrondAlphaTexture(isFrozen: boolean): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = isFrozen ? '#7aa4bf' : '#356e43';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(w / 2, h - 8);
  ctx.lineTo(w / 2, 14);
  ctx.stroke();

  const pairs = 11;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const y = h - 24 - t * (h - 46);
    const len = (1 - t * 0.78) * 52 + 8;
    const wid = 8 + (1 - t) * 5;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(w / 2, y);
      ctx.rotate(side * (-0.32 - t * 0.14));
      ctx.fillStyle = isFrozen
        ? `rgb(${115 + Math.round(t * 50)}, ${165 + Math.round(t * 45)}, ${205 + Math.round(t * 35)})`
        : `rgb(48, ${118 + Math.round(t * 48)}, 66)`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(side * len * 0.5, -wid, side * len, -2);
      ctx.quadraticCurveTo(side * len * 0.48, wid * 0.75, 0, 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function displaceOrganicFoliage(geo: THREE.BufferGeometry, amp: number, seed: number): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      Math.sin(x * 3.1 + seed) *
      Math.cos(y * 2.7 + seed * 1.3) *
      Math.sin(z * 2.9 - seed * 0.7);
    const bump = 1 + n * amp;
    pos.setXYZ(i, x * bump, y * (0.94 + Math.cos(x * 2 + z * 2 + seed) * amp * 0.5), z * bump);
  }
  geo.computeVertexNormals();
  return geo;
}

function createScallopedPineTierGeo(radius: number, height: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, height, 14, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const normalizedY = (y + height * 0.5) / height;
    if (normalizedY < 0.85) {
      const ang = Math.atan2(z, x);
      const lobe = Math.sin(ang * 5 + seed) * 0.14 + Math.cos(ang * 7 - seed * 1.2) * 0.08;
      const radialScale = 1 + lobe * (1 - normalizedY);
      const droop = (1 - normalizedY) * (lobe * 0.45 - 0.14);
      pos.setXYZ(i, x * radialScale, y + droop, z * radialScale);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export class ThreeGameRenderer {
  public readonly isSoftwareGl: boolean;
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;

  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D;

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private heroCombatLight: THREE.PointLight;
  private bossCombatLight: THREE.PointLight;
  private flashLights: THREE.PointLight[] = [];
  private rollAfterimages: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number }> = [];
  private lastRollGhostTime = 0;
  private contextLost = false;

  private worldGroup = new THREE.Group();
  private worldSeedLoaded: number | null = null;
  private worldMapLoaded: MapId | null = null;
  private shrineRigs: ShrineRig[] = [];
  private sanctumRuneRing: THREE.Mesh | null = null;

  private localHeroClass: CharacterClass | null = null;
  private localHero: HeroRig | null = null;
  private remoteHeroes = new Map<string, { cls: CharacterClass; rig: HeroRig }>();
  private enemyPools: Record<EnemyType, EnemyRig[]> = {
    stalker: [],
    golem: [],
    cultist: [],
    bomber: [],
    wisp: [],
    knight: [],
    spider: [],
    wraith: [],
    slime: [],
    brute: [],
    pillar: [],
  };
  private bossRig: BossRig;
  private bossMapLoaded: MapId | null = null;

  private bossTelegraphMesh: THREE.Mesh;
  private pillarLines: THREE.Line[] = [];

  // Projectiles (Katarina curved daggers reused for daggerPool!)
  private arrowPool: THREE.Group[] = [];
  private bulletPool: THREE.Group[] = [];
  private daggerPool: KatarinaDaggerResult[] = [];
  private orbProjPool: Array<{
    group: THREE.Group;
    core: THREE.Mesh;
    coreMat: THREE.MeshBasicMaterial;
    halo: THREE.Mesh;
    haloMat: THREE.MeshBasicMaterial;
    trailOuter: THREE.Mesh;
    trailOuterMat: THREE.MeshBasicMaterial;
    trailInner: THREE.Mesh;
    wakeRing: THREE.Mesh;
    wakeRingMat: THREE.MeshBasicMaterial;
  }> = [];

  private orbitalMeshPool: THREE.Mesh[] = [];

  private thornPool: THREE.Group[] = [];
  private shockwavePool: THREE.Mesh[] = [];
  private decalPool: THREE.Mesh[] = [];
  private arcLinePool: THREE.Line[] = [];

  private xpPool: XpCrystalRig[] = [];
  private healPool: HealDropRig[] = [];
  private magnetPool: MagnetDropRig[] = [];
  private powerDropPools: Record<PowerDropKind, PowerDropRig[]> = {
    nova_burst: [],
    frenzy: [],
    shield: [],
    freeze_bomb: [],
    cdr_surge: [],
  };
  private hazardPool: Array<{ group: THREE.Group; disc: THREE.Mesh; ring: THREE.Mesh; innerFill: THREE.Mesh }> = [];
  private chestPool: RewardChestRig[] = [];
  private cardPool: AccessCardRig[] = [];

  // Dynamic Map Objective visual (spire zone ring / destructible crystal + beacon)
  private objectiveGroup: THREE.Group;
  private objectiveZoneRing: THREE.Mesh;
  private objectiveProgressDisc: THREE.Mesh;
  private objectiveCrystal: THREE.Mesh;
  private objectiveBeam: THREE.Mesh;

  // Co-op Revive Circle rings (local + pooled remotes)
  private reviveRingPool: Array<{ group: THREE.Group; outer: THREE.Mesh; fill: THREE.Mesh }> = [];
  // Pooled abyssal drop energy trails (vertical beam + core + ground landing ring)
  private dropTrailPool: Array<{
    group: THREE.Group;
    beam: THREE.Mesh;
    beamMat: THREE.MeshBasicMaterial;
    core: THREE.Mesh;
    coreMat: THREE.MeshBasicMaterial;
    ring: THREE.Mesh;
    ringMat: THREE.MeshBasicMaterial;
  }> = [];
  // Pooled dark shadow rifts for emerging monsters
  private shadowRiftPool: Array<{
    group: THREE.Group;
    voidDisc: THREE.Mesh;
    outerRim: THREE.Mesh;
    outerRimMat: THREE.MeshBasicMaterial;
    innerSwirl: THREE.Mesh;
    innerSwirlMat: THREE.MeshBasicMaterial;
  }> = [];

  private particleMesh: THREE.InstancedMesh;
  private readonly MAX_PARTICLES = 240;

  private ambientPoints: THREE.Points;
  private ambientBasePos: Float32Array;
  private readonly AMBIENT_COUNT = 220;

  private reticleGroup: THREE.Group;

  private width = 1280;
  private height = 720;

  constructor(container: HTMLElement) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const dom = this.renderer.domElement;
    dom.style.display = 'block';
    dom.style.width = '100%';
    dom.style.height = '100%';
    dom.style.position = 'absolute';
    dom.style.inset = '0';
    this.container.appendChild(dom);

    this.overlayCanvas = document.createElement('canvas');
    this.overlayCanvas.style.position = 'absolute';
    this.overlayCanvas.style.inset = '0';
    this.overlayCanvas.style.width = '100%';
    this.overlayCanvas.style.height = '100%';
    this.overlayCanvas.style.pointerEvents = 'none';
    this.overlayCanvas.style.zIndex = '1';
    this.container.appendChild(this.overlayCanvas);
    const octx = this.overlayCanvas.getContext('2d');
    if (!octx) throw new Error('Overlay 2D context unavailable');
    this.overlayCtx = octx;

    dom.addEventListener('webglcontextlost', this.handleContextLost, false);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Blender-Style Dark Fantasy PBR Scene + PMREM RoomEnvironment + Dense FogExp2
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f1715);
    this.scene.fog = new THREE.FogExp2(0x0e1614, 0.0112);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.92;
    setCharTextureMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 480);
    this.camera.position.set(0, 17.8, 16.8);
    this.camera.lookAt(0, 0.85, 0);

    // PoE 2 High-Contrast Dusk Lighting: Deep Slate Shadows + Low Amber Key + Crisp Rim Light
    this.hemiLight = new THREE.HemisphereLight(0x4b6a96, 0x101514, 0.56);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb46b, 3.45);
    this.sunLight.position.set(26, 22, 16);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 104;
    const sc = 28;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.00024;
    this.sunLight.shadow.normalBias = 0.022;
    this.sunLight.shadow.radius = 2.4;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x72b6ff, 2.2);
    this.rimLight.position.set(-24, 15, -24);
    this.scene.add(this.rimLight);

    // Dynamic Combat Point Lights (reflect on wet puddles, armor & blades!)
    this.heroCombatLight = new THREE.PointLight(0xffa95c, 4.2, 18, 1.8);
    this.heroCombatLight.position.set(0, 2.6, 0);
    this.scene.add(this.heroCombatLight);

    this.bossCombatLight = new THREE.PointLight(0xf94d1e, 0, 28, 1.6);
    this.bossCombatLight.position.set(0, 4.2, 0);
    this.scene.add(this.bossCombatLight);

    for (let i = 0; i < 2; i++) {
      const fl = new THREE.PointLight(0x93c5fd, 0, 16, 1.9);
      this.scene.add(fl);
      this.flashLights.push(fl);
    }

    // PoE 2 Roll Afterimage Ghost Pool (zero GC per frame)
    const ghostGeo = new THREE.CapsuleGeometry(0.42, 0.95, 4, 8);
    for (let i = 0; i < 6; i++) {
      const gMat = new THREE.MeshBasicMaterial({
        color: 0x93c5fd,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const gm = new THREE.Mesh(ghostGeo, gMat);
      gm.visible = false;
      this.scene.add(gm);
      this.rollAfterimages.push({ mesh: gm, mat: gMat, life: 0 });
    }

    // Selective UnrealBloomPass Composer (strictly disabled on software WebGL for speed)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(this.width, this.height),
        0.34, // subtle crisp glow only on bright emissives
        0.44,
        0.92  // high threshold keeps armor/terrain sharp
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.scene.add(this.worldGroup);

    this.bossRig = createBossModel();
    this.bossRig.group.visible = false;
    this.scene.add(this.bossRig.group);

    this.bossTelegraphMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 2.2),
      new THREE.MeshBasicMaterial({
        color: 0xdc2626,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.bossTelegraphMesh.rotation.x = -Math.PI / 2;
    this.bossTelegraphMesh.position.y = 0.1;
    this.bossTelegraphMesh.visible = false;
    this.scene.add(this.bossTelegraphMesh);

    for (let i = 0; i < 4; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.85 })
      );
      line.visible = false;
      this.scene.add(line);
      this.pillarLines.push(line);
    }

    // Dynamic Map Objective visual
    this.objectiveGroup = new THREE.Group();
    this.objectiveZoneRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.0, 40),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.objectiveZoneRing.rotation.x = -Math.PI / 2;
    this.objectiveZoneRing.position.y = 0.09;
    this.objectiveGroup.add(this.objectiveZoneRing);

    this.objectiveProgressDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.92, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.objectiveProgressDisc.rotation.x = -Math.PI / 2;
    this.objectiveProgressDisc.position.y = 0.07;
    this.objectiveGroup.add(this.objectiveProgressDisc);

    this.objectiveCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x0284c7,
        emissiveIntensity: 1.9,
        roughness: 0.14,
        metalness: 0.45,
      })
    );
    this.objectiveCrystal.position.y = 2.4;
    this.objectiveGroup.add(this.objectiveCrystal);

    this.objectiveBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.72, 22, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.objectiveBeam.position.y = 11;
    this.objectiveGroup.add(this.objectiveBeam);
    this.objectiveGroup.visible = false;
    this.scene.add(this.objectiveGroup);

    // Instanced 3D particles
    const partGeo = new THREE.OctahedronGeometry(0.2, 0);
    const partMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, this.MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = 0;
    this.scene.add(this.particleMesh);

    // Ambient motes (fireflies in Glade, drifting blizzard snow in Frozen Ruins!)
    const ambGeo = new THREE.BufferGeometry();
    this.ambientBasePos = new Float32Array(this.AMBIENT_COUNT * 3);
    const ambPos = new Float32Array(this.AMBIENT_COUNT * 3);
    for (let i = 0; i < this.AMBIENT_COUNT; i++) {
      const fx = (Math.random() - 0.5) * 100;
      const fy = 0.6 + Math.random() * 14;
      const fz = (Math.random() - 0.5) * 100;
      this.ambientBasePos[i * 3] = fx;
      this.ambientBasePos[i * 3 + 1] = fy;
      this.ambientBasePos[i * 3 + 2] = fz;
      ambPos[i * 3] = fx;
      ambPos[i * 3 + 1] = fy;
      ambPos[i * 3 + 2] = fz;
    }
    ambGeo.setAttribute('position', new THREE.BufferAttribute(ambPos, 3));
    const ambMat = new THREE.PointsMaterial({
      map: createMoteSpriteTexture(),
      size: 0.68,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      color: 0xe6c87a,
    });
    this.ambientPoints = new THREE.Points(ambGeo, ambMat);
    this.ambientPoints.frustumCulled = false;
    this.scene.add(this.ambientPoints);

    // Diegetic 3D aiming reticle on ground
    this.reticleGroup = new THREE.Group();
    const outerRet = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.66, 28),
      new THREE.MeshBasicMaterial({
        color: 0xd4a94e,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    outerRet.rotation.x = -Math.PI / 2;
    this.reticleGroup.add(outerRet);

    const innerDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.11, 12),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    innerDot.rotation.x = -Math.PI / 2;
    this.reticleGroup.add(innerDot);
    this.reticleGroup.position.y = 0.08;
    this.reticleGroup.visible = false;
    this.scene.add(this.reticleGroup);

    this.resize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
  };

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public afterDraw(callback: () => void): void {
    if (!this.isSoftwareGl) {
      requestAnimationFrame(callback);
      return;
    }
    const gl = this.renderer.getContext();
    if (!(gl instanceof WebGL2RenderingContext)) {
      requestAnimationFrame(callback);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      requestAnimationFrame(callback);
      return;
    }
    gl.flush();
    const poll = () => {
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.CONDITION_SATISFIED || status === gl.ALREADY_SIGNALED) {
        gl.deleteSync(sync);
        requestAnimationFrame(callback);
      } else if (status === gl.WAIT_FAILED) {
        gl.deleteSync(sync);
        requestAnimationFrame(callback);
      } else {
        setTimeout(poll, 4);
      }
    };
    setTimeout(poll, 4);
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
    if (this.composer) {
      this.composer.setSize(this.width, this.height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(this.width, this.height);
    }

    const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.overlayCanvas.width = Math.floor(this.width * dpr);
    this.overlayCanvas.height = Math.floor(this.height * dpr);
    this.overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
    _ndc.x = (screenX / Math.max(1, this.width)) * 2 - 1;
    _ndc.y = -(screenY / Math.max(1, this.height)) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);
    if (_raycaster.ray.intersectPlane(_aimPlane, _vec3A)) {
      return { x: wxToSimX(_vec3A.x), y: wzToSimY(_vec3A.z) };
    }
    if (_raycaster.ray.intersectPlane(_groundPlane, _vec3A)) {
      return { x: wxToSimX(_vec3A.x), y: wzToSimY(_vec3A.z) };
    }
    return { x: WORLD_CENTER_X, y: WORLD_CENTER_Y };
  }

  public projectWorldToScreen(
    simX: number,
    simY: number,
    yHeight = 2.85
  ): { x: number; y: number; visible: boolean } {
    const gy = getTerrainHeightSim(simX, simY, this.worldMapLoaded ?? 'glade');
    const pt = this.projectToScreen(simToWX(simX), gy + yHeight, simToWZ(simY));
    return { x: pt.sx, y: pt.sy, visible: pt.visible };
  }

  public ensureWorldBuilt(world: WorldLayout): void {
    if (this.worldSeedLoaded === world.seed && this.worldMapLoaded === world.mapId) return;
    this.worldSeedLoaded = world.seed;
    this.worldMapLoaded = world.mapId;

    const isFrozen = world.mapId === 'frozen_ruins';

    // Update lighting palette immediately for biome shift
    if (isFrozen) {
      this.hemiLight.color.setHex(0x93c5fd);
      this.hemiLight.groundColor.setHex(0x1b2b3d);
      this.sunLight.color.setHex(0xdbeafe);
      this.sunLight.intensity = 2.65;
      (this.ambientPoints.material as THREE.PointsMaterial).color.setHex(0xe0f2fe);
      (this.ambientPoints.material as THREE.PointsMaterial).size = 0.56;
    } else {
      this.hemiLight.color.setHex(0x8bb6d9);
      this.hemiLight.groundColor.setHex(0x1a241f);
      this.sunLight.color.setHex(0xffe1b0);
      this.sunLight.intensity = 2.85;
      (this.ambientPoints.material as THREE.PointsMaterial).color.setHex(0xe6c87a);
      (this.ambientPoints.material as THREE.PointsMaterial).size = 0.68;
    }

    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    this.shrineRigs = [];
    this.sanctumRuneRing = null;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const floorPbr = createTerrainFloorPbr(maxAniso, isFrozen);
    const stonePbr = createWeatheredStonePbr(maxAniso, isFrozen);
    const barkPbr = createFurrowedBarkPbr(maxAniso, isFrozen);

    // 1. Expansive 8000x8000 Displaced 3D Heightfield Terrain (rolling valleys, ridges & cliff rim!)
    const groundGeo = new THREE.PlaneGeometry(840, 840, 96, 96);
    const gPos = groundGeo.getAttribute('position') as THREE.BufferAttribute;
    const gColors = new Float32Array(gPos.count * 3);
    for (let i = 0; i < gPos.count; i++) {
      const lx = gPos.getX(i);
      const ly = gPos.getY(i);
      const wx = lx;
      const wz = -ly; // after rotation.x = -PI/2, local +Y maps to world -Z
      const h = getTerrainHeightSim(wxToSimX(wx), wzToSimY(wz), world.mapId);
      gPos.setZ(i, h);
      // Subtle ambient depth tinting: darker damp basins, brighter mossy/frosted ridges
      const shade = Math.max(0.58, Math.min(1.24, 0.9 + h * 0.085));
      if (isFrozen) {
        gColors[i * 3] = Math.min(1, shade * (0.78 + Math.max(0, h) * 0.04));
        gColors[i * 3 + 1] = Math.min(1, shade * (0.88 + Math.max(0, h) * 0.03));
        gColors[i * 3 + 2] = Math.min(1, shade * 1.0);
      } else {
        gColors[i * 3] = Math.min(1, shade * (0.8 + Math.max(0, h) * 0.03));
        gColors[i * 3 + 1] = Math.min(1, shade * (0.88 + (h < 0 ? -0.04 : 0.02)));
        gColors[i * 3 + 2] = Math.min(1, shade * (0.76 - Math.max(0, h) * 0.02));
      }
    }
    groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));
    groundGeo.computeVertexNormals();

    const groundMat = new THREE.MeshPhysicalMaterial({
      map: floorPbr.map,
      normalMap: floorPbr.normalMap ?? floorPbr.bumpMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: floorPbr.roughnessMap,
      roughness: isFrozen ? 0.64 : 0.86,
      metalness: isFrozen ? 0.14 : 0.06,
      clearcoat: isFrozen ? 0.35 : 0.24,
      clearcoatRoughness: isFrozen ? 0.18 : 0.28,
      envMapIntensity: 1.35,
      vertexColors: true,
      color: isFrozen ? 0xd8ecff : 0xc6d6be,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.worldGroup.add(ground);

    // 2. Central Sanctum Courtyard (Wet Weathered Basalt / Ice-glazed Flagstone)
    const stoneMaps = getSurfacePbr('stone');
    const stoneMat = new THREE.MeshPhysicalMaterial({
      map: stonePbr.map,
      normalMap: stonePbr.normalMap ?? stoneMaps?.normalMap ?? null,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: stoneMaps?.roughnessMap ?? null,
      roughness: isFrozen ? 0.42 : 0.68,
      metalness: isFrozen ? 0.28 : 0.12,
      clearcoat: isFrozen ? 0.55 : 0.38,
      clearcoatRoughness: isFrozen ? 0.14 : 0.22,
      envMapIntensity: 1.45,
      color: isFrozen ? 0xc0d9f5 : 0xb8c2bd,
    });
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(18.5, 19.3, 0.16, 44), stoneMat);
    plaza.position.y = 0.03;
    plaza.receiveShadow = true;
    this.worldGroup.add(plaza);

    this.sanctumRuneRing = new THREE.Mesh(
      new THREE.RingGeometry(12.2, 12.7, 52),
      new THREE.MeshBasicMaterial({
        color: isFrozen ? 0x38bdf8 : 0xd4a94e,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.sanctumRuneRing.rotation.x = -Math.PI / 2;
    this.sanctumRuneRing.position.y = 0.12;
    this.worldGroup.add(this.sanctumRuneRing);

    // 3. Cobblestone / Glacial Slab Paths
    const allStones = world.paths.flatMap((p) => p.stones);
    if (allStones.length > 0) {
      const cobbleGeo = new THREE.CylinderGeometry(1, 1.08, 0.08, 7);
      const cobbleMat = new THREE.MeshStandardMaterial({
        color: isFrozen ? 0x7c97b0 : 0x5c6660,
        roughness: isFrozen ? 0.42 : 0.88,
        metalness: isFrozen ? 0.25 : 0.05,
      });
      const cobbleInst = new THREE.InstancedMesh(cobbleGeo, cobbleMat, allStones.length);
      cobbleInst.receiveShadow = true;
      allStones.forEach((st, idx) => {
        const s = st.r * WORLD_SCALE;
        const gy = getTerrainHeightSim(st.x, st.y, world.mapId);
        _dummy.position.set(simToWX(st.x), gy + 0.04, simToWZ(st.y));
        _dummy.rotation.set(0, st.rot, 0);
        _dummy.scale.set(s * 1.15, 1, s * 0.85);
        _dummy.updateMatrix();
        cobbleInst.setMatrixAt(idx, _dummy.matrix);
        const shade = 0.78 + st.shade * 0.35;
        if (isFrozen) {
          _color.setRGB(shade * 0.62, shade * 0.76, shade * 0.9);
        } else {
          _color.setRGB(shade * 0.6, shade * 0.65, shade * 0.61);
        }
        cobbleInst.setColorAt(idx, _color);
      });
      cobbleInst.instanceMatrix.needsUpdate = true;
      if (cobbleInst.instanceColor) cobbleInst.instanceColor.needsUpdate = true;
      this.worldGroup.add(cobbleInst);
    }

    // 4. Ruins (Obsidian/Ice Pillars, Broken Walls, Slabs — rich painted stone PBR!)
    const graniteTex = getPaintedPbr('golem_granite');
    const mossTex = getPaintedPbr('golem_moss');
    const ruinStoneMat = new THREE.MeshStandardMaterial({
      map: graniteTex?.map ?? null,
      normalMap: graniteTex?.normalMap ?? null,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: graniteTex?.roughnessMap ?? null,
      color: isFrozen ? 0x9ac0e5 : 0xd0d6d0,
      roughness: isFrozen ? 0.48 : 0.88,
      metalness: isFrozen ? 0.28 : 0.08,
    });
    const ruinCapMat = new THREE.MeshStandardMaterial({
      map: isFrozen ? graniteTex?.map ?? null : mossTex?.map ?? null,
      normalMap: isFrozen ? graniteTex?.normalMap ?? null : mossTex?.normalMap ?? null,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: isFrozen ? 0xc2e3ff : 0xbcd4ba,
      roughness: isFrozen ? 0.26 : 0.92,
      metalness: isFrozen ? 0.25 : 0.04,
      emissive: isFrozen ? 0x0284c7 : 0x000000,
      emissiveIntensity: isFrozen ? 0.22 : 0,
    });
    // Shared PBR materials for medieval props (crates, barrels, wrought-iron braziers)
    const propWoodTex = getPaintedPbr('wood_walnut');
    const propIronTex = getPaintedPbr('steel_dark');
    const propWoodMat = new THREE.MeshStandardMaterial({
      map: propWoodTex?.map ?? null,
      normalMap: propWoodTex?.normalMap ?? null,
      roughnessMap: propWoodTex?.roughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.04,
    });
    const propIronMat = new THREE.MeshStandardMaterial({
      map: propIronTex?.map ?? null,
      normalMap: propIronTex?.normalMap ?? null,
      roughnessMap: propIronTex?.roughnessMap ?? null,
      roughness: 0.44,
      metalness: 0.84,
    });
    const emberMat = new THREE.MeshBasicMaterial({
      color: isFrozen ? 0x38bdf8 : 0xf97316,
    });

    for (let ri = 0; ri < world.ruins.length; ri++) {
      const r = world.ruins[ri];
      const wx = simToWX(r.x);
      const wz = simToWZ(r.y);
      const rgy = getTerrainHeightSim(r.x, r.y, world.mapId);
      const variantHash = Math.abs(Math.round(r.x * 0.17 + r.y * 0.23 + ri * 7)) % 4;
      if (r.kind === 'pillar') {
        const g = new THREE.Group();
        g.position.set(wx, rgy, wz);
        if (variantHash === 0) {
          // Variant 0: Fluted Corinthian Column
          const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.42, 2.15), ruinStoneMat);
          plinth.position.y = 0.21;
          plinth.castShadow = true;
          plinth.receiveShadow = true;
          g.add(plinth);
          const torusBase = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.16, 7, 14), ruinStoneMat);
          torusBase.rotation.x = Math.PI / 2;
          torusBase.position.y = 0.48;
          g.add(torusBase);
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.76, 3.8, 12), ruinStoneMat);
          col.position.y = 2.4;
          col.castShadow = true;
          col.receiveShadow = true;
          g.add(col);
          for (let f = 0; f < 6; f++) {
            const fa = (f / 6) * Math.PI * 2;
            const rib = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.55, 0.12), ruinStoneMat);
            rib.position.set(Math.cos(fa) * 0.69, 2.38, Math.sin(fa) * 0.69);
            rib.rotation.y = -fa;
            g.add(rib);
          }
          const neck = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.1, 6, 14), ruinCapMat);
          neck.rotation.x = Math.PI / 2;
          neck.position.y = 4.26;
          g.add(neck);
          const cap = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.36, 1.95), ruinCapMat);
          cap.position.y = 4.52;
          cap.castShadow = true;
          g.add(cap);
        } else if (variantHash === 1) {
          // Variant 1: Fractured Ruined Column + fallen broken drum
          const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.38, 2.05), ruinStoneMat);
          plinth.position.y = 0.19;
          plinth.castShadow = true;
          plinth.receiveShadow = true;
          g.add(plinth);
          const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 2.05, 10), ruinStoneMat);
          stump.position.y = 1.38;
          stump.rotation.z = 0.06;
          stump.castShadow = true;
          stump.receiveShadow = true;
          g.add(stump);
          const capFrag = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), ruinCapMat);
          capFrag.position.set(0.06, 2.32, 0);
          capFrag.scale.set(1.02, 0.44, 0.96);
          g.add(capFrag);
          const fallen = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 1.38, 10), ruinStoneMat);
          fallen.position.set(1.38, 0.52, 0.55);
          fallen.rotation.set(0.18, r.angle, Math.PI * 0.48);
          fallen.castShadow = true;
          fallen.receiveShadow = true;
          g.add(fallen);
        } else if (variantHash === 2) {
          // Variant 2: Carved Obelisk Monolith
          const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.52, 2.1), ruinStoneMat);
          base.position.y = 0.26;
          base.castShadow = true;
          base.receiveShadow = true;
          g.add(base);
          const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.78, 4.1, 4), ruinStoneMat);
          shaft.position.y = 2.52;
          shaft.rotation.y = Math.PI * 0.25;
          shaft.castShadow = true;
          shaft.receiveShadow = true;
          g.add(shaft);
          const collar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.2, 1.18), propIronMat);
          collar.position.y = 1.7;
          g.add(collar);
          const tip = new THREE.Mesh(new THREE.ConeGeometry(0.65, 0.92, 4), ruinCapMat);
          tip.position.y = 5.02;
          tip.rotation.y = Math.PI * 0.25;
          tip.castShadow = true;
          g.add(tip);
        } else {
          // Variant 3: Stone Brazier / Iron Fire Pedestal
          const base = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 1.08, 0.46, 8), ruinStoneMat);
          base.position.y = 0.23;
          base.castShadow = true;
          base.receiveShadow = true;
          g.add(base);
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 1.9, 8), ruinStoneMat);
          stem.position.y = 1.38;
          stem.castShadow = true;
          stem.receiveShadow = true;
          g.add(stem);
          const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.52, 0.56, 10), propIronMat);
          bowl.position.y = 2.48;
          bowl.castShadow = true;
          g.add(bowl);
          const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.42, 0.22, 8), emberMat);
          coals.position.y = 2.74;
          g.add(coals);
          const flame = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.92, 6), emberMat);
          flame.position.y = 3.16;
          g.add(flame);
        }
        // Scatter barrels / crates beside ~30% of pillars for rich lived-in world storytelling
        if (ri % 3 === 0) {
          const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.88, 10), propWoodMat);
          barrel.position.set(-1.38, 0.44, -0.78);
          barrel.castShadow = true;
          barrel.receiveShadow = true;
          g.add(barrel);
          const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.032, 5, 12), propIronMat);
          hoop.rotation.x = Math.PI / 2;
          hoop.position.set(-1.38, 0.68, -0.78);
          g.add(hoop);
          if (ri % 6 === 0) {
            const crate = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.68, 0.78), propWoodMat);
            crate.position.set(-1.25, 0.34, 0.82);
            crate.rotation.y = 0.36;
            crate.castShadow = true;
            crate.receiveShadow = true;
            g.add(crate);
            const strap = new THREE.Mesh(new THREE.BoxGeometry(0.81, 0.1, 0.81), propIronMat);
            strap.position.set(-1.25, 0.56, 0.82);
            strap.rotation.y = 0.36;
            g.add(strap);
          }
        }
        this.worldGroup.add(g);
      } else if (r.kind === 'wall') {
        const w = r.width * WORLD_SCALE;
        const d = Math.max(0.85, r.height * WORLD_SCALE);
        const wg = new THREE.Group();
        wg.position.set(wx, rgy, wz);
        wg.rotation.y = -r.angle;

        const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 2.25, d), ruinStoneMat);
        wall.position.y = 1.125;
        wall.castShadow = true;
        wall.receiveShadow = true;
        wg.add(wall);

        // Coping capstone rim
        const coping = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.24, d + 0.22), ruinCapMat);
        coping.position.y = 2.34;
        coping.castShadow = true;
        coping.receiveShadow = true;
        wg.add(coping);

        // Buttress pilasters at each wall end
        for (const s of [-1, 1]) {
          const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.6, d + 0.38), ruinStoneMat);
          buttress.position.set(s * (w * 0.48), 1.3, 0);
          buttress.castShadow = true;
          buttress.receiveShadow = true;
          wg.add(buttress);
        }

        // Fallen masonry rubble beside wall
        const rubble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), ruinStoneMat);
        rubble.position.set(w * 0.22, 0.28, d * 0.72);
        rubble.scale.set(1.25, 0.68, 0.92);
        rubble.castShadow = true;
        wg.add(rubble);

        this.worldGroup.add(wg);
      } else {
        const w = r.width * WORLD_SCALE;
        const d = r.height * WORLD_SCALE;
        const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), ruinStoneMat);
        slab.position.set(wx, rgy + 0.08, wz);
        slab.rotation.y = -r.angle;
        slab.receiveShadow = true;
        this.worldGroup.add(slab);
      }
    }

    // 4b. Elevated Crag Spires & Ruined Monolith Arches for dramatic vertical silhouettes & depth
    const spireRand = seededRand(world.seed + 511);
    const spireGeo = displaceOrganicFoliage(new THREE.ConeGeometry(1.0, 1.0, 6), 0.22, 3.1);
    const spireCount = isFrozen ? 56 : 44;
    const spireInst = new THREE.InstancedMesh(spireGeo, ruinStoneMat, spireCount);
    spireInst.castShadow = true;
    spireInst.receiveShadow = true;
    spireInst.frustumCulled = false;
    let spirePlaced = 0;
    for (let s = 0; s < spireCount * 3 && spirePlaced < spireCount; s++) {
      const ang = spireRand() * Math.PI * 2;
      const dist = 1280 + spireRand() * 2550;
      const sx = WORLD_CENTER_X + Math.cos(ang) * dist;
      const sy = WORLD_CENTER_Y + Math.sin(ang) * dist;
      const gy = getTerrainHeightSim(sx, sy, world.mapId);
      if (gy < 0.35 && dist < 3200) continue;
      const sr = 2.6 + spireRand() * 3.8;
      const sh = 6.5 + spireRand() * 10.5;
      _dummy.position.set(simToWX(sx), gy + sh * 0.35 - 0.8, simToWZ(sy));
      _dummy.rotation.set((spireRand() - 0.5) * 0.26, spireRand() * Math.PI * 2, (spireRand() - 0.5) * 0.26);
      _dummy.scale.set(sr, sh, sr * (0.75 + spireRand() * 0.5));
      _dummy.updateMatrix();
      spireInst.setMatrixAt(spirePlaced++, _dummy.matrix);
    }
    spireInst.count = spirePlaced;
    spireInst.instanceMatrix.needsUpdate = true;
    this.worldGroup.add(spireInst);

    // 4c. Dramatic Ruined Stone Archways scattered on elevated ridges across the arena
    for (let a = 0; a < 10; a++) {
      const ang = (a / 10) * Math.PI * 2 + 0.22;
      const dist = 1150 + (a % 3) * 780;
      const ax = WORLD_CENTER_X + Math.cos(ang) * dist;
      const ay = WORLD_CENTER_Y + Math.sin(ang) * dist;
      const agy = getTerrainHeightSim(ax, ay, world.mapId);
      const arch = new THREE.Group();
      arch.position.set(simToWX(ax), agy - 0.12, simToWZ(ay));
      arch.rotation.y = -ang + Math.PI * 0.5;
      const pierL = new THREE.Mesh(new THREE.BoxGeometry(1.3, 6.2, 1.3), ruinStoneMat);
      pierL.position.set(-3.1, 3.1, 0);
      pierL.castShadow = true;
      pierL.receiveShadow = true;
      arch.add(pierL);
      const pierR = new THREE.Mesh(new THREE.BoxGeometry(1.3, 5.4, 1.3), ruinStoneMat);
      pierR.position.set(3.1, 2.7, 0);
      pierR.castShadow = true;
      pierR.receiveShadow = true;
      arch.add(pierR);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.1, 1.65), ruinCapMat);
      lintel.position.set(0, 6.1, 0);
      lintel.rotation.z = -0.055;
      lintel.castShadow = true;
      lintel.receiveShadow = true;
      arch.add(lintel);
      this.worldGroup.add(arch);
    }

    // 5. Ancient Oak Trees / Frosted Deadwood Trees (4600x4600 perimeter!)
    const perimeterTrees: Array<{ wx: number; wz: number; trunkR: number; canopyR: number; seed: number }> = [];
    const playHalfX = (WORLD_WIDTH / 2 - WORLD_MARGIN + 65) * WORLD_SCALE;
    const playHalfZ = (WORLD_HEIGHT / 2 - WORLD_MARGIN + 65) * WORLD_SCALE;
    for (let ring = 0; ring < 2; ring++) {
      const count = 64 + ring * 24;
      const expand = ring * 12;
      for (let i = 0; i < count; i++) {
        const t = (i / count) * 4;
        let wx = 0;
        let wz = 0;
        const jitter = ((i * 73) % 10) * 0.45 - 2.0;
        if (t < 1) {
          wx = -playHalfX - expand + t * (playHalfX + expand) * 2;
          wz = -playHalfZ - expand + jitter;
        } else if (t < 2) {
          wx = playHalfX + expand + jitter;
          wz = -playHalfZ - expand + (t - 1) * (playHalfZ + expand) * 2;
        } else if (t < 3) {
          wx = playHalfX + expand - (t - 2) * (playHalfX + expand) * 2;
          wz = playHalfZ + expand + jitter;
        } else {
          wx = -playHalfX - expand + jitter;
          wz = playHalfZ + expand - (t - 3) * (playHalfZ + expand) * 2;
        }
        perimeterTrees.push({
          wx,
          wz,
          trunkR: 0.72 + ((i * 19) % 5) * 0.08,
          canopyR: 3.1 + ((i * 31) % 6) * 0.28,
          seed: i * 1.7,
        });
      }
    }

    const totalOaks = world.trees.length + perimeterTrees.length;
    if (totalOaks > 0) {
      const barkMat = new THREE.MeshStandardMaterial({
        map: barkPbr.map,
        bumpMap: barkPbr.bumpMap,
        bumpScale: 0.28,
        color: isFrozen ? 0x9ab0c4 : 0xa68972,
        roughness: 0.94,
        metalness: 0.02,
      });
      const leafTex = createLeafClusterAlphaTexture(isFrozen);
      const foliageDeepMat = new THREE.MeshStandardMaterial({
        map: leafTex,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
        color: 0xffffff,
        roughness: isFrozen ? 0.62 : 0.82,
        metalness: isFrozen ? 0.08 : 0.02,
      });
      const foliageSunMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: isFrozen ? 0.58 : 0.8,
        metalness: isFrozen ? 0.1 : 0.03,
      });

      const trunkGeo = new THREE.CylinderGeometry(0.56, 0.98, 1, 9);
      const flareGeo = new THREE.ConeGeometry(1.38, 1.3, 8);
      const boughGeo = new THREE.CylinderGeometry(0.18, 0.34, 1, 6);
      const leafCardGeo = new THREE.PlaneGeometry(2.1, 2.1);
      const lobeTopGeo = displaceOrganicFoliage(new THREE.IcosahedronGeometry(0.76, 2), 0.18, 4.1);

      const trunkInst = new THREE.InstancedMesh(trunkGeo, barkMat, totalOaks);
      const flareInst = new THREE.InstancedMesh(flareGeo, barkMat, totalOaks);
      const boughInst = new THREE.InstancedMesh(boughGeo, barkMat, totalOaks * 3);
      const canopyLeafCards = new THREE.InstancedMesh(leafCardGeo, foliageDeepMat, totalOaks * 8);
      const canopyTopInst = new THREE.InstancedMesh(lobeTopGeo, foliageSunMat, totalOaks * 2);

      [trunkInst, flareInst, boughInst, canopyLeafCards, canopyTopInst].forEach((m) => {
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
      });

      let idx = 0;
      const placeOak = (wx: number, wz: number, tr: number, cr: number, seed: number) => {
        // 3 distinct silhouettes: 0 = Ancient Oak, 1 = Gnarled Deadwood Snag, 2 = Weeping Elder Canopy
        const gy = getTerrainHeightSim(wxToSimX(wx), wzToSimY(wz), world.mapId);
        const species = Math.abs(Math.floor(seed * 7.3)) % 5;
        const isDeadwood = species === 1;
        const isWeeping = species === 2;
        const h = (isDeadwood ? 4.2 : isWeeping ? 3.2 : 3.5) + (seed % 1.45);
        _dummy.position.set(wx, gy + h * 0.5, wz);
        _dummy.rotation.set(isDeadwood ? 0.09 : 0, seed, isDeadwood ? -0.06 : 0);
        _dummy.scale.set(tr * (isWeeping ? 1.16 : 1), h, tr * (isWeeping ? 1.16 : 1));
        _dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, _dummy.matrix);

        _dummy.position.set(wx, gy + 0.62, wz);
        _dummy.rotation.set(0, seed * 0.7, 0);
        _dummy.scale.set(tr * (isWeeping ? 1.38 : 1.15), 1.0, tr * (isWeeping ? 1.38 : 1.15));
        _dummy.updateMatrix();
        flareInst.setMatrixAt(idx, _dummy.matrix);

        const tint = 0.82 + Math.abs(Math.sin(seed * 7.1)) * 0.36;
        for (let b = 0; b < 3; b++) {
          const ba = seed * 1.3 + (b / 3) * Math.PI * 2;
          const bLen = cr * (isDeadwood ? 0.96 : 0.72);
          _dummy.position.set(
            wx + Math.cos(ba) * bLen * 0.45,
            gy + h * (isDeadwood ? 0.72 : 0.78) + b * 0.16,
            wz + Math.sin(ba) * bLen * 0.45
          );
          _dummy.rotation.set(Math.sin(ba) * (isDeadwood ? 0.62 : 0.82), 0, -Math.cos(ba) * (isDeadwood ? 0.62 : 0.82));
          _dummy.scale.set(tr * (isDeadwood ? 0.64 : 0.82), bLen, tr * (isDeadwood ? 0.64 : 0.82));
          _dummy.updateMatrix();
          boughInst.setMatrixAt(idx * 3 + b, _dummy.matrix);
        }

        for (let c = 0; c < 8; c++) {
          if (isDeadwood) {
            _dummy.position.set(wx, -50, wz);
            _dummy.scale.setScalar(0.001);
            _dummy.updateMatrix();
            canopyLeafCards.setMatrixAt(idx * 8 + c, _dummy.matrix);
            continue;
          }
          const ca = seed * 1.9 + (c / 8) * Math.PI * 2;
          const cDist = cr * (isWeeping ? (c < 4 ? 0.72 : 0.38) : c < 4 ? 0.58 : 0.3);
          const cy = gy + h + cr * (isWeeping ? (c < 4 ? 0.08 : 0.54) : c < 4 ? 0.24 : 0.7) + (c % 2) * 0.22;
          const cScale = cr * (isWeeping ? (c < 4 ? 1.18 : 0.92) : c < 4 ? 0.96 : 0.84);
          _dummy.position.set(wx + Math.cos(ca) * cDist, cy, wz + Math.sin(ca) * cDist);
          _dummy.rotation.set(
            (isWeeping ? -1.18 : c % 2 === 0 ? -0.98 : -0.42) + Math.sin(seed + c) * 0.22,
            ca + c * 0.52,
            Math.cos(seed + c) * 0.24
          );
          _dummy.scale.setScalar(cScale);
          _dummy.updateMatrix();
          canopyLeafCards.setMatrixAt(idx * 8 + c, _dummy.matrix);
          if (isFrozen) {
            _color.setRGB(0.75 * tint, 0.86 * tint, 0.98 * tint);
          } else if (isWeeping) {
            _color.setRGB(0.46 * tint, (0.72 + (c >= 4 ? 0.1 : 0)) * tint, 0.54 * tint);
          } else {
            _color.setRGB(0.58 * tint, (0.8 + (c >= 4 ? 0.14 : 0)) * tint, 0.58 * tint);
          }
          canopyLeafCards.setColorAt(idx * 8 + c, _color);
        }

        for (let t = 0; t < 2; t++) {
          if (isDeadwood) {
            _dummy.position.set(wx, -50, wz);
            _dummy.scale.setScalar(0.001);
            _dummy.updateMatrix();
            canopyTopInst.setMatrixAt(idx * 2 + t, _dummy.matrix);
            continue;
          }
          const ta = seed * 2.1 + t * Math.PI + 0.5;
          const dist = t === 0 ? 0.15 : cr * 0.3;
          const sc = cr * (isWeeping ? (t === 0 ? 0.88 : 0.66) : t === 0 ? 0.72 : 0.54);
          _dummy.position.set(
            wx + Math.cos(ta) * dist,
            gy + h + cr * (isWeeping ? (t === 0 ? 0.52 : 0.34) : t === 0 ? 0.68 : 0.52),
            wz + Math.sin(ta) * dist
          );
          _dummy.rotation.set(t * 0.4, ta, 0);
          _dummy.scale.set(sc * 1.05, sc * 0.65, sc);
          _dummy.updateMatrix();
          canopyTopInst.setMatrixAt(idx * 2 + t, _dummy.matrix);
          if (isFrozen) {
            _color.setRGB(0.54 * tint, 0.68 * tint, 0.84 * tint);
          } else if (isWeeping) {
            _color.setRGB(0.16 * tint, (0.38 + t * 0.04) * tint, 0.2 * tint);
          } else {
            _color.setRGB(0.2 * tint, (0.42 + t * 0.05) * tint, 0.18 * tint);
          }
          canopyTopInst.setColorAt(idx * 2 + t, _color);
        }
        idx += 1;
      };

      for (const t of world.trees) {
        placeOak(simToWX(t.x), simToWZ(t.y), t.trunkRadius * WORLD_SCALE, t.canopyRadius * WORLD_SCALE * 0.88, t.swayOffset);
      }
      for (const pt of perimeterTrees) {
        placeOak(pt.wx, pt.wz, pt.trunkR, pt.canopyR, pt.seed);
      }
      [trunkInst, flareInst, boughInst, canopyLeafCards, canopyTopInst].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        this.worldGroup.add(m);
      });
    }

    // 6. Instanced 3D Grass / Ice Shards
    const grassCount = 920;
    const bladeGeo = isFrozen ? new THREE.ConeGeometry(0.14, 0.68, 5) : new THREE.PlaneGeometry(0.18, 0.58);
    bladeGeo.translate(0, 0.29, 0);
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: isFrozen ? 0.2 : 0.86,
      metalness: isFrozen ? 0.45 : 0.0,
      side: THREE.DoubleSide,
    });
    const grassInst = new THREE.InstancedMesh(bladeGeo, bladeMat, grassCount * 2);
    grassInst.receiveShadow = true;
    grassInst.frustumCulled = false;
    const gRand = seededRand(world.seed + 77);
    let gPlaced = 0;
    for (let i = 0; i < grassCount; i++) {
      const gx = (gRand() - 0.5) * 195;
      const gz = (gRand() - 0.5) * 195;
      if (gx * gx + gz * gz < 19.5 * 19.5) continue;
      const sc = 0.72 + gRand() * 0.68;
      const baseRot = gRand() * Math.PI * 2;
      const tint = 0.76 + gRand() * 0.42;
      if (isFrozen) {
        _color.setRGB(0.45 * tint, 0.68 * tint, 0.88 * tint);
      } else {
        _color.setRGB(0.17 * tint, 0.36 * tint, 0.16 * tint);
      }
      const ggy = getTerrainHeightSim(wxToSimX(gx), wzToSimY(gz), world.mapId);
      for (let k = 0; k < 2; k++) {
        _dummy.position.set(gx, ggy, gz);
        _dummy.rotation.set(0.16, baseRot + k * (Math.PI * 0.5), (k === 0 ? 1 : -1) * 0.12);
        _dummy.scale.set(sc * 1.1, sc, sc);
        _dummy.updateMatrix();
        grassInst.setMatrixAt(gPlaced, _dummy.matrix);
        grassInst.setColorAt(gPlaced, _color);
        gPlaced += 1;
      }
    }
    grassInst.count = gPlaced;
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    this.worldGroup.add(grassInst);

    // 7. Tactical Vegetation
    this.buildTacticalVegetation(world, barkPbr, isFrozen);

    // 8. Shrines (grounded on terrain heightfield!)
    for (const s of world.shrines) {
      const rig = createShrineModel(isFrozen);
      rig.group.position.set(simToWX(s.x), getTerrainHeightSim(s.x, s.y, world.mapId), simToWZ(s.y));
      this.worldGroup.add(rig.group);
      this.shrineRigs.push(rig);
    }
  }

  private buildTacticalVegetation(world: WorldLayout, barkPbr: PbrTextureSet, isFrozen: boolean): void {
    const pines = world.vegetation.filter((v) => v.kind === 'pine');
    const logs = world.vegetation.filter((v) => v.kind === 'fallen_log');
    const roots = world.vegetation.filter((v) => v.kind === 'root');
    const rocks = world.vegetation.filter((v) => v.kind === 'rock_cluster');
    const brambles = world.vegetation.filter((v) => v.kind === 'bramble');
    const ferns = world.vegetation.filter((v) => v.kind === 'fern');

    const barkMat = new THREE.MeshStandardMaterial({
      map: barkPbr.map,
      bumpMap: barkPbr.bumpMap,
      bumpScale: 0.25,
      color: isFrozen ? 0x8fa7bf : 0xa4856e,
      roughness: 0.94,
    });

    if (pines.length > 0) {
      const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.56, 2.5, 8), barkMat, pines.length);
      const colors = isFrozen
        ? [0x1c3144, 0x2a455e, 0x3b607c, 0x6b93b0, 0xbcdcf2]
        : [0x123020, 0x163b27, 0x1a4730, 0x20573a, 0x286946];
      const specs = [
        { r: 1.95, h: 1.9, y: 2.05 },
        { r: 1.64, h: 1.8, y: 3.1 },
        { r: 1.32, h: 1.68, y: 4.1 },
        { r: 0.98, h: 1.56, y: 5.02 },
        { r: 0.64, h: 1.48, y: 5.88 },
      ];
      const tiers = specs.map(
        (t, idx) =>
          new THREE.InstancedMesh(
            createScallopedPineTierGeo(t.r, t.h, idx * 2.1 + 0.4),
            new THREE.MeshStandardMaterial({ color: colors[idx], roughness: isFrozen ? 0.64 : 0.86, metalness: 0.04 }),
            pines.length
          )
      );
      [trunkInst, ...tiers].forEach((m) => {
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
      });
      pines.forEach((p, i) => {
        const wx = simToWX(p.x);
        const wz = simToWZ(p.y);
        const gy = getTerrainHeightSim(p.x, p.y, world.mapId);
        const s = p.scale;
        _dummy.position.set(wx, gy + 1.25 * s, wz);
        _dummy.rotation.set(0, p.angle, 0);
        _dummy.scale.setScalar(s);
        _dummy.updateMatrix();
        trunkInst.setMatrixAt(i, _dummy.matrix);
        tiers.forEach((tierMesh, ti) => {
          _dummy.position.set(wx, gy + specs[ti].y * s, wz);
          _dummy.rotation.set(0, p.angle + ti * 0.68, 0);
          _dummy.scale.setScalar(s);
          _dummy.updateMatrix();
          tierMesh.setMatrixAt(i, _dummy.matrix);
        });
      });
      [trunkInst, ...tiers].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        this.worldGroup.add(m);
      });
    }

    if (logs.length > 0) {
      const logInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.54, 0.68, 1, 10), barkMat, logs.length);
      const capInst = new THREE.InstancedMesh(
        displaceOrganicFoliage(new THREE.IcosahedronGeometry(0.5, 1), 0.14, 2.2),
        new THREE.MeshStandardMaterial({ color: isFrozen ? 0xcfe8fa : 0x335e36, roughness: isFrozen ? 0.56 : 0.92 }),
        logs.length * 2
      );
      const mushroomCapInst = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.18, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.58),
        new THREE.MeshStandardMaterial({
          color: isFrozen ? 0x7dd3fc : 0xd97706,
          emissive: isFrozen ? 0x0284c7 : 0x78350f,
          emissiveIntensity: 0.45,
          roughness: 0.42,
        }),
        logs.length * 3
      );
      logInst.castShadow = true;
      logInst.receiveShadow = true;
      capInst.receiveShadow = true;
      logInst.frustumCulled = false;
      capInst.frustumCulled = false;
      mushroomCapInst.frustumCulled = false;
      logs.forEach((l, i) => {
        const wx = simToWX(l.x);
        const wz = simToWZ(l.y);
        const gy = getTerrainHeightSim(l.x, l.y, world.mapId);
        const len = (l.length || 120) * WORLD_SCALE;
        const rad = l.radius * WORLD_SCALE;
        _dummy.position.set(wx, gy + rad * 0.62, wz);
        _dummy.rotation.set(0, -l.angle, Math.PI / 2);
        _dummy.scale.set(rad, len, rad);
        _dummy.updateMatrix();
        logInst.setMatrixAt(i, _dummy.matrix);
        for (let k = 0; k < 2; k++) {
          const offset = (k === 0 ? -0.22 : 0.24) * len;
          _dummy.position.set(wx + Math.cos(l.angle) * offset, gy + rad * 1.06, wz + Math.sin(l.angle) * offset);
          _dummy.rotation.set(0, -l.angle, 0);
          _dummy.scale.set(rad * 1.15, rad * 0.55, rad * 0.9);
          _dummy.updateMatrix();
          capInst.setMatrixAt(i * 2 + k, _dummy.matrix);
        }
        for (let m = 0; m < 3; m++) {
          const offset = (-0.28 + m * 0.26) * len;
          _dummy.position.set(
            wx + Math.cos(l.angle) * offset + Math.sin(l.angle) * (m === 1 ? -0.18 : 0.16),
            gy + rad * 1.24 + (m === 1 ? 0.08 : 0),
            wz + Math.sin(l.angle) * offset
          );
          _dummy.rotation.set(0, m, 0);
          _dummy.scale.setScalar(0.85 + (m % 2) * 0.35);
          _dummy.updateMatrix();
          mushroomCapInst.setMatrixAt(i * 3 + m, _dummy.matrix);
        }
      });
      logInst.instanceMatrix.needsUpdate = true;
      capInst.instanceMatrix.needsUpdate = true;
      mushroomCapInst.instanceMatrix.needsUpdate = true;
      this.worldGroup.add(logInst, capInst, mushroomCapInst);
    }

    if (roots.length > 0) {
      const rootGeo = new THREE.TorusGeometry(0.95, 0.28, 7, 14, Math.PI);
      const rootMat = new THREE.MeshStandardMaterial({ color: isFrozen ? 0x4b6378 : 0x3b281a, roughness: 0.88 });
      const rootInst = new THREE.InstancedMesh(rootGeo, rootMat, roots.length * 2);
      rootInst.castShadow = true;
      rootInst.receiveShadow = true;
      rootInst.frustumCulled = false;
      roots.forEach((r, i) => {
        const wx = simToWX(r.x);
        const wz = simToWZ(r.y);
        const gy = getTerrainHeightSim(r.x, r.y, world.mapId);
        const s = r.scale * 1.15;
        for (let k = 0; k < 2; k++) {
          _dummy.position.set(wx, gy + 0.05, wz);
          _dummy.rotation.set(0, r.angle + k * 1.25, 0);
          _dummy.scale.set(s, s * (k === 0 ? 1.05 : 0.75), s);
          _dummy.updateMatrix();
          rootInst.setMatrixAt(i * 2 + k, _dummy.matrix);
        }
      });
      rootInst.instanceMatrix.needsUpdate = true;
      this.worldGroup.add(rootInst);
    }

    if (rocks.length > 0) {
      const rockTex = getPaintedPbr(isFrozen ? 'golem_granite' : 'golem_moss');
      const boulderInst = new THREE.InstancedMesh(
        new THREE.DodecahedronGeometry(1, 1),
        new THREE.MeshStandardMaterial({
          map: rockTex?.map ?? null,
          normalMap: rockTex?.normalMap ?? null,
          normalScale: new THREE.Vector2(1.4, 1.4),
          roughnessMap: rockTex?.roughnessMap ?? null,
          color: isFrozen ? 0x8bb6db : 0xc0c8bd,
          roughness: isFrozen ? 0.38 : 0.9,
          metalness: isFrozen ? 0.32 : 0.06,
        }),
        rocks.length * 2
      );
      const glowInst = new THREE.InstancedMesh(
        isFrozen ? new THREE.OctahedronGeometry(0.28, 0) : new THREE.ConeGeometry(0.2, 0.24, 7),
        new THREE.MeshStandardMaterial({
          color: isFrozen ? 0x7dd3fc : 0x6ee7b7,
          emissive: isFrozen ? 0x0284c7 : 0x059669,
          emissiveIntensity: isFrozen ? 1.2 : 0.75,
          roughness: 0.25,
        }),
        rocks.length
      );
      boulderInst.castShadow = true;
      boulderInst.receiveShadow = true;
      boulderInst.frustumCulled = false;
      glowInst.frustumCulled = false;
      rocks.forEach((rk, i) => {
        const wx = simToWX(rk.x);
        const wz = simToWZ(rk.y);
        const gy = getTerrainHeightSim(rk.x, rk.y, world.mapId);
        const rad = rk.radius * WORLD_SCALE;
        _dummy.position.set(wx, gy + rad * 0.55, wz);
        _dummy.rotation.set(0.2, rk.angle, 0.15);
        _dummy.scale.set(rad * 1.05, rad * 0.78, rad * 0.92);
        _dummy.updateMatrix();
        boulderInst.setMatrixAt(i * 2, _dummy.matrix);

        _dummy.position.set(wx + Math.cos(rk.angle) * rad * 0.65, gy + rad * 0.36, wz + Math.sin(rk.angle) * rad * 0.65);
        _dummy.rotation.set(-0.2, rk.angle + 1.1, 0.3);
        _dummy.scale.set(rad * 0.64, rad * 0.52, rad * 0.6);
        _dummy.updateMatrix();
        boulderInst.setMatrixAt(i * 2 + 1, _dummy.matrix);

        _dummy.position.set(wx - Math.cos(rk.angle) * rad * 0.7, gy + (isFrozen ? 0.55 : 0.22), wz - Math.sin(rk.angle) * rad * 0.7);
        _dummy.rotation.set(0.2, rk.angle, 0);
        _dummy.scale.set(isFrozen ? 1.1 : 0.95, isFrozen ? 2.1 : 0.95, isFrozen ? 1.1 : 0.95);
        _dummy.updateMatrix();
        glowInst.setMatrixAt(i, _dummy.matrix);
      });
      boulderInst.instanceMatrix.needsUpdate = true;
      glowInst.instanceMatrix.needsUpdate = true;
      this.worldGroup.add(boulderInst, glowInst);
    }

    if (brambles.length > 0) {
      const bushInst = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(1, 0),
        new THREE.MeshStandardMaterial({
          color: isFrozen ? 0x2c4b66 : 0x243b24,
          roughness: isFrozen ? 0.52 : 0.92,
        }),
        brambles.length * 3
      );
      const berryInst = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.14, 6, 5),
        new THREE.MeshStandardMaterial({
          color: isFrozen ? 0x38bdf8 : 0xdc2626,
          emissive: isFrozen ? 0x0284c7 : 0x7f1d1d,
          emissiveIntensity: 0.65,
          roughness: 0.3,
        }),
        brambles.length * 3
      );
      const zoneRingInst = new THREE.InstancedMesh(
        new THREE.RingGeometry(0.88, 1.0, 20),
        new THREE.MeshBasicMaterial({
          color: isFrozen ? 0x38bdf8 : 0x65a30d,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
        brambles.length
      );
      bushInst.castShadow = true;
      bushInst.receiveShadow = true;
      bushInst.frustumCulled = false;
      berryInst.frustumCulled = false;
      zoneRingInst.frustumCulled = false;
      brambles.forEach((b, i) => {
        const wx = simToWX(b.x);
        const wz = simToWZ(b.y);
        const gy = getTerrainHeightSim(b.x, b.y, world.mapId);
        const rad = b.radius * WORLD_SCALE;
        for (let k = 0; k < 3; k++) {
          const a = b.angle + (k / 3) * Math.PI * 2;
          const off = k === 0 ? 0 : rad * 0.42;
          const bx = wx + Math.cos(a) * off;
          const bz = wz + Math.sin(a) * off;
          const sc = rad * (k === 0 ? 0.56 : 0.44);
          _dummy.position.set(bx, gy + sc * 0.58, bz);
          _dummy.rotation.set(k * 0.4, a, k * 0.3);
          _dummy.scale.set(sc * 1.15, sc * 0.72, sc * 1.1);
          _dummy.updateMatrix();
          bushInst.setMatrixAt(i * 3 + k, _dummy.matrix);

          _dummy.position.set(bx + Math.cos(a + 1) * sc * 0.5, gy + sc * 0.95, bz + Math.sin(a + 1) * sc * 0.5);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.setScalar(1);
          _dummy.updateMatrix();
          berryInst.setMatrixAt(i * 3 + k, _dummy.matrix);
        }
        _dummy.position.set(wx, gy + 0.04, wz);
        _dummy.rotation.set(-Math.PI / 2, 0, 0);
        _dummy.scale.setScalar(rad);
        _dummy.updateMatrix();
        zoneRingInst.setMatrixAt(i, _dummy.matrix);
      });
      bushInst.instanceMatrix.needsUpdate = true;
      berryInst.instanceMatrix.needsUpdate = true;
      zoneRingInst.instanceMatrix.needsUpdate = true;
      this.worldGroup.add(bushInst, berryInst, zoneRingInst);
    }

    if (ferns.length > 0) {
      const fernTex = createFernFrondAlphaTexture(isFrozen);
      const frondGeo = new THREE.PlaneGeometry(0.92, 1.75);
      frondGeo.translate(0, 0.82, 0);
      const frondMat = new THREE.MeshStandardMaterial({
        map: fernTex,
        alphaTest: 0.35,
        roughness: isFrozen ? 0.48 : 0.78,
        side: THREE.DoubleSide,
      });
      const fernInst = new THREE.InstancedMesh(frondGeo, frondMat, ferns.length * 8);
      fernInst.castShadow = true;
      fernInst.receiveShadow = true;
      fernInst.frustumCulled = false;
      ferns.forEach((f, i) => {
        const wx = simToWX(f.x);
        const wz = simToWZ(f.y);
        const gy = getTerrainHeightSim(f.x, f.y, world.mapId);
        const rad = f.radius * WORLD_SCALE;
        for (let k = 0; k < 8; k++) {
          const a = f.angle + (k / 8) * Math.PI * 2;
          _dummy.position.set(wx + Math.cos(a) * rad * 0.16, gy + 0.04, wz + Math.sin(a) * rad * 0.16);
          _dummy.rotation.set(0.62 + (k % 2) * 0.22, a, 0.08);
          _dummy.scale.set(rad * 0.65, rad * (0.62 + (k % 2) * 0.14), rad * 0.65);
          _dummy.updateMatrix();
          fernInst.setMatrixAt(i * 8 + k, _dummy.matrix);
        }
      });
      fernInst.instanceMatrix.needsUpdate = true;
      this.worldGroup.add(fernInst);
    }
  }

  private ensureLocalHero(cls: CharacterClass): HeroRig {
    if (!this.localHero || this.localHeroClass !== cls) {
      if (this.localHero) {
        this.scene.remove(this.localHero.group);
      }
      this.localHero = createHeroModel(cls);
      this.localHeroClass = cls;
      this.scene.add(this.localHero.group);
    }
    return this.localHero;
  }

  private animateHeroRig(
    rig: HeroRig,
    x: number,
    y: number,
    aimAngle: number,
    vx: number,
    vy: number,
    walkPhase: number,
    isMoving: boolean,
    cls: CharacterClass,
    equippedRelic: PlayerState['equippedRelic'],
    downed: boolean,
    bowDraw: number,
    bowReleaseVib: number,
    recoilLeft: number,
    recoilRight: number,
    hitFlash: number,
    hasShield: boolean,
    qActive: boolean,
    eActive: boolean,
    rActive: boolean,
    inSlowVeg: boolean,
    rollProgress: number,
    rollAngle: number,
    staffCastAnim: number,
    buffDmgActive: boolean,
    buffSpdActive: boolean,
    time: number,
    dropProgress = 0,
    groundY = 0
  ): void {
    rig.group.position.set(simToWX(x), groundY, simToWZ(y));
    rig.bodyGroup.rotation.order = 'YXZ';
    let isDroppingAir = false;
    let isLandingSquash = false;
    let dropLandT = 0;
    if (dropProgress > 0 && dropProgress < 1) {
      if (dropProgress < 0.78) {
        isDroppingAir = true;
        const fallT = dropProgress / 0.78;
        const eased = fallT * fallT; // Gravity acceleration!
        rig.bodyGroup.position.y = (1 - eased) * 19.5;
        rig.bodyGroup.rotation.y = -aimAngle;
        rig.bodyGroup.rotation.z = -0.18 + eased * 0.1;
        rig.bodyGroup.scale.set(0.92, 1.14 - eased * 0.08, 0.92);
      } else {
        isLandingSquash = true;
        dropLandT = (dropProgress - 0.78) / 0.22;
        const inv = 1 - dropLandT;
        rig.bodyGroup.position.y = -inv * 0.24;
        rig.bodyGroup.rotation.y = -aimAngle;
        rig.bodyGroup.rotation.z = -inv * 0.28;
        rig.bodyGroup.scale.set(1 + inv * 0.16, 1 - inv * 0.24, 1 + inv * 0.16);
      }
    } else if (rollProgress > 0 && rollProgress < 1) {
      // 3-Phase PoE 2 Heavy Dodge Roll:
      // 0.00-0.14: crouch anticipation | 0.14-0.72: tucked athletic roll | 0.72-1.00: slide recovery
      rig.bodyGroup.rotation.y = -rollAngle;
      if (rollProgress < 0.14) {
        const t = rollProgress / 0.14;
        rig.bodyGroup.rotation.z = -t * 0.42;
        rig.bodyGroup.position.y = -t * 0.18;
        rig.bodyGroup.scale.set(1 + t * 0.1, 1 - t * 0.18, 1 + t * 0.06);
      } else if (rollProgress < 0.72) {
        const t = (rollProgress - 0.14) / 0.58;
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        rig.bodyGroup.rotation.z = -0.42 - ease * (Math.PI * 2 - 0.65);
        rig.bodyGroup.position.y = Math.sin(t * Math.PI) * 0.68 + 0.34;
        rig.bodyGroup.scale.set(1.06, 0.86 + Math.sin(t * Math.PI) * 0.1, 0.96);
      } else {
        const t = (rollProgress - 0.72) / 0.28;
        const inv = 1 - t;
        rig.bodyGroup.rotation.z = -inv * 0.25;
        rig.bodyGroup.position.y = Math.sin(inv * Math.PI * 0.5) * 0.12;
        rig.bodyGroup.scale.set(1 + inv * 0.08, 1 - inv * 0.12, 1);
      }
    } else {
      rig.bodyGroup.rotation.y = -aimAngle;
      rig.bodyGroup.rotation.z = 0;
      rig.bodyGroup.scale.setScalar(1);
    }

    // Apply & animate visible Wings + Runic Halo Relic!
    applyHeroRelic(rig, equippedRelic);
    if (equippedRelic === 'glade_wings') {
      const flap = Math.sin(time * (isMoving ? 5.2 : 2.3)) * (isMoving ? 0.18 : 0.08);
      rig.relicRig.gladeWingL.rotation.y = -0.18 - flap;
      rig.relicRig.gladeWingR.rotation.y = 0.18 + flap;
      rig.relicRig.gladeHalo.rotation.z = time * 0.9;
    } else if (equippedRelic === 'frost_wings') {
      const flap = Math.sin(time * (isMoving ? 5.8 : 2.6)) * (isMoving ? 0.2 : 0.09);
      rig.relicRig.frostWingL.rotation.y = -0.15 - flap;
      rig.relicRig.frostWingR.rotation.y = 0.15 + flap;
      rig.relicRig.frostHalo.rotation.z = -time * 1.15;
    }

    if (downed) {
      // Kneeling downed posture awaiting co-op revive!
      rig.bodyGroup.position.y = -0.45 + Math.sin(time * 4) * 0.03;
      rig.upperBody.rotation.z = -0.45;
      rig.leftLeg.rotation.z = -0.5;
      rig.rightLeg.rotation.z = 0.4;
      rig.shieldDome.visible = false;
      rig.skillQRing.visible = false;
      rig.skillERing.visible = false;
      rig.skillRRing.visible = false;
      rig.slowRing.visible = false;
      rig.buffDmgRing.visible = false;
      rig.buffSpdRing.visible = false;
      return;
    }

    const stride = isMoving ? Math.sin(walkPhase) : 0;
    const oppStride = isMoving ? Math.sin(walkPhase + Math.PI) : 0;
    const leftLift = isMoving ? Math.max(0, Math.cos(walkPhase)) : 0;
    const rightLift = isMoving ? Math.max(0, Math.cos(walkPhase + Math.PI)) : 0;

    if (isDroppingAir) {
      // Aerodynamic abyssal plunge pose
      rig.leftLeg.rotation.z = -0.42;
      rig.rightLeg.rotation.z = 0.22;
      rig.leftKnee.rotation.z = -0.68;
      rig.rightKnee.rotation.z = -0.35;
      rig.leftFoot.rotation.z = 0.35;
      rig.rightFoot.rotation.z = 0.25;
      rig.bodyGroup.rotation.x = 0;
    } else if (isLandingSquash) {
      const inv = 1 - dropLandT;
      rig.leftLeg.rotation.z = -inv * 0.52;
      rig.rightLeg.rotation.z = inv * 0.38;
      rig.leftKnee.rotation.z = -0.15 - inv * 0.72;
      rig.rightKnee.rotation.z = -0.15 - inv * 0.56;
      rig.leftFoot.rotation.z = 0;
      rig.rightFoot.rotation.z = 0;
      rig.bodyGroup.rotation.x = 0;
    } else {
      rig.leftLeg.rotation.z = stride * 0.62;
      rig.rightLeg.rotation.z = oppStride * 0.62;
      rig.leftKnee.rotation.z = isMoving ? -(0.12 + leftLift * 0.85) : -0.04;
      rig.rightKnee.rotation.z = isMoving ? -(0.12 + rightLift * 0.85) : -0.04;
      rig.leftFoot.rotation.z = isMoving ? -stride * 0.28 + leftLift * 0.22 : 0;
      rig.rightFoot.rotation.z = isMoving ? -oppStride * 0.28 + rightLift * 0.22 : 0;

      rig.bodyGroup.position.y = isMoving
        ? Math.abs(Math.cos(walkPhase)) * 0.095
        : Math.sin(time * 2.2) * 0.022;
      rig.bodyGroup.rotation.x = isMoving ? Math.sin(walkPhase) * 0.045 : 0;
    }

    const speedMag = Math.hypot(vx, vy);
    const speedNorm = isMoving ? Math.min(1.25, Math.max(0.55, speedMag / 245)) : 0;
    let fwdLean = 0;
    let sideLean = 0;
    if (isMoving) {
      const speed = speedMag || 1;
      const mvX = vx / speed;
      const mvY = vy / speed;
      const aimX = Math.cos(aimAngle);
      const aimY = Math.sin(aimAngle);
      fwdLean = (mvX * aimX + mvY * aimY) * 0.16 * speedNorm;
      sideLean = (-mvX * aimY + mvY * aimX) * 0.14 * speedNorm;
    }

    // Organic chest breathing + natural hip/shoulder counter-rotation gait
    const breathPhase = Math.sin(time * (isMoving ? 4.4 : 2.5));
    const breath = breathPhase * (isMoving ? 0.024 : 0.028);
    const hipTwist = isMoving ? Math.sin(walkPhase) * 0.11 * speedNorm : 0;
    const pelvisSway = isMoving ? Math.cos(walkPhase) * 0.042 * speedNorm : 0;
    rig.upperBody.scale.set(1 + breath * 0.36, 1 + breath, 1 + breath * 0.36);
    rig.upperBody.position.z = pelvisSway;
    rig.upperBody.position.y = 1.02 + breath * 0.18;

    // Velocity-scaled dynamic hair/scarf/cloak physics
    const windWave = Math.sin(time * (isMoving ? 10.5 : 3.2) + walkPhase);
    rig.ponytail.rotation.z =
      (isMoving ? -0.26 * speedNorm : -0.04) + windWave * (isMoving ? 0.2 * speedNorm : 0.055);
    rig.ponytail.rotation.y =
      Math.cos(time * (isMoving ? 8.2 : 2.8) + walkPhase * 0.5) * (isMoving ? 0.25 * speedNorm : 0.07);
    if (cls === 'archer' || cls === 'assassin') {
      rig.cloakOrScarf.rotation.z =
        -0.2 - (isMoving ? 0.24 * speedNorm : 0.04) - windWave * (isMoving ? 0.14 : 0.06);
      rig.cloakOrScarf.rotation.y = Math.cos(time * 6.5 + walkPhase) * (isMoving ? 0.16 : 0.04);
    } else {
      rig.cloakOrScarf.rotation.z =
        0.22 + (isMoving ? 0.3 * speedNorm : 0.03) + windWave * (isMoving ? 0.18 : 0.07);
      rig.cloakOrScarf.rotation.y = Math.cos(time * 6.2 + walkPhase * 0.6) * (isMoving ? 0.22 : 0.06);
    }

    if (cls === 'archer') {
      const pull = Math.max(0, Math.min(1, bowDraw));
      const vib = bowReleaseVib > 0 ? Math.sin(time * 85) * 0.065 * bowReleaseVib : 0;
      const drawBreath = pull > 0.7 ? Math.sin(time * 6.2) * 0.014 : 0;
      const stanceTwist = 0.22 + pull * 0.26 - recoilLeft * 0.12 - hipTwist * 0.65;
      rig.upperBody.rotation.y = stanceTwist;
      rig.upperBody.rotation.z = -fwdLean * 0.65 - pull * 0.055 + drawBreath;
      rig.upperBody.rotation.x = sideLean * 0.85;
      // Smooth head stabilization keeping gaze locked on target
      rig.headGroup.rotation.y = -stanceTwist * 0.92;
      rig.headGroup.rotation.z = fwdLean * 0.42 - drawBreath * 0.5;
      rig.headGroup.rotation.x = -sideLean * 0.6;
      rig.leftArm.rotation.y = -stanceTwist * 0.88;
      rig.leftArm.rotation.z = -0.02 + recoilLeft * 0.16 + drawBreath;
      rig.leftElbow.rotation.z = 0.06 + recoilLeft * 0.1;
      rig.rightArm.position.set(0.06 - pull * 0.23, 0.4 + drawBreath * 0.25, 0.16);
      rig.rightArm.rotation.y = -0.35 - pull * 0.68;
      rig.rightElbow.rotation.y = 0.65 + pull * 0.88;
      rig.rightElbow.rotation.z = -0.06 * pull;

      const flexAngle = pull * 0.22 - vib * 0.9;
      if (rig.bowUpperLimb) rig.bowUpperLimb.rotation.z = flexAngle;
      if (rig.bowLowerLimb) rig.bowLowerLimb.rotation.z = -flexAngle;
      const tipX = -0.24 - Math.sin(flexAngle) * 0.56;
      const tipY = 0.14 + Math.cos(flexAngle) * 0.58;
      const nockX = -0.24 - pull * 0.36 + vib;
      if (rig.bowStringGeo) {
        const pos = rig.bowStringGeo.getAttribute('position') as THREE.BufferAttribute;
        pos.setXYZ(0, tipX, tipY, 0);
        pos.setXYZ(1, nockX, 0, vib * 0.45);
        pos.setXYZ(2, tipX, -tipY, 0);
        pos.needsUpdate = true;
      }
      if (rig.nockedArrow) {
        rig.nockedArrow.visible = pull > 0.1;
        rig.nockedArrow.position.set(nockX, 0, 0);
      }
      if (rig.arrowChargeMat) {
        if (rActive) {
          rig.arrowChargeMat.color.setHex(0xbae6fd);
          rig.arrowChargeMat.emissive.setHex(0x38bdf8);
          rig.arrowChargeMat.emissiveIntensity = 1.9;
        } else {
          rig.arrowChargeMat.color.setHex(0xa7f3d0);
          rig.arrowChargeMat.emissive.setHex(0x10b981);
          rig.arrowChargeMat.emissiveIntensity = 0.6 + pull * 1.9;
        }
      }
    } else if (cls === 'assassin') {
      // Enhanced fluid, predatory Assassin combat animation (low sprint crouch, dual figure-8 dagger slashes, cross-parry idle!)
      const activeSlash = Math.max(recoilLeft, recoilRight);
      const runCycle = isMoving ? Math.sin(walkPhase) : 0;
      const runCycle2 = isMoving ? Math.cos(walkPhase) : 0;
      const throwTwist = (recoilRight - recoilLeft) * 0.62 + (isMoving ? Math.sin(walkPhase) * 0.16 : Math.sin(time * 2.1) * 0.05);
      const crouchDrop = isMoving ? 0.13 + Math.abs(runCycle) * 0.045 : 0.04 + Math.sin(time * 2.6) * 0.02;

      rig.upperBody.position.y = 1.02 - crouchDrop;
      rig.upperBody.rotation.y = throwTwist;
      rig.upperBody.rotation.z = -fwdLean * 1.25 - (isMoving ? 0.22 : 0.08) - activeSlash * 0.14;
      rig.upperBody.rotation.x = sideLean * 1.3 + (recoilRight - recoilLeft) * 0.12;
      rig.headGroup.rotation.y = -throwTwist * 0.78;
      rig.headGroup.rotation.z = (isMoving ? 0.14 : 0.05);

      // Sweeping dual-dagger curved arcs & ready cross-blade stance
      const idleSwing = Math.sin(time * 3.1) * 0.09;
      rig.leftArm.position.set(0.08 + recoilLeft * 0.28 + (isMoving ? runCycle * 0.06 : 0), 0.39 - crouchDrop * 0.15, -0.27);
      rig.leftArm.rotation.y = recoilLeft * 1.05 - 0.34 + idleSwing;
      rig.leftArm.rotation.z = -recoilLeft * 0.48 - 0.12 + runCycle2 * 0.14;
      rig.leftArm.rotation.x = -0.22 + recoilLeft * 0.42;
      rig.leftElbow.rotation.y = -0.28 + recoilLeft * 0.78;
      rig.leftElbow.rotation.z = 0.18 + recoilLeft * 0.24;

      rig.rightArm.position.set(0.08 + recoilRight * 0.28 - (isMoving ? runCycle * 0.06 : 0), 0.39 - crouchDrop * 0.15, 0.27);
      rig.rightArm.rotation.y = -recoilRight * 1.05 + 0.34 - idleSwing;
      rig.rightArm.rotation.z = -recoilRight * 0.48 - 0.12 - runCycle2 * 0.14;
      rig.rightArm.rotation.x = 0.22 - recoilRight * 0.42;
      rig.rightElbow.rotation.y = 0.28 - recoilRight * 0.78;
      rig.rightElbow.rotation.z = 0.18 + recoilRight * 0.24;

      // Dynamic scarf/cloak & hair whip while dashing or sprinting
      rig.cloakOrScarf.rotation.z = -0.26 - (isMoving ? 0.32 + Math.sin(time * 14) * 0.12 : 0.04) - activeSlash * 0.18;
      rig.ponytail.rotation.z = -0.14 - (isMoving ? 0.35 + Math.cos(time * 15) * 0.1 : 0);

      if (rig.leftDaggerFlame) {
        const s = 0.92 + Math.sin(time * 24) * 0.18 + recoilLeft * 0.68;
        rig.leftDaggerFlame.scale.set(0.95 * s, 0.32 * s, 1);
      }
      if (rig.rightDaggerFlame) {
        const s = 0.92 + Math.cos(time * 24) * 0.18 + recoilRight * 0.68;
        rig.rightDaggerFlame.scale.set(0.95 * s, 0.32 * s, 1);
      }
    } else if (cls === 'priest') {
      const castLift = Math.max(0, Math.min(1, staffCastAnim));
      const hasERBuff = eActive || rActive || buffDmgActive || buffSpdActive;
      const sereneWave = Math.sin(time * 2.1 + walkPhase * 0.35);
      rig.upperBody.rotation.y = sereneWave * 0.055 - hipTwist * 0.52;
      rig.upperBody.rotation.z = -fwdLean * 0.58 + castLift * 0.16;
      rig.upperBody.rotation.x = sideLean * 0.72 + Math.cos(time * 1.9) * 0.02;
      rig.headGroup.rotation.y = -rig.upperBody.rotation.y * 0.85;
      rig.headGroup.rotation.z = fwdLean * 0.38 - castLift * 0.08;
      rig.leftArm.rotation.z = -0.14 + castLift * 0.58 + sereneWave * 0.04;
      rig.leftArm.rotation.y = 0.22 + (isMoving ? -Math.sin(walkPhase) * 0.1 : 0);
      rig.leftElbow.rotation.z = 0.12 + castLift * 0.22;
      rig.rightArm.rotation.z = 0.18 + castLift * 0.74 - sereneWave * 0.03;
      rig.rightElbow.rotation.z = 0.14 + castLift * 0.3;
      if (rig.priestHalo) {
        rig.priestHalo.rotation.z = hasERBuff ? time * 2.8 : time * 0.5;
        rig.priestHalo.position.y = 0.48 + Math.sin(time * (hasERBuff ? 5.2 : 2.2)) * (hasERBuff ? 0.065 : 0.025);
      }
      // Glow EXCLUSIVELY when E or R buffs are active (pure 0 when inactive!)
      if (rig.priestHaloMat) {
        rig.priestHaloMat.emissive.setHex(rActive || buffSpdActive ? 0x38bdf8 : 0xfbbf24);
        rig.priestHaloMat.emissiveIntensity = hasERBuff ? 2.25 + Math.sin(time * 7) * 0.35 : 0;
      }
      if (rig.circletGemMat) {
        rig.circletGemMat.emissive.setHex(rActive || buffSpdActive ? 0x7dd3fc : 0xf59e0b);
        rig.circletGemMat.emissiveIntensity = hasERBuff ? 2.4 : 0;
      }
      if (rig.staffCrystal && rig.staffCrystalMat) {
        rig.staffCrystal.rotation.y = hasERBuff ? time * 4.5 : time * 0.9;
        rig.staffCrystalMat.emissive.setHex(rActive || buffSpdActive ? 0x38bdf8 : 0xfbbf24);
        rig.staffCrystalMat.emissiveIntensity = hasERBuff ? 2.45 + Math.sin(time * 6.5) * 0.4 : 0;
      }
    } else {
      // Gunslinger: staggered gunfighter recoil, counter-rotating hip sway & crisp wrist recovery
      const recoilTwist = (recoilRight - recoilLeft) * 0.22 - hipTwist * 0.72;
      const idlePoise = isMoving ? 0 : Math.sin(time * 2.4) * 0.03;
      rig.upperBody.rotation.y = recoilTwist + idlePoise;
      rig.upperBody.rotation.z = -fwdLean * 0.92 + (recoilLeft + recoilRight) * 0.085 - 0.03;
      rig.upperBody.rotation.x = sideLean * 0.9 + (recoilRight - recoilLeft) * 0.06;
      rig.headGroup.rotation.y = -recoilTwist * 0.88;
      rig.headGroup.rotation.z = fwdLean * 0.55;
      rig.headGroup.rotation.x = -sideLean * 0.55;
      rig.leftArm.position.set(0.05 - recoilLeft * 0.21, 0.39 + Math.sin(walkPhase) * (isMoving ? 0.025 : 0), -0.27);
      rig.leftArm.rotation.z = recoilLeft * 0.38 - (isMoving ? Math.sin(walkPhase) * 0.06 : 0);
      rig.leftElbow.rotation.z = recoilLeft * 0.58;
      rig.rightArm.position.set(0.05 - recoilRight * 0.21, 0.39 - Math.sin(walkPhase) * (isMoving ? 0.025 : 0), 0.27);
      rig.rightArm.rotation.z = recoilRight * 0.38 + (isMoving ? Math.sin(walkPhase) * 0.06 : 0);
      rig.rightElbow.rotation.z = recoilRight * 0.58;
      if (rig.leftFlash) {
        rig.leftFlash.visible = recoilLeft > 0.52;
        if (rig.leftFlash.visible) {
          rig.leftFlash.rotation.x = time * 34;
          rig.leftFlash.scale.setScalar(0.84 + recoilLeft * 0.54);
        }
      }
      if (rig.rightFlash) {
        rig.rightFlash.visible = recoilRight > 0.52;
        if (rig.rightFlash.visible) {
          rig.rightFlash.rotation.x = -time * 34;
          rig.rightFlash.scale.setScalar(0.84 + recoilRight * 0.54);
        }
      }
    }

    // Exclusive E/R Buff glow applied to ANY hero (Priestess herself or ANY buffed ally!) ONLY while active
    const anyBuffGlow = buffDmgActive || buffSpdActive || (cls === 'priest' && (eActive || rActive));
    for (let i = 0; i < rig.flashMaterials.length; i++) {
      if (hitFlash > 0) {
        rig.flashMaterials[i].emissive.setHex(0xef4444);
        rig.flashMaterials[i].emissiveIntensity = 0.72;
      } else if (anyBuffGlow) {
        const pulse = 0.34 + Math.sin(time * 6.5) * 0.1;
        rig.flashMaterials[i].emissive.setHex(buffSpdActive || (cls === 'priest' && rActive) ? 0x38bdf8 : 0xfbbf24);
        rig.flashMaterials[i].emissiveIntensity = Math.max(rig.baseEmissiveIntensities[i], pulse);
      } else {
        rig.flashMaterials[i].emissive.copy(rig.baseEmissives[i]);
        rig.flashMaterials[i].emissiveIntensity = rig.baseEmissiveIntensities[i];
      }
    }

    rig.shieldDome.visible = hasShield;
    if (hasShield) rig.shieldDome.rotation.y = time * 1.1;
    rig.skillQRing.visible = qActive;
    if (qActive) rig.skillQRing.scale.setScalar(1.32 + Math.sin(time * 12) * 0.1);
    rig.skillERing.visible = eActive;
    if (eActive) rig.skillERing.rotation.z = time * 4;
    rig.skillRRing.visible = rActive;
    if (rActive) rig.skillRRing.scale.setScalar(1.85 + Math.sin(time * 14) * 0.16);
    rig.slowRing.visible = inSlowVeg;
    rig.buffDmgRing.visible = buffDmgActive;
    if (buffDmgActive) rig.buffDmgRing.rotation.z = -time * 2.2;
    rig.buffSpdRing.visible = buffSpdActive;
    if (buffSpdActive) rig.buffSpdRing.rotation.z = time * 3.0;
  }

  private getOrCreateReviveRing(idx: number) {
    while (this.reviveRingPool.length <= idx) {
      const group = new THREE.Group();
      const outer = new THREE.Mesh(
        new THREE.RingGeometry(0.92, 1.0, 36),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      outer.rotation.x = -Math.PI / 2;
      outer.position.y = 0.11;
      group.add(outer);

      const fill = new THREE.Mesh(
        new THREE.CircleGeometry(0.92, 32),
        new THREE.MeshBasicMaterial({
          color: 0x34d399,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      fill.rotation.x = -Math.PI / 2;
      fill.position.y = 0.09;
      group.add(fill);

      group.visible = false;
      this.scene.add(group);
      this.reviveRingPool.push({ group, outer, fill });
    }
    return this.reviveRingPool[idx];
  }

  private getOrCreateDropTrail(idx: number) {
    while (this.dropTrailPool.length <= idx) {
      const group = new THREE.Group();
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.05, 22, 12, 1, true), beamMat);
      beam.position.y = 11;
      group.add(beam);

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 22, 8, 1, true), coreMat);
      core.position.y = 11;
      group.add(core);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.0, 28), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      group.add(ring);

      group.visible = false;
      this.scene.add(group);
      this.dropTrailPool.push({ group, beam, beamMat, core, coreMat, ring, ringMat });
    }
    return this.dropTrailPool[idx];
  }

  private getOrCreateShadowRift(idx: number) {
    while (this.shadowRiftPool.length <= idx) {
      const group = new THREE.Group();
      const voidDisc = new THREE.Mesh(
        new THREE.CircleGeometry(1.15, 24),
        new THREE.MeshBasicMaterial({
          color: 0x05020a,
          transparent: true,
          opacity: 0.94,
          depthWrite: false,
        })
      );
      voidDisc.rotation.x = -Math.PI / 2;
      voidDisc.position.y = 0.05;
      group.add(voidDisc);

      const outerRimMat = new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const outerRim = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.28, 28), outerRimMat);
      outerRim.rotation.x = -Math.PI / 2;
      outerRim.position.y = 0.065;
      group.add(outerRim);

      const innerSwirlMat = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const innerSwirl = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.72, 6), innerSwirlMat);
      innerSwirl.rotation.x = -Math.PI / 2;
      innerSwirl.position.y = 0.075;
      group.add(innerSwirl);

      group.visible = false;
      this.scene.add(group);
      this.shadowRiftPool.push({ group, voidDisc, outerRim, outerRimMat, innerSwirl, innerSwirlMat });
    }
    return this.shadowRiftPool[idx];
  }

  private getOrCreateArrow(idx: number): THREE.Group {
    while (this.arrowPool.length <= idx) {
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 1.18, 6),
        new THREE.MeshBasicMaterial({ color: 0x6ee7b7 })
      );
      shaft.rotation.z = -Math.PI / 2;
      g.add(shaft);
      const head = new THREE.Mesh(
        new THREE.ConeGeometry(0.095, 0.3, 5),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      head.rotation.z = -Math.PI / 2;
      head.position.x = 0.64;
      g.add(head);
      const trail = new THREE.Mesh(
        new THREE.ConeGeometry(0.068, 1.35, 5),
        new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.42, depthWrite: false })
      );
      trail.rotation.z = Math.PI / 2;
      trail.position.x = -0.78;
      g.add(trail);
      g.visible = false;
      this.scene.add(g);
      this.arrowPool.push(g);
    }
    return this.arrowPool[idx];
  }

  private getOrCreateBullet(idx: number): THREE.Group {
    while (this.bulletPool.length <= idx) {
      const g = new THREE.Group();
      const slug = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.082, 0.38, 4, 6),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      slug.rotation.z = -Math.PI / 2;
      g.add(slug);
      const trail = new THREE.Mesh(
        new THREE.ConeGeometry(0.06, 1.25, 5),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.46, depthWrite: false })
      );
      trail.rotation.z = Math.PI / 2;
      trail.position.x = -0.72;
      g.add(trail);
      g.visible = false;
      this.scene.add(g);
      this.bulletPool.push(g);
    }
    return this.bulletPool[idx];
  }

  private getOrCreateDagger(idx: number): KatarinaDaggerResult {
    while (this.daggerPool.length <= idx) {
      const res = createKatarinaDaggerGroup(true);
      res.group.visible = false;
      this.scene.add(res.group);
      this.daggerPool.push(res);
    }
    return this.daggerPool[idx];
  }

  private getOrCreateOrbProj(idx: number) {
    while (this.orbProjPool.length <= idx) {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), coreMat);
      group.add(core);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), haloMat);
      group.add(halo);

      // Comet wake cone pointing backward along -X (group.rotation.y = -pr.angle aligns +X forward!)
      const trailOuterMat = new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.54,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const trailOuter = new THREE.Mesh(new THREE.ConeGeometry(0.32, 2.25, 8, 1, true), trailOuterMat);
      trailOuter.rotation.z = Math.PI / 2;
      trailOuter.position.x = -1.16;
      group.add(trailOuter);

      const trailInner = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 1.35, 6, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xf8fafc,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      trailInner.rotation.z = Math.PI / 2;
      trailInner.position.x = -0.68;
      group.add(trailInner);

      const wakeRingMat = new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const wakeRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 6), wakeRingMat);
      wakeRing.rotation.y = Math.PI / 2;
      group.add(wakeRing);

      group.visible = false;
      this.scene.add(group);
      this.orbProjPool.push({
        group,
        core,
        coreMat,
        halo,
        haloMat,
        trailOuter,
        trailOuterMat,
        trailInner,
        wakeRing,
        wakeRingMat,
      });
    }
    return this.orbProjPool[idx];
  }

  private getOrCreateOrbital(idx: number): THREE.Mesh {
    while (this.orbitalMeshPool.length <= idx) {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 1),
        new THREE.MeshStandardMaterial({
          color: 0x60a5fa,
          emissive: 0x3b82f6,
          emissiveIntensity: 1.6,
          roughness: 0.16,
          metalness: 0.72,
        })
      );
      m.visible = false;
      this.scene.add(m);
      this.orbitalMeshPool.push(m);
    }
    return this.orbitalMeshPool[idx];
  }

  private getOrCreateThornZone(idx: number): THREE.Group {
    while (this.thornPool.length <= idx) {
      const g = new THREE.Group();
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(1, 24),
        new THREE.MeshBasicMaterial({
          color: 0x10b981,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.05;
      g.add(disc);
      const spikeMat = new THREE.MeshStandardMaterial({
        color: 0x4ade80,
        emissive: 0x059669,
        emissiveIntensity: 0.65,
        roughness: 0.35,
        metalness: 0.35,
      });
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const r = k === 0 ? 0 : 0.62;
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.55, 5), spikeMat);
        sp.position.set(Math.cos(a) * r, 0.27, Math.sin(a) * r);
        g.add(sp);
      }
      g.visible = false;
      this.scene.add(g);
      this.thornPool.push(g);
    }
    return this.thornPool[idx];
  }

  private getOrCreateShockwave(idx: number): THREE.Mesh {
    while (this.shockwavePool.length <= idx) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.84, 1.0, 32),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.14;
      m.visible = false;
      this.scene.add(m);
      this.shockwavePool.push(m);
    }
    return this.shockwavePool[idx];
  }

  private getOrCreateDecal(idx: number): THREE.Mesh {
    while (this.decalPool.length <= idx) {
      const m = new THREE.Mesh(
        new THREE.CircleGeometry(1, 16),
        new THREE.MeshBasicMaterial({
          color: 0x151817,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.03;
      m.visible = false;
      this.scene.add(m);
      this.decalPool.push(m);
    }
    return this.decalPool[idx];
  }

  private getOrCreateArcLine(idx: number): THREE.Line {
    while (this.arcLinePool.length <= idx) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(30 * 3), 3));
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.92 })
      );
      line.visible = false;
      this.scene.add(line);
      this.arcLinePool.push(line);
    }
    return this.arcLinePool[idx];
  }

  public render(state: RenderFrameState): void {
    if (this.contextLost) return;
    this.ensureWorldBuilt(state.world);

    const isFrozen = state.mapId === 'frozen_ruins';
    const themes = getWaveThemesForMap(state.mapId);

    // 1. Camera & Texel-Snapped 2048 Shadow Frustum (zero shimmer + 4x faster shadow pass!)
    const camWX = simToWX(state.cameraX);
    const camWZ = simToWZ(state.cameraY);
    const camGY = getTerrainHeightSim(state.cameraX, state.cameraY, state.mapId);
    const shakeWX = state.shakeX * WORLD_SCALE * 1.4;
    const shakeWZ = state.shakeY * WORLD_SCALE * 1.4;

    const yaw = state.cameraYaw ?? 0;
    const pitch = state.cameraPitch ?? 0.81; // ~46 deg default isometric 3D
    const zoom = state.cameraZoomDist ?? 24.5;
    const horizDist = Math.cos(pitch) * zoom;
    const camHeight = Math.max(2.6, Math.sin(pitch) * zoom + 0.85) + camGY;
    const lookY = (pitch < 0.48 ? 1.55 : 0.85) + camGY;

    this.camera.position.set(
      camWX + Math.sin(yaw) * horizDist + shakeWX,
      camHeight,
      camWZ + Math.cos(yaw) * horizDist + shakeWZ
    );
    this.camera.lookAt(camWX, lookY, camWZ);

    const shadowTexel = (28 * 2) / 2048;
    const snapX = Math.round(camWX / shadowTexel) * shadowTexel;
    const snapZ = Math.round(camWZ / shadowTexel) * shadowTexel;
    this.sunLight.position.set(snapX + 26, camGY + 22, snapZ + 16);
    this.sunLight.target.position.set(snapX, camGY, snapZ);
    this.sunLight.target.updateMatrixWorld();

    // Update dynamic hero combat point light (catches wet stone, blades & puddles!)
    // Priestess emits ZERO light unless a buff skill (E/R or active buff) is active!
    const pl = state.player;
    const pGroundY = getTerrainHeightSim(pl.x, pl.y, state.mapId);
    const priestBuffActive =
      pl.skillEActive > 0 ||
      pl.skillRActive > 0 ||
      pl.buffDmgTimer > 0 ||
      pl.buffSpdTimer > 0 ||
      pl.buffCdrTimer > 0;
    const hColor =
      pl.cls === 'assassin'
        ? 0xf97316
        : pl.cls === 'priest'
          ? pl.skillRActive > 0 || pl.buffSpdTimer > 0 || pl.buffCdrTimer > 0
            ? 0x38bdf8
            : 0xfbbf24
          : pl.cls === 'archer'
            ? 0x38bdf8
            : 0x93c5fd;
    this.heroCombatLight.color.setHex(hColor);
    this.heroCombatLight.position.set(simToWX(pl.x), pGroundY + 3.2, simToWZ(pl.y));
    if (pl.cls === 'priest') {
      this.heroCombatLight.intensity = priestBuffActive
        ? pl.skillRActive > 0
          ? 7.8
          : 5.2
        : 0;
    } else {
      this.heroCombatLight.intensity = pl.rollTimer > 0 ? 7.2 : pl.skillRActive > 0 ? 8.0 : 4.2;
    }

    // Spawn & decay PoE 2 Roll Afterimage Ghosts
    if (pl.rollTimer > 0.04 && state.time - this.lastRollGhostTime > 0.055) {
      this.lastRollGhostTime = state.time;
      const slot = this.rollAfterimages.find((g) => g.life <= 0);
      if (slot) {
        slot.life = 0.28;
        slot.mesh.visible = true;
        slot.mesh.position.set(simToWX(pl.x), pGroundY + 1.05, simToWZ(pl.y));
        slot.mesh.rotation.set(0, -Math.atan2(pl.rollDirY, pl.rollDirX), -0.55);
        slot.mat.color.setHex(hColor);
        slot.mat.opacity = 0.42;
      }
    }
    for (const ghost of this.rollAfterimages) {
      if (ghost.life > 0) {
        ghost.life -= 0.016;
        if (ghost.life <= 0) {
          ghost.mesh.visible = false;
          ghost.mat.opacity = 0;
        } else {
          ghost.mat.opacity = (ghost.life / 0.28) * 0.42;
        }
      }
    }

    // Smooth dense PoE 2 dusk atmospheric fog/sky transition per wave theme
    const wTheme = themes[Math.max(0, Math.min(themes.length - 1, (state.wave || 1) - 1))];
    if (this.scene.fog instanceof THREE.FogExp2) {
      _targetFogColor.setHex(wTheme.fogHex).multiplyScalar(0.76);
      this.scene.fog.color.lerp(_targetFogColor, 0.03);
      this.scene.fog.density = isFrozen ? 0.0205 : 0.0168;
    }
    if (this.scene.background instanceof THREE.Color) {
      _targetBgColor.setHex(wTheme.skyHex).multiplyScalar(0.72);
      this.scene.background.lerp(_targetBgColor, 0.03);
    }
    _targetRimColor.setHex(wTheme.rimHex);
    this.rimLight.color.lerp(_targetRimColor, 0.03);

    // Ambient motes (blizzard snow falling diagonally in Frozen Ruins vs drifting fireflies in Glade)
    const ambAttr = this.ambientPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.AMBIENT_COUNT; i++) {
      const bx = this.ambientBasePos[i * 3];
      const by = this.ambientBasePos[i * 3 + 1];
      const bz = this.ambientBasePos[i * 3 + 2];
      const phase = i * 0.73;
      if (isFrozen) {
        const fall = ((by - state.time * (3.6 + (i % 4) * 0.7)) % 14 + 14) % 14;
        const driftX = ((bx - camWX + state.time * 4.5 + 600) % 92) - 46;
        const driftZ = ((bz - camWZ + state.time * 1.4 + 600) % 92) - 46;
        ambAttr.setXYZ(i, camWX + driftX, fall + 0.4, camWZ + driftZ);
      } else {
        ambAttr.setXYZ(
          i,
          camWX + (((bx - camWX + 600) % 90) - 45) + Math.sin(state.time * 0.65 + phase) * 0.9,
          (by % 5.5) + 0.6 + Math.sin(state.time * 1.15 + phase * 1.4) * 0.45,
          camWZ + (((bz - camWZ + 600) % 90) - 45) + Math.cos(state.time * 0.55 + phase) * 0.9
        );
      }
    }
    ambAttr.needsUpdate = true;

    if (this.sanctumRuneRing) this.sanctumRuneRing.rotation.z = state.time * 0.12;

    // 2. Shrines (Floating Runic Obelisk with 3 counter-rotating rings!)
    state.world.shrines.forEach((s, i) => {
      const rig = this.shrineRigs[i];
      if (!rig) return;
      const ready = s.cooldown <= 0 && s.energy > 0;
      rig.crystal.visible = true;
      rig.ringOuter.visible = ready;
      rig.ringMid.visible = ready;
      rig.ringInner.visible = ready;
      rig.haloRing.visible = ready;
      rig.coreMat.emissiveIntensity = ready ? 2.1 + Math.sin(state.time * 4.2 + i) * 0.45 : 0.08;
      rig.light.intensity = ready ? 2.8 + Math.sin(state.time * 3.5 + i) * 0.6 : 0;
      if (ready) {
        rig.crystal.position.y = 2.68 + Math.sin(state.time * 2.6 + i) * 0.28;
        rig.crystal.rotation.y = state.time * 0.95 + i;
        rig.ringOuter.rotation.z = state.time * 0.75 + i;
        rig.ringOuter.rotation.y = Math.sin(state.time * 0.5 + i) * 0.25;
        rig.ringMid.rotation.z = -state.time * 1.15 + i * 1.4;
        rig.ringMid.rotation.x = -Math.PI * 0.28 + Math.cos(state.time * 0.6 + i) * 0.22;
        rig.ringInner.rotation.z = state.time * 1.65 - i;
        rig.haloRing.scale.setScalar(3.05 + Math.sin(state.time * 3.2 + i) * 0.16);
      } else {
        rig.crystal.position.y = 2.05;
        rig.crystal.rotation.y = i;
      }
    });

    // 3. Local Hero
    const p = state.player;
    const heroRig = this.ensureLocalHero(p.cls);
    const classDropColor = (cls: CharacterClass): number =>
      cls === 'archer' ? 0x34d399 : cls === 'gunslinger' ? 0xf59e0b : cls === 'assassin' ? 0xf43f5e : 0xfbbf24;
    let dropTrailIdx = 0;

    const pDropDur = p.dropDuration ?? 0.95;
    const pDropProg =
      (p.dropTimer ?? 0) > 0 && pDropDur > 0 ? 1 - Math.max(0, (p.dropTimer ?? 0) / pDropDur) : 0;

    heroRig.group.visible = state.phase !== 'lobby' && (p.alive || p.downed);
    if (heroRig.group.visible) {
      this.animateHeroRig(
        heroRig,
        p.x,
        p.y,
        p.aimAngle,
        p.vx,
        p.vy,
        p.walkPhase,
        Math.hypot(p.vx, p.vy) > 12,
        p.cls,
        p.equippedRelic,
        p.downed,
        p.bowDraw,
        p.bowReleaseVib,
        p.recoilLeft,
        p.recoilRight,
        p.hitFlash,
        p.energyShield > 0 || p.shieldTimer > 0,
        p.skillQActive > 0,
        p.skillEActive > 0,
        p.skillRActive > 0,
        p.inSlowVegetation,
        p.rollTimer > 0 ? 1 - p.rollTimer / 0.34 : 0,
        Math.atan2(p.rollDirY, p.rollDirX),
        p.staffCastAnim,
        p.buffDmgTimer > 0,
        p.buffSpdTimer > 0 || p.buffCdrTimer > 0,
        state.time,
        pDropProg,
        pGroundY
      );
      if (pDropProg > 0 && pDropProg < 1) {
        const dt = this.getOrCreateDropTrail(dropTrailIdx++);
        const col = classDropColor(p.cls);
        const fade = pDropProg < 0.78 ? 1 : 1 - (pDropProg - 0.78) / 0.22;
        dt.group.visible = true;
        dt.group.position.set(simToWX(p.x), pGroundY, simToWZ(p.y));
        dt.beamMat.color.setHex(col);
        dt.beamMat.opacity = 0.42 * fade;
        dt.beam.scale.set(0.7 + fade * 0.45, 1, 0.7 + fade * 0.45);
        dt.coreMat.opacity = 0.58 * fade;
        dt.ringMat.color.setHex(col);
        dt.ringMat.opacity = 0.85 * fade;
        dt.ring.scale.setScalar(pDropProg < 0.78 ? 2.4 - (pDropProg / 0.78) * 1.1 : 1.3 + ((pDropProg - 0.78) / 0.22) * 3.4);
      }
    }

    // 4. Aiming Reticle
    this.reticleGroup.visible = state.phase === 'playing' && p.alive && !p.downed;
    if (this.reticleGroup.visible) {
      const aimGY = getTerrainHeightSim(state.aimWorldX, state.aimWorldY, state.mapId);
      this.reticleGroup.position.set(simToWX(state.aimWorldX), aimGY + 0.09, simToWZ(state.aimWorldY));
      this.reticleGroup.rotation.y = state.time * 1.8;
    }

    // 5. Remote Allies + Co-op Revive Circles
    const activeRemoteIds = new Set<string>();
    let reviveIdx = 0;

    if (p.downed) {
      const rr = this.getOrCreateReviveRing(reviveIdx++);
      rr.group.visible = true;
      rr.group.position.set(simToWX(p.x), pGroundY, simToWZ(p.y));
      rr.group.scale.setScalar(6.5);
      rr.fill.scale.setScalar(Math.max(0.08, p.reviveProgress));
      (rr.outer.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(state.time * 7) * 0.3;
    }

    for (const r of state.remotes) {
      if (!r.alive && !r.downed) continue;
      activeRemoteIds.add(r.id);
      let entry = this.remoteHeroes.get(r.id);
      if (!entry || entry.cls !== r.cls) {
        if (entry) this.scene.remove(entry.rig.group);
        const rig = createHeroModel(r.cls);
        this.scene.add(rig.group);
        entry = { cls: r.cls, rig };
        this.remoteHeroes.set(r.id, entry);
      }
      const rDropDur = r.dropDuration ?? 0.95;
      const rDropProg =
        (r.dropTimer ?? 0) > 0 && rDropDur > 0 ? 1 - Math.max(0, (r.dropTimer ?? 0) / rDropDur) : 0;
      const rGroundY = getTerrainHeightSim(r.x, r.y, state.mapId);

      entry.rig.group.visible = true;
      this.animateHeroRig(
        entry.rig,
        r.x,
        r.y,
        r.aimAngle,
        0,
        0,
        r.walkPhase,
        !r.downed,
        r.cls,
        r.equippedRelic,
        r.downed,
        0.5,
        0,
        0,
        0,
        0,
        r.shielded,
        false,
        false,
        false,
        false,
        r.rolling ? (state.time * 3.1) % 1 : 0,
        Math.atan2(r.rollDirY || 0, r.rollDirX || 1),
        0,
        r.buffDmg,
        r.buffSpd,
        state.time,
        rDropProg,
        rGroundY
      );

      if (rDropProg > 0 && rDropProg < 1) {
        const dt = this.getOrCreateDropTrail(dropTrailIdx++);
        const col = classDropColor(r.cls);
        const fade = rDropProg < 0.78 ? 1 : 1 - (rDropProg - 0.78) / 0.22;
        dt.group.visible = true;
        dt.group.position.set(simToWX(r.x), rGroundY, simToWZ(r.y));
        dt.beamMat.color.setHex(col);
        dt.beamMat.opacity = 0.38 * fade;
        dt.beam.scale.set(0.65 + fade * 0.4, 1, 0.65 + fade * 0.4);
        dt.coreMat.opacity = 0.52 * fade;
        dt.ringMat.color.setHex(col);
        dt.ringMat.opacity = 0.8 * fade;
        dt.ring.scale.setScalar(rDropProg < 0.78 ? 2.2 - (rDropProg / 0.78) * 1.0 : 1.2 + ((rDropProg - 0.78) / 0.22) * 3.2);
      }

      if (r.downed) {
        const rr = this.getOrCreateReviveRing(reviveIdx++);
        rr.group.visible = true;
        rr.group.position.set(simToWX(r.x), rGroundY, simToWZ(r.y));
        rr.group.scale.setScalar(6.5);
        rr.fill.scale.setScalar(Math.max(0.08, r.reviveProgress));
        (rr.outer.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(state.time * 7) * 0.3;
      }
    }
    for (const [id, entry] of this.remoteHeroes.entries()) {
      if (!activeRemoteIds.has(id)) entry.rig.group.visible = false;
    }
    for (let i = reviveIdx; i < this.reviveRingPool.length; i++) {
      this.reviveRingPool[i].group.visible = false;
    }
    for (let i = dropTrailIdx; i < this.dropTrailPool.length; i++) {
      this.dropTrailPool[i].group.visible = false;
    }

    // 6. Enemies (Full Dark PBR + Procedural Attack Animations: chase -> windup -> strike -> recover!)
    const usedCounts: Record<EnemyType, number> = {
      stalker: 0,
      golem: 0,
      cultist: 0,
      bomber: 0,
      wisp: 0,
      knight: 0,
      spider: 0,
      wraith: 0,
      slime: 0,
      brute: 0,
      pillar: 0,
    };
    const activePillars: Enemy[] = [];
    let shadowRiftIdx = 0;

    for (const e of state.enemies) {
      const ewx = simToWX(e.x);
      const ewz = simToWZ(e.y);
      if (e.type === 'pillar') activePillars.push(e);
      // Camera-box distance culling for zero-delay smoothness on large arenas
      if (
        e.type !== 'pillar' &&
        !e.isMiniBoss &&
        (Math.abs(ewx - camWX) > 68 || Math.abs(ewz - camWZ) > 58)
      ) {
        continue;
      }
      const idx = usedCounts[e.type]++;
      const pool = this.enemyPools[e.type];
      while (pool.length <= idx) {
        const rig = createEnemyModel(e.type);
        rig.group.visible = false;
        this.scene.add(rig.group);
        pool.push(rig);
      }
      const rig = pool[idx];
      const eGroundY = getTerrainHeightSim(e.x, e.y, state.mapId);
      rig.group.visible = true;
      rig.group.position.set(ewx, eGroundY, ewz);

      const isMB = Boolean(e.isMiniBoss);
      const realisticScaleMap: Record<EnemyType, number> = {
        spider: 1.06,
        slime: 1.16,
        wisp: 1.20,
        stalker: 1.32,
        bomber: 1.35,
        cultist: 1.44,
        pillar: 1.48,
        wraith: 1.68,
        knight: 1.78,
        golem: 2.08,
        brute: 2.18,
      };
      const baseUnitScale = realisticScaleMap[e.type] ?? 1.38;
      rig.group.scale.setScalar(isMB ? baseUnitScale * 1.46 : baseUnitScale);
      rig.miniBossRing.visible = isMB;
      rig.miniBossCrown.visible = isMB;
      if (isMB) {
        rig.miniBossRing.rotation.z = state.time * 2.2;
        rig.miniBossCrown.rotation.y = state.time * 3.0;
        rig.miniBossCrown.position.y = (e.type === 'golem' || e.type === 'brute' ? 3.2 : 2.65) + Math.sin(state.time * 5) * 0.14;
      }

      // Compute facing angle (use locked attackDir during windup/strike for authentic telegraphing)
      const faceAngle =
        e.attackPhase === 'windup' || e.attackPhase === 'strike'
          ? Math.atan2(e.attackDirY, e.attackDirX)
          : Math.atan2(p.y - e.y, p.x - e.x);
      rig.body.rotation.y = e.type === 'pillar' ? state.time * 0.7 : -faceAngle;

      // Reset body transforms smoothly before applying archetype pose + attack phase
      rig.body.position.x = 0;
      rig.body.position.z = 0;
      rig.body.rotation.z = 0;
      rig.body.scale.setScalar(1);

      const isWindup = e.attackPhase === 'windup';
      const isStrike = e.attackPhase === 'strike';
      const isRecover = e.attackPhase === 'recover';
      const sa = e.activeSkillAnim ?? 'none';
      const saRatio =
        sa !== 'none' && (e.activeSkillMaxTimer ?? 0) > 0
          ? 1 - Math.max(0, (e.activeSkillTimer ?? 0) / Math.max(0.01, e.activeSkillMaxTimer ?? 0.6))
          : -1;

      // UNIQUE ANIMATIONS FOR EVERY ONE OF THE 10 MONSTERS + 3 MINI-BOSS SKILLS!
      if (sa === 'mb_ring' && saRatio >= 0) {
        // Mini-Boss Skill 1: Radial Ring Barrage (symmetric rise + wide arms burst)
        const pulse = Math.sin(saRatio * Math.PI);
        rig.body.position.y = pulse * 0.95;
        rig.body.rotation.y += saRatio * Math.PI * 2;
        rig.body.scale.setScalar(1 + pulse * 0.22);
        if (rig.limbA) rig.limbA.rotation.z = 1.6 * pulse;
        if (rig.limbB) rig.limbB.rotation.z = -1.6 * pulse;
      } else if (sa === 'mb_meteor' && saRatio >= 0) {
        // Mini-Boss Skill 2: Sky-Point Meteor Conjuration -> Crash Pose
        if (saRatio < 0.65) {
          const t = saRatio / 0.65;
          rig.body.position.y = t * 0.45;
          rig.body.rotation.z = 0.34 * t;
          if (rig.limbA) rig.limbA.rotation.z = 2.0 * t;
        } else {
          rig.body.rotation.z = -0.38;
          if (rig.limbA) rig.limbA.rotation.z = -1.25;
        }
      } else if (sa === 'mb_charge' && saRatio >= 0) {
        // Mini-Boss Skill 3: Deep Coil -> Heavy Shoulder Charge Dash
        rig.body.rotation.z = saRatio < 0.25 ? 0.35 : -0.52;
        rig.body.position.y = saRatio < 0.25 ? -0.18 : 0.22;
        if (rig.limbA) rig.limbA.rotation.z = -0.9;
      } else if (e.type === 'stalker') {
        // Feline predator crouch & vibrating claw pounce
        rig.body.position.y = Math.abs(Math.sin(e.animPhase)) * 0.14;
        if (isWindup) {
          rig.body.position.y -= 0.2;
          rig.body.rotation.z = 0.32;
          rig.body.scale.set(1.1, 0.84, 1.06);
          if (rig.limbA) rig.limbA.rotation.z = -0.85;
        } else if (isStrike || sa === 'special') {
          rig.body.position.y += 0.42;
          rig.body.rotation.z = -0.48;
          rig.body.scale.set(1.16, 0.9, 0.9);
          if (rig.limbA) rig.limbA.rotation.z = 1.05;
        } else if (isRecover) {
          rig.body.rotation.z = 0.14;
        } else {
          if (rig.limbA) rig.limbA.rotation.z = Math.sin(e.animPhase) * 0.52;
          if (rig.limbB) rig.limbB.rotation.z = -Math.sin(e.animPhase) * 0.52;
        }
      } else if (e.type === 'spider') {
        // Arachnid front-leg rear-up & venom spit / pounce
        rig.body.position.y = Math.abs(Math.sin(e.animPhase * 1.4)) * 0.08;
        if (sa === 'special' || isWindup) {
          rig.body.rotation.z = 0.42;
          rig.body.position.y = 0.28;
          if (rig.limbA) rig.limbA.rotation.z = 0.95;
          if (rig.limbB) rig.limbB.rotation.x = Math.sin(state.time * 28) * 0.28;
        } else if (isStrike) {
          rig.body.rotation.z = -0.38;
          rig.body.position.y = 0.35;
          if (rig.limbA) rig.limbA.rotation.z = -0.65;
        } else {
          if (rig.limbA) rig.limbA.rotation.z = Math.sin(e.animPhase * 1.8) * 0.42;
          if (rig.limbB) rig.limbB.rotation.x = Math.cos(e.animPhase * 1.8) * 0.32;
        }
      } else if (e.type === 'golem') {
        // Towering overhead stone-raise -> seismic ground slam
        rig.body.position.y = Math.abs(Math.sin(e.animPhase * 0.6)) * 0.12;
        if (isWindup) {
          rig.body.rotation.z = 0.28;
          rig.body.position.y = 0.18;
          if (rig.limbA) rig.limbA.rotation.z = 1.85;
          if (rig.limbB) rig.limbB.rotation.z = 1.7;
        } else if (isStrike || sa === 'special') {
          rig.body.rotation.z = -0.38;
          rig.body.position.y = -0.14;
          rig.body.scale.set(1.08, 0.92, 1.08);
          if (rig.limbA) rig.limbA.rotation.z = -1.35;
          if (rig.limbB) rig.limbB.rotation.z = -1.25;
        } else if (isRecover) {
          rig.body.rotation.z = -0.12;
        } else {
          if (rig.limbA) rig.limbA.rotation.z = Math.sin(e.animPhase * 0.6) * 0.38;
          if (rig.limbB) rig.limbB.rotation.z = -Math.sin(e.animPhase * 0.6) * 0.38;
        }
      } else if (e.type === 'brute') {
        // Chest-beat fury & heavy spinning shoulder slam
        rig.body.position.y = Math.abs(Math.sin(e.animPhase * 0.7)) * 0.14;
        if (sa === 'special' && saRatio >= 0) {
          rig.body.rotation.y += saRatio * Math.PI * 2;
          rig.body.rotation.z = -0.25;
          if (rig.limbA) rig.limbA.rotation.z = -1.25;
        } else if (isWindup) {
          rig.body.rotation.z = 0.3;
          rig.body.scale.set(1.12, 0.94, 1.12);
          if (rig.limbA) rig.limbA.rotation.z = 1.75;
        } else if (isStrike) {
          rig.body.rotation.z = -0.42;
          if (rig.limbA) rig.limbA.rotation.z = -1.45;
        } else {
          if (rig.limbA) rig.limbA.rotation.z = Math.sin(e.animPhase * 0.75) * 0.5;
        }
      } else if (e.type === 'cultist') {
        // Floating robe channel + spinning rune orb cast
        rig.body.position.y = 0.28 + Math.sin(e.animPhase) * 0.18;
        if (sa === 'special' || isWindup) {
          rig.body.position.y += 0.38;
          rig.body.rotation.z = 0.26;
          if (rig.coreMesh) {
            rig.coreMesh.scale.setScalar(0.42 + Math.sin(state.time * 30) * 0.1);
            rig.coreMesh.rotation.y = state.time * 9;
          }
        } else if (isStrike) {
          rig.body.rotation.z = -0.32;
        } else if (rig.coreMesh) {
          rig.coreMesh.rotation.y = state.time * 3.5;
          rig.coreMesh.scale.setScalar(0.25);
        }
      } else if (e.type === 'wisp') {
        // Spiraling recoil & lance-thrust fan volley
        rig.body.position.y = 0.35 + Math.sin(e.animPhase * 1.4) * 0.24;
        if (sa === 'special' || isWindup) {
          rig.body.rotation.z = 0.28;
          rig.body.scale.set(0.84, 1.24, 0.84);
          if (rig.limbA) rig.limbA.rotation.y = state.time * 12;
        } else {
          rig.body.scale.setScalar(1);
          if (rig.limbA) rig.limbA.rotation.y = state.time * 2.8;
        }
      } else if (e.type === 'wraith') {
        // Ethereal cloak lean-back & wide horizontal scythe sweep
        rig.body.position.y = 0.22 + Math.sin(e.animPhase * 0.9) * 0.18;
        if (sa === 'special') {
          rig.body.rotation.z = -0.45;
          rig.body.scale.set(1.22, 0.95, 0.72);
          if (rig.limbA) rig.limbA.rotation.y = -1.7;
        } else if (isWindup) {
          rig.body.rotation.z = 0.35;
          if (rig.limbA) rig.limbA.rotation.y = -1.25;
        } else if (isStrike) {
          rig.body.rotation.z = -0.38;
          if (rig.limbA) rig.limbA.rotation.y = 1.45;
        } else if (rig.limbA) {
          rig.limbA.rotation.y = Math.sin(e.animPhase * 1.2) * 0.35;
        }
      } else if (e.type === 'knight') {
        // Duelist high-guard windup -> torso-twisting greatsword sweep
        rig.body.position.y = Math.abs(Math.sin(e.animPhase * 0.8)) * 0.1;
        if (sa === 'special') {
          rig.body.rotation.z = -0.44;
          if (rig.limbA) rig.limbA.rotation.y = 0.2;
          if (rig.limbA) rig.limbA.rotation.z = -0.35;
        } else if (isWindup) {
          rig.body.rotation.z = 0.24;
          if (rig.limbA) rig.limbA.rotation.y = -1.25;
          if (rig.limbA) rig.limbA.rotation.z = 0.65;
        } else if (isStrike) {
          rig.body.rotation.z = -0.38;
          if (rig.limbA) rig.limbA.rotation.y = 1.25;
          if (rig.limbA) rig.limbA.rotation.z = -0.3;
        } else {
          if (rig.limbA) rig.limbA.rotation.y = Math.sin(e.animPhase * 1.4) * 0.45;
          if (rig.limbA) rig.limbA.rotation.z = 0;
        }
      } else if (e.type === 'slime') {
        // Elastic squash & stretch coil -> parabolic acid-pool leap
        const bounce = sa === 'special' ? -0.34 : isWindup ? -0.28 : isStrike ? 0.62 : Math.abs(Math.sin(e.animPhase * 0.9));
        rig.body.position.y = Math.max(0, bounce * 0.38);
        rig.body.scale.set(1.18 - bounce * 0.28, 0.82 + bounce * 0.36, 1.18 - bounce * 0.28);
      } else if (e.type === 'bomber') {
        // Erratic pulsing inflation & glowing fissure ring before detonation
        const swell = e.fusing
          ? 1 + (1 - e.fuseTimer / 0.85) * 0.62 + Math.sin(state.time * 36) * 0.14
          : sa === 'special'
            ? 1.28 + Math.sin(state.time * 32) * 0.1
            : 1 + Math.sin(e.animPhase * 2) * 0.04;
        rig.body.scale.setScalar(swell);
        if (e.fusing) rig.body.rotation.z = Math.sin(state.time * 40) * 0.18;
        if (rig.dangerRing) {
          rig.dangerRing.visible = e.fusing;
          if (e.fusing) {
            (rig.dangerRing.material as THREE.MeshBasicMaterial).opacity =
              0.25 + Math.abs(Math.sin(state.time * 18)) * 0.35;
          }
        }
      } else if (e.type === 'pillar') {
        if (rig.coreMesh) {
          rig.coreMesh.position.y = 3.45 + Math.sin(state.time * 4) * 0.2;
          rig.coreMesh.rotation.y = state.time * 2.5;
        }
      }

      // Shadow Rift Emergence Animation (monster rises out of a dark ground fissure!)
      if ((e.spawnTimer ?? 0) > 0 && (e.spawnDuration ?? 0) > 0) {
        const sp = 1 - Math.max(0, (e.spawnTimer ?? 0) / (e.spawnDuration ?? 0.85));
        const easeOut = 1 - Math.pow(1 - sp, 3);
        rig.body.position.y += (1 - easeOut) * (e.type === 'pillar' ? -3.2 : -2.35);
        const sPop = 0.56 + easeOut * 0.44;
        rig.body.scale.multiplyScalar(sPop);
        rig.body.rotation.y += (1 - easeOut) * 1.1;

        const rift = this.getOrCreateShadowRift(shadowRiftIdx++);
        const riftOpen =
          sp < 0.22 ? sp / 0.22 : sp > 0.78 ? Math.max(0, (1 - sp) / 0.22) : 1;
        const baseScale = isMB ? 1.85 : e.type === 'golem' || e.type === 'brute' ? 1.45 : 1.0;
        rift.group.visible = true;
        rift.group.position.set(ewx, eGroundY, ewz);
        rift.group.scale.setScalar(Math.max(0.05, riftOpen * baseScale));
        rift.outerRimMat.color.setHex(isMB ? 0xfbbf24 : e.type === 'pillar' ? 0xc084fc : 0xa855f7);
        rift.outerRimMat.opacity = 0.88 * riftOpen;
        rift.innerSwirlMat.color.setHex(isMB ? 0xf97316 : 0xef4444);
        rift.innerSwirlMat.opacity = 0.58 * riftOpen;
        rift.innerSwirl.rotation.z = state.time * 4.2 + shadowRiftIdx;
      }

      const isFrozenEnemy = e.freezeTimer > 0;
      rig.iceCrystalOverlay.visible = isFrozenEnemy;
      if (isFrozenEnemy) {
        rig.iceCrystalOverlay.rotation.y = state.time * 0.6;
      }

      // Dynamic wave-theme tinting + windup crimson telegraph + freeze crystal + golden horde shimmer!
      const themeIdx = Math.max(0, Math.min(themes.length - 1, e.waveThemeIndex ?? 0));
      const eTheme = themes[themeIdx];
      _themeBodyColor.setHex(eTheme.bodyTint);
      _themeEmissiveColor.setHex(eTheme.emissiveTint);

      for (let m = 0; m < rig.flashMaterials.length; m++) {
        if (isFrozenEnemy) {
          rig.flashMaterials[m].color.copy(rig.baseColors[m]).lerp(_freezeColor, 0.55);
          rig.flashMaterials[m].emissive.copy(_freezeColor);
          rig.flashMaterials[m].emissiveIntensity = 0.55;
        } else if (e.isGolden && e.type !== 'pillar') {
          rig.flashMaterials[m].color.copy(rig.baseColors[m]).lerp(_goldenColor, 0.62);
          rig.flashMaterials[m].emissive.copy(_goldenColor);
          rig.flashMaterials[m].emissiveIntensity = 0.45 + Math.sin(state.time * 12) * 0.16;
        } else {
          rig.flashMaterials[m].color.copy(rig.baseColors[m]).multiply(_themeBodyColor);
          if (e.hitFlash > 0) {
            rig.flashMaterials[m].emissive.copy(_hitFlashColor);
            rig.flashMaterials[m].emissiveIntensity = 0.92;
          } else if (isWindup && e.type !== 'pillar') {
            rig.flashMaterials[m].emissive.copy(_windupWarnColor);
            rig.flashMaterials[m].emissiveIntensity = 0.55 + Math.sin(state.time * 26) * 0.2;
          } else if (e.type !== 'pillar') {
            rig.flashMaterials[m].emissive.copy(rig.baseEmissives[m]).lerp(_themeEmissiveColor, isMB ? 0.55 : 0.26);
            rig.flashMaterials[m].emissiveIntensity = Math.max(rig.baseEmissiveIntensities[m], isMB ? 0.42 : 0.14);
          } else {
            rig.flashMaterials[m].emissive.copy(rig.baseEmissives[m]);
            rig.flashMaterials[m].emissiveIntensity = rig.baseEmissiveIntensities[m];
          }
        }
      }
    }
    (Object.keys(usedCounts) as EnemyType[]).forEach((t) => {
      const pool = this.enemyPools[t];
      for (let i = usedCounts[t]; i < pool.length; i++) pool[i].group.visible = false;
    });
    for (let i = shadowRiftIdx; i < this.shadowRiftPool.length; i++) {
      this.shadowRiftPool[i].group.visible = false;
    }

    // 7. Boss Rig (dynamically tinted for Glade vs Frozen Ruins!)
    if (this.bossMapLoaded !== state.mapId) {
      this.bossMapLoaded = state.mapId;
      const mapDef = MAPS[state.mapId];
      for (const m of this.bossRig.armorTintMats) {
        m.color.setHex(mapDef.bossTint);
      }
      for (const m of this.bossRig.emissiveCoreMats) {
        m.emissive.setHex(mapDef.bossEmissive);
      }
      (this.bossRig.auraRing.material as THREE.MeshBasicMaterial).color.setHex(mapDef.bossEmissive);
      this.bossRig.baseEmissives = this.bossRig.flashMaterials.map((mat) => mat.emissive.clone());
    }

    const b = state.boss;
    this.bossRig.group.visible = b.active;
    this.bossCombatLight.intensity = 0;
    if (b.active) {
      const bGroundY = getTerrainHeightSim(b.x, b.y, state.mapId);
      this.bossRig.group.position.set(simToWX(b.x), bGroundY, simToWZ(b.y));
      this.bossRig.group.scale.setScalar((b.scale || 1.95) * 1.28);
      const bFace = Math.atan2(p.y - b.y, p.x - b.x);
      this.bossRig.body.rotation.set(0, -bFace, 0);
      this.bossRig.body.scale.setScalar(1);

      // Update live boss dynamic point light on wet stone & puddles
      this.bossCombatLight.position.set(simToWX(b.x), bGroundY + 4.6, simToWZ(b.y));
      this.bossCombatLight.color.setHex(MAPS[state.mapId].bossEmissive);
      this.bossCombatLight.intensity = b.pattern === 'idle' ? 5.5 : 10.5;

      // UNIQUE ANIMATIONS FOR ALL 6 FINAL BOSS SKILLS!
      if (b.pattern === 'bullet_hell') {
        // Skill 1: Floating torso spin with arms raised radiating spiral volleys
        this.bossRig.body.position.y = 0.72 + Math.sin(state.time * 6) * 0.16;
        this.bossRig.body.rotation.y = -bFace + state.time * 2.2;
        this.bossRig.leftArm.rotation.z = 1.45;
        this.bossRig.rightArm.rotation.z = -1.45;
      } else if (b.pattern === 'teleport_dash') {
        // Skill 2: Low crouched shadow lunge along telegraph
        this.bossRig.body.position.y = b.dashing ? 0.35 : 0.1;
        this.bossRig.body.rotation.z = b.dashing ? -0.45 : 0.28;
        this.bossRig.leftArm.rotation.z = -0.85;
        this.bossRig.rightArm.rotation.z = 0.85;
      } else if (b.pattern === 'summon_minions') {
        // Skill 3: Kneeling ground slam opening summon portals
        this.bossRig.body.position.y = -0.28 + Math.sin(state.time * 12) * 0.08;
        this.bossRig.leftArm.rotation.z = -1.65;
        this.bossRig.rightArm.rotation.z = 1.65;
        this.bossRig.body.scale.set(1.06, 0.94, 1.06);
      } else if (b.pattern === 'meteor_rain') {
        // Skill 4: Arched sky-channel commanding falling meteors
        this.bossRig.body.position.y = 0.48 + Math.sin(state.time * 8) * 0.15;
        this.bossRig.body.rotation.z = 0.26;
        this.bossRig.leftArm.rotation.z = 2.0 + Math.sin(state.time * 10) * 0.35;
        this.bossRig.rightArm.rotation.z = -2.0 + Math.cos(state.time * 10) * 0.35;
      } else if (b.pattern === 'double_nova') {
        // Skill 5: Dramatic core compression -> explosive expansion
        const pulse = Math.sin(state.time * 14);
        this.bossRig.body.position.y = 0.32 + pulse * 0.2;
        this.bossRig.body.scale.setScalar(1 + pulse * 0.12);
        this.bossRig.leftArm.rotation.z = 1.1 + pulse * 0.7;
        this.bossRig.rightArm.rotation.z = -1.1 - pulse * 0.7;
      } else if (b.pattern === 'gravity_vortex') {
        // Skill 6: Tilted orbital vortex pull
        this.bossRig.body.position.y = 0.65;
        this.bossRig.body.rotation.y = state.time * 3.4;
        this.bossRig.body.rotation.z = 0.18;
        this.bossRig.leftArm.rotation.z = 0.85;
        this.bossRig.rightArm.rotation.z = -0.85;
      } else {
        this.bossRig.body.position.y = Math.sin(b.animPhase) * 0.16;
        this.bossRig.leftArm.rotation.z = Math.sin(b.animPhase) * 0.35;
        this.bossRig.rightArm.rotation.z = -Math.sin(b.animPhase) * 0.35;
      }

      this.bossRig.crownGroup.rotation.y = state.time * 1.4;
      this.bossRig.auraRing.rotation.z = -state.time * 1.8;
      this.bossRig.coreMesh.rotation.y = state.time * 3;
      this.bossRig.shieldDome.visible = b.shieldedByPillars;
      if (b.shieldedByPillars) this.bossRig.shieldDome.rotation.y = -state.time * 1.2;
      for (let i = 0; i < this.bossRig.flashMaterials.length; i++) {
        if (b.hitFlash > 0) {
          this.bossRig.flashMaterials[i].emissive.copy(_hitFlashColor);
          this.bossRig.flashMaterials[i].emissiveIntensity = 0.95;
        } else {
          this.bossRig.flashMaterials[i].emissive.copy(this.bossRig.baseEmissives[i]);
          this.bossRig.flashMaterials[i].emissiveIntensity = this.bossRig.baseEmissiveIntensities[i];
        }
      }
    }

    this.bossTelegraphMesh.visible = b.active && b.telegraphActive;
    if (this.bossTelegraphMesh.visible) {
      const x1 = simToWX(b.telegraphStartX);
      const z1 = simToWZ(b.telegraphStartY);
      const x2 = simToWX(b.telegraphEndX);
      const z2 = simToWZ(b.telegraphEndY);
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.max(0.5, Math.hypot(dx, dz));
      const tgY = getTerrainHeightSim(
        (b.telegraphStartX + b.telegraphEndX) * 0.5,
        (b.telegraphStartY + b.telegraphEndY) * 0.5,
        state.mapId
      );
      this.bossTelegraphMesh.position.set((x1 + x2) * 0.5, tgY + 0.12, (z1 + z2) * 0.5);
      this.bossTelegraphMesh.rotation.set(-Math.PI / 2, 0, Math.atan2(dz, dx));
      this.bossTelegraphMesh.scale.set(len, 1.35, 1);
      (this.bossTelegraphMesh.material as THREE.MeshBasicMaterial).opacity =
        0.3 + Math.abs(Math.sin(state.time * 14)) * 0.32;
    }

    for (let i = 0; i < this.pillarLines.length; i++) {
      const line = this.pillarLines[i];
      if (b.active && i < activePillars.length) {
        const pil = activePillars[i];
        const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        attr.setXYZ(0, simToWX(pil.x), getTerrainHeightSim(pil.x, pil.y, state.mapId) + 3.45, simToWZ(pil.y));
        attr.setXYZ(1, simToWX(b.x), getTerrainHeightSim(b.x, b.y, state.mapId) + 4.2, simToWZ(b.y));
        attr.needsUpdate = true;
        line.visible = true;
      } else {
        line.visible = false;
      }
    }

    // 8. Projectiles (Arrows, Bullets, Katarina Curved Serrated Daggers & Orbs)
    let arrowIdx = 0;
    let bulletIdx = 0;
    let daggerIdx = 0;
    let orbIdx = 0;
    for (const pr of state.projectiles) {
      const wx = simToWX(pr.x);
      const wz = simToWZ(pr.y);
      if (Math.abs(wx - camWX) > 74 || Math.abs(wz - camWZ) > 64) continue;
      const prGY = getTerrainHeightSim(pr.x, pr.y, state.mapId);
      if (pr.kind === 'arrow' || pr.kind === 'ethereal_arrow') {
        const g = this.getOrCreateArrow(arrowIdx++);
        g.visible = true;
        g.position.set(wx, prGY + 1.25, wz);
        g.rotation.y = -pr.angle;
        g.scale.setScalar(pr.evolved ? 1.45 : 1.08);
        (g.children[0] as THREE.Mesh & { material: THREE.MeshBasicMaterial }).material.color.set(pr.color);
        (g.children[2] as THREE.Mesh & { material: THREE.MeshBasicMaterial }).material.color.set(pr.color);
      } else if (pr.kind === 'bullet' || pr.kind === 'incandescent_bullet') {
        const g = this.getOrCreateBullet(bulletIdx++);
        g.visible = true;
        g.position.set(wx, prGY + 1.22, wz);
        g.rotation.y = -pr.angle;
        g.scale.setScalar(pr.evolved ? 1.6 : 1.08);
        (g.children[0] as THREE.Mesh & { material: THREE.MeshBasicMaterial }).material.color.set(pr.color);
        (g.children[1] as THREE.Mesh & { material: THREE.MeshBasicMaterial }).material.color.set(pr.evolved ? 0xf97316 : 0xfbbf24);
      } else if (pr.kind === 'dagger' || pr.kind === 'flaming_dagger') {
        const dg = this.getOrCreateDagger(daggerIdx++);
        dg.group.visible = true;
        dg.group.position.set(wx, prGY + 1.25, wz);
        // Spinning Katarina curved blade!
        dg.group.rotation.y = -pr.angle + state.time * 20;
        dg.group.rotation.x = Math.PI * 0.5;
        dg.group.scale.setScalar(pr.evolved ? 1.55 : 1.22);
        (dg.edgeStrip.material as THREE.MeshStandardMaterial).emissive.setHex(pr.evolved ? 0xf97316 : 0xdc2626);
        (dg.flameAura.material as THREE.MeshBasicMaterial).color.setHex(pr.evolved ? 0xf97316 : 0xdc2626);
      } else {
        const orb = this.getOrCreateOrbProj(orbIdx++);
        const heading = Math.atan2(pr.vy, pr.vx);
        const speedNorm = Math.min(2.2, Math.max(0.7, Math.hypot(pr.vx, pr.vy) / 220));
        const sc = Math.max(0.72, pr.radius * WORLD_SCALE * 2.1);
        orb.group.visible = true;
        orb.group.position.set(
          wx,
          prGY + 1.22 + (pr.fromEnemy ? Math.sin(state.time * 10 + orbIdx * 0.7) * 0.08 : 0),
          wz
        );
        orb.group.rotation.y = -heading;
        orb.group.scale.setScalar(sc);
        orb.coreMat.color.set(pr.fromEnemy ? '#ffffff' : pr.color);
        orb.haloMat.color.set(pr.color);
        orb.trailOuterMat.color.set(pr.color);
        orb.trailOuter.scale.set(1, pr.fromEnemy ? 0.9 + speedNorm * 0.48 : 0.75, 1);
        orb.trailInner.scale.set(1, pr.fromEnemy ? 0.85 + speedNorm * 0.35 : 0.65, 1);
        const showRing = pr.fromEnemy && (pr.radius >= 8.2 || pr.kind === 'boss_orb' || pr.kind === 'boss_spiral');
        orb.wakeRing.visible = showRing;
        if (showRing) {
          orb.wakeRingMat.color.set(pr.color);
          orb.wakeRing.rotation.x = state.time * 7 + orbIdx;
        }
      }
    }
    for (let i = arrowIdx; i < this.arrowPool.length; i++) this.arrowPool[i].visible = false;
    for (let i = bulletIdx; i < this.bulletPool.length; i++) this.bulletPool[i].visible = false;
    for (let i = daggerIdx; i < this.daggerPool.length; i++) this.daggerPool[i].group.visible = false;
    for (let i = orbIdx; i < this.orbProjPool.length; i++) this.orbProjPool[i].group.visible = false;

    // 9. Orbital Orbs
    const orbLv = p.weapons.orbital_orbs;
    let usedOrbs = 0;
    if (state.phase === 'playing' && p.alive && !p.downed && orbLv > 0) {
      const evolved = p.evolved.orbital_orbs;
      const areaMult = 1 + p.passives.arcane_crystal * 0.15;
      const orbCount = evolved ? 6 : Math.min(5, orbLv + 1);
      const orbitR = (evolved ? 102 : 74 + orbLv * 5) * areaMult * WORLD_SCALE;
      for (let i = 0; i < orbCount; i++) {
        const m = this.getOrCreateOrbital(usedOrbs++);
        const a = state.orbitalAngle + (i / orbCount) * Math.PI * 2;
        m.visible = true;
        m.position.set(simToWX(p.x) + Math.cos(a) * orbitR, pGroundY + 1.25, simToWZ(p.y) + Math.sin(a) * orbitR);
        m.rotation.y = state.time * 4 + i;
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.color.setHex(evolved ? 0xfbbf24 : 0x60a5fa);
        mat.emissive.setHex(evolved ? 0xf59e0b : 0x3b82f6);
      }
    }
    for (let i = usedOrbs; i < this.orbitalMeshPool.length; i++) this.orbitalMeshPool[i].visible = false;

    // 10. Thorn Zones
    state.thornZones.forEach((z, idx) => {
      const g = this.getOrCreateThornZone(idx);
      g.visible = true;
      g.position.set(simToWX(z.x), getTerrainHeightSim(z.x, z.y, state.mapId), simToWZ(z.y));
      const sc = z.radius * WORLD_SCALE;
      g.scale.set(sc, 1, sc);
      g.rotation.y = state.time * 0.35;
    });
    for (let i = state.thornZones.length; i < this.thornPool.length; i++) this.thornPool[i].visible = false;

    // 11. XP Crystals (culled outside camera box)
    let xpUsed = 0;
    state.xpGems.forEach((gem, idx) => {
      const gx = simToWX(gem.x);
      const gz = simToWZ(gem.y);
      if (Math.abs(gx - camWX) > 68 || Math.abs(gz - camWZ) > 58) return;
      const slot = xpUsed++;
      while (this.xpPool.length <= slot) {
        const rig = createXpCrystalModel();
        rig.group.visible = false;
        this.scene.add(rig.group);
        this.xpPool.push(rig);
      }
      const rig = this.xpPool[slot];
      rig.group.visible = true;
      rig.group.position.set(gx, getTerrainHeightSim(gem.x, gem.y, state.mapId), gz);
      const tierScale = gem.tier === 3 ? 1.55 : gem.tier === 2 ? 1.28 : 1.08;
      rig.spire.position.y = 0.65 + Math.sin(state.time * 4.5 + idx * 0.7) * 0.16;
      rig.spire.rotation.y = state.time * 2.4 + idx;
      rig.spire.scale.setScalar(tierScale);
      rig.beaconRing.scale.setScalar((0.62 + Math.sin(state.time * 6 + idx) * 0.12) * tierScale);
      if (gem.tier === 3) {
        rig.coreMat.color.setHex(0xfef08a);
        rig.coreMat.emissive.setHex(0xf59e0b);
        rig.ringMat.color.setHex(0xfde047);
      } else if (gem.tier === 2) {
        rig.coreMat.color.setHex(0x7dd3fc);
        rig.coreMat.emissive.setHex(0x0284c7);
        rig.ringMat.color.setHex(0x38bdf8);
      } else {
        rig.coreMat.color.setHex(0x5eead4);
        rig.coreMat.emissive.setHex(0x10b981);
        rig.ringMat.color.setHex(0x34f5c5);
      }
    });
    for (let i = xpUsed; i < this.xpPool.length; i++) this.xpPool[i].group.visible = false;

    // 12. Heal Drops
    state.healDrops.forEach((hd, idx) => {
      while (this.healPool.length <= idx) {
        const rig = createHealDropModel();
        rig.group.visible = false;
        this.scene.add(rig.group);
        this.healPool.push(rig);
      }
      const rig = this.healPool[idx];
      rig.group.visible = true;
      rig.group.position.set(simToWX(hd.x), getTerrainHeightSim(hd.x, hd.y, state.mapId), simToWZ(hd.y));
      rig.orbGroup.position.y = 0.9 + Math.sin(hd.bobPhase) * 0.2;
      rig.orbGroup.rotation.y = state.time * 2.2;
      rig.ring.scale.setScalar(0.85 + Math.sin(hd.bobPhase * 1.5) * 0.14);
    });
    for (let i = state.healDrops.length; i < this.healPool.length; i++) this.healPool[i].group.visible = false;

    // 12b. Global Magnet Drops
    state.magnetDrops.forEach((mg, idx) => {
      while (this.magnetPool.length <= idx) {
        const rig = createMagnetDropModel();
        rig.group.visible = false;
        this.scene.add(rig.group);
        this.magnetPool.push(rig);
      }
      const rig = this.magnetPool[idx];
      rig.group.visible = true;
      rig.group.position.set(simToWX(mg.x), getTerrainHeightSim(mg.x, mg.y, state.mapId), simToWZ(mg.y));
      rig.magnetGroup.position.y = 0.95 + Math.sin(mg.bobPhase + state.time * 4) * 0.2;
      rig.magnetGroup.rotation.y = state.time * 2.6;
      rig.ring.scale.setScalar(1.0 + Math.sin(state.time * 6 + idx) * 0.16);
    });
    for (let i = state.magnetDrops.length; i < this.magnetPool.length; i++) this.magnetPool[i].group.visible = false;

    // 12b-2. Special Rare Power Drops (360° Nova Burst, Frenzy, Shield, Freeze Bomb, CDR Surge)
    const pdUsed: Record<PowerDropKind, number> = {
      nova_burst: 0,
      frenzy: 0,
      shield: 0,
      freeze_bomb: 0,
      cdr_surge: 0,
    };
    state.powerDrops.forEach((pd, idx) => {
      const pool = this.powerDropPools[pd.kind];
      const slot = pdUsed[pd.kind]++;
      while (pool.length <= slot) {
        const rig = createPowerDropModel(pd.kind);
        rig.group.visible = false;
        this.scene.add(rig.group);
        pool.push(rig);
      }
      const rig = pool[slot];
      rig.group.visible = true;
      rig.group.position.set(simToWX(pd.x), getTerrainHeightSim(pd.x, pd.y, state.mapId), simToWZ(pd.y));
      rig.coreGroup.position.y = 1.05 + Math.sin(pd.bobPhase + state.time * 4.2) * 0.22;
      rig.coreGroup.rotation.y = state.time * (pd.kind === 'nova_burst' ? 3.8 : 2.6) + idx;
      rig.coreGroup.rotation.x = pd.kind === 'cdr_surge' ? Math.sin(state.time * 2.2) * 0.35 : 0;
      rig.ring.scale.setScalar(1.22 + Math.sin(state.time * 6.5 + idx) * 0.2);
    });
    (Object.keys(pdUsed) as PowerDropKind[]).forEach((k) => {
      const pool = this.powerDropPools[k];
      for (let i = pdUsed[k]; i < pool.length; i++) pool[i].group.visible = false;
    });

    // 12c. Ground Hazards (Slime Acid Pools, Boss Meteor Zones & Gravity Vortex!)
    state.groundHazards.forEach((hz, idx) => {
      while (this.hazardPool.length <= idx) {
        const group = new THREE.Group();
        const disc = new THREE.Mesh(
          new THREE.CircleGeometry(1, 28),
          new THREE.MeshBasicMaterial({
            color: 0x22c55e,
            transparent: true,
            opacity: 0.28,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        disc.rotation.x = -Math.PI / 2;
        disc.position.y = 0.06;
        group.add(disc);
        const innerFill = new THREE.Mesh(
          new THREE.CircleGeometry(1, 28),
          new THREE.MeshBasicMaterial({
            color: 0xef4444,
            transparent: true,
            opacity: 0.42,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        innerFill.rotation.x = -Math.PI / 2;
        innerFill.position.y = 0.07;
        innerFill.visible = false;
        group.add(innerFill);
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.9, 1.0, 32),
          new THREE.MeshBasicMaterial({
            color: 0x4ade80,
            transparent: true,
            opacity: 0.85,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.09;
        group.add(ring);
        group.visible = false;
        this.scene.add(group);
        this.hazardPool.push({ group, disc, ring, innerFill });
      }
      const entry = this.hazardPool[idx];
      entry.group.visible = true;
      entry.group.position.set(simToWX(hz.x), getTerrainHeightSim(hz.x, hz.y, state.mapId), simToWZ(hz.y));
      const rScaled = hz.radius * WORLD_SCALE;
      entry.group.scale.setScalar(rScaled);
      const discMat = entry.disc.material as THREE.MeshBasicMaterial;
      const ringMat = entry.ring.material as THREE.MeshBasicMaterial;
      if (hz.kind === 'acid_pool') {
        discMat.color.setHex(0x16a34a);
        discMat.opacity = Math.min(0.32, (hz.life / Math.max(0.1, hz.maxLife)) * 0.48);
        ringMat.color.setHex(0x84cc16);
        entry.innerFill.visible = false;
      } else if (hz.kind === 'meteor_zone') {
        const prog = 1 - Math.max(0, hz.life / Math.max(0.1, hz.maxLife));
        discMat.color.setHex(0x7f1d1d);
        discMat.opacity = 0.25;
        ringMat.color.setHex(0xef4444);
        entry.innerFill.visible = true;
        entry.innerFill.scale.setScalar(Math.max(0.05, prog));
        (entry.innerFill.material as THREE.MeshBasicMaterial).color.setHex(0xf97316);
      } else {
        discMat.color.setHex(0x4c1d95);
        discMat.opacity = 0.28 + Math.sin(state.time * 10) * 0.08;
        ringMat.color.setHex(0xa855f7);
        entry.ring.rotation.z = state.time * 5;
        entry.innerFill.visible = false;
      }
    });
    for (let i = state.groundHazards.length; i < this.hazardPool.length; i++) this.hazardPool[i].group.visible = false;

    // 13. Swarm Reward Chests
    state.rewardChests.forEach((ch, idx) => {
      while (this.chestPool.length <= idx) {
        const rig = createRewardChestModel();
        rig.group.visible = false;
        this.scene.add(rig.group);
        this.chestPool.push(rig);
      }
      const rig = this.chestPool[idx];
      rig.group.visible = true;
      rig.group.position.set(simToWX(ch.x), getTerrainHeightSim(ch.x, ch.y, state.mapId), simToWZ(ch.y));
      rig.chestBody.position.y = 0.25 + Math.sin(ch.bobPhase + state.time * 3) * 0.14;
      rig.chestBody.rotation.y = state.time * 1.2 + idx;
      const isMythic = ch.rarity === 'mythic';
      rig.trimMat.color.setHex(isMythic ? 0xc084fc : 0xe5b95c);
      rig.trimMat.emissive.setHex(isMythic ? 0x9333ea : 0xd97706);
      rig.beamMat.color.setHex(isMythic ? 0xc084fc : 0xfbbf24);
      (rig.ring.material as THREE.MeshBasicMaterial).color.setHex(isMythic ? 0xc084fc : 0xfbbf24);
      rig.ring.scale.setScalar(1.38 + Math.sin(state.time * 5) * 0.12);
    });
    for (let i = state.rewardChests.length; i < this.chestPool.length; i++) this.chestPool[i].group.visible = false;

    // 14. Swarm Access Cards
    state.accessCards.forEach((card, idx) => {
      while (this.cardPool.length <= idx) {
        const rig = createAccessCardModel();
        rig.group.visible = false;
        this.scene.add(rig.group);
        this.cardPool.push(rig);
      }
      const rig = this.cardPool[idx];
      rig.group.visible = true;
      rig.group.position.set(simToWX(card.x), getTerrainHeightSim(card.x, card.y, state.mapId), simToWZ(card.y));
      rig.cardGroup.position.y = 0.95 + Math.sin(card.bobPhase + state.time * 3.8) * 0.18;
      rig.cardGroup.rotation.y = state.time * 3.2;
      rig.cardGroup.rotation.z = Math.sin(state.time * 2.1) * 0.15;
    });
    for (let i = state.accessCards.length; i < this.cardPool.length; i++) this.cardPool[i].group.visible = false;

    // 15. Dynamic Map Objective
    const obj = state.mapObjective;
    if (obj && obj.active) {
      this.objectiveGroup.visible = true;
      this.objectiveGroup.position.set(simToWX(obj.x), getTerrainHeightSim(obj.x, obj.y, state.mapId), simToWZ(obj.y));
      const rScaled = obj.radius * WORLD_SCALE;
      this.objectiveZoneRing.scale.setScalar(rScaled);
      this.objectiveProgressDisc.scale.setScalar(Math.max(0.05, rScaled * obj.progress));
      const colorHex = obj.kind === 'hold_spire' ? 0x38bdf8 : 0xe879f9;
      (this.objectiveZoneRing.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      (this.objectiveProgressDisc.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      (this.objectiveBeam.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      this.objectiveCrystal.visible = obj.kind === 'destroy_crystal';
      if (this.objectiveCrystal.visible) {
        this.objectiveCrystal.position.y = 2.4 + Math.sin(state.time * 3.2) * 0.25;
        this.objectiveCrystal.rotation.y = state.time * 2.1;
      }
    } else {
      this.objectiveGroup.visible = false;
    }

    // 16. Shockwaves
    state.shockwaves.forEach((sw, idx) => {
      const m = this.getOrCreateShockwave(idx);
      m.visible = true;
      m.position.set(simToWX(sw.x), getTerrainHeightSim(sw.x, sw.y, state.mapId) + 0.16, simToWZ(sw.y));
      m.scale.setScalar(Math.max(0.2, sw.radius * WORLD_SCALE));
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(sw.color);
      mat.opacity = Math.max(0, sw.life / Math.max(0.01, sw.maxLife));
    });
    for (let i = state.shockwaves.length; i < this.shockwavePool.length; i++) this.shockwavePool[i].visible = false;

    // 17. Decals
    state.decals.forEach((dc, idx) => {
      const m = this.getOrCreateDecal(idx);
      m.visible = true;
      m.position.set(simToWX(dc.x), getTerrainHeightSim(dc.x, dc.y, state.mapId) + 0.04, simToWZ(dc.y));
      m.scale.setScalar(dc.radius * WORLD_SCALE);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.setHex(dc.kind === 'frost_rune' ? 0x0c4a6e : dc.kind === 'scorch' ? 0x16110e : 0x1b2b20);
      mat.opacity = Math.min(0.42, (dc.life / Math.max(0.1, dc.maxLife)) * 0.42);
    });
    for (let i = state.decals.length; i < this.decalPool.length; i++) this.decalPool[i].visible = false;

    // 18. Lightning & Ricochet Beams
    state.lightningArcs.forEach((arc, idx) => {
      const line = this.getOrCreateArcLine(idx);
      const count = Math.min(30, arc.points.length);
      if (count < 2) {
        line.visible = false;
        return;
      }
      const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < count; k++) {
        const px = arc.points[k].x;
        const py = arc.points[k].y;
        attr.setXYZ(k, simToWX(px), getTerrainHeightSim(px, py, state.mapId) + 1.35, simToWZ(py));
      }
      attr.needsUpdate = true;
      line.geometry.setDrawRange(0, count);
      const mat = line.material as THREE.LineBasicMaterial;
      mat.color.setHex(arc.evolved ? 0xc4b5fd : 0xfde047);
      mat.opacity = Math.max(0, arc.life / Math.max(0.01, arc.maxLife));
      line.visible = true;
    });
    for (let i = state.lightningArcs.length; i < this.arcLinePool.length; i++) this.arcLinePool[i].visible = false;

    // 19. Instanced 3D Particles
    const pCount = Math.min(this.MAX_PARTICLES, state.particles.length);
    this.particleMesh.count = pCount;
    for (let i = 0; i < pCount; i++) {
      const pt = state.particles[i];
      const lifeRatio = Math.max(0, pt.life / Math.max(0.01, pt.maxLife));
      const sc = Math.max(0.08, pt.size * 0.14 * lifeRatio);
      _dummy.position.set(simToWX(pt.x), getTerrainHeightSim(pt.x, pt.y, state.mapId) + 0.65 + (1 - lifeRatio) * 0.9, simToWZ(pt.y));
      _dummy.rotation.set(lifeRatio * 4, lifeRatio * 3, 0);
      _dummy.scale.setScalar(sc);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      try {
        if (pt.color.startsWith('rgba')) {
          _color.setHex(0x9fb5a6);
        } else {
          _color.set(pt.color);
        }
      } catch {
        _color.setHex(0xffffff);
      }
      this.particleMesh.setColorAt(i, _color);
    }
    if (pCount > 0) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    // Dynamic flash light follows the most intense active projectile or shockwave
    for (let i = 0; i < this.flashLights.length; i++) {
      const fl = this.flashLights[i];
      const sw = state.shockwaves[state.shockwaves.length - 1 - i];
      if (sw) {
        fl.position.set(simToWX(sw.x), 2.1, simToWZ(sw.y));
        try {
          fl.color.set(sw.color);
        } catch {
          fl.color.setHex(0xfbbf24);
        }
        fl.intensity = Math.max(0, (sw.life / Math.max(0.01, sw.maxLife)) * 7.5);
      } else {
        fl.intensity = 0;
      }
    }

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.renderScreenOverlay(state);
  }

  private projectToScreen(wx: number, wy: number, wz: number): { sx: number; sy: number; visible: boolean } {
    _vec3B.set(wx, wy, wz).project(this.camera);
    if (_vec3B.z > 1) return { sx: 0, sy: 0, visible: false };
    const sx = (_vec3B.x * 0.5 + 0.5) * this.width;
    const sy = (-_vec3B.y * 0.5 + 0.5) * this.height;
    const visible = sx >= -80 && sx <= this.width + 80 && sy >= -60 && sy <= this.height + 60;
    return { sx, sy, visible };
  }

  private renderScreenOverlay(state: RenderFrameState): void {
    const ctx = this.overlayCtx;
    ctx.clearRect(0, 0, this.width, this.height);
    if (state.phase !== 'playing') return;

    // 1. Damaged Enemy & Mini-Boss Micro HP Bars
    ctx.textAlign = 'center';
    for (const e of state.enemies) {
      if (e.hp >= e.maxHp && e.type !== 'pillar' && !e.isMiniBoss) continue;
      const ewx = simToWX(e.x);
      const ewz = simToWZ(e.y);
      if (!e.isMiniBoss && e.type !== 'pillar' && (Math.abs(ewx - simToWX(state.cameraX)) > 64 || Math.abs(ewz - simToWZ(state.cameraY)) > 54)) {
        continue;
      }
      const isMB = Boolean(e.isMiniBoss);
      const yOff = getTerrainHeightSim(e.x, e.y, state.mapId) + (isMB ? 6.8 : e.type === 'golem' || e.type === 'brute' ? 4.0 : e.type === 'pillar' ? 5.2 : 3.0);
      const pt = this.projectToScreen(ewx, yOff, ewz);
      if (!pt.visible) continue;

      const bw = isMB ? 68 : e.type === 'golem' || e.type === 'brute' || e.type === 'pillar' ? 44 : 30;
      const bh = isMB ? 6 : 4;
      const bx = Math.round(pt.sx - bw * 0.5);
      const by = Math.round(pt.sy);
      const ratio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));

      if (isMB && e.miniBossTitle) {
        ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = 'rgba(6, 10, 8, 0.9)';
        ctx.fillText(e.miniBossTitle, pt.sx + 1, by - 5);
        ctx.fillStyle = '#fde047';
        ctx.fillText(e.miniBossTitle, pt.sx, by - 6);
      }
      ctx.fillStyle = 'rgba(8, 12, 10, 0.88)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = isMB ? '#d4a94e' : e.type === 'pillar' ? '#c084fc' : '#dc2626';
      ctx.fillRect(bx, by, Math.round(bw * ratio), bh);
    }

    // 2. Map Objective Crystal Bar
    if (state.mapObjective && state.mapObjective.active && state.mapObjective.kind === 'destroy_crystal') {
      const objGY = getTerrainHeightSim(state.mapObjective.x, state.mapObjective.y, state.mapId);
      const pt = this.projectToScreen(simToWX(state.mapObjective.x), objGY + 4.6, simToWZ(state.mapObjective.y));
      if (pt.visible) {
        const bw = 64;
        const bx = Math.round(pt.sx - bw * 0.5);
        const by = Math.round(pt.sy);
        ctx.fillStyle = 'rgba(8, 12, 16, 0.9)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
        ctx.fillStyle = '#e879f9';
        ctx.fillRect(bx, by, Math.round(bw * (1 - state.mapObjective.progress)), 5);
      }
    }

    // 3. Nameplates are now rendered via crisp HTML overlay in App.tsx (no duplicate 2D draw)

    // 4. Floating Damage & Event Numbers
    ctx.textAlign = 'center';
    for (const ft of state.floatingTexts) {
      const alpha = Math.max(0, Math.min(1, ft.life / Math.max(0.01, ft.maxLife)));
      const rise = (1 - alpha) * 1.45;
      const ftGY = getTerrainHeightSim(ft.x, ft.y, state.mapId);
      const pt = this.projectToScreen(simToWX(ft.x), ftGY + 2.2 + rise, simToWZ(ft.y));
      if (!pt.visible) continue;

      const fontSize = Math.round(13 * ft.scale);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.fillStyle = 'rgba(6, 10, 8, 0.92)';
      ctx.fillText(ft.text, pt.sx + 1.5, pt.sy + 1.5);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pt.sx, pt.sy);
      ctx.restore();
    }
  }

  public dispose(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (mat && 'map' in mat && mat.map instanceof THREE.Texture) mat.map.dispose();
          mat?.dispose();
        }
      }
    });

    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloomPass = null;
    }
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();

    if (dom.parentElement === this.container) this.container.removeChild(dom);
    if (this.overlayCanvas.parentElement === this.container) this.container.removeChild(this.overlayCanvas);
  }
}
