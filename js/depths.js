// Inside the planet. Under the city the consortium has hollowed the whole thing out, and waves 51 to
// 60 go down through it: freight, coolant, the mind that runs it, the forge, and the core itself.
//
// Each subsystem is a Zone: a back wall and the machinery in front of it, both endless strips of
// bays painted once into bitmaps just before they come into view, like the city's blocks (city.js).
// What moves is worked out from the clock by the LIVE entries at the bottom.
import { canvas, soft, stamp, billow } from './weather.js';
import { keep, lit, poly, line, block, drum, seam, glowOn, glyphs, NEON, Easel } from './paint.js';
import { TAU, rand, randInt, choose, lerp } from './utils.js';

const H = 540, FLOOR = 500; // the screen's height, and where the machinery meets the deck

/** wall: the back wall's colours from top to bottom. pal: its metal. glow: its light. */
export const ZONES = [
  { key: 'freight', name: 'FREIGHT ARTERIES', wall: ['#070912', '#141a2c', '#241f2c'], pal: ['#12141f', '#262c40', '#63708f'], glow: ['#ffb23e', '#4fe3ff'], deck: ['#2b3044', '#10131e', '#ffb23e'] },
  { key: 'coolant', name: 'COOLANT WORKS', wall: ['#04090d', '#0c2029', '#123a40'], pal: ['#0b1a20', '#1c3a44', '#5f9aa0'], glow: ['#48f0e0', '#bff8ff'], deck: ['#20404a', '#0a161b', '#48f0e0'] },
  { key: 'mind', name: 'THE PLANETARY MIND', wall: ['#06040f', '#130d2c', '#241650'], pal: ['#0d0a1e', '#1d1740', '#6a58b0'], glow: ['#a98bff', '#4ff0ff'], deck: ['#2a2154', '#0c0918', '#a98bff'] },
  { key: 'forge', name: 'MANTLE FORGE', wall: ['#0c0506', '#2a0f0c', '#6a2410'], pal: ['#170b0b', '#3a1f1a', '#8f5638'], glow: ['#ff7a2a', '#ffd27a'], deck: ['#4a241a', '#140808', '#ff7a2a'] },
  { key: 'core', name: 'THE CORE', wall: ['#04050e', '#0d1230', '#1c2a5c'], pal: ['#0c1024', '#202a50', '#7a90c8'], glow: ['#9fd0ff', '#ffd98a'], deck: ['#26315c', '#090c1a', '#9fd0ff'] },
];

const rect = (g, x, y, w, h, fill) => {
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);
};
/** A pipe lying across, lit from above. */
function pipe(g, pal, x, y, w, d, ribs = 46) {
  const q = g.createLinearGradient(0, y, 0, y + d);
  [[0, pal[1]], [0.25, pal[2]], [0.5, pal[1]], [1, pal[0]]].forEach(([o, c]) => q.addColorStop(o, c));
  rect(g, x, y, w, d, q);
  for (let i = ribs / 2; i < w; i += ribs) {
    rect(g, x + i - 2.5, y - 1.5, 5, d + 3, pal[1]);
    rect(g, x + i - 2.5, y - 1.5, 1, d + 3, pal[2]);
  }
}
/** A girder with its cross-braces. */
function girder(g, pal, x, y, w, h) {
  rect(g, x, y, w, 2.2, pal[2]);
  rect(g, x, y + h - 2.2, w, 2.2, pal[1]);
  for (let i = 0; i < w; i += h) line(g, [[x + i, y + h - 1], [x + i + h / 2, y + 1], [x + i + h, y + h - 1]], pal[1], 1.5);
}
const hazard = (g, x, y, w, h) => {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  rect(g, x, y, w, h, '#1a1410');
  for (let i = -h; i < w; i += 10) poly(g, [[x + i, y + h], [x + i + h, y], [x + i + h + 5, y], [x + i + 5, y + h]], '#d8a02a');
  g.restore();
};
const lamp = (g, x, y, color, r = 16) => {
  glowOn(g, x, y, r, color, 0.7);
  rect(g, x - 1.2, y - 1.2, 2.4, 2.4, '#ffffff');
};
const label = (g, color, x, y, n, k = 1) => {
  for (let i = 0; i < n; i++) g.drawImage(glyphs(color), randInt(0, 15) * 24, 0, 24, 27, x + i * 7 * k, y, 8 * k, 9 * k);
};

// ---------------------------------------------------------------- back walls: (g, width, zone, on)

