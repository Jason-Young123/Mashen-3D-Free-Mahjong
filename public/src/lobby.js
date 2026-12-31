const $ = (id) => document.getElementById(id);
const seatNames = ['东', '南', '西', '北'];
const seatBox = $('seats'),
  avatarBox = $('avatars'),
  nameInput = $('name'),
  enterButton = $('enter');
let selectedSeat = -1,
  selectedAvatar = '',
  seats = [],
  avatarChoices = [];
let room = null,
  page = 'home',
  busy = false,
  connected = false,
  creating = false;
const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
const ws = new WebSocket(`${protocol}//${location.host}/ws`);
const count = () => seats.filter(Boolean).length;
const full = () => !!room && count() >= room.capacity;
function show(id) {
  page = id;
  for (const section of ['home', 'setup', 'lookup', 'info', 'profile']) $(section).hidden = section !== id;
  updateEnter();
  if (id === 'lookup') $('code').focus();
  if (id === 'profile') nameInput.focus();
}
function status(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}
function updateEnter() {
  const blocked = busy || !connected;
  for (const id of ['create', 'join', 'submitCreate', 'find']) $(id).disabled = blocked;
  document.querySelectorAll('.back').forEach((b) => (b.disabled = busy));
  $('confirmRoom').disabled = blocked || full();
  enterButton.disabled =
    blocked ||
    !room ||
    full() ||
    !nameInput.value.trim() ||
    selectedSeat < 0 ||
    !!seats[selectedSeat] ||
    !selectedAvatar ||
    seats.some((p) => p?.avatar === selectedAvatar);
  if (!connected) return;
  if (busy) return status('正在处理…');
  if (full()) return status('房间已满，等待空位或返回大厅', true);
  status(
    {
      home: '2–4 人联机　·　自由牌桌',
      setup: '基础模式决定牌种，具体打法由牌友约定',
      lookup: '请与好友打开同一台服务器上的游戏',
      info: creating ? '将房间号分享给好友即可同桌' : '确认房间信息后选择头像和方位',
      profile: `已占用 ${count()} / ${room?.capacity} 位，灰色头像和方位已被选择`,
    }[page],
  );
}
function request(type, data) {
  if (busy || ws.readyState !== WebSocket.OPEN) return;
  busy = true;
  updateEnter();
  ws.send(JSON.stringify({ type, ...data }));
}
function lobby(data) {
  const first = !room;
  room = data.room;
  seats = data.seats;
  avatarChoices = data.avatars;
  if (seats[selectedSeat]) selectedSeat = -1;
  if (seats.some((p) => p?.avatar === selectedAvatar)) selectedAvatar = '';
  const standard = room.mode === 'standard';
  $('infoHeading').textContent = creating ? '房间已创建' : '确认房间信息';
  $('confirmRoom').textContent = creating ? '选择方位' : '确认加入';
  $('roomNumber').textContent = room.code;
  $('infoMode').textContent = standard ? '国标麻将 · 136 张' : '川麻 · 108 张';
  $('infoSkills').textContent = room.skills ? `开启 · 每家 ${room.initialCount} 张` : '关闭';
  $('infoCount').textContent = count() + ' / ' + room.capacity + ' 人';
  $('summary').textContent = [
    '房间 ' + room.code,
    standard ? '国标麻将' : '川麻',
    room.skills ? '技能牌 ' + room.initialCount + ' 张' : '普通局',
  ].join('　·　');
  renderSeats();
  renderAvatars();
  if (first) {
    busy = false;
    show('info');
  } else updateEnter();
}
ws.onopen = () => {
  connected = true;
  updateEnter();
};
ws.onclose = () => {
  connected = busy = false;
  updateEnter();
  status('连接已断开，请刷新页面重新连接', true);
};
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.type === 'LOBBY_STATE') {
    if (!room && !busy) return;
    if (!room || room.code === m.room.code) lobby(m);
  } else if (m.type === 'ROOM_ERROR') {
    busy = false;
    if (m.expired) {
      room = null;
      show('home');
    }
    updateEnter();
    status(m.message, true);
  } else if (m.type === 'RESERVED') {
    try {
      sessionStorage.setItem('mashen:seat:' + m.room.code, JSON.stringify({ ...m.profile, room: m.room }));
      location.replace('/game.html?room=' + m.room.code);
    } catch {
      busy = false;
      updateEnter();
      status('请允许浏览器使用会话存储后重试', true);
    }
  }
};
for (let n = 3; n <= 8; n++) {
  const label = document.createElement('label');
  label.innerHTML = `<input type="radio" name="initialCount" value="${n}" ${n === 6 ? 'checked' : ''}><span>${n}</span>`;
  $('numbers').append(label);
}
$('skills').onchange = () => ($('counts').hidden = !$('skills').checked);
$('create').onclick = () => show('setup');
$('join').onclick = () => show('lookup');
$('setup').onsubmit = (e) => {
  e.preventDefault();
  const data = new FormData(e.target);
  creating = true;
  request('ROOM_CREATE', {
    config: {
      mode: data.get('mode'),
      skills: $('skills').checked,
      capacity: Number(data.get('capacity')),
      initialCount: Number(data.get('initialCount')),
    },
  });
};
$('code').oninput = (e) => {
  e.target.value = e.target.value.replace(/[^0-9]/g, '');
};
$('lookup').onsubmit = (e) => {
  e.preventDefault();
  const code = $('code').value;
  if (!/^[0-9]{6}$/.test(code)) return status('请输入 6 位数字房间号', true);
  creating = false;
  request('ROOM_LOOKUP', { code });
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(room.code);
    status('房间号已复制');
  } catch {
    const r = document.createRange();
    r.selectNodeContents($('roomNumber'));
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    status('已选中房间号，请手动复制');
  }
};
$('confirmRoom').onclick = () => show('profile');
document.querySelectorAll('.back').forEach(
  (b) =>
    (b.onclick = () => {
      if (page === 'profile') return show('info');
      if (room && connected) ws.send(JSON.stringify({ type: 'ROOM_BACK' }));
      room = null;
      selectedSeat = -1;
      selectedAvatar = '';
      show('home');
    }),
);
nameInput.oninput = updateEnter;
$('profile').onsubmit = (e) => {
  e.preventDefault();
  if (enterButton.disabled) return;
  request('ROOM_RESERVE', {
    code: room.code,
    seat: selectedSeat,
    name: nameInput.value.trim(),
    avatar: selectedAvatar,
  });
};
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});

