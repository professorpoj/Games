import { PLAYER, GROUND_H, WINGMAN, SHIELD, OVERDRIVE, HOMING, REAR } from './config.js';
import { clamp, damp } from './utils.js';
import { loadout, drawCannons, drawCannon } from './cannons.js';

// Beam chains per power level: [x offset, y offset, angle, damage per bolt].
// At max power the order is also the overdrive upgrade order: the centre chain
// first, then alternating top / bottom working outward.
const CHAINS = {
  1: [[22, 0, 0, 1]],
  2: [[22, -6, 0, 1], [22, 6, 0, 1]],
  3: [[22, -6, 0, 1], [22, 6, 0, 1], [6, -10, -0.13, 0.7], [6, 10, 0.13, 0.7]],
  4: [[26, 0, 0, 1], [22, -8, 0, 1], [22, 8, 0, 1], [6, -12, -0.15, 0.8], [6, 12, 0.15, 0.8], [0, -14, -0.32, 0.6], [0, 14, 0.32, 0.6]],
};

const BOLT_KIND = ['shot', 'orange', 'red'];
const WING_KIND = ['wing', 'wblue', 'worange', 'wred'];

export class Player {
  constructor(game) {
    this.game = game;
    this.x = this.px = -100;
    this.y = this.py = 0;
    this.vx = this.vy = 0;
    this.alive = false;
    this.power = 1;
    this.overdrive = 0;
    this.homing = 0;      // missiles per salvo (0 = no launcher yet)
    this.bombCd = 0;      // short gap between dumb bomb drops
    this.missileCd = 0;   // P levels past max power: 1-7 orange, 8-14 red, 15-16 neon lasers
    this.laser = 0;       // neon laser output, ramps 0..1 while FIRE is held
    this.emp = 0;         // seconds until the neon lasers work again (see Game.pulseHit)
    this.tilt = 0;
    this.pullX = this.pullY = 0;
    this.knockX = this.knockY = 0;
    this.invuln = 0;
    this.entry = 0;
    this.fireCd = 0;
    this.respawnTimer = 0;
    this.rear = 0;          // rear gun level from R pickups (see REAR)
    this.shield = 1;        // meter, 0..1
    this.shieldOn = false;
    this.shieldLevel = 1;   // 1-20 from S pickups (see SHIELD)
    this.shieldAlarm = false; // low-shield bell is ringing
    this.bellCd = 0;
    // [0] flies above the ship, [1] below.
    // level 0 = no wingman in that slot.
    this.wings = [-1, 1].map((side) => ({ side, level: 0, x: 0, y: 0, px: 0, py: 0, bombCd: 0, invuln: 0 }));
    this.lastWingUpgraded = 1;
    this.heat = 0;          // how hard the guns have been working, 0..1 (only for looks)
    this.fit = Array(7).fill(-9); // when each cannon module was last put on or rebuilt
    this.tiers = loadout(this);
  }

  /** What its cannon modules look like right now (see cannons.js). */
  gear(t) {
    const now = loadout(this);
    now.forEach((tier, i) => {
      if (tier > this.tiers[i]) this.fit[i] = t;
    });
    this.tiers = now;
    return { tiers: now, fit: this.fit, kick: clamp(this.fireCd / PLAYER.fireInterval, 0, 1), heat: this.heat, laser: this.laser };
  }

  spawn() {
    const g = this.game;
    this.x = this.px = -30;
    this.y = this.py = (g.H - GROUND_H) * 0.5;
    this.vx = this.vy = 0;
    this.alive = true;
    this.invuln = PLAYER.invulnTime;
    this.entry = 0.55;
    this.fireCd = 0;
    this.tilt = 0;
    this.pullX = this.pullY = 0;
    this.knockX = this.knockY = 0;
    this.emp = 0;
    this.shieldOn = false;
    for (const w of this.wings) {
      w.x = w.px = this.x;
      w.y = w.py = this.y;
      w.bombCd = 0;
      w.invuln = PLAYER.invulnTime; // surviving wingmen fly back in with the ship
    }
  }

