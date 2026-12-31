// Painting metal: the tools the big machines are made with (the MegaZorg, MechaJelly).
//
// A machine is a set of pieces, each { box: [x0, y0, x1, y1], paint(c) }. Every piece is painted
// twice, once: as metal, and again as just the parts of it that light up when there's current (LIT).
import { TAU, mulberry32, hexToRgba, lerp } from './utils.js';

// Metals and stones, from the deepest shadow to the glint.
export const MAT = {
  gold: ['#341c05', '#84500f', '#d2942a', '#ffd670', '#fff8d8'],
  lapis: ['#070b2c', '#12206c', '#2343bd', '#6d98ff', '#e0eaff'],
  turq: ['#052a2a', '#0d605c', '#20ab9d', '#86f2e0', '#eefffc'],
  carn: ['#340904', '#821e10', '#d64626', '#ff9b74', '#fff0e6'],
  steel: ['#0b0e16', '#272e3d', '#505d74', '#9caac6', '#f2f7ff'],
  iron: ['#06070c', '#141822', '#29303e', '#57647c', '#b4c1d8'],
  copper: ['#290d04', '#6c2d12', '#b95d2c', '#ffb07c', '#fff2e4'],
};
export const OUT = '#090510';
const AMBER = '#ffc24a';
const RES = 2;

// ---------------------------------------------------------------- paint

export let LIT = false; // painting only what glows

export function metal(c, mat, x0, y0, x1, y1) {
  const q = c.createLinearGradient(x0, y0, x1, y1), [deep, dark, body, light, glint] = MAT[mat];
  [[0, light], [0.07, glint], [0.19, light], [0.46, body], [0.78, dark], [1, deep]].forEach(([o, k]) => q.addColorStop(o, k));
  return q;
}
export const path = (d) => (typeof d === 'string' ? new Path2D(d) : d);

/** A solid piece of metal, lit from (x0, y0) to (x1, y1), with a bevel round its edge. */
export function form(c, d, mat, lit, { line = 2.2, inside, bevel = 1 } = {}) {
  const p = path(d);
  c.lineJoin = c.lineCap = 'round';
  if (LIT) { // it hides the lights under it, and its own stop at its edge
    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.fill(p);
    c.restore();
    c.save();
    c.clip(p);
    inside?.(c);
    c.restore();
    return;
  }
  c.fillStyle = metal(c, mat, ...lit);
  c.fill(p);
  c.save();
  c.clip(p);
  if (bevel) {
    for (const [dx, dy, color, w] of [[-1.5, -1.7, 'rgba(0,0,0,0.42)', 3.4], [1.1, 1.3, hexToRgba(MAT[mat][4], 0.6), 2.4]]) {
      c.save();
      c.translate(dx * bevel, dy * bevel);
      c.strokeStyle = color;
      c.lineWidth = w * bevel;
      c.stroke(p);
      c.restore();
    }
  }
  inside?.(c);
  c.restore();
  c.strokeStyle = OUT;
  c.lineWidth = line;
  c.stroke(p);
  c.strokeStyle = hexToRgba(MAT[mat][3], 0.6);
  c.lineWidth = 0.6;
  c.stroke(p);
}

