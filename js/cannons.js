// The cannon modules bolted on to your ship as you collect U pickups. Each one is a real gun:
// there's a module for every beam chain (see CHAINS in player.js), it wears the colour of the
// bolts it fires, and it's rebuilt bigger at every colour:
//   blue  a light autocannon      orange  a heavy cannon with cooling rings and an ammo drum
//   red   armoured twin barrels   pink    a neon laser: split rails round a crystal
// They're only for show: the hitbox and where the shots start don't change.
import { TAU } from './utils.js';

export const TIER_COLOR = ['#4cc9f0', '#ff9a2e', '#ff3b3b', '#ff3ec8'];
const STEEL = '#26304a', DARK = '#131a2c', LIGHT = '#8ea4c8';

/**
 * Where each chain's module sits on each ship: [x, y, angle, size, pylon foot x, y].
 * Order: nose, the inner pair, the middle pair, the outer pair (top one first).
 */
const MOUNTS = {
  original: [
    [21.5, 0, 0, 0.86], [2, -8.8, 0, 1.06, 0, -4], [2, 8.8, 0, 1.06, 0, 4],
    [-7, -15.4, -0.1, 0.98, -9, -9], [-7, 15.4, 0.1, 0.98, -9, 9], [-15, -21, -0.2, 0.86, -15, -14], [-15, 21, 0.2, 0.86, -15, 14],
  ],
  xfighter: [
    [20, 0, 0, 0.84], [-2, -7.6, 0, 1.02, -4, -2], [-2, 7.6, 0, 1.02, -4, 2],
    [8, -17.4, -0.1, 1.04, 6, -12], [8, 17.4, 0.1, 1.04, 6, 12], [-14, -20, -0.2, 0.9, -15, -14], [-14, 20, 0.2, 0.9, -15, 14],
  ],
  // From the side: through the propeller hub, on the cowl, under the belly, on and under the
  // wings, and an observer's pair at the back.
  biplane: [
    [20, 0, 0, 0.8], [5, -8.6, 0, 0.9, 4, -4], [2, 8.6, 0, 0.94, 0, 4],
    [2, -19, -0.1, 0.98, 2, -14], [-6, 15, 0.1, 0.94, -3, 5], [-20, -13.6, -0.24, 0.84, -19, -7], [-19, 7, 0.24, 0.84, -16, 0],
  ],
};

const BULK = [1, 0.96, 0.84, 0.88]; // the heavier guns are drawn a touch smaller, so the ship still shows

/** The modules a ship carries: a colour tier for each mount, or -1 for an empty one. */
export function loadout(p) {
  const open = [0, 1, 3, 5, 7][p.power] ?? 7;
  return Array.from({ length: 7 }, (_, i) => (i < open ? p.chainTier(i) : -1));
}

function box(ctx, x, y, w, h, fill, edge = null) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  if (!edge) return;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.6;
  ctx.strokeRect(x, y, w, h);
}

function shape(ctx, pts, fill, edge) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (!edge) return;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.7;
  ctx.stroke();
}

