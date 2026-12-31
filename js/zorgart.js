// Artwork of the Armada Arsenal MegaZorg: a war machine built like a chimera, with a falcon's head and
// wings, a lion for a chest, a ram for a shoulder and a serpent for a tail.
//
// It's made the way MechaJelly and the mothership are, out of plain shapes laid one over another. Each
// is one soft gradient with one thin light edge, and throws a soft shadow on whatever is under it. What
// makes it a machine is what the shapes are: plates, hinges, pistons, vents, fans, collars and hoses.
//
// It comes apart the way it's put together: armour outside, the works under that, and inside them the
// cores that run it. Every piece is painted twice: as metal, and again as just its lights (`LIT`).
import { TAU, mulberry32, hexToRgba, lerp } from './utils.js';

// What it's made of. Each is how the light falls on a shape, from its top to its bottom, and its edge.
const MAT = {
  light: ['#b9c9e6', '#7c91ba', '#4a5d8b', '#e2ecff'],  // the plates on top: faces, sleeves
  plate: ['#8197c1', '#526993', '#2d3d66', '#bcd3ff'],  // most of the armour
  deep: ['#4b5e8b', '#2f3e66', '#192344', '#9db7ea'],   // the plates underneath
  brass: ['#e8c587', '#b0874a', '#664926', '#ffe9c0'],  // the mane, the coils and the trim
  umber: ['#b18c57', '#7d5d35', '#46321d', '#e8c892'],
  works: ['#717c93', '#454f65', '#242b3b', '#b4c0d8'],  // the machinery
  iron: ['#465066', '#2c3446', '#161b28', '#8492ae'],
  bright: ['#eaf0fa', '#aab7ce', '#667490', '#ffffff'], // rods and teeth
  copper: ['#d99b6e', '#965a3c', '#52321f', '#ffd2b0'],
  dark: ['#1a2240', '#10162e', '#0a0e1e', '#5a6a94'],   // holes
};
export const POWER = '#6ff0ff', AMBER = '#ffc24a', HEART = '#ff5fd2';
const HEAT = '#ff7a2a', RED = '#ff4a3a';
const RES = 2, PAD = 8; // pixels to a unit, and the room left round a piece for its glow