  get chains() {
    return CHAINS[this.power] || CHAINS[PLAYER.maxPower];
  }

  /** Highest overdrive level: every chain orange, every chain red, then the lasers. */
  static get maxOverdrive() {
    return OVERDRIVE.chains * 2 + OVERDRIVE.laserChains.length;
  }

  /** 0 = blue bolts, 1 = orange, 2 = red, 3 = neon laser. */
  chainTier(i) {
    if (this.power < PLAYER.maxPower) return 0;
    const C = OVERDRIVE.chains, od = this.overdrive;
    const lasers = Math.max(0, od - C * 2);
    const li = OVERDRIVE.laserChains.indexOf(i);
    if (li >= 0 && li < lasers) return this.emp > 0 ? 2 : 3;
    if (i < Math.max(0, Math.min(C, od - C))) return 2;
    return i < Math.min(C, od) ? 1 : 0;
  }

  /** This chain's laser is knocked out for now (see Game.pulseHit): it fires red bolts instead. */
  laserOut(i) {
    const li = OVERDRIVE.laserChains.indexOf(i);
    return this.emp > 0 && li >= 0 && li < this.overdrive - OVERDRIVE.chains * 2;
  }

  /** Chains currently upgraded to the continuous laser. */
  laserChains() {
    return this.chains.filter((c, i) => this.chainTier(i) === 3);
  }

  /** Open rear barrels, each [x, y, angle, damage, tier] with the same tiers as chainTier (never a laser). */
  rearGuns() {
    const lvl = this.rear;
    return REAR.barrels.slice(0, REAR.open[Math.min(lvl, 3)]).map((b) => [...b, clamp(lvl - 3, 0, 2)]);
  }

  /** Undo `n` P pickups: the last overdrive steps first, then weapon power levels. */
  losePowerLevels(n) {
    for (let i = 0; i < n; i++) {
      if (this.overdrive > 0) this.overdrive--;
      else this.power = Math.max(1, this.power - 1);
    }
  }

  /** A nuke's EMP burns out the ship's neon lasers, leaving every chain red. True if there were any. */
  burnOutLasers() {
    const red = OVERDRIVE.chains * 2, had = this.overdrive > red;
    this.overdrive = Math.min(this.overdrive, red);
    if (had) this.laser = 0;
    return had;
  }

  /** 0 cyan (stops shots), 1 purple (+ bombs and blasts), 2 gold (+ the mothership beam), 3 ruby (+ spinning orbs). */
  get shieldTier() {
    return Math.floor((this.shieldLevel - 1) / SHIELD.durations.length);
  }

  /** Seconds a full meter lasts at the current level. */
  get shieldDuration() {
    return SHIELD.durations[(this.shieldLevel - 1) % SHIELD.durations.length];
  }

  get shieldColor() {
    return SHIELD.colors[this.shieldTier];
  }

  /** Tap to raise, tap again to drop early. */
  toggleShield() {
    if (this.shieldOn) {
      this.shieldOn = false;
      this.game.sfx.play('shieldDown');
    } else if (this.alive && this.shield >= SHIELD.minToActivate) {
      this.shieldOn = true;
      this.game.sfx.play('shieldUp', this.shieldTier);
    }
  }

  updateShield(dt) {
    if (this.shieldOn) {
      this.shield -= dt / this.shieldDuration;
      if (this.shield <= 0) {
        this.shield = 0;
        this.shieldOn = false;
        this.game.sfx.play('shieldDown');
      }
    } else {
      this.shield = Math.min(1, this.shield + dt / (this.shieldDuration * SHIELD.rechargeRatio));
    }
    // Alarm bell: rings through the last few seconds before a raised shield gives
    // out, and stops the moment it drops.
    this.shieldAlarm = this.shieldOn && this.shield * this.shieldDuration <= SHIELD.alarmBefore;
    if (!this.shieldAlarm) this.bellCd = 0;
    else if ((this.bellCd -= dt) <= 0) {
      this.bellCd = 0.45;
      this.game.sfx.play('shieldBell', 1);
    }
  }

