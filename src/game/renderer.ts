import { WORLD_CENTER_X, WORLD_CENTER_Y, WORLD_HEIGHT, WORLD_MARGIN, WORLD_WIDTH } from './config';
import {
  BossState,
  CharacterClass,
  Enemy,
  FloatingText,
  GroundDecal,
  HealDrop,
  LightningArc,
  Particle,
  PlayerState,
  Projectile,
  RemotePlayerState,
  ShockwaveEffect,
  Shrine,
  ThornZone,
  TreeObstacle,
  WorldLayout,
  XpGem,
} from './types';

// Exact generated photorealistic PBR material texture paths
const FOREST_FLOOR_TEXTURE_URL = '/src/assets/images/forest_floor_moss_1797634106000.jpg';
const ANCIENT_STONE_TEXTURE_URL = '/src/assets/images/ancient_stone_sanctum_1797634107267.jpg';

export interface RenderState {
  time: number;
  cameraX: number;
  cameraY: number;
  shakeX: number;
  shakeY: number;
  mouseScreenX: number;
  mouseScreenY: number;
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
  shockwaves: ShockwaveEffect[];
  particles: Particle[];
  decals: GroundDecal[];
  floatingTexts: FloatingText[];
  orbitalAngle: number;
}

export interface CharacterRenderParams {
  cls: CharacterClass;
  x: number;
  y: number;
  aimAngle: number;
  walkPhase: number;
  recoilLeft?: number;
  recoilRight?: number;
  bowDraw?: number;
  bowReleaseVib?: number;
  evolvedBase?: boolean;
  hitFlash?: number;
  shielded?: boolean;
  dashing?: boolean;
  scarfTrail?: Array<{ x: number; y: number }>;
  name?: string;
  hpRatio?: number;
  isLocal?: boolean;
  time: number;
}

// ============================================================================
// HIGH-FIDELITY TEXTURE & PRE-RENDERED SPRITE CACHE (60 FPS HYPERREALISM)
// ============================================================================
let forestPattern: CanvasPattern | null = null;
let stonePattern: CanvasPattern | null = null;
let fallbackGrassPattern: CanvasPattern | null = null;
let texturesInitialized = false;
let preRenderedTrees: HTMLCanvasElement[] | null = null;
const glowSpriteCache = new Map<string, HTMLCanvasElement>();
let treeShadowSprite: HTMLCanvasElement | null = null;

function getGlowSprite(innerRgba: string): HTMLCanvasElement {
  const existing = glowSpriteCache.get(innerRgba);
  if (existing) return existing;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, innerRgba);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  glowSpriteCache.set(innerRgba, c);
  return c;
}

function getTreeShadowSprite(): HTMLCanvasElement {
  if (treeShadowSprite) return treeShadowSprite;
  const size = 160;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(2, 6, 4, 0.62)');
    grad.addColorStop(0.65, 'rgba(3, 8, 5, 0.34)');
    grad.addColorStop(1, 'rgba(3, 8, 5, 0)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(size / 2, size / 2, size * 0.48, size * 0.35, 0.25, 0, Math.PI * 2);
    g.fill();
  }
  treeShadowSprite = c;
  return c;
}

function initPhotorealisticTextures(ctx: CanvasRenderingContext2D): void {
  if (texturesInitialized) return;
  texturesInitialized = true;

  const loadTiledPattern = (
    url: string,
    targetSize: number,
    darkenAlpha: number,
    onReady: (pat: CanvasPattern) => void
  ) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const tile = document.createElement('canvas');
      tile.width = targetSize;
      tile.height = targetSize;
      const tctx = tile.getContext('2d');
      if (!tctx) return;

      tctx.drawImage(img, 0, 0, targetSize, targetSize);

      // Subtle twilight color-grading pass so game silhouettes & dynamic lights pop crisply
      if (darkenAlpha > 0) {
        tctx.fillStyle = `rgba(7, 13, 10, ${darkenAlpha})`;
        tctx.fillRect(0, 0, targetSize, targetSize);
      }

      // Soft micro-seamless edge blend to remove any visible tiling seam
      const edgeGradH = tctx.createLinearGradient(0, 0, targetSize, 0);
      edgeGradH.addColorStop(0, 'rgba(8, 15, 11, 0.14)');
      edgeGradH.addColorStop(0.08, 'rgba(8, 15, 11, 0)');
      edgeGradH.addColorStop(0.92, 'rgba(8, 15, 11, 0)');
      edgeGradH.addColorStop(1, 'rgba(8, 15, 11, 0.14)');
      tctx.fillStyle = edgeGradH;
      tctx.fillRect(0, 0, targetSize, targetSize);

      const pat = ctx.createPattern(tile, 'repeat');
      if (pat) onReady(pat);
    };
    img.src = url;
  };

  loadTiledPattern(FOREST_FLOOR_TEXTURE_URL, 512, 0.36, (pat) => {
    forestPattern = pat;
  });

  loadTiledPattern(ANCIENT_STONE_TEXTURE_URL, 384, 0.24, (pat) => {
    stonePattern = pat;
  });
}

function getFallbackGrassPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (fallbackGrassPattern) return fallbackGrassPattern;
  const tile = document.createElement('canvas');
  tile.width = 256;
  tile.height = 256;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;

  tctx.fillStyle = '#121d17';
  tctx.fillRect(0, 0, 256, 256);

  let s = 9187;
  const next = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let i = 0; i < 160; i++) {
    tctx.fillStyle = next() > 0.5 ? 'rgba(34, 62, 43, 0.35)' : 'rgba(10, 18, 13, 0.45)';
    tctx.beginPath();
    tctx.arc(next() * 256, next() * 256, 4 + next() * 14, 0, Math.PI * 2);
    tctx.fill();
  }
  fallbackGrassPattern = ctx.createPattern(tile, 'repeat');
  return fallbackGrassPattern;
}

/**
 * Pré-renderiza 3 variações hiper-detalhadas de copas de árvores antigas em offscreen canvases
 * com centenas de clusters de folhagem, iluminação direcional (luz vinda do noroeste) e
 * oclusão ambiental nas camadas inferiores.
 */
