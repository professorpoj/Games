// Packs of robot dogs with a gun turret on their backs, in the Titan's four colours.
//
// A pack sprints in from the right, digs its paws in, skids round and falls in at your speed.
// Each body rides on two pairs of legs that work as springs (the vehicles' suspension), and
// the gallop comes from the legs pushing off in turn: the harder they run, the longer they
// are off the ground. A paw on the ground stays put on it, so how fast the legs go round
// follows from how fast the dog is running. A dog that's shot down tumbles on with the speed
// it had and can bowl over the ones behind it.
import { DOGS as C, ROBOT, VEHICLES, SCROLL_SPEED } from './config.js';
import { Chassis, Vehicle } from './vehicles.js';
import { addWreckage, throwChunks } from './debris.js';
import { armour, cached, limb, trace } from './neon.js';
import { TAU, rand, clamp, damp, angleDiff, hexToRgba } from './utils.js';

const HIP = 19, THIGH = 17, SHIN = 18, PAW = 4;
const MOUNT = [-3, -15], MUZZLE = 23;                      // turret pivot on the body, and its barrels
const DRIVE = { kp: 2.4, ka: 6, accel: 640, brake: 760, maxFwd: 260, maxBack: 150 };
const SPRINT = { kp: 3, ka: 5, accel: 700, brake: 760, maxFwd: 400, maxBack: 150 };
// When each leg's stride starts. The front pair follows the back pair by C.beat of a stride:
// a gallop, with all four paws off the ground after the front pair has pushed off.
const LEGS = [
  { front: false, far: true, at: 0 }, { front: true, far: true, at: 0 },
  { front: false, far: false, at: 0.1 }, { front: true, far: false, at: 0.1 },
];

// ---------------------------------------------------------------- the pack

export class Pack {
  constructor(g, n, tier) {
    this.game = g;
    this.tier = clamp(tier, 0, ROBOT.colors.length - 1);
    this.total = n;
    this.t = 0;
    this.moveT = 0;
    this.station = 0.7;
    this.killed = 0;
    this.dogs = Array.from({ length: n }, (_, i) => new Dog(g, this, i));
    g.vehicles.push(...this.dogs);
  }

  get alive() {
    return this.dogs.filter((d) => !d.dead);
  }

  /** The pack surges ahead and drops back together; it never chases your X. */
  update(dt) {
    this.t += dt;
    if ((this.moveT -= dt) > 0) return;
    this.moveT = rand(3.5, 6);
    this.station = rand(0.62, 0.86);
  }

  /** Where a dog should be running: nose to tail, each easing forward and back a little. */
  post(dog, all) {
    const g = this.game, n = all.length, half = ((n - 1) / 2) * C.spacing;
    const lo = g.W * VEHICLES.zone - 10 + half, hi = g.W - 56 - half;
    const mid = lo < hi ? clamp(g.W * this.station, lo, hi) : hi;
    let x = mid + (all.indexOf(dog) - (n - 1) / 2) * C.spacing + Math.sin(this.t * dog.sway + dog.seed) * 14;
    for (const o of g.vehicles) {
      if (o.kind === 'dog' || o.dead || o.wild || o.retreating || x + dog.frontLen + 12 < o.left || x - dog.backLen - 12 > o.right) continue;
      x = dog.x < o.x ? o.left - dog.frontLen - 14 : o.right + dog.backLen + 14;
    }
    return x;
  }

  /** One of them was destroyed. The last one earns a bonus. */
  lost(dog) {
    const g = this.game;
    if (++this.killed < this.total || !g.player.alive) return;
    g.addScore(C.packBonus * this.total * (this.tier + 1), dog.x, dog.ch.y - 46);
    g.particles.text(dog.x, dog.ch.y - 70, 'PACK DOWN!', dog.color, 17);
    if (Math.random() < C.packDrop) g.spawnPowerup(Math.random() < 0.5 ? 'U' : 'W', dog.x, dog.ch.y - 40);
  }
}

// ---------------------------------------------------------------- one dog

