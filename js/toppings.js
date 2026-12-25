// The pizza bosses' toppings once they've left the boss: ordinary enemies.
//
// Pizzaborg (the slice) launches attack ships: see the end of this file.
// Pizzaborg Supreme (the whole pie) flings them off as they are:
//   pepperoni  spins up and throws itself on a curving frisbee path
//   mushroom   floats like a parachute and puffs rings of slow spores
//   olive      bounces around the screen under gravity
//   pepper     hovers and fires quick aimed bursts        (from Mk 2)
//   anchovy    swims at you with a wriggle, turning slowly (from Mk 3)
import { GROUND_H } from './config.js';
import { ENEMY_TYPES } from './enemies.js';
import { TOPPING_ART, cached, drawTopping, neon, paintTopping, square, trace } from './neon.js';
import { TAU, rand, clamp, angleDiff, hexToRgba } from './utils.js';

const OLIVE_GRAVITY = 380;
const FRISBEE_CURVE = 0.6;  // rad off target it's thrown; it curves back onto you
const FRISBEE_SPEED = 400;

// ---------------------------------------------------------------- flight

/** Accelerate toward a point, easing off on arrival. */
function hover(e, dt, tx, ty) {
  const gx = (tx - e.x) * 2, gy = (ty - e.y) * 2, k = Math.min(1, e.def.maxSpeed / (Math.hypot(gx, gy) || 1));
  const ax = (gx * k - e.vx) * 4, ay = (gy * k - e.vy) * 4, q = Math.min(1, e.def.accel / (Math.hypot(ax, ay) || 1));
  e.vx += ax * q * dt;
  e.vy += ay * q * dt;
}

/** Drift between random stations in the middle of the screen. */
function wander(e, dt, g) {
  e.timer -= dt;
  if (!e.station || e.timer <= 0) {
    e.station = { x: g.W * rand(0.36, 0.72), y: rand(60, g.H - 130) };
    e.timer = rand(2.2, 4);
  }
  hover(e, dt, e.station.x, e.station.y + Math.sin(g.time * 2 + e.seed) * 14);
}

/** Just flung off the spinning pie: coast on that momentum for a moment. */
function flung(e, dt) {
  if (e.state !== 'flung') return false;
  const k = Math.exp(-1.6 * dt);
  e.vx *= k;
  e.vy *= k;
  e.spin += e.spinRate * dt;
  if ((e.flungT -= dt) <= 0) e.state = 'fly';
  return true;
}

const reload = (e) => rand(e.def.fire[0], e.def.fire[1]);
const spun = (kind) => (ctx, e) => {
  ctx.rotate(e.spin);
  drawTopping(ctx, kind, e.r, e.flash);
};

