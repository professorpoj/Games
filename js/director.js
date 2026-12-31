// Wave director: builds each wave from a threat budget, unlocking tougher
// enemy types and mixed swarms as waves progress.
import { Swarm, swarmSize } from './swarm.js';
import { shapesFor } from './formations.js';
import { ENEMY_TYPES } from './enemies.js';
import { GROUND_H, VEHICLES, SWARM_GROWTH, SUPREME, HOVER, JELLY, WHALE, LOBSTER, EEL, PLATOON, DOGS, ROBOT, FINALE, ZORG } from './config.js';
import { depthOf } from './background.js';
import { paintNext, forget } from './zorgart.js';
import { paintJelly } from './jellyart.js';
import { rand, randInt, choose, clamp, weightedPick, shuffle } from './utils.js';

/**
 * Which boss takes a slot (there's one every 5 waves), and its Mk: how many times it has come.
 * The mothership takes the odd slots and Pizzaborg the even ones, but wave 10 is MechaJelly's, every 8th (wave 40, 80...)
 * is the Almighty Lobster's, every other 6th (wave 30, 90...) the Space Whale's, and every 10th
 * (wave 50, 100...) the 5th Dimensional Eel's. Wave 60 is the MegaZorg's, and it's the last.
 */
const bossIn = (slot) => (slot === ZORG.slot ? 'MEGAZORG' : slot === JELLY.slot ? 'MECHAJELLY' : slot % EEL.every === 0 ? 'EEL' : slot % LOBSTER.every === 0 ? 'LOBSTER' : slot % WHALE.every === 0 ? 'WHALE' : slot % 2 ? 'MOTHERSHIP' : 'PIZZABORG');
export function bossFor(slot) {
  const boss = bossIn(slot);
  let visit = 0;
  // (Pizzaborg used to come at wave 10 too, so by wave 20 it's as tough as on a second visit.)
  for (let s = 1; s <= slot; s++) if (bossIn(s) === boss || (boss === 'PIZZABORG' && s === JELLY.slot)) visit++;
  return { boss, visit };
}
const BOSS_NAMES = { EEL: '5TH DIMENSIONAL EEL', LOBSTER: 'ALMIGHTY LOBSTER', WHALE: 'SPACE WHALE' };

const fill = (type, budget, min, max) =>
  Array(clamp(Math.round(budget / ENEMY_TYPES[type].cost), min, max)).fill(type);

function mix(types, budget, min, max) {
  const out = [];
  let spent = 0;
  while ((spent < budget || out.length < min) && out.length < max) {
    const t = choose(types);
    out.push(t);
    spent += ENEMY_TYPES[t].cost;
  }
  return out;
}

const TEMPLATES = [
  { unlock: 1, weight: 3, make: (b) => ({ members: fill('drone', b, 6, 22), paths: ['sweep', 'weave', 'hold'] }) },
  { unlock: 2, weight: 2, make: (b) => ({ members: fill('darter', b, 5, 14), paths: ['hold', 'sweep'] }) },
  { unlock: 2, weight: 2, make: (b) => ({ members: [...fill('darter', b * 0.5, 3, 8), ...fill('drone', b * 0.5, 3, 12)], paths: ['hold', 'weave'] }) },
  { unlock: 3, weight: 1.6, make: (b) => ({ members: fill('spinner', b, 3, 8), paths: ['hold', 'sweep'] }) },
  { unlock: 4, weight: 1.4, make: (b) => ({ members: [...fill('spinner', b * 0.45, 2, 4), ...fill('drone', b * 0.55, 4, 14)], paths: ['hold', 'sweep'] }) },
  { unlock: 4, weight: 1.5, make: (b) => ({ members: [...fill('sniper', b * 0.7, 3, 6), ...fill('drone', b * 0.3, 2, 8)], paths: ['hold'] }) },
  {
    unlock: 5, weight: 1, fortress: true,
    make: (b, wave) => {
      const leaders = Array(wave >= 11 ? 2 : 1).fill('bulwark');
      return { leaders, members: mix(['drone', 'drone', 'darter', 'sniper'], Math.max(b - 6, 5), 5, 16), paths: ['hold'] };
    },
  },
  { unlock: 6, weight: 1.5, make: (b) => ({ members: mix(['drone', 'darter', 'spinner', 'sniper'], b, 5, 20), paths: ['hold', 'sweep', 'weave'] }) },
  // Elite squadron: every ship is an enhanced Mk II.
  { unlock: 8, weight: 0.8, make: (b) => ({ members: mix(['drone', 'darter', 'spinner', 'sniper'], b * 0.7, 5, 12), paths: ['hold'], elite: true }) },
];

