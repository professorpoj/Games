// The 5th Dimensional Eel: the boss after wave 50. It lives in Game.mothership like the other
// big bosses.
//
// It isn't moved step by step. Where its whole body is, is one exact function of time, runs(t),
// and that is what makes it what it is. Its echoes are runs(t) asked about a moment ago, the
// pale outline ahead of it is runs(t) asked about the near future, and a deja vu strike is its
// own past pass turning solid again.
//
//   Strands  The course is a chain of curves, each starting and ending at a rip in space. The
//            body is threaded along it, so it can hang out of two or three rips at once.
//   Time     The distance it has gone, S(t), runs fast and slow in surges, so it never crosses
//            the screen at an even pace.
//   Hole     Now and then it coils round a singularity behind you that drags your ship in.
//            THROTTLE leaves it behind.
//
// A NUKE's blast collapses its wavefunction: no more rips, echoes or pull, just an eel.
import { EEL as C, GROUND_H } from './config.js';
import { TAU, rand, clamp, lerp, damp, choose, segDist2 } from './utils.js';
import { paintBody, paintEcho, paintAhead, paintRip, paintHole, paintChrono, tint } from './eelart.js';

const STEP = 15, N = 43, LEN = STEP * (N - 1); // the body: points along it, and its length
const VOID = 46;                               // how much of it is nowhere, between two rips
const PLAN = ['loop', 'sweep', 'loop+', 'hole', 'loop', 'echo', 'back', 'loop+', 'stitch', 'hole'];
const VIOLET = '#a06bff', CYAN = '#5ff2ff', PINK = '#ff5fd2';
const W0 = TAU / C.beat;

const ss = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/** Half its width, from the head (0) to the tip of the tail (1). */
const girth = (u) => (u < 0.3 ? lerp(16, 23, ss(u / 0.3)) : 2.5 + 20.5 * (1 - (u - 0.3) / 0.7) ** 0.8);
/** How far along its course it has come by time t. */
const S = (t) => C.speed * (t + (C.stutter * Math.sin(W0 * t)) / W0);
/** When it gets (or got) to a point s along its course. */
function when(s) {
  let lo = s / C.speed - 1 / W0, hi = lo + 2 / W0;
  for (let i = 0; i < 22; i++) {
    const m = (lo + hi) / 2;
    if (S(m) < s) lo = m;
    else hi = m;
  }
  return hi;
}

export class Eel {
  constructor(game, visit) {
    this.game = game;
    this.visit = visit;
    this.name = '5TH DIMENSIONAL EEL';
    this.barColor = VIOLET;
    this.labelColor = '#e8dcff';
    this.rx = 60;
    this.ry = 60;
    this.t = 0;
    this.on = 0;
    this.flash = 0;
    this.done = false;
    this.parts = []; // everything is hit through hits() and damage()
    this.hpMax = this.hp = Math.round(C.hp * (1 + (visit - 1) * C.hpPerVisit));
    this.strands = [];
    this.rips = [];
    this.now = [];     // where it is
    this.then = [];    // a past pass that has turned solid
    this.end = 0;      // how much course is laid
    this.clock = 0;    // its own time
    this.step = 0;
    this.jaw = 0;
    this.charge = 0;
    this.plain = null; // the ordinary eel, once a NUKE has been at it
    this.state = 'enter';
    this.PH = game.H - GROUND_H;
    this.x = this.px = game.W * 0.74;
    this.y = this.py = this.PH * 0.44;
    this.hole = { x: this.x, y: this.y, dx: 0, m: 0, r: 0 };
    game.sfx.play('voidCollapse');
  }

  // ------------------------------------------------------------- where it is

