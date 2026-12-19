export type CharacterClass = 'archer' | 'gunslinger' | 'assassin' | 'priest';

export type MapId = 'glade' | 'frozen_ruins';

export type RelicId = 'glade_wings' | 'frost_wings';

export type PactId = 'frenzied_horde' | 'ancient_titans' | 'abyssal_pace';

export type EnemyAttackPhase = 'chase' | 'windup' | 'strike' | 'recover';

export type WeaponId =
  | 'piercing_arrow'
  | 'dual_shots'
  | 'flaming_dagger'
  | 'holy_orb'
  | 'orbital_orbs'
  | 'chain_lightning'
  | 'thorn_field';

export type PassiveId =
  | 'precision_gloves'
  | 'light_boots'
  | 'arcane_crystal'
  | 'heavy_ammo';

export type EnemyType =
  | 'stalker'
  | 'golem'
  | 'cultist'
  | 'bomber'
  | 'wisp'
  | 'knight'
  | 'spider'
  | 'wraith'
  | 'slime'
  | 'brute'
  | 'pillar';

export type CombatEnemyType = Exclude<EnemyType, 'pillar'>;

export type BossPattern =
  | 'idle'
  | 'bullet_hell'
  | 'teleport_dash'
  | 'summon_minions'
  | 'meteor_rain'
  | 'double_nova'
  | 'gravity_vortex';

export type GamePhase = 'lobby' | 'playing' | 'victory' | 'defeat';

export interface WaveThemeDefinition {
  index: number;
  name: string;
  bodyTint: number;
  emissiveTint: number;
  accentHex: string;
  fogHex: number;
  skyHex: number;
  rimHex: number;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  difficultyLabel: string;
  bossName: string;
  bossBaseHp: number;
  bossTint: number;
  bossEmissive: number;
  rewardRelicId: RelicId;
  requiresMapId?: MapId;
  accentColor: string;
  groundTint: number;
  fogHex: number;
  skyHex: number;
  ambientHex: number;
}

export interface RelicDefinition {
  id: RelicId;
  name: string;
  sourceMapId: MapId;
  sourceLabel: string;
  description: string;
  bonusText: string;
  wingPrimaryHex: string;
  wingSecondaryHex: string;
  haloHex: string;
  damageBonus: number;
  speedBonus: number;
  maxHpBonus: number;
  cdrBonus: number;
  shieldBonus: number;
}

export interface DifficultyPactDefinition {
  id: PactId;
  name: string;
  description: string;
  rewardLabel: string;
  hpMult: number;
  speedMult: number;
  spawnMult: number;
  xpMult: number;
  chestBonus: number;
  accentColor: string;
}

export interface SynergyRecipe {
  id: string;
  name: string;
  description: string;
  requiresWeapons: WeaponId[];
  bonusDamageMult: number;
  bonusAtkSpeedMult: number;
  accentColor: string;
}

export interface ClassDefinition {
  id: CharacterClass;
  name: string;
  title: string;
  description: string;
  baseWeapon: WeaponId;
  maxHp: number;
  speed: number;
  dashCooldown: number;
  dashDistance: number;
  accentColor: string;
}

export interface WeaponDefinition {
  id: WeaponId;
  name: string;
  evolvedName: string;
  evolvedPassive: PassiveId;
  description: string;
  evolvedDescription: string;
  classRestriction?: CharacterClass;
  color: string;
  evolvedColor: string;
}

export interface PassiveDefinition {
  id: PassiveId;
  name: string;
  description: string;
  shortBonus: string;
  color: string;
}

export interface UpgradeChoice {
  id: string;
  kind: 'speed' | 'multishot' | 'vitality' | 'weapon' | 'passive' | 'evolution' | 'heal';
  weaponId?: WeaponId;
  passiveId?: PassiveId;
  title: string;
  subtitle: string;
  description: string;
  nextLevel?: number;
  maxLevel?: number;
  isMaxed?: boolean;
  isNew?: boolean;
  isEvolution?: boolean;
  formula?: string;
  accentColor: string;
}

export interface RewardChest {
  id: string;
  x: number;
  y: number;
  rarity: 'rare' | 'mythic';
  bobPhase: number;
  life: number;
}