export class Director {
  constructor(game) {
    this.game = game;
    this.reset(false);
  }

  reset(demo) {
    this.demo = demo;
    this.wave = 0;
    this.visits = 0;         // regular bosses met so far
    this.bonusBoss = false;  // the boss due (or here) is the random bonus one
    this.robotGap = -1;
    this.robotWave = -1;
    this.squadSeen = 0;      // biggest trooper squad met so far
    this.packSeen = 0;       // and the newest size and colour of robot dog pack
    this.queue = [];
    this.phase = 'break';
    this.timer = demo ? 0.3 : 1.6;
    this.ready = false;      // the scenery for the next wave is on its way in
    this.game.bg?.setWave(1, false);
    this.game.finale?.reset();
    forget();
    // For testing: ?wave=N in the URL starts a real game at wave N, &boss skips to the boss
    // that follows it, ?bonus brings the bonus boss after every boss, ?finale starts with
    // the last boss beaten, and ?give= hands out pickups (see Game.start).
    const params = new URLSearchParams(location.search), start = parseInt(params.get('wave'), 10);
    this.alwaysBonus = params.has('bonus');
    this.gifts = [...(params.get('give') || '').toUpperCase().matchAll(/([UPBSWHNRAT])(\d{0,2})/g)];
    this.practice = start > 1 || this.alwaysBonus || this.gifts.length > 0 || params.has('golem') || params.has('finale'); // test links don't count for the leaderboard
    if (!demo && start > 1) {
      this.wave = start - 1;
      this.visits = Math.floor((start - 1) / 5);
      if (params.has('boss')) {
        this.wave = start;
        this.phase = 'bossWarn';
      }
      // Part of the way out already: that much less time on the clock.
      if (start > FINALE.wave && start <= FINALE.wave + FINALE.waves) this.game.finale?.reset('escape', start - 1 - FINALE.wave);
      this.game.bg.setWave(start, false);
    }
    if (!demo && params.has('finale')) { // ?finale: the last boss has just died
      this.wave = FINALE.wave;
      this.visits = FINALE.wave / 5;
      this.game.bg.setWave(this.wave, false);
      this.phase = 'boss';
    }
    this.applyDifficulty();
  }

  applyDifficulty() {
    const w = Math.max(0, this.wave - 1);
    this.game.difficulty = {
      fire: Math.min(1 + w * 0.07, 2.2),
      speed: Math.min(1 + w * 0.025, 1.45),
      hp: (1 + Math.floor(w / 5) * 0.3) * (this.game.finale?.escaping ? FINALE.hp : 1),
    };
    this.game.maxDashers = 2 + Math.floor(this.wave / 4);
    // Share of ships that spawn as enhanced Mk II variants.
    this.game.enhanceChance = this.wave >= 7 ? Math.min(0.15 + (this.wave - 7) * 0.05, 0.6) : 0;
  }

