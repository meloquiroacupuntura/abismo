import { WORLD_CENTER_X, WORLD_CENTER_Y, WORLD_HEIGHT, WORLD_MARGIN, WORLD_WIDTH } from './config';
import { MapId, RuinProp, Shrine, TreeObstacle, VegetationProp, WorldLayout } from './types';

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromRoomCode(roomCode: string, mapId: MapId = 'glade'): number {
  const tag = `${roomCode}_${mapId}`;
  let h = 2166136261;
  for (let i = 0; i < tag.length; i++) {
    h ^= tag.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) || 1337;
}

/**
 * Altura determinística do relevo 3D (em unidades Three.js Y).
 * Mantém a praça central plana (dist < 480) e eleva suavemente colinas, vales e bordas.
 */
export function getTerrainHeightSim(x: number, y: number, mapId: MapId = 'glade'): number {
  const dx = x - WORLD_CENTER_X;
  const dy = y - WORLD_CENTER_Y;
  const dist = Math.hypot(dx, dy);

  // Área central plana para o santuário inicial e batalha do chefe
  if (dist < 470) return 0;

  const t = Math.min(1, (dist - 470) / 520);
  const smoothBlend = t * t * (3 - 2 * t);
  const amp = mapId === 'frozen_ruins' ? 1.48 : 1.18;

  // 4 oitavas rápidas trigonométricas para vales, platôs e ondulações naturais
  const wx = x * 0.00145;
  const wy = y * 0.00145;
  const n1 = Math.sin(wx * 1.15 + wy * 0.55) * Math.cos(wy * 1.05 - wx * 0.42);
  const n2 = Math.sin(wx * 2.45 - wy * 1.85 + 1.3) * 0.48;
  const n3 = Math.cos(wx * 4.1 + wy * 3.7 + 0.7) * 0.22;
  const ridge = Math.sin(wx * 0.7 + wy * 0.9 - 0.6) * 0.52;

  let h = (n1 + n2 + n3 + ridge) * amp * smoothBlend;

  // Elevação dramática de penhasco/crista na borda externa do mapa
  if (dist > 3420) {
    const rimT = Math.min(1, (dist - 3420) / 680);
    h += rimT * rimT * (mapId === 'frozen_ruins' ? 7.8 : 6.2);
  }

  return h;
}