function getPreRenderedTrees(): HTMLCanvasElement[] {
  if (preRenderedTrees) return preRenderedTrees;
  preRenderedTrees = [];

  const palettes = [
    { deep: '#091810', mid: '#143322', leaf: '#225236', rim: '#487f52' },
    { deep: '#0b1912', mid: '#183828', leaf: '#2a5c3e', rim: '#5b8f5c' },
    { deep: '#0a1611', mid: '#152f24', leaf: '#214b39', rim: '#43785a' },
  ];

  for (let variant = 0; variant < 3; variant++) {
    const size = 220;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (!g) continue;

    const pal = palettes[variant];
    const cx = size / 2;
    const cy = size / 2;

    let s = 12345 + variant * 7919;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    // Deep ambient occlusion under-canopy
    const ao = g.createRadialGradient(cx + 8, cy + 10, 12, cx + 6, cy + 8, 92);
    ao.addColorStop(0, 'rgba(3, 8, 5, 0.82)');
    ao.addColorStop(0.7, 'rgba(4, 10, 7, 0.45)');
    ao.addColorStop(1, 'rgba(4, 10, 7, 0)');
    g.fillStyle = ao;
    g.beginPath();
    g.arc(cx + 6, cy + 8, 92, 0, Math.PI * 2);
    g.fill();

    // 4 depth layers of organic leaf clusters with directional top-left lighting
    const layers = [
      { count: 55, rMin: 36, rMax: 74, leafR: 15, color: pal.deep, offsetX: 5, offsetY: 6 },
      { count: 65, rMin: 18, rMax: 64, leafR: 13, color: pal.mid, offsetX: 1, offsetY: 2 },
      { count: 60, rMin: 8, rMax: 52, leafR: 10.5, color: pal.leaf, offsetX: -4, offsetY: -5 },
      { count: 42, rMin: 2, rMax: 38, leafR: 7.5, color: pal.rim, offsetX: -11, offsetY: -12 },
    ];

    for (const layer of layers) {
      for (let i = 0; i < layer.count; i++) {
        const ang = rand() * Math.PI * 2;
        const dist = layer.rMin + Math.pow(rand(), 0.78) * (layer.rMax - layer.rMin);
        const lx = cx + layer.offsetX + Math.cos(ang) * dist;
        const ly = cy + layer.offsetY + Math.sin(ang) * dist;
        const lr = layer.leafR * (0.68 + rand() * 0.65);

        // Directional shading per leaf tuft
        const lg = g.createRadialGradient(lx - lr * 0.3, ly - lr * 0.3, lr * 0.1, lx, ly, lr);
        lg.addColorStop(0, layer.color);
        lg.addColorStop(1, pal.deep);
        g.fillStyle = lg;

        g.save();
        g.translate(lx, ly);
        g.rotate(ang);
        g.beginPath();
        g.ellipse(0, 0, lr * 1.15, lr * 0.78, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }

    // Subtle sunlit dappled leaf specular specks on top-left crown
    for (let i = 0; i < 28; i++) {
      const ang = Math.PI * 0.8 + rand() * Math.PI * 0.95;
      const dist = 6 + rand() * 44;
      const sx = cx - 8 + Math.cos(ang) * dist;
      const sy = cy - 10 + Math.sin(ang) * dist;
      g.fillStyle = 'rgba(182, 224, 152, 0.24)';
      g.beginPath();
      g.ellipse(sx, sy, 4.2, 2.2, ang, 0, Math.PI * 2);
      g.fill();
    }

    preRenderedTrees.push(c);
  }

  return preRenderedTrees;
}

/**
 * Desenha as 2 heroínas jogáveis (Guardiã Silvestre e Atiradora Errante) com proporções
 * femininas realistas, cabelos esvoaçantes, braços articulados e animações completas
 * de puxar/soltar flecha e disparo alternado com recuo nos revólveres.
 */
export function drawCharacterSprite(
  ctx: CanvasRenderingContext2D,
  p: CharacterRenderParams
): void {
  const { cls, x, y, aimAngle, walkPhase, time } = p;
  const stride = Math.sin(walkPhase) * 5.8;
  const bob = Math.abs(Math.sin(walkPhase)) * 2.1;
  const breathe = Math.sin(time * 3.1) * 0.65;
  const facingLeft = Math.cos(aimAngle) < 0;
  const hairSway = Math.sin(time * 4.5 + walkPhase * 0.5) * 2.4;

  ctx.save();

  // Flowing tattered crimson wool scarf trail for Gunslinger (world space)
  if (cls === 'gunslinger' && p.scarfTrail && p.scarfTrail.length > 1) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < p.scarfTrail.length - 1; i++) {
      const a = p.scarfTrail[i];
      const b = p.scarfTrail[i + 1];
      const ratio = 1 - i / p.scarfTrail.length;
      ctx.strokeStyle = `rgba(4, 8, 6, ${0.42 * ratio})`;
      ctx.lineWidth = 9 * ratio + 1.5;
      ctx.beginPath();
      ctx.moveTo(a.x + 5, a.y + 15);
      ctx.lineTo(b.x + 5, b.y + 15);
      ctx.stroke();
    }
    for (let i = 0; i < p.scarfTrail.length - 1; i++) {
      const a = p.scarfTrail[i];
      const b = p.scarfTrail[i + 1];
      const ratio = 1 - i / p.scarfTrail.length;
      ctx.strokeStyle = `rgba(132, 17, 22, ${0.95 * ratio})`;
      ctx.lineWidth = 8.4 * ratio + 1.8;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 2);
      ctx.lineTo(b.x, b.y - 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(215, 45, 48, ${0.72 * ratio})`;
      ctx.lineWidth = 3.2 * ratio + 0.6;
      ctx.beginPath();
      ctx.moveTo(a.x - 1, a.y - 3);
      ctx.lineTo(b.x - 1, b.y - 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.translate(x, y);

  // Soft grounded directional shadow (pre-baked cached glow sprite)
  const charShadow = getGlowSprite('rgba(2, 6, 4, 0.78)');
  ctx.drawImage(charShadow, -22, 6, 52, 26);

  // Scale heroines up cleanly (1.22x) so feminine features & weapon animations shine crisply
  ctx.save();
  ctx.scale(1.22, 1.22);

  // Articulated legs & laced leather riding/woodland boots
  const leftLegY = 12 + Math.max(-2.5, stride * 0.45);
  const rightLegY = 12 + Math.max(-2.5, -stride * 0.45);
  const leftLegX = -4.2 + stride * 0.36;
  const rightLegX = 4.2 - stride * 0.36;

  // Thighs / breeches
  ctx.strokeStyle = cls === 'archer' ? '#243528' : '#1f1d24';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-3.4, 5);
  ctx.lineTo(leftLegX, leftLegY - 1);
  ctx.moveTo(3.4, 5);
  ctx.lineTo(rightLegX, rightLegY - 1);
  ctx.stroke();

  // Boots with warm specular sheen
  ctx.fillStyle = cls === 'archer' ? '#362317' : '#18151c';
  ctx.beginPath();
  ctx.ellipse(leftLegX, leftLegY + 1.2, 3.6, 2.7, 0, 0, Math.PI * 2);
  ctx.ellipse(rightLegX, rightLegY + 1.2, 3.6, 2.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 240, 215, 0.2)';
  ctx.beginPath();
  ctx.ellipse(leftLegX - 0.8, leftLegY + 0.5, 1.6, 0.9, 0, 0, Math.PI * 2);
  ctx.ellipse(rightLegX - 0.8, rightLegY + 0.5, 1.6, 0.9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(0, -bob);

  const recoilL = p.recoilLeft || 0;
  const recoilR = p.recoilRight || 0;

  if (cls === 'archer') {
    // =========================================================================
    // GUARDIÃ SILVESTRE — HEROÍNA ARQUEIRA REALISTA + ANIMAÇÃO PUXANDO A FLECHA
    // =========================================================================
    const drawRaw = typeof p.bowDraw === 'number' ? p.bowDraw : 0.65;
    const releaseVib = p.bowReleaseVib || 0;
    const isNocking = drawRaw < 0.22;
    const drawFactor = isNocking ? 0 : Math.min(1, (drawRaw - 0.22) / 0.72);
    // Smooth cubic ease-out tension as she pulls the string back toward her cheek
    const pullTension = 1 - Math.pow(1 - drawFactor, 2.2);

    // 1. Back flowing emerald cape & auburn hair waves behind torso
    ctx.fillStyle = '#0f3622';
    ctx.beginPath();
    ctx.moveTo(-10, -6);
    ctx.quadraticCurveTo(0, -13, 10, -6);
    ctx.lineTo(13.5 + hairSway * 0.35, 11.5);
    ctx.quadraticCurveTo(0, 15.5, -13.5 + hairSway * 0.35, 11.5);
    ctx.closePath();
    ctx.fill();

    // Leather quiver strapped diagonally behind her back
    ctx.save();
    ctx.rotate(facingLeft ? 0.4 : -0.4);
    const qx = facingLeft ? 4.5 : -10.8;
    const qGrad = ctx.createLinearGradient(qx, -15, qx + 6, 2);
    qGrad.addColorStop(0, '#784c29');
    qGrad.addColorStop(1, '#331d0e');
    ctx.fillStyle = qGrad;
    ctx.fillRect(qx, -15, 6, 15.5);
    ctx.strokeStyle = '#e5b85c';
    ctx.lineWidth = 1.1;
    ctx.strokeRect(qx, -15, 6, 2.8);
    for (let i = 0; i < 3; i++) {
      const fx = qx + 1.3 + i * 1.7;
      ctx.strokeStyle = '#d4be96';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(fx, -15);
      ctx.lineTo(fx, -20.5);
      ctx.stroke();
      ctx.fillStyle = i === 1 ? '#f5d073' : '#a7f3d0';
      ctx.fillRect(fx - 1, -20.8, 2, 2.8);
    }
    ctx.restore();

    // 2. Sculpted feminine torso (fitted brown leather corset + cinched waist + emerald tunic skirt)
    // Lower flared emerald woodland skirt
    const skirtGrad = ctx.createLinearGradient(-10, 2, 11, 12);
    skirtGrad.addColorStop(0, '#277a50');
    skirtGrad.addColorStop(0.55, '#154d31');
    skirtGrad.addColorStop(1, '#092416');
    ctx.fillStyle = skirtGrad;
    ctx.beginPath();
    ctx.moveTo(-6.2, 1.5);
    ctx.lineTo(6.2, 1.5);
    ctx.lineTo(10.8, 10.8);
    ctx.quadraticCurveTo(0, 13.5, -10.8, 10.8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e5b85c';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-9.6, 10);
    ctx.quadraticCurveTo(0, 12.6, 9.6, 10);
    ctx.stroke();

    // Fitted leather bodice & sculpted waist
    const bodiceGrad = ctx.createLinearGradient(-8, -8, 8, 3);
    bodiceGrad.addColorStop(0, '#5c3c24');
    bodiceGrad.addColorStop(0.5, '#3b2415');
    bodiceGrad.addColorStop(1, '#20130b');
    ctx.fillStyle = bodiceGrad;
    ctx.beginPath();
    ctx.moveTo(-8.2, -6.5 + breathe * 0.3);
    ctx.quadraticCurveTo(0, -9.2, 8.2, -6.5 + breathe * 0.3);
    ctx.lineTo(5.8, 1.8);
    ctx.lineTo(-5.8, 1.8);
    ctx.closePath();
    ctx.fill();

    // Draped embroidered emerald shoulder shawl & golden leaf brooch
    const shawlGrad = ctx.createLinearGradient(-10, -8, 10, -1);
    shawlGrad.addColorStop(0, '#2f8f5f');
    shawlGrad.addColorStop(1, '#12422a');
    ctx.fillStyle = shawlGrad;
    ctx.beginPath();
    ctx.moveTo(-9.8, -6.2);
    ctx.quadraticCurveTo(0, -10.5, 9.8, -6.2);
    ctx.lineTo(8.5, -0.5);
    ctx.quadraticCurveTo(0, -2.2, -8.5, -0.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e5b85c';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Golden leaf clasp at neckline
    ctx.fillStyle = '#f5d073';
    ctx.beginPath();
    ctx.ellipse(-1.4, -5.6, 1.9, 1.1, -0.35, 0, Math.PI * 2);
    ctx.ellipse(1.4, -5.6, 1.9, 1.1, 0.35, 0, Math.PI * 2);
    ctx.fill();

    // Cinched waist belt
    ctx.fillStyle = '#472a16';
    ctx.fillRect(-6.1, 0.2, 12.2, 2.2);
    ctx.fillStyle = '#e5b85c';
    ctx.fillRect(-1.5, -0.1, 3, 2.7);

    // 3. Sculpted Female Head, Realistic Face & Flowing Auburn Braids
    // Neck
    ctx.fillStyle = '#d9a480';
    ctx.fillRect(-2.1, -9.2, 4.2, 3.2);

    // Back hair volume flowing down shoulders
    const backHairGrad = ctx.createLinearGradient(-8, -17, 8, -2);
    backHairGrad.addColorStop(0, '#7c341d');
    backHairGrad.addColorStop(0.55, '#522011');
    backHairGrad.addColorStop(1, '#2e1008');
    ctx.fillStyle = backHairGrad;
    ctx.beginPath();
    ctx.ellipse(facingLeft ? 2.2 : -2.2, -11.5, 7.6, 8.2, facingLeft ? -0.18 : 0.18, 0, Math.PI * 2);
    ctx.fill();

    // Emerald hood resting softly behind her crown
    ctx.fillStyle = '#154b30';
    ctx.beginPath();
    ctx.arc(0, -13, 8.4, Math.PI * 0.92, Math.PI * 2.08);
    ctx.strokeStyle = '#d9a441';
    ctx.lineWidth = 1.1;
    ctx.fill();
    ctx.stroke();

    // Sculpted feminine face (tapered chin & cheekbones)
    const skinGrad = ctx.createRadialGradient(-2, -15, 1, 0, -12.5, 7.8);
    skinGrad.addColorStop(0, '#fde5cd');
    skinGrad.addColorStop(0.68, '#dfa985');
    skinGrad.addColorStop(1, '#9c6848');
    ctx.fillStyle = skinGrad;
    ctx.beginPath();
    ctx.moveTo(-5.8, -14.2);
    ctx.quadraticCurveTo(-6.2, -10.2, -3.5, -8.2);
    ctx.quadraticCurveTo(0, -6.8, 3.5, -8.2);
    ctx.quadraticCurveTo(6.2, -10.2, 5.8, -14.2);
    ctx.arc(0, -14.2, 5.8, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();

    // Subtle feminine facial features oriented toward aimAngle
    const ex = Math.cos(aimAngle) * 1.9;
    const ey = Math.sin(aimAngle) * 1.0;

    // Soft cheek warmth
    ctx.fillStyle = 'rgba(219, 112, 108, 0.22)';
    ctx.beginPath();
    ctx.ellipse(ex - 3.1, -11.1 + ey, 1.5, 0.9, 0, 0, Math.PI * 2);
    ctx.ellipse(ex + 3.1, -11.1 + ey, 1.5, 0.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Expressive feminine emerald eyes with dark upper lash line & white catchlight
    ctx.strokeStyle = '#2b1610';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(ex - 2.2, -12.4 + ey, 1.35, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ex + 2.2, -12.4 + ey, 1.35, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();

    ctx.fillStyle = '#1f5e43';
    ctx.beginPath();
    ctx.arc(ex - 2.2, -12.2 + ey, 1.05, 0, Math.PI * 2);
    ctx.arc(ex + 2.2, -12.2 + ey, 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2.5, -12.5 + ey, 0.4, 0, Math.PI * 2);
    ctx.arc(ex + 1.9, -12.5 + ey, 0.4, 0, Math.PI * 2);
    ctx.fill();

    // Delicate rose-tinted lips
    ctx.fillStyle = '#b96560';
    ctx.beginPath();
    ctx.ellipse(ex, -9.2 + ey, 1.35, 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Auburn hair crown, sweeping fringe & twin feminine braids draping over chest
    const hairTopGrad = ctx.createLinearGradient(-6, -20, 6, -12);
    hairTopGrad.addColorStop(0, '#a14828');
    hairTopGrad.addColorStop(0.55, '#6e2c16');
    hairTopGrad.addColorStop(1, '#3d150a');
    ctx.fillStyle = hairTopGrad;
    ctx.beginPath();
    ctx.arc(0, -14.8, 6.5, Math.PI * 0.95, Math.PI * 2.05);
    ctx.quadraticCurveTo(3.5, -15.2, 0, -16.8);
    ctx.quadraticCurveTo(-3.5, -15.2, -6.5, -14.8);
    ctx.closePath();
    ctx.fill();

    // Left & Right braided auburn hair locks swaying gently
    const drawBraid = (bx: number, swayDir: number) => {
      ctx.strokeStyle = '#6e2c16';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, -13);
      ctx.quadraticCurveTo(bx + swayDir * 1.4, -7, bx + hairSway * 0.3, -1.5);
      ctx.stroke();
      // Gold hair tie + highlight segments
      ctx.strokeStyle = '#b55632';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([1.6, 1.6]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#f5d073';
      ctx.fillRect(bx + hairSway * 0.28 - 1.1, -2.5, 2.2, 1.2);
    };
    drawBraid(-5.6, -1);
    drawBraid(5.6, 1);

    // 4. ARTICULATED ARMS + REALISTIC RECURVE BOW DRAWING & RELEASE ANIMATION
    ctx.save();
    ctx.translate(0, -3.5);
    ctx.rotate(aimAngle);

    // Bow limb flex under draw tension!
    const bowFlex = pullTension * 3.6;
    const tipX = 15.5 - bowFlex;
    const tipY = 17.5 - bowFlex * 0.25;
    const gripX = 22.5 - bowFlex * 0.35;

    // String nock X position: pulls far backward (toward her cheek) during draw, snaps + vibrates on release!
    const vibOffset = releaseVib > 0 ? Math.sin(time * 85) * releaseVib * 4.2 : 0;
    const stringMidX = isNocking
      ? 14.5 + vibOffset
      : 14.5 - pullTension * 13.5 + vibOffset;

    // Drawing hand position (Right Arm): reaches toward quiver when nocking, pulls back along string when drawing!
    let drawHandX: number;
    let drawHandY: number;
    if (isNocking) {
      const nockT = drawRaw / 0.22; // 0 -> 1
      drawHandX = -6 + nockT * 20;
      drawHandY = -7.5 + nockT * 7.5;
    } else {
      drawHandX = stringMidX - 1;
      drawHandY = 0.8;
    }
    const drawElbowX = Math.min(-3, drawHandX - 5.5);
    const drawElbowY = 7.5 + pullTension * 3.2;

    // Left Arm (Bow-holding extended arm from left shoulder -> bow grip)
    ctx.strokeStyle = '#195437'; // Emerald sleeve
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -7.2);
    ctx.lineTo(11, -5.2);
    ctx.stroke();
    ctx.strokeStyle = '#5c3a22'; // Leather archery bracer forearm
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(11, -5.2);
    ctx.lineTo(gripX - 1, -0.5);
    ctx.stroke();
    // Left gloved hand gripping bow riser
    ctx.fillStyle = '#422817';
    ctx.beginPath();
    ctx.arc(gripX - 0.8, 0, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // Taut flexing bowstring
    ctx.strokeStyle = p.evolvedBase ? '#bae6fd' : 'rgba(241, 245, 249, 0.9)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(tipX, -tipY);
    ctx.lineTo(stringMidX, 0);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Sculpted Yew Wood Recurve Bow (visibly bends as pullTension increases!)
    ctx.strokeStyle = p.evolvedBase ? '#0284c7' : '#573317';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tipX, -tipY);
    ctx.bezierCurveTo(gripX + 4.5, -11.5, gripX + 4.5, 11.5, tipX, tipY);
    ctx.stroke();

    // Warm sunlit wood grain / ethereal rim highlight
    ctx.strokeStyle = p.evolvedBase ? '#7dd3fc' : '#d6a15c';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(tipX + 0.5, -tipY + 0.5);
    ctx.bezierCurveTo(gripX + 3.8, -11, gripX + 3.8, 11, tipX + 0.5, tipY - 0.5);
    ctx.stroke();

    // Leather-wrapped bow riser grip
    ctx.strokeStyle = '#f5d073';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(gripX + 0.8, -3.5);
    ctx.lineTo(gripX + 0.8, 3.5);
    ctx.stroke();

    // Arrow visible once drawn out of quiver (slides smoothly backward as she pulls!)
    if (drawRaw > 0.08) {
      const arrowTailX = isNocking ? drawHandX : stringMidX;
      const arrowHeadX = arrowTailX + 24.5;
      const arrowY = isNocking ? drawHandY * 0.45 : 0;

      // Wooden / Ethereal shaft
      ctx.strokeStyle = p.evolvedBase ? '#e0f2fe' : '#e5c17b';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(arrowTailX, arrowY);
      ctx.lineTo(arrowHeadX, arrowY);
      ctx.stroke();

      // Feathered arrow fletching near drawing fingers
      ctx.strokeStyle = p.evolvedBase ? '#38bdf8' : '#34d399';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(arrowTailX + 1, arrowY);
      ctx.lineTo(arrowTailX - 2.5, arrowY - 2.6);
      ctx.moveTo(arrowTailX + 1, arrowY);
      ctx.lineTo(arrowTailX - 2.5, arrowY + 2.6);
      ctx.stroke();

      // Broadhead arrow tip + subtle charging glint at full draw
      ctx.fillStyle = p.evolvedBase ? '#38bdf8' : '#34d399';
      ctx.beginPath();
      ctx.moveTo(arrowHeadX + 4.5, arrowY);
      ctx.lineTo(arrowHeadX - 1.8, arrowY - 3.2);
      ctx.lineTo(arrowHeadX - 1.8, arrowY + 3.2);
      ctx.closePath();
      ctx.fill();

      if (pullTension > 0.65) {
        const chargeSpr = getGlowSprite(
          p.evolvedBase ? 'rgba(56, 189, 248, 0.85)' : 'rgba(110, 231, 183, 0.78)'
        );
        const cr = (pullTension - 0.65) * 28;
        ctx.drawImage(chargeSpr, arrowHeadX + 2 - cr, arrowY - cr, cr * 2, cr * 2);
      }
    }

    // Right Arm (Articulated Drawing Arm pulling the string back!)
    ctx.strokeStyle = '#195437'; // Upper sleeve
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(-1, 7.2);
    ctx.lineTo(drawElbowX, drawElbowY);
    ctx.stroke();
    ctx.strokeStyle = '#5c3a22'; // Leather forearm
    ctx.lineWidth = 3.1;
    ctx.beginPath();
    ctx.moveTo(drawElbowX, drawElbowY);
    ctx.lineTo(drawHandX, drawHandY);
    ctx.stroke();
    // Drawing gloved fingers pinching the bowstring
    ctx.fillStyle = '#472a18';
    ctx.beginPath();
    ctx.arc(drawHandX, drawHandY, 2.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  } else {
    // =========================================================================
    // ATIRADORA ERRANTE — HEROÍNA PISTOLEIRA REALISTA + ANIMAÇÃO DE TIRO DUPLO
    // =========================================================================
    const torsoTwist = (recoilR - recoilL) * 0.14;

    // 1. Flowing dark leather duster coat tails swaying behind legs
    const coatBackGrad = ctx.createLinearGradient(-11, -6, 12, 13);
    coatBackGrad.addColorStop(0, '#3d3742');
    coatBackGrad.addColorStop(0.5, '#221e26');
    coatBackGrad.addColorStop(1, '#0d0b10');
    ctx.fillStyle = coatBackGrad;
    ctx.beginPath();
    ctx.moveTo(-9.5, -5.5);
    ctx.lineTo(9.5, -5.5);
    ctx.lineTo(13 + hairSway * 0.3, 12.2);
    ctx.lineTo(3.8, 9.6);
    ctx.lineTo(0, 12.4);
    ctx.lineTo(-3.8, 9.6);
    ctx.lineTo(-13 + hairSway * 0.3, 12.2);
    ctx.closePath();
    ctx.fill();

    // 2. Fitted feminine dark leather jacket torso & cinched gunbelt
    ctx.save();
    ctx.rotate(torsoTwist);

    const jacketGrad = ctx.createLinearGradient(-9, -8, 9, 4);
    jacketGrad.addColorStop(0, '#4f4854');
    jacketGrad.addColorStop(0.5, '#2b2630');
    jacketGrad.addColorStop(1, '#141118');
    ctx.fillStyle = jacketGrad;
    ctx.beginPath();
    ctx.moveTo(-8.8, -6.5 + breathe * 0.3);
    ctx.lineTo(8.8, -6.5 + breathe * 0.3);
    ctx.lineTo(6.2, 2.5);
    ctx.lineTo(-6.2, 2.5);
    ctx.closePath();
    ctx.fill();

    // Sculpted jacket lapels & subtle silver stud rivets
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-6.2, -5.5);
    ctx.lineTo(-1.8, 1.5);
    ctx.moveTo(6.2, -5.5);
    ctx.lineTo(1.8, 1.5);
    ctx.stroke();

    // Leather gunbelt with brass buckle & ammo cartridges
    ctx.fillStyle = '#4a2c18';
    ctx.fillRect(-6.8, 1.2, 13.6, 2.8);
    ctx.fillStyle = '#f5c451';
    ctx.fillRect(-2.0, 0.9, 4.0, 3.4);
    ctx.fillStyle = '#29170b';
    ctx.fillRect(-1.0, 1.6, 2.0, 2.0);

    // Layered crimson woven scarf around neck
    const scarfGrad = ctx.createLinearGradient(-9, -8.5, 9, -2.5);
    scarfGrad.addColorStop(0, '#dc2626');
    scarfGrad.addColorStop(0.6, '#991b1b');
    scarfGrad.addColorStop(1, '#580d11');
    ctx.fillStyle = scarfGrad;
    ctx.beginPath();
    ctx.ellipse(0, -6.2, 9.2, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Flowing Long Dark Chestnut Female Hair cascading out under hat
    const hairFlowGrad = ctx.createLinearGradient(-9, -15, 9, 1);
    hairFlowGrad.addColorStop(0, '#3a2219');
    hairFlowGrad.addColorStop(0.6, '#21120d');
    hairFlowGrad.addColorStop(1, '#100806');
    ctx.fillStyle = hairFlowGrad;
    ctx.beginPath();
    ctx.moveTo(-7.2, -14.5);
    ctx.quadraticCurveTo(-10.5 + hairSway * 0.4, -7.5, -8.2 + hairSway * 0.65, -0.5);
    ctx.lineTo(-3.2, -5.5);
    ctx.lineTo(3.2, -5.5);
    ctx.lineTo(8.2 + hairSway * 0.65, -0.5);
    ctx.quadraticCurveTo(10.5 + hairSway * 0.4, -7.5, 7.2, -14.5);
    ctx.closePath();
    ctx.fill();

    // Sculpted feminine face
    const faceGrad = ctx.createRadialGradient(-1.8, -14.5, 1, 0, -12, 7.5);
    faceGrad.addColorStop(0, '#f8d7b8');
    faceGrad.addColorStop(0.68, '#d49f7b');
    faceGrad.addColorStop(1, '#85583c');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.moveTo(-5.5, -14);
    ctx.quadraticCurveTo(-5.8, -10.2, -3.2, -8.4);
    ctx.quadraticCurveTo(0, -7.1, 3.2, -8.4);
    ctx.quadraticCurveTo(5.8, -10.2, 5.5, -14);
    ctx.arc(0, -14, 5.5, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();

    // Determined feminine eyes + lash curve + warm rose lips
    const ex = Math.cos(aimAngle) * 1.9;
    const ey = Math.sin(aimAngle) * 0.9;
    ctx.strokeStyle = '#1c1210';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(ex - 3.5, -12.8 + ey);
    ctx.lineTo(ex - 1.1, -12.2 + ey);
    ctx.moveTo(ex + 3.5, -12.8 + ey);
    ctx.lineTo(ex + 1.1, -12.2 + ey);
    ctx.stroke();

    ctx.fillStyle = '#291a16';
    ctx.beginPath();
    ctx.arc(ex - 2.1, -11.9 + ey, 1.0, 0, Math.PI * 2);
    ctx.arc(ex + 2.1, -11.9 + ey, 1.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2.4, -12.2 + ey, 0.38, 0, Math.PI * 2);
    ctx.arc(ex + 1.8, -12.2 + ey, 0.38, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#b35756';
    ctx.beginPath();
    ctx.ellipse(ex, -9.3 + ey, 1.35, 0.52, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wide-brimmed weathered dark leather hat with gold buckle
    const brimGrad = ctx.createLinearGradient(-16, -18, 16, -13);
    brimGrad.addColorStop(0, '#49424f');
    brimGrad.addColorStop(0.45, '#25212b');
    brimGrad.addColorStop(1, '#0e0c12');
    ctx.fillStyle = brimGrad;
    ctx.beginPath();
    ctx.ellipse(0, -15.6, 16.5, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(235, 218, 194, 0.28)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(0, -15.7, 16, 4.8, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();

    const crownGrad = ctx.createLinearGradient(-8, -25, 8, -16);
    crownGrad.addColorStop(0, '#413a48');
    crownGrad.addColorStop(1, '#17141d');
    ctx.fillStyle = crownGrad;
    ctx.beginPath();
    ctx.moveTo(-8.2, -16);
    ctx.lineTo(-6.2, -24.5);
    ctx.quadraticCurveTo(0, -26.4, 6.2, -24.5);
    ctx.lineTo(8.2, -16);
    ctx.closePath();
    ctx.fill();

    // Crimson hatband + weathered brass buckle
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(-7.6, -18.2, 15.2, 2.3);
    ctx.fillStyle = '#f5c451';
    ctx.fillRect(-2.1, -18.8, 4.2, 3.3);
    ctx.fillStyle = '#2d1c10';
    ctx.fillRect(-1.0, -18.0, 2.0, 1.7);

    // Warm muzzle light reflection on hat brim when firing!
    const muzzleGlowAmt = Math.max(recoilL, recoilR);
    if (muzzleGlowAmt > 0.35) {
      ctx.strokeStyle = `rgba(253, 186, 116, ${muzzleGlowAmt * 0.55})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -15.2, 16.2, 5.0, 0, 0, Math.PI);
      ctx.stroke();
    }

    ctx.restore();

    // 4. ARTICULATED DUAL ARMS & ALTERNATING SILVER REVOLVERS WITH KINETIC RECOIL
    ctx.save();
    ctx.translate(0, -3.2);
    ctx.rotate(aimAngle);

    const drawRevolverArm = (sideY: number, recoil: number) => {
      const sideSign = sideY < 0 ? -1 : 1;
      const kickBack = recoil * 6.2;
      const kickAngle = sideSign * recoil * 0.24; // Crisp muzzle-climb kick on fire!

      const handX = 13.5 - kickBack;
      const handY = sideY;
      const elbowX = 4.5 - kickBack * 0.45;
      const elbowY = sideY * 1.05;

      // Dark leather sleeve + gloved wrist reaching to revolver grip
      ctx.strokeStyle = '#2b2630';
      ctx.lineWidth = 3.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, sideSign * 7.5);
      ctx.lineTo(elbowX, elbowY);
      ctx.stroke();

      ctx.strokeStyle = '#3b3340';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(elbowX, elbowY);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      // Gloved hand gripping revolver
      ctx.fillStyle = '#241b19';
      ctx.beginPath();
      ctx.arc(handX, handY, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Engraved Brushed-Silver Revolver pivoting slightly with shot recoil
      ctx.save();
      ctx.translate(handX, handY);
      ctx.rotate(kickAngle);

      // Walnut grip
      ctx.fillStyle = '#5c3319';
      ctx.fillRect(-2.4, -1.6, 5, 3.2);

      // Gleaming metallic barrel
      const steelGrad = ctx.createLinearGradient(1, -2.3, 1, 2.3);
      if (p.evolvedBase) {
        steelGrad.addColorStop(0, '#fef08a');
        steelGrad.addColorStop(0.5, '#f97316');
        steelGrad.addColorStop(1, '#7c2d12');
      } else {
        steelGrad.addColorStop(0, '#ffffff');
        steelGrad.addColorStop(0.45, '#cbd5e1');
        steelGrad.addColorStop(1, '#475569');
      }
      ctx.fillStyle = steelGrad;
      ctx.fillRect(1.5, -2.1, 14.5, 4.0);

      // Fluted cylinder
      ctx.fillStyle = '#334155';
      ctx.fillRect(3.2, -2.6, 4.0, 5.0);
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillRect(3.6, -1.9, 3.2, 1.1);

      // Crisp starburst volumetric muzzle flash on shot!
      if (recoil > 0.38) {
        const flashScale = (recoil - 0.38) / 0.62;
        const flashSpr = getGlowSprite(
          p.evolvedBase ? 'rgba(251, 146, 60, 0.95)' : 'rgba(254, 240, 138, 0.92)'
        );
        const fr = (p.evolvedBase ? 20 : 14) * (0.7 + flashScale * 0.5);
        ctx.drawImage(flashSpr, 17 - fr, -fr, fr * 2, fr * 2);

        // Sharp incandescent cross-star flash core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(20, -4.5 * flashScale);
        ctx.lineTo(19, -1.2);
        ctx.lineTo(27 * (0.75 + flashScale * 0.3), 0);
        ctx.lineTo(19, 1.2);
        ctx.lineTo(20, 4.5 * flashScale);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    };

    drawRevolverArm(-10.2, recoilL);
    drawRevolverArm(10.2, recoilR);
    ctx.restore();
  }

  // Hit flash rim
  if (p.hitFlash && p.hitFlash > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.62, p.hitFlash * 2.4)})`;
    ctx.beginPath();
    ctx.arc(0, -5, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore(); // End bob
  ctx.restore(); // End 1.22x scale

  // Protective golden translucent arcane dome while choosing level-up cards
  if (p.shielded) {
    const pulse = 0.68 + Math.sin(time * 7) * 0.16;
    ctx.save();
    ctx.fillStyle = 'rgba(245, 208, 115, 0.14)';
    ctx.strokeStyle = `rgba(253, 224, 71, ${pulse})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + time * 0.6;
      const hx = Math.cos(a) * 34;
      const hy = Math.sin(a) * 34 - 5;
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Crisp Name & HP bar
  if (p.name) {
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(4, 8, 6, 0.88)';
    ctx.fillText(p.name, 1, -41);
    ctx.fillStyle = p.isLocal ? '#f5d073' : '#93c5fd';
    ctx.fillText(p.name, 0, -42);

    if (typeof p.hpRatio === 'number') {
      const bw = 40;
      const bh = 4.4;
      ctx.fillStyle = 'rgba(6, 10, 8, 0.88)';
      ctx.fillRect(-bw / 2 - 1, 23, bw + 2, bh + 2);
      ctx.fillStyle = p.hpRatio > 0.35 ? '#34d399' : '#ef4444';
      ctx.fillRect(-bw / 2, 24, bw * Math.max(0, Math.min(1, p.hpRatio)), bh);
    }
  }

  ctx.restore();
}

