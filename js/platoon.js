// The space force platoon: troopers on jetpacks with automatic blaster rifles and grenades.
//
// Each one really flies: the pack only pushes along the body, against gravity, so a trooper
// has to lean to go anywhere. The rifle's recoil shoves it back and walks the muzzle up, hits
// knock it about, and a hard one breaks its aim. A trooper that's shot down loses control of
// the pack, corkscrews off and blows up.
//
// `Squad` does the thinking. Half the squad moves while the rest cover it, only so many
// rifles fire at once, and one grenade flies at a time. Five of them are a miniboss, which
// also throws grenades all together.
import { PLATOON as C, GROUND_H, SCROLL_SPEED } from './config.js';
import { Enemy, ENEMY_TYPES } from './enemies.js';
import { lobGrenade } from './projectiles.js';
import { addWreckage } from './debris.js';
import { cached, trace } from './neon.js';
import { TAU, rand, clamp, angleDiff, hexToRgba } from './utils.js';

const GOLD = '#ffd23f';
const SHOULDER = [1, -8], MUZZLE = 29; // rifle pivot on the body, and how far from it the muzzle is

// Where each trooper goes, as [forward (toward you), up] from the middle of the formation.
const FORMATIONS = {
  1: [[[0, 40]], [[30, -40]], [[-40, 90]], [[10, -90]]],
  2: [[[50, 95], [-45, -95]], [[-45, 110], [50, -80]], [[40, 60], [40, -60]]],
  3: [[[85, 0], [-40, 115], [-40, -115]], [[-60, 0], [45, 120], [45, -120]], [[0, 0], [20, 105], [-20, -105]]],
  4: [[[60, 65], [60, -65], [-50, 150], [-50, -150]], [[80, 0], [0, 100], [0, -100], [-70, 0]]],
  5: [
    [[95, 0], [15, 80], [15, -80], [-65, 155], [-65, -155]],      // wedge
    [[-80, 0], [60, 150], [-10, 85], [60, -150], [-10, -85]],     // pincer
    [[0, 0], [70, 95], [70, -95], [-70, 95], [-70, -95]],         // box
  ],
};

// ---------------------------------------------------------------- the squad

export class Squad {
  constructor(g, n, boss) {
    this.game = g;
    this.boss = boss;
    this.name = 'SPACE FORCE PLATOON';
    this.total = n;
    this.dead = false;
    this.age = 0;
    this.leg = 0;
    this.moveT = 0;
    this.lost = 0;
    this.grenadeCd = rand(2.5, 4);
    this.volleyT = 4.5; // they open with one
    this.plan = this.pick();
    this.alive = Array.from({ length: n }, (_, i) => {
      const e = new Enemy('trooper', g.W + 50 + i * 45, g.H * 0.45 + (i % 2 ? 1 : -1) * i * 28, this, g.difficulty);
      const leader = boss && i === 0;
      if (boss) e.maxHp = e.hp = Math.round(e.hp * C.boss.hpMul * (leader ? C.boss.leaderMul : 1));
      Object.assign(e, { leader, squad: this, mode: 'idle', post: i, lean: 0, leanV: 0, throttle: 0.4, leg: 0, legV: 0, kick: 0, stun: 0, lastHp: e.hp, shots: 0, goal: { x: g.W * 0.75, y: e.y } });
      g.enemies.push(e);
      return e;
    });
    this.maxHp = this.alive.reduce((a, e) => a + e.maxHp, 0);
  }

  health() {
    return this.alive.reduce((a, e) => a + Math.max(0, e.hp), 0) / this.maxHp;
  }

  get leaving() {
    return this.age > (this.boss ? C.boss.life : C.life);
  }