  startWave() {
    this.wave++;
    // The attract-mode demo loops through the early waves.
    if (this.demo && this.wave > 6) this.wave = 1;
    this.applyDifficulty();
    // Every 5 waves the landscape palette turns one step (30°) around the colour wheel
    // and the background decor changes theme. The title demo keeps the first stage.
    if (!this.demo) this.game.bg.setWave(this.wave);
    this.ready = false;
    if (!this.demo && this.game.finale.escaping) return this.startRun();
    const w = this.wave;
    const B = PLATOON.boss, platoon = !this.demo && w >= B.from && (w - B.from) % B.every === 0;
    const nSwarms = w <= 2 || platoon ? 2 : clamp(2 + Math.floor((w - 2) / 2), 2, 5);
    const available = TEMPLATES.filter((t) => t.unlock <= w);
    this.queue = [];
    for (let i = 0; i < nSwarms; i++) {
      let tpl = weightedPick(available, (t) => t.weight);
      if (i === 0 && w % 5 === 0) tpl = TEMPLATES.find((t) => t.fortress);
      // Composition is rolled from a fixed budget; the wave then sets the size (makeSpec).
      const budget = 9.4 * rand(0.85, 1.15);
      const delay = i === 0 ? 0 : Math.max(2.5, rand(3.5, 6.5) - Math.min(w * 0.15, 1.5));
      this.queue.push({ delay, spec: this.makeSpec(tpl.make(budget, w)) });
    }
    // Each type introduced after a boss battle flies in its own swarm:
    // 1 ship on its debut wave, +1 per wave after (same growth as every swarm).
    let debut = '';
    for (const [type, def] of Object.entries(ENEMY_TYPES)) {
      if (!def.debut || w < def.debut) continue;
      if (w === def.debut) debut = def.name;
      else if (platoon) continue; // the platoon's wave belongs to the platoon
      const n = Math.min(1 + (w - def.debut) * SWARM_GROWTH.perWave, SWARM_GROWTH.maxSize);
      this.queue.splice(randInt(1, this.queue.length), 0, { delay: rand(3, 5.5), spec: this.newTypeSpec(type, n) });
    }
    // The Titan miniboss: once in each stretch between two boss battles, on one of
    // its middle waves (instead of the usual ground vehicles).
    const gap = Math.floor((w - 1) / 5);
    if (!this.demo && gap >= 1 && this.robotGap !== gap) {
      this.robotGap = gap;
      const lo = Math.max(2, w - 5 * gap);
      this.robotWave = lo <= 4 ? 5 * gap + randInt(lo, 4) : -1;
    }
    if (platoon) this.queue.push({ delay: 5, squad: B.count, boss: true });
    else if (!this.demo && w === this.robotWave) {
      this.queue.splice(Math.min(1, this.queue.length), 0, { delay: 4, robot: Math.min(gap - 1, 3) });
    } else {
      debut = this.addPack(w) || debut;
      this.addGroundUnits(w);
    }
    if (!platoon) debut = [this.addHoverTanks(w), this.addSquad(w)].find(Boolean) || debut;
    this.phase = 'active';
    const way = depthOf(w);
    const sub = debut ? `NEW ENEMY: ${debut.toUpperCase()}` : w % 5 === 0 && !way ? 'FLAGSHIP INBOUND' : way;
    if (this.demo) return;
    this.game.showBanner(`WAVE ${w}`, sub);
    this.game.sfx.play('waveStart', debut || w % 5 === 0 ? 1 : 0);
  }

  /** On the way out a wave isn't ships to clear, it's a distance to cover (see run.js). */
  startRun() {
    const left = FINALE.wave + FINALE.waves + 1 - this.wave;
    this.queue = [];
    this.phase = 'active';
    this.game.finale.run.begin(this.wave);
    this.game.showBanner(`WAVE ${this.wave}`, left === FINALE.waves ? `HIT THROTTLE${this.game.input.showTouch ? '' : ' (T)'} AND STAY AHEAD OF IT` : `${left} WAVE${left > 1 ? 'S' : ''} TO GET CLEAR`);
    this.game.sfx.play('waveStart', this.wave % 5 === 0 ? 1 : 0);
  }

  newTypeSpec(type, n) {
    const { H } = this.game;
    return {
      members: Array(n).fill(type),
      leaders: [],
      path: choose(ENEMY_TYPES[type].paths),
      shapes: shuffle(shapesFor(Math.max(n, 3))).slice(0, randInt(4, 6)),
      y: rand(0.28, 0.62) * (H - GROUND_H),
      speed: rand(75, 105) + Math.min(this.wave * 2, 40),
      holdTime: rand(9, 13),
      enhanceChance: 0,
    };
  }

