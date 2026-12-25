// The planet's own weather and geology, far off in the background: supercell thunderstorms,
// crystal hail, tornadoes, volcanoes, and plates colliding fast enough to watch, throwing up
// ragged mountains that vent glowing noble gas. Purely for show: nothing here touches the game,
// shakes the screen or is drawn in front of the action.
//
// One system is active at a time, with a pause in between. Each is pinned to the landscape at
// its own distance and scrolls away with it. ?weather=storm (or hail, tornado, volcano, quake)
// shows just that one, straight away.
import { TAU, rand, choose, clamp, lerp, shuffle, shiftHue } from './utils.js';

// The planet starts out bare. Each stage (five waves) adds one new sight, and it turns up soon after
// the landscape changes. Earlier ones can come back, but never often: see `pause`.
export const SIGHTS = [
  null,      // waves 1-5: nothing but the landscape
  'storm',   // 6-10
  'hail',    // 11-15
  'tornado', // 16-20
  'volcano', // 21-25
  'rigs',    // 26-30: drill rigs and smelters move in around the volcanoes (mining.js)
  'quake',   // 31-35: plates collide and throw up mountains
  'cutters', // 36-40: crystal mines (mining.js)
];
/** Whether a stage is far enough along for a sight. */
export const unlocked = (sight, stage) => stage >= SIGHTS.indexOf(sight);
export const REVEAL = [14, 24]; // seconds into a stage before its new sight arrives

const STEP = 1 / 60;
/** Seconds of clear sky between systems: about two minutes at first, down to 48 s from wave 31 on. */
const pause = (stage) => rand(38, 58) * Math.max(1, 2.8 - 0.3 * stage);
// How fast it all moves. It's far away and huge, so it's slow. Times inside a system (`last` and the
// rest) are in its own seconds, 1 / FLOW as long on the clock.
export const FLOW = 0.55;
const FAR = 0.07, MID = 0.17; // scroll factors: behind the far ridges (0.1), and between them and the mesas (0.26)

// ---------------------------------------------------------------- sprites

export function canvas(w, h, k = 1) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * k);
  c.height = Math.ceil(h * k);
  const g = c.getContext('2d');
  g.scale(k, k);
  return [c, g];
}

const store = new Map();
const keep = (key, make) => store.get(key) || store.set(key, make()).get(key);

const alpha = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

/** A soft round glow. */
export const soft = (color) => keep(`soft${color}`, () => {
  const [c, g] = canvas(64, 64), q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  q.addColorStop(0, alpha(color, 1));
  q.addColorStop(0.4, alpha(color, 0.42));
  q.addColorStop(1, alpha(color, 0));
  g.fillStyle = q;
  g.fillRect(0, 0, 64, 64);
  return c;
});

/** A lump of cloud, smoke or dust lit from the upper left. Four shapes of each. */
export const billow = (light, dark, i) => keep(`billow${light}${dark}${i}`, () => {
  const [c, g] = canvas(96, 96);
  for (let n = 0; n < 34; n++) {
    const a = rand(TAU), d = Math.sqrt(Math.random()) * 28, r = rand(8, 19), x = 48 + Math.cos(a) * d, y = 48 + Math.sin(a) * d;
    const q = g.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r);
    const up = clamp(0.5 - (y - 48) / 60, 0, 1); // paler on top
    q.addColorStop(0, alpha(light, 0.1 + 0.3 * up));
    q.addColorStop(0.5, alpha(dark, 0.3));
    q.addColorStop(1, alpha(dark, 0));
    g.fillStyle = q;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  return c;
});

/** Draw a sprite centred on a point, `r` across to its edge. */
export const stamp = (ctx, img, x, y, r) => ctx.drawImage(img, x - r, y - r, r * 2, r * 2);

/**
 * Smoke and gas are all overlap and no detail, so they're drawn on a small canvas and scaled
 * up: a fraction of the work, and softer for it. [x, y, w, h] is the area it covers.
 */
const SMALL = 0.28;
let hazeCanvas = null;
export function haze(ctx, [x, y, w, h], mode, paint) {
  const cw = Math.ceil(w * SMALL), ch = Math.ceil(h * SMALL);
  if (!hazeCanvas || hazeCanvas[0].width < cw || hazeCanvas[0].height < ch) hazeCanvas = canvas(Math.max(cw, hazeCanvas?.[0].width || 0), Math.max(ch, hazeCanvas?.[0].height || 0));
  const [c, g] = hazeCanvas;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.clearRect(0, 0, cw, ch);
  g.setTransform(SMALL, 0, 0, SMALL, -x * SMALL, -y * SMALL);
  paint(g);
  const was = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = mode;
  ctx.globalAlpha = 1;
  ctx.drawImage(c, 0, 0, cw, ch, x, y, cw / SMALL, ch / SMALL);
  ctx.globalCompositeOperation = was;
}

// ---------------------------------------------------------------- lightning

/** A jagged path from one point to another, by repeatedly kinking its middle. */
function crooked(x0, y0, x1, y1, kink) {
  let pts = [[x0, y0], [x1, y1]];
  for (let k = kink; k > 1.5; k *= 0.55) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, n = Math.hypot(dx, dy) || 1, s = rand(-k, k);
      out.push([(ax + bx) / 2 - (dy / n) * s, (ay + by) / 2 + (dx / n) * s], pts[i]);
    }
    pts = out;
  }
  return pts;
}

/**
 * One discharge: a dim leader feels its way down, then the return stroke flashes back up the
 * channel, and it usually flickers through the same channel once or twice more.
 */
class Bolt {
  constructor(x0, y0, x1, y1) {
    this.paths = [[crooked(x0, y0, x1, y1, Math.hypot(x1 - x0, y1 - y0) * 0.13), 1, 0]];
    const main = this.paths[0][0];
    for (let n = 0; n < 4; n++) {
      const i = Math.floor(rand(0.12, 0.75) * main.length), [x, y] = main[i], len = (y1 - y0) * rand(0.18, 0.42), a = Math.PI / 2 + rand(0.35, 1) * choose([-1, 1]);
      this.paths.push([crooked(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, len * 0.16), 0.5, i / main.length]);
    }
    this.x = x0;
    this.y = y0;
    this.t = 0;
    this.leader = 0.11;
    this.strokes = 1 + Math.floor(Math.random() * 3);
    this.glow = 0;
  }

