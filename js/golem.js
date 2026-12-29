// The Crystal Golem: a wild card. It can turn up at any moment, in any wave or boss fight, and it
// is on nobody's side. It sprints about on two legs, picks a victim at random (you, an enemy
// ship, a truck, a boss...), and goes berserk on it: leaping at it with both fists flying,
// pounding whatever is on the road, and flinging crystal shards every which way.
//
// The legs carry its weight on a spring and only push while a foot is down, so in the air it
// keeps the speed it jumped with. A leap is aimed once, at take-off. The arms are sprung too:
// each blow throws them at a new target, and they swing past it. Shards are heavy enough to
// fall, throwing them kicks it back, and they hurt whatever they hit.
import { GOLEM as C, SCROLL_SPEED } from './config.js';
import { TAU, rand, clamp, damp, choose, angleDiff, segDist2, hexToRgba } from './utils.js';
import { Vehicle } from './vehicles.js';
import { addWreckage } from './debris.js';

const HIP = 47;                     // height of its hips when it stands
const THIGH = 26, SHIN = 26, UPPER = 23, FORE = 24, ARM = UPPER + FORE;
const SHOULDERS = [[13, -52], [-6, -50]]; // far, near (from the hips, facing +x, y down)
const HEAD = [11, -69];
const LIGHT = [-0.5, -0.87];
const AQUA = '#3fe6ff', PINK = '#ff7ad9', GOLD = '#ffbe3d';

/** Sixteen shades of one crystal, from its shadows to where it catches the light. */
const shades = (hue, turn, sat, dark, light) => Array.from({ length: 16 }, (_, i) => {
  const s = i / 15;
  return `hsl(${hue + turn * (1 - s)} ${sat[0] + (sat[1] - sat[0]) * s}% ${dark + (light - dark) * s ** 1.15}%)`;
});
const NAVY_R = shades(218, 18, [70, 74], 5, 57), AQUA_R = shades(186, 26, [80, 95], 20, 90), PINK_R = shades(322, -22, [70, 95], 24, 91);
const GOLD_R = shades(40, -20, [62, 88], 11, 87);

/** What it's cut from. `first` and `second` colour its growths and its shards: [glow, crystal].
 *  `cracks` and `eyes`: [light, glow]. GOLEM.looks says which of these turn up. */
const LOOKS = {
  yellow: { body: GOLD_R, first: [GOLD, GOLD_R], second: [GOLD, GOLD_R], cracks: [GOLD_R[14], GOLD_R[11]], eyes: ['#ffffff', GOLD_R[12]], knee: 1.1 },
  blue: { body: NAVY_R, first: [AQUA, AQUA_R], second: [PINK, PINK_R], cracks: [PINK_R[13], PINK], eyes: ['#c8fbff', AQUA], knee: 0.9 },
};

// ---------------------------------------------------------------- when it turns up

export class Wildcard {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.timer = new URLSearchParams(location.search).has('golem') ? 3 : this.wait();
  }

  /** Random gaps with no pattern to them (exponential), after a breather. */
  wait() {
    return C.gap[0] - Math.log(1 - Math.random()) * C.gap[1];
  }

  update(dt) {
    const g = this.game;
    if (g.director.demo || !g.player.alive || g.vehicles.some((v) => v.kind === 'golem')) return;
    if ((this.timer -= dt) > 0) return;
    this.timer = this.wait();
    g.spawnGolem();
  }
}

// ---------------------------------------------------------------- the golem

export class Golem extends Vehicle {
  constructor(game) {
    super(game, { life: rand(...C.life), score: C.score }, 0);
    this.kind = 'golem';
    this.wild = true;                 // the waves and the other vehicles take no notice of it
    this.look = LOOKS[choose(C.looks)];
    this.color = this.look.first[0];
    this.frontLen = this.backLen = 34;
    this.x = game.W + 240;
    this.u = -C.run;
    this.yaw = this.heading = Math.PI; // PI faces left, 0 right
    const y = this.groundFn()(this.x) - HIP;
    this.ch = { x: this.x, y, px: this.x, py: y, vy: 0, pitch: 0, ppitch: 0, pv: 0, wheels: [], point: (lx, ly, a = 1) => ({ x: this.ch.px + (this.ch.x - this.ch.px) * a + lx, y: this.ch.py + (this.ch.y - this.ch.py) * a + ly }) };
    const hp = Math.round(C.hp * game.difficulty.hp);
    this.parts = [{ ch: this.ch, hp, maxHp: hp, front: 26, back: 26, top: 82, bottom: 40, flash: 0, alive: true, big: true }];
    this.arms = SHOULDERS.map((at) => ({ at, a: 1.2, av: 0, e: 0.7, ev: 0, ta: 1.2, te: 0.7, cd: 0, trail: [] }));
    this.legs = [0, 0.5].map((at) => ({ at, x: 0, up: 0, down: true }));
    this.phase = rand(1);
    this.lean = this.leanV = 0;
    this.crouch = 0;
    this.jaw = 0;
    this.stage = 0;                   // how broken it is: 0, 1, 2
    this.mania = 1;
    this.struck = new Map();          // who it has just hit, and when
    this.go('enter', 9);
    this.tx = game.W * 0.72;
    game.sfx.play('golemRoar');
  }

  get face() {
    return Math.cos(this.yaw);
  }

  get rage() {
    return 1 + 0.18 * this.stage;
  }

  get air() {
    return this.state === 'leap';
  }

