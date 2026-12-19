import { soundEngine } from './audio';
import {
  ACCESS_CARD_CHANCE,
  ACCESS_CARD_MINIBOSS_CHANCE,
  CLASS_SKILLS,
  CLASSES,
  DIFFICULTY_PACTS,
  ENEMY_BASE_STATS,
  getWavesForMap,
  getWaveThemesForMap,
  GLOBAL_DIFFICULTY_MULT,
  GOLDEN_HORDE_DURATION,
  GOLDEN_HORDE_INTERVAL,
  HEAL_DROP_CHANCE,
  HEAL_DROP_PCT,
  INITIAL_REROLLS,
  LEVEL_UP_SHIELD_DURATION,
  MAGNET_DROP_CHANCE,
  MAGNET_DROP_GOLDEN_CHANCE,
  MAPS,
  MAX_PLAYER_LEVEL,
  MAX_UPGRADE_LEVEL,
  MAX_WAVES,
  MINI_BOSS_TITLES,
  MIN_MINI_BOSSES_ON_MAP,
  MULTIPLAYER_HP_SCALE_PER_ALLY,
  MULTIPLAYER_SPAWN_SCALE_PER_ALLY,
  PASSIVES,
  POWER_DROP_CHANCE,
  POWER_DROP_GOLDEN_CHANCE,
  POWER_DROP_MINIBOSS_CHANCE,
  RICOCHET_MAX_RANGE,
  ROLL_COOLDOWN,
  ROLL_DISTANCE,
  ROLL_DURATION,
  SPEED_CDR_PER_LEVEL,
  SYNERGY_RECIPES,
  ULTIMATE_UNLOCK_LEVEL,
  WEAPONS,
  WORLD_CENTER_X,
  WORLD_CENTER_Y,
  WORLD_HEIGHT,
  WORLD_MARGIN,
  WORLD_WIDTH,
  xpRequiredForLevel,
} from './config';
import {
  MultiplayerClient,
  NetHitEvent,
  NetPlayerPayload,
  NetShotPayload,
  NetSupportEvent,
  NetWorldSnapshot,
} from './multiplayer';
import { SavedProgress, loadProgress, unlockMapAndRelic } from './persistence';
import { ThreeGameRenderer } from './renderer3d';
import {
  AccessCard,
  BossState,
  CharacterClass,
  CombatEnemyType,
  Enemy,
  EnemyType,
  FloatingText,
  GamePhase,
  GroundDecal,
  GroundHazard,
  HealDrop,
  HudSnapshot,
  LightningArc,
  MagnetDrop,
  MapId,
  MapObjective,
  NameplateEntry,
  PactId,
  Particle,
  PassiveId,
  PlayerState,
  PowerDrop,
  PowerDropKind,
  Projectile,
  RelicId,
  RemotePlayerState,
  RewardChest,
  ShockwaveEffect,
  ThornZone,
  UpgradeChoice,
  WeaponId,
  WorldLayout,
  XpGem,
} from './types';
import { generateWorld } from './worldGen';

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${idCounter}_${Math.floor(Math.random() * 9999)}`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface MinimapSnapshot {
  playerX: number;
  playerY: number;
  aimAngle: number;
  allies: Array<{ x: number; y: number; downed: boolean; name: string; aimAngle: number }>;
  enemies: Array<{ x: number; y: number; isPillar: boolean }>;
  miniBosses: Array<{ x: number; y: number }>;
  boss: { active: boolean; x: number; y: number };
  healDrops: Array<{ x: number; y: number }>;
  chests: Array<{ x: number; y: number; rarity: RewardChest['rarity'] }>;
  objective: { x: number; y: number; kind: MapObjective['kind']; progress: number } | null;
  shrines: Array<{ x: number; y: number; ready: boolean }>;
}

export class GameEngine {
  private container: HTMLElement;
  private renderer3d: ThreeGameRenderer;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private destroyed = false;
  private lastFrameTime = 0;
  private simTime = 0;
  private elapsedSeconds = 0;
  private hudEmitAccum = 0;

  private width = 1280;
  private height = 720;

  private phase: GamePhase = 'lobby';
  private paused = false;
  private progress: SavedProgress;
  private mapId: MapId = 'glade';
  private selectedRelic: RelicId | null = null;
  private activePacts: PactId[] = [];
  private world: WorldLayout = generateWorld('SOLO', 'glade');
  private obstacleGridKey = '';
  private obstacleGrid = new Map<
    number,
    Array<{
      kind: 'circle' | 'log';
      x: number;
      y: number;
      r: number;
      ux?: number;
      uy?: number;
      halfL?: number;
    }>
  >();
  private player: PlayerState;
  private remotes = new Map<string, RemotePlayerState>();

  private enemies: Enemy[] = [];
  private boss: BossState;
  private projectiles: Projectile[] = [];
  private thornZones: ThornZone[] = [];
  private lightningArcs: LightningArc[] = [];
  private xpGems: XpGem[] = [];
  private healDrops: HealDrop[] = [];
  private magnetDrops: MagnetDrop[] = [];
  private powerDrops: PowerDrop[] = [];
  private groundHazards: GroundHazard[] = [];
  private goldenHordeTimer = GOLDEN_HORDE_INTERVAL;
  private goldenHordeActiveTimer = 0;
  private rewardChests: RewardChest[] = [];
  private accessCards: AccessCard[] = [];
  private mapObjective: MapObjective | null = null;
  private objectiveSpawnTimer = 28;
  private chestsOpened = 0;
  private objectivesCompleted = 0;
  private shockwaves: ShockwaveEffect[] = [];
  private particles: Particle[] = [];
  private decals: GroundDecal[] = [];
  private floatingTexts: FloatingText[] = [];
  private footstepAccum = 0;
  private hasMouseMoved = false;
  private aimWorldX = WORLD_CENTER_X + 120;
  private aimWorldY = WORLD_CENTER_Y;

  private wave = 1;
  private waveTimer = 0;
  private waveKills = 0;
  private spawnTimer = 0;
  private waveBanner: string | null = null;
  private waveBannerTimer = 0;
  private waveClearNotice: {
    wave: number;
    kills: number;
    color: string;
    remaining: number;
    total: number;
  } | null = null;

  private primaryFireCooldown = 0;
  private lightningCooldown = 1.6;
  private thornCooldown = 2.4;
  private orbitalAngle = 0;
  private orbitalHitCooldowns = new Map<string, number>();

  private cameraX = WORLD_CENTER_X;
  private cameraY = WORLD_CENTER_Y;
  private cameraYaw = 0;
  private targetCameraYaw = 0;
  private cameraPitch = 0.81;
  private targetCameraPitch = 0.81;
  private cameraZoomDist = 24.5;
  private targetCameraZoomDist = 24.5;
  private isRightDragging = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;

  private keys = new Set<string>();
  private mouseScreenX = 640;
  private mouseScreenY = 360;

  private pendingUpgradeChoices: UpgradeChoice[] | null = null;
  private pendingLevels = 0;

  private mp: MultiplayerClient;
  private localPlayerId = `p_${Math.random().toString(36).slice(2, 9)}`;

  private summary: HudSnapshot['summary'] = null;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.progress = loadProgress();
    if (this.progress.unlockedRelics.length > 0) {
      this.selectedRelic = this.progress.unlockedRelics[this.progress.unlockedRelics.length - 1];
    }
    this.renderer3d = new ThreeGameRenderer(container);
    this.onHudUpdate = onHudUpdate;

    this.player = this.createInitialPlayer('Guardiã', 'archer');
    this.boss = this.createInitialBoss();

    this.mp = new MultiplayerClient({
      onRemotePlayersChange: (map) => this.handleRemotePlayers(map),
      onRemoteShot: (shot) => this.handleRemoteShot(shot),
      onWorldSnapshot: (snap) => this.handleWorldSnapshot(snap),
      onHostHitEvent: (hit) => this.handleHostHitEvent(hit),
      onSupportEvent: (evt) => this.handleSupportEvent(evt),
      onHostChanged: () => this.emitHud(),
    });

    this.bindEvents();
    this.handleResize();
    this.emitHud();
    this.lastFrameTime = performance.now();
    this.renderer3d.afterDraw(() => this.loop(performance.now()));
  }

  public getMinimapSnapshot(): MinimapSnapshot {
    const p = this.player;
    return {
      playerX: p.x,
      playerY: p.y,
      aimAngle: p.aimAngle,
      allies: Array.from(this.remotes.values())
        .filter((r) => r.alive || r.downed)
        .map((r) => ({ x: r.x, y: r.y, downed: r.downed, name: r.name, aimAngle: r.aimAngle })),
      enemies: this.enemies
        .filter((e) => !e.isMiniBoss)
        .map((e) => ({
          x: e.x,
          y: e.y,
          isPillar: e.type === 'pillar',
        })),
      miniBosses: this.enemies
        .filter((e) => e.isMiniBoss)
        .map((e) => ({ x: e.x, y: e.y })),
      boss: {
        active: this.boss.active,
        x: this.boss.x,
        y: this.boss.y,
      },
      healDrops: this.healDrops.map((h) => ({ x: h.x, y: h.y })),
      chests: this.rewardChests.map((c) => ({ x: c.x, y: c.y, rarity: c.rarity })),
      objective: this.mapObjective
        ? {
            x: this.mapObjective.x,
            y: this.mapObjective.y,
            kind: this.mapObjective.kind,
            progress: this.mapObjective.progress,
          }
        : null,
      shrines: this.world.shrines
        .filter((s) => Math.hypot(s.x - p.x, s.y - p.y) <= 1450)
        .map((s) => ({ x: s.x, y: s.y, ready: s.cooldown <= 0 && s.energy > 0 })),
    };
  }

  private getBaseWeapon(cls: CharacterClass): WeaponId {
    if (cls === 'archer') return 'piercing_arrow';
    if (cls === 'assassin') return 'flaming_dagger';
    if (cls === 'priest') return 'holy_orb';
    return 'dual_shots';
  }

  private createInitialPlayer(name: string, cls: CharacterClass): PlayerState {
    const def = CLASSES[cls];
    const weapons: Record<WeaponId, number> = {
      piercing_arrow: cls === 'archer' ? 1 : 0,
      dual_shots: cls === 'gunslinger' ? 1 : 0,
      flaming_dagger: cls === 'assassin' ? 1 : 0,
      holy_orb: cls === 'priest' ? 1 : 0,
      orbital_orbs: 0,
      chain_lightning: 0,
      thorn_field: 0,
    };
    const evolved: Record<WeaponId, boolean> = {
      piercing_arrow: false,
      dual_shots: false,
      flaming_dagger: false,
      holy_orb: false,
      orbital_orbs: false,
      chain_lightning: false,
      thorn_field: false,
    };
    const passives: Record<PassiveId, number> = {
      precision_gloves: 0,
      light_boots: 0,
      arcane_crystal: 0,
      heavy_ammo: 0,
    };

    const startAngle = Math.random() * Math.PI * 2;
    const sx = WORLD_CENTER_X + Math.cos(startAngle) * 140;
    const sy = WORLD_CENTER_Y + Math.sin(startAngle) * 140;

    const skills = CLASS_SKILLS[cls];
    return {
      id: this.localPlayerId,
      name: name.trim() || 'Viajante',
      cls,
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      aimAngle: 0,
      hp: def.maxHp,
      maxHp: def.maxHp,
      energyShield: 0,
      maxEnergyShield: 0,
      shieldRegenDelay: 0,
      level: 1,
      powerBonusLv: 0,
      xp: 0,
      xpToNext: xpRequiredForLevel(1),
      alive: true,
      downed: false,
      reviveProgress: 0,
      autoRespawnTimer: 0,
      equippedRelic: this.selectedRelic,
      kills: 0,
      walkPhase: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 1,
      dashDirY: 0,
      rollTimer: 0,
      rollCooldown: 0,
      rollDirX: 1,
      rollDirY: 0,
      buffDmgTimer: 0,
      buffSpdTimer: 0,
      buffCdrTimer: 0,
      comboCount: 0,
      comboTimer: 0,
      rerollsLeft: INITIAL_REROLLS,
      invulnTimer: 1.35,
      shieldTimer: 0,
      recoilLeft: 0,
      recoilRight: 0,
      staffCastAnim: 0,
      bowDraw: 0,
      bowReleaseVib: 0,
      fireSide: 0,
      hitFlash: 0,
      inSlowVegetation: false,
      sweepAngleOffset: 0,
      speedUpgradeLv: 0,
      multishotUpgradeLv: 0,
      vitalityUpgradeLv: 0,
      skillQActive: 0,
      skillQMaxActive: skills.q.duration,
      skillQCooldown: 0,
      skillQMaxCooldown: skills.q.cooldown,
      skillEActive: 0,
      skillEMaxActive: skills.e.duration,
      skillECooldown: 0,
      skillEMaxCooldown: skills.e.cooldown,
      skillRActive: 0,
      skillRMaxActive: skills.r.duration,
      skillRCooldown: 0,
      skillRMaxCooldown: skills.r.cooldown,
      ultBurstAccum: 0,
      weapons,
      evolved,
      passives,
      afterimages: [],
      scarfTrail: Array.from({ length: 7 }, () => ({ x: sx, y: sy })),
      dropTimer: 0.95,
      dropDuration: 0.95,
    };
  }

  private createInitialBoss(): BossState {
    const mapDef = MAPS[this.mapId];
    const baseHp = mapDef.bossBaseHp;
    return {
      active: false,
      defeated: false,
      name: mapDef.bossName,
      x: WORLD_CENTER_X,
      y: WORLD_CENTER_Y,
      radius: 102,
      scale: 2.0,
      hp: baseHp,
      maxHp: baseHp,
      pattern: 'idle',
      patternTimer: 2.5,
      patternIndex: 0,
      summonWaveCycle: 0,
      spiralAngle: 0,
      subCooldown: 0.4,
      telegraphActive: false,
      telegraphStartX: WORLD_CENTER_X,
      telegraphStartY: WORLD_CENTER_Y,
      telegraphEndX: WORLD_CENTER_X,
      telegraphEndY: WORLD_CENTER_Y,
      dashProgress: 0,
      dashing: false,
      hitFlash: 0,
      animPhase: 0,
      shieldedByPillars: false,
      afterimages: [],
    };
  }

  public setMap(mapId: MapId): void {
    if (!this.progress.unlockedMaps.includes(mapId)) return;
    this.mapId = mapId;
    this.world = generateWorld('SOLO', mapId);
    this.emitHud();
  }

  public setEquippedRelic(relicId: RelicId | null): void {
    if (relicId && !this.progress.unlockedRelics.includes(relicId)) return;
    this.selectedRelic = relicId;
    this.player.equippedRelic = relicId;
    this.emitHud();
  }

  public togglePact(pactId: PactId): void {
    const idx = this.activePacts.indexOf(pactId);
    if (idx === -1) {
      this.activePacts.push(pactId);
    } else {
      this.activePacts.splice(idx, 1);
    }
    this.emitHud();
  }

  private getActivePactMultipliers(): {
    hpMult: number;
    speedMult: number;
    spawnMult: number;
    xpMult: number;
    chestBonus: number;
  } {
    let hpMult = 1;
    let speedMult = 1;
    let spawnMult = 1;
    let xpMult = 1;
    let chestBonus = 0;
    for (const id of this.activePacts) {
      const p = DIFFICULTY_PACTS.find((item) => item.id === id);
      if (!p) continue;
      hpMult *= p.hpMult;
      speedMult *= p.speedMult;
      spawnMult *= p.spawnMult;
      xpMult *= p.xpMult;
      chestBonus += p.chestBonus;
    }
    return { hpMult, speedMult, spawnMult, xpMult, chestBonus };
  }

  private getActiveSynergies(): typeof SYNERGY_RECIPES {
    return SYNERGY_RECIPES.filter((syn) =>
      syn.requiresWeapons.every((w) => this.player.weapons[w] > 0)
    );
  }

  public async startNewRoom(
    playerName: string,
    cls: CharacterClass
  ): Promise<{ mode: 'solo' | 'online'; roomCode: string }> {
    soundEngine.unlock();
    this.resetMatchState(playerName, cls, 'TEMP');

    const res = await this.mp.createSession(
      this.localPlayerId,
      this.buildNetPlayerPayload(),
      this.mapId,
      this.activePacts
    );
    this.world = generateWorld(res.roomCode, this.mapId);
    if (this.mp.isHost) {
      this.spawnInitialMiniBosses();
      this.spawnRewardChestNearCenter();
    }
    this.phase = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const waves = getWavesForMap(this.mapId);
    this.showWaveBanner(waves[0].announcement);
    this.emitHud();
    return { mode: res.mode, roomCode: res.roomCode };
  }

  public async joinExistingRoom(
    roomCode: string,
    playerName: string,
    cls: CharacterClass
  ): Promise<{ ok: boolean; error?: string }> {
    soundEngine.unlock();
    this.resetMatchState(playerName, cls, roomCode);

    const res = await this.mp.joinSession(
      roomCode,
      this.localPlayerId,
      this.buildNetPlayerPayload()
    );
    if (res.error) {
      this.phase = 'lobby';
      this.emitHud();
      return { ok: false, error: res.error };
    }

    if (res.mapId) this.mapId = res.mapId;
    if (res.pacts) this.activePacts = [...res.pacts];
    this.boss = this.createInitialBoss();
    this.world = generateWorld(res.roomCode, this.mapId);
    if (this.mp.isHost) {
      this.spawnInitialMiniBosses();
      this.spawnRewardChestNearCenter();
    }
    this.phase = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.showWaveBanner(`Conectado à Sala ${res.roomCode}`);
    this.emitHud();
    return { ok: true };
  }

  public restartMatch(nextMapId?: MapId): void {
    soundEngine.unlock();
    if (nextMapId && this.progress.unlockedMaps.includes(nextMapId)) {
      this.mapId = nextMapId;
    }
    const name = this.player.name;
    const cls = this.player.cls;
    const code = this.mp.roomCode || 'SOLO';
    this.resetMatchState(name, cls, code);
    if (this.mp.isHost) {
      this.spawnInitialMiniBosses();
      this.spawnRewardChestNearCenter();
    }
    this.phase = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const waves = getWavesForMap(this.mapId);
    this.showWaveBanner(waves[0].announcement);
    this.emitHud();
  }

  public returnToLobby(): void {
    this.mp.disconnect();
    this.remotes.clear();
    this.phase = 'lobby';
    this.paused = false;
    this.pendingUpgradeChoices = null;
    this.summary = null;
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase !== 'playing') return;
    this.paused = !this.paused;
    if (this.paused) {
      this.keys.clear();
    }
    this.emitHud();
  }

  public setPaused(value: boolean): void {
    if (this.phase !== 'playing') return;
    this.paused = value;
    if (this.paused) {
      this.keys.clear();
    }
    this.emitHud();
  }

  public triggerSkillQ(): void {
    if (this.phase === 'playing' && !this.paused) {
      this.trySkillQ();
    }
  }

  public triggerSkillE(): void {
    if (this.phase === 'playing' && !this.paused) {
      this.trySkillE();
    }
  }

  public triggerSkillR(): void {
    if (this.phase === 'playing' && !this.paused) {
      this.trySkillR();
    }
  }

  public triggerRoll(): void {
    if (this.phase === 'playing' && !this.paused) {
      this.tryRoll();
    }
  }

  public rerollUpgrades(): void {
    if (!this.pendingUpgradeChoices) return;
    if (this.player.rerollsLeft <= 0) return;
    this.player.rerollsLeft -= 1;
    soundEngine.playCardPickup();
    this.pendingUpgradeChoices = this.rollUpgradeChoices();
    this.addFloatingText(this.player.x, this.player.y - 36, 'CARTAS RENOVADAS!', '#38bdf8', 1.15);
    this.emitHud();
  }

  public toggleMute(): boolean {
    const muted = soundEngine.toggleMute();
    this.emitHud();
    return muted;
  }

  private getPlayerCount(): number {
    return 1 + this.remotes.size;
  }

  private getOnlineScaling(): { hpMult: number; spawnMult: number; extraPct: number } {
    const extraPlayers = Math.max(0, this.getPlayerCount() - 1);
    return {
      hpMult: 1 + extraPlayers * MULTIPLAYER_HP_SCALE_PER_ALLY,
      spawnMult: 1 + extraPlayers * MULTIPLAYER_SPAWN_SCALE_PER_ALLY,
      extraPct: Math.round(extraPlayers * MULTIPLAYER_HP_SCALE_PER_ALLY * 100),
    };
  }

  private resetMatchState(name: string, cls: CharacterClass, seedCode: string): void {
    this.world = generateWorld(seedCode, this.mapId);
    this.player = this.createInitialPlayer(name, cls);
    this.boss = this.createInitialBoss();
    this.enemies = [];
    this.projectiles = [];
    this.thornZones = [];
    this.lightningArcs = [];
    this.xpGems = [];
    this.healDrops = [];
    this.magnetDrops = [];
    this.powerDrops = [];
    this.groundHazards = [];
    this.goldenHordeTimer = GOLDEN_HORDE_INTERVAL;
    this.goldenHordeActiveTimer = 0;
    this.rewardChests = [];
    this.accessCards = [];
    this.mapObjective = null;
    this.objectiveSpawnTimer = 26;
    this.chestsOpened = 0;
    this.objectivesCompleted = 0;
    this.shockwaves = [];
    this.particles = [];
    this.decals = [];
    this.floatingTexts = [];
    this.orbitalHitCooldowns.clear();
    this.keys.clear();
    this.paused = false;

    this.wave = 1;
    this.waveTimer = 0;
    this.waveKills = 0;
    this.waveClearNotice = null;
    this.spawnTimer = 0.6;
    this.elapsedSeconds = 0;
    this.primaryFireCooldown = 0.2;
    this.lightningCooldown = 1.4;
    this.thornCooldown = 2.0;
    this.cameraX = this.player.x;
    this.cameraY = this.player.y;
    this.shakeIntensity = 0;
    this.pendingUpgradeChoices = null;
    this.pendingLevels = 0;
    this.summary = null;
  }

  private buildNetPlayerPayload(): NetPlayerPayload {
    return {
      id: this.player.id,
      name: this.player.name,
      cls: this.player.cls,
      x: Math.round(this.player.x),
      y: Math.round(this.player.y),
      aimAngle: Number(this.player.aimAngle.toFixed(2)),
      hp: Math.round(this.player.hp),
      maxHp: Math.round(this.player.maxHp),
      level: this.player.level,
      alive: this.player.alive,
      shielded: this.player.shieldTimer > 0,
      dashing: this.player.dashTimer > 0,
      rl: this.player.rollTimer > 0,
      rx: Number(this.player.rollDirX.toFixed(2)),
      ry: Number(this.player.rollDirY.toFixed(2)),
      bd: this.player.buffDmgTimer > 0 || (this.player.cls === 'priest' && this.player.skillEActive > 0),
      bs:
        this.player.buffSpdTimer > 0 ||
        this.player.buffCdrTimer > 0 ||
        (this.player.cls === 'priest' && this.player.skillRActive > 0),
      walkPhase: Number(this.player.walkPhase.toFixed(2)),
      kills: this.player.kills,
      rel: this.player.equippedRelic,
      dn: this.player.downed,
      rp: Number(this.player.reviveProgress.toFixed(2)),
      ar: Number(this.player.autoRespawnTimer.toFixed(1)),
      lastSeen: Date.now(),
    };
  }

  private handleRemotePlayers(map: Record<string, NetPlayerPayload>): void {
    const present = new Set<string>();
    for (const [id, data] of Object.entries(map)) {
      present.add(id);
      const existing = this.remotes.get(id);
      if (existing) {
        existing.targetX = data.x;
        existing.targetY = data.y;
        existing.aimAngle = data.aimAngle;
        existing.hp = data.hp;
        existing.maxHp = data.maxHp;
        existing.level = data.level;
        existing.alive = data.alive;
        existing.shielded = data.shielded;
        existing.dashing = data.dashing;
        existing.rolling = Boolean(data.rl);
        existing.rollDirX = data.rx ?? 1;
        existing.rollDirY = data.ry ?? 0;
        existing.buffDmg = Boolean(data.bd);
        existing.buffSpd = Boolean(data.bs);
        existing.walkPhase = data.walkPhase;
        existing.kills = data.kills;
        existing.equippedRelic = data.rel ?? null;
        existing.downed = Boolean(data.dn);
        existing.reviveProgress = data.rp ?? 0;
        existing.autoRespawnTimer = data.ar ?? 0;
        existing.lastSeen = data.lastSeen;
      } else {
        this.remotes.set(id, {
          ...data,
          equippedRelic: data.rel ?? null,
          downed: Boolean(data.dn),
          reviveProgress: data.rp ?? 0,
          autoRespawnTimer: data.ar ?? 0,
          rolling: Boolean(data.rl),
          rollDirX: data.rx ?? 1,
          rollDirY: data.ry ?? 0,
          buffDmg: Boolean(data.bd),
          buffSpd: Boolean(data.bs),
          targetX: data.x,
          targetY: data.y,
          scarfTrail: Array.from({ length: 7 }, () => ({ x: data.x, y: data.y })),
          dropTimer: 0.95,
          dropDuration: 0.95,
        });
      }
    }
    for (const id of Array.from(this.remotes.keys())) {
      if (!present.has(id)) {
        this.remotes.delete(id);
      }
    }
  }

  private handleRemoteShot(shot: NetShotPayload): void {
    if (this.phase !== 'playing') return;
    this.projectiles.push({
      id: shot.id,
      ownerId: shot.ownerId,
      fromEnemy: false,
      kind: shot.kind,
      x: shot.x,
      y: shot.y,
      vx: shot.vx,
      vy: shot.vy,
      angle: shot.angle,
      radius: shot.radius,
      damage: shot.damage,
      pierce: shot.pierce,
      hitIds: [],
      life: 1.5,
      maxLife: 1.5,
      color: shot.color,
      evolved: shot.evolved,
      explosiveRadius: shot.explosiveRadius,
    });
  }

  private handleWorldSnapshot(snap: NetWorldSnapshot): void {
    if (this.mp.isHost || this.phase !== 'playing') return;

    if (snap.mapId && snap.mapId !== this.mapId) {
      this.mapId = snap.mapId;
      this.world = generateWorld(this.mp.roomCode || 'SOLO', this.mapId);
      this.boss.name = MAPS[this.mapId].bossName;
    }
    if (snap.pacts) {
      this.activePacts = [...snap.pacts];
    }

    const waves = getWavesForMap(this.mapId);
    if (snap.wave > this.wave) {
      const themes = getWaveThemesForMap(this.mapId);
      const completedWave = this.wave;
      const completedTheme = themes[(completedWave - 1) % themes.length];
      this.waveClearNotice = {
        wave: completedWave,
        kills: this.waveKills,
        color: completedTheme.accentHex,
        remaining: 3.4,
        total: 3.4,
      };
      this.waveKills = 0;
      soundEngine.playObjectiveComplete();
      this.wave = snap.wave;
      const wDef = waves[Math.min(this.wave - 1, waves.length - 1)];
      this.showWaveBanner(wDef.announcement);
      if (this.wave === MAX_WAVES) soundEngine.playBossAlert();
    }
    this.waveTimer = snap.waveTimer;
    this.elapsedSeconds = snap.elapsed;

    // Reconcile enemies smoothly with interpolation targets
    const phaseFromCode = (code?: number) =>
      code === 1 ? 'windup' : code === 2 ? 'strike' : code === 3 ? 'recover' : 'chase';
    const existingById = new Map(this.enemies.map((e) => [e.id, e]));
    const nextEnemies: Enemy[] = [];
    for (const ne of snap.enemies || []) {
      const prev = existingById.get(ne.id);
      const base = ENEMY_BASE_STATS[ne.t];
      if (prev) {
        prev.targetX = ne.x;
        prev.targetY = ne.y;
        prev.hp = ne.hp;
        prev.maxHp = ne.mhp;
        prev.fusing = ne.f === 1;
        prev.isMiniBoss = ne.mb === 1;
        prev.waveThemeIndex = ne.wt;
        prev.freezeTimer = ne.frz === 1 ? 0.9 : 0;
        prev.isGolden = ne.gld === 1;
        if (ne.ap !== undefined) prev.attackPhase = phaseFromCode(ne.ap);
        if (ne.sn === 1) prev.hasBeenSeenByPlayer = true;
        if (ne.sa !== undefined) {
          const saMap: Array<NonNullable<Enemy['activeSkillAnim']>> = ['none', 'special', 'mb_ring', 'mb_meteor', 'mb_charge'];
          prev.activeSkillAnim = saMap[ne.sa] ?? 'none';
          if (ne.sa > 0 && (prev.activeSkillTimer ?? 0) <= 0) {
            prev.activeSkillMaxTimer = 0.65;
            prev.activeSkillTimer = 0.65;
          }
        }
        if (ne.mb === 1 && ne.t !== 'pillar') {
          prev.radius = base.radius * 1.68;
          prev.miniBossTitle = MINI_BOSS_TITLES[ne.t];
        }
        if (ne.fl === 1) prev.hitFlash = 0.1;
        nextEnemies.push(prev);
      } else {
        const isMb = ne.mb === 1 && ne.t !== 'pillar';
        nextEnemies.push({
          id: ne.id,
          type: ne.t,
          x: ne.x,
          y: ne.y,
          targetX: ne.x,
          targetY: ne.y,
          vx: 0,
          vy: 0,
          radius: isMb ? base.radius * 1.68 : base.radius,
          hp: ne.hp,
          maxHp: ne.mhp,
          speed: base.speed,
          damage: isMb ? Math.round(base.damage * 1.45) : base.damage,
          xpValue: isMb ? base.xp * 7 : base.xp,
          knockbackResist: isMb ? Math.min(0.95, base.knockbackResist + 0.35) : base.knockbackResist,
          animPhase: Math.random() * 6,
          hitFlash: 0,
          attackCooldown: 2,
          attackPhase: phaseFromCode(ne.ap),
          attackPhaseTimer: 0,
          attackDirX: 1,
          attackDirY: 0,
          attackHitDealt: false,
          fuseTimer: 0.85,
          fusing: ne.f === 1,
          slowTimer: 0,
          freezeTimer: ne.frz === 1 ? 0.9 : 0,
          isGolden: ne.gld === 1,
          specialCooldown: 2.0,
          miniBossPatternIdx: 0,
          isMiniBoss: isMb,
          miniBossTitle: isMb ? MINI_BOSS_TITLES[ne.t as CombatEnemyType] : undefined,
          waveThemeIndex: ne.wt,
          hasBeenSeenByPlayer: ne.sn === 1,
          activeSkillAnim: 'none',
          activeSkillTimer: 0,
          activeSkillMaxTimer: 0,
          spawnTimer: isMb ? 1.25 : ne.t === 'pillar' ? 0.65 : 0.85,
          spawnDuration: isMb ? 1.25 : ne.t === 'pillar' ? 0.65 : 0.85,
        });
      }
    }

    // Spawn local XP gems (and strict 2% chance 20% max-HP heal orbs) for enemies killed on host
    const nextIds = new Set(nextEnemies.map((e) => e.id));
    for (const prev of this.enemies) {
      if (!nextIds.has(prev.id)) {
        this.spawnXpGem(prev.x, prev.y, prev.xpValue);
        if (Math.random() < HEAL_DROP_CHANCE) {
          this.spawnHealDrop(prev.x, prev.y);
        }
        this.spawnBurst(prev.x, prev.y, prev.isMiniBoss ? '#fbbf24' : '#a7f3d0', prev.isMiniBoss ? 18 : 7);
      }
    }
    this.enemies = nextEnemies;

    // Sync Swarm chests / cards / objective
    if (snap.chests) {
      this.rewardChests = snap.chests.map((c) => ({
        id: c.id,
        x: c.x,
        y: c.y,
        rarity: c.r,
        bobPhase: 0,
        life: 60,
      }));
    }
    if (snap.cards) {
      this.accessCards = snap.cards.map((c) => ({
        id: c.id,
        x: c.x,
        y: c.y,
        bobPhase: 0,
        life: 40,
      }));
    }
    if (snap.obj !== undefined) {
      this.mapObjective = snap.obj ? { ...snap.obj } : null;
    }

    // Sync boss state
    if (snap.boss) {
      if (snap.boss.active && !this.boss.active) {
        soundEngine.playBossAlert();
        this.showWaveBanner(`${MAPS[this.mapId].bossName} Despertou no Centro!`);
      }
      this.boss.active = snap.boss.active;
      this.boss.defeated = snap.boss.defeated;
      this.boss.targetX = snap.boss.x;
      this.boss.targetY = snap.boss.y;
      this.boss.hp = snap.boss.hp;
      this.boss.maxHp = snap.boss.mhp;
      if (snap.boss.sc !== undefined) {
        this.boss.scale = snap.boss.sc;
        this.boss.radius = Math.round(50 * snap.boss.sc);
      }
      this.boss.pattern = snap.boss.pat;
      this.boss.telegraphActive = snap.boss.tel;
      this.boss.telegraphStartX = snap.boss.tx1;
      this.boss.telegraphStartY = snap.boss.ty1;
      this.boss.telegraphEndX = snap.boss.tx2;
      this.boss.telegraphEndY = snap.boss.ty2;
      this.boss.dashing = snap.boss.dash;
      this.boss.shieldedByPillars = snap.boss.sh;
      if (snap.boss.sn === 1) this.boss.hasBeenSeenByPlayer = true;

      if (snap.boss.defeated && this.phase === 'playing') {
        this.triggerVictory();
      }
    }

    // Sync shrines
    if (snap.shrines) {
      snap.shrines.forEach((s, idx) => {
        if (this.world.shrines[idx]) {
          this.world.shrines[idx].energy = s.e;
          this.world.shrines[idx].cooldown = s.cd;
        }
      });
    }
  }

  private handleHostHitEvent(hit: NetHitEvent): void {
    if (!this.mp.isHost || this.phase !== 'playing') return;
    if (hit.isBoss) {
      this.damageBoss(hit.damage, false);
    } else {
      const target = this.enemies.find((e) => e.id === hit.targetId);
      if (target) {
        this.damageEnemy(target, hit.damage, hit.kx, hit.ky, false);
      }
    }
  }

  private handleSupportEvent(evt: NetSupportEvent): void {
    if (this.phase !== 'playing') return;
    const p = this.player;
    if (evt.targetId !== '*' && evt.targetId !== p.id) return;
    if (!p.alive && !p.downed) return;

    if (evt.healAmount && evt.healAmount > 0 && p.alive) {
      const healed = Math.min(p.maxHp - p.hp, Math.round(evt.healAmount));
      if (healed > 0) {
        p.hp = Math.min(p.maxHp, p.hp + healed);
        soundEngine.playInstantHeal();
        this.spawnBurst(p.x, p.y, '#34d399', 12);
        this.addFloatingText(p.x, p.y - 34, `+${healed} CURA ALIADA`, '#6ee7b7', 1.15);
      }
    }
    if (evt.buffDmgDuration && evt.buffDmgDuration > 0) {
      p.buffDmgTimer = Math.max(p.buffDmgTimer, evt.buffDmgDuration);
      soundEngine.playHolyBuff();
      this.spawnBurst(p.x, p.y, '#fbbf24', 12);
      this.addFloatingText(p.x, p.y - 46, 'BÊNÇÃO +30% DANO!', '#fde047', 1.18);
    }
    if (evt.buffSpdDuration && evt.buffSpdDuration > 0) {
      p.buffSpdTimer = Math.max(p.buffSpdTimer, evt.buffSpdDuration);
      soundEngine.playHolyBuff();
      this.addFloatingText(p.x, p.y - 56, 'GRAÇA +VEL / -CDR!', '#fde047', 1.2);
    }
    if (evt.buffCdrDuration && evt.buffCdrDuration > 0) {
      p.buffCdrTimer = Math.max(p.buffCdrTimer, evt.buffCdrDuration);
      this.refreshSkillMaxCooldowns();
    }
  }

  private getSkillCooldownScale(): number {
    const base = Math.max(0.5, 1 - this.player.speedUpgradeLv * SPEED_CDR_PER_LEVEL);
    const relicCdr = this.player.equippedRelic === 'frost_wings' ? 0.92 : 1.0;
    const graceCdr = this.player.buffCdrTimer > 0 ? 0.70 : 1.0;
    return Math.max(0.35, base * relicCdr * graceCdr);
  }

  private refreshSkillMaxCooldowns(): void {
    const p = this.player;
    const skills = CLASS_SKILLS[p.cls];
    const scale = this.getSkillCooldownScale();
    p.skillQMaxCooldown = Number((skills.q.cooldown * scale).toFixed(2));
    p.skillEMaxCooldown = Number((skills.e.cooldown * scale).toFixed(2));
    p.skillRMaxCooldown = Number((skills.r.cooldown * scale).toFixed(2));
    p.skillQCooldown = Math.min(p.skillQCooldown, p.skillQMaxCooldown);
    p.skillECooldown = Math.min(p.skillECooldown, p.skillEMaxCooldown);
    p.skillRCooldown = Math.min(p.skillRCooldown, p.skillRMaxCooldown);
  }

  public selectUpgrade(choiceId: string): void {
    if (!this.pendingUpgradeChoices) return;
    const choice = this.pendingUpgradeChoices.find((c) => c.id === choiceId);
    if (!choice || choice.isMaxed) return;

    const p = this.player;
    const baseWeapon = this.getBaseWeapon(p.cls);

    if (choice.kind === 'speed') {
      p.speedUpgradeLv = Math.min(MAX_UPGRADE_LEVEL, p.speedUpgradeLv + 1);
      p.passives.light_boots = Math.min(MAX_UPGRADE_LEVEL, p.passives.light_boots + 1);
      this.refreshSkillMaxCooldowns();
      soundEngine.playLevelUp();
      this.spawnBurst(p.x, p.y, '#4ade80', 18);
      this.addFloatingText(p.x, p.y - 34, '+VELOCIDADE · -5% CDR', '#4ade80', 1.2);
    } else if (choice.kind === 'multishot') {
      p.multishotUpgradeLv = Math.min(MAX_UPGRADE_LEVEL, p.multishotUpgradeLv + 1);
      p.passives.precision_gloves = Math.min(MAX_UPGRADE_LEVEL, p.passives.precision_gloves + 1);
      p.passives.heavy_ammo = Math.min(MAX_UPGRADE_LEVEL, p.passives.heavy_ammo + 1);
      p.weapons[baseWeapon] = Math.min(MAX_UPGRADE_LEVEL, p.multishotUpgradeLv + 1);

      // Evolve primary weapon automatically at Lv 5 multishot
      if (p.multishotUpgradeLv >= MAX_UPGRADE_LEVEL && !p.evolved[baseWeapon]) {
        p.evolved[baseWeapon] = true;
        soundEngine.playEvolution();
        this.spawnBurst(p.x, p.y, '#f5d073', 28);
        this.addFloatingText(p.x, p.y - 38, 'ARMA EVOLUÍDA!', '#f5d073', 1.45);
      } else {
        // Also unlock secondary powers on milestones
        if (p.multishotUpgradeLv === 2) {
          p.weapons.chain_lightning = Math.max(1, p.weapons.chain_lightning);
        } else if (p.multishotUpgradeLv === 3) {
          p.weapons.orbital_orbs = Math.max(1, p.weapons.orbital_orbs);
        } else if (p.multishotUpgradeLv === 4) {
          p.weapons.thorn_field = Math.max(1, p.weapons.thorn_field);
        }
        soundEngine.playLevelUp();
        this.spawnBurst(p.x, p.y, '#38bdf8', 18);
        const totalShots = 1 + p.multishotUpgradeLv;
        this.addFloatingText(p.x, p.y - 34, `${totalShots} PROJÉTEIS`, '#38bdf8', 1.22);
      }
    } else if (choice.kind === 'vitality') {
      p.vitalityUpgradeLv = Math.min(MAX_UPGRADE_LEVEL, p.vitalityUpgradeLv + 1);
      p.maxHp += 30;
      p.hp = Math.min(p.maxHp, p.hp + 30);
      p.maxEnergyShield += 35;
      p.energyShield = Math.min(p.maxEnergyShield, p.energyShield + 35);
      p.passives.arcane_crystal = Math.min(MAX_UPGRADE_LEVEL, p.passives.arcane_crystal + 1);
      soundEngine.playInstantHeal();
      this.spawnBurst(p.x, p.y, '#38bdf8', 22);
      this.addFloatingText(p.x, p.y - 34, '+ESCUDO & VIDA', '#67e8f9', 1.25);
    }

    p.shieldTimer = 0.6;
    this.pendingUpgradeChoices = null;

    if (this.pendingLevels > 0 && this.hasAvailableUpgrades()) {
      this.pendingLevels -= 1;
      this.openUpgradeMenu();
    } else {
      this.pendingLevels = 0;
    }
    this.emitHud();
  }

  private hasAvailableUpgrades(): boolean {
    const p = this.player;
    return (
      p.speedUpgradeLv < MAX_UPGRADE_LEVEL ||
      p.multishotUpgradeLv < MAX_UPGRADE_LEVEL ||
      p.vitalityUpgradeLv < MAX_UPGRADE_LEVEL
    );
  }

  private openUpgradeMenu(): void {
    if (!this.hasAvailableUpgrades()) return;
    const choices = this.rollUpgradeChoices();
    this.pendingUpgradeChoices = choices;
    this.keys.clear();
    this.player.shieldTimer = LEVEL_UP_SHIELD_DURATION;
    this.emitHud();
  }

  private rollUpgradeChoices(): UpgradeChoice[] {
    const p = this.player;
    const baseWeapon = this.getBaseWeapon(p.cls);
    const wDef = WEAPONS[baseWeapon];

    const speedMaxed = p.speedUpgradeLv >= MAX_UPGRADE_LEVEL;
    const multiMaxed = p.multishotUpgradeLv >= MAX_UPGRADE_LEVEL;
    const vitMaxed = p.vitalityUpgradeLv >= MAX_UPGRADE_LEVEL;

    const nextSpeed = Math.min(MAX_UPGRADE_LEVEL, p.speedUpgradeLv + 1);
    const nextMulti = Math.min(MAX_UPGRADE_LEVEL, p.multishotUpgradeLv + 1);
    const nextVit = Math.min(MAX_UPGRADE_LEVEL, p.vitalityUpgradeLv + 1);
    const willEvolve = !multiMaxed && nextMulti >= MAX_UPGRADE_LEVEL && !p.evolved[baseWeapon];
    const nextShotCount = willEvolve ? 6 : 1 + nextMulti;

    // 1. Velocidade de Movimento + 5% Redução de Recarga das Habilidades
    const speedCard: UpgradeChoice = {
      id: 'upg_speed',
      kind: 'speed',
      title: 'Passos do Vento',
      subtitle: speedMaxed
        ? `Velocidade · Nível Máximo (${MAX_UPGRADE_LEVEL}/${MAX_UPGRADE_LEVEL})`
        : `Velocidade & Recarga · Nível ${nextSpeed}/${MAX_UPGRADE_LEVEL}`,
      description: speedMaxed
        ? 'Melhoria no nível máximo alcançada (+70% velocidade e -25% recarga em Q, E e R).'
        : `+14% velocidade de movimento, -10% recarga da Esquiva e -5% recarga em todas as habilidades Q, E e R (total: -${nextSpeed * 5}%).`,
      nextLevel: nextSpeed,
      maxLevel: MAX_UPGRADE_LEVEL,
      isMaxed: speedMaxed,
      accentColor: '#4ade80',
    };

    // 2. Mais Tiros Frontais Acertando Mais Alvos por Segundo
    const multishotCard: UpgradeChoice = {
      id: 'upg_multishot',
      kind: 'multishot',
      weaponId: baseWeapon,
      title: willEvolve ? wDef.evolvedName : 'Saraivada Frontal',
      subtitle: multiMaxed
        ? `Tiros & Alvos · Nível Máximo (${MAX_UPGRADE_LEVEL}/${MAX_UPGRADE_LEVEL})`
        : willEvolve
          ? `Evolução · Nível ${nextMulti}/${MAX_UPGRADE_LEVEL}`
          : `Tiros & Alvos · Nível ${nextMulti}/${MAX_UPGRADE_LEVEL}`,
      description: multiMaxed
        ? 'Arma principal evoluída no nível máximo com rajadas frontais contínuas de 6 projéteis.'
        : willEvolve
          ? `${wDef.evolvedDescription} Dispara ${nextShotCount} projéteis na direção da mira com dano e perfuração máximos.`
          : p.cls === 'archer'
            ? `Aumenta para ${nextShotCount} flechas simultâneas na direção da mira, +18% cadência e maior perfuração.`
            : p.cls === 'assassin'
              ? `Aumenta para ${nextShotCount} adagas flamejantes simultâneas na direção da mira, +18% cadência e dano em área.`
              : p.cls === 'priest'
                ? `Aumenta para ${nextShotCount} orbes solares que curam aliados online e ferem inimigos, +18% cadência.`
                : `Aumenta para ${nextShotCount} tiros simultâneos na direção da mira, +18% cadência e maior impacto em área.`,
      nextLevel: nextMulti,
      maxLevel: MAX_UPGRADE_LEVEL,
      isMaxed: multiMaxed,
      isEvolution: willEvolve,
      formula: willEvolve ? `Evolução de ${wDef.name}` : undefined,
      accentColor: willEvolve ? '#f5d073' : '#38bdf8',
    };

    // 3. Escudo e Vida
    const vitalityCard: UpgradeChoice = {
      id: 'upg_vitality',
      kind: 'vitality',
      title: 'Égide Vital',
      subtitle: vitMaxed
        ? `Escudo & Vida · Nível Máximo (${MAX_UPGRADE_LEVEL}/${MAX_UPGRADE_LEVEL})`
        : `Escudo & Vida · Nível ${nextVit}/${MAX_UPGRADE_LEVEL}`,
      description: vitMaxed
        ? 'Vitalidade e barreira energética no nível máximo (+175 Escudo e +150 Vida Máxima).'
        : '+35 de Escudo Protetor (absorve dano e regenera fora de combate), +30 de Vida Máxima e cura +30 PV instantaneamente.',
      nextLevel: nextVit,
      maxLevel: MAX_UPGRADE_LEVEL,
      isMaxed: vitMaxed,
      accentColor: '#22d3ee',
    };

    return [speedCard, multishotCard, vitalityCard];
  }

  private showWaveBanner(text: string): void {
    this.waveBanner = text;
    this.waveBannerTimer = 3.8;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleWindowBlur);
    this.container.addEventListener('mousemove', this.handleMouseMove);
    this.container.addEventListener('touchmove', this.handleTouchMove, { passive: true });
    this.container.addEventListener('mousedown', this.handleMouseDown);
    this.container.addEventListener('wheel', this.handleWheel, { passive: false });
    this.container.addEventListener('contextmenu', this.handleContextMenu);
  }

  public destroy(): void {
    this.destroyed = true;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.container.removeEventListener('mousemove', this.handleMouseMove);
    this.container.removeEventListener('touchmove', this.handleTouchMove);
    this.container.removeEventListener('mousedown', this.handleMouseDown);
    this.container.removeEventListener('wheel', this.handleWheel);
    this.container.removeEventListener('contextmenu', this.handleContextMenu);
    this.mp.disconnect();
    this.renderer3d.dispose();
  }

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.isRightDragging = false;
  };

  private handleResize = (): void => {
    this.width = this.container.clientWidth || window.innerWidth;
    this.height = this.container.clientHeight || window.innerHeight;
    this.renderer3d.resize(this.width, this.height);
    if (!this.hasMouseMoved) {
      this.mouseScreenX = this.width / 2 + 120;
      this.mouseScreenY = this.height / 2;
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (
      document.activeElement &&
      (document.activeElement.tagName === 'INPUT' ||
        document.activeElement.tagName === 'TEXTAREA')
    ) {
      return;
    }

    const code = e.code;

    if (this.phase === 'playing' && code === 'Escape') {
      e.preventDefault();
      if (!this.pendingUpgradeChoices) {
        this.togglePause();
      }
      return;
    }

    if (this.paused) return;

    if (this.phase === 'playing' && this.pendingUpgradeChoices) {
      if (code === 'Digit1' && this.pendingUpgradeChoices[0] && !this.pendingUpgradeChoices[0].isMaxed) {
        e.preventDefault();
        this.selectUpgrade(this.pendingUpgradeChoices[0].id);
      } else if (code === 'Digit2' && this.pendingUpgradeChoices[1] && !this.pendingUpgradeChoices[1].isMaxed) {
        e.preventDefault();
        this.selectUpgrade(this.pendingUpgradeChoices[1].id);
      } else if (code === 'Digit3' && this.pendingUpgradeChoices[2] && !this.pendingUpgradeChoices[2].isMaxed) {
        e.preventDefault();
        this.selectUpgrade(this.pendingUpgradeChoices[2].id);
      } else if (code === 'KeyR' && this.player.rerollsLeft > 0) {
        e.preventDefault();
        this.rerollUpgrades();
      }
      return;
    }

    this.keys.add(code);

    if (this.phase === 'playing') {
      if (code === 'Space') {
        e.preventDefault();
        this.tryDash();
      } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
        e.preventDefault();
        this.tryRoll();
      } else if (code === 'KeyQ') {
        e.preventDefault();
        this.trySkillQ();
      } else if (code === 'KeyE') {
        e.preventDefault();
        this.trySkillE();
      } else if (code === 'KeyR') {
        e.preventDefault();
        this.trySkillR();
      } else if (code === 'KeyC') {
        // Reset 3D orbit camera smoothly to default isometric angle
        this.targetCameraYaw = 0;
        this.targetCameraPitch = 0.81;
        this.targetCameraZoomDist = 24.5;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    const rect = this.container.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
    this.hasMouseMoved = true;

    if (this.isRightDragging) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.targetCameraYaw -= dx * 0.0075;
      this.targetCameraPitch = clamp(this.targetCameraPitch + dy * 0.006, 0.24, 1.18);
    }
  };

  private handleTouchMove = (e: TouchEvent): void => {
    if (e.touches.length === 0) return;
    const rect = this.container.getBoundingClientRect();
    this.mouseScreenX = e.touches[0].clientX - rect.left;
    this.mouseScreenY = e.touches[0].clientY - rect.top;
    this.hasMouseMoved = true;
  };

  private handleMouseDown = (e: MouseEvent): void => {
    soundEngine.unlock();
    if (e.button === 2) {
      this.isRightDragging = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) {
      this.isRightDragging = false;
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing' || this.paused || this.pendingUpgradeChoices !== null) return;
    e.preventDefault();
    const zoomStep = e.deltaY > 0 ? 2.1 : -2.1;
    this.targetCameraZoomDist = clamp(this.targetCameraZoomDist + zoomStep, 8.5, 42.0);
  };

  private tryDash(): void {
    const p = this.player;
    if (!p.alive || p.dashCooldown > 0 || p.dashTimer > 0) return;

    const clsDef = CLASSES[p.cls];
    const cdScale = Math.pow(0.9, p.speedUpgradeLv);
    p.dashCooldown = clsDef.dashCooldown * cdScale;
    p.dashTimer = 0.22;
    p.invulnTimer = Math.max(p.invulnTimer, 0.28);

    const len = Math.hypot(p.vx, p.vy);
    if (len > 10) {
      p.dashDirX = p.vx / len;
      p.dashDirY = p.vy / len;
    } else {
      p.dashDirX = Math.cos(p.aimAngle);
      p.dashDirY = Math.sin(p.aimAngle);
    }

    soundEngine.playDash();
    this.spawnBurst(p.x, p.y, clsDef.accentColor, 10);
  }

  private tryRoll(): void {
    const p = this.player;
    if (!p.alive || p.rollCooldown > 0 || p.rollTimer > 0) return;

    const cdScale = this.getSkillCooldownScale();
    p.rollCooldown = ROLL_COOLDOWN * cdScale;
    p.rollTimer = ROLL_DURATION;
    p.invulnTimer = Math.max(p.invulnTimer, ROLL_DURATION + 0.14);
    p.dashTimer = 0;

    // Roll strictly toward the mouse cursor direction
    p.rollDirX = Math.cos(p.aimAngle);
    p.rollDirY = Math.sin(p.aimAngle);

    soundEngine.playDodgeRoll();
    this.addShockwave(p.x, p.y, 58, '#e2e8f0', 0.25, 3);
    this.spawnBurst(p.x, p.y, '#cbd5e1', 12);
    this.addFloatingText(p.x, p.y - 26, 'ROLAMENTO!', '#e2e8f0', 0.9);
  }

  private trySkillQ(): void {
    const p = this.player;
    if (!p.alive || p.skillQActive > 0 || p.skillQCooldown > 0) return;

    p.skillQActive = p.skillQMaxActive;
    const dmgMult = this.getDamageMultiplier();
    const areaMult = this.getAreaMultiplier();

    soundEngine.playSkillQ(p.cls);

    if (p.cls === 'archer') {
      // Guardiã Silvestre — [Q] Saraivada Etérea: ativa por 4s + rajada imediata de flechas gigantes perfurantes
      const evolved = p.evolved.piercing_arrow;
      const count = evolved ? 13 : 9 + Math.min(4, Math.floor(p.multishotUpgradeLv / 2));
      const cone = 0.92;
      const damage = (evolved ? 132 : 68 + p.weapons.piercing_arrow * 14) * dmgMult;
      const speed = 900;

      p.bowReleaseVib = 1.0;
      p.bowDraw = 0;
      p.recoilLeft = 1.0;
      this.shakeIntensity = Math.max(this.shakeIntensity, 6.5);
      this.addShockwave(p.x, p.y, 135, '#34d399', 0.36, 4.5);
      this.spawnBurst(p.x, p.y, '#6ee7b7', 16);
      this.addFloatingText(p.x, p.y - 36, 'SARAIVADA ETÉREA!', '#6ee7b7', 1.2);

      for (let i = 0; i < count; i++) {
        const offset = (i / Math.max(1, count - 1) - 0.5) * cone;
        const ang = p.aimAngle + offset;
        this.firePlayerProjectile({
          kind: 'ethereal_arrow',
          x: p.x + Math.cos(ang) * 24,
          y: p.y + Math.sin(ang) * 24,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          angle: ang,
          radius: 12 * areaMult,
          damage,
          pierce: 10,
          color: '#34d399',
          evolved: true,
        });
      }
    } else if (p.cls === 'assassin') {
      // Lâmina Escarlate — [Q] Saraivada Flamejante: ativa por 4s + leque de adagas incandescentes giratórias
      const evolved = p.evolved.flaming_dagger;
      const forwardCount = evolved ? 14 : 10 + Math.min(4, Math.floor(p.multishotUpgradeLv / 2));
      const cone = 0.94;
      const damage = (evolved ? 118 : 62 + p.weapons.flaming_dagger * 13) * dmgMult;
      const speed = 910;

      p.recoilLeft = 1.0;
      p.recoilRight = 1.0;
      this.shakeIntensity = Math.max(this.shakeIntensity, 8.0);
      this.addShockwave(p.x, p.y, 140, '#f97316', 0.36, 4.8);
      this.spawnBurst(p.x, p.y, '#fb923c', 18);
      this.spawnBurst(p.x, p.y, '#c084fc', 10);
      this.addFloatingText(p.x, p.y - 36, 'SARAIVADA FLAMEJANTE!', '#fb923c', 1.25);

      for (let i = 0; i < forwardCount; i++) {
        const offset = (i / Math.max(1, forwardCount - 1) - 0.5) * cone;
        const ang = p.aimAngle + offset;
        this.firePlayerProjectile({
          kind: 'flaming_dagger',
          x: p.x + Math.cos(ang) * 24,
          y: p.y + Math.sin(ang) * 24,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          angle: ang,
          radius: 11 * areaMult,
          damage,
          pierce: 4,
          color: '#f97316',
          evolved: true,
          explosiveRadius: 60 * areaMult,
        });
      }
    } else if (p.cls === 'priest') {
      // Sumo Sacerdotisa — [Q] Santuário de Cura (Ragnarok-inspired AoE Heal)
      const healAmt = Math.round(p.maxHp * 0.42 + p.level * 9);
      p.staffCastAnim = 1.0;
      p.hp = Math.min(p.maxHp, p.hp + healAmt);
      this.addShockwave(p.x, p.y, 240, '#34d399', 0.65, 6);
      this.addShockwave(p.x, p.y, 170, '#fde047', 0.5, 4);
      this.spawnBurst(p.x, p.y, '#6ee7b7', 26);
      this.spawnBurst(p.x, p.y, '#fde047', 16);
      this.addFloatingText(p.x, p.y - 38, `SANTUÁRIO +${healAmt} PV!`, '#6ee7b7', 1.3);
      for (const ally of this.remotes.values()) {
        if ((ally.alive || ally.downed) && Math.hypot(ally.x - p.x, ally.y - p.y) <= 520) {
          this.mp.broadcastSupport({
            id: nextId('sup'),
            senderId: p.id,
            targetId: ally.id,
            healAmount: healAmt,
          });
        }
      }
      soundEngine.playInstantHeal();
    } else {
      // Atiradora Errante — [Q] Rajada Incandescente: ativa por 4s + saraivada explosiva imediata
      const evolved = p.evolved.dual_shots;
      const forwardCount = evolved ? 14 : 10 + Math.min(4, Math.floor(p.multishotUpgradeLv / 2));
      const cone = 0.96;
      const damage = (evolved ? 92 : 52 + p.weapons.dual_shots * 11) * dmgMult;
      const speed = 840;

      p.recoilLeft = 1.0;
      p.recoilRight = 1.0;
      this.shakeIntensity = Math.max(this.shakeIntensity, 8.5);
      this.addShockwave(p.x, p.y, 145, '#f97316', 0.36, 5);
      this.spawnBurst(p.x, p.y, '#fb923c', 18);
      this.addFloatingText(p.x, p.y - 36, 'RAJADA INCANDESCENTE!', '#fdba74', 1.2);

      for (let i = 0; i < forwardCount; i++) {
        const offset = (i / Math.max(1, forwardCount - 1) - 0.5) * cone;
        const ang = p.aimAngle + offset;
        this.firePlayerProjectile({
          kind: 'incandescent_bullet',
          x: p.x + Math.cos(ang) * 24,
          y: p.y + Math.sin(ang) * 24,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          angle: ang,
          radius: 9.5 * areaMult,
          damage,
          pierce: 2,
          color: '#f97316',
          evolved: true,
          explosiveRadius: 76 * areaMult,
        });
      }
    }
    this.emitHud();
  }

  private trySkillE(): void {
    const p = this.player;
    if (!p.alive || p.skillEActive > 0 || p.skillECooldown > 0) return;

    p.skillEActive = p.skillEMaxActive;

    if (p.cls === 'priest') {
      // Sumo Sacerdotisa — [E] Bênção Divina: +30% Dano para si e aliados
      p.staffCastAnim = 1.0;
      p.buffDmgTimer = Math.max(p.buffDmgTimer, 6.5);
      soundEngine.playHolyBuff();
      this.addShockwave(p.x, p.y, 210, '#fbbf24', 0.55, 5.5);
      this.spawnBurst(p.x, p.y, '#fde047', 22);
      this.addFloatingText(p.x, p.y - 38, 'BÊNÇÃO +30% DANO!', '#fde047', 1.3);
      for (const ally of this.remotes.values()) {
        if (ally.alive && Math.hypot(ally.x - p.x, ally.y - p.y) <= 580) {
          this.mp.broadcastSupport({
            id: nextId('sup'),
            senderId: p.id,
            targetId: ally.id,
            buffDmgDuration: 6.5,
          });
        }
      }
      this.emitHud();
      return;
    }

    soundEngine.playSkillE();
    this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);
    this.addShockwave(p.x, p.y, 118, '#fbbf24', 0.38, 4);
    this.spawnBurst(p.x, p.y, '#fde047', 16);
    this.addFloatingText(
      p.x,
      p.y - 38,
      p.cls === 'archer'
        ? 'FLECHAS RICOCHETE!'
        : p.cls === 'assassin'
          ? 'ADAGAS RICOCHETE!'
          : 'BALAS RICOCHETE!',
      '#fde047',
      1.2
    );
    this.emitHud();
  }

  private trySkillR(): void {
    const p = this.player;
    if (
      !p.alive ||
      p.level < ULTIMATE_UNLOCK_LEVEL ||
      p.skillRActive > 0 ||
      p.skillRCooldown > 0
    ) {
      return;
    }

    p.skillRActive = p.skillRMaxActive;
    p.ultBurstAccum = 0;
    p.invulnTimer = Math.max(p.invulnTimer, 0.7);

    const dmgMult = this.getDamageMultiplier();
    const areaMult = this.getAreaMultiplier();

    soundEngine.playUltimateR(p.cls);
    this.shakeIntensity = Math.max(this.shakeIntensity, 15);

    if (p.cls === 'archer') {
      // Nível 6 Suprema — Tempestade Gélida Astral: congela e desacelera monstros por 4s
      const blastR = 275 * areaMult;
      const blastDmg = (165 + p.level * 16) * dmgMult;
      this.addShockwave(p.x, p.y, blastR, '#38bdf8', 0.58, 7);
      this.addShockwave(p.x, p.y, blastR * 0.72, '#bae6fd', 0.45, 4.5);
      this.spawnBurst(p.x, p.y, '#7dd3fc', 32);
      this.addFloatingText(p.x, p.y - 44, 'TEMPESTADE GÉLIDA ASTRAL!', '#7dd3fc', 1.45);
      soundEngine.playFreeze();

      for (const e of this.enemies) {
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d <= blastR + e.radius) {
          e.slowTimer = Math.max(e.slowTimer, 3.6);
          if (Math.random() < 0.55) {
            e.freezeTimer = Math.max(e.freezeTimer, 1.5);
          }
          const ang = Math.atan2(e.y - p.y, e.x - p.x);
          this.applyLocalHitToEnemy(e, blastDmg, Math.cos(ang) * 260, Math.sin(ang) * 260);
        }
      }
      if (this.boss.active && Math.hypot(this.boss.x - p.x, this.boss.y - p.y) <= blastR + this.boss.radius) {
        this.applyLocalHitToBoss(blastDmg * 1.15);
      }

      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2;
        this.firePlayerProjectile({
          kind: 'ethereal_arrow',
          x: p.x + Math.cos(ang) * 24,
          y: p.y + Math.sin(ang) * 24,
          vx: Math.cos(ang) * 940,
          vy: Math.sin(ang) * 940,
          angle: ang,
          radius: 14 * areaMult,
          damage: blastDmg * 0.85,
          pierce: 99,
          color: '#38bdf8',
          evolved: true,
          freezeChance: 0.42,
          slowDuration: 3.0,
        });
      }
    } else if (p.cls === 'assassin') {
      // Nível 6 Suprema — Passo das Sombras: teletransporta até o mouse causando explosões em área
      this.performAssassinShadowBlinkBlast(dmgMult, areaMult, true);
    } else if (p.cls === 'priest') {
      // Nível 6 Suprema — Graça Celeste: -30% CDR e +28% Velocidade para todo o esquadrão
      p.staffCastAnim = 1.0;
      p.buffSpdTimer = Math.max(p.buffSpdTimer, 7.0);
      p.buffCdrTimer = Math.max(p.buffCdrTimer, 7.0);
      this.refreshSkillMaxCooldowns();
      soundEngine.playHolyBuff();
      this.addShockwave(p.x, p.y, 290, '#fde047', 0.65, 6.5);
      this.addShockwave(p.x, p.y, 210, '#38bdf8', 0.5, 4.5);
      this.spawnBurst(p.x, p.y, '#fde047', 34);
      this.addFloatingText(p.x, p.y - 44, 'GRAÇA CELESTE! +VEL / -30% CDR', '#fde047', 1.4);
      this.mp.broadcastSupport({
        id: nextId('sup'),
        senderId: p.id,
        targetId: '*',
        buffSpdDuration: 7.0,
        buffCdrDuration: 7.0,
      });
    } else {
      // Nível 6 Suprema — Julgamento Carmesim: ativa por 4s (depois 10s de recarga)
      const blastR = 260 * areaMult;
      const blastDmg = (175 + p.level * 16) * dmgMult;
      this.addShockwave(p.x, p.y, blastR, '#ef4444', 0.56, 7.5);
      this.addShockwave(p.x, p.y, blastR * 0.68, '#fef08a', 0.42, 4.5);
      this.spawnBurst(p.x, p.y, '#f97316', 34);
      this.addDecal(p.x, p.y, 110, 'scorch');
      this.addFloatingText(p.x, p.y - 44, 'JULGAMENTO CARMESIM!', '#fca5a5', 1.45);

      for (const e of this.enemies) {
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d <= blastR + e.radius) {
          const ang = Math.atan2(e.y - p.y, e.x - p.x);
          this.applyLocalHitToEnemy(e, blastDmg, Math.cos(ang) * 320, Math.sin(ang) * 320);
        }
      }
      if (this.boss.active && Math.hypot(this.boss.x - p.x, this.boss.y - p.y) <= blastR + this.boss.radius) {
        this.applyLocalHitToBoss(blastDmg * 1.2);
      }
    }
    this.emitHud();
  }

  private performAssassinShadowBlinkBlast(dmgMult: number, areaMult: number, announce: boolean): void {
    const p = this.player;
    // Leave crimson afterimages at origin
    p.afterimages.push({ x: p.x, y: p.y, alpha: 0.95, angle: p.aimAngle });
    this.spawnBurst(p.x, p.y, '#dc2626', 14);

    // Teleport toward mouse cursor (clamped to arena and max leap distance 390)
    const dx = this.aimWorldX - p.x;
    const dy = this.aimWorldY - p.y;
    const dist = Math.hypot(dx, dy);
    const maxStep = 390;
    const step = Math.min(dist, maxStep);
    if (dist > 14) {
      const targetX = p.x + (dx / dist) * step;
      const targetY = p.y + (dy / dist) * step;
      p.x = clamp(targetX, WORLD_MARGIN + 24, WORLD_WIDTH - WORLD_MARGIN - 24);
      p.y = clamp(targetY, WORLD_MARGIN + 24, WORLD_HEIGHT - WORLD_MARGIN - 24);
      this.resolveObstacles(p, 16);
    }

    const blastR = (announce ? 260 : 210) * areaMult;
    const blastDmg = (announce ? 185 + p.level * 17 : 120 + p.level * 12) * dmgMult;
    soundEngine.playDaggerThrow(true);
    this.addShockwave(p.x, p.y, blastR, '#e11d48', 0.45, 6.5);
    this.addShockwave(p.x, p.y, blastR * 0.65, '#f97316', 0.35, 4);
    this.spawnBurst(p.x, p.y, '#fb7185', 22);
    this.spawnBurst(p.x, p.y, '#a855f7', 14);
    this.addDecal(p.x, p.y, 92, 'scorch');
    if (announce) {
      this.addFloatingText(p.x, p.y - 44, 'PASSO DAS SOMBRAS!', '#fda4af', 1.45);
    }

    for (const e of this.enemies) {
      if (Math.hypot(e.x - p.x, e.y - p.y) <= blastR + e.radius) {
        const ang = Math.atan2(e.y - p.y, e.x - p.x);
        this.applyLocalHitToEnemy(e, blastDmg, Math.cos(ang) * 260, Math.sin(ang) * 260);
      }
    }
    if (this.boss.active && Math.hypot(this.boss.x - p.x, this.boss.y - p.y) <= blastR + this.boss.radius) {
      this.applyLocalHitToBoss(blastDmg * 1.15);
    }

    const daggers = announce ? 16 : 10;
    for (let i = 0; i < daggers; i++) {
      const ang = (i / daggers) * Math.PI * 2 + this.simTime * 2.2;
      this.firePlayerProjectile({
        kind: 'flaming_dagger',
        x: p.x + Math.cos(ang) * 22,
        y: p.y + Math.sin(ang) * 22,
        vx: Math.cos(ang) * 920,
        vy: Math.sin(ang) * 920,
        angle: ang,
        radius: 12 * areaMult,
        damage: blastDmg * 0.7,
        pierce: 5,
        color: '#f97316',
        evolved: true,
        explosiveRadius: 58 * areaMult,
      });
    }
  }

  private addShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    maxLife = 0.45,
    lineWidth = 4.5
  ): void {
    this.shockwaves.push({
      x,
      y,
      radius: 14,
      maxRadius,
      color,
      life: maxLife,
      maxLife,
      lineWidth,
    });
  }

  private loop = (now: number): void => {
    if (this.destroyed) return;
    const dt = Math.min(0.033, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    const isFrozen = this.paused || this.pendingUpgradeChoices !== null;

    // Smooth 3D orbit camera damping centered on player
    const camLerp = 1 - Math.exp(-12 * dt);
    this.cameraYaw += (this.targetCameraYaw - this.cameraYaw) * camLerp;
    this.cameraPitch += (this.targetCameraPitch - this.cameraPitch) * camLerp;
    this.cameraZoomDist += (this.targetCameraZoomDist - this.cameraZoomDist) * camLerp;

    if (this.phase === 'playing') {
      if (!isFrozen) {
        if (this.hitstopTimer > 0) {
          this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
        } else {
          this.simTime += dt;
          this.updateGame(dt);
        }
      }
    } else {
      this.simTime += dt;
      this.cameraX = WORLD_CENTER_X + Math.cos(this.simTime * 0.14) * 240;
      this.cameraY = WORLD_CENTER_Y + Math.sin(this.simTime * 0.11) * 180;
    }

    const shakeX =
      !isFrozen && this.shakeIntensity > 0
        ? (Math.random() - 0.5) * this.shakeIntensity
        : 0;
    const shakeY =
      !isFrozen && this.shakeIntensity > 0
        ? (Math.random() - 0.5) * this.shakeIntensity
        : 0;
    if (!isFrozen) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 28);
    }

    this.renderer3d.render({
      time: this.simTime,
      phase: this.phase,
      mapId: this.mapId,
      wave: this.wave,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      cameraYaw: this.phase === 'playing' ? this.cameraYaw : this.simTime * 0.08,
      cameraPitch: this.phase === 'playing' ? this.cameraPitch : 0.72,
      cameraZoomDist: this.phase === 'playing' ? this.cameraZoomDist : 28,
      shakeX,
      shakeY,
      aimWorldX: this.aimWorldX,
      aimWorldY: this.aimWorldY,
      world: this.world,
      player: this.player,
      remotes: Array.from(this.remotes.values()),
      enemies: this.enemies,
      boss: this.boss,
      projectiles: this.projectiles,
      thornZones: this.thornZones,
      lightningArcs: this.lightningArcs,
      xpGems: this.xpGems,
      healDrops: this.healDrops,
      magnetDrops: this.magnetDrops,
      powerDrops: this.powerDrops,
      groundHazards: this.groundHazards,
      rewardChests: this.rewardChests,
      accessCards: this.accessCards,
      mapObjective: this.mapObjective,
      shockwaves: this.shockwaves,
      particles: this.particles,
      decals: this.decals,
      floatingTexts: this.floatingTexts,
      orbitalAngle: this.orbitalAngle,
    });

    this.renderer3d.afterDraw(() => this.loop(performance.now()));
  };

  private updateGame(dt: number): void {
    this.elapsedSeconds += dt;

    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer -= dt;
      if (this.waveBannerTimer <= 0) {
        this.waveBanner = null;
      }
    }
    if (this.waveClearNotice) {
      this.waveClearNotice.remaining -= dt;
      if (this.waveClearNotice.remaining <= 0) {
        this.waveClearNotice = null;
      }
    }

    this.updateReviveSystem(dt);
    this.updateLocalPlayer(dt);
    this.updateRemotePlayers(dt);
    this.updateShrines(dt);
    this.updateWeapons(dt);
    this.updateProjectiles(dt);
    this.updateThornZones(dt);
    this.updateLightningArcs(dt);

    if (this.mp.isHost) {
      this.updateWavesAndSpawning(dt);
      this.updateEnemiesAsHost(dt);
      this.updateBossAsHost(dt);
      this.updateMapObjective(dt);
      this.syncWorldSnapshotToNetwork();
    } else {
      this.interpolateEnemiesAsClient(dt);
      this.interpolateBossAsClient(dt);
    }

    this.updateRewardChests(dt);
    this.updateAccessCards(dt);
    this.updateXpGems(dt);
    this.updateHealDrops(dt);
    this.updateMagnetDrops(dt);
    this.updatePowerDrops(dt);
    this.updateGroundHazards(dt);
    this.updateParticlesAndTexts(dt);
    soundEngine.setAmbience(this.phase === 'playing' && !this.paused, this.mapId === 'frozen_ruins');

    // Responsive, zero-lag smooth camera follow with safe ultrawide bounds
    const camLerp = 1 - Math.exp(-10 * dt);
    this.cameraX += (this.player.x - this.cameraX) * camLerp;
    this.cameraY += (this.player.y - this.cameraY) * camLerp;
    const halfW = Math.min(this.width * 0.4, WORLD_WIDTH / 2 - 10);
    const halfH = Math.min(this.height * 0.4, WORLD_HEIGHT / 2 - 10);
    this.cameraX = clamp(this.cameraX, halfW, WORLD_WIDTH - halfW);
    this.cameraY = clamp(this.cameraY, halfH, WORLD_HEIGHT - halfH);

    // Network sync local player
    this.mp.syncLocalPlayer(this.buildNetPlayerPayload());

    // Emit HUD snapshot ~12 Hz
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.085) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updateLocalPlayer(dt: number): void {
    const p = this.player;
    if (!p.alive) return;

    const clsDef = CLASSES[p.cls];
    const speedMult = 1 + p.speedUpgradeLv * 0.14;

    // Check walkable tactical vegetation slowdown (bramble: -35%, fern: -20%)
    let vegSlow = 1.0;
    for (const v of this.world.vegetation) {
      if (v.collides || v.slowFactor >= 1) continue;
      const dx = p.x - v.x;
      const dy = p.y - v.y;
      const r = v.radius + 8;
      if (dx * dx + dy * dy <= r * r) {
        if (v.slowFactor < vegSlow) vegSlow = v.slowFactor;
      }
    }
    p.inSlowVegetation = vegSlow < 1.0;

    const speedBuff = p.buffSpdTimer > 0 ? 1.28 : 1.0;
    const moveSpeed = clsDef.speed * speedMult * vegSlow * speedBuff;

    // 360° 3D Ground-Plane Raycast Mouse Aim
    const aimWorld = this.renderer3d.screenToWorld(this.mouseScreenX, this.mouseScreenY);
    this.aimWorldX = aimWorld.x;
    this.aimWorldY = aimWorld.y;
    p.aimAngle = Math.atan2(aimWorld.y - p.y, aimWorld.x - p.x);

    // Cooldowns & active-then-cooldown skill lifecycles (Q: 4s->5s*cdr, E: 5s->5s*cdr, R: 4s->10s*cdr)
    const cdScale = this.getSkillCooldownScale();
    const skills = CLASS_SKILLS[p.cls];
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.rollCooldown = Math.max(0, p.rollCooldown - dt);
    p.buffDmgTimer = Math.max(0, p.buffDmgTimer - dt);
    p.buffSpdTimer = Math.max(0, p.buffSpdTimer - dt);
    if (p.buffCdrTimer > 0) {
      p.buffCdrTimer = Math.max(0, p.buffCdrTimer - dt);
      if (p.buffCdrTimer === 0) this.refreshSkillMaxCooldowns();
    }
    if (p.comboTimer > 0) {
      p.comboTimer = Math.max(0, p.comboTimer - dt);
      if (p.comboTimer === 0) p.comboCount = 0;
    }
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.recoilLeft = Math.max(0, p.recoilLeft - dt * 6.5);
    p.recoilRight = Math.max(0, p.recoilRight - dt * 6.5);
    p.staffCastAnim = Math.max(0, p.staffCastAnim - dt * 2.8);
    p.bowReleaseVib = Math.max(0, p.bowReleaseVib - dt * 5.2);

    if (p.skillQActive > 0) {
      p.skillQActive = Math.max(0, p.skillQActive - dt);
      if (p.skillQActive === 0) {
        p.skillQMaxCooldown = Number((skills.q.cooldown * cdScale).toFixed(2));
        p.skillQCooldown = p.skillQMaxCooldown;
      }
    } else if (p.skillQCooldown > 0) {
      p.skillQCooldown = Math.max(0, p.skillQCooldown - dt);
    }

    if (p.skillEActive > 0) {
      p.skillEActive = Math.max(0, p.skillEActive - dt);
      if (p.skillEActive === 0) {
        p.skillEMaxCooldown = Number((skills.e.cooldown * cdScale).toFixed(2));
        p.skillECooldown = p.skillEMaxCooldown;
      }
    } else if (p.skillECooldown > 0) {
      p.skillECooldown = Math.max(0, p.skillECooldown - dt);
    }

    if (p.skillRActive > 0) {
      p.skillRActive = Math.max(0, p.skillRActive - dt);
      p.ultBurstAccum += dt;
      if (p.ultBurstAccum >= 0.48) {
        p.ultBurstAccum -= 0.48;
        this.fireUltimatePulse();
      }
      if (p.skillRActive === 0) {
        p.skillRMaxCooldown = Number((skills.r.cooldown * cdScale).toFixed(2));
        p.skillRCooldown = p.skillRMaxCooldown;
        p.ultBurstAccum = 0;
      }
    } else if (p.skillRCooldown > 0) {
      p.skillRCooldown = Math.max(0, p.skillRCooldown - dt);
    }

    // Permanent energy shield regeneration out of combat
    if (p.maxEnergyShield > 0) {
      if (p.shieldRegenDelay > 0) {
        p.shieldRegenDelay = Math.max(0, p.shieldRegenDelay - dt);
      } else if (p.energyShield < p.maxEnergyShield) {
        p.energyShield = Math.min(p.maxEnergyShield, p.energyShield + 6 * dt);
      }
    }

    if (p.shieldTimer > 0) {
      p.shieldTimer = Math.max(0, p.shieldTimer - dt);
    }

    let ix = 0;
    let iy = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;

    if ((p.dropTimer ?? 0) > 0) {
      const prevDrop = p.dropTimer ?? 0;
      p.dropTimer = Math.max(0, prevDrop - dt);
      if (prevDrop > 0.21 && p.dropTimer <= 0.21) {
        const dropColor = CLASSES[p.cls].accentColor;
        this.addShockwave(p.x, p.y, 138, dropColor, 0.48, 5.2);
        this.spawnBurst(p.x, p.y, dropColor, 20);
        this.spawnBurst(p.x, p.y, '#cbd5e1', 10);
        this.shakeIntensity = Math.max(this.shakeIntensity, 9.5);
        soundEngine.playDodgeRoll();
      }
    }

    if ((p.dropTimer ?? 0) > 0.21) {
      p.vx = 0;
      p.vy = 0;
    } else if (p.rollTimer > 0) {
      p.rollTimer = Math.max(0, p.rollTimer - dt);
      const rollSpeed = (ROLL_DISTANCE / ROLL_DURATION) * (1 + p.speedUpgradeLv * 0.08);
      p.vx = p.rollDirX * rollSpeed;
      p.vy = p.rollDirY * rollSpeed;
      if (Math.random() < 0.65) {
        p.afterimages.push({ x: p.x, y: p.y, alpha: 0.6, angle: p.aimAngle });
      }
    } else if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      const dashSpeed = (clsDef.dashDistance / 0.22) * speedMult;
      p.vx = p.dashDirX * dashSpeed;
      p.vy = p.dashDirY * dashSpeed;
      p.afterimages.push({ x: p.x, y: p.y, alpha: 0.75, angle: p.aimAngle });
    } else {
      const mag = Math.hypot(ix, iy);
      if (mag > 0) {
        // Camera-relative WASD movement so orbiting 3D camera always feels natural
        const cosY = Math.cos(this.cameraYaw);
        const sinY = Math.sin(this.cameraYaw);
        const nx = ix / mag;
        const ny = iy / mag;
        p.vx = (nx * cosY + ny * sinY) * moveSpeed;
        p.vy = (-nx * sinY + ny * cosY) * moveSpeed;
        p.walkPhase += dt * (13.5 * vegSlow);
        this.footstepAccum += dt;
        if (this.footstepAccum >= 0.16 && this.particles.length < 180) {
          this.footstepAccum = 0;
          this.particles.push({
            x: p.x + (Math.random() - 0.5) * 10,
            y: p.y + 10,
            vx: -p.vx * 0.08 + (Math.random() - 0.5) * 14,
            vy: -p.vy * 0.08 - 6,
            size: p.inSlowVegetation ? 4.2 : 3.2,
            color: p.inSlowVegetation ? '#4d7c0f' : '#829486',
            alpha: 0.55,
            life: 0.42,
            maxLife: 0.42,
            kind: 'smoke',
          });
        }
      } else {
        p.vx = 0;
        p.vy = 0;
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // World bounds & obstacle sliding (trees, ruins, fallen logs, roots, pines, rock clusters)
    p.x = clamp(p.x, WORLD_MARGIN + 20, WORLD_WIDTH - WORLD_MARGIN - 20);
    p.y = clamp(p.y, WORLD_MARGIN + 20, WORLD_HEIGHT - WORLD_MARGIN - 20);
    this.resolveObstacles(p, 16);

    // Update dash afterimages
    for (let i = p.afterimages.length - 1; i >= 0; i--) {
      p.afterimages[i].alpha -= dt * 3.8;
      if (p.afterimages[i].alpha <= 0) p.afterimages.splice(i, 1);
    }
  }

  private updateRemotePlayers(dt: number): void {
    const lerp = 1 - Math.exp(-12 * dt);
    for (const r of this.remotes.values()) {
      r.x += (r.targetX - r.x) * lerp;
      r.y += (r.targetY - r.y) * lerp;
      if ((r.dropTimer ?? 0) > 0) {
        const prevDrop = r.dropTimer ?? 0;
        r.dropTimer = Math.max(0, prevDrop - dt);
        if (prevDrop > 0.21 && r.dropTimer <= 0.21) {
          const dropColor = CLASSES[r.cls].accentColor;
          this.addShockwave(r.x, r.y, 128, dropColor, 0.46, 4.8);
          this.spawnBurst(r.x, r.y, dropColor, 14);
        }
      }
    }
  }

  private ensureObstacleGrid(): void {
    const key = `${this.world.seed}_${this.world.mapId}_${this.world.ruins.length}_${this.world.vegetation.length}`;
    if (this.obstacleGridKey === key) return;
    this.obstacleGridKey = key;
    this.obstacleGrid.clear();

    const CELL = 256;
    const insert = (
      x: number,
      y: number,
      r: number,
      entry: {
        kind: 'circle' | 'log';
        x: number;
        y: number;
        r: number;
        ux?: number;
        uy?: number;
        halfL?: number;
      },
      extraExtent = 0
    ) => {
      const span = r + extraExtent + 36;
      const minX = Math.floor((x - span) / CELL);
      const maxX = Math.floor((x + span) / CELL);
      const minY = Math.floor((y - span) / CELL);
      const maxY = Math.floor((y + span) / CELL);
      for (let cy = minY; cy <= maxY; cy++) {
        for (let cx = minX; cx <= maxX; cx++) {
          const hk = (cx + 1024) * 4096 + (cy + 1024);
          let arr = this.obstacleGrid.get(hk);
          if (!arr) {
            arr = [];
            this.obstacleGrid.set(hk, arr);
          }
          arr.push(entry);
        }
      }
    };

    for (const tree of this.world.trees) {
      insert(tree.x, tree.y, tree.trunkRadius, {
        kind: 'circle',
        x: tree.x,
        y: tree.y,
        r: tree.trunkRadius,
      });
    }

    for (const ruin of this.world.ruins) {
      if (!ruin.collides) continue;
      const colR = ruin.kind === 'pillar' ? 18 : Math.max(ruin.width, ruin.height) * 0.34;
      insert(ruin.x, ruin.y, colR, {
        kind: 'circle',
        x: ruin.x,
        y: ruin.y,
        r: colR,
      });
    }

    for (const v of this.world.vegetation) {
      if (!v.collides) continue;
      if (v.kind === 'fallen_log' && v.length) {
        const halfL = v.length * 0.44;
        const r = v.radius * 0.72;
        insert(
          v.x,
          v.y,
          r,
          {
            kind: 'log',
            x: v.x,
            y: v.y,
            r,
            ux: Math.cos(v.angle),
            uy: Math.sin(v.angle),
            halfL,
          },
          halfL
        );
      } else {
        const r = v.radius * 0.85;
        insert(v.x, v.y, r, {
          kind: 'circle',
          x: v.x,
          y: v.y,
          r,
        });
      }
    }
  }

  private resolveObstacles(entity: { x: number; y: number }, radius: number): void {
    this.ensureObstacleGrid();
    const CELL = 256;
    const cx = Math.floor(entity.x / CELL);
    const cy = Math.floor(entity.y / CELL);
    const hk = (cx + 1024) * 4096 + (cy + 1024);
    const bucket = this.obstacleGrid.get(hk);
    if (!bucket) return;

    for (let i = 0; i < bucket.length; i++) {
      const obs = bucket[i];
      if (obs.kind === 'log') {
        const halfL = obs.halfL ?? 0;
        const ux = obs.ux ?? 1;
        const uy = obs.uy ?? 0;
        const rx = entity.x - obs.x;
        const ry = entity.y - obs.y;
        const proj = clamp(rx * ux + ry * uy, -halfL, halfL);
        const lx = obs.x + ux * proj;
        const ly = obs.y + uy * proj;
        const dx = entity.x - lx;
        const dy = entity.y - ly;
        const minD = radius + obs.r;
        if (Math.abs(dx) > minD || Math.abs(dy) > minD) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 < minD * minD && d2 > 0.001) {
          const d = Math.sqrt(d2);
          const push = minD - d;
          entity.x += (dx / d) * push;
          entity.y += (dy / d) * push;
        }
      } else {
        const dx = entity.x - obs.x;
        const dy = entity.y - obs.y;
        const minD = radius + obs.r;
        if (Math.abs(dx) > minD || Math.abs(dy) > minD) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 < minD * minD && d2 > 0.001) {
          const d = Math.sqrt(d2);
          const push = minD - d;
          entity.x += (dx / d) * push;
          entity.y += (dy / d) * push;
        }
      }
    }
  }

  private fireUltimatePulse(): void {
    const p = this.player;
    const dmgMult = this.getDamageMultiplier();
    const areaMult = this.getAreaMultiplier();

    if (p.cls === 'archer') {
      const dmg = (105 + p.level * 12) * dmgMult;
      soundEngine.playArrowShot(true);
      this.addShockwave(p.x, p.y, 120, '#38bdf8', 0.3, 3.5);
      for (let i = 0; i < 10; i++) {
        const ang = p.aimAngle + (i / 10) * Math.PI * 2 + this.simTime * 1.4;
        this.firePlayerProjectile({
          kind: 'ethereal_arrow',
          x: p.x + Math.cos(ang) * 22,
          y: p.y + Math.sin(ang) * 22,
          vx: Math.cos(ang) * 920,
          vy: Math.sin(ang) * 920,
          angle: ang,
          radius: 12.5 * areaMult,
          damage: dmg,
          pierce: 99,
          color: '#38bdf8',
          evolved: true,
          freezeChance: 0.42,
          slowDuration: 3.0,
        });
      }
    } else if (p.cls === 'assassin') {
      this.performAssassinShadowBlinkBlast(dmgMult, areaMult, false);
    } else if (p.cls === 'priest') {
      // Periodic gentle healing pulse during Graça Celeste
      p.staffCastAnim = 0.75;
      const healPulse = Math.round(p.maxHp * 0.08);
      p.hp = Math.min(p.maxHp, p.hp + healPulse);
      this.addShockwave(p.x, p.y, 190, '#fde047', 0.38, 3.2);
      this.mp.broadcastSupport({
        id: nextId('sup'),
        senderId: p.id,
        targetId: '*',
        healAmount: healPulse,
      });
    } else {
      const dmg = (90 + p.level * 11) * dmgMult;
      soundEngine.playGunShot(true);
      this.addShockwave(p.x, p.y, 128, '#f97316', 0.3, 3.8);
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + this.simTime * 2.2;
        this.firePlayerProjectile({
          kind: 'incandescent_bullet',
          x: p.x + Math.cos(ang) * 22,
          y: p.y + Math.sin(ang) * 22,
          vx: Math.cos(ang) * 820,
          vy: Math.sin(ang) * 820,
          angle: ang,
          radius: 9.5 * areaMult,
          damage: dmg,
          pierce: 2,
          color: '#ef4444',
          evolved: true,
          explosiveRadius: 72 * areaMult,
        });
      }
    }
  }

  private updateShrines(dt: number): void {
    const p = this.player;

    for (const shrine of this.world.shrines) {
      if (shrine.cooldown > 0) {
        shrine.cooldown = Math.max(0, shrine.cooldown - dt);
        if (shrine.cooldown === 0) {
          shrine.energy = shrine.maxEnergy;
        }
        continue;
      }

      if (!p.alive || p.hp >= p.maxHp) continue;
      const dist = Math.hypot(p.x - shrine.x, p.y - shrine.y);
      if (dist <= shrine.radius && shrine.energy > 0) {
        // Cura instantânea ao encontrar um dos raros altares ocultos
        const healAmount = Math.min(
          p.maxHp - p.hp,
          Math.max(45, Math.round(p.maxHp * 0.55))
        );
        if (healAmount > 0) {
          p.hp = Math.min(p.maxHp, p.hp + healAmount);
          shrine.energy = 0;
          shrine.cooldown = shrine.maxCooldown;
          soundEngine.playInstantHeal();
          this.addShockwave(shrine.x, shrine.y, 110, '#34d399', 0.42, 4.5);
          this.spawnBurst(p.x, p.y, '#34d399', 22);
          this.addFloatingText(
            p.x,
            p.y - 30,
            `+${Math.round(healAmount)} PV (ALTAR)`,
            '#6ee7b7',
            1.2
          );
        }
      }
    }
  }

  private getAttackSpeedMultiplier(): number {
    const synBonus = this.getActiveSynergies().reduce(
      (acc, s) => acc + s.bonusAtkSpeedMult,
      0
    );
    return (
      1 +
      this.player.multishotUpgradeLv * 0.18 +
      this.player.powerBonusLv * 0.015 +
      synBonus +
      (this.player.skillQActive > 0 ? 0.35 : 0)
    );
  }

  private getDamageMultiplier(): number {
    const synBonus = this.getActiveSynergies().reduce(
      (acc, s) => acc + s.bonusDamageMult,
      0
    );
    const relicBonus = this.player.equippedRelic === 'frost_wings' ? 0.22 : this.player.equippedRelic === 'glade_wings' ? 0.12 : 0;
    const priestBuff = this.player.buffDmgTimer > 0 ? 0.30 : 0;
    const comboBonus = Math.min(0.15, Math.floor(this.player.comboCount / 10) * 0.03);
    return (
      1 +
      this.player.passives.heavy_ammo * 0.14 +
      this.player.multishotUpgradeLv * 0.08 +
      this.player.powerBonusLv * 0.03 +
      synBonus +
      relicBonus +
      priestBuff +
      comboBonus
    );
  }

  private getAreaMultiplier(): number {
    return 1 + this.player.passives.arcane_crystal * 0.15;
  }

  private updateWeapons(dt: number): void {
    const p = this.player;
    if (!p.alive) return;

    const atkMult = this.getAttackSpeedMultiplier();
    const dmgMult = this.getDamageMultiplier();
    const areaMult = this.getAreaMultiplier();

    // 1. Base Class Weapon (Continuous Auto-Fire locked strictly to mouse cursor — NO 360° spinning!)
    const archerLv = p.weapons.piercing_arrow;
    const archerEvolved = p.evolved.piercing_arrow;
    const archerInterval =
      (archerEvolved ? 0.28 : Math.max(0.36, 0.64 - (archerLv - 1) * 0.055)) / atkMult;

    this.primaryFireCooldown -= dt;

    // Smoothly track bowstring draw tension from 0 (just released) -> 1 (full draw right before release)
    if (p.cls === 'archer') {
      const cyclePct = 1 - clamp(this.primaryFireCooldown / Math.max(0.08, archerInterval), 0, 1);
      p.bowDraw = cyclePct;
    }

    if (this.primaryFireCooldown <= 0) {
      if (p.cls === 'archer') {
        const lv = archerLv;
        const evolved = archerEvolved;
        const qBoost = p.skillQActive > 0;
        this.primaryFireCooldown = archerInterval;

        // Clean 1-to-1 arrow progression centered strictly on cursor aimAngle
        const baseArrows = 1 + p.multishotUpgradeLv + (evolved ? 1 : 0);
        const arrowCount = Math.min(9, baseArrows + (qBoost ? 3 : 0));
        const damage = (evolved ? 38 : 16 + lv * 4.5) * dmgMult * (qBoost ? 1.48 : 1);
        const pierce = (evolved ? 99 : 2 + lv + Math.floor(p.multishotUpgradeLv / 2)) + (qBoost ? 4 : 0);
        const speed = evolved || qBoost ? 860 : 680 + lv * 22;

        p.recoilLeft = 1.0;
        p.bowReleaseVib = 1.0;
        p.bowDraw = 0;
        soundEngine.playArrowShot(evolved || qBoost);

        // Bowstring release air puff particles
        if (this.particles.length < 220) {
          for (let k = 0; k < 3; k++) {
            const pa = p.aimAngle + (Math.random() - 0.5) * 0.9;
            this.particles.push({
              x: p.x + Math.cos(p.aimAngle) * 20,
              y: p.y + Math.sin(p.aimAngle) * 20,
              vx: Math.cos(pa) * (80 + Math.random() * 70),
              vy: Math.sin(pa) * (80 + Math.random() * 70),
              size: 2.6,
              color: evolved || qBoost ? '#6ee7b7' : '#d1fae5',
              alpha: 0.72,
              life: 0.22,
              maxLife: 0.22,
              kind: 'smoke',
            });
          }
        }

        // Tight forward cone centered exactly on p.aimAngle (NEVER rotates 360°)
        const cone = arrowCount <= 1 ? 0 : Math.min(0.62, (arrowCount - 1) * 0.088);
        for (let i = 0; i < arrowCount; i++) {
          const offset = arrowCount === 1 ? 0 : (i / (arrowCount - 1) - 0.5) * cone;
          const ang = p.aimAngle + offset;
          this.firePlayerProjectile({
            kind: evolved || qBoost ? 'ethereal_arrow' : 'arrow',
            x: p.x + Math.cos(ang) * 24,
            y: p.y + Math.sin(ang) * 24,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed,
            angle: ang,
            radius: (evolved || qBoost ? 11 : 7) * areaMult,
            damage,
            pierce,
            color: p.skillRActive > 0 ? '#7dd3fc' : evolved ? '#38bdf8' : '#34d399',
            evolved: evolved || qBoost || p.skillRActive > 0,
            freezeChance: p.skillRActive > 0 ? 0.42 : undefined,
            slowDuration: p.skillRActive > 0 ? 3.0 : undefined,
          });
        }
      } else if (p.cls === 'assassin') {
        const lv = p.weapons.flaming_dagger;
        const evolved = p.evolved.flaming_dagger;
        const qBoost = p.skillQActive > 0;
        const baseInterval = evolved ? 0.19 : Math.max(0.24, 0.39 - (lv - 1) * 0.032);
        this.primaryFireCooldown = baseInterval / atkMult;

        // Forward dual-dagger whip throw locked strictly to mouse cursor aimAngle (never 360°)
        const baseDaggers = 2 + p.multishotUpgradeLv + (evolved ? 1 : 0);
        const daggerCount = Math.min(9, baseDaggers + (qBoost ? 3 : 0));
        const damage = (evolved ? 32 : 13 + lv * 3.8) * dmgMult * (qBoost ? 1.48 : 1);
        const pierce = (evolved ? 6 : 2 + Math.floor(lv / 2) + Math.floor(p.multishotUpgradeLv / 2)) + (qBoost ? 3 : 0);
        const speed = evolved || qBoost ? 910 : 790 + lv * 18;

        p.recoilLeft = 1.0;
        p.recoilRight = 1.0;

        soundEngine.playDaggerThrow(evolved || qBoost);

        // Fiery ember puff particles on dagger release
        if (this.particles.length < 220) {
          for (let k = 0; k < 3; k++) {
            const pa = p.aimAngle + (Math.random() - 0.5) * 0.7;
            this.particles.push({
              x: p.x + Math.cos(p.aimAngle) * 20,
              y: p.y + Math.sin(p.aimAngle) * 20,
              vx: Math.cos(pa) * (95 + Math.random() * 65),
              vy: Math.sin(pa) * (95 + Math.random() * 65),
              size: 2.8,
              color: evolved || qBoost ? '#fb923c' : '#f97316',
              alpha: 0.85,
              life: 0.24,
              maxLife: 0.24,
              kind: 'ember',
            });
          }
        }

        const cone = daggerCount <= 1 ? 0 : Math.min(0.58, (daggerCount - 1) * 0.085);
        for (let i = 0; i < daggerCount; i++) {
          const offset = daggerCount === 1 ? 0 : (i / (daggerCount - 1) - 0.5) * cone;
          const ang = p.aimAngle + offset;
          this.firePlayerProjectile({
            kind: evolved || qBoost ? 'flaming_dagger' : 'dagger',
            x: p.x + Math.cos(ang) * 24,
            y: p.y + Math.sin(ang) * 24,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed,
            angle: ang,
            radius: (evolved || qBoost ? 10.5 : 8.5) * areaMult,
            damage,
            pierce,
            color: evolved || qBoost ? '#fb923c' : '#f97316',
            evolved: evolved || qBoost,
            explosiveRadius: evolved ? 58 * areaMult : qBoost ? 48 * areaMult : undefined,
          });
        }
      } else if (p.cls === 'priest') {
        const lv = p.weapons.holy_orb;
        const evolved = p.evolved.holy_orb;
        const baseInterval = evolved ? 0.28 : Math.max(0.36, 0.56 - (lv - 1) * 0.042);
        this.primaryFireCooldown = baseInterval / atkMult;

        const orbCount = Math.min(7, 1 + p.multishotUpgradeLv + (evolved ? 1 : 0));
        const damage = (evolved ? 34 : 15 + lv * 4) * dmgMult;
        const healAmt = Math.round((evolved ? 22 : 10 + lv * 3) * (1 + p.passives.arcane_crystal * 0.1));
        const speed = evolved ? 720 : 620;

        p.staffCastAnim = 0.85;
        soundEngine.playHolyShot(evolved);

        const cone = orbCount <= 1 ? 0 : Math.min(0.55, (orbCount - 1) * 0.09);
        for (let i = 0; i < orbCount; i++) {
          const offset = orbCount === 1 ? 0 : (i / (orbCount - 1) - 0.5) * cone;
          const ang = p.aimAngle + offset;
          this.firePlayerProjectile({
            kind: 'holy_orb',
            x: p.x + Math.cos(ang) * 26,
            y: p.y + Math.sin(ang) * 26,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed,
            angle: ang,
            radius: (evolved ? 11.5 : 8.5) * areaMult,
            damage,
            healAmount: healAmt,
            pierce: evolved ? 4 : 2,
            color: evolved ? '#fde047' : '#fbbf24',
            evolved,
          });
        }
      } else {
        const lv = p.weapons.dual_shots;
        const evolved = p.evolved.dual_shots;
        const qBoost = p.skillQActive > 0;
        const baseInterval = evolved ? 0.16 : Math.max(0.19, 0.31 - (lv - 1) * 0.028);
        this.primaryFireCooldown = baseInterval / atkMult;

        // Clean 1-to-1 shot progression centered strictly on cursor aimAngle
        const baseShots = 1 + p.multishotUpgradeLv + (evolved ? 1 : 0);
        const shotsPerBurst = Math.min(9, baseShots + (qBoost ? 3 : 0));
        const damage = (evolved ? 26 : 10 + lv * 3.0) * dmgMult * (qBoost ? 1.48 : 1);
        const speed = evolved || qBoost ? 840 : 740;

        p.fireSide = p.fireSide === 0 ? 1 : 0;
        if (p.fireSide === 0) p.recoilLeft = 1.0;
        else p.recoilRight = 1.0;

        soundEngine.playGunShot(evolved || qBoost);

        // Muzzle smoke + brass shell casing ejection particles
        if (this.particles.length < 220) {
          const muzzleX = p.x + Math.cos(p.aimAngle) * 26;
          const muzzleY = p.y + Math.sin(p.aimAngle) * 26;
          this.particles.push({
            x: muzzleX,
            y: muzzleY,
            vx: Math.cos(p.aimAngle) * 65 + (Math.random() - 0.5) * 35,
            vy: Math.sin(p.aimAngle) * 65 + (Math.random() - 0.5) * 35,
            size: 3.6,
            color: evolved || qBoost ? '#fdba74' : '#cbd5e1',
            alpha: 0.65,
            life: 0.28,
            maxLife: 0.28,
            kind: 'smoke',
          });
          // Brass casing ejected perpendicular to the firing revolver side
          const sideSign = p.fireSide === 0 ? -1 : 1;
          const ejectAng = p.aimAngle + sideSign * (Math.PI * 0.55) + (Math.random() - 0.5) * 0.35;
          this.particles.push({
            x: p.x + Math.cos(p.aimAngle) * 14,
            y: p.y + Math.sin(p.aimAngle) * 14,
            vx: Math.cos(ejectAng) * (95 + Math.random() * 45),
            vy: Math.sin(ejectAng) * (95 + Math.random() * 45),
            size: 2.1,
            color: '#facc15',
            alpha: 0.95,
            life: 0.32,
            maxLife: 0.32,
          });
        }

        // Tight forward cone centered exactly on p.aimAngle (NEVER rotates 360°)
        const cone = shotsPerBurst <= 1 ? 0 : Math.min(0.56, (shotsPerBurst - 1) * 0.08);
        for (let i = 0; i < shotsPerBurst; i++) {
          const offset = shotsPerBurst === 1 ? 0 : (i / (shotsPerBurst - 1) - 0.5) * cone;
          const ang = p.aimAngle + offset;
          this.firePlayerProjectile({
            kind: evolved || qBoost ? 'incandescent_bullet' : 'bullet',
            x: p.x + Math.cos(ang) * 24,
            y: p.y + Math.sin(ang) * 24,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed,
            angle: ang,
            radius: (evolved || qBoost ? 8.5 : 5.2) * areaMult,
            damage,
            pierce: evolved || qBoost ? 2 : 1,
            color: evolved || qBoost ? '#f97316' : '#fef08a',
            evolved: evolved || qBoost,
            explosiveRadius: evolved ? 68 * areaMult : qBoost ? 58 * areaMult : undefined,
          });
        }
      }
    }

    // 2. Orbital Orbs / Coroa Solar Perpétua
    const orbLv = p.weapons.orbital_orbs;
    if (orbLv > 0) {
      const evolved = p.evolved.orbital_orbs;
      const rotSpeed = (evolved ? 4.4 : 2.5 + orbLv * 0.28) * atkMult;
      this.orbitalAngle += rotSpeed * dt;

      for (const [k, cd] of this.orbitalHitCooldowns.entries()) {
        if (cd - dt <= 0) this.orbitalHitCooldowns.delete(k);
        else this.orbitalHitCooldowns.set(k, cd - dt);
      }

      const orbCount = evolved ? 6 : Math.min(5, orbLv + 1);
      const orbitR = (evolved ? 102 : 74 + orbLv * 5) * areaMult;
      const orbHitR = (evolved ? 22 : 15) * areaMult;
      const orbDmg = (evolved ? 38 : 14 + orbLv * 5) * dmgMult;

      for (let i = 0; i < orbCount; i++) {
        const a = this.orbitalAngle + (i / orbCount) * Math.PI * 2;
        const ox = p.x + Math.cos(a) * orbitR;
        const oy = p.y + Math.sin(a) * orbitR;

        for (const e of this.enemies) {
          if (this.orbitalHitCooldowns.has(e.id)) continue;
          const d = Math.hypot(e.x - ox, e.y - oy);
          if (d < e.radius + orbHitR) {
            this.orbitalHitCooldowns.set(e.id, evolved ? 0.22 : 0.36);
            const pushAng = Math.atan2(e.y - p.y, e.x - p.x);
            this.applyLocalHitToEnemy(
              e,
              orbDmg,
              Math.cos(pushAng) * 140,
              Math.sin(pushAng) * 140
            );
          }
        }

        if (this.boss.active && !this.orbitalHitCooldowns.has('BOSS')) {
          const d = Math.hypot(this.boss.x - ox, this.boss.y - oy);
          if (d < this.boss.radius + orbHitR) {
            this.orbitalHitCooldowns.set('BOSS', 0.3);
            this.applyLocalHitToBoss(orbDmg);
          }
        }
      }
    }

    // 3. Chain Lightning / Tormenta Voltaica
    const lightLv = p.weapons.chain_lightning;
    if (lightLv > 0) {
      this.lightningCooldown -= dt;
      if (this.lightningCooldown <= 0) {
        const evolved = p.evolved.chain_lightning;
        this.lightningCooldown = (evolved ? 0.95 : Math.max(1.3, 2.5 - lightLv * 0.2)) / atkMult;
        this.triggerChainLightning(lightLv, evolved, dmgMult, areaMult);
      }
    }

    // 4. Thorn Field / Jardim Abissal de Lâminas
    const thornLv = p.weapons.thorn_field;
    if (thornLv > 0) {
      this.thornCooldown -= dt;
      if (this.thornCooldown <= 0) {
        const evolved = p.evolved.thorn_field;
        this.thornCooldown = (evolved ? 2.6 : Math.max(3.1, 4.8 - thornLv * 0.3)) / atkMult;
        this.spawnThornField(thornLv, evolved, dmgMult, areaMult);
      }
    }
  }

  private firePlayerProjectile(spec: {
    kind: Projectile['kind'];
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    radius: number;
    damage: number;
    healAmount?: number;
    pierce: number;
    color: string;
    evolved?: boolean;
    explosiveRadius?: number;
    ricochetBounces?: number;
    freezeChance?: number;
    slowDuration?: number;
  }): void {
    const id = nextId('pr');
    const ricochetBounces =
      spec.ricochetBounces !== undefined
        ? spec.ricochetBounces
        : this.player.skillEActive > 0
          ? 4
          : 0;
    const finalColor =
      ricochetBounces > 0 && !spec.evolved ? '#fde047' : spec.color;

    this.projectiles.push({
      id,
      ownerId: this.player.id,
      fromEnemy: false,
      ...spec,
      color: finalColor,
      ricochetBounces,
      hitIds: [],
      healedIds: [],
      life: 1.55,
      maxLife: 1.55,
    });

    this.mp.broadcastShot({
      id,
      ownerId: this.player.id,
      kind: spec.kind,
      x: Math.round(spec.x),
      y: Math.round(spec.y),
      vx: Math.round(spec.vx),
      vy: Math.round(spec.vy),
      angle: Number(spec.angle.toFixed(2)),
      radius: Number(spec.radius.toFixed(1)),
      damage: Math.round(spec.damage),
      pierce: spec.pierce,
      color: finalColor,
      evolved: spec.evolved,
      explosiveRadius: spec.explosiveRadius,
      ts: Date.now(),
    });
  }

  private triggerChainLightning(
    lv: number,
    evolved: boolean,
    dmgMult: number,
    areaMult: number
  ): void {
    const maxRange = (evolved ? 420 : 310) * areaMult;
    const bounceRange = (evolved ? 260 : 190) * areaMult;
    const bounces = evolved ? 12 : 2 + lv;
    const damage = (evolved ? 52 : 22 + lv * 8) * dmgMult;

    const hitSet = new Set<string>();
    const points: Array<{ x: number; y: number }> = [{ x: this.player.x, y: this.player.y - 8 }];
    let curX = this.player.x;
    let curY = this.player.y;

    for (let step = 0; step < bounces; step++) {
      let bestEnemy: Enemy | null = null;
      let bestDist = step === 0 ? maxRange : bounceRange;
      let hitBossNow = false;

      for (const e of this.enemies) {
        if (hitSet.has(e.id)) continue;
        const d = Math.hypot(e.x - curX, e.y - curY);
        if (d < bestDist) {
          bestDist = d;
          bestEnemy = e;
        }
      }

      if (this.boss.active && !hitSet.has('BOSS')) {
        const bd = Math.hypot(this.boss.x - curX, this.boss.y - curY);
        if (bd < bestDist) {
          bestDist = bd;
          bestEnemy = null;
          hitBossNow = true;
        }
      }

      if (hitBossNow) {
        hitSet.add('BOSS');
        points.push({ x: this.boss.x, y: this.boss.y });
        this.applyLocalHitToBoss(damage);
        curX = this.boss.x;
        curY = this.boss.y;
      } else if (bestEnemy) {
        hitSet.add(bestEnemy.id);
        // Add slight jagged midpoint for electric feel
        points.push({
          x: (curX + bestEnemy.x) / 2 + (Math.random() - 0.5) * 26,
          y: (curY + bestEnemy.y) / 2 + (Math.random() - 0.5) * 26,
        });
        points.push({ x: bestEnemy.x, y: bestEnemy.y });
        this.applyLocalHitToEnemy(bestEnemy, damage, 0, 0);
        this.spawnBurst(bestEnemy.x, bestEnemy.y, evolved ? '#c4b5fd' : '#93c5fd', 5);
        curX = bestEnemy.x;
        curY = bestEnemy.y;
      } else {
        break;
      }
    }

    if (points.length > 1) {
      soundEngine.playLightning(evolved);
      this.lightningArcs.push({
        points,
        life: 0.24,
        maxLife: 0.24,
        evolved,
      });
    }
  }

  private spawnThornField(
    lv: number,
    evolved: boolean,
    dmgMult: number,
    areaMult: number
  ): void {
    const count = evolved ? 2 : lv >= 4 ? 2 : 1;
    const radius = (evolved ? 115 : 68 + lv * 8) * areaMult;
    const dps = (evolved ? 64 : 18 + lv * 7) * dmgMult;
    const dur = evolved ? 5.2 : 3.8 + lv * 0.25;

    for (let i = 0; i < count; i++) {
      let tx = this.player.x + (Math.random() - 0.5) * 240;
      let ty = this.player.y + (Math.random() - 0.5) * 240;

      // Target nearest enemy if available
      if (this.enemies.length > 0) {
        const candidate = this.enemies[Math.floor(Math.random() * Math.min(this.enemies.length, 8))];
        tx = candidate.x + (Math.random() - 0.5) * 35;
        ty = candidate.y + (Math.random() - 0.5) * 35;
      } else if (this.boss.active) {
        tx = this.boss.x;
        ty = this.boss.y;
      }

      this.thornZones.push({
        id: nextId('th'),
        ownerId: this.player.id,
        x: clamp(tx, WORLD_MARGIN + 40, WORLD_WIDTH - WORLD_MARGIN - 40),
        y: clamp(ty, WORLD_MARGIN + 40, WORLD_HEIGHT - WORLD_MARGIN - 40),
        radius,
        damagePerSec: dps,
        life: dur,
        maxLife: dur,
        evolved,
        tickAccum: 0,
      });
    }
  }

  private updateThornZones(dt: number): void {
    for (let i = this.thornZones.length - 1; i >= 0; i--) {
      const z = this.thornZones[i];
      z.life -= dt;
      if (z.life <= 0) {
        this.thornZones.splice(i, 1);
        continue;
      }

      z.tickAccum += dt;
      if (z.tickAccum >= 0.35) {
        const tickDmg = z.damagePerSec * z.tickAccum;
        z.tickAccum = 0;

        for (const e of this.enemies) {
          if (Math.hypot(e.x - z.x, e.y - z.y) <= z.radius + e.radius) {
            e.slowTimer = z.evolved ? 0.9 : 0.55;
            this.applyLocalHitToEnemy(e, tickDmg, 0, 0);
          }
        }

        if (this.boss.active && Math.hypot(this.boss.x - z.x, this.boss.y - z.y) <= z.radius + this.boss.radius) {
          this.applyLocalHitToBoss(tickDmg);
        }
      }
    }
  }

  private updateLightningArcs(dt: number): void {
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i].life -= dt;
      if (this.lightningArcs[i].life <= 0) this.lightningArcs.splice(i, 1);
    }
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;

      if (
        pr.life <= 0 ||
        pr.x < WORLD_MARGIN ||
        pr.x > WORLD_WIDTH - WORLD_MARGIN ||
        pr.y < WORLD_MARGIN ||
        pr.y > WORLD_HEIGHT - WORLD_MARGIN
      ) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.fromEnemy) {
        // Gentle, dodgeable guided curve on enemy ranged orbs so trajectories feel alive & readable
        const distToP = Math.hypot(p.x - pr.x, p.y - pr.y);
        if (p.alive && pr.kind === 'cultist_orb' && distToP > 95 && pr.life > 0.6) {
          const desired = Math.atan2(p.y - pr.y, p.x - pr.x);
          const cur = Math.atan2(pr.vy, pr.vx);
          let diff = desired - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const speed = Math.hypot(pr.vx, pr.vy);
          const nextAng = cur + Math.max(-0.42 * dt, Math.min(0.42 * dt, diff));
          pr.vx = Math.cos(nextAng) * speed;
          pr.vy = Math.sin(nextAng) * speed;
          pr.angle = nextAng;
        }
        // Subtle luminous trajectory sparks behind enemy & boss projectiles
        if (this.particles.length < 190 && Math.random() < (pr.kind === 'boss_orb' || pr.kind === 'boss_spiral' ? 0.42 : 0.22)) {
          this.particles.push({
            x: pr.x + (Math.random() - 0.5) * 4,
            y: pr.y + (Math.random() - 0.5) * 4,
            vx: -pr.vx * 0.08,
            vy: -pr.vy * 0.08,
            size: pr.kind === 'boss_orb' || pr.kind === 'boss_spiral' ? 3.8 : 2.8,
            color: pr.color,
            alpha: 0.65,
            life: 0.26,
            maxLife: 0.26,
            kind: 'spark',
          });
        }
        // Check hit on local player
        if (p.alive && distToP < pr.radius + 14) {
          this.damageLocalPlayer(pr.damage);
          if (pr.kind === 'spider_web') {
            this.addFloatingText(p.x, p.y - 30, 'TEIA! LENTO', '#d8b4fe', 0.95);
          }
          this.spawnBurst(pr.x, pr.y, pr.color, 6);
          this.projectiles.splice(i, 1);
        }
        continue;
      }

      // Only the projectile's owner resolves hits (prevents duplicate hits across co-op clients)
      const isLocalOwner = pr.ownerId === p.id;
      let consumed = false;

      // Priest holy_orb heals online friends on contact!
      if (isLocalOwner && pr.kind === 'holy_orb' && pr.healAmount) {
        if (!pr.healedIds) pr.healedIds = [];
        for (const ally of this.remotes.values()) {
          if (!ally.alive || pr.healedIds.includes(ally.id)) continue;
          if (Math.hypot(pr.x - ally.x, pr.y - ally.y) < pr.radius + 22) {
            pr.healedIds.push(ally.id);
            this.mp.broadcastSupport({
              id: nextId('sup'),
              senderId: p.id,
              targetId: ally.id,
              healAmount: pr.healAmount,
            });
            soundEngine.playHealTick();
            this.spawnBurst(ally.x, ally.y, '#6ee7b7', 8);
            this.addFloatingText(ally.x, ally.y - 30, `+${pr.healAmount}`, '#6ee7b7', 0.95);
          }
        }
      }

      for (const e of this.enemies) {
        if (pr.hitIds.includes(e.id)) continue;
        if (Math.hypot(pr.x - e.x, pr.y - e.y) < pr.radius + e.radius) {
          pr.hitIds.push(e.id);
          if (isLocalOwner) {
            const kb =
              pr.kind === 'arrow' || pr.kind === 'ethereal_arrow'
                ? 85
                : pr.kind === 'dagger' || pr.kind === 'flaming_dagger'
                  ? 72
                  : 55;
            if (pr.slowDuration) {
              e.slowTimer = Math.max(e.slowTimer, pr.slowDuration);
            }
            if (pr.freezeChance && Math.random() < pr.freezeChance) {
              e.freezeTimer = Math.max(e.freezeTimer, 1.35);
              soundEngine.playFreeze();
              this.spawnBurst(e.x, e.y, '#bae6fd', 8);
              this.addFloatingText(e.x, e.y - e.radius - 12, 'CONGELADO!', '#7dd3fc', 0.85);
            }
            this.applyLocalHitToEnemy(
              e,
              pr.damage,
              Math.cos(pr.angle) * kb,
              Math.sin(pr.angle) * kb
            );
            if (pr.explosiveRadius) {
              this.triggerMiniExplosion(pr.x, pr.y, pr.explosiveRadius, pr.damage * 0.6);
            }
          } else {
            this.spawnBurst(pr.x, pr.y, pr.color, 4);
          }

          // Habilidade [E] Ricochete: redireciona flechas e tiros para monstros próximos!
          if ((pr.ricochetBounces || 0) > 0 && this.tryRicochetProjectile(pr, e.x, e.y)) {
            break;
          }

          pr.pierce -= 1;
          if (pr.pierce <= 0) {
            consumed = true;
            break;
          }
        }
      }

      if (!consumed && this.mapObjective && this.mapObjective.kind === 'destroy_crystal') {
        const obj = this.mapObjective;
        if (Math.hypot(pr.x - obj.x, pr.y - obj.y) < pr.radius + 36) {
          if (isLocalOwner && this.mp.isHost) {
            obj.hp = Math.max(0, obj.hp - pr.damage);
            obj.progress = 1 - obj.hp / Math.max(1, obj.maxHp);
            this.spawnBurst(pr.x, pr.y, '#38bdf8', 5);
            this.addFloatingText(obj.x, obj.y - 36, `${Math.round(pr.damage)}`, '#7dd3fc', 0.95);
            if (obj.hp <= 0) {
              this.completeMapObjective(obj);
            }
          }
          consumed = true;
        }
      }

      if (!consumed && this.boss.active && !pr.hitIds.includes('BOSS')) {
        if (Math.hypot(pr.x - this.boss.x, pr.y - this.boss.y) < pr.radius + this.boss.radius) {
          pr.hitIds.push('BOSS');
          if (isLocalOwner) {
            this.applyLocalHitToBoss(pr.damage);
            if (pr.explosiveRadius) {
              this.triggerMiniExplosion(pr.x, pr.y, pr.explosiveRadius, pr.damage * 0.5);
            }
          }
          if ((pr.ricochetBounces || 0) > 0 && this.tryRicochetProjectile(pr, this.boss.x, this.boss.y)) {
            // Redirected to a nearby minion
          } else {
            pr.pierce -= 1;
            if (pr.pierce <= 0) consumed = true;
          }
        }
      }

      if (consumed) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private tryRicochetProjectile(pr: Projectile, impactX: number, impactY: number): boolean {
    const maxBounceDist = RICOCHET_MAX_RANGE;
    let bestTarget: { x: number; y: number } | null = null;
    let bestDist = maxBounceDist;

    for (const other of this.enemies) {
      if (pr.hitIds.includes(other.id)) continue;
      const d = Math.hypot(other.x - impactX, other.y - impactY);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = other;
      }
    }

    if (this.boss.active && !pr.hitIds.includes('BOSS')) {
      const bd = Math.hypot(this.boss.x - impactX, this.boss.y - impactY);
      if (bd < bestDist) {
        bestTarget = this.boss;
      }
    }

    if (!bestTarget) return false;

    pr.ricochetBounces = (pr.ricochetBounces || 1) - 1;
    const ang = Math.atan2(bestTarget.y - impactY, bestTarget.x - impactX);
    const spd = Math.max(790, Math.hypot(pr.vx, pr.vy));
    pr.x = impactX;
    pr.y = impactY;
    pr.vx = Math.cos(ang) * spd;
    pr.vy = Math.sin(ang) * spd;
    pr.angle = ang;
    pr.life = Math.max(pr.life, 0.58);
    pr.pierce = Math.max(pr.pierce, 1);

    soundEngine.playRicochet();
    this.spawnBurst(impactX, impactY, '#fde047', 6);
    if (this.lightningArcs.length < 18) {
      this.lightningArcs.push({
        points: [
          { x: impactX, y: impactY },
          {
            x: (impactX + bestTarget.x) * 0.5,
            y: (impactY + bestTarget.y) * 0.5,
          },
          { x: bestTarget.x, y: bestTarget.y },
        ],
        life: 0.14,
        maxLife: 0.14,
        evolved: false,
      });
    }
    return true;
  }

  private triggerMiniExplosion(x: number, y: number, radius: number, damage: number): void {
    this.spawnBurst(x, y, '#fb923c', 12);
    this.addDecal(x, y, Math.min(48, radius * 0.65), 'scorch');
    for (const e of this.enemies) {
      if (Math.hypot(e.x - x, e.y - y) <= radius + e.radius) {
        this.applyLocalHitToEnemy(e, damage, 0, 0);
      }
    }
    if (this.boss.active && Math.hypot(this.boss.x - x, this.boss.y - y) <= radius + this.boss.radius) {
      this.applyLocalHitToBoss(damage);
    }
  }

  private applyLocalHitToEnemy(e: Enemy, damage: number, kx: number, ky: number): void {
    soundEngine.playHit(e.type === 'golem' || e.type === 'pillar');
    if (this.mp.isHost) {
      this.damageEnemy(e, damage, kx, ky, true);
    } else {
      // Optimistic feedback + report to authoritative Host
      e.hitFlash = 0.1;
      this.addFloatingText(e.x, e.y - e.radius, `${Math.round(damage)}`, '#f8fafc', 0.95);
      this.mp.reportHit({
        id: nextId('hit'),
        senderId: this.player.id,
        targetId: e.id,
        isBoss: false,
        damage,
        kx,
        ky,
      });
    }
  }

  private applyLocalHitToBoss(damage: number): void {
    soundEngine.playHit(true);
    if (this.mp.isHost) {
      this.damageBoss(damage, true);
    } else {
      this.boss.hitFlash = 0.1;
      const shown = this.boss.shieldedByPillars ? Math.round(damage * 0.25) : Math.round(damage);
      this.addFloatingText(
        this.boss.x + (Math.random() - 0.5) * 40,
        this.boss.y - this.boss.radius,
        `${shown}`,
        this.boss.shieldedByPillars ? '#c084fc' : '#fca5a5',
        1.1
      );
      this.mp.reportHit({
        id: nextId('hit'),
        senderId: this.player.id,
        targetId: 'BOSS',
        isBoss: true,
        damage,
        kx: 0,
        ky: 0,
      });
    }
  }

  private damageEnemy(
    e: Enemy,
    damage: number,
    kx: number,
    ky: number,
    showNumbers: boolean
  ): void {
    e.hp -= damage;
    e.hitFlash = 0.11;
    const resist = 1 - e.knockbackResist;
    e.x = clamp(e.x + kx * 0.09 * resist, WORLD_MARGIN + 20, WORLD_WIDTH - WORLD_MARGIN - 20);
    e.y = clamp(e.y + ky * 0.09 * resist, WORLD_MARGIN + 20, WORLD_HEIGHT - WORLD_MARGIN - 20);

    if (showNumbers) {
      this.addFloatingText(
        e.x + (Math.random() - 0.5) * 14,
        e.y - e.radius - 4,
        `${Math.round(damage)}`,
        damage > 40 ? '#fde047' : '#f1f5f9',
        damage > 40 ? 1.1 : 0.92
      );
    }

    // PoE 2 crisp local visual hitstop on heavy crits / finishers (solo or local feel only)
    if (damage >= 85 && this.mp.mode !== 'online') {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.038);
    }

    if (e.hp <= 0) {
      if (e.isMiniBoss && this.mp.mode !== 'online') {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
      }
      const idx = this.enemies.indexOf(e);
      if (idx !== -1) this.enemies.splice(idx, 1);
      this.player.kills += 1;
      this.waveKills += 1;
      this.player.comboCount += 1;
      this.player.comboTimer = 3.5;
      const goldMult = e.isGolden ? 2.8 : 1;
      this.spawnXpGem(e.x, e.y, Math.round(e.xpValue * goldMult));
      // Rarer heal orb drop chance (0.8%)
      if (Math.random() < HEAL_DROP_CHANCE) {
        this.spawnHealDrop(e.x, e.y);
      }
      if (e.isGolden) {
        this.spawnBurst(e.x, e.y, '#facc15', 16);
        if (Math.random() < MAGNET_DROP_GOLDEN_CHANCE) {
          this.spawnMagnetDrop(e.x, e.y);
        } else if (Math.random() < POWER_DROP_GOLDEN_CHANCE) {
          this.spawnPowerDrop(e.x, e.y);
        }
      } else if (!e.isMiniBoss && e.type !== 'pillar') {
        const dropRoll = Math.random();
        if (dropRoll < MAGNET_DROP_CHANCE) {
          this.spawnMagnetDrop(e.x, e.y);
        } else if (dropRoll < MAGNET_DROP_CHANCE + POWER_DROP_CHANCE) {
          this.spawnPowerDrop(e.x, e.y);
        }
      }

      if (e.isMiniBoss) {
        soundEngine.playExplosion();
        this.shakeIntensity = Math.max(this.shakeIntensity, 9);
        this.addShockwave(e.x, e.y, 130, '#fbbf24', 0.48, 5);
        this.spawnBurst(e.x, e.y, '#fbbf24', 24);
        this.spawnBurst(e.x, e.y, '#f97316', 14);
        this.addFloatingText(
          e.x,
          e.y - e.radius - 14,
          'MINI-CHEFE DERROTADO!',
          '#fbbf24',
          1.35
        );
        // Drop Reward Chest from every mini-boss
        const rarity: RewardChest['rarity'] = Math.random() < 0.2 ? 'mythic' : 'rare';
        this.rewardChests.push({
          id: nextId('chest'),
          x: e.x,
          y: e.y,
          rarity,
          bobPhase: Math.random() * Math.PI * 2,
          life: 90,
        });
        if (Math.random() < ACCESS_CARD_MINIBOSS_CHANCE) {
          this.accessCards.push({
            id: nextId('card'),
            x: e.x + 28,
            y: e.y,
            bobPhase: Math.random() * Math.PI * 2,
            life: 60,
          });
        }
        if (Math.random() < POWER_DROP_MINIBOSS_CHANCE) {
          this.spawnPowerDrop(e.x - 28, e.y + 12);
        }
      } else if (e.type === 'bomber' && !e.fusing) {
        this.spawnBurst(e.x, e.y, '#fb923c', 14);
      } else if (e.type === 'pillar') {
        soundEngine.playExplosion();
        this.shakeIntensity = Math.max(this.shakeIntensity, 8);
        this.spawnBurst(e.x, e.y, '#c084fc', 22);
        this.addFloatingText(e.x, e.y - 20, 'PILAR DESTRUÍDO', '#e879f9', 1.15);
      } else {
        this.spawnBurst(e.x, e.y, e.type === 'golem' || e.type === 'knight' || e.type === 'brute' ? '#94a3b8' : '#a7f3d0', 9);
        this.addDecal(e.x, e.y, e.radius * 1.15, 'ichor');
        const pactMods = this.getActivePactMultipliers();
        if (Math.random() < ACCESS_CARD_CHANCE + pactMods.chestBonus * 0.01) {
          this.accessCards.push({
            id: nextId('card'),
            x: e.x,
            y: e.y,
            bobPhase: Math.random() * Math.PI * 2,
            life: 45,
          });
        }
      }
    }
  }

  private damageBoss(rawDamage: number, showNumbers: boolean): void {
    if (!this.boss.active) return;
    const actual = this.boss.shieldedByPillars ? rawDamage * 0.25 : rawDamage;
    this.boss.hp -= actual;
    this.boss.hitFlash = 0.09;

    if (showNumbers) {
      this.addFloatingText(
        this.boss.x + (Math.random() - 0.5) * 56,
        this.boss.y - this.boss.radius,
        this.boss.shieldedByPillars ? `${Math.round(actual)} (ESCUDO)` : `${Math.round(actual)}`,
        this.boss.shieldedByPillars ? '#d8b4fe' : '#fde047',
        1.15
      );
    }

    if (this.boss.hp <= 0) {
      this.boss.hp = 0;
      this.boss.active = false;
      this.boss.defeated = true;
      this.spawnBurst(this.boss.x, this.boss.y, '#ef4444', 50);
      this.spawnBurst(this.boss.x, this.boss.y, '#f5d073', 40);
      this.shakeIntensity = 20;
      this.syncWorldSnapshotToNetwork();
      this.triggerVictory();
    }
  }

  private damageLocalPlayer(amount: number): void {
    const p = this.player;
    if (!p.alive || p.invulnTimer > 0 || p.shieldTimer > 0) return;

    p.shieldRegenDelay = 4.5;
    let remaining = amount;

    if (p.energyShield > 0) {
      const absorbed = Math.min(p.energyShield, remaining);
      p.energyShield -= absorbed;
      remaining -= absorbed;
      this.spawnBurst(p.x, p.y, '#38bdf8', 10);
      this.addFloatingText(
        p.x,
        p.y - 34,
        `-${Math.round(absorbed)} ESCUDO`,
        '#7dd3fc',
        1.02
      );
    }

    if (remaining > 0) {
      p.hp = Math.max(0, p.hp - remaining);
      this.addFloatingText(p.x, p.y - 26, `-${Math.round(remaining)}`, '#f87171', 1.1);
    }

    p.invulnTimer = 0.55;
    p.hitFlash = 0.22;
    this.shakeIntensity = Math.max(this.shakeIntensity, remaining > 0 ? 9 : 5);
    soundEngine.playPlayerHurt();

    if (p.hp <= 0) {
      const hasStandingAlly = Array.from(this.remotes.values()).some((r) => r.alive && !r.downed);
      if (hasStandingAlly) {
        p.alive = false;
        p.downed = true;
        p.reviveProgress = 0;
        p.autoRespawnTimer = 18;
        this.spawnBurst(p.x, p.y, '#38bdf8', 22);
        this.addFloatingText(p.x, p.y - 36, 'CAÍDO! FIQUE NO CÍRCULO DE REVIVER', '#38bdf8', 1.25);
        this.showWaveBanner('Você caiu! Aguarde um aliado no círculo azul para reviver.');
      } else {
        p.alive = false;
        p.downed = false;
        this.spawnBurst(p.x, p.y, '#ef4444', 28);
        this.triggerDefeat();
      }
    }
  }

  private getAllActivePlayers(): Array<{ x: number; y: number; alive: boolean }> {
    const list: Array<{ x: number; y: number; alive: boolean }> = [];
    if (this.player.alive && !this.player.downed) list.push(this.player);
    for (const r of this.remotes.values()) {
      if (r.alive && !r.downed) list.push(r);
    }
    return list;
  }

  private updateWavesAndSpawning(dt: number): void {
    const waves = getWavesForMap(this.mapId);
    const themes = getWaveThemesForMap(this.mapId);
    const wDef = waves[Math.min(this.wave - 1, waves.length - 1)];
    const pactMods = this.getActivePactMultipliers();
    this.waveTimer += dt;

    // Advance wave
    if (this.wave < MAX_WAVES && this.waveTimer >= wDef.duration) {
      const completedWave = this.wave;
      const completedTheme = themes[(completedWave - 1) % themes.length];
      this.waveClearNotice = {
        wave: completedWave,
        kills: this.waveKills,
        color: completedTheme.accentHex,
        remaining: 3.4,
        total: 3.4,
      };
      this.waveKills = 0;
      soundEngine.playObjectiveComplete();

      this.wave += 1;
      this.waveTimer = 0;
      const nextDef = waves[this.wave - 1];
      this.showWaveBanner(nextDef.announcement);

      // Keep map stocked with mini-bosses matching the new wave theme
      const miniAlive = this.enemies.filter((e) => e.isMiniBoss).length;
      if (miniAlive < MIN_MINI_BOSSES_ON_MAP) {
        const toSpawn = Math.min(2, MIN_MINI_BOSSES_ON_MAP - miniAlive);
        const types = Object.keys(MINI_BOSS_TITLES) as CombatEnemyType[];
        for (let k = 0; k < toSpawn; k++) {
          const ang = Math.random() * Math.PI * 2;
          const dist = 860 + Math.random() * 680;
          const mx = clamp(WORLD_CENTER_X + Math.cos(ang) * dist, WORLD_MARGIN + 80, WORLD_WIDTH - WORLD_MARGIN - 80);
          const my = clamp(WORLD_CENTER_Y + Math.sin(ang) * dist, WORLD_MARGIN + 80, WORLD_HEIGHT - WORLD_MARGIN - 80);
          const mType = types[(this.wave + k) % types.length];
          this.spawnEnemy(
            mType,
            mx,
            my,
            nextDef.hpScale * pactMods.hpMult,
            nextDef.speedScale * pactMods.speedMult,
            true,
            (this.wave - 1) % themes.length
          );
        }
      }

      if (this.wave === MAX_WAVES) {
        this.spawnFinalBoss();
      }
    }

    // Golden Horde periodic event (classic Vampire Survivors high-reward pack)
    if (this.goldenHordeActiveTimer > 0) {
      this.goldenHordeActiveTimer = Math.max(0, this.goldenHordeActiveTimer - dt);
    } else if (!this.boss.active) {
      this.goldenHordeTimer -= dt;
      if (this.goldenHordeTimer <= 0) {
        this.goldenHordeTimer = GOLDEN_HORDE_INTERVAL;
        this.goldenHordeActiveTimer = GOLDEN_HORDE_DURATION;
        soundEngine.playGoldenHorde();
        this.showWaveBanner('HORDA DOURADA! Abata para XP extra e Ímã Global!');
      }
    }

    // Spawn enemies around active players (+30% HP & +30% monsters per extra online player)
    const activePlayers = this.getAllActivePlayers();
    if (activePlayers.length === 0) return;

    const onlineScale = this.getOnlineScaling();
    const maxCap = Math.round(wDef.maxEnemies * onlineScale.spawnMult * pactMods.spawnMult);

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.enemies.length < maxCap) {
      this.spawnTimer = wDef.spawnInterval / (onlineScale.spawnMult * pactMods.spawnMult * (this.goldenHordeActiveTimer > 0 ? 1.3 : 1));
      const anchor = activePlayers[Math.floor(Math.random() * activePlayers.length)];
      const type = this.pickEnemyType(wDef.weights);
      const isGoldenPack = this.goldenHordeActiveTimer > 0 && Math.random() < 0.65;
      const packSize =
        type === 'stalker' || type === 'spider' ? 2 + (this.wave >= 5 ? 1 : 0) : isGoldenPack ? 2 : 1;

      for (let i = 0; i < packSize; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 540 + Math.random() * 240;
        const sx = clamp(anchor.x + Math.cos(ang) * dist, WORLD_MARGIN + 30, WORLD_WIDTH - WORLD_MARGIN - 30);
        const sy = clamp(anchor.y + Math.sin(ang) * dist, WORLD_MARGIN + 30, WORLD_HEIGHT - WORLD_MARGIN - 30);
        this.spawnEnemy(
          type,
          sx,
          sy,
          wDef.hpScale * pactMods.hpMult * onlineScale.hpMult * (isGoldenPack ? 0.85 : 1),
          wDef.speedScale * pactMods.speedMult * (isGoldenPack ? 1.18 : 1),
          false,
          undefined,
          isGoldenPack
        );
      }
    }
  }

  private spawnInitialMiniBosses(): void {
    const types: CombatEnemyType[] = [
      'golem',
      'knight',
      'brute',
      'cultist',
      'wraith',
      'spider',
      'bomber',
      'wisp',
    ];
    const waves = getWavesForMap(this.mapId);
    const themes = getWaveThemesForMap(this.mapId);
    const pactMods = this.getActivePactMultipliers();
    const wDef = waves[0];
    for (let i = 0; i < MIN_MINI_BOSSES_ON_MAP; i++) {
      const ang = (i / MIN_MINI_BOSSES_ON_MAP) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const dist = 920 + Math.random() * 680;
      const mx = clamp(WORLD_CENTER_X + Math.cos(ang) * dist, WORLD_MARGIN + 90, WORLD_WIDTH - WORLD_MARGIN - 90);
      const my = clamp(WORLD_CENTER_Y + Math.sin(ang) * dist, WORLD_MARGIN + 90, WORLD_HEIGHT - WORLD_MARGIN - 90);
      this.spawnEnemy(
        types[i % types.length],
        mx,
        my,
        wDef.hpScale * pactMods.hpMult,
        wDef.speedScale * pactMods.speedMult,
        true,
        i % themes.length
      );
    }
  }

  private pickEnemyType(
    weights: Record<CombatEnemyType, number>
  ): CombatEnemyType {
    const entries = Object.entries(weights) as Array<[CombatEnemyType, number]>;
    const total = entries.reduce((acc, [, w]) => acc + w, 0);
    let r = Math.random() * total;
    for (const [type, w] of entries) {
      r -= w;
      if (r <= 0) return type;
    }
    return 'stalker';
  }

  private spawnEnemy(
    type: EnemyType,
    x: number,
    y: number,
    hpScale: number,
    speedScale: number,
    isMiniBoss = false,
    overrideThemeIndex?: number,
    isGolden = false
  ): void {
    const themes = getWaveThemesForMap(this.mapId);
    const base = ENEMY_BASE_STATS[type];
    const mbMult = isMiniBoss && type !== 'pillar' ? 6.5 : 1;
    const hp = Math.round(base.hp * hpScale * mbMult);
    const actualMb = isMiniBoss && type !== 'pillar';
    this.enemies.push({
      id: nextId(actualMb ? 'mb' : isGolden ? 'gld' : 'en'),
      type,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: actualMb ? base.radius * 1.68 : base.radius,
      hp,
      maxHp: hp,
      speed: base.speed * speedScale * (actualMb ? 0.92 : 1),
      damage: Math.round((actualMb ? base.damage * 1.45 : base.damage) * GLOBAL_DIFFICULTY_MULT),
      xpValue: actualMb ? base.xp * 7 : base.xp,
      knockbackResist: actualMb
        ? Math.min(0.95, base.knockbackResist + 0.35)
        : base.knockbackResist,
      animPhase: Math.random() * Math.PI * 2,
      hitFlash: 0,
      attackCooldown: 1.5 + Math.random() * 1.2,
      attackPhase: 'chase',
      attackPhaseTimer: 0,
      attackDirX: 1,
      attackDirY: 0,
      attackHitDealt: false,
      fuseTimer: 0.85,
      fusing: false,
      slowTimer: 0,
      freezeTimer: 0,
      isGolden,
      specialCooldown: 2.2 + Math.random() * 2.4,
      miniBossPatternIdx: 0,
      isMiniBoss: actualMb,
      miniBossTitle: actualMb ? MINI_BOSS_TITLES[type as CombatEnemyType] : undefined,
      waveThemeIndex:
        overrideThemeIndex !== undefined
          ? overrideThemeIndex
          : (this.wave - 1) % themes.length,
      spawnTimer: actualMb ? 1.25 : type === 'pillar' ? 0.65 : 0.85,
      spawnDuration: actualMb ? 1.25 : type === 'pillar' ? 0.65 : 0.85,
    });
  }

  private spawnFinalBoss(): void {
    const mapDef = MAPS[this.mapId];
    const pactMods = this.getActivePactMultipliers();
    const onlineScale = this.getOnlineScaling();
    const maxHp = Math.round(mapDef.bossBaseHp * pactMods.hpMult * onlineScale.hpMult);
    this.boss = {
      ...this.createInitialBoss(),
      name: mapDef.bossName,
      active: true,
      scale: this.mapId === 'frozen_ruins' ? 2.2 : 2.05,
      radius: this.mapId === 'frozen_ruins' ? 112 : 104,
      hp: maxHp,
      maxHp,
      x: WORLD_CENTER_X,
      y: WORLD_CENTER_Y,
      pattern: 'bullet_hell',
      patternTimer: 5.5,
      summonWaveCycle: 0,
      subCooldown: 0.5,
    };
    soundEngine.playBossAlert();
    this.shakeIntensity = 18;
    this.addShockwave(WORLD_CENTER_X, WORLD_CENTER_Y, 360, this.mapId === 'frozen_ruins' ? '#38bdf8' : '#dc2626', 0.65, 8);
    this.spawnBurst(WORLD_CENTER_X, WORLD_CENTER_Y, this.mapId === 'frozen_ruins' ? '#38bdf8' : '#dc2626', 44);
  }

  private updateEnemiesAsHost(dt: number): void {
    const players = this.getAllActivePlayers();
    if (players.length === 0) return;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.animPhase += dt * (e.type === 'stalker' || e.type === 'spider' ? 12 : e.type === 'wraith' ? 8 : 6);
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.slowTimer = Math.max(0, e.slowTimer - dt);
      e.freezeTimer = Math.max(0, e.freezeTimer - dt);
      if ((e.spawnTimer ?? 0) > 0) {
        e.spawnTimer = Math.max(0, (e.spawnTimer ?? 0) - dt);
        continue;
      }

      if (e.type === 'pillar') continue;
      if (e.freezeTimer > 0) continue; // Completely frozen by Archer's R!

      // Nearest alive player
      let nearest = players[0];
      let nearestDist = Math.hypot(nearest.x - e.x, nearest.y - e.y);
      for (let k = 1; k < players.length; k++) {
        const d = Math.hypot(players[k].x - e.x, players[k].y - e.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = players[k];
        }
      }

      const slowFactor = e.slowTimer > 0 ? 0.48 : 1.0;
      const dx = nearest.x - e.x;
      const dy = nearest.y - e.y;
      const dist = Math.max(0.01, nearestDist);

      if ((e.activeSkillTimer ?? 0) > 0) {
        e.activeSkillTimer = Math.max(0, (e.activeSkillTimer ?? 0) - dt);
        if (e.activeSkillTimer === 0) e.activeSkillAnim = 'none';
      }

      // Latch visibility gate across ALL living players (local + online co-op!)
      if (!e.hasBeenSeenByPlayer) {
        const viewHalfW = Math.max(360, this.width * 0.52 * (this.cameraZoomDist / 24.5));
        const viewHalfH = Math.max(260, this.height * 0.55 * (this.cameraZoomDist / 24.5));
        for (const pl of players) {
          if (Math.abs(pl.x - e.x) <= viewHalfW + 55 && Math.abs(pl.y - e.y) <= viewHalfH + 55) {
            e.hasBeenSeenByPlayer = true;
            break;
          }
        }
      }

      // Unique monster special abilities — STRICTLY require being seen by at least one player first!
      e.specialCooldown -= dt;
      if (e.hasBeenSeenByPlayer && e.specialCooldown <= 0 && dist < 560) {
        if (e.isMiniBoss) {
          this.triggerMiniBossAbility(e, nearest.x, nearest.y);
        } else {
          this.triggerEnemySpecialAbility(e, nearest.x, nearest.y);
        }
      }

      if (e.type === 'cultist' || e.type === 'wisp') {
        const minR = e.type === 'wisp' ? 210 : 195;
        const maxR = e.type === 'wisp' ? 350 : 310;
        if (e.attackPhase === 'chase') {
          if (dist > maxR) {
            e.x += (dx / dist) * e.speed * slowFactor * dt;
            e.y += (dy / dist) * e.speed * slowFactor * dt;
          } else if (dist < minR) {
            e.x -= (dx / dist) * e.speed * 0.72 * slowFactor * dt;
            e.y -= (dy / dist) * e.speed * 0.72 * slowFactor * dt;
          }
          e.attackCooldown -= dt;
          if (e.attackCooldown <= 0 && dist < 580) {
            e.attackPhase = 'windup';
            e.attackPhaseTimer = 0.36;
            e.attackDirX = dx / dist;
            e.attackDirY = dy / dist;
          }
        } else if (e.attackPhase === 'windup') {
          e.attackPhaseTimer -= dt;
          if (e.attackPhaseTimer <= 0) {
            e.attackPhase = 'strike';
            e.attackPhaseTimer = 0.18;
            const ang = Math.atan2(dy, dx);
            this.projectiles.push({
              id: nextId('ep'),
              ownerId: e.id,
              fromEnemy: true,
              kind: 'cultist_orb',
              x: e.x,
              y: e.y,
              vx: Math.cos(ang) * (e.type === 'wisp' ? 275 : 245),
              vy: Math.sin(ang) * (e.type === 'wisp' ? 275 : 245),
              angle: ang,
              radius: e.isMiniBoss ? 11 : 8,
              damage: e.damage,
              pierce: 1,
              hitIds: [],
              life: 3.1,
              maxLife: 3.1,
              color: e.type === 'wisp' ? '#38bdf8' : this.mapId === 'frozen_ruins' ? '#67e8f9' : '#c084fc',
            });
          }
        } else if (e.attackPhase === 'strike') {
          e.attackPhaseTimer -= dt;
          if (e.attackPhaseTimer <= 0) {
            e.attackPhase = 'recover';
            e.attackPhaseTimer = 0.25;
          }
        } else {
          e.attackPhaseTimer -= dt;
          if (e.attackPhaseTimer <= 0) {
            e.attackPhase = 'chase';
            e.attackCooldown = (e.type === 'wisp' ? 1.9 : 2.2) + Math.random() * 0.6;
          }
        }
      } else if (e.type === 'bomber') {
        if (!e.fusing) {
          e.x += (dx / dist) * e.speed * slowFactor * dt;
          e.y += (dy / dist) * e.speed * slowFactor * dt;
          if (dist < (e.isMiniBoss ? 115 : 82)) {
            e.fusing = true;
            e.attackPhase = 'windup';
            e.fuseTimer = 0.85;
          }
        } else {
          e.x += (dx / dist) * e.speed * 0.28 * dt;
          e.y += (dy / dist) * e.speed * 0.28 * dt;
          e.fuseTimer -= dt;
          if (e.fuseTimer <= 0) {
            soundEngine.playExplosion();
            this.shakeIntensity = Math.max(this.shakeIntensity, 10);
            this.spawnBurst(e.x, e.y, '#f97316', 22);
            this.spawnBurst(e.x, e.y, '#fef08a', 10);
            this.addDecal(e.x, e.y, e.isMiniBoss ? 105 : 78, 'scorch');
            if (Math.hypot(this.player.x - e.x, this.player.y - e.y) <= (e.isMiniBoss ? 145 : 112)) {
              this.damageLocalPlayer(e.damage);
            }
            if (e.isMiniBoss) {
              e.fusing = false;
              e.attackPhase = 'recover';
              e.attackPhaseTimer = 0.5;
              e.fuseTimer = 2.6;
            } else {
              this.enemies.splice(i, 1);
              continue;
            }
          }
        }
      } else {
        // Melee State Machine: chase → windup → strike (lunge) → recover
        const strikeRange = e.radius + (e.isMiniBoss ? 58 : 38);
        e.attackCooldown = Math.max(0, e.attackCooldown - dt);

        if (e.attackPhase === 'chase') {
          if (e.type === 'wraith') {
            const sway = Math.sin(e.animPhase * 0.7) * 0.52;
            const moveAng = Math.atan2(dy, dx) + sway;
            e.x += Math.cos(moveAng) * e.speed * slowFactor * dt;
            e.y += Math.sin(moveAng) * e.speed * slowFactor * dt;
          } else {
            e.x += (dx / dist) * e.speed * slowFactor * dt;
            e.y += (dy / dist) * e.speed * slowFactor * dt;
          }
          if (dist <= strikeRange && e.attackCooldown <= 0) {
            e.attackPhase = 'windup';
            e.attackPhaseTimer = e.type === 'golem' || e.type === 'brute' ? 0.42 : 0.28;
            e.attackDirX = dx / dist;
            e.attackDirY = dy / dist;
            e.attackHitDealt = false;
          }
        } else if (e.attackPhase === 'windup') {
          // Slight pull-back telegraph before strike
          e.x -= e.attackDirX * 18 * dt;
          e.y -= e.attackDirY * 18 * dt;
          e.attackPhaseTimer -= dt;
          if (e.attackPhaseTimer <= 0) {
            e.attackPhase = 'strike';
            e.attackPhaseTimer = 0.2;
          }
        } else if (e.attackPhase === 'strike') {
          const lungeSpeed = e.speed * (e.type === 'stalker' || e.type === 'spider' ? 2.5 : 2.1);
          e.x += e.attackDirX * lungeSpeed * dt;
          e.y += e.attackDirY * lungeSpeed * dt;
          if (
            !e.attackHitDealt &&
            this.player.alive &&
            Math.hypot(this.player.x - e.x, this.player.y - e.y) < e.radius + 26
          ) {
            e.attackHitDealt = true;
            this.damageLocalPlayer(Math.round(e.damage * 1.15));
          }
          e.attackPhaseTimer -= dt;
          if (e.attackPhaseTimer <= 0) {
            e.attackPhase = 'recover';
            e.attackPhaseTimer = 0.34;
          }
        } else {
          e.attackPhaseTimer -= dt;
          if (e.attackPhaseTimer <= 0) {
            e.attackPhase = 'chase';
            e.attackCooldown = e.type === 'stalker' || e.type === 'spider' ? 0.85 : 1.2;
          }
        }
      }

      // Soft separation between nearby enemies
      for (let j = i - 1; j >= Math.max(0, i - 12); j--) {
        const other = this.enemies[j];
        const sx = e.x - other.x;
        const sy = e.y - other.y;
        const minD = e.radius + other.radius;
        const d2 = sx * sx + sy * sy;
        if (d2 < minD * minD && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const push = (minD - d) * 0.35;
          e.x += (sx / d) * push;
          e.y += (sy / d) * push;
        }
      }

      e.x = clamp(e.x, WORLD_MARGIN + e.radius, WORLD_WIDTH - WORLD_MARGIN - e.radius);
      e.y = clamp(e.y, WORLD_MARGIN + e.radius, WORLD_HEIGHT - WORLD_MARGIN - e.radius);

      // Contact damage against local player
      if (
        this.player.alive &&
        Math.hypot(this.player.x - e.x, this.player.y - e.y) < e.radius + 14
      ) {
        this.damageLocalPlayer(e.damage);
      }
    }
  }

  private triggerEnemySpecialAbility(e: Enemy, tx: number, ty: number): void {
    const ang = Math.atan2(ty - e.y, tx - e.x);
    e.specialCooldown = 4.2 + Math.random() * 2.0;
    e.activeSkillAnim = 'special';
    e.activeSkillMaxTimer = 0.62;
    e.activeSkillTimer = 0.62;

    if (e.type === 'spider') {
      // Shoots slowing web projectile
      this.projectiles.push({
        id: nextId('web'),
        ownerId: e.id,
        fromEnemy: true,
        kind: 'spider_web',
        x: e.x,
        y: e.y,
        vx: Math.cos(ang) * 290,
        vy: Math.sin(ang) * 290,
        angle: ang,
        radius: 9,
        damage: Math.round(e.damage * 0.7),
        pierce: 1,
        hitIds: [],
        life: 2.2,
        maxLife: 2.2,
        color: '#e9d5ff',
      });
    } else if (e.type === 'slime' && this.groundHazards.length < 18) {
      // Drops toxic acid pool hazard
      this.groundHazards.push({
        id: nextId('hz'),
        kind: 'acid_pool',
        x: e.x,
        y: e.y,
        radius: 62,
        damage: Math.round(e.damage * 0.65),
        life: 4.5,
        maxLife: 4.5,
        tickAccum: 0,
      });
    } else if (e.type === 'wraith') {
      // Flank blink behind player angle
      const blinkAng = ang + (Math.random() < 0.5 ? 1.15 : -1.15);
      e.x = clamp(tx - Math.cos(blinkAng) * 165, WORLD_MARGIN + 30, WORLD_WIDTH - WORLD_MARGIN - 30);
      e.y = clamp(ty - Math.sin(blinkAng) * 165, WORLD_MARGIN + 30, WORLD_HEIGHT - WORLD_MARGIN - 30);
      this.spawnBurst(e.x, e.y, '#38bdf8', 7);
    } else if (e.type === 'wisp') {
      // 3-orb spectral fan
      for (let i = -1; i <= 1; i++) {
        const a = ang + i * 0.24;
        this.projectiles.push({
          id: nextId('ep'),
          ownerId: e.id,
          fromEnemy: true,
          kind: 'cultist_orb',
          x: e.x,
          y: e.y,
          vx: Math.cos(a) * 245,
          vy: Math.sin(a) * 245,
          angle: a,
          radius: 7,
          damage: Math.round(e.damage * 0.8),
          pierce: 1,
          hitIds: [],
          life: 2.4,
          maxLife: 2.4,
          color: '#38bdf8',
        });
      }
    } else if (e.type === 'golem') {
      // Seismic stomp ring
      this.addShockwave(e.x, e.y, 118, '#94a3b8', 0.45, 4);
      if (Math.hypot(this.player.x - e.x, this.player.y - e.y) <= 118) {
        this.damageLocalPlayer(Math.round(e.damage * 0.85));
      }
    } else if (e.type === 'brute') {
      // Heavy spin slam dash
      e.attackPhase = 'windup';
      e.attackPhaseTimer = 0.35;
      e.attackDirX = Math.cos(ang);
      e.attackDirY = Math.sin(ang);
      this.addShockwave(e.x, e.y, 95, '#f97316', 0.38, 3.5);
    } else if (e.type === 'knight' || e.type === 'stalker') {
      // Shield/predator dash lunge
      e.attackPhase = 'strike';
      e.attackPhaseTimer = 0.26;
      e.attackDirX = Math.cos(ang);
      e.attackDirY = Math.sin(ang);
      e.attackHitDealt = false;
    } else if (e.type === 'cultist') {
      // Twin shadow orbs
      for (const off of [-0.14, 0.14]) {
        const a = ang + off;
        this.projectiles.push({
          id: nextId('ep'),
          ownerId: e.id,
          fromEnemy: true,
          kind: 'cultist_orb',
          x: e.x,
          y: e.y,
          vx: Math.cos(a) * 265,
          vy: Math.sin(a) * 265,
          angle: a,
          radius: 8,
          damage: Math.round(e.damage * 0.9),
          pierce: 1,
          hitIds: [],
          life: 2.8,
          maxLife: 2.8,
          color: '#c084fc',
        });
      }
    } else if (e.type === 'bomber') {
      // Fire pulse ring around bomber
      this.addShockwave(e.x, e.y, 92, '#fb923c', 0.35, 3);
    }
  }

  private triggerMiniBossAbility(e: Enemy, tx: number, ty: number): void {
    const ang = Math.atan2(ty - e.y, tx - e.x);
    e.specialCooldown = 3.4;
    e.miniBossPatternIdx = (e.miniBossPatternIdx + 1) % 3;

    if (e.miniBossPatternIdx === 0) {
      e.activeSkillAnim = 'mb_ring';
      e.activeSkillMaxTimer = 0.78;
      e.activeSkillTimer = 0.78;
      // Ability 1: Radial ring barrage
      this.addShockwave(e.x, e.y, 140, '#fbbf24', 0.42, 4.5);
      for (let i = 0; i < 8; i++) {
        const a = ang + (i / 8) * Math.PI * 2;
        this.projectiles.push({
          id: nextId('mbp'),
          ownerId: e.id,
          fromEnemy: true,
          kind: 'boss_orb',
          x: e.x,
          y: e.y,
          vx: Math.cos(a) * 240,
          vy: Math.sin(a) * 240,
          angle: a,
          radius: 9,
          damage: Math.round(e.damage * 0.85),
          pierce: 1,
          hitIds: [],
          life: 2.8,
          maxLife: 2.8,
          color: '#fbbf24',
        });
      }
    } else if (e.miniBossPatternIdx === 1) {
      e.activeSkillAnim = 'mb_meteor';
      e.activeSkillMaxTimer = 0.85;
      e.activeSkillTimer = 0.85;
      // Ability 2: Delayed meteor strike at player position
      if (this.groundHazards.length < 20) {
        this.groundHazards.push({
          id: nextId('met'),
          kind: 'meteor_zone',
          x: tx,
          y: ty,
          radius: 96,
          damage: Math.round(e.damage * 1.15),
          life: 1.35,
          maxLife: 1.35,
          tickAccum: 0,
        });
      }
    } else {
      e.activeSkillAnim = 'mb_charge';
      e.activeSkillMaxTimer = 0.72;
      e.activeSkillTimer = 0.72;
      // Ability 3: Heavy charge dash toward target
      e.attackPhase = 'strike';
      e.attackPhaseTimer = 0.34;
      e.attackDirX = Math.cos(ang);
      e.attackDirY = Math.sin(ang);
      e.attackHitDealt = false;
      this.spawnBurst(e.x, e.y, '#f97316', 14);
    }
  }

  private interpolateEnemiesAsClient(dt: number): void {
    const lerp = 1 - Math.exp(-12 * dt);
    for (const e of this.enemies) {
      e.animPhase += dt * 7;
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.slowTimer = Math.max(0, e.slowTimer - dt);
      e.freezeTimer = Math.max(0, e.freezeTimer - dt);
      if ((e.spawnTimer ?? 0) > 0) {
        e.spawnTimer = Math.max(0, (e.spawnTimer ?? 0) - dt);
      }
      if ((e.activeSkillTimer ?? 0) > 0) {
        e.activeSkillTimer = Math.max(0, (e.activeSkillTimer ?? 0) - dt);
        if (e.activeSkillTimer === 0) e.activeSkillAnim = 'none';
      }
      if (e.targetX !== undefined && e.targetY !== undefined) {
        e.x += (e.targetX - e.x) * lerp;
        e.y += (e.targetY - e.y) * lerp;
      }
      if (
        (e.spawnTimer ?? 0) <= 0 &&
        e.type !== 'pillar' &&
        this.player.alive &&
        Math.hypot(this.player.x - e.x, this.player.y - e.y) < e.radius + 14
      ) {
        this.damageLocalPlayer(e.damage);
      }
    }
  }

  private updateBossAsHost(dt: number): void {
    const b = this.boss;
    if (!b.active) return;

    b.animPhase += dt * 4;
    b.hitFlash = Math.max(0, b.hitFlash - dt);
    b.shieldedByPillars = this.enemies.some((e) => e.type === 'pillar');

    for (let i = b.afterimages.length - 1; i >= 0; i--) {
      b.afterimages[i].alpha -= dt * 3.2;
      if (b.afterimages[i].alpha <= 0) b.afterimages.splice(i, 1);
    }

    const players = this.getAllActivePlayers();
    if (players.length === 0) return;
    const target = players[0];

    // Contact damage
    if (
      this.player.alive &&
      Math.hypot(this.player.x - b.x, this.player.y - b.y) < b.radius + 16
    ) {
      this.damageLocalPlayer(b.dashing ? 42 : 30);
    }

    // Boss visibility gate: cannot cast ANY of its 6 skills until seen by at least one living player!
    if (!b.hasBeenSeenByPlayer) {
      const viewHalfW = Math.max(380, this.width * 0.52 * (this.cameraZoomDist / 24.5));
      const viewHalfH = Math.max(280, this.height * 0.55 * (this.cameraZoomDist / 24.5));
      for (const pl of players) {
        if (Math.abs(pl.x - b.x) <= viewHalfW + 80 && Math.abs(pl.y - b.y) <= viewHalfH + 80) {
          b.hasBeenSeenByPlayer = true;
          break;
        }
      }
      if (!b.hasBeenSeenByPlayer) {
        b.pattern = 'idle';
        b.telegraphActive = false;
        return;
      }
    }

    b.patternTimer -= dt;

    if (b.pattern === 'bullet_hell') {
      // Pattern 1: Rajada em Leque / Espirais e Anéis evitáveis
      const dx = target.x - b.x;
      const dy = target.y - b.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      if (d > 240) {
        b.x += (dx / d) * 72 * dt;
        b.y += (dy / d) * 72 * dt;
      }

      b.subCooldown -= dt;
      if (b.subCooldown <= 0) {
        b.subCooldown = 0.42;
        b.spiralAngle += 0.34;
        const arms = 12;
        for (let i = 0; i < arms; i++) {
          const ang = b.spiralAngle + (i / arms) * Math.PI * 2;
          this.projectiles.push({
            id: nextId('bp'),
            ownerId: 'BOSS',
            fromEnemy: true,
            kind: 'boss_spiral',
            x: b.x + Math.cos(ang) * 32,
            y: b.y + Math.sin(ang) * 32,
            vx: Math.cos(ang) * 285,
            vy: Math.sin(ang) * 285,
            angle: ang,
            radius: 9,
            damage: Math.round(22 * GLOBAL_DIFFICULTY_MULT),
            pierce: 1,
            hitIds: [],
            life: 4.5,
            maxLife: 4.5,
            color: i % 2 === 0 ? '#ef4444' : '#c084fc',
          });
        }
      }
    } else if (b.pattern === 'teleport_dash') {
      // Pattern 2: Investida Teletransportada com aviso de linha vermelha no chão
      if (!b.dashing && !b.telegraphActive) {
        // Teleport near arena offset, then lock red warning line across player
        const tpAng = Math.random() * Math.PI * 2;
        b.x = clamp(target.x + Math.cos(tpAng) * 360, WORLD_MARGIN + 90, WORLD_WIDTH - WORLD_MARGIN - 90);
        b.y = clamp(target.y + Math.sin(tpAng) * 360, WORLD_MARGIN + 90, WORLD_HEIGHT - WORLD_MARGIN - 90);
        this.spawnBurst(b.x, b.y, '#ef4444', 20);

        const dashAng = Math.atan2(target.y - b.y, target.x - b.x);
        b.telegraphStartX = b.x;
        b.telegraphStartY = b.y;
        b.telegraphEndX = clamp(
          b.x + Math.cos(dashAng) * 660,
          WORLD_MARGIN + 80,
          WORLD_WIDTH - WORLD_MARGIN - 80
        );
        b.telegraphEndY = clamp(
          b.y + Math.sin(dashAng) * 660,
          WORLD_MARGIN + 80,
          WORLD_HEIGHT - WORLD_MARGIN - 80
        );
        b.telegraphActive = true;
        b.subCooldown = 1.1; // 1.1s clear warning
      } else if (b.telegraphActive) {
        b.subCooldown -= dt;
        if (b.subCooldown <= 0) {
          b.telegraphActive = false;
          b.dashing = true;
          b.dashProgress = 0;
          soundEngine.playDash();
        }
      } else if (b.dashing) {
        b.dashProgress += dt * 2.5;
        b.afterimages.push({ x: b.x, y: b.y, alpha: 0.9 });
        const t = Math.min(1, b.dashProgress);
        b.x = b.telegraphStartX + (b.telegraphEndX - b.telegraphStartX) * t;
        b.y = b.telegraphStartY + (b.telegraphEndY - b.telegraphStartY) * t;
        if (b.dashProgress >= 1) {
          b.dashing = false;
          this.shakeIntensity = Math.max(this.shakeIntensity, 12);
          this.spawnBurst(b.x, b.y, '#dc2626', 24);
          this.addDecal(b.x, b.y, 88, 'scorch');
          // Shockwave ring on arrival
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2;
            this.projectiles.push({
              id: nextId('bp'),
              ownerId: 'BOSS',
              fromEnemy: true,
              kind: 'boss_orb',
              x: b.x,
              y: b.y,
              vx: Math.cos(ang) * 210,
              vy: Math.sin(ang) * 210,
              angle: ang,
              radius: 8.5,
              damage: Math.round(16 * GLOBAL_DIFFICULTY_MULT),
              pierce: 1,
              hitIds: [],
              life: 3.2,
              maxLife: 3.2,
              color: '#f97316',
            });
          }
        }
      }
    } else if (b.pattern === 'summon_minions') {
      // Pattern 3: Invocação de Lacaios + Pilares de Energia destrutíveis
      if (b.subCooldown > 0) {
        b.subCooldown -= dt;
        if (b.subCooldown <= 0) {
          soundEngine.playBossAlert();
          const waves = getWavesForMap(this.mapId);
          const themes = getWaveThemesForMap(this.mapId);
          const cycleIdx = b.summonWaveCycle % waves.length;
          const minionType = waves[cycleIdx].bossMinionType;
          const themeDef = themes[cycleIdx % themes.length];
          b.summonWaveCycle += 1;
          this.showWaveBanner(`${b.name} invocou lacaios de ${themeDef.name}!`);

          // Spawn up to 3 Energy Pillars if not already present
          const existingPillars = this.enemies.filter((e) => e.type === 'pillar').length;
          const pillarsToSpawn = Math.max(0, 3 - existingPillars);
          for (let i = 0; i < pillarsToSpawn; i++) {
            const a = (i / 3) * Math.PI * 2 + Math.random() * 0.4;
            const px = clamp(b.x + Math.cos(a) * 280, WORLD_MARGIN + 80, WORLD_WIDTH - WORLD_MARGIN - 80);
            const py = clamp(b.y + Math.sin(a) * 280, WORLD_MARGIN + 80, WORLD_HEIGHT - WORLD_MARGIN - 80);
            this.spawnEnemy('pillar', px, py, 1.0, 1.0);
            this.spawnBurst(px, py, '#c084fc', 18);
          }

          // Summon pack of wave-specific minions around the giant boss
          const count = 7;
          for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            this.spawnEnemy(
              minionType,
              clamp(b.x + Math.cos(a) * 185, WORLD_MARGIN + 40, WORLD_WIDTH - WORLD_MARGIN - 40),
              clamp(b.y + Math.sin(a) * 185, WORLD_MARGIN + 40, WORLD_HEIGHT - WORLD_MARGIN - 40),
              3.2,
              1.18,
              false,
              cycleIdx % themes.length
            );
          }
          b.subCooldown = 999; // Once per summon phase
        }
      }
    } else if (b.pattern === 'meteor_rain') {
      // Pattern 4: Chuva de Meteoros telegráficos no chão
      b.subCooldown -= dt;
      if (b.subCooldown <= 0 && this.groundHazards.length < 22) {
        b.subCooldown = 0.72;
        for (let m = 0; m < 2; m++) {
          const jitterX = (Math.random() - 0.5) * 290;
          const jitterY = (Math.random() - 0.5) * 290;
          this.groundHazards.push({
            id: nextId('bmet'),
            kind: 'meteor_zone',
            x: clamp(target.x + jitterX, WORLD_MARGIN + 90, WORLD_WIDTH - WORLD_MARGIN - 90),
            y: clamp(target.y + jitterY, WORLD_MARGIN + 90, WORLD_HEIGHT - WORLD_MARGIN - 90),
            radius: 108,
            damage: Math.round(28 * GLOBAL_DIFFICULTY_MULT),
            life: 1.45,
            maxLife: 1.45,
            tickAccum: 0,
          });
        }
      }
    } else if (b.pattern === 'double_nova') {
      // Pattern 5: Nova Dupla Alternada de Projéteis
      b.subCooldown -= dt;
      if (b.subCooldown <= 0) {
        b.subCooldown = 0.85;
        b.spiralAngle += 0.25;
        const arms = 14;
        for (let i = 0; i < arms; i++) {
          const a = b.spiralAngle + (i / arms) * Math.PI * 2;
          this.projectiles.push({
            id: nextId('bp'),
            ownerId: 'BOSS',
            fromEnemy: true,
            kind: 'boss_orb',
            x: b.x + Math.cos(a) * 40,
            y: b.y + Math.sin(a) * 40,
            vx: Math.cos(a) * 255,
            vy: Math.sin(a) * 255,
            angle: a,
            radius: 10,
            damage: Math.round(24 * GLOBAL_DIFFICULTY_MULT),
            pierce: 1,
            hitIds: [],
            life: 3.8,
            maxLife: 3.8,
            color: i % 2 === 0 ? '#f97316' : '#38bdf8',
          });
        }
        this.addShockwave(b.x, b.y, 210, '#f97316', 0.42, 4.5);
      }
    } else if (b.pattern === 'gravity_vortex') {
      // Pattern 6: Vórtice Gravitacional que puxa o herói (exige rolamento com Shift!)
      if (b.subCooldown > 0) {
        b.subCooldown -= dt;
        if (b.subCooldown <= 0) {
          b.subCooldown = 999;
          this.groundHazards.push({
            id: nextId('bvtx'),
            kind: 'vortex_zone',
            x: target.x,
            y: target.y,
            radius: 260,
            damage: Math.round(14 * GLOBAL_DIFFICULTY_MULT),
            life: 4.0,
            maxLife: 4.0,
            tickAccum: 0,
          });
          this.showWaveBanner(`${b.name}: Vórtice! Use SHIFT para escapar!`);
        }
      }
    }

    // Rotate cleanly through all 6 distinct Final Boss attack patterns
    if (b.patternTimer <= 0 && !b.dashing) {
      b.telegraphActive = false;
      b.patternIndex = (b.patternIndex + 1) % 6;
      if (b.patternIndex === 0) {
        b.pattern = 'bullet_hell';
        b.patternTimer = 5.4;
        b.subCooldown = 0.45;
      } else if (b.patternIndex === 1) {
        b.pattern = 'teleport_dash';
        b.patternTimer = 4.4;
        b.subCooldown = 0.2;
      } else if (b.patternIndex === 2) {
        b.pattern = 'summon_minions';
        b.patternTimer = 3.8;
        b.subCooldown = 0.5;
      } else if (b.patternIndex === 3) {
        b.pattern = 'meteor_rain';
        b.patternTimer = 4.6;
        b.subCooldown = 0.35;
      } else if (b.patternIndex === 4) {
        b.pattern = 'double_nova';
        b.patternTimer = 4.5;
        b.subCooldown = 0.45;
      } else {
        b.pattern = 'gravity_vortex';
        b.patternTimer = 4.4;
        b.subCooldown = 0.25;
      }
    }
  }

  private interpolateBossAsClient(dt: number): void {
    const b = this.boss;
    if (!b.active) return;
    b.animPhase += dt * 4;
    b.hitFlash = Math.max(0, b.hitFlash - dt);
    const lerp = 1 - Math.exp(-10 * dt);
    if (b.targetX !== undefined && b.targetY !== undefined) {
      b.x += (b.targetX - b.x) * lerp;
      b.y += (b.targetY - b.y) * lerp;
    }
    if (
      this.player.alive &&
      Math.hypot(this.player.x - b.x, this.player.y - b.y) < b.radius + 16
    ) {
      this.damageLocalPlayer(24);
    }
  }

  private syncWorldSnapshotToNetwork(): void {
    if (this.mp.mode !== 'online' || !this.mp.isHost) return;
    // Sort mini-bosses and pillars first so clients never lose track of them under the 75-entity cap
    const prioritized = [...this.enemies].sort((a, b) => {
      const pa = a.isMiniBoss ? 2 : a.type === 'pillar' ? 1 : 0;
      const pb = b.isMiniBoss ? 2 : b.type === 'pillar' ? 1 : 0;
      return pb - pa;
    });

    const phaseToCode = (phase: Enemy['attackPhase']): number =>
      phase === 'windup' ? 1 : phase === 'strike' ? 2 : phase === 'recover' ? 3 : 0;

    const snap: NetWorldSnapshot = {
      mapId: this.mapId,
      pacts: this.activePacts,
      wave: this.wave,
      waveTimer: Number(this.waveTimer.toFixed(1)),
      elapsed: Number(this.elapsedSeconds.toFixed(1)),
      enemies: prioritized.slice(0, 75).map((e) => ({
        id: e.id,
        t: e.type,
        x: Math.round(e.x),
        y: Math.round(e.y),
        hp: Math.round(e.hp),
        mhp: Math.round(e.maxHp),
        f: e.fusing ? 1 : 0,
        fl: e.hitFlash > 0 ? 1 : 0,
        mb: e.isMiniBoss ? 1 : 0,
        wt: e.waveThemeIndex ?? 0,
        ap: phaseToCode(e.attackPhase),
        frz: e.freezeTimer > 0 ? 1 : 0,
        gld: e.isGolden ? 1 : 0,
        sn: e.hasBeenSeenByPlayer ? 1 : 0,
        sa:
          e.activeSkillAnim === 'special'
            ? 1
            : e.activeSkillAnim === 'mb_ring'
              ? 2
              : e.activeSkillAnim === 'mb_meteor'
                ? 3
                : e.activeSkillAnim === 'mb_charge'
                  ? 4
                  : 0,
      })),
      chests: this.rewardChests.map((c) => ({
        id: c.id,
        x: Math.round(c.x),
        y: Math.round(c.y),
        r: c.rarity,
      })),
      cards: this.accessCards.map((c) => ({
        id: c.id,
        x: Math.round(c.x),
        y: Math.round(c.y),
      })),
      obj: this.mapObjective ? { ...this.mapObjective } : null,
      boss: {
        active: this.boss.active,
        defeated: this.boss.defeated,
        x: Math.round(this.boss.x),
        y: Math.round(this.boss.y),
        hp: Math.round(this.boss.hp),
        mhp: Math.round(this.boss.maxHp),
        sc: this.boss.scale,
        pat: this.boss.pattern,
        tel: this.boss.telegraphActive,
        tx1: Math.round(this.boss.telegraphStartX),
        ty1: Math.round(this.boss.telegraphStartY),
        tx2: Math.round(this.boss.telegraphEndX),
        ty2: Math.round(this.boss.telegraphEndY),
        dash: this.boss.dashing,
        sh: this.boss.shieldedByPillars,
        sn: this.boss.hasBeenSeenByPlayer ? 1 : 0,
      },
      shrines: this.world.shrines.map((s) => ({
        e: Math.round(s.energy),
        cd: Number(s.cooldown.toFixed(1)),
      })),
      ts: Date.now(),
    };
    this.mp.syncWorldAsHost(snap);
  }

  private spawnRewardChestNearCenter(): void {
    const ang = Math.random() * Math.PI * 2;
    this.rewardChests.push({
      id: nextId('chest'),
      x: WORLD_CENTER_X + Math.cos(ang) * 280,
      y: WORLD_CENTER_Y + Math.sin(ang) * 280,
      rarity: 'rare',
      bobPhase: Math.random() * Math.PI * 2,
      life: 120,
    });
  }

  private updateRewardChests(dt: number): void {
    const p = this.player;
    for (let i = this.rewardChests.length - 1; i >= 0; i--) {
      const c = this.rewardChests[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.rewardChests.splice(i, 1);
        continue;
      }
      if (p.alive && Math.hypot(p.x - c.x, p.y - c.y) < 42) {
        this.rewardChests.splice(i, 1);
        this.openRewardChest(c);
      }
    }
  }

  private openRewardChest(chest: RewardChest): void {
    const p = this.player;
    this.chestsOpened += 1;
    soundEngine.playChestOpen();
    this.addShockwave(chest.x, chest.y, 155, chest.rarity === 'mythic' ? '#c084fc' : '#f5d073', 0.55, 6);
    this.spawnBurst(chest.x, chest.y, chest.rarity === 'mythic' ? '#c084fc' : '#f5d073', 28);

    const upgradesToGrant = chest.rarity === 'mythic' ? 2 : 1;
    for (let u = 0; u < upgradesToGrant; u++) {
      this.grantRandomInstantPowerup();
    }
    if (chest.rarity === 'mythic') {
      p.rerollsLeft += 1;
    }
    p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.25));
    this.addFloatingText(
      chest.x,
      chest.y - 38,
      chest.rarity === 'mythic' ? 'BAÚ MÍTICO! +2 PODERES' : chest.rarity === 'rare' ? 'BAÚ RARO! +PODER' : 'BAÚ ABERTO! +CURA & PODER',
      chest.rarity === 'mythic' ? '#e879f9' : '#f5d073',
      1.35
    );
  }

  private grantRandomInstantPowerup(): void {
    const p = this.player;
    const pool: WeaponId[] = ['orbital_orbs', 'chain_lightning', 'thorn_field'];
    const baseWeapon = this.getBaseWeapon(p.cls);
    if (p.weapons[baseWeapon] < MAX_UPGRADE_LEVEL) {
      pool.push(baseWeapon);
    }
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    p.weapons[chosen] = Math.min(MAX_UPGRADE_LEVEL, (p.weapons[chosen] || 0) + 1);
    if (p.weapons[chosen] >= MAX_UPGRADE_LEVEL && !p.evolved[chosen]) {
      p.evolved[chosen] = true;
      soundEngine.playEvolution();
      this.showWaveBanner(`EVOLUÇÃO: ${WEAPONS[chosen].evolvedName}!`);
    } else {
      this.addFloatingText(p.x, p.y - 52, `${WEAPONS[chosen].name} Nv.${p.weapons[chosen]}`, WEAPONS[chosen].color, 1.15);
    }
  }

  private updateAccessCards(dt: number): void {
    const p = this.player;
    for (let i = this.accessCards.length - 1; i >= 0; i--) {
      const c = this.accessCards[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.accessCards.splice(i, 1);
        continue;
      }
      if (p.alive && Math.hypot(p.x - c.x, p.y - c.y) < 38) {
        this.accessCards.splice(i, 1);
        soundEngine.playCardPickup();
        this.spawnBurst(c.x, c.y, '#f5d073', 18);
        this.grantRandomInstantPowerup();
        p.xp += Math.round(p.xpToNext * 0.25);
        this.addFloatingText(c.x, c.y - 30, 'CARTÃO DE ACESSO!', '#f5d073', 1.25);
      }
    }
  }

  private updateMapObjective(dt: number): void {
    if (!this.mapObjective) {
      this.objectiveSpawnTimer -= dt;
      if (this.objectiveSpawnTimer <= 0 && !this.boss.active) {
        this.objectiveSpawnTimer = 52;
        const kind: MapObjective['kind'] = Math.random() < 0.5 ? 'hold_spire' : 'destroy_crystal';
        const ang = Math.random() * Math.PI * 2;
        const dist = 620 + Math.random() * 520;
        const ox = clamp(this.player.x + Math.cos(ang) * dist, WORLD_MARGIN + 220, WORLD_WIDTH - WORLD_MARGIN - 220);
        const oy = clamp(this.player.y + Math.sin(ang) * dist, WORLD_MARGIN + 220, WORLD_HEIGHT - WORLD_MARGIN - 220);
        const crystalHp = Math.round(450 + this.wave * 190);
        const objTitle = kind === 'hold_spire' ? 'Defender Obelisco Astral' : 'Destruir Cristal do Abismo';
        this.mapObjective = {
          id: nextId('obj'),
          kind,
          title: objTitle,
          x: ox,
          y: oy,
          radius: 115,
          progress: 0,
          timeLeft: 42,
          maxTime: 42,
          hp: crystalHp,
          maxHp: crystalHp,
          active: true,
        };
        this.showWaveBanner(`NOVO OBJETIVO: ${objTitle}!`);
      }
      return;
    }

    const obj = this.mapObjective;
    obj.timeLeft -= dt;
    if (obj.timeLeft <= 0) {
      this.mapObjective = null;
      this.showWaveBanner('Objetivo perdido no abismo...');
      return;
    }

    if (obj.kind === 'hold_spire') {
      const activePlayers = this.getAllActivePlayers();
      const inside = activePlayers.some((pl) => Math.hypot(pl.x - obj.x, pl.y - obj.y) <= obj.radius);
      if (inside) {
        obj.progress = Math.min(1, obj.progress + dt * 0.125); // 8s to hold
        if (obj.progress >= 1) {
          this.completeMapObjective(obj);
        }
      }
    }
  }

  private completeMapObjective(obj: MapObjective): void {
    this.mapObjective = null;
    this.objectivesCompleted += 1;
    soundEngine.playObjectiveComplete();
    this.addShockwave(obj.x, obj.y, 240, '#38bdf8', 0.65, 7);
    this.spawnBurst(obj.x, obj.y, '#38bdf8', 32);
    this.rewardChests.push({
      id: nextId('chest'),
      x: obj.x,
      y: obj.y,
      rarity: 'mythic',
      bobPhase: Math.random() * Math.PI * 2,
      life: 120,
    });
    for (let k = 0; k < 6; k++) {
      this.spawnXpGem(obj.x + (Math.random() - 0.5) * 60, obj.y + (Math.random() - 0.5) * 60, 28);
    }
    this.player.rerollsLeft += 1;
    this.showWaveBanner('Objetivo Concluído! Baú Mítico + 1 Reroll!');
  }

  private updateReviveSystem(dt: number): void {
    const p = this.player;
    if (!p.downed) return;

    const allies = Array.from(this.remotes.values()).filter((r) => r.alive && !r.downed);
    if (allies.length === 0) {
      p.downed = false;
      this.triggerDefeat();
      return;
    }

    const allyInside = allies.some((a) => Math.hypot(a.x - p.x, a.y - p.y) <= 130);
    if (allyInside) {
      p.reviveProgress = Math.min(1, p.reviveProgress + dt / 3.0);
    } else {
      p.reviveProgress = Math.max(0, p.reviveProgress - dt * 0.18);
    }

    p.autoRespawnTimer = Math.max(0, p.autoRespawnTimer - dt);

    if (p.reviveProgress >= 1 || p.autoRespawnTimer <= 0) {
      p.downed = false;
      p.alive = true;
      p.reviveProgress = 0;
      p.autoRespawnTimer = 0;
      p.hp = Math.round(p.maxHp * 0.65);
      p.invulnTimer = 2.8;
      p.shieldTimer = 2.2;
      soundEngine.playRevive();
      this.addShockwave(p.x, p.y, 170, '#38bdf8', 0.6, 6);
      this.spawnBurst(p.x, p.y, '#38bdf8', 26);
      this.addFloatingText(p.x, p.y - 36, 'REVIVIDO!', '#7dd3fc', 1.4);
    }
  }

  private spawnXpGem(x: number, y: number, value: number): void {
    if (this.xpGems.length > 220) {
      this.xpGems[0].value += value;
      return;
    }
    const tier: 1 | 2 | 3 = value >= 25 ? 3 : value >= 15 ? 2 : 1;
    this.xpGems.push({
      id: nextId('xp'),
      x: x + (Math.random() - 0.5) * 14,
      y: y + (Math.random() - 0.5) * 14,
      value,
      tier,
    });
  }

  private updateXpGems(dt: number): void {
    const p = this.player;
    if (!p.alive) return;

    const magnetRadius = 115 * (1 + p.passives.arcane_crystal * 0.22);

    for (let i = this.xpGems.length - 1; i >= 0; i--) {
      const gem = this.xpGems[i];
      const dx = p.x - gem.x;
      const dy = p.y - gem.y;
      const dist = Math.hypot(dx, dy);

      if (dist < magnetRadius || gem.magnetTo === p.id) {
        gem.magnetTo = p.id;
        const pullSpeed = 480;
        gem.x += (dx / Math.max(1, dist)) * pullSpeed * dt;
        gem.y += (dy / Math.max(1, dist)) * pullSpeed * dt;
      }

      if (dist < 22) {
        this.xpGems.splice(i, 1);
        soundEngine.playXpCollect();

        const xpMult = this.getActivePactMultipliers().xpMult;
        const comboXpBonus = 1 + Math.min(0.25, Math.floor(p.comboCount / 10) * 0.05);
        p.xp += gem.value * xpMult * comboXpBonus;

        // Post-Lv 15 repeatable light power bonus
        if (p.level >= MAX_PLAYER_LEVEL) {
          while (p.xp >= p.xpToNext) {
            p.xp -= p.xpToNext;
            p.powerBonusLv += 1;
            p.maxHp += 6;
            p.hp = Math.min(p.maxHp, p.hp + 12);
            soundEngine.playLevelUp();
            this.spawnBurst(p.x, p.y, '#fbbf24', 18);
            this.addFloatingText(
              p.x,
              p.y - 36,
              `PODER +${p.powerBonusLv}!`,
              '#fbbf24',
              1.28
            );
          }
          continue;
        }

        while (p.level < MAX_PLAYER_LEVEL && p.xp >= p.xpToNext) {
          p.xp -= p.xpToNext;
          p.level += 1;
          p.xpToNext = xpRequiredForLevel(p.level);
          p.maxHp += 6;
          p.hp = Math.min(p.maxHp, p.hp + 10);
          soundEngine.playLevelUp();
          this.spawnBurst(p.x, p.y, '#f5d073', 20);
          this.addFloatingText(
            p.x,
            p.y - 34,
            p.level >= MAX_PLAYER_LEVEL ? `NÍVEL ${MAX_PLAYER_LEVEL} · BÔNUS DE PODER ATIVO!` : `NÍVEL ${p.level}!`,
            '#f5d073',
            1.3
          );

          if (p.level === ULTIMATE_UNLOCK_LEVEL) {
            soundEngine.playEvolution();
            this.addShockwave(p.x, p.y, 185, '#f5d073', 0.55, 6);
            this.showWaveBanner('NÍVEL 6 · HABILIDADE SUPREMA [R] DESBLOQUEADA!');
          }

          if (this.hasAvailableUpgrades()) {
            if (!this.pendingUpgradeChoices) {
              this.openUpgradeMenu();
            } else {
              this.pendingLevels += 1;
            }
          }
        }
      }
    }
  }

  private spawnHealDrop(x: number, y: number): void {
    if (this.healDrops.length >= 24) {
      this.healDrops.shift();
    }
    this.healDrops.push({
      id: nextId('hd'),
      x: clamp(x + (Math.random() - 0.5) * 18, WORLD_MARGIN + 24, WORLD_WIDTH - WORLD_MARGIN - 24),
      y: clamp(y + (Math.random() - 0.5) * 18, WORLD_MARGIN + 24, WORLD_HEIGHT - WORLD_MARGIN - 24),
      healAmount: Math.max(12, Math.round(this.player.maxHp * HEAL_DROP_PCT)),
      life: 36,
      maxLife: 36,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private updateHealDrops(dt: number): void {
    const p = this.player;
    for (let i = this.healDrops.length - 1; i >= 0; i--) {
      const hd = this.healDrops[i];
      hd.life -= dt;
      hd.bobPhase += dt * 4.5;
      if (hd.life <= 0) {
        this.healDrops.splice(i, 1);
        continue;
      }

      if (!p.alive || p.hp >= p.maxHp) continue;
      const dx = p.x - hd.x;
      const dy = p.y - hd.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 95) {
        const pull = 360;
        hd.x += (dx / Math.max(1, dist)) * pull * dt;
        hd.y += (dy / Math.max(1, dist)) * pull * dt;
      }

      if (dist < 28) {
        const healed = Math.min(p.maxHp - p.hp, Math.max(12, Math.round(p.maxHp * HEAL_DROP_PCT)));
        p.hp = Math.min(p.maxHp, p.hp + healed);
        this.healDrops.splice(i, 1);
        soundEngine.playInstantHeal();
        this.addShockwave(p.x, p.y, 76, '#34d399', 0.34, 3.5);
        this.spawnBurst(p.x, p.y, '#6ee7b7', 16);
        this.addFloatingText(p.x, p.y - 30, `+${Math.round(healed)} PV`, '#6ee7b7', 1.2);
      }
    }
  }

  private spawnMagnetDrop(x: number, y: number): void {
    if (this.magnetDrops.length >= 6) this.magnetDrops.shift();
    this.magnetDrops.push({
      id: nextId('mag'),
      x: clamp(x, WORLD_MARGIN + 24, WORLD_WIDTH - WORLD_MARGIN - 24),
      y: clamp(y, WORLD_MARGIN + 24, WORLD_HEIGHT - WORLD_MARGIN - 24),
      life: 45,
      maxLife: 45,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private updateMagnetDrops(dt: number): void {
    const p = this.player;
    for (let i = this.magnetDrops.length - 1; i >= 0; i--) {
      const m = this.magnetDrops[i];
      m.life -= dt;
      m.bobPhase += dt * 4;
      if (m.life <= 0) {
        this.magnetDrops.splice(i, 1);
        continue;
      }
      if (!p.alive) continue;
      if (Math.hypot(p.x - m.x, p.y - m.y) < 38) {
        this.magnetDrops.splice(i, 1);
        soundEngine.playMagnet();
        this.addShockwave(p.x, p.y, 260, '#38bdf8', 0.55, 5);
        this.spawnBurst(p.x, p.y, '#7dd3fc', 24);
        for (const gem of this.xpGems) {
          gem.magnetTo = p.id;
        }
        this.addFloatingText(p.x, p.y - 38, 'ÍMÃ GLOBAL!', '#38bdf8', 1.35);
      }
    }
  }

  private rollPowerDropKind(): PowerDropKind {
    const r = Math.random() * 100;
    if (r < 26) return 'nova_burst';
    if (r < 48) return 'frenzy';
    if (r < 68) return 'shield';
    if (r < 86) return 'freeze_bomb';
    return 'cdr_surge';
  }

  private spawnPowerDrop(x: number, y: number, forcedKind?: PowerDropKind): void {
    if (this.powerDrops.length >= 10) this.powerDrops.shift();
    this.powerDrops.push({
      id: nextId('pd'),
      kind: forcedKind ?? this.rollPowerDropKind(),
      x: clamp(x + (Math.random() - 0.5) * 20, WORLD_MARGIN + 24, WORLD_WIDTH - WORLD_MARGIN - 24),
      y: clamp(y + (Math.random() - 0.5) * 20, WORLD_MARGIN + 24, WORLD_HEIGHT - WORLD_MARGIN - 24),
      life: 48,
      maxLife: 48,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private updatePowerDrops(dt: number): void {
    const p = this.player;
    for (let i = this.powerDrops.length - 1; i >= 0; i--) {
      const pd = this.powerDrops[i];
      pd.life -= dt;
      pd.bobPhase += dt * 4.2;
      if (pd.life <= 0) {
        this.powerDrops.splice(i, 1);
        continue;
      }
      if (!p.alive) continue;
      const dist = Math.hypot(p.x - pd.x, p.y - pd.y);
      if (dist < 105) {
        const pull = 340;
        pd.x += ((p.x - pd.x) / Math.max(1, dist)) * pull * dt;
        pd.y += ((p.y - pd.y) / Math.max(1, dist)) * pull * dt;
      }
      if (dist >= 36) continue;

      this.powerDrops.splice(i, 1);
      const dmgMult = this.getDamageMultiplier();
      const areaMult = this.getAreaMultiplier();

      if (pd.kind === 'nova_burst') {
        // 360° radial volley firing shots in all directions!
        soundEngine.playExplosion();
        this.shakeIntensity = Math.max(this.shakeIntensity, 8.5);
        this.addShockwave(p.x, p.y, 210, '#fb923c', 0.44, 5.2);
        this.spawnBurst(p.x, p.y, '#fef08a', 24);
        const count = 24;
        const speed = 790;
        const dmg = (82 + p.level * 11) * dmgMult;
        for (let k = 0; k < count; k++) {
          const ang = (k / count) * Math.PI * 2;
          this.firePlayerProjectile({
            kind: 'incandescent_bullet',
            x: p.x + Math.cos(ang) * 24,
            y: p.y + Math.sin(ang) * 24,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed,
            angle: ang,
            radius: 12 * areaMult,
            damage: dmg,
            pierce: 6,
            color: '#fb923c',
            evolved: true,
          });
        }
        this.addFloatingText(p.x, p.y - 44, 'RAJADA NOVA 360°!', '#fb923c', 1.38);
      } else if (pd.kind === 'frenzy') {
        soundEngine.playLevelUp();
        p.buffDmgTimer = Math.max(p.buffDmgTimer, 7.0);
        p.buffSpdTimer = Math.max(p.buffSpdTimer, 7.0);
        p.buffCdrTimer = Math.max(p.buffCdrTimer, 7.0);
        this.refreshSkillMaxCooldowns();
        this.addShockwave(p.x, p.y, 175, '#f43f5e', 0.42, 4.6);
        this.spawnBurst(p.x, p.y, '#fda4af', 22);
        this.addFloatingText(p.x, p.y - 44, 'FÚRIA CARMESIM!', '#f43f5e', 1.35);
      } else if (pd.kind === 'shield') {
        soundEngine.playInstantHeal();
        const grant = Math.round(p.maxHp * 0.6);
        p.maxEnergyShield = Math.max(p.maxEnergyShield, grant);
        p.energyShield = Math.min(p.maxEnergyShield, p.energyShield + grant);
        p.shieldTimer = Math.max(p.shieldTimer, 9.0);
        this.addShockwave(p.x, p.y, 150, '#22d3ee', 0.42, 4.2);
        this.spawnBurst(p.x, p.y, '#bae6fd', 20);
        this.addFloatingText(p.x, p.y - 44, 'ÉGIDE ARCANA!', '#22d3ee', 1.35);
      } else if (pd.kind === 'freeze_bomb') {
        soundEngine.playExplosion();
        this.shakeIntensity = Math.max(this.shakeIntensity, 7);
        const freezeR = 360 * areaMult;
        const frostDmg = (70 + p.level * 9) * dmgMult;
        this.addShockwave(p.x, p.y, freezeR, '#60a5fa', 0.55, 5.5);
        this.spawnBurst(p.x, p.y, '#bae6fd', 28);
        this.addDecal(p.x, p.y, freezeR * 0.45, 'frost_rune');
        for (const e of this.enemies) {
          const dx = e.x - p.x;
          const dy = e.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d <= freezeR) {
            e.freezeTimer = Math.max(e.freezeTimer, 3.8);
            const nx = d > 1 ? dx / d : 1;
            const ny = d > 1 ? dy / d : 0;
            this.damageEnemy(e, frostDmg, nx * 160, ny * 160, true);
          }
        }
        this.addFloatingText(p.x, p.y - 44, 'BOMBA GLACIAL!', '#60a5fa', 1.35);
      } else {
        soundEngine.playMagnet();
        p.skillQCooldown = 0;
        p.skillECooldown = 0;
        p.skillRCooldown = 0;
        p.rollCooldown = 0;
        this.addShockwave(p.x, p.y, 185, '#c084fc', 0.45, 4.5);
        this.spawnBurst(p.x, p.y, '#fde047', 24);
        this.addFloatingText(p.x, p.y - 44, 'FLUXO TEMPORAL!', '#c084fc', 1.35);
      }
    }
  }

  private updateGroundHazards(dt: number): void {
    const p = this.player;
    for (let i = this.groundHazards.length - 1; i >= 0; i--) {
      const hz = this.groundHazards[i];
      hz.life -= dt;
      if (hz.life <= 0) {
        if (hz.kind === 'meteor_zone' && !hz.detonated) {
          hz.detonated = true;
          soundEngine.playExplosion();
          this.shakeIntensity = Math.max(this.shakeIntensity, 10);
          this.addShockwave(hz.x, hz.y, hz.radius, '#f97316', 0.42, 5.5);
          this.spawnBurst(hz.x, hz.y, '#fb923c', 22);
          this.addDecal(hz.x, hz.y, hz.radius * 0.72, 'scorch');
          if (p.alive && Math.hypot(p.x - hz.x, p.y - hz.y) <= hz.radius) {
            this.damageLocalPlayer(hz.damage);
          }
        }
        this.groundHazards.splice(i, 1);
        continue;
      }

      if (hz.kind === 'acid_pool') {
        hz.tickAccum += dt;
        if (hz.tickAccum >= 0.55) {
          hz.tickAccum = 0;
          if (p.alive && Math.hypot(p.x - hz.x, p.y - hz.y) <= hz.radius) {
            this.damageLocalPlayer(hz.damage);
          }
        }
      } else if (hz.kind === 'vortex_zone' && p.alive && p.rollTimer <= 0) {
        const dx = hz.x - p.x;
        const dy = hz.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 14 && d < hz.radius) {
          const pull = 128;
          p.x = clamp(p.x + (dx / d) * pull * dt, WORLD_MARGIN + 20, WORLD_WIDTH - WORLD_MARGIN - 20);
          p.y = clamp(p.y + (dy / d) * pull * dt, WORLD_MARGIN + 20, WORLD_HEIGHT - WORLD_MARGIN - 20);
        }
        hz.tickAccum += dt;
        if (hz.tickAccum >= 0.7 && d <= hz.radius * 0.55) {
          hz.tickAccum = 0;
          this.damageLocalPlayer(hz.damage);
        }
      }
    }
  }

  private addDecal(x: number, y: number, radius: number, kind: GroundDecal['kind']): void {
    if (this.decals.length >= 42) this.decals.shift();
    this.decals.push({
      x,
      y,
      radius,
      angle: Math.random() * Math.PI,
      kind,
      life: 11,
      maxLife: 11,
    });
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    const budget = Math.max(0, 185 - this.particles.length);
    const n = Math.min(count, budget);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 165;
      const life = 0.28 + Math.random() * 0.35;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.2 + Math.random() * 3.4,
        color,
        alpha: 0.95,
        life,
        maxLife: life,
      });
    }
  }

  private addFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1
  ): void {
    if (this.floatingTexts.length > 52) this.floatingTexts.shift();
    this.floatingTexts.push({
      x,
      y,
      vy: -42,
      text,
      color,
      life: 0.72,
      maxLife: 0.72,
      scale,
    });
  }

  private updateParticlesAndTexts(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.decals.length - 1; i >= 0; i--) {
      this.decals[i].life -= dt;
      if (this.decals[i].life <= 0) this.decals.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const prog = 1 - sw.life / Math.max(0.01, sw.maxLife);
      sw.radius = 14 + (sw.maxRadius - 14) * (1 - Math.pow(1 - prog, 2.2));
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  private triggerVictory(): void {
    this.phase = 'victory';
    this.pendingUpgradeChoices = null;
    soundEngine.playVictory();
    const { next, newlyUnlockedMap, newlyUnlockedRelic } = unlockMapAndRelic(
      this.progress,
      this.mapId
    );
    this.progress = next;
    if (newlyUnlockedRelic && !this.selectedRelic) {
      this.selectedRelic = newlyUnlockedRelic;
    }
    this.summary = this.buildSummary(true, newlyUnlockedMap, newlyUnlockedRelic);
    this.emitHud();
  }

  private triggerDefeat(): void {
    this.phase = 'defeat';
    this.pendingUpgradeChoices = null;
    soundEngine.playDefeat();
    this.summary = this.buildSummary(false, null, null);
    this.emitHud();
  }

  private buildSummary(
    victory: boolean,
    newlyUnlockedMap: MapId | null = null,
    newlyUnlockedRelic: RelicId | null = null
  ): NonNullable<HudSnapshot['summary']> {
    const evolvedWeapons = (Object.keys(WEAPONS) as WeaponId[])
      .filter((id) => this.player.evolved[id])
      .map((id) => WEAPONS[id].evolvedName);
    return {
      victory,
      mapId: this.mapId,
      timeSurvived: Math.floor(this.elapsedSeconds),
      waveReached: this.wave,
      kills: this.player.kills,
      level: this.player.level,
      powerBonusLv: this.player.powerBonusLv,
      chestsOpened: this.chestsOpened,
      objectivesCompleted: this.objectivesCompleted,
      evolvedWeapons,
      activeSynergies: this.getActiveSynergies().map((s) => s.name),
      newlyUnlockedMap,
      newlyUnlockedRelic,
    };
  }

  private emitHud(): void {
    const p = this.player;
    const clsDef = CLASSES[p.cls];
    const skills = CLASS_SKILLS[p.cls];
    const cdScale = Math.pow(0.9, p.speedUpgradeLv);
    const totalDashCd = clsDef.dashCooldown * cdScale;
    const waves = getWavesForMap(this.mapId);
    const themes = getWaveThemesForMap(this.mapId);
    const wDef = waves[Math.min(this.wave - 1, waves.length - 1)];

    const weapons = (Object.keys(WEAPONS) as WeaponId[])
      .filter((id) => p.weapons[id] > 0)
      .map((id) => ({
        id,
        name: p.evolved[id] ? WEAPONS[id].evolvedName : WEAPONS[id].name,
        level: p.weapons[id],
        evolved: p.evolved[id],
        color: p.evolved[id] ? WEAPONS[id].evolvedColor : WEAPONS[id].color,
      }));

    const passives = (Object.keys(PASSIVES) as PassiveId[])
      .filter((id) => p.passives[id] > 0)
      .map((id) => ({
        id,
        name: PASSIVES[id].name,
        level: p.passives[id],
        color: PASSIVES[id].color,
      }));

    const allies = Array.from(this.remotes.values()).map((r) => ({
      id: r.id,
      name: r.name,
      cls: r.cls,
      hp: Math.round(r.hp),
      maxHp: Math.round(r.maxHp),
      level: r.level,
      alive: r.alive,
      downed: r.downed,
      reviveProgress: Number(r.reviveProgress.toFixed(2)),
      equippedRelic: r.equippedRelic,
    }));

    const theme = themes[(this.wave - 1) % themes.length];
    const miniBossesAlive = this.enemies.filter((e) => e.isMiniBoss).length;
    const activeSynergies = this.getActiveSynergies().map((s) => s.name);
    const revivingAlly = p.downed
      ? Array.from(this.remotes.values()).find(
          (a) => a.alive && !a.downed && Math.hypot(a.x - p.x, a.y - p.y) <= 130
        )
      : undefined;

    // Project floating HTML nameplates above local hero & every online ally
    const nameplates: NameplateEntry[] = [];
    if (this.phase === 'playing') {
      const lp = this.renderer3d.projectWorldToScreen(p.x, p.y, p.downed ? 2.55 : 3.95);
      if (lp.visible) {
        nameplates.push({
          id: p.id,
          name: p.name,
          x: Math.round(lp.x),
          y: Math.round(lp.y),
          hpRatio: clamp(p.hp / Math.max(1, p.maxHp), 0, 1),
          shieldRatio: p.maxEnergyShield > 0 ? clamp(p.energyShield / p.maxEnergyShield, 0, 1) : 0,
          cls: p.cls,
          isLocal: true,
          downed: p.downed,
          buffDmg: p.buffDmgTimer > 0,
          buffSpd: p.buffSpdTimer > 0,
        });
      }
      for (const r of this.remotes.values()) {
        if (!r.alive && !r.downed) continue;
        const rp = this.renderer3d.projectWorldToScreen(r.x, r.y, r.downed ? 2.55 : 3.95);
        if (rp.visible) {
          nameplates.push({
            id: r.id,
            name: r.name,
            x: Math.round(rp.x),
            y: Math.round(rp.y),
            hpRatio: clamp(r.hp / Math.max(1, r.maxHp), 0, 1),
            shieldRatio: 0,
            cls: r.cls,
            isLocal: false,
            downed: r.downed,
            buffDmg: r.buffDmg,
            buffSpd: r.buffSpd,
          });
        }
      }
    }

    const onlineScale = this.getOnlineScaling();
    const totalRollCd = ROLL_COOLDOWN * this.getSkillCooldownScale();

    this.onHudUpdate({
      phase: this.phase,
      paused: this.paused,
      mode: this.mp.mode,
      roomCode: this.mp.roomCode,
      isHost: this.mp.isHost,
      mapId: this.mapId,
      mapName: MAPS[this.mapId].name,
      unlockedMaps: this.progress.unlockedMaps,
      unlockedRelics: this.progress.unlockedRelics,
      equippedRelic: p.equippedRelic,
      activePacts: [...this.activePacts],
      wave: this.wave,
      maxWaves: MAX_WAVES,
      waveThemeName: theme.name,
      waveThemeColor: theme.accentHex,
      waveProgress:
        this.wave === MAX_WAVES
          ? 1
          : clamp(this.waveTimer / Math.max(1, wDef.duration), 0, 1),
      miniBossesAlive,
      chestsOnMap: this.rewardChests.length,
      activeObjective: this.mapObjective
        ? {
            kind: this.mapObjective.kind,
            title: this.mapObjective.title,
            progress: Number(this.mapObjective.progress.toFixed(2)),
            timeLeft: Math.ceil(this.mapObjective.timeLeft),
          }
        : null,
      activeSynergies,
      elapsedSeconds: Math.floor(this.elapsedSeconds),
      waveBanner: this.waveBanner,
      waveClearNotice: this.waveClearNotice ? { ...this.waveClearNotice } : null,
      playerName: p.name,
      playerClass: p.cls,
      hp: Math.round(p.hp),
      maxHp: Math.round(p.maxHp),
      energyShield: Math.round(p.energyShield),
      maxEnergyShield: Math.round(p.maxEnergyShield),
      downed: p.downed,
      reviveProgress: Number(p.reviveProgress.toFixed(2)),
      autoRespawnTimer: Math.ceil(p.autoRespawnTimer),
      revivingAllyName: revivingAlly?.name ?? null,
      level: p.level,
      maxLevel: MAX_PLAYER_LEVEL,
      powerBonusLv: p.powerBonusLv,
      xp: Math.round(p.xp),
      xpToNext: Math.round(p.xpToNext),
      kills: p.kills,
      playerCount: this.getPlayerCount(),
      onlineScalePct: onlineScale.extraPct,
      dashReadyRatio: clamp(1 - p.dashCooldown / Math.max(0.1, totalDashCd), 0, 1),
      rollReadyRatio: clamp(1 - p.rollCooldown / Math.max(0.1, totalRollCd), 0, 1),
      rollCooldown: Number(Math.max(0, p.rollCooldown).toFixed(1)),
      rollMaxCooldown: Number(totalRollCd.toFixed(1)),
      shieldRemaining: Number(p.shieldTimer.toFixed(1)),
      buffDmgRemaining: Number(p.buffDmgTimer.toFixed(1)),
      buffSpdRemaining: Number(p.buffSpdTimer.toFixed(1)),
      comboCount: p.comboCount,
      comboTimer: Number(p.comboTimer.toFixed(1)),
      rerollsLeft: p.rerollsLeft,
      goldenHordeActive: this.goldenHordeActiveTimer > 0,
      inSlowVegetation: p.inSlowVegetation,
      skillCdrPct: Math.round((1 - this.getSkillCooldownScale()) * 100),
      nameplates,
      upgradeLevels: {
        speed: p.speedUpgradeLv,
        multishot: p.multishotUpgradeLv,
        vitality: p.vitalityUpgradeLv,
      },
      skillQ: {
        name: skills.q.name,
        description: skills.q.description,
        color: skills.q.color,
        activeRemaining: Number(p.skillQActive.toFixed(1)),
        maxActive: p.skillQMaxActive,
        cooldown: Number(p.skillQCooldown.toFixed(1)),
        maxCooldown: p.skillQMaxCooldown,
        readyRatio:
          p.skillQActive > 0
            ? 1
            : clamp(1 - p.skillQCooldown / Math.max(0.1, p.skillQMaxCooldown), 0, 1),
      },
      skillE: {
        name: skills.e.name,
        description: skills.e.description,
        color: skills.e.color,
        activeRemaining: Number(p.skillEActive.toFixed(1)),
        maxActive: p.skillEMaxActive,
        cooldown: Number(p.skillECooldown.toFixed(1)),
        maxCooldown: p.skillEMaxCooldown,
        readyRatio:
          p.skillEActive > 0
            ? 1
            : clamp(1 - p.skillECooldown / Math.max(0.1, p.skillEMaxCooldown), 0, 1),
      },
      skillR: {
        name: skills.r.name,
        description: skills.r.description,
        color: skills.r.color,
        unlocked: p.level >= ULTIMATE_UNLOCK_LEVEL,
        unlockLevel: ULTIMATE_UNLOCK_LEVEL,
        activeRemaining: Number(p.skillRActive.toFixed(1)),
        maxActive: p.skillRMaxActive,
        cooldown: Number(p.skillRCooldown.toFixed(1)),
        maxCooldown: p.skillRMaxCooldown,
        readyRatio:
          p.level < ULTIMATE_UNLOCK_LEVEL
            ? 0
            : p.skillRActive > 0
              ? 1
              : clamp(1 - p.skillRCooldown / Math.max(0.1, p.skillRMaxCooldown), 0, 1),
      },
      weapons,
      passives,
      boss: {
        active: this.boss.active,
        name: this.boss.name,
        hp: Math.round(this.boss.hp),
        maxHp: Math.round(this.boss.maxHp),
        pattern: this.boss.pattern,
        shielded: this.boss.shieldedByPillars,
      },
      allies,
      upgradeChoices: this.pendingUpgradeChoices,
      muted: soundEngine.isMuted(),
      summary: this.summary,
    });
  }
}
