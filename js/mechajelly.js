// MechaJelly: the boss after wave 10. A jellyfish the size of a battle station, or the other way
// round: an armoured airship with a fusion reactor under its bell. It lives in Game.mothership like
// the other big bosses, and it's where you find out what an EMP does (see emp.js).
//
//   Afloat     It hangs beside you, rising and sinking in a slow sine the whole time it's alive. The
//              bell and the tentacles squeeze hardest at the bottom, because that's where a sine
//              needs the most lift.
//   Tentacles  Weights on chains, dragged about by the bell. Fly too close and they charge up, then
//              let go a shock wave: not deadly, but it's an EMP.
//   Songs      Particles, always the same three patterns in the same order on the same beat, from a
//              fixed starting point. They're meant to be learnt. The lights round its rim count them in.
//   Flap       Two tentacles crack like a whip through the slice of sky it showed you. That does kill.
//   Jamming    It drifts out to the middle and gives off an EMP that swells and shrinks, further each
//              time. It never covers more than `share` of the screen, so there's always a corner to be in.
import { JELLY as C, GROUND_H, SCROLL_SPEED, PLAYER, WINGMAN } from './config.js';
import { EMP } from './emp.js';
import { throwChunks } from './debris.js';
import { drawBell, drawTentacle, drawJam, drawWedge, drawReach, A, B, RIM, ROOTS, SONG_COLOR } from './jellyart.js';
import { TAU, rand, clamp, lerp, damp, angleDiff, segDist2 } from './utils.js';

const PLAN = ['rings', 'flap', 'lanes', 'flap', 'cascade', 'jam'];
const LINKS = 13, SEG = 16.5, ARM = 7;           // links in a tentacle, and in one of the four short arms in the middle
const ARMS = [-20, -7, 7, 20];
const smooth = (k) => k * k * (3 - 2 * k);

/** How much of a W x H screen a circle covers, 0 to 1. */
export function covers(W, H, x, y, R) {
  let area = 0;
  for (let q = 2; q < H; q += 4) {
    const h2 = R * R - (q - y) ** 2;
    if (h2 > 0) area += Math.max(0, Math.min(W, x + Math.sqrt(h2)) - Math.max(0, x - Math.sqrt(h2))) * 4;
  }
  return area / (W * H);
}

export class MechaJelly {
  constructor(game, visit = 1) {
    this.game = game;
    this.visit = visit;
    this.name = 'MECHAJELLY';
    this.barColor = EMP;
    this.labelColor = '#d6f8ff';
    this.maxHp = this.hp = Math.round(C.hp * (1 + (visit - 1) * C.hpPerVisit));
    this.parts = [];
    this.rx = A;
    this.ry = B;
    this.t = 0;
    this.phase = 0;          // through its bob
    this.state = 'enter';
    this.flash = 0;
    this.done = false;
    this.x = this.px = game.W + 210;
    this.y = this.py = this.depth;
    this.tilt = 0;
    this.beat = 0;           // the rim lights, 0 to 1
    this.song = null;
    this.charge = 0;         // the reactor winding up
    this.step = -1;
    this.mode = 'rest';
    this.on = 0;
    this.wait = 1.4;
    this.zap = null;         // a shock building: { chain, node, t }
    this.zapCd = 1;
    this.jamR = 0;           // how far its jamming reaches right now
    this.jamMax = 0;
    this.flaps = 0;
    this.chains = [
      ...ROOTS.map((x, i) => this.chain(x, LINKS, SEG, i)),
      ...ARMS.map((x, i) => this.chain(x, ARM, 15, i + ROOTS.length, true)),
    ];
  }

  chain(root, n, seg, i, arm = false) {
    const nodes = Array.from({ length: n }, (_, j) => ({ x: this.x + root, y: this.y + 12 + j * seg, px: this.x + root, py: this.y + 12 + j * seg }));
    return { root, seg, arm, nodes, side: Math.sign(root), out: Math.abs(root) / 102, lag: i * 0.7, live: 0 };
  }

  // ------------------------------------------------------------- where it is