function drawShrine(ctx: CanvasRenderingContext2D, shrine: Shrine, time: number): void {
  const ready = shrine.cooldown <= 0 && shrine.energy > 0;
  const pulse = 0.78 + Math.sin(time * 3.1 + shrine.pulsePhase) * 0.22;

  ctx.save();
  ctx.translate(shrine.x, shrine.y);

  // Outer emerald volumetric aura
  if (ready) {
    const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, shrine.radius + 14);
    grad.addColorStop(0, `rgba(52, 211, 153, ${0.38 * pulse})`);
    grad.addColorStop(0.55, `rgba(16, 185, 129, ${0.16 * pulse})`);
    grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, shrine.radius + 14, 0, Math.PI * 2);
    ctx.fill();

    // Slowly rotating etched rune halo
    ctx.strokeStyle = `rgba(167, 243, 208, ${0.7 * pulse})`;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, shrine.radius - 4, time * 0.32, time * 0.32 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.26)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, shrine.radius - 4, 0, Math.PI * 2);
    ctx.stroke();

    const pct = 1 - Math.max(0, shrine.cooldown) / shrine.maxCooldown;
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, shrine.radius - 4, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
    ctx.stroke();
  }

  // Directional ground shadow of stone altar
  const sGrad = ctx.createRadialGradient(8, 12, 6, 8, 12, 34);
  sGrad.addColorStop(0, 'rgba(2, 6, 4, 0.72)');
  sGrad.addColorStop(1, 'rgba(2, 6, 4, 0)');
  ctx.fillStyle = sGrad;
  ctx.beginPath();
  ctx.ellipse(8, 12, 32, 20, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Sculpted octagonal stone basin using real stone pattern if loaded
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(a) * 26;
    const py = Math.sin(a) * 22;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = stonePattern || '#39453e';
  ctx.fill();
  // Beveled stone highlight
  ctx.strokeStyle = 'rgba(209, 224, 214, 0.38)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Luminous sacred water basin inside
  const waterGrad = ctx.createRadialGradient(-3, -4, 2, 0, 0, 16);
  if (ready) {
    waterGrad.addColorStop(0, '#a7f3d0');
    waterGrad.addColorStop(0.5, '#059669');
    waterGrad.addColorStop(1, '#022c22');
  } else {
    waterGrad.addColorStop(0, '#334155');
    waterGrad.addColorStop(1, '#0f172a');
  }
  ctx.fillStyle = waterGrad;
  ctx.beginPath();
  ctx.arc(0, -1, 14.5, 0, Math.PI * 2);
  ctx.fill();

  // Animated water ripple ring
  if (ready) {
    const rip = ((time * 0.7 + shrine.pulsePhase) % 1) * 14;
    ctx.strokeStyle = `rgba(167, 243, 208, ${0.65 * (1 - rip / 14)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, -1, rip, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Multi-faceted floating emerald crystal with specular sheen
  const bob = Math.sin(time * 3.8 + shrine.pulsePhase) * 3.2;
  ctx.save();
  ctx.translate(0, -8 + bob);
  // Left lit facet
  ctx.fillStyle = ready ? '#a7f3d0' : '#94a3b8';
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(0, 11);
  ctx.lineTo(-7.5, -1);
  ctx.closePath();
  ctx.fill();
  // Right shaded facet
  ctx.fillStyle = ready ? '#10b981' : '#475569';
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(7.5, -1);
  ctx.lineTo(0, 11);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  if (ready) {
    const ePct = shrine.energy / shrine.maxEnergy;
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 30, -Math.PI / 2, -Math.PI / 2 + ePct * Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`${Math.ceil(shrine.cooldown)}s`, 0, 36);
  }

  ctx.restore();
}

function drawTree(ctx: CanvasRenderingContext2D, tree: TreeObstacle, time: number): void {
  const sway = Math.sin(time * 1.15 + tree.swayOffset) * 2.2;
  const sprites = getPreRenderedTrees();
  const sprite = sprites[tree.variant % sprites.length];
  const shadow = getTreeShadowSprite();

  ctx.save();
  ctx.translate(tree.x, tree.y);

  // Pre-baked soft elongated directional canopy shadow (zero gradient allocations!)
  const shSize = tree.canopyRadius * 2.55;
  ctx.drawImage(shadow, 18 - shSize / 2, 22 - shSize / 2, shSize, shSize);

  // Gnarled root bark base
  ctx.fillStyle = '#332419';
  ctx.beginPath();
  ctx.arc(0, 0, tree.trunkRadius, 0, Math.PI * 2);
  ctx.fill();

  // Draw pre-rendered photorealistic layered foliage sprite
  if (sprite) {
    const drawSize = tree.canopyRadius * 2.45;
    ctx.drawImage(
      sprite,
      -drawSize / 2 + sway,
      -drawSize / 2 - 10,
      drawSize,
      drawSize
    );
  }

  ctx.restore();
}

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, time: number): void {
  ctx.save();
  ctx.translate(e.x, e.y);

  const flash = e.hitFlash > 0;
  const bob = Math.sin(e.animPhase) * 2.2;
  const facing = e.vx < -3 ? -1 : 1;
  const moveTilt = Math.max(-0.16, Math.min(0.16, e.vy * 0.0012));

  // Pre-baked grounded soft contact shadow (zero per-frame gradient allocations)
  const enShadow = getGlowSprite('rgba(2, 5, 4, 0.72)');
  ctx.drawImage(
    enShadow,
    3 - e.radius * 1.25,
    e.radius * 0.68 - e.radius * 0.56,
    e.radius * 2.5,
    e.radius * 1.12
  );

  if (e.type === 'stalker') {
    // Rastejador das Sombras — predatory 8-legged shadow arachnid-fiend with segmented glossy carapace & fangs
    ctx.save();
    ctx.scale(facing, 1);
    ctx.rotate(moveTilt);

    const stride = e.animPhase * 2.5;

    // 8 articulated 2-jointed chitinous razor legs (4 back/upper, 4 front/lower)
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 4; i++) {
        const phase = stride + i * 1.35 + (side === 1 ? Math.PI : 0);
        const swing = Math.sin(phase) * 4.2;
        const lift = Math.max(0, Math.cos(phase)) * 2.4;
        const anchorX = -6 + i * 4.4;
        const anchorY = side * 4.2 + bob * 0.3;
        const kneeX = anchorX + (i - 1.5) * 3.8 + swing * 0.45;
        const kneeY = side * (12.5 + (i === 1 || i === 2 ? 2.5 : 0)) - lift;
        const footX = kneeX + (i - 1.5) * 3.4 + swing;
        const footY = side * (18.2 + (i === 1 || i === 2 ? 2.4 : 0)) - lift * 0.35;

        // Dark chitin leg stroke
        ctx.strokeStyle = flash ? '#ffffff' : '#0f0c18';
        ctx.lineWidth = 3.1;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(anchorX, anchorY);
        ctx.lineTo(kneeX, kneeY);
        ctx.lineTo(footX, footY);
        ctx.stroke();

        // Rim-lit purple-slate chitin edge along femur & tibia
        if (!flash) {
          ctx.strokeStyle = '#3d3058';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(anchorX, anchorY - 0.5);
          ctx.lineTo(kneeX, kneeY - 0.5);
          ctx.stroke();

          // Articulated knee joint glint
          ctx.fillStyle = '#6d5894';
          ctx.beginPath();
          ctx.arc(kneeX, kneeY, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Rear segmented muscular abdomen (offset behind head)
    const abY = -1.5 + bob * 0.45;
    ctx.fillStyle = flash ? '#ffffff' : '#141020';
    ctx.beginPath();
    ctx.ellipse(-6.5, abY, 10.5, 8.2, -0.1, 0, Math.PI * 2);
    ctx.fill();

    if (!flash) {
      // Ribbed armored carapace plates on abdomen
      ctx.fillStyle = '#251c38';
      ctx.beginPath();
      ctx.ellipse(-7, abY - 1.4, 8.8, 5.8, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Carapace segment grooves & dorsal shadow spines
      ctx.strokeStyle = '#090710';
      ctx.lineWidth = 1.4;
      for (let s = -1; s <= 1; s++) {
        ctx.beginPath();
        ctx.arc(-6.5 + s * 3.4, abY, 6.2, -1.1, 1.1);
        ctx.stroke();
      }
      ctx.fillStyle = '#3b2d56';
      ctx.beginPath();
      ctx.moveTo(-14, abY - 2);
      ctx.lineTo(-19, abY - 5);
      ctx.lineTo(-12.5, abY + 1);
      ctx.closePath();
      ctx.fill();

      // Wet moonlit chitin specular highlight
      ctx.fillStyle = 'rgba(216, 180, 254, 0.28)';
      ctx.beginPath();
      ctx.ellipse(-7.5, abY - 4.2, 4.6, 1.7, -0.18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hunched armored cephalothorax (head & thorax facing right in local flipped space)
    ctx.fillStyle = flash ? '#ffffff' : '#1c152b';
    ctx.beginPath();
    ctx.ellipse(5.8, -1.2 + bob * 0.35, 7.6, 6.6, 0.08, 0, Math.PI * 2);
    ctx.fill();

    if (!flash) {
      ctx.fillStyle = '#33264d';
      ctx.beginPath();
      ctx.ellipse(5.2, -3 + bob * 0.35, 5.4, 3.6, 0.05, 0, Math.PI * 2);
      ctx.fill();

      // Brow carapace ridge
      ctx.strokeStyle = '#5c4782';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(6.5, -1.8 + bob * 0.35, 5.2, -1.2, 0.5);
      ctx.stroke();
    }

    // Flexing curved serrated mandibles / venomous fangs
    const snap = Math.sin(e.animPhase * 3.2) * 1.6;
    ctx.strokeStyle = flash ? '#ffffff' : '#0b0812';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(11.5, -3.5 + bob * 0.35);
    ctx.quadraticCurveTo(16.5, -5.5 - snap, 18.2, -1.2 - snap * 0.4);
    ctx.moveTo(11.5, 1.2 + bob * 0.35);
    ctx.quadraticCurveTo(16.5, 3.5 + snap, 18.2, -0.3 + snap * 0.4);
    ctx.stroke();

    if (!flash) {
      // Ivory-crimson venom fang tips
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(15.5, -3.8 - snap * 0.6);
      ctx.lineTo(18.2, -1.2 - snap * 0.4);
      ctx.moveTo(15.5, 1.8 + snap * 0.6);
      ctx.lineTo(18.2, -0.3 + snap * 0.4);
      ctx.stroke();
    }

    // Cached glowing amber predator eye halo + 6 arachnid ocelli
    const eyeGlow = getGlowSprite('rgba(251, 191, 36, 0.52)');
    ctx.drawImage(eyeGlow, 3, -11.5 + bob * 0.35, 17, 17);

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.ellipse(10.6, -3.4 + bob * 0.35, 2.0, 1.4, -0.25, 0, Math.PI * 2);
    ctx.ellipse(10.6, 0.4 + bob * 0.35, 2.0, 1.4, 0.25, 0, Math.PI * 2);
    ctx.fill();
    // Secondary smaller arachnid eyes
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(8.1, -5.2 + bob * 0.35, 1.05, 0, Math.PI * 2);
    ctx.arc(8.1, 2.2 + bob * 0.35, 1.05, 0, Math.PI * 2);
    ctx.arc(12.2, -1.5 + bob * 0.35, 0.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  } else if (e.type === 'golem') {
    // Brutamonte de Pedra — massive sculpted mossy granite colossus with swinging boulder fists & magma heart
    ctx.save();
    ctx.scale(facing, 1);

    const gait = Math.sin(e.animPhase * 0.85);
    const stomp = Math.abs(gait) * -2.6;
    const armSwing = gait * 6.5;

    // Helper for textured granite stone blocks with dark bevel & moonlit facet
    const fillGranitePath = (
      drawPath: () => void,
      tintAlpha = 0.28,
      litTop = true
    ) => {
      drawPath();
      ctx.fillStyle = flash ? '#ffffff' : stonePattern || '#4c5751';
      ctx.fill();
      if (!flash) {
        ctx.fillStyle = `rgba(18, 25, 21, ${tintAlpha})`;
        ctx.fill();
        if (litTop) {
          ctx.save();
          ctx.clip();
          ctx.fillStyle = 'rgba(215, 232, 222, 0.16)';
          ctx.fillRect(-38, -42, 76, 22);
          ctx.fillStyle = 'rgba(4, 8, 6, 0.42)';
          ctx.fillRect(-38, 8, 76, 32);
          ctx.restore();
        }
      }
      ctx.strokeStyle = flash ? '#ffffff' : '#131916';
      ctx.lineWidth = 2.1;
      ctx.lineJoin = 'round';
      ctx.stroke();
    };

    // Heavy stomping stone legs
    const legL = gait * 4.5;
    const legR = -gait * 4.5;
    fillGranitePath(() => {
      ctx.beginPath();
      ctx.roundRect(-14, 11 + legL * 0.4, 11, 14, 3);
    }, 0.42, false);
    fillGranitePath(() => {
      ctx.beginPath();
      ctx.roundRect(3, 11 + legR * 0.4, 11, 14, 3);
    }, 0.34, false);

    // Back massive swinging stone arm & clenched fist
    fillGranitePath(() => {
      ctx.beginPath();
      ctx.moveTo(-20, -14 + stomp);
      ctx.lineTo(-30, -2 + stomp - armSwing * 0.6);
      ctx.lineTo(-27, 13 + stomp - armSwing);
      ctx.lineTo(-15, 11 + stomp - armSwing * 0.8);
      ctx.lineTo(-13, -6 + stomp);
      ctx.closePath();
    }, 0.36);

    // Sculpted colossal granite torso
    fillGranitePath(() => {
      ctx.beginPath();
      ctx.moveTo(-21, -18 + stomp);
      ctx.lineTo(-10, -27 + stomp);
      ctx.lineTo(12, -26 + stomp);
      ctx.lineTo(22, -14 + stomp);
      ctx.lineTo(18, 13 + stomp * 0.5);
      ctx.lineTo(7, 18 + stomp * 0.4);
      ctx.lineTo(-9, 18 + stomp * 0.4);
      ctx.lineTo(-19, 11 + stomp * 0.5);
      ctx.closePath();
    }, 0.25);

    // Deep volcanic chest cavity & incandescent magma fissures (cached glow sprite!)
    const coreGlow = getGlowSprite('rgba(245, 158, 11, 0.72)');
    ctx.drawImage(coreGlow, -20, -22 + stomp, 40, 40);

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-1, -12 + stomp);
    ctx.lineTo(-6, -2 + stomp);
    ctx.lineTo(3, 5 + stomp);
    ctx.lineTo(-2, 12 + stomp);
    ctx.moveTo(-6, -2 + stomp);
    ctx.lineTo(8, -6 + stomp);
    ctx.moveTo(3, 5 + stomp);
    ctx.lineTo(11, 2 + stomp);
    ctx.stroke();

    ctx.strokeStyle = '#fef9c3';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-1, -11 + stomp);
    ctx.lineTo(-5.5, -2 + stomp);
    ctx.lineTo(2.5, 4.8 + stomp);
    ctx.stroke();

    // Uneven boulder shoulder pauldrons
    fillGranitePath(() => {
      ctx.beginPath();
      ctx.moveTo(-26, -15 + stomp);
      ctx.lineTo(-17, -28 + stomp);
      ctx.lineTo(-4, -22 + stomp);
      ctx.lineTo(-9, -10 + stomp);
      ctx.closePath();
    }, 0.22);

    fillGranitePath(() => {
      ctx.beginPath();
      ctx.moveTo(6, -23 + stomp);
      ctx.lineTo(20, -27 + stomp);
      ctx.lineTo(28, -13 + stomp);
      ctx.lineTo(14, -9 + stomp);
      ctx.closePath();
    }, 0.18);

    // Thick layered dark forest moss & hanging vines on stone shoulders
    if (!flash) {
      ctx.fillStyle = '#204d30';
      ctx.beginPath();
      ctx.ellipse(-15, -22 + stomp, 8.5, 4.4, -0.32, 0, Math.PI * 2);
      ctx.ellipse(16, -21 + stomp, 8.2, 4.0, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#387d4b';
      ctx.beginPath();
      ctx.ellipse(-16, -23.5 + stomp, 5.5, 2.3, -0.32, 0, Math.PI * 2);
      ctx.ellipse(15, -22.5 + stomp, 5.2, 2.0, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Chiseled heavy-browed stone head recessed between shoulders
    fillGranitePath(() => {
      ctx.beginPath();
      ctx.moveTo(-8, -28 + stomp);
      ctx.lineTo(-4, -35 + stomp);
      ctx.lineTo(7, -34 + stomp);
      ctx.lineTo(11, -26 + stomp);
      ctx.lineTo(8, -17 + stomp);
      ctx.lineTo(-5, -17 + stomp);
      ctx.closePath();
    }, 0.2);

    // Recessed brow shadow + blazing molten amber eye slits
    if (!flash) {
      ctx.fillStyle = '#0d110f';
      ctx.fillRect(-3.5, -27.5 + stomp, 12.5, 4.2);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-2, -26.5 + stomp, 3.6, 2.0);
      ctx.fillRect(4.2, -26.5 + stomp, 3.6, 2.0);
    }

    // Front massive articulated granite forearm & boulder fist swinging forward
    fillGranitePath(() => {
      ctx.beginPath();
      ctx.moveTo(15, -12 + stomp);
      ctx.lineTo(28, -2 + stomp + armSwing * 0.65);
      ctx.lineTo(31, 14 + stomp + armSwing);
      ctx.lineTo(18, 17 + stomp + armSwing * 0.9);
      ctx.lineTo(12, 3 + stomp + armSwing * 0.4);
      ctx.closePath();
    }, 0.16);

    // Knuckle rock seams on front fist
    if (!flash) {
      ctx.strokeStyle = '#18211d';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(20, 12 + stomp + armSwing * 0.9);
      ctx.lineTo(29, 10 + stomp + armSwing * 0.95);
      ctx.stroke();
    }

    ctx.restore();
  } else if (e.type === 'cultist') {
    // Cultista Atirador — tall floating dark-fantasy occultist in tattered crimson-obsidian hood, ivory horned mask & amethyst staff
    ctx.save();
    ctx.scale(facing, 1);

    const floatY = Math.sin(time * 3.4 + e.animPhase) * 2.8;
    const hemSway = Math.sin(time * 4.5 + e.animPhase) * 2.4;

    // Grounded eerie violet-black shadow wisp beneath floating robe
    const voidMist = getGlowSprite('rgba(88, 28, 135, 0.36)');
    ctx.drawImage(voidMist, -18, 4, 36, 20);

    // Flowing layered tattered obsidian-crimson cultist cloak
    ctx.fillStyle = flash ? '#ffffff' : '#1b0921';
    ctx.beginPath();
    ctx.moveTo(0, -25 + floatY);
    ctx.bezierCurveTo(10, -21 + floatY, 15, -4 + floatY, 16.5 + hemSway * 0.4, 15);
    ctx.lineTo(9 + hemSway * 0.6, 12.5);
    ctx.lineTo(4 + hemSway * 0.7, 17.5);
    ctx.lineTo(-2 + hemSway * 0.5, 13.2);
    ctx.lineTo(-8 + hemSway * 0.6, 17);
    ctx.lineTo(-15.5 + hemSway * 0.4, 14);
    ctx.bezierCurveTo(-14, -4 + floatY, -9, -21 + floatY, 0, -25 + floatY);
    ctx.closePath();
    ctx.fill();

    if (!flash) {
      // Mid-tone velvet crimson-violet drapery folds
      ctx.fillStyle = '#43144d';
      ctx.beginPath();
      ctx.moveTo(-2, -20 + floatY);
      ctx.lineTo(9, 13);
      ctx.lineTo(1, 15);
      ctx.lineTo(-8, 12);
      ctx.closePath();
      ctx.fill();

      // Ornate gold-embroidered occult center stole / tabard
      ctx.fillStyle = '#2a0b33';
      ctx.beginPath();
      ctx.moveTo(-3.2, -5 + floatY);
      ctx.lineTo(4.2, -5 + floatY);
      ctx.lineTo(5.6, 14);
      ctx.lineTo(-2.6, 14);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0.8, -3 + floatY);
      ctx.lineTo(1.2, 12);
      ctx.moveTo(-1.2, 2 + floatY);
      ctx.lineTo(3.2, 2 + floatY);
      ctx.stroke();

      // Draped mantle / shoulder shawl with antique gold trim
      ctx.fillStyle = '#581c66';
      ctx.beginPath();
      ctx.moveTo(-12, -8 + floatY);
      ctx.quadraticCurveTo(0, -15 + floatY, 13, -7 + floatY);
      ctx.lineTo(11, -1 + floatY);
      ctx.quadraticCurveTo(0, 3 + floatY, -11, -2 + floatY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Peaked hood exterior + deep pitch-black inner shadow void
      ctx.fillStyle = '#320d3b';
      ctx.beginPath();
      ctx.moveTo(-1, -29 + floatY);
      ctx.quadraticCurveTo(9, -24 + floatY, 9.5, -10 + floatY);
      ctx.quadraticCurveTo(0, -6 + floatY, -9, -11 + floatY);
      ctx.quadraticCurveTo(-8.5, -24 + floatY, -1, -29 + floatY);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#09030d';
      ctx.beginPath();
      ctx.ellipse(1.5, -14.5 + floatY, 6.2, 7.6, 0.05, 0, Math.PI * 2);
      ctx.fill();

      // Carved bone/ivory horned occult mask inside the hood
      ctx.fillStyle = '#e7dfd5';
      ctx.beginPath();
      ctx.moveTo(1.5, -20.8 + floatY);
      ctx.bezierCurveTo(6.2, -19.5 + floatY, 6.6, -12.8 + floatY, 2.2, -8.5 + floatY);
      ctx.bezierCurveTo(-2.5, -12.5 + floatY, -2.8, -19.2 + floatY, 1.5, -20.8 + floatY);
      ctx.closePath();
      ctx.fill();

      // Sculpted shadow side of bone mask
      ctx.fillStyle = 'rgba(110, 92, 118, 0.42)';
      ctx.beginPath();
      ctx.moveTo(1.5, -20.8 + floatY);
      ctx.bezierCurveTo(-2.8, -19.2 + floatY, -2.5, -12.5 + floatY, 2.2, -8.5 + floatY);
      ctx.lineTo(1.6, -14.5 + floatY);
      ctx.closePath();
      ctx.fill();

      // Small curved bone horns piercing from mask brow
      ctx.strokeStyle = '#d6ccc2';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-1.2, -19.5 + floatY);
      ctx.quadraticCurveTo(-4.8, -23.5 + floatY, -3.2, -26.2 + floatY);
      ctx.moveTo(4.2, -19.5 + floatY);
      ctx.quadraticCurveTo(7.5, -23.5 + floatY, 6.2, -26.2 + floatY);
      ctx.stroke();

      // Hollow sockets + burning violet necromancer eyes
      ctx.fillStyle = '#1b0429';
      ctx.beginPath();
      ctx.ellipse(-0.4, -15.4 + floatY, 1.7, 1.1, 0.15, 0, Math.PI * 2);
      ctx.ellipse(4.1, -15.4 + floatY, 1.7, 1.1, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f0abfc';
      ctx.fillRect(-0.9, -15.8 + floatY, 1.2, 1.1);
      ctx.fillRect(3.6, -15.8 + floatY, 1.2, 1.1);

      // Gaunt raised casting arm
      ctx.strokeStyle = '#cbb8c9';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(6, -4 + floatY);
      ctx.lineTo(13, -6 + floatY);
      ctx.stroke();
    }

    // Ornate twisted dark-iron staff + levitating faceted amethyst void crystal
    const staffX = 14.5;
    const orbY = -17 + floatY + Math.sin(time * 5.2 + e.animPhase) * 2.2;
    ctx.strokeStyle = flash ? '#ffffff' : '#2c2238';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(staffX - 1.5, 14);
    ctx.quadraticCurveTo(staffX + 1.2, -1, staffX, -11 + floatY);
    ctx.stroke();

    // Crescent iron staff cradle
    ctx.strokeStyle = flash ? '#ffffff' : '#9482a8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(staffX, orbY + 1.5, 5.2, 0.25, Math.PI - 0.25);
    ctx.stroke();

    // Cached violet bloom around levitating amethyst crystal
    const orbHalo = getGlowSprite('rgba(192, 132, 252, 0.72)');
    ctx.drawImage(orbHalo, staffX - 15, orbY - 15, 30, 30);

    // Faceted crystal diamond
    ctx.fillStyle = '#d8b4fe';
    ctx.beginPath();
    ctx.moveTo(staffX, orbY - 5.2);
    ctx.lineTo(staffX + 3.4, orbY);
    ctx.lineTo(staffX, orbY + 4.8);
    ctx.lineTo(staffX - 3.4, orbY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(staffX, orbY - 4.2);
    ctx.lineTo(staffX + 1.4, orbY - 0.5);
    ctx.lineTo(staffX, orbY + 1.5);
    ctx.lineTo(staffX - 1.4, orbY - 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  } else if (e.type === 'bomber') {
    // Explosivo Ígneo — terrifying hunched volcanic ember-fiend with cracked obsidian ribcage & magma core
    if (e.fusing) {
      const warnPct = 1 - Math.max(0, e.fuseTimer) / 0.85;
      const blastRadius = 110;
      const warnGlow = getGlowSprite('rgba(239, 68, 68, 0.42)');
      ctx.drawImage(warnGlow, -blastRadius, -blastRadius, blastRadius * 2, blastRadius * 2);

      ctx.strokeStyle = `rgba(253, 186, 116, ${0.65 + warnPct * 0.35})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, blastRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(254, 240, 138, 0.9)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, blastRadius * warnPct, 0, Math.PI * 2);
      ctx.stroke();
    }

    const blink = e.fusing && Math.floor(time * 22) % 2 === 0;
    const scale = e.fusing ? 1.04 + Math.sin(time * 28) * 0.14 : 1;
    const run = Math.sin(e.animPhase * 2.8);

    ctx.save();
    ctx.scale(facing * scale, scale);

    // Volatile fiery heat bloom halo (cached sprite)
    const heatHalo = getGlowSprite(
      e.fusing ? 'rgba(254, 240, 138, 0.78)' : 'rgba(249, 115, 22, 0.62)'
    );
    ctx.drawImage(heatHalo, -28, -30 + bob, 56, 56);

    // Gnarled charred-basalt scrambling limbs with glowing magma joints
    ctx.strokeStyle = flash ? '#ffffff' : '#1b0d0c';
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    // Back leg & forward clawing arm
    ctx.moveTo(-7, 4 + bob);
    ctx.lineTo(-14, 10 - run * 4);
    ctx.lineTo(-17, 16 - run * 5);
    ctx.moveTo(6, 5 + bob);
    ctx.lineTo(13, 11 + run * 4);
    ctx.lineTo(17, 16 + run * 5);
    // Hunched front volcanic arms lunging forward
    ctx.moveTo(6, -6 + bob);
    ctx.lineTo(15, -3 - run * 3.5);
    ctx.lineTo(20, 3 - run * 4);
    ctx.moveTo(-6, -7 + bob);
    ctx.lineTo(-15, -2 + run * 3.5);
    ctx.lineTo(-18, 4 + run * 4);
    ctx.stroke();

    // Incandescent molten core body (visible beneath splitting volcanic plates)
    ctx.fillStyle = flash ? '#ffffff' : blink ? '#fef9c3' : '#f97316';
    ctx.beginPath();
    ctx.ellipse(0, -2.5 + bob, 13.8, 12.6, 0.1, 0, Math.PI * 2);
    ctx.fill();

    if (!flash) {
      // Blazing white-yellow inner furnace heart
      ctx.fillStyle = blink ? '#ffffff' : '#fef08a';
      ctx.beginPath();
      ctx.ellipse(1.5, -2.5 + bob, 8.2, 7.6, 0.1, 0, Math.PI * 2);
      ctx.fill();

      // Cracked charred obsidian-basalt armor plates splitting apart as pressure builds
      const split = e.fusing ? 2.4 : 0.6;
      ctx.fillStyle = '#1f100f';
      ctx.strokeStyle = '#0c0505';
      ctx.lineWidth = 1.3;

      // Upper dorsal obsidian carapace plate with volcanic spikes
      ctx.beginPath();
      ctx.moveTo(-13 - split, -4 + bob);
      ctx.lineTo(-10 - split, -15 - split + bob);
      ctx.lineTo(-4, -18 - split + bob);
      ctx.lineTo(4, -13 - split + bob);
      ctx.lineTo(-4, -5 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Lower flank basalt ribcage plates
      ctx.beginPath();
      ctx.moveTo(-12 - split, 2 + bob);
      ctx.lineTo(-4, 0 + bob);
      ctx.lineTo(0, 10 + split + bob);
      ctx.lineTo(-10, 9 + split + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(4 + split, 2 + bob);
      ctx.lineTo(13 + split, 0 + bob);
      ctx.lineTo(11 + split, 9 + split + bob);
      ctx.lineTo(3, 10 + split + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Demonic horned scorched skull-head jutting forward
      ctx.fillStyle = '#241110';
      ctx.beginPath();
      ctx.ellipse(7.5, -9.5 + bob, 6.2, 5.4, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Curved volcanic basalt horns
      ctx.strokeStyle = '#3b1d1a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(5, -13.5 + bob);
      ctx.quadraticCurveTo(1, -20 + bob, -3.5, -21 + bob);
      ctx.moveTo(9.5, -13.5 + bob);
      ctx.quadraticCurveTo(10, -20 + bob, 6.5, -22 + bob);
      ctx.stroke();

      // Blazing molten eyes & roaring furnace maw
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.ellipse(9.8, -10.8 + bob, 2.0, 1.2, -0.2, 0, Math.PI * 2);
      ctx.ellipse(6.5, -10.2 + bob, 1.6, 1.0, 0.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.ellipse(10.2, -6.4 + bob, 3.0, 1.8, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  } else if (e.type === 'pillar') {
    // Pilar de Energia — levitating fractured carved obsidian monolith with glowing arcane runes & orbiting rings
    const glow = 0.78 + Math.sin(time * 5.8) * 0.22;
    const hover = Math.sin(time * 3.1 + e.animPhase) * 3.5;

    // Grounded violet summoning rune circle
    ctx.strokeStyle = `rgba(192, 132, 252, ${0.42 * glow})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 18, 28, 11, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Cached abyssal aura bloom
    const pGlow = getGlowSprite('rgba(192, 132, 252, 0.52)');
    ctx.drawImage(pGlow, -52, -58, 104, 104);

    // Fractured stone base plinth anchored in earth
    ctx.fillStyle = flash ? '#ffffff' : stonePattern || '#2d2240';
    ctx.beginPath();
    ctx.moveTo(-16, 21);
    ctx.lineTo(-12, 12);
    ctx.lineTo(12, 12);
    ctx.lineTo(16, 21);
    ctx.closePath();
    ctx.fill();
    if (!flash) {
      ctx.fillStyle = 'rgba(24, 12, 46, 0.62)';
      ctx.fill();
    }
    ctx.strokeStyle = '#120822';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Levitating faceted obelisk body (left lit facet, center carved face, right shadow facet)
    ctx.save();
    ctx.translate(0, hover);

    // Base granite texture silhouette
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(17, -14);
    ctx.lineTo(13.5, 11);
    ctx.lineTo(0, 15);
    ctx.lineTo(-13.5, 11);
    ctx.lineTo(-17, -14);
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : stonePattern || '#2e1654';
    ctx.fill();

    if (!flash) {
      // Deep obsidian violet tint
      ctx.fillStyle = 'rgba(28, 11, 56, 0.72)';
      ctx.fill();

      // Left moonlit beveled obsidian face
      ctx.fillStyle = 'rgba(139, 92, 246, 0.22)';
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(-6, -12);
      ctx.lineTo(-5, 13);
      ctx.lineTo(-13.5, 11);
      ctx.lineTo(-17, -14);
      ctx.closePath();
      ctx.fill();

      // Right deep shadow beveled face
      ctx.fillStyle = 'rgba(6, 2, 14, 0.56)';
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(17, -14);
      ctx.lineTo(13.5, 11);
      ctx.lineTo(5, 13);
      ctx.lineTo(6, -12);
      ctx.closePath();
      ctx.fill();
    }

    ctx.strokeStyle = flash ? '#ffffff' : '#c084fc';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(17, -14);
    ctx.lineTo(13.5, 11);
    ctx.lineTo(0, 15);
    ctx.lineTo(-13.5, 11);
    ctx.lineTo(-17, -14);
    ctx.closePath();
    ctx.stroke();

    // Etched pulsing arcane runes along center face
    ctx.strokeStyle = '#f5d0fe';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.lineTo(0, 7);
    ctx.moveTo(-4.5, -13);
    ctx.lineTo(0, -17);
    ctx.lineTo(4.5, -13);
    ctx.moveTo(-4.5, -3);
    ctx.lineTo(4.5, -3);
    ctx.moveTo(-3.5, 3);
    ctx.lineTo(0, 7);
    ctx.lineTo(3.5, 3);
    ctx.stroke();

    // Floating severed apex capstone shard hovering above obelisk
    const capHover = Math.sin(time * 4.6 + 1.2) * 2.4;
    ctx.fillStyle = flash ? '#ffffff' : '#3b1566';
    ctx.strokeStyle = '#e9d5ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -49 + capHover);
    ctx.lineTo(7, -38 + capHover);
    ctx.lineTo(0, -35 + capHover);
    ctx.lineTo(-7, -38 + capHover);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Orbiting tilted energy ring
    ctx.strokeStyle = `rgba(232, 121, 249, ${0.72 * glow})`;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.ellipse(0, -8, 24, 7.5, Math.sin(time * 1.4) * 0.25, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  if (e.slowTimer > 0) {
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, e.radius + 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (e.hp < e.maxHp) {
    const bw = Math.max(28, e.radius * 1.85);
    const bh = 4.2;
    const by = -e.radius - 17;
    ctx.fillStyle = 'rgba(6, 10, 8, 0.88)';
    ctx.fillRect(-bw / 2 - 1, by - 1, bw + 2, bh + 2);
    ctx.fillStyle = e.type === 'pillar' ? '#c084fc' : '#ef4444';
    ctx.fillRect(-bw / 2, by, bw * Math.max(0, e.hp / e.maxHp), bh);
  }

  ctx.restore();
}

function drawBoss(ctx: CanvasRenderingContext2D, boss: BossState, time: number): void {
  if (!boss.active) return;

  // Investida Teletransportada warning laser corridor
  if (boss.telegraphActive) {
    const pulse = 0.55 + Math.sin(time * 26) * 0.35;
    ctx.save();
    ctx.strokeStyle = `rgba(220, 38, 38, ${pulse * 0.36})`;
    ctx.lineWidth = boss.radius * 1.92;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(boss.telegraphStartX, boss.telegraphStartY);
    ctx.lineTo(boss.telegraphEndX, boss.telegraphEndY);
    ctx.stroke();

    // Glowing side warning rails
    const dx = boss.telegraphEndX - boss.telegraphStartX;
    const dy = boss.telegraphEndY - boss.telegraphStartY;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * (boss.radius * 0.92);
    const ny = (dx / len) * (boss.radius * 0.92);
    ctx.strokeStyle = `rgba(248, 113, 113, ${pulse * 0.85})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(boss.telegraphStartX + nx, boss.telegraphStartY + ny);
    ctx.lineTo(boss.telegraphEndX + nx, boss.telegraphEndY + ny);
    ctx.moveTo(boss.telegraphStartX - nx, boss.telegraphStartY - ny);
    ctx.lineTo(boss.telegraphEndX - nx, boss.telegraphEndY - ny);
    ctx.stroke();

    ctx.strokeStyle = `rgba(254, 202, 202, ${pulse})`;
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.moveTo(boss.telegraphStartX, boss.telegraphStartY);
    ctx.lineTo(boss.telegraphEndX, boss.telegraphEndY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Target landing impact rune circle
    ctx.strokeStyle = `rgba(254, 202, 202, ${pulse})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(boss.telegraphEndX, boss.telegraphEndY, boss.radius * 0.88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Dash afterimages (using cached glow sprite — zero per-frame radial gradient allocations)
  const afterGlow = getGlowSprite('rgba(239, 68, 68, 0.58)');
  for (const img of boss.afterimages) {
    ctx.save();
    ctx.globalAlpha = img.alpha * 0.72;
    ctx.drawImage(
      afterGlow,
      img.x - boss.radius * 1.25,
      img.y - boss.radius * 1.25,
      boss.radius * 2.5,
      boss.radius * 2.5
    );
    ctx.restore();
  }

  ctx.save();
  ctx.translate(boss.x, boss.y);

  const hover = Math.sin(time * 2.5) * 5.8;
  const flash = boss.hitFlash > 0;
  const r = boss.radius;

  // Deep grounded abyssal shadow + crimson ground reflection
  const bossShadow = getGlowSprite('rgba(0, 0, 0, 0.82)');
  ctx.drawImage(bossShadow, 8 - r * 1.55, r * 0.85 - r * 0.72, r * 3.1, r * 1.44);
  const floorAura = getGlowSprite('rgba(220, 38, 38, 0.28)');
  ctx.drawImage(floorAura, -r * 1.45, r * 0.45 - r * 0.55, r * 2.9, r * 1.1);

  // Helper to draw beveled orbiting abyssal monolith blades with 3D front/back sorting
  const drawOrbitingBlades = (frontPass: boolean) => {
    for (let i = 0; i < 6; i++) {
      const a = time * 1.12 + (i / 6) * Math.PI * 2;
      const sinA = Math.sin(a);
      if ((frontPass && sinA < 0) || (!frontPass && sinA >= 0)) continue;
      const sx = Math.cos(a) * (r + 24);
      const sy = sinA * (r * 0.62 + 12) + hover * 0.45;
      const depthScale = 0.86 + (sinA + 1) * 0.14;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(depthScale, depthScale);
      ctx.rotate(a + Math.PI * 0.5);

      ctx.fillStyle = '#140c1f';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(7, 4);
      ctx.lineTo(0, 12);
      ctx.lineTo(-7, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bright metallic blade ridge
      ctx.fillStyle = 'rgba(248, 113, 113, 0.45)';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(3, 3);
      ctx.lineTo(0, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  };

  // Back half of orbiting obsidian blades
  drawOrbitingBlades(false);

  ctx.translate(0, hover);

  // Tattered abyssal war-cloak & void shadow ribbons billowing below torso
  ctx.fillStyle = flash ? '#ffffff' : '#120714';
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, -r * 0.1);
  ctx.lineTo(r * 0.72, -r * 0.1);
  ctx.lineTo(r * 0.82, r * 0.96 + Math.sin(time * 4.2) * 5);
  ctx.lineTo(r * 0.38, r * 0.78 + Math.cos(time * 5.1) * 4);
  ctx.lineTo(r * 0.14, r * 1.06 + Math.sin(time * 4.8 + 1) * 6);
  ctx.lineTo(-r * 0.16, r * 0.82 + Math.cos(time * 4.5 + 2) * 4);
  ctx.lineTo(-r * 0.44, r * 1.04 + Math.sin(time * 4.2 + 2.4) * 5);
  ctx.lineTo(-r * 0.82, r * 0.92 + Math.cos(time * 4.6) * 5);
  ctx.closePath();
  ctx.fill();

  if (!flash) {
    ctx.strokeStyle = 'rgba(153, 27, 27, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Dynamic articulated colossal dread-arms & clawed gauntlets reacting to attack pattern
  const armPose =
    boss.pattern === 'summon_minions'
      ? -18
      : boss.pattern === 'bullet_hell'
        ? 6
        : boss.dashing
          ? 24
          : 0;
  const armSpread =
    boss.pattern === 'bullet_hell' ? 14 : boss.pattern === 'summon_minions' ? 8 : 0;

  for (const side of [-1, 1]) {
    const wave = Math.sin(time * 3.2 + (side === 1 ? 0 : Math.PI * 0.5)) * 4;
    const shX = side * (r * 0.78);
    const shY = -r * 0.34;
    const elX = side * (r * 1.18 + armSpread * 0.5);
    const elY = r * 0.04 + armPose * 0.5 + wave * 0.5;
    const handX = side * (r * 1.14 + armSpread);
    const handY = r * 0.46 + armPose + wave;

    // Armored upper arm & heavy spiked gauntlet forearm
    ctx.strokeStyle = flash ? '#ffffff' : '#120c1a';
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(shX, shY);
    ctx.lineTo(elX, elY);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    if (!flash) {
      ctx.strokeStyle = '#332542';
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(shX, shY - 1);
      ctx.lineTo(elX, elY - 1);
      ctx.lineTo(handX, handY - 1);
      ctx.stroke();

      // Crimson rune joint accents on elbow & vambrace
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(elX - side * 5, elY - 4);
      ctx.lineTo(handX - side * 4, handY - 6);
      ctx.stroke();

      // 3 razor metallic abyssal claws per gauntlet
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.4;
      for (let c = -1; c <= 1; c++) {
        ctx.beginPath();
        ctx.moveTo(handX + c * 4.5, handY + 3);
        ctx.lineTo(handX + c * 7.5 + side * 4, handY + 15);
        ctx.stroke();
      }

      // Channeling energy orb in palms during Bullet Hell or Summon Minions
      if (boss.pattern === 'bullet_hell' || boss.pattern === 'summon_minions') {
        const palmGlow = getGlowSprite(
          boss.pattern === 'summon_minions'
            ? 'rgba(192, 132, 252, 0.78)'
            : 'rgba(239, 68, 68, 0.78)'
        );
        ctx.drawImage(palmGlow, handX - 20, handY - 16, 40, 40);
      }
    }
  }

  // Massive multi-faceted sculpted obsidian & weathered-iron torso cuirass
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.96);
  ctx.lineTo(r * 0.78, -r * 0.56);
  ctx.lineTo(r * 0.92, r * 0.12);
  ctx.lineTo(r * 0.46, r * 0.76);
  ctx.lineTo(0, r * 0.9);
  ctx.lineTo(-r * 0.46, r * 0.76);
  ctx.lineTo(-r * 0.92, r * 0.12);
  ctx.lineTo(-r * 0.78, -r * 0.56);
  ctx.closePath();

  ctx.fillStyle = flash ? '#ffffff' : stonePattern || '#1c1526';
  ctx.fill();
  if (!flash) {
    ctx.fillStyle = 'rgba(16, 10, 26, 0.78)';
    ctx.fill();

    // Directional 3D metallic highlight on upper-left plates
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(165, 145, 195, 0.18)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.38, r * 0.65, r * 0.45, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.strokeStyle = flash ? '#ffffff' : '#7f1d1d';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Towering layered jagged dread-pauldrons (left & right spiked obsidian shoulders)
  for (const side of [-1, 1]) {
    ctx.fillStyle = flash ? '#ffffff' : '#1f172b';
    ctx.strokeStyle = flash ? '#ffffff' : '#991b1b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(side * (r * 0.42), -r * 0.52);
    ctx.lineTo(side * (r * 0.96), -r * 0.76);
    ctx.lineTo(side * (r * 1.18), -r * 0.34);
    ctx.lineTo(side * (r * 0.94), -r * 0.04);
    ctx.lineTo(side * (r * 0.52), -r * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Curved shoulder spikes + moonlit metallic edge
      ctx.strokeStyle = 'rgba(226, 210, 240, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(side * (r * 0.5), -r * 0.48);
      ctx.lineTo(side * (r * 0.94), -r * 0.7);
      ctx.lineTo(side * (r * 1.12), -r * 0.34);
      ctx.stroke();
    }
  }

  // Exposed Split-Ribcage Abyssal Furnace Core (using cached glow sprites!)
  const corePulse = 1 + Math.sin(time * 7.2) * 0.13;
  const crimsonFurnace = getGlowSprite('rgba(220, 38, 38, 0.84)');
  ctx.drawImage(
    crimsonFurnace,
    -38 * corePulse,
    -26 * corePulse + 8,
    76 * corePulse,
    76 * corePulse
  );
  const goldCore = getGlowSprite('rgba(254, 240, 138, 0.88)');
  ctx.drawImage(
    goldCore,
    -20 * corePulse,
    -12 * corePulse + 10,
    40 * corePulse,
    40 * corePulse
  );

  // White-hot abyssal heart crystal
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.lineTo(8 * corePulse, 10);
  ctx.lineTo(0, 24);
  ctx.lineTo(-8 * corePulse, 10);
  ctx.closePath();
  ctx.fill();

  // Dark forged-iron skeletal ribcage bars arching over the glowing furnace
  if (!flash) {
    ctx.strokeStyle = '#140d1e';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    for (let rib = 0; rib < 3; rib++) {
      const ry = 0 + rib * 10;
      const rw = 26 - rib * 4.5;
      ctx.beginPath();
      ctx.moveTo(-rw, ry - 4);
      ctx.quadraticCurveTo(-rw * 0.48, ry + 2, -6.5, ry + 1);
      ctx.moveTo(rw, ry - 4);
      ctx.quadraticCurveTo(rw * 0.48, ry + 2, 6.5, ry + 1);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(203, 213, 225, 0.28)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.strokeStyle = '#140d1e';
      ctx.lineWidth = 4.2;
    }
  }

  // Chiseled Forged-Iron Skull Visage & Towering Sweeping Horned Crown
  // Towering sweeping obsidian horns rising behind skull helm
  ctx.fillStyle = flash ? '#ffffff' : '#1d1026';
  ctx.strokeStyle = flash ? '#ffffff' : '#f87171';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-22, -32);
  ctx.quadraticCurveTo(-48, -56, -44, -84);
  ctx.quadraticCurveTo(-30, -64, -14, -46);
  ctx.lineTo(0, -78);
  ctx.lineTo(14, -46);
  ctx.quadraticCurveTo(30, -64, 44, -84);
  ctx.quadraticCurveTo(48, -56, 22, -32);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sculpted armored skull-helm faceplate
  ctx.fillStyle = flash ? '#ffffff' : '#261d33';
  ctx.strokeStyle = flash ? '#ffffff' : '#0b0712';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-18, -36);
  ctx.lineTo(0, -45);
  ctx.lineTo(18, -36);
  ctx.lineTo(20, -18);
  ctx.lineTo(11, -7);
  ctx.lineTo(0, -4);
  ctx.lineTo(-11, -7);
  ctx.lineTo(-20, -18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    // Cheekbone specular ridges & brow plate
    ctx.strokeStyle = 'rgba(226, 210, 240, 0.34)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-16, -34);
    ctx.lineTo(0, -41);
    ctx.lineTo(16, -34);
    ctx.moveTo(-15, -18);
    ctx.lineTo(-8, -10);
    ctx.moveTo(15, -18);
    ctx.lineTo(8, -10);
    ctx.stroke();

    // Articulated iron fang-grate jaw with glowing furnace breath behind it
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-8, -11, 16, 4.5);
    ctx.fillStyle = '#0d0914';
    for (let t = -6; t <= 6; t += 4) {
      ctx.fillRect(t - 0.8, -12, 1.8, 6.5);
    }

    // Blazing crimson-white titan eyes with cached ember bloom
    const eyeFlare = getGlowSprite('rgba(239, 68, 68, 0.75)');
    ctx.drawImage(eyeFlare, -26, -34, 24, 24);
    ctx.drawImage(eyeFlare, 2, -34, 24, 24);

    ctx.fillStyle = '#fef2f2';
    ctx.beginPath();
    ctx.moveTo(-18, -26);
    ctx.lineTo(-5, -22);
    ctx.lineTo(-13, -18.5);
    ctx.closePath();
    ctx.moveTo(18, -26);
    ctx.lineTo(5, -22);
    ctx.lineTo(13, -18.5);
    ctx.closePath();
    ctx.fill();
  }

  // Front half of orbiting obsidian blades (rendered in front of body for 3D depth)
  ctx.translate(0, -hover);
  drawOrbitingBlades(true);

  // Pillar-powered crystalline barrier sphere
  if (boss.shieldedByPillars) {
    ctx.translate(0, hover);
    const shieldBloom = getGlowSprite('rgba(192, 132, 252, 0.42)');
    ctx.drawImage(shieldBloom, -(r + 28), -(r + 28), (r + 28) * 2, (r + 28) * 2);

    ctx.strokeStyle = 'rgba(232, 121, 249, 0.92)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 24, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(245, 208, 254, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 18, time * 1.5, time * 1.5 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

/**
 * Passagem de Iluminação Dinâmica Aditiva: projeta luzes coloridas no chão úmido
 * sob jogadores, altares, projéteis mágicos, explosivos e o Colosso do Abismo.
 */
function renderDynamicLightPass(
  ctx: CanvasRenderingContext2D,
  viewLeft: number,
  viewTop: number,
  width: number,
  height: number,
  state: RenderState
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const drawPointLight = (x: number, y: number, r: number, innerColor: string) => {
    if (
      x < viewLeft - r ||
      x > viewLeft + width + r ||
      y < viewTop - r ||
      y > viewTop + height + r
    ) {
      return;
    }
    const spr = getGlowSprite(innerColor);
    ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
  };

  if (state.player.alive) {
    drawPointLight(state.player.x, state.player.y, 185, 'rgba(245, 208, 125, 0.14)');
  }
  for (const r of state.remotes) {
    if (r.alive) {
      drawPointLight(r.x, r.y, 150, 'rgba(147, 197, 253, 0.12)');
    }
  }

  for (const s of state.world.shrines) {
    if (s.cooldown <= 0 && s.energy > 0) {
      const pulse = 0.85 + Math.sin(state.time * 3 + s.pulsePhase) * 0.15;
      drawPointLight(s.x, s.y, 155 * pulse, 'rgba(52, 211, 153, 0.22)');
    }
  }

  if (state.boss.active) {
    drawPointLight(state.boss.x, state.boss.y, 260, 'rgba(220, 38, 38, 0.24)');
  }

  for (const e of state.enemies) {
    if (e.type === 'bomber') {
      drawPointLight(e.x, e.y, e.fusing ? 110 : 62, 'rgba(249, 115, 22, 0.22)');
    } else if (e.type === 'pillar') {
      drawPointLight(e.x, e.y, 110, 'rgba(192, 132, 252, 0.24)');
    }
  }

  const maxLitProj = Math.min(state.projectiles.length, 45);
  for (let i = 0; i < maxLitProj; i++) {
    const pr = state.projectiles[i];
    if (pr.kind === 'ethereal_arrow') {
      drawPointLight(pr.x, pr.y, 58, 'rgba(56, 189, 248, 0.24)');
    } else if (pr.kind === 'incandescent_bullet') {
      drawPointLight(pr.x, pr.y, 56, 'rgba(251, 146, 60, 0.26)');
    } else if (pr.fromEnemy) {
      drawPointLight(pr.x, pr.y, 44, 'rgba(192, 132, 252, 0.2)');
    } else {
      drawPointLight(pr.x, pr.y, 34, 'rgba(254, 240, 138, 0.13)');
    }
  }

  ctx.restore();
}

/**
 * Raios de Sol / Luar Volumétricos (God Rays) e vaga-lumes flutuantes em profundidade atmosférica.
 */
function renderAtmosphericOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: RenderState
): void {
  const { time, cameraX, cameraY } = state;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const drift = Math.sin(time * 0.22 + i * 1.9) * 90;
    const parallaxX = ((i * 420 - cameraX * 0.22 + drift) % (width + 520)) - 220;
    const beamWidth = 110 + (i % 2) * 55;

    const grad = ctx.createLinearGradient(parallaxX, 0, parallaxX + 260, height * 0.9);
    grad.addColorStop(0, 'rgba(245, 224, 168, 0.055)');
    grad.addColorStop(0.55, 'rgba(182, 232, 198, 0.025)');
    grad.addColorStop(1, 'rgba(182, 232, 198, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(parallaxX, 0);
    ctx.lineTo(parallaxX + beamWidth, 0);
    ctx.lineTo(parallaxX + beamWidth + 320, height);
    ctx.lineTo(parallaxX + 320, height);
    ctx.closePath();
    ctx.fill();
  }

  // Pre-baked glowing forest firefly bokeh sprite (zero per-frame gradient allocation!)
  const fireflySprite = getGlowSprite('rgba(254, 240, 168, 0.92)');
  for (let i = 0; i < 22; i++) {
    const seedX = (i * 239.7) % 1400;
    const seedY = (i * 173.3) % 900;
    const depth = i % 3 === 0 ? 1.18 : 0.72;
    const fx = (((seedX - cameraX * depth + Math.sin(time * 0.7 + i) * 32) % width) + width) % width;
    const fy = (((seedY - cameraY * depth + Math.cos(time * 0.55 + i * 1.3) * 28) % height) + height) % height;
    const blink = 0.22 + Math.pow(Math.sin(time * 2.1 + i * 2.4) * 0.5 + 0.5, 2) * 0.65;
    const r = depth > 1 ? 10 : 5.8;

    ctx.globalAlpha = blink;
    ctx.drawImage(fireflySprite, fx - r, fy - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawMinimap(
  ctx: CanvasRenderingContext2D,
  width: number,
  state: RenderState
): void {
  const mapSize = width < 640 ? 118 : 164;
  const pad = 16;
  const mx = width - mapSize - pad;
  const my = 62;
  const scale = mapSize / WORLD_WIDTH;

  ctx.save();
  ctx.translate(mx, my);

  ctx.fillStyle = 'rgba(10, 16, 13, 0.88)';
  ctx.strokeStyle = 'rgba(226, 232, 224, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(0, 0, mapSize, mapSize, 10);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(2, 2, mapSize - 4, mapSize - 4, 8);
  ctx.clip();

  ctx.strokeStyle = 'rgba(217, 164, 65, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(WORLD_CENTER_X * scale, WORLD_CENTER_Y * scale, 290 * scale, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1.5;
  for (const path of state.world.paths) {
    ctx.beginPath();
    ctx.moveTo(path.x1 * scale, path.y1 * scale);
    ctx.lineTo(path.x2 * scale, path.y2 * scale);
    ctx.stroke();
  }

  // Hidden healing shrines only appear on minimap when player explores within 650px
  for (const s of state.world.shrines) {
    const dist = Math.hypot(state.player.x - s.x, state.player.y - s.y);
    if (dist > 650) continue;
    const ready = s.cooldown <= 0 && s.energy > 0;
    ctx.fillStyle = ready ? '#34d399' : '#475569';
    ctx.beginPath();
    ctx.arc(s.x * scale, s.y * scale, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dropped instant-heal orbs from monsters (5% drop)
  for (const hd of state.healDrops) {
    const hx = hd.x * scale;
    const hy = hd.y * scale;
    ctx.fillStyle = '#6ee7b7';
    ctx.fillRect(hx - 2.5, hy - 0.8, 5, 1.6);
    ctx.fillRect(hx - 0.8, hy - 2.5, 1.6, 5);
  }

  ctx.fillStyle = 'rgba(239, 68, 68, 0.58)';
  for (const e of state.enemies) {
    ctx.fillRect(e.x * scale - 1, e.y * scale - 1, 2.2, 2.2);
  }

  if (state.boss.active) {
    const bx = state.boss.x * scale;
    const by = state.boss.y * scale;
    const pulse = 5 + Math.sin(state.time * 8) * 1.4;
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(bx, by - pulse);
    ctx.lineTo(bx + pulse, by);
    ctx.lineTo(bx, by + pulse);
    ctx.lineTo(bx - pulse, by);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  for (const r of state.remotes) {
    if (!r.alive) continue;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(r.x * scale, r.y * scale, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const px = state.player.x * scale;
  const py = state.player.y * scale;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.player.aimAngle);
  ctx.fillStyle = '#f5d073';
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -3.5);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-4, 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

export function renderGameFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: RenderState
): void {
  initPhotorealisticTextures(ctx);
  const { world, player, time } = state;

  ctx.save();
  ctx.fillStyle = '#090f0c';
  ctx.fillRect(0, 0, width, height);

  const viewLeft = state.cameraX - width / 2 + state.shakeX;
  const viewTop = state.cameraY - height / 2 + state.shakeY;

  ctx.save();
  ctx.translate(-viewLeft, -viewTop);

  // 1. Photorealistic damp mossy forest floor
  const groundPat = forestPattern || getFallbackGrassPattern(ctx);
  ctx.fillStyle = groundPat || '#121d17';
  ctx.fillRect(
    Math.max(0, viewLeft - 40),
    Math.max(0, viewTop - 40),
    width + 80,
    height + 80
  );

  // World clearing atmospheric border mist & boundary wall
  ctx.fillStyle = 'rgba(5, 9, 7, 0.78)';
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_MARGIN);
  ctx.fillRect(0, WORLD_HEIGHT - WORLD_MARGIN, WORLD_WIDTH, WORLD_MARGIN);
  ctx.fillRect(0, WORLD_MARGIN, WORLD_MARGIN, WORLD_HEIGHT - WORLD_MARGIN * 2);
  ctx.fillRect(
    WORLD_WIDTH - WORLD_MARGIN,
    WORLD_MARGIN,
    WORLD_MARGIN,
    WORLD_HEIGHT - WORLD_MARGIN * 2
  );

  ctx.strokeStyle = 'rgba(217, 164, 65, 0.36)';
  ctx.lineWidth = 3;
  ctx.strokeRect(
    WORLD_MARGIN,
    WORLD_MARGIN,
    WORLD_WIDTH - WORLD_MARGIN * 2,
    WORLD_HEIGHT - WORLD_MARGIN * 2
  );

  // 2. Central Ancient Sanctum Plaza with photorealistic cracked granite masonry
  ctx.save();
  ctx.translate(WORLD_CENTER_X, WORLD_CENTER_Y);
  ctx.beginPath();
  ctx.arc(0, 0, 292, 0, Math.PI * 2);
  ctx.fillStyle = stonePattern || '#252d28';
  ctx.fill();

  // Feathered mossy transition around plaza rim
  const rimBlend = ctx.createRadialGradient(0, 0, 235, 0, 0, 294);
  rimBlend.addColorStop(0, 'rgba(0,0,0,0)');
  rimBlend.addColorStop(0.85, 'rgba(12, 22, 16, 0.55)');
  rimBlend.addColorStop(1, 'rgba(10, 19, 14, 0.88)');
  ctx.fillStyle = rimBlend;
  ctx.beginPath();
  ctx.arc(0, 0, 294, 0, Math.PI * 2);
  ctx.fill();

  // Carved glowing sanctum rune rings
  ctx.strokeStyle = state.boss.active ? 'rgba(239, 68, 68, 0.55)' : 'rgba(217, 164, 65, 0.3)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 212, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 122, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 122, Math.sin(a) * 122);
    ctx.lineTo(Math.cos(a) * 278, Math.sin(a) * 278);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Textured Cobblestone Trails with wet rim speculars
  for (const path of world.paths) {
    for (const st of path.stones) {
      if (
        st.x < viewLeft - 40 ||
        st.x > viewLeft + width + 40 ||
        st.y < viewTop - 40 ||
        st.y > viewTop + height + 40
      ) {
        continue;
      }
      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.rotate(st.rot);
      // Soft inset shadow
      ctx.fillStyle = 'rgba(4, 8, 6, 0.55)';
      ctx.beginPath();
      ctx.ellipse(1.5, 2, st.r, st.r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = stonePattern || (st.shade > 0.5 ? '#3a423e' : '#2d3531');
      ctx.beginPath();
      ctx.ellipse(0, 0, st.r, st.r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle damp top-left highlight edge
      ctx.strokeStyle = 'rgba(214, 224, 218, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, st.r * 0.9, st.r * 0.62, 0, Math.PI, Math.PI * 1.9);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Persistent Combat Ground Decals (Scorch craters & shadow ichor — pre-baked sprites)
  const scorchSpr = getGlowSprite('rgba(12, 7, 4, 0.82)');
  const ichorSpr = getGlowSprite('rgba(20, 12, 28, 0.55)');
  for (const d of state.decals) {
    if (
      d.x < viewLeft - d.radius - 20 ||
      d.x > viewLeft + width + d.radius + 20 ||
      d.y < viewTop - d.radius - 20 ||
      d.y > viewTop + height + d.radius + 20
    ) {
      continue;
    }
    const alpha = Math.min(1, d.life / 2.5);
    ctx.globalAlpha = alpha;
    const spr = d.kind === 'scorch' ? scorchSpr : ichorSpr;
    ctx.drawImage(spr, d.x - d.radius, d.y - d.radius, d.radius * 2, d.radius * 2);
  }
  ctx.globalAlpha = 1;

  // 5. Wildflowers & luminescent moss spores
  for (const fl of world.flowers) {
    if (
      fl.x < viewLeft - 10 ||
      fl.x > viewLeft + width + 10 ||
      fl.y < viewTop - 10 ||
      fl.y > viewTop + height + 10
    ) {
      continue;
    }
    ctx.fillStyle = fl.color;
    ctx.globalAlpha = 0.48;
    ctx.beginPath();
    ctx.arc(fl.x, fl.y, fl.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 6. Thorn Fields
  for (const z of state.thornZones) {
    const alpha = Math.min(1, z.life / 0.5) * 0.88;
    ctx.save();
    ctx.translate(z.x, z.y);
    const zg = ctx.createRadialGradient(0, 0, z.radius * 0.15, 0, 0, z.radius);
    zg.addColorStop(
      0,
      z.evolved ? `rgba(16, 185, 129, ${0.28 * alpha})` : `rgba(34, 197, 94, ${0.2 * alpha})`
    );
    zg.addColorStop(1, 'rgba(6, 78, 59, 0)');
    ctx.fillStyle = zg;
    ctx.strokeStyle = z.evolved
      ? `rgba(245, 208, 115, ${0.78 * alpha})`
      : `rgba(74, 222, 128, ${0.62 * alpha})`;
    ctx.lineWidth = z.evolved ? 2.5 : 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const spikeCount = z.evolved ? 14 : 9;
    ctx.strokeStyle = z.evolved
      ? `rgba(167, 243, 208, ${0.88 * alpha})`
      : `rgba(74, 222, 128, ${0.72 * alpha})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < spikeCount; i++) {
      const a = (i / spikeCount) * Math.PI * 2 + (z.evolved ? time * 0.7 : 0);
      const rIn = z.radius * 0.34;
      const rOut = z.radius * 0.88;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
      ctx.lineTo(Math.cos(a + 0.14) * rOut, Math.sin(a + 0.14) * rOut);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 7. Photorealistic Ancient Stone Ruins with directional cast shadows
  for (const ruin of world.ruins) {
    if (
      ruin.x < viewLeft - 130 ||
      ruin.x > viewLeft + width + 130 ||
      ruin.y < viewTop - 130 ||
      ruin.y > viewTop + height + 130
    ) {
      continue;
    }
    ctx.save();
    ctx.translate(ruin.x, ruin.y);
    ctx.rotate(ruin.angle);

    if (ruin.kind === 'slab') {
      ctx.fillStyle = stonePattern || '#333b36';
      ctx.fillRect(-ruin.width / 2, -ruin.height / 2, ruin.width, ruin.height);
      ctx.strokeStyle = 'rgba(200, 214, 206, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-ruin.width / 2, -ruin.height / 2, ruin.width, ruin.height);
    } else if (ruin.kind === 'wall') {
      ctx.fillStyle = 'rgba(2, 6, 4, 0.58)';
      ctx.fillRect(-ruin.width / 2 + 8, -ruin.height / 2 + 10, ruin.width, ruin.height);

      ctx.fillStyle = stonePattern || '#47514b';
      ctx.fillRect(-ruin.width / 2, -ruin.height / 2, ruin.width, ruin.height);

      // Sunlit top-edge bevel
      ctx.fillStyle = 'rgba(220, 232, 224, 0.18)';
      ctx.fillRect(-ruin.width / 2, -ruin.height / 2, ruin.width, 4);
      ctx.fillStyle = 'rgba(4, 8, 6, 0.45)';
      ctx.fillRect(-ruin.width / 2, ruin.height / 2 - 5, ruin.width, 5);
      ctx.strokeStyle = '#19201c';
      ctx.lineWidth = 2;
      ctx.strokeRect(-ruin.width / 2, -ruin.height / 2, ruin.width, ruin.height);
    } else {
      ctx.fillStyle = 'rgba(2, 6, 4, 0.62)';
      ctx.beginPath();
      ctx.ellipse(9, 11, 20, 15, 0.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = stonePattern || '#4f5a53';
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();

      // Cylindrical directional shading
      const pShade = ctx.createRadialGradient(-5, -5, 2, 0, 0, 18);
      pShade.addColorStop(0, 'rgba(226, 236, 230, 0.25)');
      pShade.addColorStop(0.65, 'rgba(0, 0, 0, 0)');
      pShade.addColorStop(1, 'rgba(4, 8, 6, 0.65)');
      ctx.fillStyle = pShade;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1d2420';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 8. 6 Healing Shrines
  for (const shrine of world.shrines) {
    if (
      shrine.x < viewLeft - 140 ||
      shrine.x > viewLeft + width + 140 ||
      shrine.y < viewTop - 140 ||
      shrine.y > viewTop + height + 140
    ) {
      continue;
    }
    drawShrine(ctx, shrine, time);
  }

  // 9. Faceted Luminous XP Crystals
  for (const gem of state.xpGems) {
    if (
      gem.x < viewLeft - 20 ||
      gem.x > viewLeft + width + 20 ||
      gem.y < viewTop - 20 ||
      gem.y > viewTop + height + 20
    ) {
      continue;
    }
    const baseCol = gem.tier === 3 ? '#f59e0b' : gem.tier === 2 ? '#0284c7' : '#10b981';
    const hiCol = gem.tier === 3 ? '#fef08a' : gem.tier === 2 ? '#bae6fd' : '#a7f3d0';
    const sz = gem.tier === 3 ? 7.6 : gem.tier === 2 ? 6 : 4.6;
    const hoverY = Math.sin(time * 5 + gem.x) * 1.8;

    ctx.save();
    ctx.translate(gem.x, gem.y + hoverY);

    // Subtle colored ground glow
    ctx.fillStyle =
      gem.tier === 3
        ? 'rgba(251, 191, 36, 0.24)'
        : gem.tier === 2
          ? 'rgba(56, 189, 248, 0.22)'
          : 'rgba(52, 211, 153, 0.2)';
    ctx.beginPath();
    ctx.arc(0, 2, sz * 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Left sunlit crystal facet
    ctx.fillStyle = hiCol;
    ctx.beginPath();
    ctx.moveTo(0, -sz);
    ctx.lineTo(0, sz);
    ctx.lineTo(-sz * 0.75, 0);
    ctx.closePath();
    ctx.fill();

    // Right shaded crystal facet
    ctx.fillStyle = baseCol;
    ctx.beginPath();
    ctx.moveTo(0, -sz);
    ctx.lineTo(sz * 0.75, 0);
    ctx.lineTo(0, sz);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 9b. Instant Heal Drops (5% monster drop — hovering emerald elixir orb with white vital cross)
  if (state.healDrops.length > 0) {
    const healGlow = getGlowSprite('rgba(52, 211, 153, 0.72)');
    for (const hd of state.healDrops) {
      if (
        hd.x < viewLeft - 36 ||
        hd.x > viewLeft + width + 36 ||
        hd.y < viewTop - 36 ||
        hd.y > viewTop + height + 36
      ) {
        continue;
      }
      const hover = Math.sin(hd.bobPhase) * 2.8;
      const blink = hd.life < 6 ? (Math.sin(time * 16) > 0 ? 1 : 0.35) : 1;
      const pulse = 1 + Math.sin(time * 5 + hd.bobPhase) * 0.1;

      ctx.save();
      ctx.globalAlpha = blink;
      ctx.translate(hd.x, hd.y + hover);

      // Ground halo
      ctx.drawImage(healGlow, -22 * pulse, -22 * pulse, 44 * pulse, 44 * pulse);

      // Outer golden-emerald crystal rim
      ctx.fillStyle = '#065f46';
      ctx.strokeStyle = '#6ee7b7';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner bright emerald heart
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(0, 0, 7.2, 0, Math.PI * 2);
      ctx.fill();

      // Crisp white healing cross
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-1.8, -5.2, 3.6, 10.4);
      ctx.fillRect(-5.2, -1.8, 10.4, 3.6);
      ctx.restore();
    }
  }

  // 10. Volumetric Energy Tethers from Pillars to Boss
  if (state.boss.active) {
    for (const e of state.enemies) {
      if (e.type !== 'pillar') continue;
      ctx.save();
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.32)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y - 8);
      ctx.lineTo(state.boss.x, state.boss.y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(245, 208, 254, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([14, 8]);
      ctx.lineDashOffset = -time * 85;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y - 8);
      ctx.lineTo(state.boss.x, state.boss.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // 11. Enemies
  for (const e of state.enemies) {
    if (
      e.x < viewLeft - 95 ||
      e.x > viewLeft + width + 95 ||
      e.y < viewTop - 95 ||
      e.y > viewTop + height + 95
    ) {
      continue;
    }
    drawEnemy(ctx, e, time);
  }

  // 12. Final Boss
  drawBoss(ctx, state.boss, time);

  // 13. Player Dash Afterimages
  for (const img of player.afterimages) {
    ctx.save();
    ctx.translate(img.x, img.y);
    const ag = ctx.createRadialGradient(0, -4, 2, 0, -4, 18);
    ag.addColorStop(
      0,
      player.cls === 'archer'
        ? `rgba(110, 231, 183, ${img.alpha * 0.5})`
        : `rgba(248, 113, 113, ${img.alpha * 0.5})`
    );
    ag.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ag;
    ctx.beginPath();
    ctx.arc(0, -4, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

    // 14. Remote Allies
  for (const r of state.remotes) {
    if (!r.alive) continue;
    const remoteCycle = (time * (r.cls === 'gunslinger' ? 3.5 : 1.8)) % 1;
    drawCharacterSprite(ctx, {
      cls: r.cls,
      x: r.x,
      y: r.y,
      aimAngle: r.aimAngle,
      walkPhase: r.walkPhase,
      bowDraw: r.cls === 'archer' ? remoteCycle : 0,
      recoilLeft: r.cls === 'gunslinger' && remoteCycle < 0.25 ? 1 - remoteCycle / 0.25 : 0,
      recoilRight:
        r.cls === 'gunslinger' && remoteCycle > 0.5 && remoteCycle < 0.75
          ? 1 - (remoteCycle - 0.5) / 0.25
          : 0,
      shielded: r.shielded,
      dashing: r.dashing,
      scarfTrail: r.scarfTrail,
      name: `${r.name} · Nv.${r.level}`,
      hpRatio: r.hp / Math.max(1, r.maxHp),
      isLocal: false,
      time,
    });
  }

  // 15. Local Player + Orbital Solar Rings
  if (player.alive) {
    const baseWeapon = player.cls === 'archer' ? 'piercing_arrow' : 'dual_shots';
    drawCharacterSprite(ctx, {
      cls: player.cls,
      x: player.x,
      y: player.y,
      aimAngle: player.aimAngle,
      walkPhase: player.walkPhase,
      recoilLeft: player.recoilLeft,
      recoilRight: player.recoilRight,
      bowDraw: player.bowDraw,
      bowReleaseVib: player.bowReleaseVib,
      evolvedBase: player.evolved[baseWeapon],
      hitFlash: player.hitFlash,
      shielded: player.shieldTimer > 0,
      dashing: player.dashTimer > 0,
      scarfTrail: player.scarfTrail,
      name: player.name,
      hpRatio: player.hp / Math.max(1, player.maxHp),
      isLocal: true,
      time,
    });

    // Permanent Energy Shield halo + Active Skill (Q / E / R) visual rings
    if (player.energyShield > 0) {
      const shRatio = player.energyShield / Math.max(1, player.maxEnergyShield);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.35 + shRatio * 0.45})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(player.x, player.y - 3, 25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (player.skillQActive > 0) {
      const qCol = player.cls === 'archer' ? 'rgba(52, 211, 153, 0.72)' : 'rgba(249, 115, 22, 0.72)';
      ctx.save();
      ctx.strokeStyle = qCol;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -time * 42;
      ctx.beginPath();
      ctx.arc(player.x, player.y - 2, 29, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    if (player.skillEActive > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(player.x, player.y - 2, 33, time * 4, time * 4 + Math.PI * 1.35);
      ctx.stroke();
      // Orbiting golden ricochet spark
      const rx = player.x + Math.cos(time * 7) * 33;
      const ry = player.y - 2 + Math.sin(time * 7) * 33;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (player.skillRActive > 0) {
      const rCol = player.cls === 'archer' ? 'rgba(56, 189, 248, 0.88)' : 'rgba(239, 68, 68, 0.88)';
      const rPulse = 37 + Math.sin(time * 12) * 3.5;
      ctx.save();
      ctx.strokeStyle = rCol;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.x, player.y - 2, rPulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const orbLv = player.weapons.orbital_orbs;
    if (orbLv > 0) {
      const evolved = player.evolved.orbital_orbs;
      const orbCount = evolved ? 6 : Math.min(5, orbLv + 1);
      const areaScale = 1 + player.passives.arcane_crystal * 0.15;
      const orbitR = (evolved ? 102 : 74 + orbLv * 5) * areaScale;

      if (evolved) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.3)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(player.x, player.y, orbitR, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (let i = 0; i < orbCount; i++) {
        const a = state.orbitalAngle + (i / orbCount) * Math.PI * 2;
        const ox = player.x + Math.cos(a) * orbitR;
        const oy = player.y + Math.sin(a) * orbitR;
        const orbSize = evolved ? 13.5 : 9.5;

        const g = ctx.createRadialGradient(ox, oy, 1.5, ox, oy, orbSize * 2.2);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.35, evolved ? '#fde047' : '#bae6fd');
        g.addColorStop(0.7, evolved ? 'rgba(249, 115, 22, 0.7)' : 'rgba(59, 130, 246, 0.65)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ox, oy, orbSize * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 16. Projectiles with volumetric motion blur trails
  for (const proj of state.projectiles) {
    if (
      proj.x < viewLeft - 55 ||
      proj.x > viewLeft + width + 55 ||
      proj.y < viewTop - 55 ||
      proj.y > viewTop + height + 55
    ) {
      continue;
    }

    ctx.save();
    ctx.translate(proj.x, proj.y);
    ctx.rotate(proj.angle);

    if (proj.kind === 'arrow' || proj.kind === 'ethereal_arrow') {
      const ev = proj.kind === 'ethereal_arrow';
      const len = ev ? 36 : 24;

      const trail = ctx.createLinearGradient(-len * 1.6, 0, 6, 0);
      trail.addColorStop(0, 'rgba(56, 189, 248, 0)');
      trail.addColorStop(1, ev ? 'rgba(125, 211, 252, 0.75)' : 'rgba(110, 231, 183, 0.5)');
      ctx.strokeStyle = trail;
      ctx.lineWidth = ev ? 8.5 : 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-len * 1.6, 0);
      ctx.lineTo(4, 0);
      ctx.stroke();

      ctx.strokeStyle = ev ? '#ffffff' : '#f5d073';
      ctx.lineWidth = ev ? 3 : 2.1;
      ctx.beginPath();
      ctx.moveTo(-len * 0.6, 0);
      ctx.lineTo(len * 0.55, 0);
      ctx.stroke();

      ctx.fillStyle = ev ? '#7dd3fc' : '#34d399';
      ctx.beginPath();
      ctx.moveTo(len * 0.78, 0);
      ctx.lineTo(len * 0.25, ev ? -5.8 : -3.8);
      ctx.lineTo(len * 0.25, ev ? 5.8 : 3.8);
      ctx.closePath();
      ctx.fill();
    } else if (proj.kind === 'bullet' || proj.kind === 'incandescent_bullet') {
      const ev = proj.kind === 'incandescent_bullet';
      const trail = ctx.createLinearGradient(ev ? -28 : -18, 0, 5, 0);
      trail.addColorStop(0, 'rgba(249, 115, 22, 0)');
      trail.addColorStop(1, ev ? 'rgba(251, 146, 60, 0.85)' : 'rgba(241, 245, 249, 0.55)');
      ctx.strokeStyle = trail;
      ctx.lineWidth = ev ? 8.5 : 3.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ev ? -28 : -18, 0);
      ctx.lineTo(4, 0);
      ctx.stroke();

      ctx.fillStyle = ev ? '#fef08a' : '#ffffff';
      ctx.beginPath();
      ctx.ellipse(3.5, 0, ev ? 8 : 5.2, ev ? 4.4 : 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const glowSpr = getGlowSprite(proj.color);
      const gr = proj.radius * 2.2;
      ctx.drawImage(glowSpr, -gr, -gr, gr * 2, gr * 2);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, proj.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // 17. Chain Lightning Arcs with electric outer bloom
  for (const arc of state.lightningArcs) {
    const a = Math.max(0, arc.life / arc.maxLife);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = arc.evolved
      ? `rgba(167, 139, 250, ${a * 0.45})`
      : `rgba(96, 165, 250, ${a * 0.45})`;
    ctx.lineWidth = arc.evolved ? 11 : 7;
    ctx.beginPath();
    arc.points.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 255, 255, ${a})`;
    ctx.lineWidth = arc.evolved ? 2.6 : 1.8;
    ctx.stroke();
    ctx.restore();
  }

  // 17b. Expanding Skill / Heal Shockwaves
  for (const sw of state.shockwaves) {
    const alpha = Math.max(0, sw.life / Math.max(0.01, sw.maxLife));
    ctx.save();
    ctx.globalAlpha = alpha * 0.88;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = sw.lineWidth * (0.45 + alpha * 0.55);
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 18. Dynamic Additive Point-Light Pass (illuminates damp moss, stones, and entities)
  renderDynamicLightPass(ctx, viewLeft, viewTop, width, height, state);

  // 19. High-detail layered Forest Tree Canopies (overhead depth)
  for (const tree of world.trees) {
    if (
      tree.x < viewLeft - 115 ||
      tree.x > viewLeft + width + 115 ||
      tree.y < viewTop - 115 ||
      tree.y > viewTop + height + 115
    ) {
      continue;
    }
    drawTree(ctx, tree, time);
  }

  // 20. Particles (Smoke, Embers, Sparks, Glow — cached sprite for smoke)
  for (const pt of state.particles) {
    const t = Math.max(0, pt.life / pt.maxLife);
    const a = t * pt.alpha;
    ctx.globalAlpha = a;
    if (pt.kind === 'smoke') {
      const sz = pt.size * (1.8 - t * 0.8);
      const smokeSpr = getGlowSprite(pt.color);
      ctx.drawImage(smokeSpr, pt.x - sz, pt.y - sz, sz * 2, sz * 2);
    } else {
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // 21. Floating combat damage numbers
  ctx.textAlign = 'center';
  for (const ft of state.floatingTexts) {
    const a = Math.max(0, Math.min(1, (ft.life / ft.maxLife) * 1.5));
    ctx.globalAlpha = a;
    ctx.font = `700 ${Math.round(13 * ft.scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore(); // End world camera transform

  // 22. Volumetric Sunbeams (God Rays) & Parallax Forest Fireflies
  renderAtmosphericOverlay(ctx, width, height, state);

  // 23. Cinematic warm-dark rim vignette
  const vig = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.32,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.74
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(3, 7, 5, 0.56)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // 24. Crisp tactical aiming reticle
  ctx.save();
  ctx.translate(state.mouseScreenX, state.mouseScreenY);
  ctx.strokeStyle = 'rgba(245, 208, 115, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.lineTo(-6.5, 0);
  ctx.moveTo(6.5, 0);
  ctx.lineTo(16, 0);
  ctx.moveTo(0, -16);
  ctx.lineTo(0, -6.5);
  ctx.moveTo(0, 6.5);
  ctx.lineTo(0, 16);
  ctx.stroke();
  ctx.fillStyle = '#f5d073';
  ctx.beginPath();
  ctx.arc(0, 0, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 25. Top-right Minimap
  drawMinimap(ctx, width, state);

  ctx.restore();
}
