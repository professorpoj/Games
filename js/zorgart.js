// Artwork of the Armada Arsenal MegaZorg: a colossal machine in the shape of a god off a temple
// wall. A falcon's head under a ram-horned crown, a lion for a chest, a ram for a shoulder, wings,
// and a serpent for a tail.
//
// It's painted in layers, the way it comes apart: gold and lapis armour outside, bare steel under
// that, and inside the machinery that makes its power. Every piece is painted twice: as metal, and
// again as just the parts of it that light up when there's current (`lit`).
import { TAU, mulberry32, hexToRgba, lerp } from './utils.js';

// Metals and stones, from the deepest shadow to the glint.
const MAT = {
  gold: ['#341c05', '#84500f', '#d2942a', '#ffd670', '#fff8d8'],
  lapis: ['#070b2c', '#12206c', '#2343bd', '#6d98ff', '#e0eaff'],
  turq: ['#052a2a', '#0d605c', '#20ab9d', '#86f2e0', '#eefffc'],
  carn: ['#340904', '#821e10', '#d64626', '#ff9b74', '#fff0e6'],
  steel: ['#0b0e16', '#272e3d', '#505d74', '#9caac6', '#f2f7ff'],
  iron: ['#06070c', '#141822', '#29303e', '#57647c', '#b4c1d8'],
  copper: ['#290d04', '#6c2d12', '#b95d2c', '#ffb07c', '#fff2e4'],
};
const OUT = '#090510';
export const POWER = '#6ff0ff', AMBER = '#ffc24a', HEART = '#ff5fd2';
const RES = 2;

// ---------------------------------------------------------------- paint

let LIT = false; // painting only what glows

function metal(c, mat, x0, y0, x1, y1) {
  const q = c.createLinearGradient(x0, y0, x1, y1), [deep, dark, body, light, glint] = MAT[mat];
  [[0, light], [0.07, glint], [0.19, light], [0.46, body], [0.78, dark], [1, deep]].forEach(([o, k]) => q.addColorStop(o, k));
  return q;
}
const path = (d) => (typeof d === 'string' ? new Path2D(d) : d);

/** A solid piece of metal, lit from (x0, y0) to (x1, y1), with a bevel round its edge. */
function form(c, d, mat, lit, { line = 2.2, inside, bevel = 1 } = {}) {
  const p = path(d);
  c.lineJoin = c.lineCap = 'round';
  if (LIT) { // it hides the lights under it, and its own stop at its edge
    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.fill(p);
    c.restore();
    c.save();
    c.clip(p);
    inside?.(c);
    c.restore();
    return;
  }
  c.fillStyle = metal(c, mat, ...lit);
  c.fill(p);
  c.save();
  c.clip(p);
  if (bevel) {
    for (const [dx, dy, color, w] of [[-1.5, -1.7, 'rgba(0,0,0,0.42)', 3.4], [1.1, 1.3, hexToRgba(MAT[mat][4], 0.6), 2.4]]) {
      c.save();
      c.translate(dx * bevel, dy * bevel);
      c.strokeStyle = color;
      c.lineWidth = w * bevel;
      c.stroke(p);
      c.restore();
    }
  }
  inside?.(c);
  c.restore();
  c.strokeStyle = OUT;
  c.lineWidth = line;
  c.stroke(p);
  c.strokeStyle = hexToRgba(MAT[mat][3], 0.6);
  c.lineWidth = 0.6;
  c.stroke(p);
}

/** An engraved line. With the power on it's what lights up. */
function groove(c, d, color = AMBER, w = 1) {
  const p = path(d);
  c.lineJoin = c.lineCap = 'round';
  if (LIT) {
    for (const [k, a] of [[7, 0.12], [3.6, 0.3], [1.7, 0.85]]) {
      c.strokeStyle = hexToRgba(color, a);
      c.lineWidth = w * k;
      c.stroke(p);
    }
    c.strokeStyle = '#ffffff';
    c.lineWidth = w * 0.6;
    c.stroke(p);
    return;
  }
  c.save();
  c.translate(0.6, 0.8);
  c.strokeStyle = 'rgba(255,255,255,0.3)';
  c.lineWidth = w * 0.9;
  c.stroke(p);
  c.restore();
  c.strokeStyle = 'rgba(10,4,2,0.75)';
  c.lineWidth = w * 1.5;
  c.stroke(p);
}
/** A light: an eye, a lens, a vent. */
function lamp(c, d, color, off = '#1a0f14') {
  const p = path(d);
  if (!LIT) {
    c.fillStyle = off;
    c.fill(p);
    c.strokeStyle = OUT;
    c.lineWidth = 1.6;
    c.stroke(p);
    return;
  }
  c.save();
  c.shadowColor = color;
  c.shadowBlur = 14;
  c.fillStyle = color;
  c.fill(p);
  c.fill(p);
  c.shadowBlur = 0;
  c.clip(p);
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.fillStyle = 'rgba(255,255,255,0.45)';
  c.fill(p);
  c.stroke(p);
  c.restore();
}
/** A hose, a bar or a horn: round, lit from above. */
function tube(c, d, w, mat, line = 2.4) {
  const p = path(d), [deep, dark, body, light] = MAT[mat];
  c.lineJoin = c.lineCap = 'round';
  if (LIT) {
    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.lineWidth = w;
    c.stroke(p);
    c.restore();
    return;
  }
  for (const [k, color, dy] of [[w + line, OUT, 0], [w, deep, 0], [w * 0.8, dark, -w * 0.06], [w * 0.55, body, -w * 0.12], [w * 0.2, light, -w * 0.2]]) {
    c.save();
    c.translate(dy * 0.5, dy);
    c.strokeStyle = color;
    c.lineWidth = k;
    c.stroke(p);
    c.restore();
  }
}
const disc = (x, y, r) => {
  const p = new Path2D();
  p.arc(x, y, r, 0, TAU);
  return p;
};
const poly = (pts) => {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
};
function rivets(c, pts, r = 1.3, mat = 'gold') {
  if (LIT) return;
  for (const [x, y] of pts) {
    c.fillStyle = 'rgba(0,0,0,0.6)';
    c.fill(disc(x + 0.5, y + 0.7, r + 0.5));
    c.fillStyle = MAT[mat][3];
    c.fill(disc(x, y, r));
  }
}
const along = (x0, y0, x1, y1, n) => Array.from({ length: n }, (_, i) => [lerp(x0, x1, n > 1 ? i / (n - 1) : 0), lerp(y0, y1, n > 1 ? i / (n - 1) : 0)]);

