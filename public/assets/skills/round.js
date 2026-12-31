import {
  cards,
  order,
  sortCards,
  eligibility,
  faceId,
  skillHand,
  suits,
  rules,
  riverTile,
} from './catalog.js';
import { stacks, uncovered, wallHead, reorderWall, cycleTail } from './wall.js';
import { matchExchange } from './moves.js';
import { getMahjongWaits } from '../../src/mahjong-wait.js';

const phases = [
  'choose',
  'choose',
  'choose',
  'choose',
  'select',
  'select',
  'select',
  'allin',
  'query',
  'query',
  'head',
  'stars',
  'rules',
  'swap',
  'select',
  'select',
  'report',
  'report',
  'draft',
  'gain',
];
const duration = {
  stars: 3000,
  allin: 3000,
  gain: 3900,
  delivery: 1250,
  revealing: 1100,
  shuffle: 1900,
  spin: 5000,
};
export function createSkills({
  online,
  hand = () => [],
  tile,
  restoredHand = hand,
  restore,
  publish,
  updateTiles,
  shuffle,
  notice,
  wall = () => [],
  covers = () => [],
  identity = (s) => s,
  privateTiles,
  move,
  enabled = true,
  initialCount = 6,
  honors = true,
  testEast = false,
}) {
  let state,
    stock,
    slots,
    timer,
    sequence = 0,
    privateMarks,
    answer,
    preview,
    draft,
    gained,
    picks,
    blind,
    received;
  const expiryTimers = new Set();
  function dispose() {
    clearTimeout(timer);
    for (const t of expiryTimers) clearTimeout(t);
    expiryTimers.clear();
  }
  function reset() {
    dispose();
    stock = enabled ? shuffle(cards.flatMap((c) => Array(c.copies).fill(c.id))) : [];
    slots = Array(4).fill(null);
    received = Array(4).fill(false);
    if (testEast) for (const id of order) stock.splice(stock.indexOf(id), 1);
    privateMarks = new Map();
    clearChoices();
    state = {
      enabled,
      initialCount,
      honors,
      dealt: !enabled,
      ready: [],
      active: null,
      epoch: ++sequence,
      effect: null,
      allin: [false, false, false, false],
      safe: false,
      wild: false,
      played: [[], [], [], []],
      testEast,
    };
  }
  function clearChoices() {
    answer = null;
    preview = [];
    draft = [];
    gained = [];
    picks = new Map();
    blind = null;
  }
  function snapshot(s) {
    const a = state.active;
    return {
      ...state,
      now: Date.now(),
      mine: slots[s] || [],
      counts: slots.map((v) => v?.length || 0),
      ...(a?.actor === s
        ? {
            ...(answer ? { answer } : {}),
            ...(preview.length ? { preview: preview.map(faceId) } : {}),
            ...(draft.length ? { draft } : {}),
            ...(gained.length ? { gained } : {}),
            ...(blind && (a.card === 0 || a.card === 1) ? { drawn: faceId(tile(blind)) } : {}),
          }
        : {}),
      ...(a?.phase === 'swap' ? { submitted: [...picks.keys()], locked: picks.get(s) || [] } : {}),
    };
  }
  function sync(flash = null, result = null, outcome = null) {
    for (const s of online()) {
      const message = { type: 'SKILLS', ...snapshot(s), flash, outcome };
      // The trajectory is public. The selected face never enters shared skill state.
      if (result?.actor === s) message.result = result;
      publish(s, message);
    }
  }
  function options(s, n) {
    let all = received[s];
    const ret = [];
    for (const id of stock) {
      if (id === 7 && all) continue;
      if (id === 7) all = true;
      ret.push(id);
      if (ret.length === n) break;
    }
    return ret;
  }
  function reserve(ids) {
    for (const id of ids) stock.splice(stock.indexOf(id), 1);
  }
  function award(s, ids) {
    for (const id of ids) {
      if (id === 7) received[s] = true;
      slots[s].push(id);
    }
    slots[s].sort(sortCards);
  }
  function refresh(left = null) {
    if (!enabled) return;
    const members = online();
    state.ready = state.ready.filter((s) => members.includes(s));
    const a = state.active;
    // A paid discard cannot be cancelled. Only the player responsible for
    // replenishing the hand is needed after it has reached the river.
    if (a && left != null && ['discard', 'draw'].includes(a.phase)) {
      if (a.drawer === left && a.phase === 'draw') return autoRefill(a);
      return sync();
    }
    if (a && left != null && !duration[a.phase]) {
      a.targets = a.targets.filter((s) => s !== left);
      if (
        a.actor === left ||
        a.target === left ||
        (a.phase === 'choose' && !a.targets.length) ||
        (a.phase === 'swap' && a.targets.length < 2)
      ) {
        return finish(null, !['report', 'reorder', 'give'].includes(a.phase));
      }
      if (a.phase === 'swap') {
        picks.delete(left);
        if (a.targets.every((s) => picks.has(s))) return settleSwap();
      }
    }
    if (!state.dealt && members.length && members.every((s) => state.ready.includes(s))) {
      state.dealt = true;
      state.epoch = ++sequence;
    }
    if (state.dealt)
      for (const s of members)
        if (slots[s] === null) {
          slots[s] = [];
          if (testEast && s === 0) {
            slots[s] = [...order];
            received[s] = true;
          } else {
            const dealt = options(s, initialCount);
            reserve(dealt);
            award(s, dealt);
          }
        }
    sync();
  }
  function transition(a) {
    clearTimeout(timer);
    state.epoch = ++sequence;
    state.active = a;
    if (!a) return;
    const epoch = state.epoch;
    if (a.card === 3 && a.phase === 'choose') {
      a.deadline = Date.now() + 10000;
      timer = setTimeout(() => {
        if (epoch === state.epoch) select(shuffle([...a.targets])[0]);
      }, 10000);
    } else if (duration[a.phase]) {
      a.started = Date.now();
      timer = setTimeout(() => {
        if (epoch !== state.epoch) return;
        if (a.phase === 'gain') return deliver(a);
        if (a.phase === 'delivery') award(a.actor, gained);
        if (a.phase === 'revealing') {
          light([blind], true, a.target);
          return finish({ actor: a.actor, target: a.target, card: a.card, id: a.id });
        }
        if (a.phase === 'spin') state.effect = a.choices[a.winner];
        if (a.phase === 'shuffle') move({ kind: 'exchange', swaps: matchExchange(picks, shuffle) });
        finish();
      }, duration[a.phase]);
    }
  }
  // Incoming cards stay outside the deck and all hands until the flight ends.
  function deliver(a) {
    transition({ ...a, phase: 'delivery', flightMs: duration.delivery });
    sync();
  }
  function finish(flash = null, refund = false) {
    const a = state.active;
    if (refund) {
      slots[a.actor].push(a.card);
      slots[a.actor].sort(sortCards);
      if (a.phase === 'draft') {
        stock.push(...draft);
        shuffle(stock);
      }
      notice(a.actor, '未结算，技能牌已退回');
    } else state.played[a.actor].push(a.card);
    // Capture the real face before clearing the selection, including one-step
    // reveals, a wall with no replacement, and a draw completed immediately.
    const result =
      !refund && blind && (a.card === 1 || a.card === 2 || (a.card === 0 && a.phase === 'pick'))
        ? { actor: a.actor, target: a.target, card: a.card, face: faceId(tile(blind)) }
        : null;
    clearChoices();
    transition(null);
    sync(flash, result, { actor: a.actor, cancelled: refund });
  }
  function start(seat, id) {
    const i = slots[seat]?.indexOf(id) ?? -1;
    if (i < 0 || !Number.isInteger(id) || !cards[id]) return;
    const hs = [0, 1, 2, 3].map(restoredHand);
    const { targets, reason } = eligibility(id, {
      seat,
      members: online(),
      sizes: hs.map((h) => h.length),
      allin: state.allin,
      hasWild: hs[seat].some((k) => tile(k).wild),
      normal: hs[seat].some((k) => !tile(k).wild),
      exposable: hs.map((h) => h.some((k) => !tile(k).publicFace)),
      wallCount: wall(true).length,
    });
    if (reason) return notice(seat, reason);
    slots[seat].splice(i, 1);
    restore();
    const a = {
      id: ++sequence,
      actor: seat,
      card: id,
      phase: phases[id],
      targets,
      target: null,
      castAt: Date.now(),
    };
    if (id === 12) a.choices = [];
    // Illumination follows occupied hand areas. Only connected, unlocked
    // seats take part in the exchange and may hold up confirmation.
    if (id === 13) a.litSeats = hs.flatMap((ids, s) => (ids.length ? [s] : []));
    transition(a);
    if (id === 7) {
      state.allin[seat] = true;
      updateTiles(hand(seat).map(tile));
    }
    if (id === 11) {
      const tops = shuffle(uncovered(stacks(wall()), covers())).slice(0, 5);
      for (const t of tops) {
        if (!privateMarks.has(t.id)) privateMarks.set(t.id, new Set());
        privateMarks.get(t.id).add(identity(seat));
      }
      privateTiles(seat, tops);
    }
    if (id === 16 || id === 17) answer = query(a);
    if (id === 18 || id === 19) {
      shuffle(stock);
      if (id === 18) {
        draft = options(seat, 3);
        reserve(draft);
      } else {
        gained = options(seat, 2);
        reserve(gained);
      }
    }
    sync();
  }
  function query(a, index) {
    const card = a.card;
    if (card === 17) {
      // Merge waits here. No individual opponent or winning count goes over the wire.
      const faces = skillHand(card, hand(a.actor).map(tile)).map(faceId);
      const danger = new Set();
      if (state.effect !== 9) {
        for (const seat of online()) {
          if (seat === a.actor || !hand(seat).length) continue;
          for (const wait of getMahjongWaits(hand(seat).map(tile), null, state.wild).waits)
            danger.add(faceId(wait));
        }
      }
      return { card, faces, risk: faces.map((face) => danger.has(face)) };
    }
    const rows = [1, 2, 3].map((offset) => {
      const seat = (a.actor + offset) % 4;
      const live = online().includes(seat);
      const held = hand(seat).map(tile);
      if (!live || held.length < (card === 8 ? 2 : 1)) return { seat, answer: '/' };
      if (card === 8) return { seat, answer: held.some((t) => faceId(t) === index) ? '有' : '无' };
      if (card === 9) return { seat, answer: held.filter((t) => t.type === suits[index]).length + ' 张' };
      const r = getMahjongWaits(held, null, state.wild);
      return { seat, answer: r.status === 'TENPAI' ? '听牌' : '未听' };
    });
    if (card === 8) {
      const list = wall();
      rows.push({
        seat: -1,
        answer: !list.length ? '0' : list.some((t) => faceId(t) === index) ? '有' : '无',
      });
    }
    return { card, index, rows };
  }
  function select(target) {
    const a = state.active;
    if (!a.targets.includes(target) || !online().includes(target)) return;
    a.target = target;
    if (a.card <= 1) {
      transition({ ...a, phase: 'pick' });
      return sync();
    }
    const ids = shuffle(hand(target).filter((k) => a.card !== 2 || !tile(k).publicFace));
    if (!ids.length) return finish(null, true);
    if (a.card === 2) {
      blind = ids[0];
      transition({ ...a, phase: 'revealing' });
      return sync();
    }
    light(ids.slice(0, Math.ceil(ids.length / 2)), false, target);
    finish({ actor: a.actor, target, card: a.card, id: a.id });
  }
  function pickOpponent(a, msg) {
    const ids = hand(a.target);
    if (!ids.includes(msg.tileId)) return;
    const now = Date.now();
    const visible = (id) => tile(id).publicFace || tile(id).openUntil > now;
    // Compare visibility at confirmation time, never trust cached client art.
    if (msg.visible === true && !visible(msg.tileId))
      return notice(a.actor, '明置已到期，请按当前牌面重新确认');
    blind = visible(msg.tileId) ? msg.tileId : shuffle(ids.filter((id) => !visible(id)))[0];
    if (a.card === 1) return payDiscard(a, a.target, [blind]);
    if (!hand(a.actor).length) return finish();
    transition({ ...a, phase: 'give' });
    sync();
  }
  function payDiscard(a, drawer, ids) {
    if (!move({ seat: drawer, kind: 'discard', ids })) return finish(null, true);
    state.safe = true;
    const paid = { ...a, phase: 'discard', drawer, discarded: ids, focus: [] };
    transition(paid);
    sync();
    const epoch = state.epoch;
    timer = setTimeout(() => {
      if (state.epoch !== epoch) return;
      if (a.card !== 5 && !wall().length) {
        notice(drawer, '牌墙已空，仅弃置，不补摸');
        return finish();
      }
      if (!online().includes(drawer)) return autoRefill(paid);
      transition({ ...paid, phase: 'draw' });
      sync();
    }, 600);
  }
  function autoRefill(a) {
    // An interrupted river exchange returns the original discard. For a wall
    // draw prefer the last preview, then the first available stack.
    const count = a.discarded.length;
    const groups = stacks(wall());
    const take =
      a.card === 5
        ? a.discarded
        : a.focus?.length === count
          ? a.focus
          : wallHead(groups, groups[0]?.[0].id, 1)
              .slice(0, count)
              .map((t) => t.id);
    if (take.length === count) move({ kind: a.card === 5 ? 'river' : 'draw', seat: a.drawer, take });
    finish();
  }
  // Publish only board locations, never hand selections, tile faces or sort order.
  function focusIds(a, m) {
    if (a.phase === 'draw' && a.card === 5) return riverTile(tile(m.river)) ? [m.river] : [];
    const g = stacks(wall()),
      i = g.findIndex((row) => row[0].id === m.head);
    if (i < 0) return [];
    const dir = m.direction === -1 ? -1 : 1;
    if (a.card === 14) return g[i].some((t) => t.id === m.slot) ? [m.slot] : [];
    if (a.card === 6) {
      const tail = cycleTail(g, m.head, dir, covers());
      return tail && tail.id !== m.head ? [m.head, tail.id] : [m.head];
    }
    return wallHead(g, m.head, dir)
      .slice(0, a.card === 10 ? 4 : a.discarded.length)
      .map((t) => t.id);
  }
  function refill(a, m) {
    const take = focusIds(a, m);
    if (
      take.length !== a.discarded.length ||
      !move({ kind: a.card === 5 ? 'river' : 'draw', seat: a.drawer, take })
    )
      return notice(a.drawer, '请重新选择补摸位置');
    finish();
  }
  function settleSwap() {
    const a = state.active;
    const counts = a.targets.map((s) => picks.get(s).length);
    if (counts.length === 2 && counts[0] !== counts[1])
      notice(a.targets[counts.indexOf(2)], '双方数量不同，随机交换 1 张，另一张保留');
    transition({
      ...a,
      phase: 'shuffle',
      counts: counts.length === 2 ? counts.map(() => Math.min(...counts)) : counts,
    });
    sync();
  }
  function resolveMove(a, msg) {
    const s = a.actor,
      id = a.card;
    const ids = msg.ids;
    const limit = id === 4 ? Math.min(3, wall().length) : 1;
    if (
      !Array.isArray(ids) ||
      ids.length < 1 ||
      ids.length > limit ||
      new Set(ids).size !== ids.length ||
      !ids.every((k) => hand(s).includes(k))
    )
      return;
    if (id === 4 || id === 5) return payDiscard(a, s, ids);
    let ok = false;
    if (id === 0)
      ok = move({
        kind: 'exchange',
        swaps: [
          [s, a.target, ids[0]],
          [a.target, s, blind],
        ],
      });
    else if (id === 15) {
      ok = move({ seat: s, ids, kind: 'gold' });
      if (ok) state.wild = true;
    } else {
      const groups = stacks(wall());
      const dir = msg.direction === -1 ? -1 : 1;
      const i = groups.findIndex((g) => g[0].id === msg.head);
      if (i < 0) return notice(s, '请指定牌墙上的牌头');
      if (id === 14) {
        if (!groups[i].some((t) => t.id === msg.slot)) return;
        ok = move({ seat: s, ids, kind: 'replace', take: [msg.slot] });
      } else if (id === 6) {
        ok = move({ seat: s, ids, kind: 'cycle', head: msg.head, direction: dir });
      }
    }
    if (!ok) return notice(s, '所选位置无效，请重新选择');
    finish();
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
  function handle(s, m) {
    if (!enabled || m.epoch !== state.epoch) return;
    if (!state.dealt) {
      if (m.type === 'SKILL_READY') {
        if (!state.ready.includes(s)) state.ready.push(s);
        refresh();
      }
      return;
    }
    const a = state.active;
    if (!a) {
      if (m.type === 'SKILL_PLAY') start(s, m.card);
      return;
    }
    if (a.phase === 'swap') {
      if (
        m.type === 'SKILL_CONFIRM' &&
        a.targets.includes(s) &&
        !picks.has(s) &&
        Array.isArray(m.ids) &&
        [1, 2].includes(m.ids.length) &&
        new Set(m.ids).size === m.ids.length &&
        m.ids.every((k) => hand(s).includes(k))
      ) {
        picks.set(s, [...m.ids]);
        if (picks.size === a.targets.length) settleSwap();
        else sync();
      }
      return;
    }
    if (a.phase === 'discard' || (a.phase === 'draw' ? a.drawer : a.actor) !== s) return;
    if (
      m.type === 'SKILL_FOCUS' &&
      (a.phase === 'draw' || a.phase === 'head' || (a.phase === 'select' && [6, 14].includes(a.card)))
    ) {
      const ids = focusIds(a, m);
      if (ids.length && ids.join() !== a.focus?.join()) {
        a.focus = ids;
        sync();
      }
      return;
    }
    if (m.type === 'SKILL_CANCEL' && ['choose', 'pick', 'select', 'head', 'rules', 'query'].includes(a.phase))
      return finish(null, true);
    if (a.phase === 'rules' && m.type === 'SKILL_RULES' && validRules(m.choices)) {
      a.choices = m.choices;
      return;
    }
    if (a.phase === 'report' && m.type === 'SKILL_CLOSE') return finish();
    if (m.type !== 'SKILL_CONFIRM') return;
    switch (a.phase) {
      case 'choose':
        return select(m.target);
      case 'pick':
        return pickOpponent(a, m);
      case 'draw':
        return refill(a, m);
      case 'give':
      case 'select':
        return resolveMove(a, m);
      case 'draft': {
        if (!Number.isInteger(m.index) || draft[m.index] == null) return;
        gained = [draft[m.index]];
        stock.push(...draft.filter((_, i) => i !== m.index));
        draft = [];
        shuffle(stock);
        return deliver(a);
      }
      case 'head': {
        const list = wallHead(stacks(wall()), m.head, m.direction);
        if (!list.length) return;
        preview = list;
        transition({ ...a, phase: 'reorder', focus: list.map((t) => t.id) });
        return sync();
      }
      case 'reorder':
        if (!reorderWall(preview, m.order)) return;
        updateTiles(preview);
        return finish();
      case 'query':
        if (
          !Number.isInteger(m.index) ||
          m.index < 0 ||
          (!honors && (a.card === 8 ? (m.index >= 27 && m.index < 34) || m.index === 37 : m.index === 3)) ||
          m.index >= (a.card === 8 ? (state.wild ? 38 : 34) : 4)
        )
          return;
        answer = query(a, m.index);
        transition({ ...a, phase: 'report' });
        return sync();
      case 'rules':
        return spin(m.choices);
      case 'report':
        return finish();
    }
  }
  return {
    handle,
    reset,
    dispose,
    refresh,
    snapshot,
    discard() {
      if (state.safe) {
        state.safe = false;
        sync();
      }
    },
    get state() {
      return state;
    },
    exposed: (id, s) => privateMarks.get(id)?.has(identity(s)) || false,
    onPickup: (id) => privateMarks.delete(id),
  };
}
