import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { createTable } from './table.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const MODULES_DIR = path.join(ROOT, 'node_modules');
const PORT = Number.parseInt(process.env.PORT || '8080', 10);
function send(ws, message) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

const rooms = new Map();
function createRoom(input) {
  if (
    !input ||
    !['standard', 'sichuan'].includes(input.mode) ||
    typeof input.skills !== 'boolean' ||
    !Number.isInteger(input.capacity) ||
    input.capacity < 2 ||
    input.capacity > 4 ||
    (input.skills &&
      (!Number.isInteger(input.initialCount) || input.initialCount < 3 || input.initialCount > 8))
  )
    return null;
  let code;
  do {
    code = String(crypto.randomInt(100000, 1000000));
  } while (rooms.has(code));
  const config = Object.freeze({
    code,
    mode: input.mode,
    capacity: input.capacity,
    skills: input.skills,
    initialCount: input.skills ? input.initialCount : 0,
  });
  const table = createTable(config);
  rooms.set(code, table);
  return table;
}
const sweep = setInterval(() => {
  for (const [code, room] of rooms)
    if (room.expired(Date.now())) {
      room.dispose();
      rooms.delete(code);
    }
}, 60000).unref();

function route(ws, message) {
  if (!message || typeof message.type !== 'string') return;
  // After admission no client-supplied room number may switch a game socket.
  if (ws.playing) return ws.playing.handleMessage(ws, message);
  const error = (message) => send(ws, { type: 'ROOM_ERROR', message });
  const room = rooms.get(message.code);
  if (message.type === 'ROOM_RESERVE') {
    if (!room || ws.viewing !== room) return error('请先查找房间');
    return room.reserve(ws, message);
  }
  ws.viewing?.disconnect(ws);
  ws.viewing = null;
  if (message.type === 'ROOM_BACK') return;
  if (message.type === 'JOIN') {
    if (!room) return send(ws, { type: 'ERROR', message: '房间不存在或已过期' });
    room.handleMessage(ws, message);
    if (Number.isInteger(ws.seat)) ws.playing = room;
    return;
  }
  if (message.type === 'ROOM_CREATE') {
    if (rooms.size >= 500) return error('房间数量已达上限，请稍后重试');
    if (ws.createdAt && Date.now() - ws.createdAt < 1500) return error('请稍候再创建房间');
    ws.viewing = createRoom(message.config);
    if (!ws.viewing) return error('请检查模式、技能牌张数和人数上限');
    ws.createdAt = Date.now();
  } else if (message.type === 'ROOM_LOOKUP') {
    if (!room) return error('房间不存在或已过期，请检查房间号');
    if (room.full()) return error('房间已满，请更换房间或稍后重试');
    ws.viewing = room;
  } else return;
  ws.viewing.watch(ws);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  const isModule = pathname.startsWith('/node_modules/');
  const root = isModule ? MODULES_DIR : PUBLIC_DIR;
  const relative = isModule
    ? pathname.slice('/node_modules/'.length)
    : pathname.replace(/^\/+/, '') || 'index.html';
  const filePath = path.resolve(root, relative);
  const rel = path.relative(root, filePath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cache-Control': ['.html', '.js', '.mjs'].includes(ext)
        ? 'no-cache, no-store, must-revalidate'
        : 'public, max-age=3600',
      //'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    res.end(data);
  });
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });
server.on('upgrade', (req, socket, head) => {
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;
  if (pathname !== '/ws') {
    socket.destroy();
    return;
  }
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.host) {
        socket.destroy();
        return;
      }
    } catch {
      socket.destroy();
      return;
    }
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

wss.on('connection', (ws) => {
  ws.on('error', () => {});
  ws.on('pong', () => {
    ws.awaitingPong = false;
  });
  ws.messageTimes = [];
  ws.on('message', (raw) => {
    const now = Date.now();
    ws.messageTimes = ws.messageTimes.filter((t) => now - t < 1000);
    if (ws.messageTimes.length >= 90) return;
    ws.messageTimes.push(now);
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }
    route(ws, message);
  });
  ws.on('close', () => {
    ws.viewing?.disconnect(ws);
    ws.playing?.disconnect(ws);
  });
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (ws.awaitingPong) ws.terminate();
    else {
      ws.awaitingPong = true;
      ws.ping();
    }
  }
}, 15_000).unref();
server.once('close', () => {
  clearInterval(heartbeat);
  clearInterval(sweep);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('麻神 · 3D Free Mahjong 已启动');
  console.log(`本机: http://localhost:${PORT}`);
  console.log(`服务器: http://43.143.108.152:${PORT}`);
  console.log('WebSocket: /ws');
});