  /** True on the step a stroke flashes. */
  update(dt) {
    const was = this.t;
    this.t += dt;
    this.glow *= Math.exp(-dt * 13);
    for (let n = 0; n < this.strokes; n++) {
      const at = this.leader + n * 0.13;
      if (was < at && this.t >= at) {
        this.glow = n ? 0.75 : 1;
        return true;
      }
    }
    return false;
  }

  get done() {
    return this.t > 1.1;
  }

  draw(ctx, k, color) {
    const grow = clamp(this.t / this.leader, 0, 1), a = this.t < this.leader ? 0.3 : this.glow;
    if (a < 0.02) return;
    ctx.lineJoin = 'round';
    for (const [w, c, f] of [[7, color, 0.22], [2.6, color, 0.7], [1.1, '#ffffff', 1]]) {
      ctx.strokeStyle = c;
      for (const [pts, size, from] of this.paths) {
        const n = Math.floor(pts.length * clamp((grow - from) / (1 - from), 0, 1));
        if (n < 2) continue;
        ctx.globalAlpha = k * a * f * (size < 1 ? 0.6 : 1);
        ctx.lineWidth = w * size;
        ctx.beginPath();
        ctx.moveTo(...pts[0]);
        for (let i = 1; i < n; i++) ctx.lineTo(...pts[i]);
        ctx.stroke();
      }
    }
  }
}

// ---------------------------------------------------------------- storm clouds

const CELL_RES = 0.45; // storm clouds are painted small: scaling them up softens them

/**
 * A towering supercell with a flat base and a spreading anvil, plus copies lit from inside.
 * It's thousands of puffs, so it's painted a few at a time (each `yield`) to never cost a frame.
 */
function* paintCell(cell, g, hue, rain) {
  const { c, w, h, base } = cell;
  let left = 16;
  const tone = (hex) => shiftHue(hex, hue);
  /** One puff of cloud: `v` 0 at the top of the tower to 1 at its foot, lit from the upper left. */
  const lump = (x, y, r, v, a) => {
    const lit = clamp(1.05 - v * 0.95, 0.12, 1), q = g.createRadialGradient(x - r * 0.3, y - r * 0.4, 0, x, y, r);
    const mix = (hi, lo) => hi.map((n, i) => Math.round(lerp(lo[i], n, lit))).join(',');
    q.addColorStop(0, tone(`rgba(${mix([206, 182, 236], [30, 20, 50])},${a})`));
    q.addColorStop(0.45, tone(`rgba(${mix([116, 88, 156], [17, 10, 32])},${a * 0.72})`));
    q.addColorStop(1, tone(`rgba(${mix([70, 48, 104], [20, 11, 36])},0)`));
    g.fillStyle = q;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    return --left < 0 && !!(left = 16);
  };
  if (rain) {
    // Curtains of rain, blown over by the wind.
    for (let i = 0; i < 130; i++) {
      const x = w * rand(0.24, 0.8), len = rand(0.5, 1) * (h - base), q = g.createLinearGradient(0, base - 8, 0, base + len);
      q.addColorStop(0, tone('rgba(150,130,205,0.2)'));
      q.addColorStop(1, 'rgba(120,100,180,0)');
      g.strokeStyle = q;
      g.lineWidth = rand(1, 5);
      g.beginPath();
      g.moveTo(x, base - 8);
      g.lineTo(x - len * 0.16, base + len);
      g.stroke();
    }
  }
  const many = clamp(w / h / 1.9, 1, 2.6); // wide clouds need more puffs to stay solid
  // A soft dark body to fill it in...
  for (let i = 0; i < 100 * many; i++) {
    const v = Math.random(), r = h * rand(0.1, 0.16);
    if (lump(w * (0.5 + rand(-1, 1) * lerp(0.17, 0.33, v * v)), lerp(h * 0.24, base - r * 0.6, v), r, 0.5 + v * 0.5, 0.75)) yield;
  }
  // ...then cauliflower heads boiling up in front, each a cluster of puffs with the light on its crown.
  const heads = Array.from({ length: Math.round(46 * many) }, () => [Math.random(), rand(-1, 1)]).sort((p, q) => p[0] - q[0]);
  for (const [v, u] of heads) {
    const R = h * lerp(0.07, 0.11, Math.random()), x = w * (0.5 + u * lerp(0.17, 0.34, v * v)), y = lerp(h * 0.24, base - R * 0.7, v), side = 0.16 * u;
    if (lump(x, y + R * 0.25, R * 1.25, Math.min(1, v * 0.8 + 0.42 + side), 0.85)) yield;
    for (let i = 0; i < 26; i++) {
      const t = rand(-1, 1), a = -Math.PI * 0.62 + t * 1.75, d = R * rand(0.55, 1), low = Math.abs(t) * 0.3;
      if (lump(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.9, R * rand(0.2, 0.42), clamp(v * 0.78 - 0.12 + side + low + rand(-0.06, 0.1), 0, 1), 0.5)) yield;
    }
  }
  // The anvil, spread flat where the tower hits the top of the weather, streaming off downwind.
  for (const [n, r0, r1, a] of [[80, 0.06, 0.1, 0.6], [200, 0.018, 0.045, 0.4]]) {
    for (let i = 0; i < n * many; i++) {
      const u = Math.random(), thick = Math.sin(clamp(u * 1.15, 0, 1) * Math.PI) * 0.075 + 0.012;
      if (lump(w * lerp(0.03, 0.96, u), h * (0.17 + rand(-1, 1) * thick), h * rand(r0, r1) * (0.45 + thick * 7), rand(0.02, 0.4), a)) yield;
    }
  }
  // The underside: a low dark shelf, ragged at the edges.
  for (let i = 0; i < 130 * many; i++) {
    const u = rand(-1, 1);
    if (lump(w * (0.5 + u * 0.39), base + rand(-0.045, 0.012) * h * (1 - 0.5 * u * u), h * rand(0.02, 0.055), 1, 0.7)) yield;
  }

  for (const [u, v] of [[0.42, 0.62], [0.6, 0.5], [0.5, 0.22]]) {
    yield;
    const [l, m] = canvas(w, h, CELL_RES * 0.6);
    m.drawImage(c, 0, 0, w, h);
    m.globalCompositeOperation = 'source-in';
    const q = m.createRadialGradient(w * u, base * v * 1.3, 0, w * u, base * v * 1.3, h * 0.42);
    q.addColorStop(0, 'rgba(246,238,255,1)');
    q.addColorStop(0.35, 'rgba(196,164,255,0.65)');
    q.addColorStop(1, 'rgba(130,90,230,0)');
    m.fillStyle = q;
    m.fillRect(0, 0, w, h);
    cell.lit.push(l);
  }
}

