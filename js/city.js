// The metropolis of the mining consortium that owns this planet. You fly toward it through waves
// 40 to 50: first a lone plant on the horizon, then docks and refineries, offices, and at last the
// finance district, packed solid under the space elevator, where the eel is waiting.
//
// Nothing repeats and nothing pops in. Each of the three depths is an endless strip of city blocks,
// built just off the right edge of the screen as you get there, so the city is as dense, tall and
// wealthy as the wave you're on (`level`, 0 to 1). A block is painted once into a bitmap; what
// moves (traffic, signs, smoke, beacons) is worked out from the clock.
import { canvas, soft, stamp, billow } from './weather.js';
import { PAL, TONES, NEON, keep, lit, smooth, poly, line, block, shaped, drum, seam, glowOn, veil, glyphs, Easel } from './paint.js';
import { TAU, rand, randInt, choose, clamp, lerp, shuffle } from './utils.js';

export const CITY = { from: 40, full: 49, last: 50 };
export const cityLevel = (w) => (w < CITY.from || w > CITY.last ? 0 : clamp((w - CITY.from + 1) / (CITY.full - CITY.from + 1), 0, 1));

// How each depth is built. f: scroll factor. base: where its streets are (y). k: size of the
// buildings. tall: the tallest tower downtown. n: buildings to a block. lead: how far ahead of the
// wave it's built, since the far one takes a minute to cross the screen.
const STRIPS = [
  { name: 'far', f: 0.1, base: 442, k: 0.62, tall: 300, n: 13, lead: 0.13, res: 1.6, haze: 0.5 },
  { name: 'mid', f: 0.3, base: 476, k: 0.92, tall: 268, n: 8, lead: 0.05, res: 2, haze: 0.2 },
  { name: 'near', f: 0.55, base: 494, k: 1.05, tall: 158, n: 5, lead: 0, res: 2, haze: 0 },
];

// ---------------------------------------------------------------- buildings
//
// Each painter draws one building of size b.w x b.h standing on y = 0, and uses b.on(kind, x, y) to
// leave something live behind (see LIVE).