function renderSeats() {
  seatBox.replaceChildren();
  for (let seat = 0; seat < 4; seat++) {
    const player = seats[seat];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `seat${player ? ' taken' : ''}${selectedSeat === seat ? ' selected' : ''}`;
    button.disabled = !!player;
    const dir = document.createElement('div');
    dir.className = 'dir';
    dir.textContent = seatNames[seat];
    const who = document.createElement('div');
    who.className = 'who';
    who.textContent = player ? `${player.name}${player.connected ? ' · 在线' : ''}` : '空位';
    button.append(dir, who);
    button.addEventListener('click', () => {
      if (player) return;
      selectedSeat = selectedSeat === seat ? -1 : seat;
      renderSeats();
      updateEnter();
    });
    seatBox.append(button);
  }
}

function renderAvatars() {
  avatarBox.replaceChildren();
  const taken = new Set(seats.filter(Boolean).map((player) => player.avatar));
  for (const avatar of avatarChoices) {
    const button = document.createElement('button');
    const isTaken = taken.has(avatar);
    button.type = 'button';
    button.className = `avatar-option${selectedAvatar === avatar ? ' selected' : ''}${isTaken ? ' taken' : ''}`;
    button.textContent = avatar;
    button.disabled = isTaken;
    button.title = isTaken ? '已被其他玩家选择' : '选择此头像';
    button.addEventListener('click', () => {
      if (isTaken) return;
      selectedAvatar = selectedAvatar === avatar ? '' : avatar;
      renderAvatars();
      updateEnter();
    });
    avatarBox.append(button);
  }
}
