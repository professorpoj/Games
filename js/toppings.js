// Pizzaborg's toppings. On the pie they're neon decorations (and armour); once they
// fly off, each one is an ordinary enemy with its own way of attacking:
//   pepperoni  spins up and throws itself on a curving frisbee path
//   mushroom   floats like a parachute and puffs rings of slow spores
//   olive      bounces around the screen under gravity
//   pepper     hovers and fires quick aimed bursts        (from Mk 2)
//   anchovy    swims at you with a wriggle, turning slowly (from Mk 3)
import { ENEMY_TYPES } from './enemies.js';
import { TAU, rand, clamp, angleDiff, hexToRgba } from './utils.js';

const OLIVE_GRAVITY = 380;
const FRISBEE_CURVE = 0.6;  // rad off target it's thrown; it curves back onto you
const FRISBEE_SPEED = 400;

/** Neon tube: a wide soft glow, the coloured tube, then a hot white core. Strokes the current path. */
export function neon(ctx, color, width, power = 1) {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [w, c] of [[width * 4, hexToRgba(color, 0.16 * power)], [width * 2, hexToRgba(color, 0.35 * power)], [width, hexToRgba(color, 0.35 + 0.65 * power)], [width * 0.35, `rgba(255,255,255,${0.85 * power})`]]) {
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    ctx.stroke();
  }
}

function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

function ngon(ctx, n, r, rot = 0) {
  poly(ctx, Array.from({ length: n }, (_, i) => [Math.cos(rot + (i / n) * TAU) * r, Math.sin(rot + (i / n) * TAU) * r]));
}

/** Toppings are drawn once per look and reused: layered neon is too slow to redraw 20 times a frame. */
const cache = new Map();
const RES = 3;
export function drawTopping(ctx, kind, r, flash = 0, power = 1) {
  const hot = flash > 0, lit = hot || power > 0.6, key = `${kind}|${r}|${hot}|${lit}`, size = r * 2 + 28;
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = Math.ceil(size * RES);
    const k = c.getContext('2d');
    k.scale(RES, RES);
    k.translate(size / 2, size / 2);
    paintTopping(k, kind, r, hot ? 1 : 0, lit ? 1 : 0.35);
    cache.set(key, c);
  }
  ctx.drawImage(c, -size / 2, -size / 2, size, size);
}

/** One topping at the origin: a dark tinted panel with neon tubing, like the rest of the sign. */
function paintTopping(ctx, kind, r, flash, power) {
  const { color, panel } = ENEMY_TYPES[kind], hot = flash > 0;
  const panelled = () => {
    ctx.fillStyle = hot ? '#ffffff' : panel;
    ctx.fill();
    neon(ctx, color, 1.8, power);
  };
  switch (kind) {
    case 'pepperoni':
      ngon(ctx, 8, r);
      panelled();
      ctx.fillStyle = hexToRgba('#ffb0a0', 0.8 * power);
      for (const [x, y] of [[-0.35, -0.3], [0.4, -0.1], [-0.05, 0.42]]) {
        ctx.beginPath();
        ctx.arc(x * r, y * r, r * 0.13, 0, TAU);
        ctx.fill();
      }
      break;
    case 'mushroom':
      poly(ctx, [[-r, r * 0.1], [-r * 0.75, -r * 0.6], [0, -r], [r * 0.75, -r * 0.6], [r, r * 0.1], [r * 0.3, r * 0.15], [r * 0.38, r], [-r * 0.38, r], [-r * 0.3, r * 0.15]]);
      panelled();
      break;
    case 'olive':
      ngon(ctx, 8, r, 0.4);
      panelled();
      ngon(ctx, 6, r * 0.42);
      ctx.fillStyle = '#7a1626';
      ctx.fill();
      neon(ctx, '#ff4d6d', 1.2, power);
      break;
    case 'pepper':
      // A crescent of green pepper.
      poly(ctx, [[-r, -r * 0.5], [-r * 0.35, r * 0.55], [r * 0.45, r * 0.55], [r, -r * 0.5], [r * 0.62, -r * 0.55], [r * 0.22, r * 0.05], [-r * 0.2, r * 0.05], [-r * 0.62, -r * 0.55]]);
      panelled();
      break;
    case 'anchovy':
      poly(ctx, [[r * 1.3, 0], [r * 0.4, -r * 0.5], [-r * 0.7, -r * 0.15], [-r * 1.3, -r * 0.6], [-r * 1.05, 0], [-r * 1.3, r * 0.6], [-r * 0.7, r * 0.15], [r * 0.4, r * 0.5]]);
      panelled();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(r * 0.65, -r * 0.08, r * 0.14, 0, TAU);
      ctx.fill();
      break;
  }
}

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

Object.assign(ENEMY_TYPES, {
  pepperoni: {
    name: 'Pepperoni', hp: 4, r: 13, color: '#ff4b3e', panel: '#4a1016', score: 200, maxSpeed: 230, accel: 700, fire: [2.2, 3.8], drop: 0.04,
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
          g.sfx.play('charge');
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
    name: 'Mushroom', hp: 6, r: 14, color: '#ffd9b0', panel: '#4a3528', score: 250, maxSpeed: 110, accel: 260, fire: [2.8, 4.2], drop: 0.05,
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
    name: 'Olive', hp: 3, r: 11, color: '#a8d94a', panel: '#2c3a14', score: 200, maxSpeed: 300, accel: 600, fire: [9, 9], drop: 0.04,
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
    name: 'Pepper', hp: 5, r: 14, color: '#3dff8a', panel: '#0f3d22', score: 300, maxSpeed: 200, accel: 600, fire: [2.4, 3.8], drop: 0.05,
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
        g.sfx.play('enemyShot');
      }
    },
    draw: spun('pepper'),
  },

  anchovy: {
    name: 'Anchovy', hp: 4, r: 11, color: '#7fd4ff', panel: '#173247', score: 300, maxSpeed: 210, accel: 900, fire: [9, 9], drop: 0.05,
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
});
