// The mothership boss. Visit 1: heat-up laser + hangar swarms + antenna towers.
// Each return visit adds abilities: 2 = gun turrets + sweeping laser (its cone
// widens every visit), 3 = rocket launchers, 4+ = double laser shots and homing
// missile launchers. Towers, turrets and launchers are destructible fittings on
// the top and bottom of the hull. Hull HP grows every visit.
import { GROUND_H, MOTHERSHIP as M, PLAYER, WINGMAN, SWARM_GROWTH, SHIELD } from './config.js';
import { shapesFor } from './formations.js';
import { Swarm } from './swarm.js';
import { TAU, rand, choose, clamp, damp, segDist2, shuffle } from './utils.js';

const HULL = [[-1, 0], [-0.55, -0.75], [0.3, -1], [1, -0.6], [1, 0.6], [0.3, 1], [-0.55, 0.75]];

export class Mothership {
  constructor(game, visit) {
    this.game = game;
    this.visit = visit;
    const { W, H } = game;
    this.maxHp = this.hp = Math.round(M.baseHp * (1 + (visit - 1) * M.hpPerVisit));
    this.x = this.px = W + M.rx + 60;
    this.y = this.py = (H - GROUND_H) / 2;
    this.homeX = W - M.rx * 0.78;
    this.vx = 0;
    this.state = 'enter';
    this.t = 0;
    this.flash = 0;
    this.done = false;
    this.laser = { state: 'idle', timer: 2.2, angle: Math.PI, a0: Math.PI, a1: Math.PI, shot: 0 };
    this.swarmTimer = 3.5;
    this.hangarFlash = 0;
    this.turretTimer = 2.5;
    this.missileTimer = 5;
    this.rocketTimer = 3;
    const P = M.parts;
    this.can = {
      turrets: visit >= P.turret.from,
      sweep: visit >= M.sweepFrom,
      doubleShot: visit >= 4,
      rockets: visit >= P.launcher.from,
      missiles: visit >= P.homing.from,
    };
    // Destructible fittings: offsets from the ship's centre, hit circle radius r.
    const S = M.size, mul = 1 + (visit - 1) * M.hpPerVisit;
    this.parts = [];
    const add = (kind, side, ox, oy, r) => {
      if (visit < P[kind].from) return;
      const hp = Math.round(P[kind].hp * mul);
      this.parts.push({ kind, side, ox, oy, r, hp, maxHp: hp, alive: true, flash: 0, salvo: 0, salvoCd: 0 });
    };
    // Turrets and launchers sit on the forward-facing slopes of the hull, where your shots can reach them.
    for (const side of [-1, 1]) {
      add('tower', side, M.rx * 0.3, side * (M.ry + 34 * S), 30 * S);
      add('turret', side, -M.rx * 0.12, side * (M.ry * 0.876 + 8 * S), 15 * S);
      add('launcher', side, -M.rx * 0.42, side * M.ry * 0.788, 15 * S);
      add('homing', side, -M.rx * 0.7, side * M.ry * 0.5, 15 * S);
    }
  }

  partPos(part) {
    return { x: this.x + part.ox, y: this.y + part.oy };
  }

  /** The intact fitting a circle at (x, y, r) touches, if any. */
  partAt(x, y, r) {
    for (const part of this.parts) {
      if (!part.alive) continue;
      const dx = x - this.x - part.ox, dy = y - this.y - part.oy, rr = part.r + r;
      if (dx * dx + dy * dy < rr * rr) return part;
    }
    return null;
  }

  damagePart(part, d, hx, hy, quiet = false) {
    if (this.state !== 'fight' || !part.alive) return;
    const g = this.game;
    part.hp -= d;
    part.flash = quiet ? Math.max(part.flash, 0.02) : 0.06;
    if (!quiet) {
      g.particles.hit(hx, hy, '#ffd27a');
      g.sfx.play('hit');
    }
    if (part.hp > 0) return;
    part.alive = false;
    const { x, y } = this.partPos(part);
    g.particles.explosion(x, y, part.kind === 'homing' ? '#ff6ad5' : '#ffb347', 1.3);
    g.particles.ring(x, y, '#ffd27a', 4, part.r * 2.5, 0.35, 3);
    for (let i = 0; i < 8; i++) g.particles.add('debris', x, y, rand(-200, 120), part.side * rand(60, 260), rand(0.6, 1.1), rand(3, 5), '#5a5f8a');
    g.sfx.play('bigExplode');
    g.shake = Math.max(g.shake, 7);
    if (g.player.alive) g.addScore(M.parts[part.kind].score, x, y);
  }

