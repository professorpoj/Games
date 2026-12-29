// The Almighty Lobster of the Cosmic Void: the boss after wave 40. It lives in Game.mothership
// like the other big bosses.
//
// Nine sections (two claws, head, body, four tail rings and the tail fan) each wear their own
// plate of shell. A plate has to be broken off before the soft core under it can be hurt, and
// that core takes double damage. When every core has burst, it's beaten.
//
// Each attack comes from a part of it, so taking it apart takes them away too:
//   jab, swipe  the claws: a claw whose core bursts falls off
//   mist        the whiskers: gone with the head
//   eggs        the sack under the tail: fewer for every ring destroyed
//   drones      they live on the shell: only plates that are still on can launch them
//
// The body is physics: a mass on a spring with a tail of sprung joints that lags, curls and
// flicks as it moves, arms solved from shoulder to claw, and whiskers that are loose chains.
import { LOBSTER as C, GROUND_H } from './config.js';
import { addWreckage, throwChunks } from './debris.js';
import { neon, cached, limb, square } from './neon.js';
import { drawPiece, shardsOf, soft, bone, joint, VOID, EMBER, PLATE } from './lobsterart.js';
import { puff, layEgg, paintEgg } from './brood.js';
import { hatch, SHELL_DRONES } from './shelldrones.js';
import { TAU, rand, clamp, damp, lerp, choose, angleDiff, segDist2, hexToRgba } from './utils.js';

const K = C.size;
const RING = 44, RING_K = [1, 0.93, 0.84, 0.74];
const REST = [0.42, 0.62, 0.62, 0.62, 0.55]; // how far each tail joint curls under when relaxed (radians)
const PITCH = 2.82;                          // which way its body points: left, nose a little down
const UPPER = 100 * K, FORE = 100 * K, REACH = UPPER + FORE - 6;
const CLAW = 112 * K, CLAW_MID = 58 * K, CLAW_R = 24 * K;
const HAIRS = 15, HAIR = 21;                 // whisker links
// What each section is hit as: a capsule [x0, y0, x1, y1, radius] in its own frame.
const HIT = { body: [-30, -2, 28, 0, 45], head: [-14, -2, 42, -4, 26], tail: [0, -12, 0, 14, 27], fan: [10, 0, -34, 0, 24], claw: [20, 0, 90, 4, 24] };
const PLAN = ['jab', 'mist', 'drones', 'swipe', 'eggs', 'jab', 'drones', 'mist', 'swipe', 'eggs'];
const ORANGE = '#ffc24a';

const ease = (u) => u * u * (3 - 2 * u);

export class Lobster {
  constructor(game, visit) {
    this.game = game;
    this.visit = visit;
    this.name = 'ALMIGHTY LOBSTER';
    this.barColor = EMBER;
    this.labelColor = '#ffc9b8';
    this.rx = 190;
    this.ry = 150;
    this.t = 0;
    this.flash = 0;
    this.done = false;
    this.parts = []; // everything is hit through hits() and damage()
    const mul = 1 + (visit - 1) * C.hpPerVisit;
    const section = (kind, k = 1) => {
      const [shell, core] = C.hp[kind].map((h) => Math.round(h * mul));
      return { kind, k: K * k, state: 0, shell, shellMax: shell, core, coreMax: core, flash: 0, x: 0, y: 0, fx: -1, fy: 0, gone: false, caps: [] };
    };
    // Back to front, the order they're drawn in.
    this.fan = section('fan', 0.86);
    this.rings = RING_K.map((k) => section('tail', k));
    this.body = section('body');
    this.head = section('head');
    const arm = (near) => ({ near, claw: section('claw', near ? 1.08 : 0.94), x: 0, y: 0, vx: 0, vy: 0, ang: Math.PI, open: 0.2, elbow: { x: 0, y: 0 }, hang: 2 });
    this.arms = [arm(false), arm(true)];
    this.sections = [this.arms[0].claw, this.fan, ...this.rings.slice().reverse(), this.body, this.head, this.arms[1].claw];
    this.total = this.sections.reduce((s, q) => s + q.shell + q.core, 0);
    this.curl = REST.map((a) => ({ a, v: 0 }));
    this.whiskers = [0.5, 0.95].map((up) => ({ up, nodes: Array.from({ length: HAIRS }, () => ({ x: 0, y: 0, ox: 0, oy: 0 })) }));
    this.pitch = PITCH;
    this.squeeze = 0;      // extra curl it's holding
    this.nod = 0;
    this.lean = 0;         // how far forward it's throwing itself
    this.stiff = 1.7;
    this.glowSack = 0;
    this.clutch = 1;       // how full the sack is
    this.charge = 0;       // whisker glow
    this.rattle = 0;
    this.brood = [];
    this.step = 0;
    this.beatCd = 1;
    this.legSwing = 0;
    this.x = this.px = game.W + 330;
    this.y = this.py = this.homeY = 175;
    this.vx = -80;
    this.vy = 0;
    this.state = 'enter';
    this.begin('arrive');
    this.pose(0);
    for (const a of this.arms) this.home(a, true);
    for (const w of this.whiskers) {
      const b = this.root(w);
      w.nodes.forEach((n, i) => Object.assign(n, { x: b.x - i * HAIR, y: b.y, ox: b.x - i * HAIR, oy: b.y }));
    }
    this.pose(0);
    game.sfx.play('lobsterCall');
  }

  // ------------------------------------------------------------- geometry

  /** Put a section at (x, y) with its nose along `a`. */
  set(s, x, y, a) {
    s.x = x;
    s.y = y;
    s.fx = Math.cos(a);
    s.fy = Math.sin(a);
  }

  /** World point (lx, ly) of a section's own frame: nose along +x, belly along +y. */
  at(s, lx, ly) {
    return { x: s.x + s.k * (s.fx * lx + s.fy * ly), y: s.y + s.k * (s.fy * lx - s.fx * ly) };
  }

  shoulder(arm) {
    return arm.near ? this.at(this.body, 34, 26) : this.at(this.body, 44, 8);
  }

  root(w) {
    return this.at(this.head, w.up > 0.7 ? 34 : 42, -18);
  }

  get target() {
    // Homing weapons go for a bare core first, then the most worn plate.
    let best = null, low = Infinity;
    for (const s of this.sections) {
      if (s.state === 2) continue;
      const v = s.state === 1 ? s.core / s.coreMax - 10 : s.shell / s.shellMax;
      if (v < low) {
        low = v;
        best = s;
      }
    }
    const c = (best || this.body).caps[0];
    return { x: (c[0] + c[2]) / 2, y: (c[1] + c[3]) / 2 };
  }

