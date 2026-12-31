import { wildFace } from '../assets/skills/faces.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const COLS = 9,
  ROWS = 4;
const FENG = ['東', '南', '西', '北', '中', '發', '白'];

export function atlasIndex(type, value) {
  if (type === 'wan') return Number(value) - 1;
  if (type === 'tong') return 9 + Number(value) - 1;
  if (type === 'tiao') return 18 + Number(value) - 1;
  if (type === 'feng') return 27 + FENG.indexOf(value);
  return 0;
}

function canvasTexture(draw, width = 256, height = 384) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export async function createTileFactory(renderer) {
  const atlas = await new THREE.TextureLoader().loadAsync('/assets/tiles-atlas.png');
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.generateMipmaps = true;

  const sideTexture = canvasTexture(
    (ctx, w, h) => {
      const gradient = ctx.createLinearGradient(0, 0, w, 0);
      gradient.addColorStop(0, '#cdbb98');
      gradient.addColorStop(0.5, '#f2e5c9');
      gradient.addColorStop(1, '#c7b48f');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    },
    64,
    256,
  );
  const backTexture = canvasTexture((ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#b8b8b8');
    gradient.addColorStop(1, '#666666');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(235,220,185,.9)';
    ctx.lineWidth = 5;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.lineWidth = 2;
    ctx.strokeRect(27, 27, w - 54, h - 54);
    ctx.fillStyle = 'rgba(245,232,205,.95)';
    ctx.font = 'bold 84px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('雀', w / 2, h / 2);
  });
  const questionTexture = canvasTexture((ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, '#fff7e7');
    gradient.addColorStop(1, '#e8d8b8');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(120,91,49,.48)';
    ctx.lineWidth = 9;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = '#76572e';
    ctx.font = 'bold 210px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', w / 2, h / 2 + 8);
  });

  const geometry = new RoundedBoxGeometry(0.8, 1.1, 0.5, 4, 0.05);
  const sideMaterial = new THREE.MeshStandardMaterial({
    map: sideTexture,
    roughness: 0.38,
    metalness: 0.03,
  });
  const backMaterial = new THREE.MeshStandardMaterial({
    map: backTexture,
    color: '#1b6845',
    roughness: 0.42,
    metalness: 0.04,
  });
  // As in v4, each outward-facing surface carries the same readable atlas
  // tile. The clear edges and faces stay neutral regardless of back color.
  const crystalSide = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.13,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    // Neutral equivalent of the v4 cyan emission at the same luminance.
    emissive: 0x727272,
    emissiveIntensity: 0,
  });
  // Only permanent public tiles get the stronger glow. Private wall
  // previews and timed reveals keep the original neutral glass.
  const permanentSide = crystalSide.clone();
  permanentSide.emissiveIntensity = 3.2;
  const allinSide = crystalSide.clone();
  allinSide.color.set('#5bffac');
  allinSide.emissive.set('#20eb72');
  allinSide.emissiveIntensity = 0.39;
  // One halo for the complete 3D silhouette, including sides, ends and
  // corners. The centre stays faint so both printed faces remain readable.
  const glowGeometry = new THREE.BoxGeometry(1.28, 1.58, 0.98);
  const glowMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 localPoint;
      varying vec3 viewRay;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        localPoint = position;
        viewRay = mv.xyz * mat3(modelViewMatrix);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 localPoint;
      varying vec3 viewRay;
      float tileDistance(vec3 p) {
        vec3 q = abs(p) - vec3(.35, .50, .20);
        return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - .05;
      }
      void main() {
        vec3 ray = normalize(viewRay);
        float lo = 0., hi = 2.3;
        // Minimise distance to the rounded tile along this camera ray.
        for (int i = 0; i < 10; i++) {
          float a = mix(lo, hi, .333333), b = mix(lo, hi, .666667);
          if (tileDistance(localPoint + ray * a) < tileDistance(localPoint + ray * b)) hi = b;
          else lo = a;
        }
        float d = tileDistance(localPoint + ray * ((lo + hi) * .5));
        float outside = max(0., d);
        float halo = .55 * exp(-abs(d) * 32.) + .28 * exp(-outside * 10.);
        halo *= (1. - smoothstep(.14,.235,d)) * smoothstep(-.095, -.012, d);
        gl_FragColor = vec4(vec3(1.), halo + .045 * (1. - smoothstep(-.1,0.,d)));
      }`,
  });
  const greenGlow = glowMaterial.clone();
  greenGlow.fragmentShader = greenGlow.fragmentShader.replace(
    'vec4(vec3(1.), halo',
    'vec4(vec3(.06,.67,.25), .57 * halo',
  );
  const questionMaterial = new THREE.MeshStandardMaterial({
    map: questionTexture,
    roughness: 0.36,
    metalness: 0.02,
    emissive: '#000000',
  });
  const previewMaterialOptions = {
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  };
  const previewSideMaterial = sideMaterial.clone();
  const previewBackMaterial = backMaterial.clone();
  previewSideMaterial.setValues(previewMaterialOptions);
  previewBackMaterial.setValues(previewMaterialOptions);
  const meshes = new Set();
  let faceBrightness = 1;

  function selectFace(faceTexture, tile) {
    const index = atlasIndex(tile.type, tile.value);
    const col = index % COLS,
      row = Math.floor(index / COLS);
    faceTexture.offset.set(col / COLS, 1 - (row + 1) / ROWS);
  }

  function wallMask(tile) {
    return tile.area === 'wall' || (tile.area === 'held' && tile.fromWall != null);
  }

  function create(tile, { preview = false } = {}) {
    const faceTexture = tile.wild
      ? new THREE.CanvasTexture(wildFace(34 + ['wan', 'tong', 'tiao', 'feng'].indexOf(tile.type)))
      : atlas.clone();
    faceTexture.colorSpace = THREE.SRGBColorSpace;
    if (!tile.wild) {
      selectFace(faceTexture, tile);
      faceTexture.repeat.set(1 / COLS, 1 / ROWS);
    }
    faceTexture.needsUpdate = true;
    const faceMaterial = new THREE.MeshStandardMaterial({
      map: faceTexture,
      color: new THREE.Color().setScalar(faceBrightness),
      roughness: 0.34,
      metalness: 0.02,
      emissive: '#000000',
    });
    const hiddenFaceMaterial = tile.concealed ? questionMaterial.clone() : null;
    if (hiddenFaceMaterial && wallMask(tile)) hiddenFaceMaterial.map = sideTexture;
    const glass = tile.allin ? allinSide : tile.publicFace ? permanentSide : crystalSide;
    const side = tile.crystal ? glass : preview ? previewSideMaterial : sideMaterial;
    if (tile.crystal) {
      faceMaterial.setValues({ transparent: true, opacity: 0.91, roughness: 0.12 });
    }
    const back = preview ? previewBackMaterial : backMaterial;
    if (preview) (hiddenFaceMaterial || faceMaterial).setValues(previewMaterialOptions);
    const mesh = new THREE.Mesh(geometry, [
      side,
      side,
      side,
      side,
      hiddenFaceMaterial || faceMaterial,
      tile.crystal ? faceMaterial : back,
    ]);
    if (tile.crystal) {
      mesh.userData.crystal = true;
      const outline = new THREE.BoxGeometry(0.772, 1.07, 0.472);
      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(outline),
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }),
      );
      outline.dispose();
      edge.renderOrder = 3;
      mesh.add(edge);
      if ((tile.allin || tile.publicFace) && !preview) {
        const glow = new THREE.Mesh(glowGeometry, tile.allin ? greenGlow : glowMaterial);
        glow.name = tile.allin ? 'allin-tile-glow' : 'permanent-tile-glow';
        glow.renderOrder = 4;
        mesh.add(glow);
      }
    }
    mesh.castShadow = !preview;
    mesh.receiveShadow = !preview;
    mesh.userData.tileId = tile.id;
    mesh.userData.faceTexture = faceTexture;
    mesh.userData.faceMaterial = faceMaterial;
    mesh.userData.hiddenFaceMaterial = hiddenFaceMaterial;
    mesh.userData.concealed = !!tile.concealed;
    meshes.add(mesh);
    return mesh;
  }

  // A shared decal sits on the face itself, so it follows rotation, zoom
  // and occlusion without adding a second pickable tile.
  const ink = canvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#bf1018';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ctx.fillStyle = '#fff8e5';
      ctx.lineWidth = 4;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.font = '900 105px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('弃', 64, 68);
    },
    128,
    128,
  );
  const stampGeometry = new THREE.PlaneGeometry(0.37, 0.37);
  const stampMaterial = new THREE.MeshBasicMaterial({ map: ink, toneMapped: false });
  function stamp(mesh, tile) {
    const active = tile.safeDiscard && tile.area !== 'hand';
    let mark = mesh.userData.stamp;
    if (active && !mark) {
      mark = mesh.userData.stamp = new THREE.Mesh(stampGeometry, stampMaterial);
      mark.position.set(0.16, 0.31, 0.256);
      mark.name = 'skill-discard';
      mark.raycast = () => {};
      mesh.add(mark);
    }
    if (mark) mark.visible = !!active;
  }
  function setConcealed(mesh, concealed) {
    const data = mesh.userData,
      tile = data.state;
    stamp(mesh, tile);
    data.maskOnLanding = false;
    if (data.concealed !== concealed) mesh.material[4].emissive.set('#000000');
    // Reuse the geometry, materials and atlas when a face becomes known.
    // The wall has a plain hidden underside; private hands retain their mask.
    if (concealed) {
      data.hiddenFaceMaterial ??= questionMaterial.clone();
      data.hiddenFaceMaterial.map = wallMask(tile) ? sideTexture : questionTexture;
      mesh.material[4] = data.hiddenFaceMaterial;
    } else {
      if (data.concealed) selectFace(data.faceTexture, tile);
      mesh.material[4] = data.faceMaterial;
    }
    data.concealed = concealed;
  }

  function setHighlighted(mesh, highlighted) {
    const material = mesh?.userData?.faceMaterial;
    if (!material || mesh.userData.concealed || mesh.userData.crystal) highlighted = false;
    if (!material || mesh.userData.highlighted === highlighted) return;
    material.color.set(highlighted ? '#4A96C8' : '#ffffff').multiplyScalar(faceBrightness);
    material.emissive.set(highlighted ? '#2B79A8' : '#000000');
    material.emissiveIntensity = highlighted ? 0.3 : 0;
    mesh.userData.highlighted = highlighted;
  }

  function disposeMesh(mesh) {
    if (mesh.userData.crystal)
      for (const part of mesh.children) {
        if (part.material === stampMaterial || part.material === greenGlow || part.material === glowMaterial)
          continue;
        part.geometry.dispose();
        part.material.dispose();
      }
    meshes.delete(mesh);
    if (mesh.userData.faceTexture) mesh.userData.faceTexture.dispose();
    mesh.userData.faceMaterial?.dispose();
    mesh.userData.hiddenFaceMaterial?.dispose();
  }

  function setBackColor(color) {
    backMaterial.color.set(color);
    previewBackMaterial.color.copy(backMaterial.color);
  }
  function setFaceBrightness(value) {
    faceBrightness = Math.max(0.35, Math.min(1.6, Number(value) || 1));
    for (const mesh of meshes) {
      const material = mesh.userData.faceMaterial;
      if (material)
        material.color.set(mesh.userData.highlighted ? '#347fb5' : '#ffffff').multiplyScalar(faceBrightness);
    }
  }

  function dispose() {
    stampGeometry.dispose();
    stampMaterial.dispose();
    ink.dispose();
    allinSide.dispose();
    greenGlow.dispose();
    glowGeometry.dispose();
    glowMaterial.dispose();
    geometry.dispose();
    permanentSide.dispose();
    crystalSide.dispose();
    sideMaterial.dispose();
    backMaterial.dispose();
    questionMaterial.dispose();
    previewSideMaterial.dispose();
    previewBackMaterial.dispose();
    sideTexture.dispose();
    backTexture.dispose();
    questionTexture.dispose();
    atlas.dispose();
  }

  return { create, setConcealed, setHighlighted, disposeMesh, setBackColor, setFaceBrightness, dispose };
}

export function tileQuaternion(tile) {
  const yaw = Number(tile.yaw || 0);
  const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  if (tile.standing) {
    if (!tile.faceUp)
      qYaw.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
    return qYaw;
  }
  const x = tile.faceUp ? -Math.PI / 2 : Math.PI / 2;
  return qYaw.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), x));
}
