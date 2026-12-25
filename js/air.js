// The air itself: shock waves, the suction behind them, and implosions.
//
// Every explosion of any size drives a shock front out through the atmosphere. The front runs
// at its Mach number M and slows as it spreads. Across it the pressure jumps (the
// Rankine-Hugoniot relation), and the air behind it is thrown outward as a wind. Then comes the
// part most games leave out: behind the blast the pressure falls below normal, so the wind turns
// round and everything is drawn back in (the Friedlander curve). Fronts bounce off the ground,
// where the two merge into a Mach stem.
//
// An implosion is the same thing inside out: a front running inward, stronger as it closes, that
// collapses to a point and rebounds.
//
// Light things are thrown about more than heavy ones. Enemy rounds are left alone on purpose, so
// a shot you're dodging never changes course.
import { AIR_SHOCK as C, HOMING } from './config.js';
import { TAU, rand, clamp } from './utils.js';

const G = 1.3;            // heat capacity ratio of this planet's heavy air
const B = 1.2;            // how sharply the pressure falls away behind a front
const TAIL = 6;           // pulse lengths behind the front until it's over
const SOUND = HOMING.sound;

/** Pressure jump across a shock of Mach number M, in atmospheres. */
export const jump = (M) => ((2 * G) / (G + 1)) * (M * M - 1);
/** Speed of the wind right behind it. */
export const wind = (M) => ((2 * SOUND) / (G + 1)) * (M - 1 / M);
/** Overpressure `s` pulse lengths behind the front, as a share of the jump: below zero past 1. */
const shape = (s) => (1 - s) * Math.exp(-B * s);
/** Its running total from the front to `s`, so a fast front never skips past anything. */
const total = (s) => Math.exp(-B * s) * (s / B + (1 - B) / (B * B));

export class Air {
  constructor(game) {
    this.game = game;
    this.list = [];
  }

  reset() {
    this.list.length = 0;
  }

  /** An explosion. `size`: the distance at which its front is down to about Mach 1.4. */
  burst(x, y, size) {
    if (size < C.least) return;
    if (this.list.length >= C.most) {
      // Full: a big one takes the place of the weakest.
      const i = this.list.reduce((m, w, j, l) => (w.size < l[m].size ? j : m), 0);
      if (this.list[i].size >= size) return;
      this.list.splice(i, 1);
    }
    this.list.push({ x, y, size, r: size * 0.18, was: 0, in: false, M: 1, p: 0, thump: false });
  }

  /** The air rushes in to fill a hole of this size, meets in the middle and bursts back out. */
  implode(x, y, size) {
    this.list.push({ x, y, size, r: size, was: size, in: true, M: 1, p: 0, thump: false });
    this.game.sfx.play('implode', clamp(size / 260, 0.3, 1));
    for (let i = 0; i < Math.min(46, size / 5); i++) {
      const a = rand(TAU), d = size * rand(0.6, 1.1), v = d * rand(2.2, 3.4);
      this.game.particles.add('spark', x + Math.cos(a) * d, y + Math.sin(a) * d, -Math.cos(a) * v, -Math.sin(a) * v, rand(0.25, 0.42), rand(1, 2.4), i % 3 ? '#d9e6ff' : '#ffffff');
    }
  }

  /** Length of the pressure pulse: it stretches as the front travels. */
  len(w) {
    return w.in ? w.size * 0.4 : w.size * 0.22 + w.r * 0.09;
  }

  update(dt) {
    if (!this.list.length) return;
    const g = this.game, born = [];
    for (const w of this.list) {
      w.was = w.r;
      if (w.in) {
        // Converging: the same energy squeezed into less and less room.
        w.M = Math.min(3, 1.05 * Math.pow(w.size / Math.max(w.r, 1), 0.35));
        w.r -= w.M * SOUND * C.inward * dt;
        if (w.r <= 6) {
          w.dead = true;
          born.push([w.x, w.y, w.size * 0.55]);
        }
      } else {
        w.M = Math.sqrt(1 + (w.size / w.r) ** 2);
        w.r += w.M * SOUND * dt;
        if (w.r > w.size * C.range) w.dead = true;
      }
      w.p = jump(w.M);
      this.push(w, dt);
    }
    this.list = this.list.filter((w) => !w.dead);
    for (const [x, y, size] of born) {
      this.burst(x, y, size);
      g.particles.add('glow', x, y, 0, 0, 0.2, size * 0.7, '#ffffff');
      g.shake = Math.max(g.shake, size * 0.05);
    }
  }

