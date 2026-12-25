// Spinning orbs: the ruby shield's weapon. While the bubble is up, heavy orbs whirl round
// the ship on energy tethers. Each one is a real mass on a spring, so they swing wide as
// they spin up, lag behind sharp turns, and lose speed to whatever they smash into. When
// the shield drops the tethers let go and the orbs fly off along their last heading.
import { ORBS as C, SHIELD } from './config.js';
import { cached, square } from './neon.js';
import { TAU, rand, clamp } from './utils.js';

export class Orbs {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.list = [];
    this.loose = []; // let go when the shield dropped: just for show
    this.spin = 0;
    this.reach = 0;
  }

  /** How many the current shield level brings: ruby tier only (the next one has the rotor). */
  get count() {
    const n = this.game.player.shieldLevel - SHIELD.orbsFrom;
    return n < 0 || n >= C.count.length ? 0 : C.count[Math.min(n, C.count.length - 1)];
  }

  update(dt) {
    const g = this.game, p = g.player, up = p.alive && p.shieldOn && this.count > 0;
    for (const o of this.loose) {
      o.px = o.x;
      o.py = o.y;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.t -= dt;
    }
    this.loose = this.loose.filter((o) => o.t > 0);
    if (!up) {
      for (const o of this.list) this.loose.push({ ...o, t: 0.35 });
      this.list.length = 0;
      this.reach = 0;
      return;
    }
    while (this.list.length < this.count) this.list.push({ x: p.x, y: p.y, px: p.x, py: p.y, vx: p.vx, vy: p.vy, trail: [], hits: new Map() });
    this.reach += (C.radius - this.reach) * Math.min(1, C.spinUp * dt);
    const w = C.speed * (this.reach / C.radius);
    this.spin += w * dt;
    this.list.forEach((o, i) => {
      const a = this.spin + (i / this.list.length) * TAU, c = Math.cos(a), s = Math.sin(a);
      // Spring to its place on the ring, damped against the ring's own motion.
      const tvx = p.vx - s * w * this.reach, tvy = p.vy + c * w * this.reach;
      o.vx += ((p.x + c * this.reach - o.x) * C.spring + (tvx - o.vx) * C.damping) * dt;
      o.vy += ((p.y + s * this.reach - o.y) * C.spring + (tvy - o.vy) * C.damping) * dt;
      o.px = o.x;
      o.py = o.y;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.trail.unshift([o.x, o.y]);
      if (o.trail.length > 14) o.trail.pop();
      this.strike(o);
    });
  }

  strike(o) {
    const g = this.game, now = g.time, R = C.r;
    // A target can't be hit again by the same orb for a moment.
    const fresh = (what) => {
      if (now < (o.hits.get(what) || 0)) return false;
      o.hits.set(what, now + C.again);
      if (o.hits.size > 40) for (const [k, t] of o.hits) if (t < now) o.hits.delete(k);
      return true;
    };
    const force = (vx, vy) => (C.damage * Math.hypot(o.vx - vx, o.vy - vy)) / 400;
    const clang = (x, y) => {
      for (let i = 0; i < 6; i++) g.particles.add('spark', x, y, o.vx * 0.4 + rand(-150, 150), o.vy * 0.4 + rand(-150, 150), 0.22, 2, i % 2 ? SHIELD.colors[3] : '#ffffff');
      g.sfx.play('orbHit');
      o.vx *= 0.6; // the blow costs it speed, and the tether whips it round again
      o.vy *= 0.6;
    };
    for (const e of g.enemies) {
      if (e.dead) continue;
      const dx = e.x - o.x, dy = e.y - o.y, d = Math.hypot(dx, dy) || 1;
      if (d > e.r + R || !fresh(e)) continue;
      const push = clamp(C.shove / (e.r * e.r), 0.15, 1), dmg = force(e.vx, e.vy);
      e.vx += (o.vx * 0.5 + (dx / d) * 200) * push;
      e.vy += (o.vy * 0.5 + (dy / d) * 200) * push;
      clang(o.x, o.y);
      g.damageEnemy(e, dmg, o.x, o.y);
    }
    for (const v of g.vehicles) {
      const part = v.dead ? null : v.hitTest(o.x, o.y, R);
      if (!part || !fresh(part)) continue;
      part.ch.vy -= 40;
      v.damage(part, force(0, 0), o.x, o.y);
      clang(o.x, o.y);
    }
    const ms = g.mothership;
    if (ms && ms.state === 'fight') {
      const part = ms.partAt(o.x, o.y, R);
      if (part || ms.hits(o.x, o.y, R)) {
        if (fresh(part || ms)) {
          if (part) ms.damagePart(part, force(0, 0), o.x, o.y);
          else ms.damage(force(0, 0), o.x, o.y);
          clang(o.x, o.y);
        }
      }
    }
    const rock = g.rocks.at(o.x, o.y, R);
    if (rock && fresh(rock)) {
      g.rocks.damage(rock, force(rock.vx, rock.vy), o.x, o.y, o.vx * 3, o.vy * 3);
      clang(o.x, o.y);
    }
  }

  draw(ctx, L, sprites) {
    const p = this.game.player, color = SHIELD.colors[3];
    const px = L(p.px, p.x), py = L(p.py, p.y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const o of this.list) {
      const x = L(o.px, o.x), y = L(o.py, o.y);
      ctx.strokeStyle = 'rgba(255,84,112,0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.strokeStyle = color;
      for (let i = 1; i < o.trail.length; i++) {
        ctx.globalAlpha = 0.5 * (1 - i / o.trail.length);
        ctx.lineWidth = C.r * 1.5 * (1 - i / o.trail.length);
        ctx.beginPath();
        ctx.moveTo(...o.trail[i - 1]);
        ctx.lineTo(...o.trail[i]);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(sprites.glow(color, C.r), x - C.r * 2.4, y - C.r * 2.4, C.r * 4.8, C.r * 4.8);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const o of [...this.list, ...this.loose]) {
      ctx.save();
      ctx.globalAlpha = o.t === undefined ? 1 : clamp(o.t / 0.35, 0, 1);
      ctx.translate(L(o.px, o.x), L(o.py, o.y));
      cached(ctx, 'orb', square(C.r + 3), paintOrb);
      ctx.restore();
    }
  }
}

/** A polished ruby ball in a steel band. */
function paintOrb(ctx) {
  const r = C.r, q = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  q.addColorStop(0, '#fff0f2');
  q.addColorStop(0.3, '#ff7d92');
  q.addColorStop(0.75, '#c4183a');
  q.addColorStop(1, '#5c0a1e');
  ctx.fillStyle = q;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#f0d9dd';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.strokeStyle = '#ffd8de';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.96, r * 0.34, 0.5, 0.2, Math.PI - 0.2);
  ctx.stroke();
}