  get meter() {
    let left = 0, plates = 0;
    for (const s of this.sections) {
      left += (s.state === 0 ? s.shell : 0) + (s.state < 2 ? s.core : 0);
      if (s.state === 0) plates++;
    }
    const name = this.visit > 1 ? `${this.name} MK ${this.visit}` : this.name;
    return { fill: left / this.total, label: plates ? `${name} · SHELL LEFT ${plates}` : `${name} · ALL SHELL GONE` };
  }

  alive(kind) {
    return this.sections.filter((s) => s.kind === kind && s.state < 2);
  }

  get lost() {
    return this.sections.reduce((n, s) => n + (s.state === 2 ? 1 : 0), 0);
  }

  /**
   * Is anything solid here? Weapons go straight through a burnt-out husk to whatever is still
   * alive behind it, but a ship can't (`shrink` under 1 is a ship asking).
   */
  hits(x, y, r, shrink = 1) {
    const [x0, y0, x1, y1] = this.box;
    if (x + r < x0 || x - r > x1 || y + r < y0 || y - r > y1) return false;
    for (const s of this.sections) {
      if (s.gone || (s.state === 2 && shrink === 1)) continue;
      for (const c of s.caps) if (segDist2(x, y, c[0], c[1], c[2], c[3]) < (c[4] * shrink + r) ** 2) return true;
    }
    return false;
  }

  /** Distance from a point to a section's surface (0 inside). */
  gap(s, x, y) {
    let d = Infinity;
    for (const c of s.caps) d = Math.min(d, Math.sqrt(segDist2(x, y, c[0], c[1], c[2], c[3])) - c[4]);
    return d;
  }

  distTo(x, y) {
    return Math.max(0, Math.min(...this.sections.filter((s) => s.state < 2).map((s) => this.gap(s, x, y))));
  }

  partPos() {
    return this.body;
  }

  partAt() {
    return null;
  }

  // ------------------------------------------------------------- taking damage

  damage(d, hx, hy, quiet = false) {
    if (this.state !== 'fight') return;
    let best = null, near = Infinity;
    for (const s of this.sections) {
      if (s.state === 2) continue;
      const q = this.gap(s, hx, hy);
      if (q < near) {
        near = q;
        best = s;
      }
    }
    if (best) this.hurt(best, d, hx, hy, quiet);
  }

  damagePart() {}

  /** Blasts wash over every section in reach, on top of the direct hit. */
  blastParts(x, y, R, dmg, flat = false) {
    if (this.state !== 'fight') return;
    for (const s of this.sections.slice()) {
      if (s.state === 2) continue;
      const d = Math.max(0, this.gap(s, x, y));
      if (d < R) this.hurt(s, dmg * C.splash * (flat ? 1 : 1 - d / R), s.x, s.y, true);
    }
  }

  hurt(s, d, hx, hy, quiet) {
    if (this.state !== 'fight') return;
    const g = this.game, P = g.particles;
    if (s.state === 2) return;
    s.flash = quiet ? Math.max(s.flash, 0.025) : 0.05;
    if (s.state === 0) {
      s.shell -= d;
      if (!quiet) {
        P.hit(hx, hy, '#ffb08a');
        g.sfx.play('strike', 'shell');
      }
      if (s.shell <= 0) this.crack(s);
      return;
    }
    s.core -= d * C.coreMul;
    if (!quiet) {
      P.hit(hx, hy, VOID);
      g.sfx.play('splat');
    } else if (Math.random() < 0.15) P.add('glow', hx, hy, rand(-40, 40), rand(-40, 40), 0.3, rand(6, 14), VOID);
    if (s.core <= 0) this.burst(s);
  }

  /** A plate gives way: it comes off in tumbling shards and the core is bare. */
  crack(s) {
    const g = this.game, P = g.particles;
    s.state = 1;
    s.flash = 0.2;
    this.shed(s, 3, 'shell2');
    const c = this.at(s, s.kind === 'claw' ? 50 : 0, 0);
    P.explosion(c.x, c.y, EMBER, 1.5);
    P.ring(c.x, c.y, VOID, 10, 90, 0.4, 4);
    P.text(c.x, c.y - 44, 'SHELL BROKEN', '#ffc9b8', 14);
    g.shake = Math.max(g.shake, 9);
    g.sfx.play('shellCrack');
    if (g.player.alive) g.addScore(C.score.shell, c.x, c.y);
    this.flinch(s, 1);
    // Something was living on it.
    if (this.flying() < this.tier(C.drones.airborne) && g.player.alive) this.launch(s);
  }

  /** A core is finished. Claws and the tail fan drop off, the rest burns out to a husk. */
  burst(s) {
    const g = this.game, P = g.particles, c = this.at(s, s.kind === 'claw' ? 50 : 0, 0);
    s.state = 2;
    s.core = 0;
    P.explosion(c.x, c.y, VOID, 2.4);
    for (let i = 0; i < 26; i++) {
      const a = rand(TAU), v = rand(40, 300);
      P.add('glow', c.x, c.y, Math.cos(a) * v, Math.sin(a) * v, rand(0.4, 1), rand(4, 11), choose([VOID, '#ff6ad5', '#ffffff']));
    }
    P.ring(c.x, c.y, '#ff6ad5', 8, 130, 0.5, 5);
    P.text(c.x, c.y - 44, 'CORE DESTROYED', VOID, 16);
    g.shake = Math.max(g.shake, 14);
    g.flash = Math.max(g.flash, 0.1);
    g.sfx.play('bigExplode');
    g.sfx.play('lobsterCall', 1);
    if (g.player.alive) g.addScore(C.score.core, c.x, c.y);
    this.flinch(s, 1.8);
    if (s.kind === 'claw' || s.kind === 'fan') {
      this.shed(s, 1, 'husk');
      s.gone = true;
    }
    if (this.sections.every((q) => q.state === 2)) this.defeat();
  }

  /** Throw the visible piece off as wreckage, in one piece or split into shards. */
  shed(s, n, look) {
    const a = Math.atan2(s.fy, s.fx), k = s.k;
    const pieces = s.kind === 'claw' ? ['claw', 'finger'] : [s.kind];
    for (const kind of pieces) {
      for (const sh of shardsOf(kind, kind === 'finger' ? 1 : n)) {
        const p = kind === 'finger' ? this.at(s, 56 + sh.x, -20 + sh.y) : this.at(s, sh.x, sh.y);
        addWreckage(this.game, {
          shape: 'rod', len: sh.len * k, thick: sh.thick * k, stone: true, x: p.x, y: p.y, a, av: rand(-7, 7), t: 0, rest: false, life: 8,
          vx: this.vx * 0.5 + (p.x - this.x) * 0.8 + rand(-160, 60), vy: this.vy * 0.5 - rand(120, 330),
          draw: (ctx) => {
            ctx.scale(k, -k); // its frame is a mirror image, see at()
            ctx.translate(-sh.x, -sh.y);
            if (n > 1) {
              ctx.beginPath();
              sh.clip.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
              ctx.clip();
            }
            drawPiece(ctx, kind, look);
          },
        });
      }
    }
  }

