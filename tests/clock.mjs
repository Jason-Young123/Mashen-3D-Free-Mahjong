import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSkills } from '../public/assets/skills/round.js';
import { cards, eligibility, order } from '../public/assets/skills/catalog.js';
import { matchExchange } from '../public/assets/skills/moves.js';

function room(t, testEast = true, shuffle = (a) => a) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const members = [0, 1, 2, 3];
  const ids = [['a', 'b', 'c'], ['d', 'e'], ['f'], []];
  const ts = Object.fromEntries(
    ids.flat().map((id, i) => [
      id,
      {
        id,
        type: 'wan',
        value: i + 1,
        revision: 0,
        standing: true,
        handSeat: ids.findIndex((list) => list.includes(id)),
      },
    ]),
  );
  const messages = [];
  const wall = [];
  const moves = [];
  const game = createSkills({
    testEast,
    wall: () => wall,
    online: () => members,
    hand: (s) => ids[s],
    tile: (k) => ts[k],
    shuffle,
    restore() {},
    publish(seat, msg) {
      messages[seat] = msg;
    },
    move(action) {
      moves.push(action);
      return true;
    },
    updateTiles() {},
    notice() {},
  });
  const send = (s, type, fields = {}) =>
    game.handle(s, { type: 'SKILL_' + type, epoch: game.state.epoch, ...fields });
  const start = () => {
    game.reset();
    for (const s of members) send(s, 'READY');
  };
  start();
  return { game, send, start, members, ts, ids, messages, moves, wall, tick: (n) => t.mock.timers.tick(n) };
}
test('63 cards, 20 different East cards, even late arrivals never exceed stock', (t) => {
  const { game, send, members } = room(t);
  assert.equal(
    cards.reduce((sum, c) => sum + c.copies, 0),
    63,
  );
  assert.equal(cards.length, 20);
  members.shift();
  game.reset();
  for (const s of members) send(s, 'READY');
  members.unshift(0);
  game.refresh();
  assert.deepEqual(game.snapshot(0).mine, order);
  const all = members.flatMap((s) => game.snapshot(s).mine);
  for (const c of cards) assert(all.filter((k) => k === c.id).length <= c.copies);
});
test('normal deal and purple draws enforce allin per player, including after use', (t) => {
  const { game, send, members, start } = room(t, false, (v) => {
    if (v.length !== 63) return v;
    const front = [7, 7, 18, 19, 4, 5, 6];
    for (const id of front) v.splice(v.indexOf(id), 1);
    return front.concat(v);
  });
  assert.deepEqual(game.snapshot(0).counts, [6, 6, 6, 6]);
  for (const seat of [0, 1]) assert.equal(game.snapshot(seat).mine.filter((i) => i === 7).length, 1);
  send(0, 'PLAY', { card: 7 });
  t.mock.timers.tick(3000);
  send(0, 'PLAY', { card: 18 });
  assert(!game.snapshot(0).draft.includes(7));
  send(0, 'CONFIRM', { index: 0 });
  t.mock.timers.tick(1250);
  send(0, 'PLAY', { card: 19 });
  assert(!game.snapshot(0).gained.includes(7));
  t.mock.timers.tick(3900);
  t.mock.timers.tick(1250);
  assert(!game.snapshot(0).mine.includes(7));
  members.splice(1);
  start();
  send(0, 'PLAY', { card: 18 });
  assert(!game.snapshot(0).draft.includes(7));
});
test('temporary → permanent overlap, stale packets, timers from previous rounds', (t) => {
  const { game, send, ts, tick, start } = room(t);
  send(0, 'PLAY', { card: 3 });
  const old = game.state.epoch;
  tick(10000);
  assert(ts.d.openUntil);
  send(0, 'PLAY', { card: 2 });
  send(0, 'CONFIRM', { target: 1, epoch: old });
  assert(game.state.active);
  send(0, 'CONFIRM', { target: 1 });
  assert.equal(game.state.active.phase, 'revealing');
  assert(!ts.d.publicFace);
  tick(1100);
  assert(ts.d.publicFace);
  tick(30000);
  assert(!ts.d.openUntil && ts.d.publicFace);
  send(0, 'PLAY', { card: 12 });
  send(0, 'CONFIRM', { choices: [1, 2, 3] });
  tick(4999);
  assert(game.state.active);
  tick(1);
  assert.equal(game.state.effect, 1);
  assert(!game.state.active);
  start();
  send(0, 'PLAY', { card: 3 });
  start();
  tick(42000);
  assert.equal(game.state.effect, null);
  assert(!game.state.active);
});
test('stale confirmations, double casts, critical disconnects and held locks', (t) => {
  const { game, send, members } = room(t);
  send(0, 'PLAY', { card: 13 });
  send(0, 'PLAY', { card: 8 });
  assert.equal(game.state.active.card, 13);
  send(0, 'CONFIRM', { ids: ['a', 'a'] });
  assert.deepEqual(game.snapshot(1).submitted, []);
  send(0, 'CONFIRM', { ids: ['a'] });
  assert.deepEqual(game.snapshot(1).submitted, [0]);
  assert.deepEqual(game.snapshot(1).locked, []);
  members.splice(1, 1);
  game.refresh(1);
  assert.deepEqual(game.state.active.targets, [0, 2]);
  members.splice(1, 1);
  game.refresh(2);
  assert(!game.state.active);
  assert(game.snapshot(0).mine.includes(13));
  send(0, 'PLAY', { card: 8 });
  send(0, 'CONFIRM', { index: 2 });
  assert.deepEqual(
    game.snapshot(0).answer.rows.map((x) => x.answer),
    ['/', '/', '/', '0'],
  );
  assert(!game.snapshot(2).answer);
});
test('exhaustive unequal exchanges for two to four participants', () => {
  for (let n = 2; n <= 4; n++)
    for (let m = 0; m < 2 ** n; m++) {
      const picks = new Map(
        Array.from({ length: n }, (_, s) => [s, [s + 'a', s + 'b'].slice(0, 1 + ((m >> s) & 1))]),
      );
      const out = matchExchange(picks, (a) => a.reverse());
      assert(out.every(([s, d]) => s !== d));
      assert.equal(new Set(out.map((t) => t[2])).size, out.length);
      for (const [s, ids] of picks) {
        const count = out.filter((t) => t[0] === s).length;
        assert.equal(count, out.filter((t) => t[1] === s).length);
        assert.equal(count, n === 2 ? Math.min(...[...picks.values()].map((x) => x.length)) : ids.length);
      }
    }
});
test('allin excluded from target group, one tile queries and empty wall gates', () => {
  const x = {
    seat: 0,
    members: [0, 1, 2, 3],
    sizes: [1, 1, 2, 2],
    allin: [false, false, true, false],
    normal: true,
    exposable: [true, true, true, true],
    wallCount: 0,
  };
  assert.deepEqual(eligibility(0, x).targets, [3]);
  assert.deepEqual(eligibility(13, x).targets, [0, 1, 3]);
  assert(eligibility(13, { ...x, sizes: [0, 0, 2, 1] }).reason);
  for (const i of [4, 6, 10, 11, 14]) assert(eligibility(i, x).reason);
  for (const i of [5, 7, 8, 9, 12, 15, 16, 17, 18, 19]) assert(!eligibility(i, x).reason);
  assert(eligibility(7, { ...x, hasWild: true }).reason);
});