const PIE_TOPPINGS = {
  pepperoni: {
    name: 'Pepperoni', hp: 4, r: 13, score: 200, maxSpeed: 230, accel: 700, fire: [2.2, 3.8], drop: 0.04,
    update(e, dt, g) {
      if (flung(e, dt)) return;
      const p = g.player;
      if (e.state === 'fly') {
        e.spin += dt * 3;
        wander(e, dt, g);
        if (e.fireCd <= 0) {
          e.state = 'windup';
          e.windup = 0.5;
          e.curve = Math.random() < 0.5 ? -1 : 1;
          g.sfx.play('spinUp');
        }
      } else if (e.state === 'windup') {
        // Spins up on the spot, showing the arc it's about to fly.
        e.spin += dt * 22 * e.curve;
        e.vx *= Math.exp(-6 * dt);
        e.vy *= Math.exp(-6 * dt);
        if (e.windup > 0.15) e.goal = { x: p.x, y: p.y };
        if ((e.windup -= dt) <= 0) {
          const d = Math.max(80, Math.hypot(e.goal.x - e.x, e.goal.y - e.y)), v = FRISBEE_SPEED * g.difficulty.speed;
          const a = Math.atan2(e.goal.y - e.y, e.goal.x - e.x) + FRISBEE_CURVE * e.curve;
          e.vx = Math.cos(a) * v;
          e.vy = Math.sin(a) * v;
          // Lift from the spin turns it at a steady rate: a circle through you.
          e.turn = (-2 * v * Math.sin(FRISBEE_CURVE) * e.curve) / d;
          e.flight = Math.min(2.6, ((FRISBEE_CURVE * d) / Math.sin(FRISBEE_CURVE) / v) * 1.3);
          e.state = 'dash';
        }
      } else {
        e.spin += dt * 22 * e.curve;
        const c = Math.cos(e.turn * dt), s = Math.sin(e.turn * dt), vx = e.vx;
        e.vx = vx * c - e.vy * s;
        e.vy = vx * s + e.vy * c;
        if (Math.random() < 0.5) g.particles.trail(e.x, e.y, e.def.color);
        if ((e.flight -= dt) <= 0 || e.x < 20 || e.y < 15 || e.y > g.H - 50) {
          e.state = 'fly';
          e.station = null;
          e.fireCd = reload(e);
        }
      }
    },
    draw: spun('pepperoni'),
    telegraph(ctx, e, x, y, t) {
      if (e.state !== 'windup' || !e.goal) return;
      // The arc from here through the target.
      const dx = e.goal.x - x, dy = e.goal.y - y, d = Math.max(80, Math.hypot(dx, dy));
      let a = Math.atan2(dy, dx) + FRISBEE_CURVE * e.curve, px = x, py = y;
      const len = (FRISBEE_CURVE * d) / Math.sin(FRISBEE_CURVE) * 1.3, step = len / 24, da = (-2 * FRISBEE_CURVE * 1.3 * e.curve) / 24;
      ctx.save();
      ctx.strokeStyle = hexToRgba(e.def.color, 0.7);
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.lineDashOffset = -t * 90;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let i = 0; i < 24; i++) {
        a += da / 2;
        ctx.lineTo((px += Math.cos(a) * step), (py += Math.sin(a) * step));
        a += da / 2;
      }
      ctx.stroke();
      ctx.restore();
    },
  },

  mushroom: {
    name: 'Mushroom', hp: 6, r: 14, score: 250, maxSpeed: 110, accel: 260, fire: [2.8, 4.2], drop: 0.05,
    update(e, dt, g) {
      if (flung(e, dt)) return;
      wander(e, dt, g);
      e.spin += angleDiff(e.spin, clamp(e.vx * 0.004, -0.4, 0.4)) * Math.min(1, dt * 5);
      if (e.fireCd <= 0) {
        e.fireCd = reload(e);
        const off = rand(TAU);
        for (let i = 0; i < 8; i++) {
          const b = g.fireEnemy('orb', e.x, e.y, off + (i / 8) * TAU, 95 * g.difficulty.speed, '#ffd9b0');
          if (b) b.life = 4;
        }
        g.particles.smoke(e.x, e.y, 0, -10, 12, 0.7, '#8a7460');
        g.sfx.play('splat');
      }
    },
    draw: spun('mushroom'),
  },

  olive: {
    name: 'Olive', hp: 3, r: 11, score: 200, maxSpeed: 300, accel: 600, fire: [9, 9], drop: 0.04,
    update(e, dt, g) {
      if (flung(e, dt)) return;
      e.vy += OLIVE_GRAVITY * dt;
      if (Math.abs(e.vx) < 120) e.vx += (e.vx < 0 ? -1 : 1) * 200 * dt;
      e.spin += (e.vx / e.r) * dt;
      const gy = g.bg.groundY(e.x, g.scroll);
      if (e.y + e.r > gy && e.vy > 0) {
        // Rubbery: every bounce goes nearly to the top of the screen.
        e.y = gy - e.r;
        e.vy = -Math.sqrt(2 * OLIVE_GRAVITY * rand(230, 380));
        g.sfx.play('bounce');
      }
      if (e.x < 30) e.vx = Math.abs(e.vx);
      if (e.x > g.W - 30) e.vx = -Math.abs(e.vx);
    },
    draw: spun('olive'),
  },

  pepper: {
    name: 'Pepper', hp: 5, r: 14, score: 300, maxSpeed: 200, accel: 600, fire: [2.4, 3.8], drop: 0.05,
    update(e, dt, g) {
      if (flung(e, dt)) return;
      wander(e, dt, g);
      const p = g.player, a = Math.atan2(p.y - e.y, p.x - e.x);
      // The open side of the crescent faces you; it glows before each burst.
      e.spin += angleDiff(e.spin, a + Math.PI / 2) * Math.min(1, dt * 7);
      if (e.fireCd <= 0) {
        e.fireCd = reload(e);
        e.burst = 3;
        e.burstCd = 0;
        e.aim = a;
      }
      if (e.burst > 0 && (e.burstCd -= dt) <= 0) {
        e.burst--;
        e.burstCd = 0.1;
        g.fireEnemy('needle', e.x, e.y, e.aim, 330 * g.difficulty.speed, '#3dff8a');
        g.sfx.play('toppingGun', 'pepper');
      }
    },
    draw: spun('pepper'),
  },

  anchovy: {
    name: 'Anchovy', hp: 4, r: 11, score: 300, maxSpeed: 210, accel: 900, fire: [9, 9], drop: 0.05,
    update(e, dt, g) {
      if (flung(e, dt)) {
        e.swim = e.spin = Math.atan2(e.vy, e.vx);
        return;
      }
      const p = g.player, v = 190 * g.difficulty.speed;
      const want = p.alive ? Math.atan2(p.y - e.y, p.x - e.x) : Math.PI;
      e.swim += clamp(angleDiff(e.swim, want), -1.3 * dt, 1.3 * dt);
      const a = e.swim + Math.sin(g.time * 7 + e.seed) * 0.55; // wriggle
      e.vx += (Math.cos(a) * v - e.vx) * Math.min(1, dt * 8);
      e.vy += (Math.sin(a) * v - e.vy) * Math.min(1, dt * 8);
      if (e.y < 20) e.vy = Math.abs(e.vy);
      if (e.y > g.H - 60) e.vy = -Math.abs(e.vy);
      e.spin = Math.atan2(e.vy, e.vx);
    },
    draw: spun('anchovy'),
  },
};
for (const [kind, def] of Object.entries(PIE_TOPPINGS)) ENEMY_TYPES[kind] = { ...def, color: TOPPING_ART[kind].color };

