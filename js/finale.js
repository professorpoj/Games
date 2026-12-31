// How the game is won. Beat the boss at wave 60, down in the core, and the consortium's own
// Antimatter Bomb is yours. Plant it, then get out: five waves back up through the planet at full
// throttle, with the implosion right behind you (see run.js) and five minutes on the clock. Clear
// the last one and you're out of its range. Run out of time and it takes you with it, however many
// ships you have left.
//
// The scenery for all this is in depths.js (the core) and escape.js (the way out, and the end).
import { FINALE as C, RUN } from './config.js';
import { Implosion, BANG } from './escape.js';
import { Run, paintDoors } from './run.js';
import { forget } from './chimeraart.js';
import { soft, stamp } from './weather.js';
import { TAU, rand, clamp, lerp, damp } from './utils.js';

/** Seconds as M:SS. */
export const clock = (s) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

export class Finale {
  constructor(game) {
    this.game = game;
    this.front = new Implosion();
    this.run = new Run(game);
    this.reset();
  }

  /** `state`: null, offer, armed, falling, planted, escape, then ending (or caught). */
  reset(state = null, wavesDone = 0) {
    this.state = state;
    this.t = 0;
    this.hold = 0;
    this.bomb = null;
    this.surge = 0;
    this.nextSurge = rand(...C.surgeEvery);
    this.banged = this.told = false;
    this.left = C.time * (1 - wavesDone / C.waves);
    this.run.reset();
  }

  get escaping() {
    return this.state === 'escape';
  }
  /** The countdown is on the screen. */
  get counting() {
    return this.state === 'planted' || this.state === 'escape' || this.state === 'caught';
  }
  /** The bomb is aboard and can be planted. */
  get armed() {
    return this.state === 'armed';
  }
  /** No nukes, rocks or golems: this is the bomb's moment. */
  get quiet() {
    return !!this.state && this.state !== 'escape';
  }
  /** The ship flies itself, and the screen is clear of everything else. */
  get scripted() {
    return this.state === 'ending';
  }

  go(state) {
    this.state = state;
    this.t = 0;
  }

  /** The last boss is dead. */
  begin() {
    const g = this.game;
    this.reset('offer');
    g.eBullets.clear();
    g.rocks.clear();
    this.bomb = { x: g.W + 60, y: g.H * 0.42, px: g.W + 60, py: g.H * 0.42, spin: 0 };
    this.say('THE CORE IS OPEN', 'TAKE THE ANTIMATTER BOMB');
    g.sfx.play('antimatter');
  }

  say(text, sub) {
    this.game.showBanner(text, sub);
    this.game.banner.dur = 4;
  }

  /** Out of range, with the last wave cleared: nothing left to do but watch. */
  finish() {
    const g = this.game, p = g.player;
    this.go('ending');
    this.surge = 0;
    g.enemies.length = g.swarms.length = g.vehicles.length = g.wreckage.length = 0;
    for (const pool of [g.eBullets, g.pBullets, g.powerups]) pool.clear();
    g.rocks.clear();
    g.ally = null;
    g.nukeHold = 0;
    p.shieldOn = false;
    p.laser = 0;
    if (g.throttle.lit) g.throttle.toggle();
    g.bg.view.end = 0;
    g.sfx.setLaser(0);
    this.say('CLEAR OF THE IMPLOSION', `YOU MADE IT OUT WITH ${clock(this.left)} TO SPARE`);
    g.sfx.play('clear');
  }

  /** What the implosion does to your ship: a steady tug backwards, harder in a surge, and when it's close (units/s). */
  get pull() {
    if (this.state === 'caught') return -90 - 520 * (this.t / C.swallow) ** 2;
    return this.escaping ? -(C.pull + this.surge * C.surgePull + RUN.drag * this.run.grip ** 2) : 0;
  }

  /** One more second gone. */
  tick(dt) {
    const g = this.game, was = Math.ceil(this.left);
    if (g.state !== 'playing' || !this.left) return;
    this.left = Math.max(0, this.left - dt);
    const now = Math.ceil(this.left);
    if (now === was) return;
    if (now === C.hurry) this.say('ONE MINUTE LEFT', '');
    if (now <= C.ticks) g.sfx.play('countdown', now);
  }

  update(dt) {
    if (!this.state) return;
    this.t += dt;
    this[`on_${this.state}`](dt);
  }

  // ---------------------------------------------------------------- planting it

  on_offer(dt) {
    const g = this.game, b = this.bomb, p = g.player;
    b.px = b.x;
    b.py = b.y;
    b.spin += dt;
    // It drifts in and waits. Take too long and it comes to you.
    const come = p.alive ? clamp((this.t - 6) / 4, 0, 1) : 0, k = damp(1.6 + come * 2, dt);
    b.x += (lerp(g.W * 0.52, p.x, come) - b.x) * k;
    b.y += (lerp(g.H * 0.42 + Math.sin(this.t * 1.3) * 16, p.y, come) - b.y) * k;
    if (!p.alive || Math.hypot(b.x - p.x, b.y - p.y) > 48) return;
    this.bomb = null;
    this.go('armed');
    g.flash = 0.3;
    g.particles.ring(p.x, p.y, '#ffffff', 8, 130, 0.6, 5);
    this.say('ANTIMATTER BOMB ARMED', 'HOLD PLANT TO DROP IT INTO THE CORE');
    g.sfx.play('tierUp', 2);
    g.sfx.play('antimatter', 1);
  }

