import { SEAT_YAW, TABLE_TOP, resolveTablePlacement } from '../../src/tile-placement.js';
import { planCycle } from './wall.js';
import { riverTile } from './catalog.js';

// No selection mutates the table. Validate all IDs before moving any tile.
// Each commit broadcasts one consistent set of hand layouts and loose tiles.
export function createMoves({ board, hands, layout, update, depart }) {
  return function apply({ seat, ids = [], take = [], kind, swaps, head, direction }) {
    const ts = board(),
      hs = hands(),
      dirty = new Set(),
      changed = new Set();
    const chosen = ids.map((id) => ts.get(id)),
      incoming = take.map((id) => ts.get(id));
    if (!chosen.every((t) => t?.handSeat === seat && hs[seat].includes(t.id))) return false;
    function join(s, t) {
      if (t.area === 'wall') depart(t.id);
      delete t.wallSlot;
      delete t.safeDiscard;
      delete t.riverSeat;
      Object.assign(t, {
        area: 'hand',
        standing: true,
        handSeat: s,
        heldBy: null,
        faceUp: true,
        hiddenForSeat: s,
      });
      hs[s].push(t.id);
      dirty.add(s);
    }
    function remove(s, t) {
      hs[s].splice(hs[s].indexOf(t.id), 1);
      dirty.add(s);
    }
    function discard(t) {
      const yaw = SEAT_YAW[seat],
        c = Math.cos(yaw),
        s = Math.sin(yaw);
      let best;
      for (let i = 0; i < 24; i++) {
        const u = ((i % 6) - 2.5) * 0.87,
          v = 2.75 + Math.floor(i / 6) * 1.15;
        const x = u * c + v * s,
          z = v * c - u * s;
        const p = resolveTablePlacement(ts, t.id, x, z, yaw);
        if (!best || p.y < best.y) best = { x, z, ...p };
        if (!p.layer && !p.depthBias) break;
      }
      const { x, y, z, layer, depthBias } = best;
      Object.assign(t, {
        position: { x, y, z },
        yaw,
        area: 'table',
        standing: false,
        faceUp: true,
        handSeat: null,
        hiddenForSeat: null,
        layer,
        depthBias,
        riverSeat: seat,
        safeDiscard: true,
      });
      changed.add(t);
    }
    if (kind === 'gold') {
      const t = chosen[0];
      if (!t || t.wild) return false;
      t.originalValue = t.value;
      t.value = '*';
      t.wild = true;
      changed.add(t);
    } else if (kind === 'exchange') {
      if (!swaps.every(([from, to, id]) => from !== to && hs[from].includes(id))) return false;
      for (const [s, , id] of swaps) remove(s, ts.get(id));
      for (const [, s, id] of swaps) join(s, ts.get(id));
    } else if (kind === 'replace' || kind === 'cycle') {
      if (chosen.length !== 1) return false;
      const t = chosen[0];
      const plan = kind === 'cycle' ? planCycle(ts, head, direction) : null;
      if (plan?.error) return false;
      const w = plan ? plan.tail : incoming[0];
      if (w?.area !== 'wall') return false;
      const { position, yaw, wallSlot, layer, depthBias } = w;
      const pose = plan ? plan.insert : { position: { ...position }, yaw, wallSlot, layer, depthBias };
      remove(seat, t);
      for (const drop of plan?.drops ?? []) {
        Object.assign(drop.tile, drop.pose);
        changed.add(drop.tile);
      }
      Object.assign(t, pose, {
        area: 'wall',
        handSeat: null,
        hiddenForSeat: null,
        standing: false,
        faceUp: false,
        heldBy: null,
      });
      changed.add(t);
      join(seat, w);
    } else {
      if (kind === 'river' && !riverTile(incoming[0])) return false;
      if (kind !== 'river' && incoming.some((t) => t?.area !== 'wall')) return false;
      for (const t of chosen) {
        remove(seat, t);
        discard(t);
      }
      for (const t of incoming) join(seat, t);
    }
    for (const t of changed) t.revision++;
    const moved = [...changed];
    for (const s of dirty) layout(s, moved);
    update([...new Set(moved)]);
    return true;
  };
}

// At most eight seats-in-the-draw. Enumerate the possible recipients of
// each outgoing tile, sampling uniformly from all no-self assignments.
export function matchExchange(picks, shuffle) {
  const entries = [...picks].map(([s, ids]) => [s, shuffle([...ids])]);
  if (entries.length === 2 && entries[0][1].length !== entries[1][1].length)
    entries.forEach(([, v]) => v.splice(1));
  const out = entries.flatMap(([s, ids]) => ids.map((id) => [s, id]));
  const left = entries.map(([, ids]) => ids.length);
  const ways = [],
    route = [];
  function visit(k) {
    if (k === out.length) {
      ways.push([...route]);
      return;
    }
    for (let j = 0; j < entries.length; j++) {
      const seat = entries[j][0];
      if (!left[j] || seat === out[k][0]) continue;
      left[j]--;
      route.push(seat);
      visit(k + 1);
      route.pop();
      left[j]++;
    }
  }
  visit(0);
  const path = shuffle(ways)[0];
  return out.map(([s, id], k) => [s, path[k], id]);
}