const WALLS = {
  freight(g, w, Z, on) { // tunnels to the far side of the planet, and racks of ore between them
    const y = 236, r = 118;
    for (let i = 0; i < 9; i++) {
      const k = i / 9, q = r * (1 - k * 0.82);
      g.fillStyle = i % 2 ? '#0d111e' : '#1a2136';
      g.beginPath();
      g.ellipse(w / 2 + k * 26, y + k * 14, q, q, 0, 0, TAU);
      g.fill();
      g.strokeStyle = lit(Z.glow[i % 2], 0.5 - k * 0.35);
      g.lineWidth = 1.4;
      g.stroke();
    }
    glowOn(g, w / 2 + 24, y + 13, 46, Z.glow[0], 0.8);
    on('train', w / 2, y, { r, color: '#ffe2a8' });
    for (const s of [0, 1]) for (let row = 0; row < 9; row++) for (let c = 0; c < 4; c++) {
      const x = s ? w - 6 - (c + 1) * 17 : 6 + c * 17;
      if (Math.random() < 0.82) rect(g, x, 92 + row * 38, 15, 13, choose(['#4a2e26', '#26384a', '#3f3d24', '#3a2434', '#2a323c']));
      rect(g, x - 1, 106 + row * 38, 17, 1.6, Z.pal[2]);
    }
    for (let x = 30; x < w; x += 76) lamp(g, x, 452, Z.glow[0], 26);
  },
  coolant(g, w, Z, on) { // the great fans, and tanks behind them
    for (let i = 0; i < 4; i++) drum(g, { pal: ['#081319', '#12303a', '#2a5a62'] }, i * (w / 4) + 4, 120, w / 4 - 8, 400, 26);
    const x = w / 2, y = 250, r = 126;
    g.fillStyle = '#0a1a20';
    g.beginPath();
    g.arc(x, y, r + 16, 0, TAU);
    g.fill();
    g.strokeStyle = Z.pal[2];
    g.lineWidth = 5;
    g.stroke();
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; rect(g, x + Math.cos(a) * (r + 9) - 1.5, y + Math.sin(a) * (r + 9) - 1.5, 3, 3, Z.pal[2]); }
    g.fillStyle = '#03080b';
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    glowOn(g, x, y, r * 1.05, '#1f8f98', 0.55);
    on('fan', x, y, { r: r - 4, pal: Z.pal, dir: choose([-1, 1]) });
    pipe(g, Z.pal, 0, 70, w, 24, 60);
    pipe(g, Z.pal, 0, 416, w, 30, 70);
  },
  *mind(g, w, Z, on) { // racks of thought, row behind row: a lot of windows, so one row at a time
    for (let row = 0; row < 3; row++) {
      const n = 9 - row * 2, bw = w / n, top = 60 + row * 46;
      for (let i = 0; i < n; i++) {
        const x = i * bw, hh = rand(0, 50);
        const b = { pal: [['#0a0818', '#140f30', '#2c2258'], ['#0c0a1e', '#1a143c', '#3d3076'], ['#0d0b20', '#221a4c', '#5846a0']][row], tone: choose(['cool', 'rich', 'cool']), style: choose(['cells', 'ribbon', 'slits']), k: 0.8, light: 0.35 + row * 0.15 };
        block(g, b, x + bw * 0.1, top + hh, bw * 0.8, H - top - hh);
      }
      rect(g, 0, 0, w, H, 'rgba(18,10,44,0.22)');
      yield;
    }
    for (const y of [104, 330]) {
      seam(g, [[0, y], [w, y]], Z.glow[1], 0.7);
      on('packets', 0, y, { w, color: Z.glow[1], v: y === 104 ? 90 : -120 });
    }
  },
  forge(g, w, Z, on) { // bare mantle, bleeding
    for (let i = 0; i < 26; i++) {
      const x = rand(-30, w), y = rand(40, 470), a = rand(30, 90);
      poly(g, [[x, y], [x + a * 0.5, y - a * 0.4], [x + a, y - a * 0.05], [x + a * 0.85, y + a * 0.45], [x + a * 0.2, y + a * 0.5]], choose(['#1d0b0a', '#2a110d', '#351711', '#160808']));
    }
    for (let i = 0; i < 7; i++) {
      let x = rand(w), y = rand(60, 260);
      const pts = [[x, y]];
      for (let n = 0; n < 7; n++) pts.push([x += rand(-18, 22), y += rand(14, 34)]);
      line(g, pts, 'rgba(255,90,30,0.25)', 9);
      line(g, pts, 'rgba(255,140,50,0.6)', 3);
      line(g, pts, '#ffe2a0', 1);
    }
    const x = w * rand(0.3, 0.7);
    rect(g, x - 34, 60, 68, 26, Z.pal[1]);
    rect(g, x - 34, 60, 68, 3, Z.pal[2]);
    on('melt', x, 86, { w: 26, h: 400 });
    glowOn(g, w / 2, H - 20, 260, '#ff5a1a', 0.6);
  },
  core(g, w, Z, on) { // the chamber's far wall, so big it has its own towns
    for (let y = 40; y < 500; y += 46) {
      rect(g, 0, y, w, 2, 'rgba(122,144,200,0.35)');
      rect(g, 0, y + 2, w, 9, 'rgba(6,8,22,0.5)');
      for (let x = rand(6); x < w; x += rand(5, 17)) rect(g, x, y + 15 + rand(20), 1.2, 1.2, choose(['#ffe2a8', '#9fd0ff', '#ffffff']));
    }
    for (const x of [w * 0.12, w * 0.62]) {
      const q = g.createLinearGradient(x, 0, x + 34, 0);
      [[0, Z.pal[2]], [0.2, Z.pal[1]], [1, Z.pal[0]]].forEach(([o, c]) => q.addColorStop(o, c));
      rect(g, x, 0, 34, H, q);
      seam(g, [[x + 17, 0], [x + 17, H]], Z.glow[0], 0.5);
    }
    on('packets', 0, 88, { w, color: Z.glow[0], v: 60 });
  },
};

// ---------------------------------------------------------------- machinery in front

