import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

interface RoomMember {
  id: string;
  ws: WebSocket;
  payload: Record<string, unknown> | null;
  lastSeen: number;
}

interface RoomState {
  code: string;
  hostId: string;
  mapId: string;
  pacts: string[];
  createdAt: number;
  lastActivity: number;
  members: Map<string, RoomMember>;
  lastWorld: Record<string, unknown> | null;
}

const rooms = new Map<string, RoomState>();
const MAX_ROOMS = 300;
const MAX_PLAYERS_PER_ROOM = 8;
const MAX_MESSAGE_BYTES = 180_000;

function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
}

function generateUniqueRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return 'Z' + Math.floor(100 + Math.random() * 899).toString();
}

function sendJson(ws: WebSocket, data: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(data));
    } catch {
      // ignore closed socket race
    }
  }
}

function broadcastRoom(room: RoomState, data: unknown, excludeId?: string): void {
  const raw = JSON.stringify(data);
  for (const [memberId, member] of room.members) {
    if (excludeId && memberId === excludeId) continue;
    if (member.ws.readyState === WebSocket.OPEN) {
      try {
        member.ws.send(raw);
      } catch {
        // ignore closed socket race
      }
    }
  }
}

function buildPlayersMap(room: RoomState): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [id, m] of room.members) {
    if (m.payload) {
      out[id] = m.payload;
    }
  }
  return out;
}

function removeMemberFromRoom(room: RoomState, playerId: string): void {
  const existed = room.members.delete(playerId);
  if (!existed) return;

  room.lastActivity = Date.now();
  if (room.members.size === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === playerId) {
    const nextIds = Array.from(room.members.keys()).sort();
    room.hostId = nextIds[0];
    broadcastRoom(room, { type: 'room:host', hostId: room.hostId });
  }

  broadcastRoom(room, {
    type: 'room:players',
    players: buildPlayersMap(room),
  });
}

