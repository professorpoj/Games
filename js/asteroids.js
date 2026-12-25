// Asteroids: loose rocks that now and then fall across the battlefield. They belong to
// nobody and hit whatever is in the way: enemy ships, vehicles, bosses, bullets, your
// wingmen and you. Shots chip them and shove them off course; a big one breaks into
// pieces that share its momentum, and one that reaches the ground bursts into boulders.
import { ROCKS as C, PLAYER, SHIELD, WINGMAN, PULSE, SCROLL_SPEED } from './config.js';
import { throwChunks } from './debris.js';
import { cached, square, trace } from './neon.js';
import { TAU, rand, randInt, clamp, compact, mulberry32, segDist2 } from './utils.js';

const VARIANTS = 4, BASE = 40; // artwork is painted at this radius and scaled

/** Lumpy outlines, the same few every time so the artwork can be reused. */
const SHAPES = Array.from({ length: VARIANTS }, (_, v) => {
  const rng = mulberry32(77 + v * 13);
  const outline = Array.from({ length: 12 }, (_, i) => {
    const a = ((i + rng() * 0.5) / 12) * TAU, q = BASE * (0.84 + rng() * 0.2);
    return [Math.cos(a) * q, Math.sin(a) * q];
  });
  const craters = Array.from({ length: 5 }, () => {
    const a = rng() * TAU, d = BASE * (0.15 + rng() * 0.5);
    return [Math.cos(a) * d, Math.sin(a) * d, BASE * (0.09 + rng() * 0.13)];
  });
  return { outline, craters };
});

