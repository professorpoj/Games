// Artwork of the Almighty Lobster, painted piece by piece. Every piece is drawn nose along +x
// with its back up, and comes in three layers: the shell (which cracks), the soft core under
// it, and the burnt husk that's left once the core is gone.
import { cached, trace, armour, neon } from './neon.js';
import { TAU, mulberry32, hexToRgba } from './utils.js';

export const VOID = '#6ff2ff', EMBER = '#ff6a5c';
const DARK = '#1d0614', EDGE = '#ffa892';
export const PLATE = '#861a38', PLATE_LIT = '#c9414f';

/** Smooth curve through [x, y] points: straight between midpoints, corners rounded off. */
export function soft(ctx, pts, close = true) {
  const n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  ctx.beginPath();
  if (close) {
    ctx.moveTo(...mid(pts[n - 1], pts[0]));
    for (let i = 0; i < n; i++) ctx.quadraticCurveTo(...pts[i], ...mid(pts[i], pts[(i + 1) % n]));
    ctx.closePath();
    return;
  }
  ctx.moveTo(...pts[0]);
  for (let i = 1; i < n - 1; i++) ctx.quadraticCurveTo(...pts[i], ...mid(pts[i], pts[i + 1]));
  ctx.lineTo(...pts[n - 1]);
}

// Each piece: its outline, the box it's painted in, its own detail lines, and spots where
// barnacles have settled on the plate ([x, y, size]).
const SHAPES = {
  body: {
    box: [-82, -74, 82, 64],
    pts: [[66, -20], [52, -40], [26, -50], [-8, -54], [-40, -50], [-62, -36], [-66, -14], [-60, 14], [-46, 36], [-18, 46], [16, 46], [46, 38], [66, 18]],
    lines: [[[20, -52], [6, -30], [2, -6], [12, 18], [30, 30]], [[-60, -28], [-30, -34], [-2, -32]], [[-62, 8], [-30, 22], [6, 26], [40, 22]], [[-44, -50], [-50, -20], [-44, 20]]],
    spikes: [[44, -45, 0.5], [22, -52, 0.15], [-2, -55, 0], [-26, -53, -0.15], [-48, -46, -0.4]],
    crust: [[-24, -40, 7], [-38, -33, 5], [-12, 10, 6], [-30, 6, 4.5], [34, 4, 5], [44, -14, 4]],
  },
  head: {
    box: [-56, -54, 98, 46],
    pts: [[-40, -26], [-20, -36], [12, -34], [36, -22], [60, -21], [88, -26], [62, -10], [52, 2], [44, 16], [18, 27], [-14, 29], [-40, 20]],
    lines: [[[-34, -14], [-6, -22], [24, -18], [50, -14]], [[-36, 8], [-8, 14], [22, 12]], [[-14, -36], [-22, -8], [-16, 26]]],
    spikes: [[52, -21, 0.35], [36, -24, 0.3], [18, -32, 0.2], [-4, -36, 0]],
    crust: [[-24, -18, 5], [-14, 12, 4.5]],
  },
  tail: {
    box: [-46, -58, 46, 52],
    pts: [[-29, -26], [-18, -40], [4, -44], [24, -38], [32, -20], [30, 4], [20, 18], [10, 38], [-2, 24], [-20, 16], [-30, 2]],
    lines: [[[-26, -20], [-2, -30], [28, -22]], [[-22, -36], [-12, -10], [-16, 14]], [[2, 22], [8, 4], [24, -4]]],
    spikes: [[8, -44, 0.05]],
    crust: [[10, -26, 5.5], [18, -10, 4], [-14, 0, 4]],
  },
  fan: {
    box: [-86, -52, 44, 52],
    pts: [[34, -20], [14, -24], [-6, -38], [-34, -46], [-58, -40], [-52, -25], [-74, -16], [-78, 0], [-74, 16], [-52, 25], [-58, 40], [-34, 46], [-6, 38], [14, 24], [34, 20]],
    lines: [[[30, 0], [-4, 0], [-74, 0]], [[22, -12], [-10, -18], [-52, -28]], [[22, 12], [-10, 18], [-52, 28]], [[8, -24], [-18, -32], [-48, -40]], [[8, 24], [-18, 32], [-48, 40]], [[20, -5], [-20, -8], [-70, -10]], [[20, 5], [-20, 8], [-70, 10]]],
    spikes: [],
    crust: [[2, -10, 4.5], [-22, 12, 5]],
  },
  // The palm with its fixed finger; the moving finger is its own piece.
  claw: {
    box: [-20, -48, 126, 46],
    pts: [[-10, -9], [6, -20], [28, -34], [52, -36], [66, -26], [64, -8], [72, 2], [92, 6], [114, 0], [104, 16], [80, 28], [48, 33], [20, 28], [-4, 13]],
    lines: [[[2, -10], [26, -20], [54, -22]], [[2, 6], [30, 14], [70, 18]], [[34, -34], [28, -8], [34, 30]]],
    spikes: [[14, -26, -0.3], [32, -35, -0.1], [48, -37, 0.1]],
    crust: [[42, 2, 7], [22, 14, 5], [54, 18, 4.5]],
    teeth: [[74, 3], [84, 6], [95, 6], [104, 3]],
  },
  finger: {
    box: [-20, -34, 78, 26],
    pts: [[-10, -8], [2, -18], [24, -22], [46, -17], [64, -2], [68, 14], [54, 8], [36, 2], [14, 2], [-6, 8]],
    lines: [[[0, -8], [24, -12], [50, -4]]],
    spikes: [[10, -20, 0], [28, -22, 0.2]],
    crust: [[18, -10, 4]],
    teeth: [[18, 3], [30, 3], [42, 5], [54, 9]],
  },
};
const list = Object.keys(SHAPES);

