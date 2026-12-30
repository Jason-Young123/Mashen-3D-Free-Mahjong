import { faceName, gradeNames } from './catalog.js';

export const palette = {
  blue: '#1567eb',
  orange: '#ee620d',
  green: '#00965b',
  purple: '#a03ee9',
  rainbow: '#d55093',
};
// Source rectangles [x, y, width, height] in skill-atlas.png, keyed by card ID.
// Preserve the original fractional crops. The shared back occupies the bottom right.
const sources = [
  [4.8, 4.56, 486.4, 437.76], // 0 顺手牵羊
  [500.8, 4.56, 486.4, 437.76], // 1 过河拆桥
  [996.8, 4.56, 486.4, 437.76], // 2 指点迷津
  [997.45, 450.59, 397.1, 357.39], // 3 给我明牌
  [9.05, 897.43, 343.9, 351.14], // 4 变废为宝
  [371.05, 897.43, 343.9, 351.14], // 5 浪里淘沙
  [1492.8, 4.56, 486.4, 437.76], // 6 容我三思
  [4.8, 450.56, 486.4, 437.76], // 7 allin！
  [1493.45, 450.59, 397.1, 357.39], // 8 明察秋毫+
  [371.05, 1621.43, 343.9, 351.14], // 9 明察秋毫
  [1095.05, 1621.43, 343.9, 351.14], // 10 夜观天象+
  [733.05, 1621.43, 343.9, 351.14], // 11 夜观天象
  [500.8, 450.56, 486.4, 437.76], // 12 运筹帷幄
  [9.05, 1259.43, 343.9, 351.14], // 13 斗转星移
  [733.05, 897.43, 343.9, 351.14], // 14 容我三思+
  [1095.05, 897.43, 343.9, 351.14], // 15 点石成金
  [371.05, 1259.43, 343.9, 351.14], // 16 知己知彼
  [733.05, 1259.43, 343.9, 351.14], // 17 知己知彼+
  [1095.05, 1259.43, 343.9, 351.14], // 18 精挑细选
  [9.05, 1621.43, 343.9, 351.14], // 19 无中生有
];
const covers = new Map(), wilds = new Map();
let atlas;
export async function loadFaces() {
  atlas = new Image();
  atlas.src = '/assets/skills/skill-atlas.png';
  await atlas.decode();
}
function create(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d');
}
// The same metallic trim is used on the felt, in the rack and around full cards.
// Its weight is reduced on the large version to leave the caption unobstructed.
function frame(ctx, quality) {
  if (quality === 'plain') return;
  const { width: w, height: h } = ctx.canvas;
  const gold = quality === 'gold';
  const dark = gold ? '#643009' : '#303e54',
    mid = gold ? '#b7660c' : '#697c97';
  const light = gold ? '#ffcc3c' : '#cbd9eb',
    white = gold ? '#fff7c7' : '#ffffff';
  const bevel = ctx.createLinearGradient(0, 0, w * 0.86, h * 0.8);
  [light, white, light, mid, light, white, light, mid, light, white, light].forEach((c, i) =>
    bevel.addColorStop(i / 10, c),
  );
  const small = h < 600,
    rim = small ? 21 : 14;
  const stroke = (gap, size, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.beginPath();
    ctx.roundRect(gap, gap, w - gap * 2, h - gap * 2, 38 - gap);
    ctx.stroke();
  };
  ctx.save();
  stroke(rim / 2, rim, dark);
  stroke(rim / 2, rim - 4, bevel);
  stroke(3, 2, white);
  stroke(rim - 4, 2, mid);
  stroke(rim + 2, 2, white);
  // Inset corner facets distinguish gold even on a tightly packed hand.
  if (gold) {
    for (const sx of [1, -1])
      for (const sy of [1, -1]) {
        ctx.save();
        ctx.translate(sx === 1 ? 0 : w, sy === 1 ? 0 : h);
        ctx.scale(sx, sy);
        const n = small ? 23 : 18;
        ctx.translate(n, n);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = dark;
        ctx.fillRect(-10, -10, 20, 20);
        ctx.fillStyle = white;
        ctx.fillRect(-8, -8, 16, 16);
        ctx.fillStyle = mid;
        ctx.fillRect(-5, -5, 10, 10);
        ctx.fillStyle = light;
        ctx.fillRect(-4, -4, 7, 8);
        ctx.restore();
      }
  }
  ctx.restore();
}
function illustration(card) {
  if (covers.has(card.id)) return covers.get(card.id);
  const ctx = create(480, 552);
  const tone = palette[card.color];
  ctx.fillStyle = tone;
  ctx.fillRect(0, 0, 480, 552);
  ctx.filter = 'saturate(1.15)';
  ctx.drawImage(atlas, ...sources[card.id], 0, 119, 480, 433);
  ctx.filter = 'none';
  const header = ctx.createLinearGradient(0, 0, card.color === 'rainbow' ? 480 : 0, 127);
  if (card.color === 'rainbow')
    ['#b02684', '#6f31c9', '#164eb6', '#048787', '#c97721'].forEach((c, i) => header.addColorStop(i / 4, c));
  else {
    header.addColorStop(0, '#15111f');
    header.addColorStop(0.65, tone);
    header.addColorStop(1, tone);
  }
  ctx.fillStyle = header;
  ctx.fillRect(0, 0, 480, 123);
  ctx.fillStyle = '#ffffff80';
  ctx.fillRect(0, 121, 480, 2);
  ctx.shadowColor = '#1f100d';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 4;
  ctx.font =
    card.id === 7
      ? 'italic 900 104px Georgia'
      : '900 ' +
        (card.name.length > 4 ? '84' : '94') +
        'px "STKaiti","Noto Serif CJK SC","Microsoft YaHei",serif';
  ctx.fillStyle = '#fff5d3';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(card.name, 240, 72, 422);
  ctx.shadowColor = 'transparent';

  covers.set(card.id, ctx.canvas);
  return ctx.canvas;
}
const miniatures = new Map();
export function cover(card) {
  if (!miniatures.has(card.id)) {
    const ctx = create(480, 552);
    ctx.drawImage(illustration(card), 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    ctx.roundRect(0, 0, 480, 552, 38);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    frame(ctx, card.quality);
    miniatures.set(card.id, ctx.canvas);
  }
  return miniatures.get(card.id);
}
function describe(card, node) {
  node.dataset.quality = card.quality;
  node.style.setProperty('--tone', palette[card.color]);
}
export function art(card, parent, compact = true) {
  const c = create(480, 552);
  c.drawImage(compact ? cover(card) : illustration(card), 0, 0);
  c.canvas.className = 'skillArt';
  c.canvas.setAttribute('aria-label', card.name + ' · ' + gradeNames[card.quality]);
  describe(card, parent);
  parent.append(c.canvas);
  return c.canvas;
}
export function full(card, node) {
  describe(card, node);
  const sheet = document.createElement('div');
  sheet.className = 'skillFace';
  node.append(sheet);
  art(card, sheet, false);
  const rules = document.createElement('div');
  rules.className = 'rules';
  const description = document.createElement('span');
  description.textContent = card.description;
  rules.append(description);
  sheet.append(rules);
  if (card.quality !== 'plain') {
    const trim = create(480, 821);
    frame(trim, card.quality);
    trim.canvas.className = 'qualityTrim';
    trim.canvas.setAttribute('aria-hidden', 'true');
    sheet.append(trim.canvas);
  }
}
export function wildFace(index) {
  if (wilds.has(index)) return wilds.get(index);
  const ctx = create(256, 384);
  const tone = ['#c32a25', '#174986', '#00835f', '#582087'][index - 34];
  ctx.fillStyle = '#fff6da';
  ctx.fillRect(0, 0, 256, 384);

  ctx.fillStyle = tone;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = '900 147px "Noto Serif CJK SC",serif';
  ctx.fillText('萬筒条字'[index - 34], 128, 166, 173);
  ctx.fillStyle = '#bb7912';
  ctx.font = 'bold 48px serif';
  ctx.fillText('✦', 128, 58);
  ctx.fillStyle = tone;
  ctx.beginPath();
  ctx.roundRect(34, 261, 188, 78, 22);
  ctx.fill();
  ctx.fillStyle = '#fff8cc';
  ctx.font = 'bold 65px "Microsoft YaHei",sans-serif';
  ctx.fillText('百搭', 128, 306);
  wilds.set(index, ctx.canvas);
  return ctx.canvas;
}
export function paintTile(icon, id) {
  icon.title = faceName(id);
  if (id >= 34) {
    icon.style.backgroundImage = 'url(' + wildFace(id).toDataURL() + ')';
    icon.style.backgroundSize = '100% 100%';
    icon.setAttribute('aria-label', faceName(id));
  } else icon.style.backgroundPosition = ((id % 9) / 8) * 100 + '% ' + (Math.floor(id / 9) / 3) * 100 + '%';
}
