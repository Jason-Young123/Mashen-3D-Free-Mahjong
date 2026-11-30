const TILE_TYPES = 34;
const HONORS = ['東', '南', '西', '北', '中', '發', '白'];

function tileToIndex(tile) {
  if (!tile) return -1;
  const value = Number(tile.value);
  if (tile.type === 'tiao' && Number.isInteger(value) && value >= 1 && value <= 9) return value - 1;
  if (tile.type === 'tong' && Number.isInteger(value) && value >= 1 && value <= 9) return 9 + value - 1;
  if (tile.type === 'wan' && Number.isInteger(value) && value >= 1 && value <= 9) return 18 + value - 1;
  if (tile.type === 'feng') {
    const index = HONORS.indexOf(String(tile.value));
    if (index >= 0) return 27 + index;
  }
  return -1;
}

function indexToTile(index, remaining) {
  if (index < 9) return { type: 'tiao', value: index + 1, atlasIndex: 18 + index, remaining };
  if (index < 18) return { type: 'tong', value: index - 8, atlasIndex: 9 + index - 9, remaining };
  if (index < 27) return { type: 'wan', value: index - 17, atlasIndex: index - 18, remaining };
  return { type: 'feng', value: HONORS[index - 27], atlasIndex: index, remaining };
}

function canFormMelds(counts, meldsLeft) {
  const memo = new Map();

  function dfs(left) {
    let i = 0;
    while (i < TILE_TYPES && counts[i] === 0) i++;

    if (i === TILE_TYPES) return left === 0;
    if (left === 0) return false;

    const key = `${left}|${counts.join(',')}`;
    if (memo.has(key)) return memo.get(key);

    let valid = false;

    if (counts[i] >= 3) {
      counts[i] -= 3;
      valid = dfs(left - 1);
      counts[i] += 3;
    }

    if (!valid && i < 27 && i % 9 <= 6 &&
        counts[i + 1] > 0 && counts[i + 2] > 0) {
      counts[i]--;
      counts[i + 1]--;
      counts[i + 2]--;

      valid = dfs(left - 1);

      counts[i]++;
      counts[i + 1]++;
      counts[i + 2]++;
    }

    memo.set(key, valid);
    return valid;
  }

  return dfs(meldsLeft);
}

function isStandardWin(counts, meldCount) {
  for (let i = 0; i < TILE_TYPES; i++) {
    if (counts[i] < 2) continue;

    counts[i] -= 2;
    const valid = canFormMelds(counts, meldCount);
    counts[i] += 2;

    if (valid) return true;
  }

  return false;
}

function isSevenPairs(counts) {
  let pairs = 0;

  for (let i = 0; i < TILE_TYPES; i++) {
    if (counts[i] % 2 !== 0) return false;
    pairs += counts[i] / 2;
  }

  return pairs === 7;
}

export function getMahjongWaits(handTiles) {
  if (!Array.isArray(handTiles) || ![4, 7, 10, 13].includes(handTiles.length)) {
    return { status: 'HAND_COUNT_ERROR', waits: [] };
  }

  const meldCount = (handTiles.length - 1) / 3;
  const counts = new Uint8Array(TILE_TYPES);

  for (const tile of handTiles) {
    const index = tileToIndex(tile);
    if (index < 0) return { status: 'INVALID_HAND', waits: [] };
    counts[index]++;
    if (counts[index] > 4) return { status: 'INVALID_HAND', waits: [] };
  }

  const waits = [];
  for (let i = 0; i < TILE_TYPES; i++) {
    counts[i]++;
    const standard = isStandardWin(counts, meldCount);
    const sevenPairs = meldCount === 4 && isSevenPairs(counts);
    if (standard || sevenPairs) waits.push(indexToTile(i, Math.max(0, 4 - (counts[i] - 1))));
    counts[i]--;
  }

  return waits.length
    ? { status: 'TENPAI', waits }
    : { status: 'NOT_TENPAI', waits: [] };
}