// Signs from the temple walls, each in a box 10 x 12.
const SIGNS = [
  'M5 6C1.6 4 2 0 5 0S8.4 4 5 6V12M1.6 7H8.4',                                               // ankh
  'M0 5C3 1 7 1 10 4C7 8 3 8 0 5M5 3.4A1.4 1.4 0 1 0 5.1 3.4M4 7L3 11M6 7C7 10 9.4 10 9 8',  // eye of Horus
  'M0 4L2 2L4 4L6 2L8 4L10 2M0 7L2 5L4 7L6 5L8 7L10 5M0 10L2 8L4 10L6 8L8 10L10 8',          // water
  'M1 6A4 4 0 1 0 9 6A4 4 0 1 0 1 6M4.6 6A.5.5 0 1 0 5.4 6A.5.5 0 1 0 4.6 6',                // the sun
  'M5 12V4C2.6 3 3 1 5 0C7 1 7.4 3 5 4',                                                     // reed
  'M0 3L3 1.6C5.4 1.6 5 5 8 7L10 9.4H5.6V12M3 1.6C1.6 6 3 9.4 5.6 9.4',                      // bird
  'M3 2A2 2 0 1 0 7 2A2 2 0 1 0 3 2M2 7C2 11 8 11 8 7C8 4 2 4 2 7M5 4.4V10M2 6L0 4M8 6L10 4M2 8.6L0 11M8 8.6L10 11', // scarab
  'M5 12V3L2 2.4L4.4 0M3.8 12H6.2',                                                          // sceptre
  'M4 12V5M6 12V5M2 1H8M2 3H8M2 5H8',                                                        // pillar
  'M0 9C2 5 4 11.6 6 7.4C7 4 9 4.4 10 2',                                                    // viper
  'M1 11H9L7.6 3H2.4ZM3 3C3 0 7 0 7 3',                                                      // jar
].map((d) => new Path2D(d));
/** A line of inscription, across or down. */
function script(c, x, y, n, k, color, down, seed = 1, a = 0) {
  const rnd = mulberry32(seed);
  c.save();
  c.translate(x, y);
  c.rotate(a);
  for (let i = 0; i < n; i++) {
    c.save();
    c.translate(down ? 0 : i * 12.5 * k, down ? i * 14.5 * k : 0);
    c.scale(k, k);
    groove(c, SIGNS[Math.floor(rnd() * SIGNS.length)], color, 1.15);
    c.restore();
  }
  c.restore();
}
/** A royal name ring with an inscription in it. */
function cartouche(c, x, y, w, h, mat, seed, color = POWER) {
  const p = new Path2D();
  p.roundRect(x, y, w, h, Math.min(w, h) / 2);
  form(c, p, mat, [x, y, x + w * 0.4, y + h * 1.4], { line: 1.8, bevel: 0.7 });
  if (!LIT) {
    c.strokeStyle = MAT.gold[3];
    c.lineWidth = 1.7;
    c.stroke(p);
  }
  const down = h > w, k = (down ? w : h) / 17;
  script(c, x + (down ? w / 2 - 5 * k : 6 * k), y + (down ? 6 * k : h / 2 - 6 * k), Math.floor(((down ? h : w) - 8 * k) / ((down ? 14.5 : 12.5) * k)), k, color, down, seed);
}
/** Warning stripes. */
function hazard(c, x, y, w, h) {
  if (LIT) return;
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = '#14100c';
  c.fillRect(x, y, w, h);
  c.fillStyle = '#e0a326';
  for (let i = -h; i < w + h; i += 9) c.fill(poly([[x + i, y + h], [x + i + h, y], [x + i + h + 4.5, y], [x + i + 4.5, y + h]]));
  c.restore();
}
/** Slats with heat behind them. */
function vent(c, x, y, w, h, n, color = '#ff7a2a') {
  for (let i = 0; i < n; i++) {
    const yy = y + (i * h) / n, p = new Path2D();
    p.roundRect(x, yy, w, (h / n) * 0.5, 1);
    lamp(c, p, color, '#0a0608');
  }
}
/** Rows of little feathers, for wings and breastplates. */
function scales(c, x0, y0, x1, y1, r, mats) {
  if (LIT) return;
  let row = 0;
  for (let y = y1; y > y0 - r; y -= r * 0.78, row++) {
    const mat = MAT[mats[row % mats.length]];
    for (let x = x0 - (row % 2) * r * 0.5; x < x1 + r; x += r) {
      const p = new Path2D();
      p.moveTo(x - r * 0.52, y - r * 0.6);
      p.quadraticCurveTo(x - r * 0.52, y + r * 0.35, x, y + r * 0.52);
      p.quadraticCurveTo(x + r * 0.52, y + r * 0.35, x + r * 0.52, y - r * 0.6);
      p.closePath();
      const q = c.createLinearGradient(x - r * 0.5, y - r * 0.6, x + r * 0.4, y + r * 0.6);
      q.addColorStop(0, mat[3]);
      q.addColorStop(0.45, mat[2]);
      q.addColorStop(1, mat[1]);
      c.fillStyle = q;
      c.fill(p);
      c.strokeStyle = 'rgba(8,4,14,0.8)';
      c.lineWidth = 0.9;
      c.stroke(p);
    }
  }
}

// ---------------------------------------------------------------- the pieces
//
// Those that turn are painted about their joint, pointing along +x. The rest are painted where they
// sit on the body, whose middle is at (0, 0). It faces left.

/** Where things are on the body. */
export const AT = {
  neck: [-14, -94], ram: [-106, -62], rear: [98, -72], heart: [-20, 6], dynamo: [4, 128], maw: [-24, 47],
  wings: [[-44, -78], [48, -80]], tail: [70, 168], magazine: [104, 118],
  sockets: [[-58, -101], [-88, 66], [-70, 138], [22, -104]],
};
export const UPPER = 92, FORE = 94;

