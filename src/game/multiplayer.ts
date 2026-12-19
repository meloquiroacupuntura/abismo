import { generateRoomCode } from './config';
import { BossPattern, CharacterClass, EnemyType, MapId, MapObjective, PactId, Projectile, RelicId } from './types';

export interface NetPlayerPayload {
  id: string;
  name: string;
  cls: CharacterClass;
  rel?: RelicId | null;
  x: number;
  y: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  level: number;
  alive: boolean;
  dn?: boolean; // downed
  rp?: number; // reviveProgress 0..1
  ar?: number; // autoRespawnTimer
  shielded: boolean;
  dashing: boolean;
  rl?: boolean; // rolling
  rx?: number; // rollDirX
  ry?: number; // rollDirY
  bd?: boolean; // buffDmg
  bs?: boolean; // buffSpd
  walkPhase: number;
  kills: number;
  lastSeen: number;
}

export interface NetShotPayload {
  id: string;
  ownerId: string;
  kind: Projectile['kind'];
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  damage: number;
  pierce: number;
  color: string;
  evolved?: boolean;
  explosiveRadius?: number;
  ts: number;
}

export interface NetEnemySummary {
  id: string;
  t: EnemyType;
  x: number;
  y: number;
  hp: number;
  mhp: number;
  f: number; // fusing 0/1
  fl: number; // hitFlash 0/1
  mb?: number; // isMiniBoss 0/1
  wt?: number; // waveThemeIndex
  ap?: number; // attackPhase 0=chase, 1=windup, 2=strike, 3=recover
  frz?: number; // frozen 0/1
  gld?: number; // golden 0/1
  sn?: number; // hasBeenSeenByPlayer 0/1
  sa?: number; // activeSkillAnim 0=none, 1=special, 2=mb_ring, 3=mb_meteor, 4=mb_charge
}

export interface NetBossSummary {
  active: boolean;
  defeated: boolean;
  x: number;
  y: number;
  hp: number;
  mhp: number;
  sc?: number;
  pat: BossPattern;
  tel: boolean;
  tx1: number;
  ty1: number;
  tx2: number;
  ty2: number;
  dash: boolean;
  sh: boolean;
  sn?: number; // hasBeenSeenByPlayer 0/1
}

export interface NetWorldSnapshot {
  mapId?: MapId;
  pacts?: PactId[];
  wave: number;
  waveTimer: number;
  elapsed: number;
  enemies: NetEnemySummary[];
  boss: NetBossSummary;
  shrines: Array<{ e: number; cd: number }>;
  chests?: Array<{ id: string; x: number; y: number; r: 'rare' | 'mythic' }>;
  cards?: Array<{ id: string; x: number; y: number }>;
  obj?: MapObjective | null;
  ts: number;
}

export interface NetHitEvent {
  id: string;
  senderId: string;
  targetId: string;
  isBoss: boolean;
  damage: number;
  kx: number;
  ky: number;
}

export interface NetSupportEvent {
  id: string;
  senderId: string;
  targetId: string; // specific ally id or '*' for nearby team aura
  healAmount?: number;
  buffDmgDuration?: number;
  buffSpdDuration?: number;
  buffCdrDuration?: number;
}

export interface MultiplayerCallbacks {
  onRemotePlayersChange: (players: Record<string, NetPlayerPayload>) => void;
  onRemoteShot: (shot: NetShotPayload) => void;
  onWorldSnapshot: (snap: NetWorldSnapshot) => void;
  onHostHitEvent: (hit: NetHitEvent) => void;
  onSupportEvent: (evt: NetSupportEvent) => void;
  onHostChanged: (isHost: boolean) => void;
}

interface WsServerMessage {
  type: string;
  roomCode?: string;
  mapId?: MapId;
  pacts?: PactId[];
  hostId?: string;
  isHost?: boolean;
  players?: Record<string, NetPlayerPayload>;
  playerId?: string;
  player?: NetPlayerPayload;
  shot?: NetShotPayload;
  hit?: NetHitEvent;
  support?: NetSupportEvent;
  world?: NetWorldSnapshot | null;
  error?: string;
}

export class MultiplayerClient {
  public mode: 'solo' | 'online' = 'solo';
  public roomCode = 'SOLO';
  public isHost = true;
  public playerId = '';

