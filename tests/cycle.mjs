import test from 'node:test';
import assert from 'node:assert/strict';
import { wallPositions, wallPosition } from '../public/src/wall-placement.js';
import { createMoves } from '../public/assets/skills/moves.js';
import { stacks, planCycle } from '../public/assets/skills/wall.js';
import { cards, gradeNames, faceId, skillHand, honors } from '../public/assets/skills/catalog.js';

const poses = wallPositions();
const ring = Array.from({ length: 68 }, (_, i) => [0, 102, 68, 34][Math.floor(i / 17)] + (i % 17));
const at = (i, layer = 0) => ring[(i + 68) % 68] + 17 * layer;
function scenario(first, dir, shape) {
  const returned = {
    area: 'hand',
    handSeat: 0,
    id: 'return',
    revision: 0,
    type: 'wan',
    value: 9,
    standing: true,
    faceUp: true,
  };
  const ts = new Map([[returned.id, returned]]),
    hs = [[returned.id], [], [], []],
    outgoing = [],
    packets = [],
    list = [];
  for (const [offset, n] of shape.entries()) {
    const col = [];
    for (let j = 0; j < n; j++) {
      const slot = at(first + dir * offset, j);
      const t = {
        id: 's' + slot,
        wallSlot: slot,
        ...structuredClone(poses[slot]),
        area: 'wall',
        type: 'wan',
        value: (slot % 9) + 1,
        handSeat: null,
        revision: 0,
        faceUp: j === 1,
        standing: false,
        publicFace: j === 1,
      };
      ts.set(t.id, t);
      col.unshift(t);
    }
    list.push(...col);
  }
  const move = createMoves({
    board: () => ts,
    hands: () => hs,
    depart: (id) => outgoing.push(id),
    update: (changes) => packets.push(changes),
    layout(s, changes) {
      for (const id of hs[s]) changes.push(ts.get(id));
    },
  });
  const run = () => move({ kind: 'cycle', seat: 0, ids: [returned.id], head: list[0].id, direction: dir });
  return { ts, hs, outgoing, packets, list, returned, run };
}
for (const shape of [[1], [2], [1, 1], [2, 1], [1, 2], [1, 1, 1], [2, 2], [2, 1, 2, 2], [1, 2, 2, 1]]) {
  test('容我三思 · ' + shape.join('+') + ' · all 68 head positions in both directions', () => {
    for (const dir of [-1, 1])
      for (let start = 0; start < 68; start++) {
        const { ts, hs, outgoing, packets, list, returned, run } = scenario(start, dir, shape);
        const old = structuredClone(ts),
          tail = list.at(-shape.at(-1));
        const destination = shape[0] === 2 ? at(start - dir) : at(start, list.length === 1 ? 0 : 1);
        assert.equal(run(), true);
        assert.equal(returned.wallSlot, destination);
        assert.deepEqual(returned.position, poses[destination].position);
        assert.equal(returned.yaw, poses[destination].yaw);
        assert.equal(returned.faceUp, false);
        assert.deepEqual(outgoing, [tail.id]);
        assert.deepEqual(hs[0], [tail.id]);
        assert.equal(tail.area, 'hand');
        assert(!('wallSlot' in tail));
        assert.equal(packets.length, 1);
        assert.deepEqual(new Set(packets[0].map((t) => t.id)), new Set([returned.id, tail.id]));
        const remaining = list.filter((t) => t !== tail);
        for (const t of remaining) assert.deepEqual(t, old.get(t.id));
        const groups = stacks(ts.values());
        for (const col of groups) {
          assert.deepEqual(
            col.map((t) => t.layer),
            col.length === 2 ? [1, 0] : [0],
          );
          for (const t of col) assert.deepEqual(t.position, poses[t.wallSlot].position);
        }
        const hi = groups.findIndex((g) => g[0] === returned);
        assert(hi >= 0);
        const seq = groups
          .flatMap((_, k) => groups[(hi + dir * k + groups.length) % groups.length])
          .map((t) => t.id);
        assert.deepEqual(seq, [returned.id, ...remaining.map((t) => t.id)]);
        assert.equal(new Set(groups.flat().map((t) => t.wallSlot)).size, list.length);
      }
  });
}
test('blocked extension or loose tile leaves all IDs, poses and the hand untouched', () => {
  for (const shape of [[2, 2], Array(68).fill(2)]) {
    const { ts, hs, run, list, packets, outgoing } = scenario(0, 1, shape);
    if (shape.length === 2)
      ts.set('block', { id: 'block', area: 'table', standing: false, ...poses[at(-1)] });
    const prev = structuredClone(ts);
    assert(planCycle(ts, list[0].id, 1).error);
    assert.equal(run(), false);
    assert.deepEqual(ts, prev);
    assert.deepEqual(hs[0], ['return']);
    assert(!packets.length && !outgoing.length);
  }
});
test('adjacent tail slot can be used if the last tile vacates it', () => {
  const { run, returned, ts } = scenario(17, -1, [2, ...Array(67).fill(1)]);
  assert(run());
  assert.equal(wallPosition(returned.wallSlot), 18);
  assert.equal(stacks(ts.values()).length, 68);
});
test('38 faces sort in suit order, retain IDs in selectors, and merge only exact duplicates for risk', () => {
  const all = ['tiao', 'tong', 'wan', 'feng']
    .flatMap((type) => [
      ...[...(type === 'feng' ? honors : '123456789')].map((value) => ({ type, value })),
      { type, value: '*', wild: true },
    ])
    .map((t, id) => ({ ...t, id }));
  const mixed = all
    .slice()
    .reverse()
    .flatMap((t) => [t, { ...t, id: t.id + 100 }]);
  const before = structuredClone(mixed);
  for (const card of [5, 6, 14, 15])
    assert.deepEqual(
      skillHand(card, mixed).map((t) => t.id),
      all.flatMap((t) => [t.id, t.id + 100]),
    );
  const faces = skillHand(17, mixed).map(faceId);
  assert.deepEqual(faces, all.map(faceId));
  assert.equal(new Set(faces).size, 38);
  assert.deepEqual(mixed, before);
  assert.equal(gradeNames[cards[8].quality], '精良');
  assert.equal(gradeNames[cards[17].quality], '史诗');
});

test('tail skips a gap and a loose cover across a corner, leaving the lower tile in place', () => {
  for (const dir of [-1, 1]) {
    const { ts, run, list, hs } = scenario(dir === 1 ? 66 : 1, dir, [1, 2, 0, 1]);
    const [head, top, bottom, covered] = list;
    ts.set('lid', { id: 'lid', area: 'table', standing: false, ...poses[covered.wallSlot + 17] });
    assert.equal(planCycle(ts, head.id, dir).tail, top);
    assert(run());
    assert.deepEqual(hs[0], [top.id]);
    assert.equal(bottom.layer, 0);
    assert.equal(covered.area, 'wall');
  }
});
test('no exposed wall tile cannot be committed', () => {
  const { ts, run, list } = scenario(0, 1, [1, 1]);
  for (const t of list)
    ts.set('lid' + t.id, { id: 'lid' + t.id, area: 'table', standing: false, ...poses[t.wallSlot + 17] });
  assert(!run());
});
