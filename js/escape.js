// The way out, once the antimatter is in the core: what the implosion looks like from inside
// (Implosion), the orbital ring where the last wave is fought (Orbit), and the end of the planet.
//
// An antimatter bomb doesn't blow a planet up so much as take its middle away. The crust falls in
// after it, faster and faster, until it's all in one place. Then it comes back out.
import { canvas, soft, stamp } from './weather.js';
import { keep, kept, lit, poly, line, block, drum, seam, glowOn, smooth, NEON, Easel } from './paint.js';
import { TAU, rand, randInt, choose, clamp, lerp } from './utils.js';

const VOID = '#b48cff';

// ---------------------------------------------------------------- the implosion, from inside

/** What's chasing you: everything loose is dragged back to the left, into a dark front with a burning rim. */
export class Implosion {
  constructor() {
    this.bits = Array.from({ length: 34 }, () => this.bit(true));
    this.t = 0;
  }

  bit(anywhere) {
    return { x: anywhere ? rand(0, 1300) : rand(1180, 1500), y: rand(20, 500), v: rand(140, 420), len: rand(8, 34), hot: Math.random() < 0.3, w: rand(0.7, 2) };
  }

  /** `surge` (0 to 1): a jolt of it, when more of the planet lets go. `v`: how fast you're running. */
  tick(dt, surge, v) {
    this.t += dt;
    for (const [i, b] of this.bits.entries()) {
      b.x -= (b.v * (1 + surge * 1.6) * (1 + Math.max(0, 420 - b.x) / 260) + v * 1.3) * dt;
      b.y += (270 - b.y) * Math.max(0, 1 - b.x / 420) * dt * 1.4; // drawn in toward its middle
      if (b.x < -40) this.bits[i] = this.bit();
    }
  }

