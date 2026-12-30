// The initial deal, snap preview and server commits share the same slot IDs.
// Each side contains 17 lower slots followed by 17 upper slots.
import { TILE_W, TILE_H, TILE_D, TABLE_TOP, blocksSlot } from './tile-placement.js';

const WIDTH = 17;
const SIDE = WIDTH * 2;
const GAP = TILE_W + 0.015;
const OFFSET = 7.6;
export function wallPositions() {
  const out = [];
  for (const yaw of [0, -Math.PI / 2, Math.PI, Math.PI / 2]) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < WIDTH; i++) {
        const along = (i - 8) * GAP;
        out.push({
          position: {
            x: OFFSET * s + along * c,
            y: TABLE_TOP + TILE_D * (layer + 0.5),
            z: OFFSET * c - along * s,
          },
          yaw,
          layer,
        });
      }
    }
  }
  return out;
}
const slots = wallPositions();
// Slot IDs follow deal order, but physical neighbours go around the
// table in side order 0 -> 3 -> 2 -> 1. Both layers have the same index.
export function wallPosition(slot) {
  const side = Math.floor(slot / SIDE);
  return ((4 - side) % 4) * WIDTH + (slot % WIDTH);
}
const lower = slots
  .flatMap((s, i) => (s.layer === 0 ? [i] : []))
  .sort((a, b) => wallPosition(a) - wallPosition(b));
// Read poses from the same physical ring used by manual wall snapping.
export function wallSlotAt(index, layer) {
  const base = lower[((index % lower.length) + lower.length) % lower.length];
  const wallSlot = base + layer * WIDTH;
  const pose = slots[wallSlot];
  return { wallSlot, layer, position: { ...pose.position }, yaw: pose.yaw, depthBias: 0 };
}
const baseOf = (id) => (id % SIDE < WIDTH ? id : id - WIDTH);
export function isWallTile(tile) {
  return tile.area === 'wall' && Number.isInteger(tile.wallSlot) && !!slots[tile.wallSlot];
}

// Skills restore pickups before taking control of the table. Use the same
// prospective count in the UI and server when checking their availability.
export function wallTiles(tiles, includeHeld = false) {
  const result = [];
  for (const tile of tiles.values()) {
    if (isWallTile(tile)) result.push(tile);
    else if (includeHeld && tile.area === 'held') {
      const origin = tile.grabOrigin ?? tile.stackOrigin;
      if (origin?.area !== 'wall') continue;
      const restored = { ...tile, ...origin, heldBy: null };
      if (isWallTile(restored)) result.push(restored);
    }
  }
  return result;
}

// A held tile can be put back into its own slot. Other players' pickup
// origins stay reserved until release, including during skill rollbacks.
function occupancy(tiles, items) {
  const moving = new Set(items.map((item) => item.tileId));
  const occupied = new Set(),
    reserved = new Set(),
    loose = [];
  for (const tile of tiles.values()) {
    if (moving.has(tile.id)) continue;
    if (isWallTile(tile)) occupied.add(tile.wallSlot);
    else if (tile.area === 'held') {
      const origin = tile.grabOrigin ?? tile.stackOrigin;
      if (origin?.area === 'wall') reserved.add(tile.wallSlot);
      else if (origin?.area === 'table') loose.push(origin);
    } else if (tile.area === 'table') loose.push(tile);
  }
  return { occupied, reserved, loose };
}

// Aim at the resting surface, including the raised surface on a half stack.
// In perspective the top of a half stack can project well outside its base.
function aim({ occupied }, point, ray) {
  let best = Infinity,
    result = null;
  for (const id of lower) {
    const { position } = slots[id];
    const raised = occupied.has(id) && !occupied.has(id + WIDTH);
    const side = Math.floor(id / SIDE) % 2;
    for (const height of raised ? [TILE_D, 0, TILE_D * 1.5] : [0, TILE_D * 0.5]) {
      const t = ray && ray.y < -1e-5 ? height / ray.y : 0;
      const dx = point.x + t * (ray?.x || 0) - position.x;
      const dz = point.z + t * (ray?.z || 0) - position.z;
      const across = Math.abs(side ? dx : dz);
      const along = Math.abs(side ? dz : dx);
      if (across > TILE_H / 2 + 0.04 || along > GAP / 2 + 0.015) continue;
      const score = along ** 2 + across ** 2 + (height === (raised ? TILE_D : 0) ? 0 : 0.08);
      if (score < best) {
        best = score;
        result = id;
      }
    }
  }
  return result;
}

function fill({ occupied, reserved, loose }, base, items) {
  const placements = [];
  function extend(id) {
    const before = placements.length;
    for (const slot of [id, id + WIDTH]) {
      if (occupied.has(slot)) continue;
      if (reserved.has(slot) || loose.some((t) => blocksSlot(t, slots[slot]))) break;
      const { position, yaw, layer } = slots[slot];
      // A slot fits both parallel orientations. Use the one closest to
      // the normal release, so snapping never adds a half-turn.
      const item = items[placements.length];
      const dropYaw = (item.yaw ?? 0) + (item.faceUp ? 0 : Math.PI);
      placements.push({
        wallSlot: slot,
        position: { ...position },
        yaw: Math.cos(dropYaw - yaw) < -1e-8 ? yaw + Math.PI : yaw,
        layer,
        depthBias: 0,
        standing: false,
        faceUp: !!item.faceUp,
      });
      if (placements.length === items.length) break;
    }
    return placements.length > before;
  }
  if (!extend(base)) return null;
  // Follow the continuous opening around corners in either direction.
  // Never skip a full or blocked stack, even if more slots exist beyond it.
  const start = wallPosition(base);
  for (const direction of [1, -1]) {
    for (let step = 1; step < lower.length && placements.length < items.length; step++) {
      const index = (start + direction * step + lower.length) % lower.length;
      if (!extend(lower[index])) break;
    }
  }
  if (placements.length !== items.length) return null;
  return { handSeat: -1, placements, wallSlots: placements.map((p) => p.wallSlot) };
}

export function previewWall(tiles, items, point, direction) {
  if (!items.length || items.length > 4) return null;
  const board = occupancy(tiles, items);
  const base = aim(board, point, direction);
  return base == null ? null : fill(board, base, items);
}

export function confirmWall(tiles, items, ids) {
  if (
    !Array.isArray(ids) ||
    ids.length !== items.length ||
    !ids.length ||
    ids.length > 4 ||
    !ids.every((id) => Number.isInteger(id) && slots[id])
  )
    return null;
  const plan = fill(occupancy(tiles, items), baseOf(ids[0]), items);
  return plan && plan.wallSlots.every((id, i) => id === ids[i]) ? plan : null;
}