  on_armed(dt) {
    const g = this.game, p = g.player;
    if (!g.input.nukeHeld || !p.alive || p.entry > 0) {
      this.hold = 0;
      return;
    }
    this.hold += dt;
    if (this.hold < C.hold) return;
    this.hold = 0;
    this.from = { x: p.x + 10, y: p.y + 14 };
    this.go('falling');
    this.say('ANTIMATTER BOMB AWAY', '');
    g.sfx.play('nukeDrop');
  }

  /** Where the bomb is on its way down into the core, and how small it looks by then. */
  get drop() {
    const g = this.game, k = clamp(this.t / C.fall, 0, 1), q = k * k * (3 - 2 * k), to = { x: g.bg.view?.x ?? g.W * 0.6, y: 246 }, m = { x: (this.from.x + to.x) / 2, y: Math.min(this.from.y, to.y) - 150 };
    return { x: (1 - q) ** 2 * this.from.x + 2 * (1 - q) * q * m.x + q * q * to.x, y: (1 - q) ** 2 * this.from.y + 2 * (1 - q) * q * m.y + q * q * to.y, k: lerp(1.15, 0.22, q) };
  }

  on_falling() {
    if (this.t < C.fall) return;
    const g = this.game;
    this.go('planted');
    g.whiteout = 0.75;
    g.timeScale = 0.45;
    g.shake = 26;
    g.sfx.play('plant');
    this.say('ANTIMATTER BOMB PLANTED', `${C.waves} WAVES TO ESCAPE · ${clock(C.time)} TO DO IT`);
  }

  on_planted(dt) {
    const g = this.game, v = g.bg.view;
    this.tick(dt);
    if (v) v.sick = Math.min(0.75, (v.sick || 0) + dt * 0.16);
    g.shake = Math.max(g.shake, 3);
    if (Math.floor(this.t * 2) !== Math.floor((this.t - dt) * 2)) paintDoors(); // while there's nothing to see for smoke
    if (this.t < 4.2) return;
    this.go('escape');
    forget(); // the boss's art: it won't be back
    g.director.phase = 'break';
    g.director.timer = 1;
    g.throttle.fuel = 1;
    if (!g.throttle.lit) g.throttle.toggle(); // and you're away
  }

  // ---------------------------------------------------------------- getting out

  on_escape(dt) {
    const g = this.game;
    this.run.update(dt);
    this.front.tick(dt, this.surge, g.throttle.v);
    this.surge = Math.max(0, this.surge - dt / C.surgeTime);
    this.tick(dt);
    if (!this.left && g.state === 'playing') return this.expire();
    if (g.state !== 'playing' || (this.nextSurge -= dt) > 0) return;
    // Another piece of the planet lets go.
    this.nextSurge = rand(...C.surgeEvery);
    this.surge = 1;
    this.run.lunge();
    g.shake = Math.max(g.shake, 9);
    g.sfx.play('surge');
    for (let i = 0; i < 9; i++) {
      const x = rand(g.W * 0.2, g.W * 1.1);
      g.particles.smoke(x, rand(10, 40), -rand(60, 200), rand(60, 190), rand(5, 13), rand(0.7, 1.4), '#5a4a68');
      g.particles.ember(x, rand(10, 60), -rand(80, 260), rand(80, 240), rand(0.6, 1.3), rand(1.5, 3), '#ffb347');
    }
  }

  /** Out of time. It isn't chasing you any more: it's here. */
  expire() {
    const g = this.game;
    this.from = this.run.edge;
    this.go('caught');
    this.surge = 1;
    g.director.phase = 'finale'; // nothing else is coming
    this.say('OUT OF TIME', '');
    g.sfx.play('implosion');
  }

  on_caught(dt) {
    const g = this.game, p = g.player, x = this.edge;
    this.run.fly(dt);
    this.front.tick(dt, 1 + this.t * 2, 0);
    g.shake = Math.max(g.shake, 6 + 9 * (this.t / C.swallow));
    // Whatever it reaches is gone.
    for (const e of g.enemies.slice()) if (!e.dead && e.x < x) {
      e.dead = true;
      e.swarm?.remove(e, false);
      g.particles.add('glow', e.x, e.y, -300, 0, 0.3, 16, '#cbb8ff');
    }
    if (this.t > C.swallow * 1.15) g.enemies.length = g.swarms.length = 0;
    if (this.told || (p.alive && p.x > x) || (!p.alive && this.t < C.swallow * 0.6)) return;
    this.told = true;
    g.lives = p.alive ? 1 : 0; // the ships you had left were on this planet too
    p.shieldOn = false;
    if (p.alive) g.killPlayer();
    else g.gameOverTimer = 2;
    g.whiteout = 1.2;
    g.sfx.play('planetGone');
    this.say('THE IMPLOSION CAUGHT YOU', '');
  }