test('quality belongs to the skill, and never changes deck weight or colour order', () => {
  const counts = { plain: 0, silver: 0, gold: 0 };
  for (const card of cards) {
    assert(Object.hasOwn(counts, card.quality));
    counts[card.quality]++;
  }
  assert.deepEqual(counts, { plain: 5, silver: 9, gold: 6 });
  assert.deepEqual(
    cards.filter((c) => c.quality === 'gold').map((c) => c.id),
    [7, 12, 13, 15, 17, 19],
  );
  const colors = ['blue', 'green', 'orange', 'purple', 'rainbow'];
  assert.deepEqual(
    colors.map((color) => cards.filter((c) => c.color === color).reduce((n, c) => n + c.copies, 0)),
    [12, 19, 21, 8, 3],
  );
  assert.deepEqual([...new Set(order.map((i) => cards[i].color))], colors);
});

test('知己知彼+ combines all opponents’ risk with the distinct sorted faces and hides the report from others', (t) => {
  const { ids, ts, game, send } = room(t);
  // West waits on one single tile. Two copies in East's hand share the same risk.
  Object.assign(ts.a, { type: 'wan', value: 3 });
  Object.assign(ts.b, { type: 'tiao', value: 5 });
  Object.assign(ts.c, { type: 'wan', value: 3 });
  Object.assign(ts.f, { type: 'wan', value: 3 });
  send(0, 'PLAY', { card: 17 });
  const answer = game.snapshot(0).answer;
  assert.deepEqual(answer.faces, [22, 2]);
  assert.deepEqual(answer.risk, [false, true]);
  assert.equal('rows' in answer, false);
  assert.deepEqual(ids[0], ['a', 'b', 'c']);
  assert.equal(game.snapshot(1).answer, undefined);
});

