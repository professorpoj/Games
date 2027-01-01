// Global tuning constants. Everything is in "logical units": the playfield is
// always VIEW_H units tall and its width follows the screen's aspect ratio.

export const VIEW_H = 540;
export const MIN_ASPECT = 4 / 3;
export const MAX_ASPECT = 2.4;
export const MAX_DPR = 2;

// Fixed-timestep simulation (rendering is interpolated between steps).
export const SIM_HZ = 120;
export const DT = 1 / SIM_HZ;
export const MAX_STEPS_PER_FRAME = 12;

// The ship's constant forward flight speed, expressed as ground scroll speed.
export const SCROLL_SPEED = 170;
export const GROUND_H = 46;

export const PLAYER = {
  speed: 425,            // max speed (units/s)
  response: 50,          // how hard it accelerates on the stick: it closes this share of the gap to the speed you ask for per second
  responseDigital: 36,   // the same on a keyboard
  hitRadius: 4,          // tiny, precise hitbox
  fireInterval: 1 / 12,
  bulletSpeed: 960,
  invulnTime: 2.5,
  respawnDelay: 1.3,
  startLives: 3,
  startPulses: 2,        // pulse rounds (P pickups add one)
  startMissiles: 2,      // missile rounds (H pickups add one)
  startBombs: 3,         // dumb bombs (B pickups add one)
  maxAmmo: 5,            // most pulses / missile rounds / bombs you can carry
  maxPower: 4,
  deathPowerLoss: 2,     // P pickups' worth of weapon power lost when the ship is destroyed
};

// Overdrive: P pickups after max power upgrade the 7 beam chains one at a time,
// blue -> orange (all 7), then orange -> red (all 7), then two chains become
// continuous HOT NEON PINK lasers. After that P is worth points.
// Damage multipliers are relative to the original blue bolt damage.
export const OVERDRIVE = {
  chains: 7,
  mul: [0.8, 1, 1.5],    // bolt damage by tier: blue, orange, red
  laserMul: 2,           // neon laser: 2x the chain's original damage per second, continuous
  laserChains: [1, 2],   // only these two chains (the inner straight pair) can become lasers
  laserRamp: 0.15,       // seconds to reach full power when FIRE is pressed
  laserHalfWidth: 6,
};

// Wingmen from rare green "W" pickups. Each wingman has its own level:
// 1-3   = 1, 2, 3 beams (green, 0.5x)
// 4     = all beams blue (0.8x, matching the ship's blue)
// 5     = all beams orange (1x)
// 6     = all beams red (1.5x)
// 7-8   = two beams become neon lasers (2x, continuous)
// 9     = bombs; 10-12 = faster bombs. After that Ws give points.
// A W always upgrades the weaker wingman (rebuilding a lost one first);
// when they're equal, upgrades alternate between them.
export const WINGMAN = {
  maxRounds: 3,          // levels 1-3: beams per shot
  mul: [0.5, 0.8, 1, 1.5], // beam damage by tier: green, blue, orange, red (x the ship's original blue)
  laserMul: 2,           // wingman neon laser: 2x the beam's damage rate, continuous
  laserBeams: [0, 2],    // the two outer beams become lasers, one level each after red
  bombLevel: 9,          // bombs unlock after both lasers
  maxLevel: 12,          // per wingman; once both are maxed, Ws give points
  hitRadius: 5,          // wingmen can be shot down or rammed, like your ship
  hitLevelLoss: 3,       // levels a wingman loses when hit or when your ship dies (lost below level 1)
  spawnInvuln: 1.5,      // brief protection when a wingman (re)joins
  offsetX: -14,
  offsetY: 36,
  follow: 20,            // how tightly they trail the ship (higher = stiffer)
  bulletDamage: 1,       // base beam damage (before the tier multiplier)
  bombDamage: 3,
  bombRadius: 60,
  bombSpeed: 520,
  bombIntervalMax: 1.5,  // seconds between bombs at the bomb level
  bombIntervalMin: 0.6,  // at max level
  dropMul: 0.25,         // W drop chance = enemy drop chance x this
  bombCrowd: 7,          // wingmen launch their bombs while MORE than this many enemies are on screen
};

// Rear guns from silver "R" pickups. Levels 1-3 open more barrels: straight back, a pair
// angled back, then a steep pair. 4 turns every rear bolt orange and 5 red. 6 turns the
// straight barrel into a neon laser and 7 the angled pair. After that Rs give points.
export const REAR = {
  // [x, y, angle, damage]: the barrels point backwards (PI is straight back).
  barrels: [[-18, 0, Math.PI, 1], [-15, -7, Math.PI + 0.5, 0.8], [-15, 7, Math.PI - 0.5, 0.8], [-9, -12, Math.PI + 1.05, 0.7], [-9, 12, Math.PI - 1.05, 0.7]],
  open: [0, 1, 3, 5],    // barrels open at levels 0-3 (all of them from then on)
  maxLevel: 5,           // orange bolts at 4, red at 5; no lasers at the back
  deathLoss: 1,          // levels lost with a ship
  bonus: 2000,           // points for an R once maxed
  dropMul: 0.06,         // R drop chance = enemy drop chance x this
  bigDrop: 0.15,         // from flagships and tanks
  bossDrop: 0.5,         // from beaten bosses and the Titan
};

// NUKE: a defeated boss (mothership driven off, Titan destroyed) drops an N one
// time in two. Hold NUKE to drop it: it annihilates the whole wave, any boss
// included, with no score and no pickups, and you move on to the next wave. The
// price: every wingman, and its EMP burns out the ship's neon lasers, back to the
// full red blaster. Every other upgrade is kept.
export const NUKE = {
  dropChance: 1 / 2,
  max: 5,                // most you can carry
  hold: 0.6,             // seconds NUKE must be held before it drops (no accidents)
  fuse: 1.6,             // airbursts after this long if it hasn't hit the ground
  bonus: 5000,           // points for an N while carrying the most you can
  // The cloud it leaves, seen from a ship strafing away (see fallout.js).
  after: {
    time: 30,            // seconds until it has faded into the distance
    drift: 0.115,        // how fast it gets farther away (x its first distance, a second)
    strafe: 5,           // seconds the ships stay banked over
    flakes: 90,          // flakes of fallout in the air at once
  },
};