  /** A formation for however many are left, centred near your height but never chasing your X. */
  pick() {
    const g = this.game, p = g.player, n = this.alive ? this.alive.length : this.total;
    const shape = FORMATIONS[clamp(n, 1, 5)], at = shape[Math.floor(Math.random() * shape.length)];
    const top = 46, low = g.H - GROUND_H - 50, up = Math.max(...at.map((q) => q[1])), down = -Math.min(...at.map((q) => q[1]));
    const y = clamp((p.alive ? p.y : g.H * 0.45) + rand(-40, 40), top + up, Math.max(top + up, low - down));
    return { at, x: g.W * rand(0.66, 0.76), y: Math.min(y, low - down) };
  }

  /** Called every step by the game, like any swarm. */
  update(dt) {
    const g = this.game, all = this.alive;
    this.age += dt;
    this.grenadeCd -= dt * g.fireMul;
    if (this.leaving) {
      for (const e of all) e.goal = { x: g.W + 240, y: e.y - 40 };
      return;
    }
    // Bounding overwatch: one half moves up while the other half covers it.
    if ((this.moveT -= dt) <= 0) {
      this.moveT = C.regroup * rand(0.85, 1.2);
      this.leg ^= 1;
      if (all.length < 2 || this.leg === 0) this.plan = this.pick();
      all.forEach((e, i) => {
        if (all.length > 1 && i % 2 !== this.leg) return;
        const [fwd, up] = this.plan.at[i % this.plan.at.length];
        e.goal = { x: this.plan.x - fwd, y: this.plan.y - up };
      });
    }
    if (this.boss && all.length > 1) this.updateVolley(dt);
  }

  /** The miniboss's own move: everyone throws at once, spread out so there's always a way through. */
  updateVolley(dt) {
    const g = this.game, p = g.player;
    this.volleyT -= dt * g.fireMul;
    if (this.volleyT > 0 || !p.alive || this.alive.some((e) => e.x > g.W - 30)) return;
    this.volleyT = rand(...C.boss.volley);
    this.grenadeCd = Math.max(this.grenadeCd, 4);
    const turn = rand(TAU), n = this.alive.length - 1;
    this.alive.forEach((e, i) => {
      const a = turn + (i / n) * TAU, d = i ? C.volleyGap : 0;
      this.startThrow(e, [Math.cos(a) * d, Math.sin(a) * d], 0.25);
    });
    const lead = this.alive[0];
    g.particles.text(lead.x, lead.y - 44, 'GRENADES!', lead.leader ? GOLD : C.color, 16);
    g.sfx.play('radio');
  }

  startThrow(e, offset, extra = 0) {
    e.mode = 'throw';
    e.windup = e.timer = C.grenade.windup + extra;
    e.offset = offset;
  }

  /** Orders for a trooper that's ready: throw a grenade, open fire, or wait for a turn. */
  orders(e) {
    const n = this.alive.length;
    if (this.grenadeCd <= 0) {
      this.grenadeCd = rand(...C.grenade.every[n - 1]);
      const s = C.grenade.scatter;
      this.startThrow(e, [rand(-s, s), rand(-s, s)]);
    } else if (this.alive.filter((o) => o.mode === 'aim' || o.mode === 'burst').length < C.guns[n - 1]) {
      e.mode = 'aim';
      e.timer = C.rifle.aim;
    }
  }

  remove(e, killed) {
    e.dead = true;
    if (killed) this.lost++;
    this.alive = this.alive.filter((o) => o !== e);
    if (this.alive.length) return false;
    this.dead = true;
    const g = this.game;
    if (this.boss && this.lost === this.total && g.player.alive) {
      g.score += C.boss.bonus;
      g.showBanner('PLATOON DEFEATED', `BONUS +${C.boss.bonus}`);
      g.dropMinibossLoot(e.x, e.y);
    }
    return false;
  }
}

// ---------------------------------------------------------------- one trooper