  /** The blow rocks the body, whips the tail, and spoils whatever that part was doing. */
  flinch(s, hard) {
    // However many pieces go at once, it only gets knocked back so far.
    this.vx = Math.min(Math.max(this.vx, 240), this.vx + 130 * hard);
    this.vy = clamp(this.vy + clamp((this.y - s.y) * 0.6, -60, 60) * hard, -160, 160);
    for (const j of this.curl) j.v = Math.min(9, j.v + rand(3, 6) * hard);
    const arm = this.arms.find((a) => a.claw === s);
    if ((arm && this.arm === arm) || (this.mode === 'mist' && s === this.head)) this.begin('calm', 1.1);
  }

  // ------------------------------------------------------------- the fight

  tier(row) {
    return row[Math.min(this.visit, row.length) - 1];
  }

  begin(mode, wait = 0) {
    this.struck = false; // a claw is on its way
    this.mode = mode;
    this.on = 0;     // time spent in this mode
    this.wait = wait;
    this.arm = null; // the arm that's attacking
    this.path = this.aim = null;
    this.hush = false;
  }

  update(dt) {
    const g = this.game;
    this.px = this.x;
    this.py = this.y;
    this.t += dt;
    for (const s of this.sections) s.flash = Math.max(0, s.flash - dt);
    if (this.state === 'retreat') return this.collapse(dt);
    this.on += dt;
    this.lean += (0 - this.lean) * damp(2.4, dt); // each attack sets its own while it lasts
    this.squeeze += (0 - this.squeeze) * damp(3, dt);
    this.charge = Math.max(0, this.charge - dt * 1.6);
    this.glowSack = Math.max(0, this.glowSack - dt * 1.5);
    this.rattle = Math.max(0, this.rattle - dt * 2);
    this.clutch = Math.min(1, this.clutch + dt / 6);
    this.stiff = 1.7;
    this[this.mode](dt, g, g.player);
    this.swim(dt);
    this.pose(dt);
    for (const a of this.arms) if (a !== this.arm && !a.claw.gone) this.home(a, false, dt);
    this.whip(dt);
    this.stir(dt);
  }

  /** A heavy body on a spring: it drifts to its spot, and the tail feels every shove. */
  swim(dt) {
    const g = this.game, w = this.stiff, p = g.player, mid = 185;
    if (!this.hush) this.homeY = clamp(mid + (p.y - (g.H - GROUND_H) / 2) * 0.35 + Math.sin(this.t * 0.9) * 24, 112, g.H - GROUND_H - 246);
    const tx = g.W * C.home + Math.sin(this.t * 0.6) * 16 - this.lean;
    this.ax = clamp(w * w * (tx - this.x) - 1.7 * w * this.vx, -2600, 2600);
    this.ay = clamp(w * w * (this.homeY - this.y) - 1.7 * w * this.vy, -2600, 2600);
    this.vx += this.ax * dt;
    this.vy += this.ay * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.pitch += (PITCH - clamp(this.vx * 0.0006, -0.16, 0.16) - clamp(this.vy * 0.0009, -0.12, 0.12) - this.pitch) * damp(5, dt);
    // Every so often a flick of the tail pushes it back and up, the way a lobster swims.
    if ((this.beatCd -= dt) <= 0) {
      this.beatCd = rand(1.7, 2.6);
      this.curl.forEach((j, i) => (j.v += 2.2 + i * 0.7));
      this.vx += 45;
      this.vy -= 34;
    }
    this.legSwing += (clamp(this.vx * 0.05, -14, 14) - this.legSwing) * damp(4, dt);
  }

  /** Work out where every section is, from the body outwards. */
  pose(dt) {
    const b = this.body, jx = this.rattle > 0 ? rand(-2, 2) * this.rattle : 0;
    this.set(b, this.x + jx, this.y, this.pitch);
    // Tail: sprung joints. What shoves the body one way swings them the other.
    let p = this.at(b, -54, 0), a = this.pitch + Math.PI;
    this.curl.forEach((j, i) => {
      const n = a + j.a + Math.PI / 2, shove = -((this.ax || 0) * Math.cos(n) + (this.ay || 0) * Math.sin(n)) * 0.011;
      j.v += ((REST[i] + this.squeeze * 0.24 + Math.sin(this.t * 1.7 - i * 0.7) * 0.05 - j.a) * 62 - j.v * 6.5 + shove) * dt;
      j.a = clamp(j.a + j.v * dt, -0.25, 1.15);
      a += j.a;
      const s = this.rings[i] || this.fan, len = i < 4 ? RING * s.k : 58 * s.k;
      this.set(s, p.x + Math.cos(a) * len * 0.5, p.y + Math.sin(a) * len * 0.5, a + Math.PI);
      p = { x: p.x + Math.cos(a) * len, y: p.y + Math.sin(a) * len };
    });
    const neck = this.at(b, 54, 4), h = this.pitch + this.nod;
    this.set(this.head, neck.x + Math.cos(h) * 28 * K, neck.y + Math.sin(h) * 28 * K, h);
    const player = this.game.player;
    this.nod += (clamp(angleDiff(this.pitch, Math.atan2(player.y - this.head.y, player.x - this.head.x)), -0.2, 0.2) - this.nod) * damp(2, dt);
    for (const arm of this.arms) {
      if (arm.claw.gone) {
        // Only a stump: it dangles from the shoulder.
        const s = this.shoulder(arm);
        arm.hang += (1.9 + Math.sin(this.t * 2 + (arm.near ? 1 : 0)) * 0.12 - clamp(this.vx * 0.002, -0.4, 0.4) - arm.hang) * damp(4, dt);
        arm.elbow = { x: s.x + Math.cos(arm.hang) * UPPER * 0.6, y: s.y + Math.sin(arm.hang) * UPPER * 0.6 };
        continue;
      }
      this.reach(arm);
      this.set(arm.claw, arm.x, arm.y, arm.ang);
    }
    this.measure();
  }

  /** Shoulder to claw: find the elbow, and pull the claw back in if the arm can't get that far. */
  reach(arm) {
    const s = this.shoulder(arm), dx = arm.x - s.x, dy = arm.y - s.y, d = Math.hypot(dx, dy) || 1;
    const k = clamp(d, 50 * K, REACH), base = Math.atan2(dy, dx);
    if (k !== d) {
      arm.x = s.x + (dx / d) * k;
      arm.y = s.y + (dy / d) * k;
    }
    const bend = Math.acos(clamp((UPPER * UPPER + k * k - FORE * FORE) / (2 * UPPER * k), -1, 1)) * (arm.near ? -1 : 1);
    arm.elbow = { x: s.x + Math.cos(base + bend) * UPPER, y: s.y + Math.sin(base + bend) * UPPER };
  }