/** A soft light. */
function glow(ctx, x, y, r, color, a) {
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = color;
  for (const [k, b] of [[1, 0.16], [0.62, 0.26], [0.32, 0.6]]) {
    ctx.globalAlpha = a * b;
    ctx.beginPath();
    ctx.arc(x, y, r * k, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/**
 * One gun, breech at the origin, pointing along +x. `kick` 0-1 is how far the barrel is thrown
 * back, `heat` 0-1 how hard it's working. `up` is which side the feed goes on.
 */
export function drawCannon(ctx, tier, t, kick = 0, heat = 0, up = -1) {
  const c = TIER_COLOR[tier], k = -kick * 2.4;
  if (tier === 0) {
    // Light autocannon.
    box(ctx, 3 + k, -1, 11, 2, STEEL, LIGHT);
    box(ctx, 12 + k, -1.6, 3.4, 3.2, DARK, c);
    shape(ctx, [[-6, -1.6], [-4, -2.6], [4, -2.6], [6, -1.4], [6, 1.4], [4, 2.6], [-4, 2.6], [-6, 1.6]], STEEL, LIGHT);
    box(ctx, -3.4, -0.9, 6.6, 1.8, c);
    glow(ctx, 15 + k, 0, 3.4 + 2 * kick, c, 0.5 + 0.5 * kick);
  } else if (tier === 1) {
    // Heavy cannon: cooling rings, a slotted muzzle brake and a drum of rounds.
    ctx.fillStyle = DARK;
    ctx.strokeStyle = c;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(-1.6, up * 3.2, 3.3, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = c;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + t * 5 * heat;
      ctx.beginPath();
      ctx.arc(-1.6 + Math.cos(a) * 1.9, up * 3.2 + Math.sin(a) * 1.9, 0.62, 0, TAU);
      ctx.fill();
    }
    box(ctx, 4 + k, -1.5, 13, 3, STEEL, LIGHT);
    for (const x of [6.4, 8.6, 10.8]) box(ctx, x + k, -2.3, 1.1, 4.6, c);
    box(ctx, 15.6 + k, -2.6, 4, 5.2, DARK, c);
    box(ctx, 16.8 + k, -2.6, 0.9, 5.2, c);
    shape(ctx, [[-8, -1.8], [-5.5, -3.2], [4, -3.2], [7, -2], [7, 2], [4, 3.2], [-5.5, 3.2], [-8, 1.8]], STEEL, LIGHT);
    box(ctx, -5, -1.1, 9.4, 2.2, c);
    glow(ctx, 19.4 + k, 0, 4.6 + 3 * kick, c, 0.5 + 0.5 * kick);
  } else if (tier === 2) {
    // Twin barrels, firing turn about, in an armoured shroud with hot vents.
    const n = kick > 0.5 ? 1 : 0;
    for (const s of [-1, 1]) {
      const b = (s > 0 ? n : 1 - n) * k * 1.4;
      box(ctx, 5 + b, s * 2.1 - 1.05, 15, 2.1, STEEL, LIGHT);
      box(ctx, 18.4 + b, s * 2.1 - 1.5, 3.6, 3, DARK, c);
      glow(ctx, 21.8 + b, s * 2.1, 3.6 + 2.4 * kick, c, 0.5 + 0.5 * kick);
    }
    shape(ctx, [[-10, -2], [-7, -4.4], [3, -4.8], [10, -3.4], [10, 3.4], [3, 4.8], [-7, 4.4], [-10, 2]], STEEL, LIGHT);
    shape(ctx, [[-8, up * 4.2], [-4, up * 6.6], [3, up * 6], [5, up * 4.4]], '#7a1f2c', c); // armour plate
    const hot = 0.65 + 0.35 * Math.sin(t * 20) * heat;
    ctx.globalAlpha = hot;
    for (const x of [-5.6, -2.6, 0.4, 3.4]) shape(ctx, [[x, -2.8], [x + 1.6, -2.8], [x + 2.8, 2.8], [x + 1.2, 2.8]], c);
    ctx.globalAlpha = 1;
    box(ctx, 6.8, -2.6, 1.2, 5.2, '#ffd0a0');
  } else {
    // Neon laser: a charge runs down split rails out of a crystal.
    const beat = 0.6 + 0.4 * Math.sin(t * 9), on = 0.45 * beat + 0.55 * heat;
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = c;
    for (const [w, a] of [[5, 0.25], [2.4, 0.55]]) {
      ctx.globalAlpha = a * (0.5 + 0.5 * on);
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(23, 0);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    for (const s of [-1, 1]) {
      shape(ctx, [[2, s * 3.4], [8, s * 4.6], [21, s * 3.4], [25, s * 1.6], [21, s * 1.9], [8, s * 2.2]], STEEL, LIGHT);
      for (let i = 0; i < 4; i++) {
        ctx.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.sin(t * 14 - i * 1.4));
        box(ctx, 8.6 + i * 3.2, s * 3.1 - 0.6, 1.9, 1.2, c);
      }
      ctx.globalAlpha = 1;
    }
    shape(ctx, [[-10, -2.2], [-7, -4.8], [3, -4.8], [6, -3], [6, 3], [3, 4.8], [-7, 4.8], [-10, 2.2]], STEEL, LIGHT);
    shape(ctx, [[-6.5, 0], [-2, -3.1], [3.6, 0], [-2, 3.1]], c, '#ffffff'); // the crystal
    shape(ctx, [[-4, 0], [-2, -1.6], [0.8, 0], [-2, 1]], `rgba(255,255,255,${0.55 + 0.45 * on})`);
    glow(ctx, -1.6, 0, 6.5, c, 0.6 * on);
    glow(ctx, 24, 0, 5 + 5 * heat, c, 0.45 + 0.55 * on);
  }
}

/**
 * Every module on the ship, in its own frame. `gear` is { tiers, kick, heat, laser, fit }; `fit`
 * holds when each module was last put on or rebuilt, so it can drop into place with a flash.
 * Called twice: the middle and outer pairs hang `under` the ship, the rest sit on top of it.
 */
export function drawCannons(ctx, skin, gear, t, under) {
  const at = MOUNTS[skin] || MOUNTS.original;
  for (let i = under ? 6 : 2; i >= (under ? 3 : 0); i--) {
    const tier = gear.tiers[i];
    if (tier < 0) continue;
    const [x, y, a, size, fx, fy] = at[i], since = gear.fit ? t - gear.fit[i] : 9, pop = since >= 0 && since < 0.6 ? 1 - since / 0.6 : 0;
    if (fx !== undefined) {
      // Its pylon.
      ctx.strokeStyle = STEEL;
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(x - 1, y);
      ctx.stroke();
      ctx.strokeStyle = TIER_COLOR[tier];
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(x, y + Math.sign(y || -1) * pop * pop * 16);
    ctx.rotate(a);
    ctx.scale(size * BULK[tier] * (1 + pop * 0.5), size * BULK[tier] * (1 + pop * 0.5));
    drawCannon(ctx, tier, t + i * 0.37, tier === 3 ? 0 : gear.kick, tier === 3 ? gear.laser : gear.heat, y > 0 ? 1 : -1);
    if (pop) glow(ctx, 4, 0, 22, TIER_COLOR[tier], pop);
    ctx.restore();
  }
}