/** Fly to the goal on thrust alone: work out the push needed, lean that way, and open the throttle. */
function fly(e, dt, g) {
  const max = C.speed * (e.mode === 'idle' ? 1 : 0.45);
  let wx = (e.goal.x - e.x) * 1.5, wy = (e.goal.y + Math.sin(g.time * 2.1 + e.seed) * 7 - e.y) * 1.8;
  const k = Math.max(1, Math.hypot(wx, wy) / max);
  // The push it wants, including enough to hold itself up.
  const tx = (wx / k - e.vx) * 3.4, ty = (wy / k - e.vy) * 3.4 - C.gravity;
  const lean = clamp(Math.atan2(tx, Math.max(60, -ty)), -C.maxLean, C.maxLean);
  e.leanV += ((lean - e.lean) * 95 - e.leanV * 13) * dt * (e.stun > 0 ? 0.15 : 1);
  e.lean += e.leanV * dt;
  const ux = Math.sin(e.lean), uy = -Math.cos(e.lean);
  const want = e.stun > 0 ? rand(0, 0.6) : clamp((tx * ux + ty * uy) / C.thrust, 0.06, 1);
  e.throttle += (want - e.throttle) * Math.min(1, dt * 14);
  e.vx += ux * e.throttle * C.thrust * dt;
  e.vy += (uy * e.throttle * C.thrust + C.gravity) * dt;
  // Legs hang off the hips and swing with inertia.
  e.legV += ((clamp(-e.vx * 0.0028, -0.6, 0.6) - e.leg) * 40 - e.legV * 5 - ux * e.throttle * 6) * dt;
  e.leg = clamp(e.leg + e.legV * dt, -1, 1);
  // Keep out of the ground.
  const floor = g.bg.groundY(e.x, g.scroll) - 34;
  if (e.y > floor) {
    e.y = floor;
    e.vy = Math.min(e.vy, -40);
  }
  if (Math.random() < 0.35 * e.throttle + 0.05) {
    const [nx, ny] = place(e, -11, 13);
    g.particles.add('glow', nx, ny, e.vx * 0.4 - ux * 170 + rand(-18, 18), e.vy * 0.4 - uy * 170, 0.16, 5.5, '#ffb35c');
    if (Math.random() < 0.3) g.particles.smoke(nx, ny, -ux * 90, -uy * 90, 3, 0.5, '#5d5668');
  }
}

/** Which way it faces: 1 right, -1 left. */
const facing = (e) => (Math.cos(e.aim) > 0 ? 1 : -1);

/** A point on the body (x forward, y down) in the world. */
function place(e, x, y) {
  const d = facing(e), c = Math.cos(e.lean), s = Math.sin(e.lean);
  return [e.x + x * d * c - y * s, e.y + x * d * s + y * c];
}

function update(e, dt, g) {
  const p = g.player, R = C.rifle, squad = e.squad;
  // Being hit shoves it back and rocks it; a hard hit breaks its aim and chokes the pack.
  const lost = e.lastHp - e.hp;
  e.lastHp = e.hp;
  if (lost > 0) {
    e.vx += Math.min(lost, 6) * 12;
    e.leanV += rand(-1, 1.6) * Math.min(lost, 6) * 0.5;
    if (lost > e.maxHp * 0.3) {
      e.stun = 0.5;
      e.leanV += rand(-9, 9);
      if (e.mode !== 'idle') rest(e);
    }
  }
  e.stun -= dt;
  e.kick = Math.max(0, e.kick - dt * 9);
  e.timer -= dt;
  if (squad.leaving && e.x > g.W + 60) {
    squad.remove(e, false);
    return;
  }

  const at = Math.atan2(p.y - (e.y + SHOULDER[1]), p.x - e.x);
  if (p.alive && !(e.mode === 'aim' && e.timer < R.lock) && e.mode !== 'burst') {
    const turn = R.turn * dt;
    e.aim += clamp(angleDiff(e.aim, at), -turn, turn);
  }
  if (e.mode === 'idle') {
    const steady = Math.hypot(e.goal.x - e.x, e.goal.y - e.y) < 70 || squad.alive.length === 1;
    if (e.fireCd <= 0 && steady && e.stun <= 0 && p.alive && !squad.leaving && e.x < g.W - 25 && Math.abs(angleDiff(e.aim, at)) < 0.2) squad.orders(e);
  } else if (!p.alive) rest(e);
  else if (e.mode === 'aim' && e.timer <= 0) {
    e.mode = 'burst';
    e.shots = R.shots;
    e.timer = 0;
  } else if (e.mode === 'burst' && e.timer <= 0) shoot(e, g);
  else if (e.mode === 'throw' && e.timer <= 0) toss(e, g);
  fly(e, dt, g);
}