  /** Behind everything: the emergency lighting, and what's flying past you into it. */
  draw(ctx, W, H, surge, v) {
    const t = this.t, a = ctx.globalAlpha;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * (0.07 + 0.07 * Math.max(0, Math.sin(t * 2.6)) + surge * 0.1);
    ctx.drawImage(soft('#ff2a2a'), -W * 0.2, -H * 0.5, W * 1.4, H * 1.5);
    const long = 1 + surge + Math.max(0, v) / 90;
    for (const hot of [0, 1]) {
      ctx.strokeStyle = hot ? '#ffb347' : '#cbb8ff';
      ctx.globalAlpha = a * (hot ? 0.75 : 0.42);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (const b of this.bits) {
        if (b.hot !== !!hot) continue;
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x + b.len * long, b.y + (b.y - 270) * 0.02);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** The thing itself, over everything: a wall of nothing with a burning rim. `edge`: where its rim is. */
  wall(ctx, W, H, edge) {
    const t = this.t, R = 640, x = edge - R, y = H * 0.5, rim = R + 5 * Math.sin(t * 5), far = x + rim * 1.2;
    if (far <= 0) return;
    const q = ctx.createRadialGradient(x, y, rim * 0.86, x, y, rim * 1.2);
    [[0, '#000000'], [0.2, 'rgba(14,2,30,0.98)'], [0.36, 'rgba(244,232,255,0.96)'], [0.46, 'rgba(180,140,255,0.5)'], [0.7, 'rgba(150,100,255,0.16)'], [1, 'rgba(140,90,255,0)']].forEach(([o, c]) => q.addColorStop(o, c));
    ctx.fillStyle = q;
    ctx.fillRect(-60, -60, Math.min(W, far) + 60, H + 120);
    // Tongues of it reaching out ahead.
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(214,190,255,0.5)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const by = ((i + 0.5) / 9) * H + 9 * Math.sin(t * 3 + i * 2), bx = x + Math.sqrt(Math.max(0, rim * rim - (by - y) ** 2)), s = 26 + 24 * Math.sin(t * 9 + i * 1.9);
      ctx.moveTo(bx - 4, by);
      ctx.quadraticCurveTo(bx + s * 0.5, by + 5 * Math.sin(t * 13 + i), bx + s, by + 12 * Math.sin(t * 7 + i * 3));
    }
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }

  /** You were too slow: it crosses the screen, over everything. `edge`: how far it has come. */
  swallow(ctx, W, H, edge) {
    const t = this.t, R = 900, x = edge - R, y = H * 0.5, rim = R + 14 * Math.sin(t * 9);
    ctx.save();
    const q = ctx.createRadialGradient(x, y, rim * 0.9, x, y, rim * 1.2);
    [[0, '#000000'], [0.2, 'rgba(14,2,30,0.98)'], [0.3, 'rgba(250,240,255,0.98)'], [0.42, 'rgba(180,140,255,0.55)'], [1, 'rgba(140,90,255,0)']].forEach(([o, c]) => q.addColorStop(o, c));
    ctx.fillStyle = q;
    ctx.fillRect(-60, -60, Math.max(0, Math.min(W, x + rim * 1.2) + 60), H + 120);
    // Everything on the screen being pulled out into threads.
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = 2;
    for (const hot of [0, 1]) {
      ctx.strokeStyle = hot ? '#ffd9a0' : '#e6dcff';
      ctx.beginPath();
      for (const b of this.bits) if (b.hot === !!hot && b.x > edge - 30) {
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x + b.len * 5, b.y + (b.y - y) * 0.12);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------- the planet, from outside

const BIG = 1100; // the planet's bitmap, across
/** The night side: dark land, its city lights, and the thin blue line of its air. It stops for breath twice. */
function* paintGlobe() {
  const [c, g] = canvas(BIG, BIG, 1), R = BIG / 2 - 14, m = BIG / 2;
  g.save();
  g.beginPath();
  g.arc(m, m, R, 0, TAU);
  g.clip();
  const q = g.createRadialGradient(m + R * 0.5, m - R * 0.62, 0, m, m, R * 1.25);
  [[0, '#6a5aa8'], [0.3, '#33306a'], [0.62, '#161a3c'], [1, '#05060f']].forEach(([o, col]) => q.addColorStop(o, col));
  g.fillStyle = q;
  g.fillRect(0, 0, BIG, BIG);
  const lands = Array.from({ length: 9 }, () => ({ x: m + rand(-R, R) * 0.8, y: m + rand(-R, R) * 0.8, r: rand(80, 210) }));
  for (const L of lands) {
    const pts = Array.from({ length: 26 }, (_, i) => { const a = (i / 26) * TAU, k = L.r * rand(0.62, 1.1); return [L.x + Math.cos(a) * k, L.y + Math.sin(a) * k * 0.75]; });
    poly(g, pts, 'rgba(92,60,120,0.5)');
    line(g, [...pts, pts[0]], 'rgba(190,150,230,0.25)', 1.5);
  }
  yield c;
  // Lights: big cities, and the roads between them.
  const towns = [];
  for (const L of lands) for (let i = 0; i < 7; i++) towns.push([L.x + rand(-1, 1) * L.r * 0.7, L.y + rand(-1, 1) * L.r * 0.5, rand(0.3, 1)]);
  for (const [i, [x, y, k]] of towns.entries()) {
    const [x2, y2] = towns[(i + randInt(1, 6)) % towns.length];
    if (Math.hypot(x2 - x, y2 - y) < 260) line(g, [[x, y], [(x + x2) / 2 + rand(-20, 20), (y + y2) / 2 + rand(-20, 20)], [x2, y2]], 'rgba(255,200,120,0.28)', 1.1);
    glowOn(g, x, y, 26 * k + 8, '#ffb45a', 0.8);
    g.fillStyle = '#fff0c4';
    for (let n = 0; n < 40 * k; n++) { const a = rand(TAU), d = Math.abs(rand(-1, 1) * rand(1)) * 34 * k; g.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, 1.4, 1.4); }
  }
  yield c;
  for (let i = 0; i < 26; i++) { // cloud
    g.fillStyle = `rgba(210,215,255,${rand(0.03, 0.09)})`;
    g.beginPath();
    g.ellipse(m + rand(-R, R), m + rand(-R, R), rand(60, 230), rand(6, 22), -0.35, 0, TAU);
    g.fill();
  }
  const v = g.createRadialGradient(m, m, R * 0.72, m, m, R);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,8,0.72)');
  g.fillStyle = v;
  g.fillRect(0, 0, BIG, BIG);
  g.restore();
  const rim = g.createRadialGradient(m, m, R - 5, m, m, R + 13);
  [[0, 'rgba(120,190,255,0)'], [0.3, 'rgba(150,215,255,0.85)'], [1, 'rgba(90,120,255,0)']].forEach(([o, col]) => rim.addColorStop(o, col));
  g.fillStyle = rim;
  g.beginPath();
  g.arc(m, m, R + 13, 0, TAU);
  g.fill();
  return c;
}
const globe = () => keep('globe', () => {
  const work = paintGlobe();
  for (;;) {
    const { value, done } = work.next();
    if (done) return value;
  }
});

/** Faults running out from where the middle went, in a circle of radius 1. */
const faults = () => keep('faults', () => {
  const out = [], grow = (x, y, a, from, n, w) => {
    const pts = [[x, y]];
    for (let i = 0; i < n; i++) {
      a += rand(-0.5, 0.5);
      x += Math.cos(a) * 0.075;
      y += Math.sin(a) * 0.075;
      if (x * x + y * y > 0.97) break;
      pts.push([x, y]);
      if (Math.random() < 0.22 && w > 0.6) grow(x, y, a + choose([-1, 1]) * rand(0.6, 1.1), from + i * 0.045, n - i, w * 0.6);
    }
    if (pts.length > 2) out.push({ pts, from, w });
  };
  for (let i = 0; i < 13; i++) grow(0, 0, (i / 13) * TAU + rand(-0.2, 0.2), 0, 15, 1);
  return out;
});

/** `sick`, 0 to 1: from the first crack to the crust folding in. */
export function drawPlanet(ctx, x, y, r, t, sick) {
  const a = ctx.globalAlpha, k = r / (BIG / 2 - 14);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a * 0.5;
  stamp(ctx, soft(sick > 0.6 ? '#ff7a4a' : '#5a7aff'), x, y, r * 1.42);
  ctx.globalAlpha = a;
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(globe(), x - (BIG / 2) * k, y - (BIG / 2) * k, BIG * k, BIG * k);
  if (sick <= 0) return;
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  for (const [w, color, q] of [[0.03, '#ff4a1a', 0.35], [0.013, '#ff9a4a', 0.8], [0.004, '#fff3d6', 1]]) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = a * q * (0.85 + 0.15 * Math.sin(t * 7));
    for (const f of faults()) {
      const n = Math.floor(clamp((sick * 1.25 - f.from) / 0.8, 0, 1) * f.pts.length);
      if (n < 2) continue;
      ctx.lineWidth = Math.max(0.6, w * r * f.w * (0.5 + sick));
      ctx.beginPath();
      for (let i = 0; i < n; i++) ctx.lineTo(x + f.pts[i][0] * r, y + f.pts[i][1] * r);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = a;
  ctx.globalCompositeOperation = 'source-over';
  if (sick < 0.3) return;
  // The hole where its core was.
  const h = r * 0.62 * ((sick - 0.3) / 0.7) ** 1.3;
  const v = ctx.createRadialGradient(x, y, h * 0.62, x, y, h * 1.3);
  v.addColorStop(0, '#000000');
  v.addColorStop(0.45, 'rgba(24,4,44,0.97)');
  v.addColorStop(0.62, 'rgba(250,240,255,0.95)');
  v.addColorStop(1, 'rgba(180,120,255,0)');
  ctx.fillStyle = v;
  ctx.beginPath();
  ctx.arc(x, y, h * 1.3, 0, TAU);
  ctx.fill();
}

const starfield = (W, H) => keep(`stars${W}`, () => {
  const [c, g] = canvas(W, H, 1.5);
  g.fillStyle = '#02030a';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 7; i++) glowOn(g, rand(W), rand(H), rand(120, 320), choose(['#3a2a8a', '#6a2a7a', '#1a4a7a']), 0.28);
  for (let i = 0; i < 520; i++) {
    const s = Math.random() < 0.07 ? 2 : rand(0.6, 1.3);
    g.globalAlpha = rand(0.25, 1);
    g.fillStyle = choose(['#ffffff', '#ffffff', '#cfe0ff', '#ffe2c0']);
    g.fillRect(rand(W), rand(H), s, s);
  }
  return c;
});

// ---------------------------------------------------------------- the orbital ring

const RING = { pal: ['#0e1120', '#252b47', '#7f90bd'], tone: 'cool', style: 'slits', k: 1, light: 0.9 };
/** One bay of the ring's upper works: docks, solar wings, and what's left of them. */
function dock(n) {
  const w = 420, [c, g] = canvas(w, 540, 1.8), b = { ...RING };
  g.lineJoin = 'round';
  for (let i = 0; i < 12; i++) line(g, [[i * 36, 470], [i * 36 + 18, 446], [i * 36 + 36, 470]], b.pal[1], 2);
  for (const y of [445, 469]) line(g, [[0, y], [w, y]], b.pal[2], 2);
  if (n % 3 === 0) { // a solar wing
    drum(g, b, 196, 214, 14, 240);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const y = 226 + i * 62, x = 203 + s * 14;
      poly(g, [[x, y], [x + s * 128, y - 20], [x + s * 128, y + 22], [x, y + 42]], '#16255c');
      for (let q = 1; q < 6; q++) line(g, [[x + (s * 128 * q) / 6, y - (20 * q) / 6], [x + (s * 128 * q) / 6, y + 42 - (20 * q) / 6]], 'rgba(150,190,255,0.45)', 0.8);
      line(g, [[x, y + 21], [x + s * 128, y + 1]], 'rgba(150,190,255,0.45)', 0.8);
      line(g, [[x, y], [x + s * 128, y - 20], [x + s * 128, y + 22], [x, y + 42]], b.pal[2], 1.2);
    }
  } else if (n % 3 === 1) { // a dock, with a liner that won't be leaving
    block(g, b, 92, 330, 84, 124);
    drum(g, b, 244, 286, 30, 168, 9);
    g.save();
    g.translate(150, 300);
    g.rotate(-0.06);
    poly(g, [[-90, 0], [-60, -20], [70, -24], [122, -6], [70, 14], [-66, 16]], b.pal[1]);
    poly(g, [[-60, -20], [70, -24], [122, -6], [70, -12], [-64, -8]], b.pal[2]);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 4 ? '#ffe2a8' : '#4fe3ff'; g.fillRect(-54 + i * 8, -3, 4, 2); }
    g.restore();
    seam(g, [[259, 286], [259, 454]], NEON[0], 0.6);
  } else { // a mast
    line(g, [[210, 454], [210, 150]], b.pal[2], 5);
    for (const y of [200, 270, 340]) {
      g.strokeStyle = b.pal[2];
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(210, y, 62 - (340 - y) * 0.16, 13, 0, 0, TAU);
      g.stroke();
      glowOn(g, 210, y, 34, '#4fe3ff', 0.7);
    }
    block(g, b, 300, 396, 90, 58);
  }
  glowOn(g, rand(w), rand(380, 460), rand(30, 70), '#ff7a2a', 0.7);
  return { canvas: c, w };
}

