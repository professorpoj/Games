// What the Almighty Lobster lets loose in the air: the nebula mist its whiskers whip off,
// and the energy eggs from under its tail. (Its shell drones are in shelldrones.js.)
import { LOBSTER, PLAYER } from './config.js';
import { bounce } from './ordnance.js';
import { blast } from './projectiles.js';
import { cached, square } from './neon.js';
import { TAU, rand, clamp, damp, mulberry32, segDist2, hexToRgba } from './utils.js';

const M = LOBSTER.mist, E = LOBSTER.eggs;
const NEBULAE = [['#ff4fd8', '#7a5cff'], ['#4fd8ff', '#8a5cff'], ['#ff7a6a', '#c04fff'], ['#9dff4a', '#1f8f4a', '#f2ffd0', '#0c2a10']]; // the last is the MegaZorg's venom

/** A puff of plasma mist, flung off at (vx, vy). */
export function puff(g, x, y, vx, vy, { look = Math.floor(rand(3)), size = M.size, life = M.life } = {}) {
  const b = g.fireEnemy('mist', x, y, 0, 0, '#ff4fd8');
  if (!b) return null;
  b.vx = vx;
  b.vy = vy;
  b.r = 0;
  b.look = look;
  b.color = NEBULAE[b.look][0];
  b.size = rand(...size);
  b.span = rand(...life);
  b.seed = rand(TAU);
  b.turn = rand(-0.35, 0.35);
  b.power = 0;
  return b;
}

/** Thin plasma: it loses what it was thrown with, then rides the void wind and its slow eddies. */
export function updateMist(b, dt, g) {
  const k = damp(M.drag, dt);
  b.vx += (M.wind + Math.sin(b.y * 0.013 + b.seed) * M.swirl * 0.6 - b.vx) * k;
  b.vy += (Math.sin(b.x * 0.011 + g.time * 0.5 + b.seed * 0.4) * M.swirl - b.vy) * k;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  const low = g.bg.groundY(b.x, g.scroll) - b.size * 0.45;
  if (b.y > low) b.y += (low - b.y) * damp(3, dt);
  if (b.y < b.size * 0.5) b.y += (b.size * 0.5 - b.y) * damp(3, dt);
  b.power = clamp(b.t / M.form, 0, 1) * clamp((b.span - b.t) / M.fade, 0, 1);
  // It only burns while it glows full.
  b.r = b.power > 0.75 ? b.size * M.hit : 0;
  if (Math.random() < 0.05) g.particles.add('glow', b.x + rand(-0.6, 0.6) * b.size, b.y + rand(-0.6, 0.6) * b.size, b.vx, b.vy - 10, 0.6, rand(2, 4), NEBULAE[b.look][Math.random() < 0.5 ? 0 : 1]);
  if (b.t >= b.span || b.x < -90) b.dead = true;
}

/** One nebula cloud, painted once: billows in two colours, dark dust lanes and stars. */
function paintNebula(c, [a, z, pale = '#ffe4fb', dust = '#1a0836'], seed) {
  const rnd = mulberry32(seed), blob = (x, y, r, color, alpha) => {
    const q = c.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, hexToRgba(color, alpha));
    q.addColorStop(0.55, hexToRgba(color, alpha * 0.42));
    q.addColorStop(1, hexToRgba(color, 0));
    c.fillStyle = q;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  };
  blob(0, 0, 50, z, 0.5);
  for (let i = 0; i < 16; i++) {
    const t = rnd() * TAU, d = Math.sqrt(rnd()) * 27;
    blob(Math.cos(t) * d, Math.sin(t) * d, 9 + rnd() * 14, i % 3 ? a : z, 0.34);
  }
  for (let i = 0; i < 6; i++) {
    const t = rnd() * TAU, d = 8 + rnd() * 24;
    blob(Math.cos(t) * d, Math.sin(t) * d, 5 + rnd() * 7, dust, 0.4);
  }
  for (let i = 0; i < 7; i++) {
    const t = rnd() * TAU, d = Math.sqrt(rnd()) * 20;
    blob(Math.cos(t) * d, Math.sin(t) * d, 4 + rnd() * 7, pale, 0.5);
  }
  for (let i = 0; i < 12; i++) {
    const t = rnd() * TAU, d = Math.sqrt(rnd()) * 38, s = 0.5 + rnd() * 0.8;
    c.fillStyle = `rgba(255,255,255,${0.6 + rnd() * 0.4})`;
    c.fillRect(Math.cos(t) * d - s, Math.sin(t) * d - s, s * 2, s * 2);
  }
}