test('知己知彼+ merges multiple opponents and ignores offline, empty and self-draw-only seats', (t) => {
  const { game, ids, ts, start, send, members } = room(t);
  ids[1] = ['d'];
  ids[3] = ['e'];
  ts.d.value = 1;
  ts.e.value = 2;
  ts.f.value = 3;
  const probe = () => {
    send(0, 'PLAY', { card: 17 });
    return game.snapshot(0).answer.risk;
  };
  assert.deepEqual(probe(), [true, true, true]);
  members.pop();
  ids[1] = [];
  start();
  assert.deepEqual(probe(), [false, false, true]);
  start();
  game.state.effect = 9;
  assert.deepEqual(probe(), [false, false, false]);
});

test('empty wall discard and timed reveal send the correct face once, only to the actor', (t) => {
  const { send, ts, game, messages, moves, tick } = room(t);
  ts.d.value = 1;
  send(0, 'PLAY', { card: 1 });
  send(0, 'CANCEL');
  assert(messages.every((m) => !m.result && !m.flash && m.outcome.cancelled));
  send(0, 'PLAY', { card: 1 });
  send(0, 'CONFIRM', { target: 1 });
  send(0, 'CONFIRM', { tileId: 'd' });
  assert.equal(game.state.active.phase, 'discard');
  tick(600);
  assert.deepEqual(moves, [{ seat: 1, kind: 'discard', ids: ['d'] }]);
  assert.equal(messages[0].result.face, 0);
  assert(messages.slice(1).every((m) => !m.result && m.outcome.actor === 0 && !m.outcome.cancelled));
  assert(!game.snapshot(0).result);
  ts.d.publicFace = true;
  ts.e.wild = true;
  send(0, 'PLAY', { card: 2 });
  send(0, 'CONFIRM', { target: 1 });
  tick(1100);
  assert(ts.e.publicFace);
  assert.equal(messages[0].result.face, 34);
  assert(messages.slice(1).every((m) => !m.result && m.flash.target === 1));
});
for (const card of [0, 1]) {
  for (const mode of ['permanent', 'temporary', 'expired', 'hidden']) {
    test('opponent pick ' + card + ' / ' + mode, (t) => {
      const { game, ids, ts, tick, send, messages } = room(t, true, (a) => a);
      ids[1].push('g', 'h');
      ts.g = { ...ts.d, id: 'g', value: 7, publicFace: true };
      ts.h = { ...ts.d, id: 'h', value: 8, openUntil: 1100 };
      ts.d.publicFace = true;
      send(0, 'PLAY', { card });
      send(0, 'CONFIRM', { target: 1 });
      send(0, 'CONFIRM', { tileId: 'a' });
      assert.equal(game.state.active.phase, 'pick');
      if (mode === 'expired') {
        tick(101);
        send(0, 'CONFIRM', { tileId: 'h', visible: true });
        assert.equal(game.state.active.phase, 'pick');
      }
      const chosen = mode === 'permanent' ? 'g' : mode === 'hidden' ? 'e' : 'h';
      if (mode === 'hidden') {
        ts.h.openUntil = 0;
        ids[1].reverse();
      }
      send(0, 'CONFIRM', { tileId: chosen });
      assert.equal(messages[0].drawn, { permanent: 6, temporary: 7, expired: 4, hidden: 7 }[mode]);
      assert(messages.slice(1).every((m) => m.drawn == null && !m.result));
      assert.equal(game.state.active.phase, card === 0 ? 'give' : 'discard');
    });
  }
}

for (const card of [1, 4, 5]) {
  for (const duringFlight of [true, false]) {
    test(
      'disconnect after discard resolves once ' +
        card +
        ' / ' +
        (duringFlight ? 'in flight' : 'awaiting refill'),
      (t) => {
        const { game, send, tick, members, wall, messages, moves } = room(t);
        wall.push(...[0, 1, 2].map((i) => ({ id: 'w' + i, layer: 0, wallSlot: i, area: 'wall' })));
        send(0, 'PLAY', { card });
        const seat = card === 1 ? 1 : 0;
        if (card === 1) {
          send(0, 'CONFIRM', { target: 1 });
          send(0, 'CONFIRM', { tileId: 'e' });
        } else send(0, 'CONFIRM', { ids: card === 4 ? ['a', 'b'] : ['a'] });
        assert.equal(game.state.active.phase, 'discard');
        send(seat, 'CANCEL');
        tick(599);
        assert.equal(moves.length, 1);
        if (!duringFlight) {
          tick(1);
          assert.equal(game.state.active.phase, 'draw');
          send(seat, 'CANCEL');
          send(seat, 'FOCUS', { head: 'w1', direction: 1 });
        }
        members.splice(members.indexOf(seat), 1);
        game.refresh(seat);
        tick(1200);
        assert.equal(game.state.active, null);
        assert.deepEqual(game.state.played[0], [card]);
        assert.equal(moves.length, 2);
        assert.equal(moves[1].seat, seat);
        assert.equal(moves[1].take.length, moves[0].ids.length);
        assert.equal(moves[1].take[0], card === 5 ? 'a' : duringFlight ? 'w0' : 'w1');
        assert(members.every((s) => messages[s].outcome?.cancelled === false));
      },
    );
  }
}
test('cancel before commitment refunds exactly once, old packets cannot discard', (t) => {
  const { send, game, moves, messages } = room(t);
  send(0, 'PLAY', { card: 1 });
  send(0, 'CONFIRM', { target: 1 });
  const epoch = game.state.epoch;
  send(0, 'CANCEL');
  send(0, 'CONFIRM', { epoch, tileId: 'd' });
  assert(messages.every((m) => m.outcome.cancelled));
  assert.equal(game.snapshot(0).mine.filter((x) => x === 1).length, 1);
  assert.equal(moves.length, 0);
});