const LEAVE = 4.6, FALL = 3.1, HUSH = 0.85; // seconds: pulling clear, the planet folding up, and the silence after
export const BANG = LEAVE + FALL + HUSH;

export class Orbit {
  /** `now`: the game starts here, so have it all painted already. */
  constructor(now) {
    this.easel = new Easel(now);
    this.t = 0;
    this.sick = 0.34;
    this.end = -1; // seconds into the ending, once it starts
    this.items = [];
    this.edge = null;
    this.n = 0;
    this.boats = Array.from({ length: 16 }, () => ({ k: rand(1), a: rand(-1.25, -0.1), v: rand(0.03, 0.09), s: rand(0.6, 1.5) }));
    this.chunks = Array.from({ length: 90 }, () => {
      const a = rand(TAU), v = 26 + 190 * Math.random() ** 1.7, r = rand(3, 17) * (v > 120 ? 0.6 : 1);
      return { a, v, r, spin: rand(-2.4, 2.4), rot: rand(TAU), hot: Math.random() < 0.6, pts: Array.from({ length: randInt(5, 8) }, (_, i) => [i, rand(0.6, 1.1)]) };
    });
  }

  /** What's behind the ring, a picture or part of one at a time. */
  *backdrop({ W, H }) {
    yield starfield(W, H);
    if (kept('globe')) return;
    const c = yield* paintGlobe();
    yield keep('globe', () => c);
  }

