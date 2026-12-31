import { createDelivery } from './delivery.js';
import { createHandPulse } from './hand-pulse.js';
import { wallTiles } from '../../src/wall-placement.js';
import { cards, faceName, eligibility, cancelLocked, canAccess } from './catalog.js';
import { art, full, paintTile } from './faces.js';
import { guide } from './guide.js';
import { createHistory } from './history.js';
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
export function createSkillUI({ seat, send, players, tiles, project, inform, expireReveals }) {
  const pulse = createHandPulse(project);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const ink = createInk(),
    lights = createSpotlight(project);
  const boards = document.querySelector('#scoreboards');
  const deal = element('button', 'dealSkills', document.body);
  const rack = element('div', 'skillRack');
  const delivery = createDelivery(rack, reduced);
  const hud = element('div', 'skillHud', document.body);
  const resultIcon = element('i', 'mahjongGlyph resultIcon', hud);
  resultIcon.hidden = true;
  let result, resultTimer;
  const timer = element('b', 'seconds', hud);
  const text = element('div', 'skillInstruction', hud);
  const title = element('strong', '', text),
    help = element('span', '', text);
  const ok = element('button', 'confirmSkill', hud, '确定');
  const cancel = element('button', 'cancelTactic', hud, '取消');
  cancel.onclick = () => event('SKILL_CANCEL');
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
    delete modal.dataset.history;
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
    if (modal.open) return;
    clearDetail();
    origin = node;
    modal.setAttribute('aria-label', card.name);
    full(card, modal);
    modal.showModal();
    modal.scrollTop = 0;
    detailMotion = zoom(true);
  }
  const book = guide(element, inspect, () => state?.initialCount);
  const history = createHistory(project, (ids, i, s) => {
    function open(index) {
      if (state?.active) return;
      clearDetail();
      inspect(cards[ids[index]], null);
      modal.dataset.history = 'true';
      const actions = element('div', 'archiveNav', modal);
      actions.onclick = (e) => e.stopPropagation();
      const prev = element('button', '', actions, '‹ 上一张');
      prev.disabled = !index;
      prev.onclick = () => open(index - 1);
      element('span', '', actions, '东南西北'[s] + '位　' + (index + 1) + ' / ' + ids.length);
      const next = element('button', '', actions, '下一张 ›');
      next.disabled = index === ids.length - 1;
      next.onclick = () => open(index + 1);
    }
    open(i);
  });
  const hu = element('dialog', 'huChoice', document.body);
  const huTitle = element('strong', '', hu);
  const self = element('button', '', hu, '自摸'),
    ron = element('button', '', hu, '点炮胡');
  element('button', '', hu, '取消').onclick = () => hu.close();
  self.onclick = () => {
    hu.close();
    send({ type: 'PLAYER_ACTION', action: 'hu', selfDraw: true });
  };
  ron.onclick = () => {
    hu.close();
    send({ type: 'PLAYER_ACTION', action: 'hu' });
  };
  function announce() {
    if (state?.active) return;
    if (!state?.allin[seat] && !state?.safe && state?.effect !== 9) return ron.onclick();
    huTitle.textContent = state.safe
      ? '技能丢弃牌不可点炮'
      : state.effect === 9
        ? '本局仅可自摸'
        : '选择胡牌方式';
    self.textContent = state.allin[seat] ? '自摸 ×2' : '自摸';
    ron.disabled = state.safe || state.effect === 9;
    hu.showModal();
  }
  // Keep the cast visible as a non-interactive status card.
  const side = element('div', 'castSide', document.body);
  side.hidden = true;
  function anchor(a) {
    const board = boards.querySelector('[data-seat="' + a.actor + '"]');
    if (!board) return;
    const r = board.getBoundingClientRect(),
      w = side.offsetWidth,
      h = side.offsetHeight;
    const top = board.classList.contains('top');
    const x = board.classList.contains('left')
      ? r.left
      : board.classList.contains('right')
        ? r.right - w
        : r.right + 9;
    const y = top ? r.top : r.bottom + 8 + h <= innerHeight - 12 ? r.bottom + 8 : r.top - h - 8;
    side.style.left = Math.max(4, Math.min(x, innerWidth - w - 4)) + 'px';
    side.style.top = Math.max(4, Math.min(y, innerHeight - h - 4)) + 'px';
  }
  window.addEventListener('resize', () => {
    if (state?.active && !side.hidden) anchor(state.active);
  });
  function clearCast() {
    clearTimeout(burstTimer);
    burst.replaceChildren();
    side.hidden = true;
    for (const anim of side.getAnimations()) anim.cancel();
    document.body.classList.remove('casting');
  }
  function cast(a) {
    clearCast();
    const block = element('div', 'burstCard', burst);
    full(cards[a.card], block);
    element('b', 'caster', block, label(a.actor) + ' 发动');
    document.body.classList.add('casting');
    const time = Math.max(0, 2050 - (state.now - a.castAt));
    burstTimer = setTimeout(() => {
      document.body.classList.remove('casting');
      if (state?.active?.id !== a.id) return clearCast();
      if (a.actor === seat) {
        block.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.87)' }], {
          duration: 180,
        }).onfinish = () => block.remove();
        return;
      }
      side.replaceChildren();
      full(cards[a.card], side);
      side.hidden = false;
      anchor(a);
      const r = side.getBoundingClientRect();
      const end =
        'translate(' +
        (r.x + r.width / 2 - innerWidth / 2) +
        'px,' +
        (r.y + r.height / 2 - innerHeight / 2) +
        'px) scale(' +
        r.width / block.offsetWidth +
        ')';
      block.animate([{ transform: 'none' }, { transform: end }], {
        duration: 360,
        easing: 'ease-in-out',
      }).onfinish = () => block.remove();
      side.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 260, fill: 'backwards' });
    }, time);
  }
  const hover = element('div', 'rackZoom', document.body);
  hover.hidden = true;
  // The slot scales on hover. Reserve space for the longer explanations
  // before the transition ends, including when cards overlap.
  function placeReason(play) {
    const r = play.getBoundingClientRect();
    play.classList.toggle('reasonLeft', innerWidth - r.right < 184 && r.left > innerWidth - r.right);
  }
  window.addEventListener('resize', () => {
    const play = rack.querySelector('.skillSlot:hover .skillPlay, .skillSlot:focus-within .skillPlay');
    if (play) placeReason(play);
  });
  function hoverCard(slot, card) {
    if (rack.inert || modal.open) return;
    const r = slot.getBoundingClientRect();
    hover.hidden = false;
    hover.replaceChildren();
    full(card, hover);
    hover.style.left =
      Math.min(
        innerWidth - hover.offsetWidth - 5,
        Math.max(5, r.left + r.width / 2 - hover.offsetWidth / 2),
      ) + 'px';
    hover.style.bottom = Math.min(innerHeight - hover.offsetHeight - 5, innerHeight - r.top + 48) + 'px';
  }
  function renderCards(dealing = false) {
    const key = state.mine.join(',');
    if (previousCards !== key) {
      hover.hidden = true;
      previousCards = key;
      const version = ++dealVersion;
      rack.inert = Boolean(dealing && state.mine.length);
      rack.replaceChildren();
      rack.style.setProperty('--n', Math.max(6, state.mine.length));
      rack.classList.toggle('packed', state.mine.length > 6);
      for (const id of state.mine) {
        const card = cards[id],
          slot = element('div', 'skillSlot', rack);
        const thumb = element('button', 'skillThumb', slot);
        thumb.setAttribute('aria-label', card.name);
        art(card, thumb);
        slot.dataset.card = id;
        const play = element('button', 'skillPlay', slot);
        element('span', '', play, '打出');
        play.setAttribute('aria-label', '打出' + card.name);
        const hint = element('small', 'playReason', play);
        hint.id = 'playReason-' + rack.childElementCount;
        for (const control of [thumb, play]) control.setAttribute('aria-describedby', hint.id);
        slot.onfocusin = () => placeReason(play);
        slot.onpointerenter = () => {
          placeReason(play);
          hoverCard(slot, card);
        };
        slot.onpointerleave = () => (hover.hidden = true);
        thumb.onclick = (e) => {
          hover.hidden = true;
          inspect(card, thumb);
          if (e.pointerType === 'touch' || e.detail === 0 || matchMedia('(hover:none)').matches) {
            const bar = element('div', 'archiveNav', modal);
            bar.onclick = (ev) => ev.stopPropagation();
            element('button', '', bar, '收起').onclick = () => clearDetail();
            const note = element('small', 'tapReason', bar, hint.textContent);
            note.id = 'touchPlayReason';
            const tap = element('button', 'touchPlay', bar, '打出');
            tap.setAttribute('aria-describedby', note.id);
            tap.disabled = play.disabled;
            tap.onclick = () => {
              clearDetail();
              play.click();
            };
          }
        };
        play.onclick = () => {
          hover.hidden = true;
          if (!rack.inert && !play.disabled) event('SKILL_PLAY', { card: id });
        };
      }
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
          delay: i * Math.min(95, 710 / thumbs.length),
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
    tactics.refreshTiles();
    if (!state?.enabled || !state.dealt) return;
    const all = [...tiles().values()];
    const hs = [0, 1, 2, 3].map((s) => all.filter((t) => (t.handSeat ?? t.fromHand) === s));
    const context = {
      seat,
      members: players().flatMap((p, s) => (p?.connected ? [s] : [])),
      sizes: hs.map((h) => h.length),
      allin: state.allin,
      hasWild: hs[seat].some((t) => t.wild),
      normal: hs[seat].some((t) => !t.wild),
      exposable: hs.map((h) => h.some((t) => !t.publicFace)),
      wallCount: wallTiles(tiles(), true).length,
    };
    rack.querySelectorAll('.skillPlay').forEach((b, i) => {
      const id = state.mine[i];
      const reason = state.active ? '技能结算中' : eligibility(id, context).reason;
      b.disabled = !!reason;
      const hint = b.querySelector('.playReason');
      if (hint.textContent !== reason) hint.textContent = reason;
      const tap =
        modal.open &&
        origin === b.parentElement.querySelector('.skillThumb') &&
        modal.querySelector('.touchPlay');
      if (tap) {
        tap.disabled = b.disabled;
        const note = modal.querySelector('.tapReason');
        if (note.textContent !== reason) note.textContent = reason;
      }
    });
  }
  function decorate() {
    if (!state?.enabled) return;
    available();
    const a = state.active;
    // Scoreboards are rebuilt on join/leave as well as on phase changes.
    // Only Mahjong actions are locked. Card inspection and utility panels stay interactive.
    for (const b of document.querySelectorAll('.action-btn')) {
      b.disabled = !!a || (b.dataset.action !== 'hu' && state.allin[seat]);
    }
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
      board.classList.toggle('declared', !!state.allin[s]);
      if (s === seat && rack.parentNode !== board) board.append(rack);
      if (a?.actor === s && !side.hidden) anchor(a);
    }
  }
  function chooseAvatar(e) {
    const board = e.target.closest('.score-card');
    if (document.body.classList.contains('casting')) return;
    if (!board || state?.active?.phase !== 'choose' || state.active.actor !== seat) return;
    if (Number(board.dataset.seat) === seat) return;
    e.preventDefault();
    e.stopPropagation();
    if (!board.classList.contains('skillEligible')) return inform('请选择闪烁的头像');
    target = Number(board.dataset.seat);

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
    document.querySelector('#shuffleBtn').disabled = !!a;
    for (const b of tools) b.disabled = !!a || (!state.dealt && b.id === 'revealHandBtn');
    deal.hidden = state.dealt;
    deal.disabled = state.ready.includes(seat);
    deal.textContent =
      (deal.disabled ? '等待其他玩家' : '分发技能牌') +
      '　' +
      state.ready.length +
      ' / ' +
      players().filter((p) => p?.connected).length;
    const mine = a?.actor === seat;
    const hit =
      mine && a.card === 1 && ['discard', 'draw'].includes(a.phase) && Number.isInteger(state.drawn)
        ? { card: a.card, face: state.drawn, target: a.target }
        : !a && result;
    hud.classList.toggle('withResult', !!hit);
    resultIcon.hidden = !hit;
    if (hit) {
      // Clear background-image overrides when an ordinary tile follows a wild.
      resultIcon.removeAttribute('style');
      resultIcon.removeAttribute('aria-label');
      paintTile(resultIcon, hit.face);
      hud.hidden = false;
      hud.dataset.color = 'blue';
      ok.hidden = cancel.hidden = timer.hidden = true;
      title.textContent = cards[hit.card].name + ' · ' + label(hit.target);
      const action = ['抽中', a?.phase === 'discard' ? '正在弃置' : '已弃置', '已永久明置'][hit.card];
      help.textContent =
        action +
        '　' +
        faceName(hit.face) +
        (a?.phase === 'draw' ? '　·　等待对方补摸' : hit.card === 0 ? '　·　无手牌可换，已归还' : '');
      return;
    }
    hud.hidden =
      !a ||
      ['gain', 'shuffle', 'spin'].includes(a.phase) ||
      (a.phase === 'swap' && a.targets.includes(seat)) ||
      (a.phase === 'draw' && a.drawer === seat) ||
      (mine && !['choose', 'discard', 'draw', 'stars', 'allin', 'swap', 'revealing'].includes(a.phase));
    timer.hidden = !a?.deadline;
    if (!a) return;
    title.textContent =
      label(a.actor) + ' · ' + cards[a.card].name + (a.target != null ? ' → ' + label(a.target) : '');
    hud.dataset.color = cards[a.card].color;
    cancel.hidden = ok.hidden = !mine || a.phase !== 'choose';
    ok.disabled = target == null;
    ok.textContent = '确定';
    help.textContent =
      {
        choose: mine
          ? target == null
            ? '点击闪烁头像选择目标'
            : '选中 ' + label(target) + '，请确认'
          : '正在选择目标',
        pick: '正在挑选对方手牌',
        revealing: '正在随机选取手牌',
        delivery: '技能牌正在入槽',
        discard: '弃牌入河',
        give: '正在挑选交回的手牌',
        draw: a.card === 5 ? '正在选择河牌' : a.card === 4 ? '正在选择补摸位置' : '等待对方指定牌头补摸',
        select: '正在选择麻将牌',
        swap: '等待各家选牌　' + state.submitted?.length + ' / ' + a.targets.length,
        draft: '正在挑选技能牌',
        allin: '已锁定听口 · 自摸番数翻倍',
        query: '正在选择查询内容',
        report: '正在查看查询结果',
        head: '正在指定牌头',
        reorder: '正在调整牌墙顺序',
        stars: mine ? '已明置表层牌 · 仅你可见' : '正在查看牌墙表层',
        rules: '正在挑选全局效果',
      }[a.phase] || '牌桌暂锁';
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
    if (expired) {
      expireReveals(now);
      tactics.refreshTiles();
    }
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
  function showOutcome(outcome) {
    if (!outcome || outcome.actor === seat) return;
    const board = boards.querySelector('.score-card[data-seat="' + outcome.actor + '"]');
    if (!board) return;
    const rect = board.getBoundingClientRect();
    const tag = element(
      'span',
      'skillOutcome',
      document.body,
      outcome.cancelled ? '技能取消' : '技能发动完毕',
    );
    tag.classList.toggle('cancelled', outcome.cancelled);
    const w = tag.offsetWidth,
      h = tag.offsetHeight;
    let x = board.classList.contains('right') ? rect.left - w - 10 : rect.right + 10;
    let y = rect.top + (rect.height - h) / 2;
    if (x + w > innerWidth - 5 || x < 5) {
      x = rect.left + (rect.width - w) / 2;
      y = rect.bottom + 8;
    }
    tag.style.left = Math.max(4, Math.min(innerWidth - w - 4, x)) + 'px';
    tag.style.top = Math.min(innerHeight - h - 6, y) + 'px';
    tag.animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none', offset: 0.1 },
        { opacity: 1, offset: 0.57 },
        { opacity: 0, transform: 'translateY(-9px)' },
      ],
      { duration: 2200, fill: 'forwards' },
    ).onfinish = () => tag.remove();
  }
  function update(next, reset = false) {
    const prior = state;
    if (reset || next.active) wallGuardUntil = 0;
    else if (prior?.active?.phase === 'reorder' && prior.active.actor === seat)
      wallGuardUntil = performance.now() + 350;
    state = next;
    if (reset || next.active || next.result) {
      clearTimeout(resultTimer);
      result = null;
    }
    if (!reset && next.result?.actor === seat) {
      result = next.result;
      resultTimer = setTimeout(() => {
        result = null;
        renderHud();
      }, 3200);
    }
    if (reset) {
      lights.reset();
      document.querySelectorAll('.skillOutcome').forEach((tag) => tag.remove());
    } else showOutcome(next.outcome);
    lights.target(next.active || next.flash);
    if (next.active && modal.dataset.history) clearDetail();
    history.update(next);
    if (reset || next.active) hu.close();
    if (reset) {
      hover.hidden = true;
      book.close();
    }
    if (!next.active || reset) clearCast();
    const sample = next.now - performance.now();
    shift = reset || !prior ? sample : Math.max(shift, sample);
    if (reset) {
      ink.reset();
      clearDetail();
      burst.replaceChildren();
      nextExpiry = Infinity;
    }
    if (reset || prior?.epoch !== state.epoch) {
      if (prior?.active && !next.active) wallGuardUntil = Math.max(wallGuardUntil, performance.now() + 180);
      target = chosen = flash = null;
    }
    if (target != null && !state.active?.targets.includes(target)) target = null;
    if (state.active && (reset || prior?.active?.id !== state.active.id) && state.active.phase !== 'delivery')
      cast(state.active);
    if (next.flash) {
      flash = next.flash;
      if (!result)
        inform(
          label(flash.actor) +
            ' 对' +
            (seat === flash.target ? '你' : label(flash.target)) +
            '发动了「' +
            cards[flash.card].name +
            '」',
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
    if (next.active?.phase === 'delivery') {
      hover.hidden = true;
      if (next.active.actor === seat && modal.open) clearDetail();
    }
    delivery.prepare(next, reset);
    tactics.update(next, reset);
    renderCards(!reset && !prior?.dealt && state.dealt);
    decorate();
    delivery.start(next);
    renderHud();
  }
  function intercept(id) {
    if (document.body.classList.contains('casting')) return true;
    if (tactics.pick(id)) return true;
    const t = tiles().get(id);
    if (!canAccess(state, seat, t?.handSeat)) {
      inform(!state?.dealt ? '请先分发技能牌' : state.active ? '技能结算中' : '无法拾取其他玩家的手牌');
      return true;
    }
    return false;
  }
  return {
    update,
    available,
    decorate,
    intercept,
    announce,
    ink,
    wild: () => state?.wild || false,
    isAllin: () => !!state?.allin[seat],
    tableLocked: () => !!state?.active,
    historyHit: (ray) => !state?.active && history.hit(ray),
    selectOnly(id) {
      if (performance.now() < wallGuardUntil) return true;
      return state?.active ? intercept(id) : false;
    },
    cancelLocked: () => cancelLocked(state),
    frame: () => {
      if (nextExpiry !== Infinity) checkExpiry(nowServer());
      const a = state?.active || flash;
      const hover = project.hover(),
        t = tiles().get(hover);
      const valid =
        a &&
        ['select', 'draw', 'give', 'swap', 'head'].includes(a.phase) &&
        (a.phase === 'swap'
          ? a.targets.includes(seat) && !state.submitted.includes(seat)
          : a.phase === 'draw'
            ? a.drawer === seat
            : a.actor === seat) &&
        (a.phase === 'draw'
          ? a.card === 5
            ? t?.area === 'table'
            : t?.area === 'wall'
          : a.phase === 'head'
            ? t?.area === 'wall'
            : (t?.handSeat === seat && !(a.card === 15 && t.wild)) ||
              ([6, 14].includes(a.card) && t?.area === 'wall'));
      pulse(state, tiles(), nowServer(), reduced.matches);
      history.frame();
      lights(a, valid ? hover : null, tactics.selected());
      tactics.frame();
    },
    canDrop: (s) => canAccess(state, seat, s),
    epoch: () => state?.epoch,
  };
}
