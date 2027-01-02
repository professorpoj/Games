// Pizzaborg's toppings once they've left it: ordinary enemies.
import { GROUND_H } from './config.js';
import { ENEMY_TYPES } from './enemies.js';
import { TOPPING_ART, cached, neon, paintTopping, square, trace } from './neon.js';
import { TAU, rand, clamp, angleDiff } from './utils.js';

// They fold out fins, guns and an engine, and fly like fighters: always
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
