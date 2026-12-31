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

// Walk the original ring against the draw direction. Only an exposed
// top can be the tail. Returning to the head is legal for a lone stack.
export function cycleTail(groups, head, direction, covers = []) {
  const start = groups.findIndex((group) => group[0].id === head);
  if (start < 0 || ![1, -1].includes(direction)) return null;
  const n = groups.length;
  for (let step = 1; step <= n; step++) {
    const top = groups[(start - direction * step + n) % n][0];
    if (!covers.some((other) => coversTile(other, top))) return top;
  }
  return null;
}

export function planCycle(tiles, head, direction) {
  const all = [...tiles.values()];
  const groups = stacks(all);
  const first = groups.find((group) => group[0].id === head);
  if (!first || ![1, -1].includes(direction)) return { error: '请重新选择牌头' };
  const loose = all.filter((t) => t.area === 'table');
  const tail = cycleTail(groups, head, direction, loose);
  if (!tail) return { error: '没有可摸取的未覆盖牌' };
  const here = wallPosition(first[0].wallSlot);
  const drops = [];
  let insert;
  if (first.length === 1) {
    const replace = tail === first[0];
    if (!replace && first[0].layer === 1) {
      drops.push({ tile: first[0], pose: { ...wallSlotAt(here, 0), yaw: first[0].yaw } });
    }
    insert = wallSlotAt(here, replace ? 0 : 1);
  } else {
    insert = wallSlotAt(here - direction, 0);
    // A skipped, covered stack still occupies its slot. Never overwrite it.
    if (
      groups.some((group) =>
        group.some((t) => t !== tail && wallPosition(t.wallSlot) === wallPosition(insert.wallSlot)),
      )
    )
      return { tail, error: '牌头前一墩仍有牌，请切换方向或重选牌头' };
  }
  if ([insert, ...drops.map((d) => d.pose)].some((pos) => loose.some((t) => blocksSlot(t, pos))))
    return { tail, error: '落位被散牌占用，请切换方向或重选牌头' };
  return { tail, insert, drops, extend: first.length === 2 };
}