export function drawMist(ctx, b, x, y, t) {
  const k = (b.size / 40) * (0.55 + 0.45 * b.power) * (1 + 0.04 * Math.sin(t * 3 + b.seed));
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'source-over';
  for (const [turn, a, s] of [[1, 0.9, 1], [-1.6, 0.55, 0.8]]) {
    ctx.save();
    ctx.rotate(b.seed * turn + b.t * b.turn * turn);
    ctx.scale(k * s, k * s);
    ctx.globalAlpha = a * b.power;
    if (turn < 0) ctx.globalCompositeOperation = 'lighter';
    cached(ctx, `mist|${b.look}|${turn > 0 ? 0 : 1}`, square(52), (c) => paintNebula(c, NEBULAE[b.look], 71 + b.look * 9 + (turn > 0 ? 0 : 4)));
    ctx.restore();
  }
  // Plasma crackling through it while it's live.
  if (b.r > 0 && b.look < 3 && Math.random() < 0.6) {
    let a = rand(TAU);
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * b.r * 0.9, Math.sin(a) * b.r * 0.9);
    a += Math.PI + rand(-0.6, 0.6);
    for (let i = 1; i < 5; i++) ctx.lineTo(Math.cos(a) * b.r * (i / 2.5 - 1) + rand(-6, 6), Math.sin(a) * b.r * (i / 2.5 - 1) + rand(-6, 6));
    ctx.strokeStyle = 'rgba(255,225,255,0.75)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
}

/** An energy egg thrown out to glide to a stop at (tx, ty). */
export function layEgg(g, x, y, tx, ty, fuse) {
  const b = g.fireEnemy('egg', x, y, 0, 0, E.color);
  if (!b) return;
  // Drag eats its speed on the way: this is what carries it there in the time it has.
  const k = E.drag / (1 - Math.exp(-E.drag * fuse));
  b.vx = (tx - x) * k;
  b.vy = (ty - y) * k;
  b.fuse = fuse;
  b.hp = E.hp;
  b.spin = rand(TAU);
}

export function updateEgg(b, dt, g) {
  const k = damp(E.drag, dt), p = g.player;
  b.vx -= b.vx * k;
  b.vy -= b.vy * k;
  b.x += b.vx * dt;
  b.y += (b.vy + Math.sin(g.time * 3 + b.spin) * 9) * dt;
  bounce(b, g, 0.6, 0.9);
  if (Math.random() < 0.25) g.particles.add('glow', b.x, b.y, rand(-12, 12), rand(-12, 12), 0.4, rand(2, 5), b.color);
  const near = p.alive && p.invuln <= 0 && segDist2(p.x, p.y, b.px, b.py, b.x, b.y) < (b.r + PLAYER.hitRadius + 5) ** 2;
  if (b.t < b.fuse && !near) return;
  b.dead = true;
  blast(g, b.x, b.y, E.blast, b.color, true);
}

/** A soft glowing egg with something curled up inside. Also drawn in the sack, before it's laid. */
export function paintEgg(c, r) {
  const q = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  q.addColorStop(0, '#fffbe6');
  q.addColorStop(0.35, '#ffd77a');
  q.addColorStop(0.8, '#e8762c');
  q.addColorStop(1, '#8a2a3c');
  c.fillStyle = q;
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.fill();
  c.strokeStyle = 'rgba(255,244,214,0.9)';
  c.lineWidth = r * 0.1;
  c.stroke();
  // The curled-up larva: a comma of dark segments with an eye.
  c.strokeStyle = 'rgba(94,18,52,0.85)';
  c.lineCap = 'round';
  c.lineWidth = r * 0.26;
  c.beginPath();
  c.arc(r * 0.05, r * 0.08, r * 0.45, -0.4, 3.6);
  c.stroke();
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(r * 0.46, -r * 0.1, r * 0.11, 0, TAU);
  c.arc(-r * 0.4, -r * 0.48, r * 0.16, 0, TAU);
  c.fill();
}

export function drawEgg(ctx, b, x, y, t, sprites) {
  const k = clamp(b.t / b.fuse, 0, 1), beat = Math.sin(b.t * b.t * 7 + b.t * 9), r = b.r * (1 + 0.1 * k * beat);
  const glow = r * (2.5 + 0.7 * k * beat);
  ctx.drawImage(sprites.glow(b.color, 14), x - glow, y - glow, glow * 2, glow * 2);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(t * 2 + b.spin) * 0.5);
  ctx.scale(r / 10, r / 10);
  cached(ctx, 'egg', square(11), (c) => paintEgg(c, 10));
  if (k > 0.7 && beat > 0.2) {
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** How far it will reach, closing in as it gets ready to burst. */
export function drawEggWarning(ctx, b, t) {
  const k = clamp(b.t / b.fuse, 0, 1);
  ctx.save();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = hexToRgba(b.color, 0.18 + k * 0.6);
  ctx.fillStyle = hexToRgba(b.color, 0.03 + k * k * 0.15);
  ctx.beginPath();
  ctx.arc(b.x, b.y, E.blast, 0, TAU);
  ctx.fill();
  ctx.setLineDash([8, 7]);
  ctx.lineDashOffset = -t * 30;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r + (E.blast - b.r) * (1 - k), 0, TAU);
  ctx.stroke();
  ctx.restore();
}