// ---------------------------------------------------------------- attack ships
//
// The slice's toppings fold out fins, guns and an engine, and fly like fighters: always
// moving forward, with a limited turn rate. They run in on you, fire once their nose is
// on you, break off before they get too close, loop round and come again.

/** Fire from `side` units off the centre line, `spread` radians off the nose. */
function shoot(e, g, kind, side, spread, speed) {
  const c = Math.cos(e.heading), s = Math.sin(e.heading);
  g.fireEnemy(kind, e.x + c * e.r - s * side, e.y + s * e.r + c * side, e.heading + spread, speed * g.difficulty.speed, e.def.color);
}

const SHIPS = {
  // The standard fighter: twin guns that converge on you.
  pepperoni: {
    name: 'Pepperoni Fighter', hp: 4, r: 13, score: 250, drop: 0.05, fire: [1.2, 2.2], speed: 230, turn: 2.6, near: 190,
    gun: (e, g, d) => [-1, 1].forEach((s) => shoot(e, g, 'orb', s * 15, Math.atan2(-s * 15, d), 210)),
  },
  // Small and quick: single fast shots, and it comes in closer.
  olive: {
    name: 'Olive Interceptor', hp: 3, r: 11, score: 250, drop: 0.05, fire: [1.1, 1.9], speed: 285, turn: 3.2, near: 160,
    gun: (e, g) => shoot(e, g, 'needle', 0, 0, 320),
  },
  // A slow, tough bomber with heavy three-way shots.
  mushroom: {
    name: 'Mushroom Bomber', hp: 9, r: 15, score: 350, drop: 0.07, fire: [1.8, 2.8], speed: 160, turn: 1.9, near: 240,
    gun: (e, g) => [-0.24, 0, 0.24].forEach((a) => shoot(e, g, 'big', 0, a, 150)),
  },
  // A flying wing with a burst gun (from Mk 2).
  pepper: {
    name: 'Pepper Gunship', hp: 6, r: 14, score: 350, drop: 0.06, fire: [1.6, 2.6], speed: 240, turn: 2.4, near: 200,
    gun: (e) => {
      e.burst = 3;
      e.burstCd = 0;
    },
  },
};

