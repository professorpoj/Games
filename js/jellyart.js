// Artwork of MechaJelly: an armoured airship in the shape of a jellyfish. The bell is glass in a steel
// frame with a fusion reactor turning inside it. The solid pieces are painted once (see metal.js); the
// plasma, the skirt and the tentacles are drawn as they move.
//
// It's painted round the middle of its rim, at (0, 0), and faces left.
import { MAT, LIT, metal, form, groove, lamp, tube, disc, poly, rivets, along, hazard, vent, workshop } from './metal.js';
import { EMP } from './emp.js';
import { neon, trace } from './neon.js';
import { soft, stamp } from './weather.js';
import { TAU, clamp, lerp, hexToRgba } from './utils.js';

export const A = 120, B = 126;    // half the bell's width, and its height above the rim
export const SONG_COLOR = { rings: '#6ff0ff', lanes: '#ff6ad5', cascade: '#ffd23f' };
/** Where the tentacles hang from the rim. */
export const ROOTS = [-102, -78, -52, -27, 27, 52, 78, 102];
const VIOLET = '#b07cff', AMBER = '#ffc24a', HOT = '#ff6a5c';

MAT.hull = ['#06121c', '#14344a', '#2f6d8a', '#8fdcea', '#f0fdff'];
MAT.pearl = ['#160b2c', '#38225f', '#6e4bb0', '#c6a8f6', '#fbf2ff'];

/** A point on the bell: `u` from -1 (left) to 1 (right), `q` from 0 (the top) to 1 (the rim). */
const TUCK = 1.84, UNDER = Math.cos(TUCK); // it goes past its widest and tucks in again, like a real one
const on = (u, q, w = A, h = B) => {
  const a = q * TUCK;
  return [u * w * Math.sin(a), (-h * (Math.cos(a) - UNDER)) / (1 - UNDER) + 15 * (1 - u * u) * q * q];
};
/** The rim's height where x is: it bows down at the front. */
export const rimAt = (x) => 14 * (1 - (x / 118) ** 2);
const P = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
/** The strip of bell between two of its meridians, from q0 down to q1. */
function strip(u0, u1, q0, q1, w, h) {
  const n = 9, a = Array.from({ length: n + 1 }, (_, i) => on(u0, lerp(q0, q1, i / n), w, h)), b = Array.from({ length: n + 1 }, (_, i) => on(u1, lerp(q1, q0, i / n), w, h));
  return `M${[...a, ...b].map(P).join('L')}Z`;
}
/** A band right round the front of it. */
function band(q0, q1, w = A, h = B) {
  const n = 24, a = Array.from({ length: n + 1 }, (_, i) => on(-1 + (2 * i) / n, q0, w, h)), b = Array.from({ length: n + 1 }, (_, i) => on(1 - (2 * i) / n, q1, w, h));
  return `M${[...a, ...b].map(P).join('L')}Z`;
}
const line = (u0, u1, q, n = 16) => `M${Array.from({ length: n + 1 }, (_, i) => P(on(lerp(u0, u1, i / n), q))).join('L')}`;
const RIBS = [-0.94, -0.62, -0.22, 0.22, 0.62, 0.94];