export class Dog extends Vehicle {
  constructor(game, pack, i) {
    super(game, { life: C.life, score: C.score * (pack.tier + 1) }, 0);
    this.kind = 'dog';
    this.pack = pack;
    this.tier = pack.tier;
    this.color = ROBOT.colors[this.tier];
    this.ch = new Chassis({ wheels: [[-HIP, PAW], [HIP, PAW]], rest: 25, k: 230, c: 8, inertia: 240, squat: 0.004 });
    this.frontLen = 36;
    this.backLen = 30;
    this.x = game.W + 600 + i * 95 + rand(-12, 12);
    this.u = -C.charge;                    // flat out toward you
    this.mode = 'charge';
    this.yaw = Math.PI;                    // heading: PI faces left, 0 right
    this.seed = rand(TAU);
    this.sway = rand(0.8, 1.4);
    this.phase = rand(1);
    this.reach = 20;
    this.duty = 0.3;
    this.stumble = 0;
    this.tail = this.tailV = 0;
    this.legs = LEGS.map((l) => ({ ...l, x: 0, up: 0 }));
    this.ch.settle(this.x, this.groundFn());
    const hp = Math.round(C.hp * game.difficulty.hp * ROBOT.hpMul[this.tier]);
    this.parts = [{ ch: this.ch, hp, maxHp: hp, front: 34, back: 29, top: 24, bottom: 16, flash: 0, alive: true, big: false }];
    this.gun = 'idle';
    this.aim = Math.PI;
    this.kick = 0;
    this.timer = 0;
    this.shots = 0;
    this.fireCd = 0.6 + i * 0.5;
  }

  /** 1 facing right, -1 left, and in between while it whips round. */
  get face() {
    return Math.cos(this.yaw);
  }

  update(dt) {
    const g = this.game, pack = this.pack, all = pack.alive;
    this.updateCommon(dt);
    if (all[0] === this) pack.update(dt);
    if (this.age > C.life && !this.retreating) {
      this.retreating = true; // they've had enough: off ahead at a sprint
      this.gun = 'idle';
    }
    this.stumble -= dt;
    this.run(dt, all);
    this.ch.moveTo(this.x);
    this.stride(dt);
    this.ch.step(dt, this.groundFn(), this.accel * Math.sign(this.face || 1), this.u);
    this.aimGun(dt, all);
    // The tail is a whip aerial: it lags behind whatever the body does.
    const sway = -this.accel * 0.0012 * this.face - this.ch.vy * 0.004;
    this.tailV += ((sway - this.tail) * 160 - this.tailV * 7) * dt;
    this.tail = clamp(this.tail + this.tailV * dt, -1.1, 1.1);
    if (this.retreating && this.left > g.W + 60) this.dead = true;
  }

  run(dt, all) {
    const g = this.game;
    if (this.retreating) return this.drive(dt, g.W + 500, SPRINT);
    const post = this.pack.post(this, all);
    if (this.mode === 'run') return this.drive(dt, post, DRIVE);
    if (this.mode === 'charge') {
      // Paws go in just far enough out to stop on the mark.
      const closing = SCROLL_SPEED - this.u;
      this.accel = clamp((-C.charge - this.u) * 4, -900, 900);
      if (this.x - post <= (closing * closing) / (2 * C.grip)) {
        this.mode = 'skid';
        g.sfx.play('skid');
      }
    } else {
      // Friction takes it from a sprint one way to a run the other, turning as it goes.
      this.accel = C.grip;
      if (this.u > -170) this.yaw = Math.max(0, this.yaw - 10 * dt);
      if (this.u >= SCROLL_SPEED) {
        this.mode = 'run';
        this.yaw = 0;
      }
    }
    this.u += this.accel * dt;
    this.x += (this.u - SCROLL_SPEED) * dt;
  }