export interface AccessCard {
  id: string;
  x: number;
  y: number;
  bobPhase: number;
  life: number;
}

export interface MapObjective {
  id: string;
  kind: 'hold_spire' | 'destroy_crystal';
  title: string;
  x: number;
  y: number;
  radius: number;
  progress: number; // 0..1
  timeLeft: number;
  maxTime: number;
  hp: number;
  maxHp: number;
  active: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  cls: CharacterClass;
  equippedRelic: RelicId | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  energyShield: number;
  maxEnergyShield: number;
  shieldRegenDelay: number;
  level: number;
  powerBonusLv: number;
  xp: number;
  xpToNext: number;
  alive: boolean;
  downed: boolean;
  reviveProgress: number; // 0..1
  autoRespawnTimer: number;
  kills: number;
  walkPhase: number;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  rollTimer: number;
  rollCooldown: number;
  rollDirX: number;
  rollDirY: number;
  buffDmgTimer: number;
  buffSpdTimer: number;
  buffCdrTimer: number;
  comboCount: number;
  comboTimer: number;
  rerollsLeft: number;
  invulnTimer: number;
  shieldTimer: number;
  recoilLeft: number;
  recoilRight: number;
  staffCastAnim: number;
  bowDraw: number;
  bowReleaseVib: number;
  fireSide: number;
  hitFlash: number;
  inSlowVegetation: boolean;
  sweepAngleOffset: number;
  speedUpgradeLv: number;
  multishotUpgradeLv: number;
  vitalityUpgradeLv: number;
  skillQActive: number;
  skillQMaxActive: number;
  skillQCooldown: number;
  skillQMaxCooldown: number;
  skillEActive: number;
  skillEMaxActive: number;
  skillECooldown: number;
  skillEMaxCooldown: number;
  skillRActive: number;
  skillRMaxActive: number;
  skillRCooldown: number;
  skillRMaxCooldown: number;
  ultBurstAccum: number;
  weapons: Record<WeaponId, number>;
  evolved: Record<WeaponId, boolean>;
  passives: Record<PassiveId, number>;
  afterimages: Array<{ x: number; y: number; alpha: number; angle: number }>;
  scarfTrail: Array<{ x: number; y: number }>;
  dropTimer?: number;
  dropDuration?: number;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  cls: CharacterClass;
  equippedRelic: RelicId | null;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  level: number;
  alive: boolean;
  downed: boolean;
  reviveProgress: number;
  autoRespawnTimer: number;
  shielded: boolean;
  dashing: boolean;
  rolling: boolean;
  rollDirX: number;
  rollDirY: number;
  buffDmg: boolean;
  buffSpd: boolean;
  walkPhase: number;
  kills: number;
  lastSeen: number;
  scarfTrail: Array<{ x: number; y: number }>;
  dropTimer?: number;
  dropDuration?: number;
}

export interface Projectile {
  id: string;
  ownerId: string;
  fromEnemy: boolean;
  kind:
    | 'arrow'
    | 'ethereal_arrow'
    | 'bullet'
    | 'incandescent_bullet'
    | 'dagger'
    | 'flaming_dagger'
    | 'holy_orb'
    | 'cultist_orb'
    | 'spider_web'
    | 'boss_orb'
    | 'boss_spiral';
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  damage: number;
  healAmount?: number;
  pierce: number;
  hitIds: string[];
  healedIds?: string[];
  life: number;
  maxLife: number;
  color: string;
  evolved?: boolean;
  explosiveRadius?: number;
  ricochetBounces?: number;
  freezeChance?: number;
  slowDuration?: number;
}

export interface ThornZone {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  radius: number;
  damagePerSec: number;
  life: number;
  maxLife: number;
  evolved: boolean;
  tickAccum: number;
}

export interface LightningArc {
  points: Array<{ x: number; y: number }>;
  life: number;
  maxLife: number;
  evolved: boolean;
}

