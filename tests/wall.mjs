import test from 'node:test';
import { tileQuaternion } from '../public/src/tile-factory.js';
import assert from 'node:assert/strict';
import {
  confirmWall,
  previewWall,
  isWallTile,
  wallTiles,
  wallPositions,
} from '../public/src/wall-placement.js';
import { stacks, uncovered, wallHead, reorderWall } from '../public/assets/skills/wall.js';
import { planTilePlacement } from '../public/src/tile-placement.js';
import { createSkills } from '../public/assets/skills/round.js';

const poses = wallPositions();
function board(...empty) {
  return new Map(
    poses.flatMap((pose, id) =>
      empty.includes(id)
        ? []
        : [
            [
              id,
              {
                ...pose,
                id,
                area: 'wall',
                heldBy: null,
                wallSlot: id,
                faceUp: false,
              },
            ],
          ],
    ),
  );
}
const items = (n) =>
  Array.from({ length: n }, (_, i) => ({
    tileId: 'moving' + i,
    faceUp: i % 2 === 0,
    yaw: 1,
    position: poses[8].position,
  }));
const preview = (tiles, n, slot = 8) => previewWall(tiles, items(n), poses[slot].position);

function checkAlignment(placed, slot, item) {
  assert(Math.abs(Math.sin(placed.yaw - slot.yaw)) < 1e-8);
  const yaw = item.yaw + (item.faceUp ? 0 : Math.PI);
  assert(Math.cos(placed.yaw - yaw) >= -1e-8);
}

test('snapping a parallel tile uses the ordinary drop rotation with and without W', () => {
  for (const slot of [25, 59, 93, 127]) {
    const tiles = board(slot);
    for (const faceUp of [true, false]) for (const turn of [0, Math.PI]) {
      const item = { ...items(1)[0], yaw: poses[slot].yaw + turn, faceUp };
      const pose = confirmWall(tiles, [item], [slot]).placements[0];
      const ordinary = planTilePlacement(new Map(), [0,0,0,0], item.position, [item]).placements[0];
      assert(tileQuaternion(pose).angleTo(tileQuaternion(ordinary)) < 1e-6);
    }
  }
});

test('all 136 positions, four views and two layers use the original slot and axis', () => {
  const views = [
    [23, 0],
    [0, 23],
    [-23, 0],
    [0, -23],
  ];
  for (const [slot, pose] of poses.entries()) {
    const tiles = board(slot);
    for (const [x, z] of views) {
      const h = pose.layer * 0.5;
      const ray = { x: pose.position.x - x, z: pose.position.z - z, y: 0.45 + h - 17 };
      const point = { x: pose.position.x - (ray.x * h) / ray.y, z: pose.position.z - (ray.z * h) / ray.y };
      const plan = previewWall(tiles, items(1), point, ray);
      assert.deepEqual(plan?.wallSlots, [slot], 'slot ' + slot + ' view ' + x + ',' + z);
      assert.deepEqual(confirmWall(tiles, items(1), plan.wallSlots), plan);
      assert.deepEqual(plan.placements[0].position, pose.position);
      checkAlignment(plan.placements[0], pose, items(1)[0]);
    }
  }
});

test('a single open stack fits two, never three or four, and does not jump a full stack', () => {
  const tiles = board(8, 25, 10, 27);
  assert.deepEqual(preview(tiles, 1).wallSlots, [8]);
  assert.deepEqual(preview(tiles, 2).wallSlots, [8, 25]);
  for (const n of [3, 4]) {
    assert.equal(preview(tiles, n), null);
    const loose = planTilePlacement(tiles, [0, 0, 0, 0], poses[8].position, items(n));
    assert.equal(loose.placements.length, n);
    assert(loose.placements.every((p) => p.wallSlot == null));
  }
  assert.equal(preview(board(16, 33, 34, 51), 3, 16), null);
  assert.deepEqual(preview(board(8, 25, 9, 26), 4).wallSlots, [8, 25, 9, 26]);
  assert.deepEqual(preview(board(8, 25, 7, 24), 4).wallSlots, [8, 25, 7, 24]);
  assert.deepEqual(preview(board(25, 26, 27), 3).wallSlots, [25, 26, 27]);
  assert.equal(preview(board(), 1), null);
});