const PIECES = {
  // The skeleton under everything: spine, ribs, hoses, and the two holes its cores sit in.
  frame: {
    box: [-150, -116, 152, 344],
    paint(c) {
      form(c, 'M-94-74L-58-102L38-102L90-78L99-36L82 32L60 82L68 118L98 222L130 342H-128L-96 222L-66 118L-56 82L-86 32L-104-34Z', 'iron', [-70, -110, 70, 224]);
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) tube(c, `M${-4 + s * 8} ${-66 + i * 25}Q${-4 + s * 62} ${-80 + i * 25} ${-3 + s * (92 - i * 5)} ${-48 + i * 25}`, 8.5 - i * 0.5, 'steel');
      for (const [d, m, w] of [['M-60-90C-90-40-40 0-62 60S-40 120-54 190', 'copper', 4.5], ['M58-88C84-30 40 10 66 58S42 130 62 196', 'carn', 4.5], ['M40-92C60-40 30 20 50 72', 'lapis', 3.6], ['M-44-94C-66-50-30 6-48 72', 'turq', 3.6]]) tube(c, d, w, m);
      for (let y = -92; y < 96; y += 14.5) form(c, `M-15 ${y}L-10 ${y - 5}H3L8 ${y}L3 ${y + 7}H-10Z`, 'steel', [-15, y - 5, 10, y + 8], { line: 1.6, bevel: 0.7 });
      for (const s of [-1, 1]) {
        tube(c, `M${s * 44} 74L${s * 54} 126`, 11, 'iron');
        tube(c, `M${s * 47} 90L${s * 54} 126`, 5.5, 'steel');
      }
      for (const [x, y, r] of [[...AT.heart, 53], [...AT.dynamo, 43]]) {
        form(c, disc(x, y, r), 'steel', [x - r, y - r, x + r, y + r]);
        if (LIT) continue;
        const q = c.createRadialGradient(x, y, 0, x, y, r - 5);
        q.addColorStop(0, '#0b0716');
        q.addColorStop(1, '#020206');
        c.fillStyle = q;
        c.fill(disc(x, y, r - 5));
        rivets(c, Array.from({ length: 16 }, (_, i) => [x + Math.cos((i / 16) * TAU) * (r - 2.6), y + Math.sin((i / 16) * TAU) * (r - 2.6)]), 1.2, 'steel');
      }
    },
  },

  // ---- chest: the lion
  'chest.gold': {
    box: [-126, -120, 122, 108],
    paint(c) {
      form(c, 'M-104-66C-86-98-52-106-14-105C30-106 72-100 97-73C105-40 95 6 75 46C53 84 8 95-20 93C-52 93-80 74-90 43C-102 8-111-30-104-66Z', 'gold', [-80, -100, 60, 96], {
        inside() {
          // Lapis wings across the ribs.
          c.save();
          c.clip(path('M30-54C60-60 84-52 93-40C93-8 84 20 68 46C54 66 36 78 20 82C40 50 44-10 30-54Z'));
          scales(c, 18, -56, 100, 84, 13, ['lapis', 'lapis', 'turq', 'lapis', 'carn']);
          c.restore();
          c.save();
          c.clip(path('M-78-50C-92-46-102-40-104-30C-102 6-92 30-80 50C-74 58-66 64-58 68C-76 40-84-4-78-50Z'));
          scales(c, -110, -52, -56, 74, 13, ['lapis', 'lapis', 'turq', 'lapis', 'carn']);
          c.restore();
          groove(c, 'M30-54C44-10 40 50 20 82', AMBER, 1.2);
          groove(c, 'M-78-50C-84-4-76 40-58 68', AMBER, 1.2);
        },
      });
      // The broad collar, row on row of stones.
      const [nx, ny] = [-14, -100];
      [[72, 13, 'gold', 0], [62, 11, 'carn', 26], [52, 11, 'turq', 22], [42, 11, 'lapis', 18], [32, 11, 'gold', 14]].forEach(([r, w, mat, beads], k) => {
        const p = new Path2D();
        p.arc(nx, ny, r, 0.1, Math.PI - 0.1);
        p.arc(nx, ny, r - w, Math.PI - 0.1, 0.1, true);
        p.closePath();
        form(c, p, mat, [nx - r, ny, nx + r * 0.5, ny + r * 1.1], { line: 1.5, bevel: 0.7 });
        if (LIT) return;
        c.strokeStyle = 'rgba(8,4,14,0.75)';
        c.lineWidth = 1;
        c.beginPath();
        for (let i = 1; i < beads; i++) {
          const a = 0.1 + (i / beads) * (Math.PI - 0.2);
          c.moveTo(nx + Math.cos(a) * (r - 1), ny + Math.sin(a) * (r - 1));
          c.lineTo(nx + Math.cos(a) * (r - w + 1), ny + Math.sin(a) * (r - w + 1));
        }
        c.stroke();
        if (!k) rivets(c, Array.from({ length: 21 }, (_, i) => { const a = 0.2 + (i / 20) * (Math.PI - 0.4); return [nx + Math.cos(a) * 66, ny + Math.sin(a) * 66]; }), 2, 'gold');
      });
      lion(c, 'gold', ['lapis', 'gold']);
    },
  },
  'jaw.gold': { box: [-62, 26, 14, 88], paint: (c) => jaw(c, 'gold') },
  'chest.steel': {
    box: [-126, -120, 122, 108],
    paint(c) {
      form(c, 'M-98-60L-78-90L-40-100H20L72-92L93-66L96-30L78 34L54 74L10 88H-34L-70 72L-88 36L-100-24Z', 'steel', [-84, -96, 60, 92], {
        inside() {
          for (const d of ['M24-98V-40L52 6L40 84', 'M52 6L88 0', 'M-60-96V-52L-76 4L-58 76', 'M-76 4L-100-2', 'M24-40H92']) groove(c, d, '#ff7a2a', 1.3);
          vent(c, 56, -28, 26, 24, 4);
          vent(c, 56, 18, 18, 22, 4);
          hazard(c, 30, -96, 52, 8);
          if (!LIT) {
            c.fillStyle = 'rgba(0,0,0,0.3)';
            for (const [x, y, w, h] of [[30, -78, 40, 26], [-94, -46, 14, 34], [-86, 14, 18, 28]]) c.fillRect(x, y, w, h);
          }
        },
      });
      rivets(c, [...along(-90, -58, -90, 20, 6), ...along(86, -58, 84, 0, 5), ...along(-30, 82, 40, 78, 7), ...along(-66, -88, 14, -94, 7)], 1.8, 'steel');
      script(c, 34, -72, 3, 0.95, POWER, false, 9);
      lion(c, 'steel', ['iron', 'steel']);
    },
  },
  'jaw.steel': { box: [-62, 26, 14, 88], paint: (c) => jaw(c, 'steel') },
  // The heart: a ring of plasma in a cage of magnets.
  'chest.core': {
    box: [-80, -54, 40, 66],
    paint(c) {
      const [x, y] = AT.heart;
      for (let i = 0; i < 14; i++) {
        c.save();
        c.translate(x, y);
        c.rotate((i / 14) * TAU);
        form(c, 'M24-6L46-7.5Q50 0 46 7.5L24 6Q21 0 24-6Z', i % 2 ? 'copper' : 'steel', [24, -8, 34, 9], { line: 1.6, bevel: 0.6 });
        if (!LIT && i % 2) {
          c.strokeStyle = 'rgba(30,8,2,0.7)';
          c.lineWidth = 0.9;
          for (let k = 27; k < 45; k += 2.6) {
            c.beginPath();
            c.moveTo(k, -6);
            c.lineTo(k, 6);
            c.stroke();
          }
        }
        c.restore();
      }
      if (LIT) return;
      c.strokeStyle = MAT.steel[3];
      c.lineWidth = 2;
      c.stroke(disc(x, y, 49));
      c.strokeStyle = OUT;
      c.lineWidth = 2.6;
      c.stroke(disc(x, y, 21));
    },
  },

  // ---- waist: belt and kilt
  'waist.gold': {
    box: [-116, 76, 118, 224],
    paint(c) {
      const n = 13;
      for (let i = 0; i < n; i++) {
        if (i > 4 && i < 8) continue;
        const u0 = i / n, u1 = (i + 1) / n, x = (u, y) => lerp(-62, 66, u) + (u - 0.48) * (y - 98) * 0.62;
        form(c, poly([[x(u0, 98), 98], [x(u1, 98), 98], [x(u1, 222), 222], [x(u0, 222), 222]]), i % 2 ? 'gold' : 'lapis', [x(u0, 100), 98, x(u1, 160) + 14, 170], { line: 1.7, bevel: 0.8 });
      }
      // The apron, and the two cobras that hang from it.
      form(c, 'M-24 98H26L44 222H-46Z', 'gold', [-40, 98, 40, 220], {
        inside() {
          for (let i = 0; i < 6; i++) {
            const y = 122 + i * 18;
            form(c, `M-60 ${y}L0 ${y + 15}L60 ${y}V${y + 9}L0 ${y + 24}L-60 ${y + 9}Z`, ['lapis', 'carn', 'turq'][i % 3], [-40, y, 30, y + 26], { line: 1.3, bevel: 0.5 });
          }
        },
      });
      for (const s of [-1, 1]) tube(c, `M${s * 21} 106C${s * 30} 140 ${s * 26} 170 ${s * 37} 216`, 5.4, 'gold', 2);
      form(c, 'M-70 82Q0 92 72 82L74 104Q0 115-72 104Z', 'gold', [-60, 80, 30, 116], { inside() { script(c, -60, 90, 3, 0.86, AMBER, false, 4); script(c, 34, 90, 3, 0.86, AMBER, false, 7); } });
      cartouche(c, -28, 84, 58, 24, 'lapis', 12);
      rivets(c, [[-66, 88], [-66, 99], [68, 88], [68, 99]], 1.9);
    },
  },
  'waist.steel': {
    box: [-116, 76, 118, 224],
    paint(c) {
      form(c, 'M-62 84H66L74 112L96 222H-94L-72 112Z', 'steel', [-60, 82, 60, 222], {
        inside() {
          for (let i = 0; i < 5; i++) groove(c, `M-110 ${104 + i * 26}H112`, '#ff7a2a', 1.2);
          for (const x of [-66, -42, 48, 70]) vent(c, x - 7, 112, 14, 38, 6);
          hazard(c, -60, 88, 126, 8);
        },
      });
      form(c, 'M-34 100L4 94L42 100L48 128L42 156L4 164L-34 156L-40 128Z', 'iron', [-30, 94, 40, 164], { inside() { groove(c, disc(4, 128, 24), POWER, 1.4); groove(c, 'M4 104V152M-20 128H28M-13 111L21 145M21 111L-13 145', POWER, 1); } });
      rivets(c, Array.from({ length: 12 }, (_, i) => [4 + Math.cos((i / 12) * TAU) * 34, 128 + Math.sin((i / 12) * TAU) * 29]), 2, 'steel');
      for (const s of [-1, 1]) tube(c, `M${4 + s * 40} 172C${4 + s * 56} 190 ${4 + s * 40} 204 ${4 + s * 62} 222`, 8, 'copper');
    },
  },
  // The dynamo's windings. (The rotor turns: see dynamo().)
  'waist.core': {
    box: [-42, 82, 50, 174],
    paint(c) {
      const [x, y] = AT.dynamo;
      for (let i = 0; i < 12; i++) {
        c.save();
        c.translate(x, y);
        c.rotate((i / 12) * TAU);
        form(c, 'M25-5L38-8V8L25 5Z', 'copper', [25, -8, 32, 9], { line: 1.5, bevel: 0.6 });
        if (!LIT) {
          c.strokeStyle = 'rgba(30,8,2,0.75)';
          c.lineWidth = 0.8;
          for (let k = -6; k < 7; k += 2) {
            c.beginPath();
            c.moveTo(27, k * 0.7);
            c.lineTo(37, k);
            c.stroke();
          }
        }
        c.restore();
      }
    },
  },

  // ---- front shoulder: the ram, and the railgun in its mouth
  'ram.gold': { box: [-122, -62, 58, 56], paint: (c) => ram(c, 'gold') },
  'ram.steel': { box: [-122, -62, 58, 56], paint: (c) => ram(c, 'steel') },
  'ram.core': {
    box: [-44, -44, 44, 44],
    paint(c) {
      form(c, 'M-34-22L-18-38H18L34-22V22L18 38H-18L-34 22Z', 'iron', [-30, -38, 24, 38]);
      form(c, disc(0, 0, 31), 'steel', [-26, -26, 26, 26]);
      if (LIT) return;
      c.fillStyle = '#05040a';
      c.fill(disc(0, 0, 27));
      for (const s of [-1, 1]) form(c, `M${s * 26}-9H${s * 40}V9H${s * 26}Z`, 'copper', [-40, -9, 30, 9], { line: 1.6 });
    },
  },
  // ---- rear shoulder: overlapping plates
  'pauldron.gold': {
    box: [-44, -56, 62, 44],
    paint(c) {
      for (const [y, w, mat] of [[22, 40, 'gold'], [8, 46, 'lapis'], [-8, 50, 'gold']]) form(c, `M${-w * 0.66} ${y + 8}C${-w * 0.8} ${y - 26} ${-w * 0.3} ${y - 42} 6 ${y - 42}S${w} ${y - 22} ${w} ${y + 12}Q6 ${y - 8} ${-w * 0.66} ${y + 8}Z`, mat, [-w * 0.6, y - 40, w * 0.6, y + 14]);
      form(c, disc(6, -26, 13), 'carn', [-4, -38, 16, -14], { line: 1.8 });
      for (let i = 0; i < 9; i++) { const a = -Math.PI + (i / 8) * Math.PI; groove(c, `M${6 + Math.cos(a) * 16} ${-26 + Math.sin(a) * 16}L${6 + Math.cos(a) * 21} ${-26 + Math.sin(a) * 21}`, AMBER, 1.3); }
      groove(c, disc(6, -26, 7), AMBER, 1.2);
    },
  },
  'pauldron.steel': {
    box: [-44, -56, 62, 44],
    paint(c) {
      form(c, 'M-30 28L-34-14L-10-44H24L52-16L50 28L10 12Z', 'steel', [-30, -44, 34, 30], { inside() { groove(c, 'M-34-10H52M10-44V12', '#ff7a2a', 1.3); hazard(c, -20, -42, 60, 7); vent(c, 20, -4, 22, 16, 3); } });
      rivets(c, [[-26, 18], [-28, -8], [44, 18], [44, -12], [-6, -30], [20, -30]], 2, 'steel');
    },
  },

  // ---- arms, along +x from the joint
  'upper.gold': {
    box: [-20, -26, 108, 26],
    paint(c) {
      form(c, 'M-6-15C20-22 62-19 92-13V13C62 19 20 22-6 15Z', 'gold', [0, -20, 14, 22]);
      for (const [x, mat] of [[20, 'lapis'], [58, 'carn']]) form(c, `M${x}-19.4C${x + 8}-21 ${x + 14}-20 ${x + 20}-18.4V18.4C${x + 14} 20 ${x + 8} 21 ${x} 19.4Z`, mat, [x, -20, x + 8, 22], { line: 1.6 });
      script(c, 42, -6, 1, 1, AMBER, false, 3);
      script(c, 25, -6, 1, 0.95, POWER, false, 6);
      form(c, disc(0, 0, 17), 'gold', [-13, -14, 12, 15]);
      form(c, disc(0, 0, 9), 'turq', [-7, -8, 7, 8], { line: 1.6 });
      form(c, disc(92, 0, 15), 'gold', [81, -12, 102, 13]);
      groove(c, disc(92, 0, 8), AMBER, 1.2);
    },
  },
  'upper.steel': {
    box: [-20, -26, 108, 26],
    paint(c) {
      tube(c, 'M4-10L88-8', 8, 'copper');
      tube(c, 'M4 10L88 8', 11, 'iron');
      tube(c, 'M40 9L88 8', 6, 'steel');
      form(c, 'M-4-13L34-17L44-9V7L34 13L-4 13Z', 'steel', [0, -16, 12, 16], { inside() { vent(c, 14, -7, 16, 14, 3); } });
      hazard(c, 48, -14, 12, 9);
      form(c, disc(0, 0, 16), 'steel', [-12, -13, 12, 14]);
      form(c, disc(92, 0, 14), 'steel', [82, -11, 101, 12]);
      groove(c, disc(0, 0, 8), '#ff7a2a', 1.3);
      groove(c, disc(92, 0, 7), '#ff7a2a', 1.3);
    },
  },
  // The front gauntlet: what the barrels turn in.
  'gauntlet.gold': {
    box: [-20, -34, 96, 34],
    paint(c) {
      form(c, 'M-4-15L20-27C44-31 60-28 74-22L82-20V20L74 22C60 28 44 31 20 27L-4 15Z', 'gold', [0, -28, 22, 32], { inside() { scales(c, 14, -30, 58, 34, 11, ['lapis', 'turq', 'lapis', 'carn']); } });
      form(c, 'M58-28L78-23V23L58 28Q63 0 58-28Z', 'gold', [58, -26, 72, 28]);
      form(c, 'M-6-16L16-26Q22 0 16 26L-6 16Z', 'gold', [-2, -24, 14, 26]);
      script(c, 2, -6, 1, 1, POWER, false, 5);
      groove(c, 'M66-24Q70 0 66 24', AMBER, 1.6);
      groove(c, 'M74-21Q77 0 74 21', AMBER, 1.2);
    },
  },
  'gauntlet.steel': {
    box: [-20, -34, 96, 34],
    paint(c) {
      form(c, 'M-4-13L18-22H62L80-17V17L62 22H18L-4 13Z', 'steel', [0, -22, 20, 26], { inside() { hazard(c, 24, -22, 32, 7); vent(c, 24, -6, 28, 14, 3); groove(c, 'M62-24V24M18-24V24', '#ff7a2a', 1.4); } });
      tube(c, 'M2 14C20 34 50 32 66 20', 6, 'copper');
      rivets(c, [[10, -12], [10, 12], [70, -11], [70, 11]], 1.9, 'steel');
    },
  },
  // The throwing arm's bracer, ending at the wrist.
  'bracer.gold': {
    box: [-20, -30, 104, 30],
    paint(c) {
      form(c, 'M-4-14C22-25 56-24 92-15V15C56 24 22 25-4 14Z', 'gold', [0, -22, 18, 26]);
      for (const [x, w, mat] of [[12, 9, 'lapis'], [24, 9, 'turq'], [36, 9, 'carn'], [48, 9, 'lapis']]) form(c, `M${x}-21C${x + w * 0.5}-22 ${x + w}-22 ${x + w}-22V22C${x + w} 22 ${x + w * 0.5} 22 ${x} 21Z`, mat, [x, -22, x + 6, 24], { line: 1.4, bevel: 0.6 });
      script(c, 64, -6, 2, 0.95, AMBER, false, 8);
      form(c, 'M86-17H96V17H86Z', 'gold', [86, -16, 95, 18], { line: 1.8 });
    },
  },
  'bracer.steel': {
    box: [-20, -30, 104, 30],
    paint(c) {
      tube(c, 'M4 12L88 10', 8, 'copper');
      form(c, 'M-4-13L20-19H80L94-13V8L80 12H20L-4 11Z', 'steel', [0, -18, 14, 16], { inside() { groove(c, 'M20-20V14M56-20V14', '#ff7a2a', 1.4); vent(c, 26, -9, 24, 14, 3); hazard(c, 60, -16, 20, 7); } });
    },
  },
  // Its claw: the far talons go behind what it's holding, the near ones in front.
  'claw.back': { box: [-8, -34, 52, 30], paint: (c) => { for (const [a, l] of [[-0.75, 34], [-0.3, 38]]) talon(c, a, l); } },
  'claw.front': { box: [-8, -34, 52, 36], paint: (c) => { for (const [a, l] of [[0.25, 36], [1.1, 27]]) talon(c, a, l); form(c, 'M-6-13L10-12L14 0L10 12L-6 13Z', 'steel', [-4, -12, 8, 13], { inside() { groove(c, disc(4, 0, 4), AMBER, 1.2); } }); } },

  // ---- head: the falcon. Its joint is at the middle of the skull.
  'head.gold': {
    box: [-90, -66, 64, 96],
    paint(c) {
      // The royal headcloth.
      const cloth = (d) => {
        form(c, d, 'gold', [-20, -30, 60, 80], {
          inside() {
            if (LIT) return;
            for (let i = 0; i < 12; i++) {
              c.beginPath();
              c.ellipse(-22, 36, 17 + i * 9, 26 + i * 10.4, 0.1, 0, TAU);
              c.strokeStyle = MAT.lapis[2];
              c.lineWidth = 4.6;
              c.stroke();
              c.strokeStyle = MAT.lapis[3];
              c.lineWidth = 0.9;
              c.stroke();
            }
            const q = c.createLinearGradient(0, -30, 60, 60);
            q.addColorStop(0, 'rgba(255,255,255,0.18)');
            q.addColorStop(0.5, 'rgba(0,0,0,0)');
            q.addColorStop(1, 'rgba(0,0,10,0.62)');
            c.fillStyle = q;
            c.fillRect(-90, -66, 160, 170);
          },
        });
      };
      cloth('M4-35C34-37 54-16 57 12C59 42 51 70 40 90L0 92C8 66 8 42 5 24Z');
      falcon(c, 'gold');
      cloth('M-22 21C-19 42-24 68-30 90L-4 93C6 68 8 44 7 20C-2 26-14 26-22 21Z');
      // Brow band.
      form(c, 'M-48-25C-36-41-6-43 9-33L6-26C-8-34-32-33-43-19Z', 'gold', [-40, -42, -10, -20], { line: 1.7 });
    },
  },
  'head.steel': {
    box: [-90, -66, 64, 96],
    paint(c) {
      for (const [d, m, w] of [['M10-14C34-6 40 30 26 86', 'copper', 6], ['M14 0C26 20 20 50 10 88', 'carn', 5], ['M-6 16C4 40-10 66-16 90', 'iron', 11], ['M2-24C46-20 50 40 40 84', 'iron', 7]]) tube(c, d, w, m);
      form(c, 'M4-34L30-28L42-8L34 10L14 18L2 4Z', 'steel', [0, -34, 34, 18], { inside() { vent(c, 16, -20, 16, 18, 4); } });
      falcon(c, 'steel');
      hazard(c, -20, -34, 24, 6);
    },
  },
  beak: { box: [-76, 2, -26, 34], paint: (c) => form(c, 'M-60 12L-69 15C-64 24-50 27-36 23L-34 13Z', 'iron', [-66, 10, -40, 28], { line: 1.8 }) },
  // The crown: the horns of a ram, and between them the sun.
  crown: {
    box: [-112, -112, 88, -22],
    paint(c) {
      for (const s of [-1, 1]) {
        const y = (u) => -43 - u * 20 + Math.sin(u * 8.8 - 0.4) * 10.5 * (0.3 + u * 0.8);
        horn(c, 34, true, (u) => { const dy = (y(u + 0.01) - y(u - 0.01)) / 0.02 / 84; return [-13 + s * (4 + u * 84), y(u), Math.atan2(-1, s * dy), 7.8 * (1 - u) ** 0.7 + 1.2]; });
      }
      form(c, 'M-34-44H8L2-36H-28Z', 'gold', [-30, -46, 4, -34], { line: 1.8 });
      form(c, disc(-13, -71, 28), 'carn', [-34, -92, 6, -46]);
      if (!LIT) {
        c.strokeStyle = MAT.gold[3];
        c.lineWidth = 3;
        c.stroke(disc(-13, -71, 26));
      }
      groove(c, disc(-13, -71, 19), AMBER, 1.6);
      // The cobra on its brow.
      tube(c, 'M-44-30C-54-36-42-44-52-52', 5, 'gold', 2);
      form(c, 'M-58-46C-60-56-54-64-49-64S-42-54-47-46Z', 'turq', [-58, -62, -46, -46], { line: 1.6 });
      lamp(c, disc(-51, -57, 1.6), '#ff4058');
    },
  },

  // ---- wings
  'feather.gold': {
    box: [-6, -14, 108, 14],
    paint(c) {
      const d = 'M0-5C24-11 74-11 97-3Q103 0 97 3C74 11 24 10 0 5Z';
      form(c, d, 'lapis', [10, -10, 22, 13], {
        inside() {
          if (!LIT) {
            for (const [x, w, mat] of [[38, 14, 'turq'], [56, 7, 'carn'], [67, 40, 'gold']]) {
              c.fillStyle = metal(c, mat, x, -10, x + 8, 12);
              c.fillRect(x, -14, w, 28);
              c.fillStyle = 'rgba(8,4,14,0.7)';
              c.fillRect(x - 0.6, -14, 1.2, 28);
            }
            c.strokeStyle = 'rgba(8,4,14,0.35)';
            c.lineWidth = 0.8;
            for (let x = 6; x < 100; x += 4.4) {
              c.beginPath();
              c.moveTo(x, 0);
              c.lineTo(x + 7, -11);
              c.moveTo(x, 0);
              c.lineTo(x + 7, 11);
              c.stroke();
            }
          }
          groove(c, 'M2 0H94', AMBER, 1.3);
        },
      });
    },
  },
  'feather.steel': {
    box: [-6, -14, 108, 14],
    paint(c) {
      form(c, 'M0-5L22-9L80-8L102 2L78 6L20 7L0 5Z', 'steel', [8, -9, 20, 11], { inside() { hazard(c, 12, -9, 14, 18); groove(c, 'M30 0H88', '#ff7a2a', 1.3); } });
      if (LIT) return;
      c.strokeStyle = '#ffffff';
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(24, -8.4);
      c.lineTo(80, -7.4);
      c.lineTo(101, 1.6);
      c.stroke();
    },
  },
  covert: { box: [-4, -12, 52, 12], paint: (c) => form(c, 'M0-7C14-11 34-10 46-2Q49 0 46 2C34 10 14 11 0 7Z', 'turq', [4, -9, 14, 12], { inside() { if (!LIT) { c.fillStyle = metal(c, 'carn', 28, -9, 36, 12); c.fillRect(30, -14, 6, 28); c.fillStyle = metal(c, 'gold', 34, -9, 44, 12); c.fillRect(36, -14, 20, 28); } groove(c, 'M4 0H42', AMBER, 1); } }) },

  // ---- guns, on their own pivots
  'gun.gold': {
    box: [-16, -16, 44, 16],
    paint(c) {
      form(c, 'M4-5H34V5H4Z', 'gold', [4, -5, 8, 6], { line: 1.8, bevel: 0.7 });
      form(c, 'M32-7H41V7H32Z', 'iron', [32, -7, 38, 8], { line: 1.8, bevel: 0.7 });
      form(c, 'M12-7H18V7H12Z', 'lapis', [12, -7, 17, 8], { line: 1.4, bevel: 0.6 });
      form(c, disc(0, 0, 12), 'gold', [-9, -10, 9, 11]);
      groove(c, disc(0, 0, 6), AMBER, 1.2);
    },
  },
  'gun.steel': {
    box: [-18, -18, 54, 18],
    paint(c) {
      for (const y of [-6, 6]) {
        form(c, `M4 ${y - 3.6}H40V${y + 3.6}H4Z`, 'steel', [4, y - 4, 7, y + 5], { line: 1.8, bevel: 0.7 });
        form(c, `M37 ${y - 5}H50V${y + 5}H37Z`, 'iron', [37, y - 5, 42, y + 6], { line: 1.8, bevel: 0.7 });
      }
      form(c, 'M-13-12H8L15-5V5L8 12H-13Z', 'steel', [-12, -12, 8, 13], { inside() { hazard(c, -12, -12, 22, 5); groove(c, 'M-10 2H8', '#ff7a2a', 1.6); } });
    },
  },
  // Six barrels' worth of housing goes round the outside; the barrels turn (see barrels()).
  socket: { box: [-15, -15, 15, 15], paint(c) { form(c, disc(0, 0, 12), 'copper', [-9, -10, 9, 11]); if (LIT) return groove(c, disc(0, 0, 7), POWER, 1.8); c.fillStyle = '#05040a'; c.fill(disc(0, 0, 7)); rivets(c, Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.047) * 9.6, Math.sin(i * 1.047) * 9.6]), 1, 'copper'); } },
  plug: { box: [-22, -12, 14, 12], paint(c) { form(c, 'M-20-6H-6L0-9H10V9H0L-6 6H-20Z', 'copper', [-14, -9, -4, 10]); form(c, 'M-15-7.5H-10V7.5H-15Z', 'gold', [-15, -7, -11, 8], { line: 1.4, bevel: 0.5 }); groove(c, 'M4-9V9', POWER, 1.6); } },

  // ---- the reactors: a pressure vessel you can see into, on four thrusters
  reactor: {
    box: [-42, -62, 42, 60],
    paint(c) {
      for (const s of [-1, 1]) {
        tube(c, `M${s * 14}-34L${s * 34}-38`, 6, 'iron');
        tube(c, `M${s * 14} 32L${s * 34} 38`, 6, 'iron');
        for (let i = 0; i < 7; i++) form(c, `M${s * 15} ${-20 + i * 6}H${s * 27}V${-16.6 + i * 6}H${s * 15}Z`, 'steel', [-27, -20 + i * 6, 10, -10 + i * 6], { line: 1.2, bevel: 0.4 });
      }
      for (const x of [-7, 0, 7]) form(c, `M${x - 2.4}-60H${x + 2.4}V-44H${x - 2.4}Z`, 'steel', [x - 3, -60, x + 3, -44], { line: 1.4, bevel: 0.5 });
      form(c, 'M-18-38C-18-52 18-52 18-38V36C18 50-18 50-18 36Z', 'steel', [-18, 0, 17, 4]);
      for (const y of [-34, 26]) form(c, `M-19 ${y}H19V${y + 9}H-19Z`, 'gold', [-19, y, 14, y + 12], { line: 1.6, bevel: 0.6 });
      hazard(c, -17, 38, 34, 5);
      const w = new Path2D();
      w.roundRect(-10.5, -22, 21, 44, 9);
      form(c, w, 'iron', [-10, -22, 10, 22], { line: 2 });
      const g = new Path2D();
      g.roundRect(-7.5, -19, 15, 38, 6.5);
      lamp(c, g, '#3fbcff', '#06121f');
      if (LIT) { // fuel rods, black against the blue
        c.fillStyle = 'rgba(4,24,60,0.75)';
        for (const x of [-4.6, -0.9, 2.8]) c.fillRect(x, -17, 1.9, 34);
      }
      form(c, disc(24, 27, 6), 'copper', [20, 22, 28, 32], { line: 1.6 });
      if (!LIT) { // the sign everybody knows
        c.fillStyle = '#120a02';
        for (let i = 0; i < 3; i++) {
          c.beginPath();
          c.moveTo(0, 30.5);
          c.arc(0, 30.5, 4.2, -Math.PI / 2 + i * 2.094 - 0.52, -Math.PI / 2 + i * 2.094 + 0.52);
          c.fill();
        }
      }
    },
  },
  thruster: { box: [-13, -9, 13, 12], paint(c) { form(c, 'M-10-6H10L8 8H-8Z', 'steel', [-9, -6, 6, 9], { line: 1.8 }); form(c, 'M-11-8H11V-3H-11Z', 'gold', [-10, -8, 6, -1], { line: 1.5, bevel: 0.5 }); lamp(c, 'M-6 6H6V9H-6Z', '#7fe0ff', '#0a1420'); } },
  tacnuke: {
    box: [-24, -13, 24, 13],
    paint(c) {
      for (const s of [-1, 1]) form(c, `M-12 ${s * 5}L-22 ${s * 11.5}V${s * 4}L-14 ${s * 2}Z`, 'iron', [-20, -10, -12, 10], { line: 1.5, bevel: 0.5 });
      form(c, 'M-15-6.5C-2-9.5 10-8.5 19 0C10 8.5-2 9.5-15 6.5Z', 'gold', [-6, -9, 0, 10]);
      form(c, 'M11-6.6Q16-3.6 20 0Q16 3.6 11 6.6Q13 0 11-6.6Z', 'carn', [12, -6, 16, 7], { line: 1.4, bevel: 0.5 });
      if (!LIT) {
        c.fillStyle = '#120a02';
        for (let i = 0; i < 3; i++) {
          c.beginPath();
          c.moveTo(0, 0);
          c.arc(0, 0, 6, i * 2.094 - 0.52, i * 2.094 + 0.52);
          c.fill();
        }
      }
      lamp(c, disc(0, 0, 1.6), '#ff4058');
      form(c, 'M-11-7.4H-7V7.4H-11Z', 'iron', [-11, -7, -8, 8], { line: 1.2, bevel: 0.4 });
    },
  },

  // ---- the serpent
  'snake.head': {
    box: [-34, -26, 22, 26],
    paint(c) {
      form(c, 'M16-7C4-24-10-24-14-12L-14 12C-10 24 4 24 16 7Z', 'lapis', [-10, -22, 10, 24], { inside() { for (const s of [-1, 1]) groove(c, `M8 ${s * 5}C0 ${s * 16}-8 ${s * 16}-10 ${s * 8}`, POWER, 1.4); } });
      form(c, 'M-8-10C-20-11-30-6-32 0C-30 6-20 11-8 10C-2 6-2-6-8-10Z', 'gold', [-28, -10, -10, 12], { line: 1.8 });
      lamp(c, disc(-20, -5, 2.2), '#ff4058');
      lamp(c, disc(-20, 5, 2.2), '#ff4058');
    },
  },
};