export class Asteroids {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.list = [];
    this.timer = rand(...C.every);
  }

  /** A new rock above the top edge. It waits there while the marker flashes, then falls in. */
  spawn(r = rand(...C.r), x = rand(0.12, 1.08) * this.game.W) {
    const vy = rand(...C.fall);
    // Mostly blown back with the scroll, now and then drifting forward.
    return this.add(x, -r - 4, r, rand(-150, 50), vy, C.warn);
  }

  add(x, y, r, vx, vy, wait = 0) {
    const rock = {
      x, y, px: x, py: y, r, vx, vy, wait, a: rand(TAU), av: rand(-2.5, 2.5) * (20 / r), shape: randInt(0, VARIANTS - 1),
      m: (r * r) / 400, hp: (r * r) / C.toughness, flash: 0, safe: 0.12, pulse: null, dead: false,
    };
    this.list.push(rock);
    return rock;
  }

  update(dt) {
    const g = this.game;
    if (g.director.wave >= C.from && (this.timer -= dt) <= 0) {
      this.timer = rand(...C.every);
      const n = g.director.wave >= C.pairFrom && Math.random() < C.pairChance ? 2 : 1;
      for (let i = 0; i < n; i++) this.spawn();
    }
    for (const k of this.list) {
      k.px = k.x;
      k.py = k.y;
      k.flash = Math.max(0, k.flash - dt);
      k.safe -= dt;
      if (k.wait > 0) {
        k.wait -= dt;
        continue;
      }
      k.vy += C.gravity * dt;
      k.x += k.vx * dt;
      k.y += k.vy * dt;
      k.a += k.av * dt;
      if (Math.random() < 0.35) g.particles.smoke(k.x + rand(-0.5, 0.5) * k.r, k.y - k.r * 0.5, k.vx * 0.2, k.vy * 0.2, k.r * 0.22, 0.6, '#5a4a56');
      if (Math.random() < 0.25) g.particles.ember(k.x + rand(-0.6, 0.6) * k.r, k.y - k.r * 0.3, k.vx * 0.3, k.vy * 0.3, 0.4, 2, '#ff9a4c');
      this.collide(k);
      if (k.dead) continue;
      const gy = g.bg.groundY(k.x, g.scroll);
      if (k.y + k.r * 0.8 > gy) this.impact(k, gy);
      else if (k.x < -80 || k.x > g.W + 160 || k.y < -200) k.dead = true;
    }
    compact(this.list);
  }

  /** Rock meets something moving at (vx, vy): its share of the damage goes with its momentum. */
  hitDamage(k, vx, vy) {
    return (C.damage * k.m * Math.hypot(k.vx - vx, k.vy - vy)) / 100;
  }

  collide(k) {
    const g = this.game, p = g.player, reach = k.r * 0.86;
    for (const e of g.enemies) {
      if (e.dead || (e.rock === k && g.time < e.rockAt)) continue;
      const dx = e.x - k.x, dy = e.y - k.y, d = Math.hypot(dx, dy) || 1;
      if (d > reach + e.r * 0.9) continue;
      e.rock = k;
      e.rockAt = g.time + 0.4;
      // Bounce apart along the line between centres, each by the other's mass.
      const nx = dx / d, ny = dy / d, me = (e.r * e.r) / 400;
      const vn = (k.vx - e.vx) * nx + (k.vy - e.vy) * ny;
      const dmg = this.hitDamage(k, e.vx, e.vy), tough = Math.min(e.hp, dmg);
      if (vn > 0) {
        const j = (1.4 * vn * k.m * me) / (k.m + me);
        k.vx -= (j / k.m) * nx;
        k.vy -= (j / k.m) * ny;
        e.vx += (j / me) * nx;
        e.vy += (j / me) * ny;
      }
      g.damageEnemy(e, dmg, e.x - nx * e.r, e.y - ny * e.r);
      this.damage(k, tough * 0.5, k.x + nx * k.r, k.y + ny * k.r);
      if (k.dead) return;
    }
    for (const v of g.vehicles) {
      if (v.dead) continue;
      const part = v.hitTest(k.x, k.y, reach);
      if (!part) continue;
      const kick = clamp(k.m * 0.8, 0.4, 1.6);
      part.ch.vy += 160 * kick; // drives the body down on its springs
      part.ch.pv += clamp((k.x - part.ch.x) / 40, -1, 1) * 2 * kick;
      v.damage(part, this.hitDamage(k, v.u - SCROLL_SPEED, 0), k.x, k.y);
      return this.impact(k, k.y + k.r * 0.5);
    }
    const ms = g.mothership;
    if (ms && ms.state === 'fight') {
      const part = ms.partAt(k.x, k.y, reach);
      if (part) ms.damagePart(part, this.hitDamage(k, 0, 0), k.x, k.y);
      else if (ms.hits(k.x, k.y, reach)) ms.damage(this.hitDamage(k, 0, 0), k.x, k.y);
      if (part || ms.hits(k.x, k.y, reach)) return this.shatter(k, true);
    }
    // Rock stops small rounds; bombs, shells and the like go off on their own terms.
    for (const b of g.eBullets.list) {
      if (b.dead || !C.stops.has(b.kind) || segDist2(k.x, k.y, b.px, b.py, b.x, b.y) > (reach + b.r) ** 2) continue;
      b.dead = true;
      g.particles.hit(b.x, b.y, '#c9b2a4');
    }
    if (!p.alive || p.entry > 0 || p.invuln > 0) return;
    for (const w of p.wings) {
      if (!w.level || w.invuln > 0) continue;
      if (p.shieldOn && this.deflect(k, w.x, w.y, SHIELD.wingRadius)) continue;
      if (!p.shieldOn && Math.hypot(w.x - k.x, w.y - k.y) < reach + WINGMAN.hitRadius) g.wingmanDown(w);
    }
    const n = p.shieldOn && this.deflect(k, p.x, p.y, SHIELD.radius);
    if (n) {
      p.knockX -= n[0] * 260 * Math.min(1.5, k.m);
      p.knockY -= n[1] * 260 * Math.min(1.5, k.m);
    } else if (!p.shieldOn && Math.hypot(p.x - k.x, p.y - k.y) < reach + PLAYER.hitRadius) {
      g.killPlayer();
      this.shatter(k);
    }
  }

  /** Any shield bubble knocks a rock away. Returns the direction it was pushed, or null. */
  deflect(k, x, y, R) {
    const dx = k.x - x, dy = k.y - y, d = Math.hypot(dx, dy) || 1, gap = R + k.r * 0.86;
    if (d > gap) return null;
    const g = this.game, nx = dx / d, ny = dy / d, vn = k.vx * nx + k.vy * ny;
    k.x = x + nx * gap;
    k.y = y + ny * gap;
    if (vn >= 0) return null;
    k.vx -= 1.7 * vn * nx;
    k.vy -= 1.7 * vn * ny;
    k.av = rand(-6, 6);
    for (let i = 0; i < 8; i++) g.particles.add('spark', x + nx * R, y + ny * R, nx * 200 + rand(-120, 120), ny * 200 + rand(-120, 120), 0.25, 2, g.player.shieldColor);
    g.sfx.play('crash');
    return [nx, ny];
  }

  // ------------------------------------------------------------- taking hits

  /** First rock a round of radius r touches. */
  at(x, y, r) {
    return this.list.find((k) => !k.dead && k.wait <= 0 && (k.x - x) ** 2 + (k.y - y) ** 2 < (k.r * 0.95 + r) ** 2);
  }

  /** `vx, vy` is the speed of the round that hit it: it hands over a little momentum. */
  damage(k, d, hx, hy, vx = 0, vy = 0, quiet = false) {
    if (k.dead) return;
    k.hp -= d;
    k.vx += (vx * 0.012 * d) / k.m;
    k.vy += (vy * 0.012 * d) / k.m;
    k.flash = quiet ? 0.03 : 0.05;
    if (!quiet) {
      this.game.particles.hit(hx, hy, '#c9b2a4');
      this.game.sfx.play('strike', 'rock');
    }
    if (k.hp <= 0) {
      if (this.game.player.alive) this.game.addScore(k.r > C.splitAbove ? 150 : 50, k.x, k.y);
      this.shatter(k);
    }
  }

  /** Everything caught in a blast of radius R (full damage at the centre). */
  blast(x, y, R, d, shove = 0) {
    for (const k of this.list) {
      if (k.dead || k.wait > 0) continue;
      const dist = Math.hypot(k.x - x, k.y - y) || 1, f = 1 - Math.max(0, dist - k.r) / R;
      if (f <= 0) continue;
      k.vx += (((k.x - x) / dist) * shove * f) / k.m;
      k.vy += (((k.y - y) / dist) * shove * f) / k.m;
      this.damage(k, d * f, k.x, k.y);
    }
  }

  /** The PULSE sweeping outwards hits each rock once. */
  pulse(bm) {
    for (const k of this.list) {
      if (k.dead || k.wait > 0 || k.pulse === bm || Math.hypot(k.x - bm.x, k.y - bm.y) > bm.r) continue;
      k.pulse = bm;
      this.damage(k, PULSE.damage * bm.mul, k.x, k.y);
    }
  }

  /** Breaks up. Big rocks split into pieces whose sideways kicks cancel out, so momentum is kept. */
  shatter(k, dust = false) {
    if (k.dead) return;
    const P = this.game.particles;
    k.dead = true;
    for (let i = 0; i < 6 + k.r / 3; i++) P.add('debris', k.x + rand(-0.6, 0.6) * k.r, k.y + rand(-0.6, 0.6) * k.r, k.vx * 0.5 + rand(-170, 170), k.vy * 0.5 + rand(-170, 170), rand(0.4, 0.9), rand(2.5, 5.5), i % 3 ? '#7d6a78' : '#b89a8c');
    P.smoke(k.x, k.y, k.vx * 0.2, k.vy * 0.2, k.r * 0.7, 0.7, '#5a4a56');
    this.game.sfx.play('rockBreak');
    if (dust || k.r <= C.splitAbove) return;
    const n = k.r > 26 ? 3 : 2, a0 = rand(TAU), r = k.r / Math.sqrt(n) * 0.92;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU, kick = rand(90, 100);
      this.add(k.x + Math.cos(a) * r, k.y + Math.sin(a) * r, r, k.vx + Math.cos(a) * kick, k.vy + Math.sin(a) * kick);
    }
  }

  /** Hits the ground (or a vehicle): dust, a jolt for anything driving nearby, and boulders. */
  impact(k, gy) {
    const g = this.game, P = g.particles, big = clamp(k.m, 0.3, 2);
    for (let i = 0; i < 10 * big; i++) {
      const a = -Math.PI / 2 + rand(-1.2, 1.2), s = rand(120, 380);
      P.add('debris', k.x, gy - 4, k.vx * 0.3 + Math.cos(a) * s, Math.sin(a) * s, rand(0.5, 1), rand(3, 6), i % 2 ? '#5a4650' : '#8a7078');
    }
    for (let i = 0; i < 5; i++) P.smoke(k.x + rand(-20, 20), gy - 6, rand(-70, 30), rand(-60, -20), rand(8, 14) * big, rand(0.8, 1.3), '#5c4858');
    P.add('glow', k.x, gy - 6, 0, 0, 0.25, 34 * big, '#ffb27a');
    for (const v of g.vehicles) {
      for (const part of v.parts) {
        const f = 1 - Math.abs(part.ch.x - k.x) / 150;
        if (f > 0) part.ch.vy -= 130 * f * big;
      }
    }
    if (k.r > 13) throwChunks(g, k.x, gy - 12, k.r > 22 ? 3 : 2, { size: k.r * 0.5, vx: k.vx * 0.4, look: 'rock' });
    g.shake = Math.max(g.shake, 5 * big);
    g.sfx.play('gravel');
    k.dead = true;
  }

  /** Wiped out along with the wave by a NUKE. */
  clear() {
    for (const k of this.list) if (k.wait <= 0) this.shatter(k, true);
    this.list.length = 0;
  }

  // ------------------------------------------------------------- drawing

  draw(ctx, L, t, sprites) {
    for (const k of this.list) {
      const x = L(k.px, k.x), y = L(k.py, k.y);
      if (k.wait > 0) continue;
      // Friction glow on the leading side.
      const sp = Math.hypot(k.vx, k.vy) || 1, gx = x + (k.vx / sp) * k.r * 0.35, gy = y + (k.vy / sp) * k.r * 0.35, s = k.r * 1.5;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.65;
      ctx.drawImage(sprites.glow('#ff7a3c', k.r * 0.7), gx - s, gy - s, s * 2, s * 2);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(k.r / BASE, k.r / BASE);
      ctx.save();
      ctx.rotate(k.a);
      const hot = k.flash > 0;
      cached(ctx, `rock${k.shape}${hot}`, square(BASE + 6), (c) => paintRock(c, SHAPES[k.shape], hot));
      ctx.restore();
      cached(ctx, 'rockshade', square(BASE), paintShade); // light stays put while the rock tumbles
      ctx.restore();
    }
  }

  /** Flashing marker on the top edge where a rock is about to fall in, leaning the way it will go. */
  drawWarnings(ctx, t) {
    for (const k of this.list) {
      if (k.wait <= 0 || Math.floor(t * 8) % 2) continue;
      const x = clamp(k.x, 14, this.game.W - 14), a = Math.atan2(k.vy, k.vx), s = 7 + k.r * 0.2;
      ctx.save();
      ctx.translate(x, 16);
      ctx.rotate(a);
      ctx.strokeStyle = 'rgba(255,176,122,0.6)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(s + 4, 0);
      ctx.lineTo(s + 66, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffb27a';
      trace(ctx, [[s, 0], [-s * 0.7, -s * 0.8], [-s * 0.3, 0], [-s * 0.7, s * 0.8]]);
      ctx.fill();
      ctx.restore();
    }
  }
}

