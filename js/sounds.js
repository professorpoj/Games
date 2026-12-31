// The sound bank: one entry per thing that makes a sound of its own, so you can tell by ear what's
// firing at you, what just blew up and what you picked up. (The older sounds are in audio.js, and
// anything that runs continuously, engines and servos, is in engines.js.)
//
// name: [gap, play(s, arg)] where `gap` is the shortest time between two of them in seconds, `s` is
// the Sfx (tone, noise and swell) and `arg` picks a variation. Everything is short: no drones.
import { rand } from './utils.js';

/** Notes one after another: [frequency, when, length]. */
const tune = (s, type, vol, notes) => notes.forEach(([f, at, len]) => s.tone(type, f, f * 0.995, len, vol, at));
const clicks = (s, vol, f, times) => times.forEach((at) => s.tone('square', f, f * 0.5, 0.02, vol, at));
const semis = (n) => 2 ** (n / 12);

/** The same instrument, `k` times as loud. */
const louder = (s, k) => ({
  tone: (type, f0, f1, dur, vol, at) => s.tone(type, f0, f1, dur, vol * k, at),
  noise: (dur, vol, ...rest) => s.noise(dur, vol * k, ...rest),
  swell: (dur, vol, ...rest) => s.swell(dur, vol * k, ...rest),
  scrape: (dur, vol, ...rest) => s.scrape(dur, vol * k, ...rest),
});

/**
 * A piece of wreckage coming down: low random noise as it lands, then metal grinding on the ground.
 * `k`: how hard (about 0.2 to 1.4). No tones in it, so it never pings.
 */
const thud = (s, k, at = 0) => s.noise(rand(0.16, 0.24) + 0.14 * k, 0.75 + 0.75 * k, rand(190, 300), 45, at);
const scrap = (s, k, at = 0) => {
  thud(s, k, at);
  s.scrape(rand(0.1, 0.18) + 0.14 * k, 0.1 + 0.12 * k, rand(220, 320) - 30 * k, at + rand(0.004, 0.03));
};

/** The boom every ship makes; each kind adds something of its own on top (see `pop`). */
const boom = (s, k = 1) => {
  s.noise(0.3 * k, 0.15, 1800, 200);
  s.tone('sine', 170 / k, 42, 0.28 * k, 0.12);
};

// What each kind of ship adds as it blows up.
const DEATHS = {
  drone: (s) => s.tone('square', 900, 170, 0.12, 0.03),
  darter: (s) => s.tone('sawtooth', 1700, 130, 0.24, 0.05),                                  // the engine running away
  spinner: (s) => [0, 1, 2, 3].forEach((i) => s.tone('triangle', 1050 - i * 190, 520 - i * 90, 0.1, 0.07, i * 0.06)), // spinning down
  sniper: (s) => [2900, 2300, 3500].forEach((f, i) => s.tone('sine', f, f * 0.55, 0.16, 0.035, i * 0.03)),            // the lens going
  bouncer: (s) => [0, 0.13, 0.22, 0.28].forEach((at, i) => s.tone('sine', 250 + i * 70, 560 + i * 90, 0.09, 0.1, at)), // its last ball
  splitter: (s) => [0.08, 0.17].forEach((at) => { s.noise(0.12, 0.13, 3400, 500, at); s.tone('triangle', 640, 200, 0.1, 0.07, at); }),
  graviton: (s) => { s.swell(0.3, 0.12, 300, 3600); s.tone('sine', 560, 60, 0.45, 0.13, 0.26); },                     // in, then out
  flail: (s) => clicks(s, 0.05, 2300, [0.05, 0.09, 0.14, 0.2, 0.25, 0.33]),                  // the chain coming down
  deflector: (s) => [3100, 4200, 2600, 3700, 5100].forEach((f, i) => s.tone('sine', f, f * 0.9, 0.2, 0.03, 0.02 + i * 0.035)), // a mirror breaking
  bulwark: (s) => {
    s.noise(0.9, 0.35, 1400, 60);
    s.tone('sine', 90, 25, 0.8, 0.3);
    s.tone('sawtooth', 420, 95, 0.9, 0.05, 0.1); // the hull folding
    for (const at of [0.2, 0.38, 0.62]) scrap(s, 0.9, at);
  },
  trooper: (s) => s.tone('sawtooth', 640, 190, 0.3, 0.045, 0.02),                              // pack failing
  hover: (s) => { s.tone('sawtooth', 300, 40, 0.8, 0.08); for (let i = 0; i < 4; i++) scrap(s, 0.25, 0.12 + i * 0.09); }, // skirts and plate
  shell: (s) => clicks(s, 0.07, 1500, [0, 0.025, 0.06, 0.08]),                               // the lobster's brood
  topping: (s) => { s.noise(0.16, 0.14, 1300, 160); s.tone('sine', 520, 150, 0.14, 0.08); }, // splat
};
const KIN = {
  pepperoni: 'topping', olive: 'topping', mushroom: 'topping', pepper: 'topping', onion: 'topping', anchovy: 'topping', basil: 'topping',
  pepperoniShip: 'topping', oliveShip: 'topping', mushroomShip: 'topping', pepperShip: 'topping',
  hammerhead: 'hover', quaker: 'hover', shredder: 'hover',
  voidBarnacle: 'shell', voidKrill: 'shell', voidSponge: 'shell',
};

// A tarantella, for the Pizzaborgs.
const TARANTELLA = [[659, 0, 0.11], [698, 0.12, 0.11], [659, 0.24, 0.11], [523, 0.36, 0.11], [587, 0.48, 0.11], [523, 0.6, 0.11], [494, 0.72, 0.11], [440, 0.84, 0.34]];