// MechaChimera: the last boss, after wave 60, down in the core (see mechachimera.js).
export const CHIMERA = {
  slot: 12,              // the boss slot it takes: one every 5 waves, so 12 is wave 60
  paintFrom: 57,         // its pictures are painted in the breaks after this wave, so it doesn't stutter in
  inset: 238,            // how far its middle stands from the right edge, and how high up
  y: 292,
  rise: 4.6,             // seconds it takes to come up out of the dark
  // Health of each layer, outside in: gold, steel, and for the three that run it, the core.
  // When all three cores are gone it's finished. The rest take their attacks with them.
  hp: { chest: [2050, 2350, 2250], waist: [1900, 2200, 2050], ram: [2500, 2850, 1450], head: [1150, 1300], wings: [1150, 1300], tail: [950, 1150], arm: [1050, 1200], rear: [1150, 1300] },
  coreMul: 1.5,          // hits on a bare core count for more
  splash: 0.3,           // how much of a blast reaches each section it touches
  bonus: 100000,
  score: { layer: 2500, core: 10000, limb: 4000 },
  refill: [1.5, 0.8],    // seconds between attacks, at first and by the end
  rage: 0.3,             // how much faster everything is by the end
  reel: 2.8,             // seconds its lights are out after it loses a core

  // ---- the animals (see beasts.js)
  // The falcon's gaze: a beam that sweeps between two angles (radians below level) at `speed`. Its eye
  // is open, then shut, and you can cross while it's shut. Only a gold shield holds the beam back.
  gaze: { warn: 1, from: -0.3, to: 0.76, speed: 0.31, width: 10, open: 0.62, shut: 0.52 },
  // Its wings: how many feathers (first and last), and how long they hang before they stoop.
  feathers: { warn: 0.6, count: [9, 15], every: 0.1, hang: 0.75, speed: 520, hp: 2 },
  // The lion: `far` and `near` are how hard breathing in drags you. Then `time` seconds of fire: each
  // flame lives `life` seconds, burns for `hot` of it, slows by `drag` and rises by `rise`.
  breath: { warn: 1.35, far: 95, near: 210, shove: 330, time: 2.3, every: 0.021, turn: 0.09, spread: 0.08, life: 1.5, hot: 0.76, drag: 1.25, rise: 62, size: [11, 42] },
  // The ram: lines up, locks, then goes `reach` or bust. `wash`: how hard its slipstream shoves you.
  charge: { warn: 1.2, lock: 0.42, again: 0.95, accel: 5200, speed: 1500, hold: 0.32, back: 820, wash: 210 },
  // The serpent: volleys of globs, each bursting into `puffs` clouds of the stuff. They can be shot down.
  venom: { warn: 1, volleys: 3, globs: 3, gap: 0.5, flight: 1.35, gravity: 520, hp: 3, wide: [105, 190], splash: 30, puffs: 2, size: [34, 46], life: [2.9, 3.7] },

  // ---- the arsenal
  // Every cannon on its armour picks its own moment (chatter: seconds between shots). Then there's
  // the broadside, all of them together.
  guns: { chatter: [2, 3.4], warn: 0.5, every: 0.085, rounds: 3, speed: 300 },
  gatling: { warn: 0.6, time: 2.7, every: 0.065, turn: 0.62, spread: 0.05, speed: 430 },
  overload: { warn: 0.7, count: 18, speed: 190 },
  // A tactical nuke: thrown at where you were. Its blast kills; its pulse knocks your lasers out.
  nuke: { feed: 0.95, wind: 0.5, swing: 0.2, flight: 1.5, gravity: 420, hp: 9, blast: 92, reach: 235, emp: 12 },
  fall: 6.4,             // seconds it takes to come apart
};

// The ANTIMATTER BOMB, from the boss at wave 60, and the escape from it (see finale.js).
export const FINALE = {
  wave: 60,              // its boss is the last one: beat it and the bomb is yours to plant in the core
  waves: 5,              // waves to get out of the implosion's range, which wins the game
  time: 300,             // seconds to do it in, counted from the moment the bomb is planted
  hurry: 60,             // the clock turns red with this long left
  ticks: 10,             // and counts the last few out loud
  swallow: 2.6,          // seconds the implosion takes to cross the screen if you don't make it
  hp: 0.6,               // the share of their usual armour that the ships in your way have
  rest: 1.4,             // seconds between waves, and to let a new level come into view
  view: 2.6,
  hold: 1,               // seconds PLANT must be held
  fall: 2.6,             // seconds the bomb takes to reach the core
  pull: 14,              // the implosion's tug on your ship (units/s; the ship flies at 425)
  surgePull: 75,         // on top of that, at the start of a surge
  surgeTime: 1.6,        // seconds a surge takes to die away
  surgeEvery: [9, 16],   // seconds between surges
  bonus: 1000000,        // points for destroying the planet
  lifeBonus: 100000,     // and for every ship you have left
  watch: 7,              // seconds of the explosion before the score
};

// How the five waves of that escape are flown: flat out, with the implosion behind you (see run.js).
export const RUN = {
  leg: 32000,            // how far each wave is: 29 s at full throttle, and more than you have time for without it
  cruise: 180,           // your engines are at their limit, so even coasting is this much faster than usual
  refuel: 3.5,           // seconds to fill THROTTLE's tank
  // The implosion. It's never more than `lead` behind, and comes on at the first speed when it's
  // right behind you and the second when it's that far back.
  lead: 3600,
  chase: [590, 830],
  reach: 0.55,           // how far across the screen its rim is when it has caught you up completely
  lunge: 300,            // how much each jolt gains it
  respite: 0.8,          // your lead when a new ship comes in, as a share of the most
  drag: 240,             // how hard it pulls at you once it's close (units/s)
  // Blast doors. first: how far off the first one is. every: how far apart they are, on each wave.
  // shift: how far up or down the gap moves from one to the next.
  door: {
    first: 900, every: [3200, 3050, 2900, 2800, 2700], shift: [50, 185],
    thick: 64,
    open: [340, 325, 310, 295, 285], // the gap to begin with, on each wave
    sees: 2700,          // they start to close when you're this far off...
    close: 48,           // ...this fast...
    least: 120,          // ...and jam with this much left
    slip: 230,           // how fast you slide along one toward the gap
  },
  crowd: [0.6, 0.75, 0.85, 0.95, 1], // on each wave, the chance of a blockade between two doors
  ships: ['drone', 'drone', 'spinner', 'sniper', 'bouncer', 'splitter'],
  lane: 78,              // half the width of the clear line through one
};

