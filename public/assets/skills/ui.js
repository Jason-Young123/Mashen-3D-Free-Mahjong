import {
  cards,
  canMove,
  canAccess,
  cancelLocked,
  needsOpponent,
  greenUnavailable,
  riverTile,
} from './catalog.js';
import { createTactics } from './tactics.js';
import { stacks, uncovered } from './wall.js';
import { createInk, createSpotlight } from './overlay.js';

function element(tag, cls, parent, text) {
  const node = document.createElement(tag);
  node.className = cls;
  if (text != null) node.textContent = text;
  if (parent) parent.append(node);
  return node;
}
function art(card, parent) {
  const { sheet, index } = card;
  const columns = sheet === 'c' ? 3 : 2;
  const tile = element('div', 'skillArt sheet-' + sheet, parent);
  tile.style.setProperty('--col', index % columns);
  tile.style.setProperty('--row', Math.floor(index / columns));
  return tile;
}
export function createSkillUI({ seat, send, players, tiles, project, inform, expireReveals }) {
  const ink = createInk(),
    lights = createSpotlight(project);
  const boards = document.querySelector('#scoreboards');
  const deal = element('button', 'dealSkills', document.body);
  const rack = element('div', 'skillRack');
  const hud = element('div', 'skillHud', document.body);
  const timer = element('b', 'seconds', hud);
  const text = element('div', 'skillInstruction', hud);
  const title = element('strong', '', text),
    help = element('span', '', text);
  const ok = element('button', 'confirmSkill', hud, '确定');
  const modal = element('dialog', 'cardDetail', document.body);
  const burst = element('div', 'castEffect', document.body);
  const tools = document.querySelectorAll('#revealHandBtn, #sortHandBtn, #mixHand');
  let nextExpiry = Infinity;
  const nowServer = () => performance.now() + shift;
  let state,
    target = null,
    chosen = null,
    pickedOpen = false,
    previousCards = '',
    shift = 0,
    flash = null,
    burstTimer,
    origin;
  deal.hidden = hud.hidden = true;
  const label = (s) => '东南西北'[s] + '位' + (s === seat ? ' · 你' : ' ' + (players()[s]?.name || ''));
  function event(type, data = {}) {
    send({ type, epoch: state.epoch, ...data });
  }
  const tactics = createTactics({ seat, tiles, project, event, inform, label });
  deal.onclick = () => event('SKILL_READY');
  ok.onclick = () => event('SKILL_CONFIRM', { target, tileId: chosen });
  function zoom(inward) {
    if (!origin?.isConnected) return;
    const r = origin.getBoundingClientRect(),
      m = modal.getBoundingClientRect();
    const poses = [
      {
        transform:
          'translate(' +
          (r.left + r.width / 2 - m.left - m.width / 2) +
          'px,' +
          (r.top + r.height / 2 - m.top - m.height / 2) +
          'px) scale(' +
          r.width / m.width +
          ')',
        opacity: 0.2,
      },
      { transform: 'none', opacity: 1 },
    ];
    return modal.animate(inward ? poses : poses.reverse(), { duration: 210, easing: 'ease-out' });
  }
  let detailMotion,
    dealVersion = 0,
    wallGuardUntil = 0;
  function clearDetail() {
    if (detailMotion) {
      detailMotion.onfinish = null;
      detailMotion.cancel();
      detailMotion = null;
    }
    delete modal.dataset.closing;
    origin = null;
    modal.close();
    modal.replaceChildren();
    modal.removeAttribute('aria-label');
  }
  // A click anywhere (including the backdrop) returns to the same thumbnail.
  modal.onclick = () => {
    if (!modal.open || modal.dataset.closing) return;
    detailMotion?.cancel();
    detailMotion = zoom(false);
    if (!detailMotion) return clearDetail();
    modal.dataset.closing = 'true';
    detailMotion.onfinish = clearDetail;
  };
  modal.onclose = () => {
    // Escape can close the native dialog without dispatching a click.
    if (!modal.open && modal.childElementCount) clearDetail();
  };
  function inspect(card, node) {
    if (rack.inert || modal.open) return;
    clearDetail();
    origin = node;
    modal.setAttribute('aria-label', card.name);
    art(card, modal);
    const detail = element('div', 'rules', modal, card.description);
    if (!card.playable) element('small', '', detail, '仅供查看 · 本版暂未开放');
    modal.showModal();
    modal.scrollTop = 0;
    detailMotion = zoom(true);
  }
  function cast(a) {
    clearTimeout(burstTimer);
    burst.replaceChildren();
    const block = element('div', 'burstCard', burst);
    art(cards[a.card], block);
    element('strong', '', block, label(a.actor) + ' 发动');
    burstTimer = setTimeout(() => burst.replaceChildren(), 1150);
  }
  function renderCards(dealing = false) {
    const key = state.mine.join(',');
    if (previousCards !== key) {
      previousCards = key;
      const version = ++dealVersion;
      // Lock before inserting the first slot. Moving thumbs cross the pointer
      // during the flight, including the pointer left over the deal button.
      rack.inert = Boolean(dealing && state.mine.length);
      rack.replaceChildren();
      state.mine.forEach((id) => {
        const card = cards[id];
        const slot = element('div', 'skillSlot', rack);
        const thumb = element('button', 'skillThumb', slot);
        thumb.setAttribute('aria-label', card.name);
        art(card, thumb);
        const heading = element('strong', 'thumbName ' + card.color, thumb, card.name);
        heading.dataset.length = String(Array.from(card.name).length);
        slot.dataset.card = id;
        const play = element('button', 'skillPlay', slot);
        element('span', '', play, '打出');
        play.setAttribute('aria-label', '打出' + card.name);
        play.title = card.playable ? '打出' + card.name : '该技能尚未开放';
        thumb.onclick = () => {
          thumb.focus({ preventScroll: true });
          inspect(card, thumb);
        };
        play.onclick = () => {
          if (!rack.inert) event('SKILL_PLAY', { card: id });
        };
      });
      if (rack.inert) requestAnimationFrame(() => animateDeal(version));
    }
    available();
  }
  async function animateDeal(version) {
    if (version !== dealVersion) return;
    const flights = [];
    const backs = [];
    try {
      const thumbs = [...rack.querySelectorAll('.skillThumb')];
      const rects = thumbs.map((thumb) => thumb.getBoundingClientRect());
      thumbs.forEach((thumb, i) => {
        const rect = rects[i];
        const back = element('i', 'skillBack', thumb);
        backs.push(back);
        const opts = {
          duration: 550,
          delay: i * 95,
          fill: 'backwards',
          easing: 'cubic-bezier(.2,.78,.32,1)',
        };
        const x = (innerWidth - rect.width) / 2 - rect.left;
        const y = (innerHeight - rect.height) / 2 - rect.top;
        const flight = thumb.animate(
          [
            { transform: 'translate(' + x + 'px,' + y + 'px) rotate(-25deg) scale(1.6)', opacity: 0 },
            { opacity: 1, offset: 0.18 },
            { transform: 'none' },
          ],
          opts,
        );
        const flip = back.animate([{ opacity: 1 }, { opacity: 1, offset: 0.65 }, { opacity: 0 }], {
          ...opts,
          fill: 'both',
        });
        flights.push(flight.finished, flip.finished);
      });
      await Promise.allSettled(flights);
    } finally {
      for (const back of backs) back.remove();
      if (version === dealVersion) rack.inert = false;
    }
  }
  function available() {
    renderAlarms(nowServer());
    if (!state?.dealt) return;
    const canExpose = new Set();
    const sizes = [0, 0, 0, 0],
      wall = [],
      covers = [];
    let river = false;
    for (const t of tiles().values()) {
      if (riverTile(t) || t.fromRiver) river = true;
      const s = t.handSeat ?? t.fromHand;
      if (Number.isInteger(s)) {
        sizes[s]++;
        if (!t.publicFace) canExpose.add(s);
      }
      const pose = t.stackOrigin || t;
      if (pose.area === 'table' && pose.layer > 0) covers.push(pose);
      if (t.area === 'wall') wall.push(t);
      else if (t.fromWall != null)
        wall.push({ ...t, ...t.stackOrigin, area: 'wall', faceUp: false, layer: t.fromWall });
    }
    const opponent = (p, s) => s !== seat && p?.connected && sizes[s] >= 4;
    const others = players().some(opponent);
    const canPoint = players().some((p, s) => opponent(p, s) && canExpose.has(s));
    const groups = stacks(wall);
    const hasSurface = uncovered(groups, covers).length > 0;
    rack.querySelectorAll('.skillPlay').forEach((b, i) => {
      const id = state.mine[i],
        card = cards[id];
      const reason = !card.playable
        ? '该技能尚未开放'
        : state.active
          ? '技能结算中'
          : needsOpponent(id) && !others
            ? '没有手牌至少 4 张的在线对手'
            : id === 2 && !canPoint
              ? '其他玩家的可选手牌均已永久明置'
              : (id === 10 || id === 11) && !groups.length
                ? '牌墙为空'
                : id === 11 && !hasSurface
                  ? '没有未被覆盖的牌'
                  : greenUnavailable(id, sizes[seat], wall.length, river);
      b.disabled = !!reason;
      b.title = reason || '打出' + card.name;
    });
  }
  function decorate() {
    if (!state) return;
    available();
    const a = state.active;
    // Scoreboards are rebuilt on join/leave as well as on phase changes.
    const waiting = !!a && (a.phase === 'draw' ? a.target : a.actor) !== seat;
    for (const node of document.querySelectorAll('.score-card .edit, .action-btn, #shuffleBtn'))
      node.disabled = !!a;
    for (const node of document.querySelectorAll('.avatar-wrap'))
      node.inert = !!a && !(a.actor === seat && a.phase === 'choose');
    for (const node of document.querySelectorAll(
      '#inkTools, .bottom-utility-buttons, #mainViewBtn, #fullscreenBtn, #ledgerToggle, #quickChatToggle, #liveChatToggle, #quickChatPanel, #liveChatPanel, #scoreEditOverlay',
    ))
      node.inert = waiting;
    for (const thumb of rack.querySelectorAll('.skillThumb')) thumb.disabled = waiting;
    for (const board of boards.querySelectorAll('.score-card')) {
      const s = Number(board.dataset.seat),
        wrap = board.querySelector('.avatar-wrap');
      const count = wrap.querySelector('.skillCount') || element('span', 'skillCount', wrap);
      count.hidden = !players()[s]?.connected;
      count.textContent = state.counts[s];
      count.title = '剩余 ' + state.counts[s] + ' 张技能牌';
      board.classList.toggle(
        'skillEligible',
        a?.phase === 'choose' && a.actor === seat && a.targets.includes(s),
      );
      board.dataset.castColor = cards[(a || flash)?.card]?.color || '';
      board.classList.toggle('skillSource', (a || flash)?.actor === s);
      board.classList.toggle('skillTarget', (a || flash)?.target === s || target === s);
      if (s === seat && rack.parentNode !== board) board.append(rack);
    }
  }
  function chooseAvatar(e) {
    const board = e.target.closest('.score-card');
    if (!board || state?.active?.phase !== 'choose' || state.active.actor !== seat) return;
    if (Number(board.dataset.seat) === seat) return;
    e.preventDefault();
    e.stopPropagation();
    if (!board.classList.contains('skillEligible')) return inform('请选择闪烁的头像');
    target = Number(board.dataset.seat);
    if (state.active.card === 2) return event('SKILL_CONFIRM', { target });
    renderHud();
    decorate();
  }
  boards.addEventListener('click', chooseAvatar, true);
  boards.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' || e.key === ' ') chooseAvatar(e);
    },
    true,
  );
  function renderHud() {
    const a = state.active;
    document.querySelector('#waitHintBtn').disabled = !!a;
    for (const b of tools) b.disabled = !!a || (!state.dealt && b.id === 'revealHandBtn');
    deal.hidden = state.dealt;
    deal.disabled = state.ready.includes(seat);
    deal.textContent =
      (deal.disabled ? '等待其他玩家' : '分发技能牌') +
      '　' +
      state.ready.length +
      ' / ' +
      players().filter((p) => p?.connected).length;
    hud.hidden =
      !a || a.phase === 'spin' || (a.actor === seat && a.card >= 8 && a.card !== 11);
    timer.hidden = !a?.deadline;
    if (timer.hidden) timer.textContent = '';
    if (!a) return;
    const mine = a.actor === seat,
      hit = a.target === seat;
    const owner = a.phase === 'draw' ? a.target : a.actor;
    title.textContent =
      label(a.actor) + ' · ' + cards[a.card].name + (a.target != null ? ' → ' + label(a.target) : '');
    hud.dataset.color = cards[a.card].color;
    hud.classList.toggle('pickFromHand', a.phase === 'point' && mine);
    ok.hidden =
      owner !== seat ||
      a.card >= 7 ||
      (a.card === 1 && a.phase === 'point') ||
      (a.card === 2 && a.phase === 'choose');
    help.hidden = a.card === 6;
    if (a.phase === 'manual')
      help.textContent =
        {
          4: '摸 2 张、打 2 张，本回合不可胡牌',
          5: '从己方或友方牌河取 1 张，再打出 1 张',
        }[a.card] || '';
    if (a.phase === 'allin') help.textContent = '手牌已推倒 · 只摸打，不改听，自摸翻倍';
    if (a.card >= 8)
      help.textContent =
        {
          query: '正在选择查询内容',
          report: '正在查看查询结果',
          head: '正在指定牌头',
          reorder: '正在调整牌墙顺序',
          stars: mine ? '已随机明置牌墙表层牌 · 仅你可见' : '正在查看牌墙表层',
          rules: '正在挑选全局效果',
        }[a.phase] || '';
    ok.disabled = (a.phase === 'choose' && target == null) || (a.phase === 'point' && !chosen);
    ok.textContent =
      a.phase === 'draw'
        ? '补牌完成'
        : a.phase === 'act' && a.card === 1
          ? '弃牌完成'
          : ['act', 'manual'].includes(a.phase)
            ? '确认完成'
            : '确认';
    if (a.phase === 'choose')
      help.textContent = mine
        ? target == null
          ? a.card === 2
            ? '点击闪烁头像，选择明置对象'
            : a.card === 3
              ? '点击闪烁头像后确认，超时随机选人'
              : '点击闪烁头像后确认'
          : '已选 ' + label(target) + '，请确认'
        : '正在选择目标 · 牌桌暂锁';
    if (a.phase === 'act')
      help.textContent = mine
        ? a.card === 0
          ? '收下抽中的牌，再从自己手中交回 1 张'
          : '请将抽中的牌放至牌河'
        : hit
          ? '你被选中了，等待对方操作'
          : '等待发动者操作';
    if (a.phase === 'draw') help.textContent = hit ? '请从牌堆顶补摸 1 张' : '等待目标玩家补摸';
    if (a.phase === 'point') {
      if (!mine) help.textContent = '等待发动者点选手牌';
      else if (a.card === 1) help.textContent = '点击即抽取，放入牌河后确认';
      else if (!chosen)
        help.textContent =
          a.card === 2 ? '点临时明牌可转为永久，点暗牌则随机明置' : '点明牌取该牌，点暗牌则随机抽取暗牌';
      else if (a.card === 2)
        help.textContent = pickedOpen ? '确认后将这张牌永久明置' : '确认后随机明置 1 张暗牌至本局结束';
      else
        help.textContent =
          (pickedOpen ? '确认取走这张明牌' : '确认随机抽取 1 张暗牌') +
          (a.card === 0 ? '，再交换手牌' : '，放入牌河');
    }
    tick();
  }
  // A temporary reveal follows the physical tile, while its clock stays
  // with the original target even when the tile is moved or picked up.
  function renderAlarms(now) {
    const seats = new Map();
    nextExpiry = Infinity;
    let expired = false;
    for (const t of tiles().values()) {
      if (!t.openUntil) continue;
      if (t.openUntil <= now) {
        expired = true;
        continue;
      }
      nextExpiry = Math.min(nextExpiry, t.openUntil);
      if (!seats.has(t.openSeat)) seats.set(t.openSeat, new Set());
      seats.get(t.openSeat).add(t.openUntil);
    }
    if (expired) expireReveals(now);
    for (const board of boards.querySelectorAll('.score-card')) {
      const ends = seats.get(Number(board.dataset.seat));
      let alarm = board.querySelector('.revealAlarm');
      if (!ends) {
        alarm?.remove();
        continue;
      }
      if (!alarm) {
        alarm = element('span', 'revealAlarm', board.querySelector('.avatar-wrap'));
        alarm.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="m2 6 4-4m12 0 4 4M12 9v4l3 2M7 20l-1 2m11-2 1 2"/></svg><b></b>';
      }
      const seconds = [...ends].sort((a, b) => a - b).map((end) => Math.ceil((end - now) / 1000));
      const label = seconds.map((n) => n + 's').join(' · ');
      if (alarm.lastChild.textContent !== label) {
        alarm.lastChild.textContent = label;
        alarm.setAttribute('aria-label', '给我明牌，剩余 ' + label);
        alarm.classList.toggle('urgent', seconds[0] <= 5);
      }
    }
  }
  function checkExpiry(now) {
    if (now < nextExpiry) return;
    renderAlarms(now);
  }
  function tick() {
    const a = state?.active,
      now = nowServer();
    if (a?.deadline) timer.textContent = Math.max(0, Math.ceil((a.deadline - now) / 1000)) + 's';
    if (nextExpiry !== Infinity) renderAlarms(now);
  }
  setInterval(tick, 100);
  function update(next, reset = false) {
    const prior = state;
    if (reset || next.active) wallGuardUntil = 0;
    else if (prior?.active?.phase === 'reorder' && prior.active.actor === seat)
      wallGuardUntil = performance.now() + 350;
    state = next;
    const sample = next.now - performance.now();
    shift = reset || !prior ? sample : Math.max(shift, sample);
    if (reset) {
      ink.reset();
      clearDetail();
      burst.replaceChildren();
      nextExpiry = Infinity;
    }
    if (prior?.epoch !== state.epoch) {
      target = chosen = flash = null;
      if (next.active) {
        clearDetail();
        ink.stop();
      }
    }
    if (target != null && !state.active?.targets.includes(target)) target = null;
    if (state.active && prior?.active?.id !== state.active.id) cast(state.active);
    if (next.flash) {
      flash = next.flash;
      inform(
        label(flash.actor) +
          ' 对' +
          (seat === flash.target ? '你' : label(flash.target)) +
          '发动了「给我明牌」',
        2400,
      );
      setTimeout(() => {
        if (flash === next.flash) {
          flash = null;
          decorate();
        }
      }, 1800);
    }
    if (next.active?.target === seat && prior?.active?.phase === 'choose')
      inform(label(next.active.actor) + ' 对你发动了「' + cards[next.active.card].name + '」', 2100);
    tactics.update(next, reset);
    renderCards(!reset && !prior?.dealt && state.dealt);
    decorate();
    renderHud();
  }
  function intercept(id) {
    const a = state?.active,
      t = tiles().get(id);
    if (tactics.pick(id)) return true;
    if (a?.phase === 'point' && a.actor === seat) {
      if (t?.handSeat === a.target) {
        if (a.card === 2 && t.publicFace) {
          chosen = null;
          renderHud();
          inform('该牌已永久明置，请选择其他手牌');
          return true;
        }
        if (a.card === 1) {
          event('SKILL_POINT', { tileId: id });
          return true;
        }
        chosen = id;
        pickedOpen = !!t.crystal;
        event('SKILL_POINT', { tileId: id });
        renderHud();
      } else inform('请点选目标玩家的立起手牌');
      return true;
    }
    if (!canAccess(state, seat, t?.handSeat)) {
      inform(
        !state?.dealt
          ? '请先分发技能牌'
          : !canMove(state, seat)
            ? '当前阶段暂时无法移动麻将牌'
            : '无法拾取其他玩家的手牌',
      );
      return true;
    }
    return false;
  }
  return {
    update,
    available,
    decorate,
    intercept,
    // Tile choices never acquire canvas pointer capture or enter the pickup queue.
    // Suppress the trailing press of a double-click as the private panel disappears.
    selectOnly(id) {
      if (performance.now() < wallGuardUntil) return true;
      const a = state?.active;
      if (a?.actor !== seat || !['head', 'point'].includes(a.phase)) return false;
      return intercept(id);
    },
    ink,
    busy: () => !!state?.active,
    cancelLocked: () => cancelLocked(state),
    frame: () => {
      if (nextExpiry !== Infinity) checkExpiry(nowServer());
      const a = state?.active || flash;
      const hover = project.hover();
      const t = tiles().get(hover);
      const candidate =
        a?.actor === seat &&
        a.phase === 'point' &&
        t?.handSeat === a.target &&
        !(a.card === 2 && t.publicFace);
      lights(a, chosen || (candidate ? hover : null), !!chosen);
      tactics.frame();
    },
    canDrop: (s) => canAccess(state, seat, s),
    epoch: () => state?.epoch,
  };
}
