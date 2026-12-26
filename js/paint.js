// Paint for the big background scenery (the city and the inside of the planet): materials, lit
// solids, windows, neon and lettering. Everything here draws into a bitmap once.
//
// A painter gets the canvas and `b`, what it's painting: pal (see PAL), tone and style of its
// windows, light (how bright they are) and k (its scale).
import { canvas, soft, stamp } from './weather.js';
import { TAU, rand, randInt, choose } from './utils.js';

export const smooth = (k) => k * k * (3 - 2 * k);
export const lit = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

// [in shade, body, catching the light]
export const PAL = {
  steel: ['#17151d', '#2f2a35', '#61545a'], rust: ['#1c110f', '#432820', '#855038'], slate: ['#121822', '#27323f', '#566b7d'],
  office: ['#0d1424', '#1b2842', '#46638f'], teal: ['#091a24', '#11384a', '#469fb0'], stone: ['#17151f', '#332f42', '#7a7391'],
  glass: ['#090e24', '#16204c', '#5a70d0'], night: ['#0b0a1c', '#1f1a40', '#7a63c4'], gold: ['#17121c', '#382b3a', '#c2a066'],
};
export const TONES = {
  sodium: ['#ffb45a', '#ff8f3a', '#ffd9a0'], warm: ['#ffe2a8', '#ffd27a', '#fff3d6'], cool: ['#bfeaff', '#7fd6ff', '#e9fbff'],
  mixed: ['#ffe2a8', '#9fe3ff', '#ffffff', '#ffc46a'], rich: ['#fff0c4', '#ffd98a', '#b9f3ff', '#ffb3ec'],
};

const store = new Map();
export const keep = (key, make) => store.get(key) || store.set(key, make()).get(key);
export const kept = (key) => store.has(key);

/** Turn a picture into pixels now. Browsers put that off until it's first shown, then do it all at once. */
const [, speck] = canvas(1, 1);
export const develop = (img) => speck.drawImage(img, 0, 0, 1, 1);

/**
 * A new level is a lot of pictures, and painting them all in one frame made the game stutter. So
 * they're painted one at a time, with a breather after each, while the level is still out of sight.
 * `now`: paint everything at once instead, for a game that starts there.
 */
const BREATHER = 0.055; // seconds. The most there are is about two dozen, and a new level is hidden for 1.8 s
export class Easel {
  constructor(now) {
    this.now = now;
    this.rest = BREATHER; // the frame that changes level has enough to do
  }
  tick(dt) {
    this.rest -= dt;
  }
  get free() {
    return this.now || this.rest <= 0;
  }
  done(img) {
    if (this.now) return;
    develop(img);
    this.rest = BREATHER;
  }
}

/** A tile of windows, 32 x 64 units: offices, ribbon windows, or a curtain wall. */
export const panes = (style, tone) => keep(`${style}/${tone}`, () => {
  const [c, g] = canvas(32, 64, 2), cols = TONES[tone];
  const pane = (x, y, w, h, a) => {
    g.globalAlpha = a;
    g.fillStyle = choose(cols);
    g.fillRect(x, y, w, h);
  };
  if (style === 'cells') for (let y = 1; y < 64; y += 4) for (let x = 0.7; x < 32; x += 3.2) if (Math.random() < 0.46) pane(x, y, 1.9, 2.1, rand(0.3, 0.95));
  if (style === 'ribbon') for (let y = 1; y < 64; y += 4) { const a = Math.random() < 0.72 ? rand(0.35, 0.9) : 0.1; for (let x = 0; x < 32; x += 4) if (Math.random() < 0.8) pane(x, y, 3.7, 1.5, a * rand(0.6, 1)); }
  if (style === 'curtain') for (let x = 0; x < 32; x += 2) { pane(x, 0, 0.5, 64, 0.16); for (let y = 0; y < 64; y += 3.2) if (Math.random() < 0.42) pane(x + 0.5, y, 1.4, 2.7, rand(0.18, 0.8)); }
  if (style === 'slits') for (let y = 2; y < 64; y += 8) for (let x = 2; x < 32; x += 8) if (Math.random() < 0.5) pane(x, y, 4, 1.4, rand(0.5, 1));
  return c;
});

