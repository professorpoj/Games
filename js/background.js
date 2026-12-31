// Procedural parallax alien wasteland. Each layer is rendered once into a
// horizontally tileable offscreen canvas (all noise is periodic over TILE),
// then scrolled at its own speed factor every frame.
import { mulberry32, TAU, shiftHue } from './utils.js';
import { GROUND_H } from './config.js';
import { DECORS } from './decor.js';
import { Weather } from './weather.js';
import { Mining } from './mining.js';
import { City, cityLevel } from './city.js';
import { Zone, ZONES, SLAB, slab } from './depths.js';
import { Orbit } from './escape.js';
import { line, glowOn, smooth, Easel } from './paint.js';

const TILE = 1400;

// Celestial orbit cycle. The ringed planet drifts down-left at 19° below the
// horizontal until it has fully set behind the far mountains; then a much
// larger gas giant rises from behind the left 30% of the range, climbing at
// 32° until it leaves the screen; then the ringed planet comes back in along
// its own path from off-screen, and the cycle repeats.
const ORBIT_SPEED = 5.5;               // logical units per second: slow
const A_ANGLE = (19 * Math.PI) / 180;  // ringed planet: declining 19°
const B_ANGLE = (32 * Math.PI) / 180;  // gas giant: inclining 32°
const RIDGE_LOW = 0.68;                // lowest point of the far mountain silhouette (fraction of H)
const GROUND_AMP = 7;

// Where each wave is fought: on the surface, down inside the planet (depths.js), or, on the way
// out, on the orbital ring. Up to wave 65, that is: only test links go further.
const LEVELS = ['orbit', 'surface', 'freight', 'coolant', 'mind', 'forge', 'core']; // from the top down
const ESCAPE = { 61: 'forge', 62: 'mind', 63: 'freight', 64: 'surface', 65: 'orbit' };
const levelOf = (w) => (w > 50 && w <= 60 ? ZONES[(w - 51) >> 1].key : ESCAPE[w] || 'surface');
const stageOf = (w) => Math.floor(((w > 50 && w <= 65 ? 50 : w) - 1) / 5); // the city's own colours, all the way through
const KM = { 51: 120, 52: 400, 53: 900, 54: 1500, 55: 2300, 56: 3200, 57: 4300, 58: 5500, 59: 6900, 60: 8200, 61: 5500, 62: 3200, 63: 400 };
/** "3,200 KM DOWN", once you're inside. `k`: how much of the climb to the next wave's level is behind you. */
export const depthOf = (w, k = 0) => (KM[w] ? `${Math.round(KM[w] + ((KM[w + 1] || 0) - KM[w]) * k).toLocaleString('en-US')} KM DOWN` : w === 64 || w === 65 ? NAMES[levelOf(w)] : '');
const NAMES = { surface: 'THE DYING CITY', orbit: 'THE ORBITAL RING' };
const PAN = 5.2; // seconds to go from one level to the next

// Hue rotation (degrees) applied to every colour while the layers are built.
let buildHue = 0;

