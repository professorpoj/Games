// The Almighty Lobster's shell drones: things that live on its armour and lift off to attack.
//   barnacle  a jet-propelled gun: blows itself backwards with every shot
//   krill     a small crustacean that swims in kicks of its tail and rams
//   sponge    drifts, swells as it draws in the void, then squeezes out a ring of spores
import { GROUND_H } from './config.js';
import { ENEMY_TYPES, Enemy } from './enemies.js';
import { cached, square, trace, armour, neon } from './neon.js';
import { TAU, rand, clamp, damp, angleDiff, hexToRgba } from './utils.js';

export const SHELL_DRONES = ['voidBarnacle', 'voidKrill', 'voidSponge'];

/** Lift one off the shell at (x, y), thrown clear at (vx, vy). */
export function hatch(g, type, x, y, vx, vy) {
  // Its own one-ship swarm: nothing steers it but itself.
  const e = new Enemy(type, x, y, { total: 1, remove: (m) => { m.dead = true; return false; } }, g.difficulty);
  Object.assign(e, { vx, vy, heading: Math.atan2(vy, vx), clock: rand(0.3, 0.9), breath: 0, kick: 0 });
  e.post = { x: g.W * rand(0.36, 0.53), y: rand(70, g.H - GROUND_H - 70) };
  g.enemies.push(e);
  return e;
}

/** Keep off the ground and the top edge. */
function hem(e, dt, g) {
  const top = 26, low = g.bg.groundY(e.x, g.scroll) - 26;
  if (e.y < top) e.vy += (top - e.y) * 30 * dt;
  if (e.y > low) e.vy += (low - e.y) * 30 * dt;
}

function flyBarnacle(e, dt, g) {
  const p = g.player;
  // A soft spring to its post, and a jet that always has some thrust left over: it wallows.
  e.vx += ((e.post.x - e.x) * 1.6 - e.vx * 1.9) * dt;
  e.vy += ((e.post.y + Math.sin(g.time * 1.1 + e.seed) * 34 - e.y) * 1.6 - e.vy * 1.9) * dt;
  hem(e, dt, g);
  const want = Math.atan2(p.y - e.y, p.x - e.x);
  if (p.alive) e.heading += clamp(angleDiff(e.heading, want), -2.2 * dt, 2.2 * dt);
  e.kick = Math.max(0, e.kick - dt * 4);
  if (e.fireCd > 0 || e.visibleTime < 0.8 || !p.alive || Math.abs(angleDiff(e.heading, want)) > 0.25) return;
  e.fireCd = rand(...e.def.fire);
  const c = Math.cos(e.heading), s = Math.sin(e.heading);
  g.fireEnemy('big', e.x + c * 16, e.y + s * 16, e.heading, 180 * g.difficulty.speed, '#ffb27a');
  e.vx -= c * 130; // recoil
  e.vy -= s * 130;
  e.kick = 1;
  g.sfx.play('enemyShot');
}

function flyKrill(e, dt, g) {
  const p = g.player, sp = damp(1.9, dt);
  e.vx -= e.vx * sp;
  e.vy -= e.vy * sp;
  hem(e, dt, g);
  // It only steers between kicks, and never comes round again once it's past you.
  if (p.alive && e.x > p.x + 60) e.heading += clamp(angleDiff(e.heading, Math.atan2(p.y - e.y, p.x - e.x)), -1.7 * dt, 1.7 * dt);
  e.kick = Math.max(0, e.kick - dt * 3.2);
  if ((e.clock -= dt) <= 0) {
    e.clock = 0.62;
    e.kick = 1;
    const v = 330 * g.difficulty.speed;
    e.vx += Math.cos(e.heading) * v;
    e.vy += Math.sin(e.heading) * v;
    for (let i = 0; i < 4; i++) g.particles.add('glow', e.x + 8, e.y, -e.vx * 0.3 + rand(-30, 30), -e.vy * 0.3 + rand(-30, 30), 0.35, rand(2, 5), '#ff8ab0');
  }
  if (e.x < -40) e.dead = true;
}

