export const TILE_W = 0.8, TILE_H = 1.1, TILE_D = 0.5;
export const TABLE_TOP = 0.45, TABLE_LIMIT = 10.55;
export const HAND_DIST = 9.2, HAND_GAP = TILE_W + 0.04;
export const SEAT_YAW = [Math.PI / 2, 0, -Math.PI / 2, Math.PI];

const TILE_HALF_W = TILE_W / 2, TILE_HALF_L = TILE_H / 2, TILE_HALF_D = TILE_D / 2;
const STACK_OVERLAP_THRESHOLD = 0.40, DEPTH_BIAS_STEP = 0.00025, MAX_HAND_SIZE = 25;

export function handZoneHalfWidth(count) {
  return Math.max(3 * TILE_W, (count + 2) * HAND_GAP) / 2;
}

function handAlong(seat, x, z) {
  if (seat === 0) return -z;
  if (seat === 1) return x;
  if (seat === 2) return z;
  return -x;
}

export function handPosition(seat, index, count) {
  const along = (index - (count - 1) / 2) * HAND_GAP;
  if (seat === 0) return { x: HAND_DIST, y: TABLE_TOP + TILE_H / 2, z: -along };
  if (seat === 1) return { x: along, y: TABLE_TOP + TILE_H / 2, z: HAND_DIST };
  if (seat === 2) return { x: -HAND_DIST, y: TABLE_TOP + TILE_H / 2, z: along };
  return { x: -along, y: TABLE_TOP + TILE_H / 2, z: -HAND_DIST };
}

function getHandSeat(handCounts, { x, z }, groupItems) {
  const cross = [x, z, -x, -z];
  for (let seat = 0; seat < 4; seat++) {
    if (cross[seat] < HAND_DIST - .9 || cross[seat] > HAND_DIST + .9) continue;
    const along = groupItems
      ? groupItems.flatMap((item) => tileFootprint(item.position.x, item.position.z, item.yaw, true).map((point) => handAlong(seat, point.x, point.z)))
      : [handAlong(seat, x, z)];
    const min = Math.min(...along), max = Math.max(...along);
    const halfWidth = handZoneHalfWidth(handCounts[seat]);
    // The whole group snaps when its footprint reaches the hand zone.
    if (min <= halfWidth && max >= -halfWidth) return seat;
  }
  return -1;
}

export function validTablePoint(x, z) {
  return Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= TABLE_LIMIT && Math.abs(z) <= TABLE_LIMIT;
}

export function validTileFootprint(x, z, yaw, standing = false) {
  return tileFootprint(x, z, yaw, standing).every((point) => Math.abs(point.x) <= TABLE_LIMIT && Math.abs(point.z) <= TABLE_LIMIT);
}

export function finiteTransform(item) {
  const p = item?.position || {};
  return Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(item.yaw) &&
    Math.abs(p.x) <= TABLE_LIMIT + 0.5 && Math.abs(p.z) <= TABLE_LIMIT + 0.5 &&
    Math.abs(item.yaw) <= Math.PI * 100;
}

function tileFootprint(x, z, yaw, standing = false) {
  const halfW = TILE_HALF_W, halfL = standing ? TILE_HALF_D : TILE_HALF_L;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const ux = { x: c, z: -s }, uz = { x: s, z: c };
  return [
    { x: x - ux.x * halfW - uz.x * halfL, z: z - ux.z * halfW - uz.z * halfL },
    { x: x + ux.x * halfW - uz.x * halfL, z: z + ux.z * halfW - uz.z * halfL },
    { x: x + ux.x * halfW + uz.x * halfL, z: z + ux.z * halfW + uz.z * halfL },
    { x: x - ux.x * halfW + uz.x * halfL, z: z - ux.z * halfW + uz.z * halfL },
  ];
}

function tileHalfHeight(tile) { return tile.standing ? TILE_HALF_L : TILE_HALF_D; }

function polygonArea(points) {
  if (points.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    area += a.x * b.z - b.x * a.z;
  }
  return Math.abs(area) * 0.5;
}

function edgeSide(a, b, p) {
  return (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);
}

function lineIntersection(s, e, a, b) {
  const ds = edgeSide(a, b, s), de = edgeSide(a, b, e);
  const t = ds / (ds - de);
  return { x: s.x + (e.x - s.x) * t, z: s.z + (e.z - s.z) * t };
}

function intersectionArea(subject, clip) {
  let output = subject;
  for (let i = 0; i < clip.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length], input = output;
    output = [];
    if (!input.length) break;
    let previous = input[input.length - 1], previousInside = edgeSide(a, b, previous) >= -1e-9;
    for (const current of input) {
      const currentInside = edgeSide(a, b, current) >= -1e-9;
      if (currentInside) {
        if (!previousInside) output.push(lineIntersection(previous, current, a, b));
        output.push(current);
      } else if (previousInside) output.push(lineIntersection(previous, current, a, b));
      previous = current; previousInside = currentInside;
    }
  }
  return polygonArea(output);
}

