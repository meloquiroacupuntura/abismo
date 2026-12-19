import {
  CharacterClass,
  ClassDefinition,
  CombatEnemyType,
  DifficultyPactDefinition,
  EnemyType,
  MapDefinition,
  MapId,
  PassiveDefinition,
  PassiveId,
  RelicDefinition,
  RelicId,
  SynergyRecipe,
  WaveThemeDefinition,
  WeaponDefinition,
  WeaponId,
} from './types';

// Enlarged arena (8000 x 8000 ≈ 3× total area of 4600 x 4600) with natural cliff/forest/glacier borders
export const WORLD_WIDTH = 8000;
export const WORLD_HEIGHT = 8000;
export const WORLD_CENTER_X = WORLD_WIDTH / 2;
export const WORLD_CENTER_Y = WORLD_HEIGHT / 2;
export const WORLD_MARGIN = 180;

// Global difficulty (+30%) & XP progression (+40% harder level up)
export const GLOBAL_DIFFICULTY_MULT = 1.30;
export const GLOBAL_XP_REQ_MULT = 1.40;

export const MAX_WAVES = 10;
export const MAX_PLAYER_LEVEL = 15;
export const MAX_UPGRADE_LEVEL = 5;
export const LEVEL_UP_SHIELD_DURATION = 8.0;
export const HEAL_DROP_CHANCE = 0.008;
export const HEAL_DROP_PCT = 0.20;
export const MAGNET_DROP_CHANCE = 0.003;
export const MAGNET_DROP_GOLDEN_CHANCE = 0.07;
export const POWER_DROP_CHANCE = 0.0045;
export const POWER_DROP_GOLDEN_CHANCE = 0.08;
export const POWER_DROP_MINIBOSS_CHANCE = 0.28;
export const ACCESS_CARD_CHANCE = 0.006;
export const ACCESS_CARD_MINIBOSS_CHANCE = 0.22;
export const ULTIMATE_UNLOCK_LEVEL = 6;
export const SPEED_CDR_PER_LEVEL = 0.05;
export const RICOCHET_MAX_RANGE = 155;
export const MIN_MINI_BOSSES_ON_MAP = 10;
export const MULTIPLAYER_HP_SCALE_PER_ALLY = 0.30;
export const MULTIPLAYER_SPAWN_SCALE_PER_ALLY = 0.30;
export const ROLL_COOLDOWN = 2.15;
export const ROLL_DURATION = 0.34;
export const ROLL_DISTANCE = 148;
export const INITIAL_REROLLS = 3;
export const GOLDEN_HORDE_INTERVAL = 48;
export const GOLDEN_HORDE_DURATION = 11;

export const MAPS: Record<MapId, MapDefinition> = {
  glade: {
    id: 'glade',
    name: 'Clareira do Abismo',
    subtitle: 'Floresta Antiga & Ruínas Sombrias',
    description:
      'Arena ampla de bosque crepuscular e monólitos musgosos. Conclua as 10 ondas para liberar as Ruínas Astrais Congeladas e conquistar suas Asas Crepusculares.',
    difficultyLabel: 'Padrão',
    bossName: 'Colosso do Abismo',
    bossBaseHp: 24050,
    bossTint: 0x3a2024,
    bossEmissive: 0xdc2626,
    rewardRelicId: 'glade_wings',
    accentColor: '#34d399',
    groundTint: 0x263226,
    fogHex: 0x111a18,
    skyHex: 0x131d1b,
    ambientHex: 0x4b5c58,
  },
  frozen_ruins: {
    id: 'frozen_ruins',
    name: 'Ruínas Astrais Congeladas',
    subtitle: 'Nevasca Sombria & Geleiras Rúnicas',
    description:
      'Santuário glacial muito mais hostil castigado por nevascas e hordas reforçadas. Derrote o Soberano Glacial para forjar as Asas Astrais de Gelo.',
    difficultyLabel: 'Difícil (2.0×)',
    bossName: 'Soberano Glacial do Abismo',
    bossBaseHp: 44200,
    bossTint: 0x1e334a,
    bossEmissive: 0x38bdf8,
    rewardRelicId: 'frost_wings',
    requiresMapId: 'glade',
    accentColor: '#38bdf8',
    groundTint: 0x3b4d5e,
    fogHex: 0x101c28,
    skyHex: 0x0f1a26,
    ambientHex: 0x5c7c99,
  },
};

export const RELICS: Record<RelicId, RelicDefinition> = {
  glade_wings: {
    id: 'glade_wings',
    name: 'Asas Crepusculares',
    sourceMapId: 'glade',
    sourceLabel: 'Recompensa: Clareira do Abismo',
    description:
      'Asas forjadas em bronze escuro e plumas esmeraldas com halo rúnico suspenso atrás do herói.',
    bonusText: '+12% Dano · +8% Velocidade · +35 Vida Máx.',
    wingPrimaryHex: '#1f2924',
    wingSecondaryHex: '#34d399',
    haloHex: '#d4a94e',
    damageBonus: 0.12,
    speedBonus: 0.08,
    maxHpBonus: 35,
    cdrBonus: 0,
    shieldBonus: 0,
  },
  frost_wings: {
    id: 'frost_wings',
    name: 'Asas Astrais de Gelo',
    sourceMapId: 'frozen_ruins',
    sourceLabel: 'Recompensa: Ruínas Astrais Congeladas',
    description:
      'Asas de aço glacial translúcido com lâminas de safira e halo celestial giratório visível a todos.',
    bonusText: '+22% Dano · +12% Vel. · -8% CDR · +60 Vida · +40 Escudo',
    wingPrimaryHex: '#1e3a5f',
    wingSecondaryHex: '#38bdf8',
    haloHex: '#7dd3fc',
    damageBonus: 0.22,
    speedBonus: 0.12,
    maxHpBonus: 60,
    cdrBonus: 0.08,
    shieldBonus: 40,
  },
};