test('one-tile players exchange, empty and locked seats never block', (t) => {
  const { game, send, tick, moves } = room(t);
  game.state.allin[1] = true;
  send(0, 'PLAY', { card: 13 });
  assert.deepEqual(game.state.active.litSeats, [0, 1, 2]);
  assert.deepEqual(game.state.active.targets, [0, 2]);
  send(2, 'CONFIRM', { ids: ['f'] });
  send(0, 'CONFIRM', { ids: ['a'] });
  assert.equal(game.state.active.phase, 'shuffle');
  tick(1900);
  assert.equal(game.state.active, null);
  assert.deepEqual(moves[0].swaps, [
    [2, 0, 'f'],
    [0, 2, 'a'],
  ]);
});

for (const card of [18, 19]) {
  test('pending purple cards are private, reserved and enter the rack only on landing ' + card, (t) => {
    const { game, tick, send, start } = room(t);
    send(0, 'PLAY', { card });
    const before = [...game.snapshot(0).mine];
    const draft = game.snapshot(0).draft;
    if (card === 18) send(0, 'CONFIRM', { index: 2 });
    else {
      tick(3899);
      assert.deepEqual(game.snapshot(0).mine, before);
      assert.equal(game.state.active.phase, 'gain');
      tick(1);
    }
    assert.equal(game.state.active.phase, 'delivery');
    const gifts = game.snapshot(0).gained;
    if (card === 18) assert.deepEqual(gifts, [draft[2]]);
    else assert.equal(gifts.length, 2);
    assert(!game.snapshot(1).gained);
    send(0, 'CONFIRM', { index: 1 });
    tick(1249);
    assert.equal(game.snapshot(1).counts[0], before.length);
    assert.deepEqual(game.snapshot(0).mine, before);
    tick(1);
    assert(!game.state.active);
    assert.deepEqual([...game.snapshot(0).mine].sort(), before.concat(gifts).sort());
    assert.equal(game.snapshot(2).counts[0], before.length + gifts.length);
    start();
    send(0, 'PLAY', { card });
    if (card === 18) send(0, 'CONFIRM', { index: 1 });
    else tick(3900);
    start();
    tick(1300);
    assert.deepEqual(game.snapshot(0).mine, order);
  });
}

test('disabled cards explain the current blocker without changing eligibility', () => {
  const ctx = {
    seat: 0,
    members: [0, 1],
    sizes: [2, 2],
    allin: [false, false],
    hasWild: false,
    normal: true,
    exposable: [true, true],
    wallCount: 1,
  };
  const why = (id, patch) => eligibility(id, { ...ctx, ...patch }).reason;
  for (const id of order) assert.equal(why(id), '');
  assert.equal(why(0, { sizes: [2, 1] }), '无合法目标');
  assert.equal(why(2, { exposable: [true, false] }), '目标手牌均已永久明置');
  assert.equal(why(1, { allin: [false, true] }), '对手均已 ALL IN');
  assert.equal(why(9, { members: [0] }), '暂无在线对手');
  assert.equal(why(13, { sizes: [2, 0] }), '可换牌玩家不足 2 人');
  assert.equal(why(7, { hasWild: true }), '手中含有百搭牌');
  assert.equal(why(4, { sizes: [0, 2] }), '没有立起的手牌');
  assert.equal(why(15, { normal: false }), '手中仅有百搭牌');
  for (const id of [0, 4, 5, 6, 7, 14, 15])
    assert.equal(why(id, { allin: [true, false] }), '已处于 ALL IN 状态');
  for (const id of [4, 6, 10, 11, 14]) assert.equal(why(id, { wallCount: 0 }), '牌堆剩余牌数不足');
  assert.equal(why(1, { wallCount: 0 }), '');
});
