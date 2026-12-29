// The Space Whale: the boss after wave 30. Its body is a chain of joints that follows its
// head, so it bends, trails and undulates as it swims, and every hit is measured against
// the shape you see. It lives in Game.mothership like the other big bosses.
//
// The fight goes round these modes, one method each:
//   drift    swims on the right, barnacles on its back take aimed shots
//   inhale   opens its mouth and draws in everything in front of it: you, bullets, bombs.
//            Its open mouth is the weak spot
//   spout    blows it all back out as a fountain that rains down under gravity
//   dive     noses down into the ground, then `under`: the surface trembles where it will rise
//   breach   leaps out along the arc it showed you, and crashes back in
import { WHALE as C, GROUND_H, SCROLL_SPEED } from './config.js';
import { throwChunks } from './debris.js';
import { trace, neon, ngon } from './neon.js';
import { TAU, rand, clamp, damp, lerp, choose, angleDiff, mulberry32, hexToRgba } from './utils.js';

const JOINTS = 11, SEG = 38, HINGE = 2.3;
// Distance from the spine to the back and to the belly at each joint, snout to tail.
const BACK = [14, 34, 45, 51, 53, 50, 43, 34, 24, 15, 9];
const BELLY = [10, 40, 58, 64, 60, 50, 38, 27, 18, 12, 8];
const GLOW = '#63f5e6', SPRAY = '#d58bff';
const HIDE = '#1a2758', BACK_LIT = '#2f458c', PALE = '#5f7fc4', DEEP = '#0e1534';

const along = (list, s) => {
  const i = clamp(Math.floor(s), 0, JOINTS - 2);
  return lerp(list[i], list[i + 1], clamp(s - i, 0, 1));
};

// Star spots scattered over its flanks, joined up into constellations here and there.
const rng = mulberry32(3030);
const SPOTS = Array.from({ length: 46 }, () => ({ s: 1.2 + rng() * 8.2, v: rng() * 1.5 - 0.62, r: 0.8 + rng() * 1.9, ph: rng() * TAU, warm: rng() < 0.2 }));
const LINES = [[[3, 0.55], [3.6, 0.2], [4.3, 0.45], [4.9, 0.1]], [[5.6, 0.6], [6.1, 0.15], [6.9, 0.35]], [[4.3, 0.45], [4.6, 0.8], [5.6, 0.6]], [[7.4, 0.5], [7.9, 0], [8.6, 0.3]]];

export class Whale {
  constructor(game, visit) {
    this.game = game;
    this.visit = visit;
    this.name = 'SPACE WHALE';
    this.barColor = GLOW;
    this.labelColor = '#c4fff7';
    this.maxHp = this.hp = Math.round(C.baseHp * (1 + (visit - 1) * C.hpPerVisit));
    this.rx = 170;
    this.ry = 60;
    this.t = 0;
    this.flash = 0;
    this.done = false;
    this.side = 1;            // 1 while it faces left, -1 facing right: keeps its back on top
    this.gape = 0;            // jaw, 0 shut to 1 wide open
    this.suck = 0;            // strength of the current it draws in, 0..1
    this.blow = 0;            // blowhole glow
    this.swim = 0;
    this.vx = this.vy = 0;
    this.nodes = Array.from({ length: JOINTS }, () => ({ x: 0, y: 0 }));
    this.body = this.nodes.map(() => ({}));
    const hp = Math.round(C.barnacle.hp * game.difficulty.hp);
    this.parts = C.barnacle.at.map(([s, v]) => ({ s, v, r: 11, hp, maxHp: hp, alive: true, flash: 0 }));
    this.turn = 0;
    this.shotCd = 1.5;
    this.arrive();
  }

  // ------------------------------------------------------------- geometry

  /** World point at joint position s, `off` units toward its back (negative: belly). */
  at(s, off = 0) {
    const i = clamp(Math.floor(s), 0, JOINTS - 2), k = s - i, a = this.body[i], b = this.body[i + 1];
    const ux = lerp(a.ux, b.ux, clamp(k, 0, 1)), uy = lerp(a.uy, b.uy, clamp(k, 0, 1));
    return { x: a.x + (b.x - a.x) * k + ux * off, y: a.y + (b.y - a.y) * k + uy * off };
  }

  /** The lower jaw swings on its hinge as one stiff piece. */
  jaw(s, off) {
    const h = this.at(HINGE, -8), f = this.body[1], a = -this.gape * 0.62;
    const fx = (HINGE - s) * SEG, fy = off + 8, c = Math.cos(a), k = Math.sin(a);
    const lx = fx * c - fy * k, ly = fx * k + fy * c;
    return { x: h.x + f.fx * lx + f.ux * ly, y: h.y + f.fy * lx + f.uy * ly };
  }

