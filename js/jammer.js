// Air support tier III: a supersonic jammer in the shape of the old Blackbird. It never slows
// down to fight. It crosses the screen faster than sound, turns round out of sight and comes
// back, and on each pass its beam ticks through a swarm one ship at a time, as fast as a
// machine pistol: zap, zap, zap, zap.
//
// A pulse doesn't blow anything up. It jams the engine. The ship coughs, stalls, loses its lift
// and falls, and it's the ground that destroys it (Stalls, below).
import { AIR, GROUND_H, SCROLL_SPEED, HOMING } from './config.js';
import { AirSupport } from './airsupport.js';
import { shockCone } from './missiles.js';
import { disarm, drawEnemy } from './enemies.js';
import { trace } from './neon.js';
import { TAU, rand, clamp, damp } from './utils.js';

const C = AIR.jammer, BEAM = '#b9a2ff';

export class Jammer extends AirSupport {
  constructor(game) {
    super(game);
    this.left = C.time;
    this.dir = 1;
    this.x = this.px = -170;
    this.nose = 0;
    this.wait = 0;
    this.lane = 0;
    this.shotCd = 0;
    this.n = 0;          // pulses fired, for the rhythm
    this.beams = [];
    this.last = null;    // the last ship it hit, so it works its way through the swarm
    this.boomed = false;
    this.pickLane();
    this.y = this.py = this.lane;
  }

  get mach() {
    return C.speed / HOMING.sound;
  }

  /** Fly over (or under) the crowd, not through it. */
  pickLane() {
    const g = this.game, low = g.H - GROUND_H - 90, live = g.enemies.filter((e) => !e.dead && e.x < g.W);
    const y = live.length ? live.reduce((s, e) => s + e.y, 0) / live.length : g.H * 0.4;
    this.lane = clamp(y > g.H * 0.42 ? y - rand(130, 190) : y + rand(130, 190), 66, low);
  }

  update(dt) {
    const g = this.game;
    this.px = this.x;
    this.py = this.y;
    this.left -= dt;
    this.beams = this.beams.filter((b) => (b.t += dt) < 0.07);
    if (this.wait > 0) {
      // Turning round, out of sight.
      if ((this.wait -= dt) > 0) return;
      this.dir = -this.dir;
      this.nose = this.dir > 0 ? 0 : Math.PI;
      this.x = this.px = this.dir > 0 ? -170 : g.W + 170;
      this.boomed = false;
      this.pickLane();
      this.y = this.py = this.lane;
    }
    this.x += this.dir * C.speed * dt;
    this.y += (this.lane - this.y) * damp(1.6, dt);
    this.vx = this.dir * C.speed;
    const seen = this.x > 0 && this.x < g.W;
    if (seen && !this.boomed) {
      this.boomed = true;
      g.sfx.play('sonicBoom');
      g.air.burst(this.x, this.y, 80);
    }
    if (seen && !this.leaving) this.jam(dt);
    if (this.dir > 0 ? this.x > g.W + 170 : this.x < -170) {
      if (this.leaving || this.left <= 0) this.done = true;
      else this.wait = C.turn;
    }
  }

  /** One pulse at a time, on a strict beat. */
  jam(dt) {
    const g = this.game;
    this.shotCd -= dt;
    while (this.shotCd <= 0) {
      this.shotCd += C.every;
      const at = this.next();
      if (!at) return;
      const [x, y] = at.pos, beat = this.n++ % 4 === 0;
      this.beams.push({ x, y, t: 0, beat });
      g.particles.ring(x, y, BEAM, 4, beat ? 34 : 24, 0.16, 2);
      for (let i = 0; i < 3; i++) g.particles.add('spark', x, y, rand(-190, 190), rand(-190, 190), rand(0.1, 0.25), 1.5, i ? BEAM : '#ffffff');
      g.sfx.play('jamPulse', beat ? 1 : 0);
      at.hit();
    }
  }

