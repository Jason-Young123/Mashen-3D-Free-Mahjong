import {loadFaces,paintTile} from '../assets/skills/faces.js';
import { createSkillUI } from '../assets/skills/ui.js';
import { previewWall } from './wall-placement.js?v=0.5.5.3';
import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createTileFactory, tileQuaternion } from './tile-factory.js?v=6';
import { getMahjongWaits, isWinningHand } from './mahjong-wait.js?v=6';
import { createTableChat } from './table-chat.js';
import {
  TILE_W, TILE_H, TILE_D, TABLE_TOP, TABLE_LIMIT, HAND_DIST, HAND_GAP, SEAT_YAW,
  handPosition, handZoneHalfWidth, planTilePlacement, validTablePoint,
} from './tile-placement.js';

const SEAT_NAMES = ['东', '南', '西', '北'];
const DEFAULT_CAMERA_POSITIONS = [[23, 17, 0], [0, 17, 23], [-23, 17, 0], [0, 17, -23]];
const DEFAULT_TABLE_COLOR = '#176B45';
const DROP_PREVIEW_PREFERENCE = 'mahjongDropPreview';
const DISCARD_HINT_PREFERENCE = 'mahjongDiscardHints';
const PLAYER_INTERACTION_PREFERENCE = 'mahjongPlayerInteractions';
const TABLE_CHAT_PREFERENCE = 'mahjongTableChat';
const DICE_FACE_VALUES = [6, 1, 2, 5, 3, 4];
const DICE_FACE_NORMALS = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
const DICE_UP = new THREE.Vector3(0, 1, 0);
const params = new URLSearchParams(location.search);
const roomCode = params.get('room');
const profileKey = 'mashen:seat:' + roomCode;
const { seat:mySeat, sessionId, room:initialRoom } = JSON.parse(sessionStorage.getItem(profileKey) || '{}');
let room = initialRoom;
if (!Number.isInteger(mySeat) || mySeat < 0 || mySeat > 3 || !sessionId || room?.code !== roomCode) {
  location.replace('/');
  throw new Error('无效的座位或会话信息');
}

const app = document.querySelector('#app');
const loader = document.querySelector('#loader');
const statusEl = document.querySelector('#status');
const toastEl = document.querySelector('#toast');
const centerNoticeEl = document.querySelector('#centerNotice');
const roundStatusEl = document.querySelector('#roundStatus');
const dialogOverlay = document.querySelector('#dialogOverlay');
const dialogTitle = document.querySelector('#dialogTitle');
const dialogMessage = document.querySelector('#dialogMessage');
const dialogConfirm = document.querySelector('#dialogConfirm');
const dialogCancel = document.querySelector('#dialogCancel');
const helpToggle = document.querySelector('#helpToggle');
const helpOverlay = document.querySelector('#helpOverlay');
const helpConfirm = document.querySelector('#helpConfirm');
const ledgerToggle = document.querySelector('#ledgerToggle');
const ledgerPanel = document.querySelector('#ledgerPanel');
const sortHandButton = document.querySelector('#sortHandBtn');
const revealHandButton = document.querySelector('#revealHandBtn');
const waitHintButton = document.querySelector('#waitHintBtn');
const waitHintPanel = document.querySelector('#waitHintPanel');
const waitHintContent = document.querySelector('#waitHintContent');
const waitHintTotal = document.querySelector('#waitHintTotal');
const huButton = document.querySelector('.action-btn.hu[data-action="hu"]');
const stylePanelContent = document.querySelector('#stylePanelContent');
const dropPreviewToggle = document.querySelector('#dropPreviewToggle');
const discardHintToggle = document.querySelector('#discardHintToggle');
const playerInteractionToggle = document.querySelector('#playerInteractionToggle');
const chatToggleSetting = document.querySelector('#chatToggleSetting');
const dropPreviewNotice = document.querySelector('#dropPreviewNotice');
const stylePanelToggle = document.querySelector('#stylePanelToggle');
const ledgerScroll = document.querySelector('#ledgerScroll');
const scoreboardRoot = document.querySelector('#scoreboards');
const socialEffectsRoot = document.querySelector('#socialEffects');
const shuffleButton = document.querySelector('#shuffleBtn');
const fullscreenButton = document.querySelector('#fullscreenBtn');
const mainViewButton = document.querySelector('#mainViewBtn');
const leaveButton = document.querySelector('#leaveBtn');
const scoreEditOverlay = document.querySelector('#scoreEditOverlay');
const scoreEditInput = document.querySelector('#scoreEditInput');
const scoreEditLabel = document.querySelector('#scoreEditLabel');
const scoreEditCurrent = document.querySelector('#scoreEditCurrent');
const scoreEditPreview = document.querySelector('#scoreEditPreview');
const scoreEditConfirm = document.querySelector('#scoreEditConfirm');
const scoreEditCancel = document.querySelector('#scoreEditCancel');
let scoreEditMode = 'delta';
const actionButtons = document.querySelectorAll('.action-btn');

let skillUI;
let scene, camera, renderer, controls, tileFactory;
let tableGroup, tileGroup, cursorDot, cursorMaterial, feltMaterial, feltTexture;
let handGuideMaterial = null, handGuideLines = [[], [], [], []], handGuideCounts = [-1, -1, -1, -1];
let backgroundMaterials = [];
let interactiveMeshes = [], dealerMarkerBases = [], mainArrowGroup = null;
let diceMeshes = [], diceFaceMaterials = [], diceRolling = false, diceRollStart = 0, diceRollDuration = 0, diceRollId = 0, diceValues = [1, 1], diceVelocities = [], diceTargetQuaternions = [], diceSettleStartQuaternions = [], diceSettleStartY = [], diceSettleStarted = false, diceVisualSettled = true;
let dealerSeat = null;
const actionEffects = [null, null, null, null], actionTimers = [null, null, null, null];
const scoreEffects = [null, null, null, null], scoreTimers = [null, null, null, null];
let ws, connected = false, heldIds = [], pendingGrabIds = new Set();
let hoveredTileId = null, lastMoveSent = 0;
let dropPreview = null, dropPreviewDirty = false;
let tiles = new Map(), tileMeshes = new Map(), players = [null, null, null, null], scores = [0, 0, 0, 0];
let roundNumber = 1, roundHistory = [], ledgerVisible = false, activeNextRoundProposal = null;
let waitHintVisible = false, waitHintHandSignature = null, handStatusSignature = null;
let discardHintMarkers = new Map(), discardHintGeometry = null, discardHintMaterial = null;
let discardHintRecommendedLabels = new Map(), discardHintLabelGeometry = null, discardHintLabelMaterial = null;
let waitHintAutoOpen = false, waitHintAutoOpenTileId = null;
let waitRemainingCounts = Array(34).fill(0);
let huFlashActive = false, huFlashHandCount = null;
let openSocialSeat = null, openEmojiMenu = false, playerInteractionsEnabled = true, socialInteractionGeneration = 0;
let toastTimer = null, centerNoticeTimer = null, dialogConfirmHandler = null, dialogCancelHandler = null;
let pointerNdc = new THREE.Vector2(2, 2), pointerInside = false;
let pointerClientX = -1, pointerClientY = -1, pointerPositionKnown = false;
const raycaster = new THREE.Raycaster();
const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TABLE_TOP);
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 3.95);
const tempPoint = new THREE.Vector3();
const SOCIAL_ITEMS = [
  { id: 'flower', icon: '🌹', label: '献花', impact: '✨', color: '#f2a7c7' },
  { id: 'heart', icon: '❤️', label: '爱心', impact: '💕', color: '#ff6b88' },
  { id: 'rock', icon: '🪨', label: '石头', impact: '💥', color: '#c4b6a2' },
  { id: 'egg', icon: '🥚', label: '鸡蛋', impact: '💦', color: '#f0d27b' },
];
const EMOJI_REACTIONS = ['😄', '😍', '😉', '😭', '🤔', '🙄', '🤮', '🥵', '☠️', '👍', '👎', '🤏'];
const INTERACTIVE_UI_SELECTOR = '.skillDock, .tactic, dialog, .strategyBox, .watchPanel, .orangePanel, .privateAnswer, .wheelStage, #inkLayer.drawing, .skillHud, .cardDetail, button, input, select, textarea, label, a[href], [role="button"], [role="switch"], .style-panel-content:not([hidden]), .ledger-panel:not([hidden]), .wait-hint-panel:not([hidden]), .score-card, .avatar.interactive, .emoji-menu, .social-menu, .help-overlay:not([hidden]), .dialog-overlay:not([hidden]), .quick-chat-panel:not([hidden]), .live-chat-panel .chat-messages:not(:empty)';
const chat = createTableChat({
  scoreboard: scoreboardRoot,
  effects: document.querySelector('#chatEffects'),
  seatNames: SEAT_NAMES,
  mySeat,
  send,
  onOpen: (quickBounds) => {
    const overlapsQuickChat = (panel) => {
      if (!panel || panel.hidden) return false;
      const { left, right, top, bottom } = panel.getBoundingClientRect();
      return left < quickBounds.right && right > quickBounds.left
        && top < quickBounds.bottom && bottom > quickBounds.top;
    };
    if (overlapsQuickChat(stylePanelContent)) setStylePanelVisible(false);
    if (overlapsQuickChat(ledgerPanel)) setLedgerVisible(false);
    if (overlapsQuickChat(waitHintPanel)) setWaitHintVisible(false);
    if (!overlapsQuickChat(scoreboardRoot.querySelector('.social-menu, .emoji-menu'))) return;
    openSocialSeat = null;
    openEmojiMenu = false;
    renderScoreboards();
  },
});

function makeCanvasTexture(draw, width = 512, height = 512) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function makeWoodTexture() {
  return makeCanvasTexture((ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#4d2f18'); g.addColorStop(.48, '#8a5a30'); g.addColorStop(1, '#513018');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * w;
      ctx.strokeStyle = Math.random() < .7 ? 'rgba(30,15,5,.13)' : 'rgba(220,165,100,.09)';
      ctx.lineWidth = .5 + Math.random() * 2;
      ctx.beginPath();
      for (let y = 0; y <= h; y += 8) {
        const xx = x + Math.sin(y * .018 + i) * 5 + Math.sin(y * .004 + i * .7) * 14;
        if (!y) ctx.moveTo(xx, y); else ctx.lineTo(xx, y);
      }
      ctx.stroke();
    }
  });
}

function makeFeltTexture(baseColor = DEFAULT_TABLE_COLOR) {
  return makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = baseColor; ctx.fillRect(0, 0, w, h);
    const image = ctx.getImageData(0, 0, w, h), data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      const n = (Math.random() - .5) * 12;
      data[i] = Math.max(0, Math.min(255, data[i] + n * .5));
      data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
      data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n * .5));
    }
    ctx.putImageData(image, 0, 0);
  }, 256, 256);
}