export const DIFFICULTY_PACTS: DifficultyPactDefinition[] = [
  {
    id: 'frenzied_horde',
    name: 'Horda Frenética',
    description: '+35% inimigos simultâneos e +14% velocidade de avanço das criaturas.',
    rewardLabel: '+30% XP · +15% Baús',
    hpMult: 1.0,
    speedMult: 1.14,
    spawnMult: 1.35,
    xpMult: 1.3,
    chestBonus: 0.15,
    accentColor: '#f97316',
  },
  {
    id: 'ancient_titans',
    name: 'Titãs Ancestrais',
    description: '+45% vida em todos os monstros, mini-chefes e no chefe final.',
    rewardLabel: '+35% XP · +20% Baús',
    hpMult: 1.45,
    speedMult: 1.0,
    spawnMult: 1.0,
    xpMult: 1.35,
    chestBonus: 0.2,
    accentColor: '#dc2626',
  },
  {
    id: 'abyssal_pace',
    name: 'Ritmo Abissal',
    description: 'Ondas mais intensas com +22% cadência de invocação e maior pressão.',
    rewardLabel: '+25% XP · +15% Baús',
    hpMult: 1.18,
    speedMult: 1.08,
    spawnMult: 1.22,
    xpMult: 1.25,
    chestBonus: 0.15,
    accentColor: '#a855f7',
  },
];

export const SYNERGY_RECIPES: SynergyRecipe[] = [
  {
    id: 'syn_astral_tempest',
    name: 'Tempestade de Lâminas Astrais',
    description: 'Flecha Perfurante + Orbes Orbitais: +20% dano e +14% cadência.',
    requiresWeapons: ['piercing_arrow', 'orbital_orbs'],
    bonusDamageMult: 0.2,
    bonusAtkSpeedMult: 0.14,
    accentColor: '#38bdf8',
  },
  {
    id: 'syn_lotus_lightning',
    name: 'Lótus Relâmpago de Katarina',
    description: 'Adagas Flamejantes + Raios em Cadeia: +24% dano e +16% cadência.',
    requiresWeapons: ['flaming_dagger', 'chain_lightning'],
    bonusDamageMult: 0.24,
    bonusAtkSpeedMult: 0.16,
    accentColor: '#f43f5e',
  },
  {
    id: 'syn_iron_bastion',
    name: 'Fortaleza de Chumbo',
    description: 'Tiros Duplos + Campo de Espinhos: +20% dano e +15% cadência.',
    requiresWeapons: ['dual_shots', 'thorn_field'],
    bonusDamageMult: 0.2,
    bonusAtkSpeedMult: 0.15,
    accentColor: '#f97316',
  },
  {
    id: 'syn_abyss_overdrive',
    name: 'Convergência do Abismo',
    description: 'Raios + Orbes + Espinhos ativos: +18% dano global adicional.',
    requiresWeapons: ['chain_lightning', 'orbital_orbs', 'thorn_field'],
    bonusDamageMult: 0.18,
    bonusAtkSpeedMult: 0.1,
    accentColor: '#d4a94e',
  },
  {
    id: 'syn_cathedral_dawn',
    name: 'Aurora da Catedral',
    description: 'Orbe Sagrado + Orbes Orbitais: +22% poder mágico/cura e +16% cadência.',
    requiresWeapons: ['holy_orb', 'orbital_orbs'],
    bonusDamageMult: 0.22,
    bonusAtkSpeedMult: 0.16,
    accentColor: '#fde047',
  },
];