class Storm {
  constructor(env, { rain = true, every = [0.5, 2.6], last = 22, wide = 0.66 } = {}) {
    Object.assign(this, { factor: rain ? FAR : MID, far: rain, t: 0, last, every, wait: 3, bolts: [], heat: [0, 0, 0], jet: null });
    this.top = env.H * (rain ? 0.1 : 0.06);
    const w = env.W * wide, h = env.H * (rain ? 0.6 : 0.34), [c, g] = canvas(w, h, CELL_RES);
    this.cell = { c, w, h, base: h * (rain ? 0.6 : 0.88), lit: [] };
    this.job = paintCell(this.cell, g, env.hue, rain);
    this.at(env, rand(0.45, 0.8));
  }

  /** Pin it to the landscape so it's at `u` of the way across the screen now. */
  at(env, u) {
    this.x0 = env.W * u + env.scroll * this.factor;
  }

  get level() {
    return clamp(Math.min(this.t / 5, (this.last - this.t) / 6), 0, 1);
  }

  get busy() {
    return this.t < this.last;
  }

  gone() {
    return this.t > this.last;
  }

  /** Still being painted? Nothing starts until it's done. */
  painting() {
    if (this.job && this.job.next().done) this.job = null;
    return !!this.job;
  }

  update(dt, env) {
    if (this.painting()) return;
    this.t += dt;
    const C = this.cell;
    if ((this.wait -= dt) <= 0 && this.level > 0.6) {
      this.wait = rand(...this.every);
      if (this.far && Math.random() < 0.7) {
        const x = C.w * rand(-0.26, 0.26);
        this.bolts.push(new Bolt(x, this.top + C.base, x + rand(-60, 60), env.H * rand(0.62, 0.7)));
      } else {
        this.flicker(0.8);
        if (Math.random() < 0.4) env.play('thunder', 0.5);
      }
    }
    for (const b of this.bolts) {
      if (!b.update(dt)) continue;
      this.flicker(1);
      env.play('thunder', 1);
      // Now and then a big stroke sets off a red sprite, high above the anvil.
      if (!this.jet && Math.random() < 0.22) this.jet = { x: b.x + rand(-40, 40), t: 0, lines: Array.from({ length: 9 }, () => [rand(-34, 34), rand(20, 46), rand(-7, 7)]) };
    }
    this.bolts = this.bolts.filter((b) => !b.done);
    this.heat = this.heat.map((h) => h * Math.exp(-dt * 8));
    if (this.jet && (this.jet.t += dt) > 0.5) this.jet = null;
  }

  flicker(k) {
    this.heat[Math.floor(Math.random() * 3)] = k;
  }