const PIECES = {
  // What you see through the glass: the back wall, its girders, and the bed the reactor sits in.
  inside: {
    box: [-A - 6, -B - 6, A + 6, 30],
    paint(c) {
      const bell = strip(-1, 1, 0, 1);
      if (!LIT) {
        const q = c.createRadialGradient(0, -44, 6, 0, -50, 140);
        [[0, '#1d3f63'], [0.45, '#111f42'], [1, '#070a1e']].forEach(([o, k]) => q.addColorStop(o, k));
        c.fillStyle = q;
        c.fill(new Path2D(bell));
      }
      c.save();
      c.clip(new Path2D(bell));
      for (const u of [-0.8, -0.42, 0, 0.42, 0.8]) tube(c, `M${P(on(u, 0.1, A * 0.96, B * 0.94))}L${P(on(u, 0.5, A * 0.96, B * 0.94))}L${P(on(u, 1, A * 0.96, B * 0.94))}`, 3.4, 'iron', 1.4);
      for (const q of [0.42, 0.68]) tube(c, line(-1, 1, q), 2.6, 'iron', 1.2);
      form(c, 'M-66 4L-52-14H52L66 4Z', 'steel', [-50, -14, 40, 8], { line: 1.6 });
      vent(c, -38, -10, 76, 10, 3, '#3fd8ff');
      c.restore();
    },
  },
  // The bell itself: glass, ribs, the armoured crown, the belt with the bridge in it, and the rim.
  bell: {
    box: [-A - 34, -B - 54, A + 84, 40],
    paint(c) {
      // Behind it: the ducted fan that drives it along, on its pylon, and the tail fin.
      c.save();
      c.translate(-2, -14);
      form(c, 'M58-92C80-116 104-130 132-136L146-131C134-114 122-92 116-66Z', 'pearl', [60, -136, 120, -60], { inside(k) { groove(k, 'M74-92C94-112 112-122 134-129M88-84C104-100 118-110 134-116', VIOLET, 1); } });
      tube(c, 'M96-38L152-46', 11, 'steel');
      tube(c, 'M100-26L146-32', 5, 'copper');
      form(c, 'M140-74C150-80 172-80 182-73L186-20C174-12 152-12 142-19Z', 'hull', [140, -80, 182, -12], {
        inside(k) {
          groove(k, 'M141-60H185M142-34H186', EMP, 0.9);
          hazard(k, 140, -52, 48, 7);
        },
      });
      form(c, 'M180-72C188-60 188-32 181-21C196-26 198-66 180-72Z', 'iron', [180, -72, 194, -20], { line: 1.6 });
      lamp(c, 'M183-66C189-56 189-37 183-27C192-33 193-60 183-66Z', '#5ad8ff');
      rivets(c, along(147, -72, 176, -72, 5), 1.1, 'steel');
      c.restore();

      // Glass between the ribs: mostly a shine along it.
      if (!LIT) {
        const q = c.createLinearGradient(-90, -100, 80, 0);
        [[0, 'rgba(210,250,255,0.34)'], [0.22, 'rgba(140,220,240,0.12)'], [0.6, 'rgba(90,140,220,0.08)'], [1, 'rgba(60,20,90,0.34)']].forEach(([o, k]) => q.addColorStop(o, k));
        c.fillStyle = q;
        c.fill(new Path2D(strip(-1, 1, 0, 1)));
        const blush = c.createLinearGradient(0, -70, 0, 12); // it's a living thing, nearly
        blush.addColorStop(0, 'rgba(200,90,230,0)');
        blush.addColorStop(1, 'rgba(214,96,236,0.4)');
        c.fillStyle = blush;
        c.fill(new Path2D(strip(-1, 1, 0, 1)));
        c.strokeStyle = 'rgba(235,255,255,0.55)';
        c.lineWidth = 2.6;
        c.lineCap = 'round';
        for (const u of [-0.78, -0.4]) c.stroke(new Path2D(`M${P(on(u - 0.05, 0.36))}L${P(on(u - 0.03, 0.48))}L${P(on(u, 0.62))}`));
      }
      for (const u of RIBS) form(c, strip(u - 0.05, u + 0.05, 0.2, 0.98), 'hull', [u * 120 - 16, -100, u * 120 + 18, 0], { line: 1.8, inside(k) { groove(k, `M${P(on(u, 0.3))}L${P(on(u, 0.45))}L${P(on(u, 0.6))}`, EMP, 0.8); } });

      // The crown: overlapping plates, and what stands on top of it.
      c.save();
      c.translate(0, -18);
      tube(c, 'M0-104V-148', 3.4, 'steel', 1.6);
      tube(c, 'M-11-134H11M-7-142H7', 2, 'steel', 1.2);
      lamp(c, disc(0, -151, 3.6), '#ff5a68');
      for (const s of [-1, 1]) {
        form(c, `M${s * 34}-99C${s * 36}-114 ${s * 58}-112 ${s * 60}-92Z`, 'steel', [s * 34, -112, s * 60, -90], { line: 1.6 });
        tube(c, `M${s * 47}-103L${s * 47 - 17}-111`, 3.6, 'iron', 1.4);
      }
      c.restore();
      form(c, strip(-1, 1, 0, 0.36, A + 3, B + 3), 'hull', [-70, -130, 60, -70], {
        inside(k) {
          for (const u of [-0.72, -0.26, 0.26, 0.72]) groove(k, `M${P(on(u, 0.02, A + 3, B + 3))}L${P(on(u, 0.12, A + 3, B + 3))}L${P(on(u, 0.24, A + 3, B + 3))}L${P(on(u, 0.36, A + 3, B + 3))}`, EMP, 0.9);
          groove(k, line(-1, 1, 0.21), EMP, 0.9);
        },
      });
      form(c, 'M-22-126C-20-137 20-137 22-126L17-115C8-112-8-112-17-115Z', 'pearl', [-20, -136, 18, -114], { line: 1.8 });
      form(c, band(0.345, 0.405, A + 4, B + 3), 'gold', [-80, -108, 70, -84], { line: 1.6 });
      rivets(c, Array.from({ length: 15 }, (_, i) => on(-0.93 + (i / 14) * 1.86, 0.31, A + 3, B + 3)), 1.2, 'steel');

      // The belt: portholes all the way round, and gun ports.
      form(c, band(0.58, 0.73, A + 4, B + 2), 'hull', [-110, -80, 90, -30], {
        inside(k) {
          for (const [x, y] of [on(0.52, 0.65, A + 4, B + 2), on(0.86, 0.65, A + 4, B + 2)]) hazard(k, x - 9, y - 9, 18, 5);
        },
      });
      for (let i = 0; i < 11; i++) {
        const u = -0.42 + i * 0.125, [x, y] = on(u, 0.66, A + 4, B + 2), p = new Path2D();
        p.ellipse(x, y + 1, 4.6 * Math.sqrt(1 - u * u * 0.8), 4.6, 0, 0, TAU);
        lamp(c, p, i % 4 === 2 ? VIOLET : '#ffe2a0');
      }
      rivets(c, Array.from({ length: 23 }, (_, i) => on(-0.95 + (i / 22) * 1.9, 0.595, A + 4, B + 2)), 1, 'steel');

      // The bridge, standing out from the front of it.
      c.save();
      c.translate(2, -13);
      form(c, 'M-140-52L-126-66L-88-64L-78-50L-80-30L-94-22L-128-24L-142-36Z', 'steel', [-140, -66, -84, -20], { line: 2 });
      form(c, 'M-146-34L-140-22L-116-15L-96-20L-94-26L-128-27Z', 'hull', [-140, -34, -100, -14], { line: 1.8 });
      lamp(c, 'M-137-50L-125-61L-117-61V-42L-139-41Z', AMBER);
      lamp(c, poly([[-112, -61], [-100, -60], [-100, -42], [-112, -42]]), AMBER);
      lamp(c, poly([[-95, -59], [-88, -58], [-84, -49], [-84, -42], [-95, -42]]), AMBER);
      tube(c, 'M-108-66V-80M-120-66L-125-76', 1.8, 'steel', 1.2);
      lamp(c, disc(-146, -30, 2.6), '#ff5a68');
      c.restore();

      // The rim: a heavy ring, with a socket for every tentacle.
      form(c, band(0.9, 1.03, A + 6, B), 'steel', [-120, -16, 110, 26], { line: 2.6 });
      groove(c, line(-1.02, 1.02, 0.925), VIOLET, 1.1);
      for (const x of ROOTS) {
        const y = rimAt(x);
        form(c, disc(x, y, 8.5), 'copper', [x - 7, y - 8, x + 7, y + 9], { line: 1.6 });
        lamp(c, disc(x, y, 4), EMP);
      }
      for (const x of [-90, -65, -40, 0, 40, 65, 90]) form(c, `M${x - 5} ${rimAt(x) - 5}h10v9h-10Z`, 'iron', [x - 5, -2, x + 5, 12], { line: 1.2, bevel: 0.6 });
    },
  },
  // Under the middle of it: the bottom of the reactor, with its vents.
  stalk: {
    box: [-46, -6, 46, 66],
    paint(c) {
      form(c, 'M-38 0H38L32 20L24 44L12 58H-12L-24 44L-32 20Z', 'hull', [-36, 0, 30, 58]);
      form(c, 'M-41 4H41L39 16H-39Z', 'steel', [-40, 4, 34, 18], { line: 1.8 });
      vent(c, -20, 21, 40, 18, 4, '#5ad8ff');
      form(c, 'M-26 40H26L23 48H-23Z', 'gold', [-24, 40, 20, 50], { line: 1.5 });
      for (const s of [-1, 1]) tube(c, `M${s * 34} 12C${s * 44} 26 ${s * 34} 40 ${s * 20} 50`, 4.4, 'copper');
      lamp(c, 'M-10 52H10L6 58H-6Z', EMP);
    },
  },
  // A tentacle's armour, pointing along +x from the joint it hangs from; and the claw at the end.
  link: {
    box: [-6, -10, 24, 10],
    paint(c) {
      form(c, 'M-2-6L4-8.4H13L18-4.4V4.4L13 8.4H4L-2 6Z', 'hull', [-2, -8, 12, 9], { line: 1.5, bevel: 0.8, inside(k) { groove(k, 'M3 0H15', EMP, 1); } });
      form(c, disc(-0.5, 0, 4.6), 'steel', [-4, -5, 4, 5], { line: 1.3, bevel: 0.7 });
    },
  },
  tip: {
    box: [-8, -16, 40, 16],
    paint(c) {
      for (const s of [-1, 1]) form(c, `M4 ${s * 3}C10 ${s * 15} 22 ${s * 14} 34 ${s * 5}C24 ${s * 8} 17 ${s * 6} 13 ${s * 1}Z`, 'copper', [4, s * 12, 30, s * 2], { line: 1.5, bevel: 0.7 });
      form(c, 'M-2-6L9-7L15-3V3L9 7L-2 6Z', 'steel', [-2, -7, 10, 8], { line: 1.5, bevel: 0.8 });
      lamp(c, disc(18, 0, 4.2), '#c8fbff');
    },
  },
};
const { piece, paintNext } = workshop(PIECES);
/** One more of its pictures, ahead of time (see Director). */
export const paintJelly = paintNext;