export const WAVE_THEMES: WaveThemeDefinition[] = [
  {
    index: 0,
    name: 'Bosque Crepuscular',
    bodyTint: 0xadbda9,
    emissiveTint: 0x10b981,
    accentHex: '#34d399',
    fogHex: 0x121b18,
    skyHex: 0x14201c,
    rimHex: 0x8ec5d6,
  },
  {
    index: 1,
    name: 'Pedra & Musgo Antigo',
    bodyTint: 0xaab4a2,
    emissiveTint: 0x65a30d,
    accentHex: '#84cc16',
    fogHex: 0x151c15,
    skyHex: 0x182117,
    rimHex: 0xa3c978,
  },
  {
    index: 2,
    name: 'Culto da Penumbra',
    bodyTint: 0xb6a3c7,
    emissiveTint: 0x9333ea,
    accentHex: '#a855f7',
    fogHex: 0x171221,
    skyHex: 0x1b1526,
    rimHex: 0xb79ae0,
  },
  {
    index: 3,
    name: 'Brasas Vulcânicas',
    bodyTint: 0xc9a391,
    emissiveTint: 0xea580c,
    accentHex: '#f97316',
    fogHex: 0x1f1411,
    skyHex: 0x261712,
    rimHex: 0xe0a179,
  },
  {
    index: 4,
    name: 'Geada Espectral',
    bodyTint: 0xa3bccf,
    emissiveTint: 0x0ea5e9,
    accentHex: '#38bdf8',
    fogHex: 0x101c26,
    skyHex: 0x12222f,
    rimHex: 0x7ab8de,
  },
  {
    index: 5,
    name: 'Pântano Tóxico',
    bodyTint: 0xabc298,
    emissiveTint: 0x16a34a,
    accentHex: '#4ade80',
    fogHex: 0x121c12,
    skyHex: 0x162215,
    rimHex: 0x7ec992,
  },
  {
    index: 6,
    name: 'Crepúsculo Carmesim',
    bodyTint: 0xc79ba4,
    emissiveTint: 0xdc2626,
    accentHex: '#ef4444',
    fogHex: 0x1f1115,
    skyHex: 0x261419,
    rimHex: 0xd9848f,
  },
  {
    index: 7,
    name: 'Vazio Arcano',
    bodyTint: 0xa5a4c9,
    emissiveTint: 0x4f46e5,
    accentHex: '#818cf8',
    fogHex: 0x111224,
    skyHex: 0x15162d,
    rimHex: 0x919ae0,
  },
  {
    index: 8,
    name: 'Eclipse Dourado',
    bodyTint: 0xc9b998,
    emissiveTint: 0xd97706,
    accentHex: '#d4a94e',
    fogHex: 0x1c1710,
    skyHex: 0x241d12,
    rimHex: 0xd9be7e,
  },
  {
    index: 9,
    name: 'Abismo Final',
    bodyTint: 0xc2959d,
    emissiveTint: 0xb91c1c,
    accentHex: '#dc2626',
    fogHex: 0x1a0d11,
    skyHex: 0x211015,
    rimHex: 0xd96c7a,
  },
];

export const FROZEN_WAVE_THEMES: WaveThemeDefinition[] = [
  {
    index: 0,
    name: 'Muralha de Geada',
    bodyTint: 0xbfd4e8,
    emissiveTint: 0x38bdf8,
    accentHex: '#38bdf8',
    fogHex: 0x101c28,
    skyHex: 0x11202f,
    rimHex: 0x93c5fd,
  },
  {
    index: 1,
    name: 'Cripta de Permafrost',
    bodyTint: 0xaec3d6,
    emissiveTint: 0x0284c7,
    accentHex: '#7dd3fc',
    fogHex: 0x0d1723,
    skyHex: 0x101d2b,
    rimHex: 0xbae6fd,
  },
  {
    index: 2,
    name: 'Nevasca Sombria',
    bodyTint: 0xc9d7e6,
    emissiveTint: 0x60a5fa,
    accentHex: '#93c5fd',
    fogHex: 0x162230,
    skyHex: 0x1a2838,
    rimHex: 0xe0f2fe,
  },
  {
    index: 3,
    name: 'Santuário Astral',
    bodyTint: 0xb6b6e0,
    emissiveTint: 0x6366f1,
    accentHex: '#818cf8',
    fogHex: 0x12152a,
    skyHex: 0x161a33,
    rimHex: 0xc7d2fe,
  },
  {
    index: 4,
    name: 'Espelhos de Cristal',
    bodyTint: 0xa7d9de,
    emissiveTint: 0x06b6d4,
    accentHex: '#22d3ee',
    fogHex: 0x0c1e26,
    skyHex: 0x102730,
    rimHex: 0xa5f3fc,
  },
  {
    index: 5,
    name: 'Legião de Inverno',
    bodyTint: 0x9ab0c7,
    emissiveTint: 0x3b82f6,
    accentHex: '#60a5fa',
    fogHex: 0x0e1522,
    skyHex: 0x121b2b,
    rimHex: 0x93c5fd,
  },
  {
    index: 6,
    name: 'Aurora Violeta',
    bodyTint: 0xc5b2d9,
    emissiveTint: 0x8b5cf6,
    accentHex: '#a78bfa',
    fogHex: 0x171229,
    skyHex: 0x1d1733,
    rimHex: 0xddd6fe,
  },
  {
    index: 7,
    name: 'Fenda Sub-Zero',
    bodyTint: 0x9bc7de,
    emissiveTint: 0x0ea5e9,
    accentHex: '#38bdf8',
    fogHex: 0x0a1824,
    skyHex: 0x0d2030,
    rimHex: 0x7dd3fc,
  },
  {
    index: 8,
    name: 'Crepúsculo Ártico',
    bodyTint: 0xd1b3be,
    emissiveTint: 0xe11d48,
    accentHex: '#fb7185',
    fogHex: 0x1c1220,
    skyHex: 0x241629,
    rimHex: 0xfecdd3,
  },
  {
    index: 9,
    name: 'Trono do Soberano Glacial',
    bodyTint: 0xb7d4f0,
    emissiveTint: 0x38bdf8,
    accentHex: '#38bdf8',
    fogHex: 0x0a1626,
    skyHex: 0x0c1b2e,
    rimHex: 0xe0f2fe,
  },
];

