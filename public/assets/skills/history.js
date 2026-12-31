import { createAllinSigns } from './allin.js';
import * as THREE from 'three';
import { SEAT_YAW, TABLE_TOP } from '../../src/tile-placement.js';
import { cards } from './catalog.js';
import { cover } from './faces.js';

// Visual props live just above the felt. They never participate in
// the placement solver, and a ray hits a real mahjong tile first.
export function createHistory(project, open) {
  const root = new THREE.Group(),
    geometry = new THREE.PlaneGeometry(1.02, 1.34);
  const mats = new Map();
  const signs = createAllinSigns(project);
  project.scene().add(root);
  function material(image) {
    const map = new THREE.CanvasTexture(image);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return new THREE.MeshBasicMaterial({ map, toneMapped: false, alphaTest: 0.42 });
  }

  let key = '',
    state;
  function update(s) {
    state = s;
    signs.update(s.allin);
    const next = JSON.stringify([s.played, s.allin]);
    if (next === key) return;
    key = next;
    root.clear();
    for (let seat = 0; seat < 4; seat++) {
      const group = new THREE.Group();
      group.rotation.y = SEAT_YAW[seat];
      root.add(group);
      function put(g, m, x, z, y = 0) {
        const obj = new THREE.Mesh(g, m);
        obj.rotation.x = -Math.PI / 2;
        obj.position.set(x, TABLE_TOP + 0.014 + y, z);
        group.add(obj);
        return obj;
      }

      const list = s.played[seat];
      list.forEach((id, i) => {
        if (!mats.has(id)) mats.set(id, material(cover(cards[id])));
        const x = 6.68 + i * Math.min(0.67, 1.47 / Math.max(1, list.length - 1));
        const mesh = put(geometry, mats.get(id), x, 9.33, i * 0.004);
        mesh.userData.entry = { seat, i };
      });
    }
    root.updateMatrixWorld(true);
  }
  function hit(ray) {
    const entry = ray.intersectObject(root, true).find((h) => h.object.userData.entry)?.object.userData.entry;
    if (!entry) return false;
    open(state.played[entry.seat], entry.i, entry.seat);
    return true;
  }
  return { update, hit, frame: signs.frame };
}
