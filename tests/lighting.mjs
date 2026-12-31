import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBeam } from '../public/assets/skills/lighting.js';
import { handPosition } from '../public/src/tile-placement.js';
import { cards } from '../public/assets/skills/catalog.js';

test('seat-relative beams, target, central river and query report', () => {
  const scene = new THREE.Scene();
  const sourceAndTarget = createBeam({ scene: () => scene });
  const beam = (a) => sourceAndTarget(a, cards[a?.card]?.color);
  const source = scene.getObjectByName('skill-source'),
    extra = scene.getObjectByName('skill-extra');
  const pool = (g) => g.children[0];
  const color = (g) => pool(g).material.uniforms.tint.value.getHexString();
  const at = (g, p) => {
    assert(g.visible);
    const spot = pool(g).getWorldPosition(new THREE.Vector3());
    assert(Math.hypot(spot.x - p.x, spot.z - p.z) < 0.4);
  };
  let id = 0;
  for (let actor = 0; actor < 4; actor++) {
    const pos = handPosition(actor, 0, 1);
    for (let card = 0; card < 4; card++) {
      const cast = { actor, card, id: ++id, phase: 'choose' };
      beam(cast);
      at(source, pos);
      assert.equal(extra.visible, false);
      for (const target of [0, 1, 2, 3].filter((i) => i !== actor)) {
        beam({ ...cast, target, phase: 'point' });
        at(source, pos);
        at(extra, handPosition(target, 0, 1));
        assert.equal(color(source), '2183ff');
        assert.equal(color(extra), '3bc8ff');
      }
    }
    beam({ actor, card: 5, id: ++id });
    at(source, pos);
    at(extra, { x: 0, z: 0 });
    assert.equal(color(source), '26ff97');
    assert.equal(color(extra), color(source));
    for (const card of [8, 9]) {
      id++;
      for (const phase of ['query', 'report']) {
        beam({ actor, card, phase, id });
        at(source, pos);
        assert.equal(color(source), 'ff8a19');
        assert(!extra.visible);
      }
    }
    beam(null);
    assert(!source.visible && !extra.visible);
  }
  assert.equal(scene.children.length, 2);
});

test('night lights follow occupied spans, skip empty gaps and hide on the next skill', () => {
  const scene = new THREE.Scene();
  const wall = [0, 1, 17, 4, 34, 35].map((wallSlot) => ({
    wallSlot,
    area: 'wall',
    position: {
      x: wallSlot < 34 ? wallSlot % 17 : -7.6,
      z: wallSlot < 34 ? 7.6 : wallSlot % 17,
    },
  }));
  const beam = createBeam({ scene: () => scene, wall: () => wall });
  beam({ actor: 1, id: 1, card: 11 }, 'orange');
  const lit = () => scene.children.filter((g) => g.visible && g.name.startsWith('skill-wall'));
  assert.equal(lit().length, 3);
  assert.deepEqual(
    lit().map((g) => [g.position.x, g.position.z]),
    [
      [0.5, 7.6],
      [4, 7.6],
      [-7.6, 0.5],
    ],
  );
  beam({ actor: 0, id: 2, card: 4 }, 'green');
  assert.equal(lit().length, 0);
  assert(!scene.getObjectByName('skill-extra').visible);
  beam({ actor: 0, id: 3, card: 5 }, 'green');
  assert(scene.getObjectByName('skill-extra').visible);
});

test('swap spotlights cover exactly the standing hands and expire on resolution', () => {
  const scene = new THREE.Scene();
  const beam = createBeam({ scene: () => scene });
  for (const seats of [
    [0, 1, 2, 3],
    [1, 3],
  ]) {
    const cast = { actor: 0, id: seats.length, card: 13, litSeats: seats };
    for (const phase of ['swap', 'shuffle']) {
      beam({ ...cast, phase }, 'blue');
      const lit = scene.children.filter((g) => g.visible);
      assert.equal(lit.length, seats.length);
      for (const s of seats) {
        const group = scene.getObjectByName('skill-swap-' + s);
        assert(group.visible);
        const p = group.children[0].getWorldPosition(new THREE.Vector3()),
          h = handPosition(s, 0, 1);
        assert(Math.hypot(p.x - h.x, p.z - h.z) < 0.4);
      }
    }
  }
  beam(null);
  assert(!scene.children.some((g) => g.visible));
});

import { pulsingSeats, createHandPulse } from '../public/assets/skills/hand-pulse.js';
import { planDelivery } from '../public/assets/skills/delivery.js';

test('whole-row pulse follows public choices and independent confirmations', () => {
  const test = (card, phase, wanted) =>
    assert.deepEqual(pulsingSeats({ card, phase, actor: 2, target: 0 }), wanted);
  for (const card of [4, 5, 6, 14, 15]) {
    test(card, 'select', [2]);
    test(card, 'discard', []);
    test(card, 'draw', []);
  }
  test(7, 'allin', []);
  test(0, 'choose', []);
  test(0, 'pick', [2, 0]);
  test(0, 'give', [2, 0]);
  test(1, 'pick', [0]);
  test(1, 'discard', []);
  test(2, 'revealing', [0]);
  test(3, 'choose', []);
  const swap = { card: 13, phase: 'swap', targets: [0, 1, 2, 3] };
  assert.deepEqual(pulsingSeats(swap, [2, 0]), [1, 3]);
  const opening = { ...swap, castAt: 1000, litSeats: [0, 1, 2, 3], targets: [0, 2] };
  assert.deepEqual(pulsingSeats(opening, [], 1001), [0, 1, 2, 3]);
  assert.deepEqual(pulsingSeats(opening, [0], 3200), [2]);
  assert.deepEqual(pulsingSeats({ ...swap, phase: 'shuffle' }), []);
  assert.deepEqual(pulsingSeats(null), []);
});
test('pulse follows actual standing meshes and leaves crystal materials untouched', () => {
  const scene = new THREE.Scene(),
    meshes = new Map(),
    tiles = new Map();
  for (const [id, handSeat, standing] of [
    ['x', 0, true],
    ['y', 0, false],
    ['z', 1, true],
  ]) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 1.1, 0.5),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.63 }),
    );
    meshes.set(id, m);
    scene.add(m);
    tiles.set(id, { id, standing, handSeat });
  }
  const layer = createHandPulse({ scene: () => scene, mesh: (id) => meshes.get(id) });
  const state = { active: { card: 0, phase: 'pick', actor: 0, target: 1, castAt: 0 } };
  const m = meshes.get('x'),
    prev = m.material;
  layer(state, tiles, 4, false);
  const overlay = scene.getObjectByName('skill-hand-pulse');
  assert.equal(overlay.count, 2);
  const peak = overlay.material.uniforms.pulse.value;
  layer(state, tiles, 440, false);
  assert(overlay.material.uniforms.pulse.value < peak);
  assert.equal(prev, m.material);
  assert.equal(prev.opacity, 0.63);
  layer({ active: null }, tiles, 560, false);
  assert(!overlay.visible);
});
test('purple delivery keeps identical rewards distinct when sorted into a packed rack', () => {
  const plan = planDelivery([0, 13, 4, 8, 8, 16, 12], [8, 8]);
  assert.deepEqual(
    plan.map((t) => t.card),
    [0, 13, 4, 8, 8, 8, 8, 16, 12],
  );
  assert.deepEqual(
    plan.slice(5, 7).map((t) => t.gift),
    [0, 1],
  );
});
