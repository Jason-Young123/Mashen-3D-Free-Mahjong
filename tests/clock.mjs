import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSkills } from '../public/assets/skills/round.js';
import { canMove, canAccess, cards, suitRange } from '../public/assets/skills/catalog.js';

test('deck, simultaneous play, manual choices, handoff, disconnect and reveal overlap', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const members = [0, 1, 2, 3],
    hand = () => [0, 1, 2, 3, 4],
    tiles = hand().map(() => ({ revision: 0 }));
  const game = createSkills({
    online: () => members,
    hand,
    restoredSize: () => hand().length,
    tile: (i) => tiles[i],
    shuffle: (v) => v,
    restore() {},
    pickup() {},
    publish() {},
    updateTiles() {},
    notice() {},
  });
  const send = (s, type, fields = {}) =>
    game.handle(s, { type: 'SKILL_' + type, epoch: game.state.epoch, ...fields });
  const play = (s, card) => send(s, 'PLAY', { card });
  const tick = (n) => t.mock.timers.tick(n);
  game.reset();
  assert.equal(cards.length, 13);
  assert.equal(
    cards.reduce((n, c) => n + c.copies, 0),
    44,
  );
  for (const s of members) send(s, 'READY');
  play(0, 0);
  play(1, 1);
  assert.equal(game.state.active.actor, 0);
  const hold = (phase) => {
    tick(120000);
    assert.equal(game.state.active.phase, phase);
    assert.equal(game.state.active.deadline, undefined);
  };
  hold('choose');
  send(0, 'CONFIRM', { target: 1 });
  hold('point');
  send(0, 'POINT', { tileId: 0 });
  hold('point');
  send(0, 'CONFIRM', { tileId: 0 });
  hold('act');
  assert(canAccess(game.state, 0, 1));
  assert(!canAccess(game.state, 0, 2));
  send(0, 'CONFIRM');
  assert.equal(game.state.active, null);
  play(0, 1);
  send(0, 'CONFIRM', { target: 2 });
  hold('point');
  send(0, 'POINT', { tileId: 1 });
  hold('act');
  send(0, 'CONFIRM');
  assert(canMove(game.state, 2));
  assert(!canMove(game.state, 0));
  send(0, 'CONFIRM');
  hold('draw');
  send(2, 'CONFIRM');
  assert.equal(game.state.active, null);
  play(1, 2);
  hold('choose');
  send(1, 'CONFIRM', { target: 0 });
  hold('point');
  send(1, 'CONFIRM', { tileId: 0 });
  assert(!game.state.active);
  play(1, 3);
  send(1, 'CONFIRM', { target: 0 });
  tick(10000);
  play(1, 3);
  send(1, 'CONFIRM', { target: 0 });
  tick(10000);
  assert.equal(tiles.filter((t) => t.openUntil).length, 3);
  tick(20000);
  assert.equal(tiles.filter((t) => t.openUntil).length, 0);
  assert(tiles[0].publicFace);
  play(0, 0);
  send(0, 'CONFIRM', { target: 3 });
  members.pop();
  game.refresh(3);
  assert(!game.state.active);
  game.reset();
  assert(!game.state.dealt);
  send(0, 'READY');
  send(1, 'READY');
  members.pop();
  game.refresh(2);
  assert(game.state.dealt);
  members.push(2);
  game.refresh();
  assert.equal(game.snapshot(2).mine.length, 6);
});

test('automatic wheel settlement, reset and wall ordering', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const { wallHead, stacks } = await import('../public/assets/skills/wall.js');
  const groups = stacks(
    Array.from({ length: 136 }, (_, i) => ({
      area: 'wall',
      wallSlot: i,
      id: i,
      layer: Math.floor((i % 34) / 17),
    })),
  );
  assert.deepEqual(
    wallHead(groups, 17, 1).map((t) => t.id),
    [17, 0, 18, 1],
  );
  assert.deepEqual(
    wallHead(groups, 17, -1).map((t) => t.id),
    [17, 0, 67, 50],
  );
  const game = createSkills({
    online: () => [0],
    restore() {},
    shuffle: (v) => (v.length === 44 ? v.reverse() : v),
    publish() {},
    notice() {},
  });
  const send = (type, msg = {}) => game.handle(0, { epoch: game.state.epoch, type: 'SKILL_' + type, ...msg });
  game.reset();
  send('READY');
  send('PLAY', { card: 12 });
  send('RULES', { choices: [2, 3] });
  t.mock.timers.tick(90000);
  assert.equal(game.state.active.phase, 'rules');
  send('RULES', { choices: [0, 5, 8] });
  t.mock.timers.tick(90000);
  assert.equal(game.state.active.phase, 'rules');
  send('CONFIRM', { choices: [0, 5, 8] });
  assert.equal(game.state.active.phase, 'spin');
  t.mock.timers.tick(4999);
  assert.equal(game.state.active.phase, 'spin');
  t.mock.timers.tick(1);
  assert.equal(game.state.effect, 0);
  assert.equal(game.state.active, null);
  send('PLAY', { card: 12 });
  send('CONFIRM', { choices: [3, 5, 6] });
  game.reset();
  t.mock.timers.tick(5000);
  assert.equal(game.state.effect, null);
});