  get mouth() {
    const a = this.at(0.3, -8), b = this.jaw(0.3, -14);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  get blowhole() {
    return this.at(2.9, along(BACK, 2.9));
  }

  get target() {
    return this.gape > 0.5 ? this.mouth : this.at(2, 0);
  }

  get meter() {
    return { fill: this.hp / this.maxHp, label: this.visit > 1 ? `${this.name} MK ${this.visit}` : this.name };
  }

  ground(x) {
    return this.game.bg.groundY(x, this.game.scroll);
  }

  /** Put the whole chain in a straight line behind the head. */
  place(x, y, heading) {
    this.heading = heading;
    this.nodes.forEach((n, i) => {
      n.x = x - Math.cos(heading) * SEG * i;
      n.y = y - Math.sin(heading) * SEG * i;
    });
    this.pose();
    this.px = this.x;
    this.py = this.y;
  }

  /** Each joint is towed by the one ahead, drifts with the current of the world going past, and can only bend so far. */
  follow(dt, flow) {
    const n = this.nodes;
    let prev = this.heading;
    for (let i = 1; i < JOINTS; i++) {
      const a = n[i - 1], b = n[i];
      if (i === 1) prev = this.heading;
      else {
        const want = Math.atan2(a.y - b.y, a.x - (b.x + flow * dt));
        prev += clamp(angleDiff(prev, want), -C.bend, C.bend);
      }
      b.x = a.x - Math.cos(prev) * SEG;
      b.y = a.y - Math.sin(prev) * SEG;
    }
  }

  /** The swimming wave runs down the chain, growing toward the tail; the body is drawn and hit where it ends up. */
  pose(limp = 1) {
    const n = this.nodes;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    this.body.forEach((b, i) => {
      const p = n[Math.max(0, i - 1)], q = n[Math.min(JOINTS - 1, i + 1)], d = Math.hypot(p.x - q.x, p.y - q.y) || 1;
      b.fx = (p.x - q.x) / d;
      b.fy = (p.y - q.y) / d;
      b.ux = -b.fy * this.side;
      b.uy = b.fx * this.side;
      const wave = (1.5 + (i / JOINTS) ** 2 * 26) * Math.sin(this.swim - i * 0.62) * limp;
      b.x = n[i].x + b.ux * wave;
      b.y = n[i].y + b.uy * wave;
      x0 = Math.min(x0, b.x);
      x1 = Math.max(x1, b.x);
      y0 = Math.min(y0, b.y);
      y1 = Math.max(y1, b.y);
    });
    this.box = [x0 - 70, y0 - 70, x1 + 70, y1 + 70];
    this.x = this.body[4].x;
    this.y = this.body[4].y;
  }

  hits(x, y, r, shrink = 1) {
    const [x0, y0, x1, y1] = this.box;
    if (x + r < x0 || x - r > x1 || y + r < y0 || y - r > y1 || y > this.ground(x)) return false;
    for (let i = 0; i < JOINTS - 1; i++) {
      const a = this.body[i], b = this.body[i + 1], dx = b.x - a.x, dy = b.y - a.y;
      let t = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy);
      if (t < (i ? 0 : -0.5) || t > 1) {
        // Off the end of this piece: only its rounded joint can touch.
        const j = t > 1 ? i + 1 : i, q = this.body[j], R = Math.min(BACK[j], BELLY[j]) * shrink + r;
        if ((x - q.x) ** 2 + (y - q.y) ** 2 < R * R) return true;
        continue;
      }
      const off = (x - a.x - dx * t) * a.ux + (y - a.y - dy * t) * a.uy;
      t = Math.max(0, t);
      const R = lerp(off > 0 ? BACK[i] : BELLY[i], off > 0 ? BACK[i + 1] : BELLY[i + 1], t);
      if (Math.abs(off) < R * shrink + r) return true;
    }
    const near = (p, R) => (x - p.x) ** 2 + (y - p.y) ** 2 < (R * shrink + r) ** 2;
    if (near(this.at(10.9), 24)) return true; // tail flukes
    return this.gape > 0.3 && (near(this.jaw(0.9, -30), 22) || near(this.jaw(0.1, -22), 14) || near(this.at(1.3, -20), 30 * this.gape));
  }

  /** How far a point is from its hide (0 inside), for blasts. */
  distTo(x, y) {
    let best = Infinity;
    this.body.forEach((b, i) => {
      best = Math.min(best, Math.hypot(x - b.x, y - b.y) - Math.min(BACK[i], BELLY[i]));
    });
    return Math.max(0, best);
  }

  partPos(part) {
    const g = part.v > 0 ? along(BACK, part.s) : -along(BELLY, part.s);
    return this.at(part.s, g * 1.04);
  }

  partAt(x, y, r) {
    for (const part of this.parts) {
      if (!part.alive) continue;
      const p = this.partPos(part), rr = part.r + r;
      if ((x - p.x) ** 2 + (y - p.y) ** 2 < rr * rr && p.y < this.ground(p.x)) return part;
    }
    return null;
  }

  // ------------------------------------------------------------- taking damage

  damage(d, hx, hy, quiet = false) {
    if (this.state !== 'fight') return;
    const g = this.game, m = this.mouth;
    // Straight down the throat hurts.
    const deep = this.gape > 0.5 && Math.hypot(hx - m.x, hy - m.y) < C.mouthR;
    this.hp -= deep ? d * C.weakMul : d;
    this.flash = quiet ? Math.max(this.flash, 0.02) : 0.05;
    if (deep && Math.random() < (quiet ? 0.12 : 0.5)) g.particles.add('glow', hx, hy, 0, 0, 0.2, 26, '#ff6ad5');
    if (!quiet) {
      g.particles.hit(hx, hy, deep ? '#ff9ae4' : GLOW);
      g.sfx.play(deep ? 'splat' : 'strike', 'hide');
    }
    if (this.hp <= 0) this.defeat();
  }