  go(state, time) {
    this.state = state;
    this.timer = time;
  }

  // -------------------------------------------------------------- who to go for

  /** Anyone at all: your ship is one name in the hat. */
  victims() {
    const g = this.game, out = [];
    for (const e of g.enemies) if (!e.dead && e.x > 40 && e.x < g.W - 10 && e.y > 0) out.push({ ref: e, get x() { return e.x; }, get y() { return e.y; }, get ok() { return !e.dead; } });
    for (const v of g.vehicles) {
      if (v === this || v.dead || v.dying || v.x < 40 || v.x > g.W - 20) continue;
      out.push({ ref: v, road: true, get x() { return v.x; }, get y() { return v.parts[0].ch.y - 20; }, get ok() { return !v.dead && !v.dying; } });
    }
    const ms = g.mothership;
    if (ms && ms.state === 'fight') out.push({ ref: ms, get x() { return ms.target.x; }, get y() { return ms.target.y; }, get ok() { return ms === g.mothership && ms.state === 'fight'; } });
    return out;
  }

  pick() {
    const g = this.game, p = g.player, all = this.victims();
    let t = null;
    if (p.alive && (Math.random() < C.you || !all.length)) t = { ref: p, get x() { return p.x; }, get y() { return p.y; }, get ok() { return p.alive; } };
    else if (all.length) t = [choose(all), choose(all)].sort((a, b) => Math.abs(a.x - this.x) - Math.abs(b.x - this.x))[0];
    this.victim = t;
    this.tx = clamp(t ? t.x : rand(0.2, 0.9) * g.W, 70, g.W - 60); // where they are now: it doesn't follow
    this.go('run', 1.7);
  }

  act() {
    const t = this.victim;
    if (!t || !t.ok) return this.go('volley', rand(0.4, 0.7));
    if (t.road) return this.go('thrash', rand(0.9, 1.4));
    if (Math.random() < C.leap) return this.go('crouch', C.windup);
    this.go('volley', rand(...C.volley));
  }

  /** One push off the ground, enough to bring its fists up to the victim. */
  leap() {
    const g = this.game, t = this.victim, G = C.gravity, high = clamp(this.ch.y - 50 - (t?.ok ? t.y : g.H * 0.4), 70, C.highest);
    const v = Math.sqrt(2 * G * high), up = v / G;
    this.ch.vy = -v;
    this.u = SCROLL_SPEED + clamp(((t?.ok ? t.x : this.x) - this.x) / up, -C.leapSpeed, C.leapSpeed);
    this.heading = t?.ok && t.x < this.x ? Math.PI : 0;
    this.go('leap', 9);
    this.dust(14, 200);
    g.sfx.play('golemStep');
  }

  land() {
    const g = this.game, ch = this.ch, y = g.bg.groundY(this.x, g.scroll);
    const hard = clamp(ch.vy / 600, 0.3, 1.2);
    ch.vy = 0;
    this.crouch = 17 * hard;
    this.go('land', 0.2);
    g.air.burst(this.x, y - 4, 85 * hard);
    g.particles.ring(this.x, y - 6, this.color, 8, 90 * hard, 0.3, 4);
    g.shake = Math.max(g.shake, 8 * hard);
    g.sfx.play('golemSlam');
    this.dust(18, 300);
    for (let i = 0; i < C.slam; i++) this.shard(this.x + rand(-26, 26), y - 10, -Math.PI * (0.12 + (0.76 * (i + rand(0.2, 0.8))) / C.slam), rand(0.8, 1.1));
  }

  // -------------------------------------------------------------- each step

  update(dt) {
    const g = this.game;
    this.updateCommon(dt);
    this.timer -= dt;
    const calm = this.state === 'run' || this.state === 'land';
    if (this.age > this.cfg.life && calm && !this.retreating) {
      this.retreating = true;         // bored now
      this.go('leave', 99);
    }
    let want = 0, brake = false;      // screen speed it's after
    if (this.state === 'enter' || this.state === 'run') {
      const dx = this.tx - this.x;
      want = Math.sign(dx) * C.run * this.rage;
      if (Math.abs(dx) < 46 || this.timer <= 0) {
        if (this.state === 'enter') this.roar();
        else this.act();
      } else if (this.state === 'run' && (this.mania -= dt) <= 0) {
        this.mania = rand(...C.mania) / this.rage;
        for (let i = 0; i < 3; i++) this.fling(this.arms[i % 2], rand(-Math.PI, 0));
      }
    } else if (this.state === 'thrash') {
      const t = this.victim;
      if (!t.ok || this.timer <= 0) this.pick();
      else want = clamp((t.x - this.x) * 4, -240, 240);
    } else if (this.state === 'crouch') {
      brake = true;
      if (this.timer <= 0) this.leap();
    } else if (this.state === 'volley' || this.state === 'roar' || this.state === 'land') {
      brake = this.state !== 'land';
      if (this.timer <= 0 || (brake && this.x < 60)) this.pick();
    } else if (this.state === 'leave') {
      want = C.run * 1.3;
      if (this.left > g.W + 60) this.dead = true;
    }
    this.move(dt, want, brake);
    this.flail(dt);
    this.strike();
  }

  roar() {
    this.go('roar', 0.75);
    this.game.sfx.play('golemRoar');
    this.game.shake = Math.max(this.game.shake, 5);
    this.game.particles.ring(this.x, this.ch.y - 60, this.color, 10, 130, 0.5, 3);
  }