const mast = (g, b, x, y, h, color = '#ff4058') => {
  line(g, [[x, y], [x, y - h]], b.pal[2], 0.9);
  b.on('beacon', x, y - h, { color });
};
const INDUSTRY = {
  plant(g, b) { // a foundry hall with a saw-tooth roof, its chimneys behind
    const { w, h } = b, hall = h * 0.42;
    for (let i = 0; i < 3; i++) {
      const x = w * (0.16 + i * 0.27) + rand(-3, 3), sw = w * 0.07, sh = h * rand(0.75, 1);
      drum(g, b, x, -sh, sw, sh);
      g.fillStyle = '#c23b3b';
      for (const q of [0.03, 0.12]) g.fillRect(x, -sh * (1 - q), sw, sh * 0.045);
      b.on('smoke', x + sw / 2, -sh, { size: sw * 1.5 });
      if (i === 1) b.on('beacon', x + sw / 2, -sh - 1, { color: '#ff4058' });
    }
    block(g, b, 0, -hall, w, hall, 'slits');
    const teeth = 5, tw = w / teeth;
    for (let i = 0; i < teeth; i++) {
      poly(g, [[i * tw, -hall], [i * tw, -hall - tw * 0.55], [i * tw + tw, -hall]], b.pal[1]);
      poly(g, [[i * tw, -hall], [i * tw, -hall - tw * 0.55], [i * tw + 2, -hall - tw * 0.45], [i * tw + 2, -hall]], '#ffb45a');
    }
    const dx = w * rand(0.55, 0.75);
    glowOn(g, dx + w * 0.07, -hall * 0.25, hall * 0.9, '#ff7a2a', 0.8);
    g.fillStyle = '#ffd9a0';
    g.fillRect(dx, -hall * 0.5, w * 0.14, hall * 0.5);
  },
  refinery(g, b) { // distillation columns, a sphere of gas, a flare
    const { w, h } = b, n = 4;
    line(g, [[w * 0.93, 0], [w * 0.93, -h]], b.pal[2], 1.6);
    line(g, [[w * 0.86, 0], [w * 0.93, -h * 0.6], [w, 0]], b.pal[1], 0.9);
    b.on('flare', w * 0.93, -h);
    for (let i = 0; i < n; i++) {
      const cw = w * rand(0.09, 0.13), ch = h * rand(0.5, 0.95), x = w * (0.05 + i * 0.17);
      drum(g, b, x, -ch, cw, ch, cw * 0.45);
      for (let y = 8; y < ch; y += 11) {
        g.fillStyle = b.pal[0];
        g.fillRect(x - 2, -y, cw + 4, 1.3);
        g.fillStyle = Math.random() < 0.6 ? '#ffd9a0' : '#ff9a4a';
        g.fillRect(x + rand(cw), -y - 1.4, 1.3, 1.3);
      }
    }
    for (const y of [0.14, 0.2, 0.3]) line(g, [[0, -h * y], [w * 0.93, -h * y]], y === 0.2 ? '#8a5a3c' : b.pal[2], 1.5);
    const r = w * 0.1;
    g.save();
    g.translate(w * 0.79, -r * 1.35);
    const q = g.createRadialGradient(-r * 0.4, -r * 0.4, 0, 0, 0, r);
    q.addColorStop(0, '#d8cfd0');
    q.addColorStop(0.5, b.pal[2]);
    q.addColorStop(1, b.pal[0]);
    g.fillStyle = q;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.fill();
    g.restore();
    for (const s of [-0.7, 0.7]) line(g, [[w * 0.79 + r * s, 0], [w * 0.79 + r * s * 0.9, -r]], b.pal[2], 1);
  },
  silos(g, b) { // ore silos, fed by a covered conveyor
    const { w, h } = b, n = 5, sw = (w * 0.72) / n, top = h * 0.72;
    line(g, [[0, 0], [w * 0.3, -h * 0.98]], b.pal[2], 3.4);
    line(g, [[0, 0], [w * 0.3, -h * 0.98]], b.pal[0], 1.2);
    for (let i = 0; i < n; i++) drum(g, b, w * 0.26 + i * sw, -top, sw - 1, top, sw * 0.3);
    block(g, b, w * 0.24, -h, w * 0.75, h * 0.12, 'slits');
    for (let i = 0; i < n; i++) line(g, [[w * 0.26 + (i + 0.5) * sw, -h * 0.88], [w * 0.26 + (i + 0.5) * sw, -top - sw * 0.25]], b.pal[2], 1.6);
    b.on('belt', 0, 0, { x1: w * 0.3, y1: -h * 0.98 });
    mast(g, b, w * 0.9, -h, h * 0.16);
  },
  gantry(g, b) { // an ore dock: a crane over stacked containers
    const { w, h } = b, C = ['#b4532a', '#3f6f8f', '#8f8a3a', '#7a3a52', '#4a5a66'];
    for (let x = 0; x < w * 0.8; x += 11) for (let i = 0, n = randInt(1, 4); i < n; i++) {
      g.fillStyle = choose(C);
      g.fillRect(x, -(i + 1) * 5.4, 10.4, 5);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      for (let q = 2; q < 10; q += 2.4) g.fillRect(x + q, -(i + 1) * 5.4, 0.7, 5);
    }
    for (const x of [w * 0.3, w * 0.62]) for (const s of [-1, 1]) line(g, [[x + s * 7, 0], [x + s * 2, -h * 0.72]], b.pal[2], 1.6);
    for (let i = 0; i < 9; i++) line(g, [[(w * i) / 9, -h * 0.72], [(w * (i + 0.5)) / 9, -h * 0.8], [(w * (i + 1)) / 9, -h * 0.72]], b.pal[2], 0.8);
    line(g, [[0, -h * 0.72], [w, -h * 0.72]], b.pal[2], 2);
    line(g, [[0, -h * 0.8], [w, -h * 0.8]], b.pal[2], 1.2);
    line(g, [[w * 0.46, -h * 0.8], [w * 0.46, -h], [w, -h * 0.8]], b.pal[2], 0.8);
    line(g, [[w * 0.46, -h], [0, -h * 0.8]], b.pal[2], 0.8);
    b.on('beacon', w * 0.46, -h, { color: '#ffb23e' });
    b.on('hoist', 0, -h * 0.72, { w, drop: h * 0.45, color: choose(C) });
  },
  cooling(g, b) { // a power station's cooling tower and dome
    const { w, h } = b, cw = w * 0.56, [dark, body, bright] = b.pal, q = g.createLinearGradient(0, 0, cw, 0);
    [[0, body], [0.3, bright], [0.55, body], [1, dark]].forEach(([o, c]) => q.addColorStop(o, c));
    g.fillStyle = q;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(cw * 0.3, -h * 0.55, cw * 0.17, -h);
    g.lineTo(cw * 0.83, -h);
    g.quadraticCurveTo(cw * 0.7, -h * 0.55, cw, 0);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.beginPath();
    g.ellipse(cw / 2, -h, cw * 0.33, 2.5, 0, 0, TAU);
    g.fill();
    b.on('smoke', cw / 2, -h, { size: cw * 0.3, pale: true });
    drum(g, b, w * 0.62, -h * 0.3, w * 0.34, h * 0.3, w * 0.15);
    b.on('beacon', cw * 0.2, -h, { color: '#ff4058' });
    line(g, [[w * 0.62, -h * 0.17], [w * 0.96, -h * 0.17]], '#ffb45a', 1.2);
  },
  smelter(g, b) { // a blast furnace in its cage of pipes, metal running out
    const { w, h } = b, x = w * 0.42;
    glowOn(g, x, -h * 0.12, h * 0.55, '#ff6a1f', 0.9);
    line(g, [[w * 0.05, 0], [x, -h * 0.95]], b.pal[2], 3);
    poly(g, [[x - w * 0.13, 0], [x - w * 0.2, -h * 0.34], [x - w * 0.08, -h * 0.75], [x + w * 0.08, -h * 0.75], [x + w * 0.2, -h * 0.34], [x + w * 0.13, 0]], b.pal[1]);
    poly(g, [[x - w * 0.13, 0], [x - w * 0.2, -h * 0.34], [x - w * 0.08, -h * 0.75], [x - w * 0.02, -h * 0.75], [x - w * 0.1, -h * 0.34], [x - w * 0.06, 0]], b.pal[2]);
    for (const s of [-1, 1]) line(g, [[x + s * 3, -h * 0.75], [x + s * 5, -h * 0.98], [x + s * w * 0.26, -h * 0.98], [x + s * w * 0.26, -h * 0.2]], b.pal[2], 2.4);
    for (let y = 0.2; y < 0.8; y += 0.14) line(g, [[x - w * 0.24, -h * y], [x + w * 0.24, -h * y]], b.pal[0], 1.2);
    for (const i of [0, 1, 2]) drum(g, b, w * (0.74 + i * 0.085), -h * 0.5, w * 0.075, h * 0.5, 3);
    poly(g, [[x - 5, 0], [x - 3, -h * 0.1], [x + 3, -h * 0.1], [x + 5, 0]], '#fff0c0');
    b.on('flare', x - w * 0.02, -h, { small: true });
  },
};