let LIT = false; // painting only its lights
let ink = null;  // the part of the canvas that's been painted on: [x0, y0, x1, y1] in pixels
/** A box and m round it, in pixels. */
function pixels(c, [x0, y0, x1, y1], m) {
  const t = c.getTransform(), at = [[x0 - m, y0 - m], [x1 + m, y0 - m], [x1 + m, y1 + m], [x0 - m, y1 + m]].map(([x, y]) => [t.a * x + t.c * y + t.e, t.b * x + t.d * y + t.f]), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
/** Note that something's been painted there. */
function mark(c, box, m) {
  const [x0, y0, x1, y1] = pixels(c, box, m);
  ink = ink ? [Math.min(ink[0], x0), Math.min(ink[1], y0), Math.max(ink[2], x1), Math.max(ink[3], y1)] : [x0, y0, x1, y1];
}
/** Is there anything there yet? */
function inked(c, box, m) {
  if (!ink) return false;
  const [x0, y0, x1, y1] = pixels(c, box, m);
  return x0 < ink[2] && x1 > ink[0] && y0 < ink[3] && y1 > ink[1];
}

// ---------------------------------------------------------------- shapes
//
// Every shape knows its own box, so that what fills it can run from its top to its bottom.

const shape = (path, x0, y0, x1, y1) => ({ path, box: [x0, y0, x1, y1] });
/** Straight sides, and corners rounded off by r (or by a point's own third number). */
function poly(pts, r = 3) {
  const p = new Path2D(), n = pts.length, xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  pts.forEach(([x, y, own = r], i) => {
    const toward = ([qx, qy]) => { const l = Math.hypot(qx - x, qy - y) || 1, k = Math.min(own, l * 0.48) / l; return [x + (qx - x) * k, y + (qy - y) * k]; };
    p[i ? 'lineTo' : 'moveTo'](...toward(pts[(i + n - 1) % n]));
    p.quadraticCurveTo(x, y, ...toward(pts[(i + 1) % n]));
  });
  p.closePath();
  return shape(p, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
}
function rect(x, y, w, h, r = 3) {
  const p = new Path2D();
  p.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  return shape(p, x, y, x + w, y + h);
}
function disc(x, y, r) {
  const p = new Path2D();
  p.arc(x, y, r, 0, TAU);
  return shape(p, x - r, y - r, x + r, y + r);
}
/** Part of a ring, from one angle to another. */
function band(x, y, r0, r1, a, b) {
  const p = new Path2D();
  p.arc(x, y, r1, a, b);
  p.arc(x, y, r0, b, a, true);
  p.closePath();
  return shape(p, x - r1, y - r1, x + r1, y + r1);
}
/** n points round a circle. */
const round = (x, y, r, n, turn = 0) => Array.from({ length: n }, (_, i) => { const a = turn + (i / n) * TAU; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });
/** A gear with n teeth. */
const gear = (x, y, r, n, deep = 2.6) => poly(Array.from({ length: n * 4 }, (_, i) => { const a = ((i + [0.12, 0, 0, -0.12][i % 4]) / (n * 4)) * TAU, q = i % 4 === 1 || i % 4 === 2 ? r : r - deep; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; }), 0.5);
/** The same points on the other side of x. */
const flip = (pts, x) => pts.map(([px, py, r]) => [2 * x - px, py, r]);
const spread = (x0, y0, x1, y1, n) => Array.from({ length: n }, (_, i) => [lerp(x0, x1, n > 1 ? i / (n - 1) : 0), lerp(y0, y1, n > 1 ? i / (n - 1) : 0)]);

// ---------------------------------------------------------------- paint

/** One layer: a shape, its shadow on what's under it, and its edge. */
function plate(c, s, mat, { edge = 0.5, w = 1, drop = 1 } = {}) {
  if (LIT) { // it hides the lights behind it
    if (!inked(c, s.box, 0)) return;
    c.globalCompositeOperation = 'destination-out';
    c.fill(s.path);
    c.globalCompositeOperation = 'source-over';
    return;
  }
  mark(c, s.box, 1);
  const [hi, mid, lo, rim] = MAT[mat], [, y0, , y1] = s.box, q = c.createLinearGradient(0, y0, 0, y1);
  q.addColorStop(0, hi);
  q.addColorStop(0.5, mid);
  q.addColorStop(1, lo);
  if (drop) {
    c.save();
    c.globalCompositeOperation = 'source-atop';
    c.shadowColor = 'rgba(4,7,24,0.75)';
    c.shadowBlur = 5 * RES * drop;
    c.shadowOffsetY = 1.8 * RES * drop;
    c.fillStyle = mid;
    c.fill(s.path);
    c.restore();
  }
  c.fillStyle = q;
  c.fill(s.path);
  if (!edge) return;
  c.strokeStyle = hexToRgba(rim, edge);
  c.lineWidth = w;
  c.lineJoin = 'round';
  c.stroke(s.path);
}
/** A light. With the power off it's a dark slot. */
function lamp(c, s, color, glow = 5) {
  const [, y0, , y1] = s.box;
  if (!LIT) {
    c.fillStyle = '#121830';
    c.fill(s.path);
    c.strokeStyle = 'rgba(188,211,255,0.3)';
    c.lineWidth = 0.7;
    c.stroke(s.path);
    return;
  }
  mark(c, s.box, glow);
  const q = c.createLinearGradient(0, y0, 0, y1);
  q.addColorStop(0, '#ffffff');
  q.addColorStop(0.75, color);
  c.save();
  c.shadowColor = color;
  c.shadowBlur = glow * RES;
  c.fillStyle = color;
  c.fill(s.path);
  c.restore();
  c.fillStyle = q;
  c.fill(s.path);
}
/** Where two plates meet. */
function seam(c, ...lines) {
  if (LIT) return;
  c.lineCap = c.lineJoin = 'round';
  for (const [dy, color] of [[0.9, 'rgba(220,232,255,0.2)'], [0, 'rgba(8,12,34,0.42)']]) {
    c.strokeStyle = color;
    c.lineWidth = 1;
    c.beginPath();
    for (const pts of lines) pts.forEach(([x, y], i) => (i ? c.lineTo(x, y + dy) : c.moveTo(x, y + dy)));
    c.stroke();
  }
}
function bolts(c, pts, r = 1.3) {
  if (LIT) return;
  for (const [k, dy, color] of [[1.5, 0.3, 'rgba(8,12,34,0.45)'], [1, 0, 'rgba(226,236,255,0.62)']]) {
    c.fillStyle = color;
    for (const [x, y] of pts) {
      c.beginPath();
      c.arc(x, y + dy, r * k, 0, TAU);
      c.fill();
    }
  }
}
/** Slats across a recess, with heat behind them if there's a colour. */
function vent(c, x, y, w, h, n, color) {
  plate(c, rect(x, y, w, h, 3), 'dark', { edge: 0.35, drop: 0 });
  const g = h / n;
  for (let i = 0; i < n; i++) {
    const s = rect(x + 2.4, y + g * i + g * 0.24, w - 4.8, g * 0.52, g * 0.26);
    if (color) lamp(c, s, color, 3);
    else plate(c, s, 'works', { edge: 0.25, drop: 0 });
  }
}
/** Paint along a line as if it ran along +x. */
function on(c, x0, y0, x1, y1, fn) {
  c.save();
  c.translate(x0, y0);
  c.rotate(Math.atan2(y1 - y0, x1 - x0));
  fn(Math.hypot(x1 - x0, y1 - y0));
  c.restore();
}
const beam = (c, x0, y0, x1, y1, w, mat, o) => on(c, x0, y0, x1, y1, (l) => plate(c, rect(-w / 2, -w / 2, l + w, w, w * 0.35), mat, o));
/** A joint: discs on discs, bolted round the edge, with a light in the middle. */
function hinge(c, x, y, r, mat = 'light', color = AMBER) {
  plate(c, disc(x, y, r), mat);
  if (r > 9) bolts(c, round(x, y, r * 0.8, Math.round(r * 0.62)), r * 0.075);
  plate(c, disc(x, y, r * 0.6), 'deep', { drop: 0.6 });
  plate(c, disc(x, y, r * 0.42), mat, { drop: 0.4 });
  if (color) lamp(c, disc(x, y, r * 0.22), color, 4);
}
/** A hydraulic ram. The cylinder takes up `k` of the way, and the rod does the rest. */
function piston(c, x0, y0, x1, y1, w, mat = 'works', k = 0.56) {
  on(c, x0, y0, x1, y1, (l) => {
    plate(c, rect(l * k - 3, -w * 0.23, l * (1 - k) + 3, w * 0.46, 1), 'bright', { drop: 0.5 });
    plate(c, rect(0, -w / 2, l * k, w, w * 0.25), mat, { drop: 0.8 });
    plate(c, rect(l * k - w * 0.4, -w * 0.62, w * 0.44, w * 1.24, 1.2), mat, { drop: 0.4 });
  });
  for (const [x, y] of [[x0, y0], [x1, y1]]) {
    plate(c, disc(x, y, w * 0.56), mat, { drop: 0.6 });
    bolts(c, [[x, y]], w * 0.16);
  }
}
/** A hose: a soft round line. */
function hose(c, d, w, mat) {
  const p = new Path2D(d), [hi, mid, lo] = MAT[mat];
  c.lineCap = c.lineJoin = 'round';
  if (LIT) {
    c.globalCompositeOperation = 'destination-out';
    c.lineWidth = w;
    c.stroke(p);
    c.globalCompositeOperation = 'source-over';
    return;
  }
  const at = d.match(/-?[\d.]+/g).map(Number), xs = at.filter((_, i) => i % 2 === 0), ys = at.filter((_, i) => i % 2);
  mark(c, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], w / 2);
  c.save();
  c.globalCompositeOperation = 'source-atop';
  c.shadowColor = 'rgba(4,7,24,0.7)';
  c.shadowBlur = 4 * RES;
  c.shadowOffsetY = 1.5 * RES;
  c.strokeStyle = lo;
  c.lineWidth = w;
  c.stroke(p);
  c.restore();
  for (const [k, color, d2] of [[1, lo, 0], [0.72, mid, -w * 0.08], [0.24, hi, -w * 0.2]]) {
    c.save();
    c.translate(d2 * 0.6, d2);
    c.strokeStyle = color;
    c.lineWidth = w * k;
    c.stroke(p);
    c.restore();
  }
}
/** A fan behind a ring. */
function fan(c, x, y, r, mat = 'light', color = AMBER, n = 9) {
  plate(c, disc(x, y, r), mat);
  bolts(c, round(x, y, r * 0.88, 12), r * 0.05);
  plate(c, disc(x, y, r * 0.76), 'dark', { drop: 0 });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, at = (q, d) => [x + Math.cos(a + d) * q * r, y + Math.sin(a + d) * q * r];
    plate(c, poly([at(0.2, 0), at(0.72, 0.16), at(0.72, 0.5), at(0.24, 0.6)], 1.5), 'works', { edge: 0.4, drop: 0.3 });
  }
  plate(c, disc(x, y, r * 0.26), mat, { drop: 0.5 });
  if (color) lamp(c, disc(x, y, r * 0.12), color, 3);
}
/** Warning stripes. */
function hazard(c, x, y, w, h) {
  if (LIT) return;
  c.save();
  c.clip(rect(x, y, w, h, 1.5).path);
  c.fillStyle = '#20222c';
  c.fillRect(x, y, w, h);
  c.fillStyle = '#c0964a';
  for (let i = -h; i < w + h; i += 9) {
    c.beginPath();
    [[x + i, y + h], [x + i + h, y], [x + i + h + 4.5, y], [x + i + 4.5, y + h]].forEach(([px, py]) => c.lineTo(px, py));
    c.fill();
  }
  c.restore();
}
/** It fades into the dark further down. */
function sink(c, y0, y1) {
  const q = c.createLinearGradient(0, y0, 0, y1), k = LIT ? '0,0,0' : '6,8,22';
  q.addColorStop(0, `rgba(${k},0)`);
  q.addColorStop(1, `rgba(${k},0.95)`);
  c.globalCompositeOperation = LIT ? 'destination-out' : 'source-atop';
  c.fillStyle = q;
  c.fillRect(-170, y0, 340, 400);
  c.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- the pieces
//
// Those that turn are painted about their joint, pointing along +x. The rest are painted where they
// sit on the body, whose middle is at (0, 0). It faces left. The biggest are painted in stages, a
// yield between each, so that the game never has to stop and wait for one.

/** Where things are on the body. */
export const AT = {
  neck: [-14, -94], ram: [-106, -62], rear: [98, -72], heart: [-20, 6], dynamo: [4, 128], maw: [-24, 47],
  wings: [[-44, -78], [48, -80]], tail: [70, 168], magazine: [104, 118],
};
export const UPPER = 92, BONE = 122; // how long its upper arms are, and the bones of its wings
export const SUN = [-13, -71];       // the disc on its crown, from the middle of its skull

const PIECES = {
  // The skeleton under everything: spine, ribs, hoses, and the two sockets its cores sit in.
  frame: {
    box: [-150, -116, 152, 344],
    *paint(c) {
      plate(c, poly([[-94, -74], [-58, -102], [38, -102], [90, -78], [99, -36], [82, 32], [60, 82], [68, 118], [98, 222], [130, 342], [-128, 342], [-96, 222], [-66, 118], [-56, 82], [-86, 32], [-104, -34]], 10), 'iron');
      plate(c, poly([[-80, -66], [-50, -90], [32, -90], [76, -68], [84, -34], [68, 28], [47, 82], [55, 118], [82, 222], [108, 342], [-106, 342], [-80, 222], [-53, 118], [-43, 82], [-72, 28], [-89, -32]], 8), 'dark', { edge: 0.3 });
      for (let i = 4; i >= 0; i--) for (const s of [-1, 1]) hose(c, `M${-4 + s * 8} ${-62 + i * 26}Q${-4 + s * 60} ${-78 + i * 26} ${-3 + s * (91 - i * 6)} ${-44 + i * 26}`, 11 - i * 0.6, 'works');
      for (const [d, m, w] of [['M-60-90C-90-40-40 0-62 60S-40 120-54 190', 'copper', 5], ['M58-88C84-30 40 10 66 58S42 130 62 196', 'umber', 5], ['M40-92C60-40 30 20 50 72', 'deep', 4.4], ['M-44-94C-66-50-30 6-48 72', 'deep', 4.4]]) hose(c, d, w, m);
      beam(c, -84, -80, 80, -78, 17, 'works');
      bolts(c, spread(-84, -80, 80, -78, 12), 1.7);
      yield;
      for (let y = -92; y < 200; y += 14.5) plate(c, rect(-17, y, 28, 11.5, 3), 'works', { drop: 0.7 });
      bolts(c, spread(-3, -86, -3, 190, 20), 1.4);
      for (const s of [-1, 1]) piston(c, s * 45, 70, s * 60, 134, 12);
      for (const [x, y, r] of [[...AT.heart, 53], [...AT.dynamo, 43]]) {
        for (const [px, py] of round(x, y, r, 4, 0.785)) beam(c, x, y, px + (px - x) * 0.12, py + (py - y) * 0.12, 15, 'works');
        plate(c, disc(x, y, r), 'works');
        bolts(c, round(x, y, r - 4.5, 20), 1.5);
        plate(c, disc(x, y, r - 9), 'iron', { drop: 0.5 });
        plate(c, disc(x, y, r - 14), 'dark', { edge: 0.25 });
        for (const q of [0.62, 0.36]) plate(c, disc(x, y, (r - 14) * q), 'dark', { edge: 0.25, drop: 0 });
      }
      sink(c, 128, 230);
    },
  },

  // ---- chest: the lion
  'chest.armour': {
    box: [-126, -120, 122, 108],
    *paint(c) {
      plate(c, poly([[-102, -62], [-62, -98], [58, -98], [98, -70], [101, -30], [82, 40], [48, 84], [-10, 97], [-60, 80], [-90, 40], [-108, -28]], 14), 'deep');
      // Its works show down the side of the mane.
      plate(c, poly([[26, -40], [72, -40], [66, 24], [52, 62], [20, 70]], 5), 'dark', { edge: 0.25, drop: 0 });
      for (let y = -26; y < 60; y += 11) beam(c, 30, y + 3, 66, y - 3, 5, 'works', { drop: 0.6 });
      piston(c, 60, -36, 50, 44, 9);
      hose(c, 'M44-36C58-8 34 30 38 82', 5, 'copper');
      // Slats down both sides, the upper ones over the lower.
      for (let i = 3; i >= 0; i--) {
        const y = -44 + i * 31;
        plate(c, poly([[-30, y], [-107 + i * 5, y - 8], [-105 + i * 11, y + 24], [-93 + i * 13, y + 35], [-30, y + 40]], 3), 'plate');
        plate(c, poly([[68 - i * 9, y - 2], [97 - i * 6, y - 8], [102 - i * 6.6, y - 2], [100 - i * 11, y + 24], [89 - i * 14, y + 35], [59 - i * 11, y + 38]], 2.5), i % 2 ? 'plate' : 'light');
        seam(c, [[71 - i * 9.6, y + 4], [66 - i * 10.4, y + 31]]);
        bolts(c, [[95 - i * 8, y], [92 - i * 11, y + 21], [66 - i * 10, y + 33]], 1.5);
        if (i > 1) lamp(c, rect(78 - i * 11, y + 13, 16, 4, 2), AMBER);
      }
      fan(c, 82, -8, 16);
      yield;
      // The yoke across its shoulders.
      plate(c, poly([[-101, -58], [-64, -95], [-44, -101], [30, -101], [58, -95], [97, -68], [98, -46], [86, -36], [46, -30], [-72, -30], [-92, -36], [-103, -44]], 5), 'light');
      seam(c, [[29, -100], [25, -32]], [[63, -92], [59, -33]], [[-62, -94], [-60, -31]]);
      bolts(c, [...spread(34, -95, 56, -90, 3), ...spread(66, -40, 86, -43, 3), [92, -64], [-94, -57], [-93, -42]], 1.6);
      vent(c, 65, -78, 24, 24, 4);
      lamp(c, rect(33, -46, 20, 4.4, 2.2), AMBER);
      // The bearing its neck turns in.
      const [nx, ny] = [-14, -100], open = [0.05, Math.PI - 0.05];
      plate(c, band(nx, ny, 50, 72, ...open), 'brass');
      seam(c, ...Array.from({ length: 11 }, (_, i) => { const a = 0.3 + i * 0.254; return [[nx + Math.cos(a) * 59, ny + Math.sin(a) * 59], [nx + Math.cos(a) * 71, ny + Math.sin(a) * 71]]; }));
      plate(c, band(nx, ny, 36, 58, ...open), 'deep');
      for (let i = 0; i < 9; i++) lamp(c, disc(nx + Math.cos(0.32 + i * 0.3125) * 50, ny + Math.sin(0.32 + i * 0.3125) * 50, 1.9), AMBER, 3);
      plate(c, band(nx, ny, 0, 42, ...open), 'plate');
      plate(c, band(nx, ny, 0, 31, ...open), 'dark');
      yield;
      yield* lion(c, true);
    },
  },
  'jaw.armour': { box: [-62, 26, 14, 88], paint: (c) => jaw(c, true) },
  'chest.works': {
    box: [-126, -120, 122, 108],
    *paint(c) {
      plate(c, poly([[-98, -60], [-78, -90], [-40, -100], [20, -100], [72, -92], [93, -66], [96, -30], [78, 34], [54, 74], [10, 90], [-34, 90], [-70, 72], [-88, 36], [-100, -24]], 8), 'iron');
      plate(c, poly([[28, -84], [66, -80], [84, -60], [87, -30], [70, 30], [48, 66], [20, 78]], 6), 'dark', { edge: 0.3 });
      // Coolant going round, a radiator, and the gears that open its jaws.
      for (const [d, w, m] of [['M40-84C44-40 92-30 78 10S40 40 34 78', 8, 'copper'], ['M54-82C60-50 76-46 90-40', 7, 'umber'], ['M30-70C34-20 70 0 60 40S30 60 22 80', 6, 'deep']]) hose(c, d, w, m);
      plate(c, gear(58, 34, 17, 14), 'works');
      hinge(c, 58, 34, 10, 'brass', null);
      plate(c, gear(80, 13, 11, 9), 'umber');
      hinge(c, 80, 13, 6, 'works', null);
      vent(c, 52, -38, 36, 34, 5, HEAT);
      piston(c, 30, -42, 40, 14, 10);
      plate(c, poly([[36, 62], [56, 56], [50, 72], [36, 80]], 3), 'works');
      lamp(c, rect(39, 65, 9, 3.4, 1.7), AMBER);
      yield;
      beam(c, -88, -68, 84, -72, 20, 'works');
      plate(c, poly([[-60, -98], [20, -98], [70, -90], [76, -78], [-72, -76]], 5), 'works');
      bolts(c, [...spread(30, -71, 88, -72, 6), ...spread(24, -91, 64, -85, 4), [-90, -68], [-80, -68]], 1.7);
      hazard(c, 28, -84, 40, 6);
      const [nx, ny] = [-14, -100];
      plate(c, band(nx, ny, 38, 60, 0.05, Math.PI - 0.05), 'works');
      bolts(c, Array.from({ length: 13 }, (_, i) => [nx + Math.cos(0.3 + i * 0.212) * 54, ny + Math.sin(0.3 + i * 0.212) * 54]), 1.7);
      plate(c, band(nx, ny, 0, 44, 0.05, Math.PI - 0.05), 'dark');
      yield;
      yield* lion(c, false);
    },
  },
  'jaw.works': { box: [-62, 26, 14, 88], paint: (c) => jaw(c, false) },
  // The heart: a ring of plasma in a cage of magnets.
  'chest.core': {
    box: [-80, -54, 40, 66],
    paint(c) {
      const [x, y] = AT.heart, n = 14;
      plate(c, band(x, y, 40, 47, 0, TAU - 0.001), 'iron');
      for (let i = 0; i < n; i++) {
        c.save();
        c.translate(x, y);
        c.rotate((i / n) * TAU);
        plate(c, poly([[24, -5.5], [48, -8.5], [48, 8.5], [24, 5.5]], 2), i % 2 ? 'copper' : 'works', { drop: 0.5 });
        if (i % 2) seam(c, ...[29, 34, 39, 44].map((k) => [[k, -k * 0.17], [k, k * 0.17]]));
        else bolts(c, [[30, 0], [42, 0]], 1.5);
        c.restore();
      }
    },
  },

  // ---- waist: a belt, and plates hanging from it
  'waist.armour': {
    box: [-116, 76, 118, 224],
    paint(c) {
      const x = (u, y) => lerp(-62, 66, u) + (u - 0.48) * (y - 98) * 0.62;
      for (const [u0, u1] of [[0, 0.15], [0.85, 1], [0.13, 0.28], [0.72, 0.87], [0.26, 0.4], [0.6, 0.74]]) {
        const drop = (a, b, mat) => plate(c, poly([[x(u0, a), a], [x(u1, a), a], [x(u1, b), b], [x(u0, b), b]], 3), mat), m = (u0 + u1) / 2;
        drop(146, 222, 'deep');
        drop(98, 156, 'plate');
        bolts(c, [[x(u0 + 0.035, 112), 112], [x(u1 - 0.035, 112), 112]], 1.5);
        lamp(c, rect(x(m, 144) - 5.5, 142, 11, 4, 2), AMBER, 4);
        seam(c, [[x(m, 158), 158], [x(m, 220), 220]]);
      }
      // The apron: chevrons on a plate, and the hatch over the dynamo.
      plate(c, poly([[-25, 98], [29, 98], [44, 222], [-37, 222]], 4), 'plate');
      for (let i = 4; i >= 0; i--) {
        const y = 144 + i * 17, w = 33 + i * 2;
        plate(c, poly([[4 - w, y], [4, y + 13], [4 + w, y], [4 + w, y + 13], [4, y + 27], [4 - w, y + 13]], 2.5), i % 2 ? 'umber' : 'light');
      }
      plate(c, disc(...AT.dynamo, 24), 'light');
      bolts(c, round(...AT.dynamo, 20, 12, 0.26), 1.5);
      fan(c, ...AT.dynamo, 16, 'plate', POWER, 8);
      // The belt.
      plate(c, poly([[-75, 86], [-67, 78], [71, 78], [79, 86], [79, 98], [71, 106], [-67, 106], [-75, 98]], 2), 'light');
      seam(c, ...[-52, -34, 42, 60].map((q) => [[q, 79], [q, 105]]));
      for (const q of [-61, -43, 51, 67]) lamp(c, rect(q - 5, 89, 10, 5, 2.5), AMBER, 4);
      bolts(c, [-52, -34, 42, 60].flatMap((q) => [[q - 4, 83], [q - 4, 101], [q + 4, 83], [q + 4, 101]]), 1.1);
      plate(c, poly([[-20, 80], [28, 80], [33, 92], [26, 107], [-18, 107], [-25, 92]], 4), 'brass');
      plate(c, poly([[-13, 85], [21, 85], [25, 92.5], [20, 101], [-12, 101], [-17, 92.5]], 3), 'deep', { drop: 0.6 });
      for (const q of [-7, 4, 15]) lamp(c, rect(q - 3.5, 90, 7, 5.5, 2), AMBER, 4);
      sink(c, 138, 236);
    },
  },
  'waist.works': {
    box: [-116, 76, 118, 224],
    paint(c) {
      plate(c, poly([[-62, 84], [66, 84], [74, 112], [96, 222], [-94, 222], [-72, 112]], 6), 'iron');
      for (const s of [-1, 1]) {
        hose(c, `M${4 + s * 30} 168C${4 + s * 50} 182 ${4 + s * 44} 204 ${4 + s * 56} 222`, 9, 'copper');
        vent(c, 4 + s * 58 - 14, 114, 28, 38, 6, HEAT);
        piston(c, 4 + s * 47, 160, 4 + s * 74, 216, 12);
      }
      // The casing of the turbine.
      plate(c, poly(round(4, 128, 42, 8, 0.3927), 4), 'works');
      bolts(c, round(4, 128, 37, 8, 0.3927), 2);
      plate(c, disc(4, 128, 32), 'iron');
      plate(c, disc(4, 128, 27), 'works');
      for (const [px, py] of round(4, 128, 22, 6)) plate(c, disc(px, py, 5), 'dark', { edge: 0.3, drop: 0 });
      lamp(c, band(4, 128, 12, 15.5, 0, TAU - 0.001), POWER, 4);
      plate(c, disc(4, 128, 11), 'light', { drop: 0.5 });
      bolts(c, round(4, 128, 6.5, 6), 1.3);
      beam(c, -58, 91, 62, 91, 17, 'works');
      bolts(c, spread(-60, 91, 64, 91, 12), 1.7);
      hazard(c, -30, 96, 68, 5);
      sink(c, 138, 236);
    },
  },
  // The dynamo's windings. (The rotor turns: see dynamo().)
  'waist.core': {
    box: [-42, 82, 50, 174],
    paint(c) {
      const [x, y] = AT.dynamo;
      plate(c, band(x, y, 33, 40, 0, TAU - 0.001), 'iron');
      for (let i = 0; i < 12; i++) {
        c.save();
        c.translate(x, y);
        c.rotate((i / 12) * TAU);
        plate(c, poly([[25, -4.8], [39, -8], [39, 8], [25, 4.8]], 2), 'copper', { drop: 0.5 });
        seam(c, [[28, -3], [38, -4.6]], [[28, 0], [38, 0]], [[28, 3], [38, 4.6]]);
        c.restore();
      }
    },
  },

  // ---- front shoulder: the ram
  'ram.armour': { box: [-96, -62, 58, 56], paint: (c) => ram(c, true) },
  'ram.works': { box: [-96, -62, 58, 56], paint: (c) => ram(c, false) },
  'ram.core': {
    box: [-46, -46, 46, 46],
    paint(c) {
      plate(c, poly(round(0, 0, 43, 8, 0.3927), 4), 'works');
      bolts(c, round(0, 0, 37, 8, 0.3927), 2);
      plate(c, disc(0, 0, 33), 'iron');
      plate(c, disc(0, 0, 28), 'dark');
      for (const s of [-1, 1]) {
        plate(c, rect(s * 34 - 8, -10, 16, 20, 3), 'copper');
        seam(c, [[s * 34 - 6, -4], [s * 34 + 6, -4]], [[s * 34 - 6, 3], [s * 34 + 6, 3]]);
      }
    },
  },

  // ---- rear shoulder: a shell of plates, one under another
  'pauldron.armour': {
    box: [-44, -56, 62, 44],
    paint(c) {
      for (const [y, w, h, mat] of [[37, 47, 40, 'deep'], [23, 51, 44, 'plate'], [8, 54, 56, 'light']]) {
        plate(c, poly([[6 - w * 0.86, y - 1], [6 - w * 0.9, y - h * 0.42, 8], [6 - w * 0.5, y - h, 12], [6 + w * 0.42, y - h, 12], [6 + w * 0.98, y - h * 0.38, 8], [6 + w, y + 3], [6 + w * 0.9, y + 7], [6 - w * 0.76, y + 5]], 3), mat);
        bolts(c, [[6 - w * 0.74, y - 3], [6 + w * 0.86, y]], 1.7);
      }
      seam(c, [[-20, -36], [-31, 4]], [[32, -36], [45, 6]]);
      hinge(c, 6, -22, 17, 'brass');
      lamp(c, rect(32, -14, 14, 4, 2), AMBER, 4);
    },
  },
  'pauldron.works': {
    box: [-44, -56, 62, 44],
    paint(c) {
      plate(c, poly([[-32, 26], [-36, -14], [-12, -44], [26, -44], [54, -16], [52, 28], [30, 34], [8, 20], [-14, 32]], 6), 'iron');
      plate(c, poly([[-28, -14], [-8, -38], [22, -38], [46, -14], [44, 4], [8, -2], [-26, 6]], 5), 'works');
      piston(c, -22, 18, 34, 22, 9);
      vent(c, 24, -20, 20, 16, 3, HEAT);
      hinge(c, 4, -18, 15, 'works', HEAT);
      bolts(c, [[-22, -14], [-6, -32], [18, -32], [40, -13]], 1.7);
    },
  },

  // ---- arms, along +x from the joint
  'upper.armour': {
    box: [-20, -26, 108, 26],
    paint(c) {
      plate(c, rect(0, -10, 92, 20, 5), 'works');
      piston(c, 8, 13, 84, 11, 8);
      plate(c, poly([[14, -17], [40, -20], [76, -17], [82, -8], [82, 9], [74, 17], [38, 20], [14, 16]], 2.5), 'plate');
      plate(c, poly([[20, -21], [44, -23], [51, -9], [51, 10], [44, 23], [20, 20], [15, 9], [15, -9]], 2.5), 'light');
      bolts(c, [[24, -15], [43, -16], [24, 14], [43, 15]], 1.5);
      lamp(c, rect(26, -2.2, 16, 4.4, 2.2), AMBER);
      plate(c, rect(58, -20, 9, 40, 3), 'brass');
      seam(c, [[73, -15], [73, 15]]);
      hinge(c, 0, 0, 18, 'light');
      hinge(c, 92, 0, 15, 'light');
    },
  },
  'upper.works': {
    box: [-20, -26, 108, 26],
    paint(c) {
      hose(c, 'M6 6C30 22 60 20 88 6', 6, 'copper');
      piston(c, 6, -11, 84, -10, 10);
      plate(c, poly([[2, -7], [90, -6], [90, 7], [2, 8]], 3), 'iron');
      plate(c, poly([[14, -9], [44, -9], [52, 0], [44, 10], [14, 10], [8, 0]], 3), 'works');
      vent(c, 19, -6, 22, 13, 2, HEAT);
      piston(c, 10, 12, 82, 11, 8);
      hinge(c, 0, 0, 16, 'works', HEAT);
      hinge(c, 92, 0, 14, 'works', HEAT);
    },
  },
  // The front gauntlet: what the barrels turn in, and the drum that feeds them.
  'gauntlet.armour': {
    box: [-20, -36, 96, 36],
    paint(c) {
      plate(c, poly([[-2, -14], [18, -25], [66, -24], [84, -18], [84, 18], [66, 24], [18, 25], [-2, 14]], 6), 'deep');
      plate(c, poly([[10, -25], [50, -31], [68, -25], [68, -9], [12, -9]], 5), 'plate');
      plate(c, poly([[10, 25], [50, 31], [68, 25], [68, 9], [12, 9]], 5), 'plate');
      plate(c, disc(36, 0, 19), 'light');
      bolts(c, round(36, 0, 16.6, 10), 1.1);
      for (const [x, y] of round(36, 0, 10, 7)) plate(c, disc(x, y, 3.6), 'umber', { drop: 0.3 });
      lamp(c, disc(36, 0, 3), AMBER, 4);
      plate(c, poly([[62, -26], [76, -22], [76, 22], [62, 26]], 3), 'light');
      plate(c, rect(75, -21, 9, 42, 3), 'brass');
      seam(c, [[66, -13], [73, -12]], [[66, 13], [73, 12]]);
      lamp(c, rect(66, -8, 6, 16, 3), AMBER, 4);
      hinge(c, -2, 0, 15, 'light');
    },
  },
  'gauntlet.works': {
    box: [-20, -36, 96, 36],
    paint(c) {
      hose(c, 'M4 10C16 34 50 34 70 16', 7, 'copper');
      plate(c, poly([[-2, -11], [16, -20], [64, -20], [82, -15], [82, 15], [64, 20], [16, 20], [-2, 11]], 4), 'iron');
      plate(c, gear(34, 0, 18, 16), 'works');
      for (const [x, y] of round(34, 0, 10, 7)) plate(c, disc(x, y, 3.4), 'copper', { drop: 0.3 });
      bolts(c, [[34, 0]], 2);
      vent(c, 55, -13, 19, 26, 4, HEAT);
      plate(c, rect(76, -18, 8, 36, 2.5), 'works');
      piston(c, 4, -17, 58, -22, 8);
      hinge(c, -2, 0, 13, 'works', HEAT);
    },
  },
  // The throwing arm's bracer, ending at the wrist.
  'bracer.armour': {
    box: [-20, -30, 104, 30],
    paint(c) {
      plate(c, rect(0, -10, 96, 20, 5), 'works');
      for (const [x, w, h, mat] of [[60, 28, 17, 'plate'], [38, 30, 20, 'plate'], [12, 34, 23, 'light']]) {
        plate(c, poly([[x, -h + 3], [x + w * 0.8, -h], [x + w, -h + 7], [x + w, h - 7], [x + w * 0.8, h], [x, h - 3]], 2.5), mat);
        bolts(c, [[x + w * 0.76, -h + 5], [x + w * 0.76, h - 5]], 1.5);
      }
      lamp(c, rect(17, -2.4, 15, 4.8, 2.4), AMBER);
      lamp(c, rect(50, -2, 10, 4, 2), AMBER);
      plate(c, rect(85, -18, 12, 36, 3), 'brass');
      hinge(c, -2, 0, 15, 'light');
    },
  },
  'bracer.works': {
    box: [-20, -30, 104, 30],
    paint(c) {
      piston(c, 6, 14, 86, 11, 9);
      piston(c, 6, -14, 86, -11, 9);
      plate(c, poly([[0, -10], [20, -13], [80, -12], [94, -9], [94, 9], [80, 12], [20, 13], [0, 10]], 3), 'iron');
      vent(c, 26, -8, 28, 16, 3, HEAT);
      plate(c, rect(60, -14, 12, 28, 3), 'works');
      plate(c, rect(86, -15, 10, 30, 3), 'works');
      bolts(c, [[66, -9], [66, 9], [91, -10], [91, 10]], 1.5);
      hinge(c, -2, 0, 13, 'works', HEAT);
    },
  },
  // Its grab: the far fingers go behind what it's holding, the near ones in front.
  'claw.back': { box: [-8, -36, 54, 32], paint: (c) => { for (const [a, l] of [[-0.8, 35], [-0.28, 39]]) finger(c, a, l); } },
  'claw.front': {
    box: [-14, -36, 54, 38],
    paint(c) {
      for (const [a, l] of [[0.25, 37], [1.1, 29]]) finger(c, a, l);
      plate(c, poly([[-10, -12], [8, -14], [16, -6], [16, 7], [8, 14], [-10, 12]], 4), 'light');
      hinge(c, 4, 0, 8, 'brass');
    },
  },

  // ---- head: the falcon. Its joint is at the middle of the skull.
  'head.armour': { box: [-108, -66, 70, 98], paint: (c) => falcon(c, true) },
  'head.works': { box: [-108, -66, 70, 98], paint: (c) => falcon(c, false) },
  shutter: { // over its lens, when it blinks
    box: [-46, -22, -22, 2],
    paint(c) {
      plate(c, disc(-34, -10, 9), 'works');
      seam(c, ...round(-34, -10, 8.4, 6).map(([x, y], i, all) => [[x, y], all[(i + 1) % 6].map((q, k) => lerp(q, [-34, -10][k], 0.72))]));
    },
  },
  beak: {
    box: [-92, 4, -26, 38],
    paint(c) {
      plate(c, poly([[-84, 16, 2], [-38, 12], [-34, 23], [-48, 31], [-72, 26]], 4), 'works');
      bolts(c, [[-43, 19]], 1.6);
    },
  },
  // What it wears: a cradle for the disc, and a sensor boom either side.
  crown: {
    box: [-114, -112, 90, -22],
    paint(c) {
      const [x, y] = SUN;
      for (const s of [-1, 1]) {
        on(c, x + s * 20, y + 28, x + s * 92, y + 4, (l) => {
          for (const [k, h] of [[0.5, 11], [0.68, 8.5], [0.86, 6]]) plate(c, rect(l * k - 1.5, -h, 3, h * 2, 1.2), 'works', { drop: 0.5 });
          plate(c, poly([[0, -3.6], [l, -1.8], [l, 1.8], [0, 3.6]], 1), 'plate');
          plate(c, rect(l * 0.2, -4.6, 11, 9.2, 2), 'light', { drop: 0.5 });
          plate(c, disc(l, 0, 4.2), 'light');
          lamp(c, disc(l, 0, 2.1), RED, 4);
        });
      }
      plate(c, band(x, y, 27, 36, 0.12, Math.PI - 0.12), 'plate');
      bolts(c, [[x - 31, y + 8], [x + 31, y + 8], [x - 22, y + 22], [x + 22, y + 22]], 1.5);
      plate(c, poly([[-34, -43], [-24, -50], [-2, -50], [8, -43], [12, -33], [-38, -33]], 4), 'light');
      lamp(c, rect(x - 9, y + 27, 18, 4, 2), AMBER, 4);
    },
  },
  // The disc itself, about its own middle. It fills up as something big gets ready.
  sun: {
    box: [-32, -32, 32, 32],
    paint(c) {
      plate(c, disc(0, 0, 28), 'brass');
      seam(c, ...round(0, 0, 1, 16).map(([a, b]) => [[a * 23, b * 23], [a * 27, b * 27]]));
      plate(c, disc(0, 0, 22), 'deep');
      plate(c, disc(0, 0, 19), 'dark', { drop: 0, edge: 0.3 });
      for (const [px, py] of round(0, 0, 16, 12)) lamp(c, disc(px, py, 1.5), AMBER, 3);
      lamp(c, disc(0, 0, 11.5), AMBER, 7);
    },
  },

  // ---- wings
  'feather.armour': {
    box: [-8, -14, 108, 14],
    paint(c) {
      plate(c, poly([[4, -2], [88, -2], [99, 4, 1.5], [90, 10], [30, 10.5], [4, 6]], 2), 'deep');
      plate(c, poly([[4, -6], [28, -10.5], [90, -9.5], [105, -2, 1.5], [96, 3.6], [28, 4], [4, 4]], 2.5), 'light');
      seam(c, [[49, -10], [49, 3.6]], [[72, -9.6], [72, 3.6]]);
      lamp(c, rect(53, -4.6, 15, 3.4, 1.7), POWER, 4);
      bolts(c, [[78, -3], [90, -3]], 1.2);
      plate(c, rect(20, -10.6, 7, 20, 2), 'brass', { drop: 0.6 });
      hinge(c, 0, 0, 5.6, 'plate', null);
    },
  },
  'feather.works': {
    box: [-8, -14, 108, 14],
    paint(c) {
      plate(c, poly([[4, -4], [30, -8], [82, -6.5], [102, 1, 1.5], [80, 5], [28, 6], [4, 4]], 2), 'iron');
      plate(c, poly([[10, -3], [86, -3.4], [96, 0.4], [84, 3], [10, 3]], 1.5), 'works');
      for (const x of [22, 38, 54, 70]) plate(c, rect(x, -7.6, 4, 14, 1.2), 'works', { drop: 0.4 });
      lamp(c, rect(27, -1.2, 58, 2.4, 1.2), HEAT, 3);
      hinge(c, 0, 0, 5, 'works', null);
    },
  },
  covert: {
    box: [-6, -13, 54, 13],
    paint(c) {
      plate(c, poly([[-2, -7], [20, -10], [42, -7], [49, 0], [42, 7], [20, 10], [-2, 7]], 4), 'light');
      seam(c, [[31, -8], [31, 8]]);
      bolts(c, [[5, 0], [38, 0]], 1.6);
    },
  },
  // The long bone: a boom, and the jack that lifts it.
  bone: {
    box: [-16, -16, BONE + 14, 16],
    paint(c) {
      beam(c, 0, 0, BONE, 0, 13, 'works');
      piston(c, 12, -5, BONE - 14, -4, 9);
      plate(c, rect(24, -8, 12, 16, 3), 'iron');
      hinge(c, 0, 0, 13, 'plate');
      hinge(c, BONE, 0, 10, 'plate');
    },
  },

  // ---- guns, on their own pivots
  'gun.armour': {
    box: [-16, -16, 46, 16],
    paint(c) {
      plate(c, rect(4, -4.4, 32, 8.8, 2), 'works');
      plate(c, rect(33, -6.4, 9, 12.8, 2.5), 'plate');
      plate(c, rect(8, -7, 12, 14, 2.5), 'plate');
      hinge(c, 0, 0, 12, 'light');
    },
  },
  'gun.works': {
    box: [-18, -18, 56, 18],
    paint(c) {
      for (const y of [-6, 6]) {
        plate(c, rect(4, y - 3.2, 38, 6.4, 1.5), 'works');
        plate(c, rect(39, y - 4.6, 11, 9.2, 2), 'iron');
      }
      plate(c, poly([[-13, -12], [8, -12], [16, -5], [16, 5], [8, 12], [-13, 12]], 3), 'works');
      lamp(c, rect(-8, -2, 16, 4, 2), HEAT, 3);
      bolts(c, [[-9, -8], [6, -8], [-9, 8], [6, 8]], 1.4);
    },
  },
  tacnuke: {
    box: [-26, -14, 24, 14],
    paint(c) {
      for (const s of [-1, 1]) plate(c, poly([[-10, s * 4], [-22, s * 11], [-22, s * 4], [-14, s * 2]], 1.5), 'plate');
      plate(c, poly([[-16, -6], [-6, -8.6, 5], [9, -8, 6], [20, 0, 4], [9, 8, 6], [-6, 8.6, 5], [-16, 6]], 3), 'light');
      plate(c, poly([[11, -7, 3], [20.5, 0, 4], [11, 7, 3]], 1), 'brass');
      plate(c, rect(-13, -7.6, 4, 15.2, 1), 'deep', { drop: 0.4 });
      if (!LIT) {
        c.fillStyle = '#161c33';
        for (let i = 0; i < 3; i++) {
          c.beginPath();
          c.moveTo(1, 0);
          c.arc(1, 0, 5.8, i * 2.094 - 0.52, i * 2.094 + 0.52);
          c.fill();
        }
      }
      lamp(c, disc(1, 0, 1.7), RED, 4);
    },
  },

  // ---- the serpent: its head from above, and one link of the rest of it
  'snake.armour': { box: [-38, -28, 24, 28], paint: (c) => cobra(c, true) },
  'snake.works': { box: [-38, -28, 24, 28], paint: (c) => cobra(c, false) },
  'link.armour': {
    box: [-13, -15, 13, 15],
    paint(c) {
      plate(c, poly([[-10, -10], [7, -12], [11, -8], [11, 8], [7, 12], [-10, 10]], 4), 'plate');
      plate(c, rect(4, -12.4, 5, 24.8, 2), 'brass', { drop: 0.5 });
      lamp(c, rect(-6, -1.7, 7, 3.4, 1.7), AMBER, 3);
    },
  },
  'link.works': {
    box: [-13, -15, 13, 15],
    paint(c) {
      plate(c, poly([[-9, -7], [9, -8], [9, 8], [-9, 7]], 2), 'iron');
      plate(c, rect(1, -10.5, 7, 21, 2), 'works', { drop: 0.5 });
      bolts(c, [[4.5, -7], [4.5, 7]], 1.3);
      lamp(c, rect(-6, -1.2, 5, 2.4, 1.2), HEAT, 3);
    },
  },
};

const LION = -24; // the line down the middle of its face
/** The lion: vanes in rings for a mane, and a face that's all plates. `outer`: with its armour on. */
function* lion(c, outer) {
  const X = LION, Y = 6, both = (fn) => { for (const s of [-1, 1]) fn((k) => X + s * k); }, side = (...pts) => (at) => pts.map(([k, y, r]) => [at(k), y, r]);
  const vane = (a, r0, r1, w, mat, rib) => both((at) => {
    const q = (r, d) => [at(Math.sin(a + d) * r), Y - Math.cos(a + d) * r];
    plate(c, poly([q(r0, -w * 0.7), q(r1, -w), q(r1, w), q(r0, w * 0.7)], 2.5), mat, { drop: 0.9 });
    if (!rib) return lamp(c, disc(...q(r1 - 5, 0), 1.7), HEAT, 4);
    plate(c, poly([q(r0, -w * 0.1), q(r1 - 9, -w * 0.13), q(r1 - 9, w * 0.13), q(r0, w * 0.1)], 1), rib, { drop: 0.3, edge: 0.25 });
    bolts(c, [q(r1 - 5, 0)], 1.5);
  });
  const low = (a) => 1 - 0.13 * Math.max(0, a - 2.1); // they're shorter under its chin
  if (outer) { // two rings of plates, like the petals of a jet nozzle, on a bearing
    for (let i = 8; i >= 0; i--) { const a = 0.17 + i * 0.33; vane(a, 40, 87 * low(a), 0.145, 'brass', 'brass'); }
    for (let i = 8; i >= 0; i--) { const a = 0.005 + i * 0.33; vane(a, 36, 71 * low(a), 0.15, 'umber', 'umber'); }
    plate(c, disc(X, Y, 53), 'deep');
    bolts(c, round(X, Y, 49, 30), 1.4);
  } else { // cooling fins, a gear and a coil
    for (let i = 12; i >= 0; i--) { const a = 0.12 + i * 0.235; vane(a, 40, (i % 2 ? 74 : 86) * low(a), 0.062, i % 2 ? 'copper' : 'works'); }
    plate(c, gear(X, Y, 57, 34, 3.4), 'works');
    plate(c, band(X, Y, 40, 48, 0, TAU - 0.001), 'copper');
  }
  yield;
  // The back of its mouth: a nozzle.
  plate(c, poly([[X - 24, 24], [X + 24, 24], [X + 22, 58], [X + 11, 72], [X - 11, 72], [X - 22, 58]], 8), 'dark');
  plate(c, disc(X, 47, 14), 'iron');
  plate(c, disc(X, 47, 10), 'copper', { drop: 0.5 });
  plate(c, disc(X, 47, 7), 'dark', { drop: 0 });
  both((at) => piston(c, at(31), 18, at(22), 62, 8, outer ? 'plate' : 'works', 0.5));
  // Ears, and the skull.
  both((at) => {
    plate(c, poly(side([17, -42], [27, -60, 4], [44, -52, 4], [44, -32], [33, -24])(at), 4), outer ? 'light' : 'iron');
    plate(c, poly(side([26, -43], [31, -53, 2], [39, -48, 2], [39, -36], [33, -33])(at), 2), 'dark', { drop: 0 });
  });
  const skin = outer ? 'plate' : 'iron', face = outer ? 'light' : 'works';
  plate(c, poly([[X - 36, -30], [X - 22, -46], [X + 22, -46], [X + 36, -30], [X + 39, 0], [X + 28, 30], [X + 12, 40], [X - 12, 40], [X - 28, 30], [X - 39, 0]], 9), skin);
  both((at) => {
    plate(c, poly(side([23, 2], [37, -7], [36, 14], [27, 28], [20, 14])(at), 4), face);
    bolts(c, [[at(32), 4], [at(29), 16]], 1.5);
    if (outer) {
      plate(c, poly(side([7, -8], [34, -24], [36, -12], [16, 1])(at), 3), 'dark', { edge: 0.3, drop: 0 });
      lamp(c, poly(side([10, -7.5], [33, -21], [33, -14.5], [15, -2.5])(at), 1.6), AMBER, 5);
      plate(c, poly(side([4, -33], [33, -42, 5], [40, -27], [9, -10])(at), 4), 'light');
      bolts(c, [[at(32), -34], [at(13), -26]], 1.5);
    } else {
      plate(c, poly(side([6, -8], [35, -27], [38, -10], [17, 4])(at), 3), 'dark', { edge: 0.3, drop: 0 });
      lamp(c, poly(side([12, -6], [33, -19.5], [33.5, -14], [16, -2])(at), 1.4), RED, 6);
      piston(c, at(8), -16, at(36), -35, 8);
    }
  });
  // The bridge of its nose, and its muzzle.
  plate(c, poly([[X - 9, -42], [X + 9, -42], [X + 6, -14], [X + 11, 10], [X - 11, 10], [X - 6, -14]], 3), face);
  if (outer) lamp(c, rect(X - 2, -36, 4, 13, 2), AMBER, 4);
  else seam(c, [[X, -38], [X, 6]]);
  both((at) => {
    plate(c, poly(side([0, 11], [16, 9], [26, 20], [22, 34], [12, 39], [0, 38])(at), 5), face);
    bolts(c, [[at(9), 21], [at(16), 19], [at(12), 28], [at(19), 27]], 1.4);
    plate(c, poly(side([9, 37], [19, 35], [14, 54, 1])(at), 2), 'bright');
  });
  for (let i = 0; i < 4; i++) plate(c, rect(X - 8.2 + i * 4.2, 37, 3.6, 6, 1), 'bright', { drop: 0.4 });
  plate(c, poly([[X - 12, 6], [X + 12, 6], [X + 7, 17], [X - 7, 17]], 3), outer ? 'deep' : 'iron');
  both((at) => plate(c, rect(at(5) - 2.4, 9, 4.8, 3, 1.5), 'dark', { drop: 0, edge: 0.2 }));
}
/** Its lower jaw, which drops. */
function jaw(c, outer) {
  const X = LION;
  for (const s of [-1, 1]) {
    const at = (k) => X + s * k;
    plate(c, poly([[at(8), 64], [at(17), 62], [at(13), 47, 1]], 2), 'bright');
    plate(c, poly([[at(20), 37], [at(29), 34], [at(27), 60], [at(15), 72], [at(11), 62], [at(18), 53]], 4), outer ? 'plate' : 'works');
    bolts(c, [[at(24), 42], [at(22), 58]], 1.4);
  }
  for (let i = 0; i < 4; i++) plate(c, rect(X - 8.2 + i * 4.2, 58, 3.6, 7, 1), 'bright', { drop: 0.4 });
  plate(c, poly([[X - 18, 62], [X - 9, 64], [X + 9, 64], [X + 18, 62], [X + 16, 74], [X + 8, 82], [X - 8, 82], [X - 16, 74]], 4), outer ? 'light' : 'works');
  if (outer) plate(c, poly([[X - 6, 66], [X + 6, 66], [X + 4, 81], [X - 4, 81]], 2), 'brass');
  else vent(c, X - 7, 68, 14, 9, 2, HEAT);
}

/** The ram, from the side, about its own shoulder joint. Its muzzle's to the left. */
function ram(c, outer) {
  const skin = outer ? 'plate' : 'works', face = outer ? 'light' : 'works';
  plate(c, poly([[34, -34], [46, -8], [44, 16], [28, 36], [-10, 43], [-36, 34], [-44, 6], [-36, -36], [-6, -48], [18, -45]], 12), outer ? 'deep' : 'iron');
  // The jaw, and what works it.
  plate(c, poly([[-80, 21], [-75, 33], [-48, 39], [-14, 44], [12, 36], [4, 18], [-40, 14]], 5), outer ? 'plate' : 'iron');
  piston(c, 2, 30, -46, 30, 7, skin);
  // The snout: three sections, each over the one behind.
  plate(c, poly([[-8, -40], [-2, 16], [-34, 24], [-42, -34]], 6), skin);
  plate(c, poly([[-28, -42], [-24, 18], [-54, 25], [-64, -10], [-48, -34]], 6), skin);
  plate(c, poly([[-50, -28], [-46, 20], [-74, 28], [-86, 20], [-82, 2], [-68, -14]], 6), face);
  bolts(c, [[-18, -24], [-16, 6], [-37, -20], [-34, 12], [-52, 14]], 1.6);
  plate(c, rect(-78, 11, 11, 5, 2.5), 'dark', { drop: 0, edge: 0.3 });
  if (outer) {
    lamp(c, poly([[-52, -8], [-34, -16], [-29, -9], [-47, -1]], 2), AMBER, 5);
    plate(c, poly([[-60, -12], [-30, -27], [-22, -18], [-54, -3]], 3), 'light');
  } else {
    plate(c, disc(-40, -8, 9.5), 'works');
    plate(c, disc(-40, -8, 7), 'dark', { drop: 0 });
    lamp(c, disc(-40, -8, 4.2), RED, 5);
    vent(c, -28, -2, 20, 16, 3, HEAT);
  }
  // What it hits things with: a blade over its brow and down its nose, bolted on.
  plate(c, poly([[-36, -47], [-58, -38], [-76, -14], [-90, 8], [-93, 27], [-84, 31], [-78, 14], [-66, -6], [-50, -25], [-30, -35]], 6), outer ? 'brass' : 'bright');
  bolts(c, [[-44, -37], [-58, -26], [-69, -11], [-80, 6], [-86, 22]], 1.9);
  // The horn: a coil of collars.
  coil(c, 21, (u) => { const a = -2.35 + u * 7.7, r = 38 * (1 - u) ** 0.85 + 7; return [5 + Math.cos(a) * r, -5 + Math.sin(a) * r, a, 10.5 * (1 - u) ** 0.8 + 1.8]; }, outer ? ['brass', 'umber'] : ['works', 'copper']);
  hinge(c, 5, -5, outer ? 9 : 8, skin, outer ? AMBER : HEAT);
}
/** Collars along at(u): [x, y, which way is across it, half its width]. */
function coil(c, n, at, mats) {
  for (let i = n - 1; i >= 0; i--) {
    const end = (u, s, k = 1) => { const [x, y, a, w] = at(Math.min(1, u)); return [x + Math.cos(a) * w * s * k, y + Math.sin(a) * w * s * k]; };
    plate(c, poly([end(i / n, 1, 1.06), end((i + 1.18) / n, 1), end((i + 1.18) / n, -1), end(i / n, -1, 1.06)], 2), mats[i % 2], { drop: 0.6 });
  }
}

/** The falcon's head, facing left: a dark hood over a pale face, as they have, and a great hook of a beak. */
function falcon(c, outer) {
  const skin = outer ? 'plate' : 'works', face = outer ? 'light' : 'works';
  // The neck: collars and bellows, and the jacks that turn it.
  for (let i = 6; i >= 0; i--) plate(c, rect(-22 + i * 0.8, 12 + i * 12, 52 + i * 2, i % 2 ? 10 : 15, 5), i % 2 ? 'iron' : 'works');
  hose(c, 'M-12 14C-24 38-8 62-18 94', 5.5, 'copper');
  piston(c, -2, 18, 2, 88, 8, 'works');
  if (!outer) hose(c, 'M22 10C38 34 24 60 34 92', 6, 'umber');
  piston(c, 34, 6, 38, 84, 9, skin);
  if (outer) for (let i = 3; i >= 0; i--) { // plates down the back of it, the upper ones over the lower
    const y = -18 + i * 25;
    plate(c, poly([[12, y], [41 + i * 4, y - 3], [51 + i * 3.8, y + 7], [55 + i * 3.6, y + 22], [49 + i * 3.6, y + 33], [14 - i, y + 34]], 2.5), i % 2 ? 'light' : 'plate');
    seam(c, [[22, y + 3], [21 + i * 0.4, y + 32]]);
    bolts(c, [[41 + i * 3.8, y + 4], [47 + i * 3.7, y + 26]], 1.5);
    if (i) lamp(c, rect(27 + i * 2, y + 14, 14, 3.8, 1.9), AMBER, 4);
  }
  // The skull.
  plate(c, poly([[-58, -20], [-44, -36], [-14, -43], [14, -36], [27, -16], [25, 6], [8, 21], [-20, 26], [-43, 19], [-58, 8]], 7), face);
  if (outer) {
    plate(c, poly([[8, -34], [40, -52, 2], [35, -30], [44, -26, 2], [26, -10]], 5), 'plate'); // a crest
    plate(c, poly([[-60, -20], [-45, -37], [-14, -44.5], [15, -37], [28, -16], [25, 5], [13, 0], [2, -15], [-24, -25]], 6), 'deep');
    seam(c, [[-10, -44], [-3, -19]], [[17, -35], [9, -6]]);
    plate(c, poly([[-47, 2], [-31, 4], [-28, 20], [-38, 29], [-46, 16]], 4), 'deep'); // the mark under its eye
  } else {
    plate(c, gear(-2, -26, 13, 12), 'umber');
    hinge(c, -2, -26, 7, 'works', null);
    vent(c, 8, -30, 16, 18, 3, HEAT);
    seam(c, [[-50, 12], [-22, 10], [-10, 22]], [[-22, 10], [-16, -4]]);
    bolts(c, [[-46, -28], [-30, -36], [20, -4], [16, 10], [0, 18], [-34, 17]], 1.7);
  }
  vent(c, -16, 9, 17, 10, 2);
  hinge(c, 7, 0, 10, outer ? 'light' : 'works', outer ? AMBER : HEAT);
  // The beak: the hook, its point, and the plate it's hinged in.
  plate(c, poly([[-50, -27], [-70, -27, 14], [-93, -13, 15], [-103, 10, 12], [-100, 36, 1.5], [-91, 21, 9], [-77, 14], [-50, 14]], 4), 'bright');
  plate(c, poly([[-94, -9, 9], [-103, 10, 12], [-100, 36, 1.5], [-91, 21, 6], [-87, 8, 8]], 3), 'works', { drop: 0.5 });
  seam(c, [[-66, -12], [-80, -6], [-86, 6]], [[-68, 5], [-78, 7]]);
  plate(c, poly([[-47, -29], [-61, -28], [-68, -10], [-67, 10], [-47, 17]], 6), outer ? 'brass' : 'works');
  bolts(c, [[-57, -22], [-61, 8]], 1.5);
  plate(c, disc(-61, -8, 2.8), 'dark', { drop: 0, edge: 0.3 });
  // The eye: a lens.
  plate(c, disc(-34, -10, 14), outer ? 'light' : 'iron');
  plate(c, disc(-34, -10, 11.4), outer ? 'brass' : 'works', { drop: 0.6 });
  plate(c, disc(-34, -10, 8.6), 'dark', { drop: 0 });
  lamp(c, disc(-34, -10, 5.6), outer ? AMBER : RED, 6);
  if (outer) plate(c, poly([[-66, -16], [-60, -25], [-14, -40], [-4, -33], [-12, -25], [-49, -11.5]], 2), 'light'); // and a brow
  else piston(c, -54, -18, -18, -31, 7);
}

/** One finger of the grab: two links and a point. */
function finger(c, a, l) {
  c.save();
  c.rotate(a);
  const s = a > 0.8 ? -1 : 1;
  plate(c, poly([[l * 0.5, -5 * s], [l * 0.82, -6 * s, 6], [l + 3, 11 * s, 1], [l * 0.78, 4 * s], [l * 0.5, 5 * s]], 2), 'light');
  plate(c, rect(2, -5.5, l * 0.6, 11, 4), 'plate');
  plate(c, disc(l * 0.56, 0, 5.2), 'works', { drop: 0.5 });
  bolts(c, [[l * 0.56, 0]], 1.5);
  c.restore();
}

/** The serpent's head from above, with its hood out: ribbed panels either side of its neck. */
function cobra(c, outer) {
  const skin = outer ? 'plate' : 'works', color = outer ? POWER : HEAT;
  for (const s of [-1, 1]) {
    plate(c, poly([[18, s * 3], [12, s * 19, 6], [-1, s * 26, 8], [-14, s * 21, 7], [-17, s * 6]], 4), outer ? 'deep' : 'iron');
    for (const [x0, x1, y] of [[9, 12, 17], [1, 1, 22], [-7, -10, 19]]) plate(c, poly([[x0 - 3, s * 3], [x0 + 3, s * 3], [x1 + 3, s * y], [x1 - 3, s * (y + 1)]], 1.5), skin, { drop: 0.6 });
    lamp(c, disc(0.5, s * 13, 2.6), color, 4);
  }
  plate(c, rect(-8, -6.5, 28, 13, 4), skin);
  plate(c, poly([[-3, -8], [-12, -13, 5], [-24, -11, 7], [-37, -5, 5], [-37, 5, 5], [-24, 11, 7], [-12, 13, 5], [-3, 8]], 4), outer ? 'light' : 'works');
  plate(c, poly([[0, -4], [-18, -5.5], [-29, 0], [-18, 5.5], [0, 4]], 2), outer ? 'brass' : 'iron', { drop: 0.6 });
  for (const s of [-1, 1]) {
    lamp(c, poly([[-15, s * 7], [-24, s * 5.6], [-26, s * 8], [-17, s * 10.6]], 1.5), RED, 5);
    bolts(c, [[-33, s * 2.4]], 1);
  }
}

// ---------------------------------------------------------------- what turns, drawn live

function round1(ctx, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
}
/** Arcs chasing each other round. */
function arcs(ctx, r, w, n, from, long, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'butt';
  for (let i = 0; i < n; i++) {
    const a = from + (i / n) * TAU;
    ctx.beginPath();
    ctx.arc(0, 0, r, a, a + (TAU / n) * long);
    ctx.stroke();
  }
}
function shine(ctx, img, r, k) {
  const a = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a * k;
  ctx.drawImage(img, -r, -r, r * 2, r * 2);
  ctx.globalAlpha = a;
  ctx.globalCompositeOperation = 'source-over';
}

/** Plasma going round its heart: circles inside circles. `p`: how hard it's running (0 to 1). */
export function heart(ctx, glow, t, p) {
  const k = 0.3 + 0.7 * p;
  ctx.save();
  ctx.translate(...AT.heart);
  shine(ctx, glow(HEART, 24), 78 + 6 * Math.sin(t * 5.2), 0.7 * k);
  for (const [r, a] of [[39, 0.3], [31, 0.35], [22, 0.55]]) round1(ctx, r + 1.2 * Math.sin(t * 6 + r), hexToRgba(HEART, a * k));
  arcs(ctx, 35, 4.5, 3, t * 1.9, 0.62, hexToRgba('#ffd0f4', 0.95 * k));
  arcs(ctx, 26.5, 3.2, 2, -t * 2.8, 0.6, hexToRgba('#ffffff', 0.8 * k));
  round1(ctx, 13 + Math.sin(t * 7), hexToRgba('#ffe9fb', k));
  ctx.restore();
}
/** The dynamo's rotor: four poles, turning past the windings. `turn`: how far round it's got. */
export function dynamo(ctx, glow, turn, p) {
  ctx.save();
  ctx.translate(...AT.dynamo);
  ctx.rotate(turn);
  round1(ctx, 25, MAT.dark[1]);
  ctx.strokeStyle = hexToRgba(MAT.light[3], 0.5);
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    ctx.rotate(TAU / 4);
    ctx.fillStyle = MAT.light[1];
    ctx.beginPath();
    for (const [x, y] of [[4, -4], [14, -5], [22, -10], [24, 0], [22, 10], [14, 5], [4, 4]]) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hexToRgba(POWER, 0.25 + 0.75 * p);
    ctx.fillRect(17.5, -6, 3, 12);
  }
  round1(ctx, 9, MAT.brass[1]);
  ctx.stroke();
  shine(ctx, glow(POWER, 20), 46, 0.85 * p);
  round1(ctx, 4.5, hexToRgba('#f2fdff', 0.3 + 0.7 * p));
  ctx.restore();
}
/** The ram's generator: a heavy disc, turning edge on to a magnet. */
export function flywheel(ctx, glow, turn, p) {
  ctx.save();
  ctx.rotate(turn);
  round1(ctx, 26, MAT.brass[2]);
  for (let i = 0; i < 10; i++) {
    const b = (i / 10) * TAU;
    ctx.fillStyle = MAT.brass[i % 2];
    ctx.beginPath();
    ctx.moveTo(Math.cos(b) * 10, Math.sin(b) * 10);
    ctx.arc(0, 0, 24.5, b + 0.05, b + 0.52);
    ctx.fill();
  }
  round1(ctx, 14, MAT.umber[2]);
  arcs(ctx, 14, 1, 1, 0, 1, hexToRgba(MAT.brass[3], 0.6));
  round1(ctx, 9, MAT.light[1]);
  shine(ctx, glow(AMBER, 20), 44, 0.8 * p);
  round1(ctx, 5, hexToRgba('#fff8e6', 0.3 + 0.7 * p));
  ctx.restore();
}
/** The gauntlet's six barrels. `heat` turns the ends red. */
export function barrels(ctx, turn, heat) {
  const six = Array.from({ length: 6 }, (_, i) => { const b = turn + (i / 6) * TAU; return [Math.cos(b) * 11, Math.sin(b)]; }).sort((p, q) => p[1] - q[1]);
  for (const [y, z] of six) {
    ctx.fillStyle = MAT.works[z > 0 ? 1 : 2];
    ctx.fillRect(76, y - 3.6, 52, 7.2);
    ctx.fillStyle = hexToRgba(MAT.works[3], z > 0 ? 0.75 : 0.35);
    ctx.fillRect(76, y - 2.8, 52, 1.5);
    if (heat < 0.03) continue;
    ctx.fillStyle = `rgba(255,${Math.round(90 + 90 * heat)},50,${0.85 * heat})`;
    ctx.fillRect(108, y - 3.6, 20, 7.2);
  }
  for (const [x, w] of [[93, 7], [118, 9]]) for (const [k, mat] of [[2, MAT.works], [1, MAT.light], [0, MAT.works]]) {
    ctx.fillStyle = mat[1 + (k === 0)];
    ctx.fillRect(x, k === 2 ? -16.5 : k ? -14 : 8, w, k === 2 ? 33 : k ? 3 : 8.5);
  }
}