  move(dt, want, brake) {
    const g = this.game, ch = this.ch, ground = this.groundFn(), was = this.u;
    if (!this.air) {
      // Traction: it can only push as hard as its feet grip.
      const to = brake ? 0 : SCROLL_SPEED + want;
      this.u += clamp((to - this.u) * 9, -C.grip, C.grip) * dt;
      const dir = brake ? (this.victim?.ok ? this.victim.x - this.x : this.face) : this.state === 'thrash' && Math.abs(want) < 60 ? this.face : to;
      this.heading = dir < 0 ? Math.PI : 0;
    }
    this.yaw += clamp(this.heading - this.yaw, -13 * dt, 13 * dt); // carries on turning in the air
    this.accel = (this.u - was) / dt;
    const from = this.x;
    this.x += (this.u - SCROLL_SPEED) * dt;
    // It won't run off the screen (though you can leave it behind: see throttle.js).
    if (this.state !== 'enter' && this.state !== 'leave') this.x = clamp(this.x, Math.min(from, 34), Math.max(from, g.W - 30));
    ch.px = ch.x;
    ch.x = this.x;
    ch.py = ch.y;
    ch.ppitch = ch.pitch;
    this.stride(dt);
    const f = Math.sign(this.face) || 1, v = Math.abs(this.u);
    this.crouch += ((this.state === 'crouch' ? 20 : this.state === 'volley' ? 6 : 0) - this.crouch) * damp(this.state === 'crouch' ? 16 : 9, dt);
    if (this.air) {
      ch.vy += C.gravity * dt;
      ch.y += ch.vy * dt;
      if (ch.vy > 0 && ch.y > ground(this.x) - HIP + 5) this.land();
    } else {
      // Its legs are a spring under its weight, pushing off with every step.
      const y = ground(this.x) - HIP + this.crouch - 5 * this.fast * Math.abs(Math.sin(TAU * this.phase));
      ch.vy += ((y - ch.y) * 620 - ch.vy * 34) * dt;
      ch.y += ch.vy * dt;
    }
    // Knocks rock it, and it leans into a run and back against a stop.
    ch.pv += (-ch.pitch * 120 - ch.pv * 9) * dt;
    ch.pitch = clamp(ch.pitch + ch.pv * dt, -0.5, 0.5);
    const lean = this.air ? 0.25 : this.state === 'roar' ? -0.22 : this.state === 'crouch' ? 0.45 : clamp((this.u * f - 60) / 900, 0, 0.5) + clamp((this.accel * f) / 6000, -0.25, 0.2) + (this.state === 'thrash' ? 0.12 * Math.sin(this.age * 19) : 0);
    this.leanV += ((lean - this.lean) * 160 - this.leanV * 17) * dt;
    this.lean += this.leanV * dt;
    this.jaw += ((this.state === 'roar' || this.air || this.state === 'volley' ? 1 : this.state === 'thrash' ? 0.6 : 0.15) - this.jaw) * damp(14, dt);
    this.planted = v < 60 && !this.air;
  }

  /** The gait: a foot on the ground goes back at exactly the speed the ground does. */
  stride(dt) {
    const v = Math.abs(this.u), fast = (this.fast = clamp((v - 90) / 330, 0, 1)), reach = 17 + 14 * fast, duty = 0.52 - 0.2 * fast;
    if (!this.planted) this.phase = (this.phase + ((v * duty) / (2 * reach)) * dt) % 1;
    this.legs.forEach((leg, i) => {
      const s = (this.phase + leg.at) % 1, was = leg.down;
      let x, up = 0;
      leg.down = !this.air;
      if (this.air) [x, up] = i ? [15, 25] : [-17, 9];
      else if (this.planted) x = i ? 19 : -17;
      else if ((leg.down = s < duty)) x = reach * (1 - (2 * s) / duty);
      else {
        const q = (s - duty) / (1 - duty);
        x = -reach + 2 * reach * q * q * (3 - 2 * q);
        up = Math.sin(Math.PI * q) ** 0.8 * (12 + 13 * fast);
      }
      const k = damp(this.air || this.planted ? 20 : 60, dt);
      leg.x += (x - leg.x) * k;
      leg.up += (up - leg.up) * k;
      if (leg.down && !was && !this.air) {
        this.dust(3, 90, this.x + leg.x * this.face);
        this.game.sfx.play('golemStep');
        if (fast > 0.5) this.game.shake = Math.max(this.game.shake, 1.2);
      }
    });
  }

  dust(n, v, x = this.x) {
    const g = this.game, y = g.bg.groundY(x, g.scroll);
    for (let i = 0; i < n; i++) {
      g.particles.smoke(x + rand(-10, 10), y - 3, rand(-v, v) - SCROLL_SPEED * 0.6, -rand(10, v * 0.4), rand(3, 7), rand(0.4, 0.8), '#5c4058');
      if (i % 3 === 0) g.particles.add('debris', x, y - 3, rand(-v, v) - SCROLL_SPEED, -rand(80, v * 1.4), 0.5, rand(1.5, 3.5), this.color);
    }
  }

  /** The way to its victim from its chest, as an arm angle (0 ahead, PI / 2 down). */
  aim() {
    const t = this.victim, f = Math.sign(this.face) || 1;
    return t?.ok ? Math.atan2(t.y - (this.ch.y - 45), (t.x - this.x) * f) : -0.4;
  }

