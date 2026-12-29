import { cards, faceId, suits, rules, needsOpponent, greenUnavailable, suitRange } from './catalog.js';
import { stacks, uncovered, wallHead, reorderWall } from './wall.js';

const options = {
  4: 'manual',
  5: 'manual',
  6: 'manual',
  7: 'allin',
  8: 'query',
  9: 'query',
  10: 'head',
  11: 'stars',
  12: 'rules',
};
const refundable = new Set(['choose', 'point', 'query', 'head', 'rules']);

// Public actions never contain the answer to a query or the faces of the wall.
// Timers are keyed to a phase, so late confirmations cannot advance a new action.
export function createSkills({
  online,
  hand,
  tile,
  restoredSize,
  restoredHand = hand,
  restore,
  publish,
  updateTiles,
  shuffle,
  notice,
  wall = () => [],
  covers = () => [],
  pickup,
  river,
  revealHand,
  identity = (s) => s,
  privateTiles,
}) {
  let state,
    stock,
    slots,
    timer,
    sequence = 0,
    preview = [],
    answer = null,
    privateMarks,
    // Only the latest click is remembered. Keep this private until confirmed.
    pointed;
  const expiryTimers = new Set();
  function reset() {
    clearTimeout(timer);
    for (const t of expiryTimers) clearTimeout(t);
    expiryTimers.clear();
    stock = shuffle(cards.flatMap((c) => Array(c.copies).fill(c.id)));
    slots = Array(4).fill(null);
    preview = [];
    answer = null;
    privateMarks = new Map();
    pointed = null;
    state = { dealt: false, ready: [], active: null, epoch: ++sequence, effect: null };
  }
  function snapshot(seat) {
    const mine = state.active?.actor === seat && state.active.phase === 'reorder';
    return {
      ...state,
      now: Date.now(),
      mine: slots[seat] || [],
      counts: slots.map((s) => s?.length || 0),
      ...(answer && state.active?.actor === seat ? { answer } : {}),
      ...(mine ? { preview: preview.map(faceId) } : {}),
    };
  }
  function sync(flash = null) {
    for (const seat of online()) publish(seat, { type: 'SKILLS', ...snapshot(seat), flash });
  }
  function refresh(left = null) {
    const members = online();
    state.ready = state.ready.filter((s) => members.includes(s));
    const a = state.active;
    if (a && left != null && a.phase !== 'spin') {
      a.targets = a.targets.filter((s) => s !== left);
      if (a.actor === left || a.target === left || (needsOpponent(a.card) && !a.targets.length)) {
        // Losing the sole confirmer must never leave a room locked.
        finish(null, refundable.has(a.phase));
        return;
      }
    }
    if (!state.dealt && members.length && members.every((s) => state.ready.includes(s))) {
      state.dealt = true;
      state.epoch = ++sequence;
    }
    if (state.dealt) for (const s of members) slots[s] ??= stock.splice(0, 6).sort((x, y) => x - y);
    sync();
  }
  // Manual phases wait for confirmation. Give Me a Reveal keeps its original target timeout.
  // Every new epoch invalidates clicks and callbacks from earlier phases.
  function transition(active) {
    clearTimeout(timer);
    restore();
    state.epoch = ++sequence;
    state.active = active;
    pointed = null;
    if (!active) return;
    if (active.card === 3 && active.phase === 'choose') {
      active.deadline = Date.now() + 10000;
      timer = setTimeout(() => {
        if (state.active === active) select(shuffle([...active.targets])[0]);
      }, 10000);
      return;
    }
    const spin = active.phase === 'spin';
    if (!spin && active.phase !== 'allin' && active.phase !== 'stars') return;
    const epoch = state.epoch;
    timer = setTimeout(
      () => {
        if (state.epoch !== epoch) return;
        if (!spin) return finish();
        state.effect = active.choices[active.winner];
        finish();
      },
      spin ? 5000 : 3000,
    );
  }
  function finish(flash = null, refund = false) {
    const a = state.active;
    if (refund) {
      slots[a.actor].push(a.card);
      slots[a.actor].sort((x, y) => x - y);
      notice(a.actor, '选择未完成，技能牌已退回');
    }
    preview = [];
    answer = null;
    transition(null);
    sync(flash);
  }
  function light(ids, permanent, openSeat = null) {
    const changed = ids.map(tile),
      until = Date.now() + 30000;
    for (const t of changed) {
      if (permanent) t.publicFace = true;
      else Object.assign(t, { openUntil: until, openSeat });
      t.revision++;
    }
    if (permanent) return updateTiles(changed);
    const handle = setTimeout(
      () => {
        expiryTimers.delete(handle);
        const expired = changed.filter((t) => t.openUntil === until);
        for (const t of expired) {
          delete t.openUntil;
          delete t.openSeat;
          t.revision++;
        }
        updateTiles(expired);
      },
      Math.max(0, until - Date.now()),
    );
    expiryTimers.add(handle);
    updateTiles(changed);
  }
  function select(target) {
    const a = state.active;
    if (!a.targets.includes(target) || !online().includes(target)) return finish(null, true);
    a.target = target;
    if (a.card === 3) {
      const ids = shuffle([...hand(target)]);
      light(ids.slice(0, Math.ceil(ids.length / 2)), false, target);
      return finish({ actor: a.actor, target, card: a.card });
    }
    transition({ ...a, phase: 'point' });
    sync();
  }
  function advance() {
    const a = state.active;
    if (a.phase === 'act' && a.card === 1) {
      transition({ ...a, phase: 'draw' });
      sync();
    } else finish();
  }
  function start(seat, id) {
    const index = slots[seat]?.indexOf(id) ?? -1;
    if (index < 0 || !cards[id]?.playable) return;
    const targets = online().filter(
      (s) =>
        s !== seat &&
        restoredSize(s) >= 4 &&
        (id !== 2 || restoredHand(s).some((key) => !tile(key).publicFace)),
    );
    if (id === 2 && !targets.length) return notice(seat, '没有可供明置的对手手牌');
    if (needsOpponent(id) && !targets.length) return notice(seat, '没有手牌达到 4 张的在线对手');
    if (id >= 4 && id <= 7) {
      const reason = greenUnavailable(id, restoredSize(seat), wall(true).length, id === 5 && river());
      if (reason) return notice(seat, reason);
    }
    if (id === 10 || id === 11) {
      const groups = stacks(wall(true));
      if (!groups.length) return notice(seat, '牌墙为空');
      if (id === 11 && !uncovered(groups, covers()).length) return notice(seat, '没有未被覆盖的牌');
    }
    slots[seat].splice(index, 1);
    const a = {
      id: ++sequence,
      actor: seat,
      card: id,
      phase: options[id] || 'choose',
      targets,
      target: null,
    };
    if (id === 12) a.choices = [];
    transition(a);
    if (id === 7) revealHand(seat);
    if (id === 11) {
      const tops = shuffle(uncovered(stacks(wall()), covers())).slice(0, 5);
      if (!tops.length) return finish(null, true);
      for (const { id } of tops) {
        if (!privateMarks.has(id)) privateMarks.set(id, new Set());
        privateMarks.get(id).add(identity(seat));
      }
      privateTiles(seat, tops);
    }
    sync();
  }
  function query(a, index) {
    const exact = a.card === 8;
    if (!Number.isInteger(index) || index < 0 || index >= (exact ? 34 : 4)) return;
    const rows = [1, 2, 3].map((offset) => {
      const seat = (a.actor + offset) % 4;
      const held = hand(seat)
        .map(tile)
        .filter((t) => t.standing && t.handSeat === seat);
      if (!online().includes(seat) || held.length < 4) return { seat, answer: '？' };
      const n = held.filter((t) => (exact ? faceId(t) === index : t.type === suits[index])).length;
      const answer = exact ? (n ? '有' : '无') : suitRange(n);
      return { seat, answer };
    });
    // Only the actor gets the answer. Keep the table locked until dismissal.
    transition({ ...a, phase: 'report' });
    answer = { card: a.card, index, rows };
    sync();
  }
  function validRules(ids) {
    return (
      Array.isArray(ids) &&
      ids.length <= 3 &&
      new Set(ids).size === ids.length &&
      ids.every((i) => Number.isInteger(i) && i >= 0 && i < rules.length)
    );
  }
  function spin(choices) {
    if (!validRules(choices) || choices.length !== 3) return;
    const winner = shuffle([0, 1, 2])[0];
    // Each 120-degree sector has equal probability. Use one shared stop
    // angle for the whole room, leaving half a degree clear of either seam.
    const offset = (Math.random() - 0.5) * 119;
    const turnDegrees = 2160 - winner * 120 + offset;
    transition({ ...state.active, phase: 'spin', choices, winner, turnDegrees, started: Date.now() });
    sync();
  }
  // A visible selection locks its identity even if the reveal expires
  // between click and confirm. Hidden draws use only the click-time pool.
  function point(a, id) {
    const ids = hand(a.target);
    if (!ids.includes(id)) return null;
    const now = Date.now();
    const visible = (key) => tile(key).publicFace || tile(key).openUntil > now;
    if (a.card === 2 && tile(id).publicFace) return null;
    return { id, pool: visible(id) ? [id] : ids.filter((key) => !visible(key)) };
  }
  function resolvePoint(a, selection) {
    const picked = selection.pool.length === 1 ? selection.pool[0] : shuffle([...selection.pool])[0];
    if (a.card === 2) {
      light([picked], true);
      return finish();
    }
    transition({ ...a, phase: 'act', picked });
    sync();
    pickup(a.actor, picked);
  }
  function handle(seat, msg) {
    if (msg.epoch !== state.epoch) return;
    if (msg.type === 'SKILL_READY' && !state.dealt) {
      if (!state.ready.includes(seat)) state.ready.push(seat);
      return refresh();
    }
    if (!state.dealt) return;
    const a = state.active;
    if (msg.type === 'SKILL_PLAY' && !a) return start(seat, msg.card);
    if (!a || seat !== (a.phase === 'draw' ? a.target : a.actor)) return;
    if (a.phase === 'rules' && msg.type === 'SKILL_RULES' && validRules(msg.choices)) {
      a.choices = msg.choices;
      return;
    }
    if (a.phase === 'report' && msg.type === 'SKILL_CLOSE') return finish();
    if (a.phase === 'point' && msg.type === 'SKILL_POINT') {
      pointed = point(a, msg.tileId);
      if (a.card === 1 && pointed) resolvePoint(a, pointed);
      return;
    }
    if (msg.type !== 'SKILL_CONFIRM') return;
    switch (a.phase) {
      case 'choose':
        if (a.targets.includes(msg.target)) select(msg.target);
        break;
      case 'point': {
        // 拆桥 starts the pickup on click, without an extra confirmation.
        if (a.card === 1) return;
        const selection = pointed && pointed.id === msg.tileId ? pointed : point(a, msg.tileId);
        if (!selection) return notice(seat, '请重新选择可用手牌');
        resolvePoint(a, selection);
        break;
      }
      case 'report':
      case 'manual':
      case 'act':
      case 'draw':
        advance();
        break;
      case 'query':
        query(a, msg.index);
        break;
      case 'head': {
        const list = wallHead(stacks(wall()), msg.head, msg.direction);
        if (!list.length) return;
        preview = list;
        transition({ ...a, phase: 'reorder' });
        sync();
        break;
      }
      case 'reorder':
        if (!reorderWall(preview, msg.order)) return;
        updateTiles(preview);
        finish();
        break;
      case 'rules':
        spin(msg.choices);
        break;
    }
  }
  return {
    reset,
    refresh,
    snapshot,
    handle,
    get state() {
      return state;
    },
    exposed: (id, seat) => privateMarks.get(id)?.has(identity(seat)) || false,
    onPickup: (id) => privateMarks.delete(id),
  };
}
