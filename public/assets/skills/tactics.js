import { paintTile, full } from './faces.js';
import { stacks, wallHead, planCycle } from './wall.js';
import { faceId, riverTile, rules, cards, faceName, suitNames } from './catalog.js';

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
    if (m.card === 17) return riskTags(m);
    report.replaceChildren();
    report.hidden = false;
    makeHeader(report, cards[m.card].name, '仅你可见 · 本次查询快照');
    if (m.index != null) el(report, 'h2', '', m.card === 8 ? faceName(m.index) : suitNames[m.index]);
    for (const r of m.rows) {
      const line = el(report, 'div', 'answerRow');
      el(line, 'span', '', r.seat < 0 ? '牌墙' : label(r.seat));
      el(line, 'b', /^(有|听|[1-9])/.test(r.answer) ? 'answerYes' : '', r.answer);
    }
    button(report, '确认完成', () => event('SKILL_CLOSE'), 'primarySkill');
  }

  const dock = el(document.body, 'section', 'skillDock');
  dock.hidden = true;
  let selected = new Set(),
    livePick = null;
  const risks = el(document.body, 'div', 'riskTags');
  function toolbar(k, hint) {
    dock.replaceChildren();
    dock.hidden = false;
    dock.dataset.color = cards[k].color;
    const summary = el(dock, 'div', 'skillSummary');
    el(summary, 'b', '', cards[k].name);
    return el(summary, 'span', 'moveStatus', hint);
  }
  function riskTags(m) {
    toolbar(17, '仅你可见 · 牌上方为点炮判断');
    button(dock, '确认完成', () => event('SKILL_CLOSE'), 'primarySkill');
    const danger = new Map(m.faces.map((v, i) => [v, m.risk[i]]));
    for (const t of tiles().values()) {
      if (!t.standing || t.handSeat !== seat) continue;
      const bad = danger.get(faceId(t));
      const tag = el(risks, 'span', bad ? 'unsafe' : 'safe', bad ? '点炮' : '安全');
      tag.dataset.tile = t.id;
    }
  }
  function positionRisks() {
    const labels = [...risks.children]
      .map((tag) => ({ tag, r: project.tile(tag.dataset.tile) }))
      .filter((o) => o.r);
    const centres = labels.map(({ r }) => r.x + r.w / 2).sort((a, b) => a - b);
    let gap = 64;
    for (let i = 1; i < centres.length; i++) gap = Math.min(gap, centres[i] - centres[i - 1]);
    for (const { tag, r } of labels) {
      tag.style.left = Math.round(r.x + r.w / 2) + 'px';
      tag.style.top = Math.round(r.y - 5) + 'px';
      tag.style.fontSize = Math.max(10, Math.min(16, Math.floor((gap - 8) / 2))) + 'px';
      tag.classList.toggle('vertical', gap < 28);
    }
  }
  function chooseOpponent() {
    const { card: k, target } = active;
    prepare('opponentPick');
    makeHeader(
      panelNode,
      cards[k].name + ' · ' + label(target),
      '点选透明牌可指定该牌。点选暗牌时，仅从暗牌中随机抽取。',
    );
    const row = el(panelNode, 'div', 'opponentTiles');
    const along = (t) => [-t.position.z, t.position.x, t.position.z, -t.position.x][target];
    const held = [...tiles().values()]
      .filter((t) => t.handSeat === target && t.standing)
      .sort((a, b) => along(a) - along(b));
    let chosen = null;
    const entries = held.map(({ id }, i) => {
      const b = button(row, '', () => {
        chosen = id;
        refresh();
      });
      b.dataset.tile = id;
      return { id, b, i };
    });
    const status = el(panelNode, 'div', 'targetStatus');
    const foot = el(panelNode, 'div', 'moveFoot');
    button(foot, '取消', () => event('SKILL_CANCEL'));
    const ok = button(
      foot,
      k ? '确认弃置' : '确认抽取',
      () => {
        const entry = entries.find((x) => x.id === chosen);
        if (entry) event('SKILL_CONFIRM', { tileId: chosen, visible: entry.mode !== 'dark' });
      },
      'primarySkill',
    );
    function refresh() {
      let expired = false;
      for (const e of entries) {
        const t = tiles().get(e.id);
        const mode = t?.publicFace ? 'permanent' : t?.crystal && !t.concealed ? 'temporary' : 'dark';
        const b = e.b;
        if (mode !== e.mode) {
          if (chosen === e.id && e.mode === 'temporary' && mode === 'dark') {
            chosen = null;
            expired = true;
          }
          e.mode = mode;
          b.dataset.mode = mode;
          b.replaceChildren();
          if (mode === 'dark') el(b, 'i', 'tileReverse');
          else tileArt(b, faceId(t));
          const state = { permanent: '永久', temporary: '暂时', dark: '暗置' }[mode];
          el(b, 'small', '', state);
          b.setAttribute(
            'aria-label',
            '第' + (e.i + 1) + '张 ' + state + (mode === 'dark' ? '' : faceName(faceId(t))),
          );
        }
        b.setAttribute('aria-pressed', String(chosen === e.id));
      }
      ok.disabled = !chosen;
      const t = tiles().get(chosen);
      status.textContent = expired
        ? '所选牌已恢复暗置，请重新点选'
        : !t
          ? '请选择一张对手手牌'
          : t.crystal && !t.concealed
            ? '指定 ' + faceName(faceId(t))
            : '将在 ' + entries.filter((e) => e.mode === 'dark').length + ' 张暗牌中随机抽取';
    }
    livePick = refresh;
    refresh();
  }

  const prompts = el(document.body, 'div', 'swapPrompts');
  const bubbles = new Map();
  let swapLimit = 2,
    swapCount = 0;
  function syncExchange(next, reset) {
    const a = next.active;
    if (reset || a?.phase !== 'swap' || a.id !== active?.id) {
      bubbles.clear();
      prompts.replaceChildren();
    }
    if (a?.phase !== 'swap') return;
    swapLimit = Math.min(2, [...tiles().values()].filter((t) => t.standing && t.handSeat === seat).length);
    swapCount = next.submitted.length;
    for (const s of a.litSeats) {
      if (!bubbles.has(s)) {
        const bubble = el(prompts, 'div', 'swapBubble');
        bubble.dataset.seat = s;
        if (s === seat) bubble.setAttribute('role', 'status');
        bubbles.set(s, bubble);
      }
      const node = bubbles.get(s);
      const done = next.submitted.includes(s);
      const joined = a.targets.includes(s);
      node.classList.toggle('mine', s === seat && joined);
      node.classList.toggle('done', done);
      node.classList.toggle('exempt', !joined);
      const message = !joined
        ? next.allin[s]
          ? 'allin · 免换'
          : '本次不参与'
        : done
          ? s === seat
            ? '已确认，等待其他玩家'
            : '已确认'
          : s === seat
            ? '请点选自己的 ' + (swapLimit === 1 ? '1' : '1～2') + ' 张手牌进行交换'
            : '正在选牌';
      if (node.textContent !== message) node.textContent = message;
    }
  }
  function positionPrompts() {
    if (!bubbles.size) return;
    const [cx, cy] = project.center();
    for (const [s, bubble] of bubbles) {
      const point = project.hand(s);
      bubble.hidden = !point;
      if (!point) continue;
      const [x, y] = point;
      const u = x + (cx - x) * 0.27;
      const v = y + (cy - y) * 0.27;
      bubble.style.left = Math.round(u) + 'px';
      bubble.style.top = Math.round(v) + 'px';
    }
  }
  function swapStatus(locked) {
    return (
      (locked ? '等待其他玩家' : '已选 ' + selected.size + ' / ' + swapLimit) +
      ' · ' +
      swapCount +
      ' / ' +
      active.targets.length +
      ' 人已确认'
    );
  }
  function chooseTiles(next) {
    const a = active,
      k = a.card,
      swap = k === 13,
      give = k === 0,
      draw = a.phase === 'draw',
      river = draw && k === 5;
    const locked = !!next.submitted?.includes(seat);
    const groups = stacks(tiles().values());
    const needsWall = (draw && !river) || k === 6 || k === 14;
    const limit = swap ? swapLimit : k === 4 ? Math.min(3, groups.flat().length) : 1;
    selected = new Set(next.locked || []);
    let head,
      source,
      slot,
      dir = 1,
      lastFocus = '';
    const status = toolbar(k, '');
    if (give) {
      const r = el(dock, 'div', 'blindDraw', '抽中');
      tileArt(r, next.drawn);
      el(r, 'b', '', faceName(next.drawn));
    }
    const tools = el(dock, 'div', 'dockTools');
    if (a.phase === 'select') button(dock, '取消', () => event('SKILL_CANCEL'));
    const pay = !draw && (k === 4 || k === 5);
    const ok = button(
      dock,
      draw
        ? river
          ? '确认取回'
          : '确认补摸'
        : pay
          ? '确认弃置'
          : give
            ? '确认交换'
            : swap
              ? '确认换牌'
              : '确认发动',
      () => event('SKILL_CONFIRM', { ids: [...selected], head, direction: dir, slot, river: source }),
      'primarySkill',
    );
    function refresh() {
      const group = groups.find((g) => g[0].id === head);
      const cycle = k === 6 && group ? planCycle(tiles(), head, dir) : null;
      const quantity = a.discarded?.length || 1;
      tools.replaceChildren();
      let focus = [];
      if (needsWall) {
        if (k === 6 || (draw && quantity > 1))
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
          if (k === 14) focus = [tiles().get(slot)];
          else if (k === 6) {
            const tail = cycle.tail;
            focus = !tail || tail.id === head ? [group[0]] : [group[0], tail];
          } else focus = wallHead(groups, head, dir).slice(0, quantity);
        }
      }
      if (river && source) focus = [tiles().get(source)];
      displayPins(focus);
      const fingerprint = focus.map((t) => t.id).join();
      if (fingerprint && fingerprint !== lastFocus) {
        lastFocus = fingerprint;
        event('SKILL_FOCUS', { head, direction: dir, slot, river: source });
      }
      ok.disabled =
        !!cycle?.error || locked || (!draw && !selected.size) || (needsWall && !group) || (river && !source);
      if (swap) {
        ok.textContent = locked ? '已确认' : '确认换牌';
        status.textContent = swapStatus(locked);
      } else if (river)
        status.textContent = source ? '取回 ' + faceName(faceId(tiles().get(source))) : '点选一张河牌取回';
      else if (draw)
        status.textContent = group
          ? '已选 ' + quantity + ' 张 · 可重新点选'
          : '点选牌墙，补摸 ' + quantity + ' 张';
      else if (pay) status.textContent = '点选手牌弃置 ' + selected.size + ' / ' + limit + ' 张';
      else if (needsWall)
        status.textContent =
          cycle?.error ||
          (!selected.size
            ? '点选一张手牌'
            : !group
              ? k === 14
                ? '点选牌墙上的交换位置'
                : '点选牌头与方向'
              : k === 14
                ? '已指定交换位置'
                : cycle.tail.id === head
                  ? '牌头与牌尾重合'
                  : '① 牌头　② 牌尾');
      else
        status.textContent = selected.size
          ? '已选 ' + faceName(faceId(tiles().get([...selected][0])))
          : give
            ? '点选要交回的手牌'
            : '点选一张普通手牌';
    }
    selectHead = (id) => {
      if (locked) return;
      const t = tiles().get(id);
      if (!draw && t?.handSeat === seat && t.standing) {
        if (k === 15 && t.wild) return inform('请选择非百搭手牌');
        if (selected.has(id)) selected.delete(id);
        else {
          if (limit === 1) selected.clear();
          if (selected.size >= limit) return inform('最多选择 ' + limit + ' 张');
          selected.add(id);
        }
        return refresh();
      }
      if (river && riverTile(t)) {
        source = id;
        return refresh();
      }
      if (needsWall) {
        const group = groups.find((g) => g.some((t) => t.id === id));
        if (group) {
          head = group[0].id;
          slot = id;
          return refresh();
        }
      }
      inform(
        river
          ? '请点选河牌'
          : draw
            ? '请点选牌墙'
            : needsWall
              ? '请点选自己的立起手牌和牌墙'
              : '请点选自己的立起手牌',
      );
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
      () => {
        go.disabled = true;
        list.inert = true;
        event('SKILL_CONFIRM', { index: picked });
      },
      'primarySkill',
    );
    go.disabled = true;
  }
  function gain(next) {
    prepare('gainPanel');
    makeHeader(panelNode, '无中生有', next.gained ? '获得两张技能牌' : '正在获得技能牌');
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
      if (list.length) event('SKILL_FOCUS', { head, direction });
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
    syncExchange(next, reset);
    if (ruleId !== next.effect || reset) {
      ruleId = next.effect;
      banner.hidden = ruleId == null;
      if (!banner.hidden) banner.textContent = rules[ruleId];
    }
    if (!reset && epoch === next.epoch && active?.phase === next.active?.phase) {
      active = next.active;
      if (active?.phase === 'swap' && active.targets.includes(seat)) {
        if (next.submitted.includes(seat) && !panelNode.dataset.locked) {
          panelNode.replaceChildren();
          chooseTiles(next);
          panelNode.dataset.locked = '1';
        }
        const status = dock.querySelector('.moveStatus');
        if (status) status.textContent = swapStatus(next.submitted.includes(seat));
      }
      return;
    }
    delete panelNode.dataset.locked;
    dock.hidden = true;
    dock.replaceChildren();
    risks.replaceChildren();
    selected = new Set();
    livePick = null;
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
      if (active.drawer === seat) chooseTiles(next);
      return;
    }
    if (active.actor !== seat) return;
    if (active.phase === 'pick') chooseOpponent();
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
    positionPrompts();
    if (risks.childElementCount) positionRisks();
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
  return { update, frame, pick, selected: () => selected, refreshTiles: () => livePick?.() };
}