  private ws: WebSocket | null = null;
  private hostId = '';
  private remotePlayers: Record<string, NetPlayerPayload> = {};
  private seenShotIds = new Set<string>();
  private seenHitIds = new Set<string>();
  private lastPlayerSync = 0;
  private lastWorldSync = 0;
  private pingInterval: number | null = null;
  private callbacks: MultiplayerCallbacks;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  private getWsUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }

  private openSocket(): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      try {
        const ws = new WebSocket(this.getWsUrl());
        const timeout = window.setTimeout(() => {
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(new Error('Tempo esgotado ao conectar ao servidor.'));
        }, 12000);

        ws.addEventListener('open', () => {
          window.clearTimeout(timeout);
          resolve(ws);
        });
        ws.addEventListener('error', () => {
          window.clearTimeout(timeout);
          reject(new Error('Falha na conexão WebSocket.'));
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  private attachSocketListeners(ws: WebSocket): void {
    this.ws = ws;
    if (this.pingInterval !== null) {
      window.clearInterval(this.pingInterval);
    }
    this.pingInterval = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.send({ type: 'ping' });
      }
    }, 15_000);

    ws.addEventListener('message', (event) => {
      let msg: WsServerMessage;
      try {
        msg = JSON.parse(String(event.data)) as WsServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'room:players' && msg.players) {
        this.remotePlayers = {};
        for (const [id, p] of Object.entries(msg.players)) {
          if (id !== this.playerId && p) {
            this.remotePlayers[id] = p;
          }
        }
        this.callbacks.onRemotePlayersChange({ ...this.remotePlayers });
        return;
      }

      if (msg.type === 'player:delta' && msg.playerId && msg.player) {
        if (msg.playerId !== this.playerId) {
          this.remotePlayers[msg.playerId] = msg.player;
          this.callbacks.onRemotePlayersChange({ ...this.remotePlayers });
        }
        return;
      }

      if (msg.type === 'room:host' && msg.hostId) {
        this.hostId = msg.hostId;
        const amHost = this.hostId === this.playerId;
        if (amHost !== this.isHost) {
          this.isHost = amHost;
          this.callbacks.onHostChanged(amHost);
        }
        return;
      }

      if (msg.type === 'shot:fire' && msg.shot) {
        const shot = msg.shot;
        if (shot.ownerId === this.playerId) return;
        if (this.seenShotIds.has(shot.id)) return;
        this.seenShotIds.add(shot.id);
        if (this.seenShotIds.size > 400) {
          const first = this.seenShotIds.values().next().value;
          if (first) this.seenShotIds.delete(first);
        }
        this.callbacks.onRemoteShot(shot);
        return;
      }

      if (msg.type === 'world:sync' && msg.world) {
        if (!this.isHost) {
          this.callbacks.onWorldSnapshot(msg.world);
        }
        return;
      }

      if (msg.type === 'hit:report' && msg.hit) {
        if (!this.isHost) return;
        const hit = msg.hit;
        if (hit.senderId === this.playerId) return;
        if (this.seenHitIds.has(hit.id)) return;
        this.seenHitIds.add(hit.id);
        if (this.seenHitIds.size > 400) {
          const first = this.seenHitIds.values().next().value;
          if (first) this.seenHitIds.delete(first);
        }
        this.callbacks.onHostHitEvent(hit);
        return;
      }

      if (msg.type === 'support:ally' && msg.support) {
        if (msg.support.senderId === this.playerId) return;
        this.callbacks.onSupportEvent(msg.support);
      }
    });

    ws.addEventListener('close', () => {
      if (this.ws === ws) {
        if (this.pingInterval !== null) {
          window.clearInterval(this.pingInterval);
          this.pingInterval = null;
        }
        this.ws = null;
      }
    });
  }

  private send(data: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(data));
      } catch {
        // ignore race
      }
    }
  }

  public async createSession(
    playerId: string,
    initialPlayer: NetPlayerPayload,
    mapId: MapId = 'glade',
    pacts: PactId[] = []
  ): Promise<{ mode: 'solo' | 'online'; roomCode: string; isHost: boolean; mapId: MapId; pacts: PactId[] }> {
    this.disconnect();
    this.playerId = playerId;

    try {
      const ws = await this.openSocket();
      const joined = await new Promise<{ roomCode: string; hostId: string; isHost: boolean }>(
        (resolve, reject) => {
          const timeout = window.setTimeout(() => reject(new Error('Sem resposta da sala')), 4500);
          const onMsg = (ev: MessageEvent) => {
            try {
              const m = JSON.parse(String(ev.data)) as WsServerMessage;
              if (m.type === 'room:joined' && m.roomCode) {
                ws.removeEventListener('message', onMsg);
                window.clearTimeout(timeout);
                resolve({
                  roomCode: m.roomCode,
                  hostId: m.hostId || playerId,
                  isHost: m.isHost ?? true,
                });
              } else if (m.type === 'room:error') {
                ws.removeEventListener('message', onMsg);
                window.clearTimeout(timeout);
                reject(new Error(m.error || 'Erro ao criar sala'));
              }
            } catch {
              // ignore
            }
          };
          ws.addEventListener('message', onMsg);
          ws.send(JSON.stringify({ type: 'room:create', playerId, player: initialPlayer, mapId, pacts }));
        }
      );

      this.mode = 'online';
      this.roomCode = joined.roomCode;
      this.hostId = joined.hostId;
      this.isHost = joined.isHost;
      this.attachSocketListeners(ws);
      return { mode: 'online', roomCode: joined.roomCode, isHost: joined.isHost, mapId, pacts };
    } catch {
      const fallbackCode = generateRoomCode();
      this.mode = 'solo';
      this.roomCode = fallbackCode;
      this.isHost = true;
      return { mode: 'solo', roomCode: fallbackCode, isHost: true, mapId, pacts };
    }
  }

  public async joinSession(
    rawCode: string,
    playerId: string,
    initialPlayer: NetPlayerPayload
  ): Promise<{
    mode: 'solo' | 'online';
    roomCode: string;
    isHost: boolean;
    mapId?: MapId;
    pacts?: PactId[];
    error?: string;
  }> {
    this.disconnect();
    this.playerId = playerId;
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);

    if (code.length !== 4) {
      return {
        mode: 'solo',
        roomCode: '',
        isHost: true,
        error: 'Informe um código de sala válido com 4 letras.',
      };
    }

    try {
      const ws = await this.openSocket();
      const joined = await new Promise<{
        roomCode: string;
        hostId: string;
        isHost: boolean;
        mapId?: MapId;
        pacts?: PactId[];
        players: Record<string, NetPlayerPayload>;
        world: NetWorldSnapshot | null;
      }>((resolve, reject) => {
        const timeout = window.setTimeout(
          () => reject(new Error('Tempo esgotado ao entrar na sala.')),
          4500
        );
        const onMsg = (ev: MessageEvent) => {
          try {
            const m = JSON.parse(String(ev.data)) as WsServerMessage;
            if (m.type === 'room:joined' && m.roomCode) {
              ws.removeEventListener('message', onMsg);
              window.clearTimeout(timeout);
              resolve({
                roomCode: m.roomCode,
                hostId: m.hostId || '',
                isHost: Boolean(m.isHost),
                mapId: m.mapId,
                pacts: m.pacts,
                players: m.players || {},
                world: m.world || null,
              });
            } else if (m.type === 'room:error') {
              ws.removeEventListener('message', onMsg);
              window.clearTimeout(timeout);
              reject(new Error(m.error || 'Sala não encontrada.'));
            }
          } catch {
            // ignore
          }
        };
        ws.addEventListener('message', onMsg);
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomCode: code,
            playerId,
            player: initialPlayer,
          })
        );
      });

      this.mode = 'online';
      this.roomCode = joined.roomCode;
      this.hostId = joined.hostId;
      this.isHost = joined.isHost;
      this.remotePlayers = {};
      for (const [id, p] of Object.entries(joined.players)) {
        if (id !== this.playerId && p) {
          this.remotePlayers[id] = p;
        }
      }
      this.attachSocketListeners(ws);
      this.callbacks.onRemotePlayersChange({ ...this.remotePlayers });
      if (joined.world && !this.isHost) {
        this.callbacks.onWorldSnapshot(joined.world);
      }
      return {
        mode: 'online',
        roomCode: joined.roomCode,
        isHost: this.isHost,
        mapId: joined.mapId,
        pacts: joined.pacts,
      };
    } catch (err) {
      return {
        mode: 'solo',
        roomCode: '',
        isHost: true,
        error: err instanceof Error ? err.message : 'Não foi possível conectar à sala.',
      };
    }
  }

  public syncLocalPlayer(payload: NetPlayerPayload): void {
    if (this.mode !== 'online' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - this.lastPlayerSync < 45) return; // ~22 Hz ultra-low latency
    this.lastPlayerSync = now;
    this.send({ type: 'player:update', player: payload });
  }

  public broadcastShot(shot: NetShotPayload): void {
    if (this.mode !== 'online' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.send({ type: 'shot:fire', shot });
  }

  public reportHit(hit: NetHitEvent): void {
    if (
      this.mode !== 'online' ||
      this.isHost ||
      !this.ws ||
      this.ws.readyState !== WebSocket.OPEN
    ) {
      return;
    }
    this.send({ type: 'hit:report', hit });
  }

  public broadcastSupport(evt: NetSupportEvent): void {
    if (this.mode !== 'online' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.send({ type: 'support:ally', support: evt });
  }

  public syncWorldAsHost(snapshot: NetWorldSnapshot): void {
    if (
      this.mode !== 'online' ||
      !this.isHost ||
      !this.ws ||
      this.ws.readyState !== WebSocket.OPEN
    ) {
      return;
    }
    const now = performance.now();
    if (now - this.lastWorldSync < 65) return; // ~15 Hz smooth WebSocket state sync
    this.lastWorldSync = now;
    this.send({ type: 'world:sync', world: snapshot });
  }

  public disconnect(): void {
    if (this.pingInterval !== null) {
      window.clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'room:leave' }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.remotePlayers = {};
    this.seenShotIds.clear();
    this.seenHitIds.clear();
    this.mode = 'solo';
  }
}
