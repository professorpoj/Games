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
  speed: 340,            // max speed (units/s)
  response: 30,          // analog stick velocity smoothing rate (higher = snappier)
  responseDigital: 22,   // keyboard velocity smoothing rate
  hitRadius: 4,          // tiny, precise hitbox
  fireInterval: 1 / 12,
  bulletSpeed: 960,
  invulnTime: 2.5,
  respawnDelay: 1.3,
  startLives: 3,
  startPulses: 2,        // pulse rounds (P pickups add one)
  startBombs: 3,         // dumb bombs (B pickups add one)
  maxAmmo: 5,            // most pulses / bombs you can carry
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
// 5-7   = beams turn orange (1x) one at a time
// 8-10  = beams turn red (1.5x) one at a time
// 11-12 = two beams become neon lasers (2x, continuous)
// 13    = bombs; 14-16 = faster bombs. After that Ws give points.
// A W always upgrades the weaker wingman (rebuilding a lost one first);
// when they're equal, upgrades alternate between them.
export const WINGMAN = {
  maxRounds: 3,          // levels 1-3: beams per shot
  mul: [0.5, 0.8, 1, 1.5], // beam damage by tier: green, blue, orange, red (x the ship's original blue)
  laserMul: 2,           // wingman neon laser: 2x the beam's damage rate, continuous
  beamOrder: [1, 0, 2],  // colour upgrade order: centre beam, then top, then bottom
  laserBeams: [0, 2],    // the two outer beams become lasers
  bombLevel: 13,         // bombs unlock after both lasers
  maxLevel: 16,          // per wingman; once both are maxed, Ws give points
  hitRadius: 5,          // wingmen can be shot down or rammed, like your ship
  hitLevelLoss: 3,       // levels a wingman loses when hit or when your ship dies (lost below level 1)
  spawnInvuln: 1.5,      // brief protection when a wingman (re)joins
  offsetX: -14,
  offsetY: 36,
  follow: 16,            // how tightly they trail the ship (higher = stiffer)
  bulletDamage: 1,       // base beam damage (before the tier multiplier)
  bombDamage: 3,
  bombRadius: 60,
  bombSpeed: 520,
  bombIntervalMax: 1.5,  // seconds between bombs at the bomb level
  bombIntervalMin: 0.6,  // at max level
  dropMul: 0.25,         // W drop chance = enemy drop chance x this
  bombCrowd: 7,          // wingmen launch their bombs while MORE than this many enemies are on screen
};

// NUKE: a defeated boss (mothership driven off, Titan destroyed) drops an N one
// time in two. Hold NUKE to drop it: it annihilates the whole wave, any boss
// included, with no score and no pickups, and you move on to the next wave. The
// price: every wingman and upgrade you had (weapon power, homing missiles,
// shield level). Lives, score, pulses and bombs are kept.
export const NUKE = {
  dropChance: 1 / 2,
  max: 1,                // you can carry one at a time
  hold: 0.6,             // seconds NUKE must be held before it drops (no accidents)
  fuse: 1.6,             // airbursts after this long if it hasn't hit the ground
  bonus: 5000,           // points for an N while already carrying one
};

// PULSE button: a shockwave that sweeps the whole screen, hitting every enemy once.
export const PULSE = { damage: 14, vehicleDamage: 14, bossDamage: 20 };

// BOMB button: a very heavy dumb bomb. It leaves the ship with the ship's own
// velocity, then only gravity acts on it (no air resistance), so it arcs like a
// real drop. It explodes on contact with the ground or anything it hits; damage
// falls off linearly from `mul` x the pulse's at the impact point to 0 at `radius`.
export const BOMB = {
  gravity: 700,          // units/s^2, the same for any mass without air drag
  mul: 3,
  radius: 160,
  interval: 0.35,        // shortest gap between drops (stops a double tap wasting a bomb)
  knockback: 380,        // blast impulse on enemy ships at the impact point (units/s)
};

// Tap SHIELD to raise a bubble that destroys enemy bullets touching it.
// It drains while up and recharges 5x slower than it drains.
// Shield levels come from cyan S pickups (you start at level 1 and keep your level
// when you lose a ship). Each tier has four levels lasting 3, 5, 8 then 10 s on a
// full meter; the next tier starts over at 3 s but blocks more:
//   cyan   (levels 1-4):  enemy shots
//   purple (levels 5-8):  + bombs and blasts (mortars, tank shells, train missiles)
//   gold   (levels 9-12): + the mothership's beam
export const SHIELD = {
  durations: [3, 5, 8, 10], // seconds a full meter lasts, by level within a tier
  colors: ['#7df9ff', '#c77dff', '#ffd23f'],
  names: ['CYAN', 'PURPLE', 'GOLD'],
  maxLevel: 12,
  bonus: 3000,           // points for an S once the shield is maxed
  dropMul: 0.2,          // S drop chance = enemy drop chance x this
  rechargeRatio: 5,      // full recharge takes the duration x this
  alarmBefore: 3,        // an alarm bell rings through the last this-many seconds before a raised shield gives out
  minToActivate: 0.15,   // meter needed to raise it again
  radius: 30,
  wingRadius: 16,        // smaller bubble around each wingman while the shield is up
};

// Boss that shows up after every 10th wave from wave 5 (Pizzaborg takes the slots
// in between). It can't be destroyed: deplete its hull meter and it retreats,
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

// Pizzaborg: a single neon slice, point first. It takes every other boss slot (after
// waves 10, 20, 30...) with its own Mk count. Its toppings detach and attack as ships
// until none are left; then it eats its cheese (which armoured it until then),
// charges, and fires the sine wave blaster from its tip. Lists are by Mk; the last
// value repeats.
export const PIZZABORG = {
  ...BLASTER,
  baseHp: 420,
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

// Homing missiles from the very rare orange "H" pickup (one per mothership
// defeated). Each H adds a missile to the salvo, up to 5. Fired with the
// MISSILE button; each missile chases the nearest enemy.
export const HOMING = {
  max: 5,
  cooldown: 1.6,         // seconds between salvos
  damage: 5,
  speed: 620,            // top speed (they launch slower and accelerate)
  turn: 7,               // turn rate, radians/s
  life: 4,
  bonus: 5000,           // points for an H once maxed
  dropChance: 0.001,     // any destroyed enemy (or vehicle / train car) has a 0.1% chance to drop an H
};

export const CONTROLS = {
  stickRadius: 62,       // logical units the knob can travel
  deadZone: 0.08,
  curve: 1.15,           // >1 gives finer control near the center
  dragSensitivity: 1.3,  // touch-drag mode: ship units moved per finger unit
};

// Shared high scores. `url` is the address of a Firebase Realtime Database that uses the
// rules in firebase-rules.json (see the README). It isn't a secret. While it's empty,
// scores are kept on the player's own device and sent once an address is added.
export const LEADERBOARD = { url: '' };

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