  /** The solid shapes this step, and the box round all of them. */
  measure() {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const add = (list, p, q, r) => {
      list.push([p.x, p.y, q.x, q.y, r]);
      x0 = Math.min(x0, p.x - r, q.x - r);
      x1 = Math.max(x1, p.x + r, q.x + r);
      y0 = Math.min(y0, p.y - r, q.y - r);
      y1 = Math.max(y1, p.y + r, q.y + r);
    };
    for (const s of this.sections) {
      s.caps.length = 0;
      const [ax, ay, bx, by, r] = HIT[s.kind];
      add(s.caps, this.at(s, ax, ay), this.at(s, bx, by), r * s.k * (s.state === 2 ? 0.5 : s.state === 1 ? 0.9 : 1));
    }
    for (const a of this.arms) if (!a.claw.gone) add(a.claw.caps, a.elbow, a, 8 * K);
    this.box = [x0, y0, x1, y1];
  }

  /** Move a claw by spring toward a point, turning and opening on the way. */
  drive(arm, tx, ty, w, dt, ang, open) {
    arm.vx += (w * w * (tx - arm.x) - 1.7 * w * arm.vx) * dt;
    arm.vy += (w * w * (ty - arm.y) - 1.7 * w * arm.vy) * dt;
    arm.x += arm.vx * dt;
    arm.y += arm.vy * dt;
    arm.ang += angleDiff(arm.ang, ang) * damp(9, dt);
    arm.open += (open - arm.open) * damp(10, dt);
  }

  /** At ease: held out in front, one high and one low, flexing. */
  home(arm, now, dt = 0) {
    const n = arm.near, t = this.t, p = this.game.player;
    const x = this.x + (n ? -212 : -226) + Math.sin(t * 1.3 + (n ? 0 : 2)) * 12;
    const y = this.y + (n ? 104 : -72) + Math.sin(t * 1.1 + (n ? 1 : 0)) * 14;
    const ang = Math.PI + clamp(angleDiff(Math.PI, Math.atan2(p.y - y, p.x - x)), -0.45, 0.45) + (n ? -0.12 : 0.16);
    if (now) return void Object.assign(arm, { x, y, ang });
    this.drive(arm, x, y, 5, dt, ang, 0.35 + 0.3 * Math.sin(t * 1.9 + (n ? 0 : 1.5)));
  }

  arrive(dt, g) {
    if (this.x < g.W - 70) this.state = 'fight';
    if (this.on > 2.6) this.begin('calm', 0.8);
  }

  calm(dt, g, p) {
    if (this.on < this.wait || !p.alive || p.entry > 0) return;
    for (let i = 0; i < PLAN.length; i++) {
      const next = PLAN[this.step++ % PLAN.length];
      if (this.start(next)) return;
    }
    this.start('eggs');
  }

  /** Back to calm for a moment, a shorter one the more of it is gone. */
  rest() {
    const fury = lerp(1, C.rage, this.lost / 9) * (1 + (this.visit - 1) * 0.12);
    this.begin('calm', C.calm / fury);
  }

  start(mode) {
    const g = this.game;
    if (mode === 'jab' || mode === 'swipe') {
      const able = this.arms.filter((a) => a.claw.state < 2);
      if (!able.length) return false;
      this.begin(mode);
      // The lighter far claw prefers to jab, the big near one to swipe.
      this.arm = able.find((a) => a.near === (mode === 'swipe') && Math.random() < 0.7) || choose(able);
      this.again = this.visit > 1 && able.length > 1;
      this.down = Math.random() < 0.5;
      g.sfx.play('clawWind');
      return true;
    }
    if (mode === 'mist' && this.head.state === 2) return false;
    if (mode === 'drones' && (!this.sections.some((s) => s.state === 0) || this.flying() >= this.tier(C.drones.airborne))) return false;
    this.begin(mode);
    this.count = 0;
    g.sfx.play(mode === 'mist' ? 'mist' : mode === 'eggs' ? 'eggCharge' : 'rumble');
    return true;
  }

  // --- claws

  /** Cock the claw back, throw the whole body in behind it, punch along the line it showed you. */
  jab(dt, g, p) {
    const J = C.jab, a = this.arm, on = this.on, s = this.shoulder(a), hit = J.warn + J.strike;
    if (on < J.warn) {
      this.lean = lerp(this.lean, C.lunge, damp(7, dt));
      this.stiff = 4.5;
      if (!this.aim || on < J.warn - J.lock) this.aim = { x: p.x, y: p.y };
      else this.hush = true;
      const dir = Math.atan2(this.aim.y - s.y, this.aim.x - s.x);
      this.drive(a, s.x + Math.cos(dir) * 88 * K, s.y + Math.sin(dir) * 88 * K, 11, dt, dir, 1);
      this.path = this.punch(a, s);
      return;
    }
    this.hush = true;
    this.lean = C.lunge;
    this.stiff = 4.5;
    const q = this.path;
    if (on < hit) {
      if (!this.struck) {
        this.struck = true;
        g.sfx.play('whoosh');
      }
      const u = 1 - (1 - clamp((on - J.warn) / J.strike, 0, 1)) ** 3;
      this.carry(a, lerp(q.x0, q.x1, u), lerp(q.y0, q.y1, u), dt);
      a.ang = q.dir;
      a.open = 1;
      return;
    }
    if (this.struck) {
      // It snaps shut on nothing (or on you).
      this.struck = false;
      const c = this.at(a.claw, 100, 0);
      g.sfx.play('clawSnap');
      g.shake = Math.max(g.shake, 6);
      g.particles.ring(c.x, c.y, '#ffffff', 6, 62, 0.25, 4);
      for (let i = 0; i < 14; i++) g.particles.add('spark', c.x, c.y, rand(-340, 160), rand(-260, 260), rand(0.15, 0.4), 2, i % 2 ? VOID : '#ffd9b0');
    }
    a.vx = a.vy = 0;
    a.open = Math.max(0, a.open - dt * 16);
    if (on < hit + J.hold) return;
    this.next(on - hit - J.hold, J.back);
  }

  /** After a claw attack: from Mk 2 the other claw follows straight on. */
  next(on, back) {
    const other = this.arms.find((x) => x !== this.arm);
    if (this.again && other.claw.state < 2) {
      const mode = this.mode;
      this.begin(mode);
      this.arm = other;
      this.again = false;
      this.down = !this.down;
      return;
    }
    if (on > back * 0.4) this.rest();
  }