// Cleanup stale rooms periodically
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    for (const [id, member] of room.members) {
      if (member.ws.readyState !== WebSocket.OPEN || now - member.lastSeen > 45_000) {
        removeMemberFromRoom(room, id);
      }
    }
    if (room.members.size === 0 || now - room.lastActivity > 600_000) {
      rooms.delete(code);
    }
  }
}, 15_000);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: isProd ? 'production' : 'development',
      rooms: rooms.size,
      players: Array.from(rooms.values()).reduce((sum, r) => sum + r.members.size, 0),
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_MESSAGE_BYTES,
  });

  wss.on('connection', (ws: WebSocket) => {
    let currentRoomCode = '';
    let currentPlayerId = '';

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        const text = typeof rawBuf === 'string' ? rawBuf : rawBuf.toString('utf8');
        if (text.length > MAX_MESSAGE_BYTES) return;
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object') return;
        msg = parsed as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (typeof type !== 'string') return;

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: Date.now() });
        if (currentRoomCode && currentPlayerId) {
          const room = rooms.get(currentRoomCode);
          const m = room?.members.get(currentPlayerId);
          if (m) m.lastSeen = Date.now();
        }
        return;
      }

      if (type === 'room:create') {
        const playerId = typeof msg.playerId === 'string' ? msg.playerId.slice(0, 48) : '';
        const player =
          msg.player && typeof msg.player === 'object'
            ? (msg.player as Record<string, unknown>)
            : null;
        if (!playerId) return;

        if (currentRoomCode && currentPlayerId) {
          const prev = rooms.get(currentRoomCode);
          if (prev) removeMemberFromRoom(prev, currentPlayerId);
        }

        if (rooms.size >= MAX_ROOMS) {
          sendJson(ws, { type: 'room:error', error: 'Servidor lotado no momento. Tente em instantes.' });
          return;
        }

        const code = generateUniqueRoomCode();
        const now = Date.now();
        const mapId = msg.mapId === 'frozen_ruins' ? 'frozen_ruins' : 'glade';
        const pacts = Array.isArray(msg.pacts)
          ? msg.pacts.filter((p): p is string => typeof p === 'string').slice(0, 6)
          : [];
        const room: RoomState = {
          code,
          hostId: playerId,
          mapId,
          pacts,
          createdAt: now,
          lastActivity: now,
          members: new Map(),
          lastWorld: null,
        };
        room.members.set(playerId, { id: playerId, ws, payload: player, lastSeen: now });
        rooms.set(code, room);

        currentRoomCode = code;
        currentPlayerId = playerId;

        sendJson(ws, {
          type: 'room:joined',
          roomCode: code,
          mapId: room.mapId,
          pacts: room.pacts,
          hostId: room.hostId,
          isHost: true,
          players: buildPlayersMap(room),
          world: null,
        });
        return;
      }

      if (type === 'room:join') {
        const code = sanitizeRoomCode(msg.roomCode);
        const playerId = typeof msg.playerId === 'string' ? msg.playerId.slice(0, 48) : '';
        const player =
          msg.player && typeof msg.player === 'object'
            ? (msg.player as Record<string, unknown>)
            : null;

        if (code.length !== 4 || !playerId) {
          sendJson(ws, { type: 'room:error', error: 'Informe um código de sala válido com 4 letras.' });
          return;
        }

        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, {
            type: 'room:error',
            error: `Sala "${code}" não encontrada. Verifique o código ou o link de convite.`,
          });
          return;
        }

        if (room.members.size >= MAX_PLAYERS_PER_ROOM && !room.members.has(playerId)) {
          sendJson(ws, {
            type: 'room:error',
            error: `A sala "${code}" já está cheia (${MAX_PLAYERS_PER_ROOM} jogadores).`,
          });
          return;
        }

        if (currentRoomCode && currentPlayerId && currentRoomCode !== code) {
          const prev = rooms.get(currentRoomCode);
          if (prev) removeMemberFromRoom(prev, currentPlayerId);
        }

        const now = Date.now();
        room.members.set(playerId, { id: playerId, ws, payload: player, lastSeen: now });
        room.lastActivity = now;

        currentRoomCode = code;
        currentPlayerId = playerId;

        sendJson(ws, {
          type: 'room:joined',
          roomCode: code,
          mapId: room.mapId,
          pacts: room.pacts,
          hostId: room.hostId,
          isHost: room.hostId === playerId,
          players: buildPlayersMap(room),
          world: room.lastWorld,
        });

        broadcastRoom(
          room,
          {
            type: 'room:players',
            players: buildPlayersMap(room),
          },
          playerId
        );
        return;
      }

      if (type === 'room:leave') {
        if (currentRoomCode && currentPlayerId) {
          const room = rooms.get(currentRoomCode);
          if (room) removeMemberFromRoom(room, currentPlayerId);
          currentRoomCode = '';
          currentPlayerId = '';
        }
        return;
      }

      // Room-scoped real-time messages
      if (!currentRoomCode || !currentPlayerId) return;
      const room = rooms.get(currentRoomCode);
      if (!room) return;
      const member = room.members.get(currentPlayerId);
      if (!member) return;

      const now = Date.now();
      member.lastSeen = now;
      room.lastActivity = now;

      if (type === 'player:update') {
        if (msg.player && typeof msg.player === 'object') {
          member.payload = msg.player as Record<string, unknown>;
          broadcastRoom(
            room,
            {
              type: 'player:delta',
              playerId: currentPlayerId,
              player: member.payload,
            },
            currentPlayerId
          );
        }
        return;
      }

      if (type === 'shot:fire') {
        if (msg.shot && typeof msg.shot === 'object') {
          broadcastRoom(room, { type: 'shot:fire', shot: msg.shot }, currentPlayerId);
        }
        return;
      }

      if (type === 'hit:report') {
        if (room.hostId !== currentPlayerId && msg.hit && typeof msg.hit === 'object') {
          const host = room.members.get(room.hostId);
          if (host) {
            sendJson(host.ws, { type: 'hit:report', hit: msg.hit });
          }
        }
        return;
      }

      if (type === 'world:sync') {
        if (room.hostId === currentPlayerId && msg.world && typeof msg.world === 'object') {
          room.lastWorld = msg.world as Record<string, unknown>;
          broadcastRoom(room, { type: 'world:sync', world: msg.world }, currentPlayerId);
        }
        return;
      }

      if (type === 'support:ally') {
        if (msg.support && typeof msg.support === 'object') {
          broadcastRoom(room, { type: 'support:ally', support: msg.support }, currentPlayerId);
        }
        return;
      }
    });

    ws.on('close', () => {
      if (currentRoomCode && currentPlayerId) {
        const room = rooms.get(currentRoomCode);
        if (room) removeMemberFromRoom(room, currentPlayerId);
      }
    });

    ws.on('error', () => {
      if (currentRoomCode && currentPlayerId) {
        const room = rooms.get(currentRoomCode);
        if (room) removeMemberFromRoom(room, currentPlayerId);
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Abismo] Servidor online em http://localhost:${PORT} (WebSocket /ws)`);
  });
}

startServer().catch((err) => {
  console.error('[Abismo] Erro fatal ao iniciar servidor:', err);
  process.exit(1);
});
