// Grid coordinates refer to the three original illustration sheets. The lower
// rules panel is typeset in HTML so changes never require repainting the art.
export const rules = [
  '碰碰胡或单调 · 番数减半',
  '碰碰胡或单调 · 番数翻倍',
  '混一色或清一色 · 番数减半',
  '混一色或清一色 · 番数翻倍',
  '七对 · 番数减半',
  '七对 · 番数翻倍',
  '风刻和杠 · 不计番',
  '风刻和杠 · 额外 +1 番',
  '禁止平胡',
  '仅允许自摸胡牌',
  '点炮番数翻倍',
];
export const suits = ['wan', 'tong', 'tiao', 'feng'];
export const suitNames = ['万子', '筒子', '条子', '字牌'];
export const honors = ['東', '南', '西', '北', '中', '發', '白'];
export function faceName(i) {
  return i < 27
    ? '一二三四五六七八九'[i % 9] + '万筒条'[Math.floor(i / 9)]
    : ['东风', '南风', '西风', '北风', '红中', '发财', '白板'][i - 27];
}
export function faceId(t) {
  return t.type === 'feng'
    ? 27 + honors.indexOf(String(t.value))
    : suits.indexOf(t.type) * 9 + Number(t.value) - 1;
}
export function needsOpponent(id) {
  return id < 4 || id === 8 || id === 9;
}
const choose = '指定一名手牌至少 4 张的对手，';
export const cards = [
  ['顺手牵羊', 4, 'a', 0, choose + '随机抽取其 1 张手牌，再从自己的手牌中选 1 张交给对方。'],
  ['过河拆桥', 3, 'b', 1, choose + '随机弃置其 1 张手牌，由对方从牌堆顶补摸 1 张。'],
  ['指点迷津', 2, 'b', 0, choose + '随机点选其 1 张手牌。该牌全场明置，直到本局结束。'],
  ['给我明牌', 2, 'c', 0, choose + '随机明置其一半手牌（向上取整），持续 30 秒。'],
  ['锦上添花', 4, 'a', 1, '本回合摸2打2，不可胡牌'],
  ['偷天换日', 4, 'c', 1, '从自己或友方牌河中拾取 1 张牌，再打出 1 张牌。'],
  ['容我三思', 4, 'b', 2, '将任意 1 张手牌放回牌堆顶，再从牌堆底抽取 1 张。'],
  [
    'allin！',
    2,
    'b',
    3,
    '听牌后推倒自己的全部手牌，牌面朝上。此后只能自动摸打，不可改听，自摸胡牌番数翻倍。',
  ],
  ['明察秋毫1', 4, 'c', 2, '指定牌名，查看其他玩家的立起手牌中有无该牌。'],
  ['明察秋毫2', 4, 'c', 3, '指定花色，查看其余各家立起手牌中有无该花色及数量范围。'],
  ['夜观天象1', 4, 'a', 2, '指定牌头和方向，查看 4 张牌，不足 4 张时查看全部，按任意顺序放回。'],
  ['夜观天象2', 4, 'c', 4, '随机明置牌墙表层 5 张牌，不足 5 张时全部明置。仅自己可见，首次被摸离牌墙时失效。'],
  ['运筹帷幄', 3, 'a', 3, '从一系列全局效果中挑选三种，转动转盘随机确定一种，新增或更改本局规则。'],
].map(([name, copies, sheet, index, description], id) => ({
  id,
  name,
  copies,
  sheet,
  index,
  description,
  playable: true,
  color: ['blue', 'green', 'orange', 'rainbow'][Math.floor(id / 4)],
}));

export function cancelLocked(state) {
  return state?.active?.card === 0 || state?.active?.card === 1;
}
export function suitRange(n) {
  return n === 0 ? '无（0 张）' : n <= 3 ? '1–3 张' : n <= 6 ? '4–6 张' : '7 张及以上';
}
export function canMove(state, seat) {
  if (!state?.dealt) return false;
  const a = state.active;
  return (
    !a ||
    (['act', 'manual'].includes(a.phase) && seat === a.actor) ||
    (a.phase === 'draw' && seat === a.target)
  );
}
export function canAccess(state, seat, hand) {
  return (
    canMove(state, seat) &&
    (hand == null ||
      hand < 0 ||
      hand === seat ||
      (state.active?.phase === 'act' && state.active.target === hand))
  );
}

// These are mechanical prerequisites only. Players judge turns, partners and scoring.
export function greenUnavailable(id, handCount, wallCount, river) {
  if (id === 4 && wallCount < 4) return '牌墙不足 4 张';
  if (id === 5 && !river) return '牌河中没有可拾取的明牌';
  if (id === 6 && !wallCount) return '牌墙为空';
  if ((id === 6 || id === 7) && !handCount) return '请先将麻将牌放入手牌区';
  return '';
}
export function riverTile(t) {
  return t.area === 'table' && !t.standing && t.faceUp;
}