// Use the same overlap threshold as placement when a loose tile was
// physically stacked on top of the wall.
export function coversTile(upper, lower) {
  if (!(upper.position?.y > lower.position?.y + TILE_HALF_D)) return false;
  const { x, z } = upper.position;
  if (Math.abs(x - lower.position.x) > 1.4 || Math.abs(z - lower.position.z) > 1.4) return false;
  const base = tileFootprint(lower.position.x, lower.position.z, lower.yaw);
  const lid = tileFootprint(x, z, upper.yaw, upper.standing);
  return intersectionArea(lid, base) / polygonArea(lid) > STACK_OVERLAP_THRESHOLD + 1e-9;
}

export function resolveTablePlacement(tiles, tileId, x, z, yaw) {
  const footprint = tileFootprint(x, z, yaw);
  const footprintArea = polygonArea(footprint);
  const overlaps = [];
  let supportTop = TABLE_TOP, layer = 0, maxBias = -DEPTH_BIAS_STEP;
  for (const other of tiles.values()) {
    if (other.id === tileId || other.heldBy !== null) continue;
    const overlap = intersectionArea(footprint, tileFootprint(other.position.x, other.position.z, other.yaw, other.standing));
    if (overlap <= 1e-5) continue;
    const ratio = overlap / footprintArea;
    const stack = ratio > STACK_OVERLAP_THRESHOLD + 1e-9;
    overlaps.push({ tile: other, stack });
    if (stack) {
      supportTop = Math.max(supportTop, other.position.y + tileHalfHeight(other));
      layer = Math.max(layer, (other.layer || 0) + 1);
    }
  }
  const halfHeight = TILE_HALF_D;
  const y = supportTop + halfHeight;
  for (const { tile: other, stack } of overlaps) {
    if (!stack && Math.abs((other.position.y - tileHalfHeight(other)) - TABLE_TOP) < 0.02 && Math.abs(other.position.y - y) < 0.02) {
      maxBias = Math.max(maxBias, other.depthBias || 0);
    }
  }
  const depthBias = maxBias < 0 ? 0 : maxBias + DEPTH_BIAS_STEP;
  return { layer, depthBias, y: y + depthBias };
}

export function planTilePlacement(tiles, handCounts, anchor, items) {
  if (!validTablePoint(anchor.x, anchor.z)) return { error: '只能放在麻将桌台面上' };
  if (!items.every(finiteTransform)) return { error: '牌张位置或角度超出范围' };

  const grouped = items.length > 1;
  const handSeat = getHandSeat(handCounts, anchor, grouped ? items : null);
  if (handSeat >= 0) {
    const count = handCounts[handSeat];
    if (count + items.length > MAX_HAND_SIZE) return { error: '手牌区超出桌面范围' };
    const along = handAlong(handSeat, anchor.x, anchor.z);
    const handIndex = Math.max(0, Math.min(count, Math.round(along / HAND_GAP + (count - 1) / 2)));
    const placements = items.map((item, index) => ({
      position: handPosition(handSeat, handIndex + index, count + items.length),
      yaw: SEAT_YAW[handSeat],
      faceUp: !!item.faceUp,
      standing: true,
      layer: 0,
      depthBias: 0,
    }));
    return { handSeat, handIndex, placements };
  }

  const fits = items.every(({ position: { x, z }, yaw }) => validTablePoint(x, z) && validTileFootprint(x, z, yaw));
  if (grouped && !fits) return { error: '多张牌必须完整放在麻将桌范围内' };

  // Simulate the same placement order for both a preview and a committed group.
  // Each following tile can rest on a tile already placed by this operation.
  const workingTiles = new Map(tiles);
  const placements = items.map(({ tileId, position: { x, z }, yaw, faceUp }) => {
    const position = { x, y: 0, z };
    const pose = { position, yaw: faceUp ? yaw : yaw + Math.PI, faceUp: !!faceUp, standing: false };
    const { y, layer, depthBias } = resolveTablePlacement(workingTiles, String(tileId), x, z, pose.yaw);
    position.y = y;
    const placement = { ...pose, layer, depthBias };
    workingTiles.set(String(tileId), { ...placement, id: String(tileId), heldBy: null });
    return placement;
  });
  return { handSeat, placements, warning: fits ? '' : '牌身超出桌沿' };
}

// A loose tile can obstruct a physical slot without becoming a wall member.
export function blocksSlot(tile, slot) {
  const p = tile.position, q = slot.position;
  if (Math.abs(p.y - q.y) >= tileHalfHeight(tile) + TILE_HALF_D - .01 ||
      Math.abs(p.x - q.x) > 1.4 || Math.abs(p.z - q.z) > 1.4) return false;
  return intersectionArea(tileFootprint(p.x, p.z, tile.yaw, tile.standing),
    tileFootprint(q.x, q.z, slot.yaw)) > 1e-5;
}