const COMMERCE = {
  slab(g, b) {
    const { w, h } = b;
    block(g, b, 0, -h, w, h);
    block(g, b, w * 0.2, -h - 6, w * 0.4, 6, null);
    mast(g, b, w * 0.4, -h - 6, h * 0.1);
    if (b.sign) b.on('sign', w * 0.1, -h * 0.94, { w: w * 0.5, h: 9 });
  },
  stepped(g, b) {
    const { w, h } = b;
    [[0, 0.52], [0.13, 0.78], [0.27, 1]].forEach(([i, t]) => block(g, b, w * i, -h * t, w * (1 - 2 * i), h * t));
    mast(g, b, w / 2, -h, h * 0.13);
  },
  twin(g, b) { // two towers and the bridges between
    const { w, h } = b, t = w * 0.38;
    block(g, b, w - t, -h * 0.88, t, h * 0.88);
    for (const y of [0.4, 0.66]) {
      g.fillStyle = b.pal[1];
      g.fillRect(t, -h * y, w - 2 * t, 5);
      g.fillStyle = '#bfeaff';
      g.fillRect(t, -h * y + 1.6, w - 2 * t, 1.3);
    }
    block(g, b, 0, -h, t, h);
    b.on('beacon', t / 2, -h, { color: '#ff4058' });
    b.on('beacon', w - t / 2, -h * 0.88, { color: '#ff4058' });
  },
  pads(g, b) { // a tower with landing decks
    const { w, h } = b, t = w * 0.4, x = w * 0.3;
    block(g, b, x, -h, t, h);
    [[0.42, 1], [0.6, -1], [0.78, 1]].forEach(([y, s], i) => {
      const px = s > 0 ? x + t : x, ex = px + s * w * 0.3;
      poly(g, [[px, -h * y], [ex, -h * y], [ex, -h * y + 2], [px, -h * y + 9]], b.pal[1]);
      line(g, [[px, -h * y], [ex, -h * y]], '#ffd27a', 1);
      if (i !== 1) b.on('ship', (px + ex) / 2, -h * y, {});
    });
    mast(g, b, x + t / 2, -h, h * 0.12, '#4ff0ff');
  },
  dome(g, b) { // housing under glass, with its own weather
    const { w, h } = b, r = w / 2, dh = Math.min(h * 0.62, r * 1.1);
    block(g, b, 0, -h * 0.2, w, h * 0.2, 'ribbon');
    g.save();
    g.beginPath();
    g.ellipse(r, -h * 0.2, r * 0.94, dh, 0, Math.PI, TAU);
    g.clip();
    const q = g.createLinearGradient(0, -h * 0.2 - dh, 0, -h * 0.2);
    q.addColorStop(0, 'rgba(110,200,220,0.28)');
    q.addColorStop(1, 'rgba(60,220,170,0.55)');
    g.fillStyle = q;
    g.fillRect(0, -h, w, h);
    for (let i = 0; i < 7; i++) {
      const bw = w * rand(0.05, 0.1), bh = dh * rand(0.25, 0.75);
      block(g, b, rand(w * 0.1, w * 0.85), -h * 0.2 - bh, bw, bh, 'cells', 1);
    }
    g.strokeStyle = 'rgba(220,255,250,0.4)';
    g.lineWidth = 0.7;
    for (const k of [0.3, 0.62, 0.94]) {
      g.beginPath();
      g.ellipse(r, -h * 0.2, r * k, dh, 0, Math.PI, TAU);
      g.stroke();
    }
    for (const k of [0.35, 0.7]) line(g, [[0, -h * 0.2 - dh * k], [w, -h * 0.2 - dh * k]], 'rgba(220,255,250,0.3)', 0.6);
    g.restore();
    b.on('beacon', r, -h * 0.2 - dh, { color: '#7fffd0' });
  },
  relay(g, b) { // off-world communications
    const { w, h } = b, x = w / 2;
    block(g, b, w * 0.14, -h * 0.34, w * 0.72, h * 0.34);
    for (const s of [-1, 1]) line(g, [[x + s * w * 0.16, -h * 0.34], [x, -h]], b.pal[2], 1.2);
    for (let i = 0; i < 6; i++) { const y = 0.36 + i * 0.1, a = (w * 0.16 * (1 - y)) / 0.66; line(g, [[x - a, -h * y], [x + a, -h * (y + 0.05)], [x - a * 0.85, -h * (y + 0.1)]], b.pal[2], 0.6); }
    for (const [y, s, r] of [[0.52, -1, 9], [0.66, 1, 7], [0.8, -1, 5]]) {
      g.save();
      g.translate(x + s * 5, -h * y);
      g.rotate(s * -0.5);
      g.fillStyle = b.pal[2];
      g.beginPath();
      g.ellipse(0, 0, r * 0.35, r, 0, 0, TAU);
      g.fill();
      g.restore();
    }
    b.on('beacon', x, -h, { color: '#ff4058', fast: true });
  },
};