  /** Name of the boss that's due (see Game.startBoss). */
  get nextBoss() {
    if (this.bonusBoss) return 'PIZZABORG SUPREME';
    const { boss } = bossFor(this.visits + 1);
    return BOSS_NAMES[boss] || boss;
  }

  /** The MegaZorg is next. There's no skipping it: it's still a long way below. */
  get lastBossDue() {
    return this.phase === 'bossWarn' && !this.bonusBoss && this.visits + 1 === ZORG.slot;
  }

  /** A NUKE wiped out the wave (or the boss): move on, with no clear bonus. */
  annihilate() {
    this.queue = [];
    if (this.game.finale.escaping) return this.game.finale.run.sweep(); // you still have to fly it
    if (this.lastBossDue) {
      this.timer = 4;
      return;
    }
    if (this.phase === 'boss' || this.phase === 'bossWarn') {
      // The boss is destroyed (or never makes it in): on to the next wave.
      if (this.phase === 'bossWarn' && !this.bonusBoss) this.visits++;
      this.bonusBoss = false;
      this.phase = 'break';
      this.timer = 4;
    } else if (this.phase === 'active') this.waveOver(4);
  }

  /** The wave is done. Every fifth is followed by a boss, except the last of the escape: you're out. */
  waveOver(rest) {
    this.timer = !this.demo && this.game.finale.escaping ? FINALE.rest : rest;
    if (!this.demo && this.game.finale.escaping && this.wave >= FINALE.wave + FINALE.waves) {
      this.phase = 'finale';
      this.game.finale.finish();
    } else this.phase = !this.demo && this.wave % 5 === 0 ? 'bossWarn' : 'break';
  }

  /** No ground vehicles left (the golem doesn't count: it isn't part of any wave). */
  get roadClear() {
    return this.game.vehicles.every((v) => v.wild);
  }

  /** Whether another vehicle of this type fits beside the ones already in the attack zone. */
  vehicleFits(type) {
    const g = this.game;
    const len = typeof type === 'number' ? type * DOGS.spacing : { truck: 72, tank: 122, train: 380 }[type]; // a number: a pack of dogs
    let used = 0;
    for (const v of g.vehicles) if (!v.retreating && !v.wild) used += v.backLen + v.frontLen + 30;
    return used === 0 || used + len <= g.W * (1 - VEHICLES.zone);
  }

  /** Mix ground vehicles into the wave; each type is guaranteed on its debut wave. */
  addGroundUnits(w) {
    const U = VEHICLES.unlock, must = [], picks = [];
    for (const type of ['truck', 'tank', 'train']) {
      const chance = { truck: 0.55, tank: 0.45, train: 0.4 }[type];
      // A new tank tier is guaranteed on its debut wave too.
      const debut = w === U[type] || (type === 'tank' && VEHICLES.tank.tiers.some((t) => t.from === w));
      if (debut) must.push(type);
      else if (w > U[type] && Math.random() < chance) picks.push(type);
    }
    if (w >= 9 && Math.random() < 0.4) picks.push(choose(['truck', 'tank']));
    shuffle(picks);
    // Debuts go first so the cap never drops them.
    // A pack of dogs takes up most of the road: one more vehicle at most, and no train.
    const pack = this.queue.some((q) => q.pack), all = must.concat(picks).filter((type) => !pack || type !== 'train');
    for (const type of all.slice(0, pack ? 1 : w >= 8 ? 3 : 2)) {
      const at = randInt(0, this.queue.length);
      this.queue.splice(at, 0, { delay: rand(2.5, 5), ground: type });
    }
  }

