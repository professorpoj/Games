// What the two pizza bosses share: toppings that leave to attack, cheese that armours
// the boss until it eats it, and the sine wave blaster. Each boss supplies its own
// body: shape, movement, how a topping leaves, and drawing.
//
// Any big boss lives in Game.mothership and answers the same calls (hits, damage,
// parts, meter, annihilate, draw, drawLaser...).
//
// The fight, one method per phase:
//   toppings  they leave one by one and attack; hits on the boss only shake them loose
//   eat       none left: it eats its own cheese, and can be hurt from here on
//   charge    the blaster heats up and the coming wave is shown
//   fire      volleys of cheese along sine waves, then `rest`, and back to `charge`
import { GROUND_H } from './config.js';
import { Enemy, ENEMY_TYPES } from './enemies.js';
import { fireCheese, waveOffset, CHEESE } from './cheese.js';
import { TOPPING_ART } from './neon.js';
import { TAU, rand, clamp, damp, angleDiff, hexToRgba } from './utils.js';

export class PizzaBoss {
  constructor(game, visit, cfg, name) {
    this.game = game;
    this.visit = visit;
    this.cfg = cfg;
    this.name = name;
    this.barColor = CHEESE;
    this.labelColor = '#ffe9a8';
    this.maxHp = this.hp = Math.round(cfg.baseHp * (1 + (visit - 1) * cfg.hpPerVisit));
    this.y = this.py = (game.H - GROUND_H) / 2;
    this.state = 'enter';
    this.phase = 'toppings';
    this.t = 0;
    this.timer = 0;
    this.flash = 0;
    this.done = false;
    this.cheese = 1;         // how much is left, 1..0
    this.open = 0;           // how far the blaster has folded out, 0..1
    this.heat = 0;           // blaster glow, 0..1
    this.aim = Math.PI;      // line of fire
    this.wavePhase = 0;
    this.launchCd = 1.2;
    this.shaken = 0;
    this.airborne = [];
  }

  /** Per-Mk value from a config list (the last one repeats). */
  tier(list) {
    return list[Math.min(this.visit, list.length) - 1];
  }

  /** Place toppings: each entry is { kind, type, ...position }, `type` being the enemy it becomes. */
  setToppings(list) {
    this.parts = list.map((q) => {
      const hp = Math.round(ENEMY_TYPES[q.type].hp * this.game.difficulty.hp);
      return { r: 11, ...q, hp, maxHp: hp, alive: true, flash: 0, lift: 0 };
    });
    this.total = this.parts.length;
  }

  get aboard() {
    return this.parts.filter((part) => part.alive);
  }

  /** Where homing missiles aim. */
  get target() {
    return { x: this.x - this.rx * 0.5, y: this.y };
  }

  /** What the HUD bar shows: toppings left to beat, then its health. */
  get meter() {
    const name = this.first ? this.name : `${this.name} MK ${this.visit}`, left = this.aboard.length + this.airborne.length;
    if (this.phase === 'toppings') return { fill: left / this.total, label: `${name} · TOPPINGS LEFT ${left}` };
    if (this.phase === 'eat') return { fill: 1, label: `${name} · EATING ITS CHEESE` };
    return { fill: this.hp / this.maxHp, label: name };
  }

  // ------------------------------------------------------------- hits

