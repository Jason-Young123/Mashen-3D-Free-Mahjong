export const QUICK_CHAT_PHRASES = ['大家好', '合作愉快', '稍等片刻，马上回来', '快点儿啊，我等到花儿都谢了'];
export const CHAT_TEXT_LIMIT = 200;
const CHAT_HISTORY_LIMIT = 100;
const CHAT_TIME_FORMAT = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function createTableChat({ scoreboard, effects, seatNames, mySeat, send, onOpen }) {
  const quickToggle = document.querySelector('#quickChatToggle');
  const quickPanel = document.querySelector('#quickChatPanel');
  const liveToggle = document.querySelector('#liveChatToggle');
  const unreadDot = document.querySelector('#liveChatUnread');
  const livePanel = document.querySelector('#liveChatPanel');
  const list = document.querySelector('#chatMessages');
  const empty = document.querySelector('#chatEmpty');
  const form = document.querySelector('#chatForm');
  const input = document.querySelector('#chatInput');
  const sendButton = document.querySelector('#chatSend');
  const utilities = document.querySelector('.bottom-utility-buttons');
  const actions = document.querySelector('.action-buttons');
  const bubbles = new Map();
  let enabled = true;
  let online = false;
  let liveExpanded = true;
  let unread = false;
  let composing = false;

  function scrollToNewest() {
    list.scrollTop = list.scrollHeight;
  }

  function updateViewport() {
    if (livePanel.hidden) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const keyboardOpen = document.activeElement === input && innerHeight - viewport.height > 80;
    livePanel.classList.toggle('keyboard-open', keyboardOpen);
    livePanel.style.setProperty('--live-chat-viewport-top', viewport.offsetTop + 'px');
    livePanel.style.setProperty('--live-chat-viewport-height', viewport.height + 'px');
  }

  function closeQuick(restoreFocus = false) {
    if (quickPanel.hidden) return;
    if (quickPanel.contains(document.activeElement)) document.activeElement.blur();
    quickPanel.hidden = true;
    quickToggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) quickToggle.focus({ preventScroll: true });
  }

  function dismissInteraction() {
    closeQuick();
    if (document.activeElement === input) input.blur();
  }

  function updateUnreadIndicator() {
    const showDot = online && enabled && !liveExpanded && unread;
    unreadDot.hidden = !showDot;
    liveToggle.setAttribute('aria-label', showDot ? '实时聊天，有新消息' : '实时聊天');
  }

  function syncVisibility() {
    const active = online && enabled;
    if (!active || !liveExpanded) {
      if (document.activeElement === input) input.blur();
    }
    if (!active) closeQuick();
    quickToggle.hidden = !active;
    liveToggle.hidden = !active;
    livePanel.hidden = !active || !liveExpanded;
    liveToggle.setAttribute('aria-expanded', String(!livePanel.hidden));
    if (!livePanel.hidden) unread = false;
    updateUnreadIndicator();
    updateViewport();
  }

  function setOnline(value) {
    online = value;
    syncVisibility();
  }

  function setEnabled(value) {
    enabled = value;
    if (!enabled) unread = false;
    syncVisibility();
    if (enabled) return;
    for (const bubble of bubbles.values()) bubble.remove();
    bubbles.clear();
  }

  function contains(target) {
    return quickToggle.contains(target) || quickPanel.contains(target) || liveToggle.contains(target) || livePanel.contains(target);
  }

  function placeBubble(seat, bubble) {
    const avatar = scoreboard.querySelector(`.score-card[data-seat="${seat}"] .avatar`);
    if (!avatar) return;
    const rect = avatar.getBoundingClientRect();
    const card = avatar.closest('.score-card');
    const cardRect = card.getBoundingClientRect();
    const gap = 6;
    let minLeft = gap;
    let right = innerWidth - gap;
    bubble.style.removeProperty('--quick-chat-width');
    if (card.classList.contains('bottom') && innerWidth <= 720) {
      const utilitiesRight = utilities.getBoundingClientRect().right;
      const actionsLeft = actions.getBoundingClientRect().left;
      const available = actionsLeft - utilitiesRight - gap * 2;
      if (available >= 70) {
        minLeft = utilitiesRight + gap;
        right = actionsLeft - gap;
        bubble.style.setProperty('--quick-chat-width', available + 'px');
      } else {
        right = actionsLeft - gap;
        bubble.style.setProperty('--quick-chat-width', Math.max(90, right - gap) + 'px');
      }
    }
    const maxLeft = right - bubble.offsetWidth;
    const maxTop = innerHeight - bubble.offsetHeight - gap;
    const left = rect.left + (rect.width - bubble.offsetWidth) / 2;
    let top = card.classList.contains('top') ? cardRect.bottom + gap : cardRect.top - bubble.offsetHeight - gap;
    if (card.classList.contains('bottom') && innerWidth <= 720 && minLeft === gap) {
      const controlsTop = Math.min(utilities.getBoundingClientRect().top, actions.getBoundingClientRect().top);
      top = Math.min(top, controlsTop - bubble.offsetHeight - gap);
    }
    bubble.style.left = `${Math.max(minLeft, Math.min(maxLeft, left))}px`;
    bubble.style.top = `${Math.max(gap, Math.min(maxTop, top))}px`;
  }

  function repositionBubbles() {
    for (const [seat, bubble] of bubbles) placeBubble(seat, bubble);
  }

  function showQuick({ seat, phrase }) {
    if (!enabled || !Number.isInteger(seat) || !seatNames[seat] || !QUICK_CHAT_PHRASES.includes(phrase)) return;
    const previous = bubbles.get(seat);
    if (previous) previous.remove();
    const bubble = document.createElement('div');
    bubble.className = 'quick-chat-bubble';
    bubble.textContent = phrase;
    effects.append(bubble);
    bubbles.set(seat, bubble);
    placeBubble(seat, bubble);
    setTimeout(() => {
      bubble.remove();
      if (bubbles.get(seat) === bubble) bubbles.delete(seat);
    }, 3000);
  }

  function addText({ seat, name, text, createdAt }) {
    if (!enabled) return;
    const ownMessage = seat === mySeat;
    const visible = !livePanel.hidden;
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight <= 20;
    const row = document.createElement('li');
    const author = document.createElement('span');
    author.className = 'chat-author';
    author.textContent = `${seatNames[seat]}位 · ${name}`;
    const body = document.createElement('span');
    body.className = 'chat-message';
    body.textContent = text;
    if (Number.isFinite(createdAt)) {
      const sentAt = new Date(createdAt);
      const time = document.createElement('time');
      time.className = 'chat-time';
      time.dateTime = sentAt.toISOString();
      time.title = sentAt.toLocaleString();
      time.textContent = CHAT_TIME_FORMAT.format(sentAt);
      row.append(time);
    }
    row.append(author, ' ', body);
    list.append(row);
    empty.hidden = true;
    while (list.childElementCount > CHAT_HISTORY_LIMIT) list.firstElementChild.remove();
    if (visible && (ownMessage || nearBottom)) scrollToNewest();
    if (!visible && !ownMessage) {
      unread = true;
      updateUnreadIndicator();
    }
  }

  for (const phrase of QUICK_CHAT_PHRASES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = phrase;
    button.addEventListener('click', (event) => {
      if (enabled && online && send({ type: 'CHAT_QUICK', phrase })) closeQuick(event.detail === 0);
    });
    quickPanel.append(button);
  }

  quickToggle.addEventListener('click', (event) => {
    if (!enabled || !online) return;
    if (!quickPanel.hidden) return closeQuick();
    quickPanel.hidden = false;
    onOpen(quickPanel.getBoundingClientRect());
    quickToggle.setAttribute('aria-expanded', 'true');
    if (event.detail === 0) quickPanel.firstElementChild.focus({ preventScroll: true });
  });
  liveToggle.addEventListener('click', () => {
    if (!enabled || !online) return;
    closeQuick();
    liveExpanded = !liveExpanded;
    syncVisibility();
    if (liveExpanded) scrollToNewest();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!quickToggle.contains(event.target) && !quickPanel.contains(event.target)) closeQuick();
  }, true);
  document.addEventListener('keydown', (event) => {
    if (!quickPanel.hidden && event.key === 'Escape' && !event.isComposing && !composing) closeQuick(true);
  });

  input.maxLength = CHAT_TEXT_LIMIT;
  input.addEventListener('input', () => { sendButton.disabled = !input.value.trim(); });
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || composing || event.keyCode === 229) return;
    event.preventDefault();
    form.requestSubmit();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!enabled || !online || composing || !text || !send({ type: 'CHAT_TEXT', text })) return;
    input.value = '';
    sendButton.disabled = true;
  });
  input.addEventListener('focus', updateViewport);
  input.addEventListener('blur', updateViewport);
  window.visualViewport?.addEventListener('resize', updateViewport);
  window.visualViewport?.addEventListener('scroll', updateViewport);
  window.addEventListener('resize', repositionBubbles);

  return { quickToggle, dismissInteraction, contains, addText, showQuick, repositionBubbles, setEnabled, setOnline };
}