  /**
   * Hover tanks: each species' debut and every new tier are guaranteed, other waves roll
   * for them (except Titan waves, which are busy enough). Each one replaces some of the wave's ordinary ships rather than piling on.
   * Returns the name of a species making its debut.
   */
  addHoverTanks(w) {
    const must = [], picks = [], titan = this.queue.some((q) => q.robot !== undefined);
    let debut = '';
    for (const [species, from] of Object.entries(HOVER.debut)) {
      if (w < from) continue;
      const top = Math.min(Math.floor((w - from) / HOVER.tierEvery), HOVER.colors.length - 1);
      const fresh = w === from + top * HOVER.tierEvery;
      if (w === from) debut = ENEMY_TYPES[`${species}0`].name;
      if (fresh) must.push({ species, tier: top });
      else if (!titan && Math.random() < HOVER.chance) picks.push({ species, tier: Math.max(0, top - (Math.random() < 0.35 ? 1 : 0)) });
    }
    const most = HOVER.most.filter(([from]) => w >= from).pop()[1];
    for (const hover of must.concat(shuffle(picks)).slice(0, most)) {
      this.thin(HOVER.replaces + hover.tier);
      this.queue.splice(randInt(1, this.queue.length), 0, { delay: rand(2.5, 5), hover });
    }
    return debut;
  }

  /**
   * A squad of jetpack troopers: one, then two, then three as the waves go by. Each new size is
   * guaranteed on the first wave that isn't a Titan's. They replace ordinary ships too.
   */
  addSquad(w) {
    const n = PLATOON.size.filter(([from]) => w >= from).pop()?.[1] || 0;
    if (!n || this.queue.some((q) => q.robot !== undefined) || (n <= this.squadSeen && Math.random() > PLATOON.chance)) return '';
    const first = !this.squadSeen && w === PLATOON.size[0][0];
    this.squadSeen = Math.max(this.squadSeen, n);
    this.thin(n * PLATOON.replaces);
    this.queue.splice(randInt(1, this.queue.length), 0, { delay: rand(2.5, 5), squad: n });
    return first ? ENEMY_TYPES.trooper.name : '';
  }

  /**
   * A pack of robot dogs in the Titan's colour for this stretch of waves. Each new size and
   * colour is guaranteed on the first wave that has the road free. They replace ordinary ships.
   */
  addPack(w) {
    const n = DOGS.size.filter(([from]) => w >= from).pop()?.[1] || 0;
    const tier = clamp(Math.floor((w - 1) / 5) - 1, 0, ROBOT.colors.length - 1), kind = n * 10 + tier, first = !this.packSeen;
    if (!n || w === VEHICLES.unlock.train || (kind <= this.packSeen && Math.random() > DOGS.chance)) return '';
    this.packSeen = Math.max(this.packSeen, kind);
    this.thin(n * DOGS.replaces);
    this.queue.splice(randInt(1, this.queue.length), 0, { delay: rand(2.5, 5), pack: n, tier });
    return first && w === DOGS.size[0][0] ? 'Robot dogs' : '';
  }

  /** Take `n` ordinary ships out of the wave, always from its biggest swarm. */
  thin(n) {
    for (let i = 0; i < n; i++) {
      const big = this.queue.reduce((a, q) => (q.spec && q.spec.members.length > (a ? a.members.length : 3) ? q.spec : a), null);
      big?.members.pop();
    }
  }

  makeSpec(t) {
    const { H } = this.game;
    // Trim or top up to this wave's size, drawing extra ships from the swarm's own types.
    const base = t.members.slice(), n = swarmSize(base.length, this.wave);
    t.members.length = Math.min(base.length, n);
    while (t.members.length < n) t.members.push(choose(base));
    const shapes = shuffle(shapesFor(n)).slice(0, randInt(4, 6));
    const path = choose(t.paths);
    return {
      members: t.members,
      leaders: t.leaders || [],
      path,
      shapes,
      y: rand(0.28, 0.62) * (H - GROUND_H),
      speed: rand(75, 105) + Math.min(this.wave * 2, 40),
      holdTime: rand(9, 13),
      enhanceChance: t.elite ? 1 : undefined,
    };
  }