  /** Straight from where the claw is through where you were, as far as the arm goes. */
  punch(a, s) {
    const dir = Math.atan2(this.aim.y - a.y, this.aim.x - a.x), c = Math.cos(dir), k = Math.sin(dir);
    const want = Math.max(70, Math.hypot(this.aim.x - a.x, this.aim.y - a.y) - CLAW_MID);
    let len = 0;
    while (len < want && Math.hypot(a.x + c * (len + 6) - s.x, a.y + k * (len + 6) - s.y) < REACH) len += 6;
    return { x0: a.x, y0: a.y, x1: a.x + c * len, y1: a.y + k * len, dir };
  }

  /** Move the claw itself (no spring), keeping the speed it's going at. */
  carry(a, x, y, dt) {
    a.vx = (x - a.x) / dt;
    a.vy = (y - a.y) / dt;
    a.x = x;
    a.y = y;
  }

  /** Raise the claw out to one side, then rake it all the way through the arc in front. */
  swipe(dt, g) {
    const S = C.swipe, a = this.arm, on = this.on, s = this.shoulder(a), R = REACH * 0.97;
    const [t0, t1] = this.down ? S.arc : [S.arc[1], S.arc[0]];
    const swing = (u) => Math.PI + lerp(t0, t1, u); // up is +, because y points down
    this.lean = lerp(this.lean, C.lunge * 0.8, damp(5, dt));
    this.stiff = 3.6;
    if (on > S.warn - 0.5) this.hush = true;
    if (on < S.warn) {
      const q = swing(-0.06);
      this.drive(a, s.x + Math.cos(q) * R, s.y + Math.sin(q) * R, 8, dt, q, 0.9);
      return;
    }
    const u = clamp((on - S.warn) / S.time, 0, 1);
    if (u < 1) {
      if (!this.struck) {
        this.struck = true;
        g.sfx.play('whoosh', 1);
      }
      const q = swing(ease(u));
      this.carry(a, s.x + Math.cos(q) * R, s.y + Math.sin(q) * R, dt);
      a.ang = q + (t1 > t0 ? -0.12 : 0.12); // the claw trails a little behind the arm
      a.open = 0.9 - 0.7 * u;
      const tip = this.at(a.claw, 100, 0);
      if (Math.random() < 0.8) g.particles.add('glow', tip.x, tip.y, a.vx * 0.05, a.vy * 0.05, 0.3, rand(8, 16), choose([EMBER, '#ff6ad5']));
      return;
    }
    this.struck = false;
    this.next(on - S.warn - S.time, S.back);
  }

  /** A claw going past drags the mist along with it. */
  stir(dt) {
    const a = this.arm;
    if (!a || !this.struck) return;
    const c = this.at(a.claw, 60, 0);
    for (const b of this.game.eBullets.list) {
      if (b.dead || b.kind !== 'mist') continue;
      const d = Math.hypot(b.x - c.x, b.y - c.y);
      if (d > 130) continue;
      b.vx += a.vx * 5 * dt * (1 - d / 130);
      b.vy += a.vy * 5 * dt * (1 - d / 130);
    }
  }

  // --- whiskers

  /** Loose chains: the root is held, the rest trails in the wind and keeps its own momentum. */
  whip(dt) {
    if (this.head.state === 2) return;
    const lash = this.mode === 'mist' ? Math.min(1, this.on / C.mist.warn) : 0;
    for (const w of this.whiskers) {
      const r = this.root(w), n = w.nodes, high = w.up > 0.7;
      const dir = this.pitch + w.up + Math.sin(this.t * (1.2 + lash * 5.6) + (high ? 1.7 : 0)) * (0.14 + 0.62 * lash);
      for (let i = 0; i < HAIRS; i++) {
        const q = n[i], vx = (q.x - q.ox) * (1 - 2.6 * dt), vy = (q.y - q.oy) * (1 - 2.6 * dt);
        q.ox = q.x;
        q.oy = q.y;
        q.x += vx + (-520 + Math.sin(this.t * 2 + i * 0.5) * 120) * dt * dt;
        q.y += vy + (60 + Math.cos(this.t * 1.6 + i * 0.5 + w.up) * 160) * dt * dt;
      }
      Object.assign(n[0], r);
      n[1].x = r.x + Math.cos(dir) * HAIR;
      n[1].y = r.y + Math.sin(dir) * HAIR;
      for (let i = 2; i < HAIRS; i++) {
        // Springy at the root, floppy at the tip.
        const a = n[i - 1], b = n[i - 2], q = n[i], k = 0.18 + 0.32 * (1 - i / HAIRS) ** 1.5;
        q.x += (2 * a.x - b.x - q.x) * k;
        q.y += (2 * a.y - b.y - q.y) * k;
        const dx = q.x - a.x, dy = q.y - a.y, d = Math.hypot(dx, dy) || 1;
        q.x = a.x + (dx / d) * HAIR;
        q.y = a.y + (dy / d) * HAIR;
      }
    }
  }

  /** The whiskers light up and thrash, flinging puffs of plasma mist off their outer half. */
  mist(dt, g) {
    const M = C.mist, on = this.on - M.warn;
    this.charge = clamp(this.on / M.warn, 0, 1);
    for (const w of this.whiskers) {
      if (Math.random() > 0.5) continue;
      const q = w.nodes[Math.floor(rand(4, HAIRS))];
      g.particles.add('glow', q.x, q.y, rand(-30, 30), rand(-30, 30), 0.4, rand(3, 8), choose(['#ff4fd8', '#7a5cff', '#4fd8ff']));
    }
    if (on < 0) return;
    const puffs = M.puffs + (this.visit - 1) * M.perVisit;
    while (this.count < Math.min(puffs, (on / M.time) * puffs)) {
      this.count++;
      if (g.eBullets.list.filter((b) => !b.dead && b.kind === 'mist').length >= M.max) break;
      const w = this.whiskers[this.count % 2], q = w.nodes[Math.floor(rand(HAIRS * 0.5, HAIRS))];
      // It leaves with the speed of the bit of whisker it was on.
      const vx = clamp((q.x - q.ox) / dt, -420, 420), vy = clamp((q.y - q.oy) / dt, -420, 420);
      puff(g, q.x, clamp(q.y, 20, g.H - GROUND_H - 30), vx * 0.6 - rand(60, 420), vy * 0.6 + rand(-120, 200));
      g.sfx.play('mist', 1);
    }
    if (on > M.time) this.rest();
  }

  // --- eggs

  /** Points inside the sack, one per live tail ring. */
  nest() {
    return this.rings.filter((s) => s.state < 2).map((s) => this.at(s, 0, 40));
  }