  // ---- wingmen

  clearWings() {
    for (const w of this.wings) w.level = 0;
    this.lastWingUpgraded = 1;
  }

  /**
   * Apply one W pickup: the weaker wingman gets it (so a lost wingman is rebuilt
   * first); on a tie the upgrade goes to the one that didn't get the last one.
   * Returns the upgraded wingman, or null when both are maxed.
   */
  addWingLevel() {
    const [a, b] = this.wings;
    let i;
    if (a.level !== b.level) i = a.level < b.level ? 0 : 1;
    else i = this.lastWingUpgraded === 0 ? 1 : 0;
    const w = this.wings[i];
    if (w.level >= WINGMAN.maxLevel) return null;
    if (w.level === 0) {
      w.x = w.px = this.x;
      w.y = w.py = this.y;
      w.invuln = WINGMAN.spawnInvuln;
      w.bombCd = 0;
    }
    w.level++;
    this.lastWingUpgraded = i;
    return w;
  }

  /** Wingman beam layout for its level: [y offset, angle] per beam. */
  wingBeams(w) {
    const n = Math.min(w.level, WINGMAN.maxRounds);
    if (n === 1) return [[0, 0]];
    if (n === 2) return [[-4, 0], [4, 0]];
    return [[0, -0.09], [0, 0], [0, 0.09]];
  }

  /** 0 green, 1 blue, 2 orange, 3 red, 4 neon laser. */
  wingBeamTier(w, i) {
    const lvl = w.level, R = WINGMAN.maxRounds;
    if (lvl <= R) return 0;
    const lasers = clamp(lvl - (R + 3), 0, WINGMAN.laserBeams.length);
    const li = WINGMAN.laserBeams.indexOf(i);
    if (li >= 0 && li < lasers) return this.emp > 0 ? 3 : 4;
    return Math.min(3, lvl - R);
  }

  /**
   * Every neon laser currently firing: the ship's laser chains plus wingman lasers.
   * alpha < 1 interpolates positions for rendering. Returns [x, y, angle, dmg, width].
   */
  laserSources(alpha = 1) {
    const out = [];
    const L = (a, b) => a + (b - a) * alpha;
    const px = L(this.px, this.x), py = L(this.py, this.y);
    for (const [ox, oy, ang, dmg] of this.laserChains()) out.push([px + ox, py + oy, ang, dmg * OVERDRIVE.laserMul, 1]);
    for (const w of this.wings) {
      if (w.level < WINGMAN.bombLevel - 2) continue;
      const wx = L(w.px, w.x), wy = L(w.py, w.y);
      this.wingBeams(w).forEach(([dy, ang], i) => {
        if (this.wingBeamTier(w, i) === 4) out.push([wx + 12, wy + dy, ang, WINGMAN.bulletDamage * WINGMAN.laserMul, 0.6]);
      });
    }
    return out;
  }

  wingBombInterval(w) {
    const t = clamp((w.level - WINGMAN.bombLevel) / (WINGMAN.maxLevel - WINGMAN.bombLevel), 0, 1);
    return WINGMAN.bombIntervalMax + (WINGMAN.bombIntervalMin - WINGMAN.bombIntervalMax) * t;
  }

  updateWings(dt) {
    const k = damp(WINGMAN.follow, dt), H = this.game.H;
    for (const w of this.wings) {
      w.px = w.x;
      w.py = w.y;
      w.invuln = Math.max(0, w.invuln - dt);
      const ty = clamp(this.y + w.side * WINGMAN.offsetY, 10, H - GROUND_H + 24);
      w.x += (this.x + WINGMAN.offsetX - w.x) * k;
      w.y += (ty - w.y) * k;
    }
  }

  bounds() {
    const g = this.game;
    return {
      minX: g.insets.l + 22,
      maxX: g.W - g.insets.r - 30,
      minY: 22,
      maxY: g.H - GROUND_H + 4,
    };
  }

