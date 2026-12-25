// Mining operations on the flat tops of the mesas. Somebody else is after this planet's minerals:
// drill rigs and smelters move in wherever the crust is breaking open (rising mountains and
// volcanoes, see weather.js), and laser cutters and bucket-wheel excavators wherever there are
// crystals. Like the weather, they're only for show.
//
// A site is a row of machines on one mesa. What doesn't move is painted once into a canvas; the
// rest is worked out from the clock, so there's nothing to simulate.
import { canvas, soft, stamp, unlocked, FLOW, REVEAL, SIGHTS } from './weather.js';
import { DECORS } from './decor.js';
import { TAU, clamp, rand, choose, shuffle } from './utils.js';

const FACTOR = 0.26;          // the mesas' scroll factor
const TALL = 112;             // room above the mesa's top
const STEEL = '#3d3150', DARK = '#1d1428', EDGE = '#9d8bb4', LAMP = '#ffd98a', HAZARD = '#ffb03a';
const LAVA = ['#ff8a2e', '#ffd27a', '#ff4a1f'];
const GEMS = ['#3fe6ff', '#ff7ad9', '#a98bff'];

const poly = (g, pts, fill, edge = EDGE, lw = 0.8) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (!edge) return;
  g.strokeStyle = edge;
  g.lineWidth = lw;
  g.stroke();
};
const box = (g, x, y, w, h, fill = STEEL, edge = EDGE) => poly(g, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, edge);
const line = (g, pts, color = EDGE, lw = 1) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.stroke();
};
const dot = (g, x, y, r, color) => {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
};

/** A braced girder from one point to another, `w0` wide at the start and `w1` at the end. */
function truss(g, x0, y0, x1, y1, w0, w1, bays) {
  const d = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / d, ny = (x1 - x0) / d;
  const at = (k, s) => [x0 + (x1 - x0) * k + nx * s * (w0 + (w1 - w0) * k), y0 + (y1 - y0) * k + ny * s * (w0 + (w1 - w0) * k)];
  line(g, [at(0, -1), at(1, -1)], EDGE, 1.3);
  line(g, [at(0, 1), at(1, 1)], EDGE, 1.3);
  for (let i = 0; i < bays; i++) {
    line(g, [at(i / bays, -1), at((i + 1) / bays, 1)], '#74638c', 0.7);
    line(g, [at(i / bays, 1), at((i + 1) / bays, -1)], '#74638c', 0.7);
    line(g, [at((i + 1) / bays, -1), at((i + 1) / bays, 1)], '#74638c', 0.7);
  }
}

/** Light, laid over what's there. */
function glow(ctx, x, y, r, color, a) {
  const k = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = k * a;
  stamp(ctx, soft(color), x, y, r);
  ctx.globalAlpha = k;
  ctx.globalCompositeOperation = 'source-over';
}

/** Smoke or steam from a chimney: every puff's place follows from the time. */
function plume(ctx, x, y, t, color, { n = 7, high = 46, wide = 11, a = 0.3, drift = -26 }) {
  const k = ctx.globalAlpha, img = soft(color);
  for (let i = 0; i < n; i++) {
    const p = (t * 0.19 + i / n) % 1;
    ctx.globalAlpha = k * a * Math.sin(Math.PI * Math.min(1, p * 1.05)) ** 0.7;
    stamp(ctx, img, x + drift * p * p + Math.sin(i * 7 + t * 0.6) * 3 * p, y - high * p, 3 + wide * p);
  }
  ctx.globalAlpha = k;
}

/** A red lamp on a mast, winking. */
const beacon = (ctx, x, y, t) => {
  if ((t * 0.8) % 1 > 0.35) return;
  dot(ctx, x, y, 1.4, '#ff5a4a');
  glow(ctx, x, y, 11, '#ff3a2a', 0.7);
};

// ------------------------------------------------------------------ machines
// Each is `w` wide with its foot at (0, 0). `still` paints what never moves, `live` the rest.

