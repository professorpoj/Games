// Artwork of MechaJelly: a jellyfish built out of plain shapes, laid one over another. Half ellipses for
// the bell, a bar for the rim, a row of circles for the skirt, beads on a string for the tentacles.
// Each shape is one soft gradient with one thin light edge, like the mothership's hull. What never
// changes is painted once; the reactor, the skirt and the tentacles are drawn as they move.
//
// It's painted round the middle of its rim, at (0, 0), and faces left.
import { EMP } from './emp.js';
import { cached, trace } from './neon.js';
import { soft, stamp } from './weather.js';
import { TAU, clamp, lerp, hexToRgba } from './utils.js';

export const A = 120, B = 124;    // half the bell's width, and its height above the rim
export const SONG_COLOR = { rings: '#6ff0ff', lanes: '#ff6ad5', cascade: '#ffd23f' };
/** Where the tentacles hang from the rim. */
export const ROOTS = [-102, -78, -52, -27, 27, 52, 78, 102];
export const RIM = 3;             // how far below the middle of the rim they're fixed

const STEEL = ['#7298cc', '#40639a', '#22365f'], DEEP = ['#33558a', '#22395f', '#142242'];
const EDGE = '#a9cfff', SOFT = 'rgba(169,207,255,0.5)', PINK = '#ff7fd4', VIOLET = '#a98bff', LAMP = '#ffe9b0', HOT = '#ff6a5c';

// ------------------------------------------------------------------ plain shapes

/** Top to bottom through a list of colours. */
function shade(c, y0, y1, colors) {
  const q = c.createLinearGradient(0, y0, 0, y1);
  colors.forEach((k, i) => q.addColorStop(i / (colors.length - 1), k));
  return q;
}
/** Fill the path, then its edge. */
function put(c, fill, edge = EDGE, w = 1.5) {
  c.fillStyle = fill;
  c.fill();
  if (!edge) return;
  c.strokeStyle = edge;
  c.lineWidth = w;
  c.lineJoin = 'round';
  c.stroke();
}
const box = (c, x, y, w, h, r) => {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
};
const circle = (c, x, y, r) => {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
};
/** The top half of an ellipse standing on y. */
const dome = (c, y, w, h) => {
  c.beginPath();
  c.ellipse(0, y, w, h, 0, Math.PI, TAU);
  c.closePath();
};

/** The soft shadow one layer throws on the one under it: draw `path` first, a little lower and dark. */
function over(c, path, fill, edge = SOFT, w = 1.2) {
  c.save();
  c.translate(0, 4);
  path();
  c.fillStyle = 'rgba(6,8,28,0.28)';
  c.fill();
  c.restore();
  path();
  put(c, fill, edge, w);
}

const WINDOWS = [-70, -42, -14, 14, 42, 70], LEVEL = -21; // along the upper bar
const BOX = [-A - 40, -B - 36, A + 66, 22];

/** What's behind the reactor: the engine, the tail fin and the inside of the bell. */
function paintBack(c) {
  trace(c, [[50, -104], [120, -142], [114, -40]]);
  put(c, shade(c, -142, -40, ['#9c88e0', '#5d4ba0', '#33285f']), SOFT, 1.2);
  box(c, 100, LEVEL - 7, 44, 14, 3);
  put(c, shade(c, LEVEL - 7, LEVEL + 7, DEEP), SOFT, 1.2);
  box(c, 130, LEVEL - 23, 44, 46, 10);
  put(c, shade(c, LEVEL - 23, LEVEL + 23, STEEL), SOFT, 1.2);
  box(c, 141, LEVEL - 23, 8, 46, 0);
  put(c, 'rgba(255,255,255,0.1)', null);
  dome(c, 0, A, B);
  put(c, shade(c, -B, 0, ['#24407a', '#1a2c5e', '#131d44']), null);
}