// PULSE button: a shockwave that sweeps the whole screen, hitting every enemy once.
export const PULSE = {
  damage: 14,
  vehicleDamage: 14,
  bossDamage: 20,
  // One entry per power tier (see TIER_UP). mul: times all the damage above. shove: how hard the
  // front throws ships outward as it passes (units/s). rings: waves drawn behind the front.
  tiers: [
    { mul: 1, shove: 0, rings: 0, color: '#ff5fd2' },
    { mul: 1.6, shove: 170, rings: 1, color: '#ff4a3d' },
    { mul: 2.4, shove: 320, rings: 2, color: '#b07cff' },
  ],
  bonus: 2000,           // points for a P once it's all maxed out
};

// BOMB button: a very heavy dumb bomb. It leaves the ship with the ship's own
// velocity, then only gravity acts on it (no air resistance), so it arcs like a
// real drop. It explodes on contact with the ground or anything it hits; damage
// falls off linearly from `mul` x the pulse's at the impact point to 0 at `radius`.
export const BOMB = {
  gravity: 700,          // units/s^2, the same for any mass without air drag
  interval: 0.35,        // shortest gap between drops (stops a double tap wasting a bomb)
  // One entry per power tier (see TIER_UP). knockback: blast impulse on enemy ships at the
  // impact point (units/s). size: how big the bomb and its fireball are drawn.
  tiers: [
    { mul: 3, radius: 160, knockback: 380, size: 1, color: '#ffb347' },
    { mul: 4.5, radius: 195, knockback: 470, size: 1.3, color: '#ff4a3d' },
    { mul: 6.5, radius: 235, knockback: 580, size: 1.65, color: '#b07cff' },
  ],
  bonus: 2000,           // points for a B once it's all maxed out
};

// Pulse, bomb and missile power tiers. With maxAmmo on board, the next pickup moves up a tier and the
// stock drops to `left` (so an upgrade uses up three pickups). Losing a ship costs one tier.
export const TIER_UP = { left: 3, deathLoss: 1, names: ['', 'II', 'III'] };

// Tap SHIELD to raise a bubble that destroys enemy bullets touching it.
// It drains while up and recharges 5x slower than it drains.
// Shield levels come from cyan S pickups (you start at level 1; losing a
// ship costs `deathLoss` of them). Each tier has four levels lasting 3, 5, 8 then 10 s on a
// full meter; the next tier starts over at 3 s but blocks more:
//   cyan   (levels 1-4):  enemy shots
//   purple (levels 5-8):  + bombs and blasts (mortars, tank shells, train missiles)
//   gold   (levels 9-12): + the mothership's beam
//   ruby   (levels 13-16): blocks the same, and spinning orbs smash what comes near (see ORBS)
export const SHIELD = {
  durations: [3, 5, 8, 10], // seconds a full meter lasts, by level within a tier
  colors: ['#7df9ff', '#c77dff', '#ffd23f', '#ff5470', '#2bff86'],
  names: ['CYAN', 'PURPLE', 'GOLD', 'RUBY', 'EMERALD'],
  maxLevel: 20,
  deathLoss: 2,          // levels lost with a ship (a cyan shield loses nothing)
  orbsFrom: 13,          // level the spinning orbs start at
  bonus: 3000,           // points for an S once the shield is maxed
  dropMul: 0.2,          // S drop chance = enemy drop chance x this
  rechargeRatio: 5,      // full recharge takes the duration x this
  alarmBefore: 3,        // an alarm bell rings through the last this-many seconds before a raised shield gives out
  minToActivate: 0.15,   // meter needed to raise it again
  radius: 30,
  wingRadius: 16,        // smaller bubble around each wingman while the shield is up
};

// The ruby shield's spinning orbs: masses on springy tethers that whirl round the ship while
// the bubble is up. A hit does damage by how fast the orb and the target meet.
export const ORBS = {
  count: [2, 3, 4, 5],   // at shield levels 13, 14, 15, 16
  radius: 62,            // of the ring
  speed: 7.5,            // rad/s once spun up
  spinUp: 5,             // how fast the ring opens out
  spring: 900,
  damping: 26,
  r: 8,
  damage: 5,             // at 400 units/s
  again: 0.18,           // seconds before the same orb can hit the same target again
  shove: 260,            // how hard they knock ships away (light ones fly furthest)
};
// The emerald shield's rotor: swept-back laser columns turning round the ship (see rotor.js).
export const ROTOR = {
  columns: [6, 8, 10, 12],    // at shield levels 17, 18, 19, 20
  reach: [96, 106, 116, 126], // from the ship to the tips
  speed: 6.5,            // rad/s once spooled up
  spool: 0.45,           // seconds: how slowly it gathers speed
  runDown: 0.18,         // and how fast it runs down when the shield drops
  sweep: 0.95,           // radians the tips trail behind the roots
  width: 5,              // half width of a column
  burn: 120,             // damage per second while a column is touching something
  fling: 900,            // how hard it drags light ships round with it (units/s²)
  load: 1.6,             // each thing it's cutting slows it by this much (rad/s²)...
  maxDrag: 7,            // ...up to this
};