/** Loop back out, over or under you, to line up well to your right for the next run. */
function regroup(e, g) {
  const p = g.player, low = g.H - GROUND_H - 60;
  const over = p.y > low - 90 || (p.y > 130 && e.y <= p.y);
  e.mode = 'regroup';
  e.goal = { x: Math.min(g.W - 40, Math.max(p.x + 300, g.W * rand(0.5, 0.78))), y: over ? rand(50, 150) : rand(low - 110, low) };
  e.timer = 3;
}

/** Signed turn toward `want`. U-turns loop through whichever half of the sky has more room, and stay committed. */
function turnTo(e, g, want) {
  const top = 30, bottom = g.H - GROUND_H - 30, left = Math.cos(e.heading) < 0, turn = angleDiff(e.heading, want);
  if (Math.abs(turn) < 1.5) e.loop = 0;
  else if (!e.loop && Math.abs(turn) > 2) e.loop = e.y < (top + bottom) / 2 === left ? -1 : 1;
  if (e.loop) return e.loop * Math.PI;
  // Climbing or diving off the screen: level out first, the way it's already leaning.
  const ahead = e.y + e.vy * 0.45;
  if (ahead < top) return angleDiff(e.heading, left ? Math.PI - 0.5 : 0.5);
  if (ahead > bottom) return angleDiff(e.heading, left ? 0.5 - Math.PI : -0.5);
  return turn;
}

/** Called as a topping leaves the slice: pointed away from it, engine lit, fins still folded. */
export function takeFlight(e, g, heading, goal) {
  Object.assign(e, { mode: 'regroup', heading, goal, speed: 120, deploy: 0, timer: 1.6 });
  e.vx = Math.cos(heading) * e.speed;
  e.vy = Math.sin(heading) * e.speed;
}

function flyShip(e, dt, g) {
  const p = g.player, s = e.def, k = g.difficulty.speed;
  const d = Math.hypot(p.x - e.x, p.y - e.y), bearing = Math.atan2(p.y - e.y, p.x - e.x);
  e.deploy = Math.min(1, e.deploy + dt * 2.5);
  e.timer -= dt;
  if (e.mode === 'attack') {
    if (!p.alive || d < s.near || e.x < p.x + 70 || e.timer <= 0) regroup(e, g);
  } else if (e.timer <= 0 || Math.hypot(e.goal.x - e.x, e.goal.y - e.y) < 60) {
    if (p.alive) {
      e.mode = 'attack';
      e.timer = 5;
    } else regroup(e, g);
  }

  let want = e.mode === 'attack' ? bearing : Math.atan2(e.goal.y - e.y, e.goal.x - e.x);
  // Veer off rather than ram you, unless you fly into it.
  const off = angleDiff(bearing, e.heading);
  if (p.alive && d < 130 && Math.abs(off) < 1) want = bearing + (off < 0 ? -1.5 : 1.5);
  e.heading += clamp(turnTo(e, g, want), -s.turn * k * dt, s.turn * k * dt);
  e.speed += (s.speed * k - e.speed) * Math.min(1, dt * 2.5);
  e.vx = Math.cos(e.heading) * e.speed;
  e.vy = Math.sin(e.heading) * e.speed;
  if (Math.random() < 0.35) g.particles.trail(e.x - Math.cos(e.heading) * e.r * 1.4, e.y - Math.sin(e.heading) * e.r * 1.4, '#ff8a3c');

  if (e.mode === 'attack' && e.fireCd <= 0 && e.visibleTime > 0.6 && d > 140 && e.x > p.x + 90 && Math.abs(angleDiff(e.heading, bearing)) < 0.2) {
    e.fireCd = rand(s.fire[0], s.fire[1]);
    s.gun(e, g, d);
    g.sfx.play('toppingGun', e.type.replace('Ship', ''));
  }
  if (e.burst > 0 && (e.burstCd -= dt) <= 0) {
    e.burst--;
    e.burstCd = 0.1;
    shoot(e, g, 'needle', 0, 0, 330);
  }
}

