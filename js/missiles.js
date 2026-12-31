// Your homing missiles in flight: seeking, thrust, steering, and what happens past the speed of sound.
//
// They leave in a fan and level out, each looking round as far as its homing radius for something
// to chase, and they don't all pick the same one: a ship that's already got enough on the way to
// kill it is left alone. They can only turn so fast, so in a hard turn they brake, and open up
// again once they're pointing at the target. The top tier's motor pushes
// them through the sound barrier: a boom as they cross it, then a shock cone trailing off the
// nose (its angle is the real Mach angle) that shoves lighter ships out of the way.
import { HOMING, GROUND_H } from './config.js';
import { rand, clamp, angleDiff } from './utils.js';

const LAUNCH = 260, SLOWEST = 330;

/** `spec`: what kind it is, one of HOMING.tiers (or AIR.missile). */
export function launchMissile(b, spec, tier, ang) {
  Object.assign(b, { spec, tier, ang, tgt: null, t: 0, look: 0, life: HOMING.life, sp: LAUNCH, boomed: -9, shoved: null, dud: false });
}

/** The nearest thing within its homing radius that the missiles already in the air won't finish off. */
function seek(g, b) {
  const seen = g.targetsByDistance(b.x, b.y), R2 = b.spec.seek ** 2, coming = new Map();
  for (const o of g.pBullets.list) if (o.tgt && !o.dead && o.kind === 'pmissile') coming.set(o.tgt.ref, (coming.get(o.tgt.ref) || 0) + o.dmg);
  let any = null;
  for (const t of seen) {
    if (t.d > R2) break;
    any ||= t;
    if ((coming.get(t.ref) || 0) < (t.type === 'm' ? Infinity : t.ref.hp)) return t;
  }
  return any;
}

export function flyMissile(g, b, dt) {
  const T = b.spec, P = g.particles;
  b.t += dt;
  let pos = g.targetPos(b.tgt), off = 0;
  if (!pos) {
    // Nothing locked, or it's gone: look round again.
    b.tgt = null;
    if ((b.look -= dt) <= 0) {
      b.look = HOMING.look;
      b.tgt = seek(g, b);
      pos = g.targetPos(b.tgt);
    }
  }
  if (b.t > 0.12) {
    if (pos) {
      // Aim at where a moving ship will be by the time it gets there.
      const eta = Math.min(0.5, Math.hypot(pos.x - b.x, pos.y - b.y) / b.sp);
      off = angleDiff(b.ang, Math.atan2(pos.y + (pos.vy || 0) * eta - b.y, pos.x + (pos.vx || 0) * eta - b.x));
    } else off = angleDiff(b.ang, b.y < 40 ? 0.35 : b.y > g.H - GROUND_H - 24 ? -0.35 : 0) * 0.3; // the fan levels out
    b.ang += clamp(off, -T.turn * dt, T.turn * dt);
  }
  const want = Math.max(SLOWEST, T.speed * clamp(Math.cos(off) * 1.15 - 0.1, 0, 1)), was = b.sp;
  b.sp += clamp(want - b.sp, -T.thrust * 2.5 * dt, T.thrust * dt);
  b.vx = Math.cos(b.ang) * b.sp;
  b.vy = Math.sin(b.ang) * b.sp;

  const mach = b.sp / HOMING.sound;
  if (mach >= 1) {
    if (was < HOMING.sound && b.t - b.boomed > 0.5) sonicBoom(g, b, T);
    shove(g, b);
  }
  // Fast ones leave a streak rather than a string of puffs.
  if (Math.random() < 0.7) P.add('glow', b.x - b.vx * 0.02, b.y - b.vy * 0.02, 0, 0, 0.18, 5 * T.size, T.color);
  if (Math.random() < 0.35 + 0.4 * b.tier) P.smoke(b.x - b.vx * 0.012, b.y - b.vy * 0.012, rand(-10, 10), rand(-10, 10), 2, 0.6, '#c9c2d6');
  if (b.tier && Math.random() < 0.25 * b.tier) P.add('spark', b.x, b.y, -b.vx * 0.25 + rand(-50, 50), -b.vy * 0.25 + rand(-50, 50), 0.2, 1.6, T.color);
  if ((b.life -= dt) > 0) return;
  b.dead = true;
  P.explosion(b.x, b.y, '#ffb03b', 0.4);
}

/** Through the barrier: a flash, and a disc of shocked air left hanging square to its path. */
function sonicBoom(g, b, T) {
  const P = g.particles;
  b.boomed = b.t;
  b.shoved = new Set();
  P.shock(b.x, b.y, '#ffffff', 6, 64, 0.3, 4, b.ang);
  P.shock(b.x - Math.cos(b.ang) * 10, b.y - Math.sin(b.ang) * 10, T.color, 4, 46, 0.42, 3, b.ang);
  P.shock(b.x + Math.cos(b.ang) * 12, b.y + Math.sin(b.ang) * 12, '#d9c8ff', 2, 30, 0.24, 2, b.ang);
  P.add('glow', b.x, b.y, 0, 0, 0.16, 34, '#ffffff');
  for (let i = 0; i < 8; i++) {
    const a = b.ang + (i % 2 ? 1 : -1) * rand(1.2, 1.9), v = rand(120, 300);
    P.smoke(b.x, b.y, Math.cos(a) * v, Math.sin(a) * v, rand(2, 4), rand(0.25, 0.5), '#e8e2f5');
  }
  g.shake = Math.max(g.shake, 3.5);
  g.sfx.play('sonicBoom');
}