function makeFloorTexture() {
  return makeCanvasTexture((ctx, w, h) => {
    const plank = 128;
    for (let y = 0; y < h; y += plank) {
      const shade = .86 + Math.random() * .25;
      ctx.fillStyle = `rgb(${Math.round(116 * shade)},${Math.round(78 * shade)},${Math.round(43 * shade)})`;
      ctx.fillRect(0, y, w, plank);
      for (let i = 0; i < 22; i++) {
        const yy = y + Math.random() * plank;
        ctx.strokeStyle = 'rgba(30,16,7,.12)'; ctx.lineWidth = .8 + Math.random() * 1.5;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 24) ctx.lineTo(x, yy + Math.sin(x * .012 + i) * 2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(20,10,4,.38)'; ctx.fillRect(0, y + plank - 3, w, 3);
    }
  }, 1024, 1024);
}

function makeLabelTexture(text, fontSize = 120) {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = '#f5e7c8'; ctx.font = `900 ${fontSize}px "Microsoft YaHei",serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.shadowColor = '#0008'; ctx.shadowBlur = 8;
  ctx.fillText(text, 128, 132);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}

function makeDieFaceMaterial(value) {
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f7f0df'; ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#c9b995'; ctx.lineWidth = 5; ctx.strokeRect(3, 3, 122, 122);
  const spots = {
    1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]],
    4: [[0, 0], [2, 0], [0, 2], [2, 2]], 5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
    6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
  }[value];
  ctx.fillStyle = '#29251e';
  for (const [x, y] of spots) { ctx.beginPath(); ctx.arc(28 + x * 36, 28 + y * 36, 10, 0, Math.PI * 2); ctx.fill(); }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: .48 });
}

function buildCenterControls(parent) {
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(.92, .98, .16, 64), new THREE.MeshStandardMaterial({ color: '#493522', metalness: .35, roughness: .48 }));
  tray.position.y = TABLE_TOP + .08; tray.castShadow = true; tray.receiveShadow = true; parent.add(tray);
  const well = new THREE.Mesh(new THREE.CylinderGeometry(.78, .82, .045, 64), new THREE.MeshStandardMaterial({ color: '#18271d', roughness: .88 }));
  well.position.y = TABLE_TOP + .175; well.receiveShadow = true; parent.add(well);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.84, .045, 12, 64), new THREE.MeshStandardMaterial({ color: '#d4ad68', metalness: .72, roughness: .28 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = TABLE_TOP + .205; parent.add(ring);
  const diceHitArea = new THREE.Mesh(new THREE.CircleGeometry(.90, 64), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  diceHitArea.rotation.x = -Math.PI / 2; diceHitArea.position.y = TABLE_TOP + .26; diceHitArea.userData.interaction = { kind: 'dice' }; interactiveMeshes.push(diceHitArea); parent.add(diceHitArea);

  const markerPositions = [
    { x: 1.52, z: 0 }, { x: 0, z: 1.52 }, { x: -1.52, z: 0 }, { x: 0, z: -1.52 },
  ];
  const markerMaterial = new THREE.MeshStandardMaterial({ color: '#705438', metalness: .45, roughness: .38, emissive: '#1b1006' });
  for (let seat = 0; seat < 4; seat++) {
    const group = new THREE.Group(); group.position.set(markerPositions[seat].x, TABLE_TOP - .005, markerPositions[seat].z); group.rotation.y = [Math.PI / 2, 0, -Math.PI / 2, Math.PI][seat];
    const base = new THREE.Mesh(new RoundedBoxGeometry(.88, .14, .68, 4, .08), markerMaterial.clone());
    base.position.y = .075; base.castShadow = true; base.receiveShadow = true;
    base.userData.interaction = { kind: 'dealer', seat };
    group.add(base); dealerMarkerBases[seat] = base; interactiveMeshes.push(base);
    const labelTexture = makeLabelTexture(SEAT_NAMES[seat], 116);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(.48, .48), new THREE.MeshBasicMaterial({ map: labelTexture, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    label.rotation.x = -Math.PI / 2; label.position.y = .151; group.add(label);
    parent.add(group);
  }


  diceFaceMaterials = Array.from({ length: 6 }, (_, i) => makeDieFaceMaterial(i + 1));
  const diceGeo = new THREE.BoxGeometry(.42, .42, .42);
  const faceValues = DICE_FACE_VALUES;
  for (let i = 0; i < 2; i++) {
    const materials = faceValues.map((value) => diceFaceMaterials[value - 1]);
    const die = new THREE.Mesh(diceGeo, materials);
    die.position.set(i === 0 ? -.24 : .24, TABLE_TOP + .175 + .21, 0);
    die.castShadow = true; die.receiveShadow = true; die.userData.baseY = die.position.y; die.userData.phase = i * 1.7;
    parent.add(die); diceMeshes.push(die);
  }
  setDiceValues([1, 1]);

  const seat = mySeat, pos = markerPositions[seat];
  mainArrowGroup = new THREE.Group(); mainArrowGroup.position.set(pos.x, TABLE_TOP, pos.z); mainArrowGroup.visible = true;
  const arrowMat = new THREE.MeshStandardMaterial({ color: '#ffe17b', emissive: '#c28b18', emissiveIntensity: 1.4, metalness: .25, roughness: .25 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .36, 12), arrowMat);
  shaft.position.y = .66; shaft.castShadow = true; mainArrowGroup.add(shaft);
  const head = new THREE.Mesh(new THREE.ConeGeometry(.15, .25, 16), arrowMat);
  head.rotation.z = Math.PI; head.position.y = .355; head.castShadow = true; mainArrowGroup.add(head);
  parent.add(mainArrowGroup);
  updateDealerVisual(null);
}

function updateDealerVisual(nextSeat) {
  dealerSeat = Number.isInteger(nextSeat) && nextSeat >= 0 && nextSeat < 4 ? nextSeat : null;
  for (let seat = 0; seat < dealerMarkerBases.length; seat++) {
    const material = dealerMarkerBases[seat].material;
    const selected = dealerSeat === seat;
    material.color.set(selected ? '#d9a83e' : '#705438');
    material.emissive.set(selected ? '#7c4d08' : '#1b1006');
    material.emissiveIntensity = selected ? 1.15 : .35;
  }
}

function normalizeDiceValues(values) {
  return Array.isArray(values) && values.length === 2 ? values.map((v) => Math.max(1, Math.min(6, Math.trunc(Number(v)) || 1))) : [1, 1];
}

function makeDiceTargetQuaternion(value) {
  const faceIndex = DICE_FACE_VALUES.indexOf(value);
  const quaternion = new THREE.Quaternion();
  quaternion.setFromUnitVectors(DICE_FACE_NORMALS[faceIndex], DICE_UP);
  return quaternion;
}

function setDiceValues(values) {
  diceValues = normalizeDiceValues(values);
  diceTargetQuaternions = diceValues.map(makeDiceTargetQuaternion);
  for (let i = 0; i < diceMeshes.length; i++) {
    const die = diceMeshes[i];
    die.quaternion.copy(diceTargetQuaternions[i]);
    die.position.y = die.userData.baseY;
  }
  diceSettleStarted = false; diceVisualSettled = true;
}

function startDiceRoll(durationMs, rollId, spin = [], elapsedMs = 0, targetValues = [1, 1]) {
  if (rollId < diceRollId || (rollId === diceRollId && diceRolling)) return;
  diceRollId = rollId; diceRolling = true; diceVisualSettled = false; diceSettleStarted = false;
  diceRollStart = performance.now() - Math.max(0, elapsedMs); diceRollDuration = Math.max(100, durationMs);
  diceValues = normalizeDiceValues(targetValues);
  diceTargetQuaternions = diceValues.map(makeDiceTargetQuaternion);
  diceVelocities = diceMeshes.map((die, i) => { const v = spin[i] || { x: 12 + i, y: 11 + i, z: 13 + i, phase: i * 1.7 }; die.userData.phase = Number(v.phase) || 0; return { x: Number(v.x) || 12 + i, y: Number(v.y) || 11 + i, z: Number(v.z) || 13 + i }; });
}

function finishDiceRoll(rollId, values) {
  if (rollId < diceRollId) return;
  if (rollId > diceRollId) { diceRollId = rollId; diceRolling = false; setDiceValues(values); return; }
  const finalValues = normalizeDiceValues(values);
  if (diceRolling && !diceVisualSettled) {
    diceValues = finalValues;
    diceTargetQuaternions = diceValues.map(makeDiceTargetQuaternion);
    return;
  }
  diceRolling = false; setDiceValues(finalValues);
}

function updateDiceAnimation(delta, now) {
  if (!diceRolling || diceVisualSettled) return;
  const elapsed = now - diceRollStart, t = Math.min(1, Math.max(0, elapsed / diceRollDuration));
  for (let i = 0; i < diceMeshes.length; i++) {
    const die = diceMeshes[i], velocity = diceVelocities[i];
    if (t < .82) {
      const decay = 1 - t * .72;
      die.rotation.x += velocity.x * delta * decay;
      die.rotation.y += velocity.y * delta * decay;
      die.rotation.z += velocity.z * delta * decay;
      die.position.y = die.userData.baseY + Math.abs(Math.sin(elapsed * .018 + die.userData.phase)) * .2 * (1 - t * .7);
    } else {
      if (!diceSettleStarted) {
        diceSettleStartQuaternions = diceMeshes.map((mesh) => mesh.quaternion.clone());
        diceSettleStartY = diceMeshes.map((mesh) => mesh.position.y);
        diceSettleStarted = true;
      }
      const settle = Math.min(1, Math.max(0, (t - .82) / .18));
      const eased = settle * settle * (3 - 2 * settle);
      die.quaternion.slerpQuaternions(diceSettleStartQuaternions[i], diceTargetQuaternions[i], eased);
      die.position.y = diceSettleStartY[i] + (die.userData.baseY - diceSettleStartY[i]) * eased;
    }
  }
  if (t >= 1) {
    for (let i = 0; i < diceMeshes.length; i++) {
      diceMeshes[i].quaternion.copy(diceTargetQuaternions[i]);
      diceMeshes[i].position.y = diceMeshes[i].userData.baseY;
    }
    diceVisualSettled = true; diceRolling = false;
  }
}

function handGuideSegments(seat, halfWidth) {
  const y = TABLE_TOP + .025, guideDepth = 1.8, inner = HAND_DIST - guideDepth / 2, outer = HAND_DIST + guideDepth / 2;
  if (seat === 0) return [
    [[inner, y, -halfWidth], [outer, y, -halfWidth]],
    [[inner, y, halfWidth], [outer, y, halfWidth]],
  ];
  if (seat === 1) return [
    [[-halfWidth, y, inner], [-halfWidth, y, outer]],
    [[halfWidth, y, inner], [halfWidth, y, outer]],
  ];
  if (seat === 2) return [
    [[-outer, y, -halfWidth], [-inner, y, -halfWidth]],
    [[-outer, y, halfWidth], [-inner, y, halfWidth]],
  ];
  return [
    [[-halfWidth, y, -outer], [-halfWidth, y, -inner]],
    [[halfWidth, y, -outer], [halfWidth, y, -inner]],
  ];
}

function updateHandZoneGuides() {
  if (!handGuideMaterial) return;
  for (let seat = 0; seat < 4; seat++) {
    const count = [...tiles.values()].filter((tile) => tile.area === 'hand' && tile.standing && tile.handSeat === seat).length;
    if (handGuideCounts[seat] === count) continue;
    handGuideCounts[seat] = count;
    const segments = handGuideSegments(seat, handZoneHalfWidth(count));
    for (let index = 0; index < 2; index++) {
      const line = handGuideLines[seat][index];
      if (!line) continue;
      const previousGeometry = line.geometry;
      line.geometry = new THREE.BufferGeometry().setFromPoints(segments[index].map((point) => new THREE.Vector3(...point)));
      line.computeLineDistances();
      previousGeometry.dispose();
    }
  }
}

function buildTable() {
  tableGroup = new THREE.Group();
  const woodTexture = makeWoodTexture(); woodTexture.repeat.set(2, 2);
  feltTexture = makeFeltTexture(DEFAULT_TABLE_COLOR); feltTexture.repeat.set(6, 6);
  const wood = new THREE.MeshPhysicalMaterial({ map: woodTexture, color: '#8a572d', roughness: .36, metalness: .08, clearcoat: .65, clearcoatRoughness: .3 });
  feltMaterial = new THREE.MeshStandardMaterial({ map: feltTexture, color: '#ffffff', roughness: .96 });
  const gold = new THREE.MeshStandardMaterial({ color: '#d2ad60', metalness: .78, roughness: .3, emissive: '#3b2909' });

  const base = new THREE.Mesh(new RoundedBoxGeometry(23, .8, 23, 5, .16), wood);
  base.position.y = 0; base.castShadow = true; base.receiveShadow = true; tableGroup.add(base);
  const top = new THREE.Mesh(new RoundedBoxGeometry(22, .1, 22, 5, .12), feltMaterial);
  top.position.y = .4; top.receiveShadow = true; tableGroup.add(top);
  const edgeY = TABLE_TOP + .025;
  for (const sign of [-1, 1]) {
    const barX = new THREE.Mesh(new THREE.BoxGeometry(21.6, .035, .045), gold);
    barX.position.set(0, edgeY, sign * 10.72); tableGroup.add(barX);
    const barZ = new THREE.Mesh(new THREE.BoxGeometry(.045, .035, 21.6), gold);
    barZ.position.set(sign * 10.72, edgeY, 0); tableGroup.add(barZ);
  }
  for (const x of [-9.4, 9.4]) for (const z of [-9.4, 9.4]) {
    const leg = new THREE.Mesh(new RoundedBoxGeometry(.9, 3.7, .9, 4, .12), wood);
    leg.position.set(x, -2.15, z); leg.castShadow = true; leg.receiveShadow = true; tableGroup.add(leg);
    const foot = new THREE.Mesh(new RoundedBoxGeometry(1.05, .18, 1.05, 4, .08), gold);
    foot.position.set(x, -3.95, z); tableGroup.add(foot);
  }
  buildCenterControls(tableGroup);
  const handZoneLine = new THREE.LineBasicMaterial({ color: '#e2c17c', transparent: true, opacity: .32, depthWrite: false });
  for (const zone of [
    { x: HAND_DIST, z: 0, w: 1.8, h: 14.8 },
    { x: 0, z: HAND_DIST, w: 14.8, h: 1.8 },
    { x: -HAND_DIST, z: 0, w: 1.8, h: 14.8 },
    { x: 0, z: -HAND_DIST, w: 14.8, h: 1.8 },
  ]) {
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(zone.w, zone.h)), handZoneLine);
    outline.rotation.x = -Math.PI / 2;
    outline.position.set(zone.x, TABLE_TOP + .012, zone.z);
    tableGroup.add(outline);
  }
  handGuideMaterial = new THREE.LineDashedMaterial({ color: '#a9bfcc', transparent: true, opacity: .52, dashSize: .16, gapSize: .12, depthWrite: false });
  handGuideLines = [[], [], [], []];
  handGuideCounts = [-1, -1, -1, -1];
  for (let seat = 0; seat < 4; seat++) {
    for (const segment of handGuideSegments(seat, handZoneHalfWidth(0))) {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(segment.map((point) => new THREE.Vector3(...point))), handGuideMaterial);
      line.computeLineDistances();
      line.visible = seat === mySeat;
      tableGroup.add(line);
      handGuideLines[seat].push(line);
    }
  }
  scene.add(tableGroup);
}

function buildEnvironment() {
  const floorTexture = makeFloorTexture(); floorTexture.repeat.set(9, 9);
  const floorMaterial = new THREE.MeshStandardMaterial({ map: floorTexture, roughness: .82 });
  backgroundMaterials = [{ material: floorMaterial, baseColor: floorMaterial.color.clone() }];
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), floorMaterial);
  floorMesh.rotation.x = -Math.PI / 2; floorMesh.position.y = -4.05; floorMesh.receiveShadow = true; scene.add(floorMesh);
  const wallMaterial = new THREE.MeshStandardMaterial({ color: '#554535', roughness: .94, side: THREE.DoubleSide });
  backgroundMaterials.push({ material: wallMaterial, baseColor: wallMaterial.color.clone() });
  const wallGeo = new THREE.PlaneGeometry(120, 24);
  const walls = [
    [0, 8, -58, 0], [0, 8, 58, Math.PI], [-58, 8, 0, Math.PI / 2], [58, 8, 0, -Math.PI / 2],
  ];
  for (const [x, y, z, ry] of walls) {
    const wall = new THREE.Mesh(wallGeo, wallMaterial); wall.position.set(x, y, z); wall.rotation.y = ry; scene.add(wall);
  }
}

function initScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#30271e');
  scene.fog = new THREE.Fog('#30271e', 38, 100);
  camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, .1, 180);
  camera.position.set(...DEFAULT_CAMERA_POSITIONS[mySeat]); camera.lookAt(0, .4, 0);
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.tabIndex = -1;
  app.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, .45, 0); controls.enableDamping = true; controls.dampingFactor = .055;
  controls.minDistance = 13; controls.maxDistance = 39; controls.maxPolarAngle = Math.PI * .48;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: null };
  controls.screenSpacePanning = false;
  controls.update(); controls.saveState();
  controls.addEventListener('change', () => { dropPreviewDirty = true; });

  scene.add(new THREE.AmbientLight('#fff0d6', .7));
  scene.add(new THREE.HemisphereLight('#fff4dd', '#594632', .8));
  const key = new THREE.DirectionalLight('#ffe5bc', 2.1); key.position.set(7, 18, 9); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = -16; key.shadow.camera.right = 16;
  key.shadow.camera.top = 16; key.shadow.camera.bottom = -16; key.shadow.bias = -.0005; key.shadow.radius = 4; scene.add(key);
  const fill = new THREE.PointLight('#ffb779', .65, 38); fill.position.set(-8, 7, -6); scene.add(fill);
  const rim = new THREE.PointLight('#8fd2b6', .45, 36); rim.position.set(8, 6, 8); scene.add(rim);

  buildEnvironment(); buildTable();
  tileGroup = new THREE.Group(); scene.add(tileGroup);
  cursorMaterial = new THREE.MeshBasicMaterial({ color: '#e84d4d', depthTest: false, transparent: true, opacity: .95 });
  cursorDot = new THREE.Mesh(new THREE.SphereGeometry(.12, 16, 12), cursorMaterial);
  cursorDot.renderOrder = 1000; cursorDot.visible = false; scene.add(cursorDot);
}

function showToast(message, duration = 1500) {
  toastEl.textContent = message; toastEl.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), duration);
}

function showCenterNotice(message, duration = 3200) {
  centerNoticeEl.textContent = message;
  centerNoticeEl.classList.add('show');
  clearTimeout(centerNoticeTimer);
  centerNoticeTimer = setTimeout(() => centerNoticeEl.classList.remove('show'), duration);
}

function closeDialog() {
  dialogOverlay.hidden = true;
  dialogConfirmHandler = null;
  dialogCancelHandler = null;
}

function openDialog({ title, message, confirmText = '确认', cancelText = '取消', showConfirm = true, showCancel = true, onConfirm = null, onCancel = null }) {
  chat.dismissInteraction();
  dialogTitle.textContent = title;
  dialogMessage.textContent = message;
  dialogConfirm.textContent = confirmText;
  dialogCancel.textContent = cancelText;
  dialogConfirm.hidden = !showConfirm;
  dialogCancel.hidden = !showCancel;
  dialogConfirm.disabled = false;
  dialogCancel.disabled = false;
  dialogConfirmHandler = onConfirm;
  dialogCancelHandler = onCancel;
  dialogConfirm.onclick = () => dialogConfirmHandler?.();
  dialogCancel.onclick = () => dialogCancelHandler?.();
  dialogOverlay.hidden = false;
}

function showNextRoundDialog(proposal) {
  activeNextRoundProposal = proposal;
  const required = Number.isInteger(proposal.required) ? proposal.required : 4;
  const approved = proposal.approvals.includes(mySeat);
  const approvalText = `已确认 ${proposal.approvals.length}/${required} 位在线玩家`;
  const { change, proposalId } = proposal;
  const onCancel = () => send({ type: 'NEXT_ROUND_CANCEL', proposalId });
  if (change) {
    const reason = { joined: '加入牌桌', reconnected: '重新连接', left: '离开牌桌', disconnected: '断开连接' }[change.reason];
    openDialog({
      title: '在线玩家已变化',
      message: `${SEAT_NAMES[change.seat]}位${change.name}已${reason}。本次申请暂停，原申请${approvalText}。\n建议取消本次申请，由当前在线玩家重新发起。`,
      showConfirm: false,
      cancelText: '取消本次申请',
      onCancel,
    });
    return;
  }
  if (mySeat === proposal.requesterSeat && required === 1 && !approved) {
    openDialog({
      title: '确认开始下一局？',
      message: '当前只有你一人在线。确认后将立即开始下一局。',
      confirmText: '确认开始',
      cancelText: '取消',
      onConfirm: () => { dialogConfirm.disabled = true; send({ type: 'NEXT_ROUND_CONFIRM', proposalId: proposal.proposalId }); },
      onCancel: () => send({ type: 'NEXT_ROUND_CANCEL', proposalId: proposal.proposalId }),
    });
  } else if (mySeat === proposal.requesterSeat) {
    openDialog({
      title: '下一局申请已发出',
      message: `你已发起下一局申请。${approvalText}，等待其他在线玩家确认。`,
      showConfirm: false,
      cancelText: '撤回申请',
      onCancel: () => send({ type: 'NEXT_ROUND_CANCEL', proposalId: proposal.proposalId }),
    });
  } else if (approved) {
    openDialog({
      title: '已同意开始下一局',
      message: `${proposal.requesterName}（${SEAT_NAMES[proposal.requesterSeat]}位）申请开始第 ${roundNumber + 1} 局。${approvalText}。`,
      showConfirm: false,
      cancelText: '拒绝申请',
      onCancel: () => send({ type: 'NEXT_ROUND_CANCEL', proposalId: proposal.proposalId }),
    });
  } else {
    openDialog({
      title: '下一局申请',
      message: `${proposal.requesterName}（${SEAT_NAMES[proposal.requesterSeat]}位）申请开始第 ${roundNumber + 1} 局。
${approvalText}。是否同意？`,
      confirmText: '同意下一局',
      cancelText: '拒绝',
      onConfirm: () => { dialogConfirm.disabled = true; send({ type: 'NEXT_ROUND_CONFIRM', proposalId: proposal.proposalId }); },
      onCancel: () => send({ type: 'NEXT_ROUND_CANCEL', proposalId: proposal.proposalId }),
    });
  }
}

function updateRoundDisplay() {
  roundStatusEl.textContent = `对局数：${roundNumber}`;
}

function formatScore(value) { return `${value > 0 ? '+' : ''}${value}`; }

function renderLedger() {
  if (!ledgerScroll) return;
  const previousScroll = ledgerScroll.scrollTop;
  const table = document.createElement('table'); table.className = 'ledger-table';
  const thead = document.createElement('thead'), header = document.createElement('tr');
  const roundHead = document.createElement('th'); roundHead.textContent = '局数'; header.append(roundHead);
  for (let seat = 0; seat < 4; seat++) {
    const th = document.createElement('th');
    th.textContent = `${SEAT_NAMES[seat]}位${seat === mySeat ? ' · 你' : ''}`;
    if (seat === mySeat) th.classList.add('my-seat');
    header.append(th);
  }
  thead.append(header); table.append(thead);
  const tbody = document.createElement('tbody');
  const rows = roundHistory.map((record) => ({ ...record, current: false }));
  rows.push({ round: roundNumber, scores: [...scores], current: true });
  for (const record of rows) {
    const tr = document.createElement('tr');
    if (record.current) tr.classList.add('current-round');
    const roundCell = document.createElement('td'); roundCell.className = 'round-label'; roundCell.textContent = record.current ? `第${record.round}局 · 进行中` : `第${record.round}局`;
    tr.append(roundCell);
    for (let seat = 0; seat < 4; seat++) {
      const td = document.createElement('td'); if (seat === mySeat) td.classList.add('my-seat');
      const score = document.createElement('span'); score.className = 'ledger-cell-score'; score.textContent = formatScore(record.scores[seat]);
      td.append(score); tr.append(td);
    }
    tbody.append(tr);
  }
  const previousTotals = roundHistory.length ? roundHistory[roundHistory.length - 1].totals : [0, 0, 0, 0];
  const totalRow = document.createElement('tr'); totalRow.className = 'total-row';
  const totalLabel = document.createElement('td'); totalLabel.textContent = '累计总分'; totalRow.append(totalLabel);
  for (let seat = 0; seat < 4; seat++) {
    const td = document.createElement('td'); if (seat === mySeat) td.classList.add('my-seat');
    td.textContent = formatScore((previousTotals[seat] || 0) + scores[seat]);
    totalRow.append(td);
  }
  const tfoot = document.createElement('tfoot'); tfoot.append(totalRow);
  table.append(tbody, tfoot); ledgerScroll.replaceChildren(table); ledgerScroll.scrollTop = previousScroll;
}

function setLedgerVisible(visible) {
  ledgerVisible = !!visible;
  ledgerPanel.hidden = !ledgerVisible;
  ledgerToggle.setAttribute('aria-expanded', String(ledgerVisible));
  const label = ledgerVisible ? '收起流水' : '展开流水';
  ledgerToggle.title = label;
  ledgerToggle.setAttribute('aria-label', label);
  if (ledgerVisible) { renderLedger(); ledgerScroll.scrollTop = ledgerScroll.scrollHeight; }
}

function getOwnStandingHandTiles() {
  return [...tiles.values()].filter((tile) =>
    tile.area === 'hand' && tile.standing && tile.handSeat === mySeat &&
    tile.heldBy === null && !tile.concealed && tile.type !== 'unknown'
  );
}

function waitTileIndex(tile) {
  const value = Number(tile.value);
  if (tile.type === 'tiao' && Number.isInteger(value) && value >= 1 && value <= 9) return value - 1;
  if (tile.type === 'tong' && Number.isInteger(value) && value >= 1 && value <= 9) return value + 8;
  if (tile.type === 'wan' && Number.isInteger(value) && value >= 1 && value <= 9) return value + 17;
  if (tile.type === 'feng') {
    const honors = ['東', '南', '西', '北', '中', '發', '白'];
    const index = honors.indexOf(String(tile.value));
    if (index >= 0) return index + 27;
  }
  return -1;
}

function getWaitRemainingCounts() {
  return Array.isArray(waitRemainingCounts) && waitRemainingCounts.length === 34
    ? [...waitRemainingCounts]
    : Array(34).fill(0);
}

function appendWaitItems(container, waits, prefix) {
  container.replaceChildren();
  for (const wait of waits) {
    const item = document.createElement('div');
    item.className = `${prefix}-item`;

    const image = document.createElement('div');
    image.className = `${prefix}-tile${wait.remaining === 0 ? ' unavailable' : ''}`;
    image.setAttribute('role', 'img');
    image.setAttribute('aria-label', `${wait.type === 'feng' ? wait.value : `${wait.value}${wait.type === 'tiao' ? '条' : wait.type === 'tong' ? '筒' : '万'}`}`);
    paintTile(image,wait.atlasIndex);

    const remaining = document.createElement('span');
    remaining.className = `${prefix}-remaining`;
    remaining.textContent = `余${wait.remaining}`;

    item.append(image, remaining);
    container.append(item);
  }
}

function renderWaitHintPanel(force = false, handOverride = null, resultOverride = null) {
  if (!waitHintContent) return;
  const hand = handOverride || getOwnStandingHandTiles();
  const remainingCounts = getWaitRemainingCounts();
  const signature = `${hand.map((tile) => `${tile.type}:${tile.value}`).sort().join('|')}#${skillUI?.wild()}:${remainingCounts.join(',')}`;
  if (!force && signature === waitHintHandSignature) return;
  waitHintHandSignature = signature;
  const result = resultOverride || getMahjongWaits(hand, remainingCounts,skillUI?.wild());
  waitHintTotal.textContent = result.status === 'TENPAI' ? `共${result.totalRemaining}${result.waits.some(w=>w.wild)?' + ?':''}` : '';
  waitHintContent.replaceChildren();

  if (result.status === 'HAND_COUNT_ERROR' || result.status === 'INVALID_HAND') {
    const message = document.createElement('div');
    message.className = 'wait-hint-message';
    message.textContent = '请检查手牌数目';
    waitHintContent.append(message);
    return;
  }

  if (result.status === 'NOT_TENPAI' || !result.waits.length) {
    const message = document.createElement('div');
    message.className = 'wait-hint-message';
    message.textContent = '暂未听牌';
    waitHintContent.append(message);
    return;
  }

  appendWaitItems(waitHintContent, result.waits, 'wait-hint');
}

function createDiscardHintLabelResources() {
  if (discardHintLabelGeometry) return;
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 196px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  ctx.fillStyle = '#f0a52f';
  ctx.save();
  ctx.translate(0, 128);
  ctx.scale(1, 1.15);
  ctx.fillText('荐', 128, 0);
  ctx.restore();
  //ctx.fillText('荐', 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  discardHintLabelGeometry = new THREE.PlaneGeometry(.24, .24);
  discardHintLabelMaterial = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    toneMapped: false,
  });
}