// Air support from orange "A" pickups: carry them, and press AIR to call in an allied fighter
// that fights at your side by itself for a while.
export const AIR = {
  color: '#ff9a2e',
  max: 2,                // most you can carry
  bonus: 3000,           // points for an A once you carry that many
  time: 20,              // seconds it stays
  hp: 8,                 // enemy rounds it can take before it pulls out early
  thrust: 1500,          // units/s^2
  drag: 3.4,
  hold: 14,              // how firmly it holds its station
  dodge: 700,
  leash: 170,            // furthest above or below you it goes to line up on a target
  turn: 7,               // rad/s its nose can swing
  every: 0.11,           // seconds between shots (two bolts each)
  damage: 1.2,           // per bolt
  boltSpeed: 900,
  missileEvery: 3,       // seconds between pairs of homing missiles
  missile: { damage: 5, speed: 620, thrust: 900, seek: 1500, turn: 7, splash: 0, size: 1, color: '#ffb03b' }, // (see HOMING.tiers)
  dropMul: 0.07,         // A drop chance = enemy drop chance x this
  // An A picked up while carrying `max` moves air support up a tier (a lost ship costs one).
  deathLoss: 1,
  tiers: [
    { color: '#ff9a2e', name: 'FIGHTER ESCORT', about: 'CANNONS AND HOMING MISSILES' },
    { color: '#8ff0ff', name: 'STEALTH LIGHTNING', about: "ENEMIES CAN'T SEE IT, AIM AT IT OR HIT IT" },
    { color: '#cdbcff', name: 'SUPERSONIC BLACKBIRD', about: 'JAM PULSES STALL THEIR ENGINES: THEY FALL AND BURN' },
  ],
  // Tier II: the stealth fighter. Everything it doesn't list is the same as tier I.
  stealth: { time: 24, damage: 2, every: 0.09, missileEvery: 2.2, salvo: 3, bolt: 'red', turn: 9, thrust: 1900 },
  // Tier III: the jammer (see jammer.js).
  jammer: {
    time: 15,            // seconds until it goes home
    speed: 1220,         // HOMING.sound is 1000, so Mach 1.2
    turn: 0.55,          // seconds out of sight between passes
    every: 0.052,        // seconds between pulses: 19 a second, one ship each
    gravity: 780,        // on a ship with no engine
    crash: 14,           // damage a falling ship does to a ground vehicle it lands on
    vehicle: 2.6,        // seconds a ground vehicle's engine is out
    damage: 1.5,         // a pulse into a boss (x4 into a vehicle)
  },
};

// Boss that shows up after every 10th wave from wave 5 (Pizzaborg takes the slots
// in between, apart from the Space Whale's). It can't be destroyed: deplete its hull meter and it retreats,
// returning 10 waves later tougher with new tricks.
export const MOTHERSHIP = {
  baseHp: 260,
  hpPerVisit: 0.6,       // +60% hull per return visit
  size: 0.65,            // the ship is drawn and hit at 65% of its original size
  rx: 150 * 0.65,        // hull half-width / half-height (elliptical hitbox)
  ry: 92 * 0.65,
  trackSpeed: 95,        // how fast it slides vertically to line up the laser
  laserCharge: 1.7,      // seconds of warm-up (telegraphed)
  laserLock: 0.45,       // the aim freezes this long before firing
  laserFire: 1.0,        // beam duration
  laserHalfWidth: 16,
  laserCooldown: [2.6, 3.6],
  swarmInterval: [7, 9.5],
  // Destructible fittings, a top and bottom pair added on each visit (from that
  // visit on) and repaired every time it returns. HP grows per visit like the
  // hull; score is paid for each one destroyed.
  parts: {
    tower: { from: 1, hp: 40, score: 1500 },     // antenna control towers
    turret: { from: 2, hp: 30, score: 1000 },    // aimed spread guns
    launcher: { from: 3, hp: 35, score: 1500 },  // straight rocket salvos
    homing: { from: 4, hp: 45, score: 2000 },    // homing missile launchers
  },
  rocketInterval: 4,     // seconds between rocket salvos
  // Sweeping laser shots: the beam sweeps a cone centred on horizontal. Degrees
  // above AND below horizontal: 10 on the first sweep visit, +5 each visit after.
  sweepFrom: 2,          // first visit with sweeps (the one after wave 15)
  sweepAngle: 10,
  sweepWiden: 5,
  sweepMax: 40,
  retreatBonus: 5000,    // x visit number
};

// Ground vehicles race in from the left, match the scroll speed and jockey
// for position under the player. Bodies ride spring/damper suspension over
// the real terrain profile.
export const VEHICLES = {
  gravity: 1300,         // suspension gravity (units/s^2)
  mortarGravity: 130,    // gravity on lobbed mortar shells (1/4 + doubled flight time = half speed, same arc)
  mortarFlight: [2.3, 2.9], // seconds from launch to airburst
  zone: 0.6,             // vehicles hold, fire and aim only in the screen's right 40% (from 60% across)
  truck: { hp: 16, score: 800, salvo: 3, interval: [2.6, 3.4], aoe: 34, life: 28 },
  tank: { hp: 60, score: 2500, interval: [3.2, 4.2], aim: 1.3, lock: 0.35, shellSpeed: 340, aoe: 58, life: 32,
    range: [0.55, 0.75], restation: [4, 7], // parks at random spots 45%-25% in from the right edge; fires across the whole screen
    // Three tiers. aimMul = targeting speed (turret traverse, and how fast it locks
    // on and fires), shellMul = shell speed, both x the original green tank.
    // `from` = first wave the tier can appear (it's guaranteed on that wave).
    tiers: [
      { name: 'blue-grey', from: 4, aimMul: 0.7, shellMul: 1 },
      { name: 'purple', from: 8, aimMul: 1, shellMul: 1.25 },
      { name: 'blood red', from: 12, aimMul: 1.5, shellMul: 1.5 },
    ] },
  train: { locoHp: 20, moduleHp: 14, score: 3000, moduleScore: 500, modules: 3, interval: [3.8, 5.2], missileSpeed: 100, life: 38 },
  unlock: { truck: 2, tank: 4, train: 6 },  // first wave each type appears (guaranteed)
};

// The sine wave blaster, shared by both pizza bosses.
const BLASTER = {
  eatTime: 2.6,          // eating the cheese
  charge: 1.8,           // first charge, then a shorter recharge between attacks
  recharge: 1.2,
  volleys: 3,            // per attack
  volleyTime: 1.3,
  volleyGap: 0.75,       // the next path is shown during the gap
  rest: 2.2,
  pulseEvery: 0.1,
  pulseSpeed: 300,
  amplitude: 95,
  wavelength: 300,
  drift: 1.2,            // rad/s the wave slides along its path
};