  /** How far across the screen the implosion has come, once time is up. */
  get edge() {
    const k = clamp(this.t / C.swallow, 0, 1);
    return lerp(this.from, this.game.W + 260, k * k);
  }

  // ---------------------------------------------------------------- the end

  on_ending() {
    const g = this.game, end = this.t;
    if (end > BANG - 4 && !this.told) {
      this.told = true;
      g.sfx.play('implosion');
    }
    if (end >= BANG && !this.banged) {
      this.banged = true;
      g.whiteout = 1.7;
      g.shake = 34;
      g.sfx.play('planetGone');
      const spare = g.lives * C.lifeBonus;
      g.score += C.bonus + spare;
      this.bonus = C.bonus + spare;
    }
    if (this.banged && end < BANG + 3) g.shake = Math.max(g.shake, 5 * (1 - (end - BANG) / 3));
    if (end >= BANG + C.watch) g.win();
  }

  /** Your ship pulls clear by itself, wingmen and all. */
  fly(p, dt) {
    const g = this.game, k = damp(1.1, dt), out = this.banged ? 26 * Math.exp(-(this.t - BANG) * 1.2) : 0;
    p.px = p.x;
    p.py = p.y;
    p.x += (g.W * 0.23 - p.x) * k - out * dt;
    p.y += (g.H * 0.52 + Math.sin(this.t * 0.9) * 10 - p.y) * k;
    p.vx = 120;
    p.vy = 0;
    p.tilt = Math.sin(this.t * 0.9) * 0.05 + (out ? 0.08 * Math.sin(this.t * 22) * (out / 26) : 0);
    p.invuln = 0;
    p.updateWings(dt);
  }

  // ---------------------------------------------------------------- drawing

  /** Over the scenery, behind everything that's fighting. */
  drawBehind(ctx, alpha) {
    const g = this.game;
    if (this.state === 'falling') this.drawBomb(ctx, this.drop.x, this.drop.y, this.drop.k);
    if (this.escaping) this.front.draw(ctx, g.W, g.H, this.surge, g.throttle.v);
    if (this.escaping || this.state === 'caught') this.run.draw(ctx, alpha);
  }

  drawFront(ctx, alpha) {
    const g = this.game, W = g.W, b = this.bomb;
    if (this.escaping) this.front.wall(ctx, W, g.H, this.run.edge);
    if (this.state === 'caught') this.front.swallow(ctx, W, g.H, this.edge);
    if (b) {
      const x = b.px + (b.x - b.px) * alpha, y = b.py + (b.y - b.py) * alpha;
      this.drawBomb(ctx, x, y, 1.5);
    }
    if (!this.banged) return;
    // The last thing you see before the score.
    const k = clamp((this.t - BANG - 2.6) / 1.2, 0, 1);
    if (k <= 0) return;
    ctx.save();
    ctx.globalAlpha = k;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [text, size, y, color] of [['PLANET DESTROYED', 58, 0.3, '#ffffff'], [`+${this.bonus.toLocaleString('en-US')}`, 30, 0.41, '#fff200'], ['YOU BEAT THE GAME', 20, 0.49, '#cbb8ff']]) {
      ctx.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillText(text, W / 2 + 2, g.H * y + 2);
      ctx.fillStyle = color;
      ctx.fillText(text, W / 2, g.H * y);
    }
    ctx.restore();
  }

  /** A gram of nothing you want to touch, held off the walls by magnets. */
  drawBomb(ctx, x, y, k) {
    const t = this.game.time;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.globalCompositeOperation = 'lighter';
    stamp(ctx, soft('#b48cff'), 0, 0, 58 + 6 * Math.sin(t * 5));
    ctx.globalCompositeOperation = 'source-over';
    ctx.rotate(0.12 * Math.sin(t * 1.4));
    for (const s of [-1, 1]) { // end caps
      ctx.fillStyle = '#2a3048';
      ctx.strokeStyle = '#b9c6e8';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(s * 13, -13);
      ctx.lineTo(s * 25, -9);
      ctx.lineTo(s * 28, 0);
      ctx.lineTo(s * 25, 9);
      ctx.lineTo(s * 13, 13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = Math.floor(t * 6) % 2 ? '#ff4058' : '#5a1e28';
      ctx.fillRect(s * 21 - 1.5, -1.5, 3, 3);
    }
    ctx.fillStyle = 'rgba(150,190,255,0.16)';
    ctx.strokeStyle = 'rgba(225,240,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 15, 13, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    const v = ctx.createRadialGradient(0, 0, 3, 0, 0, 9 + Math.sin(t * 9));
    v.addColorStop(0, '#000000');
    v.addColorStop(0.45, '#1a0430');
    v.addColorStop(0.62, '#f4ecff');
    v.addColorStop(1, 'rgba(180,140,255,0)');
    ctx.fillStyle = v;
    ctx.fillRect(-11, -11, 22, 22);
    ctx.strokeStyle = '#8fd8ff';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 12 * Math.abs(Math.sin(t * 2.2 + i * 1.57)), t * 0.8 + i, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }
}