/** The lion's face, in its mane. */
function lion(c, mat, mane) {
  const [x, y] = [-24, 6], gold = mat === 'gold';
  for (const [n, r0, r1, w, m, off] of [[17, 38, 83, 0.3, mane[0], 0.09], [15, 34, 68, 0.34, mane[1], 0.22]]) {
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * TAU, at = (r, d) => [x + Math.cos(a + d) * r, y + Math.sin(a + d) * r * 0.98], down = Math.sin(a) > 0.82 ? 0.84 : 1;
      form(c, gold
        ? (() => { const p = new Path2D(), [ax, ay] = at(r0, -w * 0.62), [bx, by] = at(r1 * down, 0), [cx, cy] = at(r0, w * 0.62), [q0x, q0y] = at((r0 + r1) * 0.56, -w * 0.86), [q1x, q1y] = at((r0 + r1) * 0.56, w * 0.86); p.moveTo(ax, ay); p.quadraticCurveTo(q0x, q0y, bx, by); p.quadraticCurveTo(q1x, q1y, cx, cy); p.closePath(); return p; })()
        : poly([at(r0, -w * 0.6), at(r1 * 0.86 * down, -w * 0.42), at(r1 * 0.96 * down, w * 0.1), at(r0, w * 0.6)]), m, [x + Math.cos(a - 0.6) * r1, y + Math.sin(a - 0.6) * r1, x + Math.cos(a + 0.7) * r0, y + Math.sin(a + 0.7) * r0], { line: 1.7, bevel: 0.8 });
      if (m === 'lapis') { const [px, py] = at(r0 + 8, 0), [qx, qy] = at(r1 * down - 6, 0); groove(c, `M${px} ${py}L${qx} ${qy}`, POWER, 1); }
    }
  }
  if (!LIT) { // the dark of its mouth
    c.fillStyle = '#07030a';
    c.fill(path('M-46 30C-46 56-38 68-24 70S-2 56-2 30Z'));
  }
  for (const s of [-1, 1]) {
    const X = (k) => x + s * k;
    form(c, `M${X(22)}-34C${X(26)}-52 ${X(46)}-50 ${X(46)}-36C${X(46)}-26 ${X(38)}-20 ${X(32)}-20Z`, mat, [X(24) - 10, -50, X(40), -20]);
    form(c, `M${X(27)}-34C${X(30)}-43 ${X(40)}-42 ${X(40)}-35C${X(39)}-29 ${X(35)}-27 ${X(32)}-26Z`, gold ? 'carn' : 'iron', [X(28) - 6, -42, X(38), -26], { line: 1.2, bevel: 0.5 });
  }
  form(c, 'M-62-10C-60-34-44-46-24-46S12-34 14-10C15 8 8 26-3 36L-12 40H-36L-45 36C-56 26-63 8-62-10Z', mat, [-54, -42, 4, 40]);
  for (const s of [-1, 1]) {
    const X = (k) => x + s * k;
    // Cheek, eye and a brow that's never been anything but angry.
    form(c, `M${X(4)} 8C${X(12)} 4 ${X(26)} 8 ${X(28)} 20C${X(26)} 32 ${X(14)} 37 ${X(4)} 33Z`, mat, [X(8) - 12, 4, X(18), 38], { line: 1.7 });
    lamp(c, `M${X(8)}-3L${X(29)}-15C${X(31)}-7 ${X(22)} 2 ${X(9)} 2Z`, gold ? POWER : '#ff4a2a', '#120608');
    form(c, `M${X(3)}-6L${X(32)}-22L${X(34)}-29L${X(20)}-31L${X(3)}-17Z`, gold ? 'lapis' : 'iron', [X(6) - 10, -30, X(20), -4], { line: 1.8 });
    if (!LIT) { c.fillStyle = 'rgba(20,8,2,0.7)'; for (const [kx, ky] of [[12, 19], [17, 24], [12, 27], [20, 17]]) c.fill(disc(X(kx), ky, 1.1)); }
    form(c, `M${X(9)} 33L${X(18)} 33L${X(13)} 52Z`, 'steel', [X(10), 32, X(17), 52], { line: 1.6, bevel: 0.6 }); // fangs
  }
  form(c, 'M-31-34L-17-34L-15 6L-12 14L-24 23L-36 14L-33 6Z', mat, [-32, -34, -14, 24], { line: 1.8 });
  form(c, 'M-34 11C-30 7-18 7-14 11L-24 22Z', gold ? 'carn' : 'iron', [-32, 8, -18, 22], { line: 1.6 });
  if (gold) { groove(c, 'M-24-42V-20', AMBER, 1.3); groove(c, disc(-24, -30, 5), AMBER, 1.2); } else { hazard(c, -40, -44, 32, 6); groove(c, 'M-56 0L-40 20M8 0L-8 20', '#ff7a2a', 1.4); }
}
/** Its lower jaw, hinged at the cheeks. */
function jaw(c, mat) {
  form(c, 'M-49 34C-49 60-40 76-24 78S1 60 1 34L-7 40C-8 54-14 60-24 60S-40 54-41 40Z', mat, [-46, 36, 0, 80]);
  for (const s of [-1, 1]) form(c, `M${-24 + s * 7} 61L${-24 + s * 16} 57L${-24 + s * 13} 44Z`, 'steel', [-24 + s * 8, 44, -24 + s * 15, 62], { line: 1.5, bevel: 0.6 });
  if (mat === 'gold') groove(c, 'M-36 66C-30 71-18 71-12 66', AMBER, 1.2);
  else for (const s of [-1, 1]) tube(c, `M${-24 + s * 22} 38L${-24 + s * 15} 66`, 4, 'copper', 1.8);
}