function updateDiscardHintMarkers(hand) {
  if (!discardHintToggle.checked) {
    for (const marker of discardHintMarkers.values()) scene.remove(marker);
    discardHintMarkers.clear();
    for (const label of discardHintRecommendedLabels.values()) scene.remove(label);
    discardHintRecommendedLabels.clear();
    return;
  }
  const candidates = new Map();
  const remainingCounts = getWaitRemainingCounts();
  if ([2, 5, 8, 11, 14].includes(hand.length)) {
    for (const tile of hand) {
      const afterDiscard = hand.filter((item) => item.id !== tile.id);
      const result = getMahjongWaits(afterDiscard, remainingCounts,skillUI?.wild());
      if (result.status === 'TENPAI') candidates.set(tile.id, { tile, totalRemaining: result.totalRemaining });
    }
  }

  const recommendedIds = new Set();
  if (candidates.size) {
    const totals = [...candidates.values()].map((candidate) => candidate.totalRemaining);
    const maxRemaining = Math.max(...totals);
    if (totals.some((total) => total < maxRemaining)) {
      for (const [id, candidate] of candidates) {
        if (candidate.totalRemaining === maxRemaining) recommendedIds.add(id);
      }
    }
  }

  for (const [id, marker] of discardHintMarkers) {
    if (candidates.has(id)) continue;
    scene.remove(marker);
    discardHintMarkers.delete(id);
  }
  for (const [id, label] of discardHintRecommendedLabels) {
    if (recommendedIds.has(id)) continue;
    scene.remove(label);
    discardHintRecommendedLabels.delete(id);
  }

  if (!candidates.size) return;
  if (!discardHintGeometry) {
    discardHintGeometry = new THREE.ConeGeometry(.14, .22, 3);
    discardHintMaterial = new THREE.MeshStandardMaterial({
      color: '#f0a52f', emissive: '#a84b08', emissiveIntensity: .48,
      metalness: .28, roughness: .34,
    });
  }
  if (recommendedIds.size) createDiscardHintLabelResources();

  for (const [id, candidate] of candidates) {
    const tile = candidate.tile;
    let marker = discardHintMarkers.get(id);
    if (!marker) {
      marker = new THREE.Mesh(discardHintGeometry, discardHintMaterial);
      marker.rotation.set(0, SEAT_YAW[mySeat], Math.PI);
      marker.userData.tileId = id;
      marker.castShadow = true;
      marker.receiveShadow = false;
      marker.renderOrder = 6;
      scene.add(marker);
      discardHintMarkers.set(id, marker);
    }
    const mesh = tileMeshes.get(id);
    const position = mesh?.position || tile.position;
    marker.position.set(position.x, position.y + TILE_H / 2 + .16, position.z);

    if (recommendedIds.has(id)) {
      let label = discardHintRecommendedLabels.get(id);
      if (!label) {
        label = new THREE.Mesh(discardHintLabelGeometry, discardHintLabelMaterial);
        label.rotation.y = SEAT_YAW[mySeat];
        label.userData.tileId = id;
        label.renderOrder = 7;
        scene.add(label);
        discardHintRecommendedLabels.set(id, label);
      }
      label.position.set(position.x, position.y + TILE_H / 2 + .45, position.z);
    }
  }
}