const MACHINES = {
  // A drill rig over an open fissure.
  rig: {
    w: 62,
    still(g) {
      poly(g, [[-26, 0], [-22, -7], [22, -7], [26, 0]], STEEL);
      truss(g, -15, -7, -4, -80, 2, 1.2, 9);
      truss(g, 15, -7, 4, -80, 2, 1.2, 9);
      for (let i = 1; i < 6; i++) {
        const k = i / 6, w = 15 - 11 * k;
        line(g, [[-w, -7 - 73 * k], [w, -7 - 73 * k]], EDGE, 0.8);
        line(g, [[-w, -7 - 73 * k], [15 - 11 * (k - 1 / 6), -7 - 73 * (k - 1 / 6)]], '#74638c', 0.7);
      }
      box(g, -7, -85, 14, 5);
      box(g, 15, -20, 15, 13);
      box(g, 18, -17, 4, 4, LAMP, null);
      box(g, 24, -17, 4, 4, LAMP, null);
      line(g, [[-24, -7], [-24, -46]], EDGE, 1.6); // flare stack
    },
    live(ctx, t, s) {
      // The travelling block winds the string up, then lets it drop.
      const p = (t * 0.16 + s) % 1, y = -72 + 46 * (p < 0.7 ? p / 0.7 : 1 - (p - 0.7) / 0.3);
      line(ctx, [[0, -80], [0, y]], '#c9bcd8', 0.8);
      box(ctx, -3.4, y, 6.8, 6, HAZARD, DARK);
      line(ctx, [[0, y + 6], [0, -5]], '#e8def2', 1.6);
      for (let i = 0; i < 4; i++) {
        const q = -8 - ((t * 26 + i * 16) % 60);
        if (q > y + 7) line(ctx, [[-1.6, q], [1.6, q - 1.6]], '#6a5a80', 1);
      }
      const heat = 0.75 + 0.25 * Math.sin(t * 5 + s * 9);
      glow(ctx, 0, -4, 30 * heat, LAVA[0], 0.8);
      line(ctx, [[-10, -2], [-4, -3.4], [2, -1.6], [10, -3]], LAVA[1], 1.8);
      // Burning off the gas.
      const f = 9 + 3 * Math.sin(t * 13 + s * 7) + 2 * Math.sin(t * 29);
      poly(ctx, [[-26, -46], [-27.5 - f * 0.25, -46 - f * 0.55], [-25 - f * 0.45, -46 - f * 1.2], [-21.5, -46 - f * 0.5], [-22, -46]], LAVA[0], null);
      poly(ctx, [[-25.2, -46], [-25, -46 - f * 0.65], [-22.8, -46]], LAVA[1], null);
      glow(ctx, -24, -52, 22, LAVA[0], 0.55);
      beacon(ctx, 0, -86, t + s);
      plume(ctx, 7, -4, t + s * 5, '#d9b8a8', { n: 5, high: 30, wide: 9, a: 0.2 });
    },
  },
  // Melts what the rigs bring up.
  smelter: {
    w: 74,
    still(g) {
      box(g, -34, -30, 40, 30);
      poly(g, [[-36, -30], [-24, -40], [-14, -30], [-4, -40], [8, -30]], DARK);
      box(g, 6, -22, 26, 22, '#33284a');
      for (const x of [-27, -11]) {
        poly(g, [[x - 3.6, -32], [x - 2.4, -66], [x + 2.4, -66], [x + 3.6, -32]], STEEL);
        box(g, x - 3.2, -62, 6.4, 2.6, '#c25a3a', null);
      }
      for (let i = 0; i < 4; i++) box(g, -31 + i * 9.4, -25, 5, 5, i % 3 ? LAMP : '#7a5a3a', null);
      line(g, [[32, -18], [37, -18], [37, 0]], EDGE, 2.2);
      line(g, [[8, -26], [26, -26], [26, -22]], EDGE, 1.6);
    },
    live(ctx, t, s) {
      for (const [i, x] of [-27, -11].entries()) {
        plume(ctx, x, -67, t + s * 7 + i * 3, '#6b5566', { n: 8, high: 56, wide: 15, a: 0.36 });
        glow(ctx, x, -66, 8, LAVA[0], 0.35 + 0.15 * Math.sin(t * 7 + i));
      }
      // The furnace door, and every few seconds a pour.
      const p = (t * 0.17 + s) % 1, pour = p < 0.42 ? Math.sin((Math.PI * p) / 0.42) : 0;
      poly(ctx, [[-22, 0], [-22, -14], [-6, -14], [-6, 0]], pour > 0.1 ? LAVA[1] : '#8a3318', LAVA[0]);
      glow(ctx, -14, -8, 16 + 24 * pour, LAVA[0], 0.4 + 0.6 * pour);
      ctx.save();
      ctx.translate(19, -16);
      ctx.rotate(-1.15 * pour);
      poly(ctx, [[-6, -5], [6, -5], [4.4, 5], [-4.4, 5]], DARK);
      line(ctx, [[-5, -4], [5, -4]], LAVA[1], 1.8);
      ctx.restore();
      if (pour > 0.45) {
        line(ctx, [[14, -14], [12.6, -8], [12.2, -1]], LAVA[1], 2.2);
        glow(ctx, 12.5, -3, 17, LAVA[1], pour);
        for (let i = 0; i < 6; i++) {
          const q = (t * 1.9 + i / 6) % 1, a = -0.5 - i * 0.42;
          dot(ctx, 12.4 + Math.cos(a) * 19 * q, -2 + Math.sin(a) * 19 * q + 16 * q * q, 0.9, LAVA[1]);
        }
      }
    },
  },
  // The way down: cages on a cable over a pair of turning wheels.
  headframe: {
    w: 66,
    still(g) {
      truss(g, -10, 0, -5, -62, 2, 1.4, 8);
      truss(g, 10, 0, 5, -62, 2, 1.4, 8);
      truss(g, 28, 0, 6, -58, 1.8, 1.4, 8);
      box(g, -11, -65, 22, 4);
      poly(g, [[14, 0], [14, -15], [22, -21], [33, -15], [33, 0]], STEEL);
      box(g, 18, -10, 5, 5, LAMP, null);
      box(g, 26, -10, 4, 10, DARK);
      box(g, -30, -13, 15, 13);
      box(g, -27, -10, 4, 4, LAMP, null);
      line(g, [[-19, -13], [-19, -24]], EDGE, 1.2);
    },
    live(ctx, t, s) {
      const a = 3.4 * Math.sin(t * 0.55 + s * 6) * 3; // one way, then the other
      line(ctx, [[-1, -70], [24, -17]], '#c9bcd8', 0.7);
      for (const x of [-6, 5]) {
        ctx.strokeStyle = EDGE;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(x, -70, 6.4, 0, TAU);
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          const q = a + (i * Math.PI) / 3;
          line(ctx, [[x - Math.cos(q) * 6, -70 - Math.sin(q) * 6], [x + Math.cos(q) * 6, -70 + Math.sin(q) * 6]], '#8573a0', 0.8);
        }
      }
      const y = -32 + 25 * Math.sin(t * 0.55 + s * 6);
      line(ctx, [[-1, -64], [-1, y]], '#c9bcd8', 0.7);
      box(ctx, -4.4, y, 7, 9, HAZARD, DARK);
      dot(ctx, -1, y + 4.5, 1.5, '#fff3c8');
      beacon(ctx, 0, -78, t + s);
      plume(ctx, -19, -25, t + s * 4, '#cfc3dc', { n: 4, high: 24, wide: 6, a: 0.22 });
    },
  },
  // A bucket-wheel excavator, eating its way through a crystal seam.
  wheel: {
    w: 116,
    still(g) {
      for (const x of [-4, 22]) {
        poly(g, [[x - 11, -1], [x - 9, -7], [x + 9, -7], [x + 11, -1], [x + 8, 0], [x - 8, 0]], DARK);
        for (let i = -2; i < 3; i++) dot(g, x + i * 4, -3, 1.6, '#74638c');
      }
      poly(g, [[-10, -7], [-6, -17], [26, -17], [30, -7]], STEEL);
      box(g, 0, -29, 22, 12);
      box(g, 3, -26, 5, 5, LAMP, null);
      box(g, 11, -26, 5, 5, LAMP, null);
      truss(g, 9, -28, 11, -58, 3, 1.4, 5);
      truss(g, 20, -26, 48, -34, 2.6, 1.6, 6);
      box(g, 44, -33, 11, 13, '#544468');
      line(g, [[11, -58], [48, -35]], '#c9bcd8', 0.8);
    },
    live(ctx, t, s, site) {
      // The boom noses up and down the face as it cuts.
      const lift = Math.sin(t * 0.32 + s * 6) * 0.13, L = 47, a = Math.PI + 0.1 + lift, hx = 2 + Math.cos(a) * L, hy = -24 + Math.sin(a) * L * -1;
      line(ctx, [[11, -58], [hx + 8, hy - 2]], '#c9bcd8', 0.8);
      truss(ctx, 2, -24, hx, hy, 3, 1.8, 7);
      for (let i = 0; i < 6; i++) {
        const k = (t * 0.4 + i / 6) % 1;
        dot(ctx, hx + (2 - hx) * k, hy + (-24 - hy) * k - 4, 1.7, site.ore[i % site.ore.length]);
      }
      const spin = t * 1.5;
      ctx.strokeStyle = EDGE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx, hy, 10.5, 0, TAU);
      ctx.fillStyle = 'rgba(29,20,40,0.8)';
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 9; i++) {
        const q = spin + (i * TAU) / 9, c = Math.cos(q), n = Math.sin(q);
        poly(ctx, [[hx + c * 10.5, hy + n * 10.5], [hx + c * 15.5 - n * 1, hy + n * 15.5 + c * 1], [hx + c * 14.5 + n * 3.6, hy + n * 14.5 - c * 3.6], [hx + c * 10.5 + n * 3, hy + n * 10.5 - c * 3]], HAZARD, DARK, 0.6);
        if (i % 3 === 0) line(ctx, [[hx, hy], [hx + c * 10, hy + n * 10]], '#8573a0', 0.9);
      }
      dot(ctx, hx, hy, 2.4, EDGE);
      for (let i = 0; i < 6; i++) {
        const q = (t * 1.4 + i / 6) % 1;
        dot(ctx, hx - 12 - 15 * q * (0.5 + (i % 3) * 0.3), hy + 6 - 13 * q + 26 * q * q, 1.1, site.ore[i % site.ore.length]);
      }
      plume(ctx, hx - 9, hy + 10, t * 1.6 + s, '#a58fae', { n: 6, high: 17, wide: 11, a: 0.24, drift: -14 });
      beacon(ctx, 11, -60, t + s);
    },
  },
  // Lifts ore up into a silo.
  conveyor: {
    w: 84,
    still(g) {
      truss(g, -38, -4, 18, -50, 2.6, 2.2, 12);
      line(g, [[-16, -20], [-16, 0]], EDGE, 1.3);
      line(g, [[2, -35], [2, 0]], EDGE, 1.3);
      poly(g, [[10, -44], [12, -56], [32, -56], [34, -44]], DARK);
      box(g, 11, -44, 22, 34);
      for (const y of [-36, -28, -20]) line(g, [[11, y], [33, y]], '#74638c', 0.8);
      poly(g, [[11, -10], [18, -3], [26, -3], [33, -10]], STEEL);
      line(g, [[13, -10], [13, 0]], EDGE, 1.4);
      line(g, [[31, -10], [31, 0]], EDGE, 1.4);
    },
    live(ctx, t, s, site) {
      for (let i = 0; i < 9; i++) {
        const k = (t * 0.11 + i / 9) % 1, x = -38 + 56 * k, y = -8 - 46 * k, c = site.ore[i % site.ore.length];
        poly(ctx, [[x - 2.6, y + 1], [x - 1, y - 2.4], [x + 1.8, y - 1.8], [x + 2.8, y + 1]], c, null);
        if (i % 3 === 0) glow(ctx, x, y, 8, c, 0.55);
      }
      // How full it is shows through the slot in its side.
      const full = 0.5 + 0.4 * Math.sin(t * 0.2 + s * 5);
      box(ctx, 20, -41, 4, 28, DARK, null);
      box(ctx, 20, -13 - 28 * full, 4, 28 * full, site.ore[0], null);
      glow(ctx, 22, -13 - 14 * full, 14, site.ore[0], 0.5);
      beacon(ctx, 22, -58, t + s);
    },
  },
  // A laser cutter slicing up a stand of crystal.
  laser: {
    w: 92,
    still(g, site) {
      const gem = (x, w, h, lean, c) => {
        const top = [[x + lean - w * 0.35, -h * 0.86], [x + lean, -h], [x + lean + w * 0.38, -h * 0.8]];
        poly(g, [[x - w / 2, 0], ...top, [x + w / 2, 0]], c, '#ffffff', 0.7);
        poly(g, [[x - w / 2, 0], top[0], top[1], [x - w * 0.05, 0]], 'rgba(255,255,255,0.32)', null);
        poly(g, [[x + w * 0.2, 0], top[1], top[2], [x + w / 2, 0]], 'rgba(20,10,50,0.35)', null);
      };
      gem(-38, 11, 26, -4, site.ore[2]);
      gem(-17, 12, 30, 5, site.ore[1]);
      gem(-28, 16, 46, -1, site.ore[0]);
      gem(-9, 8, 15, 4, site.ore[2]);
      truss(g, 26, 0, 26, -42, 5, 3, 6);
      box(g, 32, -14, 13, 14);
      box(g, 35, -11, 4, 4, LAMP, null);
      line(g, [[28, -40], [36, -30], [36, -14]], EDGE, 1.2);
    },
    live(ctx, t, s, site) {
      const p = (t * 0.21 + s) % 1, on = p < 0.72, y = -40 + 34 * Math.min(1, p / 0.72), x = -22 + 5 * Math.sin(p * 9), a = Math.atan2(y + 47, x - 26);
      glow(ctx, -26, -20, 40, site.ore[0], 0.32 + 0.1 * Math.sin(t * 2));
      ctx.save();
      ctx.translate(26, -47);
      ctx.rotate(a);
      poly(ctx, [[-8, -4.4], [6, -4.4], [13, -2], [13, 2], [6, 4.4], [-8, 4.4]], STEEL);
      box(ctx, -5, -1.6, 9, 3.2, on ? '#ff5f6e' : '#5a3040', null);
      ctx.restore();
      if (!on) return;
      const k = ctx.globalAlpha, x0 = 26 + Math.cos(a) * 13, y0 = -47 + Math.sin(a) * 13;
      ctx.globalCompositeOperation = 'lighter';
      for (const [w, q] of [[4.4, 0.25], [1.5, 0.9]]) {
        ctx.globalAlpha = k * q * (0.85 + 0.15 * Math.sin(t * 60));
        line(ctx, [[x0, y0], [x, y]], w > 2 ? '#ff4a6a' : '#ffe3ea', w);
      }
      ctx.globalAlpha = k;
      ctx.globalCompositeOperation = 'source-over';
      glow(ctx, x, y, 13 + 3 * Math.sin(t * 37), '#ffd0e0', 0.9);
      for (let i = 0; i < 7; i++) {
        const q = (t * 2.3 + i / 7) % 1, b = -2.7 + i * 0.4;
        dot(ctx, x + Math.cos(b) * 16 * q, y + Math.sin(b) * 13 * q + 17 * q * q, 1 - q * 0.5, i % 2 ? '#ffffff' : site.ore[i % 3]);
      }
    },
  },
};

