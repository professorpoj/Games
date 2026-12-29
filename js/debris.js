// Broken-off pieces: rigid bodies under gravity that bounce on the real terrain,
// tip flat, settle, and ride away on the scrolling ground. Heavy ones wreck the ground
// vehicles they meet on the way.
// Each is { shape: 'rod' (len, thick) or 'ball' (r), x, y, vx, vy, a, av, t: 0, rest: false },
// plus `mass` if it's heavy, `stone` if it isn't metal, and `life` (7 seconds unless it says otherwise).
import { SCROLL_SPEED, DEBRIS } from './config.js';
import { rand, clamp, TAU } from './utils.js';

const GRAVITY = 900;

/** How far below its centre a piece reaches. */
function reach(d) {
  if (d.shape === 'ball') return d.r;
  return (Math.abs(Math.sin(d.a)) * d.len) / 2 + (Math.abs(Math.cos(d.a)) * d.thick) / 2;
}

/** Move every piece in the list, and return the ones still around. */
export function updateDebris(g, list, dt) {
  for (const d of list) {
    d.t += dt;
    d.fly?.(g, d, dt); // still under power (see platoon.js)
    if (d.rest) {
      d.x -= SCROLL_SPEED * dt; // lying still on the ground as it scrolls past
      d.y = g.bg.groundY(d.x, g.scroll) - reach(d);
      continue;
    }
    d.vy += GRAVITY * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.a += d.av * dt;
    const gy = g.bg.groundY(d.x, g.scroll), h = reach(d);
    if (d.y + h < gy) continue;
    d.y = gy - h;
    let rel = d.vx + SCROLL_SPEED; // speed over the ground, which slides left at the scroll speed
    const metal = !d.stone && d.look !== 'rock';
    if (d.vy > 60) {
      const hard = clamp((d.vy / 480) * Math.sqrt((d.len * d.thick || d.r * d.r * 4) / 700), 0.2, 1.4);
      // Impact: bounce with some energy lost, scrub speed against the ground.
      d.vy = -d.vy * (d.shape === 'ball' ? 0.45 : 0.3);
      rel *= d.shape === 'ball' ? 0.85 : 0.5;
      if (d.shape === 'rod') d.av = d.av * 0.45 + (Math.round(d.a / Math.PI) * Math.PI - d.a) * 6;
      if (d.vy < -40) {
        g.particles.add('spark', d.x, gy, rand(-80, 80), rand(-120, -40), 0.25, 1.5, '#ffd27a');
        g.sfx.play(metal ? 'debris' : 'rubble', hard);
      }
    } else {
      // Resting contact: balls roll, rods slide and tip down flat.
      d.vy = 0;
      rel *= Math.exp(-(d.shape === 'ball' ? 1.2 : 6) * dt);
      if (d.shape === 'rod') {
        if (!d.slid && metal && Math.abs(rel) > 50) g.sfx.play('slide', Math.min(1, Math.abs(rel) / 380));
        d.slid = true;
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
  return list.filter((d) => !d.dead && d.t < (d.life || 7) && d.x > -120 && d.x < g.W + 400 && d.y < g.H + 100);
}

/**
 * Throw `n` heavy chunks out of a big explosion. `size` is a chunk's half-length and `from`
 * the vehicle they came off, which they never hit. `look` 'rock' makes boulders of them.
 */
export function throwChunks(g, x, y, n, { color, size = 14, vx = 0, vy = 0, from = null, look = 'hull' }) {
  for (let i = 0; i < n; i++) {
    const s = size * rand(0.75, 1.2), corners = 6 + (i % 2), squash = look === 'rock' ? 0.85 : rand(0.5, 0.7);
    const pts = Array.from({ length: corners }, (_, k) => {
      const a = ((k + rand(-0.25, 0.25)) / corners) * TAU, q = s * rand(0.8, 1.1);
      return [Math.cos(a) * q, Math.sin(a) * q * squash];
    });
    const a = -Math.PI / 2 + ((i + 0.5) / n - 0.5) * 2.4 + rand(-0.25, 0.25), v = rand(200, 420);
    addWreckage(g, {
      shape: 'rod', len: s * 1.9, thick: s * 1.7 * squash, pts, color, look, from, mass: (s * s) / 196, life: 9,
      x: x + rand(-8, 8), y: y + rand(-8, 4), vx: vx + Math.cos(a) * v, vy: vy + Math.sin(a) * v,
      a: rand(TAU), av: rand(-9, 9), t: 0, rest: false,
    });
  }
}

export function addWreckage(g, d) {
  if (g.wreckage.length >= DEBRIS.max) g.wreckage.shift();
  g.wreckage.push(d);
}

/** Heavy pieces against ground vehicles. `owner` is the vehicle this list belongs to, if any. */
export function crashDebris(g, list, owner = null) {
  for (const d of list) {
    if (!d.mass || d.dead) continue;
    for (const v of g.vehicles) {
      if (v === owner || v === d.from || v.dead || v.dying || (d.last === v && d.t < d.again)) continue;
      const part = v.hitTest(d.x, d.y, reach(d) * 0.8);
      if (!part) continue;
      const m = d.mass, M = DEBRIS.vehicleMass[v.kind];
      const rvx = (d.rest ? -SCROLL_SPEED : d.vx) - (v.u - SCROLL_SPEED), rvy = d.rest ? 0 : d.vy;
      const speed = Math.hypot(rvx, rvy);
      if (speed < DEBRIS.minSpeed) continue;
      // Equal and opposite impulse along the road, the suspension takes the rest.
      const j = (1 + DEBRIS.bounce) * rvx * ((m * M) / (m + M)), hard = (m * speed) / 100, k = Math.min(1.6, hard / 3);
      d.vx = (d.rest ? -SCROLL_SPEED : d.vx) - j / m;
      d.vy = -rand(0.25, 0.5) * speed - 60;
      d.av = rand(-12, 12);
      d.rest = false;
      d.last = v;
      d.again = d.t + 0.5;
      v.u = Math.max(0, v.u + j / M);
      part.ch.vy -= 150 * k;
      part.ch.pv += clamp((d.x - part.ch.x) / 40, -1, 1) * 1.8 * k;
      v.damage(part, DEBRIS.damage * hard, d.x, d.y);
      for (let i = 0; i < 10; i++) g.particles.add('spark', d.x, d.y, rand(-260, 260), rand(-300, 20), rand(0.2, 0.45), 2, i % 2 ? '#ffd27a' : '#ffffff');
      if (hard > 1) g.particles.text(d.x, d.y - 30, 'CRASH!', '#ffb347', 13);
      g.sfx.play('crash');
      g.shake = Math.max(g.shake, 3 * k + 1);
      if (hard > DEBRIS.breakAt) shatter(g, d);
      break;
    }
  }
}

/** A hard hit breaks a chunk into two light pieces and splinters. */
function shatter(g, d) {
  d.dead = true;
  for (let i = 0; i < 6; i++) g.particles.add('debris', d.x, d.y, d.vx * 0.5 + rand(-160, 160), rand(-260, -40), rand(0.5, 1), rand(3, 6), d.look === 'rock' ? '#7a6470' : '#4a5164');
  g.particles.smoke(d.x, d.y, rand(-40, 20), -30, 7, 0.7, '#4a3d4f');
  if (!d.pts) return;
  for (const s of [-1, 1]) {
    addWreckage(g, {
      ...d, dead: false, mass: 0, len: d.len * 0.5, thick: d.thick * 0.5, pts: d.pts.map(([x, y]) => [x * 0.5, y * 0.5]),
      vx: d.vx * 0.6 + s * rand(60, 140), vy: d.vy - rand(20, 120), av: rand(-14, 14), life: d.t + 3,
    });
  }
}