  flail(dt) {
    const g = this.game, wild = this.state === 'thrash' || this.air || this.state === 'volley', aim = wild ? this.aim() : 0;
    this.arms.forEach((arm, i) => {
      arm.cd -= dt;
      if (this.state === 'volley') {
        if (arm.cd <= 0) {
          arm.cd = C.every / this.rage + rand(0.04);
          this.fling(arm, Math.min(0.3, aim + rand(-C.spread, C.spread)));
        }
      } else if (wild) {
        // Blow after blow, thrown from anywhere.
        if (arm.cd <= 0) {
          arm.out = !arm.out;
          arm.cd = rand(0.06, 0.13) / this.rage;
          arm.ta = aim + (arm.out ? rand(-0.5, 0.5) : rand(-2.4, -1.2));
          arm.te = arm.out ? 1 : 0.45;
          if (this.air && arm.out && Math.random() < 0.3) this.shard(...this.fist(arm), this.world(arm.ta + rand(-0.8, 0.8)), 1);
        }
      } else if (this.state === 'roar') {
        arm.ta = (i ? 0.75 : 2.3) + Math.sin(this.age * 40 + i) * 0.12;
        arm.te = 0.8;
      } else if (this.state === 'crouch' || this.state === 'land') {
        arm.ta = 2.5;
        arm.te = 0.8;
      } else {
        // Pumping, against the legs.
        arm.ta = 1.35 - (0.5 + 0.75 * this.fast) * Math.sin(TAU * (this.phase + (i ? 0.75 : 0.25)));
        arm.te = 0.72;
      }
      arm.av += (angleDiff(arm.a, arm.ta) * 900 - arm.av * 36) * dt;
      arm.a += arm.av * dt;
      arm.ev += ((arm.te - arm.e) * 1100 - arm.ev * 44) * dt;
      arm.e = clamp(arm.e + arm.ev * dt, 0.3, 1.04);
      const [x, y] = this.fist(arm);
      arm.vx = arm.fx === undefined ? 0 : (x - arm.fx) / dt;
      arm.vy = arm.fx === undefined ? 0 : (y - arm.fy) / dt;
      arm.fx = x;
      arm.fy = y;
      arm.trail.push([x, y]);
      if (arm.trail.length > 9) arm.trail.shift();
    });
    this.swinging = wild;
    this.jitter = wild ? rand(-1, 1) : 0;
    if (wild && Math.random() < dt * 14) g.particles.add('glow', this.x + rand(-24, 24), this.ch.y - rand(10, 80), rand(-60, 60), -rand(20, 120), 0.3, rand(3, 7), this.color);
  }

  /** An arm angle as a heading on the screen. */
  world(a) {
    return Math.atan2(Math.sin(a), Math.cos(a) * (Math.sign(this.face) || 1));
  }

  /** Shoulder of an arm, from the hips, before facing is applied. */
  shoulder(arm, rot = this.lean + this.ch.pitch) {
    const c = Math.cos(rot), s = Math.sin(rot), [x, y] = arm.at;
    return [x * c - y * s, x * s + y * c];
  }

  fist(arm) {
    const [sx, sy] = this.shoulder(arm), L = arm.e * ARM + 7;
    return [this.x + (sx + Math.cos(arm.a) * L) * this.face, this.ch.y + sy + Math.sin(arm.a) * L];
  }

  // -------------------------------------------------------------- hurting people

  /** Throw a shard off the end of an arm. */
  fling(arm, a) {
    arm.ta = a;
    arm.te = 1.04;
    arm.a += angleDiff(arm.a, a) * 0.5;
    const w = this.world(a), [x, y] = this.fist(arm);
    if (!this.shard(x, y, w, 1)) return;
    // Equal and opposite.
    this.u -= Math.cos(w) * C.recoil;
    this.ch.pv -= 0.4;
    arm.av -= rand(8, 20);
  }

  shard(x, y, a, k) {
    const g = this.game, [color, ramp] = Math.random() < 0.4 ? this.look.second : this.look.first;
    if (g.eBullets.list.reduce((n, b) => n + (!b.dead && b.kind === 'crystal'), 0) >= C.most) return null;
    const b = g.fireEnemy('crystal', x, y, a, rand(...C.speed) * k, color);
    if (!b) return null;
    b.vx += (this.u - SCROLL_SPEED) * 0.3;
    b.ramp = ramp;
    b.from = this;
    b.size = rand(0.8, 1.3);
    b.seed = rand(TAU);
    g.particles.add('glow', x, y, 0, 0, 0.08, 12, '#ffffff');
    g.sfx.play('shard');
    return b;
  }

  /** Whatever its fists (and in a leap its body) are touching, it hits. Your ship is checked in Game.collide. */
  strike() {
    if (this.state !== 'thrash' && !this.air && this.state !== 'volley') return;
    const g = this.game, now = this.age, dmg = C.punch * g.difficulty.hp;
    for (const [who, at] of this.struck) if (now - at > C.again) this.struck.delete(who);
    const spots = this.arms.map((arm) => [arm.fx, arm.fy, 17, arm.vx, arm.vy]);
    if (this.air) spots.push([this.x, this.ch.y - 35, 30, this.u - SCROLL_SPEED, this.ch.vy]);
    for (const [x, y, r, vx, vy] of spots) {
      const v = Math.hypot(vx, vy) || 1;
      for (const e of g.enemies) {
        if (e.dead || this.struck.has(e) || (e.x - x) ** 2 + (e.y - y) ** 2 > (e.r + r) ** 2) continue;
        this.struck.set(e, now);
        e.vx += (vx / v) * 260;
        e.vy += (vy / v) * 260;
        this.smack(x, y);
        g.damageEnemy(e, dmg, x, y);
      }
      for (const o of g.vehicles) {
        if (o === this || o.dead || o.dying || this.struck.has(o)) continue;
        const part = o.hitTest(x, y, r);
        if (!part) continue;
        this.struck.set(o, now);
        part.ch.vy += 120;
        part.ch.pv += clamp((x - part.ch.x) / 40, -1, 1) * 2;
        this.smack(x, y);
        o.damage(part, dmg, x, y);
      }
      const ms = g.mothership;
      if (!ms || ms.state !== 'fight' || this.struck.has(ms)) continue;
      const part = ms.partAt(x, y, r);
      if (!part && !ms.hits(x, y, r)) continue;
      this.struck.set(ms, now);
      this.smack(x, y);
      if (part) ms.damagePart(part, dmg, x, y);
      else ms.damage(dmg, x, y);
    }
  }