  update(dt) {
    const g = this.game;
    if (this.phase === 'finale') return; // see finale.js
    // The last boss gets painted in the pauses before it, while nothing's happening.
    if (this.phase !== 'active' && !this.demo && this.wave >= ZORG.paintFrom && this.wave <= FINALE.wave && !g.mothership && (this.brush = (this.brush || 0) + 1) % 6 === 0) paintNext();
    if (this.phase !== 'active' && !this.demo && (this.wave === JELLY.slot * 5 || this.wave === JELLY.slot * 5 - 1) && !g.mothership && (this.brush = (this.brush || 0) + 1) % 6 === 0) paintJelly();
    if (this.phase === 'break') {
      this.timer -= dt;
      if (this.wave === FINALE.wave && !this.demo && !g.finale.escaping) {
        // The boss in the core is dead. Time to plant the bomb.
        if (this.timer > 1 || !g.player.alive) return;
        this.phase = 'finale';
        g.finale.begin();
        return;
      }
      if (!this.demo && !this.ready && this.timer < 1.2) {
        // On to another level of the planet? Then give it time to come into view.
        this.ready = true;
        const next = this.wave + 1;
        if (g.bg.setWave(next)) {
          this.timer = g.finale.escaping ? FINALE.view : 5;
          if (next === FINALE.wave + 1) g.showBanner('RUN FOR IT', 'THROTTLE OUTRUNS THE IMPLOSION');
          else g.showBanner(g.bg.nameOf(next), depthOf(next));
          g.banner.dur = 4;
        }
      }
      if (this.timer <= 0) this.startWave();
      return;
    }
    if (this.phase === 'bossWarn') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.phase = 'boss';
        // The bonus boss is the same Mk as the boss it follows.
        if (this.bonusBoss) g.startSupreme(Math.ceil(this.visits / 2));
        else g.startBoss(++this.visits);
      }
      return;
    }
    if (this.phase === 'boss') {
      // Next wave starts once the boss has been beaten, unless a bonus boss turns up first.
      if (!g.mothership) {
        const roll = this.alwaysBonus || (this.visits >= SUPREME.bonusFrom && Math.random() < SUPREME.bonusChance);
        this.bonusBoss = !this.bonusBoss && roll && this.wave !== FINALE.wave;
        this.phase = this.bonusBoss ? 'bossWarn' : 'break';
        this.timer = 3;
      }
      return;
    }
    if (!this.demo && g.finale.escaping) {
      if (!g.finale.run.flying) this.cleared();
      return;
    }
    if (this.queue.length) {
      const road = this.queue[0].ground || this.queue[0].pack;
      if (road && !this.vehicleFits(road)) {
        // No room in the vehicles' attack zone yet: let a queued swarm go first, or wait.
        const i = this.queue.findIndex((q) => !q.ground && !q.pack);
        if (i > 0) this.queue.unshift(...this.queue.splice(i, 1));
        else {
          this.queue[0].delay = Math.max(this.queue[0].delay, 0.5);
          return;
        }
      }
      const next = this.queue[0];
      // Keep the action flowing: don't leave the screen empty for long.
      if (g.swarms.length === 0 && this.roadClear) next.delay = Math.min(next.delay, 0.6);
      next.delay -= dt;
      if (next.delay <= 0) {
        this.queue.shift();
        if (next.ground) g.spawnVehicle(next.ground);
        else if (next.hover) g.spawnHoverTank(next.hover.species, next.hover.tier);
        else if (next.pack) g.spawnPack(next.pack, next.tier);
        else if (next.squad) g.spawnSquad(next.squad, next.boss);
        else if ('robot' in next) g.spawnRobot(next.robot);
        else g.swarms.push(new Swarm(g, next.spec));
      }
    } else if (g.swarms.length === 0 && this.roadClear) this.cleared();
  }

  /** Nothing left of this wave: a bonus, and on to the next. */
  cleared() {
    const g = this.game;
    if (!this.demo && g.player.alive) {
      const bonus = 500 * this.wave;
      g.score += bonus;
      g.showBanner(`WAVE ${this.wave} CLEAR`, `BONUS +${bonus}`);
    }
    this.waveOver(3);
  }
}
