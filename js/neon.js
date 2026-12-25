// Neon sign drawing for the pizza bosses: glowing tubes, and the toppings built from them.
import { TAU, hexToRgba } from './utils.js';

/** Tube colour and dark backing panel of each topping. */
export const TOPPING_ART = {
  pepperoni: { color: '#ff4b3e', panel: '#4a1016' },
  mushroom: { color: '#ffd9b0', panel: '#4a3528' },
  olive: { color: '#a8d94a', panel: '#2c3a14' },
  pepper: { color: '#3dff8a', panel: '#0f3d22' },
  anchovy: { color: '#7fd4ff', panel: '#173247' },
};

/** Trace a path through [x, y] points. */
export function trace(ctx, pts, close = true) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (close) ctx.closePath();
}

/** An armour plate: dark outline, then a thin light edge on top. */
export function armour(ctx, pts, fill, edge, dark) {
  ctx.lineJoin = 'round';
  trace(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

/** An armoured arm or leg along `pts`, drawn the same way. */
export function limb(ctx, pts, w, fill, edge, dark) {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [lw, col] of [[w + 2.6, dark], [w + 0.9, edge], [w - 0.6, fill]]) {
    trace(ctx, pts, false);
    ctx.lineWidth = lw;
    ctx.strokeStyle = col;
    ctx.stroke();
  }
}

export const ngon = (n, r, rot = 0, cx = 0, cy = 0) =>
  Array.from({ length: n }, (_, i) => [cx + Math.cos(rot + (i / n) * TAU) * r, cy + Math.sin(rot + (i / n) * TAU) * r]);

/** Neon tube along the current path: a wide soft glow, the coloured tube, then a hot white core. */
export function neon(ctx, color, width, power = 1) {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [w, c] of [[width * 4, hexToRgba(color, 0.16 * power)], [width * 2, hexToRgba(color, 0.35 * power)], [width, hexToRgba(color, 0.35 + 0.65 * power)], [width * 0.35, `rgba(255,255,255,${0.85 * power})`]]) {
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    ctx.stroke();
  }
}

/**
 * Layered neon is slow to redraw many times a frame, so finished pieces are painted
 * once and reused. `box` is [x0, y0, x1, y1] around the origin: whatever `paint` draws.
 */
const sprites = new Map();
const RES = 2.5; // sharp up to a 2.5x screen
export function cached(ctx, key, [x0, y0, x1, y1], paint) {
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = Math.ceil((x1 - x0) * RES);
    c.height = Math.ceil((y1 - y0) * RES);
    const k = c.getContext('2d');
    k.scale(RES, RES);
    k.translate(-x0, -y0);
    paint(k);
    sprites.set(key, c);
  }
  ctx.drawImage(c, x0, y0, x1 - x0, y1 - y0);
}

export const square = (h) => [-h, -h, h, h];

/** One topping at the origin: a dark tinted panel with neon tubing. It dims when `power` drops. */
export function drawTopping(ctx, kind, r, flash = 0, power = 1) {
  const hot = flash > 0, lit = hot || power > 0.6;
  cached(ctx, `${kind}|${r}|${hot}|${lit}`, square(r + 14), (k) => paintTopping(k, kind, r, hot, lit ? 1 : 0.35));
}

export function paintTopping(ctx, kind, r, hot, power) {
  const { color, panel } = TOPPING_ART[kind];
  const panelled = () => {
    ctx.fillStyle = hot ? '#ffffff' : panel;
    ctx.fill();
    neon(ctx, color, 1.8, power);
  };
  switch (kind) {
    case 'pepperoni':
      trace(ctx, ngon(8, r));
      panelled();
      ctx.fillStyle = hexToRgba('#ffb0a0', 0.8 * power);
      for (const [x, y] of [[-0.35, -0.3], [0.4, -0.1], [-0.05, 0.42]]) {
        ctx.beginPath();
        ctx.arc(x * r, y * r, r * 0.13, 0, TAU);
        ctx.fill();
      }
      break;
    case 'mushroom':
      trace(ctx, [[-r, r * 0.1], [-r * 0.75, -r * 0.6], [0, -r], [r * 0.75, -r * 0.6], [r, r * 0.1], [r * 0.3, r * 0.15], [r * 0.38, r], [-r * 0.38, r], [-r * 0.3, r * 0.15]]);
      panelled();
      break;
    case 'olive':
      trace(ctx, ngon(8, r, 0.4));
      panelled();
      trace(ctx, ngon(6, r * 0.42));
      ctx.fillStyle = '#7a1626';
      ctx.fill();
      neon(ctx, '#ff4d6d', 1.2, power);
      break;
    case 'pepper':
      // A crescent of green pepper.
      trace(ctx, [[-r, -r * 0.5], [-r * 0.35, r * 0.55], [r * 0.45, r * 0.55], [r, -r * 0.5], [r * 0.62, -r * 0.55], [r * 0.22, r * 0.05], [-r * 0.2, r * 0.05], [-r * 0.62, -r * 0.55]]);
      panelled();
      break;
    case 'anchovy':
      trace(ctx, [[r * 1.3, 0], [r * 0.4, -r * 0.5], [-r * 0.7, -r * 0.15], [-r * 1.3, -r * 0.6], [-r * 1.05, 0], [-r * 1.3, r * 0.6], [-r * 0.7, r * 0.15], [r * 0.4, r * 0.5]]);
      panelled();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(r * 0.65, -r * 0.08, r * 0.14, 0, TAU);
      ctx.fill();
      break;
  }
}
