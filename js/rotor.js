// The rotor: the emerald shield's weapon. Laser columns turn round the ship like the first
// compressor stage of a jet engine seen from in front, each one swept back against the
// rotation so the tips trail the roots.
//
// It's a real spinning mass. It spools up when the bubble goes up, the columns stretch out
// as it gains speed, everything it cuts drags on it, and it runs down when the shield drops.
import { ROTOR as C, SHIELD } from './config.js';
import { cached, square } from './neon.js';
import { TAU, clamp } from './utils.js';

const HUB = SHIELD.radius - 4;
/** How far a column trails behind its root (radians), `k` of the way from hub to tip. */
const lag = (k) => C.sweep * Math.pow(k, 1.25);

export class Rotor {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.omega = 0;
    this.angle = 0;
    this.drag = 0;
    this.n = 0;
    this.size = 0;
  }

  /** 0-3 through the top tier's four levels, or -1 below it. */
  get stage() {
    const p = this.game.player;
    return p.shieldTier === 4 ? (p.shieldLevel - 1) % SHIELD.durations.length : -1;
  }

  /** How far out the columns reach right now: they stretch as it spools up. */
  get reach() {
    return HUB + (this.size - HUB) * clamp(this.omega / C.speed, 0, 1);
  }

  update(dt) {
    const p = this.game.player, k = this.stage, up = p.alive && p.shieldOn && k >= 0;
    if (up) {
      this.n = C.columns[k];
      this.size = C.reach[k];
      this.omega += (C.speed - this.omega) * Math.min(1, dt / C.spool) - Math.min(this.drag, C.maxDrag) * dt;
    } else this.omega -= this.omega * Math.min(1, dt / C.runDown);
    this.omega = Math.max(0, this.omega);
    this.drag = 0;
    if (this.omega < 0.05) this.omega = 0;
    this.angle = (this.angle + this.omega * dt) % TAU;
    if (up && this.reach > HUB + 6) this.cut(dt);
  }

  /** Does a column cross a circle at (dx, dy) from the hub? */
  touches(dx, dy, r) {
    const d = Math.hypot(dx, dy), R = this.reach;
    if (d - r > R || d + r < HUB) return false;
    const at = clamp(d, HUB, R), step = TAU / this.n;
    let off = (Math.atan2(dy, dx) - this.angle + lag((at - HUB) / (R - HUB))) % step;
    if (off < 0) off += step;
    return Math.min(off, step - off) * at < r + C.width;
  }

  /** Points along every column, for things that aren't round. */
  *points() {
    const p = this.game.player, R = this.reach;
    for (let i = 0; i < this.n; i++) {
      for (let j = 1; j <= 5; j++) {
        const k = j / 5, a = this.angle + (i / this.n) * TAU - lag(k), d = HUB + (R - HUB) * k;
        yield [p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, i];
      }
    }
  }

  cut(dt) {
    const g = this.game, p = g.player, rate = this.omega / C.speed, burn = C.burn * rate * dt;
    for (const b of g.eBullets.list) {
      if (b.dead || b.kind === 'well' || !this.touches(b.x - p.x, b.y - p.y, b.r)) continue;
      g.dropRound(b);
      const a = Math.atan2(b.y - p.y, b.x - p.x) + Math.PI / 2, v = this.omega * 60;
      g.particles.add('spark', b.x, b.y, Math.cos(a) * v, Math.sin(a) * v, 0.25, 2, SHIELD.colors[4]);
    }
    for (const e of g.enemies) {
      const dx = e.x - p.x, dy = e.y - p.y;
      if (e.dead || !this.touches(dx, dy, e.r)) continue;
      // Light ships are dragged round with the columns and thrown outward.
      const d = Math.hypot(dx, dy) || 1, push = C.fling * rate * Math.min(1, 200 / (e.r * e.r)) * dt;
      e.vx += ((dx - dy) / d) * push;
      e.vy += ((dy + dx) / d) * push;
      this.drag += C.load;
      g.burnEnemy(e, burn, e.x - (dx / d) * e.r * 0.7, e.y - (dy / d) * e.r * 0.7);
    }
    for (const k of g.rocks.list) {
      const dx = k.x - p.x, dy = k.y - p.y;
      if (k.dead || k.wait > 0 || !this.touches(dx, dy, k.r)) continue;
      const d = Math.hypot(dx, dy) || 1;
      this.drag += C.load;
      g.rocks.damage(k, burn, k.x - (dx / d) * k.r, k.y - (dy / d) * k.r, ((dx - dy) / d) * 300, ((dy + dx) / d) * 300, true);
      g.torch(k.x - (dx / d) * k.r, k.y - (dy / d) * k.r);
    }
    const ms = g.mothership, fight = ms && ms.state === 'fight';
    if (!fight && !g.vehicles.length) return;
    // Each part, vehicle or hull burns once per column touching it, two at most.
    const bites = new Map();
    const bite = (what, i, hit) => {
      const seen = bites.get(what) || bites.set(what, new Set()).get(what);
      if (seen.has(i) || seen.size >= 2) return;
      seen.add(i);
      this.drag += C.load;
      hit();
    };
    for (const [x, y, i] of this.points()) {
      for (const v of g.vehicles) {
        const part = v.dead ? null : v.hitTest(x, y, C.width);
        if (part) bite(part, i, () => {
          v.damage(part, burn, x, y, true);
          g.torch(x, y);
        });
      }
      if (!fight) continue;
      const part = ms.partAt(x, y, C.width);
      if (part || ms.hits(x, y, C.width)) bite(part || ms, i, () => {
        if (part) ms.damagePart(part, burn, x, y, true);
        else ms.damage(burn, x, y, true);
        g.torch(x, y);
      });
    }
  }

  draw(ctx, L) {
    if (!this.omega || !this.n) return;
    const p = this.game.player, x = L(p.px, p.x), y = L(p.py, p.y), k = clamp(this.omega / C.speed, 0, 1), s = this.reach / this.size;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = 'lighter';
    // The path of the tips, like the lip of an engine's intake.
    ctx.strokeStyle = SHIELD.colors[4];
    ctx.globalAlpha = 0.16 * k;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, this.reach + 5, 0, TAU);
    ctx.stroke();
    // A fading echo behind the columns gives it the smear of something turning fast.
    ctx.scale(s, s);
    for (const [back, alpha] of [[0.07, 0.3], [0, 1]]) {
      ctx.save();
      ctx.globalAlpha = alpha * k;
      ctx.rotate(this.angle - back * k);
      cached(ctx, `rotor${this.n}`, square(this.size + 22), (c) => paintColumns(c, this.n, this.size));
      ctx.restore();
    }
    ctx.restore();
  }
}