const speck = (c, rnd, [x0, y0, x1, y1], n, color) => {
  for (let i = 0; i < n; i++) {
    const r = 0.4 + rnd() * 1.1;
    c.fillStyle = hexToRgba(color, 0.35 + rnd() * 0.6);
    c.beginPath();
    c.arc(x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0), r, 0, TAU);
    c.fill();
  }
};

/** A barnacle that has settled on the shell: ribbed cone, seen from a little above. */
function barnacle(c, x, y, r) {
  c.save();
  c.translate(x, y);
  armour(c, Array.from({ length: 9 }, (_, i) => [Math.cos((i / 9) * TAU) * r * (i % 2 ? 1 : 1.18), Math.sin((i / 9) * TAU) * r * 0.86]), '#8f80a2', '#e2d6ee', '#241a33');
  c.strokeStyle = 'rgba(36,26,51,0.7)';
  c.lineWidth = 0.8;
  c.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3;
    c.moveTo(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.4);
    c.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.84);
  }
  c.stroke();
  c.beginPath();
  c.ellipse(0, -r * 0.08, r * 0.44, r * 0.36, 0, 0, TAU);
  c.fillStyle = '#1b1024';
  c.fill();
  c.fillStyle = '#ff9a5c';
  c.beginPath();
  c.arc(0, 0, r * 0.17, 0, TAU);
  c.fill();
  c.restore();
}