/** Nose along +x: swept metal fins with guns, an engine block, the neon topping, and a red sensor. */
function paintShip(ctx, kind, r, out, hot) {
  const metal = hot ? '#ffffff' : '#3d4170';
  for (const s of [-1, 1]) {
    const y = (v) => s * r * (0.5 + (v - 0.5) * out); // fins slide out as it deploys
    trace(ctx, [[r * 0.35, y(0.6)], [-r * 0.35, y(1.75)], [-r * 1.3, y(1.95)], [-r * 0.95, y(0.55)]]);
    ctx.fillStyle = metal;
    ctx.fill();
    ctx.strokeStyle = '#a9b0ff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Gun along the fin.
    trace(ctx, [[-r * 0.75, y(1.35)], [r * 0.7, y(1.35)]], false);
    ctx.strokeStyle = '#23264a';
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.strokeStyle = '#c9d0ff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  trace(ctx, [[-r * 0.7, -r * 0.5], [-r * 1.45, -r * 0.36], [-r * 1.45, r * 0.36], [-r * 0.7, r * 0.5]]);
  ctx.fillStyle = hot ? '#ffffff' : '#23264a';
  ctx.fill();
  ctx.strokeStyle = '#a9b0ff';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.save();
  // Mushrooms fly cap first, peppers like a flying wing.
  ctx.rotate(kind === 'mushroom' ? Math.PI / 2 : kind === 'pepper' ? -Math.PI / 2 : 0);
  paintTopping(ctx, kind, r, hot, 1);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(r * 0.55, 0, r * 0.2, 0, TAU);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  neon(ctx, '#ff3b5c', 1.6, 1);
}

function drawShip(ctx, e, t) {
  const r = e.r, kind = e.def.topping, hot = e.flash > 0;
  ctx.rotate(e.heading);
  const len = r * (0.9 + Math.sin(t * 60 + e.seed) * 0.2) * (0.5 + e.speed / 200);
  for (const [w, l, c] of [[0.32, 1, 'rgba(255,120,50,0.85)'], [0.17, 0.6, 'rgba(255,240,190,0.95)']]) {
    trace(ctx, [[-r * 1.4, -r * w], [-r * 1.4 - len * l, 0], [-r * 1.4, r * w]]);
    ctx.fillStyle = c;
    ctx.fill();
  }
  if (e.deploy < 1) paintShip(ctx, kind, r, e.deploy, hot);
  else cached(ctx, `ship|${kind}|${r}|${hot}`, square(r * 2.5 + 5), (k) => paintShip(k, kind, r, 1, hot));
}

for (const [kind, def] of Object.entries(SHIPS)) {
  ENEMY_TYPES[`${kind}Ship`] = { ...def, topping: kind, color: TOPPING_ART[kind].color, update: flyShip, draw: drawShip };
}