/**
 * The pressure jump trailing a supersonic missile. It lies along the Mach cone, so it gets to
 * a ship off to the side only after the missile has gone past, and it weakens with distance
 * as the 3/4 power (Whitham's law). Once per ship.
 */
function shove(g, b) {
  if (!b.shoved) return;
  const M = b.sp / HOMING.sound, spread = Math.sqrt(M * M - 1), R = HOMING.shock, c = Math.cos(b.ang), s = Math.sin(b.ang);
  for (const e of g.enemies) {
    if (e.dead || e === b.tgt?.ref || b.shoved.has(e)) continue;
    const dx = e.x - b.x, dy = e.y - b.y, behind = -(dx * c + dy * s), side = dy * c - dx * s, off = Math.abs(side);
    if (off > R + e.r || behind > R * 2 || behind < (off - e.r) * spread) continue;
    b.shoved.add(e);
    // Square to the cone: mostly outward, a little along with the missile.
    const out = Math.sign(side || 1) * Math.sqrt(1 - 1 / (M * M)), along = 1 / M;
    const kick = HOMING.shove * Math.pow(M * M - 1, 1 / 8) * Math.pow(12 / Math.max(12, off), 0.75) * Math.min(1, 14 / e.r);
    const kx = (-s * out + c * along) * kick, ky = (c * out + s * along) * kick;
    e.vx += kx;
    e.vy += ky;
    g.particles.add('spark', e.x, e.y, kx, ky, 0.25, 2, '#ffffff');
  }
}

export function drawMissile(ctx, b, x, y, sprites) {
  const T = b.spec, mach = b.dud ? 0 : b.sp / HOMING.sound, S = T.size; // (a dud: see emp.js)
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(b.ang);
  if (b.tier && !b.dud) {
    // Motion streak, as long as it is fast.
    const len = b.sp * 0.055, q = ctx.createLinearGradient(-len, 0, 0, 0);
    q.addColorStop(0, 'rgba(255,255,255,0)');
    q.addColorStop(1, T.color);
    ctx.globalAlpha = 0.65;
    ctx.fillStyle = q;
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(-4, -3 * S);
    ctx.lineTo(-4, 3 * S);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (mach > 1) shockCone(ctx, mach, S);
  ctx.scale(S, S);
  const fl = 8 + Math.random() * 6 + b.tier * 3;
  if (!b.dud) ctx.drawImage(sprites.glow(T.color, 4), -8 - fl, -4, fl + 4, 8);
  if (mach > 1) {
    // Shock diamonds standing in the exhaust.
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++) {
      const cx = -12 - i * 6.5, r = 2.4 - i * 0.45;
      ctx.globalAlpha = 0.9 - i * 0.18;
      ctx.beginPath();
      ctx.moveTo(cx + r * 1.5, 0);
      ctx.lineTo(cx, -r);
      ctx.lineTo(cx - r * 1.5, 0);
      ctx.lineTo(cx, r);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#eaf6ff';
  ctx.fillRect(-7, -2, 12, 4);
  ctx.fillStyle = T.color;
  ctx.beginPath();
  ctx.moveTo(5, -2);
  ctx.lineTo(9, 0);
  ctx.lineTo(5, 2);
  ctx.fill();
  for (let i = 0; i < b.tier; i++) ctx.fillRect(1.5 - i * 3.5, -2, 1.8, 4); // a stripe per tier
  ctx.fillStyle = '#9aa3b8';
  ctx.fillRect(-7, -4, 3, 8);
  ctx.restore();
}

/** The faster it goes, the tighter the cone: its half angle is asin(1 / Mach number). */
export function shockCone(ctx, mach, S) {
  const mu = Math.asin(1 / mach), len = 40 * S, nose = 11 * S, bx = nose - Math.cos(mu) * len, by = Math.sin(mu) * len;
  const q = ctx.createLinearGradient(nose, 0, bx, 0), k = Math.min(1, (mach - 1) * 5);
  q.addColorStop(0, `rgba(255,255,255,${0.95 * k})`);
  q.addColorStop(0.5, `rgba(214,196,255,${0.45 * k})`);
  q.addColorStop(1, 'rgba(176,124,255,0)');
  ctx.strokeStyle = q;
  ctx.lineCap = 'round';
  for (const [w, s] of [[2.4, 1], [1.2, 0.62]]) {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(nose + (bx - nose) * s - (1 - s) * 16, by * s);
    ctx.lineTo(nose - (1 - s) * 16, 0);
    ctx.lineTo(nose + (bx - nose) * s - (1 - s) * 16, -by * s);
    ctx.stroke();
  }
  // The bow shock, standing just off its nose.
  ctx.strokeStyle = `rgba(255,255,255,${0.8 * k})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(nose - 5 * S, 0, 8 * S, -0.9, 0.9);
  ctx.stroke();
}