// ------------------------------------------------------------------ the body

const PLASMA = { calm: '#5ad8ff', song: null, flap: HOT, jam: '#ffffff' };

/** Its reactor: a ring of plasma turning in a magnetic bottle, seen nearly edge on. `k`: how hard it's running. */
function reactor(ctx, t, k, color) {
  const g = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  stamp(ctx, soft(color), 0, -50, 78 + 26 * k + 4 * Math.sin(t * 9));
  ctx.globalAlpha = g * 0.85;
  stamp(ctx, soft('#ffffff'), 0, -50, 20 + 12 * k);
  ctx.globalAlpha = g;
  for (const [r, tip, spin] of [[46, 0.36, 1.1], [36, 0.62, -1.7]]) {
    ctx.beginPath();
    ctx.ellipse(0, -50, r, r * tip * (0.92 + 0.08 * Math.sin(t * 5)), 0.32 * Math.sin(t * spin), 0, TAU);
    neon(ctx, color, 2.6 + 1.6 * k, 0.55 + 0.45 * k);
  }
  // Beads of it running round.
  for (let i = 0; i < 7; i++) {
    const a = t * (3.2 + 4 * k) + (i / 7) * TAU, z = Math.sin(a);
    ctx.globalAlpha = g * (0.35 + 0.35 * (z + 1));
    stamp(ctx, soft('#ffffff'), Math.cos(a) * 46, -50 + z * 16, 7 + 3 * z);
  }
  ctx.globalAlpha = g;
  ctx.globalCompositeOperation = 'source-over';
}