const PLANS = {
  tectonic: ['rig', 'smelter', 'headframe', 'conveyor'],
  crystal: ['laser', 'wheel', 'conveyor', 'headframe'],
};

/** A dump truck shuttling along the top: out empty, back loaded. */
function drawTruck(ctx, site, t) {
  const trip = 15 + site.w * 0.05, p = (t / trip + site.seed) % 1, back = p > 0.5, q = back ? (p - 0.5) * 2 : p * 2, k = clamp((q - 0.12) / 0.76, 0, 1);
  const x = (site.w - 30) * ((back ? 1 - k : k) - 0.5), dir = back ? -1 : 1, moving = k > 0 && k < 1;
  ctx.save();
  ctx.translate(x, moving ? Math.sin(t * 19) * 0.25 : 0);
  ctx.scale(dir, 1);
  const a = ctx.globalAlpha;
  ctx.globalAlpha = a * 0.22;
  poly(ctx, [[10, -6], [40, -10], [40, 0], [10, -3]], LAMP, null); // headlights
  ctx.globalAlpha = a;
  poly(ctx, [[-12, -5], [-13, -12], [3, -11], [2, -5]], HAZARD, DARK);
  if (back) for (let i = 0; i < 4; i++) dot(ctx, -10 + i * 3.6, -12 - (i % 2), 2.2, site.ore[i % site.ore.length]);
  poly(ctx, [[3, -4], [3, -13], [8, -13], [11, -8], [11, -4]], '#c9832a', DARK);
  poly(ctx, [[5, -11.6], [7.6, -11.6], [9.4, -8.6], [5, -8.6]], '#ffe9b0', null);
  for (const wx of [-8, -2, 7]) {
    dot(ctx, wx, -2.6, 3, DARK);
    dot(ctx, wx, -2.6, 1.2, EDGE);
  }
  ctx.restore();
}