export const MINI_BOSS_TITLES: Record<CombatEnemyType, string> = {
  stalker: 'Lobo Alfa das Sombras',
  golem: 'Guardião de Granito',
  cultist: 'Arquimago da Penumbra',
  bomber: 'Coração Magmático',
  wisp: 'Chama Astral Ancestral',
  knight: 'General Abissal',
  spider: 'Rainha Aracnídea',
  wraith: 'Ceifador Espectral',
  slime: 'Colosso Corrosivo',
  brute: 'Senhor Ogro',
};

export interface SkillDefinition {
  name: string;
  duration: number;
  cooldown: number;
  description: string;
  color: string;
  unlockLevel?: number;
}

export const CLASS_SKILLS: Record<
  CharacterClass,
  { q: SkillDefinition; e: SkillDefinition; r: SkillDefinition }
> = {
  archer: {
    q: {
      name: 'Saraivada Etérea',
      duration: 4.0,
      cooldown: 5.0,
      description:
        'Ativa por 4s (recarga base 5s): dispara leques amplos de flechas perfurantes de alto dano contra vários monstros.',
      color: '#10b981',
    },
    e: {
      name: 'Flechas Ricochete',
      duration: 5.0,
      cooldown: 5.0,
      description:
        'Ativa por 5s (recarga base 5s): flechas ricocheteiam em monstros bem próximos em área concentrada.',
      color: '#d4a94e',
    },
    r: {
      name: 'Tempestade Gélida Astral',
      duration: 4.5,
      cooldown: 10.5,
      unlockLevel: ULTIMATE_UNLOCK_LEVEL,
      description:
        'Suprema Nv. 6 · Ativa por 4.5s: flechas ganham alta chance de congelar e reduzir drasticamente a velocidade dos monstros.',
      color: '#38bdf8',
    },
  },
  gunslinger: {
    q: {
      name: 'Rajada Incandescente',
      duration: 4.0,
      cooldown: 5.0,
      description:
        'Ativa por 4s (recarga base 5s): dispara rajadas explosivas de alto calibre que detonam em área.',
      color: '#f97316',
    },
    e: {
      name: 'Balas Ricochete',
      duration: 5.0,
      cooldown: 5.0,
      description:
        'Ativa por 5s (recarga base 5s): tiros ricocheteiam em monstros bem próximos em área concentrada.',
      color: '#d4a94e',
    },
    r: {
      name: 'Julgamento Carmesim',
      duration: 4.0,
      cooldown: 10.0,
      unlockLevel: ULTIMATE_UNLOCK_LEVEL,
      description:
        'Suprema Nv. 6 · Ativa por 4s (recarga base 10s): explosão incendiária seguida por um furacão contínuo de tiros explosivos.',
      color: '#ef4444',
    },
  },
  assassin: {
    q: {
      name: 'Saraivada Flamejante',
      duration: 4.0,
      cooldown: 5.0,
      description:
        'Ativa por 4s (recarga base 5s): arremessa leques de adagas curvas serrilhadas de aço carmesim com alto dano crítico.',
      color: '#dc2626',
    },
    e: {
      name: 'Adagas Ricochete',
      duration: 5.0,
      cooldown: 5.0,
      description:
        'Ativa por 5s (recarga base 5s): adagas saltam em brasa entre inimigos bem próximos.',
      color: '#d4a94e',
    },
    r: {
      name: 'Passo das Sombras',
      duration: 3.6,
      cooldown: 10.0,
      unlockLevel: ULTIMATE_UNLOCK_LEVEL,
      description:
        'Suprema Nv. 6 · Ativa por 3.6s: teleporta repetidamente até o cursor do mouse causando explosões de lâminas em área.',
      color: '#dc2626',
    },
  },
  priest: {
    q: {
      name: 'Santuário de Cura',
      duration: 0.6,
      cooldown: 5.5,
      description:
        'Invoca um círculo sagrado dourado que restaura instantaneamente grande quantidade de vida sua e dos aliados próximos.',
      color: '#34d399',
    },
    e: {
      name: 'Bênção Divina',
      duration: 6.5,
      cooldown: 9.0,
      description:
        'Abençoa você e aliados próximos com +30% de dano global durante 6.5 segundos.',
      color: '#fbbf24',
    },
    r: {
      name: 'Graça Celeste',
      duration: 7.0,
      cooldown: 13.0,
      unlockLevel: ULTIMATE_UNLOCK_LEVEL,
      description:
        'Suprema Nv. 6 · Reduz o cooldown das habilidades (-30%) e aumenta a velocidade de movimento (+28%) do time por 7s.',
      color: '#fde047',
    },
  },
};

