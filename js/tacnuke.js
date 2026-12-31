// Tactical nukes, the small kind you can throw. MechaChimera hurls them overarm at wherever you are.
//
// It takes one and a half seconds to get there. The blast kills. The pulse reaches much further, and
// knocks out the neon lasers on your ship and your wingmen, and every missile (see emp.js). Get clear, put up a shield
// that stops blasts, or shoot it: a nuke has to be crushed from every side at the same instant, so
// one with a hole in it only makes a mess.
import { CHIMERA } from './config.js';
import { blast } from './projectiles.js';
import { piece, POWER } from './chimeraart.js';
import { billow, stamp } from './weather.js';
import { TAU, rand, clamp, lerp, segDist2, angleDiff } from './utils.js';

const C = CHIMERA.nuke;

/** Let go of one at (x, y), so that it's at (tx, ty) when it goes off. */
export function hurlNuke(g, x, y, tx, ty) {
  const b = g.fireEnemy('tacnuke', x, y, 0, 0, '#d4ff2a');
  if (!b) return;
  b.fuse = C.flight;
  b.vx = (tx - x) / b.fuse;
  b.vy = (ty - y) / b.fuse - 0.5 * C.gravity * b.fuse;
  b.hp = C.hp;
  b.tx = tx;
  b.ty = ty;
  b.a = rand(TAU);
  b.av = -13;
}

export function updateTacNuke(b, dt, g) {
  const p = g.player;
  b.vy += C.gravity * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  // It tumbles out of the hand, then its fins catch the air and it noses over.
  const want = Math.atan2(b.vy, b.vx), k = clamp((b.t - 0.25) * 2.2, 0, 1);
  b.av += (angleDiff(b.a, want) * 60 * k - b.av * (1.5 + 7 * k)) * dt;
  b.a += b.av * dt;
  if (Math.random() < 0.6) g.particles.smoke(b.x - Math.cos(b.a) * 16, b.y - Math.sin(b.a) * 16, rand(-14, 14), rand(-14, 6), 3.4, 0.7, '#8a8f78');
  if (Math.random() < 0.3) g.particles.add('glow', b.x, b.y, 0, 0, 0.2, 9, '#d4ff2a');
  const close = p.alive && p.invuln <= 0 && segDist2(p.x, p.y, b.px, b.py, b.x, b.y) < 20 * 20;
  if (b.t < b.fuse && b.y + 8 < g.bg.groundY(b.x, g.scroll) && !close) return;
  b.dead = true;
  tacBlast(g, b.x, b.y);
}

/** The real thing, only small. */
export function tacBlast(g, x, y) {
  const P = g.particles, R = C.blast;
  g.whiteout = Math.max(g.whiteout, 0.42);
  blast(g, x, y, R, '#ffd27a', true, 'tacBlast');
  P.add('glow', x, y, 0, -30, 0.9, R * 1.5, '#ff9a4a');
  g.mothership?.clouds?.push({ x, y, base: g.bg.groundY(x, g.scroll), t: 0, life: 3.1, seed: rand(100) });
  for (let i = 0; i < 22; i++) { const a = rand(Math.PI, TAU), v = rand(140, 420); P.ember(x, y, Math.cos(a) * v, Math.sin(a) * v, rand(0.6, 1.2), rand(1.5, 3.2), i % 2 ? '#ffb347' : '#ff6a3c'); }
  // And the pulse, out ahead of all of it.
  for (const [w, life, color] of [[7, 0.34, POWER], [2.5, 0.27, '#ffffff'], [3, 0.46, '#8a6bff']]) P.ring(x, y, color, 14, C.reach, life, w);
  for (let i = 0; i < 34; i++) { const a = rand(TAU), v = rand(500, 900); P.add('spark', x + Math.cos(a) * 30, y + Math.sin(a) * 30, Math.cos(a) * v, Math.sin(a) * v, rand(0.2, 0.36), rand(1, 2.4), i % 3 ? POWER : '#ffffff'); }
  g.pulseHit(x, y, C.reach, C.emp);
  // It doesn't care who threw it.
  g.mothership?.scorch?.(x, y, R);
}