/** Wraps a 2D context so every fill/stroke/gradient colour is hue-shifted by buildHue. */
function hueContext(g) {
  if (!buildHue) return g;
  return new Proxy(g, {
    set(t, k, v) {
      t[k] = k === 'fillStyle' || k === 'strokeStyle' ? shiftHue(v, buildHue) : v;
      return true;
    },
    get(t, k) {
      const v = t[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        return (...args) => {
          const grd = v.apply(t, args);
          const add = grd.addColorStop.bind(grd);
          grd.addColorStop = (o, c) => add(o, shiftHue(c, buildHue));
          return grd;
        };
      }
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
}

function layerCanvas(w, h, scale) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const g = c.getContext('2d');
  g.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
  return { c, g: hueContext(g), raw: g };
}

/** Sum of sines with integer frequencies => exactly periodic over TILE. Range ~[-1, 1]. */
function periodic(rng, freqs, falloff = 0.55) {
  const waves = [];
  let amp = 1, total = 0;
  for (const f of freqs) {
    waves.push({ f, a: amp, p: rng() * TAU });
    total += amp;
    amp *= falloff;
  }
  return (x) => {
    let s = 0;
    for (const w of waves) s += Math.sin((x / TILE) * TAU * w.f + w.p) * w.a;
    return s / total;
  };
}

function fillProfile(g, profile, top, bottom, grad) {
  g.beginPath();
  g.moveTo(0, bottom - top);
  for (const [x, y] of profile) g.lineTo(x, y - top);
  g.lineTo(TILE, bottom - top);
  g.closePath();
  g.fillStyle = grad;
  g.fill();
}

function strokeProfile(g, profile, top, style, width) {
  g.beginPath();
  profile.forEach(([x, y], i) => (i ? g.lineTo(x, y - top) : g.moveTo(x, y - top)));
  g.strokeStyle = style;
  g.lineWidth = width;
  g.stroke();
}

/** Draw `fn` at x and its wrapped copies so features crossing the tile edge stay seamless. */
function wrapDraw(x, halfWidth, fn) {
  fn(x);
  if (x - halfWidth < 0) fn(x + TILE);
  if (x + halfWidth > TILE) fn(x - TILE);
}

export class Background {
  /** play(name, arg): where the weather and the mines make their noises (see sounds.js). */
  constructor(play = () => {}, seed = 20261024) {
    this.play = play;
    this.seed = seed;
    this.layers = [];
    this.sky = null;
    this.motes = [];
    this.hue = 0;
    this.orbit = { body: 'A', s: 0, fromStart: true }; // persists across rebuilds and games
    this.decor = 0;   // index into DECORS for the near layer's props
    this.prev = null; // previous palette, kept while crossfading
    this.fade = 1;
    this.wet = [];    // the new palette's pictures still to be painted, before it fades in
    this.weather = new Weather();
    this.mining = new Mining();
    this.city = new City();
    this.key = 'surface';
    this.view = null;  // the Zone or Orbit you're in, or null on the surface
    this.pan = 1;      // how far through moving between levels
    this.road = null;  // the ground's surface when it isn't bare rock (see roadFor)
    this.roadFade = 1;
  }

  /** Get ready for a wave: its colours, scenery, city and level. fade = false: a new game. */
  setWave(w, fade = true) {
    if (fade && w === this.wave) return false;
    this.wave = w;
    const key = levelOf(w), moved = key !== this.key;
    this.setStage(stageOf(w), fade);
    if (key === 'surface') this.city.setWave(w === 64 ? 1 : cityLevel(w), !fade || w === 64, w === 64, !fade);
    if (moved) {
      const from = LEVELS.indexOf(this.key), to = LEVELS.indexOf(key), i = ZONES.findIndex((Z) => Z.key === key);
      this.old = fade ? { view: this.view, key: this.key } : null;
      this.key = key;
      this.view = i >= 0 ? new Zone(i, !fade) : key === 'orbit' ? new Orbit(!fade) : null;
      this.dir = to > from ? 1 : -1;
      this.pan = fade ? 0 : 1;
      this.crust = Math.min(from, to) === 1; // between the city and what's under it
      if (fade) this.play('descend', this.dir);
    }
    const road = key === 'surface' ? (w > 45 && w <= 64 ? 'road' : '') : key;
    if (road !== (this.road?.key || '')) {
      this.oldRoad = this.road;
      this.road = road ? (this.W ? this.buildRoad(road) : { key: road }) : null; // (built along with the rest otherwise)
      this.roadFade = fade ? 0 : 1;
    }
    return moved && fade;
  }

  /** What to call the level a wave is on. */
  nameOf(w) {
    const key = levelOf(w);
    return NAMES[key] || ZONES.find((Z) => Z.key === key)?.name;
  }

  build(W, H, scale) {
    this.prev = null;
    this.fade = 1;
    this.rebuild(W, H, scale);
  }

  /**
   * Stage n (every 5 waves): palette turns n steps around the 12-colour wheel
   * (30° each) and the near-layer decor switches to theme n, crossfading over
   * a couple of seconds. The two cycles count independently: when the decor
   * list runs out it starts over, but the colour wheel just keeps turning
   * (13 themes vs 12 colours, so each decor round lands on new colours).
   * Each stage also lets one more kind of weather or mine appear. fade = false: a new game.
   */
  setStage(n, fade = true) {
    this.weather.setStage(n, !fade);
    this.mining.setStage(n, !fade);
    const hue = (((n * 30) % 360) + 360) % 360, decor = n === 9 ? -1 : n % DECORS.length; // stage 9 is downtown
    if (hue === this.hue && decor === this.decor) return;
    this.prev = fade && this.sky ? { sky: this.sky, layers: this.layers, planetA: this.planetA, giant: this.giant } : null;
    this.fade = this.prev ? 0 : 1;
    if (this.prev) this.play('stage', n % 12);
    this.hue = hue;
    this.decor = decor;
    if (this.W) this.rebuild(this.W, this.H, this.scale);
    this.wet = this.prev ? [this.sky, this.planetA, this.giant, ...this.layers] : [];
    this.easel = new Easel();
  }

  tick(dt, scroll) {
    this.tickOrbit(dt);
    if (this.W) {
      if (!this.view || this.old?.key === 'surface') {
        this.city.tick(dt, this, scroll);
        // Nobody mines downtown, and the weather keeps away from it.
        if (this.city.level > 0.25) this.mining.wait = Math.max(this.mining.wait, 8);
        if (this.city.level > 0.45) this.weather.wait = Math.max(this.weather.wait, 8);
        this.weather.tick(dt, { W: this.W, H: this.H, hue: this.hue, scroll, play: this.play });
        this.mining.tick(dt, this, scroll);
      }
      this.view?.tick(dt, this, scroll);
      this.old?.view?.tick(dt, this, scroll);
      if (this.pan < 1 && (this.pan += dt / PAN) >= 1) {
        this.pan = 1;
        this.old = null;
      }
      if (this.roadFade < 1 && (this.roadFade += dt / 2.5) >= 1) {
        this.roadFade = 1;
        this.oldRoad = null;
      }
    }
    if (!this.prev) return;
    if (this.wet.length) {
      this.easel.tick(dt);
      if (!this.easel.free) return;
      const next = this.wet.shift();
      this.easel.done(next.canvas || next);
      return;
    }
    this.fade += dt / 2.5;
    if (this.fade >= 1) {
      this.fade = 1;
      this.prev = null;
    }
  }

  rebuild(W, H, scale) {
    buildHue = this.hue;
    this.W = W;
    this.H = H;
    this.scale = scale;
    const rng = mulberry32(this.seed);
    this.sky = this.buildSky(W, H, scale, rng);
    this.planetA = this.buildRingedPlanet(H, scale);
    this.giant = this.buildGasGiant(H, scale);
    this.layers = [
      this.buildRidges(H, scale, rng),
      this.buildMesas(H, scale, rng),
      this.buildSpires(H, scale, rng),
      this.buildGround(H, scale, rng),
    ];
    this.motes = [];
    for (let i = 0; i < 34; i++) {
      this.motes.push({ x: rng() * 4000, y: rng() * H, r: 0.8 + rng() * 1.8, f: 1.25 + rng() * 0.6, ph: rng() * TAU });
    }
    this.moteColor = shiftHue('rgba(255,190,235,0.35)', this.hue);
    buildHue = 0;
    if (this.road) this.road = this.buildRoad(this.road.key);
  }

  buildSky(W, H, scale, rng) {
    const { c, g } = layerCanvas(W, H, scale);
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#05020c');
    sky.addColorStop(0.4, '#170929');
    sky.addColorStop(0.62, '#3d1442');
    sky.addColorStop(0.78, '#7a2e4e');
    sky.addColorStop(0.9, '#b8584a');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    // Stars fade out toward the hazy horizon.
    for (let i = 0; i < 260; i++) {
      const y = Math.pow(rng(), 1.6) * H * 0.62;
      g.globalAlpha = (1 - y / (H * 0.62)) * (0.3 + rng() * 0.7);
      g.fillStyle = rng() < 0.15 ? '#ffd7f0' : '#ffffff';
      const s = rng() < 0.08 ? 2 : 1.1;
      g.fillRect(rng() * W, y, s, s);
    }
    g.globalAlpha = 1;

    // Faint nebula smudges.
    for (const [nx, ny, nr, col] of [[0.55, 0.18, 0.35, '120,60,200'], [0.15, 0.32, 0.28, '40,160,200'], [0.85, 0.4, 0.3, '200,60,140']]) {
      const grd = g.createRadialGradient(W * nx, H * ny, 0, W * nx, H * ny, H * nr);
      grd.addColorStop(0, `rgba(${col},0.16)`);
      grd.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
    }

    // Low alien sun with a wide glow.
    const sx = W * 0.3, sy = H * 0.68;
    let grd = g.createRadialGradient(sx, sy, 0, sx, sy, H * 0.55);
    grd.addColorStop(0, 'rgba(255,190,120,0.6)');
    grd.addColorStop(0.3, 'rgba(255,120,90,0.2)');
    grd.addColorStop(1, 'rgba(255,90,90,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffe2b0';
    g.beginPath();
    g.arc(sx, sy, H * 0.05, 0, TAU);
    g.fill();

    // Small moon.
    const mx = W * 0.46, my = H * 0.12, mr = H * 0.03;
    g.fillStyle = '#b9c3e6';
    g.beginPath();
    g.arc(mx, my, mr, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(10,5,25,0.7)';
    g.beginPath();
    g.arc(mx + mr * 0.45, my - mr * 0.2, mr, 0, TAU);
    g.fill();
    return c;
  }

  // ------------------------------------------------------------- planets

  /** Current body and centre position along its orbit path. */
  orbitPos() {
    const o = this.orbit, W = this.W, H = this.H;
    if (o.body === 'A') {
      const r = H * 0.12, x0 = W * 0.8, y0 = H * 0.22;
      const dx = -Math.cos(A_ANGLE), dy = Math.sin(A_ANGLE);
      let back = 0;
      if (!o.fromStart) {
        // Re-entry: start fully off-screen, back up the same line (top / right edge).
        const toRight = (W + r * 2.3 - x0) / Math.cos(A_ANGLE);
        const toTop = (y0 + r * 1.2) / Math.sin(A_ANGLE);
        back = Math.min(toRight, toTop) + 4;
      }
      const s = o.s - back;
      return { body: 'A', x: x0 + dx * s, y: y0 + dy * s, r };
    }
    const r = H * 0.62;
    const x0 = W * 0.3, y0 = H * RIDGE_LOW + r * 1.02 + 4;
    return { body: 'B', x: x0 + Math.cos(B_ANGLE) * o.s, y: y0 - Math.sin(B_ANGLE) * o.s, r };
  }

  tickOrbit(dt) {
    if (!this.W) return;
    const o = this.orbit;
    o.s += ORBIT_SPEED * dt;
    const p = this.orbitPos();
    if (p.body === 'A' && p.y - p.r * 1.1 > this.H * RIDGE_LOW + 2) {
      // Fully set behind the mountains: the gas giant starts to rise.
      o.body = 'B';
      o.s = 0;
    } else if (p.body === 'B' && (p.x - p.r * 1.12 > this.W || p.y + p.r * 1.12 < 0)) {
      // Gas giant has left the screen: the ringed planet comes back around.
      o.body = 'A';
      o.s = 0;
      o.fromStart = false;
    }
  }

  buildRingedPlanet(H, scale) {
    const pr = H * 0.12, w = pr * 4.6, h = pr * 2.4;
    const { c, g } = layerCanvas(w, h, scale);
    const px = w / 2, py = h / 2;
    const ring = (start, end) => {
      g.beginPath();
      g.ellipse(px, py, pr * 2.1, pr * 0.42, -0.28, start, end);
      g.strokeStyle = 'rgba(230,190,255,0.55)';
      g.lineWidth = pr * 0.16;
      g.stroke();
      g.strokeStyle = 'rgba(160,120,220,0.5)';
      g.lineWidth = pr * 0.05;
      g.stroke();
    };
    ring(Math.PI, TAU);
    const grd = g.createRadialGradient(px - pr * 0.4, py + pr * 0.4, pr * 0.1, px, py, pr);
    grd.addColorStop(0, '#f2a3c7');
    grd.addColorStop(0.6, '#8a4a9e');
    grd.addColorStop(1, '#3a1d52');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(px, py, pr, 0, TAU);
    g.fill();
    g.save();
    g.clip();
    g.globalAlpha = 0.18;
    g.fillStyle = '#2a0f3a';
    for (let i = -3; i <= 3; i++) {
      g.beginPath();
      g.ellipse(px, py + i * pr * 0.28, pr * 1.2, pr * 0.06, -0.28, 0, TAU);
      g.fill();
    }
    g.restore();
    ring(0, Math.PI);
    return { canvas: c, w, h };
  }

  /** A much larger banded gas giant with a great storm, lit from the left. */
  buildGasGiant(H, scale) {
    const r = H * 0.62, size = r * 2.3;
    const { c, g } = layerCanvas(size, size, scale);
    const cx = size / 2, cy = size / 2;
    // Atmospheric halo.
    let grd = g.createRadialGradient(cx, cy, r * 0.97, cx, cy, r * 1.14);
    grd.addColorStop(0, 'rgba(255,196,150,0.35)');
    grd.addColorStop(1, 'rgba(255,196,150,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    // Body, lit from the left so its bands show as soon as it clears the mountains.
    grd = g.createRadialGradient(cx - r * 0.45, cy - r * 0.05, r * 0.05, cx, cy, r * 1.05);
    grd.addColorStop(0, '#f6dcae');
    grd.addColorStop(0.45, '#e0a26a');
    grd.addColorStop(0.8, '#9a5a3e');
    grd.addColorStop(1, '#3a1e2a');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.fill();
    g.save();
    g.clip();
    // Cloud bands.
    const bands = [[-0.78, 0.07, '#7a3a2a'], [-0.6, 0.1, '#fff0d0'], [-0.42, 0.06, '#b0603a'], [-0.26, 0.12, '#f2c48e'],
      [-0.06, 0.08, '#a85234'], [0.1, 0.13, '#ffe6bc'], [0.3, 0.07, '#b9663c'], [0.46, 0.1, '#f0bd86'], [0.64, 0.06, '#8a4430'], [0.8, 0.08, '#e9b07a']];
    for (const [off, th, col] of bands) {
      g.globalAlpha = 0.32;
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(cx, cy + off * r, r * 1.1, th * r, -0.12, 0, TAU);
      g.fill();
    }
    // Great storm.
    g.globalAlpha = 0.85;
    g.fillStyle = '#f2b48a';
    g.beginPath();
    g.ellipse(cx + r * 0.28, cy + r * 0.22, r * 0.2, r * 0.115, -0.12, 0, TAU);
    g.fill();
    g.fillStyle = '#b4483a';
    g.beginPath();
    g.ellipse(cx + r * 0.28, cy + r * 0.22, r * 0.15, r * 0.08, -0.12, 0, TAU);
    g.fill();
    // Night side toward the right.
    g.globalAlpha = 1;
    grd = g.createLinearGradient(cx - r * 0.1, cy, cx + r, cy - r * 0.25);
    grd.addColorStop(0, 'rgba(20,8,30,0)');
    grd.addColorStop(0.6, 'rgba(20,8,30,0.3)');
    grd.addColorStop(1, 'rgba(20,8,30,0.7)');
    g.fillStyle = grd;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
    g.restore();
    // Sunlit rim.
    g.strokeStyle = 'rgba(255,230,190,0.55)';
    g.lineWidth = r * 0.012;
    g.beginPath();
    g.arc(cx, cy, r * 0.995, Math.PI * 0.6, Math.PI * 1.4);
    g.stroke();
    return { canvas: c, w: size, h: size };
  }

  buildRidges(H, scale, rng) {
    const n1 = periodic(rng, [3, 7, 13, 29, 61]);
    const n2 = periodic(rng, [2, 5, 9]);
    const base = H * 0.68, amp = H * 0.24;
    const profile = [];
    for (let x = 0; x <= TILE; x += 4) {
      const ridge = Math.pow(1 - Math.abs(n1(x)), 2);
      profile.push([x, base - amp * (0.55 * ridge + 0.45 * (n2(x) * 0.5 + 0.5))]);
    }
    const top = Math.min(...profile.map((p) => p[1])) - 4;
    const { c, g } = layerCanvas(TILE, H - top, scale);
    const grd = g.createLinearGradient(0, 0, 0, H - top);
    grd.addColorStop(0, '#5b2b66');
    grd.addColorStop(0.5, '#3b1a4d');
    grd.addColorStop(1, '#24102f');
    fillProfile(g, profile, top, H, grd);
    strokeProfile(g, profile, top, 'rgba(255,170,150,0.35)', 1.5);
    return { canvas: c, top, h: H - top, factor: 0.1 };
  }

  buildMesas(H, scale, rng) {
    const base = H * 0.8, amp = H * 0.17;
    const levels = [0.15, 0.4, 0.62, 0.85, 1];
    const segs = [];
    let x = 0;
    while (x < TILE) {
      const w = 70 + rng() * 170;
      segs.push({ w, h: base - amp * levels[Math.floor(rng() * levels.length)] });
      x += w;
    }
    const k = TILE / x;
    for (const s of segs) s.w *= k;
    const bump = periodic(rng, [37, 71, 113], 0.6);
    const slopes = segs.map(() => 14 + rng() * 16);
    const profile = [[0, segs[0].h]];
    let sx = 0;
    segs.forEach((s, i) => {
      const end = sx + s.w;
      const last = i + 1 === segs.length;
      // Flat (slightly eroded) top, then a steep cliff into the next segment.
      for (let px = sx + (i ? slopes[i - 1] : 0); px < end - slopes[i]; px += 6) profile.push([px, s.h + bump(px) * 2.5]);
      profile.push([end - slopes[i], s.h]);
      profile.push(last ? [TILE, segs[0].h] : [end + slopes[i], segs[i + 1].h]);
      sx = end;
    });
    const top = base - amp - 6;
    const { c, g } = layerCanvas(TILE, H - top, scale);
    // The flat tops, for the mining operations. (The bitmap is a hair wider or narrower than TILE.)
    this.mesaW = c.width / scale;
    this.mesas = [];
    segs.reduce((at, s, i) => {
      const x0 = at + (i ? slopes[i - 1] : 0), x1 = at + s.w - slopes[i], q = this.mesaW / TILE;
      const last = this.mesas[this.mesas.length - 1];
      if (last && last.y === s.h) last.w = x1 * q - last.x; // the same mesa carries on
      else this.mesas.push({ x: x0 * q, w: (x1 - x0) * q, y: s.h });
      return at + s.w;
    }, 0);
    const grd = g.createLinearGradient(0, 0, 0, H - top);
    grd.addColorStop(0, '#3a1640');
    grd.addColorStop(1, '#1c0a24');
    fillProfile(g, profile, top, H, grd);
    // Rock strata.
    g.save();
    g.clip();
    g.strokeStyle = 'rgba(0,0,0,0.18)';
    g.lineWidth = 1;
    for (let y = 6; y < H - top; y += 7 + (y % 5)) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(TILE, y);
      g.stroke();
    }
    g.restore();
    strokeProfile(g, profile, top, 'rgba(255,140,120,0.3)', 1.5);
    return { canvas: c, top, h: H - top, factor: 0.26 };
  }

  buildSpires(H, scale, rng) {
    const base = H * 0.88;
    const hill = periodic(rng, [4, 9, 17, 41]);
    const profile = [];
    for (let x = 0; x <= TILE; x += 6) profile.push([x, base + hill(x) * 16]);
    const top = base - 150;
    const { c, g, raw } = layerCanvas(TILE, H - top, scale);
    const yAt = (x) => base + hill(((x % TILE) + TILE) % TILE) * 16 - top;

    // Rock spires (tapered, slightly bent). They've been cleared away downtown.
    const town = this.decor < 0;
    g.fillStyle = '#241030';
    for (let i = 0; i < 12; i++) {
      const x = rng() * TILE, w = 8 + rng() * 16, h = 40 + rng() * 100, bend = (rng() - 0.5) * 24;
      if (town) continue;
      wrapDraw(x, w + Math.abs(bend), (cx) => {
        const y0 = yAt(cx) + 6;
        g.beginPath();
        g.moveTo(cx - w, y0);
        g.quadraticCurveTo(cx - w * 0.4 + bend * 0.5, y0 - h * 0.5, cx + bend, y0 - h);
        g.quadraticCurveTo(cx + w * 0.4 + bend * 0.5, y0 - h * 0.5, cx + w, y0);
        g.closePath();
        g.fill();
      });
    }

    const grd = g.createLinearGradient(0, 0, 0, H - top);
    grd.addColorStop(0, '#2a1236');
    grd.addColorStop(1, '#13071b');
    fillProfile(g, profile, top, H, grd);

    // Themed props (crystals, alien plants, eggs, drums...). They keep their own
    // colours (drawn without the palette hue shift) so they stay recognisable, and
    // use their own random stream so the terrain shape never changes with the theme.
    const decor = DECORS[this.decor] || { count: 0 }, k = decor.scale || 1;
    const drng = mulberry32(this.seed + 7919 * (this.decor + 1));
    for (let i = 0; i < decor.count; i++) {
      const x = drng() * TILE, p = decor.make(drng);
      wrapDraw(x, decor.halfWidth * k, (cx) => {
        raw.save();
        raw.translate(cx, yAt(cx) + 3);
        raw.scale(k, k);
        decor.draw(raw, 0, 0, p);
        raw.restore();
      });
    }
    strokeProfile(g, profile, top, 'rgba(255,120,170,0.25)', 1.5);
    return { canvas: c, top, h: H - top, factor: 0.55 };
  }

  buildGround(H, scale, rng) {
    const y0 = H - GROUND_H;
    // Rough enough to work the vehicles' suspension; vehicles sample this same profile.
    const surf = periodic(rng, [5, 11, 23, 47], 0.6);
    this.groundSurf = surf;
    this.groundBase = y0;
    const profile = [];
    for (let x = 0; x <= TILE; x += 4) profile.push([x, y0 + surf(x) * GROUND_AMP]);
    const top = y0 - 34;
    const { c, g } = layerCanvas(TILE, H - top, scale);
    const yAt = (x) => y0 + surf(((x % TILE) + TILE) % TILE) * GROUND_AMP - top;

    const grd = g.createLinearGradient(0, 0, 0, H - top);
    grd.addColorStop(0, '#26112e');
    grd.addColorStop(0.5, '#170a1f');
    grd.addColorStop(1, '#0a0410');
    fillProfile(g, profile, top, H, grd);

    // Craters.
    for (let i = 0; i < 14; i++) {
      const x = rng() * TILE, rx = 12 + rng() * 34, ry = 2.5 + rng() * 4, dy = 8 + rng() * (GROUND_H - 16);
      wrapDraw(x, rx, (cx) => {
        const cy = yAt(cx) + dy;
        g.fillStyle = 'rgba(0,0,0,0.45)';
        g.beginPath();
        g.ellipse(cx, cy, rx, ry, 0, 0, TAU);
        g.fill();
        g.strokeStyle = 'rgba(190,110,200,0.35)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.ellipse(cx, cy, rx, ry, 0, 0.1, Math.PI - 0.1);
        g.stroke();
      });
    }
    // Rocks.
    for (let i = 0; i < 26; i++) {
      const x = rng() * TILE, s = 3 + rng() * 7, dy = rng() * (GROUND_H - 10);
      wrapDraw(x, s, (cx) => {
        const cy = yAt(cx) + dy;
        g.fillStyle = '#3a1d44';
        g.beginPath();
        g.moveTo(cx - s, cy);
        g.lineTo(cx - s * 0.5, cy - s * 0.8);
        g.lineTo(cx + s * 0.6, cy - s * 0.6);
        g.lineTo(cx + s, cy);
        g.closePath();
        g.fill();
      });
    }
    // Bioluminescent stalks on the horizon line.
    for (let i = 0; i < 16; i++) {
      const x = rng() * TILE, h = 10 + rng() * 22, lean = (rng() - 0.5) * 10;
      const col = rng() < 0.6 ? '#ff4fd8' : '#3ff3d0';
      wrapDraw(x, 20, (cx) => {
        const yb = yAt(cx) + 2;
        g.strokeStyle = '#4a2350';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(cx, yb);
        g.quadraticCurveTo(cx + lean * 0.3, yb - h * 0.6, cx + lean, yb - h);
        g.stroke();
        const glow = g.createRadialGradient(cx + lean, yb - h, 0, cx + lean, yb - h, 9);
        glow.addColorStop(0, col);
        glow.addColorStop(1, col + '00');
        g.fillStyle = glow;
        g.fillRect(cx + lean - 9, yb - h - 9, 18, 18);
      });
    }
    strokeProfile(g, profile, top, '#8a3f96', 2);
    return { canvas: c, top, h: H - top, factor: 1 };
  }

  render(ctx, scroll) {
    if (this.pan < 1) {
      // Between levels: this one goes up (or down) out of sight, the floor goes by, and there's the next.
      const D = this.H + SLAB, px = this.scale, y = (Math.round(smooth(this.pan) * D * px) / px) * this.dir; // on whole pixels, or cutting each level off is slow
      const at = (dy, fn) => {
        ctx.save();
        ctx.translate(0, dy);
        ctx.beginPath(); // each keeps to its own space: the planet below the ring is much taller than the screen
        ctx.rect(-9, 0, this.W + 18, this.H);
        ctx.clip();
        fn();
        ctx.restore();
      };
      if (Math.abs(y) < this.H) at(-y, () => this.drawLevel(ctx, scroll, this.old));
      if (D - Math.abs(y) < this.H) at(this.dir * D - y, () => this.drawLevel(ctx, scroll, this)); // until then it's being painted
      at(this.dir > 0 ? this.H - y : -SLAB - y, () => {
        if (!LEVELS.indexOf(this.key)) { // up out of the air there's no floor, just the dark
          ctx.fillStyle = '#04030c';
          ctx.fillRect(0, 0, this.W, SLAB);
          return;
        }
        const [img, w] = slab(this.crust ? 'crust' : 'deck'), off = (scroll * 0.5) % w;
        for (let x = -off; x < this.W; x += w) ctx.drawImage(img, x, 0, w, SLAB);
      });
    } else this.drawLevel(ctx, scroll, this);
    this.drawGround(ctx, scroll);
  }

  drawLevel(ctx, scroll, { view }) {
    if (view) {
      view.draw(ctx, this, scroll);
      if (this.fallout?.on) for (const front of [false, true]) this.fallout.draw(ctx, this.W, this.H, front);
    } else if (this.prev) {
      this.drawSet(ctx, scroll, this.prev);
      if (!this.fade) return;
      ctx.globalAlpha = this.fade;
      this.drawSet(ctx, scroll, this);
      ctx.globalAlpha = 1;
    } else this.drawSet(ctx, scroll, this);
  }

  drawSet(ctx, scroll, set) {
    ctx.drawImage(set.sky, 0, 0, this.W, this.H);
    // The planet sits in front of the sky but behind every mountain layer.
    const pos = this.orbitPos();
    const spr = pos.body === 'A' ? set.planetA : set.giant;
    if (spr) ctx.drawImage(spr.canvas, pos.x - spr.w / 2, pos.y - spr.h / 2, spr.w, spr.h);
    set.layers.slice(0, 3).forEach((L, i) => {
      // Weather comes in behind the far ridges, and between them and the mesas.
      if (i < 2) this.weather.draw(ctx, scroll, i === 0);
      if (i > 0) this.city.draw(ctx, this, scroll, i - 1);
      // A NUKE's cloud: close by at first, then behind the mesas as it falls away.
      if (i === 1) this.fallout?.draw(ctx, this.W, this.H, false);
      if (i === 2) this.fallout?.draw(ctx, this.W, this.H, true);
      this.drawTile(ctx, scroll, L);
      if (i === 1) this.mining.draw(ctx, scroll);
    });
  }

  drawTile(ctx, scroll, L, dy = 0) {
    const s = this.scale, w = L.canvas.width / s; // exact logical width of the tile bitmap
    const off = (((scroll * L.factor) % w) + w) % w;
    for (let x = -off; x < this.W; x += w) ctx.drawImage(L.canvas, Math.round(x * s) / s, L.top + dy, w, L.h);
  }

  /** The road stays put while the levels go by: it's what you're riding on. */
  drawGround(ctx, scroll) {
    const dy = this.view?.away ? this.view.away * 170 : 0; // out in space it falls away
    const lay = (road) => {
      if (road) return this.drawTile(ctx, scroll, road, dy);
      const a = ctx.globalAlpha;
      if (this.prev) {
        this.drawTile(ctx, scroll, this.prev.layers[3]);
        if (!this.fade) return;
        ctx.globalAlpha = a * this.fade;
      }
      this.drawTile(ctx, scroll, this.layers[3]);
      ctx.globalAlpha = a;
    };
    if (dy >= 169) return;
    if (this.roadFade < 1) {
      lay(this.oldRoad);
      ctx.globalAlpha = this.roadFade;
      lay(this.road);
      ctx.globalAlpha = 1;
    } else lay(this.road);
  }

  /** A paved surface with exactly the same bumps as the bare ground: the avenue, a deck, or the ring. */
  buildRoad(key) {
    const Z = ZONES.find((z) => z.key === key), [light, dark, glow] = Z ? Z.deck : key === 'orbit' ? ['#39415f', '#0b0e1a', '#4fe3ff'] : ['#2f2c4a', '#0d0b1a', '#ff7ad0'];
    const y0 = this.H - GROUND_H, top = y0 - 12, h = this.H - top, L = layerCanvas(TILE, h, this.scale), g = L.raw, surf = this.groundSurf;
    const yAt = (x) => y0 + surf(((x % TILE) + TILE) % TILE) * GROUND_AMP - top, profile = [];
    for (let x = 0; x <= TILE; x += 4) profile.push([x, y0 + surf(x) * GROUND_AMP]);
    const q = g.createLinearGradient(0, 0, 0, h);
    q.addColorStop(0, light);
    q.addColorStop(0.45, dark);
    q.addColorStop(1, '#05050a');
    fillProfile(g, profile, top, this.H, q);
    // Plates, buckled to the shape of what's under them.
    for (let x = 0; x < TILE; x += 70) {
      line(g, [[x, yAt(x)], [x - 26, h]], 'rgba(0,0,0,0.5)', 2);
      line(g, [[x + 1.6, yAt(x)], [x - 24, h]], 'rgba(255,255,255,0.1)', 1);
      g.fillStyle = 'rgba(255,255,255,0.22)';
      for (const d of [9, 61]) g.fillRect(x + d, yAt(x + d) + 5, 1.8, 1.8);
      if (key === 'road') { // lane lights
        g.fillStyle = '#ffe2a0';
        g.fillRect(x + 20, yAt(x + 20) + 17, 26, 1.8);
        g.fillStyle = 'rgba(120,230,255,0.75)';
        g.fillRect(x + 6, yAt(x + 6) + 31, 44, 1.2);
      } else if ((x / 70) % 4 === 1) { // a grating, lit from below
        glowOn(g, x + 35, yAt(x + 35) + 22, 34, glow, 0.5);
        for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? glow : '#05050a'; g.fillRect(x + 14 + i * 5, yAt(x + 14 + i * 5) + 17, 3, 9); }
      }
    }
    for (const [w, a] of [[6, 0.16], [2.6, 0.55]]) {
      g.globalAlpha = a;
      strokeProfile(g, profile, top, glow, w);
    }
    g.globalAlpha = 1;
    strokeProfile(g, profile, top, '#ffffff', 0.7);
    return { key, canvas: L.c, top, h, factor: 1 };
  }

  /** Height of the ground surface at a screen x, matching exactly what is drawn. */
  groundY(screenX, scroll) {
    const L = this.layers[this.layers.length - 1];
    const w = L.canvas.width / this.scale;
    const off = (((scroll * L.factor) % w) + w) % w;
    const u = (((screenX + off) % w) + w) % w;
    return this.groundBase + this.groundSurf((u * TILE) / w) * GROUND_AMP;
  }

  /** Floating spores drifting faster than the ground, in front of the action. */
  renderForeground(ctx, scroll, time) {
    if (this.key === 'orbit') return;
    const span = this.W + 40;
    ctx.fillStyle = this.moteColor;
    for (const m of this.motes) {
      const x = ((((m.x - scroll * m.f) % span) + span) % span) - 20;
      const y = m.y + Math.sin(time * 0.9 + m.ph) * 8;
      ctx.beginPath();
      ctx.arc(x, y, m.r, 0, TAU);
      ctx.fill();
    }
  }
}