function paintRock(ctx, { outline, craters }, hot) {
  ctx.lineJoin = 'round';
  trace(ctx, outline);
  ctx.fillStyle = hot ? '#ffffff' : '#80697a';
  ctx.fill();
  if (!hot) {
    // Facets: flat planes from the rim to a raised middle, each its own shade.
    const mid = outline.map(([x, y], i) => [x * (i % 2 ? 0.52 : 0.62), y * (i % 2 ? 0.52 : 0.62)]);
    outline.forEach((a, i) => {
      const j = (i + 1) % outline.length;
      trace(ctx, [a, outline[j], mid[j], mid[i]]);
      ctx.fillStyle = ['#6d5868', '#8d7584', '#765f70', '#9a8290'][(i * 7) % 4];
      ctx.fill();
    });
    for (const [x, y, r] of craters) {
      ctx.fillStyle = '#4c3c4a';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.8, 0.4, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#b9a0a8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.8, 0.4, 0.3, 2.6);
      ctx.stroke();
    }
  }
  trace(ctx, outline);
  ctx.strokeStyle = '#d9c0b4';
  ctx.lineWidth = 2.4;
  ctx.stroke();
}

function paintShade(ctx) {
  const q = ctx.createRadialGradient(-BASE * 0.35, -BASE * 0.4, BASE * 0.1, 0, 0, BASE * 0.86);
  q.addColorStop(0, 'rgba(255,236,214,0.35)');
  q.addColorStop(0.45, 'rgba(40,24,40,0)');
  q.addColorStop(1, 'rgba(24,12,28,0.6)');
  ctx.fillStyle = q;
  ctx.beginPath();
  ctx.arc(0, 0, BASE * 0.86, 0, TAU);
  ctx.fill();
}