  partAt(x, y, r) {
    for (const part of this.parts) {
      if (!part.alive) continue;
      const p = this.partPos(part), rr = part.r + r;
      if ((x - p.x) ** 2 + (y - p.y) ** 2 < rr * rr) return part;
    }
    return null;
  }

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
      if (this.shaken >= this.cfg.knock * g.difficulty.hp) {
        this.shaken = 0;
        this.launch();
      }
      return;
    }
    this.hp -= d;
    if (this.hp <= 0) this.defeat();
  }

  /** Shooting a topping that's still aboard makes that one leave. */
  damagePart(part, d, hx, hy, quiet = false) {
    if (this.state !== 'fight' || !part.alive) return;
    part.hp -= d;
    part.flash = quiet ? Math.max(part.flash, 0.02) : 0.06;
    if (!quiet) {
      this.game.particles.hit(hx, hy, TOPPING_ART[part.kind].color);
      this.game.sfx.play('hit');
    }
    if (part.hp <= 0) {
      part.hp = 1; // the sky may be full: then it hangs on by a thread
      this.launch(part);
    }
  }

  blastParts(x, y, R, dmg, flat = false) {
    for (const part of this.parts) {
      if (!part.alive) continue;
      const p = this.partPos(part), d = Math.max(0, Math.hypot(p.x - x, p.y - y) - part.r);
      if (d < R) this.damagePart(part, flat ? dmg : dmg * (1 - d / R), p.x, p.y);
    }
  }

  // ------------------------------------------------------------- toppings

  /** Send a topping off, unless there are already enough in the air. */
  launch(part = this.nextTopping()) {
    const leaving = this.parts.filter((q) => q.alive && q.lift > 0).length;
    if (!part || part.lift > 0 || this.airborne.length + leaving >= this.tier(this.cfg.airborne)) return;
    if (this.cfg.liftTime) part.lift = 1e-3; // powers up first (see update)
    else this.detach(part);
  }

  detach(part) {
    const g = this.game, { x, y } = this.partPos(part);
    part.alive = false;
    // Its own one-ship swarm: nothing steers it but itself.
    const e = new Enemy(part.type, x, y, { total: 1, remove: (m) => { m.dead = true; return false; } }, g.difficulty);
    this.takeOff(e, part);
    this.airborne.push(e);
    g.enemies.push(e);
    g.particles.explosion(x, y, CHEESE, 0.5);
    g.sfx.play('splat');
  }

  // ------------------------------------------------------------- the end

  defeat() {
    const g = this.game, bonus = this.cfg.bonus * this.visit;
    this.hp = 0;
    this.state = 'retreat'; // the shared name for "beaten, on its way out"
    this.timer = 2.6;
    if (g.player.alive) g.score += bonus;
    g.showBanner(this.beatenText, `BONUS +${bonus}`);
    g.sfx.play('victory');
    g.flash = 0.3;
    g.shake = 18;
    g.sfx.play('bigExplode');
    g.dropBossLoot(this.x - this.rx, this.y, this.visit);
    // Whatever is still flying goes with it.
    for (const e of this.airborne) {
      if (e.dead) continue;
      e.dead = true;
      g.particles.explosion(e.x, e.y, e.def.color, 0.9);
    }
    this.startBreakup();
  }

  /** Wiped out by a NUKE: no bonus, no drops. */
  annihilate() {
    for (let i = 0; i < 12; i++) this.game.particles.explosion(this.x + rand(-this.rx, this.rx) * 0.8, this.y + rand(-this.ry, this.ry) * 0.8, i % 2 ? CHEESE : '#ff4b3e', 2);
    this.done = true;
  }

  // ------------------------------------------------------------- the fight

  update(dt) {
    const g = this.game;
    this.px = this.x;
    this.py = this.y;
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.airborne = this.airborne.filter((e) => !e.dead);
    if (this.state === 'enter') {
      this.x += (this.homeX - this.x) * damp(1.6, dt);
      if (this.x - this.homeX < 3) this.state = 'fight';
    } else if (this.state === 'retreat') {
      this.breakup(dt);
      if ((this.timer -= dt) <= 0) this.done = true;
      return;
    } else {
      for (const part of this.parts) {
        part.flash = Math.max(0, part.flash - dt);
        if (part.alive && part.lift > 0 && (part.lift += dt / this.cfg.liftTime) >= 1) this.detach(part);
      }
      this[this.phase](dt, g, g.player);
      // Slow vertical drift; it lines up on you while charging and holds still to fire.
      let ty = (g.H - GROUND_H) / 2 + Math.sin(this.t * 0.45) * 70;
      if (this.phase === 'charge' && g.player.alive) ty = g.player.y;
      if (this.phase === 'fire') ty = this.y;
      this.y += clamp(clamp(ty, this.top, g.H - GROUND_H - this.bottom) - this.y, -80 * dt, 80 * dt);
    }
    this.pose(dt);
  }

  /** Swing the line of fire toward you, within `max` of level. */
  track(dt, rate, max = this.cfg.aimMax) {
    const p = this.game.player, off = clamp(angleDiff(Math.PI, Math.atan2(p.y - this.y, p.x - this.x)), -max, max);
    this.aim += clamp(angleDiff(this.aim, Math.PI + off), -rate * dt, rate * dt);
  }

  toppings(dt, g, p) {
    if (!p.alive) return;
    if (this.aboard.length) {
      this.timer = this.cfg.grace;
      if ((this.launchCd -= dt) <= 0) {
        this.launchCd = this.tier(this.cfg.launchEvery);
        this.launch();
      }
    } else if (!this.airborne.length || (this.timer -= dt) <= 0) {
      this.phase = 'eat';
      this.timer = this.cfg.eatTime;
      g.sfx.play('slurp');
      g.showBanner('NO TOPPINGS LEFT', 'IT IS EATING ITS OWN CHEESE');
    }
  }

  eat(dt) {
    this.timer -= dt;
    this.cheese = clamp(this.timer / this.cfg.eatTime, 0, 1);
    this.heat = (1 - this.cheese) * 0.5;
    this.eatFx();
    if (this.timer <= 0) this.beginCharge(this.cfg.charge);
  }

  beginCharge(time) {
    this.phase = 'charge';
    this.timer = this.chargeTime = time;
    this.volley = 0;
    this.wavePhase = rand(TAU);
    this.game.sfx.play('ovenCharge', time);
  }

  charge(dt, g, p) {
    if (!p.alive) return;
    this.timer -= dt;
    const k = 1 - Math.max(0, this.timer) / this.chargeTime;
    this.heat = 0.5 + 0.5 * k;
    this.open = Math.max(this.open, Math.min(1, k * 1.6));
    if (this.timer > 0.35) this.track(dt, 0.5);
    if (this.timer <= 0) {
      this.phase = 'fire';
      this.beginVolley();
    }
  }

  beginVolley() {
    this.firing = true;
    this.timer = this.cfg.volleyTime;
    this.pulseCd = 0;
  }

  fire(dt, g, p) {
    this.timer -= dt;
    if (!this.firing) {
      // Between volleys: aim again, with the next wave already on show.
      if (!p.alive) return this.takeRest();
      if (this.timer > 0.35) this.track(dt, 0.7);
      if (this.timer <= 0) this.beginVolley();
      return;
    }
    this.wavePhase += this.cfg.drift * dt;
    g.shake = Math.max(g.shake, 2);
    if ((this.pulseCd -= dt) <= 0) {
      this.pulseCd += this.cfg.pulseEvery;
      for (const path of this.paths()) fireCheese(g, path);
      const m = this.muzzle();
      g.particles.add('glow', m.x, m.y, 0, 0, 0.08, 20, '#fff3b0');
      g.sfx.play('cheeseShot');
    }
    if (this.timer <= 0) {
      this.firing = false;
      this.timer = this.cfg.volleyGap;
      this.wavePhase = rand(TAU);
      if (++this.volley >= this.cfg.volleys) this.takeRest();
    }
  }

  takeRest() {
    this.phase = 'rest';
    this.timer = this.cfg.rest;
  }

  rest(dt) {
    const m = this.muzzle();
    this.timer -= dt;
    this.heat = Math.max(0.35, this.heat - dt * 0.5);
    if (Math.random() < 0.3) this.game.particles.smoke(m.x, m.y, rand(-40, -10), rand(-60, -20), 5, 0.8, '#5c4a38');
    if (this.timer <= 0) this.beginCharge(this.cfg.recharge);
  }

  /** One sine wave per strand, evenly out of step with each other. */
  paths() {
    const { cfg } = this, n = this.tier(cfg.strands), m = this.muzzle();
    return Array.from({ length: n }, (_, i) => ({
      x: m.x, y: m.y, ang: this.aim, amp: cfg.amplitude, k: TAU / cfg.wavelength, phase: this.wavePhase + (i / n) * TAU,
      speed: cfg.pulseSpeed * this.game.difficulty.speed, sheds: this.visit >= 2 ? 0.25 : 0,
    }));
  }

  // ------------------------------------------------------------- drawing

  /** Old neon: it hums, dips now and then, and sputters badly as it takes damage. */
  flicker(t) {
    if (this.flash > 0) return 1;
    const hurt = 1 - this.hp / this.maxHp;
    return (0.88 + Math.sin(t * 47) * 0.06) * (Math.sin(t * 13.7) * Math.sin(t * 7.1) > 0.93 - hurt * 0.75 ? 0.35 : 1);
  }

  /** Where the next volley will go: the wave itself, in dashed neon. */
  drawLaser(ctx, t) {
    if (this.state !== 'fight') return;
    const charging = this.phase === 'charge', waiting = this.phase === 'fire' && !this.firing;
    if (!charging && !waiting) return;
    const k = charging ? 1 - Math.max(0, this.timer) / this.chargeTime : 1 - (0.5 * Math.max(0, this.timer)) / this.cfg.volleyGap;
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