test('all four physical corners accept 2–4 returns from either end, with exact pose and face', () => {
  // These pairs meet physically, even though their deal IDs are not consecutive.
  for (const [last, first] of [
    [16, 102],
    [118, 68],
    [84, 34],
    [50, 0],
  ]) {
    for (const [a, b] of [
      [last, first],
      [first, last],
    ]) {
      for (const [ids, n] of [
        [[a + 17, b + 17], 2],
        [[a + 17, b, b + 17], 3],
        [[a, a + 17, b, b + 17], 4],
      ]) {
        const tiles = board(...ids);
        const plan = preview(tiles, n, a);
        assert.deepEqual(plan?.wallSlots, ids);
        assert.deepEqual(confirmWall(tiles, items(n), ids), plan);
        for (const [i, pose] of plan.placements.entries()) {
          assert.deepEqual(pose.position, poses[ids[i]].position);
          checkAlignment(pose, poses[ids[i]], items(n)[i]);
          assert.equal(pose.faceUp, items(n)[i].faceUp);
        }
        tiles.set(b + 17, board().get(b + 17));
        assert.equal(confirmWall(tiles, items(n), ids), null);
      }
      assert.equal(preview(board(a, a + 17), 3, a), null);
    }
    const mixed = board(last - 1 + 17, last + 17, first + 17, first + 1 + 17);
    assert.deepEqual(preview(mixed, 4, last).wallSlots, [last + 17, first + 17, first + 18, last + 16]);
  }
});

test('loose blockers, stale previews and pickup reservations never overwrite a slot', () => {
  const tiles = board(8, 25);
  const ids = preview(tiles, 2).wallSlots;
  tiles.set(8, { ...poses[8], id: 8, area: 'table' });
  assert.equal(preview(tiles, 1), null);
  assert.equal(confirmWall(tiles, items(2), ids), null);
  for (const key of ['stackOrigin', 'grabOrigin']) {
    tiles.set(8, { id: 8, area: 'held', wallSlot: 8, [key]: { area: 'wall' } });
    assert.equal(preview(tiles, 1), null);
    assert.equal(wallTiles(tiles).length, 134);
    assert.equal(wallTiles(tiles, true).length, 135);
    assert.deepEqual(previewWall(tiles, [{ tileId: 8 }], poses[8].position).wallSlots, [8]);
  }
  tiles.set(8, board().get(8));
  assert.equal(confirmWall(tiles, items(2), ids), null);
  assert.equal(confirmWall(tiles, items(1), [136]), null);
  assert.equal(confirmWall(tiles, items(1), [8]), null);
  assert.equal(confirmWall(tiles, items(2), [25, 25]), null);
});

test('front and back returns count in both skills and private marks expire on pickup', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const pair = preview(board(8, 25), 2).placements.map((p, i) => ({
    ...p,
    id: 'returned' + i,
    area: 'wall',
    revision: 0,
    type: 'wan',
    value: 1 + i,
  }));
  assert.deepEqual(
    pair.map((p) => p.faceUp),
    [true, false],
  );
  assert.equal(pair.filter(isWallTile).length, 2);
  assert.deepEqual(uncovered(stacks(pair)), [pair[1]]);
  assert.deepEqual(wallHead(stacks(pair), pair[1].id, 1), [pair[1], pair[0]]);
  assert(reorderWall([pair[1], pair[0]], [1, 0]));
  assert.equal(pair[0].wallSlot, 25);
  assert.deepEqual(uncovered(stacks(pair)), [pair[0]]);
  const game = createSkills({
    online: () => [0, 1],
    wall: () => pair,
    restoredSize: () => 0,
    shuffle: (v) => (v.length === 44 ? [10, 11, 11, ...v.slice(3)] : v),
    restore() {},
    publish() {},
    updateTiles() {},
    notice() {},
    privateTiles() {},
  });
  game.reset();
  const send = (type, fields = {}, seat = 0) =>
    game.handle(seat, { epoch: game.state.epoch, type: 'SKILL_' + type, ...fields });
  send('READY');
  send('READY', {}, 1);
  send('PLAY', { card: 10 });
  send('CONFIRM', { head: pair[0].id, direction: 1 });
  assert.equal(game.snapshot(0).preview.length, 2);
  assert(!game.snapshot(1).preview);
  send('CONFIRM', { order: [0, 1] });
  for (const tile of [...pair]) {
    send('PLAY', { card: 11 });
    assert(game.exposed(tile.id, 0));
    assert(!game.exposed(tile.id, 1));
    t.mock.timers.tick(3000);
    game.onPickup(tile.id);
    assert(!game.exposed(tile.id, 0));
    pair.shift();
  }
});
