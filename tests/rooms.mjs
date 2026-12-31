import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { stacks } from '../public/assets/skills/wall.js';
import { createTable } from '../table.js';

test('reservations, isolation, settings, late entry, reconnect and next round', async (t) => {
  const port = 40000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: String(port), NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const clients = [];
  t.after(() => {
    for (const ws of clients) ws.terminate();
    child.kill();
  });
  await once(child.stdout, 'data');
  async function peer() {
    const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws', { origin: 'http://127.0.0.1:' + port });
    clients.push(ws);
    const log = [];
    ws.on('message', (d) => log.push(JSON.parse(d)));
    await once(ws, 'open');
    return {
      log,
      ws,
      send(type, fields) {
        ws.send(JSON.stringify({ type, ...fields }));
      },
      async receive(type, check = () => true) {
        for (let i = 0; i < 250; i++) {
          const k = log.findIndex((m) => m.type === type && check(m));
          if (k >= 0) return log.splice(k, 1)[0];
          await sleep(8);
        }
        throw Error(
          'missing ' + type + ' received ' + log.map((x) => x.type + ' ' + (x.message || '')).join(','),
        );
      },
    };
  }
  const options = { mode: 'sichuan', skills: true, initialCount: 8, capacity: 2 };
  const a = await peer(),
    b = await peer(),
    c = await peer(),
    d = await peer();
  for (const x of [
    { mode: 'other' },
    { skills: '1' },
    { initialCount: 2 },
    { initialCount: 9 },
    { initialCount: 4.5 },
    { capacity: 1 },
    { capacity: 5 },
  ]) {
    a.send('ROOM_CREATE', { config: { ...options, ...x } });
    await a.receive('ROOM_ERROR');
  }
  a.send('ROOM_CREATE', { config: options });
  const { room } = await a.receive('LOBBY_STATE'),
    code = room.code;
  assert.match(code, /^[1-9]\d{5}$/);
  assert.deepEqual(room, { code, ...options });
  b.send('ROOM_CREATE', { config: { mode: 'standard', skills: false, capacity: 3 } });
  const normal = (await b.receive('LOBBY_STATE')).room;
  assert.notEqual(normal.code, code);
  assert.equal(normal.initialCount, 0);
  c.send('ROOM_LOOKUP', { code: '000000' });
  await c.receive('ROOM_ERROR');
  for (const p of [c, d]) {
    p.send('ROOM_LOOKUP', { code });
    await p.receive('LOBBY_STATE');
  }
  function reserve(p, code, seat, avatar = '🐼') {
    p.send('ROOM_RESERVE', { code, seat, avatar, name: '玩家' + seat });
  }
  async function join(p, code, profile) {
    p.send('JOIN', { code, ...profile });
    return (await p.receive('JOIN_OK')).snapshot;
  }
  reserve(a, code, 0);
  const first = (await a.receive('RESERVED')).profile;
  reserve(c, code, 0, '🐻');
  await c.receive('ROOM_ERROR');
  reserve(c, code, 2);
  await c.receive('ROOM_ERROR');
  reserve(c, code, 3, '🐻');
  reserve(d, code, 1, '🐸');
  for (let i = 0; i < 250 && ![c, d].some((p) => p.log.some((m) => m.type === 'RESERVED')); i++)
    await sleep(8);
  const winner = [c, d].find((p) => p.log.some((m) => m.type === 'RESERVED'));
  assert(winner);
  const loser = winner === d ? c : d;
  assert.match((await loser.receive('ROOM_ERROR')).message, /已满/);
  loser.send('ROOM_LOOKUP', { code });
  assert.match((await loser.receive('ROOM_ERROR')).message, /已满/);
  const second = (await winner.receive('RESERVED')).profile;
  const A = await join(a, code, first);
  assert.equal(A.tiles.length, 108);
  assert.equal(stacks(A.tiles).length, 54);
  assert(stacks(A.tiles).every((g) => g.length === 2));
  assert.deepEqual(A.waitRemainingCounts, [...Array(27).fill(4), ...Array(7).fill(0)]);
  assert.equal(A.skills.dealt, false);
  a.send('SKILL_READY', { epoch: A.skills.epoch });
  const ready = await a.receive('SKILLS', (m) => m.dealt);
  assert.equal(ready.mine.length, 8);
  const C = await join(winner, code, second);
  assert.equal(C.skills.dealt, true);
  assert.equal((await winner.receive('SKILLS', (m) => m.mine.length > 0)).mine.length, 8);
  reserve(b, normal.code, 0);
  const B = await join(b, normal.code, (await b.receive('RESERVED')).profile);
  assert.equal(B.tiles.length, 136);
  assert(B.waitRemainingCounts.every((n) => n === 4));
  assert(B.skills.dealt && !B.skills.enabled);
  assert.deepEqual(B.skills.mine, []);
  b.send('SKILL_READY', { epoch: B.skills.epoch });
  b.send('SKILL_PLAY', { epoch: B.skills.epoch, card: 12 });
  b.send('GRAB_TILE', { tileId: B.tiles[17].id, epoch: B.skills.epoch });
  assert.equal((await b.receive('TILES_UPDATE')).tiles[0].heldBy, 0);
  a.send('SCORE_CHANGE', { mode: 'delta', value: 99, code: normal.code });
  a.send('CHAT_TEXT', { text: '只在川麻桌' });
  assert.equal((await winner.receive('SCORES_UPDATE')).scores[0], 99);
  assert.equal((await winner.receive('CHAT_TEXT')).text, '只在川麻桌');
  assert(!b.log.some((m) => ['SKILLS', 'CHAT_TEXT', 'SCORES_UPDATE'].includes(m.type)));
  assert(!a.log.some((m) => m.type === 'TILES_UPDATE'));
  a.send('NEXT_ROUND_REQUEST');
  winner.send('NEXT_ROUND_CONFIRM', { proposalId: (await winner.receive('NEXT_ROUND_PROGRESS')).proposalId });
  const next = await a.receive('TABLE_STATE');
  assert.equal(next.tiles.length, 108);
  assert.equal(next.skills.dealt, false);
  assert.equal(next.skills.initialCount, 8);
  assert.equal(next.roundNumber, 2);
  assert(!b.log.some((m) => m.type === 'NEXT_ROUND_PROGRESS' || m.type === 'TABLE_STATE'));
  const again = await peer();
  assert.equal((await join(again, code, first)).roundNumber, 2);
  again.send('LEAVE');
  await again.receive('LEAVE_OK');
  loser.send('ROOM_LOOKUP', { code });
  await loser.receive('LOBBY_STATE', (m) => !m.seats[0] && m.seats.filter(Boolean).length === 1);
  reserve(loser, code, 0);
  await join(loser, code, (await loser.receive('RESERVED')).profile);
  for (let n = 3; n <= 8; n++) {
    const p = await peer();
    p.send('ROOM_CREATE', { config: { ...options, initialCount: n, capacity: 4 } });
    const r = (await p.receive('LOBBY_STATE')).room;
    reserve(p, r.code, 0);
    const table = await join(p, r.code, (await p.receive('RESERVED')).profile);
    p.send('SKILL_READY', { epoch: table.skills.epoch });
    assert.equal((await p.receive('SKILLS', (m) => m.dealt)).mine.length, n);
  }
});
test('empty rooms expire after 30 minutes', () => {
  const t = createTable({ code: '123456', skills: false, capacity: 2, mode: 'standard', initialCount: 0 });
  assert(!t.expired(Date.now() + 29 * 60000));
  assert(t.expired(Date.now() + 30 * 60000));
  t.dispose();
});

test('slow game load keeps the credential only while the seat is available', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const table = createTable({
    code: '333333',
    skills: false,
    capacity: 2,
    mode: 'standard',
    initialCount: 0,
  });
  const socket = () => ({
    readyState: WebSocket.OPEN,
    messages: [],
    send(payload) {
      this.messages.push(JSON.parse(payload));
    },
  });
  function hold(seat, avatar) {
    const ui = socket();
    table.reserve(ui, { seat, avatar, name: '玩家' });
    return ui.messages[0].profile;
  }
  const old = hold(0, '🐼'),
    valid = hold(1, '🐻');
  assert(table.full());
  t.mock.timers.tick(45001);
  assert(!table.full());
  const fresh = hold(0, '🐼');
  const join = (profile) => {
    const ws = socket();
    table.handleMessage(ws, { type: 'JOIN', ...profile });
    return ws.messages[0].type;
  };
  assert.equal(join(old), 'ERROR');
  assert.equal(join(valid), 'JOIN_OK');
  assert.equal(join(fresh), 'JOIN_OK');
  assert(table.full());
  table.dispose();
});
