// Pizzaborg Supreme: the whole pie, built like a downtown neon pizza sign. A random
// bonus boss (see PizzaBoss for the fight). It rolls in, flings toppings off its
// spinning rim, and slides a slice open to fire from its core.
import { SUPREME as Z } from './config.js';
import { PizzaBoss } from './pizzaboss.js';
import { CHEESE } from './cheese.js';
import { drawTopping, neon } from './neon.js';
import './toppings.js';
import { TAU, rand, clamp, damp, angleDiff } from './utils.js';

const SLICES = 8;
const SLICE = TAU / SLICES;
const METAL = '#3d4170';
const EDGE = '#a9b0ff';
const BORG_SLICES = [2, 5];           // slices replaced with armour plate
const MUZZLE = Z.coreR + 24;
// Simple stroke letters for the neon sign (in a 10 x 14 box).
const LETTERS = {
  P: [[[0, 14], [0, 0], [8, 0], [10, 3], [8, 7], [0, 7]]],
  I: [[[5, 0], [5, 14]]],
  Z: [[[0, 0], [10, 0], [0, 14], [10, 14]]],
  A: [[[0, 14], [5, 0], [10, 14]], [[2, 9], [8, 9]]],
};

export class Supreme extends PizzaBoss {
  constructor(game, visit) {
    super(game, visit, Z, 'PIZZABORG SUPREME');
    this.beatenText = 'SUPREME PIZZA SLICED';
    this.rx = this.ry = Z.r;
    this.top = Z.r + 30;     // room above and below its centre
    this.bottom = Z.r + 6;
    this.homeX = game.W - Z.r - 24;
    this.x = this.px = game.W + Z.r + 60;
    this.rot = 0;
    this.spin = 7;           // rolls in like a thrown pie
    this.slices = null;      // set when it breaks apart
    const kinds = ['pepperoni', 'mushroom', 'pepperoni', 'olive'];
    if (visit >= 2) kinds.push('pepper', 'pepper');
    if (visit >= 3) kinds.push('anchovy');
    // Spread evenly over the ring between the core and the crust.
    this.setToppings(Array.from({ length: this.tier(Z.toppings) }, (_, i) => {
      const kind = kinds[i % kinds.length];
      return { kind, type: kind, r: 10, ang: i * 2.39996, rad: 40 + 34 * Math.sqrt(((i % 5) + 0.5) / 5) };
    }));
  }

  // ------------------------------------------------------------- hits

  partPos(part) {
    const a = part.ang + this.rot;
    return { x: this.x + Math.cos(a) * part.rad, y: this.y + Math.sin(a) * part.rad };
  }

  /** The round pie; shots can fly in through the open slice to the core. */
  hits(x, y, r, shrink = 1) {
    const dx = x - this.x, dy = y - this.y, d = Math.hypot(dx, dy);
    if (d > Z.r * shrink + r) return false;
    if (this.open < 0.6 || d < Z.coreR + r) return true;
    return Math.abs(angleDiff(this.aim, Math.atan2(dy, dx))) > SLICE / 2 - 0.05;
  }

  /** Flung off with the rim's own speed plus a kick outward. */
  takeOff(e, part) {
    const a = part.ang + this.rot, rim = this.spin * part.rad * 3;
    e.vx = Math.cos(a) * 240 - Math.sin(a) * rim - 170;
    e.vy = Math.sin(a) * 240 + Math.cos(a) * rim;
    e.state = 'flung';
    e.flungT = 0.55;
    e.spinRate = rand(8, 16) * (Math.random() < 0.5 ? -1 : 1);
  }

  /** The topping nearest the player's side goes first. */
  nextTopping() {
    let best = null;
    for (const part of this.parts) if (part.alive && (!best || this.partPos(part).x < this.partPos(best).x)) best = part;
    return best;
  }

  /** Beaten: it falls apart into slices. */
  startBreakup() {
    const g = this.game;
    g.particles.explosion(this.x, this.y, '#ff4b3e', 2.6);
    g.particles.ring(this.x, this.y, CHEESE, 10, 180, 0.5, 5);
    this.slices = Array.from({ length: SLICES }, (_, i) => {
      const a = this.rot + (i + 0.5) * SLICE, v = rand(160, 300);
      return { i, x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, a: this.rot, av: rand(-5, 5) };
    });
  }

  breakup(dt) {
    for (const s of this.slices) {
      s.vy += 520 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.a += s.av * dt;
      if (Math.random() < 0.15) this.game.particles.add('spark', this.x + s.x, this.y + s.y, rand(-60, 60), rand(-90, 20), 0.3, 2, Math.random() < 0.5 ? CHEESE : '#ff4b3e');
    }
  }

  // ------------------------------------------------------------- movement

