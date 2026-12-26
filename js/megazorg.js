// The Armada Arsenal MegaZorg: the last boss, after wave 60, down in the core. It lives in
// Game.mothership like the other big bosses.
//
// A machine god off a temple wall, a mile of it below the road: falcon, lion, ram and serpent in one.
// It stands the way the kings were always carved, one arm raised to strike, and what's in that hand
// is a tactical nuke.
//
// It comes apart in layers. Seven sections wear gold over steel, and under the steel of three of
// them (chest, waist and ram) is one of the cores that make its power. Break all three and it falls.
//
// Its big weapons need more current than it can make, so reactors fly in and feed it through
// cables (reactors.js). While they do, its armour is electric: whatever hits it is burnt off in a
// flash of arc, and hardly anything gets through. Kill the reactors, and until the next ones arrive
// the lights are out, the weapons are dead and it's only metal.
//
// Each attack comes from a part of it, so taking the part takes the attack:
//   broadside  whatever guns are still on it      gatling   the front arm
//   roar       the lion                           rail      the ram, whose horn is the coil
//   feathers   the wings                          nuke      the raised arm, fed by the serpent
//   overload   its bare cores, when there's nothing else left
import { ZORG as C, GROUND_H, PLAYER, WINGMAN } from './config.js';
import { addWreckage, throwChunks } from './debris.js';
import { Grid } from './reactors.js';
import { hurlNuke, drawMark, drawCloud } from './tacnuke.js';
import { arc } from './depths.js';
import { AT, UPPER, POWER, AMBER, HEART, piece, shardsOf, heart, dynamo, flywheel, barrels } from './zorgart.js';
import { TAU, rand, clamp, damp, lerp, choose, angleDiff, segDist2, hexToRgba } from './utils.js';

