// Pizzaborg: a cyborg pizza built like a downtown neon pizza sign. It shares the
// mothership's interface (Game.mothership holds either), and fights in this order:
//   toppings  they fling off the spinning pie and attack; hits only shake them loose
//   eat       the bare pie swallows its cheese, which was armouring it
//   charge    a slice opens up, the core heats and the coming wave is shown
//   fire      volleys from the sine wave blaster, then a rest, and back to charge
import { GROUND_H, PIZZABORG as Z } from './config.js';
import { Enemy, ENEMY_TYPES } from './enemies.js';
import { drawTopping, neon } from './toppings.js';
import { fireCheese, waveOffset, CHEESE } from './cheese.js';
import { TAU, rand, clamp, damp, angleDiff, hexToRgba } from './utils.js';

const SLICES = 8;
const SLICE = TAU / SLICES;
const METAL = '#3d4170';
const EDGE = '#a9b0ff';
const BORG_SLICES = [2, 5];           // slices replaced with armour plate
const MUZZLE = Z.coreR + 24;
const WAVE_K = TAU / Z.wavelength;
const byMk = (list, mk) => list[Math.min(mk, list.length) - 1];
// Simple stroke letters for the neon sign (in a 10 x 14 box).
const LETTERS = {
  P: [[[0, 14], [0, 0], [8, 0], [10, 3], [8, 7], [0, 7]]],
  I: [[[5, 0], [5, 14]]],
  Z: [[[0, 0], [10, 0], [0, 14], [10, 14]]],
  A: [[[0, 14], [5, 0], [10, 14]], [[2, 9], [8, 9]]],
};

export class Pizzaborg {
  constructor(game, visit) {
    this.game = game;
    this.visit = visit;
    this.name = 'PIZZABORG';
    this.barColor = CHEESE;
    this.labelColor = '#ffe9a8';
    this.rx = this.ry = Z.r;
    this.maxHp = this.hp = Math.round(Z.baseHp * (1 + (visit - 1) * Z.hpPerVisit));
    this.homeX = game.W - Z.r - 24;
    this.x = this.px = game.W + Z.r + 60;
    this.y = this.py = (game.H - GROUND_H) / 2;
    this.state = 'enter';
    this.phase = 'toppings';
    this.t = 0;
    this.timer = 0;
    this.flash = 0;
    this.done = false;
    this.rot = 0;
    this.spin = 7;           // rolls in like a thrown pie
    this.cheese = 1;         // how much is left, 1..0
    this.open = 0;           // how far the firing slice has slid back, 0..1
    this.heat = 0;           // core glow, 0..1
    this.aim = Math.PI;
    this.wavePhase = 0;
    this.launchCd = 1;
    this.shaken = 0;
    this.airborne = [];
    this.slices = null;      // set when it breaks apart
    const kinds = ['pepperoni', 'mushroom', 'pepperoni', 'olive'];
    if (visit >= 2) kinds.push('pepper', 'pepper');
    if (visit >= 3) kinds.push('anchovy');
    const n = byMk(Z.toppings, visit);
    // Spread evenly over the ring between the core and the crust.
    this.parts = Array.from({ length: n }, (_, i) => {
      const kind = kinds[i % kinds.length], hp = Math.round(ENEMY_TYPES[kind].hp * game.difficulty.hp);
      return { kind, ang: i * 2.39996, rad: 40 + 34 * Math.sqrt((i % 5 + 0.5) / 5), r: 10, hp, maxHp: hp, alive: true, flash: 0 };
    });
    this.total = n;
  }

  get aboard() {
    return this.parts.filter((part) => part.alive);
  }

  /** What the HUD bar shows: toppings, then cheese armour, then its health. */
  get meter() {
    const name = `PIZZABORG MK ${this.visit}`, left = this.aboard.length + this.airborne.length;
    if (this.phase === 'toppings') return { fill: left / this.total, label: `${name} · TOPPINGS LEFT ${left}` };
    if (this.phase === 'eat') return { fill: 1, label: `${name} · EATING ITS CHEESE` };
    return { fill: this.hp / this.maxHp, label: name };
  }

  // ------------------------------------------------------------- hits

  partPos(part) {
    const a = part.ang + this.rot;
    return { x: this.x + Math.cos(a) * part.rad, y: this.y + Math.sin(a) * part.rad };
  }

  partAt(x, y, r) {
    for (const part of this.parts) {
      if (!part.alive) continue;
      const p = this.partPos(part), rr = part.r + r;
      if ((x - p.x) ** 2 + (y - p.y) ** 2 < rr * rr) return part;
    }
    return null;
  }