function updateHandStatus() {
  const hand = getOwnStandingHandTiles();
  const remainingCounts = getWaitRemainingCounts();
  const signature = `${hand.map((tile) => `${tile.id}:${tile.type}:${tile.value}`).sort().join('|')}#${skillUI?.wild()}:${remainingCounts.join(',')}`;
  if (signature === handStatusSignature) {
    if (waitHintVisible || waitHintAutoOpen) renderWaitHintPanel(false, hand);
    return;
  }
  handStatusSignature = signature;
  const waitResult = getMahjongWaits(hand, remainingCounts,skillUI?.wild());
  waitHintButton.classList.toggle('tenpai', waitResult.status === 'TENPAI');
  if (huFlashActive && (hand.length !== huFlashHandCount||!isWinningHand(hand))) {
    huFlashActive = false;
    huFlashHandCount = null;
  }
  if (!huFlashActive && isWinningHand(hand)) {
    huFlashActive = true;
    huFlashHandCount = hand.length;
  }
  huButton?.classList.toggle('hu-ready', huFlashActive);
  updateDiscardHintMarkers(hand);
  if (waitHintVisible || waitHintAutoOpen) renderWaitHintPanel(false, hand, waitResult);
}

function syncWaitHintPanel(force = false, hand = null, result = null) {
  const visible = waitHintVisible || waitHintAutoOpen;
  waitHintPanel.hidden = !visible;
  waitHintButton.setAttribute('aria-expanded', String(visible));
  waitHintButton.classList.toggle('active', visible);
  if (visible) renderWaitHintPanel(force, hand, result);
}

function openWaitHintForDiscard(tileId, hand, result) {
  waitHintAutoOpen = true;
  waitHintAutoOpenTileId = tileId;
  syncWaitHintPanel(true, hand, result);
}

function closeWaitHintAutoOpen() {
  if (!waitHintAutoOpen) return;
  waitHintAutoOpen = false;
  waitHintAutoOpenTileId = null;
  syncWaitHintPanel(true);
}

function setWaitHintVisible(visible) {
  waitHintVisible = !!visible;
  syncWaitHintPanel(true);
}

function bindStyleControls() {
  const background = document.querySelector('#backgroundBrightness');
  const backgroundValue = document.querySelector('#backgroundBrightnessValue');
  const tableColor = document.querySelector('#tableColor');
  const tableBrightness = document.querySelector('#tableBrightness');
  const tableBrightnessValue = document.querySelector('#tableBrightnessValue');
  const backColor = document.querySelector('#backColor');
  const faceBrightness = document.querySelector('#faceBrightness');
  const faceBrightnessValue = document.querySelector('#faceBrightnessValue');
  const baseBackground = new THREE.Color('#30271e');
  const applyBackground = () => {
    const value = Number(background.value);
    const color = baseBackground.clone().multiplyScalar(value);
    scene.background.copy(color); scene.fog.color.copy(color);
    for (const entry of backgroundMaterials) entry.material.color.copy(entry.baseColor).multiplyScalar(value);
    backgroundValue.textContent = value.toFixed(2);
  };
  const applyTableBrightness = () => {
    const value = Number(tableBrightness.value);
    feltMaterial.color.setScalar(value);
    tableBrightnessValue.textContent = value.toFixed(2);
  };
  background.addEventListener('input', applyBackground);
  tableColor.addEventListener('change', () => {
    const nextTexture = makeFeltTexture(tableColor.value); nextTexture.repeat.set(6, 6);
    const previousTexture = feltMaterial.map;
    feltMaterial.map = nextTexture; feltTexture = nextTexture;
    applyTableBrightness();
    feltMaterial.needsUpdate = true;
    previousTexture?.dispose();
  });
  tableBrightness.addEventListener('input', applyTableBrightness);
  backColor.addEventListener('change', () => tileFactory.setBackColor(backColor.value));
  faceBrightness.addEventListener('input', () => {
    const value = Number(faceBrightness.value);
    tileFactory.setFaceBrightness(value);
    faceBrightnessValue.textContent = value.toFixed(2);
  });
  applyBackground();
  applyTableBrightness();
  tileFactory.setBackColor(backColor.value);
  tileFactory.setFaceBrightness(Number(faceBrightness.value));
}

function setStatus(text, online = connected) {
  statusEl.textContent = text;
  statusEl.classList.toggle('online', online);
  statusEl.classList.toggle('offline', !online);
}

function toggleSocialMenu(seat) {
  if (!playerInteractionsEnabled || seat === mySeat || !players[seat]?.connected) return;
  openEmojiMenu = false;
  openSocialSeat = openSocialSeat === seat ? null : seat;
  renderScoreboards();
}

function toggleEmojiMenu() {
  if (!playerInteractionsEnabled || !players[mySeat]?.connected) return;
  openSocialSeat = null;
  openEmojiMenu = !openEmojiMenu;
  renderScoreboards();
}

function sendEmojiReaction(emoji) {
  if (!playerInteractionsEnabled || !EMOJI_REACTIONS.includes(emoji)) return;
  send({ type: 'EMOJI_REACTION', emoji });
  openEmojiMenu = false;
  renderScoreboards();
}

function animateEmojiReaction(message) {
  if (!playerInteractionsEnabled) return;
  const seat = Number(message.seat), emoji = String(message.emoji || '');
  if (!Number.isInteger(seat) || seat < 0 || seat > 3 || !EMOJI_REACTIONS.includes(emoji)) return;
  const avatar = scoreboardRoot.querySelector(`.score-card[data-seat="${seat}"] .avatar`);
  if (!avatar) return;
  const rect = avatar.getBoundingClientRect(), card = avatar.closest('.score-card');
  let left = rect.left + rect.width / 2, top = rect.top - 6, position = 'above';
  if (card?.classList.contains('top')) { top = rect.bottom + 6; position = 'below'; }
  else if (card?.classList.contains('left')) { left = rect.right + 7; top = rect.top + rect.height / 2; position = 'right'; }
  else if (card?.classList.contains('right')) { left = rect.left - 7; top = rect.top + rect.height / 2; position = 'left'; }
  const bubble = document.createElement('div');
  bubble.className = 'emoji-reaction-bubble'; bubble.dataset.position = position; bubble.textContent = emoji;
  bubble.setAttribute('aria-hidden', 'true');
  bubble.style.left = `${Math.max(8, Math.min(innerWidth - 8, left))}px`;
  bubble.style.top = `${Math.max(8, Math.min(innerHeight - 8, top))}px`;
  socialEffectsRoot.append(bubble);
  const transforms = {
    above: ['translate(-50%,-78%) scale(.62)', 'translate(-50%,-100%) scale(1.08)', 'translate(-50%,-100%) scale(1)', 'translate(-50%,-124%) scale(.92)'],
    below: ['translate(-50%, -22%) scale(.62)', 'translate(-50%, 0) scale(1.08)', 'translate(-50%, 0) scale(1)', 'translate(-50%, 24%) scale(.92)'],
    left: ['translate(-78%,-50%) scale(.62)', 'translate(-100%,-50%) scale(1.08)', 'translate(-100%,-50%) scale(1)', 'translate(-124%,-50%) scale(.92)'],
    right: ['translate(-22%,-50%) scale(.62)', 'translate(0,-50%) scale(1.08)', 'translate(0,-50%) scale(1)', 'translate(24%,-50%) scale(.92)'],
  }[position];
  const animation = bubble.animate([
    { transform: transforms[0], opacity: 0 },
    { transform: transforms[1], opacity: 1, offset: .12 },
    { transform: transforms[2], opacity: 1, offset: .78 },
    { transform: transforms[3], opacity: 0 },
  ], { duration: 3200, easing: 'ease-out' });
  animation.onfinish = () => bubble.remove();
}

function sendSocialInteraction(targetSeat, item) {
  if (!playerInteractionsEnabled || targetSeat === mySeat || !SOCIAL_ITEMS.some((entry) => entry.id === item)) return;
  send({ type: 'SOCIAL_INTERACTION', targetSeat, item });
}

function showSocialImpact(targetAvatar, item) {
  if (!playerInteractionsEnabled) return;
  const entry = SOCIAL_ITEMS.find((value) => value.id === item);
  if (!entry || !targetAvatar) return;
  targetAvatar.style.setProperty('--social-hit-color', entry.color);
  targetAvatar.classList.remove('social-hit');
  void targetAvatar.offsetWidth;
  targetAvatar.classList.add('social-hit');
  setTimeout(() => targetAvatar.classList.remove('social-hit'), 850);
  const rect = targetAvatar.getBoundingClientRect();
  const impact = document.createElement('div');
  impact.className = 'social-impact'; impact.textContent = entry.impact;
  impact.style.left = `${rect.left + rect.width / 2}px`; impact.style.top = `${rect.top + rect.height / 2}px`;
  socialEffectsRoot.append(impact);
  const animation = impact.animate([
    { transform: 'translate(-50%,-50%) scale(.35) rotate(-18deg)', opacity: 0 },
    { transform: 'translate(-50%,-70%) scale(1.35) rotate(12deg)', opacity: 1, offset: .35 },
    { transform: 'translate(-50%,-115%) scale(.8) rotate(0deg)', opacity: 0 },
  ], { duration: 520, easing: 'ease-out' });
  animation.onfinish = () => impact.remove();
}