  smack(x, y) {
    const g = this.game;
    g.particles.ring(x, y, '#ffffff', 3, 26, 0.16, 3);
    for (let i = 0; i < 6; i++) g.particles.add('spark', x, y, rand(-280, 280), rand(-280, 200), rand(0.15, 0.35), 2, i % 2 ? this.color : '#ffffff');
    g.sfx.play('golemHit');
    g.shake = Math.max(g.shake, 3);
  }

  // -------------------------------------------------------------- being hurt

  /** Hips, chest, head, and a capsule for each arm and leg. */
  shapes() {
    const { x, y } = this.ch, f = this.face, rot = this.lean + this.ch.pitch, c = Math.cos(rot), s = Math.sin(rot);
    const at = (lx, ly) => [x + (lx * c - ly * s) * f, y + lx * s + ly * c];
    const [cx, cy] = at(1, -42), [hx, hy] = at(...HEAD), out = [[cx, cy, cx, cy, 21], [x, y - 8, cx, cy, 12], [hx, hy, hx, hy, 10]];
    for (const arm of this.arms) {
      const [sx, sy] = this.shoulder(arm);
      out.push([x + sx * f, y + sy, arm.fx ?? x, arm.fy ?? y, 8]);
    }
    for (const leg of this.legs) out.push([x, y, x + leg.x * f, y + HIP - leg.up - 6, 7]);
    return out;
  }

  hitTest(x, y, r) {
    const { x: X, y: Y } = this.ch;
    if (this.dead || Math.abs(x - X) > r + 90 || y < Y - r - 130 || y > Y + r + 60) return null;
    for (const [ax, ay, bx, by, w] of this.shapes()) if (segDist2(x, y, ax, ay, bx, by) < (r + w) ** 2) return this.parts[0];
    return null;
  }

  damage(part, d, hx, hy, quiet = false) {
    super.damage(part, d, hx, hy, quiet);
    if (this.dead) return;
    const g = this.game;
    if (!quiet && Math.random() < 0.5) g.particles.add('debris', hx, hy, rand(-160, 60), rand(-220, -40), 0.6, rand(1.5, 4), this.color);
    if (!quiet && d > 5) this.ch.pv -= clamp(d / 10, 0, 2) * 0.6;
    const stage = part.hp < part.maxHp * 0.34 ? 2 : part.hp < part.maxHp * 0.67 ? 1 : 0;
    if (stage <= this.stage) return;
    // A slab of it breaks away, and that only makes it angrier.
    this.stage = stage;
    this.shed(this.x - 14 * this.face, this.ch.y - 52, 24, 13, 1);
    this.shed(this.x - 20 * this.face, this.ch.y - 44, 18, 10, 1);
    g.sfx.play('shatter');
    if (!this.air && this.state !== 'enter' && this.state !== 'leave') this.roar();
  }

  /** A loose slab of crystal: real wreckage that tumbles, bounces and hits vehicles. */
  shed(x, y, len, thick, k, heavy = true) {
    const a = rand(TAU), S = this.look;
    addWreckage(this.game, {
      shape: 'rod', len, thick, stone: true, mass: heavy ? (len * thick) / 260 : 0, life: 8, from: this, ramp: Math.random() < 0.6 ? S.body : Math.random() < 0.6 ? S.first[1] : S.second[1], draw: drawSlab, t: 0, rest: false,
      x, y, vx: this.u - SCROLL_SPEED + rand(-200, 200) * k, vy: -rand(120, 380) * k + this.ch.vy * 0.4, a, av: rand(-10, 10),
    });
  }

  destroyAll() {
    const g = this.game, { x, y } = this.ch;
    this.dead = true;
    // It goes to pieces: every slab it was built of flies off.
    for (const [ax, ay, bx, by, w] of this.shapes()) {
      const len = Math.hypot(bx - ax, by - ay) || w * 1.6;
      for (let i = 0; i < (len > 30 ? 2 : 1); i++) this.shed(ax + (bx - ax) * (0.3 + 0.4 * i), ay + (by - ay) * (0.3 + 0.4 * i), Math.min(34, Math.max(len * 0.6, 16)), Math.max(9, w), 1.2, len > 45 && !i);
    }
    for (let i = 0; i < 40; i++) {
      const a = rand(TAU), v = rand(80, 520);
      g.particles.add(i % 2 ? 'debris' : 'spark', x + rand(-16, 16), y - rand(0, 70), Math.cos(a) * v, Math.sin(a) * v - 80, rand(0.4, 1), rand(1.5, 4), i % 3 ? this.color : '#ffffff');
    }
    g.particles.explosion(x, y - 40, this.color, 2);
    g.air.burst(x, y - 40, 110);
    g.sfx.play('shatter');
    g.onVehicleDestroyed(this, this.cfg.score, x, y - 40);
  }

