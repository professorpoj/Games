// Electromagnetic pulses, and what they do. MechaJelly gives them off, and so do MechaChimera's nukes.
//
//   Missiles  Every missile in the air, whoever fired it, goes dead and falls. Its warhead still
//             works, so yours go off on whatever they land on.
//   Your ship For as long as the pulse says, the neon lasers fire red bolts instead, and missiles
//             have no motor and nothing to steer with. You can still let a round go: it drops off
//             the ship like the dumb bomb does. No tiers are lost.
//   Wingmen   (MechaJelly's pulses only.) Their engines stall, and they fall out of the sky.
//
// A shield that stops blasts (purple or better) stops all of it, for as long as it's up, except
// for what's already in the air.
import { BOMB, HOMING, SCROLL_SPEED } from './config.js';
import { launchMissile } from './missiles.js';
import { drawDeadWingman } from './player.js';
import { rand, angleDiff } from './utils.js';

export const EMP = '#6ff0ff';
const MISSILES = new Set(['missile', 'rocket', 'wave']); // the enemy's
const DRAG = 1.7; // how fast the air stops a missile with a dead motor (1/s)

/**
 * A pulse from (x, y) that reaches out to R and lasts `secs`. `wings`: it stalls wingmen too. `near`: it only
 * gets the missiles that are inside it. True if it got your ship.
 */
export function pulse(g, x, y, R, secs, wings = false, near = false) {
  const p = g.player, P = g.particles, within = (o) => Math.hypot(o.x - x, o.y - y) <= R;
  jamMissiles(g, near ? within : undefined);
  if (!p.alive || (p.shieldOn && p.shieldTier >= 1)) return false;
  const hit = p.invuln <= 0 && within(p);
  let stalled = 0;
  if (wings) for (const w of p.wings) if (w.level && w.invuln <= 0 && (hit || within(w))) stalled += stall(g, w);
  if (stalled) g.sfx.play('stall');
  if (!hit) return false;
  const lasers = p.emp > 0 || p.laserSources().length > 0, fresh = p.emp <= 0;
  p.emp = Math.max(p.emp, secs);
  p.laser = 0;
  if (!fresh) return true; // still down from the last one
  P.text(p.x + 10, p.y - 38, lasers ? 'EMP! LASERS AND MISSILES OUT' : 'EMP! MISSILES OUT', EMP, 18);
  for (const s of [p, ...p.wings.filter((w) => w.level)]) for (let i = 0; i < 12; i++) P.add('spark', s.x + 10, s.y, rand(-220, 220), rand(-220, 220), rand(0.2, 0.6), 2, i % 2 ? '#ff3ec8' : '#bfefff');
  g.sfx.play('emp');
  return true;
}

/** Its engine's out. From here it's just weight (see Stalls in jammer.js). */
function stall(g, w) {
  const p = g.player, skin = g.settings.ship;
  w.level = 0;
  g.stalls.drop({
    r: 10, def: { color: '#5dff7a' },
    paint: (ctx, t) => drawDeadWingman(ctx, t, skin),
    lost: (x, y) => {
      g.particles.text(x, y - 26, 'WINGMAN DOWN', '#ff6b6b', 13);
      g.sfx.play('wingDown');
    },
  }, w.x, w.y, p.vx * 0.5, p.vy * 0.5);
  g.particles.text(w.x, w.y + w.side * 26, 'STALLED', EMP, 13);
  return 1;
}

// ---------------------------------------------------------------- missiles

/** Every missile in the air goes dead (or every one that's `within`). */
export function jamMissiles(g, within = () => true) {
  let n = 0;
  const cough = (b) => {
    n++;
    for (let i = 0; i < 5; i++) g.particles.add('spark', b.x, b.y, rand(-160, 160), rand(-160, 160), rand(0.12, 0.3), 1.8, i % 2 ? EMP : '#ffffff');
  };
  for (const b of g.pBullets.list) if (!b.dead && b.kind === 'pmissile' && !b.dud && within(b)) {
    deaden(b, rand(5, 9) * (Math.random() < 0.5 ? -1 : 1), DRAG);
    cough(b);
  }
  for (const b of g.eBullets.list) if (!b.dead && MISSILES.has(b.kind) && within(b)) {
    b.a = Math.atan2(b.y - b.py, b.x - b.px);
    if (b.kind === 'wave') { // it was following a path, not a velocity
      b.vx = (b.x - b.px) * 120;
      b.vy = (b.y - b.py) * 120;
    }
    b.kind = 'dud';
    b.av = rand(4, 8) * (Math.random() < 0.5 ? -1 : 1);
    cough(b);
  }
  if (n) g.sfx.play('jammed');
}

function deaden(b, av, drag) {
  b.dud = true;
  b.tgt = null;
  b.av = av;
  b.drag = drag;
}

/** A round let go while you're knocked out: the missiles just drop, a little apart, with the ship's own speed. */
export function dropMissiles(g, spec, tier) {
  const p = g.player;
  for (let i = 0; i < HOMING.salvo; i++) {
    const k = i - (HOMING.salvo - 1) / 2, b = g.firePlayer(p.x - 2 + k * 8, p.y + 9, p.vx + k * 46, p.vy + rand(-10, 10), spec.damage, 'pmissile');
    launchMissile(b, spec, tier, 0);
    deaden(b, 0, 0);
  }
  g.particles.text(p.x, p.y - 26, 'NO GUIDANCE', EMP, 13);
  g.sfx.play('bombDrop');
}

/** Gravity, what's left of its speed, and fins that slowly bring its nose round to the way it's going. */
function tumble(b, dt) {
  const slow = Math.exp(-(b.drag ?? DRAG) * dt), wind = b.drag === 0 ? b.vx : -SCROLL_SPEED;
  b.vx = wind + (b.vx - wind) * slow;
  b.vy += BOMB.gravity * dt;
}
const noseOver = (a, av, vx, vy, dt) => av + (angleDiff(a, Math.atan2(vy, vx)) * 30 - av * 2.6) * dt;
const down = (g, b) => b.y + 4 >= g.bg.groundY(b.x, g.scroll);
const trail = (g, b) => Math.random() < 0.3 && g.particles.smoke(b.x, b.y, rand(-14, 14), rand(-30, 0), 2.4, 0.6, '#5a5366');

/** One of yours, on its way down. (Game.updateBullets moves it.) */
export function fallMissile(g, b, dt) {
  tumble(b, dt);
  b.t += dt;
  b.av = noseOver(b.ang, b.av, b.vx, b.vy, dt);
  b.ang += b.av * dt;
  trail(g, b);
  if (!down(g, b)) return;
  b.dead = true;
  g.missileBurst(b);
}

/** One of theirs. */
export function fallDud(g, b, dt) {
  tumble(b, dt);
  b.av = noseOver(b.a, b.av, b.vx, b.vy, dt);
  b.a += b.av * dt;
  trail(g, b);
  if (!down(g, b)) return;
  b.dead = true;
  g.particles.explosion(b.x, b.y, '#ff9a5c', 0.7);
  g.sfx.play('explode');
}

export function drawDud(ctx, b, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(b.a);
  ctx.fillStyle = '#4b4658';
  ctx.strokeStyle = b.color || '#c9c2d6';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-6, -5);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-6, 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