  update(dt, input) {
    this.px = this.x;
    this.py = this.y;
    this.invuln = Math.max(0, this.invuln - dt);
    if (this.emp > 0 && (this.emp -= dt) <= 0) {
      this.emp = 0;
      this.game.particles.text(this.x + 10, this.y - 34, 'LASERS BACK', '#ff5fd2', 16);
      this.game.sfx.play('lasersBack');
    }
    const b = this.bounds();

    if (this.entry > 0) {
      // Fly in from the left edge before handing over control.
      this.entry -= dt;
      const tx = b.minX + 120;
      const nx = this.x + (tx - this.x) * damp(9, dt);
      this.vx = (nx - this.x) / dt;
      this.x = nx;
    } else {
      // Analog/digital: smoothly approach the target velocity (snappy, no drift).
      const k = damp(input.analog ? PLAYER.response : PLAYER.responseDigital, dt);
      this.vx += (input.moveX * PLAYER.speed - this.vx) * k;
      this.vy += (input.moveY * PLAYER.speed - this.vy) * k;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
    }

    if (this.entry <= 0 && (this.pullX || this.pullY)) {
      this.x += this.pullX * dt;
      this.y += this.pullY * dt;
    }

    if (this.x < b.minX) { this.x = b.minX; if (this.vx < 0) this.vx = 0; }
    if (this.x > b.maxX) { this.x = b.maxX; if (this.vx > 0) this.vx = 0; }
    if (this.y < b.minY) { this.y = b.minY; if (this.vy < 0) this.vy = 0; }
    if (this.y > b.maxY) { this.y = b.maxY; if (this.vy > 0) this.vy = 0; }

    this.tilt += (clamp(this.vy / PLAYER.speed, -1, 1) - this.tilt) * damp(10, dt);
    this.updateWings(dt);
    this.updateShield(dt);

    this.fireCd -= dt;
    if (input.fire) {
      if (this.fireCd <= 0) {
        this.shoot();
        this.fireCd += PLAYER.fireInterval;
        if (this.fireCd < 0) this.fireCd = 0;
      }
    } else if (this.fireCd < 0) this.fireCd = 0;

    this.heat += ((input.fire ? 1 : 0) - this.heat) * damp(5, dt);

    // Neon laser snaps to full power while FIRE is held, then cuts out on release.
    const lasing = input.fire && this.entry <= 0 && this.laserSources().length > 0;
    this.laser = lasing ? Math.min(1, this.laser + dt / OVERDRIVE.laserRamp) : Math.max(0, this.laser - dt / 0.1);

    // Wingmen save their bombs for crowds: they launch them automatically (no FIRE
    // needed) while more than WINGMAN.bombCrowd enemies are on screen, aimed at the
    // densest cluster ahead.
    const crowded = this.game.enemiesOnScreen > WINGMAN.bombCrowd;
    // Homing missile salvo (hold MISSILE to keep firing as it reloads).
    this.missileCd = Math.max(0, this.missileCd - dt);
    this.bombCd = Math.max(0, this.bombCd - dt);
    if (input.missile && this.homing > 0 && this.missileCd <= 0 && this.entry <= 0) {
      this.game.fireHomingSalvo(this.x + 6, this.y, this.homing, this.homingTier);
      this.missileCd = HOMING.cooldown;
    }

    for (const w of this.wings) {
      if (w.level < WINGMAN.bombLevel) continue;
      w.bombCd -= dt;
      if (crowded && w.bombCd <= 0) {
        const t = this.game.bombTarget(w.x, w.y);
        const ang = t ? clamp(Math.atan2(t.y - w.y, t.x - w.x), -0.6, 0.6) : 0;
        this.game.firePlayer(w.x + 10, w.y, Math.cos(ang) * WINGMAN.bombSpeed, Math.sin(ang) * WINGMAN.bombSpeed, WINGMAN.bombDamage, 'wbomb');
        this.game.sfx.play('wingBomb');
        w.bombCd = this.wingBombInterval(w);
      } else if (!crowded && w.bombCd < 0) w.bombCd = 0;
    }
  }