export class Mining {
  constructor() {
    this.sites = [];
    this.wait = 14;
    this.t = 0;
    this.noise = 2; // seconds to the next sound from a site
    this.used = {}; // how often each machine has turned up, so they take turns
    this.only = new URLSearchParams(location.search).get('mine'); // ?mine=tectonic or ?mine=crystal
    this.setStage(0, true);
  }

  /** The next five waves (see SIGHTS in weather.js). `fresh`: a new game, before anyone moved in. */
  setStage(n, fresh = false) {
    if (n === this.stage && !fresh) return;
    this.stage = n;
    if (fresh) this.sites = [];
    this.lucky = SIGHTS[n] === 'cutters'; // the first crystal mine doesn't wait for luck
    if (this.only !== null) this.wait = 0.5;
    else if (this.lucky) this.wait = rand(...REVEAL);
  }

  /**
   * bg.mesas: the flat stretches [{ x, w, y }] of one tile of the mesa layer, `bg.mesaW` wide.
   * New sites open just off the right edge of the screen and come into view with the land.
   */
  tick(dt, bg, scroll) {
    this.t += dt * FLOW;
    this.sites = this.sites.filter((s) => s.x - scroll * FACTOR > -s.w);
    if ((this.noise -= dt) <= 0) {
      // Something at one of the sites you can see makes a noise, now and then.
      this.noise = rand(4, 9);
      const heard = this.sites.filter((s) => s.x - scroll * FACTOR < bg.W);
      if (heard.length) bg.play('mine', choose(choose(heard).units).name);
    }
    if (!bg.mesas || (this.wait -= dt) > 0) return;
    // The crust breaking open brings the drills; crystal country, the cutters. Now and then
    // there's a vein somewhere else worth stopping for.
    const rigs = unlocked('rigs', this.stage), cutters = unlocked('cutters', this.stage);
    const quaking = bg.weather.list.some((e) => (e.slabs || e.flows) && e.busy), crystals = DECORS[bg.decor].name === 'crystals';
    const kind = this.only !== null ? (PLANS[this.only] ? this.only : choose(['tectonic', 'crystal'])) : quaking && rigs ? 'tectonic' : cutters && (crystals || this.lucky) ? 'crystal' : null;
    if (!kind) {
      this.wait = 6;
      this.lucky = Math.random() < 0.015;
      return;
    }
    if (this.open(kind, bg, scroll)) {
      this.wait = this.only !== null ? 5 : quaking ? rand(45, 70) : rand(150, 250);
      if (kind === 'crystal') this.lucky = false;
    } else this.wait = 1;
  }