  /** The gait: where each paw is, and how hard each pair of legs is pushing. */
  stride(dt) {
    const g = this.game, v = Math.abs(this.u), fast = clamp((v - 170) / 330, 0, 1), ch = this.ch;
    this.reach = 15 + 8 * fast;
    this.duty = 0.42 - 0.15 * fast; // share of each stride a paw spends on the ground
    this.fast = fast;
    this.braced = this.mode === 'skid' && this.u < 30;
    // A paw on the ground covers 2 x reach while the ground goes by at v.
    if (!this.braced) this.phase = (this.phase + ((v * this.duty) / (2 * this.reach)) * dt) % 1;
    ch.wheels.forEach((w, i) => {
      const f = (this.phase + 0.05 - (i ? C.beat : 0) + 1) % 1, push = C.spring[0] + (C.spring[1] - C.spring[0]) * fast;
      if (this.braced) w.lift = i ? -4 : -1; // sat back on its haunches
      else if (f < this.duty) w.lift = push * Math.sin((Math.PI * f) / this.duty);
      else w.lift = -push * Math.sin((Math.PI * (f - this.duty)) / (1 - this.duty));
    });
    // The gyro keeps its back level, as long as there's a paw down to push against.
    if (ch.wheels.some((w) => w.contact) && this.stumble <= 0) ch.pv -= (ch.pitch * C.gyro[0] + ch.pv * C.gyro[1]) * dt;
    for (const leg of this.legs) {
      let x, up = 0;
      const f = (this.phase + leg.at - (leg.front ? C.beat : 0) + 1) % 1, was = leg.down;
      leg.down = this.braced || f < this.duty;
      if (this.braced) x = (leg.front ? 21 : 13) * -Math.sign(this.u * this.face || 1) * -1;
      else if (leg.down) x = this.reach * (1 - (2 * f) / this.duty);
      else {
        const s = (f - this.duty) / (1 - this.duty);
        x = -this.reach + 2 * this.reach * s * s * (3 - 2 * s);
        up = Math.sin(Math.PI * s) * (9 + 5 * fast);
      }
      const k = damp(this.braced ? 25 : 70, dt);
      leg.x += (x - leg.x) * k;
      leg.up += (up - leg.up) * k;
      // Dirt flies where a paw lands, and pours off them in a skid.
      if (leg.down && (this.braced ? Math.random() < 0.3 : !was && Math.random() < 0.5 + fast)) {
        const px = this.x + ((leg.front ? HIP : -HIP) + leg.x) * this.face, py = g.bg.groundY(px, g.scroll), back = this.braced ? Math.sign(this.u) : -Math.sign(this.u);
        g.particles.smoke(px, py - 2, back * rand(30, 120) - SCROLL_SPEED * 0.6, -rand(10, 60), rand(2, 4) + (this.braced ? 2 : 0), rand(0.35, 0.7), '#5c4058');
        if (this.braced || fast > 0.4) g.particles.add('debris', px, py - 2, back * rand(40, 200) - SCROLL_SPEED, -rand(60, 200), 0.45, rand(1.5, 3), '#6b4a62');
      }
    }
  }

  /** The turret's pivot in the world. */
  mount() {
    return this.ch.point(MOUNT[0] * this.face, MOUNT[1]);
  }

  aimGun(dt, all) {
    const g = this.game, p = g.player, k = this.tier, m = this.mount();
    const at = Math.atan2(p.y - m.y, p.x - m.x), n = all.length;
    this.kick = Math.max(0, this.kick - dt * 10);
    this.timer -= dt;
    if (p.alive && this.gun !== 'burst' && !(this.gun === 'aim' && this.timer < C.lock)) {
      const turn = C.turn[k] * dt;
      this.aim += clamp(angleDiff(this.aim, at), -turn, turn);
    }
    if (this.gun === 'idle') {
      if (this.mode !== 'run' || this.stumble > 0 || !this.canFire(this.x)) return;
      this.fireCd -= dt * g.difficulty.fire * g.fireMul;
      const lined = Math.abs(angleDiff(this.aim, at)) < 0.2 && Math.sin(this.aim) < 0.3;
      if (this.fireCd <= 0 && lined && all.filter((d) => d.gun !== 'idle').length < C.guns[n - 1]) {
        this.gun = 'aim';
        this.timer = C.aim[k];
      }
    } else if (!p.alive || this.retreating || this.stumble > 0) this.rest();
    else if (this.gun === 'aim' && this.timer <= 0) {
      this.gun = 'burst';
      this.shots = C.burst[k];
      this.timer = 0;
    } else if (this.gun === 'burst' && this.timer <= 0) this.shoot(m);
  }

  rest() {
    this.gun = 'idle';
    this.fireCd = rand(...C.every);
  }

  shoot(m) {
    const g = this.game, c = Math.cos(this.aim), s = Math.sin(this.aim), x = m.x + c * MUZZLE, y = m.y + s * MUZZLE;
    g.fireEnemy('needle', x, y, this.aim + rand(-C.jitter, C.jitter), C.speed[this.tier] * g.difficulty.speed, this.color);
    g.particles.add('glow', x, y, 0, 0, 0.06, 13, '#ffffff');
    g.sfx.play('rifle');
    // The recoil goes through the legs.
    this.u -= c * C.recoil;
    this.ch.vy -= s * C.recoil * 1.5;
    this.ch.pv -= c * 0.25;
    this.kick = 1;
    this.timer = C.gap;
    if (--this.shots <= 0) this.rest();
  }