  damagePart(part, d, hx, hy, quiet = false) {
    if (this.state !== 'fight' || !part.alive) return;
    const g = this.game;
    part.hp -= d;
    part.flash = quiet ? Math.max(part.flash, 0.02) : 0.06;
    if (!quiet) {
      g.particles.hit(hx, hy, '#ffd27a');
      g.sfx.play('strike', 'shell');
    }
    if (part.hp > 0) return;
    part.alive = false;
    const p = this.partPos(part);
    g.particles.explosion(p.x, p.y, '#ffb27a', 1.2);
    g.sfx.play('partOff', 'shell');
    if (g.player.alive) g.addScore(C.barnacle.score, p.x, p.y);
  }

  blastParts(x, y, R, dmg, flat = false) {
    for (const part of this.parts) {
      if (!part.alive) continue;
      const p = this.partPos(part), d = Math.max(0, Math.hypot(p.x - x, p.y - y) - part.r);
      if (d < R) this.damagePart(part, flat ? dmg : dmg * (1 - d / R), p.x, p.y);
    }
  }

  // ------------------------------------------------------------- the fight

  update(dt) {
    const g = this.game, p = g.player;
    this.px = this.x;
    this.py = this.y;
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt);
    for (const part of this.parts) part.flash = Math.max(0, part.flash - dt);
    if (this.state === 'retreat') return this.sink(dt);
    this.timer -= dt;
    const before = this.nodes[0].y - this.ground(this.nodes[0].x);
    this[this.mode](dt, g, p);
    if (this.mode !== 'under') {
      const h = this.nodes[0], after = h.y - this.ground(h.x);
      if (before * after < 0 && (this.mode === 'dive' || this.mode === 'breach')) this.splash(h.x);
      this.ploughing();
    }
    if (this.mode !== 'inhale') {
      this.gape = Math.max(0, this.gape - dt * 2.4);
      this.suck = Math.max(0, this.suck - dt * 3);
    }
    this.swim += dt * (this.mode === 'breach' || this.mode === 'dive' ? 6 : this.mode === 'arrive' ? 4 : 2.6);
    this.follow(dt, this.mode === 'breach' || this.mode === 'dive' ? 0 : SCROLL_SPEED * 0.8);
    this.pose();
    if (this.state !== 'under') this.pullRounds(dt);
  }

  begin(mode, time) {
    this.mode = mode;
    this.timer = time;
  }

  /** Swim the head toward a point, nose leaning the way it's going. */
  swimTo(dt, tx, ty, speed, lean = 0.4) {
    const h = this.nodes[0], k = damp(2.2, dt);
    this.vx += (clamp((tx - h.x) * 1.4, -speed, speed) - this.vx) * k;
    this.vy += (clamp((ty - h.y) * 1.4, -speed, speed) - this.vy) * k;
    h.x += this.vx * dt;
    h.y += this.vy * dt;
    const want = Math.PI - clamp(this.vy / 200, -1, 1) * lean;
    this.heading += clamp(angleDiff(this.heading, want), -1.2 * dt, 1.2 * dt);
  }

  arrive(dt = 0) {
    const g = this.game;
    if (this.mode !== 'arrive') {
      this.begin('arrive', 6);
      this.state = 'enter';
      this.side = 1;
      this.vx = -260;
      this.vy = 0;
      this.place(g.W + 120, g.H * 0.42, Math.PI);
      g.sfx.play('whaleSong');
      return;
    }
    this.swimTo(dt, g.W * C.home, g.H * 0.42, 260);
    if (this.nodes[0].x < g.W - 20) this.state = 'fight';
    if (Math.abs(this.nodes[0].x - g.W * C.home) < 40) this.begin('drift', C.drift[0]);
  }

  drift(dt, g, p) {
    const mid = (g.H - GROUND_H) * 0.47;
    this.swimTo(dt, g.W * C.home + Math.sin(this.t * 0.5) * 24, clamp(mid + (p.y - mid) * 0.45 + Math.sin(this.t * 0.8) * 46, 95, g.H - GROUND_H - 105), 95);
    if (!p.alive) return;
    this.barnacleFire(dt, g, p);
    if (this.timer > 0) return;
    if (this.turn++ % 2 === 0) {
      this.begin('inhale', C.inhale.open + C.inhale.time);
      g.sfx.play('whaleSong');
    } else {
      this.begin('dive', 5);
      g.sfx.play('whaleSong', 1);
    }
  }

  barnacleFire(dt, g, p) {
    if ((this.shotCd -= dt * g.difficulty.fire * g.fireMul) > 0) return;
    this.shotCd = C.barnacle.every;
    const ready = this.parts.filter((part) => part.alive && this.partPos(part).x < g.W - 10);
    if (!ready.length) return;
    const m = this.partPos(choose(ready)), a = Math.atan2(p.y - m.y, p.x - m.x), n = this.visit > 1 ? 1 : 0;
    for (let i = -n; i <= n; i++) g.fireEnemy('big', m.x, m.y, a + i * 0.2, C.barnacle.speed * g.difficulty.speed, '#ffb27a');
    g.particles.add('glow', m.x, m.y, 0, 0, 0.15, 18, '#ffb27a');
    g.sfx.play('barnacle');
  }

  inhale(dt, g, p) {
    const I = C.inhale, on = I.open + I.time - this.timer;
    this.gape = Math.min(1, on / I.open);
    this.suck = clamp((on - I.open * 0.7) / 0.5, 0, 1) * clamp(this.timer / 0.3, 0, 1);
    // It turns its mouth toward you, slowly.
    const m = this.mouth, off = clamp(angleDiff(Math.PI, Math.atan2(p.y - m.y, p.x - m.x)), -I.aim, I.aim);
    const h = this.nodes[0];
    this.vx *= Math.exp(-3 * dt);
    this.vy += (clamp(p.y - m.y, -45, 45) - this.vy) * damp(2, dt);
    h.x += this.vx * dt;
    h.y = clamp(h.y + this.vy * dt, 95, g.H - GROUND_H - 105);
    this.heading += clamp(angleDiff(this.heading, Math.PI + off), -I.turn * dt, I.turn * dt);
    if (this.suck > 0) {
      g.shake = Math.max(g.shake, 1.5 * this.suck);
      if (Math.random() < 0.5) g.sfx.play('inhale');
      // Dust and starlight streaming in show where the current runs.
      for (let i = 0; i < 2; i++) {
        const a = this.heading + rand(-1, 1) * 0.8, d = rand(120, 720), x = m.x + Math.cos(a) * d, y = m.y + Math.sin(a) * d;
        const s = g.particles.add('spark', x, y, ((m.x - x) / d) * rand(380, 620), ((m.y - y) / d) * rand(380, 620), rand(0.3, 0.6), rand(1, 2), Math.random() < 0.6 ? '#a9d8ff' : SPRAY);
        if (s) s.drag = -0.8;
      }
    }
    if (!p.alive) this.timer = Math.min(this.timer, 0.3);
    if (this.timer <= 0) {
      this.begin('spout', C.spout.warn + C.spout.time);
      this.sprayCd = 0;
      g.sfx.play('spoutCharge');
    }
  }

  /** The current at a point: how fast something light is carried toward the mouth. */
  current(x, y) {
    if (this.suck <= 0) return [0, 0];
    const m = this.mouth, dx = m.x - x, dy = m.y - y, d = Math.hypot(dx, dy) || 1;
    const facing = -(dx * Math.cos(this.heading) + dy * Math.sin(this.heading)) / d; // 1 straight ahead of it
    if (facing < 0.2) return [0, 0];
    const v = this.suck * Math.min(1, (facing - 0.2) / 0.4) * (C.inhale.far + C.inhale.near * Math.exp(-d / 220));
    return [(dx / d) * v, (dy / d) * v];
  }

  /** Bullets are dragged off course too, and what reaches the throat is swallowed. */
  pullRounds(dt) {
    if (this.suck <= 0) return;
    const g = this.game, m = this.mouth;
    const pull = (b) => {
      const [cx, cy] = this.current(b.x, b.y), k = b.kind === 'pbomb' ? C.inhale.bombs : C.inhale.rounds;
      b.vx += cx * k * dt;
      b.vy += cy * k * dt;
    };
    for (const b of g.pBullets.list) if (!b.dead && b.kind !== 'pmissile') pull(b);
    for (const b of g.eBullets.list) {
      if (b.dead || b.kind === 'well') continue;
      pull(b);
      if ((b.x - m.x) ** 2 + (b.y - m.y) ** 2 < 900) b.dead = true;
    }
    for (const k of g.rocks.list) if (k.wait <= 0) pull(k);
  }

  spout(dt, g) {
    const S = C.spout, on = S.warn + S.time - this.timer, b = this.blowhole;
    this.swimTo(dt, g.W * C.home, (g.H - GROUND_H) * 0.55, 70, 0.2);
    this.blow = Math.min(1, on / S.warn);
    if (on > S.warn) {
      g.shake = Math.max(g.shake, 2);
      if (Math.random() < 0.3) g.sfx.play('spout');
      const up = this.body[3];
      for (let i = 0; i < 3; i++) {
        const v = rand(260, 620);
        g.particles.add('glow', b.x, b.y, up.ux * v + rand(-60, 60), up.uy * v, rand(0.25, 0.5), rand(5, 11), Math.random() < 0.5 ? SPRAY : '#a9d8ff');
      }
      this.sprayCd -= dt * lerp(1, g.fireMul, 0.7);
      while (this.sprayCd <= 0) {
        this.sprayCd += S.time / (S.drops + (this.visit - 1) * S.perVisit);
        const d = g.fireEnemy('spray', b.x, b.y, 0, 0, SPRAY);
        if (!d) break;
        // Thrown up and out: from there it's all gravity.
        d.vx = rand(...S.vx);
        d.vy = -rand(...S.vy);
      }
    }
    if (this.timer <= 0) this.begin('drift', C.drift[1]);
  }

  dive(dt) {
    this.blow = 0;
    const h = this.nodes[0], sp = damp(2.5, dt);
    this.heading += clamp(angleDiff(this.heading, 1.85), -1.5 * dt, 1.5 * dt);
    this.vx += (Math.cos(this.heading) * C.diveSpeed - this.vx) * sp;
    this.vy += (Math.sin(this.heading) * C.diveSpeed - this.vy) * sp;
    h.x += this.vx * dt;
    h.y += this.vy * dt;
    if (this.buried()) this.submerge(C.breach.leaps + (this.visit - 1));
  }

  buried() {
    return this.body.every((b, i) => b.y - BACK[i] - 20 > this.ground(b.x));
  }

  /** Out of sight. Works out the next leap so the arc can be shown before it happens. */
  submerge(leaps) {
    const g = this.game, B = C.breach, p = g.player;
    this.leaps = leaps;
    this.state = 'under';
    if (leaps <= 0) return this.begin('under', 1);
    this.begin('under', B.warn);
    const dir = p.x > g.W * 0.5 ? 1 : -1, air = (2 * B.vy) / B.gravity;
    // The top of the arc passes over (or through) where you are now.
    const top = clamp(p.x, g.W * 0.24, g.W * 0.7);
    this.leap = { dir, x: top - (dir * B.vx * air) / 2, air };
  }

  under(dt, g) {
    if (this.leaps > 0) {
      const x = this.leap.x, gy = this.ground(x);
      g.shake = Math.max(g.shake, 2.5);
      if (Math.random() < 0.6) g.particles.add('debris', x + rand(-50, 50), gy - 2, rand(-60, 30), -rand(80, 260), rand(0.4, 0.8), rand(2, 5), '#5a4650');
      if (Math.random() < 0.4) g.particles.smoke(x + rand(-50, 50), gy - 4, rand(-50, 20), -rand(20, 60), rand(6, 12), 0.8, '#5c4858');
      if (Math.random() < 0.1) g.sfx.play('rumble');
    }
    if (this.timer > 0) return;
    if (this.leaps <= 0) return this.arrive();
    const B = C.breach, { dir, x } = this.leap;
    this.side = -dir;
    this.vx = dir * B.vx;
    this.vy = -B.vy;
    this.state = 'fight';
    this.place(x, this.ground(x) + 40, Math.atan2(this.vy, this.vx));
    this.begin('breach', 8);
    g.sfx.play('whaleSong', 1);
  }

  breach(dt) {
    const h = this.nodes[0];
    this.vy += C.breach.gravity * dt;
    h.x += this.vx * dt;
    h.y += this.vy * dt;
    this.heading = Math.atan2(this.vy, this.vx);
    if (this.vy > 0 && this.buried()) this.submerge(this.leaps - 1);
  }

  /** Its head breaks the surface, either way. */
  splash(x) {
    const g = this.game, gy = this.ground(x), P = g.particles;
    for (let i = 0; i < 34; i++) {
      const a = -Math.PI / 2 + rand(-0.9, 0.9), s = rand(200, 640);
      P.add('debris', x + rand(-40, 40), gy - 4, Math.cos(a) * s, Math.sin(a) * s, rand(0.6, 1.2), rand(3, 7), choose(['#5a4650', '#8a7078', '#3d3040']));
    }
    for (let i = 0; i < 10; i++) P.smoke(x + rand(-60, 60), gy - 8, rand(-90, 60), -rand(40, 130), rand(12, 22), rand(0.9, 1.6), '#5c4858');
    throwChunks(g, x, gy - 20, 4, { size: 11, look: 'rock' });
    g.shake = Math.max(g.shake, 15);
    g.sfx.play('bigExplode');
  }

  /** Dirt thrown up wherever its body is passing through the ground. */
  ploughing() {
    if (this.mode !== 'dive' && this.mode !== 'breach') return;
    const g = this.game;
    for (let i = 1; i < JOINTS; i++) {
      const a = this.body[i - 1], b = this.body[i], gy = this.ground(b.x);
      if ((a.y - gy) * (b.y - gy) > 0) continue;
      const w = BACK[i] + 10;
      if (Math.random() < 0.7) g.particles.add('debris', b.x + rand(-w, w), gy - 3, rand(-140, 80), -rand(80, 320), rand(0.4, 0.8), rand(2, 5), '#5a4650');
      if (Math.random() < 0.35) g.particles.smoke(b.x + rand(-w, w), gy - 6, rand(-60, 20), -rand(20, 70), rand(7, 13), 0.8, '#5c4858');
    }
  }

  // ------------------------------------------------------------- the end

  defeat() {
    const g = this.game, bonus = C.bonus * this.visit;
    this.hp = 0;
    this.state = 'retreat'; // the shared name for "beaten, on its way out"
    this.timer = C.sinkTime;
    if (g.player.alive) g.score += bonus;
    g.showBanner('WHALE FALL', `BONUS +${bonus}`);
    g.flash = 0.3;
    g.shake = 18;
    g.sfx.play('bigExplode');
    g.sfx.play('whaleSong', 1);
    g.sfx.play('victory', 1);
    const at = this.mouth;
    g.dropBossLoot(clamp(at.x, 80, g.W - 60), clamp(at.y, 90, g.H - 160), this.visit + 1);
    // Limp from here: every joint keeps the speed it had.
    for (const n of this.nodes) {
      n.vx = this.vx;
      n.vy = this.vy;
    }
  }

  /** The body goes slack: a chain of weights that falls, folds over the terrain and slides off with it. */
  sink(dt) {
    const g = this.game, n = this.nodes, was = n.map((q) => [q.x, q.y]);
    for (const q of n) {
      q.vy += C.sinkGravity * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
    }
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 1; i < JOINTS; i++) {
        const a = n[i - 1], b = n[i], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, k = ((d - SEG) / d) * 0.5;
        a.x += dx * k;
        a.y += dy * k;
        b.x -= dx * k;
        b.y -= dy * k;
      }
      n.forEach((q, i) => {
        const floor = this.ground(q.x) - BELLY[i] * 0.72;
        if (q.y > floor) q.y = floor;
      });
    }
    n.forEach((q, i) => {
      q.vx = (q.x - was[i][0]) / dt;
      q.vy = (q.y - was[i][1]) / dt;
      if (q.y > this.ground(q.x) - BELLY[i] * 0.72 - 1) q.vx += (-SCROLL_SPEED - q.vx) * damp(4, dt); // dragged along by the ground
    });
    this.heading = Math.atan2(n[0].y - n[1].y, n[0].x - n[1].x);
    this.gape += (0.25 - this.gape) * damp(3, dt);
    this.suck = this.blow = 0;
    this.swim += dt * 0.8;
    this.pose(0.2);
    // It breaks up into starlight.
    if (Math.random() < 0.8) {
      const s = rand(0, 10), q = this.at(s, rand(-1, 1) * along(BELLY, s) * 0.8);
      g.particles.add('glow', q.x, q.y, rand(-30, 30), -rand(40, 160), rand(0.5, 1.1), rand(3, 9), choose([GLOW, SPRAY, '#ffffff']));
    }
    if ((this.timer -= dt) <= 0) this.done = true;
  }

  /** Wiped out by a NUKE: no bonus, no drops. */
  annihilate() {
    for (let i = 0; i < 14; i++) {
      const q = this.at(rand(0, 10), rand(-30, 30));
      this.game.particles.explosion(q.x, q.y, i % 2 ? GLOW : SPRAY, 2);
    }
    this.done = true;
  }

  // ------------------------------------------------------------- drawing

  draw(ctx, x, y, t) {
    if (this.state === 'under') return;
    const g = this.game;
    ctx.save();
    if (this.state === 'retreat') ctx.globalAlpha = clamp(this.timer / 1.1, 0, 1);
    if (this.mode === 'dive' || this.mode === 'breach') {
      // Whatever is below the surface is hidden by it.
      ctx.beginPath();
      ctx.moveTo(-60, -200);
      for (let gx = -60; gx <= g.W + 60; gx += 14) ctx.lineTo(gx, this.ground(gx) + 3);
      ctx.lineTo(g.W + 60, -200);
      ctx.closePath();
      ctx.clip();
    }
    ctx.translate(x - this.x, y - this.y);
    ctx.lineJoin = ctx.lineCap = 'round';
    this.paint(ctx, t);
    ctx.restore();
  }

  paint(ctx, t) {
    const hot = this.flash > 0, dim = this.state === 'retreat' ? 0.45 : 1;
    const top = (s, k = 1) => this.at(s, along(BACK, s) * k), low = (s, k = 1) => this.at(s, -along(BELLY, s) * k);
    const run = (from, to, fn, step = 0.5) => {
      const out = [], n = Math.ceil(Math.abs(to - from) / step);
      for (let i = 0; i <= n; i++) out.push(fn(lerp(from, to, i / n)));
      return out;
    };
    const fill = (pts, color, close = true) => {
      curve(ctx, pts, close);
      ctx.fillStyle = color;
      ctx.fill();
    };
    const lit = (a, b) => (hot ? mixHot(a) : b || a);

    this.paintFin(ctx, t, 3.7, -0.5, 0.75, '#121b40', '#2b6f86', 0.5); // the far flipper
    this.paintFlukes(ctx, t, lit(HIDE));

    // Lower jaw, then the throat between the jaws, then the body over both.
    const jawTop = [[HINGE + 0.3, -12], [1.6, -10], [0.8, -10], [0, -9], [-0.5, -7]].map(([s, o]) => this.jaw(s, o));
    const jawLow = [[-0.62, -14], [-0.35, -24], [0.3, -36], [1.1, -48], [2, -59], [2.9, -62]].map(([s, o]) => this.jaw(s, o));
    const lipUp = [[-0.6, -5], [0, -8], [0.8, -9], [1.6, -9], [HINGE + 0.3, -10]].map(([s, o]) => this.at(s, o));
    // The mouth is dark even when it's shut, so the jaws never show the sky between them.
    trace(ctx, [...lipUp, ...jawTop].map((q) => [q.x, q.y]));
    ctx.fillStyle = '#160a24';
    ctx.fill();
    if (this.gape > 0.04) {
      const m = this.at(1.9, -12), q = ctx.createRadialGradient(m.x, m.y, 4, m.x, m.y, 100);
      q.addColorStop(0, hexToRgba('#ff6ad5', 0.95));
      q.addColorStop(0.35, '#7a1f78');
      q.addColorStop(1, '#160a24');
      ctx.fillStyle = q;
      ctx.fill();
      // Baleen hangs from the upper jaw.
      ctx.strokeStyle = 'rgba(214,226,255,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 14; i++) {
        const s = lerp(-0.35, 2, i / 14), a = this.at(s, -8), b = this.at(s + 0.05, -8 - this.gape * (9 + 5 * Math.sin(i * 2.1)));
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }
    fill([...jawTop, ...jawLow], lit(PALE));
    this.pleats(ctx, (s, k) => this.jaw(s, lerp(-20, -along(BELLY, s), k)), -0.1, 2.4);
    curve(ctx, [...jawTop, ...jawLow], false);
    neon(ctx, GLOW, 1.8, 0.75 * dim);

    // Body with the upper jaw: dark hide, a lit band along the back, pale belly.
    const outline = [...lipUp.slice().reverse(), ...[[-0.78, 2], [-0.62, 10]].map(([s, o]) => this.at(s, o)), ...run(-0.2, 10, (s) => this.at(s, along(BACK, Math.max(0, s)) + (s < 0 ? s * 10 : 0))), ...run(10, HINGE + 0.4, low)];
    fill(outline, lit(HIDE));
    fill([...run(HINGE + 0.4, 9.4, (s) => low(s, 0.96)), ...run(9.4, HINGE + 0.4, (s) => low(s, 0.3))], lit(PALE));
    fill([...run(-0.1, 9, (s) => top(s, 0.86)), ...run(9, 0.4, (s) => top(s, 0.5))], lit(BACK_LIT));
    this.pleats(ctx, (s, k) => low(s, lerp(0.36, 0.96, k)), HINGE + 0.3, 5.6);

    // Starlight on its flanks.
    ctx.strokeStyle = `rgba(150,226,255,${0.3 * dim})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const line of LINES) line.forEach(([s, v], i) => {
      const q = this.at(s, v * along(BACK, s));
      if (i) ctx.lineTo(q.x, q.y);
      else ctx.moveTo(q.x, q.y);
    });
    ctx.stroke();
    for (const o of SPOTS) {
      const q = this.at(o.s, o.v * (o.v > 0 ? along(BACK, o.s) : along(BELLY, o.s)));
      ctx.fillStyle = hexToRgba(o.warm ? '#ffd9a0' : '#bdf4ff', (0.45 + 0.4 * Math.sin(t * 2.4 + o.ph)) * dim);
      ctx.beginPath();
      ctx.arc(q.x, q.y, o.r, 0, TAU);
      ctx.fill();
    }

    // Small hooked back fin.
    fill([this.at(6.5, 38), this.at(7, 50), this.at(7.55, 56), this.at(7.4, 40), this.at(7.6, 28)], lit(BACK_LIT), false);
    curve(ctx, outline, false);
    neon(ctx, GLOW, 2.2, (0.8 + 0.12 * Math.sin(t * 3)) * dim);
    curve(ctx, [this.at(6.5, 38), this.at(7, 50), this.at(7.55, 56), this.at(7.4, 40), this.at(7.6, 28)], false);
    neon(ctx, GLOW, 1.4, 0.7 * dim);

    // Blowhole, glowing before it spouts.
    const bh = this.blowhole;
    ctx.fillStyle = DEEP;
    ctx.beginPath();
    ctx.ellipse(bh.x, bh.y, 9, 4, Math.atan2(this.body[3].fy, this.body[3].fx), 0, TAU);
    ctx.fill();
    if (this.mode === 'spout') {
      ctx.globalCompositeOperation = 'lighter';
      const r = 26 * this.blow + Math.sin(t * 30) * 3;
      ctx.drawImage(this.game.sprites.glow(SPRAY, 14), bh.x - r, bh.y - r, r * 2, r * 2);
      ctx.globalCompositeOperation = 'source-over';
    }

    this.paintEye(ctx, dim);
    this.paintFin(ctx, t, 3.3, -0.42, 1, lit('#223270'), GLOW, 0.8 * dim);
    for (const part of this.parts) this.paintBarnacle(ctx, part, t);
  }

  /** Grooves running back along the throat and belly. */
  pleats(ctx, point, from, to) {
    ctx.strokeStyle = 'rgba(16,26,66,0.6)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let j = 1; j < 6; j++) {
      const end = to - Math.abs(j - 3) * 0.35;
      for (let i = 0; i <= 8; i++) {
        const q = point(lerp(from, end, i / 8), j / 6);
        if (i) ctx.lineTo(q.x, q.y);
        else ctx.moveTo(q.x, q.y);
      }
    }
    ctx.stroke();
  }

  paintEye(ctx, dim) {
    const e = this.at(2.45, 9), p = this.game.player, a = Math.atan2(p.y - e.y, p.x - e.x), dead = this.state === 'retreat';
    ctx.fillStyle = DEEP;
    ctx.beginPath();
    ctx.ellipse(e.x, e.y, 10.5, 8, Math.atan2(this.body[2].fy, this.body[2].fx), 0, TAU);
    ctx.fill();
    ctx.fillStyle = dead ? '#5a6070' : '#ffd27a';
    ctx.beginPath();
    ctx.arc(e.x, e.y, 5.8, 0, TAU);
    ctx.fill();
    if (dead) return;
    ctx.fillStyle = '#1c0f08';
    ctx.beginPath();
    ctx.arc(e.x + Math.cos(a) * 2, e.y + Math.sin(a) * 2, 2.9, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(e.x - 1.6, e.y - 2.2, 1.3, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(e.x, e.y, 8.5, 0, TAU);
    neon(ctx, '#ffb27a', 1.1, 0.8 * dim);
  }

  /** A long flipper, rowing slowly. */
  paintFin(ctx, t, s, v, size, fill, edge, power) {
    const o = this.at(s, v * along(BELLY, s)), b = this.body[3];
    const a = 0.75 + Math.sin(this.swim * 0.6 + (size < 1 ? 1.4 : 0)) * 0.35, c = Math.cos(a), k = Math.sin(a);
    // Backwards along the body, swung down toward the belly by `a`.
    const pts = [[-12, 8], [20, 17], [58, 15], [92, 3], [104, -9], [70, -11], [30, -10], [-6, -10]].map(([px, py]) => {
      const lx = (px * c + py * k) * size, ly = (px * k - py * c) * size;
      return { x: o.x - b.fx * lx - b.ux * ly, y: o.y - b.fy * lx - b.uy * ly };
    });
    curve(ctx, pts);
    ctx.fillStyle = fill;
    ctx.fill();
    neon(ctx, edge, 1.6, power);
  }

  paintFlukes(ctx, t, fill) {
    const b = this.body[JOINTS - 1], sweep = Math.sin(this.swim - 7) * 9;
    for (const s of [1, -1]) {
      const spread = s > 0 ? 1 : 0.82;
      const pts = [[-10, 6], [10, 9], [26, 26], [44, 54 + sweep * s], [62, 66 + sweep * s], [58, 40], [48, 16], [40, 0], [-10, -2]].map(([lx, ly]) => ({
        x: b.x - b.fx * lx + b.ux * ly * s * spread, y: b.y - b.fy * lx + b.uy * ly * s * spread,
      }));
      curve(ctx, pts);
      ctx.fillStyle = fill;
      ctx.fill();
      neon(ctx, GLOW, 1.7, 0.7);
    }
  }

  /** A crusty gun turret of a barnacle: ridged cone with a hot vent. Shot off, only the stump is left. */
  paintBarnacle(ctx, part, t) {
    const p = this.partPos(part), i = Math.round(part.s), b = this.body[i], hot = part.flash > 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(b.uy, b.ux) + Math.PI / 2 + (part.v < 0 ? Math.PI : 0));
    if (!part.alive) {
      trace(ctx, [[-10, 6], [-7, 0], [-2, 3], [2, -1], [7, 1], [10, 6]]);
      ctx.fillStyle = '#4a4252';
      ctx.fill();
      ctx.restore();
      return;
    }
    trace(ctx, [[-13, 7], [-6, -8], [6, -8], [13, 7]]);
    ctx.fillStyle = hot ? '#ffffff' : '#8a7f92';
    ctx.fill();
    trace(ctx, [[0, 7], [1.5, -8], [6, -8], [13, 7]]);
    ctx.fillStyle = hot ? '#ffffff' : '#665c70';
    ctx.fill();
    ctx.strokeStyle = '#2c2636';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const k of [-0.6, -0.2, 0.2, 0.6]) {
      ctx.moveTo(k * 13, 6);
      ctx.lineTo(k * 6.5, -7);
    }
    ctx.stroke();
    trace(ctx, ngon(6, 6.5, 0, 0, -8).map(([x, y]) => [x, -8 + (y + 8) * 0.45]));
    ctx.fillStyle = '#ff7a3c';
    ctx.fill();
    neon(ctx, '#ffb27a', 1.2, 0.7 + 0.3 * Math.sin(t * 5 + part.s));
    if (part.hp < part.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(-11, -20, 22, 3);
      ctx.fillStyle = '#ffb27a';
      ctx.fillRect(-11, -20, (22 * part.hp) / part.maxHp, 3);
    }
    ctx.restore();
  }

  /** The arc of the coming leap, and where it breaks out. */
  drawLaser(ctx, t) {
    if (this.mode !== 'under' || this.leaps <= 0) return;
    const B = C.breach, { dir, x, air } = this.leap, y0 = this.ground(x), k = 1 - clamp(this.timer / B.warn, 0, 1);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const q = (i / 28) * air, px = x + dir * B.vx * q, py = y0 - B.vy * q + 0.5 * B.gravity * q * q;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.strokeStyle = hexToRgba(GLOW, 0.07 + 0.09 * k);
    ctx.lineWidth = 104; // as wide as its body
    ctx.stroke();
    ctx.setLineDash([14, 12]);
    ctx.lineDashOffset = -t * 160;
    ctx.strokeStyle = this.timer < 0.35 && Math.floor(t * 30) % 2 ? '#ffffff' : hexToRgba(GLOW, 0.45 + 0.45 * k);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }
}

/** Smooth curve through points: straight bits between midpoints, each corner rounded off. */
function curve(ctx, pts, close = true) {
  const n = pts.length, mid = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2];
  ctx.beginPath();
  if (close) {
    ctx.moveTo(...mid(pts[n - 1], pts[0]));
    for (let i = 0; i < n; i++) ctx.quadraticCurveTo(pts[i].x, pts[i].y, ...mid(pts[i], pts[(i + 1) % n]));
    ctx.closePath();
    return;
  }
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < n - 1; i++) ctx.quadraticCurveTo(pts[i].x, pts[i].y, ...mid(pts[i], pts[i + 1]));
  ctx.lineTo(pts[n - 1].x, pts[n - 1].y);
}

/** A hide colour flushed toward white while it's being hit. */
const HOT = { [HIDE]: '#5a6cb4', [PALE]: '#b4c8f4', [BACK_LIT]: '#7a90d8', '#223270': '#5a6cb4' };
const mixHot = (c) => HOT[c] || c;