test('green phases wait for the caster, allin runs for three seconds', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 2000 });
  const hand = [0, 1, 2, 3],
    tiles = hand.map(() => ({ revision: 0 }));
  let revealed = null;
  let count = 3,
    river = false;
  const game = createSkills({
    online: () => [0, 1],
    hand: () => hand,
    restoredSize: () => hand.length,
    tile: (i) => tiles[i],
    wall: () => Array(count).fill({}),
    river: () => river,
    revealHand: (seat) => {
      revealed = seat;
    },
    restore() {},
    publish() {},
    notice() {},
    updateTiles() {},
    shuffle: (v) => (v.length === 44 ? [4, 5, 6, 7, 0, 1, ...v.slice(6)] : v),
  });
  game.reset();
  const send = (seat, type, card) =>
    game.handle(seat, { type: 'SKILL_' + type, card, epoch: game.state.epoch });
  send(0, 'READY');
  send(1, 'READY');
  send(0, 'PLAY', 4);
  send(0, 'PLAY', 5);
  assert.equal(game.state.active, null);
  assert.equal(game.snapshot(0).mine.length, 6);
  count = 4;
  river = true;
  for (const [card, duration] of [
    [4, 30000],
    [5, 20000],
    [6, 20000],
    [7, 3000],
  ]) {
    send(0, 'PLAY', card);
    assert.equal(game.state.active.card, card);
    assert.equal(canMove(game.state, 0), card <= 6);
    assert.equal(canMove(game.state, 1), false);
    assert.equal(canAccess(game.state, 0, 1), false);
    assert.equal(game.state.active.deadline, undefined);
    if (card !== 7) t.mock.timers.tick(120000);
    t.mock.timers.tick(duration - 1);
    assert(game.state.active);
    t.mock.timers.tick(1);
    if (card !== 7) {
      send(1, 'CONFIRM');
      assert(game.state.active);
      send(0, 'CONFIRM');
    }
    assert.equal(game.state.active, null);
    assert.equal(canMove(game.state, 1), true);
  }
  assert.deepEqual(game.snapshot(0).mine, [0, 1]);
  assert.equal(revealed, 0);
  assert(tiles.every((t) => !t.publicFace));
});

test('private query and report remain until confirmation', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 5000 });
  const game = createSkills({
    online: () => [0, 1],
    hand: () => [1, 2, 3, 4],
    restoredSize: () => 4,
    tile: () => ({ standing: true, handSeat: 1, type: 'wan', value: 1 }),
    restore() {},
    publish() {},
    notice() {},
    shuffle: (v) => (v.length === 44 ? [8, 9, 8, 9, ...v.slice(4)] : v),
  });
  game.reset();
  const send = (s, type, opts = {}) =>
    game.handle(s, { type: 'SKILL_' + type, epoch: game.state.epoch, ...opts });
  send(0, 'READY');
  send(1, 'READY');
  for (const card of [8, 9]) {
    send(0, 'PLAY', { card });
    const deadline = undefined;
    assert.equal(game.state.active.deadline, deadline);
    t.mock.timers.tick(120000);
    send(0, 'CONFIRM', { index: 0 });
    assert.equal(game.state.active.phase, 'report');
    assert.equal(game.state.active.deadline, deadline);
    assert.equal(game.snapshot(1).answer, undefined);
    assert.equal(game.snapshot(0).answer.rows[0].answer, card === 8 ? '有' : '4–6 张');
    send(1, 'CONFIRM', { index: 1 });
    send(1, 'CLOSE');
    assert.equal(game.snapshot(0).answer.index, 0);
    t.mock.timers.tick(90000);
    assert.equal(canMove(game.state, 1), false);
    assert.equal(game.state.active.phase, 'report');
    send(0, 'CLOSE');
    assert.equal(game.state.active, null);
    assert.equal(game.snapshot(0).answer, undefined);
    assert.equal(canMove(game.state, 1), true);
  }
  const remaining = game.snapshot(0).mine.length;
  send(0, 'PLAY', { card: 8 });
  t.mock.timers.tick(20000);
  assert.equal(game.snapshot(0).mine.length, remaining - 1);
  game.refresh(0);
  assert.equal(game.snapshot(0).mine.length, remaining);
  assert.equal(game.state.active, null);
});