/** A ram in profile, about its own shoulder joint, its muzzle to the left. */
function ram(c, mat) {
  const gold = mat === 'gold';
  // Two rails, held apart, and the gap a slug goes down.
  for (const y of [18, 30]) form(c, `M-46 ${y - 3}H-112L-116 ${y}L-112 ${y + 3.6}H-46Z`, 'steel', [-60, y - 4, -58, y + 5], { line: 1.8, bevel: 0.6 });
  for (const x of [-104, -92, -80]) form(c, `M${x} 13H${x + 6}V35H${x}Z`, gold ? 'gold' : 'copper', [x, 13, x + 7, 36], { line: 1.5, bevel: 0.6 });
  groove(c, 'M-112 24H-60', POWER, 1.5);
  form(c, 'M34-32C18-46-10-48-30-40C-48-31-64-13-74 5C-82 16-81 27-73 33C-64 38-54 36-46 33C-34 38-20 42-8 40C12 43 34 34 42 14C47-6 45-21 34-32Z', mat, [-56, -44, 14, 42], {
    inside() {
      // The long curve of the nose.
      form(c, 'M-30-41C-50-31-66-12-77 7L-66 13C-56-4-42-20-24-29Z', gold ? 'lapis' : 'iron', [-60, -30, -38, 8], { line: 1.5 });
      groove(c, 'M-80 24C-68 26-58 24-48 20', AMBER, 1.4);
      if (!LIT) {
        c.fillStyle = '#0a0406';
        c.beginPath();
        c.ellipse(-70, 16, 4.6, 2.6, -0.7, 0, TAU);
        c.fill();
      }
      if (gold) scales(c, -28, 6, 40, 44, 11, ['turq', 'lapis']);
      else { vent(c, -24, 14, 22, 18, 3); groove(c, 'M-26 6H42', '#ff7a2a', 1.3); }
    },
  });
  lamp(c, 'M-47-9C-41-17-31-17-27-10C-33-4-41-4-47-9Z', gold ? POWER : '#ff4a2a', '#120608');
  // The horn: a coil, which is just what it is.
  horn(c, 54, gold, (u) => { const a = -2.35 + u * 7.7, r = 38 * (1 - u) ** 0.85 + 7; return [5 + Math.cos(a) * r, -5 + Math.sin(a) * r, a, 9.8 * (1 - u) ** 0.8 + 1.6]; });
}
/** A ridged horn along at(u): [x, y, which way is across it, half its width]. */
function horn(c, n, gold, at) {
  if (LIT) {
    let d = '';
    for (let i = 0; i <= n; i++) { const [x, y] = at(i / n); d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }
    groove(c, d, POWER, 1.6);
    return;
  }
  const side = (i, s) => { const [x, y, a, w] = at(Math.min(1, i / n)); return [x + Math.cos(a) * w * s, y + Math.sin(a) * w * s]; };
  const rim = Array.from({ length: n + 1 }, (_, i) => side(i, 1)).concat(Array.from({ length: n + 1 }, (_, i) => side(n - i, -1)));
  c.lineJoin = 'round';
  c.strokeStyle = OUT;
  c.lineWidth = 5;
  c.stroke(poly(rim));
  for (let i = 0; i < n; i++) {
    const [ax, ay] = side(i, 1), [bx, by] = side(i, -1);
    c.fillStyle = metal(c, gold && i % 2 ? 'gold' : 'copper', ax, ay, bx, by);
    c.fill(poly([side(i, 1), side(i + 1.12, 1), side(i + 1.12, -1), side(i, -1)]));
    if (i % 2) {
      c.strokeStyle = 'rgba(20,6,2,0.75)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(ax, ay);
      c.lineTo(bx, by);
      c.stroke();
    }
  }
}