const PIVOT = 150;                 // it leans about its hips, this far below its middle
const FRONT = [-94, -34];          // where the front arm hangs from, under the ram
const SKULL = [-20, -54];          // the middle of its head, from the base of its neck
const MUZZLE = 130;                // from the front elbow to the ends of the barrels
const HAND = 104;                  // from the rear elbow to what's in its hand
const BONE = 122;                  // the long bone of a wing
const PATHS = ['chest', 'waist', 'ram'];
const PLAN = ['roar', 'nuke', 'gatling', 'rail', 'broadside', 'feathers', 'nuke', 'roar', 'rail', 'gatling', 'feathers', 'broadside'];
const LATER = new Set(['rail', 'feathers']); // not until some of its armour is off
const NAMES = { chest: 'LION', waist: 'KILT', ram: 'RAM', head: 'FALCON', arm: 'GAUNTLET', rear: 'THROWING ARM', wings: 'WINGS' };
const CORES = { chest: 'HEART', waist: 'DYNAMO', ram: 'FLYWHEEL' };
// Guns bolted to each layer: [section, layer, x, y] on the body (the ram's turns with it).
const GUNS = [
  ['waist', 0, -72, 112], ['waist', 0, -84, 158], ['rear', 0, 106, -132], ['ram', 0, 20, -52], ['chest', 0, 78, -88],
  ['waist', 1, -76, 112], ['waist', 1, -92, 166], ['chest', 1, -98, 2], ['rear', 1, 108, -120], ['ram', 1, 20, -50],
];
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
    this.parts = []; // everything is hit through hits() and damage(), except the reactors
    this.t = 0;
    this.flash = 0;
    this.done = false;
    this.state = 'enter';
    this.sections = Object.fromEntries(Object.entries(C.hp).map(([key, hp]) => [key, { key, hp: hp.slice(), max: hp, at: 0, flash: 0, gone: false, caps: [] }]));
    this.total = PATHS.reduce((s, k) => s + this.sections[k].max.reduce((a, b) => a + b), 0);
    this.grid = new Grid(this);
    this.set = 0;          // how many lots of reactors have been sent for
    this.dark = true;      // no power
    this.wait = 0;         // seconds until the next lot
    this.told = 0;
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
    this.guns = GUNS.map(([sec, layer, x, y]) => ({ sec, layer, x, y, a: Math.PI, kick: 0, hot: 0, wait: rand(0.5, 2.5) }));
    this.snake = { x: 0, y: 0, vx: 0, vy: 0, a: 0 };
    this.holding = null;   // a nuke: null, 'jaws' or 'hand'
    this.slug = null;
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

  socket(i) {
    return this.pt(...AT.sockets[i]);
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
  get railMuzzle() {
    return this.off(this.pt(...AT.ram), this.aimRam.a + this.lean.a, -118, 24);
  }

  gunAt(q) {
    return q.sec === 'ram' ? this.off(this.pt(...AT.ram), this.aimRam.a + this.lean.a, q.x, q.y) : this.pt(q.x, q.y);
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
    const r = pt(...AT.ram), ra = this.aimRam.a + this.lean.a;
    if (!S.ram.gone) {
      if (S.ram.at < 2) {
        cap(S.ram, this.off(r, ra, -56, 14), this.off(r, ra, 4, -4), 32);
        cap(S.ram, this.off(r, ra, -114, 24), this.off(r, ra, -60, 24), 8);
      } else cap(S.ram, r, r, 38);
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

  /** Homing weapons go for the reactors, then a bare core, then whatever is most worn. */
  get target() {
    const near = this.grid.list.reduce((a, r) => (r.alive && r.y > 0 && (!a || r.x < a.x) ? r : a), null);
    if (near) return { x: near.x, y: near.y };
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
    const kA = this.grid.kA;
    const cores = PATHS.filter((k) => !this.sections[k].gone).length;
    return { fill: this.left, label: `MEGAZORG · ${kA ? `${kA} kA: ARMOUR ELECTRIC` : this.awake ? 'POWER OUT' : 'WAKING'} · CORES ${cores}` };
  }

  // ---- reactors are the parts the game hits one by one
  partAt(x, y, r) {
    return this.grid.at(x, y, r);
  }
  partPos(r) {
    return r;
  }
  damagePart(r, d, hx, hy, quiet = false) {
    if (this.state === 'fight') this.grid.hurt(r, d, hx, hy, quiet);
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
    for (const r of this.grid.list.slice()) {
      const d = Math.max(0, Math.hypot(r.x - x, r.y - y) - r.r);
      if (r.alive && d < R) this.grid.hurt(r, dmg * (flat ? 1 : 1 - d / R), r.x, r.y, true);
    }
    for (const s of Object.values(this.sections)) {
      if (s.gone) continue;
      const d = Math.max(0, this.gap(s, x, y));
      if (d < R) this.hurt(s, dmg * C.splash * (flat ? 1 : 1 - d / R), s.caps[0][0], s.caps[0][1], true);
    }
  }

  /** One of its own nukes, too close to home. */
  scorch(x, y, R) {
    if (this.state !== 'fight') return;
    for (const r of this.grid.list.slice()) if (r.alive && Math.hypot(r.x - x, r.y - y) < R + 46) this.grid.hurt(r, 1e4, r.x, r.y, true);
    for (const s of Object.values(this.sections)) if (!s.gone && this.gap(s, x, y) < R) this.hurt(s, 420, x, y, true);
  }

  get electric() {
    return this.grid.amps > 0.3;
  }

  hurt(s, d, hx, hy, quiet) {
    if (this.state !== 'fight' || s.gone) return;
    const g = this.game, P = g.particles, core = s.at === 2;
    if (this.electric) {
      // The current burns it off before it gets anywhere.
      d *= C.electric;
      if (!quiet || Math.random() < 0.12) {
        for (let i = 0; i < 3; i++) P.add('spark', hx, hy, rand(-240, 40), rand(-190, 190), rand(0.1, 0.24), rand(1, 2), i ? POWER : '#ffffff');
        P.add('glow', hx, hy, 0, 0, 0.09, 9, POWER);
        g.sfx.play('zapArmour');
      }
      if (this.told < 2 && this.zapped !== this.set) {
        this.zapped = this.set;
        this.told++;
        P.text(hx - 30, hy - 30, 'ELECTRIC ARMOUR: HIT THE REACTORS', POWER, 14);
      }
    } else {
      s.flash = quiet ? Math.max(s.flash, 0.025) : 0.05;
      if (!quiet) {
        P.hit(hx, hy, core ? HEART : s.at ? '#c8d6f0' : '#ffd98a');
        g.sfx.play('strike', 'metal');
      }
    }
    s.hp[s.at] -= d * (core ? C.coreMul : 1);
    if (s.hp[s.at] <= 0) this.strip(s);
  }

  /** A layer gives way. `free`: nobody earned it. */
  strip(s, free) {
    const g = this.game, P = g.particles, core = s.at === 2, last = s.at === s.max.length - 1, c = s.caps[0] || [this.x, this.y, this.x, this.y], x = (c[0] + c[2]) / 2, y = (c[1] + c[3]) / 2;
    this.shed(s, last && !core);
    this.torn = true;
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
    g.sfx.play('armourBreak');
    g.sfx.play('bigExplode');
    const open = !last && s.at === 2;
    P.text(x, y - 56, core ? `${CORES[s.key]} DESTROYED` : last ? `${NAMES[s.key]} DESTROYED` : open ? `${CORES[s.key]} EXPOSED` : 'ARMOUR BROKEN', core ? HEART : open ? POWER : '#ffe2a0', core || open ? 18 : 15);
    if (open) g.sfx.play('coreOut');
    if (g.player.alive && !free) g.addScore(core ? C.score.core : last ? C.score.limb : C.score.layer, x, y);
    // Whatever it was doing with that part, it isn't now.
    if (last && { arm: 'gatling', rear: 'nuke', wings: 'feathers' }[s.key] === this.mode) this.rest();
    if ((core || last) && { chest: 'roar', ram: 'rail' }[s.key] === this.mode) this.rest();
    if (s.key === 'rear' && last) this.dropNuke();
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
      const r = this.pt(...AT.ram);
      this.toss(L ? `ram.${L}` : 'ram.core', r.x, r.y, this.aimRam.a + la, L ? 5 : 3, 1, 1.1);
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
    if (this.slug && (this.slug.t += dt) > C.rail.trail) this.slug = null;
    for (const c of this.clouds) c.t += dt;
    this.clouds = this.clouds.filter((c) => c.t < c.life);
    if (this.state === 'retreat') return this.collapse(dt);
    this.grid.update(dt);
    if (this.state === 'enter') this.arise(dt);
    else {
      this.supply(dt);
      this.on += dt;
      if (this.mode !== 'calm' && this.dark && !this.bare().length && this.mode !== 'nuke') this.rest(); // dead in its hands
      this[this.mode](dt, g, g.player);
      if (this.electric && this.mode !== 'broadside') this.chatter(dt, g.player);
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
    this.wait = 0.4;
    g.shake = 12;
    g.sfx.play('shockwave');
  }

  /** A reactor has died with its cable still in: everything left in it goes into the armour there. */
  backfire(socket) {
    if (this.state !== 'fight') return;
    const g = this.game, at = this.socket(socket), s = [['ram', 'chest', 'waist', 'chest'][socket], ...PATHS].map((k) => this.sections[k]).find((q) => !q.gone);
    for (let i = 0; i < 22; i++) g.particles.add('spark', at.x, at.y, rand(-330, 330), rand(-330, 330), rand(0.2, 0.5), rand(1.4, 3), i % 3 ? POWER : '#ffffff');
    g.particles.ring(at.x, at.y, POWER, 6, 90, 0.35, 5);
    s.flash = 0.12;
    s.hp[s.at] -= C.reactors.dump;
    if (s.hp[s.at] <= 0) this.strip(s);
  }

  /** Its reactors: who's feeding it, and when the next ones are due. */
  supply(dt) {
    const g = this.game, S = C.reactors, on = this.electric;
    if (on && this.dark) {
      this.dark = false;
      this.awake = true;
      g.sfx.play('zorgPowerUp');
    } else if (!on && !this.dark) {
      this.dark = true;
      this.wait = S.outage;
      g.sfx.play('zorgPowerDown');
      g.particles.text(this.x - 40, this.y - 190, 'POWER OUT', '#ffffff', 20);
    }
    if (!this.dark || this.grid.coming || !g.player.alive || (this.wait -= dt) > 0) return;
    this.grid.call(S.sets[Math.min(this.set, S.sets.length - 1)]);
    if (!this.set++) {
      g.showBanner('REACTORS INBOUND', 'SHOOT THEM DOWN TO CUT ITS POWER');
      g.banner.dur = 3.6;
    }
    this.wait = 1.5;
  }

  /** Every joint on its own spring, all of it slack when there's no power to hold it up. */
  body(dt) {
    const g = this.game, p = g.player, t = this.t, M = this.mode, on = this.on, up = !this.dark || this.bare().length > 0 || M === 'nuke';
    this.lit += ((this.dark ? 0.07 + 0.3 * (this.bare().length > 0) : Math.min(1, 0.45 + this.grid.amps * 0.3)) - this.lit) * damp(this.dark ? 3 : 1.8, dt);
    const spring = (j, to, w, z = 1.5, angle = true) => { j.v += (w * w * (angle ? angleDiff(j.a, to) : to - j.a) - z * w * j.v) * dt; j.a += j.v * dt; };
    if (this.state !== 'enter') {
      const hx = g.W - C.inset + Math.sin(t * 0.47) * 12, hy = C.y + Math.sin(t * 0.83) * 8 + (up ? 0 : 16);
      this.vx += ((hx - this.x) * 20 - this.vx * 6.5) * dt;
      this.vy += ((hy - this.y) * 16 - this.vy * 6) * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
    }
    spring(this.lean, (up ? Math.sin(t * 0.6) * 0.018 : -0.05) + (M === 'nuke' ? this.wound * 0.1 : 0) + (M === 'roar' ? -0.05 : 0), 5, 1.1);
    // The head and the ram follow you, as far as they can turn.
    const h = this.skull, r = this.railMuzzle, toward = (q, lim) => clamp(angleDiff(Math.PI, Math.atan2(p.y - q.y, p.x - q.x)), -lim, lim);
    spring(this.nod, up && p.alive ? toward(h, 0.34) + (M === 'roar' ? 0.12 : 0) : up ? 0 : -0.5, up ? 5 : 3.4, 1.3);
    if (!(M === 'rail' && on > this.lockAt)) spring(this.aimRam, up && p.alive ? toward(r, 0.62) - this.lean.a : up ? 0 : -0.3, M === 'rail' ? 9 : 4, 1.7);
    // Front arm: the elbow hangs, the gauntlet points at you.
    const e = this.elbow, aim = p.alive ? Math.PI + clamp(angleDiff(Math.PI, Math.atan2(p.y - e.y, p.x - e.x)), -0.8, 0.8) : Math.PI;
    spring(this.front.a, up ? 1.98 + Math.sin(t * 0.9) * 0.05 : 1.72, 5, 1.2);
    if (M === 'gatling' && on > C.gatling.warn) this.front.b.a += clamp(angleDiff(this.front.b.a, aim), -C.gatling.turn * dt, C.gatling.turn * dt);
    else spring(this.front.b, up ? aim : 1.86, up ? 5 : 3.6, 1.4);
    // Rear arm: raised to strike.
    const w = this.wound = M === 'nuke' ? clamp((on - this.readyAt) / C.nuke.wind, 0, 1) : 0, thrown = M === 'nuke' && on > this.throwAt;
    spring(this.rear.a, thrown ? -2.35 : !up ? 1.32 : -0.78 + 0.42 * w + Math.sin(t * 0.8 + 1) * 0.04, thrown ? 24 : up ? 7 : 3.6, thrown ? 1.1 : 1.4);
    spring(this.rear.b, thrown ? -3.0 : !up ? 1.5 : -2.12 + 0.62 * w + Math.sin(t * 0.8) * 0.05, thrown ? 27 : up ? 7 : 3.4, thrown ? 1 : 1.4);
    spring(this.spread, !up ? 0.14 : M === 'feathers' ? 1.12 : 0.84 + Math.sin(t * 1.1) * 0.06, M === 'feathers' ? 9 : 3.8, 1.2, false);
    this.jaw += ((M === 'roar' ? 1 : up ? 0.12 + 0.1 * Math.sin(t * 1.3) : 0.34) - this.jaw) * damp(M === 'roar' ? 8 : 4, dt);
    this.beak += ((M === 'feathers' || M === 'nuke' ? 1 : 0.1) - this.beak) * damp(6, dt);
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
    const q = this.pt(158 + Math.sin(this.t * 0.9) * 16, 34 + Math.sin(this.t * 1.3) * 20);
    if (now) Object.assign(this.snake, q);
    return q;
  }

  /** It hangs about until the arm wants another nuke, then fetches one from the magazine. */
  serpent(dt, up) {
    const s = this.snake, on = this.on;
    let to = up ? this.snakeHome() : this.pt(150, 150), w = 5;
    if (this.mode === 'nuke' && on < this.readyAt) {
      const u = on / this.readyAt;
      to = u < 0.42 ? this.pt(...AT.magazine) : this.hand;
      w = 13;
      if (u > 0.4 && !this.holding) this.holding = 'jaws';
    } else if (this.mode === 'nuke' && this.holding === 'jaws') {
      this.holding = 'hand';
      this.game.sfx.play('nukeGrip');
    }
    s.vx += ((to.x - s.x) * w * w - s.vx * 1.6 * w) * dt;
    s.vy += ((to.y - s.y) * w * w - s.vy * 1.6 * w) * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.a += (clamp(s.vy * 0.0014, -0.7, 0.7) + (this.holding === 'jaws' ? 0.3 : 0) - s.a) * damp(6, dt);
  }

  // ---- choosing

  calm(dt, g, p) {
    if (!p.alive || p.entry > 0) return;
    const supply = this.grid.amps / 2 + this.bare().length * C.backup;
    this.charge += (dt * supply) / lerp(C.refill[0], C.refill[1], this.rage);
    if (this.charge < 1) return;
    this.charge = 0;
    for (let i = 0; i < PLAN.length; i++) if (this.start(PLAN[this.step++ % PLAN.length])) return;
    this.start('overload');
  }

  able(mode) {
    const S = this.sections;
    if (LATER.has(mode) && !this.torn) return false;
    if (mode === 'broadside') return this.guns.some((q) => this.gunLive(q));
    if (mode === 'overload') return true;
    return !S[{ gatling: 'arm', roar: 'chest', rail: 'ram', feathers: 'wings', nuke: 'rear' }[mode]].gone && !(mode === 'roar' && S.chest.at === 2) && !(mode === 'rail' && S.ram.at === 2);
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
      this.readyAt = this.quick(N.feed);
      this.throwAt = this.readyAt + this.quick(N.wind);
    }
    if (mode === 'rail') this.lockAt = this.quick(C.rail.warn) - C.rail.lock;
    if (mode !== 'overload') this.grid.surge(mode === 'rail' ? 0.55 : 0.4);
    g.sfx.play({ broadside: 'gunCharge', gatling: 'gatSpin', roar: 'zorgBreath', rail: 'railCharge', feathers: 'wingFlare', nuke: 'nukeFeed', overload: 'tankCharge' }[mode]);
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

  /** While there's power, every gun still on it picks its own moment. */
  chatter(dt, p) {
    if (!p.alive || p.entry > 0) return;
    const k = clamp(this.grid.amps / 2, 0.5, 1.5) * (1 + C.rage * this.rage);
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

  /** The lion: a breath in, then two walls of fire with gaps, and a shove. */
  roar(dt, g, p) {
    const R = C.roar, warn = this.quick(R.warn), on = this.on - warn, m = this.pt(...AT.maw), P = g.particles;
    if (on < 0) {
      const a = rand(TAU), d = rand(50, 130);
      P.add('spark', m.x + Math.cos(a) * d, m.y + Math.sin(a) * d, -Math.cos(a) * d * 3.4, -Math.sin(a) * d * 3.4, 0.28, rand(1.2, 2.6), choose([HEART, '#ffb0ec', AMBER]));
      return;
    }
    if (this.count < R.fans.length && on > this.count * R.gap) {
      const i = this.count++, n = R.fans[i], aim = p.alive ? clamp(angleDiff(Math.PI, Math.atan2(p.y - m.y, p.x - m.x)), -0.5, 0.5) : 0;
      if (!i) {
        this.vx += 170;
        this.lean.v += 0.5;
        this.grid.surge(1);
        g.shake = Math.max(g.shake, 11);
        g.sfx.play('zorgRoar');
        if (p.alive && !p.shieldOn) p.knockX -= R.shove;
        g.air.burst(m.x - 20, m.y, 150);
      }
      for (let k = 0; k < 3; k++) P.ring(m.x, m.y, k % 2 ? '#ffffff' : HEART, 20 + k * 16, 230 + k * 50, 0.42 + k * 0.08, 4 - k);
      if (p.alive) for (let k = 0; k < n; k++) g.fireEnemy('big', m.x - 10, m.y, Math.PI + aim + ((k + 0.5) / n - 0.5) * R.spread, R.speed[i], i ? '#ffb347' : HEART);
    }
    if (on > R.fans.length * R.gap + 0.5) this.rest();
  }

  /** The ram: a slug between two rails, faster than anything else down here. */
  rail(dt, g, p) {
    const R = C.rail, warn = this.quick(R.warn), m = this.railMuzzle, on = this.on;
    if (on < this.lockAt) {
      this.line = Math.PI + this.aimRam.a + this.lean.a;
      if (Math.random() < 0.6) g.particles.add('spark', m.x + rand(0, 60), m.y + rand(-9, 9), rand(-40, 120), rand(-90, 90), 0.2, 1.6, choose([POWER, '#ffffff']));
      return;
    }
    if (on >= warn && !this.fired) {
      this.fired = true;
      const c = Math.cos(this.line), s = Math.sin(this.line);
      this.slug = { t: 0, x0: m.x, y0: m.y, x1: m.x + c * 1700, y1: m.y + s * 1700 };
      this.strike(this.slug);
      this.vx += 330;
      this.lean.v += 1.1;
      this.aimRam.v += 3;
      this.grid.surge(1.5);
      g.shake = Math.max(g.shake, 13);
      g.air.burst(m.x, m.y, 100);
      this.flare(m, this.line, 3);
      for (let i = 0; i < 26; i++) { const d = rand(20, 900); g.particles.add('spark', m.x + c * d, m.y + s * d, rand(-60, 60), rand(-120, 120), rand(0.2, 0.5), rand(1, 2.4), choose([POWER, '#ffffff', AMBER])); }
      g.sfx.play('railFire');
    }
    if (on < warn + 0.5) return;
    if (this.rage > 0.45 && !this.shots) { // and again, before you've stopped running
      this.shots = 1;
      this.fired = false;
      this.on = warn - C.rail.again;
      this.lockAt = warn - C.rail.lock;
      g.sfx.play('railCharge', 1);
      return;
    }
    this.rest();
  }

  /** Whatever was in the slug's way. A shield that stops blasts stops it. */
  strike({ x0, y0, x1, y1 }) {
    const g = this.game, p = g.player, r = C.rail.width;
    if (p.shieldOn && p.shieldTier >= 1) {
      if (segDist2(p.x, p.y, x0, y0, x1, y1) < (r + 34) ** 2) {
        p.knockX -= 420;
        g.sfx.play('deflect');
        for (let i = 0; i < 18; i++) g.particles.add('spark', p.x + 30, p.y, rand(-60, 380), rand(-300, 300), rand(0.15, 0.4), 2, p.shieldColor);
      }
      return;
    }
    for (const w of p.wings) if (w.level && w.invuln <= 0 && segDist2(w.x, w.y, x0, y0, x1, y1) < (r + WINGMAN.hitRadius) ** 2) g.wingmanDown(w);
    if (p.alive && p.invuln <= 0 && p.entry <= 0 && segDist2(p.x, p.y, x0, y0, x1, y1) < (r + PLAYER.hitRadius) ** 2) g.killPlayer();
  }

  /** The wings open and let feathers go. They hang in the air, find you, and stoop. */
  feathers(dt, g, p) {
    const F = C.feathers, on = this.on - F.warn, n = Math.round(lerp(F.count[0], F.count[1], this.rage));
    if (on < 0) return;
    while (this.count < n && on > this.count * F.every) {
      const side = this.count % 2 ? 1 : -1, f = this.feather(side, 0, rand(0.2, 1)), b = p.alive && g.fireEnemy('feather', f.x, f.y, f.a, rand(230, 380), '#6d98ff');
      this.count++;
      if (!b) continue;
      b.hp = F.hp;
      b.a = f.a;
      b.dive = F.hang + rand(0, 0.16);
      b.go = false;
      b.steel = this.sections.wings.at > 0;
      this.spread.v -= 1.2;
      g.sfx.play('featherAway');
    }
    if (on > n * F.every + 0.5) this.rest();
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
      this.readyAt = this.quick(N.feed) * 0.75;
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
    this.slug = this.mark = null;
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
    this.grid.scram();
  }

  /** Everything that's still on it lets go, a piece at a time, and it sinks back where it came from. */
  collapse(dt) {
    const g = this.game, P = g.particles, S = this.sections, t = (this.end += dt), T = C.fall;
    this.grid.update(dt);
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
    const off = [[0.6, 'wings'], [1.2, 'arm'], [1.7, 'rear'], [2.3, 'head'], [3.1, 'ram'], [3.8, 'waist'], [4.4, 'chest']];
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
   * The player's own NUKE. It's too big to go in one: it loses every reactor, and a layer of armour
   * off everything. The cores are built to stand worse than that, so they're left for your guns.
   * Returns what to tell the player, or false if it was already falling.
   */
  survivesNuke() {
    if (this.state === 'retreat') return false;
    this.grid.scram();
    const armoured = Object.values(this.sections).filter((s) => !s.gone && s.at < 2);
    for (const s of armoured) this.strip(s, true);
    return armoured.length ? 'ARMOUR STRIPPED' : 'REACTORS DESTROYED';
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
    ctx.moveTo(W + 60, -60);
    ctx.lineTo(this.x - 420, -60);
    for (let q = this.x - 420; q < W + 80; q += 20) ctx.lineTo(q, g.bg.groundY(q, g.scroll) + 1);
    ctx.lineTo(W + 80, -60);
    ctx.clip();
    ctx.translate(x - this.x, y - this.y);
    this.drawWings(ctx, S.wings, o(S.wings));
    this.drawSnake(ctx, t);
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
      for (const s of AT.sockets) turned({ x: s[0], y: s[1] }, 0, () => piece(ctx, 'socket', { glow: this.lit }));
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
    const r = this.pt(...AT.ram), ra = this.aimRam.a + this.lean.a, winding = this.mode === 'rail' && this.state === 'fight' ? clamp(this.on / C.rail.warn, 0, 1) : 0;
    if (S.ram.gone) turned(r, 0, () => this.ember(ctx, glow, 0, 0, 26, t));
    else turned(r, ra, () => {
      if (S.ram.at === 2) {
        piece(ctx, 'ram.core', o(S.ram));
        flywheel(ctx, glow, this.turn, 0.35 + 0.65 * this.lit);
        return;
      }
      piece(ctx, `ram.${look(S.ram)}`, { ...o(S.ram), glow: Math.max(lit(S.ram), winding * (0.8 + 0.2 * Math.sin(t * 60))) });
      if (winding) {
        ctx.globalCompositeOperation = 'lighter';
        const k = 26 + 40 * winding;
        ctx.drawImage(glow(POWER, 16), -116 - k, 24 - k, k * 2, k * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
    });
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
    if (this.electric) this.drawArcs(ctx, t);
    ctx.restore();
    this.grid.draw(ctx, t);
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
    const k = this.mode === 'roar' && this.state === 'fight' ? clamp(this.on / C.roar.warn, 0, 1) : 0, [x, y] = AT.maw, r = 10 + 10 * this.jaw + 34 * k + 2 * Math.sin(t * 30) * k;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.2 + 0.4 * this.lit + 0.4 * k;
    ctx.drawImage(glow(k > 0.1 ? HEART : '#ff7a2a', 14), x - r, y + this.jaw * 5 - r, r * 2, r * 2);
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
      piece(ctx, `head.${L}`, o);
    });
  }

  drawSnake(ctx, t) {
    const a = this.pt(...AT.tail), h = this.snake, b = this.pt(188, 118), n = 17, at = (u) => {
      const c = { x: h.x + 62, y: h.y + 34 }, v = 1 - u;
      return [v ** 3 * a.x + 3 * v * v * u * b.x + 3 * v * u * u * c.x + u ** 3 * (h.x + 12), v ** 3 * a.y + 3 * v * v * u * b.y + 3 * v * u * u * c.y + u ** 3 * h.y + Math.sin(t * 2.2 - u * 6) * 5 * u * v * 4];
    };
    const pts = Array.from({ length: n + 1 }, (_, i) => at(i / n));
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [k, color, d] of [[1, '#090510', 0], [0.8, '#12206c', 0], [0.52, '#2343bd', -1.5], [0.16, '#8fb0ff', -4]]) for (let i = 0; i < n; i++) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lerp(25, 13, i / n) * k;
      ctx.beginPath();
      ctx.moveTo(pts[i][0], pts[i][1] + d);
      ctx.lineTo(pts[i + 1][0], pts[i + 1][1] + d);
      ctx.stroke();
    }
    for (let i = 1; i < n; i += 2) {
      const [x, y] = pts[i], q = Math.atan2(pts[i + 1][1] - pts[i - 1][1], pts[i + 1][0] - pts[i - 1][0]), w = lerp(11, 6, i / n);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(q);
      ctx.fillStyle = '#090510';
      ctx.fillRect(-3.4, -w - 1.4, 6.8, w * 2 + 2.8);
      ctx.fillStyle = '#d2942a';
      ctx.fillRect(-2.2, -w, 4.4, w * 2);
      ctx.fillStyle = '#fff0b8';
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
    ctx.scale(1.25, 1.25);
    piece(ctx, 'snake.head', { glow: this.lit });
    ctx.restore();
  }

  /** The current, crawling over its armour looking for something to earth through. */
  drawArcs(ctx, t) {
    const k = Math.floor(t * 9), all = Object.values(this.sections).filter((s) => s.caps.length);
    for (let i = 0; i < 3; i++) {
      const h = Math.sin(k * 91.7 + i * 47.3) * 43758.5, u = h - Math.floor(h);
      if (u < 0.35) continue;
      const s = all[Math.floor(u * 997) % all.length], c = s.caps[Math.floor(u * 7919) % s.caps.length], a = u * 40, b = a + 1.6 + u;
      ctx.globalAlpha = 0.85;
      arc(ctx, c[0] + Math.cos(a) * c[4], c[1] + Math.sin(a) * c[4], c[2] + Math.cos(b) * c[4], c[3] + Math.sin(b) * c[4], t, POWER, i);
    }
    ctx.globalAlpha = 1;
  }

  /** Over everything: where the ram is aiming, the slug, and where the nuke will land. */
  drawLaser(ctx, t) {
    const R = C.rail, warn = this.quick(R.warn);
    if (this.mode === 'rail' && this.state === 'fight' && !this.fired && this.line !== undefined) {
      const m = this.railMuzzle, locked = this.on >= this.lockAt, k = clamp(this.on / warn, 0, 1), c = Math.cos(this.line), s = Math.sin(this.line);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x + c * 1700, m.y + s * 1700);
      ctx.strokeStyle = hexToRgba(POWER, 0.06 + 0.14 * k);
      ctx.lineWidth = R.width * 2;
      ctx.stroke();
      ctx.setLineDash(locked ? [] : [14, 10]);
      ctx.lineDashOffset = -t * 260;
      ctx.strokeStyle = locked && Math.floor(t * 26) % 2 ? '#ffffff' : hexToRgba(POWER, 0.4 + 0.6 * k);
      ctx.lineWidth = locked ? 3 : 1.8;
      ctx.stroke();
      ctx.restore();
    }
    const q = this.slug;
    if (q) {
      const k = 1 - q.t / R.trail;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(q.x0, q.y0);
      ctx.lineTo(q.x1, q.y1);
      for (const [w, color, a] of [[46, '#5a7aff', 0.28], [22, POWER, 0.6], [R.width, '#ffffff', 1]]) {
        ctx.strokeStyle = hexToRgba(color, a * k);
        ctx.lineWidth = w * (0.3 + 0.7 * k);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (this.mark) drawMark(ctx, this.mark.x, this.mark.y, 0.12 + 0.3 * this.wound, t, true);
  }
}

/** A feather in the air: it loses way, hangs, turns to find you, then stoops. */
export function flyFeather(g, b, dt) {
  const F = C.feathers, p = g.player;
  if (b.t < b.dive) {
    const k = Math.exp(-3.4 * dt);
    b.vx *= k;
    b.vy = b.vy * k + 34 * dt;
    b.a += angleDiff(b.a, Math.atan2(p.y - b.y, p.x - b.x)) * damp(b.t > b.dive * 0.45 ? 9 : 0.6, dt);
    return;
  }
  if (!b.go) {
    b.go = true;
    b.speed = F.speed;
    g.sfx.play('featherDive');
  }
  const v = Math.min(b.speed, Math.hypot(b.vx, b.vy) + 2600 * dt);
  b.vx = Math.cos(b.a) * v;
  b.vy = Math.sin(b.a) * v;
  if (Math.random() < 0.5) g.particles.add('glow', b.x, b.y, 0, 0, 0.18, 4, '#8fb0ff');
}
export function drawFeather(ctx, b, x, y, sprites) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(b.a);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(sprites.glow(b.go ? '#ff8a4a' : '#6d98ff', 8), -30, -14, 60, 28);
  ctx.globalCompositeOperation = 'source-over';
  ctx.scale(0.5, 0.5);
  ctx.translate(-52, 0);
  piece(ctx, b.steel ? 'feather.steel' : 'feather.gold', { glow: 1 });
  ctx.restore();
}
