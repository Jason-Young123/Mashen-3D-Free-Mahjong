import { coversTile } from '../../src/tile-placement.js';

export function uncovered(groups, covers = []) {
  return groups.map((group) => group[0]).filter((top) => !covers.some((other) => coversTile(other, top)));
}

// Each side of the original wall is laid out in two rows of 17. Wall slots
// follow the physical locations and survive permutations of the Mahjong tiles.
function wallPosition(slot) {
  const side = Math.floor(slot / 34);
  return ((4 - side) % 4) * 17 + (slot % 17);
}

export function stacks(tiles) {
  const groups = new Map();
  for (const t of tiles) {
    if (t.area !== 'wall' || t.faceUp || !Number.isInteger(t.wallSlot)) continue;
    const pos = wallPosition(t.wallSlot);
    if (!groups.has(pos)) groups.set(pos, []);
    groups.get(pos).push(t);
  }
  return [...groups].sort(([a], [b]) => a - b).map(([, g]) => g.sort((a, b) => b.layer - a.layer));
}
export function wallHead(groups, id, direction) {
  const count = 4;
  const start = groups.findIndex((g) => g[0].id === id);
  if (start < 0 || ![1, -1].includes(direction)) return [];
  const order = [];
  for (let i = 0; i < groups.length && order.length < count; i++) {
    order.push(...groups[(start + direction * i + groups.length) % groups.length]);
  }
  return order.slice(0, count);
}
export function reorderWall(list, order) {
  if (
    !Array.isArray(order) ||
    order.length !== list.length ||
    new Set(order).size !== list.length ||
    !order.every((n) => Number.isInteger(n) && n >= 0 && n < list.length)
  )
    return false;
  const positions = list.map(({ position, layer, wallSlot, yaw, depthBias }) => ({
    position,
    layer,
    wallSlot,
    yaw,
    depthBias,
  }));
  order.forEach((n, i) => {
    Object.assign(list[n], positions[i]);
    list[n].revision++;
  });
  return true;
}