  /** The round pie; shots can fly in through the open slice to the core. */
  hits(x, y, r, shrink = 1) {
    const dx = x - this.x, dy = y - this.y, d = Math.hypot(dx, dy);
    if (d > Z.r * shrink + r) return false;
    if (this.open < 0.6 || d < Z.coreR + r) return true;
    return Math.abs(angleDiff(this.aim, Math.atan2(dy, dx))) > SLICE / 2 - 0.05;
  }

  /** Until its cheese is gone, hits don't hurt it: they shake toppings loose instead. */
  damage(d, hx, hy, quiet = false) {
    if (this.state !== 'fight') return;
    const g = this.game, armoured = this.phase === 'toppings' || this.phase === 'eat';
    this.flash = quiet ? Math.max(this.flash, 0.02) : 0.05;
    if (!quiet) {
      g.particles.hit(hx, hy, CHEESE);
      g.sfx.play(armoured ? 'splat' : 'hit');
    }
    if (armoured) {
      this.shaken += d;
      if (this.shaken >= Z.knock * g.difficulty.hp) {
        this.shaken = 0;
        this.launch();
      }
      return;
    }
    this.hp -= d;
    if (this.hp <= 0) this.defeat();
  }

  /** Shooting a topping that's still aboard knocks that one off. */
  damagePart(part, d, hx, hy, quiet = false) {
    if (this.state !== 'fight' || !part.alive) return;
    part.hp -= d;
    part.flash = quiet ? Math.max(part.flash, 0.02) : 0.06;
    if (!quiet) {
      this.game.particles.hit(hx, hy, ENEMY_TYPES[part.kind].color);
      this.game.sfx.play('hit');
    }
    if (part.hp <= 0 && !this.launch(part)) part.hp = 1; // sky's full: it hangs on by a thread
  }

  blastParts(x, y, R, dmg, flat = false) {
    for (const part of this.parts) {
      if (!part.alive) continue;
      const p = this.partPos(part), d = Math.max(0, Math.hypot(p.x - x, p.y - y) - part.r);
      if (d < R) this.damagePart(part, flat ? dmg : dmg * (1 - d / R), p.x, p.y);
    }
  }

  /** Fling a topping off the pie with the rim's own speed plus a kick outward. */
  launch(part = this.nextTopping()) {
    const g = this.game;
    if (!part || this.airborne.length >= byMk(Z.airborne, this.visit)) return false;
    part.alive = false;
    const { x, y } = this.partPos(part), a = part.ang + this.rot;
    // Its own one-ship swarm: nothing steers it but itself.
    const e = new Enemy(part.kind, x, y, { total: 1, remove: (m) => { m.dead = true; return false; } }, g.difficulty);
    const rim = this.spin * part.rad * 3;
    e.vx = Math.cos(a) * 240 - Math.sin(a) * rim - 170;
    e.vy = Math.sin(a) * 240 + Math.cos(a) * rim;
    e.state = 'flung';
    e.flungT = 0.55;
    e.spinRate = rand(8, 16) * (Math.random() < 0.5 ? -1 : 1);
    this.airborne.push(e);
    g.enemies.push(e);
    g.particles.explosion(x, y, CHEESE, 0.5);
    g.sfx.play('splat');
    return true;
  }

  /** The topping nearest the player's side goes first. */
  nextTopping() {
    let best = null;
    for (const part of this.parts) if (part.alive && (!best || this.partPos(part).x < this.partPos(best).x)) best = part;
    return best;
  }

  /** Beaten: it falls apart into slices. */
  defeat() {
    const g = this.game, bonus = Z.bonus * this.visit;
    this.hp = 0;
    if (g.player.alive) g.score += bonus;
    g.showBanner('PIZZABORG SLICED', `BONUS +${bonus}`);
    g.flash = 0.3;
    g.dropBossLoot(this.x - Z.r, this.y, this.visit);
    this.breakApart();
  }

  /** Wiped out by a NUKE: no bonus, no drops. */
  annihilate() {
    for (let i = 0; i < 12; i++) this.game.particles.explosion(this.x + rand(-Z.r, Z.r) * 0.8, this.y + rand(-Z.r, Z.r) * 0.8, i % 2 ? CHEESE : '#ff4b3e', 2);
    this.done = true;
  }