/** All the columns at rest: a wide glow, a bright sheath and a white-hot core. */
function paintColumns(c, n, R) {
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    c.save();
    c.rotate((i / n) * TAU);
    const at = (k) => [Math.cos(-lag(k)) * (HUB + (R - HUB) * k), Math.sin(-lag(k)) * (HUB + (R - HUB) * k)];
    const tip = at(1);
    for (const [w, color, alpha] of [[20, '#00d05a', 0.12], [11, '#00f070', 0.24], [5.5, '#2bff86', 0.75], [1.9, '#eafff2', 0.95]]) {
      c.globalAlpha = alpha;
      c.strokeStyle = color;
      // Each column widens toward its tip, like a fan blade.
      for (let j = 0; j < 14; j++) {
        c.lineWidth = w * (0.55 + 0.6 * (j / 13));
        c.globalAlpha = w > 10 ? alpha * 0.5 : alpha;
        c.beginPath();
        c.moveTo(...at(j / 14));
        c.lineTo(...at((j + 1) / 14));
        c.stroke();
      }
    }
    const q = c.createRadialGradient(...tip, 0, ...tip, 12);
    q.addColorStop(0, 'rgba(235,255,242,0.75)');
    q.addColorStop(0.35, 'rgba(70,255,140,0.45)');
    q.addColorStop(1, 'rgba(0,220,100,0)');
    c.globalAlpha = 1;
    c.fillStyle = q;
    c.fillRect(tip[0] - 12, tip[1] - 12, 24, 24);
    c.restore();
  }
}