  // -------------------------------------------------------------- drawing

  draw(ctx, alpha, t) {
    const ch = this.ch, g = this.game, part = this.parts[0], f = this.face, face = Math.abs(f) < 0.25 ? 0.25 * (f < 0 ? -1 : 1) : f;
    const x = ch.px + (ch.x - ch.px) * alpha, y = ch.py + (ch.y - ch.py) * alpha;
    const P = { ctx, S: this.look, R: this.look.body, L: [LIGHT[0] * Math.sign(face), LIGHT[1]], hot: part.flash > 0 };
    // Streaks behind the fists.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const arm of this.arms) {
      if (!this.swinging || Math.hypot(arm.vx || 0, arm.vy || 0) < 520) continue;
      for (let i = 1; i < arm.trail.length; i++) {
        ctx.strokeStyle = hexToRgba(this.color, 0.32 * (i / arm.trail.length));
        ctx.lineWidth = 17 * (i / arm.trail.length);
        ctx.beginPath();
        ctx.moveTo(...arm.trail[i - 1]);
        ctx.lineTo(...arm.trail[i]);
        ctx.stroke();
      }
    }
    const heat = 0.22 + 0.08 * Math.sin(t * 9) + 0.12 * this.stage;
    ctx.globalAlpha = heat;
    ctx.drawImage(g.sprites.glow(this.color, 30), x - 85, y - 122, 170, 170);
    ctx.restore();

    ctx.save();
    ctx.translate(x + (this.jitter || 0), y);
    ctx.scale(face, 1);
    const rot = this.lean + ch.ppitch + (ch.pitch - ch.ppitch) * alpha;
    const foot = (leg) => [leg.x, (this.air ? HIP : g.bg.groundY(x + leg.x * face, g.scroll) - y) - leg.up];
    this.drawArm(P, this.arms[0], rot, 0.55);
    this.drawLeg(P, foot(this.legs[0]), 5, 0.58);
    ctx.save();
    ctx.rotate(rot);
    ctx.scale(1.14, 1);
    drawTorso(P, this.stage, this.jaw, t);
    ctx.restore();
    this.drawLeg(P, foot(this.legs[1]), -3, 1);
    this.drawArm(P, this.arms[1], rot, 1);
    ctx.restore();
    this.drawHpBar(ctx, part, alpha);
  }

  drawLeg(P, [fx, fy], ox, k) {
    const [kx, ky] = joint(ox, 1, fx + ox * 0.5, fy - 7, THIGH, SHIN, -1), ex = fx + ox * 0.5, ey = fy - 7;
    gem(P, ox, -3, kx, ky, 18, 26, 14, k);
    gem(P, kx, ky - 1, ex, ey, 13, 20, 9, k * 0.96);
    gem({ ...P, R: P.S.first[1] }, kx - 3, ky - 4, kx + 5, ky + 5, 5, 11, 5, k * P.S.knee); // knee
    facet(P, [[ex - 8, ey + 8], [ex - 6, ey - 1], [ex + 3, ey - 4], [ex + 9, ey + 2]], -0.2, -0.9, k * 0.95);
    facet(P, [[ex - 8, ey + 8], [ex + 9, ey + 2], [ex + 15, ey + 8]], 0.7, -0.3, k * 0.8);
  }

  drawArm(P, arm, rot, k) {
    const [sx, sy] = this.shoulder(arm, rot), L = Math.min(arm.e, 1.02) * ARM, c = Math.cos(arm.a), s = Math.sin(arm.a), hx = sx + c * L, hy = sy + s * L;
    const [ex, ey] = joint(sx, sy, hx, hy, UPPER, FORE, 1);
    const fx = Math.cos(Math.atan2(hy - ey, hx - ex)), fy = Math.sin(Math.atan2(hy - ey, hx - ex));
    gem(P, sx, sy, ex, ey, 16, 23, 13, k);                          // biceps
    gem({ ...P, R: P.S.second[1] }, ex - fx * 11 + fy * 3, ey - fy * 11 - fx * 3, ex + fx * 4, ey + fy * 4, 2, 7, 6, k * 0.9); // the spur on its elbow
    gem(P, ex, ey, hx, hy, 14, 24, 15, k * 0.97);                   // forearm
    for (const o of [-6, 0, 6]) gem({ ...P, R: P.S.first[1] }, hx + fx * 6 - fy * o, hy + fy * 6 + fx * o, hx + fx * 17 - fy * o * 1.2, hy + fy * 17 + fx * o * 1.2, 6, 6, 1, k * 1.05); // knuckles
    gem(P, hx - fx * 3, hy - fy * 3, hx + fx * 12, hy + fy * 12, 15, 24, 17, k * 1.04);
    gem(P, sx - c * 6 - 2, sy - s * 6 - 5, sx + c * 11, sy + s * 11, 16, 30, 16, k * 1.06);             // shoulder
  }

  /** Blinking chevron at the right edge while it's on its way in. */
  drawIncoming(ctx, t) {
    const g = this.game;
    if (this.state !== 'enter' || this.left <= g.W || Math.floor(t * 9) % 2) return;
    const x = g.W - g.insets.r - 14, y = this.ch.y - 30;
    ctx.fillStyle = this.color;
    for (const dx of [0, 13]) {
      ctx.beginPath();
      ctx.moveTo(x - 14 + dx, y);
      ctx.lineTo(x + dx, y - 11);
      ctx.lineTo(x + dx, y + 11);
      ctx.fill();
    }
  }
}