/** The skirt: a bright film hanging from the rim. It flares as the bell lets go, and is drawn in as it squeezes. */
function skirt(ctx, t, k, dead, front) {
  const w = A * lerp(1.22, 0.86, k), drop = lerp(26, 46, k), n = 8, pts = [], dim = dead ? 0.25 : 1;
  for (let i = 0; i <= n * 6; i++) {
    const u = -1 + (2 * i) / (n * 6), lobe = Math.abs(Math.sin((i / 6) * Math.PI));
    pts.push([u * w, (front ? 13 : -6) * (1 - u * u) + drop * (0.5 + 0.5 * lobe) * (1 - 0.3 * u * u) + 2.6 * Math.sin(t * 3.1 + i * 0.55)]);
  }
  const q = ctx.createLinearGradient(0, 0, 0, 14 + drop);
  q.addColorStop(0, `rgba(176,124,255,${(front ? 0.7 : 0.45) * dim})`);
  q.addColorStop(0.6, `rgba(255,106,213,${(front ? 0.42 : 0.28) * dim})`);
  q.addColorStop(1, `rgba(140,240,255,${0.18 * dim})`);
  ctx.fillStyle = q;
  ctx.beginPath();
  ctx.moveTo(-A + 2, 2);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(A - 2, 2);
  ctx.quadraticCurveTo(0, front ? 30 : -14, -A + 2, 2);
  ctx.fill();
  if (!front) return;
  trace(ctx, pts, false);
  neon(ctx, '#ff8ae0', 1.6, 0.85 * dim);
  ctx.strokeStyle = `rgba(240,220,255,${0.34 * dim})`;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let i = 2; i < pts.length - 2; i += 2) {
    const x = (pts[i][0] / w) * (A - 4);
    ctx.moveTo(x, rimAt(x) + 5);
    ctx.quadraticCurveTo((x + pts[i][0]) / 2, (rimAt(x) + pts[i][1]) / 2 + 4, pts[i][0], pts[i][1] - 2);
  }
  ctx.stroke();
}

