import { createBeam, goldOutline } from './lighting.js';
import { cards } from './catalog.js';
// Both layers are local to the viewport. Ink is never sent to other seats.
export function createInk() {
  const canvas = document.createElement('canvas');
  canvas.id = 'inkLayer';
  const bar = document.createElement('div');
  bar.id = 'inkTools';
  bar.innerHTML =
    '<button title="画笔 · 左键绘制，Esc 退出" aria-pressed="false">✎ 画笔</button><button class="eraser" title="橡皮 · 左键滑动擦除" aria-label="橡皮" aria-pressed="false"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2"><path d="M3 14 14 3q1-1 2 0l5 5q1 1 0 2L11 20H8l-5-5Z"/><path d="m8 9 8 8M8 20h14"/></svg></button><button title="一键擦除全部标记">清空</button>';
  document.body.append(canvas, bar);
  const ctx = canvas.getContext('2d');
  const [pen, eraser, clear] = bar.children;
  let pointer = null,
    last;
  function resize() {
    const saved = document.createElement('canvas');
    saved.width = canvas.width;
    saved.height = canvas.height;
    saved.getContext('2d').drawImage(canvas, 0, 0);
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = innerWidth * ratio;
    canvas.height = innerHeight * ratio;
    ctx.scale(ratio, ratio);
    ctx.drawImage(saved, 0, 0, innerWidth, innerHeight);
  }
  resize();
  addEventListener('resize', resize);
  let mode = null;
  function set(on) {
    mode = on;
    pointer = null;
    pen.setAttribute('aria-pressed', String(on === pen));
    eraser.setAttribute('aria-pressed', String(on === eraser));
    canvas.classList.toggle('drawing', !!on);
    bar.classList.toggle('drawing', !!on);
  }
  function erase() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
  }
  for (const tool of [pen, eraser]) tool.onclick = () => set(mode === tool ? null : tool);
  clear.onclick = erase;
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') set(false);
  });
  function stroke(e) {
    if (pointer !== e.pointerId) return;
    if (!(e.buttons & 1)) return;
    const removing = mode === eraser;
    ctx.globalCompositeOperation = removing ? 'destination-out' : 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = removing ? 28 : 3.4;
    ctx.strokeStyle = '#ffda54';
    ctx.shadowBlur = removing ? 0 : 3;
    ctx.shadowColor = '#582007';
    ctx.beginPath();
    ctx.moveTo(last.clientX, last.clientY);
    ctx.lineTo(e.clientX + 0.01, e.clientY);
    ctx.stroke();
    last = e;
  }
  canvas.onpointerdown = (e) => {
    if (pointer !== null || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
    last = e;
    stroke(e);
  };
  canvas.onpointermove = stroke;
  canvas.onlostpointercapture = (e) => {
    if (e.pointerId === pointer) pointer = null;
  };
  return {
    reset() {
      erase();
      set(false);
    },
    stop: () => set(false),
    active: () => canvas.classList.contains('drawing'),
  };
}

// Trace an arc between projected hand centres. Never aim at the secret tile itself.
export function drawTargetArc(ctx, from, to, elapsed, reduced = false) {
  if (!from || !to || elapsed >= 1450) return;
  const [x, y] = from,
    dx = to[0] - x,
    dy = to[1] - y,
    length = Math.hypot(dx, dy);
  if (length < 28) return;
  const curve = Math.min(148, length * 0.24);
  const cx = x + dx * 0.5 + (dy / length) * curve;
  const cy = y + dy * 0.5 - (dx / length) * curve;
  const t = reduced ? 1 : Math.min(1, 0.08 + elapsed / 580);
  const hx = x + (cx - x) * t,
    hy = y + (cy - y) * t;
  const px = hx * (1 - t) + (cx + (to[0] - cx) * t) * t;
  const py = hy * (1 - t) + (cy + (to[1] - cy) * t) * t;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (1450 - elapsed) / 490);
  ctx.strokeStyle = '#238aff';
  ctx.fillStyle = '#edffff';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.shadowColor = '#1aaaff';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(hx, hy, px, py);
  ctx.stroke();
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = '#dcffff';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
  if (t === 1) {
    const r = reduced ? 18 : 9 + 21 * Math.min(1, (elapsed - 533) / 480);
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.translate(px, py);
  ctx.rotate(Math.atan2(py - hy, px - hx));
  ctx.beginPath();
  ctx.moveTo(5, 0);
  ctx.lineTo(-14, -8);
  ctx.lineTo(-10, 0);
  ctx.lineTo(-14, 8);
  ctx.closePath();
  ctx.strokeStyle = '#1380dd';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

// Keep outlines, the impact pulse and both spotlights in the same render loop.
export function createSpotlight(project) {
  const el = document.createElement('canvas');
  el.id = 'skillLights';
  document.body.append(el);
  const ctx = el.getContext('2d');
  let previous = '';
  const beam = createBeam(project);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let trail = null;
  function draw(a, selected, confirmed) {
    const now = performance.now();
    // Finish a short trail even when the other player immediately draws.
    const age = trail ? now - trail.start : Infinity;
    const moving = age < 1450;
    const color = cards[a?.card]?.color;
    beam(a, color);
    const visible = !!a || moving;
    if (el.hidden === visible) el.hidden = !visible;
    if (!visible) {
      previous = '';
      return;
    }
    const mesh = selected && project.mesh(selected);
    mesh?.updateWorldMatrix(true, false);
    const key = [
      project.key(),
      color,
      a?.actor,
      a?.target,
      moving ? age : '',
      selected,
      [...confirmed].join(','),
      a?.focus?.length ? a.focus.join(',') + Math.floor(now / 32) : '',
      innerWidth,
      innerHeight,
      mesh?.matrixWorld.elements.join(','),
    ].join(':');
    if (key === previous) return;
    previous = key;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (el.width !== Math.round(innerWidth * ratio)) el.width = Math.round(innerWidth * ratio);
    if (el.height !== Math.round(innerHeight * ratio)) el.height = Math.round(innerHeight * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.fillStyle = 'rgba(2,8,16,.13)';
    if (a) ctx.fillRect(0, 0, innerWidth, innerHeight);
    if (moving)
      drawTargetArc(ctx, project.hand(trail.actor), project.hand(trail.target), age, reduced.matches);
    function outline(id, solid, tint) {
      const m = project.mesh(id);
      if (!m) return;
      m.updateWorldMatrix(true, false);
      goldOutline(ctx, m, project.camera(), solid, tint);
    }
    if (mesh && !confirmed.has(selected)) outline(selected, false);
    for (const id of confirmed) outline(id, true);
    if (a?.focus?.length) {
      ctx.save();
      ctx.globalAlpha = reduced.matches ? 0.85 : 0.63 + 0.37 * Math.cos(now * 0.008);
      const tint = color === 'orange' ? '#ffa42e' : color === 'blue' ? '#55cfff' : '#55ffc3';
      for (const id of a.focus) outline(id, true, tint);
      ctx.restore();
    }
  }
  // Catch confirmations even if another packet ends the skill before the next frame.
  draw.target = (a) => {
    if (!a || trail?.id === a.id) return;
    trail =
      [0, 1, 2].includes(a.card) && a.target != null
        ? { id: a.id, actor: a.actor, target: a.target, start: performance.now() }
        : null;
  };
  draw.reset = () => {
    trail = null;
    previous = '';
  };
  return draw;
}