export const CLASSES: Record<CharacterClass, ClassDefinition> = {
  archer: {
    id: 'archer',
    name: 'Guardiã Silvestre',
    title: 'Arqueira da Clareira',
    description:
      'Empunha um arco longo recurvo e dispara flechas rápidas e perfurantes que atravessam fileiras inteiras de criaturas.',
    baseWeapon: 'piercing_arrow',
    maxHp: 108,
    speed: 228,
    dashCooldown: 2.2,
    dashDistance: 175,
    accentColor: '#34d399',
  },
  gunslinger: {
    id: 'gunslinger',
    name: 'Atiradora Errante',
    title: 'Pistoleira dos Ermos',
    description:
      'Armada com dois revólveres prateados, dispara rajadas alternadas de altíssima cadência com agilidade superior.',
    baseWeapon: 'dual_shots',
    maxHp: 98,
    speed: 242,
    dashCooldown: 1.85,
    dashDistance: 190,
    accentColor: '#ef4444',
  },
  assassin: {
    id: 'assassin',
    name: 'Lâmina Escarlate',
    title: 'Assassina Sinistra',
    description:
      'Trajando armadura de aço sombrio e manto púrpura, arremessa pares de adagas curvas serrilhadas incandescentes inspiradas em Katarina.',
    baseWeapon: 'flaming_dagger',
    maxHp: 102,
    speed: 258,
    dashCooldown: 1.55,
    dashDistance: 215,
    accentColor: '#dc2626',
  },
  priest: {
    id: 'priest',
    name: 'Sumo Sacerdotisa',
    title: 'Suporte Celestial',
    description:
      'Inspirada em Ragnarok, dispara orbes solares que curam aliados online e ferem monstros. Cura com Q, buffa dano com E e reduz cooldown + acelera o time com R.',
    baseWeapon: 'holy_orb',
    maxHp: 114,
    speed: 224,
    dashCooldown: 2.0,
    dashDistance: 170,
    accentColor: '#f59e0b',
  },
};

export const WEAPONS: Record<WeaponId, WeaponDefinition> = {
  piercing_arrow: {
    id: 'piercing_arrow',
    name: 'Flecha Perfurante',
    evolvedName: 'Tempestade de Flechas Etéreas',
    evolvedPassive: 'precision_gloves',
    description: 'Dispara flechas ágeis na direção da mira que perfuram múltiplos inimigos.',
    evolvedDescription:
      'Dispara leques de flechas espectrais gigantes com perfuração infinita e rastros etéreos.',
    classRestriction: 'archer',
    color: '#34d399',
    evolvedColor: '#38bdf8',
  },
  dual_shots: {
    id: 'dual_shots',
    name: 'Tiros Duplos',
    evolvedName: 'Chuva de Chumbo Incandescente',
    evolvedPassive: 'heavy_ammo',
    description: 'Rajadas alternadas rápidas dos dois revólveres na direção do cursor.',
    evolvedDescription:
      'Dispara rajadas densas de projéteis incandescentes que explodem em área ao atingir alvos.',
    classRestriction: 'gunslinger',
    color: '#e2e8f0',
    evolvedColor: '#f97316',
  },
  flaming_dagger: {
    id: 'flaming_dagger',
    name: 'Adagas Sinistras',
    evolvedName: 'Tormenta de Katarina',
    evolvedPassive: 'light_boots',
    description: 'Arremessa adagas curvas serrilhadas de aço carmesim que giram e atravessam inimigos.',
    evolvedDescription:
      'Dispara rajadas intensas de lâminas curvas em brasa que detonam em chamas escarlates.',
    classRestriction: 'assassin',
    color: '#dc2626',
    evolvedColor: '#f97316',
  },
  holy_orb: {
    id: 'holy_orb',
    name: 'Orbe Sagrado',
    evolvedName: 'Aurora da Catedral',
    evolvedPassive: 'arcane_crystal',
    description: 'Esfera de luz celestial que causa dano aos monstros e cura qualquer amigo online atingido.',
    evolvedDescription:
      'Rajadas prismáticas sagradas que curam aliados em área e purificam hordas com explosões douradas.',
    classRestriction: 'priest',
    color: '#fde047',
    evolvedColor: '#fef9c3',
  },
  orbital_orbs: {
    id: 'orbital_orbs',
    name: 'Orbes Orbitais',
    evolvedName: 'Coroa Solar Perpétua',
    evolvedPassive: 'arcane_crystal',
    description: 'Esferas rúnicas orbitam o herói, cortando e repelindo inimigos próximos.',
    evolvedDescription:
      'Seis anéis solares flamejantes giram em alta rotação, incinerando qualquer ameaça ao redor.',
    color: '#60a5fa',
    evolvedColor: '#fbbf24',
  },
  chain_lightning: {
    id: 'chain_lightning',
    name: 'Raios em Cadeia',
    evolvedName: 'Tormenta Voltaica',
    evolvedPassive: 'precision_gloves',
    description: 'Invoca descargas elétricas que saltam entre os inimigos mais próximos.',
    evolvedDescription:
      'Relâmpagos constantes de alta voltagem saltam por até 12 alvos com ondas de choque.',
    color: '#93c5fd',
    evolvedColor: '#a78bfa',
  },
  thorn_field: {
    id: 'thorn_field',
    name: 'Campo de Espinhos',
    evolvedName: 'Jardim Abissal de Lâminas',
    evolvedPassive: 'light_boots',
    description: 'Cria zonas de espinhos sob os inimigos, causando dano contínuo e lentidão.',
    evolvedDescription:
      'Santuários amplos de lâminas espectrais prendem hordas inteiras e causam dano massivo.',
    color: '#4ade80',
    evolvedColor: '#10b981',
  },
};

