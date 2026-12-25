// Air support: an allied orange fighter called in with an A pickup. It flies itself. Its
// engines push it around like a real craft (limited thrust, momentum, drag), its nose turns
// at a limited rate, and it picks its own targets, leads them, and slips out of the way of
// fire while keeping near your side. When its time or its armour runs out, it leaves.
import { AIR as C, GROUND_H, SCROLL_SPEED } from './config.js';
import { FUSED } from './projectiles.js';
import { trace } from './neon.js';
import { TAU, rand, clamp, damp, angleDiff } from './utils.js';

export class AirSupport {
  constructor(game) {
    const p = game.player;
    this.game = game;
    this.x = this.px = -60;
    this.y = this.py = clamp(p.y + (p.y > game.H / 2 ? -90 : 90), 60, game.H - GROUND_H - 40);
    this.vx = 700;
    this.vy = 0;
    this.nose = 0;
    this.roll = 0;
    this.thrust = 1;
    this.left = C.time;
    this.hp = C.hp;
    this.flash = 0;
    this.gunCd = 0.4;
    this.missileCd = 1.5;
    this.thinkCd = 0;
    this.target = null;
    this.side = p.y > game.H / 2 ? -1 : 1;
    this.leaving = false;
    this.done = false;
  }

  update(dt) {
    const g = this.game;
    this.px = this.x;
    this.py = this.y;
    this.flash = Math.max(0, this.flash - dt);
    this.left -= dt;
    if (this.left <= 0 && !this.leaving) this.leave('AIR SUPPORT RETURNING TO BASE');
    let ax, ay;
    if (this.leaving) {
      ax = 1500;
      ay = -260;
      this.turnTo(0, dt);
      if (this.x > g.W + 80) this.done = true;
    } else {
      if ((this.thinkCd -= dt) <= 0) this.think();
      [ax, ay] = this.steer();
      this.aimAndFire(dt);
      this.takeHits();
    }
    // Limited thrust; drag sets the top speed.
    const a = Math.hypot(ax, ay), max = this.leaving ? 1500 : C.thrust;
    if (a > max) {
      ax *= max / a;
      ay *= max / a;
    }
    const drag = this.leaving ? 1 : C.drag;
    this.vx += (ax - this.vx * drag) * dt;
    this.vy += (ay - this.vy * drag) * dt;
    const [cx, cy] = g.mothership?.current?.(this.x, this.y) || [0, 0];
    this.x += (this.vx + cx) * dt;
    this.y += (this.vy + cy) * dt;
    if (!this.leaving) {
      this.y = clamp(this.y, 24, g.H - GROUND_H - 12);
      this.x = Math.min(this.x, g.W - 30);
    }
    this.thrust += (clamp(0.45 + ax / C.thrust, 0.2, 1.6) - this.thrust) * damp(12, dt);
    this.roll += (clamp(this.vy / 260, -1, 1) - this.roll) * damp(8, dt);
    if (this.hp <= 2 && Math.random() < 0.4) g.particles.smoke(this.x - 12, this.y, -120, rand(-30, 10), 4, 0.8, '#4a3d4f');
  }

  /** Pick the target that matters most: close to you, and not far out of its own way. */
  think() {
    const g = this.game, p = g.player;
    this.thinkCd = 0.25;
    const list = g.targetsByDistance(p.x, p.y);
    let best = null, bestCost = Infinity;
    for (const t of list) {
      const pos = g.targetPos(t);
      if (!pos) continue;
      const cost = Math.sqrt(t.d) + 0.6 * Math.hypot(pos.x - this.x, pos.y - this.y) - (this.target && this.target.ref === t.ref ? 90 : 0);
      if (cost < bestCost) {
        bestCost = cost;
        best = t;
      }
    }
    this.target = best;
    // Take the side of you that has room.
    if (p.y < 120) this.side = 1;
    else if (p.y > g.H - GROUND_H - 120) this.side = -1;
  }

