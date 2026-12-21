// Titan miniboss: a humanoid torso on a tracked tank chassis. The chassis rides
// the real terrain on spring/damper suspension; the torso sits on a sprung waist
// joint that sways under acceleration and gun recoil. Each arm is a two-bone
// chain (bicep, forearm) solved with inverse kinematics so the gun hand points
// along its aim, and both arms swing at a limited rate to track you. The head
// always faces your ship. Shooting it knocks pieces off one at a time (hand,
// forearm, bicep of one arm, then the other); knocked-off pieces are rigid
// debris that tumble, bounce and settle on the scrolling ground. With only the
// torso left it starts a self-destruct run.
import { SCROLL_SPEED, ROBOT as R } from './config.js';
import { TAU, rand, clamp, lerp, angleDiff, segDist2, hexToRgba } from './utils.js';
import { Chassis, Vehicle, bodyPoly, wheel } from './vehicles.js';
import { blast } from './projectiles.js';

const L1 = 30;                 // bicep length
const L2 = 28;                 // forearm length
const HAND = 22;               // wrist to muzzle
const RADIUS = { bicep: 7.5, forearm: 6.5, hand: 7 }; // capsule hit radii
const SHOULDER_X = 34;         // torso-local shoulder position (x right, y down)
const SHOULDER_Y = -50;
const WAIST_Y = -30;           // chassis-local height of the waist joint
const PIECES = ['hand', 'forearm', 'bicep']; // knocked off in this order
const DEBRIS_GRAVITY = 900;
const DRIVE = { kp: 1.6, ka: 2.2, accel: 220, brake: 320, maxFwd: 180, maxBack: 180 };
const DRIVE_FAST = { kp: 3, ka: 3, accel: 420, brake: 520, maxFwd: 320, maxBack: 320 };
const METAL = '#3b4152';
const DARK = '#1b1e28';
const EDGE = '#c9d0ff';

export class Robot extends Vehicle {
  constructor(game, tier) {
    super(game, { life: Infinity, score: 0 }, 0);
    this.kind = 'robot';
    this.tier = clamp(tier, 0, R.colors.length - 1);
    this.color = R.colors[this.tier];
    this.ch = new Chassis({
      wheels: [-52, -35, -17, 0, 17, 35, 52].map((lx) => [lx, 8]),
      rest: 10, k: 260, c: 10, inertia: 1900, squat: 0.0028,
    });
    this.frontLen = this.backLen = 70;
    // Parked in the world: the scroll carries it in from the right, then it revs up to keep pace.
    this.x = game.W + 150;
    this.u = 0;
    this.ch.settle(this.x, this.groundFn());
    const hpMul = game.difficulty.hp * R.hpMul[this.tier];
    this.arms = [0, 1].map((i) => ({
      i, angle: Math.PI, bend: -1, recoil: 0, cd: 2.2 + i * 1.3, charge: 0, burst: 0, burstCd: 0,
      pieces: PIECES.map((name) => {
        const hp = Math.round(R.hp[name] * hpMul);
        return { name, hp, maxHp: hp, on: true, flash: 0 };
      }),
    }));
    this.totalHp = 0;
    for (const arm of this.arms) for (const pc of arm.pieces) this.totalHp += pc.maxHp;
    // One stand-in part for the shared vehicle code (bullets, bombs, the pulse, homing
    // missiles aim at its torso); the real hit shapes are the body pieces (shapes()).
    this.core = { ch: this.ch, hp: 1, maxHp: 1, alive: true, flash: 0, front: 70, back: 70, top: 132, bottom: 18, big: true };
    this.parts = [this.core];
    this.phase = 'fight';
    this.lean = this.plean = this.leanV = 0;
    this.station = rand(0.55, 0.74);
    this.restation = rand(4, 7);
    this.t = 0;
    this.trackDist = 0;
    this.debris = [];
    this.look = Math.PI;
    this.timer = 0;
    this.bodyFlash = 0;
    this.cache = this.shapes();
  }

  // ------------------------------------------------------------ geometry

  /** Joint positions: waist, torso frame, head and each arm's shoulder, elbow, wrist and muzzle. */
  pose(alpha = 1) {
    const ch = this.ch;
    const w = ch.point(0, WAIST_Y, alpha);
    const rot = lerp(ch.ppitch, ch.pitch, alpha) + lerp(this.plean, this.lean, alpha);
    const c = Math.cos(rot), s = Math.sin(rot);
    const T = (lx, ly) => ({ x: w.x + lx * c - ly * s, y: w.y + lx * s + ly * c });
    const arms = this.arms.map((arm) => {
      const sh = T(arm.i ? SHOULDER_X : -SHOULDER_X, SHOULDER_Y);
      const th = arm.angle, reach = (L1 + L2) * 0.86 - arm.recoil * 7;
      // Two-bone IK: the elbow angle that puts the wrist at `reach` along the aim.
      const phi = arm.pieces[1].on ? Math.acos(clamp((L1 * L1 + reach * reach - L2 * L2) / (2 * L1 * reach), -1, 1)) : 0;
      const ua = th + arm.bend * phi;
      const el = { x: sh.x + Math.cos(ua) * L1, y: sh.y + Math.sin(ua) * L1 };
      const wr = { x: sh.x + Math.cos(th) * reach, y: sh.y + Math.sin(th) * reach };
      const mz = { x: wr.x + Math.cos(th) * HAND, y: wr.y + Math.sin(th) * HAND };
      return { sh, el, wr, mz };
    });
    return { waist: w, rot, T, hips: T(0, -10), torso: T(0, -36), core: T(0, -38), head: T(0, -71), arms };
  }