export const PASSIVES: Record<PassiveId, PassiveDefinition> = {
  precision_gloves: {
    id: 'precision_gloves',
    name: 'Luvas de Precisão',
    description: 'Aumenta a velocidade de ataque e reduz recarga de todas as armas em +14% por nível.',
    shortBonus: '+14% Velocidade de Ataque',
    color: '#38bdf8',
  },
  light_boots: {
    id: 'light_boots',
    name: 'Botas Leves',
    description: 'Aumenta a velocidade de movimento em +10% e reduz recarga da esquiva em 8%.',
    shortBonus: '+10% Velocidade · -8% Esquiva',
    color: '#4ade80',
  },
  arcane_crystal: {
    id: 'arcane_crystal',
    name: 'Cristal Arcano',
    description: 'Expande a área e o alcance das armas em +15% e o raio de coleta de XP em +22%.',
    shortBonus: '+15% Área · +22% Imã XP',
    color: '#c084fc',
  },
  heavy_ammo: {
    id: 'heavy_ammo',
    name: 'Munição Pesada',
    description: 'Aumenta o dano global de todas as armas e projéteis em +18% por nível.',
    shortBonus: '+18% Dano Global',
    color: '#d4a94e',
  },
};

export interface WaveDefinition {
  wave: number;
  duration: number;
  spawnInterval: number;
  maxEnemies: number;
  hpScale: number;
  speedScale: number;
  bossMinionType: CombatEnemyType;
  weights: Record<CombatEnemyType, number>;
  announcement: string;
}

// Map 1: Clareira do Abismo (10 thematic waves, 5-10 distinct monsters per wave)
export const WAVES: WaveDefinition[] = [
  {
    wave: 1,
    duration: 30,
    spawnInterval: 0.78,
    maxEnemies: 38,
    hpScale: 1.05,
    speedScale: 1.06,
    bossMinionType: 'stalker',
    weights: {
      stalker: 36,
      slime: 24,
      spider: 18,
      golem: 12,
      wisp: 10,
      cultist: 0,
      bomber: 0,
      knight: 0,
      wraith: 0,
      brute: 0,
    },
    announcement: 'Onda 1 · Bosque Crepuscular',
  },
  {
    wave: 2,
    duration: 32,
    spawnInterval: 0.68,
    maxEnemies: 46,
    hpScale: 1.32,
    speedScale: 1.1,
    bossMinionType: 'spider',
    weights: {
      stalker: 26,
      slime: 18,
      spider: 18,
      golem: 14,
      wisp: 12,
      cultist: 12,
      bomber: 0,
      knight: 0,
      wraith: 0,
      brute: 0,
    },
    announcement: 'Onda 2 · Pedra & Musgo Antigo',
  },
  {
    wave: 3,
    duration: 34,
    spawnInterval: 0.6,
    maxEnemies: 54,
    hpScale: 1.62,
    speedScale: 1.15,
    bossMinionType: 'cultist',
    weights: {
      stalker: 20,
      slime: 14,
      spider: 15,
      golem: 12,
      wisp: 12,
      cultist: 15,
      bomber: 12,
      knight: 0,
      wraith: 0,
      brute: 0,
    },
    announcement: 'Onda 3 · Culto da Penumbra',
  },
  {
    wave: 4,
    duration: 35,
    spawnInterval: 0.54,
    maxEnemies: 62,
    hpScale: 1.98,
    speedScale: 1.19,
    bossMinionType: 'bomber',
    weights: {
      stalker: 16,
      slime: 12,
      spider: 13,
      golem: 11,
      wisp: 12,
      cultist: 13,
      bomber: 13,
      knight: 10,
      wraith: 0,
      brute: 0,
    },
    announcement: 'Onda 4 · Brasas Vulcânicas',
  },
  {
    wave: 5,
    duration: 36,
    spawnInterval: 0.49,
    maxEnemies: 68,
    hpScale: 2.38,
    speedScale: 1.23,
    bossMinionType: 'wisp',
    weights: {
      stalker: 14,
      slime: 11,
      spider: 12,
      golem: 11,
      wisp: 14,
      cultist: 12,
      bomber: 12,
      knight: 14,
      wraith: 0,
      brute: 0,
    },
    announcement: 'Onda 5 · Geada Espectral',
  },
  {
    wave: 6,
    duration: 37,
    spawnInterval: 0.45,
    maxEnemies: 74,
    hpScale: 2.86,
    speedScale: 1.27,
    bossMinionType: 'slime',
    weights: {
      stalker: 12,
      slime: 14,
      spider: 12,
      golem: 10,
      wisp: 10,
      cultist: 12,
      bomber: 10,
      knight: 10,
      wraith: 10,
      brute: 0,
    },
    announcement: 'Onda 6 · Pântano Tóxico',
  },
  {
    wave: 7,
    duration: 38,
    spawnInterval: 0.42,
    maxEnemies: 80,
    hpScale: 3.42,
    speedScale: 1.31,
    bossMinionType: 'knight',
    weights: {
      stalker: 11,
      slime: 9,
      spider: 10,
      golem: 10,
      wisp: 10,
      cultist: 11,
      bomber: 10,
      knight: 11,
      wraith: 10,
      brute: 8,
    },
    announcement: 'Onda 7 · Crepúsculo Carmesim',
  },
  {
    wave: 8,
    duration: 39,
    spawnInterval: 0.39,
    maxEnemies: 86,
    hpScale: 4.05,
    speedScale: 1.35,
    bossMinionType: 'wraith',
    weights: {
      stalker: 10,
      slime: 8,
      spider: 10,
      golem: 10,
      wisp: 11,
      cultist: 11,
      bomber: 10,
      knight: 11,
      wraith: 11,
      brute: 8,
    },
    announcement: 'Onda 8 · Vazio Arcano',
  },
  {
    wave: 9,
    duration: 40,
    spawnInterval: 0.36,
    maxEnemies: 92,
    hpScale: 4.78,
    speedScale: 1.39,
    bossMinionType: 'brute',
    weights: {
      stalker: 10,
      slime: 8,
      spider: 9,
      golem: 10,
      wisp: 10,
      cultist: 11,
      bomber: 11,
      knight: 11,
      wraith: 11,
      brute: 9,
    },
    announcement: 'Onda 9 · Eclipse Dourado',
  },
  {
    wave: 10,
    duration: 999,
    spawnInterval: 0.85,
    maxEnemies: 64,
    hpScale: 5.35,
    speedScale: 1.42,
    bossMinionType: 'golem',
    weights: {
      stalker: 11,
      slime: 8,
      spider: 10,
      golem: 10,
      wisp: 10,
      cultist: 10,
      bomber: 10,
      knight: 11,
      wraith: 11,
      brute: 9,
    },
    announcement: 'Onda Final · O Colosso do Abismo Desperta',
  },
];