  /** Acceleration it wants: hold station by your side, line up on the target, stay out of trouble. */
  steer() {
    const g = this.game, p = g.player, pos = g.targetPos(this.target);
    let tx = p.x + 60, ty = p.y + this.side * 85;
    if (pos) {
      // Line up with it as far as staying near you allows, keeping some distance.
      ty = clamp(pos.y, p.y - C.leash, p.y + C.leash);
      if (Math.abs(ty - p.y) < 48) ty = p.y + this.side * 48;
      tx = pos.x > p.x ? clamp(pos.x - 260, p.x + 10, p.x + 130) : p.x + 40;
    }
    tx = clamp(tx, 60, g.W - 160);
    ty = clamp(ty, 40, g.H - GROUND_H - 30);
    let ax = (tx - this.x) * C.hold, ay = (ty - this.y) * C.hold;
    // Slip sideways out of the path of anything about to hit it (closest approach).
    const dodge = (x, y, vx, vy, r) => {
      const rx = this.x - x, ry = this.y - y, wx = vx - this.vx, wy = vy - this.vy, w2 = wx * wx + wy * wy || 1;
      const t = clamp((rx * wx + ry * wy) / w2, 0, 0.6), mx = rx - wx * t, my = ry - wy * t, miss = Math.hypot(mx, my) || 1;
      if (miss > r) return;
      const k = (C.dodge * (1 - miss / r)) / (0.25 + t);
      ax += (mx / miss) * k;
      ay += (my / miss) * k;
    };
    for (const b of g.eBullets.list) if (!b.dead && Math.abs(b.x - this.x) < 260 && Math.abs(b.y - this.y) < 200) dodge(b.x, b.y, b.vx, b.vy, b.r + 26);
    for (const e of g.enemies) if (!e.dead && Math.abs(e.x - this.x) < 160) dodge(e.x, e.y, e.vx, e.vy, e.r + 40);
    for (const k of g.rocks.list) if (k.wait <= 0) dodge(k.x, k.y, k.vx, k.vy, k.r + 45);
    const ms = g.mothership;
    if (ms && ms.hits(this.x, this.y, 60)) ax -= 1600;
    return [ax, ay];
  }

  turnTo(a, dt) {
    this.nose += clamp(angleDiff(this.nose, a), -C.turn * dt, C.turn * dt);
  }

  aimAndFire(dt) {
    const g = this.game, pos = g.targetPos(this.target);
    this.gunCd -= dt;
    this.missileCd -= dt;
    if (!pos) return this.turnTo(0, dt);
    // Lead it: aim where it will be when the bolts get there.
    const ref = this.target.ref, flight = Math.hypot(pos.x - this.x, pos.y - this.y) / C.boltSpeed;
    const want = Math.atan2(pos.y + (ref.vy || 0) * flight - this.y, pos.x + (this.target.type === 'v' ? this.target.v.u - SCROLL_SPEED : ref.vx || 0) * flight - this.x);
    this.turnTo(want, dt);
    const c = Math.cos(this.nose), s = Math.sin(this.nose);
    if (this.gunCd <= 0 && Math.abs(angleDiff(this.nose, want)) < 0.12) {
      this.gunCd = C.every;
      for (const oy of [-7, 7]) g.firePlayer(this.x + c * 16 - s * oy, this.y + s * 16 + c * oy, c * C.boltSpeed, s * C.boltSpeed, C.damage, 'orange');
      g.particles.add('glow', this.x + c * 20, this.y + s * 20, 0, 0, 0.05, 9, '#ffc27a');
      g.sfx.play('shoot');
    }
    if (this.missileCd <= 0) {
      this.missileCd = C.missileEvery;
      g.fireHomingSalvo(this.x, this.y, 2);
    }
  }

