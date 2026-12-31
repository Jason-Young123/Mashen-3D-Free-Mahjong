import * as THREE from 'three';
import { handPosition, SEAT_YAW, TABLE_TOP, TILE_H } from '../../src/tile-placement.js';

// Centre the bevelled body on the hand row, with a readable face on each side.
function makePin() {
  const pin = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.64, 0.34);
  for (const [x, y] of [
    [0.64, 0.34],
    [0.75, 0.23],
    [0.75, -0.14],
    [0.64, -0.25],
    [0.19, -0.25],
    [0, -0.43],
    [-0.19, -0.25],
    [-0.64, -0.25],
    [-0.75, -0.14],
    [-0.75, 0.23],
  ])
    shape.lineTo(x, y);
  shape.closePath();
  const depth = 0.14,
    bevelThickness = 0.035;
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelThickness,
    bevelSize: 0.032,
    bevelSegments: 3,
  });
  const edge = new THREE.MeshStandardMaterial({
    color: 0xffc269,
    metalness: 0.4,
    roughness: 0.3,
    emissive: 0x753600,
  });
  geometry.translate(0, 0, -depth / 2);
  pin.add(new THREE.Mesh(geometry, edge));
  const front = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color: 0xc01126, toneMapped: false }),
  );
  front.position.z = depth / 2 + bevelThickness + 0.003;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 248;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 248);
  grad.addColorStop(0, '#ff5345');
  grad.addColorStop(0.5, '#d91524');
  grad.addColorStop(1, '#970013');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(0, 0, 640, 248, 40);
  ctx.fill();
  ctx.fillStyle = '#fff6d7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '1000 171px Arial, sans-serif';
  ctx.shadowColor = '#670014';
  ctx.shadowOffsetY = 8;
  ctx.fillText('ALL IN', canvas.width / 2, 138, 570);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(1.425, 0.552),
    new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, toneMapped: false }),
  );
  label.position.set(0, 0.046, 0.003);
  front.add(label);
  // Rotate the whole face so lettering reads left-to-right from either side.
  const back = front.clone();
  back.rotation.y = Math.PI;
  back.position.z = -front.position.z;
  pin.add(front, back);
  return pin;
}
// The row is centered at the same place for every hand size.
const pinHeight = TABLE_TOP + TILE_H + 1.12;
export function createAllinSigns(project) {
  const pins = [];
  let prototype;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function update(flags) {
    flags.forEach((active, s) => {
      if (active && !pins[s]) {
        prototype ??= makePin();
        const pin = (pins[s] = prototype.clone());
        pin.name = 'allin-sign-' + s;
        const { x, z } = handPosition(s, 0, 1);
        pin.position.set(x, pinHeight, z);
        pin.rotation.y = SEAT_YAW[s];
        pin.traverse((obj) => {
          obj.raycast = () => {};
        });
        project.scene().add(pin);
      }
      if (pins[s]) pins[s].visible = active;
    });
  }
  function frame() {
    if (!pins.length) return;
    const bob = reduced.matches ? 0 : 0.055 * Math.sin(performance.now() * 0.0028);
    for (const pin of pins) {
      if (pin?.visible) pin.position.y = pinHeight + bob;
    }
  }
  return { update, frame };
}