const rest = (e) => {
  e.mode = 'idle';
  e.fireCd = rand(...C.rifle.every);
};

function shoot(e, g) {
  const R = C.rifle, c = Math.cos(e.aim), s = Math.sin(e.aim), [sx, sy] = place(e, ...SHOULDER);
  const x = sx + c * MUZZLE, y = sy + s * MUZZLE;
  g.fireEnemy('needle', x, y, e.aim, R.speed * g.difficulty.speed, e.def.color);
  g.particles.add('glow', x, y, 0, 0, 0.06, 13, '#ffd9c9');
  g.sfx.play('rifle');
  // Newton's third law: it's pushed back, and the muzzle climbs a little with every round.
  e.vx -= c * R.push;
  e.vy -= s * R.push;
  e.leanV -= c * 0.7;
  e.aim += -facing(e) * R.climb + rand(-R.jitter, R.jitter);
  e.kick = 1;
  e.timer = R.gap;
  if (--e.shots <= 0) rest(e);
}

function toss(e, g) {
  const p = g.player, low = g.H - GROUND_H - 12, [x, y] = place(e, 10, -24);
  // At where you're heading, give or take.
  lobGrenade(g, x, y, clamp(p.x + p.vx * 0.35 + e.offset[0], 20, g.W * 0.8), clamp(p.y + p.vy * 0.35 + e.offset[1], 20, low));
  e.vx += 45;
  e.vy += 25;
  e.leanV += 2;
  rest(e);
}

// ---------------------------------------------------------------- shot down: a runaway jetpack

function bail(e, g) {
  addWreckage(g, {
    shape: 'rod', len: 44, thick: 20, x: e.x, y: e.y, vx: e.vx + rand(-40, 60), vy: e.vy - rand(20, 90),
    a: e.lean - Math.PI / 2, av: e.leanV * 0.3 + rand(-4, 4), t: 0, rest: false, mass: 0.7, life: 5,
    jet: rand(0.7, 1.5), swirl: rand(4, 11) * (Math.random() < 0.5 ? -1 : 1), dir: facing(e), leader: e.leader, fly: runaway, draw: drawFalling,
  });
}

/** The pack is still burning, but nobody's steering. */
function runaway(g, d, dt) {
  if (d.jet <= 0) return;
  d.jet -= dt;
  d.rest = false;
  d.av = clamp(d.av + d.swirl * dt, -13, 13);
  const c = Math.cos(d.a), s = Math.sin(d.a);
  d.vx += c * 1700 * dt;
  d.vy += s * 1700 * dt;
  if (Math.random() < 0.5) g.particles.add('glow', d.x - c * 16, d.y - s * 16, -c * 200 + rand(-40, 40), -s * 200 + rand(-40, 40), 0.2, 7, '#ffb35c');
  if (Math.random() < 0.3) g.particles.smoke(d.x - c * 16, d.y - s * 16, rand(-20, 20), rand(-20, 20), 4.5, 0.9, '#4a4452');
  if (d.jet > 0) return;
  // The tanks go up.
  d.dead = true;
  g.particles.explosion(d.x, d.y, '#ff9a3c', 1.5);
  for (let i = 0; i < 4; i++) g.particles.smoke(d.x, d.y, rand(-60, 60), rand(-60, 20), 8, 0.9, '#4a4452');
  g.sfx.play('explode');
}

