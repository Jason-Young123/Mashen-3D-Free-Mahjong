// Run with node tests/skills.mjs. Uses a fresh local server and four real clients.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { faceId, suits, suitRange } from '../public/assets/skills/catalog.js';
import { wallPositions } from '../public/src/wall-placement.js';
import { handPosition } from '../public/src/tile-placement.js';
const port = 24000 + Math.floor(Math.random() * 13000);
const child = spawn(process.execPath, ['--import', './tests/deck.mjs', 'server.js'], {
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
  for (let i = 0; i < 4; i++) peers.push(await join(i));
  const [a, b, c, d] = peers;
  for (const p of peers) p.send('SKILL_READY');
  await until(() => peers.every((p) => p.state.dealt), 'deal');
  assert.deepEqual(a.state.mine, [0, 8, 9, 10, 11, 12]);
  assert([...a.map.values()].every((t) => t.concealed && t.value === '?'));
  function play(p, card) {
    p.send('SKILL_PLAY', { card });
  }
  const confirm = (p, fields = {}) => p.send('SKILL_CONFIRM', fields);
  play(a, 8);
  await until(() => a.messages.some((m) => m.type === 'NOTICE'), 'ineligible');
  assert.equal(a.state.mine.length, 6);
  for (let i = 1; i <= 6; i++) {
    const id = 'tile-00' + i;
    await grab(b, id);
    await drop(b, id, b.s);
  }
  for (let i = 1; i <= 3; i++) {
    const id = 'tile-01' + i;
    await grab(c, id);
    await drop(c, id, c.s);
  }
  const ref = b.map.get(hand(b)[0]);
  for (const card of [8, 9]) {
    play(a, card);
    await phase('query');
    const end = a.state.active.deadline;
    assert.equal(end, undefined);
    confirm(a, { index: card === 8 ? faceId(ref) : suits.indexOf(ref.type) });
    await phase('report');
    assert(peers.every((p) => p.state.active.deadline === end));
    const r = a.state.answer;
    assert.equal(r.card, card);
    assert.equal(
      r.rows[0].answer,
      card === 8 ? '有' : suitRange(hand(b).filter((id) => b.map.get(id).type === ref.type).length),
    );
    assert.equal(r.rows[1].answer, '？');
    assert.equal(r.rows[2].answer, '？');
    assert(peers.slice(1).every((p) => !p.messages.some((m) => m.answer || m.active?.answer)));
    await reject(b, 'GRAB_TILE', { tileId: hand(b)[0] });
    a.send('SKILL_CLOSE');
    await phase(null);
    assert.equal(a.state.answer, undefined);
  }
  console.log('OK private queries, insufficient hand, ineligible player');
  play(a, 10);
  await phase('head');
  assert(peers.every((p) => !p.state.preview));
  confirm(a, { head: 'tile-021', direction: 1 });
  await phase('reorder');
  assert.equal(a.state.preview.length, 4);
  for (const p of [b, c, d]) assert(!p.state.preview);
  const ids = ['tile-021', 'tile-022', 'tile-023', 'tile-024'];
  const slots = ids.map((i) => a.map.get(i).wallSlot);
  confirm(a, { order: [0, 0, 1, 2] });
  await pause(40);
  assert.equal(a.state.active.phase, 'reorder');
  confirm(a, { order: [3, 0, 1, 2] });
  await phase(null);
  for (const p of peers) {
    assert.deepEqual(
      ids.map((i) => p.map.get(i).wallSlot),
      [slots[1], slots[2], slots[3], slots[0]],
    );
    assert(ids.every((i) => p.map.get(i).concealed));
  }
  const faces = a.messages.find((m) => m.preview).preview;
  for (let i = 0; i < 4; i++) {
    await grab(a, ids[i]);
    assert.equal(faceId(a.map.get(ids[i])), faces[i]);
    await drop(a, ids[i], null);
  }
  console.log('OK private preview and physical reordering');
  const previous = new Map(a.map);
  play(a, 11);
  await phase('stars');
  const stars = [...a.map.values()].filter((t) => t.crystal).map((t) => t.id);
  assert.equal(stars.length, 5);
  const beforeStars = stars.map((i) => previous.get(i));
  const starsEpoch = a.state.epoch;
  confirm(a);
  await pause(60);
  assert.equal(a.state.active.phase, 'stars');
  await phase(null, 4200);
  await reject(a, 'GRAB_TILE', { tileId: stars[4], epoch: starsEpoch });
  for (const peer of peers) {
    stars.forEach((id, i) => {
      const t = peer.map.get(id);
      assert.equal(t.heldBy, null);
      assert.equal(t.area, 'wall');
      assert.equal(t.faceUp, false);
      assert.equal(t.standing, false);
      assert.deepEqual(t.position, beforeStars[i].position);
      assert.equal(t.yaw, beforeStars[i].yaw);
    });
  }
  assert(stars.every((i) => a.map.get(i).crystal));
  for (const p of [b, c, d]) assert(stars.every((i) => p.map.get(i).concealed && !p.map.get(i).crystal));
  const safe = stars.find((x) => !['tile-040', 'tile-041', 'tile-036', 'tile-052'].includes(x));
  const other = stars.find((id) => id !== safe);
  await grab(d, other);
  d.send('CANCEL_GRAB', { tileId: other });
  await until(() => a.map.get(other).area === 'wall' && !a.map.get(other).crystal, 'first departure');
  await grab(a, safe);
  await drop(a, safe, a.s);
  assert(!a.map.get(safe).crystal);
  console.log('OK five private marks and first departure');
  // Green manual windows allow only the caster to manipulate the table.
  for (const card of [4, 5]) {
    await grab(b, 'tile-040');
    play(c, card);
    await phase('manual');
    assert.equal(b.map.get('tile-040').area, 'wall');
    assert.equal(c.state.active.deadline, undefined);
    await reject(a, 'GRAB_TILE', { tileId: 'tile-040' });
    await reject(c, 'GRAB_TILE', { tileId: hand(b)[0] });
    const draw = card === 4 ? 'tile-041' : ids[0];
    await grab(c, draw);
    await drop(c, draw, c.s);
    confirm(c);
    await phase(null);
  }
  console.log('OK green manual windows, rollback and hand privacy');
  const give = hand(c)[0],
    head = wallPositions()[3];
  play(c, 6);
  await phase('manual');
  assert.equal(c.state.active.deadline, undefined);
  await reject(d, 'GRAB_TILE', { tileId: 'tile-040' });
  await reject(c, 'GRAB_TILE', { tileId: hand(b)[0] });
  await grab(c, give);
  c.send('RELEASE_TILE', {
    tileId: give,
    yaw: head.yaw,
    position: head.position,
    faceUp: false,
    wallSlots: [3],
  });
  await until(() => peers.every((p) => p.map.get(give).area === 'wall'), 'free hand to wall');
  assert.equal(c.map.get(give).wallSlot, 3);
  assert(peers.every((p) => p.map.get(give).concealed));
  await grab(c, 'tile-036');
  await drop(c, 'tile-036', c.s);
  confirm(c);
  await phase(null);
  assert(hand(c).includes('tile-036'));
  console.log('OK free manual wall return and draw');
  const before = hand(c);
  assert(before.length > 0);
  await grab(c, before[0]);
  play(c, 7);
  await phase('allin');
  assert.equal(c.state.active.deadline, undefined);
  assert.equal(hand(c).length, 0);
  assert(c.messages.some((m) => m.type === 'HAND_REVEALED' && m.count === before.length));
  await reject(c, 'GRAB_TILE', { tileId: before[0] });
  confirm(c);
  await pause(60);
  assert.equal(c.state.active.phase, 'allin');
  await phase(null, 4000);
  const flat = (p, i) => {
    const t = p.map.get(i);
    return (
      t.area === 'table' &&
      t.handSeat === null &&
      !t.standing &&
      t.faceUp &&
      t.heldBy === null &&
      !t.crystal &&
      !t.concealed &&
      !t.publicFace
    );
  };
  assert(peers.every((p) => before.every((i) => flat(p, i))));
  await grab(c, before[0]);
  await drop(c, before[0], c.s);
  assert(b.map.get(before[0]).concealed);
  c.send('REVEAL_HAND');
  await until(() => peers.every((p) => flat(p, before[0])), 'normal reveal');
  console.log('OK allin matches reveal button, 3s lock, no permanent exposure');
  for (const [player, choices] of [
    [a, [0, 1, 2]],
    [b, [8, 9, 10]],
  ]) {
    play(player, 12);
    await phase('rules');
    assert.equal(player.state.active.deadline, undefined);
    confirm(player, { choices: [1, 1, 2] });
    await pause(60);
    assert.equal(a.state.active.phase, 'rules');
    confirm(player, { choices });
    await phase('spin');
    const { turnDegrees, winner } = player.state.active;
    assert(Math.abs(turnDegrees - (2160 - winner * 120)) <= 59.5);
    const target = choices[winner];
    for (const p of peers) assert.deepEqual(p.state.active, player.state.active);
    await reject(c, 'GRAB_TILE', { tileId: 'tile-105' });
    await phase(null, 6500);
    assert(peers.every((p) => p.state.effect === target));
  }
  // A new pair replaces the removed slots formerly occupied by tiles 005/022.
  const [bottom, top] = hand(b);
  const pos = wallPositions()[4].position;
  const stale = before[0];
  await grab(d, stale);
  await grab(b, bottom);
  await grab(b, top);
  const pair = {
    anchor: pos,
    wallSlots: [4, 21],
    tiles: [bottom, top].map((tileId, i) => ({ tileId, position: pos, yaw: 1, faceUp: i === 1 })),
  };
  await reject(b, 'RELEASE_TILES', { ...pair, wallSlots: [4, 4] });
  assert([bottom, top].every((id) => b.map.get(id).heldBy === b.s));
  b.send('RELEASE_TILES', pair);
  await until(
    () => peers.every((p) => [bottom, top].every((id) => p.map.get(id).area === 'wall')),
    'pair return',
  );
  for (const p of peers) {
    const low = p.map.get(bottom),
      high = p.map.get(top);
    assert.equal(low.wallSlot, 4);
    assert.equal(high.wallSlot, 21);
    assert.equal(low.value, '?');
    assert.equal(high.concealed, false);
    assert.deepEqual(high.position, wallPositions()[21].position);
    const members = [...p.map.values()].filter((t) => t.area === 'wall');
    assert.equal(new Set(members.map((t) => t.wallSlot)).size, members.length);
  }
  await reject(d, 'RELEASE_TILE', { tileId: stale, wallSlots: [4], yaw: 0, position: pos, faceUp: false });
  assert.equal(d.map.get(stale).heldBy, d.s);
  d.send('CANCEL_GRAB', { tileId: stale });
  await until(() => d.map.get(stale).area === 'table', 'cancel stale return');
  play(b, 10);
  await phase('head');
  confirm(b, { head: top, direction: 1 });
  await phase('reorder');
  assert.equal(b.state.preview[0], faceId(b.map.get(top)));
  assert(!a.state.preview);
  confirm(b, { order: [0, 1, 2, 3] });
  await phase(null);
  console.log('OK mixed returns, slot contention, four-seat visibility and returned head');
  await next();
  assert(peers.every((p) => p.state.effect === null));
  console.log('OK shared wheel, replacement and reset');
} finally {
  for (const p of peers) p.socket.terminate();
  child.kill();
}
