import { createMoves } from './public/assets/skills/moves.js';
import { isWinningHand } from './public/src/mahjong-wait.js';
import { wallPositions, wallTiles, confirmWall } from './public/src/wall-placement.js';
import { createSkills } from './public/assets/skills/round.js';
import { canMove, canAccess, riverTile, cancelLocked } from './public/assets/skills/catalog.js';
import crypto from 'node:crypto';
import { WebSocket } from 'ws';
import { CHAT_TEXT_LIMIT, QUICK_CHAT_PHRASES } from './public/src/table-chat.js';

import {
  TILE_H,
  TILE_D,
  TABLE_TOP,
  SEAT_YAW,
  handPosition,
  finiteTransform,
  validTablePoint,
  validTileFootprint,
  resolveTablePlacement,
  planTilePlacement,
} from './public/src/tile-placement.js';

const SEATS = ['东', '南', '西', '北'];
const TILE_HALF_D = TILE_D / 2;
const EMOJI_REACTIONS = new Set(['😄', '😍', '😉', '😭', '🤔', '🙄', '🤮', '🥵', '☠️', '👍', '👎', '🤏']);
const AVATARS = [
  '🐼',
  '🐻',
  '🐱',
  '🐸',
  '🦊',
  '🐯',
  '🐨',
  '🐵',
  '🐰',
  '🦁',
  '🐙',
  '🦉',
  '🐧',
  '🐹',
  '🦝',
  '🐮',
];

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function send(ws, message) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