  /** Its height at this moment: one slow sine, and nothing ever interrupts it. */
  get depth() {
    return (this.game.H - GROUND_H) * C.level + C.bob * Math.sin(this.phase);
  }
  /** How hard it's squeezing, 0 to 1: the lift that sine takes, which is most at the bottom. */
  get squeeze() {
    const k = (Math.sin(this.phase + 0.3 * Math.sin(this.phase)) + 1) / 2;
    return this.state === 'retreat' ? 0.15 : k * k;
  }
  /** The bell's shape: narrow and tall when it squeezes, wide and flat when it lets go. */
  get shape() {
    const k = this.squeeze;
    return [lerp(1.08, 0.88, k), lerp(0.93, 1.1, k)];
  }

  get target() {
    return { x: this.x - 20, y: this.y - 48 };
  }

  get meter() {
    return { fill: this.hp / this.maxHp, label: this.visit > 1 ? `${this.name} MK ${this.visit}` : this.name };
  }

  /** The bell is what's solid. (The tentacles only shock you.) */
  hits(x, y, r, shrink = 1) {
    const [sx, sy] = this.shape, dx = (x - this.x) / (A * sx * shrink + r), up = this.y + 14 - y;
    if (up < -r || Math.abs(dx) > 1) return false;
    return dx * dx + (up / ((B + 14) * sy * shrink + r)) ** 2 < 1;
  }

  partAt() {
    return null;
  }
  blastParts() {}

  // ------------------------------------------------------------- taking damage

  damage(d, hx, hy, quiet = false) {
    if (this.state !== 'fight') return;
    const g = this.game;
    this.hp -= d;
    this.flash = quiet ? Math.max(this.flash, 0.02) : 0.05;
    if (!quiet) {
      g.particles.hit(hx, hy, EMP);
      g.sfx.play('strike', 'metal');
    }
    if (this.hp <= 0) this.defeat();
  }

  // ------------------------------------------------------------- the fight

  update(dt) {
    const g = this.game, p = g.player;
    this.px = this.x;
    this.py = this.y;
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.beat = Math.max(0, this.beat - dt * 3.2);
    if (this.state === 'retreat') this.sink(dt);
    else {
      this.phase = (this.phase + (TAU / C.period) * dt) % TAU;
      this.y = this.depth;
      const home = this.mode === 'jam' && this.on < this.jamEnd ? C.jam.to : C.home;
      this.x += (g.W * home + C.sway * Math.sin(this.t * 0.42) - this.x) * damp(this.state === 'enter' ? 1.5 : 1.9, dt);
      if (this.state === 'enter' && this.x < g.W * C.home + 40) this.state = 'fight';
      if (this.state === 'fight') {
        this.on += dt;
        this[this.mode](dt, g, p);
        this.guard(dt, g, p);
      }
    }
    this.swing(dt);
  }

  begin(mode) {
    this.mode = mode;
    this.on = 0;
    this.n = 0;
  }

  rest(dt, g, p) {
    this.charge = Math.max(0, this.charge - dt * 2);
    if (this.on < this.wait || !p.alive) return;
    this.step = (this.step + 1) % PLAN.length;
    this.begin(PLAN[this.step]);
  }

  finish(wait) {
    this.wait = wait;
    this.song = null;
    this.begin('rest');
  }

  // --- songs

  /** Waits for beat `n` of a song, with the lights coming up just before it. True on the beat itself. */
  due(at, name) {
    this.song = name;
    const left = at - this.on;
    if (left > 0) {
      if (left < C.lead) this.charge = 1 - left / C.lead;
      return false;
    }
    this.n++;
    this.beat = 1;
    this.charge = 0;
    return true;
  }

  /** One: three rings. Every other ring is turned by half a gap, so its rounds come where the last one's gaps were. */
  rings(dt, g) {
    const S = C.rings;
    if (this.n >= S.beats) return this.finish(C.pause);
    if (!this.due(C.lead + this.n * S.every, 'rings')) return;
    const k = this.n - 1;
    for (let i = 0; i < S.count; i++) this.spit(g, this.x, this.y + 4, Math.PI + ((i + (k % 2) / 2) / S.count) * TAU, S.speed);
    g.sfx.play('jellyNote', k);
  }