const SPONGE = { breathe: 2.7, spores: 7 };
function flySponge(e, dt, g) {
  const p = g.player;
  e.vx += (-26 - e.vx) * damp(0.9, dt);
  e.vy += (Math.sin(g.time * 0.8 + e.seed) * 22 - e.vy) * damp(0.9, dt);
  hem(e, dt, g);
  e.heading += dt * 0.35;
  if (e.visibleTime > 0.5 && p.alive) e.breath += (dt / SPONGE.breathe) * (0.5 + 0.5 * g.fireMul);
  e.kick = Math.max(0, e.kick - dt * 3);
  e.r = e.def.r * (1 + 0.42 * e.breath - 0.2 * e.kick);
  if (e.breath >= 1) {
    e.breath = 0;
    e.kick = 1;
    for (let i = 0; i < SPONGE.spores; i++) g.fireEnemy('orb', e.x, e.y, e.heading + (i / SPONGE.spores) * TAU, 112 * g.difficulty.speed, '#9dff8a');
    // Squeezing them out jets it the other way.
    e.vx += 90;
    e.vy += rand(-60, 60);
    g.particles.ring(e.x, e.y, '#9dff8a', 8, 40, 0.3, 3);
    g.sfx.play('splat');
  }
  if (e.x < -60) e.dead = true;
}

// ------------------------------------------------------------- drawing: nose along +x

function drawBarnacle(ctx, e, t) {
  const hot = e.flash > 0;
  ctx.rotate(e.heading);
  ctx.translate(-e.kick * 5, 0);
  const len = 12 + Math.sin(t * 50 + e.seed) * 3;
  ctx.fillStyle = 'rgba(110,190,255,0.75)';
  trace(ctx, [[-11, -4], [-11 - len, 0], [-11, 4]]);
  ctx.fill();
  cached(ctx, `vbarn|${hot}`, square(26), (c) => {
    armour(c, [[-12, -15], [-5, -13], [13, -7], [15, 0], [13, 7], [-5, 13], [-12, 15], [-15, 0]], hot ? '#ffffff' : '#6c5f7c', '#d9cbe6', '#1b1428');
    c.fillStyle = hot ? '#ffffff' : '#8f80a2';
    trace(c, [[-12, -14], [-5, -12.4], [13, -6.6], [14, -1], [-14, -3]]);
    c.fill();
    c.strokeStyle = '#2c2240';
    c.lineWidth = 1.3;
    c.beginPath();
    for (const y of [-9, -3.4, 3.4, 9]) {
      c.moveTo(-12.5, y * 1.3);
      c.lineTo(12.5, y * 0.62);
    }
    c.stroke();
    // Beak plates round the muzzle.
    armour(c, [[9, -7], [21, -2.4], [11, -0.8]], hot ? '#ffffff' : '#c9bcd6', '#ffffff', '#1b1428');
    armour(c, [[9, 7], [21, 2.4], [11, 0.8]], hot ? '#ffffff' : '#a596b8', '#ffffff', '#1b1428');
    c.beginPath();
    c.arc(-1, 0, 4, 0, TAU);
    c.fillStyle = '#ff7a3c';
    c.fill();
    neon(c, '#ffb27a', 1.2, 0.9);
  });
  const near = e.fireCd < 0.5;
  if (near) {
    const r = 9 * (1 - e.fireCd / 0.5) + 2;
    ctx.fillStyle = hexToRgba('#ffb27a', 0.5);
    ctx.beginPath();
    ctx.arc(18, 0, r, 0, TAU);
    ctx.fill();
  }
}