// ---------------------------------------------------------------- drawing (facing +x)

const PLATE = '#76825a', LIT = '#a3b080', DARK = '#1d2318', EDGE = 'rgba(226,234,208,0.8)', METAL = '#4a5260';

function plate(ctx, pts, fill, hot, line = EDGE) {
  ctx.lineJoin = 'round';
  trace(ctx, pts);
  ctx.fillStyle = hot ? '#ffffff' : fill;
  ctx.fill();
  ctx.strokeStyle = DARK;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.strokeStyle = line;
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

/** Pack, torso and helmet: everything that doesn't move on its own. */
function paintBody(ctx, trim, hot, out) {
  // Jetpack: two tanks on a frame, an intake on top, a nozzle under each.
  plate(ctx, [[-12, -15], [-6, -16], [-5, 6], [-12, 6]], METAL, hot);
  for (const x of [-18, -12.5]) {
    plate(ctx, [[x, -13], [x + 2.5, -16.5], [x + 5, -13], [x + 5, 5], [x, 5]], x < -15 ? '#5a6472' : '#6d7888', hot);
    plate(ctx, [[x + 0.8, 5], [x + 4.2, 5], [x + 5.4, 11], [x - 0.4, 11]], DARK, false);
    ctx.fillStyle = trim;
    ctx.fillRect(x + 0.6, -8, 3.8, 2);
  }
  // Torso: undersuit, chest armour with a lit upper face, belt with pouches and spare grenades.
  plate(ctx, [[-7, -13], [6, -13], [7, 9], [-6, 9]], '#333b2c', hot);
  plate(ctx, [[-7, -14], [5, -14], [10, -8], [9, 0], [3, 3], [-7, 2]], PLATE, hot);
  trace(ctx, [[-4, -12], [4, -12], [7.5, -8], [-4, -8]]);
  ctx.fillStyle = hot ? '#ffffff' : LIT;
  ctx.fill();
  ctx.fillStyle = trim;
  ctx.fillRect(1, -6, 6, 2);
  ctx.fillRect(1, -3, 4, 1.6);
  plate(ctx, [[-7, 5], [7, 5], [7, 9.5], [-7, 9.5]], '#4c3f2c', hot);
  ctx.fillStyle = '#c9b27a';
  for (const x of [-5, -1, 3]) ctx.fillRect(x, 6, 2.6, 3);
  // Helmet: dome, jaw guard, ear pod with an aerial, and a wide glowing visor.
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.1;
  trace(ctx, [[-6, -23], [-10, -33]], false);
  ctx.stroke();
  plate(ctx, [[-7, -19], [-6.5, -25], [-3, -29.5], [3, -30.5], [8, -27.5], [9.5, -23], [9, -17], [5, -13.5], [-4, -14]], PLATE, hot);
  trace(ctx, [[-4.5, -25], [-2, -28], [3, -29], [6.5, -27], [-3, -24.5]]);
  ctx.fillStyle = hot ? '#ffffff' : LIT;
  ctx.fill();
  plate(ctx, [[1, -24.5], [9.8, -23.5], [9.6, -18.5], [2.5, -18.5]], '#160d10', false, 'rgba(255,255,255,0.35)');
  if (!out) {
    trace(ctx, [[2.4, -22.8], [9, -22.2], [8.8, -20], [3.4, -20]]);
    ctx.fillStyle = hexToRgba(C.color, 1);
    ctx.shadowColor = C.color;
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffe3dc';
    ctx.fillRect(6, -21.8, 2.6, 1.2);
  }
  ctx.fillStyle = METAL;
  ctx.beginPath();
  ctx.arc(-3.5, -20.5, 2.6, 0, TAU);
  ctx.fill();
  ctx.stroke();
}

/** Two armoured segments from a to c, bending at b. */
function limb(ctx, a, b, c, w, fill) {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [lw, col] of [[w + 2.6, DARK], [w + 0.9, EDGE], [w - 0.6, fill]]) {
    trace(ctx, [a, b, c], false);
    ctx.lineWidth = lw;
    ctx.strokeStyle = col;
    ctx.stroke();
  }
}

