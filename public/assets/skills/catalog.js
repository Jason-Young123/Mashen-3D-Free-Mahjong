// Grid coordinates refer to the illustration sheets. The lower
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
  if (i >= 34) return ['万百搭', '筒百搭', '条百搭', '字百搭'][i - 34];
  return i < 27
    ? '一二三四五六七八九'[i % 9] + '万筒条'[Math.floor(i / 9)]
    : ['东风', '南风', '西风', '北风', '红中', '发财', '白板'][i - 27];
}
export function faceId(t) {
  if (t.wild) return 34 + suits.indexOf(t.type);
  return t.type === 'feng'
    ? 27 + honors.indexOf(String(t.value))
    : suits.indexOf(t.type) * 9 + Number(t.value) - 1;
}
// Keep the network / atlas identifiers unchanged. Sort a copy of the hand;
// only the private risk report groups identical faces. Selection keeps tile IDs.
const displayOrder = [
  18, 19, 20, 21, 22, 23, 24, 25, 26, 36, 9, 10, 11, 12, 13, 14, 15, 16, 17, 35, 0, 1, 2, 3, 4, 5, 6, 7, 8,
  34, 27, 28, 29, 30, 31, 32, 33, 37,
];
const ranks = new Map(displayOrder.map((face, i) => [face, i]));
export function skillHand(card, hand) {
  const sorted = [...hand].sort((a, b) => ranks.get(faceId(a)) - ranks.get(faceId(b)));
  if (card !== 17) return sorted;
  return sorted.filter((t, i) => i === 0 || faceId(t) !== faceId(sorted[i - 1]));
}
export const colors = ['blue', 'green', 'orange', 'purple', 'rainbow'];
export const colorNames = ['干扰', '强化', '情报', '补给', '全局'];
const enemy = '目标须在线、立起至少 2 张手牌，且未进入 allin。';
const green = '自己有立起手牌且未进入 allin。';
const wallGreen = green + '牌墙至少剩 1 张。';
const other = '至少有一名在线对手。';
const wall = '牌墙至少剩 1 张。';
// Quality is visual only. The deck uses copies, never the grade.
export const gradeNames = { plain: '普通', silver: '稀有', gold: '史诗' };
const goldCards = new Set([7, 12, 13, 15, 17, 19]);
const silverCards = new Set([0, 1, 3, 4, 5, 8, 10, 14, 18]);
export const cards = [
  [
    '顺手牵羊',
    3,
    'a',
    0,
    '随机抽取对手 1 张手牌，再从自己原有的手牌中选 1 张交给对方。',
    enemy + '自己未进入 allin。',
  ],
  [
    '过河拆桥',
    3,
    'b',
    1,
    '随机弃置对手 1 张手牌，由对方从牌堆顶补摸 1 张。',
    enemy,
    '牌墙为空时只弃置，不补摸。',
  ],
  [
    '指点迷津',
    2,
    'b',
    0,
    '随机将对手 1 张手牌永久明置，白光持续至本局结束。',
    enemy + '至少有 1 张尚未永久明置的手牌。',
    '已永久明置的牌不重复选取。',
  ],
  ['给我明牌', 2, 'c', 0, '随机明置对手一半手牌，向上取整，持续 30 秒。', enemy],
  ['变废为宝', 4, 'd', 0, '丢弃至多 3 张手牌，从牌堆顶摸取等量的牌。', wallGreen],
  ['浪里淘沙', 4, 'd', 1, '丢弃 1 张手牌，从己方或友方牌河中取回 1 张。', green],
  [
    '容我三思',
    4,
    'b',
    2,
    '将 1 张手牌放回牌堆顶，从牌堆底抽取 1 张。',
    wallGreen,
    '选定牌头和摸牌方向。牌头满墩时向前延伸一墩，牌尾取下层，剩余牌自动落下。',
  ],
  [
    'allin！',
    2,
    'b',
    3,
    '所有手牌保持立起并以绿光明置。此后不可改听，自摸胡牌番数翻倍，持续到本局结束。',
    green + '手中不能有百搭牌。',
    '公开后手牌仍保持立起，绿光优先于其他明置效果。',
  ],
  [
    '明察秋毫+',
    3,
    'c',
    2,
    '指定牌名，查看其余各家手牌与牌墙中是否有这张牌。',
    '',
    '离线或手牌不足 2 张显示 /，空牌墙显示 0。',
  ],
  [
    '明察秋毫',
    4,
    'd',
    9,
    '指定花色，查看其余各家立起手牌中该花色的准确张数。',
    other,
    '没有立起手牌显示 /。',
  ],
  [
    '夜观天象+',
    3,
    'd',
    11,
    '选择牌头与方向，查看牌堆顶 4 张牌并按任意顺序放回。不足 4 张时查看全部。',
    wall,
  ],
  [
    '夜观天象',
    4,
    'd',
    10,
    '随机明置牌墙表层 5 张牌，不足时全部明置。仅自己可见，各张牌首次离墙时失效。',
    wall,
  ],
  [
    '运筹帷幄',
    3,
    'a',
    3,
    '挑选三种全局效果，启动转盘随机确定一种，新增或更改本局规则。',
    '',
    '新效果覆盖旧效果，本局结束时清除。',
  ],
  [
    '斗转星移',
    2,
    'd',
    4,
    '每位符合条件的玩家各选 1～2 张手牌，系统洗牌后随机交换。每人收发数量相等。',
    '至少两名在线玩家各有 2 张以上立起手牌且未进入 allin。',
    '仅两人参与且数量不同时，各换 1 张，多选的一张随机保留。',
  ],
  ['容我三思+', 3, 'd', 2, '指定 1 张手牌，与牌墙任意位置的 1 张牌交换。', wallGreen],
  ['点石成金', 2, 'd', 3, '选择 1 张普通手牌，变为可替代同花色任意牌的百搭牌。', green],
  ['知己知彼', 4, 'd', 5, '查看其余各家当前是否听牌。', other, '没有立起手牌显示 /。'],
  [
    '知己知彼+',
    3,
    'd',
    6,
    '查看打出每种手牌时是否会向各家点炮。',
    other + '自己至少有 1 张立起手牌。',
    '同名牌合并显示，其他玩家没有立起手牌时显示 /。',
  ],
  [
    '精挑细选',
    4,
    'd',
    7,
    '从随机展示的 3 张未上场技能牌中选择 1 张加入技能槽。',
    '',
    '未选牌回到牌池。每人每局至多获得一次 allin！',
  ],
  [
    '无中生有',
    4,
    'd',
    8,
    '从未上场的技能牌中随机获得 2 张，加入技能槽。',
    '',
    '每人每局至多获得一次 allin！',
  ],
].map(([name, copies, sheet, index, description, condition, note = ''], id) => ({
  id,
  name,
  copies,
  sheet,
  index,
  description,
  condition,
  note,
  quality: goldCards.has(id) ? 'gold' : silverCards.has(id) ? 'silver' : 'plain',
  playable: true,
  color:
    id < 4 || id === 13
      ? 'blue'
      : id < 8 || id === 14 || id === 15
        ? 'green'
        : id === 12
          ? 'rainbow'
          : id >= 18
            ? 'purple'
            : 'orange',
}));
export const order = [0, 1, 2, 3, 13, 7, 6, 14, 4, 5, 15, 9, 8, 11, 10, 16, 17, 18, 19, 12];
export const sortCards = (a, b) => order.indexOf(a) - order.indexOf(b);
export const canMove = (state) => !!state?.dealt && !state.active;
export const canAccess = (state, seat, hand) =>
  canMove(state) && (hand == null || hand < 0 || hand === seat);