  /**
   * Velocity (outward) the air gives something at distance d in this step, for a thing that
   * takes `heavy` seconds to be carried along by the wind.
   */
  kick(w, d, heavy, dt) {
    const L = this.len(w);
    let a, b;
    if (w.in) {
      a = (d - w.was) / L;
      b = (d - w.r) / L;
    } else {
      a = (w.was - d) / L;
      b = (w.r - d) / L;
    }
    a = clamp(a, 0, TAIL);
    b = clamp(b, 0, TAIL);
    if (b <= a) return 0;
    const took = ((b - a) * L) / Math.abs(w.r - w.was || 1) * dt; // time those pulse lengths took to go by
    return ((w.in ? -1 : 1) * wind(w.M) * ((total(b) - total(a)) / (b - a)) * took) / heavy;
  }

  push(w, dt) {
    const g = this.game, reach = w.in ? w.size * 1.4 : w.r + 2, ground = 2 * (g.H - 46) - w.y;
    const shove = (o, heavy, cap = 900) => {
      const dx = o.x - w.x, dy = o.y - w.y, d = Math.hypot(dx, dy) || 1;
      let ax = 0, ay = 0;
      if (d < reach) {
        const k = clamp(this.kick(w, d, heavy, dt), -cap, cap);
        ax = (dx / d) * k;
        ay = (dy / d) * k;
      }
      // The echo off the ground: as if from a burst just as far below it.
      const ey = o.y - ground, e = Math.hypot(dx, ey) || 1;
      if (!w.in && e < reach) {
        const k = clamp(this.kick(w, e, heavy, dt), -cap, cap) * C.echo;
        ax += (dx / e) * k;
        ay += (ey / e) * k;
      }
      return [ax, ay];
    };
    for (const e of g.enemies) {
      if (e.dead) continue;
      const [x, y] = shove(e, C.heavy * (e.r / 12) ** 1.4);
      e.vx += x;
      e.vy += y;
    }
    for (const d of g.wreckage) {
      const [x, y] = shove(d, C.heavy * (d.mass ? 4 : 2.2));
      if (d.rest && Math.abs(x) + Math.abs(y) < 14) continue;
      if (x || y) d.rest = false;
      d.vx += x;
      d.vy += y;
      if (d.av !== undefined) d.av += x * 0.02;
    }
    for (const k of g.rocks.list) {
      if (k.dead || k.wait > 0) continue;
      const [x, y] = shove(k, C.heavy * (k.r / 10) ** 2);
      k.vx += x;
      k.vy += y;
    }
    for (const v of g.vehicles) {
      // Vehicles rock on their springs as it goes by.
      if (v.dead) continue;
      for (const ch of new Set(v.parts.map((q) => q.ch))) {
        const [x, y] = shove(ch, C.heavy * 6);
        ch.vy += Math.min(0, y) - Math.abs(x) * 0.3;
        ch.pv += clamp(x * 0.012, -1, 1);
      }
    }
    // Smoke and sparks, for the bigger waves. There can be a lot of them, so most are ruled out
    // with one comparison: only a thin shell behind the front is moving at all.
    const L = this.len(w), near = Math.max(0, w.in ? w.r : w.was - TAIL * 0.5 * L), far = w.in ? w.size * 1.3 : w.r;
    if (w.size >= C.dusty) for (const q of g.particles.pool.list) {
      const dx = q.x - w.x, dy = q.y - w.y, d2 = dx * dx + dy * dy;
      if (d2 > far * far || d2 < near * near || q.type === 'text' || q.type === 'ring' || q.type === 'glow') continue;
      const d = Math.sqrt(d2) || 1, k = clamp(this.kick(w, d, q.type === 'smoke' ? C.heavy * 0.7 : C.heavy * 2, dt), -420, 420) / d;
      q.vx += dx * k;
      q.vy += dy * k;
    }
    const p = g.player;
    if (!p.alive) return;
    const [x, y] = shove(p, C.heavy * 1.5), much = C.player * (p.shieldOn ? 0.5 : 1);
    p.knockX = clamp(p.knockX + x * much, -Math.max(C.playerMost, Math.abs(p.knockX)), Math.max(C.playerMost, Math.abs(p.knockX)));
    p.knockY = clamp(p.knockY + y * much, -Math.max(C.playerMost, Math.abs(p.knockY)), Math.max(C.playerMost, Math.abs(p.knockY)));
    // The front going over you: a thump, louder the bigger the jump in pressure.
    if (!w.thump && !w.in && w.r > Math.hypot(p.x - w.x, p.y - w.y)) {
      w.thump = true;
      if (w.p > 0.12 && w.size > 60) g.sfx.play('airThump', clamp(w.p, 0.2, 1));
    }
  }

