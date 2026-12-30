import test from 'node:test';
import assert from 'node:assert/strict';
import { getMahjongWaits as waits, isWinningHand as wins } from '../public/src/mahjong-wait.js';
import { faceId, honors } from '../public/assets/skills/catalog.js';
const make = (type, values) =>
  Array.from(values, (value) =>
    value === '*' ? { type, wild: true, value } : { type, value: type === 'feng' ? value : Number(value) },
  );
const w = (v) => make('wan', v),
  z = (v) => make('feng', v),
  p = (v) => make('tong', v);
test('ordinary and wild wait counts stay separate for every seat', () => {
  const stock = Array(34).fill(0);
  stock[21] = 2;
  stock[31] = 1;
  const check = (hand, id, n) => {
    const base = waits(hand, stock),
      after = waits(hand, stock, true);
    assert.equal(base.waits.length, 1);
    assert.equal(after.waits.length, 2);
    assert.equal(after.waits[0].remaining, n);
    assert.equal(after.waits[1].remaining, '?');
    assert.equal(after.totalRemaining, n);
    assert.equal(faceId(after.waits[1]), id);
  };
  check(w('4'), 34, 2);
  check(z('中'), 37, 1);
  const wild = waits(w('*'), stock, true);
  assert.equal(wild.waits.length, 10);
  assert(wild.waits.every((t) => t.type === 'wan'));
});
test('wild substitution supports seven pairs, two wilds, edges, honors and exposed melds', () => {
  assert(wins(w('13*88')));
  assert(wins(w('89*66')));
  assert(wins(z('東東*中中')));
  assert(!wins(z('東南*中中')));
  assert(!wins([...w('13'), ...p('*22')]));
  assert(!wins(w('124578**88')));
  assert(wins(w('12*78*33')));
  assert(wins([...w('11223344'), ...z('中中發發東*')]));
  assert(!wins([...w('11223344'), ...z('中中發發東'), ...p('*')]));
  assert.equal(waits(w('12')).status, 'HAND_COUNT_ERROR');
  assert.equal(waits(w('1111')).waits[0].remaining, 0);
});
test('randomized cross-check using explicit same-suit substitutions', () => {
  let seed = 135;
  function random(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  }
  function expand(hand) {
    const i = hand.findIndex((t) => t.wild);
    if (i === -1) return wins(hand);
    const { type } = hand[i];
    return make(type, type === 'feng' ? honors : '123456789').some((tile) => {
      const copy = hand.slice();
      copy[i] = tile;
      return expand(copy);
    });
  }
  for (let k = 0; k < 360; k++) {
    const h = [];
    const n = [2, 5, 8, 11, 14][k % 5];
    while (h.length < n) {
      const t = make(['wan', 'tong'][random(100) > 78 ? 1 : 0], String(1 + random(9)))[0];
      if (h.filter((x) => faceId(x) === faceId(t)).length < 2) h.push(t);
    }
    for (let i = 0; i < 1 + (k % 2); i++) h[i] = { type: h[i].type, value: '*', wild: true };
    assert.equal(wins(h), expand(h), JSON.stringify(h));
  }
});
