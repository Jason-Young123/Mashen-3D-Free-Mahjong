import { isWallTile, wallPosition, wallSlotAt } from '../../src/wall-placement.js';
import { blocksSlot, coversTile } from '../../src/tile-placement.js';

export function uncovered(groups, covers = []) {
  return groups.map((group) => group[0]).filter((top) => !covers.some((other) => coversTile(other, top)));
}

export function stacks(tiles) {
  const groups = new Map();
  for (const t of tiles) {
    if (!isWallTile(t)) continue;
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

// Compute the physical change before touching the board. Both preview and
// commit start with the original tail, including when both ends share a stack.
export function planCycle(tiles, head, direction) {
  const all = [...tiles.values()];
  const groups = stacks(all);
  const i = groups.findIndex((g) => g[0].id === head);
  if (i < 0 || ![1, -1].includes(direction)) return { error: '请重新选择牌头' };
  const first = groups[i],
    last = groups[(i - direction + groups.length) % groups.length];
  const tail = last.at(-1);
  const loose = all.filter((t) => t.area === 'table');
  if (loose.some((t) => coversTile(t, last[0]))) return { error: '牌尾被散牌覆盖，请重选牌头或方向' };
  const here = wallPosition(first[0].wallSlot);
  const drops = [];
  // Removing the last (bottom) tile leaves the upper tile unsupported.
  function settle(t) {
    if (t.layer === 1)
      drops.push({ tile: t, pose: { ...wallSlotAt(wallPosition(t.wallSlot), 0), yaw: t.yaw } });
  }
  if (last.length === 2) settle(last[0]);
  let insert;
  if (first === last && first.length === 1) {
    insert = wallSlotAt(here, 0);
  } else if (first.length === 1) {
    settle(first[0]);
    insert = wallSlotAt(here, 1);
  } else {
    // Extend opposite the drawing direction. A singleton tail may vacate
    // exactly this base. A surviving tile there cannot be skipped or moved.
    insert = wallSlotAt(here - direction, 0);
    if (wallPosition(tail.wallSlot) === wallPosition(insert.wallSlot) && last.length === 2)
      return { error: '牌头前一墩仍有牌，请切换方向或重选牌头' };
  }
  if ([insert, ...drops.map((d) => d.pose)].some((pos) => loose.some((t) => blocksSlot(t, pos))))
    return { error: '落位被散牌占用，请切换方向或重选牌头' };
  return { tail, insert, drops, extend: first.length === 2 };
}