  /** Splash damage on the fittings, falling off linearly to nothing at radius R (flat if `flat`). */
  blastParts(x, y, R, dmg, flat = false) {
    for (const part of this.parts) {
      if (!part.alive) continue;
      const p = this.partPos(part), d = Math.max(0, Math.hypot(p.x - x, p.y - y) - part.r);
      if (d < R) this.damagePart(part, flat ? dmg : dmg * (1 - d / R), p.x, p.y);
    }
  }

  /** Intact fittings of one kind. */
  live(kind) {
    return this.parts.filter((part) => part.alive && part.kind === kind);
  }

  get emitter() {
    return { x: this.x - M.rx + 8 * M.size, y: this.y };
  }

  /** Hull test against the drawn hull outline (scaled by `shrink`), r = radius of the thing touching it. */
  hits(x, y, r, shrink = 1) {
    const px = x - this.x, py = y - this.y;
    if (Math.abs(px) > M.rx + r || Math.abs(py) > M.ry + r) return false;
    let inside = false, near = false;
    for (let i = 0, j = HULL.length - 1; i < HULL.length; j = i++) {
      const ax = HULL[i][0] * M.rx * shrink, ay = HULL[i][1] * M.ry * shrink;
      const bx = HULL[j][0] * M.rx * shrink, by = HULL[j][1] * M.ry * shrink;
      if ((ay > py) !== (by > py) && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
      if (!near && segDist2(px, py, ax, ay, bx, by) < r * r) near = true;
    }
    return inside || near;
  }

  damage(d, hx, hy, quiet = false) {
    if (this.state !== 'fight') return;
    this.hp -= d;
    this.flash = quiet ? Math.max(this.flash, 0.02) : 0.05;
    if (!quiet) {
      this.game.particles.hit(hx, hy, '#b9bfff');
      this.game.sfx.play('hit');
    }
    if (this.hp <= 0) this.retreat();
  }

  retreat() {
    const g = this.game;
    this.hp = 0;
    this.state = 'retreat';
    this.vx = 0;
    this.laser.state = 'idle';
    const bonus = M.retreatBonus * this.visit;
    if (g.player.alive) g.score += bonus;
    g.showBanner('MOTHERSHIP RETREATS', `BONUS +${bonus}`);
    g.sfx.play('bigExplode');
    g.shake = 16;
    g.flash = 0.3;
    for (let i = 0; i < 6; i++) g.particles.explosion(this.x + rand(-M.rx, M.rx) * 0.7, this.y + rand(-M.ry, M.ry) * 0.7, '#b46bff', 1.6);
    g.maybeDropU(this.x - M.rx, this.y - 30);
    g.spawnPowerup('B', this.x - M.rx, this.y + 30);
    g.spawnPowerup('P', this.x - M.rx + 30, this.y + 60);
    g.spawnPowerup('S', this.x - M.rx - 40, this.y - 20);
    g.spawnPowerup('W', this.x - M.rx - 30, this.y);
    // The only source of H (homing missiles): exactly one per mothership driven off.
    g.spawnPowerup('H', this.x - M.rx - 10, this.y - 60);
    if (this.visit >= 2) g.spawnPowerup('W', this.x - M.rx - 60, this.y + 50);
  }

  update(dt) {
    const g = this.game, p = g.player;
    this.px = this.x;
    this.py = this.y;
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.hangarFlash = Math.max(0, this.hangarFlash - dt);
    for (const part of this.parts) {
      part.flash = Math.max(0, part.flash - dt);
      // Wrecked fittings keep smoking.
      if (!part.alive && Math.random() < 0.12) {
        const p = this.partPos(part);
        g.particles.smoke(p.x, p.y, rand(-40, -10), part.side * rand(10, 40), rand(3, 5), rand(0.6, 1), '#3a3550');
      }
    }

    if (this.state === 'enter') {
      this.x += (this.homeX - this.x) * damp(1.4, dt);
      if (this.x - this.homeX < 3) this.state = 'fight';
      return;
    }
    if (this.state === 'retreat') {
      // Limps away trailing smoke; it'll be back.
      this.vx += 240 * dt;
      this.x += this.vx * dt;
      this.y += Math.sin(this.t * 3) * 20 * dt;
      if (Math.random() < 0.5) g.particles.add('debris', this.x + rand(-M.rx, M.rx) * 0.6, this.y + rand(-M.ry, M.ry) * 0.6, -60, rand(-40, 40), 0.8, 4, '#5a5f8a');
      if (this.x > g.W + M.rx + 80) this.done = true;
      return;
    }

    // Fight: slow vertical drift, sliding to line up the laser while it charges.
    const L = this.laser;
    const minY = 70, maxY = g.H - GROUND_H - 50;
    let ty = (g.H - GROUND_H) / 2 + Math.sin(this.t * 0.4) * 90;
    if (L.state === 'charge' && L.timer > M.laserLock && p.alive && !L.sweepDir) ty = p.y;
    if (L.state === 'fire' || (L.state === 'charge' && L.timer <= M.laserLock)) ty = this.y;
    const step = (M.trackSpeed + this.visit * 15) * dt;
    this.y += clamp(clamp(ty, minY, maxY) - this.y, -step, step);
    if (Math.random() < (1 - this.hp / this.maxHp) * 0.3) {
      g.particles.add('glow', this.x + rand(-M.rx, M.rx) * 0.5, this.y + rand(-M.ry, M.ry) * 0.5, -40, -20, 0.6, 8, '#6b6f9a');
    }

    this.updateLaser(dt);
    if (!p.alive) return;
    this.updateSwarms(dt);
    if (this.can.turrets) this.updateTurrets(dt);
    if (this.can.rockets) this.updateRockets(dt);
    if (this.can.missiles) this.updateMissiles(dt);
  }

  updateLaser(dt) {
    const g = this.game, p = g.player, L = this.laser;
    const speedUp = 1 + (this.visit - 1) * 0.12;
    if (!p.alive && L.state !== 'fire') {
      L.state = 'idle';
      L.timer = Math.max(L.timer, 1.5);
      return;
    }
    L.timer -= dt;
    if (L.state === 'idle') {
      if (L.timer <= 0) this.startCharge(M.laserCharge / speedUp);
    } else if (L.state === 'charge') {
      if (L.timer <= 0) {
        L.state = 'fire';
        L.timer = M.laserFire;
        L.angle = L.a0;
        g.sfx.play('laserFire');
        g.shake = Math.max(g.shake, 7);
      }
    } else if (L.state === 'fire') {
      const k = 1 - Math.max(0, L.timer) / M.laserFire;
      L.angle = L.a0 + (L.a1 - L.a0) * k;
      g.shake = Math.max(g.shake, 3);
      this.laserHits();
      if (L.timer <= 0) {
        if (this.can.doubleShot && L.shot === 0) {
          L.shot = 1;
          this.startCharge(0.8);
        } else {
          L.shot = 0;
          L.state = 'idle';
          L.timer = rand(M.laserCooldown[0], M.laserCooldown[1]) / speedUp;
        }
      }
    }
  }

  startCharge(time) {
    const L = this.laser;
    L.state = 'charge';
    L.timer = time;
    // From the sweep visit on, some shots sweep a cone instead of firing straight.
    L.sweepDir = this.can.sweep && Math.random() < 0.5 ? choose([-1, 1]) : 0;
    const half = Math.min(M.sweepAngle + (this.visit - M.sweepFrom) * M.sweepWiden, M.sweepMax) * Math.PI / 180;
    L.a0 = Math.PI + L.sweepDir * half;
    L.a1 = Math.PI - L.sweepDir * half;
    this.game.sfx.play('laserCharge');
  }

  beam() {
    const e = this.emitter, a = this.laser.angle;
    return { x0: e.x, y0: e.y, x1: e.x + Math.cos(a) * 2000, y1: e.y + Math.sin(a) * 2000 };
  }

  /** Only a gold shield holds the beam back (wingmen included); otherwise get out of the way. */
  laserHits() {
    const g = this.game, p = g.player, b = this.beam();
    if (p.alive && p.shieldOn && p.shieldTier >= 2) {
      const rr = M.laserHalfWidth + SHIELD.radius;
      if (segDist2(p.x, p.y, b.x0, b.y0, b.x1, b.y1) < rr * rr && Math.random() < 0.5) {
        const a = Math.atan2(b.y0 - p.y, b.x0 - p.x) + rand(-0.6, 0.6);
        g.particles.add('spark', p.x + Math.cos(a) * SHIELD.radius, p.y + Math.sin(a) * SHIELD.radius, Math.cos(a) * 220, Math.sin(a) * 220, 0.25, 2.5, SHIELD.colors[2]);
        g.sfx.play('deflect');
      }
      return;
    }
    for (const w of p.wings) {
      if (!w.level || w.invuln > 0) continue;
      const rr = M.laserHalfWidth + WINGMAN.hitRadius;
      if (segDist2(w.x, w.y, b.x0, b.y0, b.x1, b.y1) < rr * rr) g.wingmanDown(w);
    }
    if (!p.alive || p.invuln > 0 || p.entry > 0) return;
    const rr = M.laserHalfWidth + PLAYER.hitRadius;
    if (segDist2(p.x, p.y, b.x0, b.y0, b.x1, b.y1) < rr * rr) g.killPlayer();
  }

  updateSwarms(dt) {
    const g = this.game;
    this.swarmTimer -= dt;
    if (this.swarmTimer > 0) return;
    this.swarmTimer = rand(M.swarmInterval[0], M.swarmInterval[1]) / (1 + (this.visit - 1) * 0.1);
    if (g.swarms.length >= 2 + Math.floor(this.visit / 2)) return;
    const pool = ['drone', 'drone', 'drone'];
    if (this.visit >= 2) pool.push('darter', 'darter');
    if (this.visit >= 3) pool.push('spinner', 'sniper');
    // Hangar swarms grow with the wave count too (+1 ship per wave).
    const extra = Math.max(0, g.director.wave - 1) * SWARM_GROWTH.perWave;
    const n = Math.min(5 + Math.floor(Math.random() * 3) + extra, SWARM_GROWTH.maxSize);
    const members = Array.from({ length: n }, () => choose(pool));
    const origin = { x: this.x - M.rx * 0.2, y: this.y + M.ry * 0.55 };
    g.swarms.push(new Swarm(g, {
      members,
      leaders: [],
      path: choose(['sweep', 'weave']),
      shapes: shuffle(shapesFor(n)).slice(0, 4),
      y: clamp(origin.y + rand(-80, 80), 80, g.H - GROUND_H - 80),
      speed: 110 + this.visit * 8,
      holdTime: 0,
      origin,
    }));
    this.hangarFlash = 0.6;
    g.sfx.play('charge');
  }

  updateTurrets(dt) {
    const g = this.game, p = g.player;
    this.turretTimer -= dt * g.difficulty.fire * g.fireMul;
    if (this.turretTimer > 0) return;
    this.turretTimer = 2.4;
    const n = this.visit >= 3 ? 5 : 3, turrets = this.live('turret');
    if (!turrets.length) return;
    for (const part of turrets) {
      const t = this.partPos(part);
      const base = Math.atan2(p.y - t.y, p.x - t.x);
      for (let i = 0; i < n; i++) g.fireEnemy('orb', t.x, t.y, base + (i - (n - 1) / 2) * 0.13, 190 * g.difficulty.speed, '#ff9f5c');
    }
    g.sfx.play('enemyShot');
  }

  /** Each rocket launcher ripples three straight rockets at where you are. */
  updateRockets(dt) {
    const g = this.game, p = g.player, launchers = this.live('launcher');
    this.rocketTimer -= dt * g.difficulty.fire * g.fireMul;
    if (this.rocketTimer <= 0 && launchers.length) {
      this.rocketTimer = M.rocketInterval;
      for (const part of launchers) {
        part.salvo = 3;
        part.salvoCd = part.side > 0 ? 0.08 : 0;
      }
    }
    for (const part of launchers) {
      if (part.salvo <= 0 || (part.salvoCd -= dt) > 0) continue;
      part.salvo--;
      part.salvoCd = 0.16;
      const s = this.partPos(part);
      const r = g.fireEnemy('rocket', s.x - 12 * M.size, s.y, Math.atan2(p.y - s.y, p.x - s.x) + rand(-0.06, 0.06), 110, '#ffb347');
      if (r) {
        r.hp = 1;
        r.speed = 380 * g.difficulty.speed;
      }
      g.particles.add('glow', s.x - 12 * M.size, s.y, 0, 0, 0.1, 12, '#ffd27a');
      g.sfx.play('missileLaunch');
    }
  }

  updateMissiles(dt) {
    const g = this.game, launchers = this.live('homing');
    this.missileTimer -= dt * g.fireMul;
    if (this.missileTimer > 0 || !launchers.length) return;
    this.missileTimer = 6;
    for (const part of launchers) {
      const s = this.partPos(part);
      for (const k of [0, 1]) {
        const m = g.fireEnemy('missile', s.x - k * 14 * M.size, s.y, Math.PI + part.side * (0.8 + k * 0.3), 150 * g.difficulty.speed, '#ff6ad5');
        if (m) m.hp = 2;
      }
    }
    g.sfx.play('enemyShot');
  }

  // ------------------------------------------------------------- drawing

  draw(ctx, x, y, t) {
    const rx = M.rx, ry = M.ry, S = M.size;
    ctx.save();
    ctx.translate(x, y);
    // Antenna control towers on the top and bottom (drawn first so the hull edge overlaps their bases).
    for (const part of this.parts) if (part.kind === 'tower') this.drawTower(ctx, part, rx * 0.3, ry, S, t);
    // Hull.
    ctx.beginPath();
    HULL.forEach(([hx, hy], i) => (i ? ctx.lineTo(hx * rx, hy * ry) : ctx.moveTo(hx * rx, hy * ry)));
    ctx.closePath();
    const grd = ctx.createLinearGradient(0, -ry, 0, ry);
    grd.addColorStop(0, '#5a5f9a');
    grd.addColorStop(0.5, '#33365e');
    grd.addColorStop(1, '#1d1f3a');
    ctx.fillStyle = this.flash > 0 ? '#ffffff' : grd;
    ctx.fill();
    ctx.strokeStyle = '#a9b0ff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Plating.
    ctx.strokeStyle = 'rgba(169,176,255,0.25)';
    ctx.lineWidth = 1.5;
    for (const px of [-0.3, 0.1, 0.5]) {
      ctx.beginPath();
      ctx.moveTo(px * rx, -ry * 0.85);
      ctx.lineTo(px * rx, ry * 0.85);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-rx * 0.8, 0);
    ctx.lineTo(rx, 0);
    ctx.stroke();

    // Reactor core.
    ctx.fillStyle = `rgba(255,90,200,${0.55 + Math.sin(t * 4) * 0.25})`;
    ctx.beginPath();
    ctx.arc(rx * 0.35, 0, 18 * S, 0, TAU);
    ctx.fill();

    // Hangar bay (glows when launching a swarm).
    const hf = this.hangarFlash > 0 ? 1 : 0.35;
    ctx.fillStyle = `rgba(255,159,28,${hf})`;
    ctx.fillRect(-rx * 0.35, ry * 0.5, rx * 0.45, 10 * S);

    // Turrets and launchers (wrecked ones are charred stubs).
    const pl = this.game.player;
    for (const part of this.parts) {
      if (part.kind === 'tower') continue;
      const { ox, oy, side } = part, hot = part.flash > 0;
      if (part.kind === 'turret') {
        if (part.alive) {
          const a = Math.atan2(pl.y - (y + oy), pl.x - (x + ox));
          ctx.strokeStyle = hot ? '#ffffff' : '#ff9f5c';
          ctx.lineWidth = 5 * S;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + Math.cos(a) * 22 * S, oy + Math.sin(a) * 22 * S);
          ctx.stroke();
        }
        ctx.fillStyle = hot ? '#ffffff' : part.alive ? '#7a4a3a' : '#2a2230';
        ctx.strokeStyle = '#a9b0ff';
        ctx.lineWidth = 1.5 * S;
        ctx.beginPath();
        ctx.moveTo(ox - 13 * S, oy);
        ctx.lineTo(ox - 7 * S, oy + side * 9 * S);
        ctx.lineTo(ox + 7 * S, oy + side * 9 * S);
        ctx.lineTo(ox + 13 * S, oy);
        ctx.lineTo(ox + 7 * S, oy - side * 9 * S);
        ctx.lineTo(ox - 7 * S, oy - side * 9 * S);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Launcher box sitting on the hull, tubes facing forward (left).
        const w = 30 * S, h = 18 * S;
        ctx.fillStyle = hot ? '#ffffff' : !part.alive ? '#2a2230' : part.kind === 'homing' ? '#6a2a5e' : '#5a4a3a';
        ctx.strokeStyle = part.kind === 'homing' ? '#ff6ad5' : '#ffb347';
        ctx.lineWidth = 1.5 * S;
        ctx.beginPath();
        ctx.moveTo(ox - w / 2, oy - h / 2);
        ctx.lineTo(ox + w / 2, oy - h / 2 + side * 4 * S);
        ctx.lineTo(ox + w / 2, oy + h / 2 + side * 4 * S);
        ctx.lineTo(ox - w / 2, oy + h / 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (part.alive) {
          ctx.fillStyle = '#120c18';
          const tubes = part.kind === 'homing' ? 2 : 3;
          for (let i = 0; i < tubes; i++) {
            ctx.beginPath();
            ctx.arc(ox - w / 2 + 2 * S, oy + (i - (tubes - 1) / 2) * 5.5 * S, 2.2 * S, 0, TAU);
            ctx.fill();
          }
        }
      }
    }
    for (const part of this.parts) this.drawPartHp(ctx, part, S);

    // Laser emitter: heats from dull red to white while charging.
    const L = this.laser;
    let heat = 0;
    if (L.state === 'charge') heat = 1 - Math.max(0, L.timer) / M.laserCharge;
    else if (L.state === 'fire') heat = 1;
    const ex = -rx + 8 * S;
    const glowR = (14 + heat * 26) * S;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.game.sprites.glow(heat > 0.7 ? '#ffd9d9' : '#ff3b5c', glowR / 2), ex - glowR, -glowR, glowR * 2, glowR * 2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = heat > 0.85 ? '#ffffff' : heat > 0.4 ? '#ff9a7a' : '#7a2236';
    ctx.beginPath();
    ctx.arc(ex, 0, 12 * S, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Control tower standing on the hull's top (side -1) or bottom (side 1) edge:
   * angular plinth, mast, faceted bridge with a lit window band, side dish,
   * and an antenna with crossbars and a blinking beacon. Sizes are in the
   * ship's original units, scaled by S.
   */
  /** Small health bar over a damaged fitting. */
  drawPartHp(ctx, part, S) {
    if (!part.alive || part.hp >= part.maxHp) return;
    const w = 26 * S, bx = part.ox - w / 2, by = part.oy + part.side * (part.r + 4 * S) - 2;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(bx, by, w, 3);
    ctx.fillStyle = '#ffd27a';
    ctx.fillRect(bx, by, (w * part.hp) / part.maxHp, 3);
  }

  drawTower(ctx, part, cx, ry, S, t) {
    const side = part.side, flash = part.flash > 0;
    const P = (dx, d) => [cx + dx * S, side * (ry + d * S)];
    const shape = (pts, fill, stroke = '#a9b0ff', lw = 2) => {
      ctx.beginPath();
      pts.forEach(([dx, d], i) => (i ? ctx.lineTo(...P(dx, d)) : ctx.moveTo(...P(dx, d))));
      ctx.closePath();
      ctx.fillStyle = flash ? '#ffffff' : fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw * S;
      ctx.stroke();
    };
    // Plinth, mast and the side dish (a destroyed tower is a scorched stub).
    if (!part.alive) {
      shape([[-24, -8], [24, -8], [16, 10], [-16, 10]], '#241f33', '#5a5f8a');
      shape([[-5, 8], [5, 8], [2, 18], [-1, 14], [-4, 20]], '#241f33', '#5a5f8a', 1.5);
      return;
    }
    shape([[-24, -8], [24, -8], [16, 10], [-16, 10]], '#3d4170');
    shape([[-5, 8], [5, 8], [4, 32], [-4, 32]], '#4a4f86');
    shape([[5, 16], [20, 8], [24, 22], [6, 24]], '#33365e', '#a9b0ff', 1.5);
    // Faceted bridge with its window band.
    shape([[-13, 30], [13, 30], [18, 38], [9, 48], [-9, 48], [-18, 38]], '#5a5f9a');
    ctx.fillStyle = flash ? '#ffffff' : `rgba(125,249,255,${0.65 + Math.sin(t * 3 + side) * 0.2})`;
    for (let i = -2; i <= 2; i++) {
      const [wx, wy] = P(i * 5.5 - 1.5, 38);
      ctx.fillRect(wx, wy - 1.5 * S, 3 * S, 3 * S);
    }
    // Antenna mast with crossbars.
    ctx.strokeStyle = '#a9b0ff';
    ctx.lineWidth = 1.5 * S;
    ctx.beginPath();
    for (const [a, b] of [[[0, 48], [0, 76]], [[-8, 58], [8, 58]], [[-5, 66], [5, 66]], [[-8, 58], [0, 70]], [[8, 58], [0, 70]]]) {
      ctx.moveTo(...P(...a));
      ctx.lineTo(...P(...b));
    }
    ctx.stroke();
    // Beacon at the tip blinks red.
    const [bx, by] = P(0, 77);
    const on = Math.floor(t * 2 + (side > 0 ? 0.5 : 0)) % 2 === 0;
    if (on) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.game.sprites.glow('#ff3b5c', 4), bx - 9 * S, by - 9 * S, 18 * S, 18 * S);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.fillStyle = on ? '#ff6b7f' : '#5a2230';
    ctx.beginPath();
    ctx.arc(bx, by, 2.5 * S, 0, TAU);
    ctx.fill();
  }

  /** Charging telegraph + firing beam, drawn above the action so it's always readable. */
  drawLaser(ctx, t) {
    const L = this.laser;
    if (this.state !== 'fight' || (L.state !== 'charge' && L.state !== 'fire')) return;
    const e = this.emitter, len = 2000;
    const line = (a) => [e.x, e.y, e.x + Math.cos(a) * len, e.y + Math.sin(a) * len];
    ctx.save();
    if (L.state === 'charge') {
      const locked = L.timer <= M.laserLock;
      const k = 1 - Math.max(0, L.timer) / M.laserCharge;
      // Danger band the full width of the beam, getting stronger as it heats up.
      for (const a of L.sweepDir ? [L.a0, L.a1] : [L.a0]) {
        const [x0, y0, x1, y1] = line(a);
        ctx.strokeStyle = `rgba(255,59,92,${0.08 + k * 0.18})`;
        ctx.lineWidth = M.laserHalfWidth * 2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.strokeStyle = locked ? (Math.floor(t * 30) % 2 ? '#ffffff' : '#ff3b5c') : `rgba(255,120,120,${0.4 + k * 0.5})`;
        ctx.lineWidth = locked ? 3 : 1.5;
        ctx.setLineDash(locked ? [] : [14, 10]);
        ctx.lineDashOffset = -t * 120;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (L.sweepDir) {
        // Sweep warning: faint fan between the start and end angles.
        ctx.fillStyle = `rgba(255,59,92,${0.05 + k * 0.08})`;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.arc(e.x, e.y, len, Math.min(L.a0, L.a1), Math.max(L.a0, L.a1));
        ctx.closePath();
        ctx.fill();
      }
    } else {
      const [x0, y0, x1, y1] = line(L.angle);
      const wobble = Math.sin(t * 60) * 3;
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const [w, c] of [[M.laserHalfWidth * 2 + 18 + wobble, 'rgba(255,59,92,0.35)'], [M.laserHalfWidth * 2, 'rgba(255,120,140,0.85)'], [M.laserHalfWidth * 0.9, '#ffffff']]) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
