import {
  VIEW_H, MIN_ASPECT, MAX_ASPECT, MAX_DPR, SCROLL_SPEED, PLAYER,
  ENEMY_BULLET_CAP, BULLET_DENSITY, EXTRA_LIFE_EVERY, ROBOT, NUKE, PULSE, BOMB, CHAIN_WINDOW, WINGMAN, SHIELD, OVERDRIVE, U_DROP_RATE, HOMING, TIER_UP, REAR, AIR, THROTTLE,
} from './config.js';
import { Pool, compact, clamp, rand, damp, choose, segDist2, TAU } from './utils.js';
import { Input } from './input.js';
import { Player, drawPlayer, SHIP_SKINS } from './player.js';
import { Background } from './background.js';
import { Particles } from './particles.js';
import { Sprites } from './sprites.js';
import { Director, bossFor } from './director.js';
import { Mothership } from './mothership.js';
import { Pizzaborg } from './pizzaborg.js';
import { Supreme } from './supreme.js';
import { MechaJelly } from './mechajelly.js';
import { Whale } from './whale.js';
import { Lobster } from './lobster.js';
import { Eel, flyChrono, drawChrono } from './eel.js';
import { Engines } from './engines.js';
import { Finale } from './finale.js';
import { MechaChimera } from './mechachimera.js';
import { flyFeather, drawFeather, flyFlame, drawFlame } from './beasts.js';
import { launchMissile, flyMissile, drawMissile } from './missiles.js';
import { pulse, jamMissiles, dropMissiles, fallMissile, fallDud, drawDud } from './emp.js';
import { makeVehicle } from './vehicles.js';
import { Pack } from './dogs.js';
import { Robot } from './robot.js';
import { HEAVY, FUSED, updateHeavy, drawHeavy, drawHeavyWarnings, fizzle, blast } from './projectiles.js';
import { updateEnemy, drawEnemy, drawTelegraph, ENHANCED_SCORE, armorHit, reflectBolt, maceHead, onEnemyDeath, MACE_R } from './enemies.js';
import { ORDNANCE, ORDNANCE_R, updateOrdnance, applyWells, wellPull, drawOrdnance, splitFission } from './ordnance.js';
import { spawnHoverTank, drawWreckage, drawBlaster } from './hovertanks.js';
import { Squad } from './platoon.js';
import { updateDebris, crashDebris, throwChunks } from './debris.js';
import { Asteroids } from './asteroids.js';
import { Orbs } from './orbs.js';
import { Rotor } from './rotor.js';
import { Air } from './air.js';
import { Throttle } from './throttle.js';
import { Fallout } from './fallout.js';
import { Golem, Wildcard, flyShard, drawShard } from './golem.js';
import { AirSupport } from './airsupport.js';
import { Jammer, Stalls } from './jammer.js';
import { Sfx } from './audio.js';
import { drawHud, drawControls } from './hud.js';

const BULLET_R = { orb: 5, big: 8, needle: 3.5, missile: 6, rocket: 5, mortar: 6, shell: 5, wave: 6, grenade: 5, egg: 11, blaster: 6, crystal: 5, chrono: 6, feather: 7, tacnuke: 12, venom: 8, flame: 5, ...ORDNANCE_R };
const POWERUP_COLOR = { U: '#ffd23f', B: '#ffb347', P: '#ff5fd2', S: '#7df9ff', W: '#5dff7a', H: '#ff7b3a', N: '#d4ff2a', R: '#e4ecff', A: AIR.color, T: THROTTLE.color };
const PLAYER_SHOT_R = { shot: 5, orange: 5, red: 5, wing: 4, wblue: 4, worange: 4, wred: 4, wbomb: 7, pmissile: 5, pbomb: 6, pnuke: 8 };
const WING_BOLT_COLOR = { wing: '#5dff7a', wblue: '#4cc9f0', worange: '#ff9a2e', wred: '#ff3b3b' };
const NEON = '#ff3ec8';
const STORE = 'swarmbreaker.v1';