test('suit count boundaries', () => {
  assert.deepEqual([0, 1, 3, 4, 6, 7, 14].map(suitRange), [
    '无（0 张）',
    '1–3 张',
    '1–3 张',
    '4–6 张',
    '4–6 张',
    '7 张及以上',
    '7 张及以上',
  ]);
});

test('every hand position is eligible for both blind draws, independent of click', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const ids = ['one', 'two', 'three', 'four'];
  for (const card of [0, 1])
    for (const click of ids)
      for (const outcome of ids) {
        let actual;
        const game = createSkills({
          online: () => [0, 1],
          hand: () => ids,
          tile: () => ({}),
          restoredSize: () => 4,
          restore() {},
          publish() {},
          notice() {},
          pickup: (_, id) => {
            actual = id;
          },
          shuffle: (v) => (v.length === 44 ? v : [outcome, ...v.filter((x) => x !== outcome)]),
        });
        const send = (seat, type, extra = {}) =>
          game.handle(seat, { type: 'SKILL_' + type, epoch: game.state.epoch, ...extra });
        game.reset();
        send(0, 'READY');
        send(1, 'READY');
        send(0, 'PLAY', { card });
        send(0, 'CONFIRM', { target: 1 });
        send(0, card === 1 ? 'POINT' : 'CONFIRM', { tileId: click });
        assert.equal(actual, outcome);
        assert.equal(game.state.active.picked, outcome);
        assert.deepEqual(ids, ['one', 'two', 'three', 'four']);
        game.reset();
      }
});

test('three blue skills lock visible tiles, isolate blind draws and reject permanent promotion', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  function setup(card, allPermanent = false) {
    const ids = ['public', 'timed', 'left', 'right'];
    const tiles = Object.fromEntries(
      ids.map((id) => [id, { revision: 0, publicFace: allPermanent || id === 'public' }]),
    );
    tiles.timed.openUntil = Date.now() + 1000;
    const game = createSkills({
      online: () => [0, 1],
      hand: () => ids,
      restoredSize: () => ids.length,
      tile: (id) => tiles[id],
      restore() {},
      publish() {},
      notice() {},
      updateTiles() {},
      pickup() {},
      shuffle(v) {
        if (v.length === 44) return v.sort((a, b) => Number(b === card) - Number(a === card));
        // Reverse a known pool to make a non-clicked draw deterministic.
        assert.deepEqual(v, ['left', 'right']);
        return v.reverse();
      },
    });
    const send = (type, fields = {}, seat = 0) =>
      game.handle(seat, { type: 'SKILL_' + type, epoch: game.state.epoch, ...fields });
    game.reset();
    send('READY');
    send('READY', {}, 1);
    send('PLAY', { card });
    send('CONFIRM', { target: 1 });
    return { game, tiles, send };
  }
  for (const card of [0, 1, 2]) {
    for (const id of ['public', 'timed', 'left']) {
      const { game, tiles, send } = setup(card);
      send('POINT', { tileId: id });
      assert.equal(game.state.active.phase, card === 1 ? 'act' : 'point');
      assert(!('pool' in game.snapshot(1).active));
      t.mock.timers.tick(1100);
      if (card !== 1) send('CONFIRM', { tileId: id });
      if (card === 2 && id === 'public') {
        assert.equal(game.state.active.phase, 'point');
        assert(!tiles.left.publicFace && !tiles.right.publicFace);
      } else {
        const expected = id === 'left' ? 'right' : id;
        if (card === 2) {
          assert.equal(game.state.active, null);
          assert.deepEqual(
            Object.keys(tiles).filter((i) => tiles[i].publicFace),
            ['public', expected],
          );
        } else assert.equal(game.state.active.picked, expected);
      }
      game.reset();
    }
    if (card === 1) continue;
    const { game, send } = setup(card);
    send('POINT', { tileId: 'timed' });
    send('POINT', { tileId: 'left' });
    send('CONFIRM', { tileId: 'left' });
    if (card !== 2) assert.equal(game.state.active.picked, 'right');
    game.reset();
  }
  const locked = setup(2, true);
  assert.equal(locked.game.state.active, null);
  assert.equal(locked.game.snapshot(0).mine.length, 6);
});