export function generateWorld(roomCode: string, mapId: MapId = 'glade'): WorldLayout {
  const seed = seedFromRoomCode(roomCode, mapId);
  const rand = createRng(seed);
  const isFrozen = mapId === 'frozen_ruins';

  // 6 Altares Rúnicos (Obeliscos de Buff) distribuídos pela arena 8000x8000 (3× área total)
  const shrines: Shrine[] = [];
  const shrineRingDist = 2780;
  const startOffset = rand() * Math.PI * 2;
  const shrineCount = 6;
  for (let i = 0; i < shrineCount; i++) {
    const baseAngle = startOffset + (i / shrineCount) * Math.PI * 2;
    const jitterAngle = (rand() - 0.5) * 0.28;
    const dist = shrineRingDist + (rand() - 0.5) * 620;
    shrines.push({
      id: i,
      x: Math.round(WORLD_CENTER_X + Math.cos(baseAngle + jitterAngle) * dist),
      y: Math.round(WORLD_CENTER_Y + Math.sin(baseAngle + jitterAngle) * dist),
      radius: 68,
      energy: 1,
      maxEnergy: 1,
      cooldown: 0,
      maxCooldown: 48,
      pulsePhase: rand() * Math.PI * 2,
    });
  }

  // 6 Trilhas de pedra/gelo irradiando da praça central até os quadrantes externos
  const paths: WorldLayout['paths'] = [];
  for (let pIdx = 0; pIdx < 6; pIdx++) {
    const stones: Array<{ x: number; y: number; r: number; rot: number; shade: number }> = [];
    const ang = (pIdx / 6) * Math.PI * 2 + 0.3 + (rand() - 0.5) * 0.2;
    const dist = 2150 + rand() * 780;
    const endX = Math.round(WORLD_CENTER_X + Math.cos(ang) * dist);
    const endY = Math.round(WORLD_CENTER_Y + Math.sin(ang) * dist);
    const dx = endX - WORLD_CENTER_X;
    const dy = endY - WORLD_CENTER_Y;
    const steps = Math.floor(dist / 52);
    const perpX = -dy / dist;
    const perpY = dx / dist;

    for (let s = 6; s < steps - 2; s++) {
      const t = s / steps;
      const sway = Math.sin(t * Math.PI * 2.5 + pIdx) * 85;
      const px = WORLD_CENTER_X + dx * t + perpX * sway;
      const py = WORLD_CENTER_Y + dy * t + perpY * sway;

      const clusterCount = 2 + Math.floor(rand() * 2);
      for (let c = 0; c < clusterCount; c++) {
        stones.push({
          x: px + (rand() - 0.5) * 58,
          y: py + (rand() - 0.5) * 58,
          r: 13 + rand() * 19,
          rot: rand() * Math.PI,
          shade: rand(),
        });
      }
    }

    paths.push({
      x1: WORLD_CENTER_X,
      y1: WORLD_CENTER_Y,
      x2: endX,
      y2: endY,
      stones,
    });
  }

  const isNearLandmark = (x: number, y: number, pad: number): boolean => {
    if (Math.hypot(x - WORLD_CENTER_X, y - WORLD_CENTER_Y) < 460 + pad) return true;
    for (const s of shrines) {
      if (Math.hypot(x - s.x, y - s.y) < 195 + pad) return true;
    }
    return false;
  };

  // Ruínas monumentais (anel central + santuários quebrados, pilares e muros espalhados por toda a arena 8000x8000)
  const ruins: RuinProp[] = [];
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + Math.PI / 12;
    const r = 395;
    ruins.push({
      x: WORLD_CENTER_X + Math.cos(ang) * r,
      y: WORLD_CENTER_Y + Math.sin(ang) * r,
      width: 42,
      height: 42,
      angle: ang,
      kind: 'pillar',
      collides: true,
    });
  }

  // Conjuntos arquitetônicos de ruínas (pátios em L / arcos quebrados / linhas de pilares para cobertura tática)
  const clusterCount = isFrozen ? 36 : 30;
  for (let c = 0; c < clusterCount; c++) {
    const cx = WORLD_MARGIN + 320 + rand() * (WORLD_WIDTH - WORLD_MARGIN * 2 - 640);
    const cy = WORLD_MARGIN + 320 + rand() * (WORLD_HEIGHT - WORLD_MARGIN * 2 - 640);
    if (isNearLandmark(cx, cy, 180)) continue;
    const baseRot = rand() * Math.PI * 2;
    // Muro principal quebrado
    ruins.push({
      x: cx,
      y: cy,
      width: 145 + rand() * 75,
      height: 32,
      angle: baseRot,
      kind: 'wall',
      collides: true,
    });
    // Segundo muro perpendicular ou deslocado formando abrigo tático
    const perpDist = 115 + rand() * 45;
    ruins.push({
      x: cx + Math.cos(baseRot + Math.PI * 0.5) * perpDist,
      y: cy + Math.sin(baseRot + Math.PI * 0.5) * perpDist,
      width: 110 + rand() * 60,
      height: 30,
      angle: baseRot + Math.PI * 0.5 + (rand() - 0.5) * 0.2,
      kind: 'wall',
      collides: true,
    });
    // Par de pilares flanqueando a ruína
    for (const side of [-1, 1]) {
      ruins.push({
        x: cx + Math.cos(baseRot) * side * 125,
        y: cy + Math.sin(baseRot) * side * 125,
        width: 44,
        height: 44,
        angle: baseRot,
        kind: 'pillar',
        collides: true,
      });
    }
    // Laje central caída
    ruins.push({
      x: cx + Math.cos(baseRot + Math.PI * 0.5) * 58,
      y: cy + Math.sin(baseRot + Math.PI * 0.5) * 58,
      width: 96 + rand() * 42,
      height: 62 + rand() * 24,
      angle: baseRot,
      kind: 'slab',
      collides: false,
    });
  }

  // Ruínas individuais adicionais: muitos pilares, muros quebrados e lajes
  const ruinCount = isFrozen ? 220 : 195;
  for (let i = 0; i < ruinCount; i++) {
    const x = WORLD_MARGIN + 150 + rand() * (WORLD_WIDTH - WORLD_MARGIN * 2 - 300);
    const y = WORLD_MARGIN + 150 + rand() * (WORLD_HEIGHT - WORLD_MARGIN * 2 - 300);
    if (isNearLandmark(x, y, 75)) continue;

    // Evitar colar em outra ruína sólida
    let tooClose = false;
    for (const existing of ruins) {
      if (existing.collides && Math.hypot(x - existing.x, y - existing.y) < 125) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const roll = rand();
    if (roll < 0.24) {
      ruins.push({
        x,
        y,
        width: 56 + rand() * 34,
        height: 36 + rand() * 20,
        angle: rand() * Math.PI,
        kind: 'slab',
        collides: false,
      });
    } else if (roll < 0.62) {
      ruins.push({
        x,
        y,
        width: 118 + rand() * 78,
        height: 32,
        angle: rand() * Math.PI,
        kind: 'wall',
        collides: true,
      });
    } else {
      ruins.push({
        x,
        y,
        width: 42,
        height: 42,
        angle: rand() * Math.PI,
        kind: 'pillar',
        collides: true,
      });
    }
  }

  // Árvores ancestrais / pinheiros mortos nevados (escala para 8000x8000)
  const trees: TreeObstacle[] = [];
  const treeTarget = isFrozen ? 210 : 285;
  let attempts = 0;
  while (trees.length < treeTarget && attempts < 2800) {
    attempts++;
    const x = WORLD_MARGIN + 110 + rand() * (WORLD_WIDTH - WORLD_MARGIN * 2 - 220);
    const y = WORLD_MARGIN + 110 + rand() * (WORLD_HEIGHT - WORLD_MARGIN * 2 - 220);
    if (isNearLandmark(x, y, 85)) continue;

    let overlap = false;
    for (const t of trees) {
      if (Math.hypot(x - t.x, y - t.y) < (isFrozen ? 215 : 185)) {
        overlap = true;
        break;
      }
    }
    if (overlap) continue;

    for (const r of ruins) {
      if (Math.hypot(x - r.x, y - r.y) < 135) {
        overlap = true;
        break;
      }
    }
    if (overlap) continue;

    trees.push({
      x,
      y,
      trunkRadius: 20 + rand() * 9,
      canopyRadius: 52 + rand() * 28,
      variant: Math.floor(rand() * 3),
      swayOffset: rand() * Math.PI * 2,
    });
  }

  // Vegetação tática & afloramentos (incluindo PEDRAS GIGANTES como obstáculos sólidos!)
  const vegetation: VegetationProp[] = [];
  const isClearForSolid = (x: number, y: number, minGap: number): boolean => {
    if (isNearLandmark(x, y, 52)) return false;
    for (const t of trees) {
      if (Math.hypot(x - t.x, y - t.y) < minGap + t.trunkRadius) return false;
    }
    for (const r of ruins) {
      if (r.collides && Math.hypot(x - r.x, y - r.y) < minGap + Math.max(r.width, r.height) * 0.45) return false;
    }
    for (const v of vegetation) {
      if (v.collides && Math.hypot(x - v.x, y - v.y) < minGap + v.radius) return false;
    }
    return true;
  };

  // 1. Pedras Gigantes / Afloramentos Rochosos & Cristais de Gelo (MUITO mais obstáculos sólidos!)
  const rockTarget = isFrozen ? 270 : 235;
  for (let i = 0; i < 820 && vegetation.filter((v) => v.kind === 'rock_cluster').length < rockTarget; i++) {
    const x = WORLD_MARGIN + 110 + rand() * (WORLD_WIDTH - WORLD_MARGIN * 2 - 220);
    const y = WORLD_MARGIN + 110 + rand() * (WORLD_HEIGHT - WORLD_MARGIN * 2 - 220);
    const isGiant = rand() < 0.45;
    const rad = isGiant ? 44 + rand() * 24 : 26 + rand() * 14;
    if (!isClearForSolid(x, y, 108 + (isGiant ? 28 : 0))) continue;
    vegetation.push({
      x,
      y,
      radius: rad,
      angle: rand() * Math.PI * 2,
      scale: isGiant ? 1.48 + rand() * 0.58 : 0.92 + rand() * 0.38,
      kind: 'rock_cluster',
      collides: true,
      slowFactor: 1,
      tintSeed: rand(),
    });
  }

  // 2. Pinheiros Sombrios / Pinheiros Glaciais
  const pineTarget = isFrozen ? 240 : 205;
  for (let i = 0; i < 760 && vegetation.filter((v) => v.kind === 'pine').length < pineTarget; i++) {
    const x = WORLD_MARGIN + 90 + rand() * (WORLD_WIDTH - WORLD_MARGIN * 2 - 180);
    const y = WORLD_MARGIN + 90 + rand() * (WORLD_HEIGHT - WORLD_MARGIN * 2 - 180);
    if (!isClearForSolid(x, y, 108)) continue;
    vegetation.push({
      x,
      y,
      radius: 18 + rand() * 7,
      angle: rand() * Math.PI * 2,
      scale: 0.9 + rand() * 0.42,
      kind: 'pine',
      collides: true,
      slowFactor: 1,
      tintSeed: rand(),
    });
  }

  // 3. Troncos Caídos / Vigas Congeladas
  const logTarget = isFrozen ? 68 : 98;
  for (let i = 0; i < 520 && vegetation.filter((v) => v.kind === 'fallen_log').length < logTarget; i++) {
    const x = WORLD_MARGIN + 130 + rand() * (WORLD_WIDTH - WORLD_MARGIN * 2 - 260);
    const y = WORLD_MARGIN + 130 + rand() * (WORLD_HEIGHT - WORLD_MARGIN * 2 - 260);
    if (!isClearForSolid(x, y, 118)) continue;
    vegetation.push({
      x,
      y,
      radius: 20,
      length: 108 + rand() * 64,
      angle: rand() * Math.PI,
      scale: 0.95 + rand() * 0.3,
      kind: 'fallen_log',
      collides: true,
      slowFactor: 1,
      tintSeed: rand(),
    });
  }

  // 4. Raízes Retorcidas / Estalagmites de Gelo
  const rootTarget = isFrozen ? 140 : 122;
  for (let i = 0; i < 540 && vegetation.filter((v) => v.kind === 'root').length < rootTarget; i++) {
    const x = WORLD_MARGIN + 100 + rand() * (WORLD_WIDTH - WORLD_MARGIN * 2 - 200);
    const y = WORLD_MARGIN + 100 + rand() * (WORLD_HEIGHT - WORLD_MARGIN * 2 - 200);
    if (!isClearForSolid(x, y, 96)) continue;
    vegetation.push({
      x,
      y,
      radius: 24 + rand() * 10,
      angle: rand() * Math.PI * 2,
      scale: 0.92 + rand() * 0.38,
      kind: 'root',
      collides: true,
      slowFactor: 1,
      tintSeed: rand(),
    });
  }

  // 5. Arbustos Espinhosos / Montes de Neve Profunda (-35% velocidade)
  const brambleTarget = isFrozen ? 155 : 175;
  for (let i = 0; i < 420 && vegetation.filter((v) => v.kind === 'bramble').length < brambleTarget; i++) {
    const x = WORLD_MARGIN + 90 + rand() * (WORLD_WIDTH - WORLD_MARGIN * 2 - 180);
    const y = WORLD_MARGIN + 90 + rand() * (WORLD_HEIGHT - WORLD_MARGIN * 2 - 180);
    if (Math.hypot(x - WORLD_CENTER_X, y - WORLD_CENTER_Y) < 420) continue;
    vegetation.push({
      x,
      y,
      radius: 46 + rand() * 24,
      angle: rand() * Math.PI * 2,
      scale: 0.92 + rand() * 0.32,
      kind: 'bramble',
      collides: false,
      slowFactor: 0.65,
      tintSeed: rand(),
    });
  }

  // 6. Samambaias / Cristais Rasteiros (-20% velocidade)
  const fernTarget = isFrozen ? 260 : 320;
  for (let i = 0; i < fernTarget; i++) {
    const x = WORLD_MARGIN + 70 + rand() * (WORLD_WIDTH - WORLD_MARGIN * 2 - 140);
    const y = WORLD_MARGIN + 70 + rand() * (WORLD_HEIGHT - WORLD_MARGIN * 2 - 140);
    if (Math.hypot(x - WORLD_CENTER_X, y - WORLD_CENTER_Y) < 340) continue;
    vegetation.push({
      x,
      y,
      radius: 34 + rand() * 18,
      angle: rand() * Math.PI * 2,
      scale: 0.9 + rand() * 0.36,
      kind: 'fern',
      collides: false,
      slowFactor: 0.8,
      tintSeed: rand(),
    });
  }

  // Pontos bioluminescentes / flores / fragmentos astrais no solo
  const flowerColors = isFrozen
    ? ['#38bdf8', '#7dd3fc', '#e0f2fe', '#a78bfa', '#bae6fd']
    : ['#d4a94e', '#2dd4bf', '#6ee7b7', '#cbd5e1', '#f59e0b'];
  const flowers: WorldLayout['flowers'] = [];
  for (let i = 0; i < 620; i++) {
    flowers.push({
      x: WORLD_MARGIN + rand() * (WORLD_WIDTH - WORLD_MARGIN * 2),
      y: WORLD_MARGIN + rand() * (WORLD_HEIGHT - WORLD_MARGIN * 2),
      color: flowerColors[Math.floor(rand() * flowerColors.length)],
      size: 2.6 + rand() * 2.8,
    });
  }

  return {
    seed,
    mapId,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    centerX: WORLD_CENTER_X,
    centerY: WORLD_CENTER_Y,
    shrines,
    trees,
    vegetation,
    ruins,
    paths,
    flowers,
  };
}
