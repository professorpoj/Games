// After a NUKE: the mushroom cloud stays behind while your ship strafes away from it.
//
// The cloud is a scene in depth, seen from a ship whose course bends away from ground zero. Its
// distance Z grows steadily and everything about it is divided by Z: it shrinks, its foot climbs
// to the horizon, and it slides toward the vanishing point off to the left, all together.
//
// The cloud itself is a rolling ring of hot gas: up through the middle, out over the top, down
// the outside and back in, on a stem of dust drawn up from the ground. It cools from white
// through orange to a dull red, until only the sickly glow of what it leaves behind is showing.
import { NUKE } from './config.js';
import { TAU, rand, clamp } from './utils.js';
import { soft, billow, stamp } from './weather.js';

const C = NUKE.after;
const ease = (u) => u * u * (3 - 2 * u);
const grow = (t, tau) => 1 - Math.exp(-t / tau);
const SMOKE = [['#d8b08c', '#4a3436'], ['#a98a86', '#33272f']];
const GLOW = '#b4ff3a';

export class Fallout {
  constructor(game) {
    this.game = game;
    this.flakes = [];
    this.reset();
  }

  reset() {
    this.t = -1; // seconds since it went off, or -1
    this.flakes.length = 0;
  }

  start(x) {
    this.reset();
    this.t = 0;
    this.x = x;
    this.cap = Array.from({ length: 38 }, (_, i) => ({ a: (i * 2.399) % TAU, q: rand(TAU), k: rand(0.8, 1.25), i: i % 4, s: i % 3 ? 0 : 1 }));
    this.stem = Array.from({ length: 18 }, (_, i) => ({ u: i / 18, k: rand(0.8, 1.2), i: i % 4, side: rand(-1, 1) }));
    this.surge = Array.from({ length: 18 }, (_, i) => ({ a: (i / 18) * TAU, k: rand(0.7, 1.3), i: i % 4 }));
    this.rain = Array.from({ length: 34 }, () => ({ x: rand(-1, 1), u: Math.random(), v: rand(0.1, 0.22), len: rand(0.08, 0.2) }));
  }

  get on() {
    return this.t >= 0;
  }

  /** How hard the ships are banking away, 0 to 1. */
  get bank() {
    if (!this.on) return 0;
    return ease(clamp((this.t - 0.25) / 0.7, 0, 1)) * (1 - ease(clamp((this.t - C.strafe) / 2.2, 0, 1)));
  }

  update(dt) {
    if (!this.on) return;
    const g = this.game, t = (this.t += dt);
    if (t > C.time) return this.reset();
    // Ash and hot dust come down over everything.
    const heavy = grow(t - 1, 2) * (1 - ease(clamp((t - C.time * 0.45) / (C.time * 0.35), 0, 1)));
    if (t > 1 && this.flakes.length < C.flakes && Math.random() < 55 * heavy * dt) {
      this.flakes.push({ x: rand(0, g.W * 1.25), y: -8, vx: -rand(50, 150), vy: rand(38, 95), r: rand(0.8, 2.1), hot: Math.random() < 0.42, seed: rand(TAU) });
    }
    if (t > 2 && Math.random() < 7 * heavy * dt) g.sfx.play('geiger');
    for (const f of this.flakes) {
      f.x += (f.vx - g.throttle.v * 0.6 + Math.sin(t * 2 + f.seed) * 26) * dt;
      f.y += f.vy * dt;
    }
    this.flakes = this.flakes.filter((f) => f.y < g.H && f.x > -10);
  }

