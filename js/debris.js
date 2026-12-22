// Broken-off pieces: rigid bodies under gravity that bounce on the real terrain,
// tip flat, settle, and ride away on the scrolling ground.
// Each is { shape: 'rod' (len, thick) or 'ball' (r), x, y, vx, vy, a, av, t: 0, rest: false }.
import { SCROLL_SPEED } from './config.js';
import { rand } from './utils.js';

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
  return list.filter((d) => d.t < 7 && d.x > -120 && d.x < g.W + 400 && d.y < g.H + 100);
}