function leg(ctx, x, swing, fill, hot) {
  // Hip, knee, ankle: the shin trails further than the thigh.
  const a = Math.PI / 2 - swing * 0.8, b = a + 0.45 - swing * 0.5 + 0.1;
  const kx = x + Math.cos(a) * 11, ky = 9 + Math.sin(a) * 11, fx = kx + Math.cos(b) * 11, fy = ky + Math.sin(b) * 11;
  limb(ctx, [x, 9], [kx, ky], [fx, fy], 5.5, hot ? '#ffffff' : fill);
  ctx.save();
  ctx.translate(kx, ky);
  ctx.rotate(a - Math.PI / 2);
  plate(ctx, [[-2, -3.5], [4, -3], [4.5, 2.5], [-1, 3.5]], LIT, hot);
  ctx.restore();
  ctx.save();
  ctx.translate(fx, fy);
  ctx.rotate(b - Math.PI / 2);
  plate(ctx, [[-3.4, -2], [3, -2], [7.5, 3.5], [-3.4, 3.5]], '#2f3628', hot);
  ctx.restore();
}

/** The automatic blaster rifle, pivoting at the shoulder and pointing along +x. */
function paintRifle(ctx, trim, hot) {
  plate(ctx, [[-7, -1.5], [1, -2.5], [1, 3], [-7, 4.5]], '#2c313c', hot);                       // stock
  plate(ctx, [[7, 2], [12, 2], [13.5, 9.5], [9, 10]], '#39404e', hot);                          // power cell
  plate(ctx, [[0, -3.6], [17, -3.6], [19, -1], [19, 2.6], [0, 2.8]], '#4d5666', hot);           // receiver
  plate(ctx, [[17, -2.2], [27, -1.8], [27, 1.8], [17, 2.2]], '#363d4a', hot);                   // barrel
  plate(ctx, [[25, -2.8], [MUZZLE, -2.8], [MUZZLE, 2.8], [25, 2.8]], '#6b7688', hot);
  plate(ctx, [[3, -6.8], [12, -6.8], [12, -3.6], [3, -3.6]], '#262b35', hot);                   // scope
  ctx.fillStyle = trim;
  ctx.fillRect(9, 4, 2.6, 4);
  ctx.fillRect(3, -0.8, 11, 1.4);
}

/** One trooper at the origin. `s`: lean, leg, aim (in body space), flame 0..1, throwing 0..1 or null, out. */
function drawFigure(ctx, s, hot, t) {
  const trim = s.leader ? GOLD : C.color;
  if (s.flame > 0) {
    const len = 9 + 22 * s.flame + Math.sin(t * 70 + s.seed) * 3;
    for (const x of [-15.5, -10]) {
      for (const [w, l, c] of [[4.4, len, 'rgba(255,140,60,0.55)'], [2.6, len * 0.66, 'rgba(255,214,130,0.9)'], [1.3, len * 0.4, '#ffffff']]) {
        trace(ctx, [[x - w / 2, 11], [x + w / 2, 11], [x, 11 + l]]);
        ctx.fillStyle = c;
        ctx.fill();
      }
    }
  }
  leg(ctx, -3, s.leg * 1.15 + 0.12, '#59633f', hot);
  leg(ctx, 2.5, s.leg - 0.1, PLATE, hot);
  if (s.throwing !== null) throwArm(ctx, s, hot);
  cached(ctx, `trooper|${trim}|${hot}|${s.out}`, [-24, -40, 20, 16], (k) => paintBody(k, trim, hot, s.out));
  ctx.save();
  ctx.translate(...SHOULDER);
  ctx.rotate(s.aim);
  ctx.translate(-s.kick * 3.5, 0);
  cached(ctx, `rifle|${trim}|${hot}`, [-10, -10, 32, 13], (k) => paintRifle(k, trim, hot));
  // The near arm holds the grip, the far hand the barrel (unless it's busy throwing).
  if (s.throwing === null) limb(ctx, [2, 1], [9, 6], [17, 2.5], 3.6, hot ? '#ffffff' : '#59633f');
  limb(ctx, [-1, -1], [-1, 7], [5, 3.6], 4.2, hot ? '#ffffff' : PLATE);
  ctx.restore();
  plate(ctx, [[-5, -14.5], [3, -15], [5.5, -10], [3, -5.5], [-4.5, -6]], LIT, hot); // shoulder pad
  ctx.fillStyle = trim;
  for (let i = 0; i < (s.leader ? 3 : 1); i++) ctx.fillRect(-3, -12.6 + i * 2.4, 5, 1.3);
}