  /** The next ship to jam: the nearest one to the last, in the same swarm while it lasts. */
  next() {
    const g = this.game, from = this.last || this;
    let best = null, low = Infinity;
    for (const e of g.enemies) {
      if (e.dead || e.x < -10 || e.x > g.W + 10) continue;
      const d = Math.hypot(e.x - from.x, e.y - from.y) + (this.last && e.swarm !== this.last.swarm ? 700 : 0);
      if (d < low) {
        low = d;
        best = e;
      }
    }
    if (best) {
      this.last = best;
      return { pos: [best.x, best.y], hit: () => g.stalls.jam(best) };
    }
    this.last = null;
    // Ground vehicles: the engine cuts out for a while.
    const v = g.vehicles.find((v) => !v.dead && !v.dying && !v.wild && !(v.jam > C.vehicle * 0.6) && v.right > 0 && v.left < g.W);
    if (v) {
      const part = v.parts.find((q) => q.alive);
      if (part) return { pos: [part.ch.x, part.ch.y - 14], hit: () => g.stalls.jamVehicle(v, part) };
    }
    const ms = g.mothership, spot = ms?.state === 'fight' && ms.target;
    if (spot) return { pos: [spot.x, spot.y], hit: () => ms.damage(C.damage, spot.x, spot.y, true) };
    return null;
  }

  takeHits() {}

  hit() {}

  leave(why) {
    if (this.leaving) return;
    this.leaving = true;
    this.game.particles.text(clamp(this.x, 120, this.game.W - 120), this.y - 40, why, AIR.tiers[2].color, 13);
  }

  // ------------------------------------------------------------- drawing