function animateSocialInteraction(message) {
  if (!playerInteractionsEnabled) return;
  const generation = socialInteractionGeneration;
  const entry = SOCIAL_ITEMS.find((value) => value.id === message.item);
  const sourceAvatar = scoreboardRoot.querySelector(`.score-card[data-seat="${message.fromSeat}"] .avatar`);
  const targetAvatar = scoreboardRoot.querySelector(`.score-card[data-seat="${message.targetSeat}"] .avatar`);
  if (!entry || !sourceAvatar || !targetAvatar) return;
  const sourceRect = sourceAvatar.getBoundingClientRect(), targetRect = targetAvatar.getBoundingClientRect();
  const startX = sourceRect.left + sourceRect.width / 2, startY = sourceRect.top + sourceRect.height / 2;
  const endX = targetRect.left + targetRect.width / 2, endY = targetRect.top + targetRect.height / 2;
  const dx = endX - startX, dy = endY - startY;
  const arc = -Math.min(105, Math.max(48, Math.hypot(dx, dy) * .13));
  const projectile = document.createElement('div');
  projectile.className = `social-projectile social-projectile-${entry.id}`; projectile.textContent = entry.icon;
  projectile.style.left = `${startX}px`; projectile.style.top = `${startY}px`;
  socialEffectsRoot.append(projectile);
  const animation = projectile.animate([
    { transform: 'translate(-50%,-50%) translate(0px,0px) scale(.55) rotate(-18deg)', opacity: .15 },
    { transform: `translate(-50%,-50%) translate(${dx * .5}px,${dy * .5 + arc}px) scale(1.2) rotate(185deg)`, opacity: 1, offset: .56 },
    { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(.72) rotate(360deg)`, opacity: .25 },
  ], { duration: 720, easing: 'cubic-bezier(.18,.72,.25,1)' });
  animation.onfinish = () => {
    projectile.remove();
    if (!playerInteractionsEnabled || generation !== socialInteractionGeneration) return;
    const currentTarget = scoreboardRoot.querySelector(`.score-card[data-seat="${message.targetSeat}"] .avatar`);
    showSocialImpact(currentTarget || targetAvatar, entry.id);
  };
}

function renderScoreboards() {
  if (!playerInteractionsEnabled) { openSocialSeat = null; openEmojiMenu = false; }
  if (openSocialSeat !== null && (openSocialSeat === mySeat || !players[openSocialSeat]?.connected)) openSocialSeat = null;
  if (!players[mySeat]?.connected) openEmojiMenu = false;
  const restoreChatFocus = document.activeElement === chat.quickToggle;
  chat.setOnline(connected && !!players[mySeat]?.connected);
  scoreboardRoot.replaceChildren();
  const positions = ['bottom', 'left', 'top', 'right'];
  for (let seat = 0; seat < 4; seat++) {
    const relative = (seat - mySeat + 4) % 4;
    const player = players[seat];
    const card = document.createElement('div');
    card.dataset.seat = String(seat);
    card.className = `score-card ${positions[relative]}${seat === mySeat ? ' me' : ''}${player && !player.connected ? ' disconnected' : ''}${openSocialSeat === seat ? ' social-open' : ''}${seat === mySeat && openEmojiMenu ? ' emoji-open' : ''}`;
    const avatarWrap = document.createElement('div'); avatarWrap.className = 'avatar-wrap';
    const avatar = document.createElement('div'); avatar.className = 'avatar'; avatar.textContent = player?.avatar || '👤';
    if (player?.connected && playerInteractionsEnabled) {
      avatar.classList.add('interactive'); avatar.setAttribute('role', 'button'); avatar.tabIndex = 0;
      avatar.title = seat === mySeat ? '点击选择表情' : `点击与${SEAT_NAMES[seat]}位${player.name}互动`;
      avatar.addEventListener('click', (event) => { event.stopPropagation(); seat === mySeat ? toggleEmojiMenu() : toggleSocialMenu(seat); });
      avatar.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); seat === mySeat ? toggleEmojiMenu() : toggleSocialMenu(seat); }
      });
    }
    avatarWrap.append(avatar);
    if (seat === mySeat && openEmojiMenu && playerInteractionsEnabled) {
      const menu = document.createElement('div'); menu.className = 'emoji-menu'; menu.setAttribute('aria-label', '选择表情');
      for (const emoji of EMOJI_REACTIONS) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'emoji-option'; button.textContent = emoji; button.title = `发送 ${emoji}`;
        button.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); sendEmojiReaction(emoji); });
        menu.append(button);
      }
      avatarWrap.append(menu);
    }
    if (openSocialSeat === seat && playerInteractionsEnabled) {
      const menu = document.createElement('div'); menu.className = 'social-menu';
      for (const item of SOCIAL_ITEMS) {
        const button = document.createElement('button'); button.type = 'button'; button.className = `social-option social-option-${item.id}`;
        button.title = item.label; button.innerHTML = `<span class="social-icon">${item.icon}</span><span>${item.label}</span>`;
        button.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); sendSocialInteraction(seat, item.id); });
        menu.append(button);
      }
      avatarWrap.append(menu);
    }
    const info = document.createElement('div'); info.style.minWidth = '0';
    const dir = document.createElement('div'); dir.className = 'seat'; dir.textContent = `${SEAT_NAMES[seat]}位${seat === mySeat ? ' · 你' : ''}`;
    const name = document.createElement('div'); name.className = 'name'; name.textContent = player?.name || '等待玩家';
    const previousTotals = roundHistory.length ? roundHistory[roundHistory.length - 1].totals : [0, 0, 0, 0];
    const scoreLines = document.createElement('div'); scoreLines.className = 'score-lines';
    const currentRow = document.createElement('div'); currentRow.className = 'score-row';
    const currentLabel = document.createElement('span'); currentLabel.className = 'score-label'; currentLabel.textContent = '本局';
    const currentScore = document.createElement('span'); currentScore.className = `score${scores[seat] < 0 ? ' negative' : ''}`; currentScore.textContent = formatScore(scores[seat]);
    currentRow.append(currentLabel, currentScore);
    const totalRow = document.createElement('div'); totalRow.className = 'score-row';
    const totalLabel = document.createElement('span'); totalLabel.className = 'score-label'; totalLabel.textContent = '总分';
    const totalValue = (previousTotals[seat] || 0) + scores[seat];
    const totalScore = document.createElement('span'); totalScore.className = `score total${totalValue < 0 ? ' negative' : ''}`; totalScore.textContent = formatScore(totalValue);
    totalRow.append(totalLabel, totalScore);
    scoreLines.append(currentRow, totalRow);
    info.append(dir, name, scoreLines);
    if (seat === mySeat && player?.connected) card.append(chat.quickToggle);
    card.append(avatarWrap);
    card.append(info);
    if (seat === mySeat) {
      const edit = document.createElement('button'); edit.className = 'edit'; edit.textContent = '计分';
      edit.title = '修改自己的本局分数';
      edit.addEventListener('click', openScoreEditor);
      card.append(edit);
    }
    scoreboardRoot.append(card);
    applyActionEffect(card, seat);
    applyScoreEffect(card, seat);
  }
  if (restoreChatFocus) chat.quickToggle.focus({ preventScroll: true });
  skillUI?.decorate();
  chat.repositionBubbles();
  updateRoundDisplay();
  renderLedger();
}

const doubleScore=document.querySelector('#doubleScore');
function scoreFactor(){return scoreEditMode==='delta'&&skillUI?.isAllin()&&doubleScore.checked?2:1}
doubleScore.onchange=updateScoreEditPreview;
function updateScoreEditPreview() {
  doubleScore.parentNode.hidden=!(skillUI?.isAllin()&&scoreEditMode==='delta');
  const raw = scoreEditInput.value.trim();
  const value = Number(raw)*scoreFactor();
  const valid = raw !== '' && Number.isSafeInteger(value) && Math.abs(value) <= 100000;
  const delta = valid ? (scoreEditMode === 'delta' ? value : value - scores[mySeat]) : 0;
  const next = valid ? scores[mySeat] + delta : scores[mySeat];
  scoreEditPreview.textContent = valid ? `修改后本局得分：${formatScore(next)}（本次变化 ${delta > 0 ? '+' : ''}${delta}）` : '请输入 -100000 至 100000 的整数';
  scoreEditConfirm.disabled = !valid || !Number.isSafeInteger(next);
}

function setScoreEditMode(mode) {
  scoreEditMode = mode === 'set' ? 'set' : 'delta';
  document.querySelectorAll('[data-score-mode]').forEach((button) => button.classList.toggle('active', button.dataset.scoreMode === scoreEditMode));
  scoreEditLabel.textContent = scoreEditMode === 'delta' ? '分数增量' : '设定分数';
  scoreEditInput.value = scoreEditMode === 'delta' ? '10' : String(scores[mySeat]);
  updateScoreEditPreview();
}

function openScoreEditor() {
  doubleScore.checked=false;
  chat.dismissInteraction();
  scoreEditCurrent.textContent = `当前本局分数：${formatScore(scores[mySeat])} · 仅能修改自己的方位计分板`;
  setScoreEditMode('delta');
  scoreEditOverlay.hidden = false;
  scoreEditInput.focus(); scoreEditInput.select();
}

function closeScoreEditor() { scoreEditOverlay.hidden = true; }

function applyScoreEffect(card, seat) {
  card.querySelectorAll('.score-delta-pop').forEach((node) => node.remove());
  const effect = scoreEffects[seat];
  if (!effect || effect.until <= Date.now()) return;
  card.style.setProperty('--score-color', effect.color);
  card.classList.remove('score-flash'); void card.offsetWidth; card.classList.add('score-flash');
  const label = document.createElement('div'); label.className = 'score-delta-pop'; label.textContent = effect.label; label.style.color = effect.color;
  card.append(label);
  const remaining = Math.max(100, effect.until - Date.now()); label.style.animationDuration = `${remaining}ms`;
  setTimeout(() => label.remove(), remaining + 50);
}

function setScoreEffect(seat, delta) {
  if (!Number.isInteger(seat) || seat < 0 || seat > 3 || !Number.isFinite(delta) || delta === 0) return;
  scoreEffects[seat] = { label: `${delta > 0 ? '+' : ''}${delta}`, color: delta > 0 ? '#5be29a' : '#ff7478', until: Date.now() + 3000 };
  if (scoreTimers[seat]) clearTimeout(scoreTimers[seat]);
  scoreTimers[seat] = setTimeout(() => {
    scoreEffects[seat] = null; scoreTimers[seat] = null;
    const card = scoreboardRoot.querySelector(`[data-seat="${seat}"]`);
    card?.classList.remove('score-flash'); card?.querySelector('.score-delta-pop')?.remove();
  }, 3050);
}

function actionStyle(action) {
  return ({ double:{label:'自摸 ×2',color:'#54f7a1'},self:{label:'自摸',color:'#ffbe65'},chi: { label: '吃', color: '#43d7ff' }, penggang: { label: '碰/杠', color: '#ffbd55' }, hu: { label: '胡', color: '#ff5c83' } })[action];
}

function applyActionEffect(card, seat) {
  card.querySelectorAll('.action-pop').forEach((node) => node.remove());
  const effect = actionEffects[seat];
  if (!effect || effect.until <= Date.now()) return;
  card.style.setProperty('--action-color', effect.color);
  card.classList.remove('action-flash'); void card.offsetWidth; card.classList.add('action-flash');
  const label = document.createElement('div'); label.className = 'action-pop'; label.textContent = effect.label; label.style.color = effect.color;
  card.append(label);
  const remaining = Math.max(100, effect.until - Date.now());
  label.style.animationDuration = `${remaining}ms`;
  setTimeout(() => label.remove(), remaining + 50);
}

function showPlayerAction(seat, action) {
  const style = actionStyle(action);
  if (!style || !Number.isInteger(seat) || seat < 0 || seat > 3) return;
  actionEffects[seat] = { ...style, until: Date.now() + 3000 };
  if (actionTimers[seat]) clearTimeout(actionTimers[seat]);
  actionTimers[seat] = setTimeout(() => {
    actionEffects[seat] = null; actionTimers[seat] = null;
    const card = scoreboardRoot.querySelector(`[data-seat="${seat}"]`);
    card?.classList.remove('action-flash');
    card?.querySelector('.action-pop')?.remove();
  }, 3050);
  const card = scoreboardRoot.querySelector(`[data-seat="${seat}"]`);
  if (card) applyActionEffect(card, seat);
}

function handleInteractiveClick(interaction) {
  if (!interaction || skillUI?.tableLocked()) return;
  if (interaction.kind === 'dealer') send({ type: 'TOGGLE_DEALER', seat: interaction.seat });
  else if (interaction.kind === 'dice') send({ type: 'ROLL_DICE' });
}

function interactiveAtPointer() {
  if (!pointerInside || !interactiveMeshes.length) return null;
  raycaster.setFromCamera(pointerNdc, camera);
  const hit = raycaster.intersectObjects(interactiveMeshes, false)[0];
  return hit?.object?.userData?.interaction || null;
}

function send(message) {
  if (ws?.readyState !== WebSocket.OPEN) {
    showToast('服务器未连接');
    return false;
  }
  if (skillUI && /^(GRAB_|MOVE_|RELEASE_|SORT_HAND|SHUFFLE_HAND|REVEAL_HAND|CANCEL_GRAB)/.test(message.type)) message.epoch=skillUI.epoch();
  ws.send(JSON.stringify(message));
  return true;
}

function updateTilePose(tile, immediate = false) {
  const mesh = tileMeshes.get(tile.id);
  if (!mesh) return;
  mesh.userData.state = tile;
  tileFactory.setConcealed(mesh, !!tile.concealed);
  const targetPosition = new THREE.Vector3(tile.position.x, tile.position.y, tile.position.z);
  const targetQuaternion = tileQuaternion(tile);
  mesh.userData.targetPosition = targetPosition;
  mesh.userData.targetQuaternion = targetQuaternion;
  if (immediate || tile.heldBy === mySeat) {
    mesh.position.copy(targetPosition); mesh.quaternion.copy(targetQuaternion);
  }
}

function applyTileMotion(motion) {
  const tile = tiles.get(String(motion.tileId));
  if (!tile || !motion.position) return;
  tile.position = motion.position;
  tile.yaw = motion.yaw;
  tile.faceUp = motion.faceUp;
  tile.standing = motion.standing;
  tile.revision = motion.revision;
  updateTilePose(tile);
}

function isHighlightableTile(tile) {
  if (!tile || tile.concealed || tile.type === 'unknown' || !tile.faceUp || tile.heldBy !== null && tile.heldBy !== undefined) return false;
  if ((tile.area === 'table' || tile.area === 'wall') && !tile.standing) return true;
  return tile.area === 'hand' && tile.standing && tile.handSeat === mySeat;
}

function updateMatchingHighlights() {
  const selected = getHeldTiles().filter((tile) => !tile.concealed && tile.type !== 'unknown');
  for (const [id, tile] of tiles) {
    const mesh = tileMeshes.get(id);
    if (!mesh) continue;
    const highlighted = selected.length > 0 && !heldIds.includes(id) && isHighlightableTile(tile) &&
      selected.some((held) => tile.type === held.type && String(tile.value) === String(held.value));
    tileFactory.setHighlighted(mesh, !!highlighted);
  }
  const hovered = hoveredTileId ? tileMeshes.get(hoveredTileId) : null;
  if (hovered && !hovered.userData?.highlighted && hovered.material?.[4]?.emissive) hovered.material[4].emissive.set('#4b3a18');
}

function clearTileMeshes() {
  clearDropPreview();
  waitRemainingCounts = Array(34).fill(0);
  for (const mesh of tileMeshes.values()) {
    tileGroup.remove(mesh); tileFactory.disposeMesh(mesh);
  }
  tileMeshes.clear(); tiles.clear(); heldIds = []; pendingGrabIds.clear();
  handStatusSignature = null; waitHintHandSignature = null; huFlashActive = false; huFlashHandCount = null;
  waitHintAutoOpen = false; waitHintAutoOpenTileId = null;
  for (const marker of discardHintMarkers.values()) scene.remove(marker);
  discardHintMarkers.clear();
  for (const label of discardHintRecommendedLabels.values()) scene.remove(label);
  discardHintRecommendedLabels.clear();
  syncWaitHintPanel(true);
  hoveredTileId = null;
  cursorDot.visible = false;
}

function applyTableState(snapshot) {
  room = snapshot.room;
  document.querySelector('#skillGuide').hidden = !room.skills;
  document.querySelectorAll('.skillHelp').forEach(el => el.hidden = !room.skills);
  document.querySelector('#dealSize').textContent = room.initialCount;
  statusEl.title = [room.mode === 'standard' ? '国标麻将' : '川麻', room.skills ? '起手技能牌 ' + room.initialCount + ' 张' : '普通局'].join(' · ');
  document.title = '麻神 · ' + (room.mode === 'standard' ? '国标麻将' : '川麻') + ' · ' + room.code;
  clearTileMeshes();
  waitRemainingCounts = Array.isArray(snapshot.waitRemainingCounts) && snapshot.waitRemainingCounts.length === 34
    ? snapshot.waitRemainingCounts : Array(34).fill(0);
  scores = snapshot.scores || [0, 0, 0, 0];
  roundNumber = snapshot.roundNumber || 1;
  roundHistory = snapshot.roundHistory || [];
  players = snapshot.players || players;
  updateDealerVisual(snapshot.dealerSeat);
  const diceState = snapshot.diceState || { rolling: false, values: [1, 1], rollId: 0 };
  if (diceState.rolling) startDiceRoll(Math.max(100, (diceState.durationMs || 3000)), diceState.rollId || 0, diceState.spin || [], Date.now() - (diceState.rollStartedAt || Date.now()), diceState.targetValues || diceState.values || [1, 1]);
  else finishDiceRoll(diceState.rollId || 0, diceState.values || [1, 1]);
  for (const tile of snapshot.tiles || []) {
    tiles.set(tile.id, tile);
    if (tile.heldBy === mySeat) heldIds.push(tile.id);
    const mesh = tileFactory.create(tile);
    tileMeshes.set(tile.id, mesh); tileGroup.add(mesh);
    updateTilePose(tile, true);
  }
  skillUI.update(snapshot.skills,true);
  updateMatchingHighlights();
  updateHandZoneGuides();
  updateHandStatus();
  renderScoreboards();
  setStatus(`房间 ${room.code} · ${players.filter(Boolean).length}/${room.capacity} 人`, true);
}

function expireReveals(now) {
  let changed=false;
  for (const t of tiles.values()) {
    if (!t.openUntil || t.openUntil > now || !t.afterReveal) continue;
    const { openUntil, openSeat, afterReveal, ...base } = t;
    const next={...base,...afterReveal};
    if(next.concealed) { delete next.wild;next.type='unknown'; next.value='?'; }
    applyTileUpdate(next);
    changed=true;
  }
  if (changed) {
    clearDropPreview();
    dropPreviewDirty=true;
    updateMatchingHighlights();
  }
}

function applyTileUpdate(tile) {
  const previous = tiles.get(tile.id);
  if (!previous) return;
  let pickedWaitState = null;
  const releasedAutoHintTile = waitHintAutoOpen && waitHintAutoOpenTileId === tile.id &&
    previous.heldBy === mySeat && tile.heldBy !== mySeat;
  if (previous.area === 'hand' && previous.standing && previous.handSeat === mySeat && tile.heldBy === mySeat) {
    const handAfterPickup = getOwnStandingHandTiles().filter((item) => item.id !== tile.id);
    const result = getMahjongWaits(handAfterPickup, getWaitRemainingCounts(),skillUI?.wild());
    if (result.status === 'TENPAI') pickedWaitState = { hand: handAfterPickup, result };
  }
  tiles.set(tile.id, tile);
  const heldIndex = heldIds.indexOf(tile.id);
  if (tile.heldBy === mySeat && heldIndex < 0) heldIds.push(tile.id);
  else if (tile.heldBy !== mySeat && heldIndex >= 0) heldIds.splice(heldIndex, 1);
  const glassChanged = !!previous.wild!==!!tile.wild || !!previous.allin!==!!tile.allin || !!previous.crystal !== !!tile.crystal || !!previous.publicFace !== !!tile.publicFace;
  if (glassChanged) {
    clearDropPreview();
    const oldMesh = tileMeshes.get(tile.id);
    const nextMesh = tileFactory.create(tile);
    if (oldMesh) {
      // Switching glass replaces the mesh. Preserve its current
      // visual transform so the replacement continues from the same point
      // instead of appearing at the default world origin before interpolation.
      nextMesh.position.copy(oldMesh.position);
      nextMesh.quaternion.copy(oldMesh.quaternion);
      nextMesh.scale.copy(oldMesh.scale);
      nextMesh.userData.flight = oldMesh.userData.flight;
      tileGroup.remove(oldMesh);
      tileFactory.disposeMesh(oldMesh);
    }
    tileMeshes.set(tile.id, nextMesh); tileGroup.add(nextMesh);
  }
  updateTilePose(tile, tile.heldBy === mySeat);
  const movingMesh = tileMeshes.get(tile.id);
  if (tile.safeDiscard && tile.area === 'table' && previous.area === 'hand') {
    movingMesh.userData.flight = {
      start:performance.now(), from:movingMesh.position.clone(), rotation:movingMesh.quaternion.clone()
    };
  } else if (!tile.safeDiscard || tile.area !== 'table') delete movingMesh.userData.flight;
  // On a face-down return, keep only this player's already visible face
  // until the normal drop has turned it towards the felt. No wall identities
  // are sent to other seats. A new pickup supersedes the pending mask.
  if (!glassChanged && previous.heldBy === mySeat && !previous.concealed &&
      tile.area === 'wall' && tile.concealed) {
    const mesh = tileMeshes.get(tile.id);
    mesh.material[4] = mesh.userData.faceMaterial;
    mesh.userData.maskOnLanding = true;
  }
  if (pickedWaitState) openWaitHintForDiscard(tile.id, pickedWaitState.hand, pickedWaitState.result);
  if (releasedAutoHintTile) closeWaitHintAutoOpen();
}

function updatePlayers(nextPlayers) {
  players = nextPlayers || players;
  renderScoreboards();
  setStatus(`房间 ${room.code} · ${players.filter(Boolean).length}/${room.capacity} 人`, true);
}

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${location.host}/ws`);
  ws.addEventListener('open', () => {
    connected = true; setStatus('已连接 · 正在加入座位', true);
    send({ type: 'JOIN', code: roomCode, seat: mySeat, sessionId });
  });
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'JOIN_OK') {
      applyTableState(message.snapshot);
      setTimeout(() => loader.classList.add('hide'), 250);
    } else if (message.type === 'SKILLS') {
      if(skillUI.epoch()!==message.epoch) {
        pendingGrabIds.clear(); clearDropPreview(); setHover(null);
      }
      skillUI.update(message);
      updateHandStatus();
    } else if (message.type === 'TABLE_STATE') {
      applyTableState(message);
    } else if (message.type === 'TILES_UPDATE') {
      if (Array.isArray(message.waitRemainingCounts) && message.waitRemainingCounts.length === 34) waitRemainingCounts = message.waitRemainingCounts;
      for (const tile of message.tiles) applyTileUpdate(tile);
      skillUI.available();
      dropPreviewDirty = true;
      updateMatchingHighlights();
      updateHandZoneGuides();
      updateHandStatus();
    } else if (message.type === 'TILE_MOTION') {
      for (const motion of message.tiles || []) applyTileMotion(motion);
    } else if (message.type === 'HAND_SORTED') {
      showToast(message.count ? '手牌已按牌型整理' : '当前没有可整理的手牌', 1000);
    } else if (message.type === 'HAND_REVEALED') {
      showToast(message.count ? `已将 ${message.count} 张手牌明置在桌面上` : '当前没有可明置的手牌', 1400);
    } else if (message.type === 'PLAYERS') {
      updatePlayers(message.players);
    } else if (message.type === 'SCORES_UPDATE') {
      scores = message.scores; roundNumber = message.roundNumber || roundNumber; roundHistory = message.roundHistory || roundHistory; setScoreEffect(message.changedSeat, message.delta); renderScoreboards();
    } else if (message.type === 'DEALER_UPDATE') {
      updateDealerVisual(message.dealerSeat);
    } else if (message.type === 'DICE_ROLL_START') {
      startDiceRoll(message.durationMs, message.rollId, message.spin || [], Date.now() - (message.rollStartedAt || Date.now()), message.values || [1, 1]);
    } else if (message.type === 'DICE_ROLL_END') {
      finishDiceRoll(message.rollId, message.values);
    } else if (message.type === 'PLAYER_ACTION') {
      showPlayerAction(message.seat, message.action);
    } else if (message.type === 'SOCIAL_INTERACTION') {
      if (playerInteractionsEnabled) animateSocialInteraction(message);
    } else if (message.type === 'EMOJI_REACTION') {
      if (playerInteractionsEnabled) animateEmojiReaction(message);
    } else if (message.type === 'CHAT_QUICK') {
      chat.showQuick(message);
    } else if (message.type === 'CHAT_TEXT') {
      chat.addText(message);
    } else if (message.type === 'PLAYER_OFFLINE') {
      showCenterNotice(`${SEAT_NAMES[message.seat]}位${message.name}已离线`);
    } else if (message.type === 'NOTICE') {
      showToast(message.message || '当前操作无法执行');
    } else if (message.type === 'LEAVE_OK') {
      sessionStorage.removeItem(profileKey);
      location.replace('/');
    } else if (message.type === 'NEXT_ROUND_PROGRESS') {
      closeScoreEditor();
      showNextRoundDialog({ proposalId: message.proposalId, requesterSeat: message.requesterSeat, requesterName: message.requesterName, approvals: message.approvals || [], required: message.required, change: message.change });
    } else if (message.type === 'NEXT_ROUND_CANCELLED') {
      if (activeNextRoundProposal?.proposalId !== message.proposalId) return;
      activeNextRoundProposal = null; closeDialog();
      if (message.reason === 'rejected') showCenterNotice(`${SEAT_NAMES[message.seat]}位${message.name}拒绝了下一局申请`);
      else if (message.reason === 'withdrawn') showCenterNotice('下一局申请已撤回');
      else if (message.reason === 'membership_changed') showCenterNotice('下一局申请已取消，可重新发起');
    } else if (message.type === 'NEXT_ROUND_DONE') {
      clearDropPreview();
      closeScoreEditor(); activeNextRoundProposal = null; closeDialog();
      roundNumber = message.roundNumber || roundNumber + 1; roundHistory = message.roundHistory || roundHistory; scores = message.scores || [0, 0, 0, 0];
      updateRoundDisplay(); renderLedger();
      showCenterNotice(`在线玩家均已确认 · 第 ${roundNumber} 局开始`, 3000);
    } else if (message.type === 'GRAB_OK') {
      pendingGrabIds.delete(message.tileId);
      if (tiles.get(message.tileId)?.heldBy === mySeat && !heldIds.includes(message.tileId)) heldIds.push(message.tileId);
      updateHeldAtPointer(true);
      updateMatchingHighlights();
      updateHandStatus();
    } else if (message.type === 'CANCEL_OK') {
      heldIds = heldIds.filter((id) => id !== message.tileId);
      pendingGrabIds.delete(message.tileId);
      updateMatchingHighlights();
      updateHandStatus();
      showToast('已撤销拾取', 700);
    } else if (message.type === 'CANCELS_OK') {
      const cancelled = new Set(message.tileIds || []);
      heldIds = heldIds.filter((id) => !cancelled.has(id));
      for (const id of cancelled) pendingGrabIds.delete(id);
      updateMatchingHighlights();
      updateHandStatus();
      showToast('已撤销全部拾取', 700);
    } else if (message.type === 'ACTION_REJECTED') {
      dropPreviewDirty = true;
      if (message.tileId) pendingGrabIds.delete(message.tileId);
      updateMatchingHighlights();
      showToast(message.message || '操作未成功');
    } else if (message.type === 'ERROR') {
      loader.classList.add('hide');
      showToast(message.message || '加入失败', 2500);
      setTimeout(() => location.replace('/'), 1800);
    }
  });
  ws.addEventListener('close', () => {
    connected = false; clearDropPreview(); updateCursorAndHover();
    chat.setOnline(false);
    if (activeNextRoundProposal) {
      activeNextRoundProposal = null;
      closeDialog();
    }
    setStatus('连接断开 · 请刷新页面', false);
  });
  ws.addEventListener('error', () => setStatus('网络连接错误', false));
}

