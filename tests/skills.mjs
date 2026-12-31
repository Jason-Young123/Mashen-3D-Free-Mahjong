// Run with node tests/skills.mjs. Uses a fresh local server and four real clients.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { cards, faceId, skillHand } from '../public/assets/skills/catalog.js';
import { handPosition } from '../public/src/tile-placement.js';
const port = 24000 + Math.floor(Math.random() * 13000);
const child = spawn(process.execPath, ['server.js'], {
  env: { ...process.env, NODE_ENV: 'test', MASHEN_TEST_EAST: '1', PORT: String(port) },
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
let code;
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
  if (code) p.send('ROOM_LOOKUP', { code });
  else p.send('ROOM_CREATE', { config: { mode: 'standard', skills: true, initialCount: 6, capacity: 4 } });
  await until(() => p.messages.some((m) => m.type === 'LOBBY_STATE'), 'room');
  code = p.messages.find((m) => m.type === 'LOBBY_STATE').room.code;
  p.send('ROOM_RESERVE', { code, seat: s, name: '玩家' + s, avatar: ['🐼', '🐻', '🐱', '🐸'][s] });
  await until(() => p.messages.some((m) => m.type === 'RESERVED'), 'seat');
  p.send('JOIN', { code, ...p.messages.find((m) => m.type === 'RESERVED').profile });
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
  const [a, b, c, d] = peers;
  const ready = async () => {
    for (const p of peers) p.send('SKILL_READY');
    await until(() => peers.every((p) => p.state.dealt), 'deal');
    assert.deepEqual(
      peers.map((p) => p.state.mine.length),
      [20, 6, 6, 6],
    );
    for (const p of peers) assert(p.state.mine.filter((i) => i === 7).length <= 1);
    assert.equal(new Set(a.state.mine).size, 20);
  };
  const play = async (id, name) => {
    a.send('SKILL_PLAY', { card: id });
    await phase(name);
    assert.equal(a.state.active.card, id);
    console.log('OK', cards[id].name, name);
  };
  const confirm = async (data = {}, name = null, p = a) => {
    p.send('SKILL_CONFIRM', data);
    await phase(name);
  };
  const fill = async () => {
    for (const p of peers) {
      const ids = [...p.map.values()]
        .filter((t) => t.area === 'wall' && t.layer === 1)
        .slice(p.s * 5, p.s * 5 + 4)
        .map((t) => t.id);
      for (const id of ids) {
        await grab(p, id);
        await drop(p, id, p.s);
      }
    }
    await until(() => peers.every((p) => hand(p).length === 4), 'hands');
  };
  const check = () => {
    for (const p of peers) {
      const list = [...p.map.values()];
      const stacks = list.filter((t) => t.area === 'wall').map((t) => t.wallSlot);
      assert.equal(stacks.length, new Set(stacks).size);
      assert.equal(list.length, 136);
      assert(list.every((t) => t.heldBy == null));
      assert.equal(hand(p).length, 4);
      assert(!list.some((t) => t.concealed && (t.wild || t.type !== 'unknown' || t.originalValue)));
    }
  };
  const top = () => [...a.map.values()].find((t) => t.area === 'wall' && t.layer === 1).id;
  await ready();
  await play(8, 'query');
  await confirm({ index: 0 }, 'report');
  assert.deepEqual(
    a.state.answer.rows.map((r) => r.answer),
    ['/', '/', '/', '有'],
  );
  assert(!b.state.answer);
  await confirm();
  await fill();
  check();
  const held = hand(c)[1];
  await grab(c, held);
  await play(9, 'query');
  check();
  await reject(c, 'GRAB_TILE', { tileId: held });
  for (const op of [
    'SORT_HAND',
    'SHUFFLE_HAND',
    'REVEAL_HAND',
    'NEXT_ROUND_REQUEST',
    'ROLL_DICE',
    'TOGGLE_DEALER',
  ])
    await reject(b, op);
  for (const action of ['chi', 'penggang', 'hu']) await reject(b, 'PLAYER_ACTION', { action });
  const beforeEdit = d.messages.length;
  b.send('SCORE_CHANGE', { mode: 'delta', value: 1 });
  await until(
    () => d.messages.slice(beforeEdit).some((m) => m.type === 'SCORES_UPDATE' && m.scores[1] === 1),
    'score during skill',
  );
  assert.equal(b.state.active.phase, 'query');
  await confirm({ index: 1 }, 'report');
  assert(!b.state.answer);
  await confirm();
  await play(16, 'report');
  assert(!d.state.answer);
  await confirm();
  await play(17, 'report');
  const queryFaces = skillHand(
    17,
    hand(a).map((id) => a.map.get(id)),
  ).map(faceId);
  assert.deepEqual(a.state.answer.faces, queryFaces);
  assert.equal(a.state.answer.risk.length, queryFaces.length);
  await confirm();
  const focus = async (msg, n, p = a) => {
    p.send('SKILL_FOCUS', msg);
    await until(() => peers.every((peer) => peer.state.active?.focus?.length === n), 'public focus ' + n);
    peers.forEach((peer) => assert.deepEqual(peer.state.active.focus, a.state.active.focus));
  };
  await play(10, 'head');
  await focus({ head: top(), direction: 1 }, 4);
  await confirm({ head: top(), direction: 1 }, 'reorder');
  assert.equal(a.state.preview.length, 4);
  assert(!b.state.preview);
  assert(peers.every((p) => p.state.active.focus.length === 4));
  await confirm({ order: [2, 1, 0, 3] });
  check();
  await play(11, 'stars');
  assert.equal([...a.map.values()].filter((t) => t.crystal).length, 5);
  assert(![...b.map.values()].some((t) => t.crystal));
  await phase(null, 4000);
  await play(6, 'select');
  const header = [...a.map.values()].find((t) => t.area === 'wall' && t.wallSlot === 0);
  await focus({ head: header.id, direction: 1 }, 2);
  const predicted = a.state.active.focus[1];
  assert.equal(a.map.get(predicted).layer, 1);
  const sent = hand(a)[0];
  await confirm({ head: header.id, direction: 1, ids: [sent] });
  assert(hand(a).includes(predicted));
  assert.equal(a.map.get(sent).wallSlot, 17);
  assert.equal(a.map.get(header.id).wallSlot, 0);
  check();
  await play(14, 'select');
  const slot = top();
  await focus({ head: slot, slot }, 1);
  await confirm({ head: slot, slot, ids: hand(a).slice(0, 1) });
  check();
  await play(4, 'select');
  const ids = hand(a).slice(0, 3);
  await confirm({ ids }, 'discard');
  assert(hand(a).length === 1 && ids.every((id) => peers.every((p) => p.map.get(id).safeDiscard)));
  a.send('SKILL_CANCEL');
  await phase('draw');
  await focus({ head: top(), direction: 1 }, 3);
  await confirm({ head: top(), direction: 1 });
  check();
  assert(ids.every((id) => a.map.get(id).safeDiscard));
  assert(!('noWin' in a.state));
  const beforeHu = b.messages.length;
  a.send('PLAYER_ACTION', { action: 'hu', selfDraw: true });
  await until(
    () => b.messages.slice(beforeHu).some((m) => m.type === 'PLAYER_ACTION' && m.action === 'self'),
    'hu after skill',
  );
  await reject(b, 'PLAYER_ACTION', { action: 'hu' });
  await grab(c, ids[1]);
  assert(c.map.get(ids[1]).safeDiscard);
  await drop(c, ids[1], null);
  await until(
    () => peers.every((p) => p.map.get(ids[1]).area === 'table' && p.map.get(ids[1]).position.x === 1),
    'marked discard moved',
  );
  assert(peers.every((p) => p.map.get(ids[1]).safeDiscard && p.state.safe));
  await grab(c, ids[1]);
  c.send('CANCEL_GRAB', { tileId: ids[1] });
  await until(
    () => peers.every((p) => p.map.get(ids[1]).area === 'table' && p.map.get(ids[1]).safeDiscard),
    'undo restores seal',
  );
  await play(5, 'select');
  await confirm({ ids: hand(a).slice(0, 1) }, 'discard');
  await phase('draw');
  await focus({ river: ids[1] }, 1);
  await confirm({ river: ids[1] });
  assert(peers.every((p) => !p.map.get(ids[1]).safeDiscard));
  check();
  assert(hand(a).includes(ids[1]));
  await play(0, 'choose');
  await confirm({ target: 1 }, 'pick');
  await confirm({ tileId: hand(b)[0] }, 'give');
  assert(Number.isInteger(a.state.drawn) && b.state.drawn == null);
  await confirm({ ids: hand(a).slice(0, 1) });
  check();
  await play(1, 'choose');
  const beforeBridge = hand(b);
  await confirm({ target: 1 }, 'pick');
  await confirm({ tileId: hand(b)[1] }, 'discard');
  const away = beforeBridge.find((id) => !hand(b).includes(id));
  assert.equal(hand(b).length, 3);
  assert(peers.every((p) => p.map.get(away).safeDiscard && p.map.get(away).riverSeat === 1));
  await phase('draw');
  const chosen = a.state.drawn;
  const others = [b, c, d];
  assert(Number.isInteger(chosen) && others.every((p) => p.state.drawn == null));
  await confirm({ head: top() }, null, b);
  const removed = beforeBridge.find((id) => !hand(b).includes(id));
  assert.equal(faceId(a.map.get(removed)), chosen);
  assert.equal(a.state.result.face, chosen);
  assert(peers.every((p) => p.state.outcome?.actor === 0 && !p.state.outcome.cancelled));
  assert(others.every((p) => !p.state.result));
  check();
  await grab(c, away);
  await drop(c, away, c.s);
  await until(
    () => peers.every((p) => p.map.get(away).handSeat === c.s && !p.map.get(away).safeDiscard),
    'mark removed on hand entry',
  );
  await grab(c, away);
  await drop(c, away, null);
  assert(!c.map.get(away).safeDiscard);
  await play(2, 'choose');
  await confirm({ target: 1 });
  const opened = hand(b).find((id) => b.map.get(id).publicFace);
  assert.equal(a.state.result.face, faceId(b.map.get(opened)));
  assert(others.every((p) => !p.state.result && p.state.flash?.target === 1));
  await play(3, 'choose');
  await confirm({ target: 2 });
  assert.equal(hand(c).filter((k) => c.map.get(k).openUntil).length, 2);
  await play(13, 'swap');
  const all = peers.map((p) => hand(p).slice(0, 1 + (p.s % 2)));
  peers.forEach((p, i) => p.send('SKILL_CONFIRM', { ids: all[i] }));
  await phase('shuffle');
  await phase(null);
  check();
  peers.forEach((p, i) => assert(all[i].every((k) => !hand(p).includes(k))));
  await play(18, 'draft');
  assert(!b.state.draft && a.state.draft.length === 3 && !a.state.draft.includes(7));
  const kept = a.state.draft[1];
  await confirm({ index: 1 }, 'delivery');
  assert.deepEqual(a.state.gained, [kept]);
  assert(others.every((p) => !p.state.gained));
  await phase(null);
  assert(a.state.mine.includes(kept));
  await play(19, 'gain');
  assert(!a.state.gained.includes(7) && !c.state.gained);
  const oldCount = a.state.mine.length;
  await phase('delivery', 5000);
  assert(peers.every((p) => p.state.counts[0] === oldCount));
  assert(others.every((p) => !p.state.gained));
  await phase(null);
  assert(peers.every((p) => p.state.counts[0] === oldCount + 2));
  await play(12, 'rules');
  await confirm({ choices: [2, 3, 5] }, 'spin');
  await phase(null, 6000);
  assert(peers.every((p) => p.state.effect === a.state.effect));
  const id = hand(a).find((k) => !a.map.get(k).crystal),
    counts = () => b.messages.filter((m) => m.waitRemainingCounts).at(-1).waitRemainingCounts,
    before = counts();
  await play(15, 'select');
  await confirm({ ids: [id] });
  check();
  assert(a.map.get(id).wild && c.state.wild && !b.map.get(id).wild);
  assert.deepEqual(counts(), before);
  assert.equal(a.state.played[0].length, 19);
  a.send('SKILL_PLAY', { card: 7 });
  await pause(120);
  assert(!a.state.active);
  await next();
  await ready();
  await fill();
  await play(7, 'allin');
  assert(hand(a).every((id) => b.map.get(id).allin && b.map.get(id).crystal));
  await phase(null, 4000);
  assert(peers.every((p) => p.state.allin[0] && !p.state.wild));
  a.send('REVEAL_HAND');
  await until(() => !hand(a).length, 'allin reveal');
  await next();
  assert(!a.state.allin[0] && !a.state.played.flat().length);
  console.log('OK 20 cards / privacy / handoff / protected discards / table reset');
} finally {
  for (const p of peers) p.socket.close();
  child.kill();
}