/** Jagged cracks running in from the edge, with the core's light coming through. */
function cracks(c, shape, level, seed) {
  const rnd = mulberry32(seed), pts = shape.pts, n = level * 4;
  c.lineJoin = 'miter';
  for (let i = 0; i < n; i++) {
    const p = pts[Math.floor(((i + rnd() * 0.6) / n) * pts.length) % pts.length];
    let [x, y] = p, a = Math.atan2(-y, -x) + (rnd() - 0.5) * 0.9;
    const path = [[x, y]];
    for (let j = 0; j < 3 + level; j++) {
      const l = 5 + rnd() * 9;
      a += (rnd() - 0.5) * 1.7;
      path.push([(x += Math.cos(a) * l), (y += Math.sin(a) * l)]);
    }
    trace(c, path, false);
    c.strokeStyle = '#16030e';
    c.lineWidth = 2.6;
    c.stroke();
    c.strokeStyle = hexToRgba(VOID, level > 1 ? 0.95 : 0.55);
    c.lineWidth = level > 1 ? 1.4 : 0.9;
    c.stroke();
    if (level < 2 || i % 2) continue;
    // A chip has already gone.
    const [cx, cy] = path[2];
    trace(c, [[cx - 5, cy - 3], [cx + 3, cy - 6], [cx + 6, cy + 2], [cx - 1, cy + 6]]);
    c.fillStyle = '#7a4fd8';
    c.fill();
    neon(c, VOID, 1, 0.8);
  }
}

export function paintShell(c, kind, level, hot) {
  const S = SHAPES[kind], seed = 40 + list.indexOf(kind) * 17, rnd = mulberry32(seed), [x0, y0, x1, y1] = S.box;
  c.lineCap = c.lineJoin = 'round';
  // Thorns first, so they grow out from under the plate's edge.
  for (const [x, y, lean] of S.spikes) armour(c, [[x - 6, y + 5], [x - 1 + lean * 12, y - 9], [x + 6, y + 5]], hot ? '#ffffff' : '#e0705c', '#ffd9b0', DARK);
  for (const [x, y] of S.teeth || []) armour(c, [[x - 4, y + 2], [x, y + (kind === 'claw' ? -6 : 7)], [x + 4, y + 2]], '#f2d6b8', '#ffffff', DARK);
  soft(c, S.pts);
  const q = c.createLinearGradient(0, y0 + 14, 0, y1 - 10);
  q.addColorStop(0, hot ? '#ffffff' : '#e2605a');
  q.addColorStop(0.22, hot ? '#ffe2dc' : PLATE_LIT);
  q.addColorStop(0.55, hot ? '#ff9a92' : PLATE);
  q.addColorStop(1, hot ? '#c85a6a' : '#3d0b26');
  c.fillStyle = q;
  c.fill();
  c.save();
  c.clip();
  // Mottled like a real one, and with the night sky in it.
  for (let i = 0; i < 9; i++) {
    const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0), r = 8 + rnd() * 14, b = c.createRadialGradient(x, y, 0, x, y, r);
    const color = i % 3 ? '#2a0a3c' : '#ff8a6a';
    b.addColorStop(0, hexToRgba(color, i % 3 ? 0.5 : 0.28));
    b.addColorStop(1, hexToRgba(color, 0));
    c.fillStyle = b;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speck(c, rnd, S.box, 46, '#ffd9b0');
  speck(c, rnd, S.box, 16, '#ffffff');
  for (const line of S.lines) {
    // A groove: dark, with light catching its lower lip.
    soft(c, line, false);
    c.strokeStyle = 'rgba(29,6,20,0.8)';
    c.lineWidth = 2.6;
    c.stroke();
    c.save();
    c.translate(0, 1.7);
    soft(c, line, false);
    c.strokeStyle = 'rgba(255,190,160,0.35)';
    c.lineWidth = 1;
    c.stroke();
    c.restore();
  }
  c.restore();
  for (const b of S.crust) barnacle(c, ...b);
  if (level) {
    c.save();
    soft(c, S.pts);
    c.clip();
    cracks(c, S, level, seed + 3);
    c.restore();
  }
  soft(c, S.pts);
  c.strokeStyle = DARK;
  c.lineWidth = 3.4;
  c.stroke();
  neon(c, hot ? '#ffffff' : EMBER, 1.5, 0.6);
  c.strokeStyle = EDGE;
  c.lineWidth = 0.9;
  c.stroke();
}