  breakApart() {
    const g = this.game;
    this.state = 'retreat';
    this.timer = 2.6;
    g.sfx.play('bigExplode');
    g.shake = 18;
    g.particles.explosion(this.x, this.y, '#ff4b3e', 2.6);
    g.particles.ring(this.x, this.y, CHEESE, 10, 180, 0.5, 5);
    for (const e of this.airborne) {
      if (e.dead) continue;
      e.dead = true;
      g.particles.explosion(e.x, e.y, e.def.color, 0.9);
    }
    this.slices = Array.from({ length: SLICES }, (_, i) => {
      const a = this.rot + (i + 0.5) * SLICE, v = rand(160, 300);
      return { i, x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, a: this.rot, av: rand(-5, 5) };
    });
  }

  // ------------------------------------------------------------- fight

  update(dt) {
    const g = this.game, p = g.player;
    this.px = this.x;
    this.py = this.y;
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt);
    for (const part of this.parts) part.flash = Math.max(0, part.flash - dt);
    this.airborne = this.airborne.filter((e) => !e.dead);

    if (this.state === 'enter') {
      this.x += (this.homeX - this.x) * damp(1.6, dt);
      this.spin += (Z.spin - this.spin) * damp(1.2, dt);
      this.rot -= this.spin * dt;
      if (this.x - this.homeX < 3) this.state = 'fight';
      return;
    }
    if (this.state === 'retreat') {
      for (const s of this.slices) {
        s.vy += 520 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.a += s.av * dt;
        if (Math.random() < 0.15) g.particles.add('spark', this.x + s.x, this.y + s.y, rand(-60, 60), rand(-90, 20), 0.3, 2, Math.random() < 0.5 ? CHEESE : '#ff4b3e');
      }
      if ((this.timer -= dt) <= 0) this.done = true;
      return;
    }