/** What's in front of it: glass in layers, the cap, two bars for the rim, and the bridge. */
function paintFront(c) {
  // Each layer of glass is a smaller half ellipse inside the last, so it deepens toward the middle.
  for (const [w, h, a, edge] of [[A, B, 0.16, 0.8], [A * 0.8, B * 0.92, 0.08, 0.16], [A * 0.58, B * 0.84, 0.08, 0.16]]) {
    dome(c, 0, w, h);
    put(c, shade(c, -h, 0, [`rgba(190,235,255,${a * 1.8})`, `rgba(140,160,255,${a})`, `rgba(230,120,220,${a * 1.9})`]), hexToRgba(EDGE, edge), edge > 0.5 ? 1.8 : 1);
  }
  // The cap, with a mast on it.
  box(c, -1, -B - 24, 2, 30, 1);
  put(c, SOFT, null);
  over(c, () => {
    c.beginPath();
    c.ellipse(0, -B + 20, 50, 23, 0, Math.PI, TAU);
    c.closePath();
  }, shade(c, -B - 3, -B + 20, STEEL));
  // The rim: a bar with the windows in it, and a wider one under that with a socket for each tentacle.
  const w = A * Math.sqrt(1 - (34 / B) ** 2) + 4;
  over(c, () => trace(c, [[-w, -34], [w, -34], [A + 5, -6], [-A - 5, -6]]), shade(c, -34, -6, STEEL));
  over(c, () => box(c, -152, LEVEL - 22, 56, 38, 12), shade(c, LEVEL - 22, LEVEL + 16, STEEL)); // the bridge
  box(c, -145, LEVEL - 14, 30, 14, 5);
  put(c, '#101a34', null);
  for (const x of WINDOWS) {
    box(c, x - 7, LEVEL - 4, 14, 7, 3.5);
    put(c, '#101a34', null);
  }
  over(c, () => box(c, -A - 9, -8, A * 2 + 18, 20, 10), shade(c, -8, 12, STEEL), hexToRgba(EDGE, 0.85), 1.6);
  for (const x of ROOTS) {
    circle(c, x, RIM, 6.5);
    put(c, '#16254a', null);
  }
}

/** Everything on it that's a light. */
function paintLights(c) {
  for (const x of WINDOWS) {
    box(c, x - 6, LEVEL - 3, 12, 5, 2.5);
    put(c, LAMP, null);
  }
  box(c, -144, LEVEL - 13, 28, 12, 4);
  put(c, shade(c, LEVEL - 13, LEVEL - 1, ['#fffaf0', LAMP]), null);
  circle(c, 0, -B - 25, 3.4);
  put(c, '#ff5a78', null);
  for (const x of ROOTS) {
    circle(c, x, RIM, 3.8);
    put(c, EMP, null);
  }
}

// ------------------------------------------------------------------ the body

/** The reactor: circles inside circles, and two arcs going round them. `k`: how hard it's running. */
function reactor(c, t, k, color) {
  const y = -68;
  for (const [r, a] of [[46 + 5 * k, 0.13], [34 + 4 * k, 0.2], [22 + 3 * k, 0.4]]) {
    circle(c, 0, y, r);
    put(c, hexToRgba(color, a + 0.12 * k), null);
  }
  circle(c, 0, y, 11 + 4 * k + 0.7 * Math.sin(t * 7));
  put(c, '#f2fdff', null);
  c.lineCap = 'butt';
  for (const [r, w, spin, arcs] of [[40, 4.5, 0.9, 3], [28, 3, -1.4, 2]]) {
    c.strokeStyle = hexToRgba(color, 0.75);
    c.lineWidth = w;
    for (let i = 0; i < arcs; i++) {
      const a = t * spin * (1 + k) + (i / arcs) * TAU;
      c.beginPath();
      c.arc(0, y, r, a, a + (TAU / arcs) * 0.6);
      c.stroke();
    }
  }
}