const FINANCE = {
  spire(g, b) { // setbacks tapering to a needle
    const { w, h } = b, c = w / 2;
    const at = (k0, k1, a, d) => shaped(g, b, [[c - (w / 2) * a, -h * k0], [c - (w / 2) * d, -h * k1], [c + (w / 2) * d, -h * k1], [c + (w / 2) * a, -h * k0]], c - (w / 2) * a, -h * k1, w * a, h * (k1 - k0));
    at(0, 0.45, 1, 0.92);
    at(0.45, 0.7, 0.74, 0.62);
    at(0.7, 0.84, 0.46, 0.3);
    poly(g, [[c - w * 0.07, -h * 0.84], [c, -h], [c + w * 0.07, -h * 0.84]], b.pal[2]);
    for (const [k, a] of [[0.45, 0.92], [0.7, 0.62], [0.84, 0.3]]) line(g, [[c - (w / 2) * a, -h * k], [c + (w / 2) * a, -h * k]], b.neon, 1.3);
    b.on('beacon', c, -h, { color: '#ffffff', fast: true });
  },
  sail(g, b) { // one straight edge, one curved like a sail
    const { w, h } = b;
    g.save();
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(w * 0.05, -h);
    g.quadraticCurveTo(w * 1.12, -h * 0.72, w, 0);
    g.closePath();
    g.clip();
    block(g, b, 0, -h, w, h, 'curtain');
    g.restore();
    const curve = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14, u = 1 - t; curve.push([u * u * w * 0.05 + 2 * u * t * w * 1.12 + t * t * w, -(u * u * h + 2 * u * t * h * 0.72)]); }
    seam(g, curve, b.neon, 0.9);
    mast(g, b, w * 0.05, -h, h * 0.08, '#ffffff');
  },
  crown(g, b) { // a ring of light held above the roof
    const { w, h } = b, x = w * 0.18, t = w * 0.64;
    block(g, b, x, -h * 0.86, t, h * 0.86);
    for (const s of [0.08, 0.5, 0.92]) line(g, [[x + t * s, -h * 0.86], [w * (0.5 + (s - 0.5) * 1.1), -h * 0.95]], b.pal[2], 1);
    seam(g, [[x + t * 0.37, 0], [x + t * 0.37, -h * 0.86]], b.neon, 0.6);
    b.on('ring', w / 2, -h * 0.96, { r: w * 0.5, color: b.neon });
  },
  split(g, b) { // two blades with light pouring out between them
    const { w, h } = b, m = w * 0.46;
    shaped(g, b, [[0, 0], [w * 0.06, -h * 0.9], [m - 1.6, -h], [m - 1.6, 0]], 0, -h, m, h);
    shaped(g, b, [[m + 1.6, 0], [m + 1.6, -h * 0.93], [w * 0.94, -h * 0.8], [w, 0]], m, -h, w - m, h);
    seam(g, [[m, 0], [m, -h * 0.95]], b.neon, 1.7);
    b.on('pulse', m, 0, { h: h * 0.95, color: b.neon });
    b.on('beacon', m - 2, -h, { color: '#ff4058' });
  },
  exchange(g, b) { // the trading houses, prices running down the front
    const { w, h } = b;
    block(g, b, 0, -h * 0.9, w, h * 0.9);
    poly(g, [[0, -h * 0.9], [w * 0.5, -h], [w, -h * 0.9]], b.pal[1]);
    line(g, [[0, -h * 0.9], [w * 0.5, -h], [w, -h * 0.9]], b.neon, 1.4);
    if (b.sign) b.on('ticker', w * 0.1, -h * 0.82, { w: w * 0.56, h: Math.min(46, h * 0.28), color: b.neon });
    b.on('beacon', w / 2, -h, { color: '#ffd27a' });
  },
  lattice(g, b) { // a glass blade in a diamond frame
    const { w, h } = b, c = w / 2, top = 0.55, X = (s, y) => c + s * (w / 2) * lerp(1, top, y);
    const edge = [[X(-1, 0), 0], [X(-1, 1), -h], [X(1, 1), -h * 0.94], [X(1, 0), 0]];
    shaped(g, b, edge, 0, -h, w, h, 'curtain');
    g.save();
    poly(g, edge);
    g.clip();
    const n = Math.max(4, Math.round(h / (w * 0.75)));
    for (let i = 0; i < n; i++) {
      const y0 = i / n, y1 = (i + 1) / n;
      line(g, [[X(-1, y0), -h * y0], [X(1, y1), -h * y1]], lit(b.pal[2], 0.95), 1.1);
      line(g, [[X(1, y0), -h * y0], [X(-1, y1), -h * y1]], lit(b.pal[2], 0.95), 1.1);
    }
    g.restore();
    line(g, [[X(-1, 1), -h], [X(1, 1), -h * 0.94]], b.neon, 1.8);
    mast(g, b, X(-1, 1) + 2, -h, h * 0.07, '#ffffff');
  },
  helix(g, b) { // floors turning as they climb
    const { w, h } = b, ph = rand(TAU), step = 5 * b.k, c = w / 2;
    for (let y = 0; y < h * 0.96; y += step) {
      const a = ph + (y / h) * 4.4, hw = (w / 2) * (0.62 + 0.3 * Math.abs(Math.cos(a))) * (1 - (0.22 * y) / h), f = 0.5 + 0.5 * Math.sin(a);
      g.fillStyle = b.pal[0];
      g.fillRect(c - hw, -y - step, hw * 2, step);
      g.fillStyle = b.pal[1];
      g.fillRect(c - hw, -y - step, hw * 2 * clamp(f, 0.12, 0.88), step);
      g.fillStyle = lit(choose(TONES[b.tone]), rand(0.35, 0.9));
      g.fillRect(c - hw + 1, -y - step + 1.2, hw * 2 * clamp(f, 0.12, 0.88) - 2, step * 0.36);
      g.fillStyle = lit(b.pal[2], 0.8);
      g.fillRect(c - hw, -y - step, 1, step);
    }
    b.on('holo', c, -h * 1.03, { r: w * 0.24, color: b.neon });
  },
  obelisk(g, b) { // black glass and gold
    const { w, h } = b, c = w / 2;
    shaped(g, b, [[0, 0], [w * 0.14, -h * 0.9], [c, -h], [w * 0.86, -h * 0.9], [w, 0]], 0, -h, w, h, 'curtain', 0.65);
    poly(g, [[w * 0.14, -h * 0.9], [c, -h], [w * 0.86, -h * 0.9]], '#ffe2a0');
    for (const s of [0.3, 0.7]) line(g, [[w * s, 0], [w * lerp(s, 0.5, 0.28), -h * 0.9]], '#ffd98a', 0.8);
    b.on('beam', c, -h, {});
  },
};
const INDUSTRY_W = { plant: 78, refinery: 74, silos: 70, gantry: 84, cooling: 66, smelter: 66 };
const COMMERCE_W = { slab: 30, stepped: 40, twin: 46, pads: 46, dome: 84, relay: 40 };
const FINANCE_W = { spire: 40, sail: 42, crown: 40, split: 36, exchange: 44, lattice: 40, helix: 34, obelisk: 32 };

/** What gets built at this level, from ore country to downtown: [painter, name, share of full height]. */
function pick(level) {
  const t = clamp(level + rand(-0.2, 0.2), 0, 1);
  if (t < 0.36) return ['I', choose(Object.keys(INDUSTRY)), rand(0.26, 0.46)];
  if (t < 0.68) return ['C', choose(Object.keys(COMMERCE)), rand(0.3, 0.62) * lerp(0.8, 1.1, t)];
  return Math.random() < 0.8 ? ['F', choose(Object.keys(FINANCE)), rand(0.58, 1)] : ['C', choose(Object.keys(COMMERCE)), rand(0.35, 0.6)];
}
const LOOK = {
  I: () => ({ pal: PAL[choose(['steel', 'rust', 'rust', 'slate'])], tone: 'sodium', style: 'slits' }),
  C: () => ({ pal: PAL[choose(['office', 'teal', 'stone', 'slate'])], tone: choose(['cool', 'mixed', 'warm']), style: choose(['cells', 'ribbon', 'ribbon']) }),
  F: () => ({ pal: PAL[choose(['glass', 'glass', 'night', 'gold', 'teal'])], tone: choose(['rich', 'cool', 'rich']), style: choose(['curtain', 'ribbon', 'curtain']) }),
};