/** The falcon's skull, to the left. */
function falcon(c, mat) {
  const gold = mat === 'gold', d = 'M8-31C-5-42-29-43-43-32C-51-26-55-20-59-15C-72-13-82-2-82 12C-82 19-80 25-76 28C-74 19-69 14-61 12L-44 13C-36 15-30 21-20 24C-6 27 11 21 17 8C23-6 20-22 8-31Z';
  form(c, d, mat, [-46, -38, 6, 26], {
    inside() {
      // The beak.
      if (!LIT) {
        c.fillStyle = metal(c, gold ? 'iron' : 'steel', -76, -14, -56, 26);
        c.fill(path('M-55-26L-90-22L-94 34L-60 16C-54 8-52-8-55-26Z'));
        c.strokeStyle = OUT;
        c.lineWidth = 1.7;
        c.stroke(path('M-55-26C-52-8-54 8-60 16'));
        c.fillStyle = '#000';
        c.beginPath();
        c.ellipse(-61, -4, 3.4, 1.8, -0.5, 0, TAU);
        c.fill();
      }
      if (gold) {
        // The markings under the eye.
        form(c, 'M-41-3L-37 14L-29 16L-31-3Z', 'lapis', [-42, -4, -30, 16], { line: 1.3, bevel: 0.5 });
        groove(c, 'M-24-3C-20 9-6 13 1 5C5-1 0-6-5-3', POWER, 2);
      } else {
        groove(c, 'M-50 6H-22L-8 18M-22 6L-18-4', '#ff7a2a', 1.5);
        vent(c, -8, -24, 14, 18, 4);
      }
    },
  });
  form(c, 'M-52-15C-44-28-22-29-8-17L-4-13L-13-12C-24-22-40-22-50-10Z', gold ? 'lapis' : 'iron', [-48, -28, -16, -10], { line: 1.6 });
  lamp(c, 'M-49-9C-43-18-27-19-16-10C-26-4-40-2-49-9Z', gold ? AMBER : '#ff3b2a', '#120608');
  if (!LIT) return;
  c.fillStyle = '#1a0608';
  c.fill(disc(-34, -10.5, 3.1));
}
function talon(c, a, l) {
  c.save();
  c.rotate(a);
  form(c, `M4-6L${l * 0.55}-7L${l * 0.62} 0L${l * 0.55} 5L4 6Z`, 'gold', [4, -6, 10, 8], { line: 1.8, bevel: 0.7 });
  form(c, `M${l * 0.55}-6C${l * 0.8}-7 ${l}-2 ${l} ${a > 0.8 ? -12 : 12}C${l * 0.86} 3 ${l * 0.7} 4 ${l * 0.55} 4Z`, 'steel', [l * 0.6, -6, l * 0.8, 10], { line: 1.6, bevel: 0.6 });
  c.restore();
}