  open(kind, bg, scroll) {
    // The next flat top that's about to come into view.
    const left = scroll * FACTOR + bg.W + 10, W = bg.mesaW;
    let best = null;
    for (const m of bg.mesas) {
      if (m.w < 96) continue;
      const x = m.x + Math.ceil((left - m.x) / W) * W;
      if ((!best || x < best.x) && !this.sites.some((s) => Math.abs(s.x - x - m.w / 2) < 20)) best = { x, w: m.w, y: m.y };
    }
    if (!best || best.x > left + 260) return false;
    if (best.w > 330) {
      best.x += (best.w - 330) * rand(0.1, 0.5);
      best.w = 330;
    }
    const units = [], n = (name) => this.used[name] || 0;
    let room = best.w - 10;
    for (const name of shuffle([...PLANS[kind]]).sort((p, q) => n(p) - n(q))) {
      if (MACHINES[name].w > room) continue;
      this.used[name] = n(name) + 1;
      units.push({ name, w: MACHINES[name].w, seed: rand(1) });
      room -= MACHINES[name].w + 4;
    }
    if (!units.length) return false;
    shuffle(units);
    const gap = Math.max(0, room) / (units.length + 1);
    const site = { kind, x: best.x + best.w / 2, w: best.w, y: best.y, units, seed: rand(1), t0: rand(50), ore: kind === 'tectonic' ? LAVA : shuffle([...GEMS]) };
    let x = -best.w / 2 + 5;
    for (const u of units) {
      x += gap + u.w / 2;
      u.x = x;
      x += u.w / 2 + 4;
    }
    const [c, g] = canvas(best.w + 40, TALL + 6, 2);
    g.translate(best.w / 2 + 20, TALL);
    g.lineJoin = g.lineCap = 'round';
    for (const u of units) {
      g.save();
      g.translate(u.x, 0);
      MACHINES[u.name].still(g, site);
      g.restore();
    }
    // Crystal growing out of the rock between them.
    if (kind === 'crystal') for (let i = 0; i < best.w / 26; i++) {
      const gx = rand(-best.w / 2 + 8, best.w / 2 - 8), h = rand(5, 13), lean = rand(-4, 4);
      poly(g, [[gx - h * 0.24, 1], [gx + lean - h * 0.2, -h * 0.8], [gx + lean, -h], [gx + lean + h * 0.2, -h * 0.75], [gx + h * 0.24, 1]], site.ore[i % 3], '#ffffff', 0.5);
    }
    // Floodlights at either end.
    for (const s of [-1, 1]) line(g, [[s * (best.w / 2 - 5), 2], [s * (best.w / 2 - 5), -22]], EDGE, 1.2);
    site.canvas = c;
    this.sites.push(site);
    return true;
  }

  draw(ctx, scroll) {
    const a = ctx.globalAlpha;
    for (const s of this.sites) {
      const t = this.t + s.t0, half = s.w / 2;
      ctx.save();
      ctx.translate(s.x - scroll * FACTOR, s.y + 1.5);
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.drawImage(s.canvas, -half - 20, -TALL, s.w + 40, TALL + 6);
      for (const u of s.units) {
        ctx.save();
        ctx.translate(u.x, 0);
        MACHINES[u.name].live(ctx, t, u.seed, s);
        ctx.restore();
      }
      if (s.w > 130) drawTruck(ctx, s, t);
      for (const d of [-1, 1]) {
        const x = d * (half - 5);
        ctx.globalAlpha = a * 0.13;
        poly(ctx, [[x, -22], [x - d * 34, 1], [x - d * 4, 1]], LAMP, null);
        ctx.globalAlpha = a;
        dot(ctx, x, -22.5, 1.8, '#fff3d0');
        glow(ctx, x, -22.5, 10, LAMP, 0.8);
      }
      ctx.restore();
    }
  }
}