// Pizzaborg: a single neon slice, point first. It has the second boss slot, after wave 10. Its toppings detach and attack as ships
// until none are left; then it eats its cheese (which armoured it until then),
// charges, and fires the sine wave blaster from its tip. Lists are by Mk; the last
// value repeats.
// MechaJelly comes after wave 20. It's fair rather than easy: everything it does is a pattern you can
// learn, and it shows what an EMP does before anything else uses one (see mechajelly.js and emp.js).
export const JELLY = {
  slot: 4,               // the boss slot it takes: one every 5 waves, so 4 is wave 20
  hp: 4200,              // it's so big that everything hits it: this is a minute or so, enough to see all it does and then some
  hpPerVisit: 0.7,
  bonus: 10000,          // x visit
  home: 0.73,            // where it hangs, as a share of the screen width...
  sway: 24,              // ...give or take this much
  level: 0.41,           // the middle of its bob, as a share of the height above the ground
  bob: 46,               // how far it rises and sinks from there
  period: 5.4,           // seconds for one rise and fall
  emp: 5,                // seconds your lasers and missiles are out for
  // Tentacles. near: how close you can get before they charge. warn: seconds until they let go. R: how
  // far the shock wave reaches. again: seconds before they can do it again. shove: how hard it throws you.
  touch: { near: 58, warn: 0.55, R: 165, again: 2.8, shove: 300 },
  // Its songs. Nothing in them is random or aimed: the same rounds on the same beats, every time.
  lead: 0.45,            // seconds the lights come up before a beat
  pause: 1.8,            // seconds between attacks: long enough for the last one's rounds to have gone past
  rings: { beats: 4, every: 0.9, count: 16, speed: 230 },
  lanes: { beats: 6, every: 1, dash: 3, rows: 7, speed: 265 },
  cascade: { shots: 15, every: 0.12, between: 0.45, gap: [6, 7, 8], arc: 0.62, speed: 225 },
  // The flap. half: half the slice it sweeps (radians). most: furthest it aims from level. reach: where
  // it ends, as a share of the screen width. lock: it stops following you this long before it goes.
  flap: { warn: 1.3, lock: 0.7, time: 0.3, back: 0.7, half: 0.15, most: 0.6, reach: 0.1, longest: 760, r: 9 },
  // Jamming. to: where it drifts to for it. swells: how far each one goes, as a share of the widest.
  // time: seconds for each. share: the most of the screen the widest may cover.
  jam: { warn: 1.7, to: 0.52, swells: [0.55, 0.78, 1], time: 1.75, share: 0.55 },
  weight: 330,           // how hard it goes down in the end (units/s^2)
};

export const PIZZABORG = {
  ...BLASTER,
  pulseSpeed: 265,       // it comes early, so its blaster is gentler than the whole pie's
  amplitude: 80,
  volleyGap: 0.95,
  rest: 2.6,
  baseHp: 950,          // enough for two or three rounds of its blaster with the guns you have by wave 10
  hpPerVisit: 0.7,       // +70% per Mk
  bonus: 5000,           // x Mk, for the kill
  toppings: [6, 8, 10, 11],
  airborne: [4, 5, 6, 7],           // most in the air at once
  launchEvery: [1.5, 1.3, 1.1, 1],  // seconds between take-offs
  liftTime: 0.5,         // seconds a topping powers up before it lifts off
  knock: 22,             // damage to the slice that shakes a topping loose early
  grace: 12,             // seconds it waits for the last toppings to be shot down
  aimRate: 0.9,          // rad/s it swings its point toward you
  aimMax: 0.7,           // furthest it tilts from level
  strands: [1, 1, 2, 2], // interleaved sine waves
};

// Pizzaborg Supreme: the whole pie. A random bonus boss that can roll in right after
// a regular boss is beaten. Its Mk follows how far you've got, not how often you've met it.
export const SUPREME = {
  ...BLASTER,
  bonusChance: 1 / 2,    // after each boss battle...
  bonusFrom: 2,          // ...from this one on (never after the very first)
  r: 92,                 // pie radius
  coreR: 27,             // metal core with the eye
  baseHp: 520,
  hpPerVisit: 0.7,
  bonus: 5000,
  toppings: [10, 14, 18, 22],
  airborne: [5, 7, 9, 10],
  launchEvery: [1.3, 1.1, 0.95, 0.8],
  knock: 22,
  grace: 12,
  spin: 0.55,            // rad/s while it still has toppings
  aimMax: 0.35,
  strands: [1, 2, 2, 3],
};

// The Space Whale takes the boss slot after wave 30, and every 30 waves after that.
export const WHALE = {
  every: 6,              // boss slots: one every 5 waves, so 6 is wave 30, 12 is wave 60...
  baseHp: 2600,
  hpPerVisit: 0.7,
  bonus: 15000,          // x visit
  home: 0.66,            // where its head idles, as a share of the screen width
  bend: 0.4,             // most each joint can bend (radians)
  drift: [5, 3.5],       // seconds of calm before it inhales, and before it dives
  mouthR: 62,            // hits this close to the open mouth count weakMul times
  weakMul: 2.5,
  // The current it draws in carries you at `far` (plus up to `near` close by); your ship does 425.
  inhale: { open: 0.9, time: 3.4, aim: 0.5, turn: 0.55, far: 95, near: 150, rounds: 5, bombs: 14 }, // the last two: how hard shots and your bombs are dragged in
  spout: { warn: 0.7, time: 2.2, drops: 26, perVisit: 10, vx: [-430, 90], vy: [330, 530], gravity: 380 },
  diveSpeed: 360,
  breach: { warn: 1.6, leaps: 1, vx: 235, vy: 790, gravity: 760 }, // one more leap each visit
  // Gun barnacles, [joint, side]: 1 on its back, -1 on its belly.
  barnacle: { hp: 26, score: 1000, every: 1.15, speed: 175, at: [[1.7, 1], [4, 1], [5.4, 1], [8, 1], [5.2, -1]] },
  sinkTime: 3.8,
  sinkGravity: 420,
};