/** One city block, `level` well off. `ruin` is what the implosion leaves of it (see Escape). */
function build(S, level, ruin) {
  const dense = smooth(level), M = 26, live = [];
  const W = lerp(70, 250, dense) * S.k * rand(0.85, 1.15), n = Math.max(1, Math.round(lerp(1, S.n, dense) * rand(0.8, 1.25)));
  const plans = [];
  for (let i = 0; i < n; i++) {
    const [set, name, share] = pick(level), kinds = { I: INDUSTRY, C: COMMERCE, F: FINANCE }[set];
    // Behind: tall ones. In front: lower, so there's always something at street level.
    const back = i < n / 2, w = { I: INDUSTRY_W, C: COMMERCE_W, F: FINANCE_W }[set][name] * S.k * rand(0.85, 1.2);
    plans.push({ paint: kinds[name], w, h: Math.max(26, S.tall * share * (back ? 1 : 0.68) * rand(0.88, 1.05)), ...LOOK[set](), back, neon: choose(NEON), set });
  }
  plans.sort((a, b) => b.back - a.back || b.h - a.h);
  const wide = Math.max(W, ...plans.map((b) => b.w)), high = Math.max(...plans.map((b) => b.h)) * 1.16 + 14;
  const [c, g] = canvas(wide + M * 2, high + 4, S.res);
  g.translate(M, high);
  g.lineJoin = 'round';
  // Lots, shared out so they overlap a little.
  const slots = [0, 0];
  const count = [plans.filter((b) => b.back).length, plans.filter((b) => !b.back).length];
  for (const b of plans) {
    const row = b.back ? 0 : 1, i = slots[row]++, x = clamp(((i + 0.5) / count[row]) * wide - b.w / 2 + rand(-8, 8), 0, wide - b.w);
    b.k = S.k;
    b.light = S.name === 'near' ? 0.62 : b.back ? 0.8 : 1;
    b.sign = S.name !== 'far' && Math.random() < 0.6;
    b.on = (kind, ex, ey, o = {}) => live.push({ kind, x: x + ex, y: ey, ph: rand(100), ...o });
    g.save();
    g.translate(x, 0);
    b.paint(g, b);
    g.restore();
    // Haze settles between the rows.
    if (b.back && slots[0] === count[0]) veil(g, S, wide, high, 0.32);
  }
  veil(g, S, wide, high, S.haze);
  // Light from the streets.
  const q = g.createLinearGradient(0, 0, 0, -64);
  q.addColorStop(0, lit(level < 0.4 ? '#ff9a3a' : '#ff7ad0', 0.2 + 0.3 * dense));
  q.addColorStop(1, 'rgba(255,140,200,0)');
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = q;
  g.fillRect(-M, -64, wide + M * 2, 68);
  if (ruin) {
    // The power's out, and it's burning.
    g.fillStyle = 'rgba(10,4,12,0.66)';
    g.fillRect(-M, -high, wide + M * 2, high + 4);
    for (let i = 0; i < 5; i++) glowOn(g, rand(wide), -rand(high * 0.8), rand(8, 26), choose(['#ff7a2a', '#ffb347', '#ff4a2a']), 0.8);
    for (let i = 0; i < 2; i++) live.push({ kind: 'smoke', x: rand(wide), y: -rand(high * 0.3, high * 0.8), size: 9, ph: rand(100) });
  }
  g.globalCompositeOperation = 'source-over';
  if (S.name === 'far') live.splice(0, live.length, ...shuffle(live.filter((e) => /beacon|smoke|flare|beam|ring/.test(e.kind))).slice(0, 5));
  if (ruin) live.splice(0, live.length, ...live.filter((e) => /smoke|flare/.test(e.kind)));
  return { canvas: c, w: wide, m: M, high, live, cw: c.width / S.res, ch: c.height / S.res, wait: rand(4, 60), sunk: 0, lean: rand(-1, 1) };
}
// ---------------------------------------------------------------- signs