// Map 2: Ruínas Astrais Congeladas (distinct glacial enemy mixes, significantly harder!)
export const FROZEN_WAVES: WaveDefinition[] = [
  {
    wave: 1,
    duration: 30,
    spawnInterval: 0.65,
    maxEnemies: 46,
    hpScale: 1.95,
    speedScale: 1.15,
    bossMinionType: 'wisp',
    weights: {
      stalker: 0,
      slime: 0,
      spider: 16,
      golem: 16,
      wisp: 24,
      cultist: 14,
      bomber: 0,
      knight: 18,
      wraith: 12,
      brute: 0,
    },
    announcement: 'Onda 1 · Muralha de Geada',
  },
  {
    wave: 2,
    duration: 32,
    spawnInterval: 0.58,
    maxEnemies: 52,
    hpScale: 2.38,
    speedScale: 1.19,
    bossMinionType: 'knight',
    weights: {
      stalker: 12,
      slime: 0,
      spider: 14,
      golem: 16,
      wisp: 18,
      cultist: 14,
      bomber: 0,
      knight: 16,
      wraith: 10,
      brute: 0,
    },
    announcement: 'Onda 2 · Cripta de Permafrost',
  },
  {
    wave: 3,
    duration: 34,
    spawnInterval: 0.52,
    maxEnemies: 60,
    hpScale: 2.86,
    speedScale: 1.24,
    bossMinionType: 'wraith',
    weights: {
      stalker: 12,
      slime: 10,
      spider: 12,
      golem: 12,
      wisp: 14,
      cultist: 12,
      bomber: 8,
      knight: 10,
      wraith: 10,
      brute: 0,
    },
    announcement: 'Onda 3 · Nevasca Sombria',
  },
  {
    wave: 4,
    duration: 35,
    spawnInterval: 0.48,
    maxEnemies: 68,
    hpScale: 3.45,
    speedScale: 1.28,
    bossMinionType: 'cultist',
    weights: {
      stalker: 10,
      slime: 8,
      spider: 10,
      golem: 11,
      wisp: 14,
      cultist: 13,
      bomber: 10,
      knight: 12,
      wraith: 12,
      brute: 0,
    },
    announcement: 'Onda 4 · Santuário Astral',
  },
  {
    wave: 5,
    duration: 36,
    spawnInterval: 0.44,
    maxEnemies: 74,
    hpScale: 4.12,
    speedScale: 1.32,
    bossMinionType: 'bomber',
    weights: {
      stalker: 9,
      slime: 8,
      spider: 10,
      golem: 11,
      wisp: 13,
      cultist: 11,
      bomber: 12,
      knight: 10,
      wraith: 10,
      brute: 6,
    },
    announcement: 'Onda 5 · Espelhos de Cristal',
  },
  {
    wave: 6,
    duration: 37,
    spawnInterval: 0.41,
    maxEnemies: 82,
    hpScale: 4.88,
    speedScale: 1.36,
    bossMinionType: 'brute',
    weights: {
      stalker: 8,
      slime: 8,
      spider: 9,
      golem: 11,
      wisp: 12,
      cultist: 10,
      bomber: 10,
      knight: 12,
      wraith: 10,
      brute: 10,
    },
    announcement: 'Onda 6 · Legião de Inverno',
  },
  {
    wave: 7,
    duration: 38,
    spawnInterval: 0.38,
    maxEnemies: 88,
    hpScale: 5.75,
    speedScale: 1.39,
    bossMinionType: 'spider',
    weights: {
      stalker: 8,
      slime: 8,
      spider: 11,
      golem: 10,
      wisp: 11,
      cultist: 10,
      bomber: 10,
      knight: 11,
      wraith: 11,
      brute: 10,
    },
    announcement: 'Onda 7 · Aurora Violeta',
  },
  {
    wave: 8,
    duration: 39,
    spawnInterval: 0.35,
    maxEnemies: 94,
    hpScale: 6.72,
    speedScale: 1.42,
    bossMinionType: 'golem',
    weights: {
      stalker: 7,
      slime: 7,
      spider: 9,
      golem: 12,
      wisp: 11,
      cultist: 11,
      bomber: 10,
      knight: 12,
      wraith: 11,
      brute: 10,
    },
    announcement: 'Onda 8 · Fenda Sub-Zero',
  },
  {
    wave: 9,
    duration: 40,
    spawnInterval: 0.33,
    maxEnemies: 98,
    hpScale: 7.85,
    speedScale: 1.45,
    bossMinionType: 'wraith',
    weights: {
      stalker: 8,
      slime: 6,
      spider: 8,
      golem: 11,
      wisp: 11,
      cultist: 11,
      bomber: 10,
      knight: 12,
      wraith: 12,
      brute: 11,
    },
    announcement: 'Onda 9 · Crepúsculo Ártico',
  },
  {
    wave: 10,
    duration: 999,
    spawnInterval: 0.72,
    maxEnemies: 72,
    hpScale: 8.6,
    speedScale: 1.48,
    bossMinionType: 'knight',
    weights: {
      stalker: 8,
      slime: 6,
      spider: 9,
      golem: 11,
      wisp: 11,
      cultist: 10,
      bomber: 10,
      knight: 13,
      wraith: 11,
      brute: 11,
    },
    announcement: 'Onda Final · O Soberano Glacial Desperta',
  },
];

