const TILE_TYPES = 34;
const HONORS = ['東', '南', '西', '北', '中', '發', '白'];

function tileToIndex(tile) {
  if (!tile) return -1;
  const value = Number(tile.value);
  if (tile.type === 'tiao' && Number.isInteger(value) && value >= 1 && value <= 9) return value - 1;
  if (tile.type === 'tong' && Number.isInteger(value) && value >= 1 && value <= 9) return 9 + value - 1;
  if (tile.type === 'wan' && Number.isInteger(value) && value >= 1 && value <= 9) return 18 + value - 1;
  if (tile.type === 'feng') {
    const index = HONORS.indexOf(String(tile.value));
    if (index >= 0) return 27 + index;
  }
  return -1;
}

function indexToTile(index, remaining) {
  if (index < 9) return { type: 'tiao', value: index + 1, atlasIndex: 18 + index, remaining };
  if (index < 18) return { type: 'tong', value: index - 8, atlasIndex: 9 + index - 9, remaining };
  if (index < 27) return { type: 'wan', value: index - 17, atlasIndex: index - 18, remaining };
  return { type: 'feng', value: HONORS[index - 27], atlasIndex: index, remaining };
}

// A suit is independent of the other three. Its length fixes whether it
// must provide the pair. Enumerate only the missing faces in this suit.
const solved = new Map();
function solve(group) {
  const { c, w } = group,
    n = c.length;
  const key = w + ':' + c.join(',');
  if (solved.has(key)) return solved.get(key);
  const total = c.reduce((a, b) => a + b, w);
  const needPair = total % 3 === 2;
  let standard = false,
    pairs = false;
  function meld() {
    const i = c.findIndex((v) => v);
    if (i < 0) return true;
    if (c[i] >= 3) {
      c[i] -= 3;
      const ok = meld();
      c[i] += 3;
      if (ok) return true;
    }
    if (n !== 9 || i > 6 || !c[i + 1] || !c[i + 2]) return false;
    c[i]--;
    c[i + 1]--;
    c[i + 2]--;
    const ok = meld();
    c[i]++;
    c[i + 1]++;
    c[i + 2]++;
    return ok;
  }
  function assign(left, start) {
    if (left) {
      for (let i = start; i < n; i++) {
        c[i]++;
        assign(left - 1, i);
        c[i]--;
        if ((standard || total % 3 === 1) && (pairs || total % 2)) break;
      }
      return;
    }
    if (!pairs) pairs = c.every((v) => !(v % 2));
    if (standard || total % 3 === 1) return;
    if (!needPair) {
      standard = meld();
      return;
    }
    for (let i = 0; i < n && !standard; i++)
      if (c[i] >= 2) {
        c[i] -= 2;
        standard = meld();
        c[i] += 2;
      }
  }
  assign(w, 0);
  if (solved.size >= 8192) solved.clear();
  const result = { standard, pairs, needPair };
  solved.set(key, result);
  return result;
}
const types = ['tiao', 'tong', 'wan', 'feng'];
function groups(tiles) {
  const suits = types.map((_, s) => ({ c: Array(s === 3 ? 7 : 9).fill(0), w: 0 }));
  let wilds = 0;
  for (const t of tiles) {
    if (t?.wild) {
      const g = suits[types.indexOf(t.type)];
      if (!g || ++wilds > 3) return null;
      g.w++;
      continue;
    }
    const i = tileToIndex(t);
    if (i < 0 || ++suits[Math.floor(i / 9)].c[i % 9] > 4) return null;
  }
  return suits;
}
function wins(suits, total) {
  const r = suits.map(solve);
  return (
    (total === 14 && r.every((x) => x.pairs)) ||
    (r.every((x) => x.standard) && r.filter((x) => x.needPair).length === 1)
  );
}
export function isWinningHand(hand) {
  if (!Array.isArray(hand) || ![2, 5, 8, 11, 14].includes(hand.length)) return false;
  const g = groups(hand);
  return !!g && wins(g, hand.length);
}
export function getMahjongWaits(hand, remainingCounts = null, hasWild = false) {
  const waits = [];
  const empty = (status) => ({ status, waits, totalRemaining: 0 });
  if (!Array.isArray(hand) || ![1, 4, 7, 10, 13].includes(hand.length)) return empty('HAND_COUNT_ERROR');
  const g = groups(hand);
  if (!g) return empty('INVALID_HAND');
  let totalRemaining = 0;
  for (let s = 0; s < 4; s++) {
    const counts = g[s].c;
    let found = false;
    for (let n = 0; n < counts.length; n++) {
      const i = s * 9 + n;
      counts[n]++;
      const ok = wins(g, hand.length + 1);
      counts[n]--;
      if (!ok) continue;
      found = true;
      const left = Math.max(0, remainingCounts == null ? 4 - counts[n] : Number(remainingCounts[i]) || 0);
      waits.push(indexToTile(i, left));
      totalRemaining += left;
    }
    if (found && (hasWild || hand.some((t) => t.wild)))
      waits.push({
        type: types[s],
        wild: true,
        value: '*',
        remaining: '?',
        atlasIndex: 34 + [2, 1, 0, 3][s],
      });
  }
  return { status: waits.length ? 'TENPAI' : 'NOT_TENPAI', waits, totalRemaining };
}