  /** A hard knock trips it: it loses its aim and its footing and drops back. */
  damage(part, d, hx, hy, quiet = false) {
    super.damage(part, d, hx, hy, quiet);
    if (this.dead || quiet || d < part.maxHp * 0.3) return;
    this.stumble = 0.6;
    this.u -= 110;
    this.ch.pv += rand(2, 4) * (Math.random() < 0.5 ? -1 : 1);
    this.ch.vy -= 60;
  }

  destroyAll() {
    const g = this.game, ch = this.ch, vx = this.u - SCROLL_SPEED;
    this.dead = true;
    g.particles.explosion(ch.x, ch.y - 8, this.color, 1.3);
    for (let i = 0; i < 4; i++) g.particles.smoke(ch.x + rand(-14, 14), ch.y - 8, rand(-50, 10), rand(-60, -20), rand(5, 9), rand(0.7, 1.2), '#2e2533');
    g.onVehicleDestroyed(this, this.cfg.score, this.x, ch.y - 20);
    throwChunks(g, ch.x + MOUNT[0], ch.y - 16, 1, { color: this.color, size: 9, vx, from: this });
    // Head over heels, with all the speed it had.
    addWreckage(g, {
      shape: 'rod', len: 56, thick: 22, x: ch.x, y: ch.y - 6, vx: vx + rand(-50, 50), vy: -rand(170, 280), a: ch.pitch, av: rand(5, 10) * Math.sign(this.u || 1),
      t: 0, rest: false, mass: C.mass, life: 6, from: this, face: this.face < 0 ? -1 : 1, color: this.color, legs: this.legs.map(() => rand(-0.9, 0.9)), fly: smoulder, draw: drawWreck,
    });
    this.pack.lost(this);
  }

  draw(ctx, alpha, t) {
    const ch = this.ch, g = this.game, part = this.parts[0], hot = part.flash > 0, f = this.face;
    const face = Math.abs(f) < 0.18 ? 0.18 * (f < 0 ? -1 : 1) : f; // nearly head-on in the turn, but never paper thin
    const x = ch.px + (ch.x - ch.px) * alpha, y = ch.py + (ch.y - ch.py) * alpha, pitch = (ch.ppitch + (ch.pitch - ch.ppitch) * alpha) * Math.sign(face);
    // The spine flexes with the gallop, like a cheetah's: bunched up, then stretched out.
    const flex = this.braced ? 0.12 : (0.07 + 0.13 * (this.fast || 0)) * Math.sin(TAU * (this.phase + 0.2));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(face, 1);
    const hips = [hip(-HIP, pitch, -flex), hip(HIP, pitch, flex)];
    const paw = (leg) => {
      const [hx] = hips[leg.front ? 1 : 0], px = hx + leg.x + (leg.front ? 2 : -3);
      return [px, g.bg.groundY(x + px * face, g.scroll) - y - PAW + 1 - leg.up];
    };
    const legs = (far) => this.legs.forEach((leg) => leg.far === far && drawLeg(ctx, hips[leg.front ? 1 : 0], paw(leg), far, hot, this.color));
    legs(true);
    ctx.save();
    ctx.rotate(pitch);
    drawBody(ctx, { color: this.color, hot, flex, tail: this.tail, lit: true, t: t + this.seed });
    const turn = face > 0 ? this.aim : Math.PI - this.aim;
    drawTurret(ctx, angleDiff(0, turn - pitch), this.kick, this.color, hot);
    ctx.restore();
    legs(false);
    ctx.restore();
    this.drawHpBar(ctx, part, alpha);
  }

  /** Laser sight while it takes aim: steady once it has locked. */
  drawOverlay(ctx) {
    if (this.gun !== 'aim') return;
    const m = this.mount(), c = Math.cos(this.aim), s = Math.sin(this.aim), locked = this.timer < C.lock;
    ctx.beginPath();
    ctx.moveTo(m.x + c * MUZZLE, m.y + s * MUZZLE);
    ctx.lineTo(m.x + c * 1300, m.y + s * 1300);
    ctx.strokeStyle = hexToRgba(this.color, locked ? 0.75 : 0.28);
    ctx.lineWidth = locked ? 1.8 : 1;
    ctx.stroke();
  }