  shootWings() {
    const g = this.game, S = PLAYER.bulletSpeed;
    for (const w of this.wings) {
      if (!w.level) continue;
      this.wingBeams(w).forEach(([dy, ang], i) => {
        const tier = this.wingBeamTier(w, i);
        if (tier === 4) return; // continuous laser
        g.firePlayer(w.x + 12, w.y + dy, Math.cos(ang) * S, Math.sin(ang) * S, WINGMAN.bulletDamage * WINGMAN.mul[tier], WING_KIND[tier]);
      });
    }
  }

  shoot() {
    const g = this.game, S = PLAYER.bulletSpeed;
    let fired = false;
    this.chains.forEach(([ox, oy, ang, dmg], i) => {
      const tier = this.chainTier(i);
      if (tier === 3) return; // handled by the continuous laser
      g.firePlayer(this.x + ox, this.y + oy, Math.cos(ang) * S, Math.sin(ang) * S, dmg * OVERDRIVE.mul[tier], BOLT_KIND[tier]);
      fired = true;
    });
    for (const [ox, oy, ang, dmg, tier] of this.rearGuns()) {
      g.firePlayer(this.x + ox, this.y + oy, Math.cos(ang) * S, Math.sin(ang) * S, dmg * OVERDRIVE.mul[tier], BOLT_KIND[tier]);
      fired = true;
    }
    if (this.rear) g.particles.muzzle(this.x - 20, this.y);
    this.shootWings();
    if (fired) {
      g.particles.muzzle(this.x + 24, this.y);
      g.sfx.play('bolt', Math.max(...this.chains.map((_, i) => this.chainTier(i) % 3)));
      if (this.rear) g.sfx.play('rearBolt');
      if (this.wings.some((w) => w.level && w.x > 0)) g.sfx.play('wingBolt');
    }
  }
}

const HULL = [[26, 0], [8, -6], [-4, -8], [-12, -17], [-19, -16], [-13, -5], [-15, 0], [-13, 5], [-19, 16], [-12, 17], [-4, 8], [8, 6]];

export const HERO_COLORS = { hull: '#c9f2ff', edge: '#4cc9f0', cockpit: '#1b3a5c' };
const WING_COLORS = { hull: '#9dffb0', edge: '#2fd05a', cockpit: '#0f3d1e' };

/** Ship looks, picked in the pause menu. Purely visual: hitbox, speed and guns never change. */
export const SHIP_SKINS = ['original', 'biplane', 'xfighter'];

function fillPoly(ctx, pts, fill, stroke, lw = 1.2) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

