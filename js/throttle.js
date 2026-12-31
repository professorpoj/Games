// THROTTLE: full afterburner, to run past a swarm you can't beat.
//
// Everything in the game is seen from the ship, so flying faster means the rest of the world
// slides back past you: ships, rounds, pickups, rocks, wreckage, smoke and the ground alike.
// Whatever drops off the left edge has been outrun. It's gone for good, with no points and no
// drops. Nothing protects you on the way through. Bosses are fast enough to keep up.
//
// It's what the escape in waves 61 to 65 is flown on. There, everyone has one (see run.js).
import { THROTTLE as C, RUN, SCROLL_SPEED, HOMING } from './config.js';
import { TAU, rand, clamp, damp } from './utils.js';

export class Throttle {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.level = 0;   // from T pickups: how long a full burn lasts (0: no throttle yet)
    this.fuel = 1;    // 0..1, like the shield's meter
    this.lit = false;
    this.v = 0;       // speed on top of the usual cruise
    this.outrun = 0;  // ships left behind on this burn
    this.boomed = false;
  }

  /** Outrunning the implosion: it's wide open, and refuels in seconds. */
  get open() {
    return this.game.finale.escaping;
  }
  /** You have one to use. */
  get fitted() {
    return this.level > 0 || this.open;
  }

  get time() {
    return C.times[this.open ? C.times.length - 1 : Math.max(0, this.level - 1)];
  }

  get mach() {
    return (SCROLL_SPEED + this.v) / HOMING.sound;
  }

  /** Tap to light it, tap again to cut it early. */
  toggle() {
    const g = this.game, p = g.player;
    if (this.lit) return this.cut();
    if (!this.fitted || !p.alive || p.entry > 0 || this.fuel < C.least) return;
    this.lit = true;
    this.outrun = 0;
    this.boomed = false;
    g.sfx.play('burner');
    g.shake = Math.max(g.shake, 6);
    for (let i = 0; i < 16; i++) g.particles.add('spark', p.x - 14, p.y, -rand(200, 700), rand(-90, 90), rand(0.2, 0.4), 2.2, i % 2 ? C.color : '#ffffff');
  }

  cut() {
    if (!this.lit) return;
    this.lit = false;
    this.game.sfx.play('burnerOff');
  }

  update(dt) {
    const g = this.game, p = g.player, idle = this.open ? RUN.cruise : 0;
    if (!p.alive) this.lit = false;
    if (this.lit) {
      this.fuel -= dt / this.time;
      if (this.fuel <= 0) {
        this.fuel = 0;
        this.cut();
      }
    } else this.fuel = Math.min(1, this.fuel + dt / (this.open ? RUN.refuel : this.time * C.recharge));
    // Thrust against drag: it piles on speed at first, and coasts down when the burn stops.
    this.v += this.lit ? (C.speed - this.v) * damp(C.spool, dt) : (idle - this.v) * damp(C.coast, dt);
    if (!this.lit && !idle && this.v < 12) {
      if (this.v && this.outrun && p.alive) g.particles.text(p.x + 10, p.y - 34, `OUTRAN ${this.outrun}`, C.color, 16);
      this.v = this.outrun = 0;
      return;
    }
    if (!this.boomed && this.mach > 1) {
      // Through the sound barrier.
      this.boomed = true;
      g.air.burst(p.x, p.y, 60);
      for (const [d, r, w] of [[0, 90, 4], [-14, 62, 3], [14, 40, 2]]) g.particles.shock(p.x + d, p.y, d ? C.color : '#ffffff', 6, r, 0.35, w, 0);
      g.shake = Math.max(g.shake, 9);
      g.sfx.play('sonicBoom');
    }
    if (this.lit) p.pullX += C.surge * (this.v / C.speed);
    this.slide(this.v * dt);
    if (Math.random() < 60 * dt * (this.v / C.speed)) {
      // Air streaking past.
      g.particles.add('spark', g.W + 20, rand(10, g.H - 60), -rand(1100, 1700), 0, rand(0.5, 0.9), rand(0.7, 1.6), '#cfe0ff');
    }
  }

  /** Move the whole world back past the ship. */
  slide(d) {
    const g = this.game;
    g.scroll += d;
    for (const e of g.enemies) {
      if (e.dead || e.swarm.boss) continue;
      e.x -= d;
      if (e.waves) for (const w of e.waves) w.x -= d;
      if (e.x > -60) continue;
      this.outrun++;
      e.dead = true;
      e.swarm.remove(e, false);
    }
    for (const v of g.vehicles) {
      if (v.dead || v.kind === 'robot') continue;
      v.x -= d;
      for (const q of v.parts) if (q.ch !== v.parts[0].ch) q.ch.x -= d; // a train's cars
      if (v.x > -260) continue;
      if (!v.dying) this.outrun++;
      v.dead = true;
    }
    for (const b of g.eBullets.list) {
      b.x -= d;
      if (b.tx !== undefined) b.tx -= d;
      if (b.kind === 'chrono') b.ox -= d;
    }
    for (const u of g.powerups.list) u.x -= d;
    for (const k of g.rocks.list) if (!(k.wait > 0)) k.x -= d;
    for (const c of g.wreckage) c.x -= d;
    for (const w of g.air.list) w.x -= d;
    g.mothership?.slide?.(d); // the eel's singularity stays where it is in space
    for (const q of g.particles.pool.list) if (q.type !== 'text') q.x -= d * (q.type === 'ring' ? 0.6 : 1);
  }

  /** A long flame with shock diamonds behind the ship, and a cone of fog round it past Mach 1. */
  draw(ctx, x, y, t) {
    const k = clamp(this.v / C.speed, 0, 1), hot = this.lit ? 1 : k * 0.4;
    if (k < 0.03) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = 'lighter';
    const len = (60 + 70 * k) * hot * rand(0.92, 1.08);
    for (const [w, l, c0, c1] of [[9, 1, C.color, 'rgba(90,140,255,0)'], [5, 0.72, '#bcd4ff', 'rgba(140,180,255,0)'], [2.4, 0.5, '#ffffff', 'rgba(255,255,255,0)']]) {
      const q = ctx.createLinearGradient(-12, 0, -12 - len * l, 0);
      q.addColorStop(0, c0);
      q.addColorStop(1, c1);
      ctx.fillStyle = q;
      ctx.beginPath();
      ctx.moveTo(-12, -w * 0.7);
      ctx.quadraticCurveTo(-12 - len * l * 0.35, -w * 1.15, -12 - len * l, 0);
      ctx.quadraticCurveTo(-12 - len * l * 0.35, w * 1.15, -12, w * 0.7);
      ctx.fill();
    }
    if (this.lit) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 5; i++) {
        const cx = -25 - i * 15 * (0.6 + 0.4 * k) + Math.sin(t * 90) * 0.7, r = (4.4 - i * 0.7) * k;
        ctx.globalAlpha = 0.85 - i * 0.15;
        ctx.beginPath();
        ctx.moveTo(cx + r * 1.7, 0);
        ctx.lineTo(cx, -r);
        ctx.lineTo(cx - r * 1.7, 0);
        ctx.lineTo(cx, r);
        ctx.fill();
      }
    }
    const M = this.mach;
    if (M > 1) {
      // The bow shock lies along the Mach cone; the fog sits where the air has just thinned out.
      const mu = Math.asin(1 / M), L = 120, f = clamp((M - 1) * 12, 0, 1);
      ctx.globalAlpha = 0.8 * f;
      const q = ctx.createLinearGradient(20, 0, 20 - L * Math.cos(mu), 0);
      q.addColorStop(0, 'rgba(255,255,255,0.95)');
      q.addColorStop(1, 'rgba(150,180,255,0)');
      ctx.strokeStyle = q;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(22 - Math.cos(mu) * L, -Math.sin(mu) * L);
      ctx.quadraticCurveTo(20, -14, 22, 0);
      ctx.quadraticCurveTo(20, 14, 22 - Math.cos(mu) * L, Math.sin(mu) * L);
      ctx.stroke();
      ctx.globalAlpha = (0.16 + 0.05 * Math.sin(t * 40)) * f;
      ctx.fillStyle = '#e4edff';
      for (const s of [1, 0.7]) {
        ctx.beginPath();
        ctx.ellipse(-6, 0, 9 * s, 34 * s, 0, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
