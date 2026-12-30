import * as THREE from 'three';
import { HAND_DIST, TABLE_TOP, SEAT_YAW } from '../../src/tile-placement.js';

// A translucent tapered volume plus a soft pool on the felt. Both are anchored
// in table coordinates and share the same palette. No additional shadow pass.
// Reuse two light volumes. The second one marks either a blue target or the river.
export function createBeam(project) {
  const source = createVolume(project, 'source');
  const extra = createVolume(project, 'extra');
  const palette = {
    blue: '#2183ff',
    purple: '#bf49ff',
    green: '#26ff97',
    orange: '#ff8a19',
    rainbow: '#f1bfff',
  };
  return (a, color) => {
    source(a, a?.actor, palette[color], color === 'rainbow');
    if ([5, 4].includes(a?.card)) extra(a, null, palette.green, false, true);
    else if (color === 'blue' && a?.target != null) extra(a, a.target, '#3bc8ff');
    else extra(null);
  };
}
function createVolume(project, name) {
  const root = new THREE.Group();
  root.name = 'skill-' + name;
  root.position.y = TABLE_TOP + 0.025;
  root.visible = false;
  project.scene().add(root);
  const uniforms = {
    time: { value: 0 },
    tilt: { value: 4.3 },
    strength: { value: 0 },
    tint: { value: new THREE.Color() },
    spectrum: { value: 0 },
  };
  const shader = (pool) =>
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      defines: pool ? { POOL: 1 } : {},
      vertexShader: `
      uniform float tilt;
      varying vec2 tex;
      varying vec3 view, normalV;
      void main() {
        tex = uv;
        vec3 p = position;
        #ifndef POOL
          p.z -= uv.y * tilt;
        #endif
        vec4 v = modelViewMatrix * vec4(p,1.);
        view = -v.xyz;
        normalV = normalMatrix * normal;
        gl_Position = projectionMatrix * v;
      }`,
      fragmentShader: `
      varying vec2 tex;
      varying vec3 view, normalV;
      uniform float time, strength, spectrum;
      uniform vec3 tint;
      void main() {
        float t = time;
        float alpha, hue;
        #ifdef POOL
          float r = length(tex-.5)*2.;
          float ring = 1.-smoothstep(.0,.019,abs(r-.79));
          alpha = .45*(1.-smoothstep(.16,1.,r))+.26*ring;
          hue=tex.x;
        #else
          float h=tex.y;
          float angle=tex.x*6.2831853;
          float facing=abs(dot(normalize(view),normalize(normalV)));
          float shafts=pow(.5+.5*cos(angle*19.+sin(angle*5.+t*.54)*2.),8.);
          float rim=1.-smoothstep(.0,.24,facing);
          alpha=(.135+.075*shafts+.14*rim+.16*pow(h,3.))*(1.-smoothstep(.74,1.,h));
          alpha*=.84+.16*cos(8.*h+t*1.9);
          hue=tex.x*2.+h*.24+t*.042;
        #endif
        vec3 rainbow=.59+.41*cos(6.2831853*(hue+vec3(.0,.67,.33)));
        gl_FragColor=vec4(mix(tint,rainbow,spectrum),strength*alpha);
        #include <colorspace_fragment>
      }`,
    });
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 4.8, 14, 96, 1, true), shader(false));
  cone.position.set(0, 7, HAND_DIST - 0.28);
  cone.scale.z = 0.4;
  cone.renderOrder = 7;
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.8), shader(true));
  pool.rotation.x = -Math.PI / 2;
  pool.position.z = HAND_DIST - 0.28;
  pool.renderOrder = 5;
  root.add(pool, cone);
  let key, start;
  return (a, seat, tint, rainbow = false, river = false) => {
    root.visible = !!a;
    if (!a) {
      key = null;
      return;
    }
    const next = [a.id, a.card, seat, river].join(':');
    if (key !== next) {
      key = next;
      start = performance.now();
      root.rotation.y = river ? 0 : SEAT_YAW[seat];
      cone.position.z = pool.position.z = river ? 0 : HAND_DIST - 0.28;
      // Cover the central discards, with a softer beam so the faces stay legible.
      cone.scale.set(river ? 1.39 : 1.1, 1, river ? 1.39 : 0.4);
      pool.scale.set(river ? 1.39 : 1.1, river ? 3.475 : 1, 1);
      uniforms.tilt.value = river ? 0 : 4.3;
      uniforms.tint.value.set(tint);
      uniforms.spectrum.value = rainbow ? 1 : 0;
    }
    const t = (performance.now() - start) / 1000;
    uniforms.time.value = t;
    uniforms.strength.value =
      (river ? 0.66 : 1) * Math.min(1, 0.35 + t * 3) * (0.96 + 0.04 * Math.sin(t * 3));
  };
}

// Project the rounded mesh itself. Its convex hull follows all six faces at
// any camera angle, including end-on views, without changing the hit mesh.
export function goldOutline(ctx, mesh, camera, selected) {
  const attr = mesh.geometry.attributes.position;
  const m = new THREE.Matrix4()
    .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    .multiply(mesh.matrixWorld);
  const p = new THREE.Vector3();
  const points = [];
  for (let i = 0; i < attr.count; i++) {
    p.fromBufferAttribute(attr, i).applyMatrix4(m);
    points.push([((p.x + 1) * innerWidth) / 2, ((1 - p.y) * innerHeight) / 2]);
  }
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  function half(list) {
    const out = [];
    for (const p of list) {
      while (out.length >= 2) {
        const [x, y] = out.at(-2),
          [u, v] = out.at(-1);
        if ((u - x) * (p[1] - y) - (v - y) * (p[0] - x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  }
  const hull = half(points).concat(half(points.reverse()));
  ctx.save();
  ctx.beginPath();
  for (const [x, y] of hull) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.shadowColor = '#ffab00';
  ctx.shadowBlur = selected ? 14 : 7;
  ctx.fillStyle = selected ? '#ffbd294d' : '#ffe09022';
  ctx.fill();
  ctx.strokeStyle = selected ? '#e48100' : '#ffbc28';
  ctx.lineWidth = selected ? 5 : 3;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = selected ? '#fff49c' : '#ffe994';
  ctx.lineWidth = selected ? 2.5 : 1.4;
  ctx.stroke();
  ctx.restore();
}