function isInteractiveElementAt(x, y) {
  return !!document.elementFromPoint(x, y)?.closest?.(INTERACTIVE_UI_SELECTOR);
}

function isPointerOverInteractiveUI() {
  return pointerPositionKnown && isInteractiveElementAt(pointerClientX, pointerClientY);
}

function updatePointerClientPosition(event) {
  if (event.pointerType === 'touch') return;
  pointerClientX = event.clientX; pointerClientY = event.clientY; pointerPositionKnown = true;
}

function clearPointerClientPosition(event) {
  if (event.pointerType !== 'touch' && !event.relatedTarget) pointerPositionKnown = false;
}

function updatePointer(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  dropPreviewDirty = true;
  pointerNdc.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  pointerInside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom &&
    (event.target === renderer.domElement || event.target?.hasPointerCapture?.(event.pointerId)) && !isInteractiveElementAt(event.clientX, event.clientY);
  raycaster.setFromCamera(pointerNdc, camera);
}

function tablePoint() {
  raycaster.setFromCamera(pointerNdc, camera);
  return raycaster.ray.intersectPlane(tablePlane, tempPoint) ? tempPoint.clone() : null;
}

function isOnTable(point) {
  return !!point && validTablePoint(point.x, point.z);
}

function tileAtPointer() {
  if (!pointerInside) return null;
  raycaster.setFromCamera(pointerNdc, camera);
  const candidates = [...tileMeshes.values()].filter((mesh) => !heldIds.includes(mesh.userData.tileId));
  const intersections = raycaster.intersectObjects(candidates, false);
  return intersections.length ? { id: intersections[0].object.userData.tileId, point: intersections[0].point.clone() } : null;
}

