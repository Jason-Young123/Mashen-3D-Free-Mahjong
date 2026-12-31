import { gradeNames, order, cards, colors, colorNames, rules } from './catalog.js';
import { art, paintTile } from './faces.js';

export function guide(element, inspect, count) {
  const book = element('dialog', 'skillBook', document.body);
  const header = element('header', '', book);
  element('h2', '', header, '技能图鉴');
  const close = element('button', '', header, '关闭 ×');
  close.onclick = () => book.close();
  const nav = element('nav', '', book);
  const content = element('div', 'bookPages', book);
  const tabs = ['玩法与词条', ...colorNames];
  function page(k) {
    [...nav.children].forEach((t, i) => t.classList.toggle('chosen', k === i));
    content.replaceChildren();
    content.scrollTop = 0;
    if (!k) {
      for (const [title, text] of [
        [
          '开局 · 20 种技能，63 张牌',
          `全员点击分发，本房间每人起手 ${count()} 张。紫卡从余牌中补给。每人每局至多领到一次 allin！`,
        ],
        [
          '出牌与查阅',
          '悬停展开，点击牌面查看详情，点打出发动。灰色按钮表示条件不足。已用牌叠在各家手牌右侧，点击可翻阅。技能结算期间暂停桌面操作与牌史查阅。结算后可重新翻阅。',
        ],
        [
          '牌框品质',
          '品质从低到高依次为普通、精良、史诗。标题颜色表示技能类型，品质不改变抽取概率和技能效果。',
        ],
        [
          '手牌与明牌',
          '只有立起的牌计作手牌，透明牌也算。按明牌推倒后，手牌数归零。暗置的手牌和背面朝上的墙牌对别人保密。',
        ],
        [
          '明置优先级',
          '绿光 allin ＞ 白光永久明置 ＞ 无光暂时明置 ＞ 暗置。永久明置跟随实体牌至本局结束。给我明牌持续 30 秒，夜观天象仅本人可见，首次离墙即失效。',
        ],
        [
          'allin！',
          '立起并公开手牌，锁定听口，手牌区正中央上方升起朝向自己的红色 ALL IN 标志。摸牌后直接打出，胡牌时可放入手牌。自摸番数翻倍，由玩家按桌规记分。',
        ],
        [
          '技能丢弃',
          '技能弃牌先落入牌河并标记「弃」，再补摸。弃牌不能点炮。拾起、移位或放回牌墙都保留标记，只有插入任意玩家的手牌后才移除。自由桌的友方、回合与最终番数由玩家判断。',
        ],
        [
          '选牌与牌墙',
          '直接点选自己的立起手牌。对手选牌面板中，透明牌按所选牌结算，暗牌只在暗牌中随机。选择牌头后先上后下，方向可以切换。容我三思沿摸牌反方向取第一张未被覆盖的牌，放回的牌叠在牌头或向前延伸一墩。容我三思+ 可指定下层。',
        ],
        [
          '斗转星移',
          '有手牌的方位都会亮起。在线且未进入 allin 的玩家各自点选 1～2 张立起的手牌，锁定后统一交换。不会换回自己的牌。仅两人且数量不一致时，随机各换一张。',
        ],
        [
          '百搭牌',
          '只替代同花色的牌，字牌涵盖四风和中发白。首次点化后，听口会列出可胡的百搭牌，余量始终为 ?，普通牌余量保持原计数。',
        ],
      ]) {
        element('h3', '', content, title);
        element('p', '', content, text);
      }
      const row = element('div', 'sampleWild', content);
      for (let i = 34; i < 38; i++) paintTile(element('i', 'mahjongGlyph', row), i);
      return;
    }
    const grid = element('div', 'bookList', content);
    for (const id of order) {
      const card = cards[id];
      if (card.color !== colors[k - 1]) continue;
      const entry = element('article', 'bookEntry', grid);
      entry.dataset.quality = card.quality;
      entry.setAttribute('aria-label', card.name);
      const picture = element('button', 'bookCard', entry);
      picture.setAttribute('aria-label', '放大查看' + card.name);
      art(card, picture);
      picture.onclick = () => inspect(card, picture);
      const info = element('dl', 'bookInfo', entry);
      function field(label, text, style = '') {
        if (!text) return;
        element('dt', '', info, label);
        return element('dd', style, info, text);
      }
      const rank = field('品质', gradeNames[card.quality], 'grade');
      element('span', 'copies', rank, '× ' + card.copies);
      field('技能描述', card.description, 'description');
      field('发动限制', card.condition);
      field('补充', card.note);
    }
    if (k === 5) {
      const effects = element('details', 'bookEffects', content);
      element('summary', '', effects, '转盘可选效果（' + rules.length + ' 种）');
      for (const rule of rules) element('p', '', effects, '◆　' + rule);
    }
  }
  tabs.forEach((name, i) => (element('button', '', nav, name).onclick = () => page(i)));
  document.querySelector('#skillGuide').onclick = () => {
    page(0);
    book.showModal();
  };
  book.onclick = (e) => {
    if (e.target === book) book.close();
  };
  return book;
}