  /** Curls up tight round its sack, then snaps the tail open and lets the clutch fly. */
  eggs(dt, g, p) {
    const E = C.eggs;
    if (this.on < E.warn) {
      this.glowSack = this.on / E.warn;
      this.squeeze = lerp(this.squeeze, 1, damp(5, dt));
      return;
    }
    if (!this.count) {
      this.count = 1;
      const nest = this.nest(), n = Math.max(E.least, Math.round((E.count + (this.visit - 1) * E.perVisit) * ((1 + nest.length) / 5)));
      const spots = [{ x: clamp(p.x + rand(-40, 40), 50, g.W * 0.47), y: clamp(p.y + rand(-40, 40), 50, g.H - GROUND_H - 40) }];
      for (let i = 0; i < 90 && spots.length < n; i++) {
        const s = { x: rand(50, g.W * 0.47), y: rand(50, g.H - GROUND_H - 40) };
        if (spots.every((o) => Math.hypot(o.x - s.x, o.y - s.y) > E.gap)) spots.push(s);
      }
      spots.forEach((s, i) => {
        const at = nest.length ? choose(nest) : this.at(this.body, -30, 40);
        layEgg(g, at.x, at.y, s.x, s.y, lerp(...E.fuse, spots.length > 1 ? i / (spots.length - 1) : 0));
        for (let k = 0; k < 5; k++) g.particles.add('glow', at.x, at.y, (s.x - at.x) * rand(0.3, 0.9), (s.y - at.y) * rand(0.3, 0.9), rand(0.3, 0.6), rand(3, 8), ORANGE);
      });
      this.clutch = 0;
      this.squeeze = -1;
      for (const j of this.curl) j.v -= 7;
      this.vx += 120; // equal and opposite
      g.sfx.play('eggLay');
    }
    if (this.on > E.warn + 0.7) this.rest();
  }

  // --- shell drones

  flying() {
    this.brood = this.brood.filter((e) => !e.dead);
    return this.brood.length;
  }

  /** The things living on its shell shake loose and lift off. */
  drones(dt, g) {
    const D = C.drones, on = this.on - D.warn, n = this.tier(D.launch);
    this.rattle = 1;
    if (on > this.count * D.gap && this.count < n) {
      this.count++;
      const plated = this.sections.filter((s) => s.state === 0);
      if (plated.length && this.flying() < this.tier(D.airborne) && g.player.alive) this.launch(choose(plated));
    }
    if (on > n * D.gap + 0.3) this.rest();
  }

  launch(s) {
    const g = this.game, o = this.at(s, s.kind === 'claw' ? 40 : 0, s.kind === 'claw' ? 0 : -34), dx = o.x - this.x, dy = o.y - this.y, d = Math.hypot(dx, dy) || 1;
    this.kinds = (this.kinds || 0) + 1;
    const type = SHELL_DRONES[(this.kinds + Math.floor(rand(2))) % 3];
    this.brood.push(hatch(g, type, o.x, o.y, (dx / d) * 170 - 130, (dy / d) * 190));
    g.particles.explosion(o.x, o.y, '#c9bcd6', 0.6);
    for (let i = 0; i < 5; i++) g.particles.add('debris', o.x, o.y, rand(-160, 60), rand(-180, 60), rand(0.4, 0.8), rand(2, 4), '#8f80a2');
    g.sfx.play('shellPop');
  }

  // ------------------------------------------------------------- the end

  defeat() {
    const g = this.game, bonus = C.bonus * this.visit;
    this.state = 'retreat'; // the shared name for "beaten, on its way out"
    this.on = 0;
    this.arm = this.path = null;
    if (g.player.alive) g.score += bonus;
    g.showBanner('SWALLOWED BY THE VOID', `BONUS +${bonus}`);
    g.sfx.play('victory');
    g.flash = 0.35;
    g.shake = 20;
    g.sfx.play('bigExplode');
    g.sfx.play('voidCollapse');
    g.dropBossLoot(clamp(this.x - 260, 120, g.W * 0.6), clamp(this.y + 20, 120, g.H - 190), this.visit + 1);
    this.dropDrones();
    throwChunks(g, this.x, this.y, 6, { color: '#a02a44', size: 17 });
    // The void it came from opens in the middle of it. Everything still hanging together lets go.
    this.hole = { x: this.x, y: this.y + 10, r: 0 };
    for (const s of this.sections) {
      if (s.gone) continue;
      const dx = s.x - this.hole.x, dy = s.y - this.hole.y, d = Math.hypot(dx, dy) || 1, v = rand(120, 190);
      s.v = { x: (dx / d) * 120 - (dy / d) * v, y: (dy / d) * 120 + (dx / d) * v, a: Math.atan2(s.fy, s.fx), w: rand(-3, 3), k: s.k };
    }
  }

  dropDrones() {
    for (const e of this.brood) {
      if (e.dead) continue;
      e.dead = true;
      this.game.particles.explosion(e.x, e.y, e.def.color, 0.9);
    }
  }

  /** A black hole: the pieces swing round it, lose speed, and go in one by one. */
  collapse(dt) {
    const g = this.game, h = this.hole, P = g.particles, on = (this.on += dt), left = C.voidTime - on;
    h.r = 46 * ease(clamp(on / 0.8, 0, 1)) * ease(clamp(left / 0.35, 0, 1));
    const pull = C.voidPull * (0.4 + on * 0.7);
    for (const s of this.sections) {
      if (s.gone) continue;
      const v = s.v, dx = h.x - s.x, dy = h.y - s.y, d = Math.hypot(dx, dy) || 1, f = pull / (d * d + 3600);
      v.x += ((dx / d) * f - v.x * 0.9) * dt;
      v.y += ((dy / d) * f - v.y * 0.9) * dt;
      v.a += (v.w += Math.sign(v.w) * dt * 3) * dt;
      s.k = v.k * clamp(d / 90, 0.12, 1); // stretched thin on the way in
      this.set(s, s.x + v.x * dt, s.y + v.y * dt, v.a);
      if (on > 0.7 && (d < h.r * 0.75 || left < 0.4)) {
        s.gone = true;
        P.ring(h.x, h.y, '#ff6ad5', h.r, h.r + 60, 0.3, 4);
        for (let i = 0; i < 14; i++) P.add('spark', h.x, h.y, rand(-260, 260), rand(-260, 260), rand(0.2, 0.5), 2, i % 2 ? VOID : EMBER);
        g.shake = Math.max(g.shake, 7);
        g.sfx.play('splat');
      }
    }
    for (let i = 0; i < 3 && left > 0.4; i++) {
      // Starlight spiralling in.
      const a = rand(TAU), d = rand(90, 260), sp = rand(200, 420);
      P.add('spark', h.x + Math.cos(a) * d, h.y + Math.sin(a) * d, -Math.cos(a) * sp - Math.sin(a) * sp * 0.7, -Math.sin(a) * sp + Math.cos(a) * sp * 0.7, rand(0.25, 0.5), rand(1, 2.4), choose([VOID, '#ff6ad5', '#ffffff', ORANGE]));
    }
    if (left > 0) return;
    g.air.implode(h.x, h.y, 230); // the hole it leaves in the air slams shut
    P.ring(h.x, h.y, '#ffffff', 10, 320, 0.5, 6);
    P.add('glow', h.x, h.y, 0, 0, 0.5, 90, '#ff6ad5');
    g.flash = Math.max(g.flash, 0.25);
    g.shake = Math.max(g.shake, 14);
    g.sfx.play('bigExplode');
    this.done = true;
  }