  tick(dt, bg, scroll) {
    this.t += dt;
    if (this.end >= 0) this.end += dt;
    else this.sick = Math.min(0.85, this.sick + dt * 0.008);
    const f = 0.34, left = scroll * f, right = left + bg.W + 20;
    this.edge ??= left - 80;
    this.items = this.items.filter((b) => b.x + b.w > left - 10);
    const { easel } = this;
    easel.tick(dt);
    this.work ??= this.backdrop(bg);
    while (easel.free) {
      const { value, done } = this.work.next();
      if (done) break;
      easel.done(value);
    }
    while (this.edge < right && easel.free) {
      const b = dock(this.n++);
      b.x = this.edge;
      this.edge += b.w;
      this.items.push(b);
      easel.done(b.canvas);
    }
    easel.now = false;
  }

  /** How far the ring, and everything on it, has dropped away (0 to 1). */
  get away() {
    return this.end < 0 ? 0 : smooth(clamp(this.end / LEAVE, 0, 1));
  }

  draw(ctx, bg, scroll) {
    const { W, H } = bg, t = this.t, a = ctx.globalAlpha, e = this.end, k = this.away;
    ctx.drawImage(starfield(W, H), 0, 0, W, H);
    const x = lerp(W * 0.46, W * 0.62, k), y = lerp(H + 300, H * 0.47, k), r = lerp(590, 158, k);
    if (e < BANG) {
      const fall = clamp((e - LEAVE) / FALL, 0, 1), left = 1 - fall ** 2.6;
      if (fall > 0) this.drawInfall(ctx, x, y, r, fall, a);
      if (left > 0.02) drawPlanet(ctx, x, y, r * left, t, e < 0 ? this.sick : lerp(this.sick, 1, clamp(e / (LEAVE + FALL * 0.7), 0, 1)));
      if (fall > 0.75) { // all of it, in one place
        ctx.globalCompositeOperation = 'lighter';
        const p = (fall - 0.75) / 0.25, s = (6 + 5 * Math.sin(t * 40)) * p;
        stamp(ctx, soft('#cbb8ff'), x, y, 60 * p + s);
        stamp(ctx, soft('#ffffff'), x, y, 12 * p + s * 0.4);
        ctx.globalCompositeOperation = 'source-over';
      }
    } else this.drawBlast(ctx, x, y, r, e - BANG, W, a);
    if (k < 1) this.drawRing(ctx, bg, scroll, k * 260, a);
  }