// How each boss announces itself.
const ARRIVALS = {
  MOTHERSHIP: (s) => s.play('alarm'), // the classic: three falling beeps
  WHALE(s) { // sonar, and what comes back
    for (const at of [0, 0.95]) {
      s.tone('sine', 1320, 1290, 0.55, 0.12, at);
      s.tone('sine', 1310, 1280, 0.4, 0.045, at + 0.34);
    }
  },
  LOBSTER(s) { // claws, over a war drum
    for (const at of [0, 0.42, 0.84, 1.05, 1.26]) {
      s.tone('sine', 150, 48, 0.28, 0.26, at);
      s.tone('triangle', 320, 120, 0.12, 0.1, at);
      s.noise(0.04, 0.26, 8000, 2500, at + 0.02);
    }
  },
  EEL(s) { // time running the wrong way: every note swells up and stops dead
    [392, 370, 494, 466, 622].forEach((f, i) => {
      s.swell(0.34, 0.1, f, f * 3, i * 0.34, 0.95);
      s.tone('triangle', f * 0.25, f, 0.34, 0.05, i * 0.34);
    });
  },
  MECHAJELLY(s) { // something very big coming up from a long way down
    for (const [at, f] of [[0, 82], [0.75, 98], [1.5, 123]]) {
      s.tone('sine', f, f * 1.5, 0.8, 0.24, at);
      s.tone('triangle', f * 2, f * 3, 0.7, 0.05, at + 0.05);
      s.swell(0.8, 0.12, 240, 1100, at, 0.6);
    }
    for (let i = 0; i < 9; i++) s.tone('sine', 420 + (i % 3) * 130, 780 + (i % 3) * 170, 0.07, 0.035, 0.3 + i * 0.22);
  },
  PIZZABORG(s) { // the bell over the shop door
    for (const [f, at] of [[1319, 0], [1047, 0.2]]) {
      s.tone('triangle', f, f, 0.4, 0.09, at);
      s.tone('sine', f * 2.76, f * 2.7, 0.2, 0.025, at);
    }
    tune(s, 'triangle', 0.1, TARANTELLA.map(([f, at, len]) => [f, at + 0.62, len]));
    tune(s, 'sawtooth', 0.022, TARANTELLA.map(([f, at, len]) => [f / 2, at + 0.62, len]));
  },
  SUPREME(s) { // the oven's done, and here comes the whole band
    for (const at of [0, 0.14, 0.28]) s.tone('sine', 2093, 2080, 0.16, 0.08, at);
    for (const [k, type, vol] of [[1.335, 'triangle', 0.09], [1.682, 'triangle', 0.055], [0.667, 'sawtooth', 0.028]]) tune(s, type, vol, TARANTELLA.map(([f, at, len]) => [f * k, at * 0.8 + 0.5, len]));
  },
  MECHACHIMERA(s) { // temple horns, a long way down, and stone moving
    for (const [at, k, len] of [[0.2, 1, 1.5], [1.9, 1.122, 1.3], [3.3, 0.749, 2.6]]) {
      [55, 82.4, 110, 164.8].forEach((f, i) => s.tone('sawtooth', f * k, f * k * 0.985, len, i > 2 ? 0.04 : 0.085, at + i * 0.02));
      s.noise(len, 0.07, 700, 110, at);
    }
    for (const at of [0, 0.85, 1.7, 2.55, 3.2]) { s.tone('sine', 92, 30, 0.5, 0.26, at); s.noise(0.2, 0.12, 900, 90, at); }
  },
  TITAN(s) { // footsteps, then it powers up
    for (const at of [0, 0.5, 1]) {
      s.tone('sine', 130, 34, 0.32, 0.3, at);
      s.noise(0.12, 0.2, 2600, 250, at);
      s.tone('triangle', 540, 410, 0.2, 0.07, at + 0.02);
    }
    s.tone('sawtooth', 90, 760, 0.8, 0.07, 1.35);
    s.tone('square', 180, 1520, 0.8, 0.02, 1.35);
  },
  PLATOON(s) { // a bugle
    tune(s, 'sawtooth', 0.05, [[392, 0, 0.12], [392, 0.16, 0.1], [523, 0.28, 0.2], [392, 0.52, 0.12], [523, 0.66, 0.12], [659, 0.8, 0.45]]);
    tune(s, 'triangle', 0.08, [[392, 0, 0.12], [392, 0.16, 0.1], [523, 0.28, 0.2], [392, 0.52, 0.12], [523, 0.66, 0.12], [659, 0.8, 0.45]]);
  },
};

// Each pickup has its own little phrase.
const PICKUPS = {
  U: (s) => [392, 587, 784].forEach((f, i) => { s.tone('sawtooth', f, f * 1.02, 0.14, 0.05, i * 0.05); s.tone('sine', f * 2, f * 2, 0.12, 0.06, i * 0.05); }), // a power chord
  S: (s) => [1047, 1397, 1760, 2349].forEach((f, i) => s.tone('sine', f, f * 1.03, 0.2, 0.06, i * 0.035)),                    // glass shimmering
  P: (s) => { s.tone('sine', 260, 1040, 0.22, 0.15); s.tone('sine', 1040, 520, 0.14, 0.07, 0.2); },                          // a bubble
  B: (s) => { s.tone('triangle', 330, 150, 0.1, 0.17); s.noise(0.05, 0.15, 3500, 900); s.tone('square', 520, 500, 0.05, 0.05, 0.1); }, // clunk, latched
  H: (s) => [0, 0.08, 0.16].forEach((at, i) => s.tone('square', 1400 + (i > 1 ? 500 : 0), 1400 + (i > 1 ? 500 : 0), i > 1 ? 0.13 : 0.04, 0.04, at)), // seeker locking on
  W: (s) => { s.tone('triangle', 660, 880, 0.12, 0.11); s.tone('triangle', 880, 1320, 0.16, 0.11, 0.13); s.noise(0.04, 0.05, 6000, 3000, 0.3); },      // "right beside you"
  R: (s) => { s.tone('sawtooth', 900, 300, 0.1, 0.055); s.tone('sawtooth', 300, 900, 0.14, 0.055, 0.1); },                  // there and back
  T: (s) => { s.swell(0.34, 0.15, 400, 3400); s.tone('sawtooth', 110, 520, 0.3, 0.07); },                                   // a rev
  A: (s) => { s.noise(0.05, 0.1, 6000, 3000); s.tone('square', 1500, 1500, 0.05, 0.035, 0.06); s.tone('square', 1900, 1900, 0.09, 0.035, 0.13); s.noise(0.06, 0.07, 6000, 3000, 0.24); }, // radio check
  N: (s) => { // heavy, and a bit wrong
    s.tone('sine', 140, 60, 0.4, 0.26);
    s.tone('triangle', 420, 300, 0.12, 0.12);
    for (const [f, at] of [[311, 0.16], [440, 0.32], [311, 0.48], [440, 0.64]]) s.tone('sawtooth', f, f, 0.13, 0.05, at);
  },
};