  draw(ctx, x, y, t) {
    const color = AIR.tiers[2].color;
    ctx.save();
    // The beams, from the emitter under its nose.
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const ex = x + this.dir * 34;
    for (const b of this.beams) {
      const k = 1 - b.t / 0.07;
      for (const [w, c, a] of [[b.beat ? 11 : 8, BEAM, 0.3], [3.4, '#d9ccff', 0.75], [1.3, '#ffffff', 1]]) {
        ctx.globalAlpha = a * k;
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(ex, y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.translate(x, y);
    ctx.scale(this.dir, 1);
    ctx.save();
    ctx.translate(34, 0);
    shockCone(ctx, this.mach, 2.5);
    ctx.restore();
    // Two long afterburner plumes, with shock diamonds standing in them.
    for (const oy of [-16.5, 16.5]) {
      const len = 74 + Math.random() * 12, q = ctx.createLinearGradient(-40, 0, -40 - len, 0);
      q.addColorStop(0, 'rgba(255,214,150,0.85)');
      q.addColorStop(0.35, 'rgba(255,140,70,0.45)');
      q.addColorStop(1, 'rgba(160,90,255,0)');
      ctx.fillStyle = q;
      trace(ctx, [[-40, oy - 3.6], [-40 - len, oy], [-40, oy + 3.6]]);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,250,230,0.85)';
      for (let i = 0; i < 4; i++) {
        const dx = -48 - i * 12, r = 3 - i * 0.55;
        trace(ctx, [[dx - r * 1.7, oy], [dx, oy - r], [dx + r * 1.7, oy], [dx, oy + r]]);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineJoin = 'round';
    const both = (pts) => [...pts, ...pts.slice().reverse().map(([px, py]) => [px, -py])];
    const ghost = (pts, fill, w = 1.3, a = 0.95) => {
      trace(ctx, pts);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.globalAlpha = a;
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.stroke();
      ctx.globalAlpha = 1;
    };
    // You can see straight through it: only its outline gives it away.
    const glass = 'rgba(16,14,34,0.4)';
    ghost(both([[4, 5], [-9, 12], [-30, 31], [-37, 29], [-41, 9], [-44, 4]]), glass);           // delta wing
    ghost(both([[62, 0], [46, 2.4], [26, 5.6], [2, 6.8], [-34, 5], [-52, 1.2]]), glass, 1.6);     // chined body
    for (const s of [-1, 1]) {
      const n = 16.5 * s;
      ghost([[13, n], [5, n - 1.4], [4, n - 4.2], [-30, n - 4.4], [-40, n - 3], [-40, n + 3], [-30, n + 4.4], [4, n + 4.2], [5, n + 1.4]], 'rgba(30,24,60,0.5)', 1.2); // engine, with its spike
      ghost([[-20, n - 1 * s], [-37, n - 7 * s], [-41, n - 7 * s], [-38, n - 1 * s]], 'rgba(60,46,110,0.6)', 1.1);  // canted fin
    }
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (const s of [-1, 1]) {
      ctx.moveTo(46, 0.8 * s);
      ctx.lineTo(-30, 2.6 * s);
      ctx.moveTo(-6, 11 * s);
      ctx.lineTo(-38, 11 * s);
    }
    ctx.stroke();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = 'rgba(150,220,255,0.55)';
    trace(ctx, [[47, 0], [42, -1.8], [34, -1.8], [32, 0], [34, 1.8], [42, 1.8]]);
    ctx.fill();
    // A glint running along it now and then, as if its cloak was slipping.
    const p = (t * 0.9) % 1.4;
    if (p < 1) {
      ctx.globalAlpha = 0.5 * Math.sin(Math.PI * p);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(60 - p * 108, -3);
      ctx.lineTo(50 - p * 108, 3);
      ctx.stroke();
    }
    // The emitter.
    ctx.globalCompositeOperation = 'lighter';
    const hot = this.beams.length ? 1 : 0.4;
    ctx.globalAlpha = hot;
    ctx.fillStyle = BEAM;
    ctx.beginPath();
    ctx.arc(34, 0, 3 + 4 * hot, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

// ------------------------------------------------------------------ ships with no engine

/** Everything that's falling out of the sky with its engine jammed, and burning where it hit. */
export class Stalls {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.falling = [];
    this.fires = [];
  }

  /** One pulse into an enemy ship. Most stall at once; the big ones take a few. */
  jam(e) {
    const g = this.game, need = e.type === 'bulwark' ? 8 : e.def.species ? 4 : e.swarm?.boss ? 6 : 1;
    e.jams = (e.jams || 0) + 1;
    e.flash = 0.05;
    if (e.jams < need) return;
    // It's out of the fight: it counts as shot down (score, pickups), but it isn't gone yet.
    disarm(e, g);
    g.bounty(e);
    g.sfx.play('stall');
    this.drop(e, e.x, e.y, e.vx, e.vy * 0.4 - 24);
  }

  /** Something with no engine any more. `e` needs r and def.color; its own `paint` and `lost` (it's hit the ground) if it isn't an enemy ship. */
  drop(e, x, y, vx, vy) {
    this.falling.push({ e, x, y, px: x, py: y, vx, vy, t: 0, a: 0, pa: 0, av: rand(1.6, 4.5) * (Math.random() < 0.5 ? -1 : 1), cough: 0 });
  }

  jamVehicle(v, part) {
    const g = this.game;
    if (!(v.jam > 0)) {
      g.particles.text(v.x, part.ch.y - 46, 'ENGINE JAMMED', BEAM, 12);
      g.sfx.play('stall');
    }
    v.jam = C.vehicle;
    v.damage(part, C.damage * 4, part.ch.x, part.ch.y - 14, true);
  }

  update(dt) {
    const g = this.game, P = g.particles;
    for (const f of this.falling) {
      f.px = f.x;
      f.py = f.y;
      f.pa = f.a;
      f.t += dt;
      // No thrust: the air slows it to a standstill over the ground, and the lift bleeds away.
      const lift = Math.exp(-f.t * 3.4);
      f.vx += (-SCROLL_SPEED - f.vx) * 0.75 * dt;
      f.vy += (C.gravity * (1 - lift) - f.vy * 0.45) * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      // It wallows, then drops a wing and spins, faster as it falls.
      f.a += (f.t < 0.35 ? Math.sin(f.t * 30) * 2.2 : f.av * Math.min(1.8, f.t)) * dt;
      if ((f.cough -= dt) <= 0) {
        f.cough = f.t < 0.5 ? 0.09 : 0.075;
        if (f.t < 0.5) P.add('spark', f.x, f.y, rand(-150, 150), rand(-150, 150), 0.18, 1.6, Math.random() < 0.5 ? BEAM : '#ffffff'); // misfires
        else P.smoke(f.x, f.y, rand(-30, 30), rand(-50, -10), rand(3, 5.5) * (f.e.r / 14), rand(0.5, 0.9), '#3b3040');
        if (f.t > 0.6 && Math.random() < 0.6) P.ember(f.x, f.y, rand(-40, 40), rand(-90, -20), rand(0.25, 0.5), rand(2, 4), '#5a3020');
      }
      const gy = g.bg.groundY(f.x, g.scroll);
      let on = null;
      if (f.y > gy - 130) for (const v of g.vehicles) if (!v.dead && !v.dying && (on = v.hitTest(f.x, f.y, f.e.r * 0.7))) {
        v.damage(on, C.crash * (f.e.r / 14), f.x, f.y);
        break;
      }
      if (on || f.y > gy - f.e.r * 0.4) this.crash(f, on ? f.y : gy);
    }
    this.falling = this.falling.filter((f) => !f.done && f.x > -80);
    for (const q of this.fires) {
      q.t += dt;
      q.x -= SCROLL_SPEED * dt;
      q.y = g.bg.groundY(q.x, g.scroll);
      if (Math.random() < Math.min(16, 110 / this.fires.length) * dt * (1 - q.t / q.life)) {
        P.ember(q.x + rand(-q.r, q.r), q.y - 3, rand(-190, -140), rand(-90, -30), rand(0.3, 0.7), rand(2, 5), '#5a3020');
        if (Math.random() < 0.4) P.smoke(q.x, q.y - 8, rand(-170, -120), rand(-80, -40), rand(4, 8), rand(0.8, 1.4), '#2e2533');
      }
    }
    this.fires = this.fires.filter((q) => q.t < q.life && q.x > -60);
  }

  crash(f, y) {
    const g = this.game, r = f.e.r, big = r > 26;
    f.done = true;
    f.e.lost?.(f.x, y);
    g.particles.explosion(f.x, y - 4, '#ff9a3c', big ? 2.2 : r / 13);
    for (let i = 0; i < 4; i++) g.particles.add('debris', f.x, y - 4, f.vx * 0.4 + rand(-150, 150), rand(-280, -80), rand(0.5, 1), rand(3, 5), f.e.def.color);
    g.air.burst(f.x, y - 4, big ? 90 : r * 1.8);
    g.sfx.play(big ? 'bigExplode' : 'crashBurn');
    g.shake = Math.max(g.shake, big ? 9 : 2);
    if (this.fires.length < 40) this.fires.push({ x: f.x, y, r: r * 0.7, t: 0, life: rand(1.8, 3), seed: rand(9) });
  }

  draw(ctx, L, t) {
    for (const q of this.fires) {
      // The burnt-out hull, glowing as it cools.
      const k = 1 - q.t / q.life, r = q.r;
      ctx.fillStyle = '#1b1420';
      trace(ctx, [[q.x - r * 1.2, q.y + 2], [q.x - r * 0.9, q.y - r * 0.5], [q.x - r * 0.2, q.y - r * (0.7 + 0.2 * Math.sin(q.seed))], [q.x + r * 0.5, q.y - r * 0.4], [q.x + r * 1.2, q.y + 2]]);
      ctx.fill();
      ctx.strokeStyle = `rgba(255,${Math.round(90 + 90 * k)},50,${0.8 * k})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,120,40,${0.22 * k * (0.8 + 0.2 * Math.sin(t * 23 + q.seed))})`;
      ctx.beginPath();
      ctx.arc(q.x, q.y - 4, r * 2.4, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    for (const f of this.falling) {
      const x = L(f.px, f.x), y = L(f.py, f.y), a = L(f.pa, f.a);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      f.e.x = f.e.y = 0;
      f.e.flash = 0;
      ctx.globalAlpha = f.t < 0.45 && Math.floor(f.t * 40) % 2 ? 0.45 : 0.85;
      if (f.e.paint) f.e.paint(ctx, t);
      else drawEnemy(ctx, f.e, 0, 0, 0);
      ctx.globalAlpha = 1;
      if (f.t < 0.8) {
        // Its engine arcing over.
        ctx.strokeStyle = Math.random() < 0.5 ? BEAM : '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i < 2; i++) {
          let q = rand(TAU), r = f.e.r * 0.3;
          ctx.moveTo(Math.cos(q) * r, Math.sin(q) * r);
          for (let j = 0; j < 3; j++) ctx.lineTo(Math.cos((q += rand(-0.6, 0.6))) * (r += f.e.r * 0.32), Math.sin(q) * r);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
