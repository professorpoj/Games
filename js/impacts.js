// Plays the wrecks, crashes and explosions baked in crashlab.js. They go through a compressor of
// their own, so one hit lands hard and forty at once turn into a wall instead of a mess.
import { RATE, RECIPES, bake } from './crashlab.js';
import { choose, rand } from './utils.js';

const MOST = 20, LIGHT = 9; // sounding at once: in all, and before the light taps are left out
const HEAVY = { wreckage: 1, collide: 1, crumple: 0.6, stone: 0.4 }; // how much of its weight each keeps in a crowd

export class Impacts {
  constructor() {
    this.takes = {};   // name: baked samples, until there's an audio context to put them in
    this.live = 0;
    this.start();
  }

  start() {
    const add = ({ data: { name, data } }) => name && (this.takes[name] ||= []).push(data);
    const byHand = () => {
      // No workers here: bake one take of each, a piece at a time.
      const left = Object.keys(RECIPES).filter((name) => !this.takes[name]);
      const next = () => {
        const name = left.shift();
        if (!name) return;
        add({ data: { name, data: bake(name) } });
        setTimeout(next, 120);
      };
      setTimeout(next, 300);
    };
    try {
      const w = new Worker(new URL('./crashlab-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => (e.data.done ? w.terminate() : add(e));
      w.onerror = byHand;
    } catch {
      byHand();
    }
  }

  /** `vol` 0 to 1, `rate`: below 1 is bigger and slower, above it smaller. False if it isn't ready yet. */
  play(sfx, name, vol, rate = 1, delay = 0) {
    const takes = this.takes[name];
    if (!takes) return false;
    if (this.live >= (name === 'punch' ? LIGHT : MOST)) return true; // nobody could hear it
    const c = sfx.ctx;
    if (!this.bus) {
      this.bus = c.createDynamicsCompressor();
      for (const [k, v] of Object.entries({ threshold: -9, knee: 6, ratio: 4, attack: 0.004, release: 0.12 })) this.bus[k].value = v;
      this.bus.connect(sfx.out);
    }
    const i = Math.floor(Math.random() * takes.length);
    if (!(takes[i] instanceof AudioBuffer)) {
      const b = c.createBuffer(1, takes[i].length, RATE);
      b.copyToChannel(takes[i], 0);
      takes[i] = b;
    }
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = takes[i];
    src.playbackRate.value = rate * rand(0.92, 1.08);
    // The more there is going on, the less the small stuff adds, so the big hits still land.
    g.gain.value = (vol * rand(0.85, 1)) / (1 + this.live * 0.28 * (1 - (HEAVY[name] || 0)));
    src.connect(g);
    if (c.createStereoPanner) {
      const pan = c.createStereoPanner();
      pan.pan.value = choose([-1, 1]) * rand(0, 0.45);
      g.connect(pan).connect(this.bus);
    } else g.connect(this.bus);
    this.live++;
    src.onended = () => this.live--;
    src.start(c.currentTime + delay);
    return true;
  }
}