// Shots landing, by what they land on. (Small ships have the plain 'hit'.)
const STRIKES = {
  metal: (s) => { s.tone('triangle', rand(880, 1080), 640, 0.06, 0.04); s.tone('square', 260, 160, 0.03, 0.02); },
  rock: (s) => { s.noise(0.05, 0.08, 1500, 500); s.tone('triangle', 300, 170, 0.05, 0.05); },
  shell: (s) => { s.tone('triangle', 560, 330, 0.04, 0.06); s.noise(0.02, 0.05, 6000, 2500); },
  hide: (s) => s.tone('sine', 340, 130, 0.08, 0.08),
  scale: (s) => { s.tone('sine', rand(620, 760), 1180, 0.07, 0.045); s.tone('sine', 1500, 900, 0.05, 0.02); }, // not quite there
};

const TOPPING_GUNS = {
  pepperoni: (s) => [0, 0.035].forEach((at) => s.tone('triangle', 760, 260, 0.08, 0.06, at)),
  olive: (s) => s.tone('triangle', 2100, 900, 0.05, 0.05),
  mushroom: (s) => { s.tone('sine', 330, 110, 0.16, 0.11); s.noise(0.06, 0.06, 1500, 400); },
  pepper: (s) => s.tone('sawtooth', 1250, 480, 0.06, 0.06),
};

// What each machine at a mining site gets up to.
const MACHINES = {
  rig: (s) => { s.tone('triangle', 230, 90, 0.2, 0.2); s.noise(0.12, 0.14, 2200, 400); s.tone('triangle', 230, 90, 0.2, 0.13, 0.34); },         // the string dropping
  smelter: (s) => { s.swell(0.9, 0.14, 1800, 700); s.noise(0.7, 0.07, 6000, 2200, 0.4); },                                                     // a pour, and the hiss
  headframe: (s) => s.tone('sawtooth', 130, 330, 0.8, 0.06),                                                                                   // the winch
  wheel: (s) => [0, 0.13, 0.26, 0.39, 0.52].forEach((at) => { s.noise(0.07, 0.15, 1900, 500, at); s.tone('triangle', 300, 170, 0.06, 0.1, at); }), // buckets biting
  conveyor: (s) => [0, 0.09, 0.16, 0.27, 0.33].forEach((at) => s.tone('triangle', rand(520, 900), 330, 0.05, 0.09, at)),                      // ore rattling along
  laser: (s) => { s.tone('sawtooth', 1650, 1450, 0.5, 0.022); s.noise(0.5, 0.07, 7000, 3500); [0.1, 0.23, 0.41].forEach((at) => s.tone('sine', rand(2400, 3600), 2000, 0.12, 0.035, at)); },
};

