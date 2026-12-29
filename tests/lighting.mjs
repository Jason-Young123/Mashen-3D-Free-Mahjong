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