  /** Rounds that reach it are soaked up by its armour; so are enemy ships it brushes against. */
  takeHits() {
    const g = this.game, R = 11;
    for (const b of g.eBullets.list) {
      if (b.dead || FUSED.has(b.kind) || (b.x - this.x) ** 2 + (b.y - this.y) ** 2 > (R + b.r) ** 2) continue;
      if (b.kind !== 'well') b.dead = true;
      this.hit(1);
      if (b.kind === 'well') return;
    }
    for (const e of g.enemies) {
      if (e.dead || (e.x - this.x) ** 2 + (e.y - this.y) ** 2 > (R + e.r) ** 2) continue;
      const a = Math.atan2(this.y - e.y, this.x - e.x);
      this.vx += Math.cos(a) * 260;
      this.vy += Math.sin(a) * 260;
      if (this.flash <= 0) {
        g.damageEnemy(e, 8, e.x, e.y);
        this.hit(2);
      }
    }
  }

  hit(n) {
    const g = this.game;
    if (this.leaving) return;
    this.hp -= n;
    this.flash = 0.12;
    g.particles.hit(this.x, this.y, C.color);
    g.sfx.play('hit');
    if (this.hp <= 0) {
      g.particles.explosion(this.x, this.y, C.color, 1);
      this.leave('AIR SUPPORT DAMAGED, PULLING OUT');
    }
  }

  leave(why) {
    if (this.leaving) return;
    this.leaving = true;
    this.game.particles.text(this.x, this.y - 26, why, C.color, 13);
    this.game.sfx.play('flyby');
  }

  // ------------------------------------------------------------- drawing

  draw(ctx, x, y, t) {
    const hot = this.flash > 0 && Math.floor(t * 40) % 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.nose);
    if (Math.cos(this.nose) < 0) ctx.scale(1, -1);
    // Twin engine flames follow the throttle.
    ctx.globalCompositeOperation = 'lighter';
    const fl = (13 + Math.random() * 5) * this.thrust;
    for (const oy of [-4.5, 4.5]) {
      for (const [w, len, color] of [[3.2, fl, 'rgba(90,170,255,0.8)'], [1.6, fl * 0.6, 'rgba(230,245,255,0.95)']]) {
        trace(ctx, [[-17, oy - w], [-17 - len, oy], [-17, oy + w]]);
        ctx.fillStyle = color;
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    // Banks as it climbs and dives: the wings foreshorten.
    ctx.scale(1, 1 - Math.abs(this.roll) * 0.35);
    ctx.lineJoin = 'round';
    const part = (pts, fill, edge = '#7a3206', lw = 1.2) => {
      trace(ctx, pts);
      ctx.fillStyle = hot ? '#ffffff' : fill;
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = lw;
      ctx.stroke();
    };
    for (const s of [-1, 1]) {
      part([[4, 4 * s], [-10, 21 * s], [-17, 21 * s], [-13, 4 * s]], '#e06a10');          // swept wing
      part([[-6, 14 * s], [-10, 21 * s], [-17, 21 * s], [-16, 14 * s]], '#fff1e0');       // white tip
      part([[-10, 4 * s], [-20, 10 * s], [-22, 10 * s], [-19, 3 * s]], '#b84e08');        // tail fin
      part([[12, 3 * s], [4, 9 * s], [1, 9 * s], [2, 3 * s]], '#ffb35c');                 // canard
      ctx.fillStyle = '#2b2f3c';
      ctx.fillRect(-2, 7 * s - 1.2, 17, 2.4);                                             // gun
    }
    part([[27, 0], [14, -4], [-4, -6.5], [-18, -6], [-18, 6], [-4, 6.5], [14, 4]], '#ff8c1a', '#fff1e0');
    ctx.fillStyle = '#c95a08';
    ctx.fillRect(-15, -1.4, 16, 2.8);
    ctx.fillStyle = '#3a4152';
    ctx.fillRect(-19, -6, 3, 4);
    ctx.fillRect(-19, 2, 3, 4);
    ctx.fillStyle = '#17304a';
    ctx.beginPath();
    ctx.ellipse(8, 0, 6.5, 2.7, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#bfe8ff';
    ctx.beginPath();
    ctx.ellipse(10, -0.9, 3, 0.9, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    // Time left, as a thin arc over it.
    if (this.leaving) return;
    ctx.strokeStyle = 'rgba(255,154,46,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 27, -Math.PI / 2, -Math.PI / 2 + (this.left / C.time) * TAU);
    ctx.stroke();
  }
}