  segment(pose, arm, name) {
    const a = pose.arms[arm.i];
    return name === 'bicep' ? [a.sh, a.el] : name === 'forearm' ? [a.el, a.wr] : [a.wr, a.mz];
  }

  /** Hit shapes: chassis box, hips / torso / head circles, and a capsule per arm piece still attached. */
  shapes(pose = this.pose()) {
    const ch = this.ch;
    const out = [
      { kind: 'box', x0: ch.x - 70, x1: ch.x + 70, y0: ch.y - 30, y1: ch.y + 18 },
      { kind: 'circle', x: pose.hips.x, y: pose.hips.y, r: 18 },
      { kind: 'circle', x: pose.torso.x, y: pose.torso.y, r: 30 },
      { kind: 'circle', x: pose.head.x, y: pose.head.y, r: 13 },
    ];
    for (const arm of this.arms) {
      for (const pc of arm.pieces) {
        if (!pc.on) continue;
        const [a, b] = this.segment(pose, arm, pc.name);
        out.push({ kind: 'cap', ax: a.x, ay: a.y, bx: b.x, by: b.y, r: RADIUS[pc.name], piece: pc });
      }
    }
    return out;
  }

  /** Distance from a point to a shape's surface (<= 0 inside). */
  dist(s, x, y) {
    if (s.kind === 'circle') return Math.hypot(x - s.x, y - s.y) - s.r;
    if (s.kind === 'cap') return Math.sqrt(segDist2(x, y, s.ax, s.ay, s.bx, s.by)) - s.r;
    return Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.y0 - y, 0, y - s.y1));
  }

  /** Bounding box of the whole robot (used by bomb blasts). */
  box() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of this.cache) {
      const [a, b, c, d] = s.kind === 'box' ? [s.x0, s.y0, s.x1, s.y1]
        : s.kind === 'circle' ? [s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r]
          : [Math.min(s.ax, s.bx) - s.r, Math.min(s.ay, s.by) - s.r, Math.max(s.ax, s.bx) + s.r, Math.max(s.ay, s.by) + s.r];
      x0 = Math.min(x0, a);
      y0 = Math.min(y0, b);
      x1 = Math.max(x1, c);
      y1 = Math.max(y1, d);
    }
    return { x0, y0, x1, y1 };
  }

  hitTest(x, y, r) {
    if (this.dying) return null;
    for (const s of this.cache) if (this.dist(s, x, y) < r) return this.core;
    return null;
  }

  /** Neon lasers: burn the first body shape the beam touches (the weak piece is checked first). */
  laserHit(x0, y0, x1, y1, hw, burn, contact) {
    if (this.dying) return;
    const cur = this.current()?.piece;
    const shapes = this.cache.slice().sort((a, b) => (b.piece === cur) - (a.piece === cur));
    for (const s of shapes) {
      let pts, rr;
      if (s.kind === 'circle') [pts, rr] = [[[s.x, s.y]], s.r + hw];
      else if (s.kind === 'cap') [pts, rr] = [[[s.ax, s.ay], [(s.ax + s.bx) / 2, (s.ay + s.by) / 2], [s.bx, s.by]], s.r + hw];
      else {
        const cy = (s.y0 + s.y1) / 2, cx = (s.x0 + s.x1) / 2;
        [pts, rr] = [[[cx - 45, cy], [cx, cy], [cx + 45, cy]], 24 + hw];
      }
      const p = pts.find(([qx, qy]) => segDist2(qx, qy, x0, y0, x1, y1) < rr * rr);
      if (!p) continue;
      const [cx, cy] = contact(p[0], p[1]);
      this.damage(this.core, burn, cx, cy, true);
      this.game.torch(cx, cy);
      return;
    }
  }

  // ------------------------------------------------------------ damage

  /** The piece that comes off next, with its arm. */
  current() {
    for (const arm of this.arms) for (const pc of arm.pieces) if (pc.on) return { arm, piece: pc };
    return null;
  }

  /** Remaining armour, 0..1 (for the HUD bar). */
  integrity() {
    let hp = 0;
    for (const arm of this.arms) for (const pc of arm.pieces) if (pc.on) hp += Math.max(0, pc.hp);
    return hp / this.totalHp;
  }

  /**
   * Every hit wears down the next piece in line; a direct hit on that piece
   * (the one with the blinking marker) does extra damage.
   */
  damage(part, d, hx, hy, quiet = false) {
    if (this.dying) return;
    const g = this.game;
    if (this.phase !== 'fight') {
      // Counting down: shots just glance off.
      if (!quiet) {
        g.particles.hit(hx, hy, EDGE);
        g.sfx.play('deflect');
      }
      return;
    }
    const target = this.current();
    let hit = null, best = Infinity;
    for (const s of this.cache) {
      const dd = this.dist(s, hx, hy);
      if (dd < best) {
        best = dd;
        hit = s;
      }
    }
    const weak = hit && hit.piece === target.piece;
    target.piece.hp -= d * (weak ? R.weakMul : 1);
    if (hit && hit.piece) hit.piece.flash = quiet ? Math.max(hit.piece.flash, 0.03) : 0.06;
    else this.bodyFlash = quiet ? Math.max(this.bodyFlash, 0.03) : 0.06;
    if (!quiet) {
      g.particles.hit(hx, hy, weak ? this.color : '#ffd27a');
      g.sfx.play('hit');
    }
    if (target.piece.hp <= 0) this.detach(target.arm, target.piece);
  }

  detach(arm, piece) {
    const g = this.game, pose = this.pose(), [a, b] = this.segment(pose, arm, piece.name);
    piece.on = false;
    piece.hp = 0;
    if (piece.name === 'hand') arm.charge = arm.burst = 0;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    // The joint blows apart: the piece keeps the robot's own motion, gets popped
    // outward and up, and tumbles.
    this.debris.push({
      shape: 'rod', name: piece.name, arm: arm.i, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
      vx: this.u - SCROLL_SPEED + Math.cos(ang) * 90 + rand(-50, 50), vy: -rand(140, 260),
      a: ang, av: rand(-10, 10), len: Math.hypot(b.x - a.x, b.y - a.y), thick: RADIUS[piece.name] * 2, t: 0, rest: false,
    });
    g.particles.explosion(a.x, a.y, this.color, 1.1);
    for (let i = 0; i < 14; i++) g.particles.add('spark', a.x, a.y, rand(-260, 260), rand(-300, 60), rand(0.25, 0.6), 2, i % 2 ? '#ffd27a' : this.color);
    g.sfx.play('explode');
    g.shake = Math.max(g.shake, 6);
    if (g.player.alive) g.addScore(R.pieceScore * (this.tier + 1), a.x, a.y - 10);
    this.cache = this.shapes();
    if (!this.current()) this.startDestruct();
  }

  startDestruct() {
    const g = this.game;
    this.phase = 'destruct';
    this.timer = R.destructTime;
    this.ringCd = 0.8;
    this.lastSec = Math.ceil(this.timer);
    g.showBanner('SELF-DESTRUCT', 'GET CLEAR OF THE BLAST!');
    g.sfx.play('alarm');
  }

  explode(pose) {
    const g = this.game, c = pose.core, Rb = R.blastRadius;
    // Score first: it's destroyed whether or not the blast catches you.
    g.onVehicleDestroyed(this, R.score * (this.tier + 1), c.x, c.y);
    blast(g, c.x, c.y, Rb, this.color, true);
    blast(g, c.x + rand(-40, 40), this.ch.y, Rb * 0.5, '#ffb347', false);
    g.flash = Math.max(g.flash, 0.45);
    g.shake = Math.max(g.shake, 24);
    // The shockwave shoves (and hurts) enemy ships caught in it.
    for (const e of g.enemies) {
      if (e.dead) continue;
      const dx = e.x - c.x, dy = e.y - c.y, d = Math.hypot(dx, dy) || 1;
      if (d > Rb) continue;
      const k = 1 - d / Rb;
      e.vx += (dx / d) * 500 * k;
      e.vy += (dy / d) * 500 * k;
      g.damageEnemy(e, 30 * k, e.x, e.y);
    }
    this.breakApart(pose);
  }

  /** Wiped out by a NUKE: no blast, no score, no drops; it just comes apart. */
  annihilate() {
    if (this.phase === 'dying') return;
    const pose = this.pose();
    this.game.particles.explosion(pose.torso.x, pose.torso.y, this.color, 2.5);
    this.breakApart(pose);
  }

  /** The wreck comes apart: torso, head, road wheels and armour plates fly off. */
  breakApart(pose) {
    const v0 = this.u - SCROLL_SPEED;
    const fling = (x, y, extra) => {
      const a = -Math.PI / 2 + rand(-1.2, 1.2), s = rand(220, 480);
      return { x, y, vx: v0 + Math.cos(a) * s, vy: Math.sin(a) * s, a: rand(TAU), av: rand(-12, 12), t: 0, rest: false, ...extra };
    };
    this.debris.push(fling(pose.torso.x, pose.torso.y, { shape: 'rod', name: 'torso', len: 56, thick: 36 }));
    this.debris.push(fling(pose.head.x, pose.head.y, { shape: 'ball', name: 'head', r: 12 }));
    for (const lx of [-35, 0, 35]) {
      const w = this.ch.point(lx, 12);
      this.debris.push(fling(w.x, w.y, { shape: 'ball', name: 'wheel', r: 8 }));
    }
    for (const lx of [-50, 50]) {
      const pt = this.ch.point(lx, -16);
      this.debris.push(fling(pt.x, pt.y, { shape: 'rod', name: 'plate', len: 44, thick: 10 }));
    }
    this.phase = 'dying';
    this.dying = true;
    this.timer = 3.5;
    this.cache = [];
  }

  // ------------------------------------------------------------ update

  update(dt) {
    const g = this.game, p = g.player;
    this.updateCommon(dt);
    this.t += dt;
    this.updateDebris(dt);
    if (this.phase === 'dying') {
      if ((this.timer -= dt) <= 0) this.dead = true;
      return;
    }
    for (const arm of this.arms) for (const pc of arm.pieces) pc.flash = Math.max(0, pc.flash - dt);
    this.bodyFlash = Math.max(0, this.bodyFlash - dt);

    // Treads: hold a station on the right, or chase under you during the countdown.
    let tx, d = DRIVE;
    if (this.phase === 'destruct') {
      tx = clamp(p.alive ? p.x : this.x, g.W * 0.12, g.W * 0.88);
      d = DRIVE_FAST;
    } else {
      if ((this.restation -= dt) <= 0) {
        this.station = rand(0.5, 0.78);
        this.restation = rand(4, 7);
      }
      tx = g.W * this.station + Math.sin(this.t * 0.5) * g.W * 0.03;
    }
    this.drive(dt, tx, d);
    this.ch.moveTo(this.x);
    this.ch.step(dt, this.groundFn(), this.accel, this.u);
    this.trackDist += this.u * dt;
    this.dust(this.ch, this.u > 120 ? 0.08 : 0.03);
    if (Math.random() < 0.2) {
      const ex = this.ch.point(62, -34);
      g.particles.smoke(ex.x, ex.y, rand(10, 40), rand(-60, -30), rand(3, 5), rand(0.6, 1), '#4a3d4f');
    }

    // Sprung waist: the torso sways back under acceleration and settles.
    this.plean = this.lean;
    this.leanV += (-60 * this.lean - 9 * this.leanV - this.accel * 0.04) * dt;
    this.lean = clamp(this.lean + this.leanV * dt, -0.35, 0.35);

    const pose = this.pose();
    // The head always watches your ship.
    const lx = p.alive ? p.x : pose.head.x - 300, ly = p.alive ? p.y : pose.head.y;
    this.look = Math.atan2(ly - pose.head.y, lx - pose.head.x);

    for (const arm of this.arms) {
      const sh = pose.arms[arm.i].sh;
      let ax = lx, ay = ly;
      if (arm.i === 1 && p.alive) {
        // The plasma hand leads its target.
        const T = Math.hypot(p.x - sh.x, p.y - sh.y) / (R.plasmaSpeed * g.difficulty.speed);
        ax += p.vx * T * 0.8;
        ay += p.vy * T * 0.8;
      }
      const rate = R.aimRate[this.tier] * (this.phase === 'destruct' ? 1.6 : 1);
      arm.angle += clamp(angleDiff(arm.angle, Math.atan2(ay - sh.y, ax - sh.x)), -rate * dt, rate * dt);
      arm.angle = Math.atan2(Math.sin(arm.angle), Math.cos(arm.angle));
      // Keep the elbow below the arm, switching sides only well past vertical.
      const c = Math.cos(arm.angle);
      if (c < -0.25) arm.bend = -1;
      else if (c > 0.25) arm.bend = 1;
      arm.recoil = Math.max(0, arm.recoil - dt * 7);
      if (this.phase === 'fight') this.updateGun(arm, pose, dt);
    }
    this.sparkStumps(pose);
    if (this.phase === 'destruct') this.updateDestruct(dt, pose);
    if (this.phase !== 'dying') this.cache = this.shapes();
  }

  /** Each hand is a gun: left fires needle bursts, right fires plasma spreads. */
  updateGun(arm, pose, dt) {
    if (!arm.pieces[0].on) return;
    const g = this.game, p = g.player, diff = g.difficulty;
    const rage = this.arms.some((a) => !a.pieces[2].on) ? R.rage : 1;
    if (arm.burst > 0) {
      if ((arm.burstCd -= dt) <= 0) {
        arm.burstCd = 0.09;
        arm.burst--;
        this.shoot(arm, pose, 'needle', arm.angle + rand(-0.03, 0.03), R.blasterSpeed * diff.speed);
        g.sfx.play('snipe');
      }
      return;
    }
    if (arm.charge > 0) {
      if ((arm.charge -= dt) <= 0) {
        if (arm.i === 0) {
          arm.burst = R.burst[this.tier] + (rage > 1 ? 2 : 0);
          arm.burstCd = 0;
        } else {
          const n = R.spread[this.tier] + (rage > 1 ? 2 : 0);
          for (let k = 0; k < n; k++) this.shoot(arm, pose, 'big', arm.angle + (k - (n - 1) / 2) * 0.16, R.plasmaSpeed * diff.speed);
          g.sfx.play('enemyShot');
        }
      }
      return;
    }
    const onScreen = this.x < g.W - 40 && this.x > 30;
    if (!p.alive || !onScreen) return;
    arm.cd -= dt * diff.fire * g.fireMul * R.fireRate[this.tier] * rage;
    if (arm.cd <= 0) {
      const iv = arm.i ? R.plasmaInterval : R.blasterInterval;
      arm.cd = rand(iv[0], iv[1]);
      arm.charge = R.charge;
      g.sfx.play('charge');
    }
  }

  shoot(arm, pose, kind, ang, speed) {
    const g = this.game, m = pose.arms[arm.i].mz, sh = pose.arms[arm.i].sh, w = pose.waist;
    g.fireEnemy(kind, m.x, m.y, ang, speed, this.color);
    g.particles.add('glow', m.x, m.y, 0, 0, 0.08, kind === 'big' ? 18 : 12, '#ffffff');
    arm.recoil = 1;
    // Recoil torque on the sprung waist: the shot pushes the shoulder back.
    const rx = sh.x - w.x, ry = sh.y - w.y, fx = -Math.cos(ang), fy = -Math.sin(ang);
    this.leanV += (rx * fy - ry * fx) * (kind === 'big' ? 0.003 : 0.0015);
  }

  /** Exposed joints where pieces came off spit sparks and smoke. */
  sparkStumps(pose) {
    const g = this.game;
    for (const arm of this.arms) {
      const [hand, fore, bicep] = arm.pieces, a = pose.arms[arm.i];
      const j = !bicep.on ? a.sh : !fore.on ? a.el : !hand.on ? a.wr : null;
      if (!j || Math.random() > 0.15) continue;
      g.particles.add('spark', j.x, j.y, rand(-120, 120), rand(-180, 20), rand(0.15, 0.35), 1.6, Math.random() < 0.5 ? '#ffd27a' : this.color);
      if (Math.random() < 0.3) g.particles.smoke(j.x, j.y, rand(-20, 20), rand(-50, -20), rand(3, 5), rand(0.5, 0.9), '#3a3550');
    }
  }

  /** Countdown: it chases under you, vents fire and spits bullet rings, then blows. */
  updateDestruct(dt, pose) {
    const g = this.game;
    this.timer -= dt;
    const sec = Math.ceil(this.timer);
    if (sec !== this.lastSec && sec > 0) {
      this.lastSec = sec;
      g.sfx.play('beep');
    }
    if ((this.ringCd -= dt) <= 0) {
      this.ringCd = R.ringEvery;
      if (g.fireMul > 0.25 && g.player.alive) {
        const n = 10 + this.tier * 2, off = rand(TAU);
        for (let i = 0; i < n; i++) g.fireEnemy('orb', pose.core.x, pose.core.y, off + (i / n) * TAU, 150 * g.difficulty.speed, this.color);
        g.sfx.play('enemyShot');
      }
    }
    const c = pose.core;
    if (Math.random() < 0.5) g.particles.add('spark', c.x + rand(-20, 20), c.y + rand(-20, 20), rand(-120, 120), rand(-220, -40), rand(0.2, 0.5), 2, Math.random() < 0.5 ? '#ffd27a' : this.color);
    if (Math.random() < 0.25) g.particles.smoke(c.x + rand(-15, 15), c.y - 10, rand(-20, 20), rand(-70, -30), rand(4, 7), rand(0.6, 1), '#3a3550');
    if (this.timer <= 0) this.explode(pose);
  }

  /** Knocked-off pieces: rigid bodies under gravity that bounce, tip flat and settle. */
  updateDebris(dt) {
    const g = this.game;
    for (const d of this.debris) {
      d.t += dt;
      if (d.rest) {
        d.x -= SCROLL_SPEED * dt; // lying still on the ground as it scrolls past
        d.y = g.bg.groundY(d.x, g.scroll) - this.reach(d);
        continue;
      }
      d.vy += DEBRIS_GRAVITY * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.a += d.av * dt;
      const gy = g.bg.groundY(d.x, g.scroll), h = this.reach(d);
      if (d.y + h < gy) continue;
      d.y = gy - h;
      let rel = d.vx + SCROLL_SPEED; // speed over the ground, which slides left at the scroll speed
      if (d.vy > 60) {
        // Impact: bounce with some energy lost, scrub speed against the ground.
        d.vy = -d.vy * (d.shape === 'ball' ? 0.45 : 0.3);
        rel *= d.shape === 'ball' ? 0.85 : 0.5;
        if (d.shape === 'rod') d.av = d.av * 0.45 + (Math.round(d.a / Math.PI) * Math.PI - d.a) * 6;
        if (d.vy < -40) {
          g.particles.add('spark', d.x, gy, rand(-80, 80), rand(-120, -40), 0.25, 1.5, '#ffd27a');
          g.sfx.play('bounce');
        }
      } else {
        // Resting contact: balls roll, rods slide and tip down flat.
        d.vy = 0;
        rel *= Math.exp(-(d.shape === 'ball' ? 1.2 : 6) * dt);
        if (d.shape === 'rod') {
          d.a += (Math.round(d.a / Math.PI) * Math.PI - d.a) * Math.min(1, dt * 8);
          d.av = 0;
        }
        if (Math.abs(rel) < 8) {
          d.rest = true;
          if (d.shape === 'rod') d.a = Math.round(d.a / Math.PI) * Math.PI;
        }
      }
      d.vx = rel - SCROLL_SPEED;
      if (d.shape === 'ball') d.av = rel / d.r; // rolling without slipping
    }
    this.debris = this.debris.filter((d) => d.t < 7 && d.x > -120 && d.x < g.W + 400 && d.y < g.H + 100);
  }

  /** How far below its centre a piece of debris reaches. */
  reach(d) {
    if (d.shape === 'ball') return d.r;
    return (Math.abs(Math.sin(d.a)) * d.len) / 2 + (Math.abs(Math.cos(d.a)) * d.thick) / 2;
  }

  // ------------------------------------------------------------ drawing

  draw(ctx, alpha, t) {
    this.drawDebris(ctx, t);
    if (this.phase === 'dying') return;
    const ch = this.ch, C = this.color, flash = this.bodyFlash > 0;
    const pose = this.pose(alpha);

    // Tracks around seven road wheels; treads scroll with distance travelled.
    const w0 = ch.wheels[0], wl = ch.wheels[ch.wheels.length - 1];
    const a = ch.point(-60, 0, alpha), b = ch.point(60, 0, alpha);
    const ya = w0.py + (w0.y - w0.py) * alpha, yb = wl.py + (wl.y - wl.py) * alpha;
    for (const w of ch.wheels) {
      const top = ch.point(w.lx, 0, alpha);
      wheel(ctx, top.x, w.py + (w.y - w.py) * alpha, w.r, w.spin, C);
    }
    ctx.strokeStyle = '#25222e';
    ctx.lineWidth = 6;
    ctx.setLineDash([6, 4]);
    ctx.lineDashOffset = -this.trackDist * 0.5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y - 2);
    ctx.lineTo(b.x, b.y - 2);
    ctx.arc(b.x, (b.y + yb) / 2 + 3, Math.max(4, (yb - b.y) / 2 + 6), -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(a.x, ya + 9);
    ctx.arc(a.x, (a.y + ya) / 2 + 3, Math.max(4, (ya - a.y) / 2 + 6), Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();
    ctx.setLineDash([]);
    // Hull: sloped armour, side skirt, coloured deck stripe, exhaust stack at the back.
    bodyPoly(ctx, ch, [[-66, -4], [62, -4], [70, -14], [58, -30], [-58, -30], [-70, -16]], alpha, flash ? '#fff' : METAL, EDGE);
    bodyPoly(ctx, ch, [[-60, -12], [58, -12], [56, -4], [-58, -4]], alpha, DARK, null);
    bodyPoly(ctx, ch, [[-56, -30], [56, -30], [52, -25], [-52, -25]], alpha, C, null);
    bodyPoly(ctx, ch, [[56, -30], [64, -30], [64, -42], [58, -42]], alpha, METAL, EDGE);
    ctx.fillStyle = hexToRgba(EDGE, 0.7);
    for (let lx = -50; lx <= 50; lx += 20) {
      const r = ch.point(lx, -8, alpha);
      ctx.beginPath();
      ctx.arc(r.x, r.y, 1.3, 0, TAU);
      ctx.fill();
    }

    // Torso, in its own (leaning) frame.
    ctx.save();
    ctx.translate(pose.waist.x, pose.waist.y);
    ctx.rotate(pose.rot);
    this.drawTorso(ctx, t, flash);
    ctx.restore();

    // Arms over the torso, then the shoulder armour and the head.
    for (const arm of this.arms) this.drawArm(ctx, arm, pose.arms[arm.i], t);
    ctx.save();
    ctx.translate(pose.waist.x, pose.waist.y);
    ctx.rotate(pose.rot);
    for (const side of [-1, 1]) this.drawPauldron(ctx, side, flash);
    this.drawHead(ctx, pose, t, flash);
    ctx.restore();

    // Blinking marker on the piece that comes off next.
    const cur = this.current();
    if (cur && this.phase === 'fight') {
      const [p0, p1] = this.segment(pose, cur.arm, cur.piece.name);
      const mx = (p0.x + p1.x) / 2, my = (p0.y + p1.y) / 2;
      ctx.strokeStyle = Math.floor(t * 4) % 2 ? '#ffffff' : C;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.lineDashOffset = -t * 30;
      ctx.beginPath();
      ctx.arc(mx, my, RADIUS[cur.piece.name] + 8, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      const w = 30, f = Math.max(0, cur.piece.hp) / cur.piece.maxHp;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(mx - w / 2, my - RADIUS[cur.piece.name] - 16, w, 3);
      ctx.fillStyle = C;
      ctx.fillRect(mx - w / 2, my - RADIUS[cur.piece.name] - 16, w * f, 3);
    }
  }

  drawTorso(ctx, t, flash) {
    const C = this.color, red = this.tier === 3;
    const poly = (pts, fill, stroke = EDGE) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = flash ? '#fff' : fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    };
    // Turret ring and waist joint.
    poly([[-16, 2], [16, 2], [13, -6], [-13, -6]], DARK);
    // Segmented abdomen plates.
    for (let k = 0; k < 3; k++) poly([[-15 + k, -6 - k * 4], [15 - k, -6 - k * 4], [16 - k, -10 - k * 4], [-16 + k, -10 - k * 4]], METAL);
    // Chest: angular breastplate in the robot's colour, darker lower half, collar.
    poly([[-30, -58], [30, -58], [36, -46], [24, -18], [-24, -18], [-36, -46]], C);
    poly([[-33, -38], [33, -38], [24, -18], [-24, -18]], hexToRgba('#000000', 0.25), null);
    poly([[-10, -62], [10, -62], [12, -56], [-12, -56]], METAL);
    ctx.strokeStyle = hexToRgba('#000000', 0.45);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -56);
    ctx.lineTo(0, -48);
    ctx.moveTo(-30, -48);
    ctx.lineTo(-14, -48);
    ctx.moveTo(30, -48);
    ctx.lineTo(14, -48);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        ctx.moveTo(s * 18, -30 + k * 4);
        ctx.lineTo(s * 26, -32 + k * 4);
      }
    }
    ctx.stroke();
    // Reactor core: pulses in the robot's colour, strobes white during the countdown.
    const destruct = this.phase === 'destruct';
    const rate = destruct ? 4 + (R.destructTime - this.timer) * 4 : 3;
    const on = destruct ? Math.floor(t * rate) % 2 === 0 : true;
    ctx.fillStyle = DARK;
    ctx.beginPath();
    ctx.arc(0, -38, 9, 0, TAU);
    ctx.fill();
    const glowC = destruct && on ? '#ffffff' : C;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.game.sprites.glow(glowC, 6), -14, -52, 28, 28);
    if (red || destruct) ctx.drawImage(this.game.sprites.glow(glowC, 10), -24, -62, 48, 48);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = destruct && on ? '#ffffff' : hexToRgba(C, 0.75 + Math.sin(t * 5) * 0.25);
    ctx.beginPath();
    ctx.arc(0, -38, 5, 0, TAU);
    ctx.fill();
  }

  drawPauldron(ctx, side, flash) {
    const C = this.color, x = side * SHOULDER_X, y = SHOULDER_Y;
    const pts = [[-12, -9], [6, -12], [14, -3], [11, 8], [-6, 10], [-14, 2]].map(([px, py]) => [x + px * side, y + py]);
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.fillStyle = flash ? '#fff' : C;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = hexToRgba('#000000', 0.4);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 9 * side, y - 2);
    ctx.lineTo(x + 10 * side, y - 4);
    ctx.stroke();
    if (this.tier === 3) {
      // Final form: spiked armour.
      ctx.fillStyle = EDGE;
      for (const k of [-6, 3]) {
        ctx.beginPath();
        ctx.moveTo(x + (k - 3) * side, y - 10);
        ctx.lineTo(x + (k + 1) * side, y - 20);
        ctx.lineTo(x + (k + 4) * side, y - 10);
        ctx.fill();
      }
    }
  }

  drawHead(ctx, pose, t, flash) {
    const C = this.color;
    ctx.save();
    ctx.translate(0, -71);
    // Helmet with a crest fin.
    ctx.beginPath();
    [[-12, -9], [0, -14], [12, -9], [13, 4], [8, 11], [-8, 11], [-13, 4]].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = flash ? '#fff' : C;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = METAL;
    ctx.beginPath();
    ctx.moveTo(-2, -13);
    ctx.lineTo(0, -21);
    ctx.lineTo(2, -13);
    ctx.fill();
    // The face slides toward your ship, so it always looks at you.
    const la = this.look - pose.rot, fx = Math.cos(la) * 4, fy = Math.sin(la) * 3;
    ctx.fillStyle = DARK;
    ctx.beginPath();
    ctx.moveTo(-9 + fx, -5 + fy);
    ctx.lineTo(9 + fx, -5 + fy);
    ctx.lineTo(7 + fx, 8 + fy);
    ctx.lineTo(-7 + fx, 8 + fy);
    ctx.closePath();
    ctx.fill();
    const ex = fx * 1.4, ey = fy * 1.4;
    ctx.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1]) ctx.drawImage(this.game.sprites.glow('#ff3b5c', 3), s * 4 + ex - 6, -1 + ey - 6, 12, 12);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ff6b7f';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * 4 + ex, -1 + ey, 1.8, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = hexToRgba(EDGE, 0.5);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = -1; k <= 1; k++) {
      ctx.moveTo(k * 3 + fx, 4 + fy);
      ctx.lineTo(k * 3 + fx, 7 + fy);
    }
    ctx.stroke();
    ctx.restore();
  }

  /** An arm: armoured bicep, gauntlet forearm, gun hand, with joint hubs. */
  drawArm(ctx, arm, a, t) {
    const C = this.color, [hand, fore, bicep] = arm.pieces;
    const seg = (p0, p1, draw) => {
      ctx.save();
      ctx.translate(p0.x, p0.y);
      ctx.rotate(Math.atan2(p1.y - p0.y, p1.x - p0.x));
      draw(Math.hypot(p1.x - p0.x, p1.y - p0.y));
      ctx.restore();
    };
    const poly = (pts, fill, stroke = EDGE) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    };
    const hub = (p, r) => {
      ctx.fillStyle = DARK;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = METAL;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = C;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.35, 0, TAU);
      ctx.fill();
    };
    hub(a.sh, 9);
    if (bicep.on) {
      seg(a.sh, a.el, (len) => {
        poly([[0, -7.5], [len * 0.75, -6.5], [len, -5], [len, 5], [len * 0.75, 6.5], [0, 7.5]], bicep.flash > 0 ? '#fff' : C);
        ctx.strokeStyle = METAL;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(5, 0);
        ctx.lineTo(len - 5, 0);
        ctx.stroke();
      });
      hub(a.el, 6.5);
    }
    if (bicep.on && fore.on) {
      seg(a.el, a.wr, (len) => {
        poly([[0, -5.5], [len * 0.6, -7], [len, -6], [len, 6], [len * 0.6, 7], [0, 5.5]], fore.flash > 0 ? '#fff' : METAL);
        poly([[len * 0.5, -6.8], [len * 0.68, -7], [len * 0.68, 7], [len * 0.5, 6.8]], C, null);
      });
      hub(a.wr, 5.5);
    }
    if (bicep.on && fore.on && hand.on) {
      const plasma = arm.i === 1;
      seg(a.wr, a.mz, (len) => {
        // Fist block with knuckle plates, then the barrel and a muzzle shroud.
        poly([[0, -7], [10, -7], [12, -5], [12, 5], [10, 7], [0, 7]], hand.flash > 0 ? '#fff' : C);
        ctx.strokeStyle = hexToRgba('#000000', 0.45);
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const y of [-3.5, 0, 3.5]) {
          ctx.moveTo(4, y);
          ctx.lineTo(10, y);
        }
        ctx.stroke();
        const bw = plasma ? 6 : 4;
        poly([[12, -bw / 2], [len - 3, -bw / 2], [len - 3, bw / 2], [12, bw / 2]], METAL);
        poly([[len - 4, -bw / 2 - 1.5], [len, -bw / 2 - 1.5], [len, bw / 2 + 1.5], [len - 4, bw / 2 + 1.5]], DARK);
        if (plasma) {
          ctx.strokeStyle = C;
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (const x of [14, 16.5, 19]) {
            ctx.moveTo(x, -bw / 2);
            ctx.lineTo(x, bw / 2);
          }
          ctx.stroke();
        }
        // Charging glow before a shot.
        if (arm.charge > 0 || arm.recoil > 0.6) {
          const k = arm.charge > 0 ? 1 - arm.charge / R.charge : arm.recoil;
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(this.game.sprites.glow(C, 5), len - 8 * k - 2, -8 * k - 2, 16 * k + 4, 16 * k + 4);
          ctx.globalCompositeOperation = 'source-over';
        }
      });
    }
  }

  drawDebris(ctx) {
    const C = this.color;
    for (const d of this.debris) {
      ctx.globalAlpha = d.t > 6 ? Math.max(0, 7 - d.t) : 1;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.a);
      if (d.shape === 'ball') {
        if (d.name === 'wheel') wheel(ctx, 0, 0, d.r, 0, C);
        else {
          ctx.beginPath();
          [[-12, -9], [0, -14], [12, -9], [13, 4], [8, 11], [-8, 11], [-13, 4]].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.closePath();
          ctx.fillStyle = C;
          ctx.fill();
          ctx.strokeStyle = EDGE;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = DARK;
          ctx.fillRect(-8, -4, 16, 10);
        }
      } else {
        const hl = d.len / 2, ht = d.thick / 2;
        ctx.fillStyle = d.name === 'forearm' || d.name === 'plate' ? METAL : C;
        ctx.strokeStyle = EDGE;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-hl, -ht * 0.9);
        ctx.lineTo(hl - 3, -ht);
        ctx.lineTo(hl, 0);
        ctx.lineTo(hl - 3, ht);
        ctx.lineTo(-hl, ht * 0.9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Torn end.
        ctx.fillStyle = DARK;
        ctx.beginPath();
        ctx.moveTo(-hl, -ht * 0.9);
        ctx.lineTo(-hl - 3, -ht * 0.3);
        ctx.lineTo(-hl + 1, 0);
        ctx.lineTo(-hl - 3, ht * 0.4);
        ctx.lineTo(-hl, ht * 0.9);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** Self-destruct warning: the blast radius and the countdown. */
  drawOverlay(ctx, t) {
    if (this.phase !== 'destruct') return;
    const pose = this.pose(), c = pose.core, k = 1 - Math.max(0, this.timer) / R.destructTime;
    ctx.save();
    ctx.fillStyle = `rgba(255,59,92,${0.05 + k * 0.12})`;
    ctx.beginPath();
    ctx.arc(c.x, c.y, R.blastRadius, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = Math.floor(t * (4 + k * 10)) % 2 ? '#ffffff' : '#ff3b5c';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 8]);
    ctx.lineDashOffset = -t * 60;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(String(Math.max(1, Math.ceil(this.timer))), pose.head.x + 2, pose.head.y - 40 + 2);
    ctx.fillStyle = Math.floor(t * 8) % 2 ? '#ffffff' : '#ff3b5c';
    ctx.fillText(String(Math.max(1, Math.ceil(this.timer))), pose.head.x, pose.head.y - 40);
    ctx.restore();
  }

  /** Blinking chevron at the right edge while it rolls in. */
  drawIncoming(ctx, t) {
    const g = this.game;
    if (this.phase === 'dying' || this.left <= g.W || Math.floor(t * 6) % 2) return;
    const x = g.W - g.insets.r - 14, y = this.ch.y - 60;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.moveTo(x - 14, y);
    ctx.lineTo(x, y - 9);
    ctx.lineTo(x, y + 9);
    ctx.closePath();
    ctx.fill();
  }
}
