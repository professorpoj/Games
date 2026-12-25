// How the 5th Dimensional Eel, its rips and its singularity are drawn. See eel.js.
import { TAU, clamp } from './utils.js';

export const hue = (h, s = 95, l = 66, a = 1) => `hsla(${((h % 360) + 360) % 360},${s}%,${l}%,${a})`;
/** The same, as #rrggbb. */
export const tint = (h) => {
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (0.66 - 0.34 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

/** The two edges of a body, from its spine. `grow` widens it, `shift` slides it across. */
function edges(nodes, grow = 1, shift = 0, wave = null) {
  const L = [], R = [], n = nodes.length;
  for (let i = 0; i < n; i++) {
    const a = nodes[Math.max(0, i - 1)], b = nodes[Math.min(n - 1, i + 1)], p = nodes[i];
    const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
    const w = p.w * grow, o = p.w * shift + (wave ? wave(p.u, i) : 0);
    L.push([p.x + nx * (o + w), p.y + ny * (o + w), nx, ny]);
    R.push([p.x + nx * (o - w), p.y + ny * (o - w), nx, ny]);
  }
  return [L, R];
}

function ribbon(ctx, [L, R]) {
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < L.length; i++) ctx.lineTo(L[i][0], L[i][1]);
  for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.closePath();
}

const line = (ctx, pts) => {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
};

/** A past self: a breathing, shifting sheet of colour. `k` runs from 0 (just now) to 1 (oldest). */
export function paintEcho(ctx, { nodes, head }, k, t) {
  if (nodes.length < 2) return;
  nodes = nodes.filter((p, i) => i < 4 || i % 2 === 0 || i === nodes.length - 1);
  const h = 190 + k * 260 + t * 70, sway = (u) => Math.sin(t * 3.4 + k * 5 + u * 13) * (4 + 15 * k);
  const E = edges(nodes, 1 + 0.35 * k * (0.6 + 0.4 * Math.sin(t * 5 + k * 9)), 0, sway);
  ribbon(ctx, E);
  ctx.fillStyle = hue(h, 100, 55, 0.17 * (1.15 - k));
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = hue(h + 40, 100, 68, 0.6 * (1.1 - k));
  line(ctx, E[0]);
  ctx.stroke();
  ctx.strokeStyle = hue(h - 60, 100, 65, 0.45 * (1.1 - k));
  line(ctx, E[1]);
  ctx.stroke();
  if (head) {
    ctx.save();
    place(ctx, nodes);
    ctx.globalAlpha = 0.5 * (1.1 - k);
    ctx.strokeStyle = hue(h + 20, 100, 72);
    ctx.lineWidth = 1.8;
    skull(ctx, 0.5);
    ctx.stroke();
    ctx.restore();
  }
}

/** Where it will be a moment from now: a pale, running outline. */
export function paintAhead(ctx, pts, t, tip) {
  const n = pts.length;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    pts.forEach(([x, y, dx, dy], i) => {
      const w = 17 * (0.55 + 0.45 * (1 - i / n));
      const X = x - dy * w * s, Y = y + dx * w * s;
      if (i) ctx.lineTo(X, Y);
      else ctx.moveTo(X, Y);
    });
    ctx.setLineDash([10, 9]);
    ctx.lineDashOffset = -t * 90;
    ctx.strokeStyle = 'rgba(214,236,255,0.62)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (tip) {
    const [x, y, dx, dy] = pts[n - 1];
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.scale(0.86, 0.86);
    ctx.strokeStyle = 'rgba(230,244,255,0.7)';
    skull(ctx, 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

/** Move to its head, nose along +x. */
function place(ctx, nodes) {
  const a = nodes[0], b = nodes[Math.min(3, nodes.length - 1)];
  ctx.translate(a.x, a.y);
  ctx.rotate(Math.atan2(a.y - b.y, a.x - b.x));
  if (a.x < b.x) ctx.scale(1, -1); // keep its eyes on top
}

/** The outline of its head and open jaw. */
function skull(ctx, jaw) {
  const c = Math.cos(jaw * 0.62), s = Math.sin(jaw * 0.62), J = (x, y) => [6 + (x - 6) * c - (y - 5) * s, 5 + (x - 6) * s + (y - 5) * c];
  ctx.beginPath();
  ctx.moveTo(-16, -16);
  ctx.bezierCurveTo(-4, -26, 12, -24, 24, -17);
  ctx.bezierCurveTo(36, -12, 47, -9, 49, -3);
  ctx.quadraticCurveTo(48, 2, 40, 2);
  ctx.lineTo(6, 5);
  const pts = [J(36, 7), J(44, 9), J(40, 14), J(20, 17), J(4, 18)];
  ctx.lineTo(...pts[0]);
  ctx.quadraticCurveTo(...pts[1], ...pts[2]);
  ctx.quadraticCurveTo(...pts[3], ...pts[4]);
  ctx.quadraticCurveTo(-6, 18, -16, 16);
}

/**
 * The eel itself. `ghost`: a past pass made solid. `plain`: only an ordinary eel.
 */
export function paintBody(ctx, { nodes, head, tail }, t, { ghost = false, plain = false, hot = false, jaw = 0.4, charge = 0 } = {}) {
  if (nodes.length < 2) return;
  const n = nodes.length, E = edges(nodes), size = plain ? 0.62 : 1;
  const C = plain ? { dark: '#2f3518', mid: '#5d6a30', lit: '#93a052', belly: '#d8cf9a' }
    : ghost ? { dark: '#3a1f6e', mid: '#7a4fd0', lit: '#d9c4ff', belly: '#f3e8ff' } : { dark: '#0b0626', mid: '#23165c', lit: '#5b46c4', belly: '#7ee6ff' };
  ctx.save();
  if (ghost) ctx.globalAlpha = 0.78 + 0.16 * Math.sin(t * 16);
  if (!plain) {
    // Light coming off it.
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const [w, a] of [[74, 0.07], [52, 0.1]]) {
      ctx.strokeStyle = hue(ghost ? 275 : 230 + Math.sin(t) * 40, 100, 60, a);
      ctx.lineWidth = w;
      line(ctx, nodes.map((p) => [p.x, p.y]));
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // Frills down its back and belly, rippling, with rays through them.
  for (const [edge, side, tall] of [[E[0], 1, 1], [E[1], -1, 0.6]]) {
    const fin = edge.map(([x, y, nx, ny], i) => {
      const u = nodes[i].u, h = 21 * size * tall * Math.min(1, Math.max(0, (u - 0.1) * 7)) * Math.min(1, (1.04 - u) * 5) * (0.72 + 0.28 * Math.sin(u * 46 - t * 11));
      return [x + nx * side * h, y + ny * side * h];
    });
    for (let i = 1; i < n; i++) {
      ctx.beginPath();
      ctx.moveTo(edge[i - 1][0], edge[i - 1][1]);
      ctx.lineTo(fin[i - 1][0], fin[i - 1][1]);
      ctx.lineTo(fin[i][0], fin[i][1]);
      ctx.lineTo(edge[i][0], edge[i][1]);
      const c = 180 + nodes[i].u * 300 + t * 80;
      ctx.fillStyle = plain ? 'rgba(120,134,62,0.75)' : ghost ? 'rgba(200,170,255,0.4)' : hue(c, 95, 52, 0.42);
      ctx.fill();
      if (i % 2) continue;
      ctx.beginPath();
      ctx.moveTo(edge[i][0], edge[i][1]);
      ctx.lineTo(fin[i][0], fin[i][1]);
      ctx.strokeStyle = plain ? 'rgba(60,68,28,0.8)' : hue(c, 100, 78, 0.8);
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  }
  // A round body: dark at the edges, lit along the top.
  ribbon(ctx, E);
  ctx.fillStyle = hot ? '#ffffff' : C.dark;
  ctx.fill();
  if (!hot) {
    for (const [grow, shift, color, a] of [[0.8, 0.1, C.mid, 1], [0.5, 0.3, C.lit, 0.65], [0.2, -0.62, C.belly, plain ? 0.8 : 0.35]]) {
      // `shift` slides toward whichever side is up.
      const e = [[], []];
      nodes.forEach((p, i) => {
        const [, , nx, ny] = E[0][i], o = p.w * shift * (ny < 0 ? 1 : -1);
        e[0].push([p.x + nx * (o + p.w * grow), p.y + ny * (o + p.w * grow)]);
        e[1].push([p.x + nx * (o - p.w * grow), p.y + ny * (o - p.w * grow)]);
      });
      ribbon(ctx, e);
      ctx.fillStyle = color;
      ctx.globalAlpha *= a;
      ctx.fill();
      ctx.globalAlpha /= a;
    }
    // Bands of colour running down it, and lights along its side.
    if (!plain) ctx.globalCompositeOperation = 'lighter';
    for (let i = 2; i < n - 1; i++) {
      const p = nodes[i], u = p.u, k = Math.round(u * 42);
      const [lx, ly, nx, ny] = E[0][i], [rx, ry] = E[1][i], q = nodes[Math.min(n - 1, i + 1)];
      if (k % 2 === 0) {
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.quadraticCurveTo(p.x + (q.x - p.x) * 1.5, p.y + (q.y - p.y) * 1.5, rx, ry);
        ctx.strokeStyle = plain ? 'rgba(38,44,16,0.7)' : hue((ghost ? 270 : 170) + u * 330 - t * 130, 100, 62, 0.3 + 0.35 * Math.max(0, Math.sin(u * 22 - t * 6)));
        ctx.lineWidth = Math.max(1.4, p.w * (plain ? 0.24 : 0.3));
        ctx.stroke();
      }
      if (!plain && k % 3 === 0 && p.w > 6) {
        ctx.fillStyle = hue(170 + u * 200 + t * 60, 100, 82, 0.9);
        ctx.beginPath();
        ctx.arc(p.x - nx * p.w * 0.1, p.y - ny * p.w * 0.1, 1.5 + 1.3 * Math.max(0, Math.sin(u * 30 - t * 9)), 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.lineWidth = 1.4;
  for (const [e, h] of [[E[0], 190], [E[1], 305]]) {
    ctx.strokeStyle = plain ? '#222810' : hue(h + 25 * Math.sin(t * 2), 100, 74, 0.85);
    line(ctx, e);
    ctx.stroke();
  }
  if (head) paintHead(ctx, nodes, t, { ghost, plain, hot, jaw, charge, size, C });
  ctx.restore();
}

function paintHead(ctx, nodes, t, { ghost, plain, hot, jaw, charge, size, C }) {
  ctx.save();
  place(ctx, nodes);
  ctx.scale(size * 1.12, size * 1.12);
  const open = plain ? 0.12 + 0.12 * jaw : jaw, c = Math.cos(open * 0.62), s = Math.sin(open * 0.62);
  const J = (x, y) => [6 + (x - 6) * c - (y - 5) * s, 5 + (x - 6) * s + (y - 5) * c];
  // Crown of spines.
  if (!plain) {
    for (let i = 0; i < 5; i++) {
      const a = -2.5 - i * 0.13 + Math.sin(t * 5 + i) * 0.06, L = 30 - i * 3, bx = 12 - i * 8, by = -19 + Math.abs(i - 1);
      ctx.beginPath();
      ctx.moveTo(bx + 4, by + 2);
      ctx.quadraticCurveTo(bx + Math.cos(a) * L * 0.5 + 3, by + Math.sin(a) * L * 0.6 - 4, bx + Math.cos(a) * L, by + Math.sin(a) * L);
      ctx.quadraticCurveTo(bx + Math.cos(a) * L * 0.4 - 3, by + Math.sin(a) * L * 0.3, bx - 5, by + 3);
      ctx.fillStyle = hue(290 - i * 28 + t * 60, 95, 58, 0.9);
      ctx.fill();
    }
  }
  // Inside the mouth.
  ctx.beginPath();
  ctx.moveTo(2, 3);
  ctx.lineTo(42, 0);
  ctx.lineTo(...J(38, 9));
  ctx.closePath();
  if (plain) ctx.fillStyle = '#7a3a34';
  else {
    const q = ctx.createRadialGradient(18, 6, 1, 18, 6, 30);
    q.addColorStop(0, '#ffffff');
    q.addColorStop(0.25, hue(300 + t * 90, 100, 70));
    q.addColorStop(1, '#12022e');
    ctx.fillStyle = q;
  }
  ctx.fill();
  if (charge > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const r = 10 + 34 * charge, q = ctx.createRadialGradient(34, 5, 0, 34, 5, r);
    q.addColorStop(0, `rgba(255,255,255,${0.9 * charge})`);
    q.addColorStop(0.35, hue(t * 700, 100, 65, 0.7 * charge));
    q.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = q;
    ctx.fillRect(34 - r, 5 - r, r * 2, r * 2);
    ctx.restore();
  }
  // Teeth like glass needles.
  ctx.fillStyle = plain ? '#efe9d2' : 'rgba(226,250,255,0.95)';
  const fang = (x, y, l, dir, F = (a, b) => [a, b]) => {
    ctx.beginPath();
    ctx.moveTo(...F(x - 1.7, y));
    ctx.lineTo(...F(x + 1.2, y + l * dir));
    ctx.lineTo(...F(x + 1.7, y));
    ctx.fill();
  };
  const many = plain ? 4 : 8;
  for (let i = 0; i < many; i++) fang(42 - i * (30 / many), 1 + i * 0.2, (plain ? 3 : i % 2 ? 6 : 11 - i * 0.5), 1);
  for (let i = 0; i < many; i++) fang(38 - i * (28 / many), 8, (plain ? 3 : i % 2 ? 10 - i * 0.5 : 6), -1, J);
  // Lower jaw, then the skull.
  const lower = [J(6, 7), J(38, 7), J(45, 9), J(40, 15), J(18, 19), J(-2, 19)];
  ctx.beginPath();
  ctx.moveTo(-15, 15);
  ctx.lineTo(...lower[0]);
  ctx.lineTo(...lower[1]);
  ctx.quadraticCurveTo(...lower[2], ...lower[3]);
  ctx.quadraticCurveTo(...lower[4], ...lower[5]);
  ctx.closePath();
  ctx.fillStyle = hot ? '#ffffff' : C.mid;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = plain ? '#222810' : hue(305, 100, 74, 0.9);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-17, -15);
  ctx.bezierCurveTo(-4, -26, 12, -24, 24, -17);
  ctx.bezierCurveTo(36, -12, 48, -9, 49, -3);
  ctx.quadraticCurveTo(48, 2, 40, 1);
  ctx.quadraticCurveTo(20, 2, 5, 5);
  ctx.quadraticCurveTo(-4, 12, -17, 15);
  ctx.closePath();
  const q = ctx.createLinearGradient(0, -24, 0, 14);
  q.addColorStop(0, C.lit);
  q.addColorStop(0.45, C.mid);
  q.addColorStop(1, C.dark);
  ctx.fillStyle = hot ? '#ffffff' : q;
  ctx.fill();
  ctx.strokeStyle = plain ? '#222810' : hue(190, 100, 76, 0.95);
  ctx.stroke();
  // Gill slits.
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-12 + i * 5, -9 + i);
    ctx.quadraticCurveTo(-16 + i * 5, 0, -10 + i * 5, 8 - i);
    ctx.strokeStyle = plain ? '#2b3114' : hue(320 + i * 30 + t * 100, 100, 70, 0.9);
    ctx.stroke();
  }
  // An eye for each dimension, none of them looking at quite the same moment.
  const eyes = plain ? [[20, -10, 5.2]] : [[23, -11, 6.4], [9, -14, 4.9], [34, -7.5, 3.5], [-2, -13, 3.5], [14, -4.5, 2.8]];
  eyes.forEach(([ex, ey, r], i) => {
    const wink = plain ? 1 : clamp(Math.abs(Math.sin(t * 0.9 + i * 1.3)) * 6, 0.12, 1), look = Math.sin(t * 1.3 + i * 0.8) * r * 0.3;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(1, wink);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = plain ? '#f0edda' : hue(40 + i * 62 + t * 45, 100, 62);
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = plain ? '#222810' : '#ffffff';
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(look, 0, plain ? r * 0.42 : r * 0.22, plain ? r * 0.42 : r * 0.82, 0, 0, TAU);
    ctx.fillStyle = '#0a0418';
    ctx.fill();
    ctx.restore();
  });
  ctx.restore();
}

// ---------------------------------------------------------------- rips

/** A tear in space, across its course. Drawn twice: the hole behind it, then (`lip`) the near edge. */
export function paintRip(ctx, q, k, t, lip = false) {
  if (k <= 0.01) return;
  const long = (q.big ? 104 : 66) * (0.35 + 0.65 * k), wide = (q.big ? 46 : 21) * k * (0.92 + 0.08 * Math.sin(t * 13 + q.hue)), n = q.jag.length / 2;
  const edge = (s, o = 0) => Array.from({ length: n + 1 }, (_, i) => {
    const u = (i / n) * 2 - 1, j = i && i < n ? q.jag[(i + (s > 0 ? n : 0)) % (n * 2)] : 0;
    return [s * (wide * Math.sqrt(1 - u * u) * (1 + j * 0.4) + (i && i < n ? 1.5 : 0)) + o, u * long + j * 5 + Math.sin(t * 19 + i * 2.1) * 1.3 * (i && i < n ? 1 : 0)];
  });
  ctx.save();
  ctx.translate(q.x + (q.hole ? q.hole.dx : 0), q.y);
  ctx.rotate(q.a);
  if (!lip) {
    ctx.beginPath();
    edge(-1).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    edge(1).reverse().forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.closePath();
    ctx.fillStyle = '#04010d';
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Another sky, streaming past on the far side.
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const p = (i / 6 + t * 0.55) % 1, r = p * long * 1.15;
      ctx.beginPath();
      ctx.ellipse(Math.sin(t * 2 + i) * 4, 0, r * 0.45, r, t * 0.8 + i * 0.5, 0, TAU);
      ctx.strokeStyle = hue(q.hue + i * 55 + t * 120, 100, 58, 0.6 * Math.sin(Math.PI * p));
      ctx.lineWidth = 2 + 9 * p;
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 9; i++) {
      const p = (i * 0.37 + t * 0.7) % 1, a = i * 2.4;
      ctx.globalAlpha = p;
      ctx.fillRect(Math.cos(a) * wide * p, Math.sin(a) * long * p, 1.6, 1.6);
    }
    ctx.restore();
  }
  // Its edges, split into colours.
  ctx.globalCompositeOperation = 'lighter';
  for (const [o, color, w] of [[-2.2, 'rgba(255,60,190,0.85)', 2.6], [2.2, 'rgba(60,220,255,0.85)', 2.6], [0, 'rgba(255,255,255,0.95)', 1.5]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    if (lip) {
      ctx.globalAlpha = 0.75;
      line(ctx, edge(1, o));
      ctx.stroke();
    } else for (const s of [-1, 1]) {
      line(ctx, edge(s, o));
      ctx.stroke();
    }
  }
  if (!lip) {
    // Cracks running out from the ends.
    ctx.globalAlpha = 0.7 * k;
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = hue(q.hue + t * 90, 100, 78);
    for (const e of [-1, 1]) {
      for (const j of [0, 1, 2]) {
        const a = (j - 1) * 0.5, L = (20 + 14 * Math.abs(q.jag[j + 3])) * k;
        ctx.beginPath();
        ctx.moveTo(0, e * long);
        ctx.lineTo(Math.sin(a) * L * 0.5 + q.jag[j] * 5, e * (long + Math.cos(a) * L * 0.5));
        ctx.lineTo(Math.sin(a) * L, e * (long + Math.cos(a) * L));
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- the singularity

let lens = null;

/**
 * A black hole. What's behind it is bent round it: light that passes at a distance b came from
 * b - E^2 / b (the lens equation), which turns the sky inside out within the ring. The disc is
 * hot gas in orbit, faster nearer in, and brighter on the side that's coming toward us.
 */
export function paintHole(ctx, x, y, r, t, front) {
  if (r < 1.5) return;
  const E = r * 2.05, out = r * 4.6;
  ctx.save();
  if (!front) {
    const m = ctx.getTransform(), k = m.a, size = Math.min(420, Math.ceil(out * 2 * k * 0.6));
    if (r > 7) {
      lens ||= document.createElement('canvas');
      if (lens.width < size) lens.width = lens.height = size;
      const g = lens.getContext('2d'), sx = x * k + m.e - out * k, sy = y * k + m.f - out * k;
      g.globalCompositeOperation = 'copy';
      g.drawImage(ctx.canvas, sx, sy, out * 2 * k, out * 2 * k, 0, 0, size, size);
      const B = [out, r * 3.7, r * 3, r * 2.5, r * 1.75, r * 1.35, r];
      for (let i = 0; i < B.length - 1; i++) {
        const b = (B[i] + B[i + 1]) / 2, z = b / (b - (E * E) / b); // how much this ring of sky is stretched
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, B[i], 0, TAU);
        ctx.arc(x, y, B[i + 1], 0, TAU, true);
        ctx.clip();
        ctx.translate(x, y);
        ctx.scale(z, z);
        ctx.drawImage(lens, 0, 0, size, size, -out, -out, out * 2, out * 2);
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    const q = ctx.createRadialGradient(x, y, r, x, y, out);
    q.addColorStop(0, 'rgba(255,170,90,0.5)');
    q.addColorStop(0.3, 'rgba(150,80,255,0.2)');
    q.addColorStop(1, 'rgba(60,30,160,0)');
    ctx.fillStyle = q;
    ctx.fillRect(x - out, y - out, out * 2, out * 2);
  }
  ctx.translate(x, y);
  ctx.rotate(-0.28);
  ctx.globalCompositeOperation = 'lighter';
  const disc = () => {
    for (let i = 0; i < 9; i++) {
      const d = r * (1.75 + i * 0.27), w = 5.4 * (d / r / 1.75) ** -1.5; // Kepler: farther out is slower
      const c = ctx.createLinearGradient(-d, 0, d, 0), warm = 46 - i * 4;
      c.addColorStop(0, `hsla(${warm + 6},100%,${84 - i * 3}%,${0.95 - i * 0.075})`);
      c.addColorStop(0.5, `hsla(${warm - 8},100%,60%,${0.62 - i * 0.055})`);
      c.addColorStop(1, `hsla(${warm - 26},100%,46%,${0.36 - i * 0.03})`);
      ctx.strokeStyle = c;
      ctx.lineWidth = r * 0.17;
      ctx.setLineDash([d * (0.9 + (i % 3) * 0.5), d * 0.12]);
      ctx.lineDashOffset = -t * w * d + i * 31;
      ctx.beginPath();
      ctx.ellipse(0, 0, d, d * 0.23, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  };
  if (!front) {
    disc();
    // The far side of the disc, its light bent up over the top and under the bottom.
    for (const [d, w, a, a0, a1] of [[1.42, 0.24, 0.75, Math.PI, TAU], [1.3, 0.12, 0.45, 0, Math.PI]]) {
      const c = ctx.createLinearGradient(-r * d, 0, r * d, 0);
      c.addColorStop(0, `rgba(255,236,190,${a})`);
      c.addColorStop(1, `rgba(255,120,50,${a * 0.45})`);
      ctx.strokeStyle = c;
      ctx.lineWidth = r * w;
      ctx.beginPath();
      ctx.arc(0, 0, r * d, a0, a1);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    // Light in orbit round the edge of it.
    ctx.strokeStyle = 'rgba(255,244,220,0.95)';
    ctx.lineWidth = Math.max(1, r * 0.055);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.05, 0, TAU);
    ctx.stroke();
  } else disc();
  ctx.restore();
}

// ---------------------------------------------------------------- rounds out of time

/** `was(dt)` is where it was dt seconds ago; its trail is drawn from that. */
export function paintChrono(ctx, b, x, y, sprites, was, held) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 4; i > 0; i--) {
    const [px, py] = was(i * 0.055);
    ctx.globalAlpha = 0.34 - i * 0.06;
    ctx.drawImage(sprites.glow(b.color, 5), px - 9, py - 9, 18, 18);
  }
  ctx.globalAlpha = 1;
  ctx.drawImage(sprites.glow(b.color, 7), x - 15, y - 15, 30, 30);
  ctx.globalCompositeOperation = 'source-over';
  // A little clock face, its hand stopped while it hangs there.
  ctx.translate(x, y);
  ctx.fillStyle = '#12062e';
  ctx.strokeStyle = held ? '#ffffff' : b.color;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.arc(0, 0, 6.4, 0, TAU);
  ctx.fill();
  ctx.stroke();
  const a = held ? -Math.PI / 2 : b.t * (b.t < 1.3 ? 9 : -9) - Math.PI / 2;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(a) * 4.6, Math.sin(a) * 4.6);
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(a * 0.3) * 3, Math.sin(a * 0.3) * 3);
  ctx.stroke();
  ctx.restore();
}
