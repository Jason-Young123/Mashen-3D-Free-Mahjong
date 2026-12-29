import { stacks, wallHead } from './wall.js';
import { rules, cards, faceName, suitNames } from './catalog.js';

function el(parent, tag, cls, text) {
  const n = document.createElement(tag);
  n.className = cls;
  if (text != null) n.textContent = text;
  parent.append(n);
  return n;
}
function button(parent, text, run, cls = '') {
  const b = el(parent, 'button', cls, text);
  b.type = 'button';
  b.onclick = run;
  return b;
}
function tileArt(parent, id) {
  const icon = el(parent, 'i', 'mahjongGlyph');
  icon.style.backgroundPosition = ((id % 9) / 8) * 100 + '% ' + (Math.floor(id / 9) / 3) * 100 + '%';
  icon.title = faceName(id);
}
function panel(cls) {
  const p = el(document.body, 'section', 'tactic ' + cls);
  p.hidden = true;
  return p;
}
function makeHeader(node, name, hint) {
  const h = el(node, 'header', 'tacticHeading');
  el(h, 'strong', '', name);
  el(node, 'div', 'tacticHint', hint);
}

export function createTactics({ seat, tiles, project, event, inform, label }) {
  const panelNode = panel('orangePanel'),
    report = panel('privateAnswer');
  const banner = el(document.body, 'div', 'globalRule');
  banner.hidden = true;
  const marks = el(document.body, 'div', 'wallPins');
  let active, epoch, ruleId, pins = [], selectHead;
  function prepare(cls = 'orangePanel') {
    panelNode.className = 'tactic ' + cls;
    panelNode.hidden = false;
  }
  function launchQuery() {
    prepare();
    const exact = active.card === 8;
    makeHeader(
      panelNode,
      cards[active.card].name,
      exact ? '点选牌名，查询其他三家的立起手牌' : '点选花色，查看其他三家的持牌数量范围',
    );
    const grid = el(panelNode, 'div', exact ? 'faceChoice' : 'suitChoice');
    const select = (index) => event('SKILL_CONFIRM', { index });
    if (exact) {
      for (let i = 0; i < 34; i++) {
        const b = button(grid, '', () => select(i));
        b.setAttribute('aria-label', faceName(i));
        tileArt(b, i);
      }
    } else {
      suitNames.forEach((name, i) => {
        const b = button(grid, '', () => select(i));
        tileArt(b, [4, 13, 22, 31][i]);
        el(b, 'strong', '', name);
      });
    }
  }
  function answer(m) {
    report.replaceChildren();
    report.hidden = false;
    const item = m.card === 8 ? faceName(m.index) : suitNames[m.index];
    makeHeader(report, cards[m.card].name, '仅你可见 · 查看后请确认');
    el(report, 'h2', '', item);
    for (const row of m.rows) {
      const line = el(report, 'div', 'answerRow');
      el(line, 'span', '', label(row.seat));
      el(line, 'b', /^(有|[147])/.test(row.answer) ? 'answerYes' : '', row.answer);
    }
    button(report, '确认完成', () => event('SKILL_CLOSE'), 'primarySkill');
  }
  function displayPins(list) {
    marks.replaceChildren();
    pins = list.map((t, i) => ({ id: t.id, el: el(marks, 'span', '', i + 1) }));
  }
  function watch() {
    const groups = stacks(tiles().values());
    const count = Math.min(4, groups.reduce((n, stack) => n + stack.length, 0));
    let head = null, direction = 1;
    prepare('watchPanel');
    makeHeader(panelNode, cards[active.card].name, '点击牌墙顶面指定牌头，按编号查看，先上后下');
    const tools = el(panelNode, 'div', 'watchTools');
    const dir = button(tools, '', () => {
      direction *= -1;
      refresh();
    });
    el(tools, 'span', 'watchCount', count + ' 张');
    const confirm = button(tools, '查看', () => event('SKILL_CONFIRM', { head, direction }), 'primarySkill');
    function refresh() {
      dir.textContent = direction === 1 ? '逆时针 ↺' : '顺时针 ↻';
      const list = wallHead(groups, head, direction);
      displayPins(list);
      confirm.disabled = !list.length;
    }
    selectHead = (id) => {
      if (!groups.some((g) => g[0].id === id)) return inform('请选择牌墙上方未被覆盖的牌');
      head = id;
      refresh();
    };
    refresh();
  }
  function pick(id) {
    if (!selectHead) return false;
    selectHead(id);
    return true;
  }
  function sortPreview(preview) {
    prepare();
    makeHeader(panelNode, '夜观天象1', '仅你可见 · 拖动牌面调整顺序，最左侧为牌头。');
    const row = el(panelNode, 'div', 'tileOrder');
    let order = preview.map((_, i) => i);
    let drag = null;
    function move(from, to) {
      const next = order.slice();
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    }
    function render() {
      row.replaceChildren();
      order.forEach((index, i) => {
        const cell = el(row, 'div', 'orderItem');
        el(cell, 'strong', '', i === 0 ? '牌头' : '第 ' + (i + 1) + ' 张');
        const item = el(cell, 'div', 'dragTile');
        tileArt(item, preview[index]);
        el(item, 'div', '', faceName(preview[index]));
        item.tabIndex = 0;
        item.setAttribute('aria-label', faceName(preview[index]) + '，拖动或用左右键调整位置');
        item.onkeydown = (e) => {
          if (drag || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
          e.preventDefault();
          const to = Math.min(order.length - 1, Math.max(0, i + (e.key === 'ArrowLeft' ? -1 : 1)));
          order = move(i, to);
          render();
          row.children[to].lastChild.focus();
        };
        item.onpointerdown = (e) => {
          if (e.button !== 0 || drag || order.length < 2) return;
          e.preventDefault();
          e.stopPropagation();
          row.setPointerCapture(e.pointerId);
          const cells = [...row.children].map((c) => c.lastChild);
          const centers = cells.map((n) => {
            const r = n.getBoundingClientRect();
            return r.x + r.width / 2;
          });
          drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: i, to: i, item, cells, centers };
          item.classList.add('dragging');
        };
      });
    }
    row.onpointermove = (e) => {
      const d = drag;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x,
        x = d.centers[d.from] + dx;
      d.to = d.centers.reduce((k, c, i) => (Math.abs(c - x) < Math.abs(d.centers[k] - x) ? i : k), 0);
      const next = move(d.from, d.to);
      d.cells.forEach((item, i) => {
        const shift = d.centers[next.indexOf(order[i])] - d.centers[i];
        item.style.transform =
          item === d.item
            ? 'translate(' + dx + 'px,' + (e.clientY - d.y) + 'px) scale(1.08) rotate(-3deg)'
            : 'translateX(' + shift + 'px)';
        item.parentNode.classList.toggle('dropTarget', i === d.to);
      });
    };
    row.onpointerup =
      row.onlostpointercapture =
      row.onpointercancel =
        (e) => {
          if (!drag || e.pointerId !== drag.id) return;
          if (e.type === 'pointerup') order = move(drag.from, drag.to);
          drag = null;
          render();
        };
    render();
    button(
      panelNode,
      '确认放回',
      () => {
        if (!drag) event('SKILL_CONFIRM', { order });
      },
      'primarySkill',
    );
  }
  function chooseRules() {
    prepare('strategyBox');
    makeHeader(panelNode, '运筹帷幄', '勾选 3 种全局效果后启动转盘。');
    const list = el(panelNode, 'div', 'rulePick');
    const checks = rules.map((name, i) => {
      const entry = el(list, 'label', '');
      const check = el(entry, 'input', '');
      check.type = 'checkbox';
      check.checked = active.choices.includes(i);
      el(entry, 'span', '', name);
      check.onchange = () => refresh(true);
      return check;
    });
    const current = () => checks.flatMap((c, i) => (c.checked ? [i] : []));
    const go = button(panelNode, '', () => event('SKILL_CONFIRM', { choices: current() }), 'primarySkill');
    function refresh(save) {
      const choices = current();
      for (const c of checks) c.disabled = choices.length === 3 && !c.checked;
      go.disabled = choices.length !== 3;
      go.textContent = '启动转盘　' + choices.length + ' / 3';
      if (save) event('SKILL_RULES', { choices });
    }
    refresh(false);
  }
  function wheel(a, now) {
    prepare('wheelStage');
    const stopped = a.phase === 'result';
    const shell = el(panelNode, 'div', 'wheelShell');
    const disc = el(shell, 'div', 'wheelDisc');
    const legend = el(panelNode, 'div', 'wheelLegend');
    el(legend, 'small', 'eyebrow', '运筹帷幄　／　' + label(a.actor));
    el(legend, 'h2', '', stopped ? '本局效果已生效' : '全局效果抽选中');
    a.choices.forEach((id, k) => {
      const symbol = ['壹', '贰', '叁'][k];
      const cell = el(disc, 'span', 'sectorGlyph', symbol);
      cell.style.transform = 'rotate(' + k * 120 + 'deg) translateY(-141%)';
      const line = el(legend, 'div', 'wheelOption option' + k + (stopped && k === a.winner ? ' won' : ''));
      el(line, 'b', '', symbol);
      el(line, 'span', '', rules[id]);
    });
    el(shell, 'i', 'wheelPin');
    el(shell, 'b', 'wheelHub', '运');
    const end = 'rotate(' + a.turnDegrees + 'deg)';
    disc.style.transform = end;
    if (!stopped) {
      const animation = disc.animate([{ transform: 'rotate(0deg)' }, { transform: end }], {
        duration: 5000,
        // Rotation slows continuously under friction, reaching zero speed at rest.
        easing: 'cubic-bezier(.333333,.883333,.666667,1)',
        fill: 'both',
      });
      animation.currentTime = Math.max(0, now - a.started);
    }
  }
  function update(next, reset) {
    if (ruleId !== next.effect || reset) {
      ruleId = next.effect;
      banner.hidden = ruleId == null;
      if (!banner.hidden) banner.textContent = rules[ruleId];
    }
    if (!reset && epoch === next.epoch && active?.phase === next.active?.phase) return;
    const prior = active;
    selectHead = null;
    displayPins([]);
    active = next.active;
    epoch = next.epoch;
    panelNode.replaceChildren();
    panelNode.hidden = true;
    report.hidden = true;
    report.replaceChildren();
    if (!active) {
      if (!reset && prior?.phase === 'spin' && next.effect === prior.choices[prior.winner]) {
        // The server already released the table. Leave the settled dial briefly,
        // without allowing this timeout to dismiss a later skill.
        wheel({ ...prior, phase: 'result' }, next.now);
        panelNode.classList.add('settled');
        setTimeout(() => {
          if (epoch === next.epoch) panelNode.hidden = true;
        }, 1700);
      }
      return;
    }
    if (active.phase === 'spin') return wheel(active, next.now);
    if (active.actor !== seat) return;
    if (active.phase === 'query') launchQuery();
    if (active.phase === 'report' && next.answer) answer(next.answer);
    if (active.phase === 'rules') chooseRules();
    if (active.phase === 'head') watch();
    if (active.phase === 'reorder') sortPreview(next.preview);
  }
  function frame() {
    if (!banner.hidden) {
      const [x, y] = project.center();
      banner.style.left = x + 'px';
      banner.style.top = y + 'px';
    }
    const used = [];
    for (const pin of pins) {
      const r = project.tile(pin.id);
      if (!r) continue;
      let x = r.x + r.w / 2,
        y = r.y + r.h / 2;
      while (used.some((p) => Math.hypot(p.x - x, p.y - y) < 21)) y += 21;
      used.push({ x, y });
      pin.el.style.transform = 'translate(' + Math.round(x - 10) + 'px,' + Math.round(y - 10) + 'px)';
    }
  }
  return { update, frame, pick };
}