/** What the shell was protecting: glowing flesh with a nebula in it. */
export function paintCore(c, kind, hot) {
  const S = SHAPES[kind], rnd = mulberry32(90 + list.indexOf(kind) * 13), [x0, y0, x1, y1] = S.box;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const pts = S.pts.map(([x, y]) => [cx + (x - cx) * 0.9, cy + (y - cy) * 0.86]);
  c.lineCap = c.lineJoin = 'round';
  soft(c, pts);
  const q = c.createLinearGradient(0, y0 + 14, 0, y1 - 10);
  q.addColorStop(0, hot ? '#ffffff' : '#e6a8ff');
  q.addColorStop(0.45, hot ? '#f0d0ff' : '#a24fe0');
  q.addColorStop(1, hot ? '#b98aff' : '#3a1a86');
  c.fillStyle = q;
  c.fill();
  c.save();
  c.clip();
  for (let i = 0; i < 12; i++) {
    const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0), r = 9 + rnd() * 16, b = c.createRadialGradient(x, y, 0, x, y, r);
    const color = ['#6ff2ff', '#ff6ad5', '#ffffff'][i % 3];
    b.addColorStop(0, hexToRgba(color, i % 3 === 2 ? 0.45 : 0.6));
    b.addColorStop(1, hexToRgba(color, 0));
    c.fillStyle = b;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Faint muscle fibres running along it, branching veins, and something bright beating deep inside.
  c.strokeStyle = 'rgba(70,20,130,0.3)';
  c.lineWidth = 1.6;
  for (let i = 1; i < 6; i++) {
    const y = y0 + ((y1 - y0) * i) / 6;
    soft(c, [[x0, y + 6], [x0 + (x1 - x0) * 0.3, y - 7 + rnd() * 6], [x0 + (x1 - x0) * 0.7, y + rnd() * 8], [x1, y - 4]], false);
    c.stroke();
  }
  const heart = c.createRadialGradient(cx, cy, 0, cx, cy, (y1 - y0) * 0.3);
  heart.addColorStop(0, 'rgba(255,255,255,0.95)');
  heart.addColorStop(0.35, 'rgba(255,190,240,0.75)');
  heart.addColorStop(1, 'rgba(255,79,216,0)');
  c.fillStyle = heart;
  c.fillRect(x0, y0, x1 - x0, y1 - y0);
  for (let i = 0; i < 7; i++) {
    let x = cx + (rnd() - 0.5) * 10, y = cy + (rnd() - 0.5) * 8, q = (i / 7) * TAU + rnd() * 0.5;
    const vein = [[x, y]];
    for (let j = 0; j < 6; j++) {
      q += (rnd() - 0.5) * 1.1;
      vein.push([(x += Math.cos(q) * (x1 - x0) * 0.1), (y += Math.sin(q) * (y1 - y0) * 0.1)]);
    }
    soft(c, vein, false);
    c.strokeStyle = 'rgba(111,242,255,0.28)';
    c.lineWidth = 3;
    c.stroke();
    c.strokeStyle = 'rgba(214,252,255,0.75)';
    c.lineWidth = 1;
    c.stroke();
  }
  speck(c, rnd, S.box, 40, '#ffffff');
  c.restore();
  soft(c, pts);
  neon(c, VOID, 2, 1);
}

/** Burnt out: a thin dark cord with embers still in it. */
export function paintHusk(c, kind) {
  const S = SHAPES[kind], rnd = mulberry32(140 + list.indexOf(kind)), [x0, y0, x1, y1] = S.box, cy = (y0 + y1) / 2;
  const pts = S.pts.map(([x, y], i) => [x * 0.96, cy + (y - cy) * (0.46 + (i % 2) * 0.1)]);
  soft(c, pts);
  c.fillStyle = '#1c1424';
  c.fill();
  c.save();
  c.clip();
  c.lineWidth = 1.3;
  for (let i = 0; i < 9; i++) {
    const x = x0 + rnd() * (x1 - x0), y = cy + (rnd() - 0.5) * 30;
    trace(c, [[x, y], [x + 6 + rnd() * 6, y + (rnd() - 0.5) * 12], [x + 14 + rnd() * 8, y + (rnd() - 0.5) * 14]], false);
    c.strokeStyle = i % 3 ? 'rgba(90,70,110,0.8)' : 'rgba(255,122,60,0.7)';
    c.stroke();
  }
  c.restore();
  soft(c, pts);
  c.strokeStyle = '#6a5a80';
  c.lineWidth = 1.2;
  c.stroke();
}