    // Slow vertical drift; it lines up on you while charging and holds still to fire.
    let ty = (g.H - GROUND_H) / 2 + Math.sin(this.t * 0.45) * 70;
    if (this.phase === 'charge' && p.alive) ty = p.y;
    if (this.phase === 'fire') ty = this.y;
    const step = 80 * dt;
    this.y += clamp(clamp(ty, Z.r + 30, g.H - GROUND_H - Z.r - 6) - this.y, -step, step);
    this[this.phase](dt, g, p);
  }

  toppings(dt, g, p) {
    this.rot -= Z.spin * dt;
    if (!p.alive) return;
    const aboard = this.aboard.length;
    if (aboard) {
      this.launchCd -= dt;
      if (this.launchCd <= 0) {
        this.launchCd = byMk(Z.launchEvery, this.visit);
        this.launch();
      }
      this.timer = Z.grace;
    } else if (!this.airborne.length || (this.timer -= dt) <= 0) {
      this.phase = 'eat';
      this.timer = Z.eatTime;
      g.sfx.play('slurp');
      g.showBanner('NO TOPPINGS LEFT', 'IT IS EATING ITS OWN CHEESE');
    }
  }

  /** Turn the pie so a slice faces `aim`, ready to open. */
  squareUp(dt) {
    const off = angleDiff(0, this.rot + SLICE / 2 - this.aim), near = Math.round(off / SLICE) * SLICE;
    this.rot += clamp(near - off, -1.5 * dt, 1.5 * dt);
  }

  eat(dt, g) {
    this.squareUp(dt);
    this.timer -= dt;
    this.cheese = clamp(this.timer / Z.eatTime, 0, 1);
    this.heat = (1 - this.cheese) * 0.5;
    // Strings and gobs of cheese stream into the core.
    for (let i = 0; i < 2; i++) {
      const a = rand(TAU), d = Z.coreR + (Z.r - Z.coreR) * this.cheese * rand(0.5, 1);
      g.particles.add('glow', this.x + Math.cos(a) * d, this.y + Math.sin(a) * d, -Math.cos(a) * d * 2.6, -Math.sin(a) * d * 2.6, 0.35, rand(5, 9), CHEESE);
    }
    if (this.timer <= 0) this.beginCharge(Z.charge);
  }

  beginCharge(time) {
    this.phase = 'charge';
    this.timer = this.chargeTime = time;
    this.volley = 0;
    this.wavePhase = rand(TAU);
    this.game.sfx.play('laserCharge');
  }

  /** The line of fire follows you slowly, and stays within the front of the pie. */
  track(dt, rate) {
    const p = this.game.player, want = Math.atan2(p.y - this.y, p.x - this.x);
    const off = clamp(angleDiff(Math.PI, want), -0.35, 0.35);
    this.aim += clamp(angleDiff(this.aim, Math.PI + off), -rate * dt, rate * dt);
  }

  charge(dt, g, p) {
    if (!p.alive) return;
    this.timer -= dt;
    const k = 1 - Math.max(0, this.timer) / this.chargeTime;
    this.heat = 0.5 + 0.5 * k;
    this.open = Math.max(this.open, Math.min(1, k * 1.6));
    if (this.timer > 0.35) this.track(dt, 0.5);
    this.squareUp(dt);
    if (this.timer <= 0) {
      this.phase = 'fire';
      this.firing = true;
      this.timer = Z.volleyTime;
      this.pulseCd = 0;
    }
  }

  fire(dt, g, p) {
    this.squareUp(dt);
    this.timer -= dt;
    if (!p.alive && !this.firing) return this.takeRest();
    if (!this.firing) {
      // Between volleys: aim again, with the next wave already on show.
      if (this.timer > 0.35) this.track(dt, 0.7);
      if (this.timer <= 0) {
        this.firing = true;
        this.timer = Z.volleyTime;
        this.pulseCd = 0;
      }
      return;
    }
    this.wavePhase += Z.drift * dt;
    g.shake = Math.max(g.shake, 2);
    if ((this.pulseCd -= dt) <= 0) {
      this.pulseCd += Z.pulseEvery;
      for (const path of this.paths()) fireCheese(g, path);
      const m = this.muzzle();
      g.particles.add('glow', m.x, m.y, 0, 0, 0.08, 20, '#fff3b0');
      g.sfx.play('cheeseShot');
    }
    if (this.timer <= 0) {
      this.firing = false;
      this.timer = Z.volleyGap;
      this.wavePhase = rand(TAU);
      if (++this.volley >= Z.volleys) this.takeRest();
    }
  }

  takeRest() {
    this.phase = 'rest';
    this.timer = Z.rest;
  }

  rest(dt) {
    this.timer -= dt;
    this.heat = Math.max(0.35, this.heat - dt * 0.5);
    if (Math.random() < 0.3) this.game.particles.smoke(this.x - 30, this.y, rand(-40, -10), rand(-60, -20), 5, 0.8, '#5c4a38');
    if (this.timer <= 0) this.beginCharge(Z.recharge);
  }

  muzzle() {
    return { x: this.x + Math.cos(this.aim) * MUZZLE, y: this.y + Math.sin(this.aim) * MUZZLE };
  }

  /** One sine wave per strand, evenly out of step with each other. */
  paths() {
    const n = byMk(Z.strands, this.visit), m = this.muzzle();
    return Array.from({ length: n }, (_, i) => ({
      x: m.x, y: m.y, ang: this.aim, amp: Z.amplitude, k: WAVE_K, phase: this.wavePhase + (i / n) * TAU,
      speed: Z.pulseSpeed * this.game.difficulty.speed, sheds: this.visit >= 2 ? 0.25 : 0,
    }));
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
    // Old neon: it hums, dips now and then, and sputters badly as it takes damage.
    const hurt = 1 - this.hp / this.maxHp;
    const power = this.flash > 0 ? 1 : (0.88 + Math.sin(t * 47) * 0.06) * (Math.sin(t * 13.7) * Math.sin(t * 7.1) > 0.93 - hurt * 0.75 ? 0.35 : 1);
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

  /** Where the next volley will go: the wave itself, in dashed neon. */
  drawLaser(ctx, t) {
    if (this.state !== 'fight') return;
    const charging = this.phase === 'charge', waiting = this.phase === 'fire' && !this.firing;
    if (!charging && !waiting) return;
    const k = charging ? 1 - Math.max(0, this.timer) / this.chargeTime : 0.5 + 0.5 * (1 - Math.max(0, this.timer) / Z.volleyGap);
    const locked = this.timer <= 0.35;
    ctx.save();
    ctx.setLineDash([10, 9]);
    ctx.lineDashOffset = -t * 130;
    ctx.lineJoin = 'round';
    for (const path of this.paths()) {
      const c = Math.cos(path.ang), s = Math.sin(path.ang);
      ctx.beginPath();
      for (let d = 0; d <= this.game.W + 60; d += 12) {
        const off = waveOffset(d, path.amp, path.k, path.phase);
        const px = path.x + c * d - s * off, py = path.y + s * d + c * off;
        if (d) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.strokeStyle = hexToRgba('#ffb02e', 0.1 + k * 0.14);
      ctx.lineWidth = 14;
      ctx.stroke();
      ctx.strokeStyle = locked && Math.floor(t * 30) % 2 ? '#ffffff' : hexToRgba(CHEESE, 0.35 + k * 0.5);
      ctx.lineWidth = locked ? 3 : 1.8;
      ctx.stroke();
    }
    ctx.restore();
  }
}