  /** The stretches of its body that are in our space at time t (its own time), head end first. */
  runs(t, only = null) {
    const head = S(t), out = [];
    for (const q of this.strands) {
      if (only && q !== only) continue;
      const hi = Math.min(head, q.s1), lo = Math.max(head - LEN, q.s0);
      if (hi - lo < 3) continue;
      const nodes = [];
      const add = (s) => {
        const [x, y, tx, ty] = this.locate(q, s), u = (head - s) / LEN;
        // A wave runs down its body, still at the rips so it slips cleanly through.
        const a = (4 + 17 * u) * Math.sin(u * 15 - t * 8) * ss(Math.min(s - q.s0, q.s1 - s) / 80);
        nodes.push({ x: x - ty * a, y: y + tx * a, w: girth(u), u });
      };
      add(hi);
      for (let k = Math.floor((head - hi) / STEP) + 1; head - k * STEP > lo + 2; k++) add(head - k * STEP);
      add(lo);
      out.push({ q, nodes, head: hi === head, tail: lo > q.s0 });
    }
    return out;
  }

  /** A point on a strand, and which way it runs there. */
  locate(q, s) {
    const P = q.pts, f = clamp((s - q.s0) / q.gap, 0, P.length - 1.001), i = Math.floor(f), k = f - i, a = P[i], b = P[i + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
    return [a[0] + dx * k + (q.hole ? q.hole.dx : 0), a[1] + dy * k, dx / d, dy / d];
  }

  get target() {
    if (this.plain) return this.plain.nodes[2];
    // The part of it nearest its head that is on the screen.
    for (const r of this.now) for (const n of r.nodes) if (n.x > 10 && n.x < this.game.W - 6 && n.y > 6) return n;
    return { x: this.x, y: this.y };
  }

  get meter() {
    if (this.plain) return { fill: this.hp / this.hpMax, label: 'JUST AN EEL' };
    return { fill: this.hp / this.hpMax, label: this.visit > 1 ? `${this.name} MK ${this.visit}` : this.name };
  }

  /** Is it here? A ship (`shrink` under 1) also has to look out for its past and for the singularity. */
  hits(x, y, r, shrink = 1) {
    if (shrink < 1) {
      const h = this.hole;
      if (h && h.r > 6 && Math.hypot(x - h.x - h.dx, y - h.y) < h.r * 0.85 + r) return true;
      if (this.touch(this.then, x, y, r, 0.72)) return true;
    }
    return this.touch(this.now, x, y, r, shrink < 1 ? 0.8 : 1);
  }

  touch(runs, x, y, r, k) {
    for (const { nodes } of runs) {
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1], b = nodes[i], R = r + Math.max(a.w, b.w) * k;
        if (Math.abs(a.x - x) < R + 26 && segDist2(x, y, a.x, a.y, b.x, b.y) < R * R) return true;
      }
    }
    return false;
  }

  distTo(x, y) {
    let d = 9999;
    for (const { nodes } of this.now) for (const n of nodes) d = Math.min(d, Math.hypot(n.x - x, n.y - y) - n.w);
    return Math.max(0, d);
  }

  partPos() {
    return this;
  }

  partAt() {
    return null;
  }

  damagePart() {}

  blastParts() {}

  // ------------------------------------------------------------- taking damage

  damage(d, hx, hy, quiet = false) {
    if (this.state !== 'fight') return;
    const g = this.game, head = this.now.find((r) => r.head)?.nodes[0];
    const face = head && Math.hypot(hx - head.x, hy - head.y) < 42;
    this.hp -= d * (face && !this.plain ? C.headMul : 1);
    this.flash = quiet ? Math.max(this.flash, 0.025) : 0.05;
    if (!quiet) {
      g.particles.hit(hx, hy, this.plain ? '#c9d67a' : face ? '#ffffff' : CYAN);
      g.sfx.play('strike', 'scale');
    }
    if (this.hp <= 0) this.defeat();
  }

  defeat() {
    const g = this.game, bonus = C.bonus * this.visit, spot = this.target;
    this.state = 'retreat'; // the shared name for "beaten, on its way out"
    this.on = 0;
    this.hp = 0;
    this.then = [];
    if (g.player.alive) g.score += bonus;
    g.showBanner(this.plain ? 'FRIED EEL' : 'BANISHED FROM SPACETIME', `BONUS +${bonus}`);
    g.sfx.play('victory');
    g.shake = 18;
    g.sfx.play('bigExplode');
    g.dropBossLoot(clamp(spot.x - 120, 120, g.W * 0.6), clamp(spot.y, 120, g.H - 190), this.visit + 1);
    if (this.plain) {
      g.particles.explosion(spot.x, spot.y, '#c9d67a', 2);
      g.air.burst(spot.x, spot.y, 90);
      for (const n of this.plain.nodes) Object.assign(n, { vx: rand(-60, 60), vy: -rand(120, 300) });
      return;
    }
    // Every instant of it that is still about is hauled back into one point.
    g.flash = 0.35;
    g.sfx.play('eelCall', 1);
    g.sfx.play('voidCollapse');
    this.hole = { x: clamp(spot.x, 120, g.W - 120), y: clamp(spot.y, 110, this.PH - 110), dx: 0, m: 0, r: 0 };
    this.shreds = [0, 1, 2, 3, 4].flatMap((i) => this.runs(this.clock - i * 0.16).map(({ nodes, head }) => ({ nodes, head: head && !i, i, turn: rand(3, 6) })));
    this.rips = [];
  }

  annihilate() {
    for (const { nodes } of this.now) for (let i = 0; i < nodes.length; i += 6) this.game.particles.explosion(nodes[i].x, nodes[i].y, i % 12 ? VIOLET : CYAN, 1.6);
    this.done = true;
  }

  /** A NUKE makes it choose one place and one time to be. It isn't much without the others. */
  decohere() {
    const g = this.game, P = g.particles, at = this.now.find((r) => r.head)?.nodes[0] || this.target;
    for (const q of this.rips) if (this.open(q) > 0.1) g.air.implode(q.x + (q.hole ? q.hole.dx : 0), q.y, 70);
    for (let k = 1; k < 5; k++) for (const { nodes } of this.runs(this.clock - k * 0.12)) for (const n of nodes) if (Math.random() < 0.5) P.add('glow', n.x, n.y, rand(-90, 90), rand(-90, 90), rand(0.5, 1.4), rand(5, 13), choose([VIOLET, CYAN, PINK]));
    this.strands = [];
    this.rips = [];
    this.then = [];
    this.hole = null;
    this.charge = 0;
    this.state = 'fight';
    this.hpMax = this.hp = Math.min(this.hp, C.plain.hp * this.visit);
    this.barColor = '#a9b85a';
    this.labelColor = '#dfe6b8';
    const x = clamp(at.x, g.W * 0.45, g.W * 0.85), y = clamp(at.y, 90, this.PH - 90);
    this.plain = { a: Math.PI, home: y, nodes: Array.from({ length: 27 }, (_, i) => ({ x: x + i * 9.5, y, w: girth(i / 26) * 0.62, u: i / 26 })) };
    this.follow();
    g.sfx.play('eelCall', 1);
  }

  // ------------------------------------------------------------- the course

  /** Turn a curve into a strand: evenly spaced points, joined on to the end of the course. */
  lay(curve, kind, extra = {}) {
    const fine = Array.from({ length: 91 }, (_, i) => curve(i / 90)), at = [0];
    for (let i = 1; i < fine.length; i++) at.push(at[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
    const len = at[90], n = Math.max(8, Math.round(len / 11)), pts = [];
    for (let i = 0, j = 1; i <= n; i++) {
      const s = (len * i) / n;
      while (j < 90 && at[j] < s) j++;
      const k = (s - at[j - 1]) / (at[j] - at[j - 1] || 1);
      pts.push([lerp(fine[j - 1][0], fine[j][0], k), lerp(fine[j - 1][1], fine[j][1], k)]);
    }
    const q = { kind, pts, gap: len / n, s0: this.end, s1: this.end + len, ...extra };
    this.end = q.s1 + VOID;
    const lag = q.again || 0, a = pts[0], b = pts[n];
    q.in = when(q.s0);
    q.out = when(q.s1 + LEN) + lag;
    if (kind !== 'birth') this.rips.push(this.rip(a, pts[1], q.in - C.warn, when(q.s0 + LEN) + lag, q));
    this.rips.push(this.rip(b, pts[n - 1], when(q.s1) - 0.55, q.out, q));
    this.strands.push(q);
    return q;
  }

  rip(at, next, on, off, q) {
    return { x: at[0], y: at[1], a: Math.atan2(next[1] - at[1], next[0] - at[0]), on, off, hole: q.hole, hue: rand(360), jag: Array.from({ length: 18 }, () => rand(-1, 1)) };
  }

  /** How far open a rip is, 0 to 1. */
  open(q) {
    return ss((this.clock - q.on) / 0.5) * (1 - ss((this.clock - q.off - 0.08) / 0.32));
  }

  /** A smooth curve between two points that leaves and arrives in the given directions. */
  curve(ax, ay, ua, ka, bx, by, ub, kb) {
    const dx = Math.cos(ua) * ka, dy = Math.sin(ua) * ka, ex = Math.cos(ub) * kb, ey = Math.sin(ub) * kb;
    return (t) => {
      const t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2;
      return [h0 * ax + h1 * dx + h2 * bx + h3 * ex, h0 * ay + h1 * dy + h2 * by + h3 * ey];
    };
  }

  /** Try curves until one stays in bounds, bends gently and doesn't open on top of you (or take the best). */
  chart(make, x0, x1, least = 420) {
    const p = this.game.player;
    let best = null, low = Infinity;
    for (let i = 0; i < 60 && low > 0; i++) {
      const f = make();
      let was = f(0), len = 0, dir = null, bad = Math.max(0, 230 - Math.hypot(was[0] - p.x, was[1] - p.y)) * 9;
      for (let k = 1; k <= 40; k++) {
        const c = f(k / 40), dx = c[0] - was[0], dy = c[1] - was[1], d = Math.hypot(dx, dy) || 0.1, a = Math.atan2(dy, dx);
        bad += Math.max(0, x0 - c[0], c[0] - x1, 42 - c[1], c[1] - this.PH + 34);
        // Tighter than a 62 px radius and its body would fold.
        if (dir !== null) bad += Math.max(0, Math.abs(Math.atan2(Math.sin(a - dir), Math.cos(a - dir))) - d / 62) * 150;
        len += d;
        dir = a;
        was = c;
      }
      bad += Math.max(0, least - len);
      if (bad < low) {
        low = bad;
        best = f;
      }
    }
    return best;
  }

  next() {
    const g = this.game, W = g.W, PH = this.PH;
    let kind = PLAN[this.step++ % PLAN.length];
    const chrono = kind.endsWith('+'), Y = () => rand(70, PH - 70);
    kind = kind.replace('+', '');
    if (kind === 'loop') {
      const q = this.lay(this.chart(() => {
        const ax = rand(0.52, 0.93) * W, bx = rand(0.5, 0.93) * W;
        return this.curve(ax, Y(), Math.PI + rand(-1.1, 1.1), rand(700, 1300), bx, Y(), rand(TAU), rand(600, 1200));
      }, W * 0.33, W - 16), kind);
      if (chrono) q.fire = when(q.s0 + (q.s1 - q.s0) * 0.5);
    } else if (kind === 'sweep' || kind === 'echo') {
      this.lay(this.chart(() => this.curve(rand(0.74, 0.94) * W, Y(), Math.PI + rand(-0.8, 0.8), rand(500, 1300), rand(0.05, 0.15) * W, Y(), Math.PI + rand(-0.7, 0.7), rand(400, 1200)), 30, W - 16), kind, kind === 'echo' ? { again: C.again } : {});
    } else if (kind === 'back') {
      this.lay(this.chart(() => this.curve(rand(0.04, 0.24) * W, Y(), rand(-0.8, 0.8), rand(400, 1200), rand(0.74, 0.93) * W, Y(), rand(-0.8, 0.8), rand(500, 1200)), 26, W - 16), kind);
    } else if (kind === 'stitch') {
      // Up and down through the screen like a needle.
      const xs = [0.72, 0.52, 0.32].map((k) => (k + rand(-0.06, 0.06)) * W);
      if (Math.random() < 0.5) xs.reverse();
      xs.forEach((x, i) => {
        const x1 = x + rand(-70, 70), top = 30, low = PH - 16, down = i % 2 === 0;
        this.lay(this.curve(x, down ? top : low, down ? Math.PI / 2 : -Math.PI / 2, 420, x1, down ? low : top, (down ? 1 : -1) * Math.PI / 2 + rand(-0.4, 0.4), 420), kind);
      });
    } else {
      const H = C.hole, h = { x: W * 0.1, y: PH * (g.player.y < PH * 0.47 ? 0.58 : 0.38), dx: 0, m: 0, r: 0 }, turn = H.turns * TAU, a0 = -1.0;
      const q = this.lay((t) => {
        const a = a0 + turn * t, r = H.ring + 90 * (1 - ss(t / 0.16)) + 90 * ss((t - 0.86) / 0.14);
        return [h.x + Math.cos(a) * r, h.y + Math.sin(a) * r];
      }, kind, { hole: h });
      h.on = q.in - H.form;
      h.off = when(q.s1) + 0.1;
      q.hole = h;
      this.holes = [...(this.holes || []), h];
    }
  }

  // ------------------------------------------------------------- the fight

  update(dt) {
    const g = this.game;
    this.px = this.x;
    this.py = this.y;
    this.t += dt;
    this.on += dt;
    this.flash = Math.max(0, this.flash - dt);
    if (this.state === 'retreat') return this.unravel(dt);
    if (this.plain) return this.swim(dt);
    if (this.state === 'enter') this.arrive(dt);
    if (this.born) {
      this.clock += dt * lerp(C.rage, 1, this.hp / this.hpMax);
      while (this.end < S(this.clock + 2.6)) this.next();
      this.happen(dt, g);
    }
    this.now = this.runs(this.clock);
    const head = this.now.find((r) => r.head)?.nodes[0] || this.now[0]?.nodes[0];
    if (head) {
      this.x = head.x;
      this.y = head.y;
    }
    this.drag(dt, g);
  }

  /** A black hole opens, collapses on itself, and what's left is a way through from somewhere else. */
  arrive(dt) {
    const g = this.game, h = this.hole, t = this.on;
    if (!this.born) {
      h.m = 0.42 * ss(t / 1.4) * (1 - ss((t - 1.9) / 0.35));
      h.r = 44 * ss(t / 1.5) * (1 - ss((t - 1.9) / 0.35));
      if (t < 2.3) return;
      this.born = true;
      this.hole = null;
      g.air.implode(h.x, h.y, 260);
      g.flash = Math.max(g.flash, 0.3);
      g.shake = Math.max(g.shake, 14);
      g.sfx.play('eelCall');
      const W = g.W;
      const q = this.lay(this.chart(() => this.curve(h.x, h.y, Math.PI + rand(-0.4, 0.4), 900, rand(0.6, 0.92) * W, choose([rand(70, 130), rand(this.PH - 130, this.PH - 70)]), rand(TAU), rand(700, 1100)), W * 0.36, W - 16), 'birth');
      this.clock = -0.45;
      this.rips.push({ x: h.x, y: h.y, a: Math.PI, on: -0.45, off: when(q.s0 + LEN), hue: 280, big: true, jag: Array.from({ length: 18 }, () => rand(-1, 1)) });
    } else if (this.clock > 0.7) {
      this.state = 'fight';
      if (!g.throttle.level) {
        // The way to outrun what's coming.
        g.spawnPowerup('T', g.W * 0.52, this.PH * 0.4);
        g.particles.text(g.W * 0.52, this.PH * 0.4 - 30, 'OUTRUN ITS PULL', '#8fb4ff', 14);
      }
    }
  }

  /** Whatever is due to happen on the course about now. */
  happen(dt, g) {
    const t = this.clock;
    for (const q of this.rips) {
      if (!q.heard && t > q.on) {
        q.heard = true;
        g.sfx.play('rip');
      }
      const k = this.open(q);
      if (k > 0.3 && Math.random() < dt * 22) {
        const s = rand(-1, 1) * 60 * k, c = Math.cos(q.a), n = Math.sin(q.a);
        g.particles.add('spark', q.x + (q.hole ? q.hole.dx : 0) - n * s, q.y + c * s, rand(-120, 120), rand(-120, 120), rand(0.2, 0.5), rand(1, 2.2), choose([CYAN, PINK, '#ffffff']));
      }
    }
    this.rips = this.rips.filter((q) => t < q.off + 0.5);
    this.strands = this.strands.filter((q) => t < q.out + 0.8);
    this.then = [];
    this.charge = 0;
    for (const q of this.strands) {
      if (q.again && t > q.in + q.again - 0.1) {
        if (!q.told) {
          q.told = true;
          const [x, y] = q.pts[0];
          g.particles.text(clamp(x, 80, g.W - 90), clamp(y - 40, 50, g.H - 120), 'DEJA VU', '#e0c8ff', 16);
          g.sfx.play('eelCall', 1);
        }
        this.then.push(...this.runs(t - q.again, q));
      }
      if (q.fire && t > q.fire - C.chrono.warn) {
        this.charge = clamp(1 - (q.fire - t) / C.chrono.warn, 0, 1);
        if (t >= q.fire) {
          q.fire = 0;
          this.scatter();
        }
      }
    }
    // The singularity.
    this.hole = null;
    for (const h of this.holes || []) {
      if (t < h.on || t > h.off + 0.5) continue;
      this.hole = h;
      const shut = 1 - ss((t - h.off) / 0.35);
      if (!h.heard) {
        h.heard = true;
        g.sfx.play('warp');
      }
      h.m = ss((t - h.on) / C.hole.ramp) * shut;
      h.r = C.hole.r * ss((t - h.on) / 1.3) * shut;
      if (!h.shut && t > h.off) {
        h.shut = true;
        if (h.x + h.dx > -150) {
          g.air.implode(h.x + h.dx, h.y, 170);
          g.shake = Math.max(g.shake, 8);
        }
      }
      if (!h.lost && h.x + h.dx < -260) {
        // You left it behind.
        h.lost = true;
        h.off = Math.min(h.off, t);
        if (g.player.alive) {
          g.addScore(C.hole.escape, g.player.x, g.player.y - 20);
          g.particles.text(g.player.x + 20, g.player.y - 44, 'ESCAPED ITS PULL', '#8fb4ff', 16);
        }
      }
    }
    this.holes = (this.holes || []).filter((h) => t < h.off + 0.6);
    this.jaw += ((this.charge ? 1 : 0.35 + 0.25 * Math.sin(t * 5)) - this.jaw) * damp(9, dt);
  }

  /** Rounds that fly out, stop dead, and then run their whole flight backwards. */
  scatter() {
    const g = this.game, head = this.now.find((r) => r.head)?.nodes[0], K = C.chrono;
    if (!head || head.x > g.W || head.x < 0 || !g.player.alive) return;
    const n = K.count + K.perVisit * (this.visit - 1), a0 = rand(TAU);
    for (let i = 0; i < n; i++) {
      const b = g.fireEnemy('chrono', head.x, head.y, a0 + (i / n) * TAU, 1, tint(Math.round(i / n * 8) * 45));
      if (b) Object.assign(b, { ox: head.x, oy: head.y, dir: a0 + (i / n) * TAU, life: 99 });
    }
    g.particles.ring(head.x, head.y, CYAN, 8, 120, 0.4, 4);
    g.sfx.play('chrono');
  }

  /** The singularity's pull on your ship: past a point, faster than it can fly. (See Game.updatePlayer.) */
  current(x, y) {
    const h = this.hole, H = C.hole;
    if (!h || h.m <= 0 || this.state === 'retreat') return [0, 0];
    const dx = h.x + h.dx - x, dy = h.y - y, d = Math.hypot(dx, dy) || 1, v = h.m * (H.far + H.near * Math.exp(-d / H.range));
    return [(dx / d) * v, (dy / d) * v];
  }

  /** Flying away from it on full throttle leaves it behind (see throttle.js). */
  slide(d) {
    for (const h of this.holes || []) if (this.clock > h.on) h.dx -= d;
  }

  /** It pulls at loose things too: smoke, sparks, wreckage, and it bends your shots. */
  drag(dt, g) {
    const h = this.hole;
    if (!h || h.m < 0.05) return;
    const hx = h.x + h.dx, hy = h.y;
    const pull = (o, gm) => {
      const dx = hx - o.x, dy = hy - o.y, d2 = dx * dx + dy * dy + 900;
      if (d2 > 360000) return;
      const a = (gm * h.m * dt) / d2 / Math.sqrt(d2);
      o.vx += dx * a;
      o.vy += dy * a;
    };
    for (const q of g.particles.pool.list) if (q.type !== 'text' && q.type !== 'ring' && q.type !== 'glow') pull(q, 1.6e7);
    for (const q of g.wreckage) pull(q, 1.2e7);
    for (const b of g.pBullets.list) if (!b.dead) pull(b, 1.5e7);
    for (let i = 0; i < 2; i++) {
      // Light and dust spiralling down.
      const a = rand(TAU), d = rand(90, 300), v = rand(120, 380) * h.m;
      g.particles.add('spark', hx + Math.cos(a) * d, hy + Math.sin(a) * d, -Math.cos(a) * v - Math.sin(a) * v * 0.9, -Math.sin(a) * v + Math.cos(a) * v * 0.9, rand(0.3, 0.6), rand(0.8, 2), choose(['#ffd9a0', '#ffb060', CYAN, '#ffffff']));
    }
  }

  // ------------------------------------------------------------- just an eel

  swim(dt) {
    const g = this.game, q = this.plain, head = q.nodes[0], K = C.plain;
    // It wanders about on the right, looking lost.
    const tx = g.W * (0.66 + 0.14 * Math.sin(this.t * 0.5)), ty = lerp(q.home, this.PH * 0.45, 0.5) + 80 * Math.sin(this.t * 0.7);
    const want = Math.atan2(ty - head.y, tx - head.x), turn = Math.atan2(Math.sin(want - q.a), Math.cos(want - q.a));
    q.a += clamp(turn, -1.6, 1.6) * dt * 1.6;
    const a = q.a + 0.75 * Math.sin(this.t * 7);
    head.x += Math.cos(a) * K.speed * dt;
    head.y += Math.sin(a) * K.speed * dt;
    this.follow();
    this.x = head.x;
    this.y = head.y;
    if (Math.random() < dt * 1.2) g.particles.text(head.x + rand(-20, 20), head.y - 26, '?', '#dfe6b8', 16);
  }

  /** Each point of a chain trails the one in front. */
  follow() {
    const L = this.plain.nodes;
    for (let i = 1; i < L.length; i++) {
      const dx = L[i].x - L[i - 1].x, dy = L[i].y - L[i - 1].y, d = Math.hypot(dx, dy) || 1;
      L[i].x = L[i - 1].x + (dx / d) * 9.5;
      L[i].y = L[i - 1].y + (dy / d) * 9.5;
    }
    this.now = [{ nodes: L, head: true, tail: true }];
  }

  // ------------------------------------------------------------- beaten

  unravel(dt) {
    const g = this.game, t = this.on, h = this.hole;
    if (this.plain) {
      const L = this.plain.nodes;
      for (const n of L) {
        n.vy += 900 * dt;
        n.x += n.vx * dt;
        n.y += n.vy * dt;
      }
      this.follow();
      this.done = t > 1.8;
      return;
    }
    h.r = 40 * ss(t / 0.7) * (1 - ss((t - 2.7) / 0.3));
    h.m = 0.3 * ss(t / 0.7);
    this.drag(dt, g);
    if (t < 3) return;
    g.air.implode(h.x, h.y, 260);
    g.particles.ring(h.x, h.y, '#ffffff', 10, 340, 0.5, 6);
    g.particles.add('glow', h.x, h.y, 0, 0, 0.5, 100, VIOLET);
    g.flash = Math.max(g.flash, 0.3);
    g.shake = Math.max(g.shake, 14);
    g.sfx.play('bigExplode');
    this.done = true;
  }

  // ------------------------------------------------------------- sound and drawing

  /** What the engine room should be playing (see engines.js): [voice, x, level, revs]. */
  voice() {
    const out = [], h = this.hole;
    if (h && h.m > 0.02) out.push(['hole', h.x + h.dx, h.m, 0.7 + 0.5 * h.m]);
    if (this.now.length && !this.plain && this.state !== 'retreat') out.push(['eel', this.x, 0.6 + 0.4 * this.charge, 0.75 + 0.35 * Math.cos(W0 * this.clock)]);
    return out;
  }

  draw(ctx, x, y, t) {
    const hot = this.flash > 0;
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    if (this.hole) paintHole(ctx, this.hole.x + this.hole.dx, this.hole.y, this.hole.r, t, false);
    if (this.plain) {
      ctx.globalAlpha = this.state === 'retreat' ? clamp(1.8 - this.on, 0, 1) : 1;
      paintBody(ctx, this.now[0], t, { plain: true, hot, jaw: 0.3 + 0.3 * Math.sin(t * 6) });
    } else if (this.state === 'retreat') this.drawShreds(ctx, t);
    else {
      for (const q of this.rips) paintRip(ctx, q, this.open(q), t);
      // Its past selves, oldest first, breathing in and out of step with one another.
      ctx.globalCompositeOperation = 'lighter';
      for (let k = C.echoes; k > 0; k--) {
        const lag = k * C.lag * (1 + 0.35 * Math.sin(t * 1.7));
        for (const r of this.runs(this.clock - lag)) paintEcho(ctx, r, k / C.echoes, t);
      }
      ctx.globalCompositeOperation = 'source-over';
      for (const r of this.then) paintBody(ctx, r, t, { ghost: true, jaw: 0.8 });
      for (const r of this.now) paintBody(ctx, r, t, { hot, jaw: this.jaw, charge: this.charge });
      for (const q of this.rips) paintRip(ctx, q, this.open(q), t, true);
    }
    if (this.hole) paintHole(ctx, this.hole.x + this.hole.dx, this.hole.y, this.hole.r, t, true);
    ctx.restore();
  }

  drawShreds(ctx, t) {
    const h = this.hole;
    for (const q of this.shreds.slice().reverse()) {
      const nodes = q.nodes.map((n, j) => {
        const k = ss((this.on - 0.25 - q.i * 0.12 - j * 0.022) / 1.3), dx = n.x - h.x, dy = n.y - h.y, a = k * k * q.turn, d = 1 - k;
        return { ...n, x: h.x + (dx * Math.cos(a) - dy * Math.sin(a)) * d, y: h.y + (dx * Math.sin(a) + dy * Math.cos(a)) * d, w: n.w * (0.15 + 0.85 * d) };
      });
      const r = { nodes, head: q.head, tail: false };
      if (q.i) {
        ctx.globalCompositeOperation = 'lighter';
        paintEcho(ctx, r, q.i / 5, t);
        ctx.globalCompositeOperation = 'source-over';
      } else paintBody(ctx, r, t, { jaw: 1 });
    }
  }

  /** Over everything else: where it's about to be. */
  drawLaser(ctx, t) {
    if (this.plain || this.state === 'retreat' || !this.born) return;
    const s0 = S(this.clock), s1 = S(this.clock + C.lead);
    for (const q of this.strands) {
      const lo = Math.max(s0, q.s0), hi = Math.min(s1, q.s1);
      if (hi - lo < 8) continue;
      const pts = [];
      for (let s = lo; s < hi; s += 14) pts.push(this.locate(q, s));
      pts.push(this.locate(q, hi));
      paintAhead(ctx, pts, t, hi === s1);
    }
  }
}

/** A round out of time: out, stop, and back the way it came. */
export function flyChrono(g, b) {
  const K = C.chrono, t = b.t;
  if (t >= K.go + K.hold + K.back) {
    b.dead = true;
    g.particles.add('glow', b.ox, b.oy, 0, 0, 0.15, 9, b.color);
    return;
  }
  [b.x, b.y] = chronoAt(b, t);
}

export function chronoAt(b, t) {
  const K = C.chrono, k = t < K.go ? Math.sin((Math.PI / 2) * (t / K.go)) : t < K.go + K.hold ? 1 : Math.cos((Math.PI / 2) * ((t - K.go - K.hold) / K.back));
  return [b.ox + Math.cos(b.dir) * K.reach * Math.max(0, k), b.oy + Math.sin(b.dir) * K.reach * Math.max(0, k)];
}

export const drawChrono = (ctx, b, x, y, sprites) => paintChrono(ctx, b, x, y, sprites, (dt) => chronoAt(b, Math.max(0, b.t - dt)), b.t > C.chrono.go && b.t < C.chrono.go + C.chrono.hold);
