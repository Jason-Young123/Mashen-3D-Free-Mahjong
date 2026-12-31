import * as THREE from 'three';
import { cards } from './catalog.js';

// Public phases determine which entire rows breathe. Private tile picks never
// enter this calculation, so spectators can't infer the selection.
export function pulsingSeats(active, submitted = [], now = Infinity) {
  if (!active) return [];
  const { phase, card, actor, target, targets } = active;
  if (phase === 'swap') {
    // Include every occupied seat in the opening animation. Only players
    // still expected to respond keep pulsing once the controls appear.
    const rows = (now - active.castAt < 2050 && active.litSeats) || targets;
    return rows.filter((s) => !submitted.includes(s));
  }
  if (phase === 'select' && cards[card].color === 'green' && card !== 7) return [actor];
  if (card === 0 && (phase === 'pick' || phase === 'give')) return [actor, target];
  if ((card === 1 && phase === 'pick') || (card === 2 && phase === 'revealing')) return [target];
  return [];
}

export function createHandPulse(project) {
  let layer;
  const matrix = new THREE.Matrix4();
  const expand = new THREE.Matrix4().makeScale(1.009, 1.008, 1.015);
  const uniforms = { tint: { value: new THREE.Color() }, pulse: { value: 0 } };
  function init(geometry) {
    const material = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `
        varying vec3 pos;
        void main(){
          pos=position;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec3 pos;
        uniform vec3 tint;
        uniform float pulse;
        void main(){
          // Bright perimeter and a softer wash leave the glyph legible.
          vec3 d=vec3(.4,.55,.25)-abs(pos);
          float edge=min(max(d.x,d.y),min(max(d.x,d.z),max(d.y,d.z)));
          float rim=1.-smoothstep(.04,.123,edge);
          gl_FragColor=vec4(mix(tint,vec3(1.),rim*.46),pulse*(.19+.65*rim));
          #include <colorspace_fragment>
        }`,
    });
    // The original tile geometry is shared. No material or glass state is changed.
    layer = new THREE.InstancedMesh(geometry, material, 136);
    layer.name = 'skill-hand-pulse';
    layer.frustumCulled = false;
    layer.raycast = () => {};
    layer.renderOrder = 9;
    layer.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    project.scene().add(layer);
  }
  return (state, tiles, now, reduced) => {
    const a = state?.active;
    const seats = pulsingSeats(a, state?.submitted, now);
    let count = 0;
    if (seats.length) {
      for (const t of tiles.values()) {
        if (!t.standing || !seats.includes(t.handSeat)) continue;
        const mesh = project.mesh(t.id);
        if (!mesh?.visible) continue;
        if (!layer) init(mesh.geometry);
        mesh.updateWorldMatrix(true, false);
        layer.setMatrixAt(count++, matrix.multiplyMatrices(mesh.matrixWorld, expand));
      }
    }
    if (!layer) return;
    layer.visible = count > 0;
    layer.count = count;
    if (!count) return;
    layer.instanceMatrix.needsUpdate = true;
    uniforms.tint.value.set(cards[a.card].color === 'green' ? '#37ffc0' : '#39bdff');
    uniforms.pulse.value = reduced ? 0.55 : 0.52 + 0.47 * Math.cos(((now - a.castAt) * Math.PI * 2) / 880);
  };
}