/** `arms`: draws the short tentacles in the middle, which hang between the stalk and the bell. */
export function drawBell(ctx, m, t, arms) {
  const [sx, sy] = m.shape, k = m.squeeze, dead = m.state === 'retreat', hot = m.flash > 0 ? 1 : 0;
  const color = m.mode === 'flap' ? PLASMA.flap : m.song ? SONG_COLOR[m.song] : PLASMA.calm;
  const run = dead ? (Math.sin(t * 31) > 0.3 ? 0.3 : 0) : clamp(0.25 + 0.35 * k + 0.6 * m.charge + 0.6 * m.beat, 0, 1.3);
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.rotate(m.tilt);
  // The glow of it on the air round it.
  if (!dead) {
    ctx.globalCompositeOperation = 'lighter';
    const a = ctx.globalAlpha;
    ctx.globalAlpha = a * (0.3 + 0.3 * run);
    stamp(ctx, soft(color), 0, -30, 200);
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.save();
  ctx.scale(sx, sy);
  skirt(ctx, t + 9, k, dead, false); // the far side of it
  ctx.restore();
  ctx.save();
  ctx.translate(0, 8);
  piece(ctx, 'stalk', { glow: dead ? 0 : 0.5 + 0.5 * run, flash: hot });
  ctx.restore();
  ctx.save();
  ctx.setTransform(ctx.getTransform().rotate((-m.tilt * 180) / Math.PI).translate(-m.x, -m.y));
  arms();
  ctx.restore();
  ctx.scale(sx, sy);
  piece(ctx, 'inside', { glow: dead ? 0 : 0.6 });
  if (run > 0) reactor(ctx, t, run, color);
  skirt(ctx, t, k, dead, true);
  piece(ctx, 'bell', { glow: dead ? (Math.sin(t * 23) > 0.6 ? 0.5 : 0) : 0.8 + 0.2 * Math.sin(t * 2.3), flash: hot });
  if (!dead) {
    ctx.globalCompositeOperation = 'lighter';
    // The lights round the rim count the beat in; there's a wash of plasma out of the fan.
    const lit = Math.max(m.beat, m.charge * (0.5 + 0.5 * Math.sin(t * 24)));
    if (lit > 0.03) {
      const a = ctx.globalAlpha;
      ctx.globalAlpha = a * Math.min(1, lit);
      for (const x of ROOTS) stamp(ctx, soft(color), x, rimAt(x), 22);
      ctx.globalAlpha = a;
    }
    const jet = 46 + 14 * k + 5 * Math.sin(t * 41), q = ctx.createLinearGradient(188, 0, 188 + jet, 0);
    q.addColorStop(0, 'rgba(170,235,255,0.85)');
    q.addColorStop(1, 'rgba(80,120,255,0)');
    ctx.fillStyle = q;
    ctx.beginPath();
    ctx.moveTo(188, -64);
    ctx.quadraticCurveTo(200 + jet * 0.5, -58, 188 + jet, -46);
    ctx.quadraticCurveTo(200 + jet * 0.5, -36, 188, -30);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

// ------------------------------------------------------------------ the tentacles

/** Lightning from one point to another. */
function arc(ctx, x0, y0, x1, y1, jag) {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 13));
  ctx.moveTo(x0, y0);
  for (let i = 1; i < n; i++) ctx.lineTo(lerp(x0, x1, i / n) + (Math.random() - 0.5) * jag, lerp(y0, y1, i / n) + (Math.random() - 0.5) * jag);
  ctx.lineTo(x1, y1);
}

export function drawTentacle(ctx, ch, m, t) {
  const L = ch.nodes, n = L.length - 1, dead = m.state === 'retreat', whip = m.whip && !ch.arm && ch.live > 0.5, color = whip ? HOT : EMP;
  const pts = L.map((q) => [q.x, q.y]);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (ch.arm) {
    // The short ones are ribbons, frilled down both edges.
    const at = (u) => { // smoothly along the chain
      const k = u * n, i = Math.min(n - 1, Math.floor(k)), f = k - i, a = L[Math.max(0, i - 1)], b = L[i], c = L[i + 1], d = L[Math.min(n, i + 2)];
      const h = (p, q, r, v) => q + 0.5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - v + f * (3 * (q - r) + v - p)));
      return [h(a.x, b.x, c.x, d.x), h(a.y, b.y, c.y, d.y)];
    };
    const M = 26, mid = Array.from({ length: M + 1 }, (_, i) => at(i / M));
    const edge = (s) => mid.map(([x, y], i) => {
      const a = mid[Math.max(0, i - 1)], b = mid[Math.min(M, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = i / M;
      const w = (10 * (1 - u) ** 0.8 + 1.5) * (1 + 0.3 * Math.sin(t * 4 - i * 1.15 + s * 1.3 + ch.lag));
      return [x - ((b[1] - a[1]) / d) * w * s, y + ((b[0] - a[0]) / d) * w * s];
    });
    const l = edge(-1), r = edge(1);
    trace(ctx, [...l, ...r.slice().reverse()]);
    ctx.fillStyle = dead ? 'rgba(60,44,96,0.8)' : 'rgba(120,80,190,0.6)';
    ctx.fill();
    for (const side of [l, r]) {
      trace(ctx, side, false);
      neon(ctx, '#ff8ae0', 1.3, dead ? 0.1 : 0.6);
    }
    return;
  }
  // The cable, then the armour threaded on it. Stretched out in a flap, it's the cable that shows.
  trace(ctx, pts, false);
  ctx.strokeStyle = '#090510';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = '#3b4a66';
  ctx.lineWidth = 3.4;
  ctx.stroke();
  const live = dead ? 0 : Math.max(ch.live, 0.16 + 0.16 * Math.sin(m.phase - 0.9 + ch.lag));
  if (live > 0.1) {
    trace(ctx, pts, false);
    neon(ctx, color, 1.4 + 2.2 * ch.live, Math.min(1, 0.3 + live));
  }
  for (let j = 0; j < n; j++) {
    const a = L[j], b = L[j + 1], k = 0.92 - 0.5 * (j / n);
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    ctx.scale(k, k);
    piece(ctx, 'link', { glow: live });
    ctx.restore();
  }
  const a = L[n - 1], b = L[n];
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
  ctx.scale(0.6, 0.6);
  piece(ctx, 'tip', { glow: dead ? 0 : 0.6 + 0.4 * live });
  ctx.restore();
  if (dead) return;
  // Electricity: a flicker now and then, and crawling all over it when it's about to let go.
  ctx.globalCompositeOperation = 'lighter';
  if (ch.live > 0.05) stamp(ctx, soft(color), b.x, b.y, 14 + 22 * ch.live);
  if (Math.random() < 0.05 + ch.live * 0.9) {
    ctx.strokeStyle = Math.random() < 0.4 ? '#ffffff' : color;
    ctx.lineWidth = 1 + ch.live;
    ctx.beginPath();
    for (let i = 0; i < 1 + ch.live * 3; i++) {
      const j = Math.floor(Math.random() * (n - 1)), p = L[j], q = L[Math.min(n, j + 2)];
      arc(ctx, p.x, p.y, q.x, q.y, 16);
    }
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
}

// ------------------------------------------------------------------ what's coming

/** The slice of sky a flap is about to go through. */
export function drawWedge(ctx, x, y, w, half, k, locked, t) {
  const R = w.len + 16, pad = 0.035, blink = locked && Math.floor(t * 24) % 2;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, R, w.dir - half - pad, w.dir + half + pad);
  ctx.closePath();
  const q = ctx.createRadialGradient(x, y, 60, x, y, R);
  q.addColorStop(0, hexToRgba(HOT, 0.04 + 0.08 * k));
  q.addColorStop(1, hexToRgba(HOT, 0.1 + 0.22 * k));
  ctx.fillStyle = q;
  ctx.fill();
  ctx.setLineDash([14, 10]);
  ctx.lineDashOffset = w.way * t * 160; // the dashes run the way it will swing
  ctx.strokeStyle = blink ? '#ffffff' : hexToRgba(HOT, 0.45 + 0.5 * k);
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();
}

/** How far a shock will reach. */
export function drawReach(ctx, x, y, R, k, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.5 * k;
  stamp(ctx, soft(EMP), x, y, 26 + 46 * k);
  ctx.globalAlpha = 1;
  ctx.setLineDash([7, 8]);
  ctx.lineDashOffset = -t * 90;
  ctx.strokeStyle = Math.floor(t * 26) % 2 ? '#ffffff' : hexToRgba(EMP, 0.55 + 0.4 * k);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, R, 0, TAU);
  ctx.stroke();
  ctx.beginPath(); // drawing itself together
  ctx.arc(x, y, Math.max(1, R * (1 - k)), 0, TAU);
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.6;
  ctx.stroke();
  ctx.restore();
}