export const cancelLocked = (state) => !!state?.active;
export const riverTile = (t) =>
  t?.area === 'table' &&
  !t.standing &&
  t.faceUp &&
  Math.max(Math.abs(t.position.x), Math.abs(t.position.z)) < 7;
export function eligibility(id, { seat, members, sizes, allin, hasWild, normal, exposable, wallCount }) {
  const eligible = members.filter((s) => !allin[s] && sizes[s] > 1);
  const targets = id === 13 ? eligible : eligible.filter((s) => s !== seat && (id !== 2 || exposable[s]));
  let reason = '';
  if (id < 4 && !targets.length) reason = '没有可选对手';
  else if (id === 13 && eligible.length < 2) reason = '至少需要两位可换牌的玩家';
  else if ([9, 16, 17].includes(id) && members.length < 2) reason = '需要在线对手';
  else if ([0, 4, 5, 6, 7, 14, 15].includes(id) && allin[seat]) reason = 'allin 状态下不可使用';
  else if ([4, 5, 6, 7, 14, 15, 17].includes(id) && !sizes[seat]) reason = '请先立起手牌';
  else if ([4, 6, 10, 11, 14].includes(id) && !wallCount) reason = '牌墙为空';
  else if (id === 7 && hasWild) reason = '手中有百搭牌';
  else if (id === 15 && !normal) reason = '没有普通手牌';
  return { targets, reason };
}