/** Does segment (x0,y0)-(x1,y1) cross the box [bx0,bx1] x [by0,by1]? (slab test) */
function segHitsBox(x0, y0, x1, y1, bx0, by0, bx1, by1) {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  for (const [p, q] of [[-dx, x0 - bx0], [dx, bx1 - x0], [-dy, y0 - by0], [dy, by1 - y0]]) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

function load() {
  try {
    return JSON.parse(localStorage.getItem(STORE)) || {};
  } catch {
    return {};
  }
}

export class Game {
  constructor(canvas, safeProbe) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.safeProbe = safeProbe;
    this.W = 960;
    this.H = VIEW_H;
    this.scale = 1;
    this.ox = 0;
    this.oy = 0;
    this.insets = { l: 0, r: 0, t: 0, b: 0 };

    const saved = load();
    this.hiScore = saved.hiScore || 0;
    this.settings = { autoFire: false, sound: true, ship: SHIP_SKINS[0], ...(saved.settings || {}) };
    if (!SHIP_SKINS.includes(this.settings.ship)) this.settings.ship = SHIP_SKINS[0];

    this.sfx = new Sfx();
    this.engines = new Engines(this);
    this.sfx.enabled = this.settings.sound;
    this.input = new Input(this);
    this.bg = new Background((name, arg) => this.state !== 'title' && this.sfx.play(name, arg));
    this.particles = new Particles();
    this.sprites = new Sprites();
    this.player = new Player(this);
    this.difficulty = { fire: 1, speed: 1, hp: 1 };
    this.maxDashers = 2;
    this.dashers = 0;
    this.enemiesOnScreen = 0;
    this.fireMul = 1;
    this.bulletLoad = 0;
    this.director = new Director(this);
    this.swarms = [];
    this.enemies = [];
    this.vehicles = [];
    this.wreckage = []; // hull chunks, armour plates and boulders
    this.rocks = new Asteroids(this);
    this.orbs = new Orbs(this);
    this.rotor = new Rotor(this);
    this.air = new Air(this);
    this.throttle = new Throttle(this);
    this.fallout = this.bg.fallout = new Fallout(this);
    this.wildcard = new Wildcard(this);
    this.finale = new Finale(this);
    this.ally = null; // the air support fighter, while it's here
    this.stalls = new Stalls(this); // enemy ships falling with their engines jammed
    this.pBullets = new Pool(() => ({}));
    this.eBullets = new Pool(() => ({}));
    this.powerups = new Pool(() => ({}));

    this.state = 'title';
    this.time = 0;
    this.scroll = this.prevScroll = 0;
    this.shake = 0;
    this.flash = 0;
    this.timeScale = 1;
    this.banner = null;
    this.pulse = null;
    this.mothership = null;
    this.debug = /[?&]debug/.test(location.search);
    this.fps = 60;
    this.onStateChange = null;

    this.resize();
    this.newGame(true);
  }

  // ---------------------------------------------------------------- setup

  persist() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ hiScore: this.hiScore, settings: this.settings }));
    } catch {
      /* storage unavailable (private mode) */
    }
  }

  toggleSetting(key) {
    const s = this.settings;
    if (key === 'ship') s.ship = SHIP_SKINS[(SHIP_SKINS.indexOf(s.ship) + 1) % SHIP_SKINS.length];
    else s[key] = !s[key];
    this.sfx.enabled = s.sound;
    this.persist();
  }

  resize() {
    const cssW = window.innerWidth, cssH = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const c = this.canvas;
    c.style.width = cssW + 'px';
    c.style.height = cssH + 'px';
    c.width = Math.max(1, Math.round(cssW * dpr));
    c.height = Math.max(1, Math.round(cssH * dpr));
    const aspect = clamp(cssW / cssH, MIN_ASPECT, MAX_ASPECT);
    this.H = VIEW_H;
    this.W = Math.round(VIEW_H * aspect);
    this.scale = Math.min(c.width / this.W, c.height / this.H);
    this.ox = (c.width - this.W * this.scale) / 2;
    this.oy = (c.height - this.H * this.scale) / 2;

    // Safe-area insets (notches / home indicator) converted to logical units.
    const cssPerUnit = this.scale / dpr;
    const cs = this.safeProbe ? getComputedStyle(this.safeProbe) : null;
    const inset = (prop) => (cs ? (parseFloat(cs[prop]) || 0) / cssPerUnit : 0);
    this.insets = { l: inset('paddingLeft'), r: inset('paddingRight'), t: inset('paddingTop'), b: inset('paddingBottom') };

    this.bg.build(this.W, this.H, this.scale);
    this.sprites.reset(this.scale);
    this.input.layout();
  }

  toLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const k = this.canvas.width / rect.width;
    return {
      x: ((clientX - rect.left) * k - this.ox) / this.scale,
      y: ((clientY - rect.top) * k - this.oy) / this.scale,
    };
  }

  setState(s) {
    this.state = s;
    this.sfx.setLaser(0);
    this.engines.hush();
    this.input.reset();
    this.onStateChange?.(s);
  }

  newGame(demo) {
    this.swarms.length = 0;
    this.enemies.length = 0;
    this.vehicles.length = 0;
    this.wreckage.length = 0;
    this.rocks.reset();
    this.orbs.reset();
    this.rotor.reset();
    this.air.reset();
    this.throttle.reset();
    this.wildcard.reset();
    this.fallout.reset();
    this.vacuum = null; // a NUKE's fireball, about to collapse
    this.ally = null;
    this.airs = 0;
    this.airTier = 0;
    this.stalls.reset();
    this.pBullets.clear();
    this.eBullets.clear();
    this.powerups.clear();
    this.particles.clear();
    this.won = false;
    this.score = 0;
    this.lives = PLAYER.startLives;
    this.pulses = PLAYER.startPulses;
    this.missiles = PLAYER.startMissiles;
    this.bombs = PLAYER.startBombs;
    this.pulseTier = 0;
    this.missileTier = 0;
    this.bombTier = 0;
    this.nukes = 0;
    this.nukeHold = 0;
    this.whiteout = 0;
    this.chain = 0;
    this.chainTimer = 0;
    this.nextLife = EXTRA_LIFE_EVERY;
    this.banner = null;
    this.pulse = null;
    this.mothership = null;
    this.gameOverTimer = 0;
    this.timeScale = 1;
    this.fireMul = 1;
    this.player.power = 1;
    this.player.overdrive = 0;
    this.player.laser = 0;
    this.player.clearWings();
    this.player.rear = 0;
    this.player.missileCd = 0;
    this.player.bombCd = 0;
    this.player.shield = 1;
    this.player.shieldOn = false;
    this.player.shieldLevel = 1;
    this.director.reset(demo);
    if (demo) {
      this.player.alive = false;
      this.player.respawnTimer = 0;
    } else this.player.spawn();
  }

  start() {
    this.newGame(false);
    // For testing: ?give=U9R4 starts the game with nine Us and four Rs already collected.
    this.sfx.enabled = false;
    for (const [, kind, n] of this.director.gifts) {
      for (let i = 0; i < (+n || 1); i++) this.collect({ kind, x: this.player.x, y: this.player.y });
    }
    this.sfx.enabled = this.settings.sound;
    this.particles.clear();
    this.setState('playing');
    this.sfx.ui('launch');
  }

  toTitle() {
    this.newGame(true);
    this.setState('title');
  }

  pause() {
    if (this.state !== 'playing') return;
    this.setState('paused');
    this.sfx.play('pauseGame');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.setState('playing');
    this.sfx.ui('resumeGame');
  }

  /** The planet's gone and you aren't. */
  win() {
    this.won = true;
    this.finale.reset();
    this.endGame();
  }

  endGame() {
    if (this.score > this.hiScore) this.hiScore = this.score;
    this.persist();
    this.setState('gameover');
    this.sfx.play(this.won ? 'win' : 'gameOver');
  }

  spawnVehicle(type) {
    this.vehicles.push(makeVehicle(this, type));
  }

  /** species: hammerhead, quaker or shredder. tier: 0 aqua, 1 green, 2 orange, 3 red, 4 gold. */
  spawnHoverTank(species, tier) {
    return spawnHoverTank(this, species, tier);
  }

  /** `n` jetpack troopers, or with `boss` the full squad as a miniboss (see platoon.js). */
  spawnSquad(n, boss = false) {
    const s = new Squad(this, n, boss);
    this.swarms.push(s);
    if (boss) {
      this.showBanner('WARNING', s.name);
      this.sfx.play('arrive', 'PLATOON');
    }
    return s;
  }

  /** `n` robot dogs sprint in from the right. tier: the Titan's colours, 0 aqua to 3 red. */
  spawnPack(n, tier) {
    this.sfx.play('bark');
    return new Pack(this, n, tier);
  }

  /** The Titan miniboss rolls in from the right. tier: 0 aqua, 1 blue, 2 orange, 3 red. */
  spawnRobot(tier) {
    const r = new Robot(this, tier);
    this.vehicles.push(r);
    this.showBanner('WARNING', `TITAN MECH · ${ROBOT.names[r.tier]}`);
    this.sfx.play('arrive', 'TITAN');
    return r;
  }

  /** The Crystal Golem, on nobody's side, comes sprinting in from the right. */
  spawnGolem() {
    const m = new Golem(this);
    this.vehicles.push(m);
    if (!this.banner) this.showBanner('CRYSTAL GOLEM', 'IT ATTACKS EVERYONE');
    return m;
  }

  /** Called by vehicles when destroyed (v = null for a single train car). */
  onVehicleDestroyed(v, score, x, y) {
    if (this.player.alive) this.addScore(score, x, y);
    const small = !v || v.kind === 'dog';
    this.shake = Math.max(this.shake, small ? 6 : 12);
    if (v?.kind === 'dog') this.sfx.play('dogDown');
    else this.sfx.play('wreck', small ? 1 : 0);
    if (!v || v.kind === 'dog') return; // a pack drops something for the last one (see dogs.js)
    if (v.kind === 'robot') {
      this.dropMinibossLoot(x, y);
    } else if (v.kind === 'tank') {
      this.maybeDropU(x, y - 20);
      if (Math.random() < 0.4) this.spawnPowerup('W', x + 20, y - 40);
      if (Math.random() < REAR.bigDrop) this.spawnPowerup('R', x - 20, y - 40);
    } else if (v.kind === 'train') {
      this.spawnPowerup('W', x, y - 30);
      this.maybeDropU(x - 30, y - 20);
      if (Math.random() < 0.25) this.spawnPowerup('A', x + 30, y - 50);
      this.maybeDropT(x - 40, y - 60, THROTTLE.bigDrop);
    } else if (v.kind === 'golem') {
      this.maybeDropU(x, y - 20);
      this.spawnPowerup(choose(['S', 'P', 'H', 'B', 'W', 'R', ...(this.director.wave < THROTTLE.from ? [] : ['T'])]), x + 30, y - 30);
    } else this.maybeDropU(x, y - 20, 0.35);
  }

  /** The boss of a slot (see bossFor in director.js). */
  startBoss(slot) {
    const { boss, visit } = bossFor(slot);
    if (boss === 'MECHACHIMERA') this.startChimera();
    else if (boss === 'EEL') this.startEel(visit);
    else if (boss === 'LOBSTER') this.startLobster(visit);
    else if (boss === 'WHALE') this.startWhale(visit);
    else if (boss === 'MECHAJELLY') this.startJelly(visit);
    else if (boss === 'MOTHERSHIP') this.startMothership(visit);
    else this.startPizzaborg(visit);
  }

  /** The last one, in the core. */
  startChimera() {
    this.mothership = new MechaChimera(this);
    this.showBanner('WARNING', 'MECHACHIMERA');
    this.banner.dur = 3.6;
    this.sfx.play('arrive', 'MECHACHIMERA');
  }

  startJelly(visit) {
    this.mothership = new MechaJelly(this, visit);
    this.showBanner('WARNING', 'MECHAJELLY RISING');
    this.sfx.play('arrive', 'MECHAJELLY');
  }

  startEel(visit) {
    this.mothership = new Eel(this, visit);
    this.showBanner('WARNING', visit === 1 ? 'THE 5TH DIMENSIONAL EEL' : `THE 5TH DIMENSIONAL EEL · MK ${visit}`);
    this.sfx.play('arrive', 'EEL');
  }

  startLobster(visit) {
    this.mothership = new Lobster(this, visit);
    this.showBanner('WARNING', visit === 1 ? 'ALMIGHTY LOBSTER OF THE COSMIC VOID' : `ALMIGHTY LOBSTER OF THE COSMIC VOID · MK ${visit}`);
    this.sfx.play('arrive', 'LOBSTER');
  }

  startWhale(visit) {
    this.mothership = new Whale(this, visit);
    this.showBanner('WARNING', visit === 1 ? 'SPACE WHALE SURFACING' : `SPACE WHALE RETURNS · MK ${visit}`);
    this.sfx.play('arrive', 'WHALE');
  }

  /** `this.mothership` holds whichever big boss is on (they share one interface). */
  startPizzaborg(visit) {
    this.mothership = new Pizzaborg(this, visit);
    this.showBanner('WARNING', visit === 1 ? 'PIZZABORG HAS BEEN DELIVERED' : `PIZZABORG REHEATED · MK ${visit}`);
    this.sfx.play('arrive', 'PIZZABORG');
  }

  /** The whole pie: a random bonus boss right behind a regular one (see Director). */
  startSupreme(visit) {
    this.mothership = new Supreme(this, visit);
    this.showBanner('BONUS BOSS', `PIZZABORG SUPREME · MK ${visit}`);
    this.sfx.play('arrive', 'SUPREME');
  }

  /** Miniboss haul: a weapon upgrade, a wingman, ammo and sometimes more. */
  dropMinibossLoot(x, y) {
    this.spawnPowerup('U', x - 20, y - 30);
    this.spawnPowerup('W', x + 20, y - 40);
    this.spawnPowerup('B', x - 30, y);
    this.spawnPowerup('P', x + 30, y);
    this.spawnPowerup('H', x + 60, y + 30);
    if (Math.random() < REAR.bossDrop) this.spawnPowerup('R', x + 50, y - 20);
    if (Math.random() < 0.5) this.spawnPowerup('S', x, y - 60);
    if (Math.random() < NUKE.dropChance) this.spawnPowerup('N', x, y - 90);
    if (Math.random() < 0.5) this.spawnPowerup('A', x - 50, y - 50);
    this.maybeDropT(x - 20, y + 60, THROTTLE.bossDrop);
  }

  /** The pickups a beaten boss leaves behind. */
  dropBossLoot(x, y, visit) {
    this.maybeDropU(x, y - 30);
    this.spawnPowerup('B', x, y + 30);
    this.spawnPowerup('P', x + 30, y + 60);
    this.spawnPowerup('S', x - 40, y - 20);
    this.spawnPowerup('W', x - 30, y);
    if (Math.random() < REAR.bossDrop) this.spawnPowerup('R', x + 20, y - 80);
    if (Math.random() < 0.5) this.spawnPowerup('A', x + 50, y - 40);
    this.maybeDropT(x - 60, y - 60, THROTTLE.bossDrop);
    if (Math.random() < NUKE.dropChance) this.spawnPowerup('N', x - 50, y + 80);
    this.spawnPowerup('H', x - 10, y - 60);
    if (visit >= 2) this.spawnPowerup('W', x - 60, y + 50);
  }

  startMothership(visit) {
    this.mothership = new Mothership(this, visit);
    this.showBanner('WARNING', visit === 1 ? 'MOTHERSHIP APPROACHING' : `MOTHERSHIP RETURNS · MK ${visit}`);
    this.sfx.play('arrive', 'MOTHERSHIP');
  }

  showBanner(text, sub = '') {
    this.banner = { text, sub, t: 0, dur: 2.4 };
  }

  multiplier() {
    return 1 + Math.min(Math.max(this.chain - 1, 0), 40) * 0.05;
  }

  // ---------------------------------------------------------------- spawning

  firePlayer(x, y, vx, vy, dmg, kind = 'shot') {
    const b = this.pBullets.spawn();
    b.kind = kind;
    b.x = b.px = x;
    b.y = b.py = y;
    b.vx = vx;
    b.vy = vy;
    b.dmg = dmg;
    b.r = PLAYER_SHOT_R[kind];
    return b;
  }

  fireEnemy(kind, x, y, ang, speed, color) {
    if (this.eBullets.list.length >= ENEMY_BULLET_CAP) return null;
    const b = this.eBullets.spawn();
    b.kind = kind;
    b.x = b.px = x;
    b.y = b.py = y;
    b.vx = Math.cos(ang) * speed;
    b.vy = Math.sin(ang) * speed;
    b.speed = speed;
    b.r = BULLET_R[kind];
    b.color = color;
    b.life = kind === 'missile' ? 6 : 14;
    b.hp = 0;
    b.t = 0;
    return b;
  }

  /** Roll for a U (weapon upgrade) pickup: `chance` is scaled by U_DROP_RATE so U stays rare. */
  maybeDropU(x, y, chance = 1) {
    if (Math.random() < chance * U_DROP_RATE) this.spawnPowerup('U', x, y);
  }

  /** Roll for a T (throttle) pickup: none at all before wave THROTTLE.from, nor on the way out, when everyone has one. */
  maybeDropT(x, y, chance) {
    if (this.director.wave >= THROTTLE.from && !this.throttle.open && Math.random() < chance) this.spawnPowerup('T', x, y);
  }

  spawnPowerup(kind, x, y) {
    const u = this.powerups.spawn();
    u.kind = kind;
    u.x = u.px = x;
    u.y = u.py = y;
    u.vx = -30;
    u.vy = rand(-60, 60);
    u.t = 0;
  }

  // ---------------------------------------------------------------- combat events

  addScore(base, x, y) {
    this.chain++;
    this.chainTimer = CHAIN_WINDOW;
    if (this.chain % 10 === 0 && this.chain <= 60) this.sfx.play('chain', this.chain / 10 - 1);
    const pts = Math.round((base * this.multiplier()) / 10) * 10;
    this.score += pts;
    this.particles.text(x, y - 12, String(pts), this.chain > 10 ? '#ffd23f' : '#ffffff', 12 + Math.min(this.chain, 20) * 0.3);
    if (this.score >= this.nextLife) {
      this.nextLife += EXTRA_LIFE_EVERY;
      this.lives++;
      this.showBanner('EXTRA SHIP');
      this.sfx.play('extra');
    }
  }

  damageEnemy(e, dmg, hx, hy) {
    if (e.dead) return;
    e.hp -= dmg;
    e.flash = 0.06;
    this.particles.hit(hx, hy, e.def.color);
    if (e.hp <= 0) this.killEnemy(e);
    else this.sfx.play('hit');
  }

  killEnemy(e) {
    const big = e.type === 'bulwark';
    onEnemyDeath(e, this);
    this.particles.explosion(e.x, e.y, e.def.color, big ? 3 : e.r / 12);
    this.air.burst(e.x, e.y, big ? 95 : e.r * 2);
    this.sfx.play('pop', e.type);
    this.shake = Math.max(this.shake, big ? 12 : 2.5);
    if (big) throwChunks(this, e.x, e.y, 4, { color: e.def.color, size: 15, vx: e.vx, vy: e.vy });
    this.bounty(e);
  }

  /** An enemy ship is out of the fight: the score, the pickups, and its place in the swarm. */
  bounty(e) {
    const big = e.type === 'bulwark';
    if (this.player.alive) this.addScore(e.def.score * (e.enhanced ? ENHANCED_SCORE : 1), e.x, e.y);
    if (big) {
      this.maybeDropU(e.x, e.y);
      if (Math.random() < 0.4) this.spawnPowerup('B', e.x - 15, e.y + 20);
      if (Math.random() < 0.4) this.spawnPowerup('P', e.x + 15, e.y + 20);
      if (Math.random() < 0.4) this.spawnPowerup('H', e.x + 30, e.y);
      if (Math.random() < 0.3) this.spawnPowerup('S', e.x, e.y - 30);
    } else {
      // U, B (bomb), P (pulse) and H (missiles) roll separately, each at its own rate.
      const drop = e.def.drop * (e.enhanced ? 2 : 1);
      this.maybeDropU(e.x, e.y, drop * 0.72);
      if (Math.random() < drop * 0.28) this.spawnPowerup('B', e.x, e.y);
      if (Math.random() < drop * 0.28) this.spawnPowerup('P', e.x, e.y + 14);
      if (Math.random() < drop * 0.28) this.spawnPowerup('H', e.x, e.y - 14);
      if (Math.random() < drop * SHIELD.dropMul) this.spawnPowerup('S', e.x + 14, e.y);
    }
    // Rare wingman pickup (flagships drop one half the time).
    if (Math.random() < (big ? 0.5 : e.def.drop * WINGMAN.dropMul)) this.spawnPowerup('W', e.x, e.y - 20);
    if (Math.random() < (big ? REAR.bigDrop : e.def.drop * REAR.dropMul)) this.spawnPowerup('R', e.x + 20, e.y - 10);
    if (Math.random() < (big ? 0.2 : e.def.drop * AIR.dropMul)) this.spawnPowerup('A', e.x - 20, e.y - 10);
    this.maybeDropT(e.x - 10, e.y + 24, big ? THROTTLE.bigDrop : e.def.drop * THROTTLE.dropMul);
    const wiped = e.swarm.remove(e, true);
    if (wiped && this.player.alive && e.swarm.total >= 4) {
      const bonus = e.swarm.total * 100;
      this.score += bonus;
      this.particles.text(e.x, e.y - 34, `SWARM WIPED +${bonus}`, '#7dffcf', 15);
      this.sfx.play('swarmWiped');
      this.maybeDropU(e.x, e.y, 0.5);
    }
  }

  killPlayer() {
    const p = this.player;
    p.alive = false;
    p.respawnTimer = PLAYER.respawnDelay;
    this.particles.explosion(p.x, p.y, '#9fe8ff', 2.4);
    this.air.burst(p.x, p.y, 85);
    this.particles.ring(p.x, p.y, '#ffffff', 10, 140, 0.6, 4);
    this.sfx.play('playerDie');
    this.shake = 16;
    this.flash = 0.35;
    this.timeScale = 0.3;
    try {
      navigator.vibrate?.(120);
    } catch {
      /* unsupported */
    }
    this.lives--;
    // Losing a ship costs weapon power, and each wingman takes the same hit as
    // being shot down (survivors rejoin when the ship respawns).
    for (const w of p.wings) if (w.level) this.wingmanHit(w);
    p.losePowerLevels(PLAYER.deathPowerLoss);
    p.rear = Math.max(0, p.rear - REAR.deathLoss);
    if (!this.throttle.open) this.throttle.level = Math.max(0, this.throttle.level - THROTTLE.deathLoss);
    this.throttle.lit = false;
    this.throttle.fuel = 1;
    this.pulseTier = Math.max(0, this.pulseTier - TIER_UP.deathLoss);
    this.missileTier = Math.max(0, this.missileTier - TIER_UP.deathLoss);
    this.bombTier = Math.max(0, this.bombTier - TIER_UP.deathLoss);
    this.airTier = Math.max(0, this.airTier - AIR.deathLoss);
    if (p.shieldTier > 0) p.shieldLevel -= SHIELD.deathLoss; // a cyan shield is as low as it goes
    this.chain = 0;
    if (this.lives <= 0) this.gameOverTimer = 2;
  }

  usePulse() {
    const p = this.player;
    if (!p.alive || this.pulses <= 0 || this.pulse) return;
    this.pulses--;
    // The pulse only hits enemy ships; bullets are the shield's job.
    this.pulse = { x: p.x, y: p.y, r: 0, t: 0, dur: 0.75, hit: new Set(), ...PULSE.tiers[this.pulseTier] };
    this.shake = 12 + this.pulseTier * 4;
    this.flash = 0.25 + this.pulseTier * 0.05;
    this.sfx.play('pulse', this.pulseTier);
  }

  /** Call in the allied fighter, one at a time. */
  callAirSupport() {
    const p = this.player;
    if (!p.alive || p.entry > 0 || this.airs <= 0 || this.ally) return;
    this.airs--;
    this.ally = this.airTier === 2 ? new Jammer(this) : new AirSupport(this, this.airTier);
    const kind = AIR.tiers[this.airTier];
    this.showBanner(this.airTier ? `${kind.name} INBOUND` : 'AIR SUPPORT INBOUND', this.airTier ? kind.about : undefined);
    this.sfx.play('radio');
    this.sfx.play('flyby');
  }

  /** Let go of the NUKE: it falls like a dumb bomb and detonates on the ground. */
  dropNuke() {
    const p = this.player;
    this.nukes--;
    this.firePlayer(p.x - 4, p.y + 10, p.vx, p.vy, 0, 'pnuke').t = 0;
    this.showBanner('NUKE AWAY', 'EMP WILL DESTROY WINGMEN AND LASERS');
    this.sfx.play('nukeDrop');
  }

  /**
   * NUKE detonation. Everything in the current wave is annihilated, any boss
   * included: nothing scores and nothing drops, and the game moves on to the next
   * wave at full strength. The price: every wingman, and the EMP
   * knocks the ship's neon lasers back to the full red blaster. Other upgrades stay.
   */
  detonateNuke(x, y) {
    const p = this.player, d = this.director, P = this.particles;
    // Blinding flash, slow motion, shockwaves and a mushroom cloud.
    this.whiteout = 1.3;
    this.timeScale = 0.35;
    this.shake = 30;
    this.sfx.play('nuke');
    this.fallout.start(x);
    P.add('glow', x, y, 0, 0, 1.4, 260, '#ffffff');
    P.add('glow', x, y, 0, 0, 2.2, 180, '#ffd27a');
    P.ring(x, y, '#ffffff', 10, this.W * 0.7, 0.8, 4);
    for (let i = 0; i < 26; i++) {
      const s = P.smoke(x + rand(-18, 18), y - i * 7, -60 + rand(-20, 20), -rand(110, 190), rand(14, 22), rand(2.2, 3.2), i % 3 ? '#6a4a3a' : '#a8643a');
      if (s) s.drag = 0.6;
    }
    for (let i = 0; i < 30; i++) {
      const a = rand(Math.PI, TAU);
      const s = P.smoke(x + Math.cos(a) * rand(10, 50), y - 180 + Math.sin(a) * 20, -60 + Math.cos(a) * rand(40, 120), -rand(60, 110), rand(22, 34), rand(2.6, 3.6), i % 2 ? '#7a5040' : '#c07040');
      if (s) s.drag = 0.6;
    }
    for (let i = 0; i < 40; i++) {
      const a = rand(TAU), sp = rand(200, 700);
      P.ember(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 200, rand(0.8, 1.6), rand(2, 4), i % 2 ? '#ffb347' : '#ff6a3c');
    }
    // Everything in the wave is vaporized.
    let n = 0;
    for (const e of this.enemies) if (!e.dead && n++ < 80) P.explosion(e.x, e.y, e.def.color, 0.8);
    for (const e of this.enemies) e.dead = true;
    this.enemies.length = 0;
    let boss = this.swarms.find((s) => s.boss)?.name || '';
    this.swarms.length = 0;
    if (this.vehicles.some((v) => v.kind === 'robot' && !v.dying)) boss = 'TITAN MECH';
    if (this.mothership) boss = this.mothership.name;
    else if (d.phase === 'bossWarn' && !d.lastBossDue) boss = d.nextBoss;
    for (const v of this.vehicles) {
      if (v.annihilate) v.annihilate();
      else if (!v.dead) {
        for (const part of v.parts) P.explosion(part.ch.x, part.ch.y - 15, '#ff9a3c', 1.4);
        v.dead = true;
      }
    }
    // The eel out of the fifth dimension is only knocked back into ours.
    const ms = this.mothership, eel = ms?.decohere && !ms.plain && ms.state !== 'retreat' ? ms : null;
    // And MechaChimera is too big to go in one: it loses a layer of armour.
    const giant = ms?.survivesNuke ? ms : null, stands = giant?.survivesNuke();
    if (eel) eel.decohere();
    else if (ms && !giant) {
      ms.annihilate();
      this.mothership = null;
    }
    this.eBullets.clear();
    this.pBullets.clear();
    this.rocks.clear();
    this.pulse = null;
    // The price: the wingmen, and the EMP fries the ship's lasers.
    let news = p.wings.some((w) => w.level) ? 'NUKE EMP: WINGMEN LOST' : 'SHIP UPGRADES INTACT';
    for (const w of p.wings) if (w.level) P.explosion(w.x, w.y, '#5dff7a', 1);
    p.clearWings();
    if (p.burnOutLasers()) {
      news = 'NUKE EMP: LASER MODULES KILLED';
      this.sfx.play('emp');
      for (let i = 0; i < 18; i++) {
        const a = rand(TAU), v = rand(80, 300);
        P.add('spark', p.x + 12, p.y, Math.cos(a) * v, Math.sin(a) * v, rand(0.3, 0.7), 2, i % 2 ? NEON : '#bfefff');
      }
    }
    this.ally?.leave('AIR SUPPORT CLEARING THE BLAST');
    if (!eel && !giant) d.annihilate();
    // The shock clears the sky, and then the air comes back to fill the hole.
    this.air.reset();
    this.air.burst(x, y, 330);
    this.vacuum = { x, y: y - 60, t: 0.75 };
    if (eel) this.showBanner('WAVEFUNCTION COLLAPSED', `IT'S JUST AN EEL NOW${news.startsWith('NUKE') ? ` · ${news}` : ''}`);
    else if (stands) this.showBanner(stands, news);
    else if (!giant) this.showBanner(boss ? `${boss} DESTROYED` : this.finale.escaping ? 'THE WAY IS CLEAR' : `WAVE ${d.wave} ANNIHILATED`, news);
  }

  /** An enemy's EMP, out to R: see emp.js. `wings`: it stalls wingmen as well. `near`: missiles only if they're in it. */
  pulseHit(x, y, R, secs, wings, near) {
    return pulse(this, x, y, R, secs, wings, near);
  }

  jamMissiles() {
    jamMissiles(this);
  }

  /** Let go of a dumb bomb: it keeps the ship's velocity at the moment of release. */
  dropBomb() {
    const p = this.player;
    if (!p.alive || p.entry > 0 || p.bombCd > 0 || this.bombs <= 0) return;
    this.bombs--;
    p.bombCd = BOMB.interval;
    const b = this.firePlayer(p.x - 4, p.y + 9, p.vx, p.vy, 0, 'pbomb');
    b.tier = this.bombTier;
    b.r *= BOMB.tiers[b.tier].size;
    this.sfx.play('bombDrop');
  }

  /**
   * Dumb bomb impact. Damage scales linearly with distance from the impact point
   * (measured to each target's nearest edge): the tier's `mul` x the pulse at 0, nothing
   * at its `radius`. The blast also shoves enemy ships and rocks vehicles.
   */
  bombBlast(x, y, tier = 0) {
    const T = BOMB.tiers[tier], R = T.radius, M = T.mul;
    const scale = (d) => Math.max(0, 1 - d / R);
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - x, dy = e.y - y, dist = Math.hypot(dx, dy) || 1;
      const k = scale(Math.max(0, dist - e.r));
      if (k <= 0) continue;
      e.vx += (dx / dist) * T.knockback * k;
      e.vy += (dy / dist) * T.knockback * k;
      this.damageEnemy(e, PULSE.damage * M * k, e.x, e.y);
    }
    for (const v of this.vehicles) {
      const kicked = new Set();
      for (const part of v.parts) {
        if (!part.alive) continue;
        const bx = v.box(part);
        const cx = clamp(x, bx.x0, bx.x1), cy = clamp(y, bx.y0, bx.y1);
        const k = scale(Math.hypot(x - cx, y - cy));
        if (k <= 0) continue;
        v.damage(part, PULSE.vehicleDamage * M * k, cx, cy);
        if (!kicked.has(part.ch)) {
          // Pulse under the suspension: bounce the body and pitch it away from the blast.
          kicked.add(part.ch);
          part.ch.vy -= 260 * k;
          part.ch.pv += Math.sign(part.ch.x - x || 1) * 2.5 * k;
        }
      }
    }
    const ms = this.mothership;
    if (ms && ms.state === 'fight') {
      const ex = (x - ms.x) / ms.rx, ey = (y - ms.y) / ms.ry, q = Math.hypot(ex, ey);
      const dist = Math.hypot(x - ms.x, y - ms.y);
      const k = scale(ms.distTo ? ms.distTo(x, y) : q <= 1 ? 0 : dist * (1 - 1 / q));
      if (k > 0) ms.damage(PULSE.bossDamage * M * k, x, y);
      ms.blastParts(x, y, R, PULSE.bossDamage * M);
    }
    this.rocks.blast(x, y, R, PULSE.damage * M, T.knockback);
    // Fireball plus a ring showing the full damage radius, and dirt thrown up.
    blast(this, x, y, 72 * T.size, T.color, false, null);
    this.sfx.play('bombBlast', tier);
    this.particles.ring(x, y, tier ? T.color : '#ffe2a8', 10, R, 0.45, 3 + tier);
    if (tier) this.particles.ring(x, y, '#ffffff', 6, R * 0.6, 0.35, 2);
    for (let i = 0; i < 18 + tier * 8; i++) {
      const a = -Math.PI / 2 + rand(-1.1, 1.1), s = rand(180, 520) * T.size;
      this.particles.add('debris', x, y, Math.cos(a) * s, Math.sin(a) * s, rand(0.6, 1.1), rand(3, 6), '#5a4650');
    }
    this.shake = Math.max(this.shake, 16 + tier * 4);
    this.flash = Math.max(this.flash, 0.18 + tier * 0.05);
  }

  clearEnemyBullets(sparkle) {
    for (const b of this.eBullets.list) {
      if (sparkle) this.particles.add('glow', b.x, b.y, 0, -30, 0.4, 6, '#ffd23f');
      b.dead = true;
    }
  }

  // ---------------------------------------------------------------- simulation

  realtime(dt) {
    // Slow-motion recovers in real time so it feels the same at any frame rate.
    this.timeScale += (1 - this.timeScale) * damp(2.5, dt);
    if (this.timeScale > 0.995) this.timeScale = 1;
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;
  }

  step(dt) {
    if (this.state === 'paused') return;
    this.time += dt;
    this.prevScroll = this.scroll;
    this.scroll += SCROLL_SPEED * dt;

    const input = this.input;
    input.poll();
    if (this.state === 'playing') {
      if (input.consumePause()) {
        this.pause();
        return;
      }
    }
    if (this.state === 'playing' && !this.finale.scripted) {
      if (input.consumePulse()) this.usePulse();
      if (input.consumeMissile()) this.fireMissiles();
      if (input.consumeBomb()) this.dropBomb();
      if (input.consumeAir()) this.callAirSupport();
      if (input.consumeThrottle()) this.throttle.toggle();
      // NUKE needs a deliberate hold, so it can't go off by accident. One at a time: the next needs
      // a fresh press, and waits until the last one has gone off.
      const falling = this.pBullets.list.some((b) => b.kind === 'pnuke' && !b.dead);
      if (input.nukeHeld && this.nukes > 0 && !falling && !this.finale.quiet && this.player.alive && this.player.entry <= 0) {
        this.nukeHold += dt;
        if (this.nukeHold >= NUKE.hold) {
          this.nukeHold = -Infinity; // until the button is let go
          this.dropNuke();
        }
      } else if (!input.nukeHeld || this.nukeHold > 0) this.nukeHold = 0;
      if (input.consumeShield()) this.player.toggleShield();
    } else {
      input.consumePulse();
      input.consumeMissile();
      input.consumeBomb();
      input.consumeAir();
      input.consumeThrottle();
      input.consumeShield();
    }

    this.updatePlayer(dt);
    this.updateLasers(dt);
    this.updateFireMul();
    this.director.update(dt);
    this.finale.update(dt);
    if (this.state !== 'playing' && this.won) return; // that was it
    if (!this.finale.quiet && !this.finale.escaping) this.wildcard.update(dt); // nobody could keep up on foot
    for (const s of this.swarms) s.update(dt);
    for (const v of this.vehicles) {
      if (v.jam > 0) v.jam -= dt;
      v.update(dt);
    }
    if (this.mothership) {
      this.mothership.update(dt);
      if (this.mothership.done) this.mothership = null;
    }
    this.updateEnemies(dt);
    this.wreckage = updateDebris(this, this.wreckage, dt);
    crashDebris(this, this.wreckage);
    if (!this.finale.quiet) this.rocks.update(dt);
    this.orbs.update(dt);
    this.rotor.update(dt);
    if (this.ally) {
      this.ally.update(dt);
      if (this.ally.done) this.ally = null;
    }
    this.stalls.update(dt);
    this.updateBullets(dt);
    applyWells(this, dt);
    this.updatePowerups(dt);
    this.updatePulse(dt);
    this.collide();
    if (this.vacuum && (this.vacuum.t -= dt) <= 0) {
      this.air.implode(this.vacuum.x, this.vacuum.y, 300);
      this.vacuum = null;
    }
    this.air.update(dt);
    this.engines.update(dt);
    this.particles.update(dt);
    this.fallout.update(dt);
    this.bg.tick(dt, this.scroll);

    compact(this.enemies);
    compact(this.swarms);
    compact(this.vehicles);
    this.pBullets.sweep();
    this.eBullets.sweep();
    this.powerups.sweep();

    if (this.chainTimer > 0 && (this.chainTimer -= dt) <= 0) this.chain = 0;
    if (this.banner && (this.banner.t += dt) >= this.banner.dur) this.banner = null;
    this.shake *= Math.exp(-dt * 9);
    this.flash = Math.max(0, this.flash - dt);
    this.whiteout = Math.max(0, this.whiteout - dt * 0.8);
    if (this.gameOverTimer > 0 && (this.gameOverTimer -= dt) <= 0 && this.state === 'playing') this.endGame();
  }

  updatePlayer(dt) {
    const p = this.player;
    if (this.finale.scripted) return this.finale.fly(p, dt);
    if (p.alive) {
      // Gravity wells drag the ship along like a current.
      [p.pullX, p.pullY] = wellPull(this, p.x, p.y);
      // So does the current when the Space Whale breathes in.
      const [cx, cy] = this.mothership?.current?.(p.x, p.y) || [0, 0];
      p.pullX += cx;
      p.pullY += cy;
      // A shock wave caught on the shield shoves it too.
      p.pullX += p.knockX + this.finale.pull; // and the implosion never lets go
      p.pullY += p.knockY;
      const fade = Math.exp(-5 * dt);
      p.knockX *= fade;
      p.knockY *= fade;
      this.throttle.update(dt);
      p.update(dt, this.input);
      return;
    }
    p.px = p.x;
    p.py = p.y;
    if (this.state === 'playing' && this.lives > 0 && p.respawnTimer > 0 && (p.respawnTimer -= dt) <= 0) {
      p.spawn();
      this.sfx.play('launch');
      this.pulses = Math.max(this.pulses, PLAYER.startPulses);
      this.missiles = Math.max(this.missiles, PLAYER.startMissiles);
      this.bombs = Math.max(this.bombs, PLAYER.startBombs);
      this.clearEnemyBullets(true);
    }
  }

  // ---------------------------------------------------------------- homing missiles

  /** On-screen targets (enemies, vehicle parts, the mothership), nearest first. */
  targetsByDistance(x, y) {
    const list = [];
    const add = (t, tx, ty) => list.push({ ...t, d: (tx - x) ** 2 + (ty - y) ** 2 });
    for (const e of this.enemies) if (!e.dead && e.x > 0 && e.x < this.W + 10 && e.y > 0 && e.y < this.H) add({ type: 'e', ref: e }, e.x, e.y);
    for (const v of this.vehicles) {
      if (v.dead || v.dying) continue;
      for (const part of v.parts) if (part.alive && part.ch.x > 0 && part.ch.x < this.W) add({ type: 'v', ref: part, v }, part.ch.x, part.ch.y);
    }
    const ms = this.mothership;
    if (ms && ms.state === 'fight') add({ type: 'm', ref: ms }, ms.target.x, ms.target.y);
    return list.sort((a, b) => a.d - b.d);
  }

  targetPos(t) {
    if (!t) return null;
    if (t.type === 'e') return t.ref.dead ? null : t.ref;
    if (t.type === 'v') return t.v.dead || t.v.dying || !t.ref.alive ? null : { x: t.ref.ch.x, y: t.ref.ch.y - t.ref.top / 2 };
    const ms = t.ref;
    return ms === this.mothership && ms.state === 'fight' ? ms.target : null;
  }

  /** MISSILE: one round, a whole salvo. */
  fireMissiles() {
    const p = this.player;
    if (!p.alive || p.entry > 0 || p.missileCd > 0 || this.missiles <= 0) return;
    this.missiles--;
    p.missileCd = HOMING.interval;
    if (p.emp > 0) return dropMissiles(this, HOMING.tiers[this.missileTier], this.missileTier);
    this.fireSalvo(p.x + 6, p.y, HOMING.salvo, HOMING.tiers[this.missileTier], this.missileTier);
  }

  /** `n` missiles in a fan. What they do after that is up to them (see missiles.js). */
  fireSalvo(x, y, n, spec, tier = 0) {
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * 0.5;
      const b = this.firePlayer(x, y + (i - (n - 1) / 2) * 6, Math.cos(a) * 260, Math.sin(a) * 260, spec.damage, 'pmissile');
      launchMissile(b, spec, tier, a);
    }
    this.particles.add('glow', x, y, 0, 0, 0.1, 14, '#ffb03b');
    this.sfx.play('missileAway', tier);
  }

  missileBurst(b) {
    if (b.kind !== 'pmissile') return;
    const T = b.spec, R = T.splash, dmg = b.dmg / 2;
    this.particles.explosion(b.x, b.y, T.color, 0.7 * T.size);
    this.sfx.play('missileHit', b.tier);
    this.air.burst(b.x, b.y, R * 0.7);
    this.particles.ring(b.x, b.y, b.tier ? T.color : '#ffd27a', 4, R || 26, 0.25, 3);
    if (!R) return;
    // Upgraded warheads catch whatever is close to the one they hit, too.
    for (const e of this.enemies) if (!e.dead && Math.hypot(e.x - b.x, e.y - b.y) < R + e.r) this.damageEnemy(e, dmg, e.x, e.y);
    for (const v of this.vehicles) {
      const part = v.dead ? null : v.hitTest(b.x, b.y, R);
      if (part) v.damage(part, dmg, b.x, b.y);
    }
  }

  /** Neon laser chains: continuous damage to everything along each beam. */
  updateLasers(dt) {
    const p = this.player;
    this.sfx.setLaser(p.alive && this.state === 'playing' ? p.laser : 0);
    if (!p.alive || p.laser <= 0) return;
    for (const [x0, y0, ang, dmg, width] of p.laserSources()) {
      const hw = OVERDRIVE.laserHalfWidth * width;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      const far = this.finale.run.sight(x0, y0, dx, dy, 1600), x1 = x0 + dx * far, y1 = y0 + dy * far;
      if (far < 1600 && x1 < this.W) this.torch(x1, y1);
      const burn = dmg * (1 / PLAYER.fireInterval) * p.laser * dt;
      const contact = (x, y) => {
        const t = Math.max(0, (x - x0) * dx + (y - y0) * dy);
        return [x0 + dx * t, y0 + dy * t];
      };
      for (const e of this.enemies) {
        if (e.dead || e.x > this.W + e.r) continue;
        const rr = e.r + hw;
        if (segDist2(e.x, e.y, x0, y0, x1, y1) < rr * rr) this.burnEnemy(e, burn, ...contact(e.x, e.y));
      }
      for (const b of this.eBullets.list) {
        if (b.dead || b.hp <= 0) continue;
        const rr = b.r + hw;
        if (segDist2(b.x, b.y, x0, y0, x1, y1) < rr * rr && (b.hp -= burn) <= 0) {
          b.dead = true;
          if (b.kind === 'fission' && splitFission(this, b)) continue;
          if (HEAVY.has(b.kind)) fizzle(this, b);
          else this.particles.explosion(b.x, b.y, '#ff6ad5', 0.5);
        }
      }
      for (const v of this.vehicles) {
        if (v.laserHit) {
          v.laserHit(x0, y0, x1, y1, hw, burn, contact);
          continue;
        }
        for (const part of v.parts) {
          if (!part.alive) continue;
          const bx = v.box(part);
          if (segHitsBox(x0, y0, x1, y1, bx.x0 - hw, bx.y0 - hw, bx.x1 + hw, bx.y1 + hw)) {
            const [cx, cy] = contact((bx.x0 + bx.x1) / 2, (bx.y0 + bx.y1) / 2);
            v.damage(part, burn, cx, cy, true);
            this.torch(cx, cy);
          }
        }
      }
      for (const k of this.rocks.list) {
        const rr = k.r + hw;
        if (k.wait > 0 || segDist2(k.x, k.y, x0, y0, x1, y1) > rr * rr) continue;
        const [cx, cy] = contact(k.x, k.y);
        this.rocks.damage(k, burn, cx, cy, dx * 400, dy * 400, true);
        this.torch(cx, cy);
      }
      const ms = this.mothership;
      if (ms && ms.state === 'fight') {
        for (const part of ms.parts) {
          if (!part.alive) continue;
          const pp = ms.partPos(part), rr = part.r + hw;
          if (segDist2(pp.x, pp.y, x0, y0, x1, y1) < rr * rr) {
            const [cx, cy] = contact(pp.x, pp.y);
            ms.damagePart(part, burn, cx, cy, true);
            this.torch(cx, cy);
          }
        }
        for (let s = 0; s < 1600; s += 8) {
          const sx = x0 + dx * s, sy = y0 + dy * s;
          if (ms.hits(sx, sy, hw)) {
            ms.damage(burn, sx, sy, true);
            this.torch(sx, sy);
            break;
          }
        }
      }
    }
  }

  burnEnemy(e, dmg, hx, hy) {
    if (e.dead) return;
    e.hp -= dmg;
    e.flash = Math.max(e.flash, 0.03);
    this.torch(hx, hy);
    if (e.hp <= 0) this.killEnemy(e);
  }

  /** Molten sparks, embers and smoke where the laser is cutting. */
  torch(x, y) {
    const P = this.particles;
    if (Math.random() < 0.5) P.add('spark', x, y, rand(-200, 60), rand(-160, 160), rand(0.12, 0.25), 2, Math.random() < 0.5 ? NEON : '#ffd27a');
    if (Math.random() < 0.15) P.ember(x, y, rand(-80, 40), rand(-140, -40), rand(0.4, 0.8), 2.5, '#ffb347');
    if (Math.random() < 0.08) P.smoke(x, y, rand(-60, -20), rand(-40, -10), 4, 0.6, '#3a2f3f');
    if (Math.random() < 0.3) P.add('glow', x, y, 0, 0, 0.08, 14, NEON);
  }

  /** Hostiles currently inside the viewport (air enemies, vehicles, the mothership). */
  countEnemiesOnScreen() {
    let n = 0;
    for (const e of this.enemies) if (!e.dead && e.x > 0 && e.x < this.W && e.y > 0 && e.y < this.H) n++;
    for (const v of this.vehicles) if (!v.dead && v.right > 0 && v.left < this.W) n++;
    if (this.mothership && this.mothership.state === 'fight') n++;
    return n;
  }

  /** Point to lob a wingman bomb at: the on-screen enemy ahead with the most neighbours. */
  bombTarget(x, y) {
    const R2 = WINGMAN.bombRadius * WINGMAN.bombRadius * 1.4;
    let best = null, bestScore = -1;
    for (const e of this.enemies) {
      if (e.dead || e.x < x + 30 || e.x > this.W || e.y < 0 || e.y > this.H) continue;
      let score = 0;
      for (const o of this.enemies) if (!o.dead && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 < R2) score++;
      score -= Math.hypot(e.x - x, e.y - y) / 2000; // tie-break: nearer is better
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  /** Enemy fire-rate multiplier from how many enemy bullets are on screen (see BULLET_DENSITY). */
  updateFireMul() {
    const W = this.W, H = this.H, p = this.player, D = BULLET_DENSITY, near2 = D.nearR * D.nearR;
    let n = 0;
    for (const b of this.eBullets.list) {
      if (b.dead || b.kind === 'well' || b.x < 0 || b.x > W || b.y < 0 || b.y > H) continue;
      n++;
      if (p.alive && (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < near2) n += D.nearWeight;
    }
    this.bulletLoad = n;
    this.fireMul = clamp((BULLET_DENSITY.max - n) / (BULLET_DENSITY.max - BULLET_DENSITY.calm), 0, 1);
  }

  updateEnemies(dt) {
    this.enemiesOnScreen = this.countEnemiesOnScreen();
    let dashers = 0;
    for (const e of this.enemies) if (e.type === 'darter' && (e.state === 'dash' || e.state === 'windup')) dashers++;
    this.dashers = dashers;
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.px = e.x;
      e.py = e.y;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      updateEnemy(e, dt, this);
    }
  }

  updateBullets(dt) {
    const W = this.W, H = this.H, p = this.player;
    for (const b of this.pBullets.list) {
      b.px = b.x;
      b.py = b.y;
      if (b.kind === 'pbomb' || b.kind === 'pnuke') {
        // Ballistic, no drag: constant horizontal speed, constant downward acceleration.
        b.x += b.vx * dt;
        b.y += b.vy * dt + 0.5 * BOMB.gravity * dt * dt;
        b.vy += BOMB.gravity * dt;
        const gy = this.bg.groundY(b.x, this.scroll);
        if (b.kind === 'pnuke') {
          // The nuke goes off on the ground, or in the air if its fuse runs out first.
          b.t += dt;
          if (b.y + b.r >= gy || b.t >= NUKE.fuse || b.x < -60 || b.x > W + 60) {
            b.dead = true;
            this.detonateNuke(clamp(b.x, 0, W), Math.min(b.y, gy));
            return;
          }
          continue;
        }
        if (b.y + b.r >= gy) {
          b.dead = true;
          this.bombBlast(b.x, gy, b.tier);
        } else if (b.x < -60 || b.x > W + 60) b.dead = true;
        continue;
      }
      if (b.kind === 'pmissile') (b.dud ? fallMissile : flyMissile)(this, b, dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x > W + 30 || b.x < -30 || b.y < -30 || b.y > H + 30) b.dead = true;
    }
    for (const b of this.eBullets.list) {
      if (HEAVY.has(b.kind)) {
        updateHeavy(b, dt, this);
        continue;
      }
      if (ORDNANCE.has(b.kind)) {
        updateOrdnance(b, dt, this);
        continue;
      }
      b.px = b.x;
      b.py = b.y;
      b.t += dt;
      if (b.kind === 'dud') fallDud(this, b, dt);
      if (b.kind === 'crystal') flyShard(this, b, dt);
      if (b.kind === 'feather') flyFeather(this, b, dt);
      if (b.kind === 'flame') flyFlame(this, b, dt);
      if (b.kind === 'chrono') {
        flyChrono(this, b);
        continue;
      }
      if (b.kind === 'rocket') {
        // Straight rocket: launches slow, then the motor pushes it up to full speed.
        const sp = Math.hypot(b.vx, b.vy) || 1, ns = Math.min(b.speed, sp + 520 * dt);
        b.vx *= ns / sp;
        b.vy *= ns / sp;
        if (Math.random() < 0.6) this.particles.add('glow', b.x - b.vx * 0.025, b.y - b.vy * 0.025, 0, 0, 0.25, 4, '#ffb347');
      }
      if (b.kind === 'missile') {
        // Limited turn rate homing: dodgeable, and it can be shot down.
        let ang = Math.atan2(b.vy, b.vx);
        if (p.alive && b.t > 0.35) {
          let d = Math.atan2(p.y - b.y, p.x - b.x) - ang;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          ang += clamp(d, -2 * dt, 2 * dt);
        }
        b.vx = Math.cos(ang) * b.speed;
        b.vy = Math.sin(ang) * b.speed;
        if (Math.random() < 0.5) this.particles.add('glow', b.x - b.vx * 0.03, b.y - b.vy * 0.03, 0, 0, 0.3, 5, '#ff9a5c');
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if ((b.life -= dt) <= 0 || b.x < -40 || b.x > W + 60 || b.y < -40 || b.y > H + 40) {
        if (b.kind === 'missile' && b.life <= 0) this.particles.explosion(b.x, b.y, '#ff6ad5', 0.4);
        b.dead = true;
      }
    }
  }

  updatePowerups(dt) {
    const p = this.player, H = this.H;
    for (const u of this.powerups.list) {
      u.px = u.x;
      u.py = u.y;
      u.t += dt;
      const dx = p.x - u.x, dy = p.y - u.y, d = Math.hypot(dx, dy) || 1;
      if (p.alive && d < 120) {
        // Magnet pull when nearby.
        u.vx += (dx / d) * 1600 * dt;
        u.vy += (dy / d) * 1600 * dt;
        const sp = Math.hypot(u.vx, u.vy);
        if (sp > 520) {
          u.vx *= 520 / sp;
          u.vy *= 520 / sp;
        }
      } else {
        u.vx += (-55 - u.vx) * damp(1.5, dt);
        u.vy += (Math.sin(u.t * 2.5) * 50 - u.vy) * damp(2, dt);
      }
      u.x += u.vx * dt;
      u.y += u.vy * dt;
      if (u.y < 20 || u.y > H - 60) u.vy = -u.vy * 0.8;
      u.y = clamp(u.y, 20, H - 60);
      if (u.x < -30) u.dead = true;
      if (p.alive && d < 26) {
        u.dead = true;
        this.collect(u);
      }
    }
  }

  collect(u) {
    const p = this.player;
    this.sfx.play('pickup', u.kind);
    this.particles.ring(u.x, u.y, POWERUP_COLOR[u.kind], 6, 36, 0.3, 3);
    if (u.kind === 'U') {
      if (p.power < PLAYER.maxPower) {
        p.power++;
        this.particles.text(p.x, p.y - 26, p.power === PLAYER.maxPower ? 'MAX POWER' : 'POWER UP', '#ffd23f', 14);
      } else if (p.overdrive < Player.maxOverdrive) {
        // Overdrive: upgrade the next beam chain (orange, then red, then two neon lasers).
        p.overdrive++;
        const n = p.overdrive, C = OVERDRIVE.chains, L = OVERDRIVE.laserChains.length;
        const [msg, col] = n <= C ? [`ORANGE BEAM ${n}/${C}`, '#ff9a2e']
          : n <= C * 2 ? [`RED BEAM ${n - C}/${C}`, '#ff3b3b']
          : [`NEON LASER ${n - C * 2}/${L}`, NEON];
        this.particles.text(p.x, p.y - 26, n === Player.maxOverdrive ? 'WEAPON MAXED' : msg, col, 14);
      } else {
        this.score += 1000;
        this.particles.text(p.x, p.y - 26, '+1000', '#ffd23f', 14);
      }
    } else if (u.kind === 'W') {
      const w = p.addWingLevel();
      if (w) {
        const side = w.side < 0 ? 'TOP' : 'BOTTOM', lvl = w.level, R = WINGMAN.maxRounds, B = WINGMAN.bombLevel;
        let msg;
        if (lvl === 1) msg = `${side} WINGMAN!`;
        else if (lvl <= R) msg = `${side} WINGMAN x${lvl} BEAMS`;
        else if (lvl === R + 1) msg = `${side} WINGMAN BLUE BEAMS`;
        else if (lvl === R + 2) msg = `${side} WINGMAN ORANGE BEAMS`;
        else if (lvl === R + 3) msg = `${side} WINGMAN RED BEAMS`;
        else if (lvl < B) msg = `${side} WINGMAN LASER ${lvl - R - 3}/2`;
        else if (lvl === B) msg = `${side} WINGMAN BOMBS!`;
        else msg = lvl === WINGMAN.maxLevel ? `${side} BOMBS MAX` : `${side} BOMB RATE UP`;
        this.particles.text(p.x, p.y - 26, msg, '#5dff7a', 14);
      } else {
        this.score += 2000;
        this.particles.text(p.x, p.y - 26, '+2000', '#5dff7a', 14);
      }
    } else if (u.kind === 'R') {
      if (p.rear < REAR.maxLevel) {
        const msg = ['REAR GUN!', 'REAR GUNS x3', 'REAR GUNS x5', 'REAR GUNS ORANGE', 'REAR GUNS RED'][p.rear++];
        this.particles.text(p.x, p.y - 26, msg, POWERUP_COLOR.R, 15);
      } else {
        this.score += REAR.bonus;
        this.particles.text(p.x, p.y - 26, `+${REAR.bonus}`, POWERUP_COLOR.R, 14);
      }
    } else if (u.kind === 'T') {
      const th = this.throttle;
      if (th.level < THROTTLE.times.length) {
        th.level++;
        th.fuel = 1;
        this.particles.text(p.x, p.y - 26, th.level === 1 ? 'AFTERBURNER! PRESS THROTTLE TO RUN' : `THROTTLE ${th.time}s`, THROTTLE.color, 15);
      } else {
        this.score += THROTTLE.bonus;
        this.particles.text(p.x, p.y - 26, `+${THROTTLE.bonus}`, THROTTLE.color, 14);
      }
    } else if (u.kind === 'A') {
      if (this.airs < AIR.max) {
        this.airs++;
        this.particles.text(p.x, p.y - 26, 'AIR SUPPORT READY! PRESS AIR', POWERUP_COLOR.A, 15);
      } else if (this.airTier < AIR.tiers.length - 1) {
        const kind = AIR.tiers[++this.airTier];
        this.tierUp('AIR SUPPORT', kind.color, this.airTier);
        this.showBanner(`AIR SUPPORT ${TIER_UP.names[this.airTier]}: ${kind.name}`, kind.about);
      } else this.maxedOut(AIR.bonus, AIR.tiers[this.airTier].color);
    } else if (u.kind === 'N') {
      if (this.nukes < NUKE.max) {
        this.nukes++;
        this.particles.text(p.x, p.y - 26, this.nukes > 1 ? `NUKES x${this.nukes}` : 'NUKE! HOLD NUKE TO DROP', POWERUP_COLOR.N, 15);
      } else {
        this.score += NUKE.bonus;
        this.particles.text(p.x, p.y - 26, `+${NUKE.bonus}`, POWERUP_COLOR.N, 14);
      }
    } else if (u.kind === 'S') {
      if (p.shieldLevel < SHIELD.maxLevel) {
        p.shieldLevel++;
        const tier = p.shieldTier, newTier = (p.shieldLevel - 1) % SHIELD.durations.length === 0;
        const msg = !newTier ? `SHIELD ${p.shieldDuration}s`
          : ['', 'PURPLE SHIELD: BLOCKS BOMBS', 'GOLD SHIELD: BLOCKS THE MOTHERSHIP BEAM', 'RUBY SHIELD: SPINNING ORBS', 'EMERALD SHIELD: LASER ROTOR'][tier];
        this.particles.text(p.x, p.y - 26, msg, p.shieldColor, 14);
      } else {
        this.score += SHIELD.bonus;
        this.particles.text(p.x, p.y - 26, `+${SHIELD.bonus}`, p.shieldColor, 14);
      }
    } else if (u.kind === 'P') this.stockUp('pulses', 'pulseTier', PULSE, 'PULSE');
    else if (u.kind === 'H') this.stockUp('missiles', 'missileTier', HOMING, 'MISSILE');
    else this.stockUp('bombs', 'bombTier', BOMB, 'BOMB');
  }

  /** A P, an H or a B: one more aboard, or with no room left, the next power tier. */
  stockUp(stock, tier, { tiers, bonus }, name) {
    const p = this.player;
    if (this[stock] < PLAYER.maxAmmo) {
      this[stock]++;
      this.particles.text(p.x, p.y - 26, `${name} +1`, tiers[this[tier]].color, 14);
    } else if (this[tier] < tiers.length - 1) {
      this[stock] = TIER_UP.left;
      this.tierUp(name, tiers[++this[tier]].color, this[tier]);
    } else this.maxedOut(bonus, tiers[this[tier]].color);
  }

  /** A weapon just moved up to `tier` (see TIER_UP). */
  tierUp(what, color, tier) {
    const p = this.player;
    this.particles.text(p.x, p.y - 30, `${what} POWER TIER ${tier + 1}`, color, 18);
    this.particles.ring(p.x, p.y, color, 8, 90, 0.5, 4);
    this.sfx.play('tierUp', tier);
  }

  maxedOut(points, color) {
    this.score += points;
    this.particles.text(this.player.x, this.player.y - 26, `+${points}`, color, 14);
  }

  updatePulse(dt) {
    const bm = this.pulse;
    if (!bm) return;
    bm.t += dt;
    const k = Math.min(1, bm.t / bm.dur);
    bm.r = (1 - (1 - k) * (1 - k)) * Math.hypot(this.W, this.H);
    const r2 = bm.r * bm.r;
    for (const e of this.enemies) {
      if (e.dead || bm.hit.has(e) || e.x > this.W + 20) continue;
      const dx = e.x - bm.x, dy = e.y - bm.y;
      if (dx * dx + dy * dy < r2) {
        bm.hit.add(e);
        const d = Math.hypot(dx, dy) || 1;
        e.vx += (dx / d) * bm.shove;
        e.vy += (dy / d) * bm.shove;
        this.damageEnemy(e, PULSE.damage * bm.mul, e.x, e.y);
      }
    }
    for (const v of this.vehicles) {
      for (const part of v.parts) {
        if (!part.alive || bm.hit.has(part)) continue;
        if (Math.hypot(part.ch.x - bm.x, part.ch.y - bm.y) < bm.r) {
          bm.hit.add(part);
          v.damage(part, PULSE.vehicleDamage * bm.mul, part.ch.x, part.ch.y - part.top / 2);
        }
      }
    }
    this.rocks.pulse(bm);
    const ms = this.mothership;
    if (ms && !bm.hitBoss && Math.hypot(ms.x - bm.x, ms.y - bm.y) - ms.rx * 0.73 < bm.r) {
      bm.hitBoss = true;
      ms.damage(PULSE.bossDamage * bm.mul, ms.x - ms.rx * 0.67, ms.y);
      ms.blastParts(ms.x, ms.y, 1e4, PULSE.bossDamage * bm.mul, true);
    }
    if (bm.t >= bm.dur) this.pulse = null;
  }

  /** Wingman bomb: splash damage and clears nearby enemy bullets. */
  wingBlast(x, y) {
    const R = WINGMAN.bombRadius, R2 = R * R;
    this.particles.explosion(x, y, '#5dff7a', 1.2);
    this.particles.ring(x, y, '#b6ffc4', 6, R, 0.3, 4);
    this.sfx.play('wingBlast');
    this.shake = Math.max(this.shake, 4);
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - x, dy = e.y - y, rr = R + e.r;
      if (dx * dx + dy * dy < rr * rr) this.damageEnemy(e, WINGMAN.bombDamage, e.x, e.y);
    }
    this.rocks.blast(x, y, R, WINGMAN.bombDamage);
    if (this.mothership?.hits(x, y, R)) this.mothership.damage(WINGMAN.bombDamage, x, y);
    this.mothership?.blastParts(x, y, R, WINGMAN.bombDamage, true);
    for (const v of this.vehicles) {
      const part = v.hitTest(x, y, R);
      if (part) v.damage(part, WINGMAN.bombDamage, x, y);
    }
    for (const b of this.eBullets.list) {
      const dx = b.x - x, dy = b.y - y;
      if (dx * dx + dy * dy < R2) {
        b.dead = true;
        this.particles.add('glow', b.x, b.y, 0, -30, 0.3, 5, '#5dff7a');
      }
    }
  }

  /** Destroy the enemy rounds touching the shield bubble that its tier can stop. */
  shieldBlock() {
    const p = this.player;
    this.shieldBubble(p.x, p.y, SHIELD.radius);
    for (const w of p.wings) if (w.level) this.shieldBubble(w.x, w.y, SHIELD.wingRadius);
  }

  /** An enemy round destroyed by the shield or its rotor. */
  dropRound(b) {
    b.dead = true;
    if (HEAVY.has(b.kind)) fizzle(this, b);
    else this.sfx.play('deflect');
  }

  shieldBubble(x, y, R) {
    const tier = this.player.shieldTier, color = this.player.shieldColor;
    for (const b of this.eBullets.list) {
      if (b.dead || b.kind === 'well') continue;
      // A cyan shield only stops shots: bombs pass through it (purple and up stop them).
      if (tier < 1 && HEAVY.has(b.kind)) continue;
      const rr = R + b.r;
      if (segDist2(x, y, b.px, b.py, b.x, b.y) < rr * rr) {
        this.dropRound(b);
        if (HEAVY.has(b.kind)) continue;
        const a = Math.atan2(b.y - y, b.x - x);
        this.particles.add('spark', x + Math.cos(a) * R, y + Math.sin(a) * R, Math.cos(a) * 160, Math.sin(a) * 160, 0.2, 2, color);
      }
    }
  }

  /** Hover tank shock waves and spinning lasers: any shield stops them, but a wave still shoves you. */
  collideAreaAttacks() {
    const p = this.player;
    for (const e of this.enemies) {
      if (e.dead || !e.def.hurts) continue;
      if (!p.shieldOn) {
        for (const w of p.wings) if (w.level && w.invuln <= 0 && e.def.hurts(e, w.x, w.y, WINGMAN.hitRadius)) this.wingmanDown(w);
        if (e.def.hurts(e, p.x, p.y, PLAYER.hitRadius)) return this.killPlayer();
        continue;
      }
      const hit = e.def.hurts(e, p.x, p.y, SHIELD.radius);
      if (!hit || hit.wave?.hit) continue;
      const a = hit.wave ? Math.atan2(-hit.ny, -hit.nx) : Math.atan2(e.y - p.y, e.x - p.x);
      if (hit.wave) {
        hit.wave.hit = true;
        p.knockX += hit.nx * 420;
        p.knockY += hit.ny * 420;
      } else if (Math.random() > 0.3) continue;
      for (let i = 0; i < (hit.wave ? 8 : 1); i++) {
        const b = a + rand(-0.7, 0.7);
        this.particles.add('spark', p.x + Math.cos(b) * SHIELD.radius, p.y + Math.sin(b) * SHIELD.radius, Math.cos(b) * 160, Math.sin(b) * 160, 0.2, 2, p.shieldColor);
      }
      this.sfx.play('deflect');
    }
  }

  /** Wingmen die exactly like the ship: any enemy bullet or enemy body. */
  collideWingmen() {
    const p = this.player, hr = WINGMAN.hitRadius;
    for (const w of p.wings) {
      if (!w.level || w.invuln > 0) continue;
      let hit = false;
      for (const b of this.eBullets.list) {
        if (b.dead || FUSED.has(b.kind)) continue;
        const rr = hr + b.r * 0.8;
        if (segDist2(w.x, w.y, b.px, b.py, b.x, b.y) < rr * rr) {
          if (b.kind !== 'well') b.dead = true;
          hit = true;
          break;
        }
      }
      if (!hit) {
        for (const e of this.enemies) {
          if (e.dead) continue;
          const m = maceHead(e);
          if (m && (m.x - w.x) ** 2 + (m.y - w.y) ** 2 < (hr + MACE_R * 0.85) ** 2) {
            hit = true;
            break;
          }
          const dx = e.x - w.x, dy = e.y - w.y, rr = hr + e.r * 0.8;
          if (dx * dx + dy * dy < rr * rr) {
            this.damageEnemy(e, 8, e.x, e.y);
            hit = true;
            break;
          }
        }
      }
      if (!hit) for (const v of this.vehicles) if (v.hitTest(w.x, w.y, hr, true)) hit = true;
      if (hit) this.wingmanDown(w);
    }
  }

  /** A wingman hit by enemy fire (ignored while your ship is down: they're off screen with it). */
  wingmanDown(w) {
    if (!this.player.alive || !w.level) return;
    this.wingmanHit(w);
  }

  /** Costs the wingman WINGMAN.hitLevelLoss levels; it's only lost if that takes it below level 1. */
  wingmanHit(w) {
    w.level = Math.max(0, w.level - WINGMAN.hitLevelLoss);
    if (w.level) {
      w.invuln = WINGMAN.spawnInvuln;
      this.particles.explosion(w.x, w.y, '#5dff7a', 0.6);
      this.particles.text(w.x, w.y - 18, `WINGMAN -${WINGMAN.hitLevelLoss}`, '#ffd23f', 13);
      this.sfx.play('wingHit');
    } else {
      this.particles.explosion(w.x, w.y, '#5dff7a', 1.3);
      this.particles.text(w.x, w.y - 18, 'WINGMAN DOWN', '#ff6b6b', 13);
      this.sfx.play('wingDown');
    }
    this.shake = Math.max(this.shake, 6);
    try {
      navigator.vibrate?.(40);
    } catch {
      /* unsupported */
    }
  }

  /** Wingman and dumb bombs explode on contact. Returns true if `b` was one. */
  detonate(b) {
    if (b.kind === 'wbomb') this.wingBlast(b.x, b.y);
    else if (b.kind === 'pbomb') this.bombBlast(b.x, b.y, b.tier);
    else return false;
    return true;
  }

  collide() {
    const p = this.player, W = this.W, ms = this.mothership;
    for (const b of this.pBullets.list) {
      if (b.dead || b.kind === 'pnuke') continue; // the nuke falls through everything
      const part = ms && ms.state === 'fight' ? ms.partAt(b.x, b.y, b.r) : null;
      if (part) {
        b.dead = true;
        if (!this.detonate(b)) {
          ms.damagePart(part, b.dmg, b.x, b.y);
          this.missileBurst(b);
        }
        continue;
      }
      if (ms && ms.state !== 'retreat' && ms.hits(b.x, b.y, b.r)) {
        b.dead = true;
        if (!this.detonate(b)) {
          ms.damage(b.dmg, b.x, b.y);
          this.missileBurst(b);
        }
        continue;
      }
      const rock = this.rocks.at(b.x, b.y, b.r);
      if (rock) {
        b.dead = true;
        if (!this.detonate(b)) {
          this.rocks.damage(rock, b.dmg, b.x, b.y, b.vx, b.vy);
          this.missileBurst(b);
        }
        continue;
      }
      for (const v of this.vehicles) {
        const part = v.hitTest(b.x, b.y, b.r);
        if (!part) continue;
        b.dead = true;
        if (!this.detonate(b)) {
          v.damage(part, b.dmg, b.x, b.y);
          this.missileBurst(b);
        }
        break;
      }
      if (b.dead) continue;
      for (const e of this.enemies) {
        if (e.dead || e.x > W + e.r) continue;
        const armor = armorHit(e, b);
        if (armor) {
          // Maces and mirrors stop shots; mirrors bounce them back.
          b.dead = true;
          if (this.detonate(b)) break;
          if (armor === 'plate' && b.kind !== 'pmissile') reflectBolt(this, e, b);
          else {
            this.particles.hit(b.x, b.y, '#e8e0d8');
            this.sfx.play('deflect');
            this.missileBurst(b);
          }
          break;
        }
        const dx = b.x - e.x, dy = b.y - e.y, rr = e.r + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          b.dead = true;
          if (!this.detonate(b)) {
            this.damageEnemy(e, b.dmg, b.x, b.y);
            this.missileBurst(b);
          }
          break;
        }
      }
      if (b.dead) continue;
      for (const m of this.eBullets.list) {
        if (m.dead || m.hp <= 0) continue;
        const dx = b.x - m.x, dy = b.y - m.y, rr = m.r + b.r + 2;
        if (dx * dx + dy * dy < rr * rr) {
          b.dead = true;
          if (this.detonate(b)) break;
          m.hp -= b.dmg;
          this.particles.hit(b.x, b.y, '#ff6ad5');
          if (m.hp <= 0) {
            // Shooting a fission core early just makes it split sooner.
            if (m.kind === 'fission' && splitFission(this, m)) break;
            m.dead = true;
            if (HEAVY.has(m.kind)) fizzle(this, m);
            else this.particles.explosion(m.x, m.y, '#ff6ad5', 0.5);
            this.sfx.play('explode');
            if (p.alive) this.addScore(50, m.x, m.y);
          }
          break;
        }
      }
    }

    if (p.alive && p.shieldOn) this.shieldBlock();
    if (p.alive && p.invuln <= 0 && p.entry <= 0) {
      this.collideWingmen();
      this.collideAreaAttacks();
    }
    if (ms && ms.state !== 'retreat') {
      for (const w of p.wings) if (w.level && w.invuln <= 0 && (ms.hits(w.x, w.y, WINGMAN.hitRadius, 0.9) || ms.partAt(w.x, w.y, WINGMAN.hitRadius))) this.wingmanDown(w);
    }
    if (!p.alive || p.invuln > 0 || p.entry > 0) return;
    const hr = PLAYER.hitRadius;
    if (ms && ms.state !== 'retreat' && (ms.hits(p.x, p.y, hr, 0.9) || ms.partAt(p.x, p.y, hr))) {
      this.killPlayer();
      return;
    }
    for (const v of this.vehicles) {
      if (v.hitTest(p.x, p.y, hr, true)) {
        this.killPlayer();
        return;
      }
    }
    for (const b of this.eBullets.list) {
      if (b.dead || FUSED.has(b.kind)) continue;
      if (b.kind === 'well' && p.shieldOn) continue;
      const rr = hr + b.r * 0.8;
      // Swept test so fast needles can't tunnel through the tiny hitbox.
      if (segDist2(p.x, p.y, b.px, b.py, b.x, b.y) < rr * rr) {
        if (b.kind !== 'well') b.dead = true;
        this.killPlayer();
        return;
      }
    }
    for (const e of this.enemies) {
      if (e.dead) continue;
      // An attached flail mace is solid and deadly (the shield doesn't stop a swinging mace).
      const m = maceHead(e);
      if (m && (m.x - p.x) ** 2 + (m.y - p.y) ** 2 < (hr + MACE_R * 0.85) ** 2) {
        this.killPlayer();
        return;
      }
      const dx = e.x - p.x, dy = e.y - p.y, rr = hr + e.r * 0.8;
      if (dx * dx + dy * dy < rr * rr) {
        this.damageEnemy(e, 8, e.x, e.y);
        this.killPlayer();
        return;
      }
    }
  }

  // ---------------------------------------------------------------- rendering

  render(alpha) {
    const ctx = this.ctx, c = this.canvas, s = this.scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.ox > 0 || this.oy > 0) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, c.width, c.height);
    }
    let sx = 0, sy = 0;
    if (this.shake > 0.3 && this.state !== 'paused') {
      sx = (Math.random() * 2 - 1) * this.shake;
      sy = (Math.random() * 2 - 1) * this.shake;
    }
    ctx.setTransform(s, 0, 0, s, this.ox + sx * s, this.oy + sy * s);
    const t = this.time;
    const L = (a, b) => a + (b - a) * alpha;

    this.bg.render(ctx, L(this.prevScroll, this.scroll));
    this.finale.drawBehind(ctx, alpha);

    const ms = this.mothership;
    for (const v of this.vehicles) v.draw(ctx, alpha, t);
    drawWreckage(ctx, this.wreckage);
    this.stalls.draw(ctx, L, t);
    if (ms) ms.draw(ctx, L(ms.px, ms.x), L(ms.py, ms.y), t);
    for (const e of this.enemies) drawTelegraph(ctx, e, L(e.px, e.x), L(e.py, e.y), t);

    for (const u of this.powerups.list) this.drawPowerup(ctx, u, L(u.px, u.x), L(u.py, u.y), t);

    for (const e of this.enemies) {
      const x = L(e.px, e.x), y = L(e.py, e.y);
      drawEnemy(ctx, e, x, y, t);
      if (e.maxHp >= 5 && e.hp < e.maxHp) {
        const w = e.r * 2;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(x - w / 2, y - e.r - 10, w, 4);
        ctx.fillStyle = e.def.color;
        ctx.fillRect(x - w / 2, y - e.r - 10, (w * e.hp) / e.maxHp, 4);
      }
    }

    this.rocks.draw(ctx, L, t, this.sprites);

    ctx.globalCompositeOperation = 'lighter';
    const bolt = this.sprites.glow('#4cc9f0', 5);
    const redBolt = this.sprites.glow('#ff3b3b', 5);
    const orangeBolt = this.sprites.glow('#ff9a2e', 5);
    for (const b of this.pBullets.list) {
      const x = L(b.px, b.x), y = L(b.py, b.y);
      if (b.kind === 'pmissile') {
        drawMissile(ctx, b, x, y, this.sprites);
        continue;
      }
      if (b.kind === 'pnuke') {
        // The nuke: a fat bomb with hazard stripes and a blinking arming light.
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(b.vy, b.vx));
        ctx.drawImage(this.sprites.glow('#d4ff2a', 8), -22, -22, 44, 44);
        ctx.fillStyle = '#2a2d36';
        ctx.strokeStyle = '#d4ff2a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, 14, 7.5, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#d4ff2a';
        for (const sx of [-6, -1, 4]) ctx.fillRect(sx, -7, 2.5, 14);
        ctx.fillStyle = '#5a5f6e';
        ctx.beginPath();
        ctx.moveTo(-12, -4);
        ctx.lineTo(-19, -9);
        ctx.lineTo(-19, 9);
        ctx.lineTo(-12, 4);
        ctx.fill();
        ctx.fillStyle = Math.floor(t * 12) % 2 ? '#ff3b5c' : '#5a1e28';
        ctx.beginPath();
        ctx.arc(12, 0, 2.2, 0, TAU);
        ctx.fill();
        ctx.restore();
        continue;
      }
      if (b.kind === 'pbomb') {
        // Placeholder dumb bomb: nose follows the velocity vector.
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(b.vy, b.vx));
        const T = BOMB.tiers[b.tier];
        ctx.scale(T.size, T.size);
        if (b.tier) ctx.drawImage(this.sprites.glow(T.color, 8), -20, -20, 40, 40);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#3b3f4a';
        ctx.strokeStyle = '#d7dbe6';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 9, 4.5, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = T.color;
        ctx.fillRect(-12, -5, 4, 10);
        for (let i = 0; i < b.tier; i++) ctx.fillRect(1.5 - i * 4, -4.2, 2, 8.4); // a stripe per tier
        ctx.fillStyle = '#ff5c5c';
        ctx.beginPath();
        ctx.arc(8, 0, 2, 0, TAU);
        ctx.fill();
        ctx.restore();
        continue;
      }
      if (b.kind === 'wbomb') {
        const s = 22 + Math.sin(t * 30) * 4;
        ctx.drawImage(this.sprites.glow('#5dff7a', 7), x - s / 2, y - s / 2, s, s);
        continue;
      }
      const wingCol = WING_BOLT_COLOR[b.kind];
      const img = wingCol ? this.sprites.glow(wingCol, 4) : b.kind === 'red' ? redBolt : b.kind === 'orange' ? orangeBolt : bolt;
      const w = wingCol ? 24 : 32, h = wingCol ? 9 : 12;
      if (b.vy === 0) ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
      else {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(b.vy, b.vx));
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        ctx.restore();
      }
    }
    const p = this.player;
    if (p.alive && p.laser > 0) this.drawLasers(ctx, alpha, t);
    ctx.globalCompositeOperation = 'source-over';

    const ally = this.ally;
    if (ally) ally.draw(ctx, L(ally.px, ally.x), L(ally.py, ally.y), t);
    if (p.alive) {
      this.throttle.draw(ctx, L(p.px, p.x), L(p.py, p.y), t);
      drawPlayer(ctx, L(p.px, p.x), L(p.py, p.y), p, t, alpha);
    }

    this.rotor.draw(ctx, L);
    if (p.alive && p.shieldOn) this.drawShield(ctx, L, t);
    this.orbs.draw(ctx, L, this.sprites);
    this.drawEnemyBullets(ctx, L);
    this.particles.render(ctx, this.sprites);
    this.air.draw(ctx, alpha);
    if (ms) ms.drawLaser(ctx, t);
    for (const b of this.eBullets.list) if (HEAVY.has(b.kind)) drawHeavyWarnings(ctx, b, t);
    this.rocks.drawWarnings(ctx, t);
    for (const v of this.vehicles) {
      v.drawOverlay?.(ctx, t);
      v.drawIncoming(ctx, t);
    }

    if (this.pulse) {
      const bm = this.pulse, k = bm.t / bm.dur;
      const ring = (r, width, color, a) => {
        ctx.globalAlpha = a * (1 - k);
        ctx.strokeStyle = color;
        ctx.lineWidth = width * (1 - k) + 2;
        ctx.beginPath();
        ctx.arc(bm.x, bm.y, r, 0, TAU);
        ctx.stroke();
      };
      ring(bm.r, 18 + bm.rings * 7, bm.color, 1);
      if (bm.rings) ring(bm.r, 4, '#ffffff', 0.9); // stronger tiers: a white-hot edge, and more waves behind it
      for (let i = 1; i <= bm.rings; i++) ring(bm.r * (1 - i * 0.17), 12 - i * 3, bm.color, 0.6 - i * 0.12);
      ctx.globalAlpha = 1;
    }

    this.finale.drawFront(ctx, alpha);
    this.fallout.drawFlakes(ctx);
    this.bg.renderForeground(ctx, L(this.prevScroll, this.scroll), t);

    ctx.setTransform(s, 0, 0, s, this.ox, this.oy);
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.5, this.flash)})`;
      ctx.fillRect(0, 0, this.W, this.H);
    }
    if (this.whiteout > 0) {
      // Nuke flash: a full whiteout that fades back to the scene.
      ctx.fillStyle = `rgba(255,252,235,${Math.min(1, this.whiteout)})`;
      ctx.fillRect(0, 0, this.W, this.H);
    }
    if ((this.state === 'playing' || this.state === 'paused') && (!this.finale.scripted || this.finale.t < 1.2)) {
      drawHud(ctx, this);
      drawControls(ctx, this);
    }
  }

  drawLasers(ctx, alpha, t) {
    const p = this.player, k = p.laser;
    ctx.lineCap = 'round';
    for (const [x0, y0, ang, , width] of p.laserSources(alpha)) {
      const far = this.finale.run.sight(x0, y0, Math.cos(ang), Math.sin(ang), 1600), x1 = x0 + Math.cos(ang) * far, y1 = y0 + Math.sin(ang) * far;
      const w = (4 + Math.sin(t * 70 + y0) * 0.8) * (0.4 + 0.6 * k) * width;
      for (const [width, color] of [[w * 4.5, 'rgba(255,62,200,0.22)'], [w * 2.2, 'rgba(255,62,200,0.75)'], [w * 0.8, '#ffe3f6']]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      const s = (16 + 10 * k) * width;
      ctx.drawImage(this.sprites.glow(NEON, s / 2), x0 - s, y0 - s, s * 2, s * 2);
    }
  }

  drawShield(ctx, L, t) {
    const p = this.player;
    // Flicker as a warning when the meter is nearly empty.
    if (p.shield < 0.2 && Math.floor(t * 16) % 2) return;
    const c = p.shieldColor;
    this.drawBubble(ctx, L(p.px, p.x), L(p.py, p.y), SHIELD.radius, t, c);
    for (const w of p.wings) if (w.level) this.drawBubble(ctx, L(w.px, w.x), L(w.py, w.y), SHIELD.wingRadius, t, c);
  }

  drawBubble(ctx, x, y, radius, t, color) {
    const r = radius + Math.sin(t * 9) * 1.5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.sprites.glow(color, r / 2), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  drawEnemyBullets(ctx, L) {
    for (const b of this.eBullets.list) {
      const x = L(b.px, b.x), y = L(b.py, b.y);
      if (HEAVY.has(b.kind)) {
        drawHeavy(ctx, b, x, y, this.time, this.sprites);
        continue;
      }
      if (ORDNANCE.has(b.kind)) {
        drawOrdnance(ctx, b, x, y, this.time, this.sprites);
        continue;
      }
      if (b.kind === 'crystal') {
        drawShard(ctx, b, x, y, this.sprites);
        continue;
      }
      if (b.kind === 'dud') {
        drawDud(ctx, b, x, y);
        continue;
      }
      if (b.kind === 'chrono') {
        drawChrono(ctx, b, x, y, this.sprites);
        continue;
      }
      if (b.kind === 'feather') {
        drawFeather(ctx, b, x, y, this.sprites);
        continue;
      }
      if (b.kind === 'flame') {
        drawFlame(ctx, b, x, y);
        continue;
      }
      if (b.kind === 'blaster') {
        drawBlaster(ctx, b, x, y, this.sprites);
        continue;
      }
      if (b.kind === 'needle' || b.kind === 'missile' || b.kind === 'rocket') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(b.vy, b.vx));
        if (b.kind === 'needle') {
          ctx.drawImage(this.sprites.glow(b.color, 4), -14, -5, 28, 10);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-7, -1.2, 14, 2.4);
        } else {
          ctx.fillStyle = b.color;
          ctx.beginPath();
          ctx.moveTo(9, 0);
          ctx.lineTo(-6, -5);
          ctx.lineTo(-3, 0);
          ctx.lineTo(-6, 5);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        ctx.restore();
      } else {
        const r = b.r;
        ctx.drawImage(this.sprites.glow(b.color, r), x - r * 2, y - r * 2, r * 4, r * 4);
      }
    }
  }

  drawPowerup(ctx, u, x, y, t) {
    const col = POWERUP_COLOR[u.kind];
    ctx.save();
    ctx.translate(x, y);
    ctx.drawImage(this.sprites.glow(col, 10), -20, -20, 40, 40);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    if (u.kind === 'A') {
      // Air support stands out from the other orange pickups: wings either side.
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, TAU);
      for (const s of [-1, 1]) {
        ctx.moveTo(12 * s, -4);
        ctx.lineTo(23 * s, -8);
        ctx.lineTo(17 * s, 4);
        ctx.lineTo(11 * s, 5);
      }
      ctx.stroke();
    } else {
      ctx.rotate(t * 2);
      ctx.strokeRect(-9, -9, 18, 18);
      ctx.rotate(-t * 2);
    }
    ctx.fillStyle = '#1a0a20';
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(u.kind, 0, 1);
    ctx.restore();
  }
}