  /** Spins while it has toppings; after that it turns so a slice faces the line of fire, ready to open. */
  pose(dt) {
    if (this.phase === 'toppings') {
      this.spin += (Z.spin - this.spin) * damp(1.2, dt);
      this.rot -= this.spin * dt;
      return;
    }
    const off = angleDiff(0, this.rot + SLICE / 2 - this.aim), near = Math.round(off / SLICE) * SLICE;
    this.rot += clamp(near - off, -1.5 * dt, 1.5 * dt);
  }

  /** Strings and gobs of cheese stream into the core. */
  eatFx() {
    for (let i = 0; i < 2; i++) {
      const a = rand(TAU), d = Z.coreR + (Z.r - Z.coreR) * this.cheese * rand(0.5, 1);
      this.game.particles.add('glow', this.x + Math.cos(a) * d, this.y + Math.sin(a) * d, -Math.cos(a) * d * 2.6, -Math.sin(a) * d * 2.6, 0.35, rand(5, 9), CHEESE);
    }
  }

  muzzle() {
    return { x: this.x + Math.cos(this.aim) * MUZZLE, y: this.y + Math.sin(this.aim) * MUZZLE };
  }

  // ------------------------------------------------------------- drawing

  draw(ctx, x, y, t) {
    ctx.save();
    ctx.translate(x, y);
    if (this.slices) {
      ctx.globalAlpha = clamp(this.timer / 0.6, 0, 1);
      for (const s of this.slices) {
        ctx.save();
        // Spin each slice about its own middle.
        const mid = this.rot + (s.i + 0.5) * SLICE, cx = Math.cos(mid) * Z.r * 0.55, cy = Math.sin(mid) * Z.r * 0.55;
        ctx.translate(s.x + cx, s.y + cy);
        ctx.rotate(s.a - this.rot);
        ctx.translate(-cx, -cy);
        this.drawSlice(ctx, s.i, 0, t, 0.5);
        ctx.restore();
      }
      ctx.restore();
      return;
    }
    const power = this.flicker(t);
    ctx.drawImage(this.game.sprites.glow('#ff7a2e', 60), -Z.r * 1.7, -Z.r * 1.7, Z.r * 3.4, Z.r * 3.4);
    this.drawSign(ctx, t, power);
    const front = this.open > 0 ? Math.round(angleDiff(0, this.aim - this.rot - SLICE / 2) / SLICE + SLICES) % SLICES : -1;
    for (let i = 0; i < SLICES; i++) if (i !== front) this.drawSlice(ctx, i, 0, t, power);
    if (front >= 0) this.drawSlice(ctx, front, this.open, t, power);
    for (const part of this.parts) {
      if (!part.alive) continue;
      const p = this.partPos(part);
      ctx.save();
      ctx.translate(p.x - this.x, p.y - this.y);
      ctx.rotate(this.rot + part.ang);
      drawTopping(ctx, part.kind, part.r, part.flash, power);
      ctx.restore();
    }
    this.drawCore(ctx, t, power);
    ctx.restore();
  }

