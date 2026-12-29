// The Armada Arsenal MegaZorg: the last boss, after wave 60, down in the core. It lives in
// Game.mothership like the other big bosses.
//
// A machine god off a temple wall, a mile of it below the road: falcon, lion, ram and serpent in one.
// It stands the way the kings were always carved, one arm raised to strike, and what's in that hand
// is a tactical nuke.
//
// It comes apart in layers. Eight sections wear gold over steel, and under the steel of three of
// them (chest, waist and ram) is one of the cores that run it: a fusion heart, a dynamo and a
// flywheel. Break all three and it falls. Each one it loses puts its lights out for a moment.
//
// Each attack comes from a part of it, so taking the part takes the attack. The animals have their
// own (beasts.js):
//   gaze       the falcon's eye                   breath    the lion
//   feathers   the falcon's wings                 charge    the ram
//                                                 venom     the serpent
// The rest is the armada's arsenal:
//   nuke       the raised arm, fed by the serpent
//   gatling    the front arm                      broadside whatever guns are still on it
//   overload   its bare cores, when there's nothing else left
import { ZORG as C, GROUND_H } from './config.js';
import { addWreckage, throwChunks } from './debris.js';
import { hurlNuke, drawMark, drawCloud } from './tacnuke.js';
import { BEASTS, VENOM, drawBeasts, drawNeck } from './beasts.js';
import { AT, UPPER, POWER, AMBER, HEART, piece, shardsOf, heart, dynamo, flywheel, barrels } from './zorgart.js';
import { TAU, rand, clamp, damp, lerp, choose, angleDiff, segDist2 } from './utils.js';

const PIVOT = 150;                 // it leans about its hips, this far below its middle
const FRONT = [-94, -34];          // where the front arm hangs from, under the ram
const SKULL = [-20, -54];          // the middle of its head, from the base of its neck
const MUZZLE = 130;                // from the front elbow to the ends of the barrels
const HAND = 104;                  // from the rear elbow to what's in its hand
const BONE = 122;                  // the long bone of a wing
const PATHS = ['chest', 'waist', 'ram'];
// The animals first, with the arsenal in between.
const PLAN = ['breath', 'charge', 'nuke', 'venom', 'gaze', 'feathers', 'gatling', 'charge', 'breath', 'nuke', 'gaze', 'venom', 'broadside', 'feathers'];
const NEEDS = { gaze: 'head', feathers: 'wings', breath: 'chest', charge: 'ram', venom: 'tail', gatling: 'arm', nuke: 'rear' }; // the part each one comes from
const NAMES = { chest: 'LION', waist: 'KILT', ram: 'RAM', head: 'FALCON', arm: 'GAUNTLET', rear: 'THROWING ARM', wings: 'WINGS', tail: 'SERPENT' };
const CORES = { chest: 'HEART', waist: 'DYNAMO', ram: 'FLYWHEEL' };
// Guns bolted to each layer: [section, layer, x, y] on the body (the ram's turns with it).
const GUNS = [
  ['waist', 0, -72, 112], ['waist', 0, -84, 158], ['rear', 0, 106, -132], ['ram', 0, 20, -52], ['chest', 0, 78, -88],
  ['waist', 1, -76, 112], ['waist', 1, -92, 166], ['chest', 1, -98, 2], ['rear', 1, 108, -120], ['ram', 1, 20, -50],
];
const SCALES = { gold: ['#090510', '#12206c', '#2343bd', '#8fb0ff', '#d2942a', '#fff0b8'], steel: ['#090510', '#1d2433', '#4a566d', '#a9b8d4', '#b95d2c', '#ffc89a'] }; // the serpent, layer by layer
const ease = (u) => u * u * (3 - 2 * u);
const joint = (a) => ({ a, v: 0 });

export class Megazorg {
  constructor(game) {
    this.game = game;
    this.visit = 1;
    this.name = 'MEGAZORG';
    this.barColor = AMBER;
    this.labelColor = '#ffe2a0';
    this.rx = 150;
    this.ry = 190;
    this.parts = []; // everything is hit through hits() and damage()
    this.t = 0;
    this.flash = 0;
    this.done = false;
    this.state = 'enter';
    this.sections = Object.fromEntries(Object.entries(C.hp).map(([key, hp]) => [key, { key, hp: hp.slice(), max: hp, at: 0, flash: 0, gone: false, caps: [] }]));
    this.total = PATHS.reduce((s, k) => s + this.sections[k].max.reduce((a, b) => a + b), 0);
    this.reel = 0;         // seconds until its lights come back on
    this.lit = 0;          // how much of it is lit up
    this.charge = 0;       // toward its next big attack
    // The body: a mass on springs, and joints that swing from it.
    this.x = this.px = game.W - C.inset;
    this.y = this.py = C.y + 420;
    this.vx = this.vy = 0;
    this.lean = joint(0);
    this.front = { a: joint(1.75), b: joint(1.95) };
    this.rear = { a: joint(1.3), b: joint(1.5) };
    this.nod = joint(-0.5);
    this.aimRam = joint(-0.25);
    this.spread = joint(0.12);
    this.jaw = 0;
    this.beak = 0;
    this.spin = 0;         // the barrels
    this.spinV = 0;
    this.heat = 0;
    this.turn = 0;         // the dynamo and the flywheel
    this.suck = 0;         // how hard the lion is breathing in
    this.out = 0;          // how far the ram's head has gone from its shoulder
    this.coil = 0;         // the serpent: 0 behind it, 1 round at the front
    this.guns = GUNS.map(([sec, layer, x, y]) => ({ sec, layer, x, y, a: Math.PI, kick: 0, hot: 0, wait: rand(0.5, 2.5) }));
    this.snake = { x: 0, y: 0, vx: 0, vy: 0, a: 0 };
    this.holding = null;   // a nuke: null, 'jaws' or 'hand'
    this.mark = null;
    this.clouds = [];      // off its nukes
    this.step = 0;
    this.begin('calm');
    this.snakeHome(true);
    this.measure();
    game.sfx.play('rumble');
  }

  // ------------------------------------------------------------- where everything is

  /** A point on the body, in the world. */
  pt(mx, my) {
    const c = Math.cos(this.lean.a), s = Math.sin(this.lean.a), y = my - PIVOT;
    return { x: this.x + mx * c - y * s, y: this.y + PIVOT + mx * s + y * c };
  }

  /** A point given in a part's own frame: `o` is its joint, `a` how it's turned. */
  off(o, a, x, y) {
    const c = Math.cos(a), s = Math.sin(a);
    return { x: o.x + x * c - y * s, y: o.y + x * s + y * c };
  }
  get elbow() {
    const s = this.pt(...FRONT);
    return this.off(s, this.front.a.a, UPPER, 0);
  }
  get muzzle() {
    return this.off(this.elbow, this.front.b.a, MUZZLE, 0);
  }
  get rearElbow() {
    return this.off(this.pt(...AT.rear), this.rear.a.a, UPPER, 0);
  }
  get hand() {
    return this.off(this.rearElbow, this.rear.b.a, HAND, -8);
  }
  get skull() {
    return this.off(this.pt(...AT.neck), this.nod.a + this.lean.a, ...SKULL);
  }
  /** The falcon's eye. */
  get eye() {
    return this.off(this.skull, this.nod.a + this.lean.a, -34, -10);
  }
  /** The back of the lion's throat. */
  get maw() {
    return this.pt(AT.maw[0], AT.maw[1] + this.jaw * 5);
  }
  /** Where the ram's head belongs, where it is now, and the front of its face. */
  get ramHome() {
    return this.pt(...AT.ram);
  }
  get ramAt() {
    const h = this.ramHome;
    return this.out ? { x: h.x + Math.cos(this.line) * this.out, y: h.y + Math.sin(this.line) * this.out } : h;
  }
  get ramTurn() {
    return this.aimRam.a + this.lean.a;
  }
  get ramNose() {
    return this.off(this.ramAt, this.ramTurn, -84, 12);
  }
  /** What the serpent spits from. */
  get fangs() {
    return this.off(this.snake, this.snake.a, -40 - 16 * this.coil, 2);
  }