  draw(ctx, x, k) {
    const C = this.cell, a = k * this.level, rise = lerp(0.72, 1, clamp(this.t / 7, 0, 1)); // the tower boils upward as it builds
    ctx.save();
    ctx.translate(x, this.top);
    ctx.save();
    ctx.translate(0, C.base);
    ctx.scale(1, rise);
    ctx.translate(-C.w / 2, -C.base);
    ctx.globalAlpha = a * 0.92;
    ctx.drawImage(C.c, 0, 0, C.w, C.h);
    ctx.globalCompositeOperation = 'lighter';
    this.heat.forEach((h, i) => {
      if (h < 0.03) return;
      ctx.globalAlpha = a * h * 0.6;
      ctx.drawImage(C.lit[i], 0, 0, C.w, C.h);
    });
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    if (this.jet) {
      const { x: jx, t, lines } = this.jet, f = Math.sin(Math.min(1, t / 0.5) * Math.PI);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#ff4a5e';
      ctx.globalAlpha = a * f * 0.7;
      for (const [dx, len, lean] of lines) {
        ctx.beginPath();
        ctx.moveTo(jx + dx, 4);
        ctx.quadraticCurveTo(jx + dx + lean, -len * 0.5, jx + dx * 1.2 + lean, -len);
        ctx.stroke();
      }
      ctx.globalAlpha = a * f * 0.5;
      ctx.drawImage(soft('#ff4a5e'), jx - 60, -50, 120, 54);
    }
    ctx.translate(0, -this.top);
    for (const b of this.bolts) {
      b.draw(ctx, a, '#b394ff');
      if (b.glow < 0.05) continue;
      ctx.globalAlpha = a * b.glow * 0.55;
      stamp(ctx, soft('#b394ff'), b.x, b.y, 110);
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------- crystal hail

const ICE = ['#bff4ff', '#e3d0ff', '#ffffff', '#ffc9ee'];

/** Long crystals tumbling down on the wind. They glint as their faces catch the light, and burst where they land. */
class Hail {
  constructor(env) {
    Object.assign(this, { factor: MID, t: 0, last: 17, list: [], chips: [] });
    this.x0 = env.scroll * MID;
    this.wind = -rand(90, 190);
    this.cloud = new Storm(env, { rain: false, every: [1.5, 5], last: this.last + 2, wide: 0.9 });
  }

  get busy() {
    return this.t < this.last;
  }

  gone() {
    return this.t > this.last + 2;
  }

  update(dt, env) {
    this.cloud.update(dt, env);
    if (this.cloud.job) return;
    this.t += dt;
    const level = clamp(Math.min(this.t - 2, this.last - this.t) / 5, 0, 1);
    const gust = this.wind * (1 + 0.35 * Math.sin(this.t * 0.9));
    if (Math.random() < level * 62 * dt) {
      // Bigger stones fall faster: weight grows quicker than the air they have to push aside.
      const size = rand(1.6, 4.4);
      this.list.push({ x: rand(-20, env.W + 260), y: env.H * 0.24, vy: 150, size, top: 210 * Math.sqrt(size), spin: rand(-7, 7), a: rand(TAU), floor: env.H * rand(0.66, 0.84), c: choose(ICE) });
    }
    for (const s of this.list) {
      s.vy += (s.top - s.vy) * 2.5 * dt;
      s.x += gust * dt;
      s.y += s.vy * dt;
      s.a += s.spin * dt;
      if (s.y < s.floor) continue;
      s.dead = true;
      if (Math.random() < 0.3) env.play('hail');
      for (let i = 0; i < 3; i++) this.chips.push({ x: s.x, y: s.floor, vx: rand(-60, 60) + gust * 0.2, vy: -rand(40, 130), t: 0.45, c: s.c });
    }
    for (const c of this.chips) {
      c.vy += 420 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.t -= dt;
    }
    this.list = this.list.filter((s) => !s.dead);
    this.chips = this.chips.filter((c) => c.t > 0);
  }

  draw(ctx, x, k, scroll) {
    this.cloud.draw(ctx, this.cloud.x0 - scroll * this.cloud.factor, k);
    for (const s of this.list) {
      const lean = Math.atan2(s.vy, this.wind), glint = Math.pow(Math.abs(Math.sin(s.a)), 9), L = s.size * 2.6, w = s.size * (0.35 + 0.35 * Math.abs(Math.cos(s.a)));
      const c = Math.cos(lean + Math.sin(s.a) * 0.4), n = Math.sin(lean + Math.sin(s.a) * 0.4);
      ctx.globalAlpha = k * (0.2 + 0.5 * glint);
      ctx.fillStyle = s.c;
      ctx.beginPath();
      ctx.moveTo(s.x + c * L, s.y + n * L);
      ctx.lineTo(s.x - n * w, s.y + c * w);
      ctx.lineTo(s.x - c * L, s.y - n * L);
      ctx.lineTo(s.x + n * w, s.y - c * w);
      ctx.fill();
    }
    for (const c of this.chips) {
      ctx.globalAlpha = k * c.t;
      ctx.fillStyle = c.c;
      ctx.fillRect(c.x, c.y, 1.6, 1.6);
    }
  }
}

// ---------------------------------------------------------------- tornadoes

const NODES = 13;

/** A funnel hanging from the cloud. Its foot wanders over the ground and the rest is dragged after it. */
class Funnel {
  constructor(env, dx, size, delay) {
    Object.assign(this, { dx, size, t: -delay, foot: dx, goal: dx, top: env.H * 0.34, floor: env.H * 0.78, spin: rand(TAU) });
    this.xs = Array.from({ length: NODES }, () => dx);
    this.vs = Array.from({ length: NODES }, () => 0);
    this.junk = Array.from({ length: Math.round(24 * size) }, () => ({ s: rand(0.45, 0.97), a: rand(TAU), k: rand(1.05, 1.9), r: rand(1, 2.6) }));
    this.dust = Array.from({ length: 13 }, (_, i) => ({ a: (i / 13) * TAU, k: rand(0.7, 1.4), r: rand(13, 26), i: i % 4 }));
  }

  /** Radius at `s` (0 at the cloud, 1 at the ground). */
  r(s) {
    return this.size * (6 + 62 * Math.pow(1 - s, 2.3) + 4 * Math.sin(s * 9 - this.t * 5) * (1 - s));
  }

  update(dt, level) {
    this.t += dt;
    this.down = clamp(Math.min(this.t / 5, level * 1.4), 0, 1); // how far it reaches toward the ground
    if (Math.random() < dt * 0.4) this.goal = this.dx + rand(-90, 90);
    this.foot += (this.goal - this.foot) * 0.5 * dt;
    for (let i = 1; i < NODES; i++) {
      // Each length is pulled by the ones either side of it, and whirls a little as it turns.
      const s = i / (NODES - 1), up = this.xs[i - 1], down = i < NODES - 1 ? this.xs[i + 1] : this.foot;
      const whirl = Math.cos(this.t * 2.6 - s * 5) * 240 * s * this.size;
      this.vs[i] += ((up + down - 2 * this.xs[i]) * 60 + whirl - this.vs[i] * 2.4) * dt;
      this.xs[i] += this.vs[i] * dt;
    }
    // Angular momentum: the tighter the turn, the faster it goes round.
    for (const j of this.junk) j.a += clamp(900 / Math.pow(this.r(j.s) * j.k, 1.35), 2.5, 13) * dt;
    for (const d of this.dust) d.a += 3.4 * dt;
  }

  at(s) {
    const u = clamp(s, 0, 1) * (NODES - 1), i = Math.min(NODES - 2, Math.floor(u));
    return [lerp(this.xs[i], this.xs[i + 1], u - i), lerp(this.top, this.floor, s)];
  }

  draw(ctx, k, tones) {
    if (this.t < 0 || !this.down) return;
    const [light, dark] = tones, reach = this.down, slices = 44;
    // Round, with soft edges: thin slices of a shaded strip.
    const strip = keep(`strip${dark}`, () => {
      const [c, g] = canvas(64, 4), q = g.createLinearGradient(0, 0, 64, 0);
      for (const [at, col, a] of [[0, dark, 0], [0.12, dark, 0.8], [0.36, light, 0.92], [0.7, dark, 0.95], [0.9, dark, 0.75], [1, dark, 0]]) q.addColorStop(at, alpha(col, a));
      g.fillStyle = q;
      g.fillRect(0, 0, 64, 4);
      return c;
    });
    const h = (this.floor - this.top) / slices;
    this.debris(ctx, k * reach, light, false);
    for (let i = 0; i < slices * reach; i++) {
      const s = i / slices, [x, y] = this.at(s), r = this.r(s) * (reach < 1 ? clamp((reach - s) * 6, 0, 1) : 1);
      ctx.globalAlpha = k * 0.82;
      ctx.drawImage(strip, x - r, y, r * 2, h + 0.8);
    }
    // Bands of cloud winding up round it, seen only on the near side.
    ctx.strokeStyle = light;
    ctx.lineCap = 'round';
    for (let b = 0; b < 4; b++) {
      let drawing = false;
      ctx.beginPath();
      for (let i = 0; i <= 60 * reach; i++) {
        const s = i / 60, a = b * (TAU / 4) + s * 17 + this.t * 7, [x, y] = this.at(s), r = this.r(s) * 0.93;
        if (Math.sin(a) < 0) {
          drawing = false;
          continue;
        }
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.16;
        if (drawing) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
        drawing = true;
      }
      ctx.globalAlpha = k * 0.4;
      ctx.lineWidth = 2 * this.size;
      ctx.stroke();
    }
    this.debris(ctx, k * reach, light, true);
    // The skirt of dust it tears up.
    if (reach > 0.85) {
      const [x] = this.at(1);
      for (const d of this.dust) {
        ctx.globalAlpha = k * 0.6 * (reach - 0.85) / 0.15;
        stamp(ctx, billow(light, dark, d.i), x + Math.cos(d.a) * 46 * d.k * this.size, this.floor - 8 + Math.sin(d.a) * 7 - d.r * 0.4, d.r * this.size * 1.3);
      }
    }
  }

  debris(ctx, k, color, front) {
    ctx.fillStyle = color;
    for (const j of this.junk) {
      if (Math.sin(j.a) > 0 !== front || j.s > this.down) continue;
      const [x, y] = this.at(j.s), r = this.r(j.s) * j.k;
      ctx.globalAlpha = k * 0.8;
      ctx.fillRect(x + Math.cos(j.a) * r, y + Math.sin(j.a) * r * 0.2, j.r, j.r);
    }
  }
}

class Tornado {
  constructor(env) {
    Object.assign(this, { factor: MID, t: 0, last: 22, env });
    this.cloud = new Storm(env, { rain: false, last: 25, every: [1, 3.5], wide: 0.62 });
    this.cloud.at(env, 0.85);
    this.x0 = this.cloud.x0;
    this.funnels = [new Funnel(env, -20, 1, 3), new Funnel(env, 170, 0.55, 9)];
    this.tones = [shiftHue('#8d78a8', env.hue), shiftHue('#2a1a3e', env.hue)];
  }

  get busy() {
    return this.t < this.last;
  }

  gone() {
    return this.t > 25;
  }

  update(dt, env) {
    this.cloud.update(dt, env);
    if (this.cloud.job) return;
    this.t += dt;
    for (const f of this.funnels) f.update(dt, clamp((this.last - this.t) / 5, 0, 1));
    if (this.busy && (this.gust = (this.gust ?? 2) - dt) <= 0) {
      this.gust = rand(3, 5.5);
      env.play('gust');
    }
  }

  draw(ctx, x, k) {
    ctx.save();
    ctx.translate(x, 0);
    for (const f of this.funnels) f.draw(ctx, k, this.tones);
    ctx.restore();
    this.cloud.draw(ctx, x, k); // over the roots of the funnels
  }
}

// ---------------------------------------------------------------- volcano

/** The mountain itself: concave flanks, gullies, and the paths its lava will take. */
function buildCone(w, h, hue) {
  const [c, g] = canvas(w, h, 1.5), tone = (hex) => shiftHue(hex, hue), mid = w / 2, lip = w * 0.055;
  const flank = (v, side) => mid + side * (lip + (w / 2 - lip) * Math.pow(v, 1.75)); // v: 0 at the lip, 1 at the foot
  const left = [], right = [];
  for (let i = 0; i <= 34; i++) {
    const v = i / 34, j = i && i < 34 ? 3.5 * v + 1 : 0;
    left.push([flank(v, -1) + rand(-j, j), v * h]);
    right.push([flank(v, 1) + rand(-j, j), v * h]);
  }
  const q = g.createLinearGradient(0, 0, w, 0);
  q.addColorStop(0.1, tone('#6a3a68'));
  q.addColorStop(0.46, tone('#4a2550'));
  q.addColorStop(0.56, tone('#2b1434'));
  q.addColorStop(1, tone('#1d0c26'));
  g.beginPath();
  g.moveTo(...left[0]);
  g.quadraticCurveTo(mid, 9, ...right[0]);
  for (const p of right) g.lineTo(...p);
  for (const p of left.reverse()) g.lineTo(...p);
  g.closePath();
  g.fillStyle = q;
  g.fill();
  g.save();
  g.clip();
  for (let i = 0; i < 46; i++) {
    // Gullies fan out from the crater.
    const u = rand(-1, 1);
    g.strokeStyle = tone(Math.random() < 0.5 ? 'rgba(14,5,20,0.42)' : u < 0 ? 'rgba(176,112,160,0.24)' : 'rgba(110,62,112,0.2)');
    g.lineWidth = rand(1, 3.6);
    g.beginPath();
    for (let v = rand(0, 0.3), n = 0; v < 1; v += 0.07, n++) {
      const x = mid + u * (lip + (w / 2 - lip) * Math.pow(v, 1.75)) + rand(-2, 2);
      if (n) g.lineTo(x, v * h);
      else g.moveTo(x, v * h);
    }
    g.stroke();
  }
  g.restore();
  g.strokeStyle = tone('rgba(255,170,150,0.4)');
  g.lineWidth = 1.4;
  g.beginPath();
  left.reverse().forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
  g.stroke();
  const lava = [-0.55, 0.12, 0.62, -0.18].map((u) => {
    const pts = [];
    let wander = 0;
    for (let v = 0.01; v < 0.95; v += 0.035) {
      wander += rand(-0.035, 0.035);
      pts.push([mid + (u + wander) * (lip + (w / 2 - lip) * Math.pow(v, 1.75)), v * h + 3]);
    }
    return pts;
  });
  return { c, w, h, lava };
}

const LAVA_G = 210;

class Volcano {
  constructor(env) {
    Object.assign(this, { factor: FAR, far: true, t: 0, last: 29, ash: [], bombs: [], bolts: [], wait: 0, power: 0, slip: 0, rise: 0, riseV: 0, lift: 0 });
    this.cone = buildCone(env.W * 0.44, env.H * 0.42, env.hue);
    this.peak = env.H * 0.31;
    this.x0 = env.W * rand(0.55, 0.8) + env.scroll * FAR;
    this.smoke = [shiftHue('#7c6480', env.hue), shiftHue('#1d1224', env.hue)];
    this.flows = this.cone.lava.map((_, i) => ({ at: -0.25 * i, speed: rand(0.045, 0.075) }));
  }

  get busy() {
    return this.t < this.last;
  }

  gone(x) {
    return x < -this.cone.w / 2 - 80 && this.t > this.last;
  }

  update(dt, env) {
    this.t += dt;
    // It's shoved up out of the ground in jolts, then blows.
    if (this.lift < 1 && (this.slip -= dt) <= 0) {
      this.lift = Math.min(1, this.lift + rand(0.1, 0.22));
      this.slip = rand(0.35, 0.9);
      env.play('crust');
    }
    this.riseV += ((this.lift - this.rise) * 60 - this.riseV * 9) * dt;
    this.rise += this.riseV * dt;
    const top = this.top, roar = clamp(Math.min((this.t - 7) / 3, (this.last - this.t) / 7), 0, 1);
    // Eruptions come in surges.
    this.wait -= dt;
    if (roar > 0 && this.wait <= 0) {
      this.power = rand(0.7, 1);
      this.wait = rand(1.3, 3.4);
      env.play('eruption', this.power * roar);
      for (let i = 0; i < 13 * roar; i++) {
        const a = -Math.PI / 2 + rand(-0.62, 0.62), v = rand(90, 190) * (0.7 + 0.3 * this.power);
        this.bombs.push({ x: rand(-9, 9), y: top + 4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rand(1.2, 3.2), t: 0, trail: [] });
      }
      if (Math.random() < 0.45) this.bolts.push(new Bolt(rand(-30, 30), top - rand(90, 150), rand(-60, 60), top - rand(5, 40)));
    }
    this.power *= Math.exp(-dt * 1.1);
    if (Math.random() < (3 + 26 * roar * (0.4 + this.power)) * dt * clamp((this.t - 2) / 4, 0, 1) && this.ash.length < 95) {
      this.ash.push({ x: rand(-10, 10), y: top + 4, vx: rand(-14, 14), vy: -rand(70, 130) * (0.45 + this.power * roar), r: rand(9, 15), t: 0, life: rand(5, 8), i: Math.floor(Math.random() * 4), hot: roar * (0.4 + this.power) });
    }
    for (const p of this.ash) {
      // Hot gas climbs until it has mixed in enough cold air to stop, then the high wind takes it.
      p.t += dt;
      const heat = Math.exp(-p.t * 0.75), high = clamp((top - p.y) / (env.H * 0.24), 0, 1);
      p.vy += (-90 * heat - p.vy * 0.75) * dt;
      p.vx += (-46 * high - p.vx * 0.35) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += (8 + 7 * heat) * dt;
    }
    this.ash = this.ash.filter((p) => p.t < p.life);
    for (const b of this.bombs) {
      b.t += dt;
      b.vy += LAVA_G * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.trail.unshift([b.x, b.y]);
      if (b.trail.length > 11) b.trail.pop();
    }
    this.bombs = this.bombs.filter((b) => b.y < env.H * 0.72);
    for (const b of this.bolts) b.update(dt);
    this.bolts = this.bolts.filter((b) => !b.done);
    for (const f of this.flows) f.at = Math.min(1, f.at + (roar > 0 ? f.speed : 0) * dt);
    this.roar = roar;
  }

  get top() {
    return this.peak + (1 - this.rise) * this.cone.h;
  }

  draw(ctx, x, k) {
    const C = this.cone, top = this.top, fire = clamp(this.roar * (0.45 + this.power), 0, 1), [light, dark] = this.smoke;
    ctx.save();
    ctx.translate(x, 0);
    if (fire > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = k * 0.5 * fire;
      stamp(ctx, soft('#ff6a2a'), 0, top - 20, 190);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.ash.length) haze(ctx, [-330, 0, 440, Math.max(20, top + 30)], 'source-over', (g) => {
      for (const p of this.ash) {
        const a = Math.min(1, p.t * 4) * clamp((p.life - p.t) / 2.5, 0, 1);
        g.globalAlpha = k * a * 0.85;
        stamp(g, billow(light, dark, p.i), p.x, p.y, p.r * 1.25);
        const glow = p.hot * Math.exp(-p.t * 1.7);
        if (glow < 0.05) continue;
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = k * glow * 0.6;
        stamp(g, soft('#ff7a30'), p.x, p.y + p.r * 0.2, p.r * 1.1);
        g.globalCompositeOperation = 'source-over';
      }
    });
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.bolts) b.draw(ctx, k * 0.8, '#c9a2ff');
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = k;
    ctx.drawImage(C.c, -C.w / 2, top, C.w, C.h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = ctx.lineJoin = 'round';
    this.flows.forEach((f, i) => {
      if (f.at <= 0) return;
      const pts = C.lava[i], n = Math.max(2, Math.ceil(f.at * pts.length)), cool = 0.35 + 0.65 * this.roar;
      for (const [w, c, a] of [[9, '#ff3a10', 0.2], [4, '#ff5a1a', 0.75], [1.5, '#ffe08a', 0.9]]) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.globalAlpha = k * a * cool;
        ctx.beginPath();
        for (let j = 0; j < n; j++) ctx.lineTo(pts[j][0] - C.w / 2, top + pts[j][1]);
        ctx.stroke();
      }
      // Brighter slugs of it running down.
      for (let j = 0; j < 3; j++) {
        const u = ((this.t * 0.11 + j / 3) % 1) * (n - 1), m = Math.floor(u);
        ctx.globalAlpha = k * 0.6 * cool;
        stamp(ctx, soft('#ffb04a'), pts[m][0] - C.w / 2, top + pts[m][1], 7);
      }
    });
    ctx.globalAlpha = k * (0.25 + 0.75 * fire) * clamp((this.t - 3) / 4, 0, 1);
    stamp(ctx, soft('#ffb04a'), 0, top + 5, 26 + 18 * fire);
    for (const b of this.bombs) {
      ctx.strokeStyle = b.t < 0.5 ? '#ffd98a' : '#ff6a24';
      ctx.globalAlpha = k * 0.8;
      ctx.lineWidth = b.r;
      ctx.beginPath();
      for (const p of b.trail) ctx.lineTo(...p);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------- plate tectonics

// What each gas really glows like when it's ionised.
const GASES = [['neon', '#ff4a1c'], ['argon', '#8f5cff'], ['helium', '#ff8a5c'], ['krypton', '#6dffab'], ['xenon', '#3f8bff']];

/** One slab of crust: a ragged top, tilted strata, lit and shaded faces, and a fissure. */
function buildSlab(w, h, hue) {
  const pad = 14, [c, g] = canvas(w + pad * 2, h, 1.5), tone = (hex) => shiftHue(hex, hue), tilt = rand(-0.5, 0.5);
  const crest = [];
  const n = 4 + Math.round(w / 26), summit = rand(0.3, 0.7);
  for (let i = 0; i <= n; i++) {
    const u = i / n, fall = Math.abs(u - summit) / Math.max(summit, 1 - summit);
    crest.push([pad + u * w, h * (0.03 + 0.42 * Math.pow(fall, 1.2)) + (i % 2 ? rand(0, 0.05) : rand(0.05, 0.13)) * h]);
  }
  g.beginPath();
  g.moveTo(pad - 8, h);
  for (const p of crest) g.lineTo(...p);
  g.lineTo(pad + w + 8, h);
  g.closePath();
  const q = g.createLinearGradient(0, 0, 0, h);
  q.addColorStop(0, tone('#6e3a72'));
  q.addColorStop(0.4, tone('#472350'));
  q.addColorStop(1, tone('#24102f'));
  g.fillStyle = q;
  g.fill();
  g.save();
  g.clip();
  // Bedding planes, tipped over with the slab.
  for (let y = -h * 0.4; y < h * 1.4; y += rand(6, 13)) {
    g.strokeStyle = tone(Math.random() < 0.5 ? 'rgba(12,4,18,0.35)' : 'rgba(190,120,176,0.16)');
    g.lineWidth = rand(1, 3.5);
    g.beginPath();
    g.moveTo(0, y - tilt * w * 0.5);
    g.lineTo(w * 0.5 + pad, y + rand(-3, 3));
    g.lineTo(w + pad * 2, y + tilt * w * 0.5);
    g.stroke();
  }
  // Every crag has a face in the light and one in shadow.
  for (let i = 1; i < crest.length; i++) {
    const [ax, ay] = crest[i - 1], [bx, by] = crest[i], down = ay < by; // falling away to the right: shaded
    g.fillStyle = tone(down ? 'rgba(10,3,16,0.45)' : 'rgba(226,150,190,0.2)');
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.lineTo(bx + rand(-6, 6), Math.max(ay, by) + rand(0.12, 0.34) * h);
    g.lineTo((ax + bx) / 2 + rand(-5, 5), Math.max(ay, by) + rand(0.05, 0.18) * h);
    g.fill();
  }
  g.restore();
  g.strokeStyle = tone('rgba(255,170,150,0.45)');
  g.lineWidth = 1.4;
  g.beginPath();
  crest.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
  g.stroke();
  const at = crest[Math.floor(rand(1, crest.length - 1))];
  return { c, w, h, pad, crest, crack: crooked(at[0] - pad, at[1] + 4, at[0] - pad + rand(-20, 20), h * 0.8, 13) };
}

/** Two plates grinding together. Stress builds until a fault slips, and the slab jumps. */
class Quake {
  constructor(env) {
    Object.assign(this, { factor: MID, t: 0, last: 20, gas: [], dust: [] });
    this.floor = env.H * 0.86;
    this.x0 = env.W * rand(0.42, 0.6) + env.scroll * MID;
    this.slabs = [];
    const n = 6;
    let x = 0;
    for (let i = 0; i < n; i++) {
      const w = env.W * rand(0.062, 0.1), h = env.H * (0.22 + 0.24 * Math.sin(((i + 0.7) / n) * Math.PI)) * rand(0.88, 1.08);
      this.slabs.push({ x, ...buildSlab(w, h, env.hue), up: 0, d: 0, v: 0, stress: rand(0.1, 0.5), limit: rand(0.3, 0.7), rate: rand(0.42, 0.7) });
      x += w * 0.86;
    }
    const kinds = shuffle([...GASES]);
    // A vent wherever two slabs grind past each other.
    this.vents = this.slabs.slice(1).map((s, i) => ({ a: this.slabs[i], b: s, x: s.x + s.w * 0.05, color: kinds[i % kinds.length][1], p: 0, lean: rand(-0.22, 0.22) }));
    this.width = x;
    this.tones = [shiftHue('#8a6a92', env.hue), shiftHue('#33203f', env.hue)];
  }

  get busy() {
    return this.t < this.last;
  }

  gone(x) {
    return x < -this.width - 60 && this.t > this.last;
  }

  /** Height of a slab's crest at one of its edges. */
  edge(s, right) {
    const [, y] = right ? s.crest[s.crest.length - 1] : s.crest[0];
    return this.floor - s.d * s.h + y;
  }

  update(dt, env) {
    this.t += dt;
    this.slabs.forEach((s, i) => {
      if (s.up < 1 && (s.stress += s.rate * dt) > s.limit) {
        // Stick... slip.
        s.up = Math.min(1, s.up + s.stress * rand(0.22, 0.36));
        s.stress = 0;
        s.limit = rand(0.3, 0.9);
        env.play('crust');
        if (this.vents[i - 1] || this.vents[i]) env.play('vent');
        for (const j of [i - 1, i]) if (this.vents[j]) this.vents[j].p = Math.min(1, this.vents[j].p + rand(0.45, 0.8));
        for (let k = 0; k < 5; k++) this.dust.push({ x: s.x + rand(s.w), y: this.floor - rand(0.12, 0.2) * s.h - 20, vx: rand(-26, 26), vy: -rand(6, 34), r: rand(9, 17), t: 0, i: k % 4 });
      }
      s.v += ((s.up - s.d) * 130 - s.v * 11) * dt;
      s.d += s.v * dt;
    });
    for (const v of this.vents) {
      // The reservoir bleeds down, with a long tail of slow seepage.
      v.p += ((this.t < this.last ? 0.3 : 0) - v.p) * 0.3 * dt;
      const open = clamp(Math.min(v.a.d, v.b.d) * 2.2, 0, 1), flow = v.p * open;
      v.y = Math.max(this.edge(v.a, true), this.edge(v.b, false)) + 5;
      v.flow = flow;
      if (Math.random() < 34 * flow * dt && this.gas.length < 190) {
        const a = -Math.PI / 2 + v.lean + rand(-0.09, 0.09), sp = 330 * Math.sqrt(flow) * rand(0.7, 1.15);
        this.gas.push({ x: v.x, y: v.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 5, t: 0, life: rand(1.6, 3), c: v.color });
      }
    }
    for (const p of this.gas) {
      // Shot out hard, stopped by the thick air, spreading as the pressure lets go.
      p.t += dt;
      const slow = Math.exp(-dt * 1.25);
      p.vx = (p.vx - 26 * dt + rand(-30, 30) * dt) * slow;
      p.vy = p.vy * slow - 10 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += (26 / (1 + p.t * 0.6)) * dt;
    }
    for (const p of this.dust) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += 11 * dt;
    }
    this.gas = this.gas.filter((p) => p.t < p.life);
    this.dust = this.dust.filter((p) => p.t < 2.6);
  }

  draw(ctx, x, k) {
    ctx.save();
    ctx.translate(x, 0);
    if (this.gas.length) haze(ctx, [-110, 0, this.width + 220, this.floor - 20], 'lighter', (g) => {
      g.globalCompositeOperation = 'lighter';
      for (const p of this.gas) {
        g.globalAlpha = k * 0.24 * Math.pow(1 - p.t / p.life, 1.3) * Math.min(1, 0.35 + p.t * 2);
        stamp(g, soft(p.c), p.x, p.y, p.r * 1.7);
      }
      g.globalCompositeOperation = 'source-over';
    });
    ctx.globalCompositeOperation = 'lighter';
    for (const v of this.vents) if (v.flow > 0.06) this.jet(ctx, v, k);
    ctx.globalCompositeOperation = 'source-over';
    // Outer slabs first, so the middle ones stand in front.
    const mid = (this.slabs.length - 1) / 2;
    for (const [s, i] of this.slabs.map((s, i) => [s, i]).sort((a, b) => Math.abs(b[1] - mid) - Math.abs(a[1] - mid))) {
      if (s.d < 0.01) continue;
      const y = this.floor - s.d * s.h;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = k;
      ctx.drawImage(s.c, s.x - s.pad, y, s.w + s.pad * 2, s.h);
      const v = this.vents[Math.min(i, this.vents.length - 1)];
      ctx.globalCompositeOperation = 'lighter';
      for (const [w, a] of [[7, 0.16], [2.6, 0.6], [1, 0.9]]) {
        ctx.strokeStyle = w === 1 ? '#ffffff' : v.color;
        ctx.lineWidth = w * (0.5 + v.flow);
        ctx.globalAlpha = k * a * clamp(0.15 + v.flow * 1.4, 0, 1);
        ctx.beginPath();
        for (const [px, py] of s.crack) ctx.lineTo(s.x + px, y + py);
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const p of this.dust) {
      ctx.globalAlpha = k * 0.4 * (1 - p.t / 2.6);
      stamp(ctx, billow(...this.tones, p.i), p.x, p.y, p.r);
    }
    ctx.restore();
  }

  /** The throat of a vent: a hard bright jet with the standing shock diamonds of a choked flow. */
  jet(ctx, v, k) {
    const f = Math.sqrt(v.flow), len = 110 * f, w = 5 + 5 * f;
    ctx.save();
    ctx.translate(v.x, v.y + 6);
    ctx.rotate(v.lean);
    const q = ctx.createLinearGradient(0, 0, 0, -len);
    q.addColorStop(0, '#ffffff');
    q.addColorStop(0.2, v.color);
    q.addColorStop(1, alpha(v.color, 0));
    ctx.fillStyle = q;
    ctx.globalAlpha = k * 0.75 * f;
    ctx.beginPath();
    ctx.moveTo(-w * 0.4, 0);
    ctx.lineTo(-w * 1.5, -len);
    ctx.lineTo(w * 1.5, -len);
    ctx.lineTo(w * 0.4, 0);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++) {
      const y = -10 - i * 15 * f - Math.sin(this.t * 40 + i) * 0.8, r = (4 - i * 0.7) * f;
      ctx.globalAlpha = k * (0.8 - i * 0.17) * f;
      ctx.beginPath();
      ctx.moveTo(0, y - r * 1.8);
      ctx.lineTo(r, y);
      ctx.lineTo(0, y + r * 1.8);
      ctx.lineTo(-r, y);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------- the forecast

const KINDS = { storm: Storm, hail: Hail, tornado: Tornado, volcano: Volcano, quake: Quake };

export class Weather {
  constructor() {
    this.list = [];
    this.deck = [];
    this.spare = 0;
    const only = new URLSearchParams(location.search).get('weather');
    this.only = KINDS[only] ? only : null;
    this.setStage(0, true);
  }

  /** The next five waves. `fresh`: a new game, so the sky is cleared. */
  setStage(n, fresh = false) {
    if (n === this.stage && !fresh) return;
    this.stage = n;
    if (fresh) this.list = [];
    const sight = SIGHTS[n] === 'rigs' ? 'volcano' : SIGHTS[n]; // the rigs need something to dig at
    this.deck = shuffle(this.kinds().filter((k) => k !== sight));
    if (KINDS[sight]) this.deck.push(sight); // dealt from the end, so it's first
    this.wait = this.only ? 1 : rand(...REVEAL);
  }

  /** What this stage's weather can be. */
  kinds() {
    return Object.keys(KINDS).filter((k) => unlocked(k, this.stage));
  }

  begin(kind, env) {
    this.list.push(new KINDS[kind](env));
  }

  tick(dt, env) {
    this.spare = Math.min(this.spare + dt, 0.1);
    while (this.spare >= STEP) {
      this.spare -= STEP;
      for (const e of this.list) e.update(STEP * FLOW, env);
      this.list = this.list.filter((e) => !e.gone(e.x0 - env.scroll * e.factor));
      if (this.list.some((e) => e.busy) || (this.wait -= STEP) > 0) continue;
      this.wait = this.only ? 2 : pause(this.stage);
      if (!this.deck.length) this.deck = shuffle(this.kinds());
      const kind = this.only || this.deck.pop();
      if (kind) this.begin(kind, env);
    }
  }

  /** `far`: what's behind the far ridges, or else what stands between them and the mesas. */
  draw(ctx, scroll, far) {
    const k = ctx.globalAlpha;
    for (const e of this.list) {
      if (!!e.far !== far) continue;
      ctx.save();
      e.draw(ctx, e.x0 - scroll * e.factor, k, scroll);
      ctx.restore();
    }
  }
}