  /** Blinking chevron at the right edge while the pack is on its way. */
  drawIncoming(ctx, t) {
    const g = this.game;
    if (this.mode !== 'charge' || this.left <= g.W || this.pack.alive[0] !== this || Math.floor(t * 8) % 2) return;
    const x = g.W - g.insets.r - 14, y = this.ch.y - 14;
    ctx.fillStyle = this.color;
    for (const dx of [0, 13]) {
      trace(ctx, [[x - 12 + dx, y], [x + dx, y - 9], [x + dx, y + 9]]);
      ctx.fill();
    }
  }
}

// ---------------------------------------------------------------- drawing (facing +x, hip line at y = 0)

const METAL = '#3b4152', LIGHT = '#59627a', DARK = '#14161f', EDGE = 'rgba(201,208,255,0.85)';

const plate = (ctx, pts, fill, hot, line = EDGE) => armour(ctx, pts, hot ? '#ffffff' : fill, line, DARK);

/** A hip on the flexing spine, pitched with the body. */
function hip(x, pitch, flex) {
  const a = pitch + flex;
  return [x * Math.cos(a), x * Math.sin(a)];
}

/** Two-bone leg from hip to paw, knees back like every robot dog. */
function drawLeg(ctx, [hx, hy], [fx, fy], far, hot, color) {
  let dx = fx - hx, dy = fy - hy, d = Math.hypot(dx, dy);
  const max = THIGH + SHIN - 0.5;
  if (d > max) {
    dx *= max / d;
    dy *= max / d;
    d = max;
  }
  const a = Math.atan2(dy, dx), bend = Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
  const kx = hx + Math.cos(a + bend) * THIGH, ky = hy + Math.sin(a + bend) * THIGH, ex = hx + dx, ey = hy + dy;
  const c = (v) => (hot ? '#ffffff' : v);
  limb(ctx, [[kx, ky], [ex, ey]], 3.2, c(far ? '#2a2f3d' : LIGHT), EDGE, DARK);
  limb(ctx, [[hx, hy], [kx, ky]], 6, c(far ? '#2a2f3d' : METAL), EDGE, DARK);
  ctx.fillStyle = far ? '#1c202b' : hexToRgba(color, 0.95);
  ctx.beginPath();
  ctx.arc(kx, ky, 2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = DARK;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(ex, ey, PAW, 0, TAU);
  ctx.fill();
  ctx.stroke();
  if (far) return;
  // Hip motor.
  ctx.fillStyle = c(METAL);
  ctx.beginPath();
  ctx.arc(hx, hy, 6.2, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(hx, hy, 2.6, 0, TAU);
  ctx.fill();
}

function paintHaunch(ctx, color, hot) {
  plate(ctx, [[-29, -8], [-22, -12], [1, -11], [2, 3], [-14, 5], [-27, 4]], METAL, hot);
  plate(ctx, [[-27, -8], [-21, -11.5], [-3, -10.5], [-5, -5], [-25, -4]], LIGHT, hot);
  ctx.fillStyle = color;
  trace(ctx, [[-23, -9.6], [-8, -9], [-9, -7], [-24, -7.4]]);
  ctx.fill();
  ctx.fillStyle = DARK;
  for (let i = 0; i < 4; i++) ctx.fillRect(-12 + i * 3, -2.5, 1.5, 4.5); // vents
}

function paintChest(ctx, color, hot, lit) {
  // Neck and chest, then the head: brow, snout and a sensor bar for eyes.
  plate(ctx, [[20, -9], [28, -15], [33, -9], [27, 0]], '#2a2f3d', hot);
  plate(ctx, [[-1, -11], [20, -12.5], [28, -7], [28, 2], [20, 7], [-2, 4]], METAL, hot);
  plate(ctx, [[2, -10.5], [19, -12], [25, -7.5], [21, -4], [4, -5]], LIGHT, hot);
  ctx.fillStyle = color;
  trace(ctx, [[7, -9.4], [18, -10.4], [20, -8.2], [8, -7.2]]);
  ctx.fill();
  plate(ctx, [[25, -14], [27, -21], [33, -22.5], [40, -19], [45, -14.5], [44, -11], [35, -9.5], [27, -10]], METAL, hot);
  plate(ctx, [[27, -20], [25.5, -27], [31, -21.8]], LIGHT, hot);            // ear
  plate(ctx, [[34, -12.4], [44, -11.4], [41, -8.4], [34, -8.6]], '#2a2f3d', hot); // jaw
  plate(ctx, [[31, -19.4], [38, -18.2], [41.5, -15.2], [31, -15.6]], '#0b0c12', false, 'rgba(255,255,255,0.35)');
  if (lit) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = color;
    trace(ctx, [[32.4, -18.4], [37.6, -17.4], [39.6, -15.8], [32.4, -16.4]]);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(35, -17.6, 2.6, 1.1);
  }
}

function drawBody(ctx, { color, hot, flex, tail, lit, t }) {
  // Tail.
  ctx.save();
  ctx.rotate(-flex);
  ctx.translate(-27, -7);
  ctx.lineCap = 'round';
  let x = 0, y = 0, a = Math.PI + 0.45;
  for (let i = 0; i < 4; i++) {
    a += tail * 0.45 + 0.06;
    const nx = x + Math.cos(a) * 6.5, ny = y + Math.sin(a) * 6.5;
    limb(ctx, [[x, y], [nx, ny]], 2.6 - i * 0.45, LIGHT, EDGE, DARK);
    x = nx;
    y = ny;
  }
  ctx.fillStyle = lit && Math.sin(t * 9) > -0.4 ? color : '#2a2f3d';
  ctx.beginPath();
  ctx.arc(x, y, 2.1, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Spine joint, then the two halves on either side of it.
  ctx.fillStyle = '#0f1118';
  ctx.fillRect(-7, -8, 14, 10);
  ctx.save();
  ctx.rotate(-flex);
  cached(ctx, `dogback|${color}|${hot}`, [-32, -15, 5, 8], (k) => paintHaunch(k, color, hot));
  ctx.restore();
  ctx.save();
  ctx.rotate(flex);
  cached(ctx, `dogfront|${color}|${hot}|${lit}`, [-5, -31, 49, 10], (k) => paintChest(k, color, hot, lit));
  ctx.restore();
}

function drawTurret(ctx, aim, kick, color, hot) {
  plate(ctx, [[MOUNT[0] - 9, -10], [MOUNT[0] - 6, -14.5], [MOUNT[0] + 6, -14.5], [MOUNT[0] + 9, -10]], LIGHT, hot);
  ctx.save();
  ctx.translate(...MOUNT);
  ctx.rotate(aim);
  ctx.save();
  ctx.translate(-kick * 4, 0);
  for (const y of [-2.9, 1.1]) plate(ctx, [[4, y], [MUZZLE - 4, y], [MUZZLE - 4, y - 0.7], [MUZZLE, y - 0.7], [MUZZLE, y + 2.7], [MUZZLE - 4, y + 2.7], [MUZZLE - 4, y + 2], [4, y + 2]], '#6d7890', hot);
  ctx.restore();
  plate(ctx, [[-9, -5], [5, -6], [10, -3], [10, 3], [5, 6], [-9, 5]], METAL, hot);
  ctx.fillStyle = color;
  ctx.fillRect(-5, -1.3, 10, 2.6);
  ctx.restore();
}

/** Trailing smoke for the first second of the tumble. */
function smoulder(g, d) {
  if (d.t < 1.3 && Math.random() < 0.25) g.particles.smoke(d.x, d.y, rand(-20, 20), -rand(20, 50), rand(3, 6), 0.8, '#3a3340');
}

/** Dead, dark and limp-legged. */
function drawWreck(ctx, d) {
  ctx.scale(d.face, 1);
  const leg = (i) => {
    const front = LEGS[i].front, a = Math.PI / 2 + d.legs[i] + Math.sin(d.t * 8 + i) * (d.rest ? 0 : 0.35), x = front ? HIP : -HIP;
    drawLeg(ctx, [x, 0], [x + Math.cos(a) * 25, Math.sin(a) * 25 * (d.rest ? 0.45 : 1)], LEGS[i].far, false, '#2a2f3d');
  };
  leg(0);
  leg(1);
  drawBody(ctx, { color: '#454c60', hot: false, flex: 0.1, tail: 0.5, lit: false, t: 0 });
  leg(2);
  leg(3);
}