/** WW1-era biplane from the side: stacked wings, struts and wires, open cockpit, spinning prop. */
function drawBiplane(ctx, t, c) {
  // Landing gear.
  ctx.strokeStyle = c.edge;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(3, 5);
  ctx.lineTo(6, 12);
  ctx.moveTo(9, 5);
  ctx.lineTo(6, 12);
  ctx.moveTo(-17, 2);
  ctx.lineTo(-19, 6);
  ctx.stroke();
  ctx.fillStyle = c.cockpit;
  ctx.beginPath();
  ctx.arc(6, 13, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Tail fin and tailplane.
  fillPoly(ctx, [[-14, -2], [-17, -10], [-22, -10], [-22, 1], [-17, 1]], c.hull, c.edge);
  fillPoly(ctx, [[-13, -1.5], [-22, -2.5], [-22, 0], [-13, 0.5]], c.edge);
  // Fuselage, fabric ribs and engine cowl.
  fillPoly(ctx, [[13, -5], [2, -5.5], [-20, -2], [-20, 1], [-2, 5.5], [13, 5]], c.hull, c.edge);
  ctx.strokeStyle = c.edge;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (const [x, y0, y1] of [[-7, -4, 4], [-12, -3.2, 2.8]]) {
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
  }
  ctx.stroke();
  fillPoly(ctx, [[17, -4], [12, -5.6], [12, 5.6], [17, 4]], c.edge);
  // Pilot in the open cockpit, scarf in the wind.
  ctx.fillStyle = c.cockpit;
  ctx.beginPath();
  ctx.arc(-3.5, -7.5, 2.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ff5c5c';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-5, -6);
  ctx.quadraticCurveTo(-9, -8 + Math.sin(t * 22) * 1.5, -13, -6.5 + Math.sin(t * 22 + 1.5) * 2);
  ctx.stroke();
  // Struts and crossed rigging wires between the wings.
  ctx.strokeStyle = c.edge;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (const x of [1, 10]) {
    ctx.moveTo(x + 1, -13);
    ctx.lineTo(x - 1, 5);
  }
  ctx.stroke();
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(2, -13);
  ctx.lineTo(9, 5);
  ctx.moveTo(11, -13);
  ctx.lineTo(0, 5);
  ctx.stroke();
  // The two stacked wings; the upper one sits slightly forward.
  fillPoly(ctx, [[15, -13], [12, -15.5], [-3, -14.5], [-4, -13]], c.hull, c.edge);
  fillPoly(ctx, [[12, 5.5], [9, 3], [-5, 4], [-6, 5.5]], c.hull, c.edge);
  // Propeller: a shimmering disc with one blade sweeping through it.
  const spin = Math.cos(t * 45);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.ellipse(19.5, 0, 1.8, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(19.5, -12 * spin);
  ctx.lineTo(19.5, 12 * spin);
  ctx.stroke();
  fillPoly(ctx, [[17, -2.2], [21.5, 0], [17, 2.2]], c.cockpit);
}

/** X-shaped fighter: four blade wings crossing in an X, with a needle fuselage running out of it. */
function drawXFighter(ctx, k, c) {
  for (const s of [-1, 1]) {
    fillPoly(ctx, [[-1, 0], [-8, 0], [-19, 16 * s * k], [-13, 16 * s * k]], c.hull, c.edge); // aft blades
    fillPoly(ctx, [[-7, 0], [1, 0], [10, 14 * s * k], [5, 14 * s * k]], c.hull, c.edge);     // forward blades
    fillPoly(ctx, [[-19, 16 * s * k], [-13, 16 * s * k], [-15, 12.5 * s * k], [-18, 14 * s * k]], c.edge);
    fillPoly(ctx, [[10, 14 * s * k], [5, 14 * s * k], [4, 11 * s * k], [8, 11 * s * k]], c.edge);
  }
  // Pointed fuselage from the centre of the X.
  fillPoly(ctx, [[24, 0], [8, -3.2], [-6, -4.6], [-14, -3], [-14, 3], [-6, 4.6], [8, 3.2]], c.hull, c.edge, 1.5);
  ctx.strokeStyle = c.edge;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(23, 0);
  ctx.lineTo(9, 0);
  ctx.moveTo(-9, -4);
  ctx.lineTo(-9, 4);
  ctx.stroke();
  fillPoly(ctx, [[9, 0], [4, -2.2], [-3, -2.2], [-6, 0], [-3, 2.2], [4, 2.2]], c.cockpit);
}

/** A ship facing right, in the chosen look. The original is an arrowhead hull with an engine flame. */
/** `gear`: its cannon modules, if it has any (see Player.gear). */
export function drawShip(ctx, x, y, tilt, vx, t, scale, colors, skin = 'original', gear = null) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (skin === 'biplane') {
    ctx.rotate(tilt * 0.3); // noses up into a climb and down into a dive
    if (gear) drawCannons(ctx, skin, gear, t, true);
    drawBiplane(ctx, t, colors);
    if (gear) drawCannons(ctx, skin, gear, t, false);
    ctx.restore();
    return;
  }

  // Engine flame grows when pushing forward, shrinks when braking.
  const thrust = 1 + clamp(vx / PLAYER.speed, -0.6, 0.9);
  const fl = (14 + Math.sin(t * 70) * 3 + Math.random() * 4) * thrust;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgba(255,120,50,0.85)';
  ctx.beginPath();
  ctx.moveTo(-13, -5);
  ctx.lineTo(-13 - fl, 0);
  ctx.lineTo(-13, 5);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,240,190,0.95)';
  ctx.beginPath();
  ctx.moveTo(-13, -2.5);
  ctx.lineTo(-13 - fl * 0.55, 0);
  ctx.lineTo(-13, 2.5);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  if (skin === 'xfighter') {
    const k = 1 - Math.abs(tilt) * 0.3; // banking closes the X a little
    const guns = (under) => {
      if (!gear) return;
      ctx.save();
      ctx.scale(1, k);
      drawCannons(ctx, skin, gear, t, under);
      ctx.restore();
    };
    ctx.rotate(tilt * 0.16);
    guns(true);
    drawXFighter(ctx, k, colors);
    guns(false);
    ctx.restore();
    return;
  }

  // Fake banking: rotate a touch and squash vertically with vertical speed.
  ctx.rotate(tilt * 0.16);
  ctx.scale(1, 1 - Math.abs(tilt) * 0.25);
  if (gear) drawCannons(ctx, skin, gear, t, true);
  ctx.beginPath();
  ctx.moveTo(HULL[0][0], HULL[0][1]);
  for (let i = 1; i < HULL.length; i++) ctx.lineTo(HULL[i][0], HULL[i][1]);
  ctx.closePath();
  ctx.fillStyle = colors.hull;
  ctx.fill();
  ctx.strokeStyle = colors.edge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = colors.cockpit;
  ctx.beginPath();
  ctx.ellipse(7, 0, 6, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colors.edge;
  ctx.fillRect(-11, -14, 6, 2);
  ctx.fillRect(-11, 12, 6, 2);
  if (gear) drawCannons(ctx, skin, gear, t, false);
  ctx.restore();
}

/** Smaller cannon modules under the tail, one per open rear gun. */
function drawRearGuns(ctx, x, y, p, t) {
  if (!p.rear) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(p.tilt * 0.16);
  for (const [ox, oy, ang, , tier] of p.rearGuns()) {
    ctx.save();
    ctx.translate(ox * 0.9, oy * 0.9);
    ctx.rotate(ang);
    ctx.scale(0.75, 0.75);
    drawCannon(ctx, tier, t, clamp(p.fireCd / PLAYER.fireInterval, 0, 1), p.heat, oy > 0 ? 1 : -1);
    ctx.restore();
  }
  ctx.restore();
}

/** The hero ship (pale blue) plus its small green wingmen, all in the chosen look. */
export function drawPlayer(ctx, x, y, p, t, alpha) {
  const skin = p.game.settings.ship, bank = p.game.fallout.bank;
  // Strafing away from a NUKE: every ship rolls up onto one wing with its nose swung out.
  const banked = (sx, sy, paint) => {
    if (bank < 0.01) return paint();
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.24 * bank);
    ctx.transform(1, 0, -0.55 * bank, 1 - 0.3 * bank, 0, 0);
    ctx.translate(-sx, -sy);
    paint();
    ctx.restore();
  };
  const blinking = (inv) => inv > 0 && Math.floor(t * 18) % 2;
  p.wings.forEach((w, i) => {
    if (!w.level) return;
    ctx.globalAlpha = blinking(Math.max(w.invuln, p.invuln)) ? 0.35 : 1;
    const wx = w.px + (w.x - w.px) * alpha, wy = w.py + (w.y - w.py) * alpha;
    banked(wx, wy, () => drawShip(ctx, wx, wy, p.tilt, p.vx, t + i, 0.55, WING_COLORS, skin));
  });
  ctx.globalAlpha = blinking(p.invuln) ? 0.35 : 1;
  banked(x, y, () => {
    drawRearGuns(ctx, x, y, p, t);
    drawShip(ctx, x, y, p.tilt, p.vx, t, 1, HERO_COLORS, skin, p.gear(t));
  });
  ctx.globalAlpha = 1;
}