const scaleWave = (w: WaveDefinition): WaveDefinition => ({
  ...w,
  spawnInterval: Number((w.spawnInterval / 1.18).toFixed(2)),
  maxEnemies: Math.round(w.maxEnemies * 1.22),
  hpScale: Number((w.hpScale * GLOBAL_DIFFICULTY_MULT).toFixed(3)),
  speedScale: Number((w.speedScale * 1.10).toFixed(3)),
});

const SCALED_WAVES: WaveDefinition[] = WAVES.map(scaleWave);
const SCALED_FROZEN_WAVES: WaveDefinition[] = FROZEN_WAVES.map(scaleWave);

export function getWavesForMap(mapId: MapId): WaveDefinition[] {
  return mapId === 'frozen_ruins' ? SCALED_FROZEN_WAVES : SCALED_WAVES;
}

export function getWaveThemesForMap(mapId: MapId): WaveThemeDefinition[] {
  return mapId === 'frozen_ruins' ? FROZEN_WAVE_THEMES : WAVE_THEMES;
}

export const ENEMY_BASE_STATS: Record<
  EnemyType,
  {
    name: string;
    hp: number;
    speed: number;
    radius: number;
    damage: number;
    xp: number;
    knockbackResist: number;
  }
> = {
  stalker: {
    name: 'Rastejador das Sombras',
    hp: 40,
    speed: 124,
    radius: 14,
    damage: 14,
    xp: 9,
    knockbackResist: 0.12,
  },
  golem: {
    name: 'Brutamonte de Pedra',
    hp: 225,
    speed: 50,
    radius: 34,
    damage: 28,
    xp: 26,
    knockbackResist: 0.9,
  },
  cultist: {
    name: 'Cultista Atirador',
    hp: 86,
    speed: 78,
    radius: 17,
    damage: 18,
    xp: 18,
    knockbackResist: 0.25,
  },
  bomber: {
    name: 'Explosivo Ígneo',
    hp: 66,
    speed: 96,
    radius: 16,
    damage: 40,
    xp: 16,
    knockbackResist: 0.2,
  },
  wisp: {
    name: 'Fogo-Fátuo Espectral',
    hp: 62,
    speed: 88,
    radius: 14,
    damage: 16,
    xp: 15,
    knockbackResist: 0.35,
  },
  knight: {
    name: 'Cavaleiro Abissal',
    hp: 165,
    speed: 74,
    radius: 23,
    damage: 26,
    xp: 24,
    knockbackResist: 0.72,
  },
  spider: {
    name: 'Aracnídeo Venenoso',
    hp: 58,
    speed: 132,
    radius: 15,
    damage: 15,
    xp: 12,
    knockbackResist: 0.1,
  },
  wraith: {
    name: 'Espectro Sombrio',
    hp: 124,
    speed: 108,
    radius: 20,
    damage: 24,
    xp: 21,
    knockbackResist: 0.45,
  },
  slime: {
    name: 'Gosma Corrosiva',
    hp: 80,
    speed: 64,
    radius: 16,
    damage: 15,
    xp: 13,
    knockbackResist: 0.3,
  },
  brute: {
    name: 'Ogro Titânico',
    hp: 315,
    speed: 62,
    radius: 36,
    damage: 34,
    xp: 34,
    knockbackResist: 0.94,
  },
  pillar: {
    name: 'Pilar de Energia',
    hp: 680,
    speed: 0,
    radius: 28,
    damage: 0,
    xp: 45,
    knockbackResist: 1.0,
  },
};

export function xpRequiredForLevel(level: number): number {
  if (level >= MAX_PLAYER_LEVEL) {
    return Math.round(1250 * GLOBAL_XP_REQ_MULT);
  }
  return Math.round((160 + level * 98 + Math.pow(level, 1.72) * 34) * GLOBAL_XP_REQ_MULT);
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}