const LIVE = {
  beacon(ctx, e, t) {
    const k = (t * (e.fast ? 1.1 : 0.55) + e.ph) % 1;
    if (k > 0.3) return;
    ctx.globalAlpha *= 1 - k / 0.3;
    stamp(ctx, soft(e.color), e.x, e.y, 6);
  },
  smoke(ctx, e, t) {
    const a = ctx.globalAlpha, img = e.pale ? billow('#cfc6e0', '#8a80a8', Math.floor(e.ph) % 4) : billow('#7a6a78', '#3a303c', Math.floor(e.ph) % 4);
    for (let i = 0; i < 5; i++) {
      const k = (t * 0.07 + e.ph + i / 5) % 1;
      ctx.globalAlpha = a * 0.42 * Math.min(1, k * 6) * (1 - k);
      stamp(ctx, img, e.x + k * k * 46, e.y - k * 52, e.size * (0.7 + k * 2.3));
    }
  },
  flare(ctx, e, t) {
    const s = (e.small ? 5 : 8) * (0.85 + 0.25 * Math.sin(t * 17 + e.ph) + 0.12 * Math.sin(t * 41));
    ctx.globalCompositeOperation = 'lighter';
    stamp(ctx, soft('#ff7a2a'), e.x + 1.5, e.y - s * 0.7, s * 2.2);
    stamp(ctx, soft('#ffe2a0'), e.x + 0.6, e.y - s * 0.4, s * 0.8);
  },
  belt(ctx, e, t) {
    ctx.fillStyle = '#ffc46a';
    for (let i = 0; i < 9; i++) {
      const k = (t * 0.09 + e.ph + i / 9) % 1;
      ctx.fillRect(lerp(e.x, e.x1, k) - 0.8, lerp(e.y, e.y1, k) - 1.4, 1.7, 1.5);
    }
  },
  hoist(ctx, e, t) {
    const k = 0.5 - 0.5 * Math.cos(t * 0.22 + e.ph), d = 0.5 - 0.5 * Math.cos(t * 0.66 + e.ph), x = e.x + e.w * (0.12 + 0.76 * k), y = e.y + 3 + e.drop * d;
    ctx.strokeStyle = '#9d8bb4';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x, e.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = e.color;
    ctx.fillRect(x - 5.5, y, 11, 5);
    ctx.fillStyle = '#fff3d0';
    ctx.fillRect(x - 1.5, e.y - 2, 3, 2.4);
  },
  sign(ctx, e, t) {
    const color = (e.color ||= choose(NEON)), n = Math.max(2, Math.floor(e.w / 7)), from = Math.floor(t * 0.8 + e.ph);
    ctx.globalAlpha *= 0.85 + 0.15 * Math.sin(t * 9 + e.ph);
    for (let i = 0; i < n; i++) ctx.drawImage(glyphs(color), ((from + i * 5) % 16) * 24, 0, 24, 27, e.x + i * 7, e.y, 7, 8);
  },
  ticker(ctx, e, t) { // the price of ore
    const a = ctx.globalAlpha, n = Math.floor(e.w / 3), at = t * 1.6 + e.ph * 10, from = Math.floor(at);
    ctx.globalAlpha = a * 0.75;
    ctx.fillStyle = '#060a18';
    ctx.fillRect(e.x, e.y, e.w, e.h);
    ctx.globalAlpha = a;
    const price = (i) => 0.5 + 0.24 * Math.sin(i * 0.31) + 0.17 * Math.sin(i * 0.83 + 1) + 0.07 * Math.sin(i * 2.3);
    for (const up of [0, 1]) {
      ctx.fillStyle = up ? '#4dffb0' : '#ff5a7a';
      for (let i = 0; i < n; i++) {
        const p0 = price(from + i), p1 = price(from + i + 1);
        if (p1 >= p0 !== !!up) continue;
        const x = e.x + (i - (at - from)) * 3 + 2, y = e.y + e.h * (1 - Math.max(p0, p1));
        if (x > e.x && x < e.x + e.w - 2) ctx.fillRect(x, y, 1.9, Math.max(1.2, Math.abs(p1 - p0) * e.h));
      }
    }
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 0.8;
    ctx.strokeRect(e.x, e.y, e.w, e.h);
  },
  holo(ctx, e, t) { // a planet for sale, turning over the roof
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= 0.6 + 0.15 * Math.sin(t * 23 + e.ph);
    stamp(ctx, soft(e.color), e.x, e.y - e.r, e.r * 2.4);
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(e.x, e.y - e.r, Math.abs(Math.cos(t * 0.8 + e.ph + (i * Math.PI) / 3)) * e.r, e.r, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(e.x, e.y - e.r, e.r * 1.7, e.r * 0.4, -0.3, 0, TAU);
    ctx.stroke();
  },
  ring(ctx, e, t) {
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(e.x, e.y, e.r, e.r * 0.26, 0, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 5; i++) {
      const a = t * 0.9 + (i / 5) * TAU + e.ph;
      ctx.fillRect(e.x + Math.cos(a) * e.r - 1, e.y + Math.sin(a) * e.r * 0.26 - 1, 2, 2);
    }
  },
  pulse(ctx, e, t) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      const k = (t * 0.32 + e.ph + i / 2) % 1;
      ctx.globalAlpha *= 0.9;
      stamp(ctx, soft(e.color), e.x, e.y - e.h * k, 7);
    }
  },
  beam(ctx, e, t) { // a searchlight on the clouds
    const a = -Math.PI / 2 + 0.6 * Math.sin(t * 0.21 + e.ph), L = 210;
    ctx.globalCompositeOperation = 'lighter';
    const q = ctx.createLinearGradient(e.x, e.y, e.x + Math.cos(a) * L, e.y + Math.sin(a) * L);
    q.addColorStop(0, 'rgba(207,232,255,0.2)');
    q.addColorStop(1, 'rgba(207,232,255,0)');
    ctx.fillStyle = q;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(e.x + Math.cos(a - 0.05) * L, e.y + Math.sin(a - 0.05) * L);
    ctx.lineTo(e.x + Math.cos(a + 0.05) * L, e.y + Math.sin(a + 0.05) * L);
    ctx.fill();
  },
  ship(ctx, e, t) { // comes in, sits a while, leaves
    const k = (t * 0.035 + e.ph) % 1, away = k < 0.2 ? 1 - k / 0.2 : k > 0.75 ? (k - 0.75) / 0.25 : 0, up = away * away;
    const x = e.x + (k < 0.5 ? up * 60 : -up * 80), y = e.y - 3 - up * 54;
    ctx.globalAlpha *= 1 - away * 0.6;
    ctx.fillStyle = '#8fa6c8';
    ctx.beginPath();
    ctx.ellipse(x, y, 6.5, 2.2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffe2a0';
    ctx.fillRect(x - 3, y - 1, 5, 1);
    if (away > 0) stamp(ctx, soft('#7fd6ff'), x, y + 3.5, 5);
  },
};

// ---------------------------------------------------------------- traffic

// Lanes in the sky, by depth: [height, speed, vehicles when it's full, level it opens at].
const LANES = [
  [[196, 24, 26, 0.55], [246, -30, 30, 0.3], [288, 26, 30, 0.42], [330, -22, 26, 0.7]],
  [[168, -64, 15, 0.62], [226, 70, 19, 0.36], [300, -78, 20, 0.2], [366, 66, 20, 0.48], [408, -58, 16, 0.3]],
];
const HEADS = { '-1': ['#fff3d6', '#bfeaff'], 1: ['#ff4a5e', '#ff8f5a'] }; // toward you: headlights. Away: tail lights
const hash = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** Close enough to have a shape: an ore barge, a bus and a director's launch. */
const HULLS = [
  (g) => { poly(g, [[0, 3], [5, 0], [36, 0], [40, 4], [38, 9], [3, 9]], '#3a3038'); g.fillStyle = '#b4532a'; for (let i = 0; i < 3; i++) g.fillRect(9 + i * 9, -3.4, 8, 4.4); g.fillStyle = '#ffc46a'; g.fillRect(1.5, 4, 3, 1.6); for (let i = 0; i < 7; i++) g.fillRect(8 + i * 4.2, 6.6, 1.3, 1.1); },
  (g) => { poly(g, [[0, 4], [4, 0], [26, 0], [29, 3], [28, 7], [2, 7]], '#223252'); g.fillStyle = '#ffe9b8'; for (let i = 0; i < 6; i++) g.fillRect(6 + i * 3.4, 1.6, 2.4, 2); g.fillStyle = '#4ff0ff'; g.fillRect(3, 6, 23, 0.8); },
  (g) => { poly(g, [[0, 4], [9, 0.6], [19, 1], [24, 4], [17, 6], [4, 6]], '#191627'); g.fillStyle = '#ffd98a'; g.fillRect(3, 4.4, 18, 0.8); g.fillStyle = '#ff9ae6'; poly(g, [[8, 2.6], [11, 1.2], [16, 1.4], [18, 2.8]], '#b9f3ff'); },
];
const hull = (i, dir) => keep(`hull${i}${dir}`, () => {
  const [c, g] = canvas(44, 16, 3);
  if (dir > 0) g.setTransform(-3, 0, 0, 3, 132, 0);
  g.translate(1, 5);
  HULLS[i](g);
  return c;
});

// ---------------------------------------------------------------- the city