  gunAt(q) {
    return q.sec === 'ram' ? this.off(this.ramAt, this.ramTurn, q.x, q.y) : this.pt(q.x, q.y);
  }

  /** A feather's root and the way it points. side: -1 or 1. row 0 is the long ones. u: along the bone. */
  feather(side, row, u) {
    const root = this.pt(...AT.wings[side < 0 ? 0 : 1]), k = this.spread.a, sway = Math.sin(this.t * 1.7 + u * 2.4 + side) * 0.035 - this.vy * 0.0007 * (1 - u);
    const b = lerp(0.16, 0.86, k) + this.lean.a * side, at = BONE * (row ? 0.14 + 0.72 * u : 0.36 + 0.64 * u);
    const f = b + lerp(1.32, -0.16, u) * lerp(0.42, 1, k) + sway + (row ? 0.1 : 0);
    return { x: root.x + side * Math.sin(b) * at, y: root.y - Math.cos(b) * at, a: Math.atan2(-Math.cos(f), side * Math.sin(f)), l: (row ? 0.76 : 0.98) * lerp(0.86, 1.1, u) };
  }

  /** The solid shapes this step. */
  measure() {
    const S = this.sections, cap = (s, p, q, r) => s.caps.push([p.x, p.y, q.x, q.y, r]);
    for (const s of Object.values(S)) s.caps.length = 0;
    const pt = (x, y) => this.pt(x, y);
    if (!S.chest.gone) {
      if (S.chest.at < 2) {
        cap(S.chest, pt(-26, 4), pt(-22, 20), 68);
        cap(S.chest, pt(46, -36), pt(38, 30), 48);
        cap(S.chest, pt(-60, -72), pt(66, -76), 24);
      } else cap(S.chest, pt(...AT.heart), pt(...AT.heart), 52);
    }
    if (!S.waist.gone) {
      if (S.waist.at < 2) {
        cap(S.waist, pt(-40, 106), pt(44, 106), 26);
        cap(S.waist, pt(-52, 184), pt(58, 184), 42);
      } else cap(S.waist, pt(...AT.dynamo), pt(...AT.dynamo), 44);
    }
    if (!S.ram.gone) {
      const r = this.ramAt, ra = this.ramTurn;
      if (S.ram.at < 2) {
        cap(S.ram, this.off(r, ra, -56, 14), this.off(r, ra, 4, -4), 32);
        cap(S.ram, this.off(r, ra, -76, 16), this.off(r, ra, -56, 14), 16);
        if (this.out > 8) cap(S.ram, this.ramHome, r, 15); // its neck
      } else cap(S.ram, r, r, 38);
    }
    if (!S.tail.gone) {
      const h = this.snake;
      cap(S.tail, this.off(h, h.a, -26 - 14 * this.coil, 0), this.off(h, h.a, 12, 0), 17 + 13 * this.coil);
      cap(S.tail, h, this.spine(0.72), 10);
    }
    if (!S.arm.gone) {
      const s = pt(...FRONT), e = this.elbow;
      cap(S.arm, s, e, 17);
      cap(S.arm, e, this.muzzle, 20);
    }
    if (!S.rear.gone) {
      const s = pt(AT.rear[0] + 4, AT.rear[1] - 10), e = this.rearElbow;
      cap(S.rear, s, s, 42);
      cap(S.rear, s, e, 18);
      cap(S.rear, e, this.hand, 18);
    }
    if (!S.head.gone) {
      const h = this.skull, a = this.nod.a + this.lean.a;
      cap(S.head, this.off(h, a, -56, 0), this.off(h, a, 6, -4), 26);
      cap(S.head, this.off(h, a, 28, 0), this.off(h, a, 16, 66), 24);
      const sun = this.off(h, a, -13, -71);
      cap(S.head, sun, sun, 28);
    }
    if (!S.wings.gone) for (const side of [-1, 1]) {
      const root = this.pt(...AT.wings[side < 0 ? 0 : 1]), tip = this.feather(side, 0, 1), mid = this.feather(side, 0, 0.42);
      cap(S.wings, root, tip, 22);
      cap(S.wings, tip, this.off(tip, tip.a, 78, 0), 20);
      cap(S.wings, mid, this.off(mid, mid.a, 74, 0), 24);
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of Object.values(S)) for (const c of s.caps) {
      x0 = Math.min(x0, c[0] - c[4], c[2] - c[4]);
      x1 = Math.max(x1, c[0] + c[4], c[2] + c[4]);
      y0 = Math.min(y0, c[1] - c[4], c[3] - c[4]);
      y1 = Math.max(y1, c[1] + c[4], c[3] + c[4]);
    }
    this.box = [x0, y0, x1, y1];
  }

  gap(s, x, y) {
    let d = Infinity;
    for (const c of s.caps) d = Math.min(d, Math.sqrt(segDist2(x, y, c[0], c[1], c[2], c[3])) - c[4]);
    return d;
  }

  hits(x, y, r, shrink = 1) {
    const [x0, y0, x1, y1] = this.box;
    if (x + r < x0 || x - r > x1 || y + r < y0 || y - r > y1) return false;
    for (const s of Object.values(this.sections)) for (const c of s.caps) if (segDist2(x, y, c[0], c[1], c[2], c[3]) < (c[4] * shrink + r) ** 2) return true;
    // The frame is solid too, if you fly into it.
    if (shrink === 1) return false;
    const a = this.pt(-4, -70), b = this.pt(0, 190);
    return segDist2(x, y, a.x, a.y, b.x, b.y) < (62 * shrink + r) ** 2;
  }

  distTo(x, y) {
    return Math.max(0, Math.min(1e6, ...Object.values(this.sections).filter((s) => !s.gone).map((s) => this.gap(s, x, y))));
  }

  /** Homing weapons go for a bare core, then whatever is most worn. */
  get target() {
    let best = this.sections.chest, low = Infinity;
    for (const k of PATHS) {
      const s = this.sections[k];
      if (s.gone) continue;
      const v = s.hp[s.at] / s.max[s.at] - s.at * 2;
      if (v < low) [low, best] = [v, s];
    }
    const c = best.caps[0] || [this.x, this.y, this.x, this.y];
    return { x: (c[0] + c[2]) / 2, y: (c[1] + c[3]) / 2 };
  }

  get left() {
    return PATHS.reduce((sum, k) => { const s = this.sections[k]; return sum + s.hp.reduce((a, h, i) => a + (i < s.at || s.gone ? 0 : Math.max(0, h)), 0); }, 0) / this.total;
  }

  get meter() {
    return { fill: this.left, label: `MEGAZORG · CORES ${PATHS.filter((k) => !this.sections[k].gone).length}` };
  }

  // It has no parts the game hits one by one (see parts).
  partPos() {
    return this;
  }
  partAt() {
    return null;
  }
  damagePart() {}

  /** Breathing in: how fast something at (x, y) is carried toward the lion's mouth. */
  current(x, y) {
    if (this.suck <= 0) return [0, 0];
    const m = this.maw, dx = m.x - x, dy = m.y - y, d = Math.hypot(dx, dy) || 1, v = this.suck * (C.breath.far + C.breath.near * Math.exp(-d / 240));
    return [(dx / d) * v, (dy / d) * v];
  }

  // ------------------------------------------------------------- taking damage