/** The jamming: how far it will ever go, in dashes, and how far it goes right now. */
export function drawJam(ctx, x, y, r, max, k, t) {
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.lineDashOffset = -t * 60;
  ctx.strokeStyle = hexToRgba(EMP, 0.3 + 0.45 * k);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(x, y, max, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  if (r > 50) {
    const q = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    q.addColorStop(0, 'rgba(111,240,255,0.02)');
    q.addColorStop(0.7, 'rgba(111,200,255,0.13)');
    q.addColorStop(1, 'rgba(150,240,255,0.36)');
    ctx.fillStyle = q;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    // Sound you can see: rings running out through it, and a ragged edge.
    for (let i = 0; i < 4; i++) {
      const u = (t * 0.9 + i / 4) % 1;
      ctx.strokeStyle = hexToRgba(i % 2 ? VIOLET : EMP, 0.5 * (1 - u) * Math.min(1, u * 5));
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1, r * u), 0, TAU);
      ctx.stroke();
    }
    for (const [w, a, color] of [[7, 0.25, EMP], [2.4, 0.95, '#e8fdff']]) {
      ctx.strokeStyle = hexToRgba(color, a);
      ctx.lineWidth = w;
      ctx.beginPath();
      for (let i = 0; i <= 180; i++) {
        const q2 = (i / 180) * TAU, d = r - 3 + 3.2 * Math.sin(q2 * 24 + t * 30) * Math.sin(q2 * 3 - t * 7);
        ctx.lineTo(x + Math.cos(q2) * d, y + Math.sin(q2) * d);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}