/** The skirt: a row of circles tucked under the rim. They spread as the bell lets go, and draw in as it squeezes. */
function skirt(c, t, k, dim, front) {
  const n = front ? 7 : 6, w = A * lerp(1.04, 0.88, k), r = (w / n) * 1.22, y = lerp(6, 14, k) - (front ? 0 : 5);
  for (let i = 0; i < n; i++) {
    const x = -w + ((i + 0.5) * 2 * w) / n, dy = y + 2 * Math.sin(t * 2.6 + i * 0.9);
    c.beginPath();
    c.ellipse(x, dy, r, r * lerp(1, 1.35, k), 0, 0, Math.PI);
    c.closePath();
    put(c, shade(c, dy, dy + r * 1.3, front ? [hexToRgba(VIOLET, 0.75 * dim), hexToRgba(PINK, 0.5 * dim)] : [hexToRgba(VIOLET, 0.5 * dim), hexToRgba(VIOLET, 0.28 * dim)]), hexToRgba('#ffd0f0', (front ? 0.45 : 0.2) * dim), 1);
  }
}

/** `arms`: draws the short tentacles in the middle, which hang between the stalk and the bell. */
export function drawBell(ctx, m, t, arms) {
  const [sx, sy] = m.shape, k = m.squeeze, dead = m.state === 'retreat', on = !dead || Math.sin(t * 29) > 0.75;
  const color = m.mode === 'flap' && m.whip ? HOT : m.song ? SONG_COLOR[m.song] : EMP;
  const run = clamp(0.2 + 0.3 * k + 0.6 * m.charge + 0.6 * m.beat, 0, 1.3), a = ctx.globalAlpha;
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.rotate(m.tilt);
  if (!dead) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * (0.16 + 0.22 * run);
    stamp(ctx, soft(color), 0, -40, 190);
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.save();
  ctx.scale(sx, sy);
  skirt(ctx, t + 9, k, dead ? 0.5 : 1, false); // the far side of it
  ctx.restore();
  // The stalk under it.
  trace(ctx, [[-36, 10], [36, 10], [22, 52], [-22, 52]]);
  put(ctx, shade(ctx, 10, 52, DEEP), SOFT, 1.2);
  box(ctx, -27, 25, 54, 8, 4);
  put(ctx, on ? hexToRgba(color, 0.45 + 0.4 * Math.min(1, run)) : '#101a34', null);
  ctx.save();
  ctx.rotate(-m.tilt);
  ctx.translate(-m.x, -m.y);
  arms();
  ctx.restore();
  ctx.scale(sx, sy);
  if (!dead) { // out of the engine
    const jet = 40 + 14 * k + 4 * Math.sin(t * 33);
    for (const [h, l, c] of [[17, 1, 'rgba(111,200,255,0.45)'], [9, 0.62, 'rgba(235,252,255,0.9)']]) {
      trace(ctx, [[172, LEVEL - h], [172 + jet * l, LEVEL], [172, LEVEL + h]]);
      put(ctx, c, null);
    }
  }
  cached(ctx, 'jelly.back', [-A - 6, -B - 24, 180, 6], paintBack);
  if (on) reactor(ctx, t, dead ? 0 : run, color);
  skirt(ctx, t, k, dead ? 0.5 : 1, true);
  cached(ctx, 'jelly.front', BOX, paintFront);
  if (on) cached(ctx, 'jelly.lights', BOX, paintLights);
  if (m.flash > 0) {
    dome(ctx, 0, A, B);
    put(ctx, 'rgba(255,255,255,0.32)', null);
    box(ctx, -A - 9, -8, A * 2 + 18, 20, 10);
    put(ctx, 'rgba(255,255,255,0.32)', null);
  }
  // The lights round the rim count the beat in.
  const lit = dead ? 0 : Math.max(m.beat, m.charge * (0.5 + 0.5 * Math.sin(t * 24)));
  if (lit > 0.03) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * Math.min(1, lit);
    for (const x of ROOTS) stamp(ctx, soft(color), x, RIM, 20);
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

// ------------------------------------------------------------------ the tentacles

/** Lightning from one point to another. */
function bolt(ctx, x0, y0, x1, y1, jag) {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 15));
  ctx.moveTo(x0, y0);
  for (let i = 1; i < n; i++) ctx.lineTo(lerp(x0, x1, i / n) + (Math.random() - 0.5) * jag, lerp(y0, y1, i / n) + (Math.random() - 0.5) * jag);
  ctx.lineTo(x1, y1);
}