/** Its mushroom: a hot ring rolling over and over as it climbs, dragging a stem up after it. */
export function drawCloud(ctx, c, glow) {
  const { t, life } = c, up = 1 - Math.exp(-1.7 * t), x = c.x - 46 * t, h = 34 + 92 * up, R = 20 + 48 * (1 - Math.exp(-1.35 * t)), y = c.y - h, hot = Math.exp(-t * 1.35), fade = clamp((life - t) / 1.1, 0, 1) * clamp(t * 14, 0, 1), foot = Math.min(c.base, c.y + 80);
  const puff = (px, py, r, i) => {
    ctx.globalAlpha = fade * 0.95;
    stamp(ctx, billow('#a89084', '#3c2c2c', i % 4), px, py, r);
    if (hot < 0.04) return;
    ctx.globalAlpha = fade * Math.min(1, hot * 1.5);
    stamp(ctx, billow('#ffe0a0', '#d8541e', i % 4), px, py, r);
  };
  const ring = (front) => {
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * TAU + c.seed, z = Math.sin(a);
      if (z > 0 !== front) continue;
      const roll = Math.sin(t * 4.2 + i * 1.9) * 4;
      puff(x + Math.cos(a) * R, y + z * R * 0.3 + roll, R * 0.52 + 5, i);
    }
  };
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = fade * hot;
  ctx.drawImage(glow('#ff8a3a', 40), x - R * 2.6, y - R * 2.2, R * 5.2, R * 4.4);
  ctx.globalCompositeOperation = 'source-over';
  ring(false);
  // The stem: a column of it, thick at the foot, boiling as it's dragged up.
  const n = Math.ceil((foot - y) / 7);
  for (let i = 0; i < n; i++) {
    const u = i / n, boil = (i * 0.618 + t * 1.1) % 1;
    puff(lerp(c.x - 40 * t, x, u) + Math.sin(i * 2.4 + c.seed) * 7, lerp(foot, y, u) - boil * 7, 19 - 6 * Math.sin(u * 3) + 7 * up * (1 - u), i + 1);
  }
  for (let i = 0; i < 6; i++) puff(x + (i - 2.5) * R * 0.3, y - R * 0.24 - 5 * Math.sin(i * 1.3), R * 0.56 + 4, i + 2); // the dome
  ring(true);
  // Dust racing out along the ground.
  if (c.base - c.y < 130) for (let i = 0; i < 8; i++) puff(c.x - 46 * t + (i - 3.5) * (16 + 44 * up), c.base - 6 - 5 * (i % 2), 12 + 7 * up, i);
  ctx.restore();
}

/** Shot out of the air: the trigger goes, and that's all. */
export function dudNuke(g, b) {
  const P = g.particles;
  blast(g, b.x, b.y, 26, '#d4ff2a', false);
  for (let i = 0; i < 12; i++) P.smoke(b.x, b.y, rand(-90, 90), rand(-90, 60), rand(4, 9), rand(0.6, 1.1), '#8f9a52');
  P.text(b.x, b.y - 26, 'DUD', '#d4ff2a', 14);
}

export function drawTacNuke(ctx, b, x, y, t, sprites) {
  ctx.drawImage(sprites.glow('#d4ff2a', 12), x - 26, y - 26, 52, 52);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(b.a);
  ctx.scale(1.1, 1.1);
  piece(ctx, 'tacnuke', { glow: Math.sin(t * (14 + 20 * (b.t / b.fuse))) > 0 ? 1 : 0.1 });
  ctx.restore();
}

/** Where it's coming down: the blast, and how far the pulse will reach. `k`: how near it is to going off. */
export function drawMark(ctx, x, y, k, t, aiming) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 9]);
  ctx.lineDashOffset = -t * 60;
  ctx.strokeStyle = `rgba(111,240,255,${0.22 + 0.4 * k})`;
  ctx.beginPath();
  ctx.arc(0, 0, C.reach, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([12, 7]);
  ctx.lineDashOffset = t * 50;
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = !aiming && Math.floor(t * 18) % 2 ? '#ffffff' : `rgba(255,190,60,${0.45 + 0.55 * k})`;
  ctx.fillStyle = `rgba(255,150,40,${0.05 + 0.17 * k})`;
  ctx.beginPath();
  ctx.arc(0, 0, C.blast, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  // The sign for it.
  ctx.globalAlpha = 0.35 + 0.5 * k;
  ctx.fillStyle = '#ffbe3c';
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * TAU) / 3 + (aiming ? t * 1.6 : 0);
    ctx.beginPath();
    ctx.arc(0, 0, 20, a - 0.52, a + 0.52);
    ctx.arc(0, 0, 6, a + 0.52, a - 0.52, true);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, TAU);
  ctx.fill();
  ctx.restore();
}