export function createTable(config) {
  // Only seated sockets receive game state. Lobby subscribers get public seats only.
  const clients = new Set();
  const viewers = new Set();
  const reservations = new Map();
  const tokens = Array(4).fill(null);
  let lastUsed = Date.now();
  const players = [null, null, null, null];
  let hands = [[], [], [], []];
  let scores = [0, 0, 0, 0];
  let roundNumber = 1;
  let roundHistory = [];
  let pendingNextRound = null;
  let nextRoundProposalId = 0;
  let tableVersion = 1;
  let tiles = new Map();
  let dealerSeat = null;
  let diceTimer = null;
  let diceState = {
    rolling: false,
    values: [1, 1],
    targetValues: null,
    rollStartedAt: 0,
    rollEndsAt: 0,
    durationMs: 0,
    spin: [],
    rollId: 0,
  };
  let socialInteractionId = 0;
  let emojiReactionId = 0;

  const deckTypes = [];
  for (const type of ['wan', 'tong', 'tiao'])
    for (let value = 1; value <= 9; value++) deckTypes.push({ type, value });
  if (config.mode === 'standard')
    for (const value of ['東', '南', '西', '北', '中', '發', '白']) deckTypes.push({ type: 'feng', value });

  let grabSerial = 0;
  function restorePickups(onlySeat = null) {
    const held = [...tiles.values()].filter(
      (t) => t.heldBy != null && (onlySeat == null || t.heldBy === onlySeat),
    );
    held.sort((a, b) => b.grabOrigin.order - a.grabOrigin.order);
    const changed = [];
    for (const t of held) restoreGrabOriginState({ seat: t.heldBy }, t, changed);
    broadcastTiles([...new Set(changed)]);
  }
  function restoredHand(seat) {
    const ids = [...hands[seat]];
    for (const t of tiles.values()) if (t.grabOrigin?.handSeat === seat) ids.push(t.id);
    return ids;
  }

  const skills = createSkills({
    online: () => players.flatMap((p, i) => (p?.ws.readyState === WebSocket.OPEN ? [i] : [])),
    identity: (s) => s + ':' + players[s]?.sessionId,
    wall: (includeHeld) => wallTiles(tiles, includeHeld),
    covers: () =>
      [...tiles.values()].map((t) => t.grabOrigin ?? t).filter((t) => t.area === 'table' && t.layer > 0),
    enabled: config.skills,
    initialCount: config.initialCount,
    honors: config.mode === 'standard',
    testEast: config.skills && process.env.NODE_ENV === 'test' && process.env.MASHEN_TEST_EAST === '1',
    move: createMoves({
      board: () => tiles,
      hands: () => hands,
      layout: layoutHand,
      update: broadcastTiles,
      depart: (id) => skills.onPickup(id),
    }),
    privateTiles: (s, selected) =>
      send(players[s]?.ws, {
        type: 'TILES_UPDATE',
        tiles: selected.map((t) => serializeTile(t, s)),
        waitRemainingCounts: getWaitRemainingCounts(s),
      }),
    hand: (s) => hands[s],
    tile: (id) => tiles.get(id),
    shuffle,
    restore: restorePickups,
    restoredHand,
    restoredSize: (s) => restoredHand(s).length,
    publish: (s, msg) => send(players[s]?.ws, msg),
    updateTiles: broadcastTiles,
    notice: (s, message) => send(players[s]?.ws, { type: 'NOTICE', message }),
  });
  // Only the explicit reveal button lays hands flat.
  function revealHand(seat) {
    const handIds = [...hands[seat]];
    hands[seat] = [];
    const changed = [];
    for (const tileId of handIds) {
      const tile = tiles.get(tileId);
      if (!tile || tile.heldBy !== null || tile.area !== 'hand' || tile.handSeat !== seat) continue;
      tile.heldBy = null;
      tile.area = 'table';
      delete tile.allinDraw;
      tile.handSeat = null;
      tile.hiddenForSeat = null;
      tile.standing = false;
      tile.faceUp = true;
      tile.yaw = SEAT_YAW[seat];
      tile.layer = 0;
      tile.depthBias = 0;
      tile.position = { x: tile.position.x, y: TABLE_TOP + TILE_HALF_D, z: tile.position.z };
      delete tile.grabOrigin;
      tile.revision++;
      changed.push(tile);
    }
    for (const tile of changed) {
      const placement = resolveTablePlacement(tiles, tile.id, tile.position.x, tile.position.z, tile.yaw);
      tile.layer = placement.layer;
      tile.depthBias = placement.depthBias;
      tile.position.y = placement.y;
    }
    broadcastTiles(changed);
    send(players[seat].ws, { type: 'HAND_REVEALED', count: changed.length });
  }

  function createInitialTable() {
    skills.reset();
    if (diceTimer) clearTimeout(diceTimer);
    diceTimer = null;
    dealerSeat = null;
    diceState = {
      rolling: false,
      values: [1, 1],
      targetValues: null,
      rollStartedAt: 0,
      rollEndsAt: 0,
      durationMs: 0,
      spin: [],
      rollId: diceState.rollId + 1,
    };
    const deck = [];
    for (const tile of deckTypes) for (let n = 0; n < 4; n++) deck.push({ ...tile });
    shuffle(deck);
    // Keep the original slot IDs for snapping, stacking and skills in both modes.
    // Alternate 14 and 13 stacks, leaving extension slots at either end of each wall.
    const positions = wallPositions();
    const ids = positions.flatMap((_, i) => {
      if (config.mode === 'standard') return [i];
      const width = Math.floor(i / 34) % 2 ? 13 : 14;
      const first = Math.floor((17 - width) / 2);
      return i % 17 >= first && i % 17 < first + width ? [i] : [];
    });
    const next = new Map();
    for (let i = 0; i < deck.length; i++) {
      next.set(`tile-${String(i + 1).padStart(3, '0')}`, {
        id: `tile-${String(i + 1).padStart(3, '0')}`,
        ...deck[i],
        wallSlot: ids[i],
        position: positions[ids[i]].position,
        yaw: positions[ids[i]].yaw,
        layer: positions[ids[i]].layer,
        depthBias: 0,
        faceUp: false,
        standing: false,
        area: 'wall',
        handSeat: null,
        hiddenForSeat: null,
        heldBy: null,
        revision: 0,
      });
    }
    tiles = next;
    hands = [[], [], [], []];
    scores = [0, 0, 0, 0];
    tableVersion++;
  }

  function seatPlayers() {
    return players.map((p, seat) =>
      p ? { seat, name: p.name, avatar: p.avatar, connected: p.ws.readyState === WebSocket.OPEN } : null,
    );
  }

  function serializeTile(tile, viewerSeat) {
    const { grabOrigin, hiddenForSeat, originalValue, allinDraw, ...visible } = tile;
    if (grabOrigin) {
      visible.fromHand = grabOrigin.handSeat;
      if (riverTile(grabOrigin)) visible.fromRiver = true;
      if (grabOrigin.area === 'wall') visible.fromWall = grabOrigin.layer;
      if (grabOrigin.area === 'wall' || grabOrigin.area === 'table') {
        const { area, position, yaw, layer, standing, faceUp } = grabOrigin;
        visible.stackOrigin = { area, position, yaw, layer, standing, faceUp };
      }
    }
    const owner = tile.handSeat ?? grabOrigin?.handSeat;
    if (owner != null && skills.state.allin[owner]) {
      delete visible.openUntil;
      delete visible.openSeat;
      return { ...visible, allin: true, crystal: true, concealed: false };
    }
    const permanent = tile.publicFace || (tile.area === 'wall' && skills.exposed(tile.id, viewerSeat));
    const concealed =
      (tile.area === 'wall' && !tile.faceUp) ||
      (Number.isInteger(tile.hiddenForSeat) && tile.hiddenForSeat !== viewerSeat) ||
      (tile.area === 'held' && Number.isInteger(tile.heldBy) && tile.heldBy !== viewerSeat) ||
      (tile.area === 'hand' && tile.standing && tile.handSeat !== viewerSeat);
    // Supply a viewer-specific fallback for local expiry, even if the next
    // broadcast is delayed. Public and private permanent reveals take priority.
    if (tile.openUntil > Date.now()) {
      return {
        ...visible,
        concealed: false,
        crystal: true,
        afterReveal: { crystal: !!permanent, concealed: !permanent && concealed },
      };
    }
    delete visible.openUntil;
    delete visible.openSeat;
    if (permanent) return { ...visible, concealed: false, crystal: true };
    if (concealed) delete visible.wild;
    if (concealed) return { ...visible, type: 'unknown', value: '?', concealed: true };
    return { ...visible, concealed: false };
  }

  function waitTileIndex(tile) {
    if (tile.wild) tile = { ...tile, value: tile.originalValue };
    const value = Number(tile.value);
    if (tile.type === 'tiao' && Number.isInteger(value) && value >= 1 && value <= 9) return value - 1;
    if (tile.type === 'tong' && Number.isInteger(value) && value >= 1 && value <= 9) return value + 8;
    if (tile.type === 'wan' && Number.isInteger(value) && value >= 1 && value <= 9) return value + 17;
    if (tile.type === 'feng') {
      const honors = ['東', '南', '西', '北', '中', '發', '白'];
      const index = honors.indexOf(String(tile.value));
      if (index >= 0) return index + 27;
    }
    return -1;
  }

  function getWaitRemainingCounts(viewerSeat) {
    const counts = Array(34).fill(0);
    for (const tile of tiles.values()) {
      if (
        skills.state.allin[tile.handSeat ?? tile.grabOrigin?.handSeat] ||
        tile.publicFace ||
        tile.openUntil > Date.now() ||
        skills.exposed(tile.id, viewerSeat)
      )
        continue;
      const faceDown = tile.faceUp === false && tile.area !== 'hand' && tile.area !== 'held';
      const opponentHand =
        tile.area === 'hand' &&
        tile.standing &&
        Number.isInteger(tile.handSeat) &&
        tile.handSeat !== viewerSeat;
      const opponentHeld =
        tile.area === 'held' && Number.isInteger(tile.heldBy) && tile.heldBy !== viewerSeat;
      if (!faceDown && !opponentHand && !opponentHeld) continue;
      const index = waitTileIndex(tile);
      if (index >= 0) counts[index]++;
    }
    return counts;
  }

  function tableSnapshot(viewerSeat) {
    return {
      type: 'TABLE_STATE',
      room: config,
      tableVersion,
      skills: skills.snapshot(viewerSeat),
      waitRemainingCounts: getWaitRemainingCounts(viewerSeat),
      tiles: [...tiles.values()].map((tile) => serializeTile(tile, viewerSeat)),
      hands,
      scores,
      roundNumber,
      roundHistory,
      players: seatPlayers(),
      dealerSeat,
      diceState,
    };
  }

  function broadcastTableState() {
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN && Number.isInteger(ws.seat)) send(ws, tableSnapshot(ws.seat));
    }
  }

  function broadcast(message, predicate = () => true) {
    const data = JSON.stringify(message);
    for (const ws of clients) if (ws.readyState === WebSocket.OPEN && predicate(ws)) ws.send(data);
  }

  function lobby() {
    const seats = seatPlayers();
    for (const [seat, r] of reservations) {
      seats[seat] = { seat, name: '入座中', avatar: r.avatar, connected: false };
    }
    return { type: 'LOBBY_STATE', room: config, seats, avatars: AVATARS };
  }

  function broadcastLobby() {
    const snapshot = lobby();
    for (const ws of viewers) send(ws, snapshot);
  }

  function full() {
    return players.filter(Boolean).length + reservations.size >= config.capacity;
  }

  // Hold the chosen seat while the browser navigates and initializes WebGL.
  function reserve(ws, message) {
    const error = (message) => send(ws, { type: 'ROOM_ERROR', message });
    const { seat, avatar } = message;
    if (full()) return error('房间已满');
    if (!Number.isInteger(seat) || seat < 0 || seat > 3 || players[seat] || reservations.has(seat))
      return error('该方位已被选择，请换一个方位');
    if (!AVATARS.includes(avatar) || lobby().seats.some((p) => p?.avatar === avatar))
      return error('请重新选择头像');
    if (typeof message.name !== 'string' || !message.name.trim()) return error('请填写昵称');
    if ([...reservations.values()].some((r) => r.ws === ws)) return error('正在入座');
    const sessionId = crypto.randomUUID();
    const profile = { seat, avatar, name: sanitizeName(message.name), sessionId };
    const timer = setTimeout(() => {
      reservations.delete(seat);
      broadcastLobby();
    }, 45000).unref();
    reservations.set(seat, { ...profile, timer, ws });
    // A slow loader can still join after the hold expires if nothing was taken.
    // A subsequent reservation immediately replaces the old credential.
    tokens[seat] = profile;
    lastUsed = Date.now();
    send(ws, { type: 'RESERVED', profile, room: config });
    broadcastLobby();
  }

  function broadcastPlayers() {
    broadcast({ type: 'PLAYERS', players: seatPlayers() }, (ws) => Number.isInteger(ws.seat));
  }

  function isSeated(ws) {
    return players[ws.seat]?.ws === ws;
  }

  function cancelNextRound(seat, reason) {
    if (!pendingNextRound) return;
    const { id } = pendingNextRound;
    pendingNextRound = null;
    broadcast(
      { type: 'NEXT_ROUND_CANCELLED', proposalId: id, seat, name: players[seat].name, reason },
      isSeated,
    );
  }

  function nextRoundProgress() {
    const { id, requesterSeat, requesterName, approvals, members, change } = pendingNextRound;
    broadcast(
      {
        type: 'NEXT_ROUND_PROGRESS',
        proposalId: id,
        requesterSeat,
        requesterName,
        approvals: [...approvals],
        required: members.size,
        change,
      },
      isSeated,
    );
  }

  function noteNextRoundPlayerChange(player, reason) {
    if (!pendingNextRound) return;
    if (!players.some((member) => member?.ws.readyState === WebSocket.OPEN)) {
      pendingNextRound = null;
      return;
    }
    pendingNextRound.change = { seat: player.seat, name: player.name, reason };
    nextRoundProgress();
  }

  function completeNextRound() {
    const { members } = pendingNextRound;
    // A socket may start closing before its close event updates the proposal.
    if ([...members.values()].some((ws) => !isSeated(ws) || ws.readyState !== WebSocket.OPEN)) return;
    const completedScores = [...scores];
    const previousTotals = roundHistory.length
      ? [...roundHistory[roundHistory.length - 1].totals]
      : [0, 0, 0, 0];
    const totals = previousTotals.map((total, seat) => total + completedScores[seat]);
    roundHistory.push({ round: roundNumber, scores: completedScores, totals });
    roundNumber++;
    pendingNextRound = null;
    createInitialTable();
    broadcast({ type: 'NEXT_ROUND_DONE', roundNumber, roundHistory, scores }, isSeated);
    broadcastTableState();
  }

  function broadcastTiles(updated) {
    if (!updated.length) return;
    for (const ws of clients) {
      if (ws.readyState !== WebSocket.OPEN || !Number.isInteger(ws.seat)) continue;
      send(ws, {
        type: 'TILES_UPDATE',
        tiles: updated.map((tile) => serializeTile(tile, ws.seat)),
        waitRemainingCounts: getWaitRemainingCounts(ws.seat),
      });
    }
  }

  function broadcastTileMotion(updated, sender) {
    if (!updated.length) return;
    for (const ws of clients) {
      if (ws === sender || ws.readyState !== WebSocket.OPEN || !Number.isInteger(ws.seat)) continue;
      send(ws, {
        type: 'TILE_MOTION',
        tiles: updated.map((tile) => ({
          tileId: tile.id,
          position: tile.position,
          yaw: tile.yaw,
          faceUp: tile.faceUp,
          standing: tile.standing,
          revision: tile.revision,
        })),
      });
    }
  }

  function sanitizeName(value) {
    return (
      String(value ?? '玩家')
        .replace(/[\u0000-\u001f\u007f<>]/g, '')
        .trim()
        .slice(0, 12) || '玩家'
    );
  }

  function layoutHand(seat, changed) {
    const list = hands[seat];
    for (let i = 0; i < list.length; i++) {
      const tile = tiles.get(list[i]);
      if (!tile) continue;
      tile.position = handPosition(seat, i, list.length);
      tile.yaw = SEAT_YAW[seat];
      tile.layer = 0;
      tile.depthBias = 0;
      tile.standing = true;
      tile.area = 'hand';
      tile.handSeat = seat;
      tile.hiddenForSeat = seat;
      tile.revision++;
      changed.push(tile);
    }
  }

  function removeFromHand(tile, changed) {
    if (tile.handSeat === null || tile.handSeat === undefined) return;
    const seat = tile.handSeat;
    const index = hands[seat].indexOf(tile.id);
    if (index >= 0) hands[seat].splice(index, 1);
    tile.hiddenForSeat = seat;
    tile.handSeat = null;
    layoutHand(seat, changed);
  }

  function restoreGrabOriginState(ws, tile, changed) {
    const origin = tile.grabOrigin;
    if (!origin || tile.heldBy !== ws.seat) return false;
    tile.heldBy = null;
    tile.area = origin.area;
    tile.handSeat = origin.handSeat;
    tile.position = { ...origin.position };
    tile.yaw = origin.yaw;
    tile.faceUp = origin.faceUp;
    tile.standing = origin.standing;
    tile.layer = origin.layer || 0;
    tile.depthBias = origin.depthBias || 0;
    tile.hiddenForSeat = origin.hiddenForSeat ?? null;
    delete tile.grabOrigin;
    tile.revision++;
    if (origin.area === 'hand' && Number.isInteger(origin.handSeat)) {
      const list = hands[origin.handSeat];
      const index = Math.max(0, Math.min(list.length, origin.handIndex));
      list.splice(index, 0, tile.id);
      layoutHand(origin.handSeat, changed);
    } else changed.push(tile);
    return true;
  }

  function restoreGrabOrigin(ws, tile) {
    const changed = [];
    if (!restoreGrabOriginState(ws, tile, changed)) return false;
    broadcastTiles(changed);
    send(ws, { type: 'CANCEL_OK', tileId: tile.id });
    return true;
  }

  function restoreGrabOrigins(ws, tileIds) {
    const changed = [],
      restored = [];
    // Reverse order restores the original order when several cards were picked from one hand.
    for (const tileId of [...tileIds].reverse()) {
      const tile = tiles.get(String(tileId));
      if (tile && restoreGrabOriginState(ws, tile, changed)) restored.push(tile.id);
    }
    if (changed.length) broadcastTiles(changed);
    send(ws, { type: 'CANCELS_OK', tileIds: restored });
    return restored;
  }

  function handleMessage(ws, message) {
    if (!message || typeof message.type !== 'string') return;
    if (message.type === 'JOIN') {
      const { seat, sessionId } = message;
      const fail = (message) => send(ws, { type: 'ERROR', message });
      if (!Number.isInteger(seat) || seat < 0 || seat > 3 || !sessionId || isSeated(ws))
        return fail('请返回大厅重新选座');
      const pending = reservations.get(seat);
      const profile = pending || tokens[seat];
      if (!profile || profile.sessionId !== sessionId) return fail('入座信息已失效，请重新加入房间');
      const current = players[seat];
      if (!current && !pending && full()) return fail('房间已满');
      const { avatar, name } = profile;
      if (lobby().seats.some((p, i) => i !== seat && p?.avatar === avatar))
        return fail('头像已被占用，请重新加入房间');
      if (pending) {
        clearTimeout(pending.timer);
        reservations.delete(seat);
      }
      if (current) {
        restorePickups(seat);
        clients.delete(current.ws);
        current.ws.close(4001, 'replaced');
      }
      ws.seat = seat;
      clients.add(ws);
      players[seat] = { seat, name, avatar, sessionId, ws };
      send(ws, { type: 'JOIN_OK', seat, snapshot: tableSnapshot(seat) });
      broadcastPlayers();
      broadcastLobby();
      skills.refresh();
      if (current?.ws !== ws) noteNextRoundPlayerChange(players[seat], current ? 'reconnected' : 'joined');
      return;
    }

    const seat = ws.seat;
    if (!isSeated(ws)) return;

    if (message.type === 'LEAVE') {
      tokens[seat] = null;
      disconnect(ws, 'left');
      send(ws, { type: 'LEAVE_OK' });
      return;
    }

    const reject = (messageText) =>
      send(ws, {
        type: 'ACTION_REJECTED',
        action: message.type,
        tileId: message.tileId,
        message: messageText,
      });
    if (
      skills.state.active &&
      ['PLAYER_ACTION', 'TOGGLE_DEALER', 'ROLL_DICE', 'NEXT_ROUND_REQUEST', 'NEXT_ROUND_CONFIRM'].includes(
        message.type,
      )
    )
      return reject('请等待技能完成');
    if (pendingNextRound && message.type === 'SKILL_PLAY') return reject('请先完成下一局表决');
    if (message.type === 'NEXT_ROUND_REQUEST') {
      if (pendingNextRound) return send(ws, { type: 'NOTICE', message: '已有下一局申请正在等待确认' });
      const online = players.filter((player) => player?.ws.readyState === WebSocket.OPEN);
      const members = new Map(online.map((player) => [player.seat, player.ws]));
      if (!members.has(seat)) return;
      pendingNextRound = {
        id: ++nextRoundProposalId,
        requesterSeat: seat,
        requesterName: players[seat].name,
        members,
        approvals: new Set(members.size === 1 ? [] : [seat]),
        change: null,
      };
      nextRoundProgress();
      return;
    }

    if (message.type === 'NEXT_ROUND_CONFIRM') {
      if (!pendingNextRound || Number(message.proposalId) !== pendingNextRound.id) return;
      if (pendingNextRound.change || pendingNextRound.members.get(seat) !== ws) return;
      pendingNextRound.approvals.add(seat);
      if (pendingNextRound.approvals.size === pendingNextRound.members.size) completeNextRound();
      else nextRoundProgress();
      return;
    }

    if (message.type === 'NEXT_ROUND_CANCEL') {
      if (!pendingNextRound || Number(message.proposalId) !== pendingNextRound.id) return;
      const { change, requesterSeat, members } = pendingNextRound;
      if (!change && members.get(seat) !== ws) return;
      cancelNextRound(
        seat,
        change ? 'membership_changed' : seat === requesterSeat ? 'withdrawn' : 'rejected',
      );
      return;
    }

    if (message.type.startsWith('SKILL_')) return skills.handle(seat, message);
    if (
      ['SORT_HAND', 'SHUFFLE_HAND', 'REVEAL_HAND'].includes(message.type) &&
      (skills.state.active || (message.epoch != null && message.epoch !== skills.state.epoch))
    )
      return reject('技能结算期间不能明牌、理牌或打乱');
    if (cancelLocked(skills.state) && ['CANCEL_GRAB', 'CANCEL_GRABS'].includes(message.type))
      return reject('该技能结束前不能撤销拾取');
    if (
      [
        'GRAB_TILE',
        'RELEASE_TILE',
        'RELEASE_TILES',
        'MOVE_TILE',
        'MOVE_TILES',
        'REVEAL_HAND',
        'CANCEL_GRABS',
        'CANCEL_GRAB',
      ].includes(message.type)
    ) {
      if (!canMove(skills.state, seat) || (message.epoch != null && message.epoch !== skills.state.epoch)) {
        if (!message.type.startsWith('MOVE_'))
          reject(skills.state.dealt ? '技能阶段已切换，暂时无法操作' : '请先分发技能牌');
        return;
      }
    }
    if (message.type === 'GRAB_TILE') {
      const tile = tiles.get(String(message.tileId));
      if (!tile || tile.heldBy !== null)
        return send(ws, {
          type: 'ACTION_REJECTED',
          action: 'GRAB_TILE',
          tileId: String(message.tileId),
          message: '这张牌正在被其他玩家操作或不存在',
        });
      if (!canAccess(skills.state, seat, tile.handSeat)) return reject('无法拾取其他玩家的手牌');
      if (
        tile.handSeat === seat &&
        skills.state.allin[seat] &&
        (hands[seat].length % 3 !== 2 || (!tile.allinDraw && hands[seat].some((k) => tiles.get(k).allinDraw)))
      )
        return reject('allin 已锁定听口，只能摸打或明牌');
      const heldCount = [...tiles.values()].filter((item) => item.heldBy === seat).length;
      if (heldCount >= 4)
        return send(ws, {
          type: 'ACTION_REJECTED',
          action: 'GRAB_TILE',
          tileId: tile.id,
          message: '最多同时拾取 4 张牌',
        });
      const handIndex = Number.isInteger(tile.handSeat) ? hands[tile.handSeat].indexOf(tile.id) : -1;
      skills.onPickup(tile.id);
      tile.grabOrigin = {
        order: ++grabSerial,
        position: { ...tile.position },
        yaw: tile.yaw,
        faceUp: tile.faceUp,
        standing: tile.standing,
        area: tile.area,
        handSeat: tile.handSeat,
        handIndex,
        layer: tile.layer || 0,
        depthBias: tile.depthBias || 0,
        hiddenForSeat: tile.hiddenForSeat ?? null,
      };
      const changed = [];
      removeFromHand(tile, changed);
      tile.faceUp = true;
      tile.hiddenForSeat = null;
      tile.heldBy = seat;
      tile.area = 'held';
      tile.handSeat = null;
      tile.standing = true;
      tile.layer = 0;
      tile.depthBias = 0;
      // Keep the tile at its actual pickup location. Moving it to a fixed hand
      // anchor here creates an intermediate server state that remote clients
      // briefly render before the owner's first MOVE_TILE update arrives.
      tile.position = { x: tile.position.x, y: TABLE_TOP + TILE_H / 2, z: tile.position.z };
      tile.yaw = SEAT_YAW[seat];
      tile.revision++;
      changed.push(tile);
      broadcastTiles(changed);
      send(ws, { type: 'GRAB_OK', tileId: tile.id });
      return;
    }

    if (message.type === 'CANCEL_GRAB') {
      const tile = tiles.get(String(message.tileId));
      if (tile && tile.heldBy === seat) restoreGrabOrigin(ws, tile);
      return;
    }

    if (message.type === 'CANCEL_GRABS') {
      const tileIds = Array.isArray(message.tileIds)
        ? [...new Set(message.tileIds.map(String))].slice(0, 4)
        : [];
      if (tileIds.length) restoreGrabOrigins(ws, tileIds);
      return;
    }

    if (message.type === 'MOVE_TILES') {
      const items = Array.isArray(message.tiles) ? message.tiles : [];
      if (!items.length || items.length > 4) return;
      const changed = [],
        seen = new Set();
      for (const item of items) {
        const tileId = String(item.tileId || '');
        const tile = tiles.get(tileId);
        if (
          !tile ||
          seen.has(tileId) ||
          tile.heldBy !== seat ||
          !finiteTransform(item) ||
          !validTileFootprint(item.position.x, item.position.z, item.yaw, true)
        )
          return;
        seen.add(tileId);
        changed.push({ tile, item });
      }
      for (const { tile, item } of changed) {
        tile.position = { x: item.position.x, y: TABLE_TOP + TILE_H / 2, z: item.position.z };
        tile.yaw = item.yaw;
        tile.faceUp = !!item.faceUp;
        tile.standing = true;
        tile.revision++;
      }
      broadcastTileMotion(
        changed.map(({ tile }) => tile),
        ws,
      );
      return;
    }

    if (message.type === 'MOVE_TILE') {
      const tile = tiles.get(String(message.tileId));
      if (!tile || tile.heldBy !== seat || !finiteTransform(message)) return;
      tile.position = { x: message.position.x, y: TABLE_TOP + TILE_H / 2, z: message.position.z };
      tile.yaw = message.yaw;
      tile.faceUp = !!message.faceUp;
      tile.standing = true;
      tile.revision++;
      broadcastTileMotion([tile], ws);
      return;
    }

    if (message.type === 'RELEASE_TILE' || message.type === 'RELEASE_TILES') {
      const grouped = message.type === 'RELEASE_TILES';
      const items = grouped ? (Array.isArray(message.tiles) ? message.tiles : []) : [message];
      const anchor = grouped ? message.anchor || {} : message.position;
      if (grouped && (items.length < 2 || items.length > 4 || !validTablePoint(anchor.x, anchor.z))) return;

      const prepared = [],
        seen = new Set();
      for (const item of items) {
        const tileId = String(item?.tileId || '');
        const tile = tiles.get(tileId);
        if (!tile || seen.has(tileId) || tile.heldBy !== seat || !finiteTransform(item)) return;
        seen.add(tileId);
        prepared.push(tile);
      }

      // Only an explicit dashed preview can request a wall return. Recheck the
      // entire group on the current board before mutating even one tile.
      const plan =
        message.wallSlots !== undefined
          ? confirmWall(tiles, items, message.wallSlots)
          : planTilePlacement(
              tiles,
              hands.map((hand) => hand.length),
              anchor,
              items,
            );
      if (!plan) return reject('牌墙空位已变化，请重新对准虚线框');
      if (plan.error) return send(ws, { type: 'ACTION_REJECTED', action: message.type, message: plan.error });
      if (!canAccess(skills.state, seat, plan.handSeat)) return reject('无法向其他玩家的手牌区插牌');
      const inHand = plan.handSeat >= 0;
      if (inHand && skills.state.allin[seat]) {
        const prospective = hands[seat].map((id) => tiles.get(id)).concat(prepared);
        if (
          prepared.length !== 1 ||
          prepared[0].wild ||
          (!isWinningHand(prospective) && prepared[0].grabOrigin?.handSeat !== seat)
        )
          return reject('allin 已锁定听口，请直接打出摸到的牌');
      }
      // Relocating a marked tile isn't a fresh discard. Only a new ordinary
      // discard may end the current protection against calling a win.
      const discarded =
        !inHand && !plan.wallSlots && items.some((item, i) => item.faceUp && !prepared[i].safeDiscard);
      for (const [index, tile] of prepared.entries()) {
        Object.assign(tile, plan.placements[index], {
          heldBy: null,
          area: inHand ? 'hand' : plan.wallSlots ? 'wall' : 'table',
          handSeat: inHand ? plan.handSeat : null,
          hiddenForSeat: inHand ? plan.handSeat : null,
        });
        if (!inHand) delete tile.allinDraw;
        else if (skills.state.allin[seat] && tile.grabOrigin?.handSeat !== seat) tile.allinDraw = true;
        if (inHand) delete tile.safeDiscard;
        if (!tile.safeDiscard) {
          delete tile.riverSeat;
          if (discarded && tile.faceUp) tile.riverSeat = seat;
        }
        if (!plan.wallSlots) delete tile.wallSlot;
        delete tile.grabOrigin;
        if (!inHand || grouped) tile.revision++;
      }
      const changed = [...prepared];
      if (inHand) {
        hands[plan.handSeat].splice(plan.handIndex, 0, ...prepared.map((tile) => tile.id));
        layoutHand(plan.handSeat, changed);
      }
      broadcastTiles(changed);
      if (discarded) skills.discard();
      return;
    }

    if (message.type === 'REVEAL_HAND') return revealHand(seat);

    if (message.type === 'SHUFFLE_HAND') {
      const list = hands[seat];
      const order = list.join();
      shuffle(list);
      if (list.length > 1 && order === list.join()) list.push(list.shift());
      const changed = [];
      layoutHand(seat, changed);
      broadcastTiles(changed);
      return send(ws, { type: 'NOTICE', message: list.length > 1 ? '已打乱手牌' : '至少需要两张手牌' });
    }
    if (message.type === 'SORT_HAND') {
      const list = hands[seat];
      if (!list.length) return send(ws, { type: 'HAND_SORTED', count: 0 });
      const suitOrder = { tiao: 0, tong: 1, wan: 2, feng: 3 };
      const honorOrder = ['東', '南', '西', '北', '中', '發', '白'];
      list.sort((leftId, rightId) => {
        const left = tiles.get(leftId),
          right = tiles.get(rightId);
        if (!left || !right) return left ? -1 : right ? 1 : 0;
        const leftOrder = suitOrder[left.type] ?? 99,
          rightOrder = suitOrder[right.type] ?? 99;
        if (leftOrder !== rightOrder) return leftOrder - rightOrder;
        if (left.wild || right.wild) return Number(!!left.wild) - Number(!!right.wild);
        if (left.type === 'feng') return honorOrder.indexOf(left.value) - honorOrder.indexOf(right.value);
        return Number(left.value) - Number(right.value);
      });
      const changed = [];
      layoutHand(seat, changed);
      broadcastTiles(changed);
      send(ws, { type: 'HAND_SORTED', count: list.length });
      return;
    }

    if (message.type === 'SCORE_CHANGE') {
      const mode = String(message.mode || ''),
        value = Number(message.value);
      if (!['delta', 'set'].includes(mode) || !Number.isSafeInteger(value) || Math.abs(value) > 100000)
        return send(ws, { type: 'NOTICE', message: '请输入 -100000 至 100000 的整数' });
      const previous = scores[seat];
      const next = mode === 'delta' ? previous + value : value;
      if (!Number.isSafeInteger(next)) return send(ws, { type: 'NOTICE', message: '分数超出有效范围' });
      const delta = next - previous;
      scores[seat] = next;
      broadcast({ type: 'SCORES_UPDATE', scores, roundNumber, roundHistory, changedSeat: seat, delta, mode });
      return;
    }

    if (message.type === 'SCORE_DELTA') {
      const targetSeat = Number(message.seat),
        delta = Number(message.delta);
      if (targetSeat !== seat || !Number.isSafeInteger(delta) || Math.abs(delta) > 100000) return;
      const next = scores[seat] + delta;
      if (!Number.isSafeInteger(next)) return;
      scores[seat] = next;
      broadcast({
        type: 'SCORES_UPDATE',
        scores,
        roundNumber,
        roundHistory,
        changedSeat: seat,
        delta,
        mode: 'delta',
      });
      return;
    }

    if (message.type === 'TOGGLE_DEALER') {
      const targetSeat = Number(message.seat);
      if (!Number.isInteger(targetSeat) || targetSeat < 0 || targetSeat > 3) return;
      dealerSeat = dealerSeat === targetSeat ? null : targetSeat;
      broadcast({ type: 'DEALER_UPDATE', dealerSeat });
      return;
    }

    if (message.type === 'ROLL_DICE') {
      if (diceState.rolling) return;
      const durationMs = 2200 + crypto.randomInt(0, 1201);
      const values = [crypto.randomInt(1, 7), crypto.randomInt(1, 7)];
      const spin = Array.from({ length: 2 }, () => ({
        x: 8 + crypto.randomInt(0, 10),
        y: 7 + crypto.randomInt(0, 10),
        z: 9 + crypto.randomInt(0, 10),
        phase: crypto.randomInt(0, 628) / 100,
      }));
      const rollId = diceState.rollId + 1,
        rollStartedAt = Date.now();
      diceState = {
        rolling: true,
        values: diceState.values,
        targetValues: values,
        rollStartedAt,
        rollEndsAt: rollStartedAt + durationMs,
        durationMs,
        spin,
        rollId,
      };
      broadcast({ type: 'DICE_ROLL_START', rollId, durationMs, rollStartedAt, spin, values });
      diceTimer = setTimeout(() => {
        diceState = {
          rolling: false,
          values,
          targetValues: null,
          rollStartedAt: 0,
          rollEndsAt: 0,
          durationMs: 0,
          spin: [],
          rollId,
        };
        diceTimer = null;
        broadcast({ type: 'DICE_ROLL_END', rollId, values });
      }, durationMs);
      return;
    }

    if (message.type === 'PLAYER_ACTION') {
      const action = String(message.action || '');
      if (!['chi', 'penggang', 'hu'].includes(action)) return;
      if (action === 'hu') {
        if (!message.selfDraw && (skills.state.safe || skills.state.effect === 9))
          return reject('当前只能自摸，技能丢弃的牌不可点炮');
      } else if (skills.state.allin[seat]) return reject('allin 状态不可改变听口');
      broadcast({
        type: 'PLAYER_ACTION',
        seat,
        action: action === 'hu' && message.selfDraw ? (skills.state.allin[seat] ? 'double' : 'self') : action,
      });
      return;
    }

    if (message.type === 'SOCIAL_INTERACTION') {
      const targetSeat = Number(message.targetSeat),
        item = String(message.item || '');
      if (
        !Number.isInteger(targetSeat) ||
        targetSeat < 0 ||
        targetSeat > 3 ||
        targetSeat === seat ||
        !['flower', 'heart', 'rock', 'egg'].includes(item)
      )
        return;
      const target = players[targetSeat];
      if (!target || target.ws.readyState !== WebSocket.OPEN)
        return send(ws, { type: 'NOTICE', message: '目标玩家当前不在线' });
      const now = Date.now();
      ws.socialMessageTimes = (ws.socialMessageTimes || []).filter((time) => now - time < 1000);
      if (ws.socialMessageTimes.length >= 15)
        return send(ws, { type: 'NOTICE', message: '互动太频繁，请稍后再试' });
      ws.socialMessageTimes.push(now);
      broadcast(
        {
          type: 'SOCIAL_INTERACTION',
          id: ++socialInteractionId,
          fromSeat: seat,
          targetSeat,
          item,
          createdAt: now,
        },
        (client) => Number.isInteger(client.seat),
      );
      return;
    }

    if (message.type === 'EMOJI_REACTION') {
      const emoji = String(message.emoji || '');
      if (!EMOJI_REACTIONS.has(emoji)) return;
      const now = Date.now();
      ws.emojiReactionTimes = (ws.emojiReactionTimes || []).filter((time) => now - time < 1000);
      if (ws.emojiReactionTimes.length >= 12)
        return send(ws, { type: 'NOTICE', message: '表情发送太频繁，请稍后再试' });
      ws.emojiReactionTimes.push(now);
      broadcast({ type: 'EMOJI_REACTION', id: ++emojiReactionId, seat, emoji, createdAt: now }, (client) =>
        Number.isInteger(client.seat),
      );
      return;
    }
    if (message.type === 'CHAT_QUICK' || message.type === 'CHAT_TEXT') {
      const quick = message.type === 'CHAT_QUICK';
      const value = quick ? message.phrase : message.text;
      if (typeof value !== 'string') return;
      const text = value.trim();
      if (!text || text.length > CHAT_TEXT_LIMIT || (quick && !QUICK_CHAT_PHRASES.includes(text))) return;

      const now = Date.now();
      ws.chatMessageTimes = (ws.chatMessageTimes || []).filter((time) => now - time < 5000);
      if (ws.chatMessageTimes.length >= 5)
        return send(ws, { type: 'NOTICE', message: '聊天发送太频繁，请稍后再试' });
      ws.chatMessageTimes.push(now);
      const content = quick ? { phrase: text } : { text, name: players[seat].name, createdAt: now };
      broadcast({ type: message.type, seat, ...content }, isSeated);
      return;
    }
  }

  function disconnect(ws, reason = 'disconnected') {
    viewers.delete(ws);
    clients.delete(ws);
    if (!isSeated(ws)) return;
    const seat = ws.seat;
    const player = players[seat];
    restorePickups(seat);
    players[seat] = null;
    ws.seat = null;
    lastUsed = Date.now();
    skills.refresh(seat);
    broadcast({ type: 'PLAYER_OFFLINE', seat, name: player.name });
    broadcastPlayers();
    broadcastLobby();
    noteNextRoundPlayerChange(player, reason);
  }

  createInitialTable();
  return {
    config,
    full,
    reserve,
    handleMessage,
    disconnect,
    watch(ws) {
      viewers.add(ws);
      send(ws, lobby());
    },
    expired(now) {
      return !clients.size && !reservations.size && now - lastUsed >= 30 * 60_000;
    },
    dispose() {
      clearTimeout(diceTimer);
      skills.dispose();
      for (const ws of viewers) {
        ws.viewing = null;
        send(ws, { type: 'ROOM_ERROR', message: '空房已过期，请重新创建房间', expired: true });
      }
      viewers.clear();
    },
  };
}