/** Where a joint goes between two ends, bent to one side. */
function joint(ax, ay, bx, by, l1, l2, side) {
  const d = clamp(Math.hypot(bx - ax, by - ay), 4, l1 + l2 - 0.1), a = Math.atan2(by - ay, bx - ax);
  const q = a + side * Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [ax + Math.cos(q) * l1, ay + Math.sin(q) * l1];
}

/** One flat face of crystal, lit by which way it faces. */
function facet({ ctx, R, L, hot }, pts, nx, ny, k) {
  const s = hot ? 0.95 : clamp((0.4 + 0.46 * (nx * L[0] + ny * L[1])) * k, 0.03, 1);
  ctx.fillStyle = ctx.strokeStyle = R[Math.round(s * 15)];
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** A cut crystal from a to b: `wm` across at its thickest, like a muscle. */
function gem(P, ax, ay, bx, by, w0, wm, w1, k) {
  const len = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / len, uy = (by - ay) / len, nx = -uy, ny = ux;
  const at = (t, s) => [ax + ux * len * t + nx * s, ay + uy * len * t + ny * s];
  const a0 = at(0, -w0 / 2), a1 = at(0, w0 / 2), m0 = at(0.36, -wm / 2), m1 = at(0.4, wm / 2), b0 = at(1, -w1 / 2), b1 = at(1, w1 / 2);
  const r0 = at(-0.05, w0 * 0.12), rm = at(0.44, -wm * 0.1), r1 = at(1.05, w1 * 0.06);
  facet(P, [a0, m0, rm, r0], -nx - ux * 0.4, -ny - uy * 0.4, k);
  facet(P, [m0, b0, r1, rm], -nx * 0.8 + ux * 0.5, -ny * 0.8 + uy * 0.5, k);
  facet(P, [r0, rm, m1, a1], nx - ux * 0.4, ny - uy * 0.4, k);
  facet(P, [rm, r1, b1, m1], nx * 0.8 + ux * 0.5, ny * 0.8 + uy * 0.5, k);
  const { ctx } = P;
  ctx.strokeStyle = `rgba(255,255,255,${0.38 * k})`;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(...r0);
  ctx.lineTo(...rm);
  ctx.lineTo(...r1);
  ctx.moveTo(...m0);
  ctx.lineTo(...rm);
  ctx.stroke();
}

function drawTorso(P, stage, jaw, t) {
  const { ctx, S } = P, A = { ...P, R: S.first[1] }, K = { ...P, R: S.second[1] };
  // Crystals growing out of its back; two of them break off as it's hurt.
  const spikes = [[-13, -56, -27, -84, 13], [-18, -48, -40, -66, 12], [-19, -38, -38, -46, 10], [-5, -60, -11, -82, 9]];
  spikes.forEach(([ax, ay, bx, by, w], i) => {
    const Q = i % 2 ? K : A;
    if (i < stage) gem(Q, ax, ay, ax + (bx - ax) * 0.35, ay + (by - ay) * 0.35, w, w * 0.9, w * 0.5, 0.8);
    else gem(Q, ax, ay, bx, by, w * 0.8, w, 1, 0.9);
  });
  // Hips and waist.
  facet(P, [[-10, 2], [-12, -10], [0, -13], [2, 6]], -0.6, 0.2, 0.8);
  facet(P, [[2, 6], [0, -13], [12, -10], [11, 1]], 0.6, 0.3, 0.8);
  // Back, lats and trapezius.
  facet(P, [[-11, -9], [-22, -34], [-7, -29], [-2, -10]], -0.8, 0.3, 0.9);
  facet(P, [[-22, -34], [-21, -51], [-9, -62], [-5, -47], [-7, -29]], -0.85, -0.4, 1);
  facet(P, [[-9, -62], [6, -63], [5, -50], [-5, -47]], 0, -1, 0.95);
  // Pectorals.
  facet(P, [[5, -50], [6, -63], [18, -55], [25, -42], [14, -40]], 0.55, -0.75, 1.1);
  facet(P, [[-5, -47], [5, -50], [14, -40], [9, -30], [-7, -29]], 0.05, -0.35, 1.15);
  facet(P, [[14, -40], [25, -42], [21, -31], [9, -30]], 0.7, 0.5, 1);
  // Three rows of abdominals, and the obliques beside them.
  for (let i = 0; i < 3; i++) {
    const y = -29.5 + i * 6.6, q = i * 1.7;
    facet(P, [[9 - q, y], [20 - q * 1.7, y - 1], [18.5 - q * 1.7, y + 5.6], [8 - q, y + 6]], 0.6, -0.5 + i * 0.1, 0.95);
    facet(P, [[-1 - q * 0.3, y], [8.4 - q, y], [7.4 - q, y + 6], [-1 - q * 0.3, y + 6]], 0.1, -0.3, 0.92);
  }
  facet(P, [[-7, -29], [-1, -29], [-2, -10], [-11, -9]], -0.35, 0.3, 0.85);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-9, -62);
  ctx.lineTo(-5, -47);
  ctx.lineTo(5, -50);
  ctx.lineTo(14, -40);
  ctx.lineTo(25, -42);
  ctx.moveTo(14, -40);
  ctx.lineTo(9, -30);
  ctx.stroke();
  // Light from inside, through the cracks.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  [ctx.strokeStyle, ctx.shadowColor] = S.cracks;
  ctx.shadowBlur = 8;
  ctx.globalAlpha = 0.65 + 0.35 * Math.sin(t * 11);
  ctx.lineWidth = 1 + stage * 0.5;
  ctx.beginPath();
  const cracks = [[[4, -44], [1, -38], [5, -34], [2, -27]], [[-14, -48], [-10, -42], [-14, -36], [-9, -30], [-10, -22]], [[18, -50], [13, -46], [16, -40], [12, -34], [14, -26], [8, -18]], [[1, -38], [-6, -36], [-10, -42]], [[-2, -20], [3, -14], [0, -7], [5, -1]]];
  for (const line of cracks.slice(0, 1 + stage * 2)) line.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.stroke();
  ctx.restore();
  // Neck and head: heavy brow, burning eyes, and a jaw that drops when it roars.
  gem(P, 2, -58, 8, -66, 13, 14, 10, 0.8);
  ctx.save();
  ctx.translate(HEAD[0], HEAD[1]);
  ctx.rotate(-0.12 - jaw * 0.22);
  for (const [bx, by, w] of [[-13, -19, 8], [-4, -24, 8], [-18, -8, 7]]) gem(A, -4, -8, bx, by, w * 0.8, w, 1, 0.9);
  ctx.save();
  ctx.translate(-1, 3);
  ctx.rotate(jaw * 0.6);
  facet(P, [[-5, 1], [11, 1], [10, 7], [3, 9], [-4, 6]], 0.4, 0.6, 0.85);
  facet(P, [[2, 1], [11, 1], [10, 7], [5, 5]], 0.7, 0.1, 0.95);
  ctx.restore();
  if (jaw > 0.2) facet({ ...K, hot: true }, [[0, 3], [10, 3], [9, 3 + jaw * 4], [2, 3 + jaw * 3]], 0, 0, 1);
  facet(P, [[-9, 3], [-9, -9], [0, -14], [2, -4], [-1, 5]], -0.6, -0.35, 1);
  facet(P, [[0, -14], [11, -10], [13, -5], [2, -4]], 0.35, -0.95, 1.1);
  facet(P, [[2, -4], [13, -5], [14, 1], [10, 5], [-1, 5]], 0.75, 0.2, 0.95);
  [ctx.fillStyle, ctx.shadowColor] = S.eyes;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(4, -2.6);
  ctx.lineTo(12.4, -4);
  ctx.lineTo(12, -1.2);
  ctx.lineTo(6, -0.4);
  ctx.fill();
  ctx.restore();
}