test('temporary to permanent promotion survives the 30-second expiry', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const ids = [0, 1, 2, 3, 4];
  const tiles = ids.map(() => ({ revision: 0 }));
  const game = createSkills({
    online: () => [0, 1],
    hand: () => ids,
    restoredSize: () => ids.length,
    tile: (id) => tiles[id],
    restore() {},
    publish() {},
    updateTiles() {},
    notice() {},
    shuffle: (v) => v,
  });
  function send(type, fields = {}, seat = 1) {
    game.handle(seat, { type: 'SKILL_' + type, epoch: game.state.epoch, ...fields });
  }
  game.reset();
  send('READY', {}, 0);
  send('READY');
  send('PLAY', { card: 3 });
  send('CONFIRM', { target: 0 });
  assert.equal(tiles[2].openUntil, 31000);
  send('PLAY', { card: 2 });
  send('CONFIRM', { target: 0 });
  send('POINT', { tileId: 2 });
  send('CONFIRM', { tileId: 2 });
  t.mock.timers.tick(29999);
  assert(tiles[1].openUntil && tiles[2].publicFace);
  t.mock.timers.tick(1);
  assert(tiles.every((t) => !t.openUntil));
  assert.deepEqual(
    ids.filter((id) => tiles[id].publicFace),
    [2],
  );
  game.reset();
});

test('short and empty walls, private surface picks, covered stacks and 3s spotlight', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 5000 });
  for (const n of [0, 1, 2, 3, 4, 5, 6, 136]) {
    const tiles = Array.from({ length: n }, (_, i) => ({
      id: i,
      type: 'wan',
      value: 1 + (i % 9),
      revision: 0,
      wallSlot: i,
      area: 'wall',
      layer: Math.floor((i % 34) / 17),
      faceUp: false,
      position: { x: i % 17, y: 1 + Math.floor((i % 34) / 17) * 0.5, z: Math.floor(i / 34) * 3 },
      yaw: 0,
    }));
    const cover = { position: { x: 0, y: 1.5, z: 0 }, yaw: 0 };
    let marked = [],
      covered = false;
    const game = createSkills({
      online: () => [0, 1],
      restoredSize: () => 0,
      wall: () => tiles,
      covers: () => (covered ? [cover] : []),
      restore() {},
      publish() {},
      updateTiles() {},
      notice() {},
      privateTiles(s, ts) {
        assert.equal(s, 0);
        marked = ts;
      },
      shuffle: (v) => (v.length === 44 ? [10, 11, 10, 11, 10, 11, ...v.slice(6)] : v.reverse()),
    });
    const send = (type, fields = {}, seat = 0) =>
      game.handle(seat, { type: 'SKILL_' + type, epoch: game.state.epoch, ...fields });
    game.reset();
    send('READY');
    send('READY', {}, 1);
    send('PLAY', { card: 10 });
    if (n === 0) {
      send('PLAY', { card: 11 });
      assert.equal(game.state.active, null);
      assert.equal(game.snapshot(0).mine.length, 6);
      continue;
    }
    assert.equal(game.state.active.phase, 'head');
    assert(!game.snapshot(0).preview);
    t.mock.timers.tick(300000);
    send('CONFIRM', { head: -1, direction: 1 });
    assert.equal(game.state.active.phase, 'head');
    const head = n === 136 ? 17 : 0;
    send('CONFIRM', { head, direction: 0 });
    assert.equal(game.state.active.phase, 'head');
    send('CONFIRM', { head, direction: -1, count: 1 });
    const size = Math.min(4, n);
    assert.equal(game.snapshot(0).preview.length, size);
    assert(!game.snapshot(1).preview);
    t.mock.timers.tick(300000);
    assert.equal(game.state.active.phase, 'reorder');
    send('CONFIRM', { order: Array.from({ length: size }, (_, i) => i) });
    if (n === 1) {
      covered = true;
      send('PLAY', { card: 11 });
      assert.equal(game.state.active, null);
      assert.equal(game.snapshot(0).mine.length, 5);
      covered = false;
    }
    send('PLAY', { card: 11 });
    assert.equal(new Set(marked).size, Math.min(5, n));
    if (n === 136) assert(marked.every((x) => x.layer === 1));
    assert(marked.every((x) => game.exposed(x.id, 0) && !game.exposed(x.id, 1)));
    send('CONFIRM');
    t.mock.timers.tick(2999);
    assert.equal(game.state.active.phase, 'stars');
    assert.equal(game.state.active.deadline, undefined);
    t.mock.timers.tick(1);
    assert.equal(game.state.active, null);
    assert(game.exposed(marked[0].id, 0));
    game.onPickup(marked[0].id);
    assert(!game.exposed(marked[0].id, 0));
    game.reset();
  }
});