/** An engraved line. With the power on it's what lights up. */
export function groove(c, d, color = AMBER, w = 1) {
  const p = path(d);
  c.lineJoin = c.lineCap = 'round';
  if (LIT) {
    for (const [k, a] of [[7, 0.12], [3.6, 0.3], [1.7, 0.85]]) {
      c.strokeStyle = hexToRgba(color, a);
      c.lineWidth = w * k;
      c.stroke(p);
    }
    c.strokeStyle = '#ffffff';
    c.lineWidth = w * 0.6;
    c.stroke(p);
    return;
  }
  c.save();
  c.translate(0.6, 0.8);
  c.strokeStyle = 'rgba(255,255,255,0.3)';
  c.lineWidth = w * 0.9;
  c.stroke(p);
  c.restore();
  c.strokeStyle = 'rgba(10,4,2,0.75)';
  c.lineWidth = w * 1.5;
  c.stroke(p);
}
/** A light: an eye, a lens, a vent. */
export function lamp(c, d, color, off = '#1a0f14') {
  const p = path(d);
  if (!LIT) {
    c.fillStyle = off;
    c.fill(p);
    c.strokeStyle = OUT;
    c.lineWidth = 1.6;
    c.stroke(p);
    return;
  }
  c.save();
  c.shadowColor = color;
  c.shadowBlur = 14;
  c.fillStyle = color;
  c.fill(p);
  c.fill(p);
  c.shadowBlur = 0;
  c.clip(p);
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.fillStyle = 'rgba(255,255,255,0.45)';
  c.fill(p);
  c.stroke(p);
  c.restore();
}
/** A hose, a bar or a horn: round, lit from above. */
export function tube(c, d, w, mat, line = 2.4) {
  const p = path(d), [deep, dark, body, light] = MAT[mat];
  c.lineJoin = c.lineCap = 'round';
  if (LIT) {
    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.lineWidth = w;
    c.stroke(p);
    c.restore();
    return;
  }
  for (const [k, color, dy] of [[w + line, OUT, 0], [w, deep, 0], [w * 0.8, dark, -w * 0.06], [w * 0.55, body, -w * 0.12], [w * 0.2, light, -w * 0.2]]) {
    c.save();
    c.translate(dy * 0.5, dy);
    c.strokeStyle = color;
    c.lineWidth = k;
    c.stroke(p);
    c.restore();
  }
}
export const disc = (x, y, r) => {
  const p = new Path2D();
  p.arc(x, y, r, 0, TAU);
  return p;
};
export const poly = (pts) => {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
};
export function rivets(c, pts, r = 1.3, mat = 'gold') {
  if (LIT) return;
  for (const [x, y] of pts) {
    c.fillStyle = 'rgba(0,0,0,0.6)';
    c.fill(disc(x + 0.5, y + 0.7, r + 0.5));
    c.fillStyle = MAT[mat][3];
    c.fill(disc(x, y, r));
  }
}
export const along = (x0, y0, x1, y1, n) => Array.from({ length: n }, (_, i) => [lerp(x0, x1, n > 1 ? i / (n - 1) : 0), lerp(y0, y1, n > 1 ? i / (n - 1) : 0)]);
/** Warning stripes. */
export function hazard(c, x, y, w, h) {
  if (LIT) return;
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = '#14100c';
  c.fillRect(x, y, w, h);
  c.fillStyle = '#e0a326';
  for (let i = -h; i < w + h; i += 9) c.fill(poly([[x + i, y + h], [x + i + h, y], [x + i + h + 4.5, y], [x + i + 4.5, y + h]]));
  c.restore();
}
/** Slats with heat behind them. */
export function vent(c, x, y, w, h, n, color = '#ff7a2a') {
  for (let i = 0; i < n; i++) {
    const yy = y + (i * h) / n, p = new Path2D();
    p.roundRect(x, yy, w, (h / n) * 0.5, 1);
    lamp(c, p, color, '#0a0608');
  }
}
/** Rows of little feathers, for wings and breastplates. */
export function scales(c, x0, y0, x1, y1, r, mats) {
  if (LIT) return;
  let row = 0;
  for (let y = y1; y > y0 - r; y -= r * 0.78, row++) {
    const mat = MAT[mats[row % mats.length]];
    for (let x = x0 - (row % 2) * r * 0.5; x < x1 + r; x += r) {
      const p = new Path2D();
      p.moveTo(x - r * 0.52, y - r * 0.6);
      p.quadraticCurveTo(x - r * 0.52, y + r * 0.35, x, y + r * 0.52);
      p.quadraticCurveTo(x + r * 0.52, y + r * 0.35, x + r * 0.52, y - r * 0.6);
      p.closePath();
      const q = c.createLinearGradient(x - r * 0.5, y - r * 0.6, x + r * 0.4, y + r * 0.6);
      q.addColorStop(0, mat[3]);
      q.addColorStop(0.45, mat[2]);
      q.addColorStop(1, mat[1]);
      c.fillStyle = q;
      c.fill(p);
      c.strokeStyle = 'rgba(8,4,14,0.8)';
      c.lineWidth = 0.9;
      c.stroke(p);
    }
  }
}