  /** The faint skin of squeezed air, the thin air behind it, and the fog that the cold there makes. */
  draw(ctx, alpha) {
    if (!this.list.length) return;
    const g = this.game, floor = g.H - 46;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-40, -60, g.W + 80, floor + 66);
    ctx.clip();
    for (const w of this.list) {
      const r = Math.max(1, w.was + (w.r - w.was) * alpha), L = this.len(w), k = clamp(Math.sqrt(w.p) * 0.62, 0, 0.85) * clamp(w.size / 90, 0.45, 1);
      const fade = w.in ? 1 : clamp((w.size * C.range - r) / (w.size * 1.5), 0, 1);
      this.front(ctx, w.x, w.y, r, L, k * fade, w.in, w.size > 105, w.size < 70);
      const down = floor - w.y;
      if (w.in || r < down) continue;
      // Its echo off the ground, and the Mach stem standing where the two run together.
      this.front(ctx, w.x, w.y + 2 * down, r, L, k * fade * C.echo * 0.8, false, false, w.size < 120);
      const foot = Math.sqrt(r * r - down * down), tall = clamp((foot - down) * 0.3, 0, 90);
      if (tall < 4) continue;
      ctx.globalAlpha = k * fade;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(w.x + side * foot, floor + 6);
        ctx.lineTo(w.x + side * (foot + 3), floor - tall);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  front(ctx, x, y, r, L, k, inward, fog, plain) {
    if (k < 0.015) return;
    const dir = inward ? 1 : -1, wide = L * (fog ? 4 : 1.8), r0 = Math.max(0, inward ? r : r - wide), r1 = inward ? r + wide : r;
    if (r1 - r0 > 1 && !plain) {
      const q = ctx.createRadialGradient(x, y, r0, x, y, r1), at = (s) => clamp(((r + dir * s * L - r0) / (r1 - r0)), 0, 1);
      const stops = [[0, `rgba(235,244,255,${0.42 * k})`], [0.35, `rgba(190,215,255,${0.14 * k})`], [1, `rgba(20,10,45,${0.3 * k})`], [1.8, fog ? `rgba(225,235,250,${0.26 * k})` : 'rgba(20,10,45,0)']];
      if (fog) stops.push([2.8, `rgba(225,235,250,${0.12 * k})`], [4, 'rgba(225,235,250,0)']);
      for (const [s, c] of stops) q.addColorStop(at(s), c);
      ctx.globalAlpha = 1;
      ctx.fillStyle = q;
      ctx.beginPath();
      ctx.arc(x, y, r1, 0, TAU);
      ctx.arc(x, y, r0, 0, TAU, true);
      ctx.fill();
    }
    ctx.globalAlpha = k;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1 + 1.6 * k;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
  }
}