  /** Two: rows, always at the same heights: evens, odds, evens, odds. */
  lanes(dt, g) {
    const S = C.lanes, dash = 0.09, k = Math.floor(this.n / S.dash), i = this.n % S.dash;
    if (k >= S.beats) return this.finish(C.pause);
    if (!this.due(C.lead + k * S.every + i * dash, 'lanes')) return;
    for (let row = k % 2; row < S.rows; row += 2) this.spit(g, this.x - 40, this.rowY(row), Math.PI, S.speed);
    if (!i) g.sfx.play('jellyNote', 3 + (k % 2));
  }
  rowY(row) {
    return lerp(46, this.game.H - GROUND_H - 38, row / (C.lanes.rows - 1));
  }

  /** Three: a cascade. Top to bottom, then bottom to top, with a gap in the same place every time. */
  cascade(dt, g) {
    const S = C.cascade, pass = Math.floor(this.n / S.shots), i = this.n % S.shots;
    if (pass >= 2) return this.finish(C.pause);
    if (!this.due(C.lead + pass * (S.shots * S.every + S.between) + i * S.every, 'cascade')) return;
    if (S.gap.includes(i)) return;
    this.spit(g, this.x - 30, this.y + 2, Math.PI + lerp(S.arc, -S.arc, i / (S.shots - 1)) * (pass ? -1 : 1), S.speed);
    if (i % 2 === 0) g.sfx.play('jellyNote', 5 + (pass ? S.shots - i : i) / 3);
  }

  spit(g, x, y, a, speed) {
    g.fireEnemy('orb', x, y, a, speed, SONG_COLOR[this.song]);
  }

  // --- the flap

  flap(dt, g, p) {
    const F = C.flap, on = this.on, lead = this.chains[0], root = lead.nodes[0];
    if (on < F.warn) {
      if (!on || !this.whip) {
        this.whip = { way: this.flaps++ % 2 ? -1 : 1, dir: Math.PI, len: 0 };
        g.sfx.play('flapWarn');
      }
      const w = this.whip;
      if (on < F.warn - F.lock || !w.len) {
        // It's lining up: on you, but only so far up or down, and always out to the same distance.
        w.dir = Math.PI + clamp(angleDiff(Math.PI, Math.atan2(p.y - root.y, Math.min(p.x, root.x - 80) - root.x)), -F.most, F.most);
        w.len = Math.min(F.longest, (root.x - g.W * F.reach) / Math.max(0.3, -Math.cos(w.dir)));
      }
      this.charge = Math.min(1, on / F.warn);
    } else if (on < F.warn + F.time) {
      if (!this.whip.gone) {
        this.whip.gone = true;
        g.sfx.play('flap');
      }
      this.lash(g, p);
    } else {
      this.charge = Math.max(0, this.charge - dt * 4);
      if (on > F.warn + F.time + F.back) {
        this.whip = null;
        this.finish(C.pause * 0.7);
      }
    }
  }

  /** The angle of the whip `u` of the way through its swing, `j` (0 to 1) of the way along it: the tip comes last. */
  crack(u, j) {
    const w = this.whip, k = smooth(clamp(u * 1.35 - 0.35 * j, 0, 1));
    return w.dir + w.way * lerp(C.flap.half, -C.flap.half, k);
  }

  /** Put a tentacle where the flap has it, as much as the flap has hold of it. */
  hold(ch, late) {
    const F = C.flap, w = this.whip, on = this.on - late, L = ch.nodes, r = L[0], n = L.length - 1;
    let k, len, angle;
    if (on < F.warn) { // drawn back, shaking
      k = smooth(clamp(on / 0.55, 0, 1));
      len = lerp(150, 205, k);
      angle = (j) => w.dir + w.way * (F.half + 0.75 * k + 0.35 * j) + 0.025 * Math.sin(this.t * 60 + j * 9) * k;
    } else {
      const u = clamp((on - F.warn) / F.time, 0, 1), back = clamp((on - F.warn - F.time) / F.back, 0, 1);
      k = 1 - smooth(back);
      len = lerp(205, w.len * (late ? 0.86 : 1), Math.min(1, u * 2.6)) * (1 - 0.7 * smooth(back));
      angle = (j) => this.crack(u, j);
    }
    let x = r.x, y = r.y;
    for (let j = 1; j <= n; j++) {
      const a = angle(j / n);
      x += (Math.cos(a) * len) / n;
      y += (Math.sin(a) * len) / n;
      L[j].x = lerp(L[j].x, x, k);
      L[j].y = lerp(L[j].y, y, k);
    }
    ch.live = Math.max(ch.live, k);
  }

