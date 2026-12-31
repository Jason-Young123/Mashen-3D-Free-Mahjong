import { paintTile, full } from './faces.js';
import { faceId, riverTile, skillHand } from './catalog.js';
import { stacks, wallHead, planCycle } from './wall.js';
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
  paintTile(icon, id);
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
  let active,
    epoch,
    ruleId,
    pins = [],
    selectHead;
  function prepare(cls = 'orangePanel') {
    delete panelNode.dataset.color;
    panelNode.className = 'tactic ' + cls;
    panelNode.hidden = false;
  }
  function launchQuery(wild, honors) {
    prepare();
    const exact = active.card === 8;
    makeHeader(
      panelNode,
      cards[active.card].name,
      exact ? '点选牌名，查询各家手牌及牌墙' : '点选花色，查看其他玩家的准确张数',
    );
    const grid = el(panelNode, 'div', exact ? 'faceChoice' : 'suitChoice');
    const select = (index) => event('SKILL_CONFIRM', { index });
    if (exact) {
      for (let i = 0; i < (wild ? 38 : 34); i++) {
        if (!honors && ((i >= 27 && i < 34) || i === 37)) continue;
        const b = button(grid, '', () => select(i));
        b.setAttribute('aria-label', faceName(i));
        tileArt(b, i);
      }
    } else {
      suitNames.slice(0, honors ? 4 : 3).forEach((name, i) => {
        const b = button(grid, '', () => select(i));
        tileArt(b, [4, 13, 22, 31][i]);
        el(b, 'strong', '', name);
      });
    }
  }
  function answer(m) {
    report.replaceChildren();
    report.hidden = false;
    report.classList.toggle('matrix', m.card === 17);
    makeHeader(report, cards[m.card].name, '仅你可见 · 本次查询快照');
    if (m.card === 17) {
      const table = el(report, 'table', 'danger');
      const row = el(table, 'tr', '');
      el(row, 'th', '', '手牌');
      el(row, 'th', '', '综合判断');
      m.faces.forEach((face, i) => {
        const tr = el(table, 'tr', '');
        const name = el(tr, 'td', '');
        tileArt(name, face);
        el(name, 'span', '', faceName(face));
        el(tr, 'td', m.risk[i] ? 'dangerYes' : '', m.risk[i] ? '点炮' : '安全');
      });
    } else {
      if (m.index != null) el(report, 'h2', '', m.card === 8 ? faceName(m.index) : suitNames[m.index]);
      for (const r of m.rows) {
        const line = el(report, 'div', 'answerRow');
        el(line, 'span', '', r.seat < 0 ? '牌墙' : label(r.seat));
        el(line, 'b', /^(有|听|[1-9])/.test(r.answer) ? 'answerYes' : '', r.answer);
      }
    }
    button(report, '确认完成', () => event('SKILL_CLOSE'), 'primarySkill');
  }

  function chooseTiles(next) {
    const a = active,
      k = a.card,
      swap = k === 13,
      river = k === 5,
      give = k === 0,
      draw = k === 1;
    const locked = next.submitted?.includes(seat);
    const all = [...tiles().values()],
      groups = stacks(all);
    const needsWall = [1, 4, 6, 14].includes(k);
    const limit = swap ? 2 : k === 4 ? Math.min(3, groups.flat().length) : 1;
    let held = all.filter((t) => t.handSeat === seat && t.standing);
    const along = (t) => [-t.position.z, t.position.x, t.position.z, -t.position.x][seat];
    if ([5, 6, 14, 15].includes(k)) held = skillHand(k, held);
    else held.sort((a, b) => along(a) - along(b));
    const selected = new Set(next.locked || []);
    let head,
      source,
      slot,
      dir = 1;
    prepare('movePanel');
    panelNode.dataset.color = cards[k].color;
    const hint = draw
      ? '点击牌墙顶面指定补摸牌'
      : give
        ? '选择交给对方的手牌'
        : swap
          ? '选择 1～2 张，所有人确认后随机互换'
          : river
            ? '选择 1 张手牌和 1 张己方或友方河牌'
            : k === 15
              ? '选择 1 张普通手牌点化'
              : k === 14
                ? '选手牌，再点牌墙指定一墩和层位'
                : k === 6
                  ? '选手牌和牌头，末尾一张为牌底'
                  : '选择 1～' + limit + ' 张手牌，再点牌墙指定牌头';
    makeHeader(panelNode, cards[k].name, hint);
    if (give) {
      const r = el(panelNode, 'div', 'blindDraw', '随机抽中　');
      tileArt(r, next.drawn);
      el(r, 'b', '', faceName(next.drawn));
    }
    const row = el(panelNode, 'div', 'pickRow');
    const controls = new Map();
    function pickHand(id) {
      if (locked) return;
      if (selected.has(id)) selected.delete(id);
      else {
        if (limit === 1) selected.clear();
        if (selected.size >= limit) return inform('最多选择 ' + limit + ' 张');
        selected.add(id);
      }
      refresh();
    }
    if (!draw)
      for (const t of held) {
        const b = button(row, '', () => pickHand(t.id));
        b.dataset.tile = t.id;
        b.setAttribute('aria-label', faceName(faceId(t)));
        b.disabled = locked || (k === 15 && t.wild);
        tileArt(b, faceId(t));
        controls.set(t.id, b);
      }
    const tools = el(panelNode, 'div', 'moveTools');
    const status = el(panelNode, 'span', 'moveStatus');
    const footer = el(panelNode, 'div', 'moveFoot');
    if (a.phase === 'select') button(footer, '取消', () => event('SKILL_CANCEL'));
    const ok = button(
      footer,
      draw ? '确认补摸' : give ? '确认交换' : swap ? '确认换牌' : '确认发动',
      () => event('SKILL_CONFIRM', { ids: [...selected], head, direction: dir, slot, river: source }),
      'primarySkill',
    );
    if (needsWall || river) button(footer, '移开面板', () => panelNode.classList.toggle('raised'));
    function refresh() {
      for (const [id, b] of controls) b.classList.toggle('chosen', selected.has(id));
      const group = groups.find((g) => g[0].id === head);
      tools.replaceChildren();
      const cycle = k === 6 && group ? planCycle(tiles(), head, dir) : null;
      let pins = [];
      if (needsWall) {
        if (draw)
          button(tools, '下一墩', () => {
            const n = (groups.indexOf(group) + 1) % groups.length;
            head = groups[n][0].id;
            refresh();
          });
        if (k === 4 || k === 6)
          button(tools, dir === 1 ? '逆时针 ↺' : '顺时针 ↻', () => {
            dir *= -1;
            refresh();
          });
        if (k === 14 && group)
          for (const t of group)
            button(
              tools,
              t.layer ? '上层' : '下层',
              () => {
                slot = t.id;
                refresh();
              },
              slot === t.id ? 'chosen' : '',
            );
        if (group) {
          if (k === 14) pins = [tiles().get(slot)];
          else if (k === 6) {
            pins = [group[0]];
            if (cycle.tail && cycle.tail !== group[0]) pins.push(cycle.tail);
          } else pins = wallHead(groups, head, dir).slice(0, Math.max(1, selected.size));
        }
      }
      if (river && source) pins = [tiles().get(source)];
      displayPins(pins);
      ok.disabled =
        !!cycle?.error || locked || (!draw && !selected.size) || (needsWall && !group) || (river && !source);
      if (swap) {
        ok.textContent = locked ? '已确认' : '确认换牌';
        status.textContent =
          (locked ? '等待其他玩家 · ' : '') + next.submitted.length + ' / ' + a.targets.length + ' 已确认';
      } else if (river)
        status.textContent = source ? '取回 ' + faceName(faceId(tiles().get(source))) : '请点击桌面上的河牌';
      else if (needsWall)
        status.textContent = group
          ? k === 6
            ? cycle.error ||
              (cycle.tail === group[0]
                ? '仅剩 1 张 · 原位替换'
                : '① 牌头 · ② 牌底 · ' + (cycle.extend ? '向前延伸一墩' : '叠放至牌头'))
            : k === 14
              ? '已指定交换位置'
              : '已指定 ' + pins.length + ' 张'
          : '等待点选牌墙';
      else
        status.textContent = selected.size
          ? '已选 ' + faceName(faceId(tiles().get([...selected][0])))
          : '请选择手牌';
    }
    selectHead = (id) => {
      if (locked) return;
      if (controls.has(id)) {
        if (!controls.get(id).disabled) pickHand(id);
        return;
      }
      const t = tiles().get(id);
      if (river && riverTile(t)) {
        source = id;
        refresh();
        return;
      }
      if (needsWall) {
        const g = groups.find((g) => g.some((t) => t.id === id));
        if (g) {
          head = g[0].id;
          slot = id;
          refresh();
          return;
        }
      }
      inform(hint);
    };
    refresh();
  }

  function draft(next) {
    prepare('draftPanel');
    makeHeader(panelNode, '精挑细选', '仅你可见 · 选取一张，其余洗回牌池');
    const list = el(panelNode, 'div', 'draftList');
    let picked = null;
    next.draft.forEach((id, i) => {
      const b = button(list, '', () => {
        picked = i;
        [...list.children].forEach((v, j) => v.classList.toggle('chosen', i === j));
        go.disabled = false;
      });
      full(cards[id], b);
    });
    const go = button(
      panelNode,
      '确定加入',
      () => event('SKILL_CONFIRM', { index: picked }),
      'primarySkill',
    );
    go.disabled = true;
  }
  function gain(next) {
    prepare('gainPanel');
    makeHeader(panelNode, '无中生有', next.gained ? '已加入技能槽' : '获得两张技能牌');
    const list = el(panelNode, 'div', 'draftList');
    for (const id of next.gained || [null, null]) {
      const c = el(list, 'div', 'gift');
      if (id == null) el(c, 'i', 'skillBack');
      else full(cards[id], c);
    }
  }
  function shuffleFX(a, now) {
    prepare('shuffleStage');
    el(panelNode, 'b', '', '斗转星移　·　洗牌交换');
    const origins = [];
    a.targets.forEach((s, i) => {
      const r = document.querySelector('.score-card[data-seat="' + s + '"]').getBoundingClientRect();
      for (let j = 0; j < a.counts[i]; j++)
        origins.push([r.x + r.width / 2 - innerWidth / 2 + j * 24, r.y + r.height / 2 - innerHeight / 2]);
    });
    origins.forEach(([x, y], i) => {
      const t = el(panelNode, 'i', 'mixPiece');
      const angle = (i * 2 * Math.PI) / origins.length;
      const pos = (a, b, r) => 'translate(' + a + 'px,' + b + 'px) rotate(' + r + 'deg)';
      const [u, v] = origins[(i + Math.floor(origins.length / 2)) % origins.length];
      const anim = t.animate(
        [
          { transform: pos(x, y, 0), opacity: 0 },
          { transform: pos(x * 0.65, y * 0.65, 20), opacity: 1, offset: 0.12 },
          ...[0, 1, 2, 3, 4, 5, 6].map((j) => ({
            transform: pos(Math.cos(angle + j) * 82, Math.sin(angle + j) * 55, j * 60 + i * 30),
            offset: 0.25 + j * 0.08,
            opacity: 1,
          })),
          { transform: pos(u, v, 720), opacity: 0 },
        ],
        { duration: 1860, fill: 'both', easing: 'ease-in-out' },
      );
      anim.currentTime = Math.max(0, now - a.started);
    });
  }
  function displayPins(list) {
    marks.replaceChildren();
    pins = list.map((t, i) => ({ id: t.id, el: el(marks, 'span', '', i + 1) }));
  }
  function watch() {
    const groups = stacks(tiles().values());
    const count = Math.min(
      4,
      groups.reduce((n, stack) => n + stack.length, 0),
    );
    let head = null,
      direction = 1;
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
    makeHeader(panelNode, '夜观天象+', '仅你可见 · 拖动牌面调整顺序，最左侧为牌头。');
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
    if (!reset && epoch === next.epoch && active?.phase === next.active?.phase) {
      if (active?.phase === 'swap' && active.targets.includes(seat)) {
        if (next.submitted.includes(seat) && !panelNode.dataset.locked) {
          panelNode.replaceChildren();
          chooseTiles(next);
          panelNode.dataset.locked = '1';
        }
        const status = panelNode.querySelector('.moveStatus');
        if (status)
          status.textContent = next.submitted.length + ' / ' + next.active.targets.length + ' 已确认';
      }
      return;
    }
    delete panelNode.dataset.locked;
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
    if (active.phase === 'shuffle') return shuffleFX(active, next.now);
    if (active.phase === 'swap') {
      if (active.targets.includes(seat)) chooseTiles(next);
      return;
    }
    if (active.phase === 'gain') return gain(next);
    if (active.phase === 'draw') {
      if (active.target === seat) chooseTiles(next);
      return;
    }
    if (active.actor !== seat) return;
    if (active.phase === 'draft') draft(next);
    if (active.phase === 'select' || active.phase === 'give') chooseTiles(next);
    if (active.phase === 'query') launchQuery(next.wild, next.honors);
    if (active.phase === 'report' && next.answer) answer(next.answer);
    if (active.phase === 'rules') chooseRules();
    if (active.phase === 'head') watch();
    if (active.phase === 'reorder') sortPreview(next.preview);
    if (['query', 'head', 'rules'].includes(active.phase))
      button(panelNode, '取消', () => event('SKILL_CANCEL'), 'cancelTactic');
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