export interface Enemy {
  id: string;
  type: EnemyType;
  x: number;
  y: number;
  targetX?: number;
  targetY?: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  xpValue: number;
  knockbackResist: number;
  animPhase: number;
  hitFlash: number;
  attackCooldown: number;
  attackPhase: EnemyAttackPhase;
  attackPhaseTimer: number;
  attackDirX: number;
  attackDirY: number;
  attackHitDealt: boolean;
  fuseTimer: number;
  fusing: boolean;
  slowTimer: number;
  freezeTimer: number;
  isGolden?: boolean;
  specialCooldown: number;
  miniBossPatternIdx: number;
  isMiniBoss?: boolean;
  miniBossTitle?: string;
  waveThemeIndex?: number;
  hasBeenSeenByPlayer?: boolean;
  activeSkillAnim?: 'none' | 'special' | 'mb_ring' | 'mb_meteor' | 'mb_charge';
  activeSkillTimer?: number;
  activeSkillMaxTimer?: number;
  spawnTimer?: number;
  spawnDuration?: number;
}

export interface BossState {
  active: boolean;
  defeated: boolean;
  name: string;
  x: number;
  y: number;
  targetX?: number;
  targetY?: number;
  radius: number;
  scale: number;
  hp: number;
  maxHp: number;
  pattern: BossPattern;
  patternTimer: number;
  patternIndex: number;
  summonWaveCycle: number;
  spiralAngle: number;
  subCooldown: number;
  telegraphActive: boolean;
  telegraphStartX: number;
  telegraphStartY: number;
  telegraphEndX: number;
  telegraphEndY: number;
  dashProgress: number;
  dashing: boolean;
  hitFlash: number;
  animPhase: number;
  shieldedByPillars: boolean;
  afterimages: Array<{ x: number; y: number; alpha: number }>;
  hasBeenSeenByPlayer?: boolean;
}

export interface XpGem {
  id: string;
  x: number;
  y: number;
  value: number;
  tier: 1 | 2 | 3;
  magnetTo?: string;
}

export interface Shrine {
  id: number;
  x: number;
  y: number;
  radius: number;
  energy: number;
  maxEnergy: number;
  cooldown: number;
  maxCooldown: number;
  pulsePhase: number;
}

export interface TreeObstacle {
  x: number;
  y: number;
  trunkRadius: number;
  canopyRadius: number;
  variant: number;
  swayOffset: number;
}

export interface RuinProp {
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  kind: 'pillar' | 'wall' | 'arch' | 'slab';
  collides: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity?: number;
  kind?: 'spark' | 'smoke' | 'ember' | 'glow';
}

export interface GroundDecal {
  x: number;
  y: number;
  radius: number;
  angle: number;
  kind: 'scorch' | 'ichor' | 'frost_rune';
  life: number;
  maxLife: number;
}

export interface HealDrop {
  id: string;
  x: number;
  y: number;
  healAmount: number;
  life: number;
  maxLife: number;
  bobPhase: number;
}

export interface MagnetDrop {
  id: string;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  bobPhase: number;
}

export type PowerDropKind = 'nova_burst' | 'frenzy' | 'shield' | 'freeze_bomb' | 'cdr_surge';

export interface PowerDrop {
  id: string;
  kind: PowerDropKind;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  bobPhase: number;
}

export type GroundHazardKind = 'acid_pool' | 'meteor_zone' | 'vortex_zone';

export interface GroundHazard {
  id: string;
  kind: GroundHazardKind;
  x: number;
  y: number;
  radius: number;
  damage: number;
  life: number;
  maxLife: number;
  tickAccum: number;
  detonated?: boolean;
}

export interface NameplateEntry {
  id: string;
  name: string;
  x: number;
  y: number;
  hpRatio: number;
  shieldRatio: number;
  cls: CharacterClass;
  isLocal: boolean;
  downed: boolean;
  buffDmg: boolean;
  buffSpd: boolean;
}