export class City {
  constructor() {
    this.t = 0;
    this.strips = STRIPS.map((S) => ({ ...S, air: '#3b2a66', items: [], edge: null }));
    this.clear();
  }

  clear() {
    this.level = this.want = 0;
    this.ruin = false;
    this.elevator = null;
    for (const s of this.strips) {
      s.items = [];
      s.edge = null;
      s.start = 0;
    }
  }

  /**
   * `fresh`: jump straight there (a new game, a test link, or coming back up to it) with it all standing.
   * `now`: and have it painted already, because you can see it.
   */
  setWave(level, fresh, ruin = false, now = false) {
    if (fresh) this.clear();
    this.easel = new Easel(now);
    this.want = level;
    this.ruin = ruin;
    if (!fresh) return;
    this.level = level;
    this.jump = level > 0;
  }

  get on() {
    return this.level > 0.02;
  }

  /** `air`: the colour distance takes on. */
  tick(dt, bg, scroll) {
    this.t += dt;
    this.level += (this.want - this.level) * Math.min(1, dt * 0.09);
    if (this.level < 0.02 && !this.want) return;
    const { W } = bg, { easel } = this;
    let short = false;
    easel.tick(dt);
    for (const s of this.strips) {
      const left = scroll * s.f, right = left + W + 40;
      if (s.edge === null || (s.edge < left - 400 && !this.jump)) {
        // It comes in from the right. After a jump it's all there already.
        s.edge = this.jump ? left - 120 : right + rand(20, 160);
        s.start = s.edge;
      }
      s.items = s.items.filter((b) => b.x + b.w + 90 > left);
      while (s.edge < right && easel.free) {
        const L = clamp(this.level + s.lead, 0, 1), b = build(s, L, this.ruin);
        b.x = s.edge;
        s.items.push(b);
        s.edge += b.w + lerp(420, -44, Math.min(1, smooth(L) * 1.25)) * s.k * rand(0.7, 1.25);
        easel.done(b.canvas);
      }
      short ||= s.edge < right;
      if (this.ruin) for (const b of s.items) if ((b.wait -= dt) < 0 && b.sunk < 1.2) b.sunk += dt * 0.09;
    }
    easel.now = false;
    if (!short) this.jump = false; // it's all standing
    // The space elevator, for the last stretch.
    if (this.level > 0.72 && !this.ruin && !this.elevator) this.elevator = { x: scroll * 0.03 + (this.level > 0.95 ? W * 0.6 : W + 150) };
  }

  /** Behind the mesas (`depth` 0) or in front of them (1): blocks, then what flies over them. */
  draw(ctx, bg, scroll, depth) {
    if (!this.on && !this.strips.some((s) => s.items.length)) return;
    const a = ctx.globalAlpha;
    if (depth === 0) {
      this.drawGlow(ctx, bg, a);
      this.drawElevator(ctx, bg, scroll, a);
      this.drawStrip(ctx, bg, scroll, this.strips[0], a);
      if (!this.ruin) this.drawLanes(ctx, bg, scroll, 0, a);
    } else {
      this.drawStrip(ctx, bg, scroll, this.strips[1], a);
      if (!this.ruin) {
        this.drawMaglev(ctx, bg, scroll, a);
        this.drawLanes(ctx, bg, scroll, 1, a);
        this.drawBarges(ctx, bg, scroll, a);
      }
      this.drawStrip(ctx, bg, scroll, this.strips[2], a);
    }
    ctx.globalAlpha = a;
  }

