// Test-only fixture. Fix the skill deal for a spawned, isolated server.
// Leave shuffling of the Mahjong wall and wheel random.
import crypto from 'node:crypto';
const original = crypto.randomInt;
let dealing = true;
const selected = [0, 25, 29, 33, 37, 41, 1, 26, 30, 34, 38, 42, 2, 11, 15, 19, 23, 39, 3, 12, 16, 20, 24, 40];
const order = selected.concat(Array.from({ length: 44 }, (_, i) => i).filter((i) => !selected.includes(i)));
const source = Array.from({ length: 44 }, (_, i) => i);
crypto.randomInt = (n, ...rest) => {
  if (!dealing || n !== source.length || rest.length) return original(n, ...rest);
  const k = source.indexOf(order[n - 1]);
  source[k] = source[n - 1];
  source.pop();
  if (n === 2) dealing = false;
  return k;
};