  damage(d, hx, hy, quiet = false) {
    if (this.state !== 'fight') return;
    let best = null, near = Infinity;
    for (const s of Object.values(this.sections)) {
      if (s.gone) continue;
      const q = this.gap(s, hx, hy);
      if (q < near) [near, best] = [q, s];
    }
    if (best) this.hurt(best, d, hx, hy, quiet);
  }

  blastParts(x, y, R, dmg, flat = false) {
    if (this.state !== 'fight') return;
    for (const s of Object.values(this.sections)) {
      if (s.gone) continue;
      const d = Math.max(0, this.gap(s, x, y));
      if (d < R) this.hurt(s, dmg * C.splash * (flat ? 1 : 1 - d / R), s.caps[0][0], s.caps[0][1], true);
    }
  }

  /** One of its own nukes, too close to home. */
  scorch(x, y, R) {
    if (this.state !== 'fight') return;
    for (const s of Object.values(this.sections)) if (!s.gone && this.gap(s, x, y) < R) this.hurt(s, 420, x, y, true);
  }

  hurt(s, d, hx, hy, quiet) {
    if (this.state !== 'fight' || s.gone) return;
    const g = this.game, P = g.particles, core = s.at === 2;
    s.flash = quiet ? Math.max(s.flash, 0.025) : 0.05;
    if (!quiet) {
      P.hit(hx, hy, core ? HEART : s.at ? '#c8d6f0' : '#ffd98a');
      g.sfx.play('strike', 'metal');
    }
    s.hp[s.at] -= d * (core ? C.coreMul : 1);
    if (s.hp[s.at] <= 0) this.strip(s);
  }

  /** A layer gives way. `free`: nobody earned it. */
  strip(s, free) {
    const g = this.game, P = g.particles, core = s.at === 2, last = s.at === s.max.length - 1, c = s.caps[0] || [this.x, this.y, this.x, this.y], x = (c[0] + c[2]) / 2, y = (c[1] + c[3]) / 2;
    this.shed(s, last && !core);
    // Its guns go with it.
    for (const q of this.guns) if (q.sec === s.key && q.layer === s.at) {
      const p = this.gunAt(q);
      P.explosion(p.x, p.y, '#ffb347', 1);
      this.toss(q.layer ? 'gun.steel' : 'gun.gold', p.x, p.y, q.a, 1, 1, 0.5);
    }
    s.hp[s.at] = 0;
    s.at++;
    s.flash = 0;
    if (last) s.gone = true;
    this.knock(x, y, last ? 1.6 : 1);
    P.explosion(x, y, core ? HEART : last ? '#ffb347' : AMBER, core ? 3.4 : 2.4);
    P.ring(x, y, core ? HEART : '#ffd98a', 14, core ? 260 : 170, 0.5, core ? 8 : 5);
    for (let i = 0; i < 10; i++) P.smoke(x + rand(-40, 40), y + rand(-40, 40), rand(-120, 30), rand(-110, 10), rand(8, 17), rand(0.9, 1.6), '#4a3d4f');
    g.air.burst(x, y, core ? 190 : 130);
    g.shake = Math.max(g.shake, core ? 22 : 14);
    g.flash = Math.max(g.flash, core ? 0.3 : 0.12);
    g.sfx.play('armourBreak', 1);
    g.sfx.play('bigExplode');
    const open = !last && s.at === 2;
    P.text(x, y - 56, core ? `${CORES[s.key]} DESTROYED` : last ? `${NAMES[s.key]} DESTROYED` : open ? `${CORES[s.key]} EXPOSED` : 'ARMOUR BROKEN', core ? HEART : open ? POWER : '#ffe2a0', core || open ? 18 : 15);
    if (open) g.sfx.play('coreOut');
    if (g.player.alive && !free) g.addScore(core ? C.score.core : last ? C.score.limb : C.score.layer, x, y);
    // Whatever it was doing with that part, it isn't now.
    if ((last || s.at === 2) && NEEDS[this.mode] === s.key) this.rest();
    if (s.key === 'ram' && s.at === 2) this.out = 0;
    if (s.key === 'rear' && last) this.dropNuke();
    if (core) { // and there goes a third of its power
      this.rest();
      this.reel = C.reel;
      g.sfx.play('zorgPowerDown');
    }
    if (PATHS.every((k) => this.sections[k].gone)) this.defeat();
  }

  /** The blow rocks it. */
  knock(x, y, hard) {
    this.vx = Math.min(260, this.vx + 120 * hard);
    this.lean.v += clamp((this.y + PIVOT - y) / 260, -0.3, 1.2) * 1.5 * hard;
    this.nod.v += rand(2, 5) * hard;
    this.spread.v -= 4 * hard;
    for (const j of [this.front.a, this.rear.a, this.rear.b]) j.v += rand(-3, 3) * hard;
  }

  // ------------------------------------------------------------- pieces coming off

  /** Throw a painted piece off as wreckage, whole or in `n` shards. */
  toss(name, ox, oy, a, n, k = 1, mass = 0, wear = 2) {
    const g = this.game, flip = k < 0;
    k = Math.abs(k);
    for (const [sx, sy, cell] of n > 1 ? shardsOf(name, n) : [[0, 0, null]]) {
      const c = Math.cos(a), s = Math.sin(a), lx = sx * k, ly = sy * k * (flip ? -1 : 1), x = ox + lx * c - ly * s, y = oy + lx * s + ly * c;
      const xs = cell ? cell.map((p) => p[0]) : [-26, 26], ys = cell ? cell.map((p) => p[1]) : [-12, 12];
      addWreckage(g, {
        shape: 'rod', len: (Math.max(...xs) - Math.min(...xs)) * k * 0.8, thick: (Math.max(...ys) - Math.min(...ys)) * k * 0.8, x, y, a, av: rand(-6, 6), t: 0, rest: false, life: 8, mass,
        vx: this.vx * 0.4 + (x - this.x) * 1.3 + rand(-170, 70), vy: this.vy * 0.4 + clamp((y - this.y) * 0.7, -160, 60) - rand(90, 330),
        draw: (ctx) => {
          ctx.scale(k, flip ? -k : k);
          if (cell) {
            ctx.beginPath();
            cell.forEach(([px, py], i) => (i ? ctx.lineTo(px - sx, py - sy) : ctx.moveTo(px - sx, py - sy)));
            ctx.clip();
          }
          ctx.translate(-sx, -sy);
          piece(ctx, name, { wear });
        },
      });
    }
  }