// The Almighty Lobster of the Cosmic Void takes the boss slot after wave 40, and every 40 waves
// after that. Nine sections, each with its own shell and, under it, its own soft core.
export const LOBSTER = {
  every: 8,              // boss slots: one every 5 waves, so 8 is wave 40, 16 is wave 80...
  size: 1.35,
  home: 0.75,            // where the middle of its body idles, as a share of the screen width
  bonus: 20000,          // x visit
  hpPerVisit: 0.7,
  coreMul: 2,            // hits on a bare core count double
  splash: 0.2,           // how much of a blast reaches each of the other sections it touches
  // [shell, core] health.
  hp: { claw: [300, 260], head: [340, 310], body: [440, 390], tail: [270, 235], fan: [250, 210] },
  score: { shell: 1500, core: 2500 },
  calm: 1.5,             // seconds between attacks; they come up to `rage` times faster as it loses sections
  rage: 1.6,
  lunge: 190,            // how far its body can throw itself forward behind a claw
  jab: { warn: 0.85, lock: 0.32, strike: 0.2, hold: 0.22, back: 0.6 },
  swipe: { warn: 1.05, time: 0.52, back: 0.7, arc: [1.05, -0.95] }, // radians above and below straight ahead
  // Nebula mist: puffs whipped off the whiskers that glow, drift and fade.
  mist: { warn: 0.7, time: 2.3, puffs: 11, perVisit: 3, max: 18, size: [44, 68], hit: 0.6, form: 0.7, life: [5, 6.6], fade: 0.9, drag: 1.5, wind: -78, swirl: 34 },
  // Energy eggs: float out, slow down in the void and burst. Always `gap` apart.
  eggs: { warn: 1, count: 6, perVisit: 1, least: 3, hp: 3, drag: 1.7, drift: -22, fuse: [2.3, 3.3], blast: 58, gap: 170, color: '#ffc24a' },
  drones: { warn: 0.7, launch: [2, 3, 3, 4], airborne: [4, 5, 6, 7], gap: 0.28 },
  voidTime: 4.2,         // the collapse once it's beaten
  voidPull: 5.2e6,
};

// Titan: a miniboss robot, a humanoid torso on tank treads. It shows up once in
// each stretch between two mothership battles (on one of the middle waves), in a
// new colour each time: aqua green, blue, orange, then red (its final form).
// Shooting it knocks its arm pieces off one at a time (hand, forearm, bicep of
// one arm, then the other); with only the torso left it self-destructs.
export const ROBOT = {
  colors: ['#2ee6b8', '#3d8bff', '#ff9a2e', '#ff3b3b'],
  names: ['AQUA', 'BLUE', 'ORANGE', 'RED'],
  hp: { hand: 40, forearm: 32, bicep: 32 }, // per piece, x difficulty HP x hpMul
  hpMul: [1, 1.25, 1.5, 1.8],
  weakMul: 1.5,          // direct hits on the piece that's about to come off do this much more
  aimRate: [1.6, 2.0, 2.5, 3.2], // rad/s the arms can swing (by colour)
  fireRate: [1, 1.15, 1.3, 1.5],
  burst: [3, 4, 5, 6],   // left (blaster) hand: needles per burst
  spread: [3, 3, 5, 5],  // right (plasma) hand: rounds per spread
  blasterInterval: [2.2, 3.0],
  plasmaInterval: [2.6, 3.4],
  blasterSpeed: 430,
  plasmaSpeed: 200,
  charge: 0.4,           // the hand glows this long before it fires
  rage: 1.4,             // fire-rate boost for the remaining hand once an arm is gone
  pieceScore: 500,       // x (colour + 1) per piece knocked off
  score: 5000,           // x (colour + 1) for the kill
  destructTime: 5,       // self-destruct countdown (seconds)
  blastRadius: 190,
  ringEvery: 0.7,        // seconds between bullet rings during the countdown
};

// Afterburner from T pickups: tap THROTTLE to run past a swarm (see throttle.js).
export const THROTTLE = {
  color: '#5a8cff',
  from: 30,              // first wave a T can drop in: before that it's more trouble than it's worth
  times: [2.5, 3.5, 4.5, 6], // seconds a full burn lasts, by level
  recharge: 5,           // a full recharge takes the burn time x this (the same as the shield)
  least: 0.25,           // meter needed to light it again
  speed: 950,            // added to the usual cruise (170): Mach 1.12
  spool: 3.2,            // how fast it gets there
  coast: 3,              // and how fast it slows back down
  surge: 90,             // how hard it pushes the ship toward the right of the screen
  deathLoss: 1,          // levels lost with a ship
  bonus: 2000,           // points for a T once maxed
  dropMul: 0.1,          // T drop chance = enemy drop chance x this
  bigDrop: 0.2,          // from flagships and tanks
  bossDrop: 0.5,         // from beaten bosses and the Titan
};

// The 5th Dimensional Eel takes the boss slot after wave 50, and every 50 waves after that. It's
// in several moments and places at once (see eel.js).
export const EEL = {
  every: 10,             // boss slots: one every 5 waves, so 10 is wave 50, 20 is wave 100...
  hp: 4600,
  hpPerVisit: 0.7,
  bonus: 25000,          // x visit
  headMul: 2,            // hits on the head count double
  speed: 430,            // how fast it slithers, on average...
  stutter: 0.68,         // ...its own time runs this much faster and slower than ours
  beat: 1.55,            // seconds for one such surge
  rage: 1.22,            // how much faster its time runs by the end
  warn: 1,               // seconds a rip is open before it comes out of it
  lead: 0.6,             // how far ahead its future self shows
  echoes: 6,             // past selves trailing it
  lag: 0.105,            // seconds between them
  again: 1.9,            // a deja vu strike follows this long after the first pass
  chrono: { warn: 0.65, count: 11, perVisit: 2, reach: 430, go: 1.25, hold: 0.6, back: 1.15 },
  // The singularity it coils round: it drags you in faster than you can fly, close up.
  hole: { r: 30, form: 1.9, ramp: 2.9, far: 140, near: 540, range: 250, ring: 116, turns: 1.55, escape: 1000 },
  plain: { hp: 170, speed: 95 }, // what a NUKE leaves of it
};