const BAYS = {
  freight(g, w, Z, on, n) {
    // Two glass tubes the pods run through, all the way along.
    for (const y of [150, 352]) {
      rect(g, 0, y, w, 40, 'rgba(120,190,230,0.07)');
      rect(g, 0, y + 3, w, 2, 'rgba(220,245,255,0.35)');
      rect(g, 0, y + 37, w, 2, 'rgba(120,190,230,0.3)');
      for (let x = 20; x < w; x += 100) {
        g.strokeStyle = Z.pal[2];
        g.lineWidth = 4;
        g.strokeRect(x, y - 2, 7, 44);
        lamp(g, x + 3.5, y - 5, Z.glow[1], 10);
      }
    }
    girder(g, Z.pal, 0, 34, w, 20);
    if (n % 2) { // a lift shaft
      const x = w * 0.42;
      rect(g, x, 54, 78, FLOOR - 40, 'rgba(8,10,18,0.72)');
      for (const s of [0, 72]) rect(g, x + s, 54, 6, FLOOR - 40, Z.pal[1]);
      for (let y = 90; y < FLOOR; y += 44) rect(g, x, y, 78, 2, Z.pal[1]);
      on('lift', x + 39, 70, { h: FLOOR - 130, color: Z.glow[0] });
      hazard(g, x - 6, FLOOR - 14, 90, 9);
    } else { // stacked freight, and the crane working it
      for (let c = 0; c < 7; c++) for (let i = 0, k = randInt(2, 5); i < k; i++) {
        const x = 40 + c * 44, y = FLOOR - 4 - (i + 1) * 21, col = choose(['#8f4526', '#2f6284', '#7d7a34', '#74364e', '#465560']);
        rect(g, x, y, 42, 20, col);
        rect(g, x, y, 42, 2, 'rgba(255,255,255,0.22)');
        for (let q = 4; q < 42; q += 5) rect(g, x + q, y + 3, 1.6, 15, 'rgba(0,0,0,0.28)');
        if (Math.random() < 0.3) label(g, '#ffffff', x + 6, y + 6, 3, 0.9);
      }
      on('claw', 40, 54, { w: 300, drop: 190, color: Z.glow[0] });
    }
  },
  coolant(g, w, Z, on, n) {
    pipe(g, Z.pal, 0, 44, w, 34, 80);
    const xs = n % 2 ? [w * 0.2, w * 0.66] : [w * 0.44];
    for (const x of xs) {
      drum(g, { pal: Z.pal }, x, 40, 56, FLOOR);
      for (let y = 110; y < FLOOR; y += 96) {
        rect(g, x - 6, y, 68, 13, Z.pal[1]);
        rect(g, x - 6, y, 68, 2, Z.pal[2]);
        for (let i = 0; i < 6; i++) rect(g, x - 2 + i * 11, y + 5, 3, 3, Z.pal[2]);
      }
      g.fillStyle = '#071014';
      g.beginPath();
      g.arc(x + 28, 260, 15, 0, TAU);
      g.fill();
      g.strokeStyle = Z.pal[2];
      g.lineWidth = 2.5;
      g.stroke();
      on('gauge', x + 28, 260, { r: 12, color: Z.glow[0] });
      rect(g, x + 20, 330, 16, 90, 'rgba(72,240,224,0.35)'); // a sight glass
      on('bubbles', x + 28, 420, { w: 14, h: 88 });
    }
    // A sluice, and what comes out of it.
    const x = n % 2 ? w * 0.44 : w * 0.78;
    rect(g, x - 34, 172, 76, 20, Z.pal[1]);
    rect(g, x - 34, 172, 76, 3, Z.pal[2]);
    on('fall', x + 4, 192, { w: 54, h: FLOOR - 200, color: Z.glow[1] });
    pipe(g, Z.pal, 0, 446, w, 22, 64);
    if (Math.random() < 0.6) on('steam', w * 0.1, 444, {});
  },
  mind(g, w, Z, on, n) {
    const tower = (x, y, bw, hh) => {
      const b = { pal: Z.pal, tone: 'cool', style: 'cells', k: 1.15, light: 0.62 };
      block(g, b, x, y, bw, hh);
      seam(g, [[x + bw * 0.74, y], [x + bw * 0.74, y + hh]], Z.glow[0], 0.7);
      for (let i = 0; i < 3; i++) on('leds', x + 5, y + hh * (0.16 + i * 0.27), { w: bw * 0.6, color: choose([Z.glow[1], '#ff5fd2', '#ffffff']) });
    };
    tower(20, 0, 62, rand(140, 210));
    tower(w * 0.3, rand(210, 270), 74, H);
    tower(w * 0.56, 0, 54, rand(100, 170));
    tower(w * 0.78, rand(240, 310), 66, H);
    if (n % 2) on('eye', w * 0.52, 236, { r: 46, color: Z.glow[0], color2: Z.glow[1] });
    else on('cube', w * 0.5, 232, { r: 34, color: Z.glow[1] });
    // Conduits carrying it all from rack to rack.
    const pts = [[0, 392], [w * 0.2, 392], [w * 0.26, 352], [w * 0.5, 352], [w * 0.56, 392], [w, 392]];
    line(g, pts, Z.pal[2], 5);
    line(g, pts, '#0a0818', 3);
    on('spark', 0, 0, { pts, color: Z.glow[1] });
  },
  forge(g, w, Z, on, n) {
    girder(g, Z.pal, 0, 30, w, 24);
    if (n % 2) { // hammers
      for (const x of [w * 0.16, w * 0.4, w * 0.64]) {
        rect(g, x - 6, 54, 76, 60, Z.pal[1]);
        rect(g, x - 6, 54, 76, 3, Z.pal[2]);
        rect(g, x - 14, FLOOR - 58, 92, 62, Z.pal[1]);
        rect(g, x - 14, FLOOR - 58, 92, 3, '#ffb060');
        glowOn(g, x + 32, FLOOR - 60, 50, '#ff6a1f', 0.7);
        on('hammer', x + 32, 114, { travel: FLOOR - 58 - 114 - 70, pal: Z.pal });
      }
    } else { // a crucible, tipping
      const x = w * 0.42;
      for (const s of [-74, 74]) line(g, [[x + s * 1.4, FLOOR], [x + s, 150]], Z.pal[2], 9);
      for (const s of [-74, 74]) line(g, [[x + s * 1.4, FLOOR], [x + s, 150]], Z.pal[1], 5);
      rect(g, x - 92, 140, 184, 12, Z.pal[2]);
      on('crucible', x, 176, { pal: Z.pal, floor: FLOOR - 26 });
      on('gear', w * 0.86, 250, { r: 58, pal: Z.pal });
      on('gear', w * 0.86 + 46, 334, { r: 38, pal: Z.pal, back: true });
    }
    // A channel of metal along the floor.
    rect(g, 0, FLOOR - 24, w, 30, Z.pal[0]);
    rect(g, 0, FLOOR - 20, w, 9, '#ff8a2e');
    rect(g, 0, FLOOR - 18, w, 3, '#ffe2a0');
    glowOn(g, w / 2, FLOOR - 16, 190, '#ff5a1a', 0.4);
    if (Math.random() < 0.7) on('steam', w * rand(0.2, 0.8), FLOOR - 24, { hot: true });
  },
  core(g, w, Z, on, n) {
    // Field emitters, top and bottom, all aimed at the core.
    const x = w * 0.36;
    for (const s of [0, 1]) {
      const y = s ? FLOOR + 4 : 0, d = s ? -1 : 1, L = 168;
      poly(g, [[x - 44, y], [x - 15, y + d * L * 0.62], [x - 9, y + d * L], [x + 9, y + d * L], [x + 15, y + d * L * 0.62], [x + 44, y]], Z.pal[1]);
      poly(g, [[x - 44, y], [x - 15, y + d * L * 0.62], [x - 9, y + d * L], [x - 3, y + d * L], [x - 8, y + d * L * 0.62], [x - 30, y]], Z.pal[2]);
      for (let i = 1; i < 5; i++) rect(g, x - 40 + i * 6, y + d * i * 26 - 3, 80 - i * 12, 6, Z.pal[0]);
      on('emitter', x, y + d * L, { color: Z.glow[s] });
    }
    // Gantries, with people on them somewhere.
    if (n % 2) {
      const y = 402;
      girder(g, Z.pal, w * 0.5, y, w * 0.5, 14);
      for (let i = 0; i < 9; i++) rect(g, w * 0.5 + i * 20, y - 9, 1, 9, Z.pal[2]);
      rect(g, w * 0.5, y - 9, w * 0.5, 1, Z.pal[2]);
      for (const i of [1, 4, 7]) lamp(g, w * 0.5 + i * 20, y - 11, Z.glow[1], 12);
    }
    pipe(g, Z.pal, 0, 16, w, 18, 56);
  },
};