// ---------------------------------------------------------------- what turns, drawn live

/** Plasma going round its heart. `p`: how hard it's running (0 to 1). */
export function heart(ctx, glow, t, p) {
  const [x, y] = AT.heart, a = ctx.globalAlpha;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  const R = 74 + 7 * Math.sin(t * 5.2);
  ctx.globalAlpha = a * (0.25 + 0.75 * p);
  ctx.drawImage(glow(HEART, 24), -R, -R, R * 2, R * 2);
  for (const [w, color, q] of [[13, HEART, 0.3], [6.5, '#ffb0ec', 0.7], [2.4, '#ffffff', 1]]) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = a * q * (0.3 + 0.7 * p);
    ctx.lineWidth = w;
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) { const b = (i / 48) * TAU, r = 35 + 2.2 * Math.sin(b * 5 + t * 9) + 1.4 * Math.sin(b * 3 - t * 13); ctx.lineTo(Math.cos(b) * r, Math.sin(b) * r); }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.globalAlpha = a * (0.3 + 0.7 * p);
  for (let i = 0; i < 5; i++) { const b = t * 4.6 + i * 1.257; ctx.drawImage(glow('#ffffff', 6), Math.cos(b) * 35 - 9, Math.sin(b) * 35 - 9, 18, 18); }
  ctx.drawImage(glow('#ffd0f4', 12), -17, -17, 34, 34);
  ctx.restore();
}
/** The dynamo's rotor: four poles, sparking past the windings. `turn`: how far round it's got. */
export function dynamo(ctx, glow, turn, p) {
  const [x, y] = AT.dynamo, a = ctx.globalAlpha;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(TAU / 4);
    ctx.fillStyle = MAT.steel[2];
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(4, -4);
    ctx.lineTo(15, -5);
    ctx.lineTo(23, -10);
    ctx.quadraticCurveTo(26, 0, 23, 10);
    ctx.lineTo(15, 5);
    ctx.lineTo(4, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = i % 2 ? MAT.carn[2] : MAT.lapis[2];
    ctx.fillRect(18.5, -7, 3.6, 14);
  }
  ctx.fillStyle = MAT.gold[2];
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a * p;
  ctx.drawImage(glow(POWER, 20), -48, -48, 96, 96);
  ctx.drawImage(glow('#ffffff', 8), -12, -12, 24, 24);
  ctx.restore();
}
/** The ram's generator: one great copper disc, turning edge on to a magnet. It's how railguns are really fed. */
export function flywheel(ctx, glow, turn, p) {
  const a = ctx.globalAlpha;
  ctx.save();
  ctx.fillStyle = MAT.copper[1];
  ctx.beginPath();
  ctx.arc(0, 0, 25, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 10; i++) {
    const b = turn + (i / 10) * TAU;
    ctx.fillStyle = i % 2 ? MAT.copper[3] : MAT.copper[2];
    ctx.beginPath();
    ctx.moveTo(Math.cos(b) * 9, Math.sin(b) * 9);
    ctx.arc(0, 0, 24, b, b + 0.42);
    ctx.fill();
  }
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 25, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = MAT.steel[3];
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a * p;
  ctx.drawImage(glow(AMBER, 20), -46, -46, 92, 92);
  ctx.drawImage(glow('#ffffff', 6), -11, -11, 22, 22);
  ctx.restore();
}
/** The gauntlet's six barrels. `heat` turns the ends red. */
export function barrels(ctx, turn, heat) {
  const six = Array.from({ length: 6 }, (_, i) => { const b = turn + (i / 6) * TAU; return [Math.cos(b) * 11, Math.sin(b)]; }).sort((p, q) => p[1] - q[1]);
  for (const [y, z] of six) {
    ctx.fillStyle = OUT;
    ctx.fillRect(76, y - 4.4, 53, 8.8);
    ctx.fillStyle = MAT.steel[z > 0 ? 2 : 1];
    ctx.fillRect(76, y - 3.4, 52, 6.8);
    ctx.fillStyle = MAT.steel[z > 0 ? 3 : 2];
    ctx.fillRect(76, y - 2.6, 52, 1.8);
    if (heat > 0.03) {
      ctx.fillStyle = `rgba(255,${Math.round(90 + 90 * heat)},50,${0.85 * heat})`;
      ctx.fillRect(108, y - 3.4, 20, 6.8);
    }
  }
  for (const [x, w] of [[94, 6], [119, 8]]) {
    ctx.fillStyle = OUT;
    ctx.fillRect(x - 1, -17, w + 2, 34);
    ctx.fillStyle = MAT.iron[2];
    ctx.fillRect(x, -16, w, 32);
    ctx.fillStyle = MAT.iron[4];
    ctx.fillRect(x, -15, w, 2.4);
  }
}