/** A piece of a broken golem, centred on (0, 0). */
function drawSlab(ctx, d) {
  // Its light stays put as it tumbles.
  const c = Math.cos(-d.a), s = Math.sin(-d.a);
  gem({ ctx, R: d.ramp, L: [LIGHT[0] * c - LIGHT[1] * s, LIGHT[0] * s + LIGHT[1] * c], hot: false }, -d.len / 2, 0, d.len / 2, 0, d.thick * 0.55, d.thick, d.thick * 0.35, 1);
}

// ---------------------------------------------------------------- shards

/** A shard in flight: it falls, and hurts anyone it meets. (Your side is checked in Game.collide.) */
export function flyShard(g, b, dt) {
  b.vy += C.fall * dt;
  const x = b.x, y = b.y, gone = (hit) => {
    b.dead = true;
    for (let i = 0; i < 4; i++) g.particles.add('debris', x, y, rand(-140, 140), rand(-180, 20), rand(0.25, 0.5), rand(1, 2.6), b.color);
    if (hit) g.particles.add('glow', x, y, 0, 0, 0.1, 14, '#ffffff');
  };
  if (y > g.bg.groundY(x, g.scroll)) return gone(false);
  const dmg = C.shard * g.difficulty.hp;
  for (const e of g.enemies) {
    if (e.dead || (e.x - x) ** 2 + (e.y - y) ** 2 > (e.r + b.r) ** 2) continue;
    g.damageEnemy(e, dmg, x, y);
    return gone(true);
  }
  for (const v of g.vehicles) {
    if (v === b.from || v.dead || v.dying) continue;
    const part = v.hitTest(x, y, b.r);
    if (!part) continue;
    v.damage(part, dmg, x, y);
    return gone(true);
  }
  const ms = g.mothership;
  if (ms && ms.state === 'fight') {
    const part = ms.partAt(x, y, b.r);
    if (part) ms.damagePart(part, dmg, x, y);
    else if (ms.hits(x, y, b.r)) ms.damage(dmg, x, y);
    else return;
    gone(true);
  }
}

export function drawShard(ctx, b, x, y, sprites) {
  const a = Math.atan2(b.vy, b.vx), w = 8 * b.size * (0.62 + 0.38 * Math.abs(Math.sin(b.t * 13 + b.seed))), L = 13 * b.size;
  ctx.drawImage(sprites.glow(b.color, 7), x - 17, y - 17, 34, 34);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  const c = Math.cos(-a), s = Math.sin(-a);
  gem({ ctx, R: b.ramp, L: [LIGHT[0] * c - LIGHT[1] * s, LIGHT[0] * s + LIGHT[1] * c], hot: false }, L, 0, -L, 0, 1.5, w, 2, 1.35);
  ctx.restore();
}