  drawStrip(ctx, bg, scroll, s, a) {
    const px = bg.scale, left = scroll * s.f;
    for (const b of s.items) {
      const x = Math.round((b.x - left) * px) / px;
      if (x > bg.W + b.m || x + b.w < -b.m) continue;
      ctx.save();
      ctx.translate(x, s.base);
      if (b.sunk > 0) { // the ground has gone from under it
        const k = b.sunk * b.sunk;
        ctx.globalAlpha = a * 0.6;
        ctx.globalCompositeOperation = 'lighter';
        stamp(ctx, soft('#ff7a3a'), b.w / 2, -4, Math.min(95, b.w * 0.5) * Math.min(1, 0.3 + b.sunk * 2));
        ctx.globalAlpha = a;
        ctx.globalCompositeOperation = 'source-over';
        ctx.translate(b.w / 2, k * b.high);
        ctx.rotate(b.lean * 0.22 * k);
        ctx.translate(-b.w / 2, 0);
      }
      ctx.drawImage(b.canvas, -b.m, -b.high, b.cw, b.ch);
      for (const e of b.live) {
        ctx.save();
        ctx.globalAlpha = a;
        LIVE[e.kind](ctx, e, this.t);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  /** The sky over a city is never dark. */
  drawGlow(ctx, bg, a) {
    const { W } = bg, k = smooth(this.level);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * k * (this.ruin ? 0.5 : 0.42);
    const img = soft(this.ruin ? '#ff5a2a' : '#c04fd0');
    ctx.drawImage(img, -W * 0.1, 210, W * 1.2, 460);
    ctx.globalAlpha = a * k * 0.3;
    ctx.drawImage(soft(this.ruin ? '#ffb347' : '#ffb45a'), W * 0.1, 320, W * 0.9, 240);
    ctx.restore();
  }

  drawLanes(ctx, bg, scroll, depth, a) {
    const { W } = bg, s = this.strips[depth], span = W + 120, from = s.start - scroll * s.f;
    LANES[depth].forEach(([y, v, n, opens], l) => {
      const k = clamp((this.level - opens) * 3.2, 0, 1);
      if (k <= 0) return;
      const dir = Math.sign(v), cols = HEADS[dir], size = depth ? 1.7 : 1.05, tail = depth ? 11 : 5;
      for (let c = 0; c < 2; c++) {
        for (const body of [0, 1]) {
          ctx.globalAlpha = a * (body ? 0.95 : 0.3);
          ctx.fillStyle = cols[c];
          for (let i = c; i < n * k; i += 2) {
            const h = hash(i + l * 40 + depth * 200), x = ((((h * span * 7 + v * (0.85 + h * 0.3) * this.t - scroll * s.f) % span) + span) % span) - 60;
            if (x < from) continue;
            const yy = y + (hash(i * 3 + l) - 0.5) * 9 + 3 * Math.sin(this.t * 0.4 + i);
            if (body) ctx.fillRect(x, yy, size * 1.7, size);
            else ctx.fillRect(dir > 0 ? x - tail : x + size, yy + size * 0.2, tail, size * 0.6);
          }
        }
      }
    });
    ctx.globalAlpha = a;
  }

  /** Bigger craft, close by. Ore barges to begin with, then buses, then directors' launches. */
  drawBarges(ctx, bg, scroll, a) {
    const { W } = bg, span = W + 700, n = Math.round(lerp(1, 7, this.level));
    ctx.globalAlpha = a * 0.92;
    for (let i = 0; i < n; i++) {
      const h = hash(i + 900), dir = i % 2 ? 1 : -1, v = dir * (34 + h * 40), x = ((((h * span * 5 + v * this.t - scroll * 0.4) % span) + span) % span) - 200;
      if (x > W + 50 || x < -60) continue;
      const kind = clamp(Math.floor(this.level * 2.6 + hash(i * 7) * 1.2 - 0.5), 0, 2);
      ctx.drawImage(hull(kind, dir), x, 268 + hash(i * 11) * 150 + 4 * Math.sin(this.t * 0.7 + i), 44, 16);
    }
    ctx.globalAlpha = a;
  }

  /** An elevated line through town, and the trains on it. */
  drawMaglev(ctx, bg, scroll, a) {
    const k = clamp((this.level - 0.34) * 5, 0, 1);
    if (k <= 0) {
      this.track = null;
      return;
    }
    this.track ??= this.level > 0.6 ? scroll * 0.3 - 500 : scroll * 0.3 + bg.W + 30;
    const x0 = Math.max(-20, this.track - scroll * 0.3), W = bg.W, y = 432;
    if (x0 > W) return;
    ctx.globalAlpha = a;
    ctx.fillStyle = '#141326';
    for (let i = Math.ceil((scroll * 0.3 + x0) / 96); i * 96 - scroll * 0.3 < W + 20; i++) ctx.fillRect(i * 96 - scroll * 0.3 - 2.5, y, 5, 50);
    ctx.fillStyle = '#2b2a4a';
    ctx.fillRect(x0, y, W - x0 + 5, 4.5);
    ctx.fillStyle = '#5fe6ff';
    ctx.globalAlpha = a * 0.7;
    ctx.fillRect(x0, y + 4.5, W - x0 + 5, 1);
    for (const [dir, every, off] of [[-1, 11, 0], [1, 14.5, 6]]) {
      const u = ((this.t + off) % every) / every, L = 150, x = dir < 0 ? lerp(W * 1.9, -W * 0.5 - L, u) : lerp(-W * 0.8 - L, W * 1.6, u);
      if (x > W || x + L < x0) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#26345c';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 9, y - 8);
      ctx.lineTo(x + L - 9, y - 8);
      ctx.lineTo(x + L, y);
      ctx.fill();
      ctx.fillStyle = '#fff0c4';
      for (let i = 0; i < 17; i++) ctx.fillRect(x + 12 + i * 7.5, y - 6, 5.2, 2.2);
      stamp(ctx, soft('#cfeaff'), dir < 0 ? x : x + L, y - 3, 12);
    }
    ctx.globalAlpha = a;
  }

  /** Headquarters, and the cable from its roof to orbit with the climbers on it. */
  drawElevator(ctx, bg, scroll, a) {
    if (!this.elevator || this.ruin) return;
    const x = this.elevator.x - scroll * 0.03, [img, w, h] = headquarters();
    if (x < -160 || x > bg.W + 160) return;
    const top = 442 - h + 6;
    ctx.globalAlpha = a;
    ctx.strokeStyle = 'rgba(190,225,255,0.28)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, -10);
    ctx.stroke();
    ctx.strokeStyle = '#e6f6ff';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const up = i % 2, k = (this.t * 0.028 + i / 6) % 1, y = lerp(up ? top : -10, up ? -10 : top, k);
      ctx.fillStyle = '#232a48';
      ctx.fillRect(x - 4, y - 7, 8, 14);
      ctx.fillStyle = up ? '#ffd27a' : '#7fe9ff';
      ctx.fillRect(x - 2.6, y - 4.5, 5.2, 2);
      ctx.fillRect(x - 2.6, y + 1.5, 5.2, 2);
      stamp(ctx, soft(up ? '#ffb45a' : '#4fd8ff'), x, y, 13);
    }
    ctx.drawImage(img, x - w / 2, 442 - h, w, h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * (0.55 + 0.25 * Math.sin(this.t * 1.4));
    stamp(ctx, soft('#ffe2a0'), x, top + 4, 34);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = a;
  }
}

/** The consortium's headquarters: three fins of black glass and gold, the biggest thing on the planet. */
const headquarters = () => keep('hq', () => {
  const w = 190, h = 352, [c, g] = canvas(w, h, 2);
  g.translate(w / 2, h);
  const b = { pal: PAL.glass, tone: 'rich', style: 'curtain', light: 0.75, k: 0.6, on() {} };
  for (const [s, ww, hh, pal] of [[-1, 74, 236, PAL.night], [1, 74, 262, PAL.night], [0, 58, 346, PAL.glass]]) {
    b.pal = pal;
    const pts = [];
    for (let i = 0; i <= 12; i++) { const k = i / 12; pts.push([s * 38 * (1 - k) ** 1.6 - (ww / 2) * (0.24 + 0.76 * (1 - k) ** 1.5), -hh * k]); }
    for (let i = 12; i >= 0; i--) { const k = i / 12; pts.push([s * 38 * (1 - k) ** 1.6 + (ww / 2) * (0.24 + 0.76 * (1 - k) ** 1.5), -hh * k]); }
    shaped(g, b, pts, s * 38 - ww / 2 - 8, -hh, ww + 16, hh);
    seam(g, pts.slice(0, 13), s ? '#ffcf7a' : '#7fe9ff', 0.7);
    seam(g, pts.slice(13), s ? '#ffcf7a' : '#7fe9ff', 0.7);
  }
  for (const [y, r] of [[-120, 58], [-205, 38], [-290, 22]]) {
    g.strokeStyle = 'rgba(255,220,150,0.95)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(0, y, r, r * 0.2, 0, 0, TAU);
    g.stroke();
  }
  veil(g, { air: '#3b2a66' }, 100, h, 0.2);
  return [c, w, h];
});