function updateCursorAndHover() {
  if (!pointerInside) { cursorDot.visible = false; setHover(null); return; }
  if (heldIds.length) {
    if (connected && dropPreviewToggle.checked) {
      cursorDot.visible = false;
      setHover(null);
      return;
    }
    const point = tablePoint();
    if (point && isOnTable(point)) {
      cursorDot.visible = true; cursorDot.position.set(point.x, TABLE_TOP + .035, point.z);
      cursorMaterial.color.set('#39d98a');
    } else {
      cursorDot.visible = true;
      const floorHit = raycaster.ray.intersectPlane(floorPlane, tempPoint);
      if (floorHit) cursorDot.position.copy(floorHit).add(new THREE.Vector3(0, .04, 0));
      cursorMaterial.color.set('#ef5350');
    }
    setHover(null);
    return;
  }
  const hit = tileAtPointer();
  if (hit) {
    cursorDot.visible = true; cursorDot.position.copy(hit.point).add(new THREE.Vector3(0, .035, 0));
    cursorMaterial.color.set('#39d98a');
    setHover(hit.id);
  } else {
    const point = tablePoint();
    cursorDot.visible = true;
    if (point && isOnTable(point)) cursorDot.position.set(point.x, TABLE_TOP + .035, point.z);
    else {
      const floorHit = raycaster.ray.intersectPlane(floorPlane, tempPoint);
      if (floorHit) cursorDot.position.copy(floorHit).add(new THREE.Vector3(0, .04, 0));
    }
    cursorMaterial.color.set('#ef5350');
    setHover(null);
  }
}

function setHover(id) {
  if (hoveredTileId === id) return;
  const old = hoveredTileId ? tileMeshes.get(hoveredTileId) : null;
  if (old?.userData?.highlighted) tileFactory.setHighlighted(old, true);
  else if (old?.material?.[4]?.emissive) old.material[4].emissive.set('#000000');
  hoveredTileId = id;
  const next = id ? tileMeshes.get(id) : null;
  if (next?.material?.[4]?.emissive && !next.userData?.highlighted) next.material[4].emissive.set('#4b3a18');
}

function requestGrab(id) {
  if (!id || heldIds.includes(id) || pendingGrabIds.has(id)) return;
  if (skillUI.intercept(id)) return;
  if (heldIds.length + pendingGrabIds.size >= 4) return showToast('最多同时拾取 4 张牌', 900);
  pendingGrabIds.add(id);
  send({ type: 'GRAB_TILE', tileId: id });
}

function getHeldTiles() {
  return heldIds.map((id) => tiles.get(id)).filter((tile) => tile && tile.heldBy === mySeat);
}

function heldState() {
  return getHeldTiles()[0] || null;
}

function seatAlongVector(seat) {
  if (seat === 0) return { x: 0, z: -1 };
  if (seat === 1) return { x: 1, z: 0 };
  if (seat === 2) return { x: 0, z: 1 };
  return { x: -1, z: 0 };
}

function heldGroupPositions(point, count) {
  const direction = seatAlongVector(mySeat);
  const maxOffset = (count - 1) * HAND_GAP / 2;
  const radius = Math.hypot(TILE_W / 2, TILE_H / 2);
  const limitX = Math.max(0, TABLE_LIMIT - radius - Math.abs(direction.x) * maxOffset);
  const limitZ = Math.max(0, TABLE_LIMIT - radius - Math.abs(direction.z) * maxOffset);
  const anchor = count > 1 ? {
    x: THREE.MathUtils.clamp(point.x, -limitX, limitX),
    z: THREE.MathUtils.clamp(point.z, -limitZ, limitZ),
  } : { x: point.x, z: point.z };
  const positions = Array.from({ length: count }, (_, index) => {
    const offset = (index - (count - 1) / 2) * HAND_GAP;
    return { x: anchor.x + direction.x * offset, z: anchor.z + direction.z * offset };
  });
  return { anchor, positions };
}

function updateHeldAtPointer(forceSend = false) {
  dropPreviewDirty = true;
  const held = getHeldTiles();
  if (!held.length) return;
  let moved = false;
  if (pointerInside) {
    const point = tablePoint();
    if (point && isOnTable(point)) {
      const { positions } = heldGroupPositions(point, held.length);
      for (let i = 0; i < held.length; i++) {
        const tile = held[i], position = positions[i];
        tile.position = { x: position.x, y: TABLE_TOP + TILE_H / 2, z: position.z };
        tile.standing = true;
        const mesh = tileMeshes.get(tile.id);
        if (mesh) { mesh.position.set(position.x, tile.position.y, position.z); mesh.quaternion.copy(tileQuaternion(tile)); }
      }
      moved = true;
    }
  }
  if (!moved && !forceSend) return;
  const updates = held.map((tile) => ({
    tileId: tile.id, position: { x: tile.position.x, z: tile.position.z }, yaw: tile.yaw, faceUp: tile.faceUp,
  }));
  const now = performance.now();
  if (forceSend || now - lastMoveSent >= 33) {
    lastMoveSent = now;
    if (updates.length === 1) send({ type: 'MOVE_TILE', ...updates[0] });
    else send({ type: 'MOVE_TILES', tiles: updates });
  }
}

function makeDropPreview() {
  const group = new THREE.Group();
  group.name = 'Drop placement preview';
  group.renderOrder = 10;
  const box = new THREE.BoxGeometry(TILE_W, TILE_H, TILE_D);
  const outline = new THREE.EdgesGeometry(box);
  box.dispose();
  const outlineMaterial = new THREE.LineBasicMaterial({ color: '#ff7469', depthTest: false, depthWrite: false });
  const wallOutline = new LineSegmentsGeometry().fromEdgesGeometry(outline);
  const wallMaterial = new LineMaterial({
    color: '#ffdb68', linewidth: 2.2, dashed: true, dashSize: .13, gapSize: .075, transparent: true,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const gap = new THREE.Mesh(
    new THREE.PlaneGeometry(.045, 1.05),
    new THREE.MeshBasicMaterial({ color: '#a9f0db', depthWrite: false, side: THREE.DoubleSide }),
  );
  gap.geometry.rotateX(-Math.PI / 2);
  gap.visible = false;
  group.add(gap);
  scene.add(group);
  return { group, outline, outlineMaterial, wallMaterial, wallOutline, gap, tiles: new Map(), wallSlots: null };
}

function removeDropPreviewTile(id, previewTile) {
  dropPreview.group.remove(previewTile.group);
  if (previewTile.mesh) tileFactory.disposeMesh(previewTile.mesh);
  dropPreview.tiles.delete(id);
}

function clearDropPreview() {
  dropPreviewNotice.hidden = true;
  if (!dropPreview) return;
  for (const [id, previewTile] of dropPreview.tiles) removeDropPreviewTile(id, previewTile);
  dropPreview.gap.visible = false;
  dropPreview.wallSlots = null;
}

function showDropPreviewNotice(message, rejected) {
  dropPreviewNotice.hidden = !message;
  if (!message) return;
  if (dropPreviewNotice.textContent !== message) dropPreviewNotice.textContent = message;
  dropPreviewNotice.classList.toggle('rejected', rejected);
  const x = (pointerNdc.x + 1) * innerWidth / 2;
  const y = (1 - pointerNdc.y) * innerHeight / 2;
  dropPreviewNotice.style.left = `${THREE.MathUtils.clamp(x, 94, innerWidth - 94)}px`;
  dropPreviewNotice.style.top = `${Math.max(58, y - 16)}px`;
}

function renderDropPreview() {
  const held = getHeldTiles();
  if (!connected || !pointerInside || !held.length) {
    clearDropPreview();
    return;
  }

  const point = tablePoint();
  if (!point) {
    clearDropPreview();
    if (dropPreviewToggle.checked) showDropPreviewNotice('只能放在麻将桌台面上', true);
    return;
  }

  const onTable = isOnTable(point);
  const previewPoint = onTable ? point : {
    x: THREE.MathUtils.clamp(point.x, -TABLE_LIMIT, TABLE_LIMIT),
    z: THREE.MathUtils.clamp(point.z, -TABLE_LIMIT, TABLE_LIMIT),
  };
  const { anchor, items } = releaseTargets(previewPoint, held);
  // Wall slots are an explicit commit indicator even with the optional
  // general-purpose landing preview switched off.
  const wall = onTable && previewWall(tiles, items, point, raycaster.ray.direction);
  if (!wall && !dropPreviewToggle.checked) {
    clearDropPreview();
    updateCursorAndHover();
    return;
  }
  cursorDot.visible = false;
  const plan = onTable
    ? wall || planTilePlacement(tiles, handGuideCounts, anchor, items)
    : { error: '只能放在麻将桌台面上' };
  if(!plan.error && !skillUI.canDrop(plan.handSeat)) plan.error='不可向该手牌区插牌';
  const rejected = !!plan.error;

  dropPreview.wallSlots = rejected ? null : plan.wallSlots ?? null;
  for (const [id, previewTile] of dropPreview.tiles) {
    if (!heldIds.includes(id)) removeDropPreviewTile(id, previewTile);
  }
  for (const [index, tile] of held.entries()) {
    let previewTile = dropPreview.tiles.get(tile.id);
    if (!previewTile) {
      const group = new THREE.Group();
      const outline = new THREE.LineSegments(dropPreview.outline, dropPreview.outlineMaterial);
      const slot = new LineSegments2(dropPreview.wallOutline, dropPreview.wallMaterial);
      slot.renderOrder = 12;
      group.add(outline, slot);
      dropPreview.group.add(group);
      previewTile = { group, mesh: null, outline, slot };
      dropPreview.tiles.set(tile.id, previewTile);
    }
    const item = items[index];
    const pose = plan.placements?.[index] || {
      position: { ...item.position, y: TABLE_TOP + TILE_D / 2 },
      standing: false, yaw: item.yaw, faceUp: item.faceUp,
    };
    if (dropPreviewToggle.checked && !previewTile.mesh) {
      previewTile.mesh = tileFactory.create(tile, { preview: true });
      previewTile.group.add(previewTile.mesh);
    }
    if (previewTile.mesh) previewTile.mesh.visible = dropPreviewToggle.checked && !rejected;
    previewTile.outline.visible = rejected;
    previewTile.slot.visible = !!wall && !rejected;
    previewTile.group.position.set(pose.position.x, pose.position.y, pose.position.z);
    previewTile.group.quaternion.copy(tileQuaternion(pose));
  }

  const { gap } = dropPreview;
  gap.visible = !rejected && plan.handSeat >= 0 && handGuideCounts[plan.handSeat] > 0;
  if (gap.visible) {
    const position = handPosition(plan.handSeat, plan.handIndex - .5, handGuideCounts[plan.handSeat]);
    gap.position.set(position.x, TABLE_TOP + .025, position.z);
    gap.rotation.y = SEAT_YAW[plan.handSeat];
  }
  showDropPreviewNotice(plan.error || plan.warning, rejected);
}

function releaseTargets(point, held) {
  const { anchor, positions } = heldGroupPositions(point, held.length);
  const items = held.map((tile, index) => ({
    tileId: tile.id, position: positions[index], yaw: tile.yaw, faceUp: tile.faceUp,
  }));
  return { anchor, items };
}

function releaseAtPointer() {
  const held = getHeldTiles();
  if (!held.length) return;
  const point = tablePoint();
  if (!isOnTable(point)) { showToast('只能放在麻将桌台面上'); return; }

  const { anchor, items } = releaseTargets(point, held);
  const wall = previewWall(tiles, items, point, raycaster.ray.direction);
  const shown = dropPreview?.wallSlots;
  // A fast click or a concurrent update must not silently commit an unseen slot.
  if (wall && (!shown || shown.length !== items.length ||
      shown.some((slot, i) => slot !== wall.wallSlots[i]))) {
    dropPreviewDirty = true;
    showToast('落点已变化，请确认虚线框后再放下', 900);
    return;
  }
  const wallSlots = wall?.wallSlots;
  const preview = wall || planTilePlacement(tiles, handGuideCounts, anchor, items);
  if (!preview.error && !skillUI.canDrop(preview.handSeat)) return showToast('不可向该手牌区插牌');
  if (held.length === 1) {
    send({ type: 'RELEASE_TILE', ...items[0], wallSlots });
    return;
  }
  for (const [index, tile] of held.entries()) {
    const position = items[index].position;
    tile.position = { x: position.x, y: TABLE_TOP + TILE_H / 2, z: position.z };
    const mesh = tileMeshes.get(tile.id);
    if (mesh) { mesh.position.set(position.x, tile.position.y, position.z); mesh.quaternion.copy(tileQuaternion(tile)); }
  }
  send({ type: 'RELEASE_TILES', anchor, tiles: items, wallSlots });
}

function rotateHeld(direction) {
  const held = getHeldTiles();
  if (!held.length) return;
  for (const tile of held) tile.yaw += direction * Math.PI / 18;
  updateHeldAtPointer(true);
}

function flipHeld() {
  const held = getHeldTiles();
  if (!held.length) return;
  const faceUp = !held[0].faceUp;
  for (const tile of held) tile.faceUp = faceUp;
  updateHeldAtPointer(true);
  showToast(faceUp ? '已翻为正面' : '已翻为牌背', 700);
}

function onPointerDown(event) {
  updatePointer(event);
  const hit = tileAtPointer();
  const canvas = renderer.domElement;
  if (event.button === 0) {
    if (pointerInside) canvas.focus({ preventScroll: true });
    if (!hit && pointerInside && !heldIds.length && skillUI.historyHit(raycaster)) {
      event.preventDefault();event.stopImmediatePropagation();return;
    }
    if (hit && skillUI.selectOnly(hit.id)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const interaction = interactiveAtPointer();
    if (interaction && !hit) {
      event.preventDefault(); event.stopImmediatePropagation();
      handleInteractiveClick(interaction);
      return;
    }
    if (event.ctrlKey) {
      if (hit) {
        event.preventDefault(); event.stopImmediatePropagation();
        try { canvas.setPointerCapture(event.pointerId); } catch {}
        requestGrab(hit.id);
      }
      return;
    }
    if (heldIds.length) {
      event.preventDefault(); event.stopImmediatePropagation();
      try { canvas.setPointerCapture(event.pointerId); } catch {}
      releaseAtPointer();
    } else if (pendingGrabIds.size) {
      return;
    } else if (hit) {
      event.preventDefault(); event.stopImmediatePropagation();
      try { canvas.setPointerCapture(event.pointerId); } catch {}
      requestGrab(hit.id);
    }
  }
}

function onPointerMove(event) {
  updatePointerClientPosition(event);
  updatePointer(event);
  if (heldIds.length) updateHeldAtPointer(false);
  updateCursorAndHover();
}

function onKeyDown(event) {
  if (document.querySelector('dialog[open]') || !helpOverlay.hidden || isPointerOverInteractiveUI()) return;
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target?.closest?.(INTERACTIVE_UI_SELECTOR)) return;
  if (target && target !== dropPreviewToggle && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
  const key = event.key.toLowerCase();
  if (key === 'w') {
    event.preventDefault(); flipHeld();
  } else if (key === 's') {
    event.preventDefault();
    const held = getHeldTiles();
    if (held.length) {
      for (const tile of held) { tile.yaw = SEAT_YAW[mySeat]; tile.faceUp = true; }
      updateHeldAtPointer(true);
      showToast('已调整为正对自己的手牌状态', 800);
    }
  } else if (key === 'a') {
    event.preventDefault(); rotateHeld(-1);
  } else if (key === 'd') {
    event.preventDefault(); rotateHeld(1);
  }
}

function onRightPointerDown(event) {
  if (event.button !== 2 || chat.contains(event.target)) return;
  const tileIds = [...new Set([...heldIds, ...pendingGrabIds])];
  if (!tileIds.length) return;
  event.preventDefault();
  if (!skillUI.cancelLocked()) send({ type: 'CANCEL_GRABS', tileIds });
}

function bindInteraction() {
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointerdown', onRightPointerDown, true);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerover', updatePointerClientPosition, true);
  window.addEventListener('pointerdown', updatePointerClientPosition, true);
  window.addEventListener('pointerout', clearPointerClientPosition, true);
  window.addEventListener('blur', () => { pointerPositionKnown = false; });
  document.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if ((openSocialSeat !== null || openEmojiMenu) && !chat.contains(target) && !target.closest?.('.social-menu') && !target.closest?.('.emoji-menu') && !target.closest?.('.avatar.interactive')) {
      openSocialSeat = null; openEmojiMenu = false;
      renderScoreboards();
    }
  });
  canvas.addEventListener('pointerenter', updatePointer);
  canvas.addEventListener('pointerleave', () => {
    pointerInside = false;
    cursorDot.visible = false;
    setHover(null);
    clearDropPreview();
  });
  window.addEventListener('contextmenu', (event) => { if (!chat.contains(event.target)) event.preventDefault(); });
  window.addEventListener('keydown', onKeyDown);
}