// The Crystal Golem: a wild card that fights everyone, you and the enemy alike (see golem.js).
export const GOLEM = {
  gap: [60, 120],        // seconds between visits: at least the first, plus a random wait averaging the second
  looks: ['yellow'],     // 'yellow', 'blue' (with aqua and pink) or both: it picks one each visit
  hp: 85,                // x difficulty HP
  score: 3000,
  life: [20, 27],        // seconds before it loses interest and sprints off
  run: 340,              // how fast it closes on somebody (screen speed)
  grip: 2400,            // how hard its feet can stop and turn it
  you: 0.3,              // chance its next victim is you (the rest share what's left)
  leap: 0.62,            // chance it leaps at something in the air (or else it stands and throws)
  windup: 0.3,           // seconds it crouches first
  gravity: 1150,
  highest: 215,          // the most a leap lifts it: the top of the sky is out of its reach
  leapSpeed: 470,
  punch: 5,              // damage of a blow (x difficulty HP)
  again: 0.16,           // seconds before it can hit the same one again
  volley: [0.7, 1.1],    // seconds it stands there throwing
  every: 0.13,           // seconds between shards from each arm
  spread: 1.05,          // how wild its aim is (radians either way)
  mania: [0.9, 1.9],     // seconds between shards thrown on the run
  slam: 6,               // shards knocked up when it lands
  shard: 3,              // damage of a shard to anyone but you (x difficulty HP)
  speed: [260, 390],
  fall: 190,             // shards are heavy (units/s^2)
  recoil: 26,
  most: 30,              // its shards in the air at once
};

// Shock waves through the planet's air (see air.js).
export const AIR_SHOCK = {
  least: 34,             // explosions smaller than this don't raise a wave
  most: 9,               // waves at once
  range: 7,              // a wave is over at this many times its size
  dusty: 60,             // waves this big also stir the smoke and sparks
  heavy: 0.055,          // seconds a small ship takes to be carried along by the wind (bigger things take longer)
  echo: 0.65,            // strength of the reflection off the ground
  inward: 0.55,          // implosions close at this much of their Mach number, slow enough to see
  player: 0.3,           // your ship feels this much of it...
  playerMost: 70,        // ...and never more than this (units/s)
};

// MISSILE button: a salvo of homing missiles. The ammo and the power tiers are exactly PULSE's: a
// round per press, H pickups to restock, and a tier up for an H you have no room for.
export const HOMING = {
  salvo: 5,              // missiles in a round
  interval: 0.35,        // shortest gap between rounds (stops a double tap wasting one)
  // One entry per power tier (see TIER_UP). speed: top speed. thrust: how fast they get there
  // from launch. seek: the homing radius, how far off they can pick up a target. turn: how hard
  // they steer (radians/s). splash: radius that takes half the damage as well.
  tiers: [
    { damage: 14, speed: 720, thrust: 1300, seek: 340, turn: 10, splash: 50, size: 1, color: '#ff7b3a' },
    { damage: 26, speed: 980, thrust: 2300, seek: 560, turn: 16, splash: 80, size: 1.25, color: '#ff4a3d' },
    { damage: 45, speed: 1750, thrust: 4600, seek: 1500, turn: 30, splash: 115, size: 1.5, color: '#b07cff' },
  ],
  look: 0.05,            // seconds between looks round for a target while they haven't got one
  sound: 1000,           // the speed of sound: only the top tier gets past it
  shock: 110,            // its shock wave is felt this far out to the side...
  shove: 340,            // ...and pushes a light ship aside this fast up close (it weakens with distance)
  life: 4,
  bonus: 2000,           // points for an H once it's all maxed out
};

export const CONTROLS = {
  stickRadius: 62,       // logical units the knob can travel
  deadZone: 0.08,
  curve: 1.15,           // >1 gives finer control near the center
};

// Shared high scores. `url` is the address of a Firebase Realtime Database that uses the
// rules in firebase-rules.json (see the README). It isn't a secret. While it's empty,
// scores are kept on the player's own device and sent once an address is added.
export const LEADERBOARD = { url: 'https://swarmbreaker-leaderboard-default-rtdb.firebaseio.com' };

// Asteroids that fall across the battlefield now and then and hit anything in the way.
export const ROCKS = {
  from: 2,               // first wave with them
  every: [17, 28],       // seconds between falls
  pairFrom: 12,          // from this wave on, sometimes two at once
  pairChance: 0.35,
  r: [17, 31],
  fall: [130, 210],      // speed on the way in; gravity adds to it
  gravity: 70,
  warn: 1,               // seconds the marker flashes at the top edge first
  toughness: 40,         // HP = radius squared / this
  splitAbove: 17,        // bigger ones break into pieces, the rest crumble
  damage: 5,             // per unit of mass per 100 units/s (mass 1 = radius 20)
  stops: new Set(['orb', 'big', 'needle', 'missile', 'rocket', 'dud', 'blaster', 'ball', 'fission', 'cheese', 'cheesebit', 'spray', 'crystal', 'chrono']),
};

// Heavy wreckage. Big enemies throw chunks of hull when they blow up, and a chunk that
// meets a ground vehicle hits it with its real momentum: the damage grows with the chunk's
// mass and the speed they meet at, and both are thrown back by the same impulse.
export const DEBRIS = {
  damage: 4,             // per unit of mass per 100 units/s of closing speed
  minSpeed: 90,          // gentler contact than this does nothing
  bounce: 0.35,
  breakAt: 1.1,          // mass x closing speed / 100 that shatters a chunk
  vehicleMass: { dog: 1.8, truck: 4, tank: 14, train: 20, robot: 16, golem: 8 },
  max: 70,               // most pieces lying around at once
};