/** One bay of a strip. Most are painted in one go; the big walls stop for breath (see Easel). */
function* bay(Z, S, n) {
  const w = S.w, [c, g] = canvas(w, H, S.res), live = [];
  const on = (kind, x, y, o = {}) => live.push({ kind, x, y, ph: rand(100), ...o });
  g.lineJoin = 'round';
  if (S.solid) {
    const q = g.createLinearGradient(0, 0, 0, H);
    Z.wall.forEach((col, i) => q.addColorStop(i / 2, col));
    rect(g, 0, 0, w, H, q);
    for (const _ of WALLS[Z.key](g, w, Z, on, n) || []) yield c;
    // The frame between one bay and the next.
    drum(g, { pal: Z.pal }, -9, 0, 18, H);
    drum(g, { pal: Z.pal }, w - 9, 0, 18, H);
    rect(g, 0, 0, w, H, lit(Z.wall[1], 0.3));
  } else BAYS[Z.key](g, w, Z, on, n);
  return { canvas: c, live, w };
}

// ---------------------------------------------------------------- what moves

const LIVE = {
  train(ctx, e, t) { // lights coming up the tunnel
    for (let i = 0; i < 2; i++) {
      const k = (t * 0.07 + e.ph + i / 2) % 1, z = 1 / (0.08 + (1 - k) * 1.6);
      if (z > 5) continue;
      const x = e.x + 24 - z * 4, y = e.y + 13 + z * 9;
      for (const s of [-1, 1]) stamp(ctx, soft(e.color), x + s * z * 5, y, 2 + z * 3.4);
    }
  },
  fan(ctx, e, t) {
    const a = t * 0.9 * e.dir + e.ph;
    ctx.translate(e.x, e.y);
    ctx.rotate(a);
    for (let i = 0; i < 7; i++) {
      ctx.rotate(TAU / 7);
      ctx.fillStyle = e.pal[1];
      ctx.beginPath();
      ctx.moveTo(14, -7);
      ctx.quadraticCurveTo(e.r * 0.6, -30, e.r, -20);
      ctx.lineTo(e.r * 0.97, 14);
      ctx.quadraticCurveTo(e.r * 0.5, 10, 14, 9);
      ctx.fill();
      ctx.strokeStyle = e.pal[2];
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(14, -7);
      ctx.quadraticCurveTo(e.r * 0.6, -30, e.r, -20);
      ctx.stroke();
    }
    ctx.fillStyle = e.pal[2];
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, TAU);
    ctx.fill();
    ctx.fillStyle = e.pal[0];
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, TAU);
    ctx.fill();
  },
  packets(ctx, e, t) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = e.color;
    for (let i = 0; i < 6; i++) {
      const x = ((((i * 0.37 + e.ph) * e.w + t * e.v) % e.w) + e.w) % e.w;
      ctx.fillRect(e.x + x - 9, e.y - 1.2, 18, 2.4);
    }
  },
  melt(ctx, e, t) {
    const [img, , h] = streaks('#ffb347', '#ffe2a0', '#ff5a1a'), off = (t * 70) % h;
    ctx.beginPath();
    ctx.rect(e.x - e.w / 2, e.y, e.w, e.h);
    ctx.clip();
    for (let y = -h + off; y < e.h; y += h) ctx.drawImage(img, e.x - e.w / 2, e.y + y, e.w, h);
  },
  fall(ctx, e, t) {
    const [img, , h] = streaks('#3fd8d0', '#d8ffff', '#1a8f98'), off = (t * 210) % h, a = ctx.globalAlpha;
    ctx.save();
    ctx.beginPath();
    ctx.rect(e.x - e.w / 2, e.y, e.w, e.h);
    ctx.clip();
    ctx.globalAlpha = a * 0.8;
    for (let y = -h + off; y < e.h; y += h) ctx.drawImage(img, e.x - e.w / 2, e.y + y, e.w, h);
    ctx.restore();
    for (let i = 0; i < 4; i++) {
      const k = (t * 0.5 + i / 4 + e.ph) % 1;
      ctx.globalAlpha = a * 0.3 * (1 - k);
      stamp(ctx, soft(e.color), e.x + (i - 1.5) * 18 * (1 + k), e.y + e.h - k * 26, 14 + k * 26);
    }
  },
  steam(ctx, e, t) {
    const a = ctx.globalAlpha, img = e.hot ? billow('#c08a70', '#6a3a30', 1) : billow('#d8f4f4', '#7fa8b0', 1);
    for (let i = 0; i < 4; i++) {
      const k = (t * 0.16 + e.ph + i / 4) % 1;
      ctx.globalAlpha = a * 0.34 * Math.min(1, k * 5) * (1 - k);
      stamp(ctx, img, e.x + Math.sin(k * 5 + i) * 9, e.y - k * 130, 12 + k * 36);
    }
  },
  gauge(ctx, e, t) {
    const a = -2.4 + 1.5 * (0.5 + 0.5 * Math.sin(t * 0.7 + e.ph)) + 0.05 * Math.sin(t * 13 + e.ph);
    ctx.strokeStyle = '#ff5a5a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r);
    ctx.stroke();
  },
  bubbles(ctx, e, t) {
    ctx.fillStyle = 'rgba(230,255,255,0.8)';
    for (let i = 0; i < 5; i++) {
      const k = (t * (0.18 + (i % 3) * 0.05) + i * 0.23 + e.ph) % 1;
      ctx.beginPath();
      ctx.arc(e.x + Math.sin(i * 9 + t * 2) * (e.w * 0.3), e.y - k * e.h, 1.3 + (i % 2), 0, TAU);
      ctx.fill();
    }
  },
  lift(ctx, e, t) {
    const y = e.y + e.h * (0.5 - 0.5 * Math.cos(t * 0.28 + e.ph));
    ctx.strokeStyle = 'rgba(160,180,220,0.6)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y - 30);
    ctx.lineTo(e.x, y);
    ctx.stroke();
    ctx.fillStyle = '#39445f';
    ctx.fillRect(e.x - 31, y, 62, 50);
    ctx.fillStyle = '#8f4526';
    ctx.fillRect(e.x - 25, y + 20, 50, 26);
    ctx.fillStyle = e.color;
    ctx.fillRect(e.x - 31, y, 62, 3);
    stamp(ctx, soft(e.color), e.x, y + 8, 40);
  },
  claw(ctx, e, t) {
    const x = e.x + e.w * (0.5 - 0.5 * Math.cos(t * 0.17 + e.ph)), y = e.y + 14 + e.drop * (0.5 - 0.5 * Math.cos(t * 0.51 + e.ph));
    ctx.strokeStyle = '#8f9dc0';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x - 8, e.y);
    ctx.lineTo(x - 8, y);
    ctx.moveTo(x + 8, e.y);
    ctx.lineTo(x + 8, y);
    ctx.stroke();
    ctx.fillStyle = '#d8a02a';
    ctx.fillRect(x - 17, e.y - 6, 34, 9);
    ctx.fillRect(x - 21, y, 42, 5);
    ctx.fillStyle = '#2f6284';
    ctx.fillRect(x - 20, y + 5, 40, 19);
  },
  leds(ctx, e, t) {
    ctx.fillStyle = e.color;
    const n = Math.floor(e.w / 5), at = Math.floor(t * 7 + e.ph * 50);
    for (let i = 0; i < n * 3; i++) if (((i * 7919 + at * 104729) >>> 3) % 5 < 2) ctx.fillRect(e.x + (i % n) * 5, e.y + Math.floor(i / n) * 5, 3, 3);
  },
  eye(ctx, e, t) { // it's watching you
    ctx.globalCompositeOperation = 'lighter';
    stamp(ctx, soft(e.color), e.x, e.y, e.r * 2.3);
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = e.color;
    for (let i = 0; i < 4; i++) {
      ctx.lineWidth = 3 - i * 0.5;
      const a = t * (i % 2 ? -0.5 : 0.35) * (1 + i * 0.4) + e.ph;
      for (let s = 0; s < 3; s++) {
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * (1.1 - i * 0.18), a + (s * TAU) / 3, a + (s * TAU) / 3 + 1.4);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(e.x - 6 + Math.sin(t * 0.4) * 5, e.y + Math.sin(t * 0.63) * 6, e.r * 0.2 * (1 - 0.9 * Math.max(0, Math.sin(t * 0.9 + e.ph) - 0.97) * 33), 0, TAU);
    ctx.fill();
  },
  cube(ctx, e, t) { // a thought, turning over
    const a = t * 0.5 + e.ph, c = Math.cos(a), s = Math.sin(a), P = [];
    for (const [x, y, z] of [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) {
      const X = x * c - z * s, Z = x * s + z * c, Y = y * 0.88 - Z * 0.47;
      P.push([e.x + X * e.r * 0.8, e.y + Y * e.r * 0.8 + Math.sin(t * 0.8 + e.ph) * 6]);
    }
    ctx.globalCompositeOperation = 'lighter';
    stamp(ctx, soft(e.color), e.x, e.y, e.r * 2.2);
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) {
      ctx.moveTo(P[i][0], P[i][1]);
      ctx.lineTo(P[j][0], P[j][1]);
    }
    ctx.stroke();
  },
  spark(ctx, e, t) {
    ctx.globalCompositeOperation = 'lighter';
    const len = (e.len ||= e.pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - e.pts[i][0], p[1] - e.pts[i][1]), 0));
    for (let n = 0; n < 3; n++) {
      let d = ((t * 0.22 + n / 3 + e.ph) % 1) * len;
      for (let i = 1; i < e.pts.length; i++) {
        const [ax, ay] = e.pts[i - 1], [bx, by] = e.pts[i], L = Math.hypot(bx - ax, by - ay);
        if (d < L) {
          stamp(ctx, soft(e.color), ax + ((bx - ax) * d) / L, ay + ((by - ay) * d) / L, 13);
          break;
        }
        d -= L;
      }
    }
  },
  hammer(ctx, e, t) { // up slowly, down hard
    const k = (t * 0.34 + e.ph) % 1, d = k < 0.12 ? (k / 0.12) ** 2 : k < 0.2 ? 1 : 1 - (k - 0.2) / 0.8, y = e.y + e.travel * d;
    ctx.fillStyle = e.pal[2];
    ctx.fillRect(e.x - 9, e.y, 18, y - e.y + 2);
    ctx.fillStyle = e.pal[1];
    ctx.fillRect(e.x - 30, y, 60, 68);
    ctx.fillStyle = e.pal[2];
    ctx.fillRect(e.x - 30, y, 60, 4);
    ctx.fillStyle = '#ff9a4a';
    ctx.fillRect(e.x - 30, y + 62, 60, 6);
    if (k > 0.11 && k < 0.3) {
      const q = (k - 0.11) / 0.19, by = e.y + e.travel + 70;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#ffd27a';
      ctx.globalAlpha *= 1 - q;
      for (let i = 0; i < 12; i++) { const vx = Math.cos(i * 2.4) * 74, vy = -46 - (i % 5) * 17; ctx.fillRect(e.x + Math.sign(vx) * 24 + vx * q, by + vy * q + 120 * q * q, 2.4, 2.4); }
      stamp(ctx, soft('#ffb347'), e.x, by, 60);
    }
  },
  crucible(ctx, e, t) {
    const k = (t * 0.045 + e.ph) % 1, tip = k < 0.3 ? 0 : k < 0.45 ? (k - 0.3) / 0.15 : k < 0.75 ? 1 : k < 0.9 ? 1 - (k - 0.75) / 0.15 : 0;
    if (tip > 0.75) {
      const [img, , h] = streaks('#ffb347', '#ffe2a0', '#ff5a1a'), x = e.x - 62, y0 = e.y + 34, off = (t * 260) % h;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - 6, y0, 12, e.floor - y0);
      ctx.clip();
      for (let y = -h + off; y0 + y < e.floor; y += h) ctx.drawImage(img, x - 6, y0 + y, 12, h);
      ctx.restore();
      ctx.globalCompositeOperation = 'lighter';
      stamp(ctx, soft('#ff8a2e'), x, e.floor, 70 + 6 * Math.sin(t * 21));
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.translate(e.x, e.y);
    ctx.rotate(-0.95 * tip);
    ctx.fillStyle = e.pal[1];
    ctx.beginPath();
    ctx.moveTo(-54, -24);
    ctx.lineTo(54, -24);
    ctx.lineTo(38, 62);
    ctx.lineTo(-38, 62);
    ctx.fill();
    ctx.fillStyle = e.pal[2];
    ctx.fillRect(-58, -28, 116, 7);
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath();
    ctx.ellipse(0, -28, 50, 6, 0, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    stamp(ctx, soft('#ff7a2a'), 0, -30, 78);
  },
  gear(ctx, e, t) {
    ctx.translate(e.x, e.y);
    ctx.rotate(t * (e.back ? -0.46 : 0.3) + (e.back ? 0.13 : 0));
    ctx.drawImage(cog(e.r, e.pal), -e.r - 8, -e.r - 8, (e.r + 8) * 2, (e.r + 8) * 2);
  },
  emitter(ctx, e, t) {
    ctx.globalCompositeOperation = 'lighter';
    stamp(ctx, soft(e.color), e.x, e.y, 26 + 7 * Math.sin(t * 9 + e.ph));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(e.x - 5, e.y - 1.5, 10, 3);
  },
};
/** A tile of something pouring, seamless from top to bottom. */
const streaks = (a, b, c) => keep(`streaks${a}`, () => {
  const w = 48, h = 160, [cv, g] = canvas(w, h, 1.5);
  rect(g, 0, 0, w, h, c);
  for (let i = 0; i < 70; i++) {
    const x = rand(w), y = rand(h), l = rand(30, 110), q = rand(0.7, 3);
    g.globalAlpha = rand(0.25, 0.9);
    g.fillStyle = i % 3 ? a : b;
    g.fillRect(x, y, q, l);
    g.fillRect(x, y - h, q, l);
  }
  return [cv, w, h];
});
const cog = (r, pal) => keep(`cog${r}${pal[1]}`, () => {
  const s = (r + 8) * 2, [c, g] = canvas(s, s, 2), n = Math.round(r / 3.4);
  g.translate(s / 2, s / 2);
  g.fillStyle = pal[1];
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, d = TAU / n;
    for (const [q, k] of [[0, r - 5], [0.2, r + 6], [0.5, r + 6], [0.7, r - 5]]) g.lineTo(Math.cos(a + q * d) * k, Math.sin(a + q * d) * k);
  }
  g.closePath();
  g.fill();
  g.strokeStyle = pal[2];
  g.lineWidth = 1.6;
  g.stroke();
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    g.beginPath();
    g.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.2, 0, TAU);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = pal[2];
  g.beginPath();
  g.arc(0, 0, r * 0.2, 0, TAU);
  g.fill();
  return c;
});