/** Draw a piece at the origin. `look` is 'shell0'..'shell2', 'core' or 'husk'. */
export function drawPiece(ctx, kind, look, hot = false) {
  cached(ctx, `lob|${kind}|${look}|${hot}`, SHAPES[kind].box, (c) => {
    if (look === 'core') paintCore(c, kind, hot);
    else if (look === 'husk') paintHusk(c, kind);
    else paintShell(c, kind, +look[5], hot);
  });
}

/** The plate of a piece, split into `n` jagged shards: { clip, x, y, len, thick } in the piece's own frame. */
export function shardsOf(kind, n) {
  const { pts } = SHAPES[kind], xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = (x1 - x0) / n;
  const edge = (i) => [-1.2, -0.5, 0, 0.5, 1.2].map((v, j) => [x0 + w * i + (i === 0 || i === n ? (i ? 14 : -14) : (j % 2 ? 7 : -7)), v * (y1 - y0) * 0.6 + (y0 + y1) / 2]);
  return Array.from({ length: n }, (_, i) => ({
    clip: [...edge(i), ...edge(i + 1).reverse()], x: x0 + w * (i + 0.5), y: (y0 + y1) / 2, len: w * 0.95, thick: (y1 - y0) * 0.55,
  }));
}

/** An armoured limb segment between two world points, `w0` wide at the start and `w1` at the end. */
export function bone(ctx, a, b, w0, w1, hot, burnt) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
  const at = (k, w) => [a.x + dx * k + nx * w, a.y + dy * k + ny * w], out = ny > 0 ? -1 : 1;
  if (!burnt) {
    for (const k of [0.3, 0.5, 0.7]) armour(ctx, [at(k - 0.045, w1 * 0.8 * out), at(k + 0.03, (w1 + 11) * out), at(k + 0.055, w1 * 0.8 * out)], hot ? '#ffffff' : '#e0705c', '#ffd9b0', DARK);
  }
  armour(ctx, [at(0, w0 * 0.7), at(0.12, w0), at(0.75, w1), at(1, w1 * 0.8), at(1, -w1 * 0.8), at(0.75, -w1), at(0.12, -w0), at(0, -w0 * 0.7)], hot ? '#ffffff' : burnt ? '#2a1c30' : PLATE, burnt ? '#6a5a80' : EDGE, DARK);
  // Light along the upper side.
  trace(ctx, [at(0.1, w0 * 0.8 * out), at(0.8, w1 * 0.8 * out), at(0.8, w1 * 0.25 * out), at(0.1, w0 * 0.3 * out)]);
  ctx.fillStyle = hot ? '#ffffff' : burnt ? '#3d2c48' : PLATE_LIT;
  ctx.fill();
  // Rings where the plates of the limb meet.
  for (const k of [0.16, 0.86]) {
    const w = (k < 0.5 ? w0 : w1) * 0.95;
    trace(ctx, [at(k, w), at(k + 0.02, 0), at(k, -w)], false);
    ctx.strokeStyle = DARK;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export function joint(ctx, p, r, hot, burnt) {
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, TAU);
  ctx.fillStyle = hot ? '#ffffff' : burnt ? '#2a1c30' : '#4d0f2a';
  ctx.fill();
  ctx.strokeStyle = DARK;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.strokeStyle = burnt ? '#6a5a80' : EDGE;
  ctx.lineWidth = 0.9;
  ctx.stroke();
}