// Hover tanks: three species in five strength tiers (lists run aqua, green, orange, red, gold).
export const HOVER = {
  colors: ['#2ee6d0', '#4be04b', '#ff9a2e', '#ff3b3b', '#ffd23f'],
  // First wave of each species (guaranteed). A stronger tier arrives every `tierEvery`
  // waves after that, also guaranteed; other waves roll `chance` per species.
  debut: { hammerhead: 3, quaker: 7, shredder: 9 },
  tierEvery: 5,
  chance: 0.45,
  most: [[1, 1], [10, 2], [20, 3]], // [from wave, most hover tanks in a wave]
  replaces: 4,           // ordinary ships each one takes the place of, +1 per tier
  r: 30,                 // size with armour on
  coreSize: 0.6,         // size of the bare core
  armourShare: 0.4,      // the armour comes off once this much of its HP is gone
  coreMass: 0.5,         // mass without the armour (same thrust, so it moves quicker)
  coreSpeed: 1.35,
  thrust: 230,
  life: 40,              // seconds before it pulls out
  maxArea: 2,            // most shock wave / spinning laser attacks at once
  hpMul: [1, 1.5, 2.1, 2.8, 3.6],
  score: 800,            // x (tier + 1)
  drop: [0.3, 0.35, 0.4, 0.45, 0.5],
  hammerhead: { hp: 24, move: 120, every: [2.6, 2.2, 1.9, 1.6, 1.3], charge: 0.5, lock: 0.12, turn: [1.6, 1.9, 2.2, 2.6, 3], speed: [340, 370, 400, 430, 460], recoil: 110 },
  // `reach` is the safe distance, `waves` how many it sends, `gap` seconds apart.
  quaker: { hp: 30, move: 110, every: [4, 3.7, 3.4, 3.1, 2.8], charge: 1.1, reach: [125, 140, 155, 170, 185], waves: [1, 1, 2, 2, 3], gap: 0.6, speed: 230, width: 7 },
  shredder: { hp: 28, move: 105, every: [4, 3.8, 3.6, 3.4, 3.2], charge: 1.3, reach: [115, 128, 141, 154, 167], beams: [2, 3, 3, 4, 5], live: [3, 3.3, 3.6, 3.9, 4.2], spin: [1.3, 1.4, 1.6, 1.7, 1.8], spool: 1.6, width: 6 },
};

// Packs of robot dogs with gun turrets on their backs (see dogs.js). Colours, HP steps and the
// waves each colour appears on are the Titan's (ROBOT). Lists are per colour.
export const DOGS = {
  size: [[5, 2], [9, 3], [14, 4], [20, 5], [30, 6]], // [from wave, dogs in the pack]
  chance: 0.45,          // of a pack joining a wave (each new size and colour is guaranteed once)
  replaces: 2,           // ordinary ships each dog takes the place of
  hp: 26,                // x difficulty HP x ROBOT.hpMul
  mass: 1.4,             // of a wreck, when it bowls into something (see DEBRIS)
  score: 400,            // x (colour + 1)
  packBonus: 300,        // x dogs x (colour + 1), for the whole pack
  packDrop: 0.35,        // chance the last one leaves a U or a W
  life: 42,              // seconds before they sprint off ahead
  charge: 430,           // ground speed they sprint in at, toward you
  grip: 1150,            // how hard their paws can brake and turn them round (units/s^2)
  beat: 0.24,            // of a stride between the back legs pushing off and the front ones
  spring: [6, 9],        // how far each pair of legs pushes off and tucks up, at your speed and flat out
  gyro: [500, 30],       // how firmly it levels its back, and how well that's damped
  spacing: 82,
  guns: [1, 1, 2, 2, 2, 3], // most turrets firing at once, by dogs left
  aim: [0.55, 0.5, 0.45, 0.4], // the laser sight shows this long before a burst
  lock: 0.15,            // and holds still for the last bit
  turn: [2.4, 2.8, 3.3, 4],
  burst: [3, 3, 4, 5],
  gap: 0.085,
  speed: [300, 320, 340, 360],
  every: [2.2, 3.2],
  jitter: 0.02,
  recoil: 14,
};

// Space force platoon: troopers on jetpacks with automatic blaster rifles and grenades. They
// come alone at first, then in pairs, then trios, and every so often a full squad of five
// shows up as a miniboss.
export const PLATOON = {
  color: '#ff5d4d',
  size: [[4, 1], [8, 2], [12, 3]], // [from wave, troopers in the squad]
  chance: 0.6,           // of a squad joining a wave (each new size is guaranteed once)
  replaces: 3,           // ordinary ships each trooper takes the place of
  boss: { from: 16, every: 10, count: 5, hpMul: 4.5, leaderMul: 1.5, bonus: 5000, life: 100, volley: [9, 12] },
  hp: 18,
  score: 500,
  drop: 0.15,
  life: 40,              // seconds before they pull out
  // Flight: the pack only pushes along the body, so they have to lean to go anywhere.
  gravity: 420,
  thrust: 1050,
  speed: 190,
  maxLean: 0.8,          // radians
  regroup: 2.2,          // seconds between moves; half the squad moves while the rest cover it
  guns: [1, 1, 2, 2, 2], // most rifles firing at once, by squad size
  rifle: { aim: 0.5, lock: 0.16, turn: 3, shots: 5, gap: 0.095, speed: 330, climb: 0.022, jitter: 0.012, push: 16, every: [1.5, 2.5] },
  grenade: { windup: 0.5, every: [[5, 7], [4.5, 6], [4, 5.5], [4, 5.5], [3.5, 5]], flight: 1.5, gravity: 520, blast: 50, hp: 1, damage: 10, scatter: 35 },
  volleyGap: 150,        // the squad's grenade volley lands this far apart, so there's always a way out
};

// Swarm size: every swarm starts `startCut` ships below its rolled size at wave 1 and
// gains `perWave` ships each wave after that (wave 10 = 9 more than wave 1).
export const SWARM_GROWTH = { startCut: 2, perWave: 1, maxSize: 40 };

// Bullet density control: as enemy bullets pile up on screen, every enemy, vehicle
// and the mothership holds its fire, so there's always a way through. Fire runs at
// full rate up to `calm` bullets, slows linearly, and no new attacks start at `max`.
// Bullets within `nearR` of your ship count `nearWeight` extra, so crowding around you
// throttles fire even when the rest of the screen is quiet.
export const BULLET_DENSITY = { calm: 50, max: 120, nearR: 160, nearWeight: 2 };
export const ENEMY_BULLET_CAP = 220;  // hard backstop
export const EXTRA_LIFE_EVERY = 75000;
// Every chance of a U (weapon upgrade) pickup is scaled by this: 0.35 = 35% of the original rate.
export const U_DROP_RATE = 0.35;
export const CHAIN_WINDOW = 1.4;