export const SOUNDS = {
  // ---------------------------------------------------------------- menus and transitions
  tap: [0.03, (s) => s.tone('triangle', 740, 1110, 0.06, 0.1)],
  pauseGame: [0, (s) => { s.tone('triangle', 784, 784, 0.08, 0.1); s.tone('triangle', 523, 523, 0.13, 0.1, 0.09); }],
  resumeGame: [0, (s) => { s.tone('triangle', 523, 523, 0.08, 0.1); s.tone('triangle', 784, 784, 0.13, 0.1, 0.09); }],
  launch: [0.2, (s) => { // your ship coming in
    s.swell(0.75, 0.24, 350, 3600);
    s.tone('sawtooth', 95, 430, 0.6, 0.07);
    s.tone('sine', 440, 880, 0.24, 0.07, 0.42);
  }],
  gameOver: [0, (s) => {
    tune(s, 'triangle', 0.13, [[440, 0, 0.36], [392, 0.34, 0.36], [330, 0.68, 0.4], [220, 1.08, 1.2]]);
    tune(s, 'sine', 0.1, [[220, 0, 0.36], [196, 0.34, 0.36], [165, 0.68, 0.4], [110, 1.08, 1.3]]);
  }],
  posted: [0, (s) => tune(s, 'triangle', 0.1, [[784, 0, 0.1], [988, 0.09, 0.1], [1175, 0.18, 0.1], [1568, 0.27, 0.3]])],
  descend: [0, (s, down) => { // tons of machinery letting go, a long run of floor, and the brakes
    s.noise(0.5, 0.3, 700, 60);
    s.tone('sine', 70, 30, 0.6, 0.3);
    s.swell(4.2, 0.11, down > 0 ? 900 : 300, down > 0 ? 260 : 1100, 0.2, 0.45);
    for (let i = 0; i < 9; i++) s.noise(0.09, 0.07, 1600, 300, 0.9 + i * 0.3);
    s.noise(0.7, 0.26, 900, 70, 4.5);
    s.tone('sine', 88, 34, 0.7, 0.26, 4.5);
  }],
  antimatter: [0, (s) => { // it hums because it's being held off the walls
    [111, 166.5, 222, 333].forEach((f, i) => s.tone('sine', f, f * 1.01, 2.4 - i * 0.3, 0.09 - i * 0.012, i * 0.06));
    s.swell(1.8, 0.05, 1200, 5200, 0.1);
  }],
  plant: [0, (s) => { // everything goes in, then a blow that's felt more than heard
    s.swell(0.9, 0.3, 200, 5200, 0, 0.92);
    s.tone('sine', 420, 26, 1.1, 0.2);
    s.noise(1.4, 0.55, 2600, 30, 0.86);
    s.tone('sine', 58, 19, 3.4, 0.5, 0.88);
    s.noise(4.5, 0.26, 260, 24, 1);
  }],
  surge: [2, (s) => { // the planet settling into the hole
    s.tone('sine', 46, 21, 2.2, 0.34);
    s.noise(2.4, 0.3, 320, 28);
    for (let i = 0; i < 6; i++) s.noise(rand(0.12, 0.4), 0.13, rand(700, 1900), 90, rand(0.1, 1.5));
  }],
  clear: [0, (s) => { // out of the noise and into the quiet
    s.swell(2.6, 0.12, 2600, 160, 0, 0.12);
    tune(s, 'sine', 0.08, [[392, 0.5, 1.6], [588, 0.9, 1.6], [784, 1.3, 2.2]]);
  }],
  implosion: [0, (s) => { // four seconds of a world being pulled through a point, cut off dead
    s.swell(3.15, 0.42, 60, 4200, 0, 0.97);
    s.tone('sine', 24, 190, 3.1, 0.3);
    s.tone('sawtooth', 31, 420, 3.1, 0.06);
  }],
  planetGone: [0, (s) => {
    s.noise(0.5, 0.7, 9000, 700);
    s.tone('sine', 74, 17, 5.5, 0.6);
    s.noise(6.5, 0.55, 1100, 22, 0.03);
    s.noise(2.2, 0.35, 380, 40, 0.9);
    s.tone('sine', 39, 16, 5, 0.34, 0.7);
  }],
  win: [0, (s) => [[196, 0], [294, 0.16], [392, 0.32], [494, 0.48], [588, 0.64], [784, 0.86]].forEach(([f, at], i) => { s.tone('triangle', f, f, i > 4 ? 2.6 : 1, 0.11, at); s.tone('sine', f / 2, f / 2, i > 4 ? 2.6 : 1, 0.09, at); })],
  // ---------------------------------------------------------------- MechaChimera
  chimeraPowerUp: [0, (s) => { s.tone('sawtooth', 40, 158, 1.5, 0.09); s.tone('sine', 79, 316, 1.5, 0.12); s.swell(1.4, 0.1, 300, 3400, 0, 0.85); }],
  chimeraPowerDown: [0, (s) => { s.tone('sawtooth', 170, 27, 1.7, 0.1); s.tone('sine', 340, 38, 1.6, 0.13); s.noise(1.2, 0.1, 1400, 90); }],
  cannonade: [0.05, (s) => { s.tone('sine', 155, 44, 0.2, 0.17); s.noise(0.14, 0.15, 2600, 300); }],
  gatSpin: [0, (s) => { s.tone('sawtooth', 58, 410, 0.7, 0.035); s.swell(0.7, 0.07, 500, 2800); }],
  gatShot: [0.06, (s) => { s.noise(0.045, 0.13, 3400, 500); s.tone('sine', 190, 68, 0.06, 0.11); }],
  chimeraBreath: [0, (s) => { s.swell(1.35, 0.2, 240, 2600, 0, 0.9); s.tone('sine', 58, 118, 1.3, 0.14); }], // the lion, in
  fireBreath: [0, (s) => { s.noise(0.9, 0.22, 1300, 200, 0.05); for (let i = 0; i < 11; i++) { s.noise(0.4, 0.17, rand(700, 1300), 170, 0.12 + i * 0.21); s.noise(0.08, 0.05, rand(2200, 4200), 700, 0.2 + i * 0.21); } }], // and out, for as long as it burns
  gazeOpen: [0, (s) => { s.tone('sine', 420, 1260, 0.9, 0.045); s.swell(0.9, 0.06, 1200, 5200, 0, 0.9); }], // the falcon has seen you
  gaze: [0, (s) => { s.noise(0.7, 0.085, 5200, 1500); s.tone('sawtooth', 340, 300, 0.7, 0.03); s.tone('sine', 1180, 1120, 0.68, 0.02); }],
  blink: [0, (s) => { s.tone('square', 210, 110, 0.05, 0.05); s.noise(0.05, 0.09, 2600, 500); }],
  ramSnort: [0, (s) => { for (const at of [0, 0.32]) s.noise(0.2, 0.15, 1500, 260, at); s.noise(0.22, 0.1, 3600, 900, 0.6); s.tone('sawtooth', 96, 62, 0.4, 0.06, 0.1); }], // steam, and a hoof scraping
  ramGo: [0, (s) => { s.noise(0.1, 0.4, 5200, 700); s.tone('sine', 150, 38, 0.4, 0.3); s.swell(0.5, 0.2, 500, 3600, 0.02, 0.6); }],
  ramHit: [0, (s) => { s.noise(0.12, 0.42, 4200, 260); s.tone('sine', 120, 30, 0.7, 0.38); for (const [f, v] of [[196, 0.09], [317, 0.06], [463, 0.04]]) s.tone('triangle', f, f * 0.96, 0.8, v, 0.01); s.noise(0.7, 0.13, 900, 80, 0.08); }], // bronze on rock
  ramBack: [0, (s) => { for (let i = 0; i < 9; i++) { s.tone('square', 180 - i * 6, 110, 0.04, 0.075, i * 0.085); s.noise(0.04, 0.13, 2600, 700, i * 0.085); } }], // winched home
  hiss: [0, (s) => { s.swell(0.9, 0.11, 3800, 7600, 0, 0.7); s.tone('triangle', 240, 330, 0.7, 0.03); }],
  spit: [0, (s) => { s.noise(0.09, 0.2, 5200, 900); s.tone('sine', 640, 190, 0.16, 0.12); }],
  venomSplash: [0.05, (s) => { s.noise(0.24, 0.13, 2300, 260); s.tone('sine', 330, 90, 0.2, 0.1); s.noise(0.5, 0.05, 6200, 2600, 0.08); }], // wet, and then it fizzes
  chimeraRoar: [0, (s) => {
    for (const [f, at] of [[196, 0], [147, 0.02], [98, 0.04]]) s.tone('sawtooth', f, f * 0.36, 1.2, 0.11, at);
    s.noise(1.2, 0.32, 1700, 140);
    s.tone('sine', 84, 30, 1.1, 0.32);
  }],
  wingFlare: [0, (s) => { for (let i = 0; i < 6; i++) s.noise(0.07, 0.08, 4200 + i * 500, 1500, i * 0.05); s.swell(0.5, 0.1, 600, 3000); }], // every feather, one after another
  featherAway: [0.06, (s) => { s.noise(0.09, 0.08, 6500, 2200); s.tone('triangle', 1500, 880, 0.08, 0.03); }],
  featherDive: [0.07, (s) => s.swell(0.28, 0.1, 1200, 5200, 0, 0.7)],
  nukeFeed: [0, (s) => { s.noise(0.55, 0.06, 3200, 800); s.tone('sawtooth', 145, 255, 0.55, 0.035); s.tone('square', 1180, 1180, 0.06, 0.035, 0.42); s.tone('square', 1180, 1180, 0.06, 0.035, 0.56); }], // the serpent fetching one
  nukeGrip: [0, (s) => { s.tone('square', 290, 130, 0.05, 0.06); s.noise(0.07, 0.14, 3000, 500); }],
  nukeThrow: [0, (s) => { s.swell(0.4, 0.22, 280, 2400, 0, 0.55); s.tone('sine', 950, 300, 1.3, 0.04, 0.26); }],
  tacBlast: [0, (s) => { s.noise(0.1, 0.5, 9000, 1500); s.noise(1.6, 0.42, 1500, 40, 0.02); s.tone('sine', 100, 23, 1.5, 0.4); s.noise(1.4, 0.18, 500, 60, 0.35); }],
  countdown: [0, (s, n) => { s.tone('square', n > 3 ? 880 : 1175, n > 3 ? 880 : 1175, n ? 0.07 : 0.5, 0.05); s.tone('sine', n > 3 ? 440 : 587, 220, 0.12, 0.1); }], // the last ten seconds of the escape
  // MechaJelly. Its songs have a note for every beat, so you can learn them by ear.
  jellyNote: [0.05, (s, n) => {
    const f = 220 * semis([0, 3, 7, 5, 10, 12, 10, 7, 5, 3, 0][Math.max(0, Math.min(10, Math.round(n)))]);
    s.tone('sine', f, f * 0.97, 0.26, 0.1);
    s.tone('triangle', f / 2, f / 2, 0.2, 0.07);
    s.noise(0.06, 0.07, 1500, 300);
  }],
  flapWarn: [0, (s) => { s.tone('sawtooth', 62, 150, 1, 0.045); s.swell(1, 0.09, 180, 900, 0, 0.9); }], // cables taking the strain
  flap: [0, (s) => { s.swell(0.26, 0.11, 300, 1500, 0, 0.8); s.noise(0.14, 0.17, 2800, 250, 0.21); s.tone('sine', 150, 40, 0.32, 0.24, 0.2); }],
  shockWarn: [0, (s) => { for (let i = 0; i < 9; i++) s.noise(0.02, 0.05 + i * 0.012, 7000, 2500, 0.5 * (i / 9) ** 0.7); s.tone('sawtooth', 90, 320, 0.52, 0.04); }],
  shock: [0, (s) => { s.noise(0.16, 0.42, 8500, 500); s.tone('sawtooth', 640, 55, 0.34, 0.1); s.tone('sine', 120, 34, 0.5, 0.32); s.noise(0.5, 0.13, 900, 90, 0.05); }],
  jamWarn: [0, (s) => [0, 0.4, 0.8, 1.2].forEach((at, i) => { s.swell(0.36, 0.08 + i * 0.02, 160, 500 + i * 140, at, 0.7); s.tone('sine', 74, 60, 0.3, 0.12, at + 0.1); })],
  sonicPulse: [0, (s, n) => { // out, and back in
    const f = 52 + n * 8;
    s.swell(0.95, 0.3 + n * 0.05, 130, 760, 0, 0.9);
    s.swell(0.85, 0.28 + n * 0.05, 760, 110, 0.86, 0.1);
    s.tone('sine', f, f * 1.6, 0.95, 0.2);
    s.tone('sine', f * 1.6, f * 0.8, 0.8, 0.16, 0.88);
  }],
  jellyDown: [0, (s) => { s.tone('sine', 196, 36, 1.9, 0.12); s.tone('triangle', 98, 28, 2.1, 0.08, 0.05); s.noise(2.2, 0.16, 700, 50); }],
  jammed: [0.1, (s) => { // motors cutting out
    s.tone('sawtooth', 210, 48, 0.42, 0.06);
    for (const at of [0, 0.07, 0.17]) s.noise(0.05, 0.13, 1400 - at * 4000, 200, at);
  }],
  lasersBack: [0, (s) => [523, 784, 1175].forEach((f, i) => s.tone('sawtooth', f, f * 1.02, 0.16, 0.045, i * 0.06))],
  coreOut: [0, (s) => { s.swell(0.6, 0.12, 300, 2800); for (const f of [98, 196, 294]) s.tone('sine', f, f * 1.02, 1.1, 0.08, 0.12); }], // you can hear it running
  chimeraFall: [0, (s) => { // the whole height of it giving way
    s.tone('sawtooth', 128, 29, 4.6, 0.09);
    s.tone('triangle', 252, 46, 4.2, 0.09, 0.2);
    s.noise(5.2, 0.22, 420, 38);
    for (const at of [0.6, 1.2, 1.7, 2.3, 3.1, 3.8, 4.4]) { s.tone('sine', 105, 30, 0.5, 0.2, at); s.noise(0.35, 0.13, 1500, 130, at); }
  }],
  waveStart: [0, (s, special) => { // two drums and a call; higher when there's something new in it
    for (const at of [0, 0.17]) {
      s.tone('sine', 165, 58, 0.2, 0.2, at);
      s.noise(0.06, 0.08, 1800, 400, at);
    }
    const k = special ? 1.335 : 1;
    for (const f of special ? [330, 495, 660] : [330, 495]) s.tone('triangle', f * k, f * k, 0.42, 0.075, 0.34);
  }],
  swarmWiped: [0.2, (s) => { tune(s, 'sine', 0.09, [[988, 0, 0.09], [1319, 0.08, 0.22]]); s.noise(0.2, 0.05, 7000, 2500, 0.08); }],
  chain: [0.1, (s, n) => [0, 0.05].forEach((at, i) => s.tone('triangle', 520 * semis(n * 3 + i * 7), 520 * semis(n * 3 + i * 7), 0.09, 0.07, at))], // every ten kills in a row, a step higher
  arrive: [0, (s, who) => ARRIVALS[who]?.(s)],
  victory: [0, (s, sad) => {
    if (sad) { // the whale: nobody feels good about it
      tune(s, 'sine', 0.13, [[392, 0.9, 0.6], [349, 1.4, 0.6], [294, 1.9, 1.3]]);
      return;
    }
    for (const [type, vol, k] of [['triangle', 0.1, 1], ['sawtooth', 0.026, 1], ['triangle', 0.06, 1.26]]) tune(s, type, vol, [[392, 0.8, 0.12], [392, 0.94, 0.1], [392, 1.06, 0.1], [523, 1.18, 0.3], [466, 1.5, 0.14], [523, 1.66, 0.14], [587, 1.82, 0.7]].map(([f, at, len]) => [f * k, at, len]));
  }],
  // The land changing colour: the wheel has 12 steps and so has the scale, so each stage is a semitone up.
  stage: [1, (s, n) => {
    s.swell(2.2, 0.09, 500, 4200);
    for (const [f, vol] of [[220, 0.08], [330, 0.055], [554, 0.04], [880, 0.025]]) s.tone('sine', f * semis(n - 1), f * semis(n), 2.4, vol, 0.1);
  }],

  // ---------------------------------------------------------------- you
  pickup: [0, (s, kind) => (PICKUPS[kind] || PICKUPS.U)('HRA'.includes(kind) ? louder(s, 1.7) : s)],
  tierUp: [0, (s, tier) => {
    [523, 659, 784, 1047, 1319].forEach((f, i) => { s.tone('triangle', f * semis(tier * 2), f * semis(tier * 2), 0.13, 0.1, 0.1 + i * 0.065); });
    s.swell(0.45, 0.1, 900, 6500, 0.05);
  }],
  bolt: [0.07, (s, tier) => { // your guns: blue, orange, red
    if (tier === 2) { s.tone('square', 820, 230, 0.06, 0.022); s.tone('sine', 300, 120, 0.06, 0.035); }
    else if (tier === 1) s.tone('sawtooth', 1050, 420, 0.05, 0.024);
    else s.tone('square', 1300, 650, 0.04, 0.02);
  }],
  wingBolt: [0.14, (s) => s.tone('triangle', 2000, 1150, 0.035, 0.022, 0.03)],
  rearBolt: [0.14, (s) => s.tone('square', 480, 1050, 0.045, 0.013, 0.015)],
  missileAway: [0.05, (s, tier) => { // each tier is quicker off the rail
    const k = 1 + tier * 0.28;
    s.noise(0.27 / k, 0.11 + tier * 0.015, 3000 * k, 600);
    s.tone('triangle', 300 * k, 900 * k, 0.22 / k, 0.05);
    if (tier) s.tone('sawtooth', 160 * k, 640 * k, 0.24 / k, 0.02 + tier * 0.008);
  }],
  missileHit: [0.06, (s, tier) => {
    s.noise(0.2 + tier * 0.05, 0.14, 4200, 350);
    s.tone('sine', 300, 62, 0.2 + tier * 0.04, 0.15);
    s.tone('triangle', 1250 - tier * 150, 380, 0.07, 0.05);
  }],
  bombBlast: [0, (s, tier) => { // a crack, the ground jumping, then dirt coming down
    const k = 1 + tier * 0.22;
    s.noise(0.05, 0.34, 9000, 2500);
    s.noise(0.75 * k, 0.32, 2300, 60);
    s.tone('sine', 135, 26, 0.75 * k, 0.34);
    s.tone('triangle', 260, 60, 0.3, 0.14);
    for (let i = 0; i < 6 + tier * 3; i++) s.noise(0.04, 0.05, rand(1200, 3200), 500, 0.35 + i * 0.07 + rand(0.04));
  }],
  wingBlast: [0.06, (s) => { s.noise(0.24, 0.15, 2600, 300); s.tone('sine', 240, 70, 0.22, 0.13); s.tone('triangle', 780, 390, 0.09, 0.05); }],
  wingHit: [0.05, (s) => { s.tone('sawtooth', 560, 210, 0.16, 0.06); s.noise(0.16, 0.14, 3200, 500); }],
  wingDown: [0.05, (s) => { // hit, a voice cut off, and down it goes
    s.noise(0.2, 0.2, 2400, 250);
    s.tone('square', 1500, 1500, 0.05, 0.03, 0.12);
    s.noise(0.05, 0.08, 7000, 4000, 0.18);
    s.tone('sine', 1150, 170, 0.75, 0.07, 0.2);
  }],
  emp: [0, (s) => { // the ship's electronics frying
    for (let i = 0; i < 7; i++) s.tone('square', rand(900, 3200), rand(200, 700), 0.05, 0.045, 0.5 + i * 0.07 + rand(0.03));
    s.tone('sawtooth', 700, 40, 0.8, 0.06, 0.55);
  }],
  strike: [0.04, (s, what) => (STRIKES[what] || STRIKES.metal)(s)], // your shots landing on something big
  allyGun: [0.07, (s) => { s.tone('sawtooth', 720, 260, 0.06, 0.035); s.noise(0.03, 0.05, 5000, 1800); }],

  // ---------------------------------------------------------------- enemy guns
  droneShot: [0.11, (s) => s.tone('sine', 980, 430, 0.07, 0.028)],
  fanShot: [0.1, (s) => [0, 1, 2, 3, 4].forEach((i) => s.tone('square', 1300 - i * 150, 520, 0.045, 0.022, i * 0.018))],
  ringShot: [0.12, (s) => { s.tone('triangle', 330, 990, 0.18, 0.055); s.tone('sine', 660, 1980, 0.16, 0.022); }],
  spiralShot: [0.085, (s, a) => s.tone('triangle', 620 + 260 * Math.sin(a), 420, 0.06, 0.04)],
  sniperAim: [0.15, (s) => clicks(s, 0.07, 1900, [0, 0.27, 0.48, 0.64, 0.76, 0.85, 0.91, 0.96])], // ticking down, faster and faster
  dartCharge: [0.12, (s) => { s.tone('sawtooth', 130, 880, 0.5, 0.028); s.swell(0.5, 0.05, 500, 3000); }],
  dash: [0.08, (s) => { s.noise(0.32, 0.12, 5200, 600); s.tone('sawtooth', 980, 210, 0.26, 0.032); }],
  broadside: [0.12, (s, nova) => {
    s.noise(nova ? 0.3 : 0.16, 0.13, 2300, 250);
    s.tone('sine', 230, 62, nova ? 0.4 : 0.22, 0.17);
    s.tone('square', 340, 110, 0.12, 0.035);
    if (nova) s.tone('triangle', 260, 1040, 0.35, 0.07, 0.05);
  }],
  homingAway: [0.1, (s) => [0, 0.09].forEach((at) => { s.swell(0.32, 0.08, 800, 4200, at); s.tone('sawtooth', 190, 720, 0.28, 0.022, at); })],
  ballAway: [0.1, (s) => { s.tone('sine', 190, 540, 0.12, 0.11); s.tone('sine', 540, 310, 0.1, 0.06, 0.11); }], // boing
  coreAway: [0.1, (s) => { s.tone('sawtooth', 520, 250, 0.12, 0.03); clicks(s, 0.02, 2700, [0.03, 0.06, 0.11]); }], // a live one: it crackles
  wellAway: [0.2, (s) => { s.tone('triangle', 540, 95, 0.65, 0.09); s.tone('sine', 556, 99, 0.65, 0.07); }],       // two notes beating as they sink
  chainWind: [0.2, (s) => [0, 0.32, 0.58, 0.79, 0.96].forEach((at, i) => s.swell(0.2, 0.09, 420 + i * 90, 1300 + i * 230, at))],
  shellShot: [0.09, (s) => { s.tone('triangle', 520, 190, 0.12, 0.08); s.noise(0.05, 0.06, 1500, 400); }],
  barnacle: [0.1, (s) => { s.tone('sine', 280, 940, 0.07, 0.07); s.noise(0.1, 0.08, 1500, 350, 0.04); }], // a wet spit
  turret: [0.1, (s) => [0, 0.05].forEach((at) => { s.tone('square', 640, 170, 0.09, 0.034, at); s.noise(0.04, 0.04, 3500, 1000, at); })],
  hangar: [0.3, (s) => { s.tone('triangle', 410, 330, 0.14, 0.11); s.noise(0.05, 0.12, 4000, 1200); s.swell(0.6, 0.13, 700, 3200, 0.1); s.tone('sawtooth', 120, 260, 0.5, 0.04, 0.12); }], // doors, then drones
  gunCharge: [0.15, (s) => { s.tone('square', 110, 520, 0.42, 0.024); s.tone('sine', 440, 2080, 0.42, 0.024); s.tone('square', 1500, 1500, 0.03, 0.03, 0.43); }],
  plasma: [0.08, (s) => { s.tone('sawtooth', 460, 70, 0.26, 0.065); s.tone('sine', 920, 150, 0.2, 0.06); s.noise(0.1, 0.07, 3000, 600); }],
  tankCharge: [0.15, (s) => [220, 331, 440].forEach((f, i) => s.tone('triangle', f, f * 4, 0.5, 0.05 - i * 0.01))],
  aim: [0.15, (s) => { clicks(s, 0.05, 900, [0, 0.09, 0.18]); s.tone('triangle', 240, 520, 0.3, 0.05, 0.18); }], // a turret locking round
  quakeCharge: [0.2, (s) => [0, 0.2, 0.38, 0.54, 0.68, 0.8].forEach((at, i) => { s.tone('sine', 120 + i * 22, 60, 0.14, 0.14, at); s.tone('triangle', 330 + i * 60, 180, 0.09, 0.05, at); })], // pounding
  sawCharge: [0.2, (s) => { s.tone('sawtooth', 240, 1500, 0.95, 0.036); s.tone('sawtooth', 247, 1560, 0.95, 0.036); s.swell(0.95, 0.07, 900, 5200); }], // blades running up
  sawLive: [0.3, (s) => { s.noise(0.9, 0.16, 6500, 1200); s.tone('sawtooth', 1500, 900, 0.9, 0.05); s.tone('sawtooth', 380, 230, 0.9, 0.06); }], // blades biting
  clawWind: [0.2, (s) => [0, 0.08, 0.15, 0.21, 0.26, 0.3].forEach((at, i) => s.tone('sawtooth', 130 + i * 34, 105 + i * 34, 0.07, 0.07, at))],            // a joint creaking back
  eggCharge: [0.3, (s) => [0, 1, 2, 3, 4, 5].forEach((i) => s.tone('sine', 170 + i * 46, 300 + i * 74, 0.26, 0.09, i * 0.16))],
  shellPop: [0.1, (s) => { s.noise(0.06, 0.2, 6000, 1800); s.tone('triangle', 880, 240, 0.12, 0.1); s.swell(0.3, 0.09, 900, 3600, 0.05); }],
  spoutCharge: [0.4, (s) => { s.tone('sine', 90, 340, 1.2, 0.2); [0, 0.2, 0.37, 0.51, 0.63, 0.73, 0.81, 0.88].forEach((at, i) => s.tone('sine', 300 + i * 50, 620 + i * 70, 0.07, 0.07, at)); }], // bubbling up
  spinUp: [0.15, (s) => [0, 0.09, 0.17, 0.24, 0.3, 0.35].forEach((at, i) => s.tone('triangle', 330 + i * 95, 260 + i * 95, 0.07, 0.055, at))],
  toppingGun: [0.06, (s, kind) => (TOPPING_GUNS[kind] || TOPPING_GUNS.pepperoni)(s)],
  takeOff: [0.15, (s) => { s.noise(0.1, 0.1, 1200, 250); s.swell(0.45, 0.13, 500, 4200, 0.06); s.tone('sawtooth', 150, 600, 0.4, 0.035, 0.06); }], // peeling off the cheese
  ovenCharge: [0.4, (s, time) => { const T = time || 1.5; s.tone('sawtooth', 110, 660, T, 0.045); s.tone('triangle', 220, 1320, T, 0.045); for (let i = 0; i < 9; i++) s.tone('sine', rand(420, 900), rand(900, 1500), 0.05, 0.05, T * (0.1 + i * 0.1)); }], // cheese starting to bubble
  grenades: [0.3, (s) => { s.tone('square', 880, 880, 0.07, 0.04); s.tone('square', 1320, 1320, 0.14, 0.04, 0.09); s.noise(0.05, 0.06, 6000, 3000, 0.24); }], // a whistle

  // ---------------------------------------------------------------- things blowing up
  pop: [0.05, (s, type) => {
    const kind = String(type).replace(/\d$/, ''); // hover tanks carry their tier
    if (kind !== 'bulwark') boom(s);
    DEATHS[KIN[kind] || kind]?.(kind === 'bulwark' ? s : louder(s, 1.8));
  }],
  wreck: [0.08, (s, small) => { // a vehicle: the blast, then the pieces landing
    s.noise(small ? 0.5 : 0.9, 0.33, 1500, 60);
    s.tone('sine', 100, 26, small ? 0.5 : 0.8, 0.28);
    for (let i = 0; i < (small ? 3 : 6); i++) scrap(s, rand(0.05, 0.3), 0.16 + i * 0.11 + rand(0.05)); // (the real pieces make their own noise)
  }],
  dogDown: [0.08, (s) => { boom(s); s.tone('square', 900, 190, 0.3, 0.05, 0.03); s.tone('sawtooth', 450, 95, 0.32, 0.05, 0.03); }], // one last yelp
  trooperDown: [0.08, (s) => { boom(s); s.swell(0.5, 0.12, 3800, 700, 0.05); }],      // the jetpack going up
  // The blast doors on the way out: going by at speed, and flying into one.
  doorPass: [0.12, (s) => { s.swell(0.32, 0.055, 200, 1000, 0, 0.4); s.noise(0.24, 0.2, 300, 50, 0.1); }],
  doorHit: [0.2, (s, hard) => {
    s.noise(0.5 + 0.4 * hard, 0.5 * hard, 900, 50);
    s.tone('sine', 92, 26, 0.6, 0.34 * hard);
    thud(s, 1.6 * hard);
    for (const at of [0.02, 0.16, 0.34]) s.scrape(rand(0.25, 0.4), 0.34 * hard, rand(180, 260), at);
  }],
  // Things torn off: the blow, then metal wrenching free of metal. No notes in these either.
  partOff: [0.06, (s, what) => { // a gun or an arm, off its mount
    boom(s);
    thud(s, 0.8, 0.01);
    if (what === 'shell') return s.noise(0.14, 0.13, 1500, 260, 0.02); // the whale's barnacles aren't metal
    s.scrape(rand(0.26, 0.34), 0.21, rand(210, 280), 0.02);
    s.scrape(rand(0.12, 0.18), 0.16, rand(190, 250), 0.27); // the last bolt
  }],
  armourBreak: [0.05, (s, giant) => { // a plate, or a giant's whole layer
    const k = giant ? 1.5 : 1;
    thud(s, 1.6 * k);
    s.noise(0.26 * k, 0.5, 520, 70);
    for (const at of [0, 0.09, 0.2]) s.scrape(rand(0.2, 0.3) * k, 0.37, rand(210, 300) / k ** 0.6, at * k);
  }],
  blastShell: [0.05, (s) => { s.noise(0.34, 0.22, 2100, 180); s.tone('sine', 210, 48, 0.32, 0.18); s.tone('square', 95, 40, 0.1, 0.06); }], // a tank's shell or a grenade
  // Wreckage hitting the ground. The number is how hard, from its size and speed (see debris.js).
  debris: [0.06, (s, k) => scrap(s, k)],                                                   // metal
  rubble: [0.06, (s, k) => { thud(s, k); s.noise(0.08, 0.08 + 0.06 * k, 800, 220, 0.02); }], // rock, crystal or shell
  slide: [0.13, (s, k) => s.scrape(0.24 + 0.4 * k, 0.15 + 0.17 * k, rand(200, 290))],      // metal sliding to a stop
  gravel: [0.07, (s) => { s.noise(0.3, 0.22, 1300, 130); s.tone('sine', 180, 45, 0.3, 0.16); for (let i = 0; i < 4; i++) s.noise(0.05, 0.08, rand(900, 2200), 400, 0.12 + i * 0.07); }], // a falling rock hitting the ground
};