  /** Wiped out by a NUKE: no bonus, no drops. */
  annihilate() {
    this.sections.forEach((s, i) => s.gone || this.game.particles.explosion(s.x, s.y, i % 2 ? VOID : EMBER, 2));
    this.dropDrones();
    this.done = true;
  }

  // ------------------------------------------------------------- drawing

  draw(ctx, x, y, t) {
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    if (this.state === 'retreat') {
      this.paintHole(ctx, t, false);
      for (const s of this.sections) if (!s.gone) this.paintSection(ctx, s, t);
      this.paintHole(ctx, t, true);
      return ctx.restore();
    }
    ctx.translate(x - this.x, y - this.y);
    const [far, near] = this.arms;
    this.paintArm(ctx, far, t);
    this.paintLegs(ctx, t, 1);
    this.paintSack(ctx, t);
    this.paintSection(ctx, this.fan, t);
    for (let i = 3; i >= 0; i--) this.paintSection(ctx, this.rings[i], t);
    this.paintLegs(ctx, t, 0);
    this.paintWhiskers(ctx, t);
    this.paintSection(ctx, this.head, t);
    this.paintFace(ctx, t);
    this.paintSection(ctx, this.body, t);
    this.paintArm(ctx, near, t);
    ctx.restore();
  }

  paintSection(ctx, s, t, arm = null) {
    if (s.gone) return;
    const hot = s.flash > 0, wear = s.shell / s.shellMax;
    const look = s.state === 2 ? 'husk' : s.state === 1 ? 'core' : wear > 0.66 ? 'shell0' : wear > 0.33 ? 'shell1' : 'shell2';
    if (s.state === 1) {
      // Bare flesh shines, so there's no missing where to shoot.
      const c = this.at(s, s.kind === 'claw' ? 50 : 0, 0), r = s.k * 74 * (1 + 0.06 * Math.sin(t * 6 + s.x * 0.01));
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.34;
      ctx.drawImage(this.game.sprites.glow('#b04fff', 20), c.x - r, c.y - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.save();
    ctx.transform(s.k * s.fx, s.k * s.fy, s.k * s.fy, -s.k * s.fx, s.x, s.y);
    if (s.kind === 'claw') {
      ctx.save();
      ctx.translate(56, -18);
      ctx.rotate(-(arm ? arm.open : 0) * 0.62 + 0.1);
      drawPiece(ctx, 'finger', look, hot);
      ctx.restore();
    }
    drawPiece(ctx, s.kind, look, hot);
    if (this.rattle > 0 && s.state === 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = hexToRgba('#ff9a5c', 0.5 * this.rattle);
      ctx.beginPath();
      ctx.arc(s.kind === 'claw' ? 42 : -14, s.kind === 'claw' ? 2 : -24, 9, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  paintArm(ctx, arm, t) {
    const s = this.shoulder(arm), e = arm.elbow, k = K * (arm.near ? 1 : 0.86), gone = arm.claw.gone, hot = arm.claw.flash > 0;
    if (!gone) {
      bone(ctx, e, arm, 8.5 * k, 11 * k, hot);
      bone(ctx, s, e, 12 * k, 9 * k, false);
      joint(ctx, e, 9 * k, hot);
      joint(ctx, arm, 8 * k, hot);
      this.paintSection(ctx, arm.claw, t, arm);
    } else {
      bone(ctx, s, e, 11 * k, 7 * k, false, true);
      ctx.globalCompositeOperation = 'lighter';
      const r = (13 + Math.sin(t * 7) * 3) * k;
      ctx.drawImage(this.game.sprites.glow(EMBER, 10), e.x - r, e.y - r, r * 2, r * 2);
      ctx.globalCompositeOperation = 'source-over';
    }
    joint(ctx, s, 11 * k, false, gone);
  }

  /** Walking legs, hanging loose and paddling. */
  paintLegs(ctx, t, far) {
    const b = this.body, burnt = b.state === 2;
    for (let i = 0; i < 4; i++) {
      const s = Math.sin(t * 2.6 + i * 0.9 + far * 1.4), q = this.legSwing * 0.9;
      const hip = this.at(b, 34 - i * 20 + far * 8, 36 - far * 6), knee = this.at(b, 46 - i * 24 + q * 0.5 + s * 4 + far * 10, 64 - far * 6), foot = this.at(b, 34 - i * 27 + q + s * 9 + far * 12, 98 - i * 3 - far * 8);
      limb(ctx, [[hip.x, hip.y], [knee.x, knee.y], [foot.x, foot.y]], (far ? 5 : 6.5) * K, burnt ? '#2a1c30' : far ? '#4d0f2a' : PLATE, burnt ? '#6a5a80' : far ? '#a85a58' : '#ffa892', '#1d0614');
    }
  }

  /** The egg sack: a glowing membrane slung inside the curl of the tail. */
  paintSack(ctx, t) {
    const outer = [], inner = [], swell = 0.55 + 0.45 * this.clutch, heat = this.glowSack;
    this.rings.forEach((s, i) => {
      const live = s.state < 2 ? 1 : 0.15;
      inner.push(this.at(s, 0, 8));
      outer.push(this.at(s, 0, 12 + (58 + 4 * Math.sin(t * 2.4 + i)) * swell * live));
    });
    const b = this.at(this.body, -40, 40), pts = [b, ...outer, ...inner.reverse()].map((p) => [p.x, p.y]);
    if (this.rings.every((s) => s.state === 2)) return;
    soft(ctx, pts);
    ctx.fillStyle = hexToRgba('#7a2a4a', 0.55);
    ctx.fill();
    ctx.fillStyle = hexToRgba(ORANGE, 0.16 + 0.3 * heat);
    ctx.fill();
    neon(ctx, ORANGE, 1.6, 0.55 + 0.4 * heat);
    this.rings.forEach((s, i) => {
      if (s.state === 2) return;
      for (let j = 0; j < 4; j++) {
        const grown = clamp(this.clutch * 1.6 - ((i * 3 + j * 5) % 7) * 0.09, 0, 1);
        if (grown <= 0) continue;
        const p = this.at(s, -13 + (j % 2) * 24 + Math.sin(t * 2 + i + j) * 1.6, 20 + Math.floor(j / 2) * 22 * swell + (j % 2) * 7), r = (7 + ((i + j * 2) % 3)) * grown * (1 + heat * 0.18 * Math.sin(t * 24 + j));
        if (heat > 0) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(this.game.sprites.glow(ORANGE, 12), p.x - r * 2.4, p.y - r * 2.4, r * 4.8, r * 4.8);
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(i + j * 1.7);
        ctx.scale(r / 10, r / 10);
        cached(ctx, 'egg', square(11), (c) => paintEgg(c, 10));
        ctx.restore();
      }
    });
  }

  paintWhiskers(ctx, t) {
    if (this.head.state === 2) return;
    const q = this.charge;
    for (const w of this.whiskers) {
      const pts = w.nodes.map((n) => [n.x, n.y]);
      for (const [from, width] of [[0, 4.6], [0, 3], [0, 1.6]].slice(0, 3)) {
        const upto = width > 4 ? 5 : width > 2 ? 10 : HAIRS;
        soft(ctx, pts.slice(from, upto), false);
        ctx.strokeStyle = '#1d0614';
        ctx.lineWidth = width + 2;
        ctx.stroke();
        ctx.strokeStyle = width > 2 ? '#c9414f' : '#ffb08a';
        ctx.lineWidth = width;
        ctx.stroke();
      }
      // They always shimmer a little, and blaze before and during the mist.
      soft(ctx, pts, false);
      neon(ctx, '#ff4fd8', 1.5 + q * 1.8, 0.22 + 0.78 * q);
      if (q <= 0.05) continue;
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const s = ((t * 1.6 + i / 4) % 1) * (HAIRS - 1.01), k = Math.floor(s), a = w.nodes[k], b = w.nodes[k + 1], f = s - k, r = 13 * q;
        ctx.drawImage(this.game.sprites.glow(i % 2 ? '#4fd8ff' : '#ff4fd8', 10), lerp(a.x, b.x, f) - r, lerp(a.y, b.y, f) - r, r * 2, r * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  /** Stalked eyes that follow you, and mouthparts that never stop working. */
  paintFace(ctx, t) {
    const h = this.head, dead = h.state === 2, p = this.game.player;
    for (let i = 0; i < 3; i++) {
      const s = Math.sin(t * 7 + i * 1.7) * 3, a = this.at(h, 34 - i * 9, 14), b = this.at(h, 48 - i * 9 + s, 27), c = this.at(h, 40 - i * 9 + s * 1.8, 38);
      limb(ctx, [[a.x, a.y], [b.x, b.y], [c.x, c.y]], 3.6 * K, dead ? '#2a1c30' : '#a02a44', dead ? '#6a5a80' : '#ffa892', '#1d0614');
    }
    for (const [ex, ey, far] of [[34, -44, 1], [22, -46, 0]]) {
      const base = this.at(h, ex - 6, -24), e = this.at(h, ex + Math.sin(t * 1.4 + far) * 1.5, ey), r = (far ? 6.4 : 7.6) * K, a = Math.atan2(p.y - e.y, p.x - e.x);
      limb(ctx, [[base.x, base.y], [e.x, e.y]], 5 * K, dead ? '#2a1c30' : '#7a1a34', dead ? '#6a5a80' : '#ffa892', '#1d0614');
      ctx.beginPath();
      ctx.arc(e.x, e.y, r, 0, TAU);
      ctx.fillStyle = dead ? '#3a3046' : '#ffd76a';
      ctx.fill();
      ctx.strokeStyle = '#1d0614';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      if (dead) continue;
      // A galaxy for a pupil.
      ctx.fillStyle = '#1a0836';
      ctx.beginPath();
      ctx.arc(e.x + Math.cos(a) * r * 0.32, e.y + Math.sin(a) * r * 0.32, r * 0.62, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ff4fd8';
      ctx.beginPath();
      ctx.arc(e.x + Math.cos(a) * r * 0.42, e.y + Math.sin(a) * r * 0.42, r * 0.26, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(e.x - r * 0.3, e.y - r * 0.4, r * 0.18, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(e.x, e.y, r + 1.5, 0, TAU);
      neon(ctx, '#ffb27a', 1.1, 0.7);
    }
  }

  paintHole(ctx, t, front) {
    const h = this.hole;
    if (!h || h.r < 1) return;
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.scale(h.r / 46, h.r / 46);
    if (!front) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.game.sprites.glow('#7a2cff', 30), -150, -150, 300, 300);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#05020c';
      ctx.beginPath();
      ctx.arc(0, 0, 40, 0, TAU);
      ctx.fill();
    }
    // The bright ring goes round behind it and across in front.
    ctx.rotate(-0.35);
    for (const [rx, ry, color, w] of [[96, 24, '#ff6ad5', 3], [80, 19, ORANGE, 4], [66, 15, '#ffffff', 2]]) {
      ctx.beginPath();
      ctx.ellipse(0, 0, rx + Math.sin(t * 9 + rx) * 2, ry, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
      neon(ctx, color, w, 0.85);
    }
    ctx.restore();
    if (front) return;
    ctx.beginPath();
    ctx.arc(h.x, h.y, h.r * 0.9, 0, TAU);
    neon(ctx, '#ffd27a', 1.8, 0.9);
  }

  /** Where a claw is about to go: the lane of a jab, or everything a swipe will rake through. */
  drawLaser(ctx, t) {
    if (!this.arm || this.struck || this.state !== 'fight') return;
    const jab = this.mode === 'jab', D = jab ? C.jab : C.swipe, k = this.on / D.warn;
    if (k >= 1 || (jab && !this.path)) return;
    const locked = jab ? this.on > D.warn - D.lock : k > 0.7, blink = locked && Math.floor(t * 24) % 2;
    const edge = blink ? '#ffffff' : hexToRgba(EMBER, 0.45 + 0.5 * k);
    ctx.save();
    ctx.lineCap = 'round';
    if (jab) {
      const q = this.path, c = Math.cos(q.dir), s = Math.sin(q.dir), r = CLAW_R + 6, len = Math.hypot(q.x1 - q.x0, q.y1 - q.y0) + CLAW;
      ctx.translate(q.x0, q.y0);
      ctx.rotate(q.dir);
      ctx.beginPath();
      ctx.roundRect(20, -r, len - 20, r * 2, r);
      ctx.fillStyle = hexToRgba(EMBER, 0.08 + 0.16 * k);
      ctx.fill();
      ctx.setLineDash([12, 9]);
      ctx.lineDashOffset = -t * 120;
    } else {
      const s = this.shoulder(this.arm), R = REACH * 0.97 + CLAW, [a0, a1] = C.swipe.arc, pad = 0.09;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.arc(s.x, s.y, R, Math.PI + a1 - pad, Math.PI + a0 + pad);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(EMBER, 0.06 + 0.13 * k);
      ctx.fill();
      ctx.setLineDash([14, 10]);
      ctx.lineDashOffset = (this.down ? 1 : -1) * t * 160; // the dashes run the way it will swing
    }
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  }
}