  /** Whatever it goes through. */
  lash(g, p) {
    const L = this.chains[0].nodes, touch = (o, r) => L.some((q, j) => j && segDist2(o.x, o.y, L[j - 1].x, L[j - 1].y, q.x, q.y) < (C.flap.r + r) ** 2);
    for (const w of p.wings) if (w.level && w.invuln <= 0 && touch(w, WINGMAN.hitRadius)) g.wingmanDown(w);
    if (p.alive && p.invuln <= 0 && p.entry <= 0 && touch(p, PLAYER.hitRadius)) g.killPlayer();
  }

  // --- too close

  /** The tentacles look after themselves: get near one and they charge, then let go. */
  guard(dt, g, p) {
    const T = C.touch;
    this.zapCd -= dt;
    if (this.zap) {
      const z = this.zap, q = z.chain.nodes[z.node];
      z.t -= dt;
      for (const ch of this.chains) ch.live = Math.max(ch.live, 1 - z.t / T.warn);
      if (z.t > 0) return;
      this.zap = null;
      this.zapCd = T.again;
      this.discharge(g, p, q.x, q.y);
      return;
    }
    if (this.zapCd > 0 || !p.alive || p.entry > 0 || p.invuln > 0) return;
    let best = T.near ** 2, at = null;
    this.chains.forEach((ch, i) => {
      if (this.whip && i < 2) return; // busy
      ch.nodes.forEach((q, node) => {
        const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
        if (d < best) {
          best = d;
          at = { chain: ch, node, t: T.warn };
        }
      });
    });
    if (!at) return;
    this.zap = at;
    g.sfx.play('shockWarn');
  }

  discharge(g, p, x, y) {
    const T = C.touch, P = g.particles;
    for (const [w, life, color] of [[6, 0.34, EMP], [2.5, 0.26, '#ffffff'], [3, 0.44, '#b07cff']]) P.ring(x, y, color, 10, T.R, life, w);
    P.add('glow', x, y, 0, 0, 0.2, 70, '#ffffff');
    for (let i = 0; i < 26; i++) {
      const a = rand(TAU), v = rand(300, 620);
      P.add('spark', x, y, Math.cos(a) * v, Math.sin(a) * v, rand(0.18, 0.32), rand(1, 2.4), i % 3 ? EMP : '#ffffff');
    }
    g.air.burst(x, y, 80);
    g.shake = Math.max(g.shake, 7);
    g.sfx.play('shock');
    if (!g.pulseHit(x, y, T.R, C.emp, true)) return;
    const d = Math.hypot(p.x - x, p.y - y) || 1;
    p.knockX += ((p.x - x) / d) * T.shove;
    p.knockY += ((p.y - y) / d) * T.shove;
  }

  // --- jamming

  /** When it stops, counted from the start of it. */
  get jamEnd() {
    return C.jam.warn + C.jam.swells.length * C.jam.time;
  }

  /** How far the biggest swell can go without covering too much of this screen. */
  widest() {
    const { W, H } = this.game, x = W * C.jam.to, y = (H - GROUND_H) * C.level - 30;
    let lo = 60, hi = 700;
    for (let i = 0; i < 14; i++) {
      const R = (lo + hi) / 2;
      if (Math.max(covers(W, H, x - C.sway, y, R), covers(W, H, x + C.sway, y + C.bob, R), covers(W, H, x, y - C.bob, R)) > C.jam.share) hi = R;
      else lo = R;
    }
    return lo;
  }

  jam(dt, g, p) {
    const J = C.jam, on = this.on - J.warn;
    if (!this.jamMax) {
      this.jamMax = this.widest();
      g.showBanner('SONIC JAMMING', 'STAY OUT OF THE CIRCLE');
      g.banner.dur = 1.9;
      g.sfx.play('jamWarn');
    }
    if (on < 0) {
      this.charge = this.on / J.warn;
      return;
    }
    const i = Math.floor(on / J.time);
    if (i >= J.swells.length) {
      this.jamR = this.jamMax = 0;
      this.charge = 0;
      return this.finish(C.pause * 1.5);
    }
    const f = on / J.time - i;
    if (this.n <= i) {
      // It goes off: that's the moment every missile in the air dies.
      this.n = i + 1;
      this.tick = 0;
      g.sfx.play('sonicPulse', i);
      g.jamMissiles();
    }
    this.jamR = 46 + (this.jamMax * J.swells[i] - 46) * Math.sin(Math.PI * f) ** 2;
    this.beat = Math.max(this.beat, Math.sin(Math.PI * f));
    for (const ch of this.chains) ch.live = Math.max(ch.live, 0.6);
    if ((this.tick -= dt) > 0) return;
    this.tick = 0.05;
    g.pulseHit(this.x, this.y - 30, this.jamR, C.emp, true, true);
  }