  /** What a section loses with the layer it's just lost. `whole`: the limb itself comes away. */
  shed(s, whole) {
    const L = ['gold', 'steel'][s.at], o = this.pt(0, 0), la = this.lean.a, g = this.game;
    if (s.key === 'chest') {
      if (L) {
        this.toss(`chest.${L}`, o.x, o.y, la, 8, 1, 1.5);
        this.toss(`jaw.${L}`, o.x, o.y, la, 2, 1, 0.6);
      } else this.toss('chest.core', o.x, o.y, la, 6, 1, 0.6);
    } else if (s.key === 'waist') this.toss(L ? `waist.${L}` : 'waist.core', o.x, o.y, la, L ? 7 : 5, 1, L ? 1.2 : 0.5);
    else if (s.key === 'ram') {
      const r = this.ramAt;
      this.toss(L ? `ram.${L}` : 'ram.core', r.x, r.y, this.ramTurn, L ? 5 : 3, 1, 1.1);
    } else if (s.key === 'tail') {
      const h = this.snake;
      this.toss(`snake.${L}`, h.x, h.y, h.a, 1, 1.25, 0.5);
      for (let i = 1; i < 8; i++) this.tossCoil(this.spine(i / 8), this.spine((i + 1) / 8), i / 8, L, whole);
    } else if (s.key === 'head') {
      const h = this.skull, a = this.nod.a + la;
      this.toss(`head.${L}`, h.x, h.y, a, whole ? 3 : 5, 1, 0.9);
      if (whole) this.toss('beak', h.x, h.y, a, 1, 1, 0.3);
      else this.dropSun(h, a);
    } else if (s.key === 'arm' || s.key === 'rear') {
      const f = s.key === 'arm', sh = this.pt(...(f ? FRONT : AT.rear)), j = f ? this.front : this.rear, e = f ? this.elbow : this.rearElbow;
      this.toss(`upper.${L}`, sh.x, sh.y, j.a.a, whole ? 1 : 3, 1, 0.9);
      this.toss(f ? `gauntlet.${L}` : `bracer.${L}`, e.x, e.y, j.b.a, whole ? 1 : 3, 1, 0.9);
      if (!f) this.toss(`pauldron.${L}`, sh.x, sh.y, la, 3, 1, 0.8);
      if (!f && whole) this.toss('claw.front', this.hand.x, this.hand.y, j.b.a, 1, 1.35, 0.3);
    } else {
      // Feathers: some spin away, some just flutter down.
      for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
        const f = this.feather(side, i % 2, i / 8);
        this.toss(`feather.${L}`, f.x, f.y, f.a, 1, 0.9 * f.l, 0);
      }
      if (L === 'gold') for (let i = 0; i < 14; i++) g.particles.add('spark', this.x + rand(-170, 170), this.y - rand(90, 240), rand(-90, 90), rand(-60, 60), rand(0.6, 1.3), 2, i % 2 ? AMBER : '#6d98ff');
    }
  }

  /** A length of serpent. The first layer is only its scales. */
  tossCoil(a, b, u, L, whole) {
    const l = Math.hypot(b.x - a.x, b.y - a.y) + 6, w = lerp(22, 12, u) * (whole ? 1 : 0.7), [, dark, mid, light] = SCALES[L];
    addWreckage(this.game, {
      shape: 'rod', len: l * 0.8, thick: w, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, a: Math.atan2(b.y - a.y, b.x - a.x), av: rand(-7, 7), t: 0, rest: false, life: 7, mass: whole ? 0.5 : 0, vx: rand(-220, 120), vy: -rand(80, 320),
      draw: (ctx) => {
        for (const [k, color, d] of [[1.24, '#090510', 0], [1, dark, 0], [0.6, mid, -1.5], [0.18, light, -w * 0.24]]) {
          ctx.fillStyle = color;
          ctx.fillRect(-l / 2 - (k > 1 ? 1.5 : 0), d - (w * k) / 2, l + (k > 1 ? 3 : 0), w * k);
        }
      },
    });
  }

  /** The sun off its crown. It's round, so it rolls. */
  dropSun(h, a) {
    const p = this.off(h, a, -13, -71);
    this.toss('crown', h.x, h.y, a, 3, 1, 0.3);
    addWreckage(this.game, {
      shape: 'ball', r: 27, x: p.x, y: p.y, a: 0, av: -3, t: 0, rest: false, life: 9, mass: 2.2, vx: -190, vy: -210,
      draw: (ctx) => {
        const q = ctx.createRadialGradient(-8, -9, 2, 0, 0, 28);
        [[0, '#fff0e6'], [0.3, '#ff9b74'], [0.7, '#d64626'], [1, '#6a1408']].forEach(([o, k]) => q.addColorStop(o, k));
        ctx.fillStyle = q;
        ctx.strokeStyle = '#ffd670';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(60,10,4,0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-17, 0);
        ctx.lineTo(17, 0);
        ctx.moveTo(0, -17);
        ctx.lineTo(0, 17);
        ctx.stroke();
      },
    });
  }

  dropNuke() {
    if (this.holding) this.toss('tacnuke', this.hand.x, this.hand.y, rand(TAU), 1, 1.1, 0.2, 0);
    this.holding = null;
    this.mark = null;
  }

  // ------------------------------------------------------------- the fight

  get rage() {
    return 1 - this.left;
  }
  /** Seconds, shorter the angrier it is. */
  quick(s) {
    return s / (1 + C.rage * this.rage);
  }
  bare() {
    return PATHS.filter((k) => !this.sections[k].gone && this.sections[k].at === 2);
  }

  begin(mode) {
    this.mode = mode;
    this.on = 0;
    this.count = 0;
    this.fired = false;
    this.shots = 0;
    this.mark = null;
    this.suck = 0;
    this.fresh = true;     // until its first step
  }

  rest() {
    if (this.holding) this.dropNuke();
    this.begin('calm');
  }

  update(dt) {
    const g = this.game;
    this.px = this.x;
    this.py = this.y;
    this.t += dt;
    for (const s of Object.values(this.sections)) s.flash = Math.max(0, s.flash - dt);
    for (const c of this.clouds) c.t += dt;
    this.clouds = this.clouds.filter((c) => c.t < c.life);
    if (this.state === 'retreat') return this.collapse(dt);
    if (this.state === 'enter') this.arise(dt);
    else if (this.reel > 0) {
      if ((this.reel -= dt) <= 0) g.sfx.play('zorgPowerUp');
    } else {
      this.on += dt;
      if (BEASTS[this.mode]) BEASTS[this.mode](this, dt, g, g.player);
      else this[this.mode](dt, g, g.player);
      this.fresh = this.fresh && this.on === 0; // (it has just begun something else)
      if (this.mode !== 'broadside') this.chatter(dt, g.player);
    }
    this.body(dt);
    this.measure();
    this.bleed(dt);
  }

  /** Up out of the dark, with nothing lit. */
  arise(dt) {
    const g = this.game, k = clamp((this.t + dt) / C.rise, 0, 1);
    this.y = lerp(C.y + 420, C.y, ease(k));
    g.shake = Math.max(g.shake, 3.4 * (1 - k) + 1);
    if (Math.random() < 0.6) { const x = this.x + rand(-190, 190); g.particles.smoke(x, g.H - GROUND_H - 4, rand(-60, 60), -rand(20, 90), rand(8, 16), rand(0.8, 1.5), '#3a4260'); }
    if (k < 1) return;
    this.state = 'fight';
    this.reel = 0.6; // it stands there in the dark for a moment. Then the lights come on
    g.shake = 12;
    g.sfx.play('shockwave');
  }

  /** Awake, and not reeling. */
  get up() {
    return this.state === 'fight' && this.reel <= 0;
  }

  /** Every joint on its own spring, all of it slack when there's no power to hold it up. */
  body(dt) {
    const g = this.game, p = g.player, t = this.t, M = this.mode, on = this.on, { up } = this;
    this.lit += ((up ? 1 : 0.07) - this.lit) * damp(up ? 2.2 : 4, dt);
    const spring = (j, to, w, z = 1.5, angle = true) => { j.v += (w * w * (angle ? angleDiff(j.a, to) : to - j.a) - z * w * j.v) * dt; j.a += j.v * dt; };
    if (this.state !== 'enter') {
      const hx = g.W - C.inset + Math.sin(t * 0.47) * 12, hy = C.y + Math.sin(t * 0.83) * 8 + (up ? 0 : 16);
      this.vx += ((hx - this.x) * 20 - this.vx * 6.5) * dt;
      this.vy += ((hy - this.y) * 16 - this.vy * 6) * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
    }
    spring(this.lean, (up ? Math.sin(t * 0.6) * 0.018 : -0.05) + (M === 'nuke' ? this.wound * 0.1 : 0) + (M === 'breath' ? (this.suck > 0 ? 0.07 : -0.05) : 0), 5, 1.1);
    // The head and the ram follow you, as far as they can turn. The falcon looks where it's burning.
    const h = this.skull, toward = (q, lim) => clamp(angleDiff(Math.PI, Math.atan2(p.y - q.y, p.x - q.x)), -lim, lim);
    spring(this.nod, !up ? -0.5 : M === 'gaze' && this.look ? clamp(-this.look.a, -0.56, 0.3) - this.lean.a : p.alive ? toward(h, 0.34) + (M === 'breath' ? 0.1 : 0) : 0, !up ? 3.4 : M === 'gaze' ? 9 : 5, 1.3);
    if (M === 'charge' && this.line !== undefined) spring(this.aimRam, angleDiff(Math.PI, this.line) - this.lean.a, 14, 1.7);
    else {
      this.out = Math.max(0, this.out - C.charge.back * dt); // it was interrupted
      spring(this.aimRam, !up ? -0.3 : p.alive ? toward(this.ramHome, 0.5) - this.lean.a : 0, 4, 1.7);
    }
    // Front arm: the elbow hangs, the gauntlet points at you.
    const e = this.elbow, aim = p.alive ? Math.PI + clamp(angleDiff(Math.PI, Math.atan2(p.y - e.y, p.x - e.x)), -0.8, 0.8) : Math.PI;
    spring(this.front.a, up ? 1.98 + Math.sin(t * 0.9) * 0.05 : 1.72, 5, 1.2);
    if (M === 'gatling' && on > C.gatling.warn) this.front.b.a += clamp(angleDiff(this.front.b.a, aim), -C.gatling.turn * dt, C.gatling.turn * dt);
    else spring(this.front.b, up ? aim : 1.86, up ? 5 : 3.6, 1.4);
    // Rear arm: raised to strike.
    const w = this.wound = M === 'nuke' ? clamp((on - this.readyAt) / C.nuke.wind, 0, 1) : 0, thrown = M === 'nuke' && on > this.throwAt;
    const reach = M === 'nuke' && this.sections.tail.gone && on < this.readyAt * 0.55; // no serpent: it fetches its own
    spring(this.rear.a, thrown ? -2.35 : !up || reach ? 1.38 : -0.78 + 0.42 * w + Math.sin(t * 0.8 + 1) * 0.04, thrown ? 24 : up ? 7 : 3.6, thrown ? 1.1 : 1.4);
    spring(this.rear.b, thrown ? -3.0 : !up || reach ? 1.6 : -2.12 + 0.62 * w + Math.sin(t * 0.8) * 0.05, thrown ? 27 : up ? 7 : 3.4, thrown ? 1 : 1.4);
    spring(this.spread, !up ? 0.14 : M === 'feathers' ? 1.12 : 0.84 + Math.sin(t * 1.1) * 0.06, M === 'feathers' ? 9 : 3.8, 1.2, false);
    this.jaw += ((M === 'breath' ? (this.suck > 0 ? 0.75 : 1) : up ? 0.12 + 0.1 * Math.sin(t * 1.3) : 0.34) - this.jaw) * damp(M === 'breath' ? 8 : 4, dt);
    this.beak += ((M === 'feathers' || M === 'gaze' ? 1 : 0.1) - this.beak) * damp(6, dt);
    // The barrels, and the machines inside.
    this.spinV += ((M === 'gatling' && on < C.gatling.warn + C.gatling.time ? 34 : 0) - this.spinV) * damp(2.6, dt);
    this.spin += this.spinV * dt;
    this.heat = Math.max(0, this.heat - dt * 0.5);
    this.turn += (3 + 15 * this.lit) * dt;
    for (const q of this.guns) {
      const at = this.gunAt(q), to = p.alive && up ? Math.atan2(p.y - at.y, p.x - at.x) : Math.PI - 0.4;
      q.a += clamp(angleDiff(q.a, to), -2 * dt, 2 * dt);
      q.kick = Math.max(0, q.kick - dt * 5);
      q.hot = Math.max(0, q.hot - dt * 2.4);
    }
    this.serpent(dt, up);
  }

  // ---- the serpent

  snakeHome(now) {
    // Behind the hip, or reared up in front of the kilt.
    const t = this.t, k = ease(this.coil), q = this.pt(lerp(158 + Math.sin(t * 0.9) * 16, -172 + Math.sin(t * 2.3) * 7, k), lerp(34 + Math.sin(t * 1.3) * 20, 104 + Math.sin(t * 3.1) * 7, k));
    if (now) Object.assign(this.snake, q);
    return q;
  }

  /** A point along its body: 0 at the hip, 1 behind its head. */
  spine(u) {
    const h = this.snake, k = ease(this.coil), a = this.pt(...AT.tail), b = this.pt(lerp(188, 26, k), lerp(118, 236, k)), c = { x: h.x + lerp(62, 74, k), y: h.y + lerp(34, 60, k) }, v = 1 - u, w = [v ** 3, 3 * v * v * u, 3 * v * u * u, u ** 3];
    return { x: w[0] * a.x + w[1] * b.x + w[2] * c.x + w[3] * (h.x + 12), y: w[0] * a.y + w[1] * b.y + w[2] * c.y + w[3] * h.y + Math.sin(this.t * 2.2 - u * 6) * 20 * u * v };
  }

  /** It hangs about until the arm wants another nuke, then fetches one. Or it comes round the front to spit. */
  serpent(dt, up) {
    const s = this.snake, on = this.on, there = !this.sections.tail.gone, M = this.mode;
    this.coil += ((up && M === 'venom' ? 1 : 0) - this.coil) * damp(4.2, dt);
    let to = up ? this.snakeHome() : this.pt(150, 150), w = M === 'venom' ? 9 : 5;
    if (M === 'nuke' && on < this.readyAt) {
      const u = on / this.readyAt;
      to = u < 0.42 ? this.pt(...AT.magazine) : this.hand;
      w = 13;
      if (u > (there ? 0.4 : 0.5) && !this.holding) this.holding = there ? 'jaws' : 'hand';
    } else if (M === 'nuke' && this.holding === 'jaws') {
      this.holding = 'hand';
      this.game.sfx.play('nukeGrip');
    }
    s.vx += ((to.x - s.x) * w * w - s.vx * 1.6 * w) * dt;
    s.vy += ((to.y - s.y) * w * w - s.vy * 1.6 * w) * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.a += (clamp(s.vy * 0.0014, -0.7, 0.7) + (this.holding === 'jaws' ? 0.3 : 0) + 0.5 * this.coil - s.a) * damp(6, dt);
  }

  // ---- choosing

  calm(dt, g, p) {
    if (!p.alive || p.entry > 0) return;
    this.charge += dt / lerp(C.refill[0], C.refill[1], this.rage);
    if (this.charge < 1) return;
    this.charge = 0;
    for (let i = 0; i < PLAN.length; i++) if (this.start(PLAN[this.step++ % PLAN.length])) return;
    this.start('overload');
  }

  able(mode) {
    if (mode === 'broadside') return this.guns.some((q) => this.gunLive(q));
    const s = this.sections[NEEDS[mode]];
    return !s || (!s.gone && s.at < 2); // under the armour there's only a core, not an animal
  }

  gunLive(q) {
    const s = this.sections[q.sec];
    return !s.gone && s.at === q.layer;
  }

  start(mode) {
    if (!this.able(mode)) return false;
    const g = this.game, N = C.nuke;
    this.begin(mode);
    if (mode === 'nuke') {
      this.readyAt = this.quick(N.feed) * (this.sections.tail.gone ? 1.6 : 1);
      this.throwAt = this.readyAt + this.quick(N.wind);
    }
    const sound = { broadside: 'gunCharge', gatling: 'gatSpin', nuke: 'nukeFeed', overload: 'tankCharge' }[mode];
    if (sound) g.sfx.play(sound);
    return true;
  }

  // ---- attacks

  /** One gun goes off. `off`: how far wide of you it's aimed. */
  shot(q, wide) {
    const g = this.game, B = C.guns, m = this.off(this.gunAt(q), q.a, q.layer ? 50 : 40, 0);
    for (const y of q.layer ? [-6, 6] : [0]) { const b = this.off(m, q.a, 0, y); g.fireEnemy('big', b.x, b.y, q.a + wide + (y ? 0.012 * y : 0), B.speed + 20 * q.layer, q.layer ? '#ff8a4a' : '#ffcf5a'); }
    q.kick = 1;
    this.flare(m, q.a, 1);
    this.vx += 9;
    g.sfx.play('cannonade');
  }

  /** Every gun still on it picks its own moment. */
  chatter(dt, p) {
    if (!p.alive || p.entry > 0) return;
    const k = 1 + C.rage * this.rage;
    for (const q of this.guns) {
      if (!this.gunLive(q) || (q.wait -= dt * k) > 0) continue;
      q.wait = rand(...C.guns.chatter);
      this.shot(q, rand(-0.16, 0.16));
    }
  }

  /** All of them together, in a ripple. */
  broadside(dt, g, p) {
    const B = C.guns, live = this.guns.filter((q) => this.gunLive(q)), on = this.on - this.quick(B.warn);
    if (on < 0) for (const q of live) q.hot = 1 + on / B.warn;
    while (this.count < live.length * B.rounds && on > this.count * B.every) {
      const q = live[this.count % live.length], round = Math.floor(this.count++ / live.length);
      // At you, then to either side, so standing still and running are both wrong.
      if (p.alive) for (const wide of round % 2 ? [-0.13, 0.13] : [0]) this.shot(q, wide + rand(-0.03, 0.03));
    }
    if (!live.length || on > live.length * B.rounds * B.every + 0.5) this.rest();
  }

  flare(m, a, k) {
    const P = this.game.particles;
    P.add('glow', m.x, m.y, 0, 0, 0.08, 15 * k, '#ffd98a');
    for (let i = 0; i < 3; i++) P.add('spark', m.x, m.y, Math.cos(a) * rand(120, 420) + rand(-70, 70), Math.sin(a) * rand(120, 420) + rand(-70, 70), rand(0.08, 0.2), 1.8, '#ffe2a0');
  }

  /** The barrels wind up, then it hoses the air behind you: it can only swing so fast. */
  gatling(dt, g, p) {
    const A = C.gatling, on = this.on - A.warn;
    if (on < 0) return;
    while (this.count < A.time / A.every && on > this.count * A.every) {
      this.count++;
      this.heat = Math.min(1, this.heat + 0.05);
      const m = this.muzzle, a = this.front.b.a;
      if (p.alive) g.fireEnemy('needle', m.x, m.y, a + rand(-A.spread, A.spread), A.speed, '#ffcf5a');
      this.front.b.v += rand(-0.7, 0.7);
      this.vx += 3.4;
      this.flare(m, a, 0.7);
      g.sfx.play('gatShot');
    }
    if (on > A.time + 0.45) this.rest();
  }

  /** Fed, cocked, thrown. */
  nuke(dt, g, p) {
    const N = C.nuke, on = this.on;
    if (on > this.readyAt * 0.75 && on < this.throwAt + N.swing && !this.fired) {
      if (p.alive && (!this.mark || on < this.throwAt)) this.mark = { x: clamp(p.x, 60, g.W * 0.62), y: clamp(p.y, 50, g.H - GROUND_H - 40) };
    }
    if (on > this.throwAt && this.count === 0) {
      this.count = 1;
      g.sfx.play('nukeThrow');
    }
    if (on > this.throwAt + N.swing * 0.8 && !this.fired) {
      this.fired = true;
      const h = this.hand;
      if (this.holding && this.mark) hurlNuke(g, h.x, h.y, this.mark.x, this.mark.y);
      this.holding = null;
      this.mark = null;
      this.vx -= 60;
      this.lean.v -= 0.9;
    }
    if (on < this.throwAt + N.swing + 0.55) return;
    // Late on, there's another one straight after.
    if (this.rage > 0.6 && !this.shots) {
      this.begin('nuke');
      this.shots = 1;
      this.readyAt = this.quick(N.feed) * (this.sections.tail.gone ? 1.6 : 0.75);
      this.throwAt = this.readyAt + this.quick(N.wind);
      g.sfx.play('nukeFeed');
      return;
    }
    this.rest();
  }

  /** Nothing left to fire but itself. */
  overload(dt, g, p) {
    const O = C.overload, on = this.on - O.warn, from = this.bare();
    if (!from.length && on < 0) return on > -0.1 ? this.rest() : undefined;
    while (this.count < from.length && on > this.count * 0.34) {
      const at = this.coreAt(from[this.count++]), turn = rand(TAU);
      if (p.alive) for (let i = 0; i < O.count; i++) g.fireEnemy('orb', at.x, at.y, turn + (i / O.count) * TAU, O.speed, i % 2 ? POWER : HEART);
      g.particles.ring(at.x, at.y, HEART, 10, 130, 0.35, 5);
      g.sfx.play('shockwave');
    }
    if (on > from.length * 0.34 + 0.6) this.rest();
  }

  coreAt(key) {
    return this.pt(...(key === 'chest' ? AT.heart : key === 'waist' ? AT.dynamo : AT.ram));
  }

  /** Smoke and arcs from where it's been opened up. */
  bleed(dt) {
    const P = this.game.particles;
    for (const s of Object.values(this.sections)) {
      if (!s.at || !s.caps.length || Math.random() > dt * 5 * s.at) continue;
      const c = choose(s.caps), x = lerp(c[0], c[2], Math.random()) + rand(-20, 20), y = lerp(c[1], c[3], Math.random()) + rand(-20, 20);
      if (Math.random() < 0.6) P.smoke(x, y, rand(-50, -10), rand(-60, -20), rand(3, 7), rand(0.7, 1.2), '#3a3550');
      else for (let i = 0; i < 4; i++) P.add('spark', x, y, rand(-120, 120), rand(-140, 60), rand(0.15, 0.4), 1.6, i % 2 ? '#ffd27a' : POWER);
    }
  }

  // ------------------------------------------------------------- the end of it

  defeat() {
    const g = this.game;
    this.state = 'retreat';
    this.end = 0;
    this.stage = 0;
    this.mark = null;
    this.suck = this.out = 0;
    if (g.player.alive) g.score += C.bonus;
    g.showBanner('MEGAZORG DESTROYED', `BONUS +${C.bonus.toLocaleString('en-US')}`);
    g.banner.dur = 4;
    g.sfx.play('zorgPowerDown');
    g.sfx.play('zorgFall');
    g.shake = 24;
    g.flash = 0.4;
    for (const b of g.eBullets.list) if (!b.dead) {
      b.dead = true;
      g.particles.add('glow', b.x, b.y, 0, -20, 0.3, 8, AMBER);
    }
    this.dropNuke();
  }

  /** Everything that's still on it lets go, a piece at a time, and it sinks back where it came from. */
  collapse(dt) {
    const g = this.game, P = g.particles, S = this.sections, t = (this.end += dt), T = C.fall;
    this.lit = Math.max(0, 0.5 * Math.sin(t * 31) * Math.exp(-t * 0.7));
    const slack = (j, to, w) => { j.v += (w * w * angleDiff(j.a, to) - 0.9 * w * j.v) * dt; j.a += j.v * dt; };
    slack(this.front.a, 1.7, 4);
    slack(this.front.b, 1.8, 4);
    slack(this.rear.a, 1.35, 4);
    slack(this.rear.b, 1.5, 4);
    slack(this.nod, -0.62, 3.4);
    slack(this.lean, -0.34 * ease(clamp(t / T, 0, 1)), 2.6);
    this.spread.a += (0.02 - this.spread.a) * damp(2, dt);
    this.jaw += (1 - this.jaw) * damp(2, dt);
    const sink = Math.max(0, t - 2.4);
    this.y = C.y + sink * sink * 17 + Math.sin(t * 40) * 1.6;
    this.x += Math.sin(t * 33) * 0.7;
    this.serpent(dt, false);
    this.measure();
    g.shake = Math.max(g.shake, 5);
    if (Math.random() < dt * 9) {
      const x = this.x + rand(-120, 120), y = Math.min(this.y + rand(-190, 150), g.H - GROUND_H - 10);
      P.explosion(x, y, choose(['#ffb347', HEART, POWER]), rand(1, 2.2));
      if (Math.random() < 0.5) g.air.burst(x, y, 70);
      g.sfx.play('explode');
    }
    const off = [[0.6, 'wings'], [1.0, 'tail'], [1.4, 'arm'], [1.8, 'rear'], [2.3, 'head'], [3.1, 'ram'], [3.8, 'waist'], [4.4, 'chest']];
    while (this.stage < off.length && t > off[this.stage][0]) {
      const s = S[off[this.stage++][1]];
      if (s.gone) continue;
      this.shed(s, true);
      s.gone = true;
      const c = s.caps[0] || [this.x, this.y];
      P.explosion(c[0], c[1], '#ffb347', 2.4);
      g.shake = Math.max(g.shake, 14);
      g.sfx.play('bigExplode');
    }
    if (t < T) return;
    const y = Math.min(this.y, g.H - 90);
    g.whiteout = Math.max(g.whiteout, 0.9);
    g.shake = 30;
    g.air.burst(this.x, y, 330);
    P.ring(this.x, y, '#ffffff', 20, 620, 0.7, 9);
    P.ring(this.x, y, AMBER, 20, 460, 0.9, 6);
    for (let i = 0; i < 5; i++) P.explosion(this.x + rand(-110, 110), y + rand(-90, 40), choose([AMBER, HEART, '#ffb347']), 3);
    throwChunks(g, this.x, y, 9, { color: '#d2942a', size: 17, vx: -90, vy: -160 });
    g.sfx.play('nuke');
    g.sfx.play('victory');
    g.dropBossLoot(this.x - 150, 250, 3);
    this.done = true;
  }

  /**
   * The player's own NUKE. It's too big to go in one: it loses a layer of armour off everything. The
   * cores are built to stand worse than that, so they're left for your guns.
   * Returns what to tell the player, or false if it was already falling.
   */
  survivesNuke() {
    if (this.state === 'retreat') return false;
    const armoured = Object.values(this.sections).filter((s) => !s.gone && s.at < 2);
    for (const s of armoured) this.strip(s, true);
    return armoured.length ? 'ARMOUR STRIPPED' : 'ITS CORES HELD';
  }

  // ------------------------------------------------------------- drawing

  wear(s) {
    const k = s.hp[s.at] / s.max[s.at];
    return k > 0.66 ? 0 : k > 0.33 ? 1 : 2;
  }

  draw(ctx, x, y, t) {
    const g = this.game, S = this.sections, { W } = g, glow = (c, r) => g.sprites.glow(c, r);
    const turned = (o, a, fn) => { ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(a); fn(); ctx.restore(); };
    const look = (s) => ['gold', 'steel'][s.at], lit = (s) => (s.at ? 0.3 + 0.7 * this.lit : this.lit) * (0.86 + 0.14 * Math.sin(t * 7)), o = (s) => ({ wear: this.wear(s), glow: lit(s), flash: s.flash });
    for (const c of this.clouds) drawCloud(ctx, c, glow);
    ctx.save();
    // It stands behind the road, a long way down.
    ctx.beginPath();
    const left = this.out ? -160 : this.x - 420; // the ram's head can get right across
    ctx.moveTo(W + 60, -60);
    ctx.lineTo(left, -60);
    for (let q = left; q < W + 80; q += 20) ctx.lineTo(q, g.bg.groundY(q, g.scroll) + 1);
    ctx.lineTo(W + 80, -60);
    ctx.clip();
    ctx.translate(x - this.x, y - this.y);
    this.drawWings(ctx, S.wings, o(S.wings));
    if (!S.tail.gone) this.drawSnake(ctx, S.tail, o(S.tail), t);
    if (!S.rear.gone) {
      const L = look(S.rear), sh = this.pt(...AT.rear), e = this.rearElbow, h = this.hand, a = this.rear.b.a;
      turned(sh, this.rear.a.a, () => piece(ctx, `upper.${L}`, o(S.rear)));
      turned(h, a - 0.1, () => { ctx.scale(1.4, 1.4); piece(ctx, 'claw.back'); });
      if (this.holding === 'hand') turned(this.off(h, a, 16, 6), a + 1.5, () => { ctx.scale(1.35, 1.35); piece(ctx, 'tacnuke', { glow: Math.sin(t * 24) > 0 ? 1 : 0.2 }); });
      turned(e, a, () => piece(ctx, `bracer.${L}`, o(S.rear)));
      turned(h, a - 0.1, () => { ctx.scale(1.4, 1.4); piece(ctx, 'claw.front', { glow: this.lit }); });
      turned(sh, this.lean.a, () => piece(ctx, `pauldron.${L}`, o(S.rear)));
    }
    // The body.
    turned({ x: this.x, y: this.y + PIVOT }, this.lean.a, () => {
      ctx.translate(0, -PIVOT);
      piece(ctx, 'frame');
      if (S.waist.at === 2 && !S.waist.gone) {
        dynamo(ctx, glow, this.turn * 1.6, 0.35 + 0.65 * this.lit);
        piece(ctx, 'waist.core', o(S.waist));
      } else if (!S.waist.gone) piece(ctx, `waist.${look(S.waist)}`, o(S.waist));
      if (S.chest.at === 2 && !S.chest.gone) {
        piece(ctx, 'chest.core', o(S.chest));
        heart(ctx, glow, t, 0.45 + 0.55 * this.lit);
      } else if (!S.chest.gone) {
        const L = look(S.chest);
        piece(ctx, `chest.${L}`, o(S.chest));
        this.drawMaw(ctx, glow, t);
        ctx.save();
        ctx.translate(0, this.jaw * 15);
        piece(ctx, `jaw.${L}`, { ...o(S.chest) });
        ctx.restore();
      }
      // What's been burnt out.
      for (const [k, [cx, cy], r] of [['chest', AT.heart, 48], ['waist', AT.dynamo, 38]]) if (S[k].gone) this.ember(ctx, glow, cx, cy, r, t);
      // Lost in the dark, further down.
      const q = ctx.createLinearGradient(0, 118, 0, 220);
      q.addColorStop(0, 'rgba(5,7,18,0)');
      q.addColorStop(1, 'rgba(5,7,18,0.94)');
      ctx.fillStyle = q;
      ctx.fillRect(-150, 118, 300, 230);
    });
    this.drawHead(ctx, S.head, look(S.head), o(S.head), turned);
    if (!S.arm.gone) {
      const L = look(S.arm), e = this.elbow;
      turned(this.pt(...FRONT), this.front.a.a, () => piece(ctx, `upper.${L}`, o(S.arm)));
      turned(e, this.front.b.a, () => { barrels(ctx, this.spin, this.heat); piece(ctx, `gauntlet.${L}`, o(S.arm)); });
    }
    const r = this.ramAt, bare = S.ram.at === 2, shoulder = () => {
      piece(ctx, 'ram.core', bare ? o(S.ram) : { glow: this.lit });
      flywheel(ctx, glow, this.turn, 0.35 + 0.65 * this.lit);
    };
    if (S.ram.gone) turned(r, 0, () => this.ember(ctx, glow, 0, 0, 26, t));
    else if (bare) turned(r, this.ramTurn, shoulder);
    else {
      if (this.out > 8) { // what its head was hiding, and what it's on the end of
        turned(this.ramHome, this.lean.a, shoulder);
        drawNeck(ctx, this.ramHome, r);
      }
      const eager = this.mode === 'charge' ? 0.75 + 0.25 * Math.sin(t * 40) : 0;
      turned(r, this.ramTurn, () => piece(ctx, `ram.${look(S.ram)}`, { ...o(S.ram), glow: Math.max(lit(S.ram), eager) }));
    }
    for (const q of this.guns) {
      if (!this.gunLive(q)) continue;
      turned(this.gunAt(q), q.a, () => {
        ctx.translate(-q.kick * 7, 0);
        piece(ctx, q.layer ? 'gun.steel' : 'gun.gold', { glow: this.lit });
        if (q.hot > 0) {
          ctx.globalCompositeOperation = 'lighter';
          const k = 20 * q.hot;
          ctx.drawImage(glow('#ffb347', 8), (q.layer ? 50 : 40) - k, -k, k * 2, k * 2);
        }
      });
    }
    ctx.restore();
  }

  ember(ctx, glow, x, y, r, t) {
    const a = ctx.globalAlpha;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * (0.4 + 0.2 * Math.sin(t * 5 + x));
    ctx.drawImage(glow('#ff5a2a', 16), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = 'source-over';
  }

  drawWings(ctx, s, o) {
    const L = ['gold', 'steel'][s.at];
    for (const side of [-1, 1]) {
      const root = this.pt(...AT.wings[side < 0 ? 0 : 1]), k = lerp(0.16, 0.86, this.spread.a) + this.lean.a * side, tip = { x: root.x + side * Math.sin(k) * BONE, y: root.y - Math.cos(k) * BONE };
      if (L) for (const [row, n] of [[0, 9], [1, 7]]) for (let i = 0; i < n; i++) {
        const f = this.feather(side, row, i / (n - 1));
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.a);
        ctx.scale(f.l, side * f.l);
        piece(ctx, `feather.${L}`, { ...o, wear: i % 3 === row ? o.wear : 0 });
        ctx.restore();
      }
      // The bone.
      ctx.lineCap = 'round';
      for (const [w, color, d] of [[17, '#090510', 0], [13, '#272e3d', 0], [8, '#505d74', -1.5], [2.6, '#9caac6', -3.6]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(root.x, root.y + d);
        ctx.lineTo(tip.x, tip.y + d);
        ctx.stroke();
      }
      if (L === 'gold') for (let i = 0; i < 6; i++) {
        const f = this.feather(side, 1, i / 5.4);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.a);
        ctx.scale(1, side);
        piece(ctx, 'covert', { glow: o.glow });
        ctx.restore();
      }
    }
  }

  /** The back of its throat, and whatever it's about to breathe on you. */
  drawMaw(ctx, glow, t) {
    const k = this.mode === 'breath' && this.state === 'fight' ? clamp(this.on / C.breath.warn, 0, 1) : 0, [x, y] = AT.maw, r = 10 + 10 * this.jaw + 40 * k + 3 * Math.sin(t * 30) * k;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.2 + 0.4 * this.lit + 0.4 * k;
    ctx.drawImage(glow(k > 0.6 ? '#ffd27a' : '#ff7a2a', 14), x - r, y + this.jaw * 5 - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  drawHead(ctx, s, L, o, turned) {
    if (s.gone) return;
    turned(this.skull, this.nod.a + this.lean.a, () => {
      if (!s.at) {
        piece(ctx, 'crown', o);
        // The sun on its crown fills up as it gets ready for something.
        const k = Math.max(this.charge, this.mode === 'calm' ? 0 : 1) * this.lit, r = 34 + 26 * k;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.25 + 0.6 * k;
        ctx.drawImage(this.game.sprites.glow('#ff9a4a', 20), -13 - r, -71 - r, r * 2, r * 2);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.save();
      ctx.translate(-34, 13);
      ctx.rotate(-0.3 * this.beak);
      ctx.translate(34, -13);
      piece(ctx, 'beak');
      ctx.restore();
      const gazing = this.mode === 'gaze' && this.state === 'fight' && this.look;
      piece(ctx, `head.${L}`, gazing ? { ...o, glow: 1 } : o);
      if (!gazing || this.fresh) return;
      if (this.on > C.gaze.warn && !this.look.open) { // blinking
        ctx.fillStyle = s.at ? '#3d485c' : '#8a5a16';
        ctx.strokeStyle = '#090510';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-50, -9);
        ctx.quadraticCurveTo(-33, -21, -15, -10);
        ctx.quadraticCurveTo(-33, -1, -50, -9);
        ctx.fill();
        ctx.stroke();
        return;
      }
      const r = 20 + 16 * clamp(this.on / C.gaze.warn, 0, 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.game.sprites.glow(s.at ? '#ff5a3a' : '#ffd27a', 14), -34 - r, -10 - r, r * 2, r * 2);
      ctx.globalCompositeOperation = 'source-over';
    });
  }

  drawSnake(ctx, s, o, t) {
    const h = this.snake, n = 17, L = ['gold', 'steel'][s.at], C6 = SCALES[L], pts = Array.from({ length: n + 1 }, (_, i) => this.spine(i / n));
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [k, color, d] of [[1, C6[0], 0], [0.8, C6[1], 0], [0.52, C6[2], -1.5], [0.16, C6[3], -4]]) for (let i = 0; i < n; i++) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lerp(25, 13 + 7 * this.coil, i / n) * k;
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y + d);
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y + d);
      ctx.stroke();
    }
    for (let i = 1; i < n; i += 2) {
      const w = lerp(11, 6 + 3 * this.coil, i / n);
      ctx.save();
      ctx.translate(pts[i].x, pts[i].y);
      ctx.rotate(Math.atan2(pts[i + 1].y - pts[i - 1].y, pts[i + 1].x - pts[i - 1].x));
      ctx.fillStyle = C6[0];
      ctx.fillRect(-3.4, -w - 1.4, 6.8, w * 2 + 2.8);
      ctx.fillStyle = C6[4];
      ctx.fillRect(-2.2, -w, 4.4, w * 2);
      ctx.fillStyle = C6[5];
      ctx.fillRect(-2.2, -w * 0.7, 4.4, w * 0.36);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.a);
    if (this.holding === 'jaws') {
      ctx.save();
      ctx.translate(-34, 4);
      ctx.rotate(1.5);
      ctx.scale(1.35, 1.35);
      piece(ctx, 'tacnuke', { glow: Math.sin(t * 24) > 0 ? 1 : 0.2 });
      ctx.restore();
    }
    if (this.coil > 0.1) { // full of it
      const r = 44 * this.coil * (1 + 0.1 * Math.sin(t * 14));
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.75 * this.coil;
      ctx.drawImage(this.game.sprites.glow(VENOM, 18), -r - 8, -r, r * 2, r * 2);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    const k = ease(this.coil); // reared up, with its hood spread
    ctx.scale(1.25 + 0.6 * k, 1.25 + 0.95 * k);
    piece(ctx, `snake.${L}`, o);
    ctx.restore();
  }

  /** Over everything: what the animals are up to, and where the nuke will land. */
  drawLaser(ctx, t) {
    drawBeasts(ctx, this, t);
    if (this.mark) drawMark(ctx, this.mark.x, this.mark.y, 0.12 + 0.3 * this.wound, t, true);
  }
}
