// The sine wave blaster's rounds: molten cheese pulses that ride a sine wave along
// a straight line of fire, and the small chunks they fling off, which just fall.
import { TAU, rand, hexToRgba } from './utils.js';

export const CHEESE = '#ffd23f';
const GRAVITY = 340;

/** Sideways offset of the wave a distance `s` along the line of fire (it opens up out of the muzzle). */
export const waveOffset = (s, amp, k, phase) => Math.sin(k * s + phase) * amp * Math.min(1, s / 150);

/** path: { x, y, ang, amp, k, phase, speed } */
export function fireCheese(g, path) {
  const b = g.fireEnemy('cheese', path.x, path.y, path.ang, path.speed, CHEESE);
  if (!b) return;
  Object.assign(b, { ox: path.x, oy: path.y, ang: path.ang, amp: path.amp, k: path.k, phase: path.phase, s: 0, sheds: path.sheds, side: 0, seed: rand(1000) });
}

export function updateCheese(b, dt, g) {
  const P = g.particles;
  if (b.kind === 'cheesebit') {
    b.vy += GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const gy = g.bg.groundY(b.x, g.scroll);
    if (b.y + b.r >= gy) {
      b.dead = true;
      for (let i = 0; i < 4; i++) P.add('spark', b.x, gy - 2, rand(-90, 60), rand(-110, -30), 0.25, 2, CHEESE);
      g.sfx.play('splat');
    }
    return;
  }
  b.s += b.speed * dt;
  const off = waveOffset(b.s, b.amp, b.k, b.phase), c = Math.cos(b.ang), s = Math.sin(b.ang);
  b.x = b.ox + c * b.s - s * off;
  b.y = b.oy + s * b.s + c * off;
  b.vx = (b.x - b.px) / dt;
  b.vy = (b.y - b.py) / dt;
  if (Math.random() < 0.12) P.add('glow', b.x, b.y, rand(-20, 20), rand(0, 50), rand(0.25, 0.5), rand(4, 7), Math.random() < 0.5 ? CHEESE : '#ff9a2e');
  // Cresting: the pulse whips round and throws a blob of cheese outward.
  const side = Math.sign(Math.cos(b.k * b.s + b.phase));
  if (b.side && side !== b.side && b.s > 120) {
    P.add('debris', b.x, b.y, rand(-60, 20), Math.sign(off) * rand(60, 140), 0.6, 4, CHEESE);
    if (Math.random() < b.sheds) {
      const chunk = g.fireEnemy('cheesebit', b.x, b.y, 0, 0, CHEESE);
      if (chunk) {
        chunk.vx = -70;
        chunk.vy = Math.sign(off) * 90;
        chunk.seed = rand(1000);
      }
    }
  }
  b.side = side;
}

/** A luminous, see-through chunk: soft halo, lumpy translucent body, bright rim and a hot centre. */
export function drawCheese(ctx, b, x, y, t, sprites) {
  const r = b.kind === 'cheese' ? b.r * 1.35 : b.r * 1.2;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(sprites.glow('#ffb02e', r), -r * 2.4, -r * 2.4, r * 4.8, r * 4.8);
  ctx.globalCompositeOperation = 'source-over';
  ctx.rotate(b.seed + t * 5);
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU, q = r * (0.82 + 0.3 * Math.sin(b.seed * 3 + i * 2.4));
    if (i) ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    else ctx.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fillStyle = hexToRgba('#ffe14d', 0.5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,250,205,0.95)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  if (b.kind === 'cheese') {
    ctx.fillStyle = hexToRgba('#d97a12', 0.55); // cheese holes
    ctx.beginPath();
    ctx.arc(r * 0.45, r * 0.1, r * 0.2, 0, TAU);
    ctx.arc(-r * 0.35, r * 0.4, r * 0.15, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,240,0.95)';
  ctx.beginPath();
  ctx.arc(-r * 0.1, -r * 0.15, r * 0.3, 0, TAU);
  ctx.fill();
  ctx.restore();
}