// ---------------------------------------------------------------- putting it on screen

const store = new Map();
/** What it takes to be hit this much: scorched, then holed, with panels blown out of it and fires inside. */
function batter(c, [x0, y0, x1, y1], wear, seed) {
  const rnd = mulberry32(seed), area = (x1 - x0) * (y1 - y0), at = () => [lerp(x0, x1, rnd()), lerp(y0, y1, rnd())];
  c.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < (area / 1300) * wear; i++) {
    const [x, y] = at(), r = 8 + rnd() * 18, q = c.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(10,8,18,${0.45 + rnd() * 0.3})`);
    q.addColorStop(1, 'rgba(10,8,18,0)');
    c.fillStyle = q;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < (area / 2000) * wear; i++) {
    const [x, y] = at(), big = i % 3 === 0, r = big ? 3.5 + rnd() * 2.5 * wear : 1.2 + rnd() * 1.6;
    const p = big ? poly(round(x, y, r, 6 + Math.floor(rnd() * 3), rnd() * TAU).map(([px, py]) => [px + (rnd() - 0.5) * r, py + (rnd() - 0.5) * r * 0.8]), 0.6).path : disc(x, y, r).path;
    c.save();
    c.translate(0, 1); // the light catches its lower lip
    c.strokeStyle = 'rgba(205,220,248,0.55)';
    c.lineWidth = 1.1;
    c.stroke(p);
    c.restore();
    c.fillStyle = '#0a0c18';
    c.fill(p);
    if (!big || (wear < 2 && i % 2)) continue;
    const q = c.createRadialGradient(x, y + r * 0.3, 0, x, y + r * 0.3, r);
    q.addColorStop(0, '#ffb066');
    q.addColorStop(0.45, 'rgba(230,90,30,0.75)');
    q.addColorStop(1, 'rgba(120,30,10,0)');
    c.save();
    c.clip(p);
    c.fillStyle = q;
    c.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
    c.restore();
  }
  c.globalCompositeOperation = 'source-over';
}
const keyOf = (name, lit, wear = 0) => `${name}|${lit ? 'lit' : wear}`;
const setUp = (c, x, y) => { c.scale(RES, RES); c.translate(-x, -y); };
let speck = null; // one pixel: copying to it makes the browser get on with what it's been asked to paint
function settle(img) {
  if (!speck) {
    speck = document.createElement('canvas');
    speck.width = speck.height = 1;
  }
  speck.getContext('2d').drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1);
}
/** Paint a piece and put it away, a stage at a time, trimmed to what's painted on it. */
function* painting(name, lit) {
  const { box, paint } = PIECES[name], x0 = box[0] - PAD, y0 = box[1] - PAD, big = document.createElement('canvas'), c = big.getContext('2d');
  big.width = Math.ceil((box[2] + PAD - x0) * RES);
  big.height = Math.ceil((box[3] + PAD - y0) * RES);
  setUp(c, x0, y0);
  let work = null, mine = null;
  do { // the big ones come in stages
    if (work) yield;
    [LIT, ink] = [lit, mine];
    if (work ? work.next().done : !(work = paint(c))) work = null;
    [LIT, mine] = [false, ink];
    if (work) settle(big);
  } while (work);
  if (!mine) return store.set(keyOf(name, lit), null); // it has no lights
  if (big.width > 400) {
    settle(big);
    yield;
  }
  const m = lit ? 0 : 6 * RES, x = Math.max(0, Math.floor(mine[0] - m)), y = Math.max(0, Math.floor(mine[1] - m)), w = Math.min(big.width, Math.ceil(mine[2] + m)) - x, h = Math.min(big.height, Math.ceil(mine[3] + m)) - y;
  const img = document.createElement('canvas'), q = img.getContext('2d');
  img.width = w;
  img.height = h;
  if (!lit) { // the shadow all of it throws on what's behind it: so soft that it can be painted small
    const k = 4, soft = document.createElement('canvas'), v = soft.getContext('2d');
    soft.width = Math.ceil(w / k);
    soft.height = Math.ceil(h / k);
    v.shadowColor = 'rgba(4,6,20,0.85)';
    v.shadowBlur = (5 * RES) / k;
    v.shadowOffsetY = (1.5 * RES) / k;
    v.drawImage(big, -x / k, -y / k, big.width / k, big.height / k);
    q.drawImage(soft, 0, 0, soft.width * k, soft.height * k);
  }
  q.drawImage(big, -x, -y);
  store.set(keyOf(name, lit), { img, x: x0 + x / RES, y: y0 + y / RES, w: w / RES, h: h / RES });
}
/** The picture of a piece: { img, x, y, w, h }, or null if there's nothing on it. */
function sprite(name, lit, wear) {
  const key = keyOf(name, lit, wear);
  if (store.has(key)) return store.get(key);
  if (lit || !wear) for (const _ of painting(name, lit)); // all of it, now
  else { // the same thing, knocked about
    const fresh = sprite(name, false, 0), img = document.createElement('canvas'), c = img.getContext('2d');
    img.width = fresh.img.width;
    img.height = fresh.img.height;
    setUp(c, fresh.x, fresh.y);
    c.drawImage(fresh.img, fresh.x, fresh.y, fresh.w, fresh.h);
    batter(c, PIECES[name].box, wear, name.length * 31 + name.charCodeAt(0));
    store.set(key, { ...fresh, img });
  }
  return store.get(key);
}
/** `glow`: how much of its light is on (0 to 1). `flash`: it's just been hit. */
export function piece(ctx, name, { wear = 0, glow = 0, flash = 0 } = {}) {
  const put = (s) => ctx.drawImage(s.img, s.x, s.y, s.w, s.h), base = sprite(name, false, wear), light = glow > 0.02 && sprite(name, true, 0);
  put(base);
  if (!light && flash <= 0) return;
  const a = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  if (flash > 0) {
    ctx.globalAlpha = a * 0.4;
    put(base);
  }
  if (light) {
    ctx.globalAlpha = a * Math.min(1, glow);
    put(light);
  }
  ctx.globalAlpha = a;
  ctx.globalCompositeOperation = 'source-over';
}
let brush = null; // a picture that's part done
/** There's a lot of it to paint, so it's done ahead of time: a little more for each call, until it's all there. */
export function paintNext() {
  if (!brush) {
    const next = Object.keys(PIECES).flatMap((name) => [[name, false], [name, true]]).find(([name, lit]) => !store.has(keyOf(name, lit)));
    if (!next) return false;
    brush = painting(...next);
  }
  if (brush.next().done) brush = null;
  return true;
}
/** And a lot to keep once it's dead. */
export const forget = () => {
  store.clear();
  brush = null;
};

/** Break a piece into `n` shards: [middle x, middle y, outline], cut the way plate tears. */
export function shardsOf(name, n) {
  const [x0, y0, x1, y1] = PIECES[name].box, m = 0.16, w = x1 - x0, h = y1 - y0;
  const seeds = Array.from({ length: n }, (_, i) => [lerp(x0 + w * m, x1 - w * m, (i + 0.2 + Math.random() * 0.6) / n), y0 + h * (m + Math.random() * (1 - 2 * m))]);
  return seeds.map(([sx, sy], i) => {
    let cell = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    seeds.forEach(([ox, oy], j) => {
      if (i === j) return;
      // Keep the side of the line between them that's nearer to this one.
      const mx = (sx + ox) / 2, my = (sy + oy) / 2, nx = ox - sx, ny = oy - sy, out = [], d = ([x, y]) => (x - mx) * nx + (y - my) * ny;
      cell.forEach((p, k) => {
        const q = cell[(k + 1) % cell.length], a = d(p), b = d(q);
        if (a <= 0) out.push(p);
        if (a < 0 !== b < 0) { const t = a / (a - b); out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]); }
      });
      cell = out;
    });
    return [sx, sy, cell];
  }).filter(([, , cell]) => cell.length > 2);
}