  drawRing(ctx, bg, scroll, drop, a) {
    const px = bg.scale, left = scroll * 0.34, t = this.t, { W } = bg;
    // Everyone who got away in time.
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.boats) {
      const q = (b.k + t * b.v) % 1, d = 90 + q * 760, x = W * 0.46 + Math.cos(b.a) * d, y = 420 + Math.sin(b.a) * d * 0.8;
      ctx.globalAlpha = a * Math.min(1, q * 6) * (1 - q);
      ctx.strokeStyle = '#8fd8ff';
      ctx.lineWidth = 1.4 * b.s;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - Math.cos(b.a) * 26, y - Math.sin(b.a) * 21);
      ctx.stroke();
      stamp(ctx, soft('#cfeaff'), x, y, 4.5 * b.s);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = a;
    for (const b of this.items) {
      const x = Math.round((b.x - left) * px) / px;
      if (x < W && x + b.w > 0) ctx.drawImage(b.canvas, x, drop, b.w, 540);
    }
  }

  /** Light and wreckage going in. */
  drawInfall(ctx, x, y, r, fall, a) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#cbb8ff';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 60; i++) {
      const h = Math.sin(i * 127.1) * 43758.5453, q = (h - Math.floor(h) + this.t * (0.35 + fall * 1.3)) % 1, d = r * (0.3 + 3.6 * (1 - q) ** 1.5), b = i * 2.399 + (1 - q) * 1.2, L = 10 + 60 * fall * q;
      ctx.globalAlpha = a * q * fall * 0.7;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(b) * d, y + Math.sin(b) * d * 0.86);
      ctx.lineTo(x + Math.cos(b) * (d + L), y + Math.sin(b) * (d + L) * 0.86);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = a;
  }

  /** And back out again. `t`: seconds since. */
  drawBlast(ctx, x, y, r, t, W, a) {
    ctx.globalCompositeOperation = 'lighter';
    const out = 1 - Math.exp(-t * 1.1), cool = Math.exp(-t / 4.5);
    for (const [color, s, q] of [['#5a3aff', 7.2, 0.5], ['#ff5a2a', 5.2, 0.7], ['#ffb347', 3.4, 0.85], ['#fff3d6', 1.9, 1]]) {
      ctx.globalAlpha = a * q * cool;
      stamp(ctx, soft(color), x, y, r * s * (0.18 + out * 0.82));
    }
    // Rays, thrown off unevenly.
    ctx.globalAlpha = a * 0.5 * Math.exp(-t / 1.6);
    const beam = ctx.createRadialGradient(x, y, 0, x, y, r * 6 * out + 1);
    beam.addColorStop(0, 'rgba(255,240,208,1)');
    beam.addColorStop(1, 'rgba(255,200,220,0)');
    ctx.fillStyle = beam;
    for (let i = 0; i < 14; i++) {
      const b = i * 2.399 + 0.3 * Math.sin(i), L = r * 6 * out, w = 0.02 + (i % 3) * 0.013;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(b - w) * L, y + Math.sin(b - w) * L);
      ctx.lineTo(x + Math.cos(b + w) * L, y + Math.sin(b + w) * L);
      ctx.fill();
    }
    // The ring: the fastest of it, out along the equator.
    const R = t * 330;
    for (const [w, color, q] of [[26, '#7a5aff', 0.25], [9, '#ff9ae6', 0.5], [2.4, '#ffffff', 1]]) {
      ctx.globalAlpha = a * q * Math.max(0, 1 - R / (W * 1.5));
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.ellipse(x, y, R, R * 0.27, -0.24, 0, TAU);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = a;
    // What's left of the crust. Nothing slows it down out here.
    for (const c of this.chunks) {
      const d = 8 + c.v * t, cx = x + Math.cos(c.a) * d, cy = y + Math.sin(c.a) * d * 0.9, s = c.r * Math.min(1, 0.2 + t);
      const path = () => {
        ctx.beginPath();
        for (const [i, k] of c.pts) { const b = c.rot + c.spin * t + (i / c.pts.length) * TAU; ctx.lineTo(cx + Math.cos(b) * s * k, cy + Math.sin(b) * s * k); }
        ctx.closePath();
      };
      path();
      ctx.fillStyle = '#1c1428';
      ctx.fill();
      ctx.strokeStyle = c.hot ? lit('#ff9a4a', 0.35 + 0.65 * cool) : 'rgba(150,130,190,0.6)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (!c.hot) continue;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = a * 0.7 * cool;
      stamp(ctx, soft('#ff7a2a'), cx, cy, s * 2.6);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = a;
    }
  }
}