// ---------------------------------------------------------------- the core itself

/** The planet's core, held in a magnetic cage. `sick` (0 to 1): what the antimatter is doing to it. */
export function drawCore(ctx, x, y, r, t, sick = 0) {
  const a = ctx.globalAlpha, beat = 1 + 0.025 * Math.sin(t * 1.7) + sick * 0.05 * Math.sin(t * 23), R = r * beat * (1 - sick * 0.18);
  const ring = (k, tilt, spin, front) => {
    ctx.beginPath();
    ctx.ellipse(x, y, r * k, r * k * (0.16 + 0.3 * Math.abs(Math.sin(spin))), tilt, front ? 0 : Math.PI, front ? Math.PI : TAU);
    ctx.strokeStyle = '#26315c';
    ctx.lineWidth = 11;
    ctx.stroke();
    ctx.strokeStyle = front ? '#a9c4ff' : '#4a5c96';
    ctx.lineWidth = 2;
    ctx.stroke();
  };
  const rings = [[1.42, 0.25 + Math.sin(t * 0.2) * 0.1, t * 0.21], [1.66, -0.5, t * 0.17 + 1], [1.9, 1.2 + sick * Math.sin(t * 3) * 0.2, t * 0.13 + 2]];
  for (const q of rings) ring(...q, false);
  ctx.globalCompositeOperation = 'lighter';
  stamp(ctx, soft(sick > 0.4 ? '#c8b0ff' : '#ff9a4a'), x, y, R * 3);
  stamp(ctx, soft('#ffe2a0'), x, y, R * 1.75);
  ctx.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, R, 0, TAU);
  ctx.clip();
  const [img, w] = plasma(), off = (t * 9) % w;
  for (let i = 0; i < 3; i++) ctx.drawImage(img, x - R - off + i * w, y - R, w, R * 2);
  // Rounder at the edges.
  const q = ctx.createRadialGradient(x - R * 0.25, y - R * 0.25, R * 0.2, x, y, R);
  q.addColorStop(0, `rgba(255,255,240,${0.55 * (1 - sick)})`);
  q.addColorStop(0.7, 'rgba(255,170,80,0)');
  q.addColorStop(1, 'rgba(120,20,10,0.75)');
  ctx.fillStyle = q;
  ctx.fillRect(x - R, y - R, R * 2, R * 2);
  if (sick > 0) { // the bomb, eating it from the middle
    const b = R * (0.1 + 0.62 * sick) * (1 + 0.06 * Math.sin(t * 31));
    const v = ctx.createRadialGradient(x, y, b * 0.6, x, y, b * 1.35);
    v.addColorStop(0, '#000000');
    v.addColorStop(0.55, 'rgba(40,0,70,0.96)');
    v.addColorStop(0.72, 'rgba(230,200,255,0.95)');
    v.addColorStop(1, 'rgba(160,110,255,0)');
    ctx.fillStyle = v;
    ctx.fillRect(x - R, y - R, R * 2, R * 2);
  }
  ctx.restore();
  // Loops of it, trying to get away.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    const b = i * 1.31 + t * 0.06, k = 0.5 + 0.5 * Math.sin(t * 0.5 + i * 2);
    ctx.save();
    ctx.translate(x + Math.cos(b) * R, y + Math.sin(b) * R);
    ctx.rotate(b);
    ctx.globalAlpha = a * (0.35 + 0.4 * k);
    ctx.strokeStyle = '#ffb060';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * (0.12 + 0.16 * k), R * 0.17, 0, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = a;
  for (const q2 of rings) ring(...q2, true);
}
const plasma = () => keep('plasma', () => {
  const w = 360, h = 240, [c, g] = canvas(w, h, 1);
  rect(g, 0, 0, w, h, '#ff8a2e');
  for (let i = 0; i < 260; i++) {
    const x = rand(w), y = rand(h), r = rand(8, 26), col = choose(['#ffd27a', '#ffb347', '#ff6a1f', '#ffe9b0', '#e8481a']);
    for (const d of [-w, 0, w]) glowOn(g, x + d, y, r, col, 0.35);
    g.fillStyle = lit(choose(['#b02a10', '#ff7a2a']), 0.16);
    for (const d of [-w, 0, w]) {
      g.beginPath();
      g.ellipse(x + d, y, r * 0.8, r * 0.4, rand(3), 0, TAU);
      g.fill();
    }
  }
  return [c, w];
});

