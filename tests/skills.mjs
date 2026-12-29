// Run with node tests/skills.mjs. Uses a fresh local server and four real clients.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { cards } from '../public/assets/skills/catalog.js';
import { handPosition } from '../public/src/tile-placement.js';
const port = 24000 + Math.floor(Math.random() * 13000);
const child = spawn(process.execPath, ['server.js'], {
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const peers = [];
async function until(fn, reason, timeout = 3000) {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeout) throw Error(reason);
    await pause(8);
  }
}
async function join(s) {
  const socket = new WebSocket('ws://127.0.0.1:' + port + '/ws');
  const p = {
    s,
    socket,
    map: new Map(),
    messages: [],
    send(type, fields = {}) {
      socket.send(JSON.stringify({ type, epoch: p.state?.epoch, ...fields }));
    },
  };
  socket.on('message', (raw) => {
    let m = JSON.parse(raw);
    if (m.type === 'JOIN_OK') m = m.snapshot;
    if (m.type === 'TABLE_STATE') {
      p.state = m.skills;
      p.map.clear();
    }
    if (m.type === 'SKILLS') p.state = m;
    for (const t of m.tiles || []) p.map.set(t.id, t);
    p.messages.push(m);
  });
  await once(socket, 'open');
  p.send('JOIN', { seat: s, name: '玩家' + s, avatar: ['🐼', '🐻', '🐱', '🐸'][s], sessionId: 'user-' + s });
  await until(() => p.state, 'join');
  return p;
}
function hand(p) {
  return [...p.map.values()]
    .filter((t) => t.handSeat === p.s)
    .sort((a, b) => a.position.x - b.position.x || a.position.z - b.position.z)
    .map((t) => t.id);
}
async function grab(p, id) {
  p.send('GRAB_TILE', { tileId: id });
  await until(() => p.map.get(id).heldBy === p.s, 'grab ' + id);
}
async function drop(p, id, s) {
  const pos = s == null ? { x: 1, z: 1 } : handPosition(s, 0, 1);
  p.send('RELEASE_TILE', { tileId: id, yaw: 0, position: pos, faceUp: true });
  await until(() => p.map.get(id).heldBy === null, 'release ' + id);
  assert.equal(p.map.get(id).handSeat, s);
}
async function reject(p, type, fields = {}) {
  const n = p.messages.length;
  p.send(type, fields);
  await until(
    () => p.messages.slice(n).some((m) => m.type === 'ACTION_REJECTED' && m.action === type),
    'reject ' + type,
  );
}
async function next() {
  const n = peers[0].messages.length;
  peers[0].send('NEXT_ROUND_REQUEST');
  const proposal = () => peers[0].messages.slice(n).find((m) => m.type === 'NEXT_ROUND_PROGRESS');
  await until(proposal, 'proposal');
  for (const p of peers.slice(1)) p.send('NEXT_ROUND_CONFIRM', { proposalId: proposal().proposalId });
  await until(() => peers.every((p) => !p.state.dealt), 'reset');
  for (const p of peers) assert(![...p.map.values()].some((t) => t.crystal));
}
async function phase(name, timeout) {
  await until(() => peers.every((p) => (p.state.active?.phase ?? null) === name), 'phase ' + name, timeout);
}
try {
  await once(child.stdout, 'data');
  for (let s = 0; s < 4; s++) peers.push(await join(s));
  const all = new Set();
  for (let attempt = 0; attempt < 20 && all.size < 4; attempt++) {
    if (attempt) await next();
    for (const p of peers.slice(0, 3)) p.send('SKILL_READY');
    await reject(peers[0], 'GRAB_TILE', { tileId: 'tile-001' });
    peers[3].send('SKILL_READY');
    await until(() => peers.every((p) => p.state.dealt), 'deal');
    const deck = peers.flatMap((p) => p.state.mine);
    for (const c of cards) assert(deck.filter((x) => x === c.id).length <= c.copies);
    for (const p of peers) {
      assert.equal(p.state.mine.length, 6);
      assert.deepEqual(
        p.state.mine,
        p.state.mine.toSorted((a, b) => a - b),
      );
      assert.deepEqual(p.state.counts, [6, 6, 6, 6]);
      for (let i = 1; i <= 5; i++) {
        const id = 'tile-' + String(10 * p.s + i).padStart(3, '0');
        await grab(p, id);
        await drop(p, id, p.s);
      }
    }
    await reject(peers[1], 'GRAB_TILE', { tileId: hand(peers[0])[0] });
    await grab(peers[1], 'tile-105');
    await reject(peers[1], 'RELEASE_TILE', {
      tileId: 'tile-105',
      position: handPosition(0, 0, 1),
      yaw: 0,
      faceUp: true,
    });
    peers[1].send('CANCEL_GRAB', { tileId: 'tile-105' });
    for (const id of [0, 1, 2, 3]) {
      const p = peers.find((x) => x.state.mine.includes(id));
      if (!p || all.has(id)) continue;
      const b = peers[(p.s + 1) % 4],
        by = peers[(p.s + 2) % 4];
      const original = hand(b),
        count = p.state.mine.length;
      await grab(b, original[1]);
      await grab(b, original[3]);
      p.send('SKILL_PLAY', { card: id });
      await phase('choose');
      assert.deepEqual(hand(b), original);
      assert.equal(p.state.mine.length, count - 1);
      assert.equal(by.state.counts[p.s], count - 1);
      await reject(by, 'GRAB_TILE', { tileId: 'tile-130' });
      await reject(b, 'REVEAL_HAND');
      for (const type of [
        'ROLL_DICE',
        'TOGGLE_DEALER',
        'PLAYER_ACTION',
        'SCORE_CHANGE',
        'NEXT_ROUND_REQUEST',
      ])
        await reject(by, type);
      by.send('SKILL_PLAY', { card: by.state.mine[0] });
      for (const player of peers) {
        for (const type of ['REVEAL_HAND', 'SORT_HAND', 'SHUFFLE_HAND']) await reject(player, type);
      }
      assert.deepEqual(hand(b), original);
      p.send('SKILL_CONFIRM', { target: b.s });
      if (id < 2) {
        await phase('point');
        const clicked = hand(b).at(-1),
          give = hand(p)[0];
        await reject(p, 'GRAB_TILE', { tileId: clicked });
        p.send('SKILL_POINT', { tileId: clicked });
        if (id === 0) p.send('SKILL_CONFIRM', { tileId: clicked });
        await phase('act');
        const take = p.state.active.picked;
        assert(original.includes(take));
        await until(() => p.map.get(take).heldBy === p.s, 'blind draw');
        await reject(p, 'CANCEL_GRAB', { tileId: take });
        await reject(p, 'CANCEL_GRABS', { tileIds: [take] });
        assert.equal(p.map.get(take).heldBy, p.s);
        await reject(p, 'REVEAL_HAND');
        await reject(p, 'GRAB_TILE', { tileId: hand(by)[0] });
        await reject(p, 'GRAB_TILE', { tileId: hand(b)[0] });
        await drop(p, take, id === 0 ? p.s : null);
        if (!id) {
          await grab(p, give);
          await drop(p, give, b.s);
        }
        p.send('SKILL_CONFIRM');
        if (id === 1) {
          await phase('draw');
          await reject(p, 'GRAB_TILE', { tileId: 'tile-125' });
          await reject(b, 'GRAB_TILE', { tileId: hand(by)[0] });
          await grab(b, 'tile-124');
          await reject(b, 'CANCEL_GRABS', { tileIds: ['tile-124'] });
          await drop(b, 'tile-124', b.s);
          b.send('SKILL_CONFIRM');
        }
      }
      if (id === 2) {
        await phase('point');
        const ids = hand(b);
        p.send('SKILL_POINT', { tileId: ids[0] });
        p.send('SKILL_CONFIRM', { tileId: ids[0] });
        await phase(null);
        const opened = ids.filter((id) => p.map.get(id).publicFace);
        assert.equal(opened.length, 1);
        const [picked] = opened;
        assert(peers.every((x) => x.map.get(picked).crystal && !x.map.get(picked).concealed));
        await grab(b, picked);
        await drop(b, picked, null);
        await grab(by, picked);
        await drop(by, picked, by.s);
        assert(p.map.get(picked).crystal);
      }
      await phase(null);
      if (id === 3) {
        const shown = hand(b).filter((x) => p.map.get(x).openUntil);
        assert.equal(shown.length, Math.ceil(hand(b).length / 2));
        assert(
          peers.every((player) =>
            shown.every((x) => player.map.get(x).openSeat === b.s && player.map.get(x).crystal),
          ),
        );
        assert(shown.every((x) => p.map.get(x).afterReveal.concealed || p.map.get(x).publicFace));
        assert(shown.every((x) => !b.map.get(x).afterReveal.concealed));
        await until(() => shown.every((x) => !p.map.get(x).openUntil), '30s expiry', 32000);
        assert(shown.every((x) => p.map.get(x).publicFace || p.map.get(x).concealed));
      }
      const unblocked = hand(p)[0];
      await grab(p, unblocked);
      p.send('CANCEL_GRABS', { tileIds: [unblocked] });
      await until(() => p.map.get(unblocked).heldBy === null, 'cancel after action');
      const m = p.messages.length;
      p.send('SHUFFLE_HAND');
      p.send('SORT_HAND');
      await until(() => p.messages.slice(m).some((r) => r.type === 'HAND_SORTED'), 'sort after action');
      all.add(id);
      console.log('OK', cards[id].name);
    }
  }
  assert.equal(all.size, 4);
  await next();
  console.log('OK four seats, permissions, rollback, shuffle, reveal expiry and new round');
} finally {
  for (const p of peers) p.socket.terminate();
  child.kill();
}