const frameClock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const delta = frameClock.getDelta();
  const alpha = 1 - Math.exp(-delta * 18);
  for (const [id, mesh] of tileMeshes) {
    if (heldIds.includes(id)) continue;
    const p = mesh.userData.targetPosition;
    const q = mesh.userData.targetQuaternion;
    const flight = mesh.userData.flight;
    if (flight) {
      const t = Math.min(1, (performance.now()-flight.start)/490);
      const u = t*t*(3-2*t);
      mesh.position.lerpVectors(flight.from,p,u);
      mesh.position.y += 1.56*4*t*(1-t);
      mesh.quaternion.slerpQuaternions(flight.rotation,q,u);
      if (mesh.userData.stamp) mesh.userData.stamp.visible = t >= .92;
      if (t<1) continue;
      delete mesh.userData.flight;
    }
    if (p) mesh.position.lerp(p, alpha);
    if (q) mesh.quaternion.slerp(q, alpha);
    if (mesh.userData.maskOnLanding && Math.abs(mesh.quaternion.dot(q)) > .9995) {
      mesh.material[4] = mesh.userData.hiddenFaceMaterial;
      mesh.userData.maskOnLanding = false;
    }
  }
  for (const [id, marker] of discardHintMarkers) {
    const mesh = tileMeshes.get(id);
    if (!mesh) continue;
    // Don't overlap the private risk labels or manual skill selections.
    marker.visible=!skillUI.tableLocked();
    const markerY = mesh.position.y + TILE_H / 2 + .16;
    marker.position.set(mesh.position.x, markerY, mesh.position.z);
    const label = discardHintRecommendedLabels.get(id);
    if (label) {
      label.visible=marker.visible;
      label.position.set(mesh.position.x, markerY + .29, mesh.position.z);
    }
  }
  controls.update();
  skillUI.frame();
  const now = performance.now();
  updateDiceAnimation(delta, now);
  if (dropPreviewDirty) {
    dropPreviewDirty = false;
    renderDropPreview();
  }
  renderer.render(scene, camera);
}

function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  dropPreviewDirty = true;
}

function resetMainView() {
  controls.reset();
  showToast('已切回主视角', 800);
}

function setStylePanelVisible(visible) {
  stylePanelContent.hidden = !visible;
  stylePanelToggle.setAttribute('aria-expanded', String(visible));
}

function bindButtons() {
  helpToggle.addEventListener('click', () => {
    chat.dismissInteraction();
    setStylePanelVisible(false);
    helpOverlay.hidden = false;
    helpConfirm.focus();
  });
  helpConfirm.addEventListener('click', () => { helpOverlay.hidden = true; helpToggle.focus(); });
  shuffleButton.addEventListener('click', () => send({ type: 'NEXT_ROUND_REQUEST' }));
  ledgerToggle.addEventListener('click', () => setLedgerVisible(!ledgerVisible));
  document.querySelector('#mixHand').onclick=()=>send({type:'SHUFFLE_HAND'});
  sortHandButton.addEventListener('click', () => send({ type: 'SORT_HAND' }));
  revealHandButton.addEventListener('click', () => {
    const count = [...tiles.values()].filter((tile) => tile.area === 'hand' && tile.standing && tile.handSeat === mySeat).length;
    if (!count) return showToast('当前没有可明置的手牌', 1000);
    openDialog({
      title: '确认明牌？',
      message: `即将把你桌前立起手牌区的 ${count} 张牌全部翻为正面并平放在桌面上，所有玩家都将看到这些牌面。此操作不可撤销。`,
      confirmText: '确认明牌',
      cancelText: '取消',
      onConfirm: () => { closeDialog(); if (!revealHandButton.disabled) send({ type: 'REVEAL_HAND' }); },
      onCancel: closeDialog,
    });
  });
  waitHintButton.addEventListener('click', () => { if (!waitHintAutoOpen) setWaitHintVisible(!waitHintVisible); });
  discardHintToggle.addEventListener('change', () => {
    try {
      localStorage.setItem(DISCARD_HINT_PREFERENCE, discardHintToggle.checked ? 'on' : 'off');
    } catch {
      // Keep the selection active for this page when it cannot be saved.
    }
    updateDiscardHintMarkers(getOwnStandingHandTiles());
  });
  stylePanelToggle.addEventListener('click', () => setStylePanelVisible(stylePanelContent.hidden));
  try {
    dropPreviewToggle.checked = localStorage.getItem(DROP_PREVIEW_PREFERENCE) !== 'off';
    discardHintToggle.checked = localStorage.getItem(DISCARD_HINT_PREFERENCE) !== 'off';
  } catch {
    // The current page can still use the switches when browser storage is unavailable.
  }
  try {
    playerInteractionToggle.checked = localStorage.getItem(PLAYER_INTERACTION_PREFERENCE) !== 'off';
  } catch {
    playerInteractionToggle.checked = true;
  }
  playerInteractionsEnabled = playerInteractionToggle.checked;
  playerInteractionToggle.addEventListener('change', () => {
    playerInteractionsEnabled = playerInteractionToggle.checked;
    try {
      localStorage.setItem(PLAYER_INTERACTION_PREFERENCE, playerInteractionsEnabled ? 'on' : 'off');
    } catch {
      // Keep the selection active for this page when browser storage is unavailable.
    }
    if (!playerInteractionsEnabled) {
      socialInteractionGeneration++;
      openSocialSeat = null;
      openEmojiMenu = false;
      socialEffectsRoot.replaceChildren();
      scoreboardRoot.querySelectorAll('.avatar.social-hit').forEach((avatar) => avatar.classList.remove('social-hit'));
    }
    renderScoreboards();
  });
  try {
    chatToggleSetting.checked = localStorage.getItem(TABLE_CHAT_PREFERENCE) !== 'off';
  } catch {
    chatToggleSetting.checked = true;
  }
  chat.setEnabled(chatToggleSetting.checked);
  chatToggleSetting.addEventListener('change', () => {
    chat.setEnabled(chatToggleSetting.checked);
    try {
      localStorage.setItem(TABLE_CHAT_PREFERENCE, chatToggleSetting.checked ? 'on' : 'off');
    } catch {
      // The setting still applies to this page when browser storage is unavailable.
    }
  });
  dropPreviewToggle.addEventListener('change', () => {
    try {
      localStorage.setItem(DROP_PREVIEW_PREFERENCE, dropPreviewToggle.checked ? 'on' : 'off');
    } catch {
      // Keep the selection active for this page when it cannot be saved.
    }
    if (!dropPreviewToggle.checked) clearDropPreview();
    dropPreviewDirty = true;
    updateCursorAndHover();
  });
  scoreEditInput.addEventListener('input', updateScoreEditPreview);
  document.querySelectorAll('[data-score-mode]').forEach((button) => button.addEventListener('click', () => setScoreEditMode(button.dataset.scoreMode)));
  scoreEditCancel.addEventListener('click', closeScoreEditor);
  scoreEditConfirm.addEventListener('click', () => {
    const value = Number(scoreEditInput.value.trim())*scoreFactor();
    if (!Number.isSafeInteger(value) || Math.abs(value) > 100000) return showToast('请输入 -100000 至 100000 的整数');
    send({ type: 'SCORE_CHANGE', mode: scoreEditMode, value }); closeScoreEditor();
  });
  scoreEditOverlay.addEventListener('click', (event) => { if (event.target === scoreEditOverlay) closeScoreEditor(); });
  mainViewButton.addEventListener('click', resetMainView);
  actionButtons.forEach((button) => button.addEventListener('click', () => button.dataset.action==='hu'?skillUI.announce():send({ type: 'PLAYER_ACTION', action: button.dataset.action }))); 
  fullscreenButton.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch { showToast('当前浏览器不允许进入全屏'); }
  });
  leaveButton.addEventListener('click', () => openDialog({
    title: '确认离开牌桌？',
    message: '离开后将释放当前座位，其他玩家会收到离线提示。',
    confirmText: '确认离开',
    cancelText: '继续游戏',
    onConfirm: () => { leaveButton.disabled = true; dialogConfirm.disabled = true; send({ type: 'LEAVE' }); },
    onCancel: closeDialog,
  }));
}

function projectToScreen(v) {
  v.project(camera);
  return [(v.x+1)*innerWidth/2,(1-v.y)*innerHeight/2];
}
const skillProjection = {
  hover:()=>hoveredTileId,
  mesh:id=>tileMeshes.get(id),
  wall:()=>[...tiles.values()].filter(t=>t.area==='wall'),
  scene:()=>scene,
  camera:()=>camera,
  center:()=>projectToScreen(new THREE.Vector3(0,TABLE_TOP+2.2,0)),
  hand(seat) {
    const {x,z} = handPosition(seat, 0, 1);
    const point = new THREE.Vector3(x, TABLE_TOP + TILE_H + .1, z).project(camera);
    if (point.z < -1 || point.z > 1) return null;
    return [(point.x + 1) * innerWidth / 2, (1 - point.y) * innerHeight / 2];
  },
  key:()=>camera.matrixWorld.elements.join(',')+handGuideCounts.join(','),
  tile(id) {
    const mesh=tileMeshes.get(id);
    if(!mesh) return;
    const coords=[];
    for(const x of [-.4,.4]) for(const y of [-.55,.55]) for(const z of [-.25,.25])
      coords.push(projectToScreen(mesh.localToWorld(new THREE.Vector3(x,y,z))));
    const xs=coords.map(p=>p[0]), ys=coords.map(p=>p[1]);
    const x=Math.min(...xs), y=Math.min(...ys);
    return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
  }
};

async function main() {
  initScene();
  [tileFactory] = await Promise.all([createTileFactory(renderer),room.skills ? loadFaces() : null]);
  // Prepare the shared dashed geometry and shader before the first pickup.
  dropPreview = makeDropPreview();
  const slot = new LineSegments2(dropPreview.wallOutline, dropPreview.wallMaterial);
  slot.computeLineDistances();
  renderer.compile(slot, camera, scene);
  skillUI=createSkillUI({seat:mySeat,send,expireReveals,players:()=>players,tiles:()=>tiles,project:skillProjection,inform:showToast});
  bindStyleControls();
  bindInteraction(); bindButtons();
  connect();
  window.addEventListener('resize', resize);
  window.addEventListener('beforeunload', () => {
    clearDropPreview();
    if (dropPreview) {
      dropPreview.outline.dispose();
      dropPreview.outlineMaterial.dispose();
      dropPreview.wallMaterial.dispose();
      dropPreview.wallOutline.dispose();
      dropPreview.gap.geometry.dispose();
      dropPreview.gap.material.dispose();
    }
    for (const mesh of tileMeshes.values()) tileFactory.disposeMesh(mesh);
    tileFactory.dispose(); renderer.dispose();
  });
  animate();
  setTimeout(() => loader.classList.add('hide'), 10000);
}

main().catch((error) => {
  console.error(error);
  loader.textContent = `3D 场景初始化失败：${error.message}`;
  setStatus('初始化失败，请检查浏览器控制台', false);
});