// ---------------------------------------------------------------- putting it on screen

const store = new Map();
/** What it takes to be hit this much: scorches, dents, cracks with light in them. */
function batter(c, [x0, y0, x1, y1], wear, seed) {
  const rnd = mulberry32(seed);
  c.globalCompositeOperation = 'source-atop';
  const area = (x1 - x0) * (y1 - y0);
  for (let i = 0; i < (area / 1500) * wear; i++) {
    const x = lerp(x0, x1, rnd()), y = lerp(y0, y1, rnd()), r = 6 + rnd() * 15, q = c.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(8,4,8,${0.55 + rnd() * 0.3})`);
    q.addColorStop(1, 'rgba(8,4,8,0)');
    c.fillStyle = q;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < (area / 2600) * wear; i++) {
    let x = lerp(x0, x1, rnd()), y = lerp(y0, y1, rnd()), a = rnd() * TAU;
    c.beginPath();
    c.moveTo(x, y);
    for (let k = 0; k < 5; k++) c.lineTo((x += Math.cos((a += (rnd() - 0.5) * 1.6)) * (4 + rnd() * 9)), (y += Math.sin(a) * (4 + rnd() * 9)));
    c.lineJoin = 'miter';
    c.strokeStyle = '#080308';
    c.lineWidth = 2.8;
    c.stroke();
    c.strokeStyle = wear > 1 ? '#ff9a4a' : 'rgba(255,140,70,0.55)';
    c.lineWidth = 1;
    c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
}
function sprite(name, lit, wear) {
  const key = `${name}|${lit ? 'lit' : wear}`;
  let s = store.get(key);
  if (s) return s;
  const { box, paint } = PIECES[name], [x0, y0, x1, y1] = box;
  s = document.createElement('canvas');
  s.width = Math.ceil((x1 - x0) * RES);
  s.height = Math.ceil((y1 - y0) * RES);
  const c = s.getContext('2d');
  c.scale(RES, RES);
  c.translate(-x0, -y0);
  if (wear && !lit) { // the same thing, knocked about
    c.drawImage(sprite(name, false, 0), x0, y0, x1 - x0, y1 - y0);
    batter(c, box, wear, name.length * 31 + name.charCodeAt(0));
  } else {
    LIT = lit;
    paint(c);
    LIT = false;
  }
  store.set(key, s);
  return s;
}
/** `glow`: how much of its light is on (0 to 1). `flash`: it's just been hit. */
export function piece(ctx, name, { wear = 0, glow = 0, flash = 0 } = {}) {
  const [x0, y0, x1, y1] = PIECES[name].box, base = sprite(name, false, wear), w = x1 - x0, h = y1 - y0;
  ctx.drawImage(base, x0, y0, w, h);
  if (glow <= 0.02 && flash <= 0) return;
  const a = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  if (flash > 0) {
    ctx.globalAlpha = a * 0.4;
    ctx.drawImage(base, x0, y0, w, h);
  }
  if (glow > 0.02) {
    ctx.globalAlpha = a * Math.min(1, glow);
    ctx.drawImage(sprite(name, true, 0), x0, y0, w, h);
  }
  ctx.globalAlpha = a;
  ctx.globalCompositeOperation = 'source-over';
}
export const boxOf = (name) => PIECES[name].box;
/** There's a lot of it to paint, so it's done ahead of time: one more picture for each call, until there are none left. */
export function paintNext() {
  for (const name of Object.keys(PIECES)) for (const lit of [false, true]) if (!store.has(`${name}|${lit ? 'lit' : 0}`)) return sprite(name, lit, 0);
  return null;
}
/** And a lot to keep once it's dead. */
export const forget = () => store.clear();

/** Break a piece into `n` shards: [middle x, middle y, outline], cut the way plate tears. */
export function shardsOf(name, n) {
  const [x0, y0, x1, y1] = PIECES[name].box, m = 0.16, w = x1 - x0, h = y1 - y0;
  const seeds = Array.from({ length: n }, (_, i) => [lerp(x0 + w * m, x1 - w * m, (i + 0.2 + Math.random() * 0.6) / n), y0 + h * (m + Math.random() * (1 - 2 * m))]);
  return seeds.map(([sx, sy], i) => {
    let cell = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    seeds.forEach(([ox, oy], j) => {
      if (i === j) return;
      // Keep the side of the line between them that's nearer to this one.
      const mx = (sx + ox) / 2, my = (sy + oy) / 2, nx = ox - sx, ny = oy - sy, out = [], d = ([x, y]) => (x - mx) * nx + (y - my) * ny;
      cell.forEach((p, k) => {
        const q = cell[(k + 1) % cell.length], a = d(p), b = d(q);
        if (a <= 0) out.push(p);
        if (a < 0 !== b < 0) { const t = a / (a - b); out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]); }
      });
      cell = out;
    });
    return [sx, sy, cell];
  }).filter(([, , cell]) => cell.length > 2);
}