/** These come from far behind everything: quieter, and with the top taken off by all that air. */
export const DISTANT = {
  thunder: [1.1, (s, near) => { // it takes a moment to get here
    const at = rand(0.5, 1.5), k = near || 1;
    s.noise(0.16, 0.34 * k, 7000, 900, at);
    s.noise(1.1, 0.5 * k, 1500, 150, at + 0.07);
    s.tone('triangle', 150, 58, 1, 0.24 * k, at + 0.05);
    for (const [d, v] of [[0.6, 0.28], [1.15, 0.2], [1.75, 0.12]]) s.noise(0.9, v * k, 850, 120, at + d + rand(0.2));
  }],
  hail: [0.045, (s) => s.tone('sine', rand(1500, 2900), 1200, 0.05, 0.3)],
  gust: [2, (s) => { s.swell(rand(1.8, 2.8), 0.4, rand(260, 420), rand(700, 1100)); s.swell(1.9, 0.12, 900, 1700, 0.3); }],
  eruption: [0.8, (s, power) => { // a blast, then lava bombs raining back down
    const at = rand(0.3, 0.7);
    s.noise(1.6, 0.55 * power, 1400, 90, at);
    s.tone('sine', 125, 30, 1.2, 0.5 * power, at);
    s.tone('triangle', 250, 62, 0.6, 0.25 * power, at);
    for (let i = 0; i < 7; i++) s.noise(0.06, 0.2, rand(1500, 3600), 600, at + 0.5 + i * 0.13 + rand(0.08));
  }],
  crust: [0.3, (s) => { // rock letting go: a crack, then a long grind
    s.noise(0.07, 0.42, 5000, 900);
    s.tone('triangle', 210, 60, 0.35, 0.36);
    [0.08, 0.15, 0.21, 0.3, 0.36, 0.46, 0.53].forEach((at) => s.noise(0.09, 0.28, rand(500, 1100), 200, at));
  }],
  vent: [0.7, (s) => { s.swell(1.4, 0.25, 4200, 1700, 0.2); s.noise(0.1, 0.18, 6000, 2000, 0.18); }],
  mine: [0.6, (s, kind) => MACHINES[kind]?.(kind === 'rig' ? s : louder(s, 1.7))],
  geiger: [0.02, (s) => { s.noise(0.006, 0.5, 9000, 6000); s.tone('square', 2500, 1500, 0.006, 0.16); }],
};