function drawKrill(ctx, e, t) {
  const hot = e.flash > 0, shell = hot ? '#ffffff' : '#c2325a', dark = '#2c0718', edge = '#ffb0c4';
  ctx.rotate(e.heading);
  if (Math.cos(e.heading) < 0) ctx.scale(1, -1); // legs always underneath
  // The tail curls under on a kick and trails out straight between them.
  let x = -5, y = 0, a = Math.PI;
  const bend = -(0.1 + 0.85 * e.kick), segs = [];
  for (let i = 0; i < 4; i++) {
    a += bend * 0.62;
    x += Math.cos(a) * 5.6;
    y += Math.sin(a) * 5.6;
    segs.push([x, y, 5.6 - i * 0.9]);
  }
  ctx.strokeStyle = hot ? '#ffffff' : '#ff8ab0';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const s = Math.sin(t * 22 + i * 1.3) * 3;
    ctx.moveTo(-4 + i * 3.2, 3);
    ctx.lineTo(-5 + i * 3.2 + s, 10);
  }
  ctx.moveTo(11, -2);
  ctx.quadraticCurveTo(20, -9, 9 - e.kick * 6, -15);
  ctx.moveTo(11, 0);
  ctx.quadraticCurveTo(22, 0, 20 - e.kick * 8, 9);
  ctx.stroke();
  // Tail fan, then the rings, then the head shield over them.
  armour(ctx, [[x, y], [x + Math.cos(a - 0.6) * 11, y + Math.sin(a - 0.6) * 11], [x + Math.cos(a) * 9, y + Math.sin(a) * 9], [x + Math.cos(a + 0.6) * 11, y + Math.sin(a + 0.6) * 11]], shell, edge, dark);
  for (const [sx, sy, r] of segs.reverse()) {
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.fillStyle = shell;
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  armour(ctx, [[-8, -5], [2, -8], [10, -5], [19, -3], [11, 2], [4, 6], [-7, 5]], shell, edge, dark);
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(8, -3, 2.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1c0f08';
  ctx.beginPath();
  ctx.arc(8.6, -3, 1.1, 0, TAU);
  ctx.fill();
}

function drawSponge(ctx, e, t) {
  const hot = e.flash > 0, k = e.r / e.def.r;
  ctx.rotate(e.heading);
  ctx.scale(k * (1 + 0.03 * Math.sin(t * 5 + e.seed)), k * (1 - 0.03 * Math.sin(t * 5 + e.seed)));
  cached(ctx, `vsponge|${hot}`, square(28), (c) => {
    // A lumpy ball: warts round the rim, pores all over, a few with something glowing inside.
    const rim = Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * TAU, r = 17 + (i % 2 ? 2.2 : -1) + Math.sin(i * 2.4) * 1.3;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    armour(c, rim, hot ? '#ffffff' : '#a8871f', '#ffe98a', '#2a1c06');
    c.fillStyle = hot ? '#ffffff' : 'rgba(255,222,110,0.55)';
    c.beginPath();
    c.arc(-4, -5, 10, 0, TAU);
    c.fill();
    [[0, 0, 4], [-8, 4, 2.8], [7, -7, 3], [9, 5, 2.6], [-3, -10, 2.6], [1, 10, 2.8], [-11, -5, 2], [5, 1.5, 1.6], [-5, 11, 1.7], [12, -1, 1.6], [-6, -2, 1.5]].forEach(([x, y, r], i) => {
      c.beginPath();
      c.ellipse(x, y, r, r * 0.82, i, 0, TAU);
      c.fillStyle = i % 3 ? '#4a3208' : '#1f3d12';
      c.fill();
      c.strokeStyle = 'rgba(255,236,160,0.65)';
      c.lineWidth = 0.7;
      c.stroke();
      if (i % 3) return;
      c.fillStyle = '#9dff8a';
      c.beginPath();
      c.arc(x, y, r * 0.5, 0, TAU);
      c.fill();
    });
  });
  if (e.breath > 0.6) {
    ctx.fillStyle = hexToRgba('#9dff8a', (e.breath - 0.6) * (0.9 + 0.3 * Math.sin(t * 30)));
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, TAU);
    ctx.fill();
  }
}

Object.assign(ENEMY_TYPES, {
  voidBarnacle: { name: 'Void Barnacle', color: '#ffb27a', r: 14, hp: 5, score: 400, fire: [2, 3], drop: 0.06, update: flyBarnacle, draw: drawBarnacle },
  voidKrill: { name: 'Void Krill', color: '#ff8ab0', r: 10, hp: 2.5, score: 300, fire: [9, 9], drop: 0.04, update: flyKrill, draw: drawKrill },
  voidSponge: { name: 'Void Sponge', color: '#ffe98a', r: 17, hp: 8, score: 500, fire: [9, 9], drop: 0.08, update: flySponge, draw: drawSponge },
});