/** A smooth strip along a chain, w0 wide at the top and w1 at the tip (half widths). */
function strip(ctx, L, w0, w1) {
  const n = L.length - 1, M = n * 3, mid = [];
  for (let i = 0; i <= M; i++) {
    const k = (i / M) * n, j = Math.min(n - 1, Math.floor(k)), f = k - j, a = L[Math.max(0, j - 1)], b = L[j], c = L[j + 1], d = L[Math.min(n, j + 2)];
    const h = (p, q, r, v) => q + 0.5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - v + f * (3 * (q - r) + v - p)));
    mid.push([h(a.x, b.x, c.x, d.x), h(a.y, b.y, c.y, d.y)]);
  }
  const edge = (s) => mid.map(([x, y], i) => {
    const a = mid[Math.max(0, i - 1)], b = mid[Math.min(M, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = lerp(w0, w1, i / M) * s;
    return [x - ((b[1] - a[1]) / d) * w, y + ((b[0] - a[0]) / d) * w];
  });
  trace(ctx, [...edge(-1), ...edge(1).reverse()]);
}

export function drawTentacle(ctx, ch, m, t) {
  const L = ch.nodes, n = L.length - 1, dead = m.state === 'retreat';
  if (ch.arm) { // the short ones: soft ribbons
    strip(ctx, L, 9, 2);
    put(ctx, shade(ctx, L[0].y, L[n].y, dead ? ['rgba(80,66,130,0.8)', 'rgba(80,66,130,0.5)'] : [hexToRgba(VIOLET, 0.8), hexToRgba(PINK, 0.5)]), hexToRgba('#ffd0f0', dead ? 0.15 : 0.4), 1);
    return;
  }
  const whip = m.whip && ch.live > 0.5, color = whip ? HOT : EMP, live = dead ? 0 : ch.live;
  strip(ctx, L, 5, 2);
  put(ctx, whip ? '#7a3550' : '#2c477a', hexToRgba(whip ? '#ffc2b8' : EDGE, 0.4), 1);
  for (let j = 1; j < n; j++) { // beads, smaller toward the tip
    circle(ctx, L[j].x, L[j].y, lerp(6.4, 3.4, j / n));
    put(ctx, whip ? '#c4566a' : '#5680b8', hexToRgba(whip ? '#ffd8d0' : EDGE, 0.5), 0.8);
  }
  const { x, y } = L[n];
  if (!dead) {
    ctx.globalCompositeOperation = 'lighter';
    stamp(ctx, soft(color), x, y, 15 + 20 * live);
    ctx.globalCompositeOperation = 'source-over';
  }
  circle(ctx, x, y, 5.5);
  put(ctx, dead ? '#22365f' : color, 'rgba(255,255,255,0.7)', 1);
  // It's live: a flicker now and then, and all over it when it's about to let go.
  if (dead || Math.random() > 0.03 + live * 0.8) return;
  ctx.strokeStyle = Math.random() < 0.4 ? '#ffffff' : color;
  ctx.lineWidth = 1.2 + 0.6 * live;
  ctx.beginPath();
  for (let i = 0; i < 1 + live * 2; i++) {
    const j = Math.floor(Math.random() * (n - 2)), p = L[j], q = L[j + 3];
    bolt(ctx, p.x, p.y, q.x, q.y, 18);
  }
  ctx.stroke();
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
    // Rings running out through it, and one clean edge.
    for (let i = 0; i < 3; i++) {
      const u = (t * 0.8 + i / 3) % 1;
      ctx.strokeStyle = hexToRgba(EMP, 0.45 * (1 - u) * Math.min(1, u * 5));
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1, r * u), 0, TAU);
      ctx.stroke();
    }
    ctx.strokeStyle = '#d8fbff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, r - 1.5, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}