/** Over-arm throw: wound back, then whipped forward as it lets go. */
function throwArm(ctx, s, hot) {
  const k = s.throwing, a = -2.6 + (k > 0.75 ? (k - 0.75) * 4 * 1.9 : -Math.sin(k * 2) * 0.25);
  const ex = Math.cos(a) * 9 - 1, ey = -10 + Math.sin(a) * 9, hx = ex + Math.cos(a - 0.5) * 10, hy = ey + Math.sin(a - 0.5) * 10;
  limb(ctx, [-1, -10], [ex, ey], [hx, hy], 4, hot ? '#ffffff' : '#59633f');
  ctx.fillStyle = '#3c4630';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(hx, hy, 4.6, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = C.color;
  ctx.fillRect(hx - 1.3, hy - 1.3, 2.6, 2.6);
}

function draw(ctx, e, t) {
  const d = facing(e), a = e.aim - e.lean;
  ctx.rotate(e.lean);
  ctx.scale(d, 1);
  drawFigure(ctx, {
    leg: e.leg * d, aim: d > 0 ? angleDiff(0, a) : angleDiff(0, Math.PI - a), kick: e.kick, flame: e.throttle, seed: e.seed, leader: e.leader, out: false,
    throwing: e.mode === 'throw' ? clamp(1 - e.timer / e.windup, 0, 1) : null,
  }, e.flash > 0, t);
}

/** Limp, visor dark, still riding the pack. Body axis along +x (see debris.js). */
function drawFalling(ctx, d) {
  ctx.rotate(Math.PI / 2);
  ctx.scale(d.dir, 1);
  drawFigure(ctx, { leg: Math.sin(d.t * 9) * 0.6, aim: 1 + Math.sin(d.t * 7) * 0.4, kick: 0, flame: d.jet > 0 ? rand(0.5, 1) : 0, seed: 0, leader: d.leader, out: true, throwing: null }, false, d.t);
}

/** Laser sight while it takes aim: steady once it has locked. */
function telegraph(ctx, e, x, y) {
  if (e.mode !== 'aim') return;
  const [sx, sy] = place(e, ...SHOULDER), c = Math.cos(e.aim), s = Math.sin(e.aim), locked = e.timer < C.rifle.lock;
  const ox = sx - e.x + x, oy = sy - e.y + y;
  ctx.beginPath();
  ctx.moveTo(ox + c * MUZZLE, oy + s * MUZZLE);
  ctx.lineTo(ox + c * 1300, oy + s * 1300);
  ctx.strokeStyle = hexToRgba(e.def.color, locked ? 0.75 : 0.28);
  ctx.lineWidth = locked ? 1.8 : 1;
  ctx.stroke();
}

ENEMY_TYPES.trooper = {
  name: 'Jetpack Trooper', color: C.color, r: 17, hp: C.hp, score: C.score, speed: C.speed, fire: C.rifle.every, drop: C.drop,
  update, draw, telegraph, onDeath: bail,
};