/** A jagged discharge between two points; it jumps about 14 times a second. */
export function arc(ctx, x0, y0, x1, y1, t, color, seed) {
  const n = 9, k = Math.floor(t * 14) + seed * 57, a = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  for (const [w, c, q] of [[5, color, 0.25], [1.4, '#ffffff', 0.9]]) {
    ctx.globalAlpha = a * q;
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const u = i / n, j = i && i < n ? Math.sin(k * 12.9 + i * 78.2) * 21 * Math.sin(u * Math.PI) : 0;
      ctx.lineTo(lerp(x0, x1, u) + j * 0.4, lerp(y0, y1, u) + j);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = a;
  ctx.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- a zone

const POD = ['#ffb23e', '#4fe3ff', '#ff5fd2'];

export class Zone {
  /** `now`: the game starts here, so have it all painted already. */
  constructor(i, now) {
    this.Z = ZONES[i];
    this.easel = new Easel(now);
    this.i = i;
    this.t = rand(50);
    this.n = 0;
    this.sick = 0;
    this.strips = [
      { f: 0.09, w: 470, res: 1.4, solid: true, items: [], edge: null },
      { f: 0.32, w: 430, res: 1.8, items: [], edge: null },
    ];
    this.x = null; // where the core hangs
  }

  tick(dt, bg, scroll) {
    this.t += dt;
    this.easel.tick(dt);
    for (const s of this.strips) {
      const left = scroll * s.f, right = left + bg.W + 20;
      s.edge ??= left - 60;
      s.items = s.items.filter((b) => b.x + b.w > left - 10);
      while (s.edge < right && this.easel.free) {
        s.work ??= bay(this.Z, s, this.n++);
        const { value: b, done } = s.work.next();
        this.easel.done(b.canvas || b);
        if (!done) continue;
        s.work = null;
        b.x = s.edge;
        s.edge += b.w;
        s.items.push(b);
      }
    }
    this.easel.now = false;
  }

  draw(ctx, bg, scroll) {
    const a = ctx.globalAlpha, px = bg.scale, Z = this.Z, t = this.t;
    for (const [si, s] of this.strips.entries()) {
      const left = scroll * s.f;
      for (const b of s.items) {
        const x = Math.round((b.x - left) * px) / px;
        if (x > bg.W || x + b.w < 0) continue;
        ctx.drawImage(b.canvas, x, 0, b.canvas.width / s.res, H);
        ctx.save();
        ctx.translate(x, 0);
        for (const e of b.live) {
          ctx.save();
          LIVE[e.kind](ctx, e, t);
          ctx.restore();
        }
        ctx.restore();
      }
      if (!si && Z.key === 'core') {
        this.x ??= bg.W * 0.6;
        drawCore(ctx, this.x, 246, 104, t, this.sick);
        for (let i = 0; i < 4; i++) {
          const on = Math.sin(t * 1.1 + i * 1.7) > 0.45 - this.sick * 0.6, b = this.strips[1].items[1 + (i >> 1)];
          if (on && b) arc(ctx, b.x - scroll * 0.32 + b.w * 0.36, i % 2 ? 336 : 168, this.x + (i % 2 ? 30 : -30), 246 + (i % 2 ? 84 : -84), t, Z.glow[i % 2], i);
        }
      }
      ctx.globalAlpha = a;
    }
    if (Z.key === 'freight') this.drawPods(ctx, bg, scroll, a);
    // Depth: it's darker overhead, where the score is.
    ctx.fillStyle = shade();
    ctx.fillRect(0, 0, bg.W, 90);
  }

  /** Freight pods, through the tubes. */
  drawPods(ctx, bg, scroll, a) {
    const span = bg.W + 300;
    for (const [y, v, l] of [[150, -230, 0], [352, 190, 1]]) for (let i = 0; i < 5; i++) {
      const x = ((((i * 0.21 + (i % 2) * 0.05) * span * 1.02 + v * this.t - scroll * 0.32) % span) + span) % span - 150;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#39445f';
      ctx.beginPath();
      ctx.moveTo(x + 14, y + 8);
      ctx.lineTo(x + 86, y + 8);
      ctx.quadraticCurveTo(x + 104, y + 20, x + 86, y + 32);
      ctx.lineTo(x + 14, y + 32);
      ctx.quadraticCurveTo(x - 4, y + 20, x + 14, y + 8);
      ctx.fill();
      ctx.fillStyle = POD[(i + l) % 3];
      for (let q = 0; q < 3; q++) ctx.fillRect(x + 18 + q * 23, y + 13, 18, 8);
      ctx.globalAlpha = a * 0.6;
      stamp(ctx, soft(POD[(i + l) % 3]), v < 0 ? x : x + 100, y + 20, 26);
    }
    ctx.globalAlpha = a;
  }
}
let shadeFill = null;
function shade() {
  if (!shadeFill) {
    const g = document.createElement('canvas').getContext('2d');
    shadeFill = g.createLinearGradient(0, 0, 0, 90);
    shadeFill.addColorStop(0, 'rgba(0,0,0,0.62)');
    shadeFill.addColorStop(1, 'rgba(0,0,0,0)');
  }
  return shadeFill;
}

// ---------------------------------------------------------------- between levels

export const SLAB = 250; // how thick the floor between two levels is
/** What you drop through: the planet's crust the first time, decks and service crawlways after. */
export const slab = (key) => keep(`slab${key}`, () => {
  const w = 620, [c, g] = canvas(w, SLAB, 1.5);
  if (key === 'crust') {
    const q = g.createLinearGradient(0, 0, 0, SLAB);
    [[0, '#1c1130'], [0.35, '#2c1a30'], [0.7, '#241420'], [1, '#0d0a14']].forEach(([o, col]) => q.addColorStop(o, col));
    rect(g, 0, 0, w, SLAB, q);
    for (let i = 0; i < 90; i++) {
      const x = rand(w), y = rand(20, SLAB - 60), a = rand(8, 34);
      for (const d of [-w, 0, w]) poly(g, [[x + d, y], [x + d + a * 0.6, y - a * 0.3], [x + d + a, y + a * 0.1], [x + d + a * 0.4, y + a * 0.4]], choose(['#3a2440', '#1a0f20', '#4a2f3a', '#120a18']));
    }
    for (let i = 0; i < 12; i++) { const x = rand(w), col = choose(NEON); for (const d of [-w, 0, w]) glowOn(g, x + d, rand(40, 170), rand(10, 26), col, 0.6); }
    // The city's foundations go all the way through it.
    for (let x = 30; x < w; x += 124) drum(g, { pal: ['#17151f', '#332f42', '#7a7391'] }, x, 0, 30, SLAB);
  } else {
    rect(g, 0, 0, w, SLAB, '#0a0c14');
    for (let y = 58; y < SLAB - 50; y += 34) pipe(g, ['#0e1018', '#232838', '#5a6480'], 0, y, w, 16, 62);
    for (let i = 0; i < 16; i++) lamp(g, (i + 0.5) * (w / 16), 47 + (i % 4) * 34, choose(['#ff4058', '#ffb23e', '#4fe3ff']), 14);
  }
  for (const y of [0, SLAB - 34]) {
    rect(g, 0, y, w, 34, '#1b1f2e');
    rect(g, 0, y, w, 2.5, '#7a88a8');
    hazard(g, 0, y + (y ? 5 : 21), w, 8);
    for (let x = 12; x < w; x += 31) rect(g, x, y + (y ? 20 : 9), 3, 3, '#5a6480');
  }
  return [c, w];
});