  /** One slice: dark backing, sauce, what's left of the cheese, and neon tubing along the crust. */
  drawSlice(ctx, i, back, t, power) {
    const a0 = this.rot + i * SLICE, borg = BORG_SLICES.includes(i), hot = this.flash > 0;
    // Three facets of crust per slice, like the game's other angular hulls.
    const arc = (r) => [0, 1, 2].map((j) => [Math.cos(a0 + (j / 2) * SLICE) * r, Math.sin(a0 + (j / 2) * SLICE) * r]);
    const wedge = (r) => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (const [px, py] of arc(r)) ctx.lineTo(px, py);
      ctx.closePath();
    };
    const line = (pts) => {
      ctx.beginPath();
      pts.forEach(([px, py], j) => (j ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    };
    const R = Z.r * (1 - back * 0.68); // the firing slice slides back behind the core
    wedge(R);
    ctx.fillStyle = hot ? '#fff3d0' : borg ? METAL : '#4a2a1c';
    ctx.fill();
    if (borg) {
      ctx.strokeStyle = 'rgba(169,176,255,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      line(arc(R * 0.62));
      ctx.stroke();
      ctx.fillStyle = EDGE;
      for (const q of [0.5, 0.85]) for (const f of [0.2, 0.8]) {
        ctx.beginPath();
        ctx.arc(Math.cos(a0 + f * SLICE) * R * q, Math.sin(a0 + f * SLICE) * R * q, 1.6, 0, TAU);
        ctx.fill();
      }
      line(arc(R - 2));
      neon(ctx, '#8f9bff', 2.2, power);
      return;
    }
    wedge(R * 0.86);
    ctx.fillStyle = hot ? '#fff3d0' : '#5e1720';
    ctx.fill();
    if (this.cheese > 0.02 && back < 0.5) {
      // Dripping cheese edge that draws in toward the core as it's eaten.
      const r = Z.coreR + (R * 0.8 - Z.coreR) * this.cheese;
      const edge = Array.from({ length: 7 }, (_, j) => {
        const a = a0 + (j / 6) * SLICE, q = r + (j % 2 ? 4 : -3) * this.cheese * (1 + 0.3 * Math.sin(t * 3 + i + j));
        return [Math.cos(a) * q, Math.sin(a) * q];
      });
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (const [px, py] of edge) ctx.lineTo(px, py);
      ctx.closePath();
      ctx.fillStyle = hot ? '#ffffff' : '#d4921c';
      ctx.fill();
      line(edge);
      neon(ctx, CHEESE, 2, power);
    }
    // Slice cut and the crust tube.
    line([[Math.cos(a0) * Z.coreR, Math.sin(a0) * Z.coreR], [Math.cos(a0) * R * 0.86, Math.sin(a0) * R * 0.86]]);
    ctx.strokeStyle = 'rgba(20,6,10,0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();
    line(arc(R - 2));
    neon(ctx, '#ff7a2e', 3, power);
  }

  /** Neon "PIZZA" on a bracket over the pie; the second Z has a bad connection. */
  drawSign(ctx, t, power) {
    const word = 'PIZZA', w = 14.5, y0 = -Z.r - 30;
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const s of [-1, 1]) {
      ctx.moveTo(s * 24, y0 + 18);
      ctx.lineTo(s * 24, -Z.r + 6);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-44, y0 - 6);
    ctx.lineTo(44, y0 - 6);
    ctx.lineTo(48, y0 + 7);
    ctx.lineTo(44, y0 + 20);
    ctx.lineTo(-44, y0 + 20);
    ctx.lineTo(-48, y0 + 7);
    ctx.closePath();
    ctx.fillStyle = 'rgba(20,14,34,0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(169,176,255,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (let i = 0; i < word.length; i++) {
      const bad = i === 3 && Math.sin(t * 23) + Math.sin(t * 5.3) > 1.1;
      ctx.save();
      ctx.translate((i - 2) * w - 4.5, y0);
      ctx.beginPath();
      for (const stroke of LETTERS[word[i]]) stroke.forEach(([px, py], j) => (j ? ctx.lineTo(px * 0.9, py) : ctx.moveTo(px * 0.9, py)));
      neon(ctx, i % 2 ? '#3dff8a' : '#ff3b5c', 1.8, bad ? 0.12 : power);
      ctx.restore();
    }
  }

  /** Armoured core: the blaster barrel, and a red eye that follows the player until it charges. */
  drawCore(ctx, t, power) {
    const r = Z.coreR, hot = this.flash > 0;
    const octagon = (q) => {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * TAU) / 8;
        if (i) ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
        else ctx.moveTo(Math.cos(a) * q, Math.sin(a) * q);
      }
      ctx.closePath();
    };
    if (this.open > 0) {
      ctx.save();
      ctx.rotate(this.aim);
      const out = r - 6 + 26 * this.open;
      ctx.fillStyle = '#23264a';
      ctx.strokeStyle = EDGE;
      ctx.lineWidth = 1.5;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(r - 8, s * 5);
        ctx.lineTo(out, s * 5);
        ctx.lineTo(out + 5, s * 10);
        ctx.lineTo(r - 8, s * 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(r - 6, 0);
      ctx.lineTo(out, 0);
      neon(ctx, CHEESE, 3, this.heat);
      ctx.restore();
    }
    octagon(r);
    ctx.fillStyle = hot ? '#ffffff' : METAL;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 2;
    ctx.stroke();
    octagon(r * 0.68);
    ctx.fillStyle = '#120c18';
    ctx.fill();
    neon(ctx, this.heat > 0.3 ? CHEESE : '#ff3b5c', 1.6, power);
    if (this.heat > 0) {
      const q = r * (0.8 + this.heat * 1.1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = this.heat;
      ctx.drawImage(this.game.sprites.glow('#ffd23f', 16), -q, -q, q * 2, q * 2);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    const p = this.game.player, a = this.open > 0.5 ? this.aim : Math.atan2(p.y - this.y, p.x - this.x);
    const ex = Math.cos(a) * 6, ey = Math.sin(a) * 6;
    ctx.drawImage(this.game.sprites.glow('#ff3b5c', 7), ex - 14, ey - 14, 28, 28);
    ctx.fillStyle = this.heat > 0.8 ? '#ffffff' : '#ff8a9a';
    ctx.beginPath();
    ctx.arc(ex, ey, 4.5, 0, TAU);
    ctx.fill();
  }
}