export const poly = (g, pts, fill) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
};
export const line = (g, pts, color, w = 1) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.strokeStyle = color;
  g.lineWidth = w;
  g.stroke();
};

/** A lit body: brighter toward the light on its left, windows, and its far side in shade. */
export function block(g, b, x, y, w, h, style = b.style, light = b.light) {
  const [dark, body, bright] = b.pal, q = g.createLinearGradient(x, 0, x + w, 0);
  q.addColorStop(0, bright);
  q.addColorStop(0.1, body);
  q.addColorStop(0.72, body);
  q.addColorStop(0.74, dark);
  q.addColorStop(1, dark);
  g.fillStyle = q;
  g.fillRect(x, y, w, h);
  if (style) {
    const p = g.createPattern(panes(style, b.tone), 'repeat'), s = 0.5 * b.k;
    p.setTransform?.(new DOMMatrix([s, 0, 0, s, x + rand(16) * b.k, y + 2]));
    g.fillStyle = p;
    g.globalAlpha = light;
    g.fillRect(x + 1, y + 2, w * 0.73 - 1, h - 3);
    g.globalAlpha = light * 0.5;
    g.fillRect(x + w * 0.74, y + 2, w * 0.26 - 0.6, h - 3);
    g.globalAlpha = 1;
  }
  g.fillStyle = lit(bright, 0.8);
  g.fillRect(x, y, w, 0.9);
}
/** The same, cut to a shape. */
export function shaped(g, b, pts, x, y, w, h, style, light) {
  g.save();
  poly(g, pts);
  g.clip();
  block(g, b, x, y, w, h, style, light);
  g.restore();
}
/** An upright cylinder: tanks, stacks and columns. */
export function drum(g, b, x, y, w, h, cap = 0) {
  const [dark, body, bright] = b.pal, q = g.createLinearGradient(x, 0, x + w, 0);
  [[0, body], [0.28, bright], [0.5, body], [1, dark]].forEach(([o, c]) => q.addColorStop(o, c));
  g.fillStyle = q;
  g.beginPath();
  g.moveTo(x, y + h);
  g.lineTo(x, y);
  if (cap) g.ellipse(x + w / 2, y, w / 2, cap, 0, Math.PI, TAU);
  else g.lineTo(x + w, y);
  g.lineTo(x + w, y + h);
  g.fill();
}
/** A seam of light: a neon edge up a tower, with its glow. */
export const seam = (g, pts, color, w = 1) => {
  line(g, pts, lit(color, 0.18), w * 5);
  line(g, pts, lit(color, 0.45), w * 2.2);
  line(g, pts, '#ffffff', w * 0.8);
};
export const NEON = ['#4ff0ff', '#ff5fd2', '#ffd27a', '#a98bff'];

/** Light spilling onto what's behind it, while painting. */
export function glowOn(g, x, y, r, color, a) {
  const was = g.globalCompositeOperation, k = g.globalAlpha;
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = a * k;
  stamp(g, soft(color), x, y, r);
  g.globalCompositeOperation = was;
  g.globalAlpha = k;
}

export function veil(g, S, w, h, a) {
  if (!a) return;
  g.save();
  g.globalCompositeOperation = 'source-atop';
  const q = g.createLinearGradient(0, -h, 0, 0);
  q.addColorStop(0, lit(S.air, a * 0.55));
  q.addColorStop(1, lit(S.air, Math.min(0.92, a * 1.25)));
  g.fillStyle = q;
  g.fillRect(-60, -h - 4, w + 120, h + 8);
  g.restore();
}

/** Sixteen letters of an alphabet nobody here can read. */
export const glyphs = (color) => keep(`glyphs${color}`, () => {
  const [c, g] = canvas(16 * 8, 9, 3);
  g.strokeStyle = color;
  g.lineWidth = 1.1;
  g.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const X = (k) => i * 8 + 1.5 + k * 2.4, Y = (k) => 1.4 + k * 3;
    for (let n = 0; n < 3; n++) line(g, [[X(randInt(0, 2)), Y(randInt(0, 2))], [X(randInt(0, 2)), Y(randInt(0, 2))]], color, 1.1);
    if (Math.random() < 0.5) {
      g.beginPath();
      g.arc(X(1), Y(1), 1.7, 0, TAU);
      g.stroke();
    }
  }
  return c;
});