  // ------------------------------------------------------------- tentacles

  /** Every link has weight, drags in the air going past, and pulls on its neighbours. The bell does the rest. */
  swing(dt) {
    const [sx, sy] = this.shape, k = this.squeeze, c = Math.cos(this.tilt), s = Math.sin(this.tilt), dead = this.state === 'retreat';
    const step = dt * dt, keep = Math.exp(-(dead ? 1.6 : 2.6) * dt), g = this.game;
    this.chains.forEach((ch, i) => {
      ch.live = Math.max(0, ch.live - dt * 2.5);
      const L = ch.nodes, n = L.length - 1, lx = ch.root * sx, ly = ch.arm ? 48 : RIM * sy;
      L[0].x = this.x + lx * c - ly * s;
      L[0].y = this.y + lx * s + ly * c;
      for (let j = 1; j <= n; j++) {
        const q = L[j], u = j / n, vx = (q.x - q.px) * keep, vy = (q.y - q.py) * keep;
        // The stroke runs down them: in with the bell, then out again, a little later toward the tip.
        const wave = dead ? 0 : Math.sin(this.phase - 0.9 - j * 0.3 - ch.lag * 0.1), ripple = dead ? 0 : Math.sin(this.t * 2.4 - j * 0.62 + ch.lag) * (ch.arm ? 0.3 : 1);
        const ax = 45 * u + ch.side * ch.out * (240 * (1 - k) - 210 * k) * (1 - u * 0.4) - ch.side * wave * 190 * u + ripple * 330 * (0.25 + 0.75 * u);
        const ay = 250 + (dead ? 180 : wave * 110 * u);
        q.px = q.x;
        q.py = q.y;
        q.x += vx + ax * step;
        q.y += vy + ay * step;
      }
      for (let pass = 0; pass < 4; pass++) for (let j = 1; j <= n; j++) {
        const a = L[j - 1], b = L[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, pull = (d - ch.seg) / d, f = j === 1 ? 1 : 0.5;
        b.x -= dx * pull * f;
        b.y -= dy * pull * f;
        if (j > 1) {
          a.x += dx * pull * 0.5;
          a.y += dy * pull * 0.5;
        }
      }
      if (this.whip && i < 2 && !dead) this.hold(ch, i * 0.05);
      if (dead) for (const q of L) {
        const floor = g.bg.groundY(q.x, g.scroll) - 4;
        if (q.y < floor) continue;
        q.y = floor;
        q.x -= SCROLL_SPEED * dt; // the ground takes it along
      }
    });
  }

  // ------------------------------------------------------------- the end

  defeat() {
    const g = this.game, bonus = C.bonus * this.visit;
    this.hp = 0;
    this.state = 'retreat'; // the shared name for "beaten, on its way out"
    this.vy = -30;
    this.jamR = this.jamMax = this.charge = 0;
    this.whip = this.zap = null;
    this.timer = 0;
    if (g.player.alive) g.score += bonus;
    g.showBanner('MECHAJELLY SUNK', `BONUS +${bonus}`);
    g.flash = 0.3;
    g.shake = 16;
    g.sfx.play('bigExplode');
    g.sfx.play('jellyDown');
    g.sfx.play('victory');
    const x = clamp(this.x - 60, 80, g.W - 90);
    g.dropBossLoot(x, this.y, this.visit);
    g.spawnPowerup('W', x + 40, this.y - 60); // its pulses are hard on wingmen
  }

  /** The reactor's out and there's nothing to hold it up but its own bell, which makes a poor parachute. */
  sink(dt) {
    const g = this.game, P = g.particles, ground = g.bg.groundY(this.x, g.scroll);
    if (this.timer) {
      // Down. The wreck goes off with the ground.
      this.x -= SCROLL_SPEED * dt;
      if (Math.random() < 0.5) P.smoke(this.x + rand(-90, 90), this.y - rand(10, 70), rand(-190, -130), rand(-90, -40), rand(8, 16), rand(0.8, 1.4), '#2e2a3a');
      if ((this.timer -= dt) <= 0) this.done = true;
      return;
    }
    this.vy += (C.weight - this.vy * 1.5) * dt;
    this.y += this.vy * dt;
    this.phase += dt * 2.6;
    this.x += Math.cos(this.phase) * 46 * dt - 24 * dt;
    this.tilt += (0.32 * Math.sin(this.phase) - this.tilt) * damp(2.4, dt);
    if (Math.random() < 0.7) P.add('spark', this.x + rand(-100, 100), this.y - rand(0, 80), rand(-200, 200), rand(-220, 60), rand(0.2, 0.5), 2, Math.random() < 0.5 ? EMP : '#ffd27a');
    if (Math.random() < 0.5) P.smoke(this.x + rand(-80, 80), this.y - rand(20, 90), rand(-60, 20), -rand(30, 90), rand(6, 13), rand(0.7, 1.2), '#3a3448');
    if (Math.random() < dt * 3.5) {
      P.explosion(this.x + rand(-90, 90), this.y - rand(0, 80), Math.random() < 0.5 ? EMP : '#ffb347', rand(0.7, 1.3));
      g.sfx.play('explode');
    }
    if (this.y + 12 < ground) return;
    this.timer = 1.5;
    this.y = ground - 12;
    for (const [dx, dy, s] of [[0, -20, 3.4], [-80, -10, 2], [80, -10, 2]]) P.explosion(this.x + dx, this.y + dy, dx ? '#ffb347' : EMP, s);
    P.ring(this.x, this.y - 20, EMP, 20, 260, 0.6, 6);
    P.add('glow', this.x, this.y - 30, 0, 0, 0.6, 170, '#bff6ff');
    throwChunks(g, this.x, this.y - 30, 6, { color: '#3f7f95', size: 17, vx: -40, vy: 0 });
    g.air.burst(this.x, this.y - 20, 150);
    g.flash = 0.25;
    g.shake = 20;
    g.sfx.play('bigExplode');
    g.sfx.play('partOff');
  }

  /** Wiped out by a NUKE: no bonus, no drops. */
  annihilate() {
    for (let i = 0; i < 14; i++) this.game.particles.explosion(this.x + rand(-A, A), this.y + rand(-B, 120), i % 2 ? EMP : '#ffb347', 2);
    this.done = true;
  }

  // ------------------------------------------------------------- sound and drawing

  /** What the engine room should be playing (see engines.js): a soft rush with each stroke, and nothing in between. */
  voice() {
    return this.state === 'retreat' || this.squeeze < 0.35 ? [] : [['hover', this.x, (this.squeeze - 0.35) * 0.8, 0.6 + 0.3 * this.squeeze]];
  }

  draw(ctx, x, y, t) {
    ctx.save();
    ctx.translate(x - this.x, y - this.y);
    if (this.timer) ctx.globalAlpha = clamp(this.timer / 0.6, 0, 1);
    const back = [1, 3, 4, 6];
    for (const i of back) drawTentacle(ctx, this.chains[i], this, t);
    drawBell(ctx, this, t, () => {
      for (const ch of this.chains) if (ch.arm) drawTentacle(ctx, ch, this, t);
    });
    this.chains.forEach((ch, i) => {
      if (!ch.arm && !back.includes(i)) drawTentacle(ctx, ch, this, t);
    });
    ctx.restore();
  }

  /** What's about to happen, and the jamming itself. */
  drawLaser(ctx, t) {
    if (this.state !== 'fight') return;
    const F = C.flap;
    if (this.whip && this.on < F.warn + F.time) {
      const r = this.chains[0].nodes[0];
      drawWedge(ctx, r.x, r.y, this.whip, F.half, Math.min(1, this.on / F.warn), this.on > F.warn - F.lock, t);
    }
    if (this.zap) {
      const q = this.zap.chain.nodes[this.zap.node];
      drawReach(ctx, q.x, q.y, C.touch.R, 1 - this.zap.t / C.touch.warn, t);
    }
    if (this.mode === 'jam' && this.jamMax) drawJam(ctx, this.x, this.y - 30, this.jamR, this.jamMax, this.on < C.jam.warn ? this.on / C.jam.warn : 1, t);
  }
}
