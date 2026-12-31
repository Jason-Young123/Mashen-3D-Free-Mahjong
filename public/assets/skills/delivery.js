import { art } from './faces.js';
import { cards, sortCards } from './catalog.js';

// Keep each copy distinct. Equal cards already in the rack precede new copies,
// exactly as in the server's stable sort.
export function planDelivery(mine, gained) {
  return [
    ...mine.map((card, index) => ({ card, index })),
    ...gained.map((card, gift) => ({ card, gift })),
  ].sort((a, b) => sortCards(a.card, b.card));
}

export function createDelivery(rack, reduced) {
  let current;
  function clear() {
    if (!current) return;
    cancelAnimationFrame(current.raf);
    for (const item of current.items) {
      item.fly.remove();
      item.gap.remove();
    }
    for (const motion of current.motions) motion.cancel();
    rack.inert = false;
    current = null;
  }
  // Called before the old selection panel disappears.
  function prepare(next, reset) {
    const a = next.active;
    if (!reset && current && a?.phase === 'delivery' && a.id === current.id) return;
    clear();
    if (a?.phase !== 'delivery' || !next.gained?.length) return;
    const selector = a.card === 18 ? '.draftPanel .chosen' : '.gainPanel .gift';
    const origins = reset
      ? []
      : [...document.querySelectorAll(selector)].map((n) =>
          n.querySelector('.skillArt')?.getBoundingClientRect(),
        );
    current = {
      id: a.id,
      origins,
      items: [],
      motions: [],
      start: performance.now() - Math.max(0, next.now - a.started),
      duration: a.flightMs,
    };
  }
  function start(next) {
    const job = current;
    if (!job || job.items.length) return;
    rack.inert = true;
    const slots = [...rack.querySelectorAll('.skillSlot')];
    const before = slots.map((n) => n.getBoundingClientRect());
    const plan = planDelivery(next.mine, next.gained);
    rack.style.setProperty('--n', Math.max(6, plan.length));
    rack.classList.toggle('packed', plan.length > 6);
    for (const [i, { gift, card }] of plan.entries()) {
      if (gift == null) continue;
      const gap = document.createElement('div');
      gap.className = 'incomingGap';
      gap.setAttribute('aria-hidden', 'true');
      rack.insertBefore(gap, rack.children[i] || null);
      const fly = document.createElement('div');
      fly.className = 'skillFlight';
      fly.setAttribute('aria-hidden', 'true');
      art(cards[card], fly);
      document.body.append(fly);
      const r = job.origins[gift];
      const origin = r?.width
        ? r
        : { left: innerWidth / 2 - 62, top: innerHeight / 2 - 72, width: 124, height: 144 };
      job.items.push({ gap, fly, origin, gift });
    }
    if (!reduced.matches)
      slots.forEach((n, i) => {
        const rect = n.getBoundingClientRect();
        const dx = before[i].left - rect.left,
          dy = before[i].top - rect.top;
        job.motions.push(
          n.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], {
            duration: 450,
            easing: 'ease-out',
          }),
        );
      });
    // Re-read the landing positions on resize, in fullscreen and in packed racks.
    function move(now) {
      const targets = job.items.map((item) => item.gap.getBoundingClientRect());
      job.items.forEach(({ fly, origin: r, gift }, i) => {
        const goal = targets[i];
        const stagger = (job.items.length - 1) * 150;
        const t = Math.max(0, Math.min(1, (now - job.start - gift * 150) / (job.duration - stagger - 32)));
        const k = t * t * (3 - 2 * t);
        const arc = Math.sin(Math.PI * k);
        const mix = (a, b) => (reduced.matches ? b : a + (b - a) * k);
        const x = mix(r.left, goal.left);
        const y = mix(r.top, goal.top) - (reduced.matches ? 0 : arc * Math.min(56, innerHeight * 0.065));
        fly.style.width = mix(r.width, goal.width) + 'px';
        fly.style.transform =
          'translate3d(' +
          x +
          'px,' +
          y +
          'px,0) rotate(' +
          (reduced.matches ? 0 : arc * (gift ? 3 : -3)) +
          'deg)';
        fly.style.setProperty('--bloom', arc);
        if (reduced.matches) fly.style.opacity = k;
      });
      if (now - job.start < job.duration) job.raf = requestAnimationFrame(move);
    }
    move(performance.now());
  }
  return { prepare, start };
}