// ---------------------------------------------------------------- putting it on screen

/** What it takes to be hit this much: scorches, dents, cracks with light in them. */
function batter(c, [x0, y0, x1, y1], wear, seed) {
  const rnd = mulberry32(seed);
  c.globalCompositeOperation = 'source-atop';
  const area = (x1 - x0) * (y1 - y0);
  for (let i = 0; i < (area / 1500) * wear; i++) {
    const x = lerp(x0, x1, rnd()), y = lerp(y0, y1, rnd()), r = 6 + rnd() * 15, q = c.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(8,4,8,${0.55 + rnd() * 0.3})`);
    q.addColorStop(1, 'rgba(8,4,8,0)');
    c.fillStyle = q;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < (area / 2600) * wear; i++) {
    let x = lerp(x0, x1, rnd()), y = lerp(y0, y1, rnd()), a = rnd() * TAU;
    c.beginPath();
    c.moveTo(x, y);
    for (let k = 0; k < 5; k++) c.lineTo((x += Math.cos((a += (rnd() - 0.5) * 1.6)) * (4 + rnd() * 9)), (y += Math.sin(a) * (4 + rnd() * 9)));
    c.lineJoin = 'miter';
    c.strokeStyle = '#080308';
    c.lineWidth = 2.8;
    c.stroke();
    c.strokeStyle = wear > 1 ? '#ff9a4a' : 'rgba(255,140,70,0.55)';
    c.lineWidth = 1;
    c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
}

/** Everything that draws one machine's pieces. */
export function workshop(PIECES) {
  const store = new Map();
  function sprite(name, lit, wear) {
    const key = `${name}|${lit ? 'lit' : wear}`;
    let s = store.get(key);
    if (s) return s;
    const { box, paint } = PIECES[name], [x0, y0, x1, y1] = box;
    s = document.createElement('canvas');
    s.width = Math.ceil((x1 - x0) * RES);
    s.height = Math.ceil((y1 - y0) * RES);
    const c = s.getContext('2d');
    c.scale(RES, RES);
    c.translate(-x0, -y0);
    if (wear && !lit) { // the same thing, knocked about
      c.drawImage(sprite(name, false, 0), x0, y0, x1 - x0, y1 - y0);
      batter(c, box, wear, name.length * 31 + name.charCodeAt(0));
    } else {
      LIT = lit;
      paint(c);
      LIT = false;
    }
    store.set(key, s);
    return s;
  }
  /** `glow`: how much of its light is on (0 to 1). `flash`: it's just been hit. */
  function piece(ctx, name, { wear = 0, glow = 0, flash = 0 } = {}) {
    const [x0, y0, x1, y1] = PIECES[name].box, base = sprite(name, false, wear), w = x1 - x0, h = y1 - y0;
    ctx.drawImage(base, x0, y0, w, h);
    if (glow <= 0.02 && flash <= 0) return;
    const a = ctx.globalAlpha;
    ctx.globalCompositeOperation = 'lighter';
    if (flash > 0) {
      ctx.globalAlpha = a * 0.4;
      ctx.drawImage(base, x0, y0, w, h);
    }
    if (glow > 0.02) {
      ctx.globalAlpha = a * Math.min(1, glow);
      ctx.drawImage(sprite(name, true, 0), x0, y0, w, h);
    }
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = 'source-over';
  }
  const boxOf = (name) => PIECES[name].box;
  /** There's a lot of it to paint, so it's done ahead of time: one more picture for each call, until there are none left. */
  function paintNext() {
    for (const name of Object.keys(PIECES)) for (const lit of [false, true]) if (!store.has(`${name}|${lit ? 'lit' : 0}`)) return sprite(name, lit, 0);
    return null;
  }
  /** And a lot to keep once it's dead. */
  const forget = () => store.clear();

  /** Break a piece into `n` shards: [middle x, middle y, outline], cut the way plate tears. */
  function shardsOf(name, n) {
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
  return { piece, boxOf, paintNext, forget, shardsOf };
}