export interface ShockwaveEffect {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export type VegetationKind =
  | 'pine'
  | 'fallen_log'
  | 'root'
  | 'bramble'
  | 'fern'
  | 'rock_cluster';

export interface VegetationProp {
  x: number;
  y: number;
  radius: number;
  length?: number;
  angle: number;
  scale: number;
  kind: VegetationKind;
  collides: boolean;
  slowFactor: number;
  tintSeed: number;
}

export interface WorldLayout {
  seed: number;
  mapId: MapId;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  shrines: Shrine[];
  trees: TreeObstacle[];
  vegetation: VegetationProp[];
  ruins: RuinProp[];
  paths: Array<{ x1: number; y1: number; x2: number; y2: number; stones: Array<{ x: number; y: number; r: number; rot: number; shade: number }> }>;
  flowers: Array<{ x: number; y: number; color: string; size: number }>;
}

export interface HudSnapshot {
  phase: GamePhase;
  paused: boolean;
  mode: 'solo' | 'online';
  roomCode: string;
  isHost: boolean;
  mapId: MapId;
  mapName: string;
  equippedRelic: RelicId | null;
  unlockedMaps: MapId[];
  unlockedRelics: RelicId[];
  activePacts: PactId[];
  wave: number;
  maxWaves: number;
  waveThemeName: string;
  waveThemeColor: string;
  waveProgress: number;
  miniBossesAlive: number;
  chestsOnMap: number;
  elapsedSeconds: number;
  waveBanner: string | null;
  waveClearNotice: {
    wave: number;
    kills: number;
    color: string;
    remaining: number;
    total: number;
  } | null;
  activeObjective: {
    kind: MapObjective['kind'];
    title: string;
    progress: number;
    timeLeft: number;
  } | null;
  playerName: string;
  playerClass: CharacterClass;
  hp: number;
  maxHp: number;
  energyShield: number;
  maxEnergyShield: number;
  downed: boolean;
  reviveProgress: number;
  autoRespawnTimer: number;
  revivingAllyName: string | null;
  level: number;
  maxLevel: number;
  powerBonusLv: number;
  xp: number;
  xpToNext: number;
  kills: number;
  playerCount: number;
  onlineScalePct: number;
  dashReadyRatio: number;
  rollReadyRatio: number;
  rollCooldown: number;
  rollMaxCooldown: number;
  shieldRemaining: number;
  buffDmgRemaining: number;
  buffSpdRemaining: number;
  comboCount: number;
  comboTimer: number;
  rerollsLeft: number;
  goldenHordeActive: boolean;
  inSlowVegetation: boolean;
  skillCdrPct: number;
  activeSynergies: string[];
  nameplates: NameplateEntry[];
  upgradeLevels: {
    speed: number;
    multishot: number;
    vitality: number;
  };
  skillQ: {
    name: string;
    activeRemaining: number;
    maxActive: number;
    cooldown: number;
    maxCooldown: number;
    readyRatio: number;
    description: string;
    color: string;
  };
  skillE: {
    name: string;
    activeRemaining: number;
    maxActive: number;
    cooldown: number;
    maxCooldown: number;
    readyRatio: number;
    description: string;
    color: string;
  };
  skillR: {
    name: string;
    unlocked: boolean;
    unlockLevel: number;
    activeRemaining: number;
    maxActive: number;
    cooldown: number;
    maxCooldown: number;
    readyRatio: number;
    description: string;
    color: string;
  };
  weapons: Array<{
    id: WeaponId;
    name: string;
    level: number;
    evolved: boolean;
    color: string;
  }>;
  passives: Array<{
    id: PassiveId;
    name: string;
    level: number;
    color: string;
  }>;
  boss: {
    active: boolean;
    name: string;
    hp: number;
    maxHp: number;
    pattern: BossPattern;
    shielded: boolean;
  };
  allies: Array<{
    id: string;
    name: string;
    cls: CharacterClass;
    equippedRelic: RelicId | null;
    hp: number;
    maxHp: number;
    level: number;
    alive: boolean;
    downed: boolean;
    reviveProgress: number;
  }>;
  upgradeChoices: UpgradeChoice[] | null;
  muted: boolean;
  summary: {
    victory: boolean;
    mapId: MapId;
    timeSurvived: number;
    waveReached: number;
    kills: number;
    level: number;
    powerBonusLv: number;
    chestsOpened: number;
    objectivesCompleted: number;
    evolvedWeapons: string[];
    activeSynergies: string[];
    newlyUnlockedMap: MapId | null;
    newlyUnlockedRelic: RelicId | null;
  } | null;
}