  /** Drawn by the background, between its layers. In front of the mesas at first, then behind them. */
  draw(ctx, W, H, front) {
    if (!this.on) return;
    const t = this.t, Z = 1 + C.drift * t + 0.004 * t * t;
    const near = 1 - ease(clamp((Z - 1.25) / 0.9, 0, 1));
    if (front ? near <= 0 : near >= 1) return;
    const show = ease(clamp((t - 0.3) / 1.3, 0, 1)) * (1 - ease(clamp((t - C.time * 0.62) / (C.time * 0.38), 0, 1))) * (front ? near : 1);
    const hx = W * 0.02, hy = H * 0.69; // the vanishing point
    const X = (x) => hx + (this.x + x - hx) / Z, Y = (y) => hy + (H * 0.9 - y - hy) / Z, k = 1 / Z;
    const h = 135 + 185 * grow(t, 3), R = 48 + 62 * grow(t, 5), r = 32 + 30 * grow(t, 5), roll = 8 * grow(t, 5);
    const white = Math.exp(-t / 1.4), orange = Math.exp(-t / 3.2), red = Math.exp(-t / 7), rad = grow(t, 3) * Math.exp(-t / 24), pulse = 0.9 + 0.1 * Math.sin(t * 2.3);
    ctx.save();
    // Light on the sky around it.
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = show * 0.42 * orange;
    stamp(ctx, soft('#ff8a3a'), X(0), Y(h * 0.8), 420 * k);
    ctx.globalAlpha = show * 0.62 * rad * pulse;
    stamp(ctx, soft(GLOW), X(0), Y(h * 0.75), 500 * k ** 0.7);
    ctx.globalCompositeOperation = 'source-over';

    const puff = (x, y, rr, q, light) => {
      ctx.globalAlpha = show * light;
      stamp(ctx, billow(...SMOKE[q.s || 0], q.i), X(x), Y(y), rr * k);
    };
    // Dust rolling out along the ground from the foot of it.
    const out = 40 + 190 * grow(t, 3.4);
    for (const q of this.surge) puff(Math.cos(q.a) * out, 8 + Math.sin(q.a) * 9 + 10 * q.k, (26 + 30 * grow(t, 3)) * q.k, q, 0.75 * Math.exp(-t / 16));
    // The stem: dust streaming up into the cap.
    for (const q of this.stem) {
      const u = (q.u + t * 0.11) % 1, wide = 19 + 30 * (1 - u) ** 3 + 13 * u ** 4;
      puff(Math.sin(u * 5 + t * 0.7) * 5 + q.side * wide * 0.35, u * h * 0.94, wide * 1.5 * q.k, { i: q.i, s: u < 0.4 ? 1 : 0 }, 0.95 * Math.sin(Math.PI * clamp(u * 0.97 + 0.03, 0, 1)) ** 0.4);
    }
    // The cap, farthest puffs first, each carried round the ring as it rolls.
    const cap = this.cap.map((q) => {
      const th = q.q - roll, d = R + r * Math.cos(th);
      return { q, x: Math.cos(q.a) * d, z: Math.sin(q.a) * d, y: h + r * 0.75 * Math.sin(th), th };
    }).sort((a, b) => b.z - a.z);
    for (const c of cap) puff(c.x, c.y + c.z * 0.16, r * 1.5 * c.q.k, c.q, 0.95);
    for (const [x, y, s] of [[0, r * 0.7, 1.75], [-R * 0.45, r * 0.45, 1.4], [R * 0.45, r * 0.4, 1.4]]) puff(x, h + y, r * s, { i: 1, s: 0 }, 0.9);

    // What's still burning inside it shows through, underneath most of all.
    ctx.globalCompositeOperation = 'lighter';
    for (const [i, c] of cap.entries()) {
      if (i % 2) continue;
      const low = clamp(0.55 - Math.sin(c.th) * 0.6, 0.1, 1);
      for (const [color, a, s] of [['#fff3d0', white, 1.1], ['#ff9a3a', orange * 0.75, 1.15], ['#ff4a2a', red * 0.4, 1.2], [GLOW, rad * 0.5 * pulse, 1.25]]) {
        if (a < 0.02) continue;
        ctx.globalAlpha = show * a * low * 0.68;
        stamp(ctx, soft(color), X(c.x * 0.86), Y(c.y - r * 0.3), r * s * 1.25 * k);
      }
    }
    ctx.globalAlpha = show * (0.5 * orange + 0.5 * rad * pulse);
    stamp(ctx, soft(orange > 0.4 ? '#ffb04a' : GLOW), X(0), Y(h * 0.45), h * 0.42 * k);
    // The ring of cloud the shock leaves round the stem.
    const ringA = clamp(t / 1.5, 0, 1) * Math.exp(-t / 4.5);
    if (ringA > 0.03) {
      ctx.strokeStyle = '#ffe9d2';
      for (const [w, a] of [[16, 0.12], [7, 0.2]]) {
        ctx.globalAlpha = show * ringA * a;
        ctx.lineWidth = w * k;
        ctx.beginPath();
        ctx.ellipse(X(0), Y(h * 0.62), (70 + 90 * grow(t, 4)) * k, (13 + 12 * grow(t, 4)) * k, 0, 0, TAU);
        ctx.stroke();
      }
    }
    // Curtains of fallout trailing from the cap.
    ctx.lineCap = 'round';
    ctx.strokeStyle = GLOW;
    for (const q of this.rain) {
      const u = (q.u + t * q.v) % 1, x = q.x * (R + r) * 1.1 - u * 46, y0 = (h - r * 0.4) * (1 - u), y1 = Math.max(0, y0 - q.len * h);
      ctx.globalAlpha = show * grow(t, 4) * Math.exp(-t / 18) * 0.5 * Math.sin(Math.PI * u);
      ctx.lineWidth = Math.max(0.6, 1.7 * k);
      ctx.beginPath();
      ctx.moveTo(X(x), Y(y0));
      ctx.lineTo(X(x - 9), Y(y1));
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Flakes of ash and glowing dust in the air around the ship. */
  drawFlakes(ctx) {
    if (!this.flakes.length) return;
    ctx.save();
    ctx.fillStyle = '#b9a79c';
    ctx.globalAlpha = 0.5;
    for (const f of this.flakes) if (!f.hot) ctx.fillRect(f.x, f.y, f.r * 1.6, f.r);
    ctx.globalCompositeOperation = 'lighter';
    const img = soft(GLOW);
    for (const f of this.flakes) {
      if (!f.hot) continue;
      ctx.globalAlpha = 0.3 + 0.25 * Math.sin(this.t * 5 + f.seed);
      stamp(ctx, img, f.x, f.y, f.r * 3.4);
    }
    ctx.restore();
  }
}
