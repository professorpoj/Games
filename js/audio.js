// Tiny WebAudio synth for placeholder sound effects (no asset files needed).

import { rand } from './utils.js';
import { SOUNDS, DISTANT } from './sounds.js';

/** A left/right control, or a plain pass-through on browsers without one. */
export function panner(c, at) {
  if (!c.createStereoPanner) return c.createGain();
  const p = c.createStereoPanner();
  p.pan.value = at;
  return p;
}

/**
 * The laser beam: a bright, slightly detuned buzz through a wide phaser. Each ear gets its own
 * run of all-pass filters, swept slowly in opposite directions, so the notches slide up one side
 * while they slide down the other and it never sits still as a drone. Returns its volume control.
 */
export function laserVoice(c, out) {
  const vol = c.createGain(), mix = c.createGain(), tone = c.createBiquadFilter();
  vol.gain.value = 0;
  tone.type = 'lowpass';
  tone.frequency.value = 4200;
  for (const [type, f, g] of [['sawtooth', 110, 0.8], ['sawtooth', 110.25, 0.8], ['square', 220.3, 0.4], ['sawtooth', 330.4, 0.35]]) {
    const o = c.createOscillator(), k = c.createGain();
    o.type = type;
    o.frequency.value = f;
    k.gain.value = g;
    o.connect(k).connect(mix);
    o.start();
  }
  mix.connect(tone);
  // Two sweeps that never line up, so the pattern doesn't repeat.
  const lfos = [[0.23, 1900], [0.071, 700]].map(([f, cents]) => {
    const o = c.createOscillator();
    o.frequency.value = f;
    o.start();
    return [o, cents];
  });
  for (const side of [-1, 1]) {
    const pan = panner(c, side * 0.85), dry = c.createGain(), wet = c.createGain();
    dry.gain.value = wet.gain.value = 0.5;
    let node = tone;
    for (let i = 0; i < 6; i++) {
      const ap = c.createBiquadFilter();
      ap.type = 'allpass';
      ap.frequency.value = 850;
      ap.Q.value = 0.75;
      for (const [o, cents] of lfos) {
        const depth = c.createGain();
        depth.gain.value = side * cents;
        o.connect(depth).connect(ap.detune);
      }
      node = node.connect(ap);
    }
    node.connect(wet).connect(pan);
    tone.connect(dry).connect(pan);
    pan.connect(vol);
  }
  vol.connect(out);
  return vol;
}

export class Sfx {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.last = Object.create(null);
  }

  /** Must be called from a user gesture (browsers block audio until then). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.5;
      this.out.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  /** For buttons: the very first tap is what wakes the audio up, so wait for that and then play. */
  ui(name, arg) {
    if (!this.ctx || this.ctx.state === 'running') return this.play(name, arg);
    this.ctx.resume().then(() => this.play(name, arg)).catch(() => {});
  }

  /** Where far-off sounds go: turned down, and the highs lost on the way. */
  get distance() {
    if (!this.away) {
      const air = this.ctx.createBiquadFilter();
      air.type = 'lowpass';
      air.frequency.value = 1500;
      this.away = this.ctx.createGain();
      this.away.gain.value = 0.4;
      this.away.connect(air).connect(this.out);
    }
    return this.away;
  }

  throttle(name, gap) {
    const now = this.ctx.currentTime;
    if (this.last[name] !== undefined && now - this.last[name] < gap) return false;
    this.last[name] = now;
    return true;
  }

  tone(type, f0, f1, dur, vol, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), gn = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn).connect(this.dest || this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur, vol, f0, f1, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filt = c.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(f0, t);
    filt.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
    const gn = c.createGain();
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(gn).connect(this.dest || this.out);
    src.start(t, Math.random());
    src.stop(t + dur);
  }

  /** A rush of air that rises, peaks `peak` of the way through and dies away; f0 to f1 is its pitch. */
  swell(dur, vol, f0, f1, delay = 0, peak = 0.6) {
    const c = this.ctx, t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filt = c.createBiquadFilter();
    filt.type = 'bandpass';
    filt.Q.value = 1.1;
    filt.frequency.setValueAtTime(f0, t);
    filt.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const gn = c.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(vol * 1.6, t + dur * peak);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(gn).connect(this.dest || this.out);
    src.start(t, Math.random());
    src.stop(t + dur);
  }

  /**
   * Metal dragged over rock: noise in a few lower-middle bands that don't line up, catching and
   * letting go as it goes. The bands are wide, so nothing rings. `f` is the lowest of them.
   */
  scrape(dur, vol, f, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay, src = c.createBufferSource(), grip = c.createGain(), out = c.createGain();
    src.buffer = this.noiseBuf;
    src.loop = true;
    for (let at = 0; at < dur; at += rand(0.014, 0.045)) grip.gain.setTargetAtTime(rand(0.1, 1), t + at, 0.003);
    src.connect(grip);
    for (const [k, v] of [[1, 1], [1.53, 0.7], [2.14, 0.35]]) {
      const band = c.createBiquadFilter(), g = c.createGain();
      band.type = 'bandpass';
      band.Q.value = 3;
      band.frequency.setValueAtTime(f * k, t);
      band.frequency.linearRampToValueAtTime(f * k * 0.86, t + dur); // it slows down
      g.gain.value = v;
      grip.connect(band).connect(g).connect(out);
    }
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(vol, t + 0.012);
    out.gain.setValueAtTime(vol, t + dur * 0.35);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    out.connect(this.dest || this.out);
    src.start(t, Math.random());
    src.stop(t + dur);
  }

  /** Continuous neon-laser beam; level 0..1 (0 = silent). */
  setLaser(level) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (!this.enabled) level = 0;
    if (level > 0 && !this.laserGain) this.laserGain = laserVoice(this.ctx, this.out);
    if (this.laserGain) this.laserGain.gain.setTargetAtTime(level * 0.035, this.ctx.currentTime, 0.03);
  }

  play(name, arg = 0) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    switch (name) {
      case 'hit':
        if (this.throttle(name, 0.04)) this.tone('triangle', 420, 240, 0.05, 0.05);
        break;
      case 'explode':
        if (this.throttle(name, 0.05)) {
          this.noise(0.35, 0.22, 1800, 200);
          this.tone('sine', 160, 40, 0.3, 0.15);
        }
        break;
      case 'bigExplode':
        this.noise(0.9, 0.35, 1400, 60);
        this.tone('sine', 90, 25, 0.8, 0.3);
        break;
      case 'playerDie':
        this.noise(1.0, 0.4, 2500, 80);
        this.tone('sawtooth', 500, 40, 0.9, 0.12);
        break;
      case 'pulse':
        // arg = power tier: each one adds another wave behind the first.
        this.noise(1.2 + arg * 0.2, 0.45, 3000 + arg * 1500, 50);
        this.tone('sine', 70, 28, 1.1 + arg * 0.25, 0.35);
        for (let i = 0; i < arg; i++) {
          this.tone('sawtooth', 520 + i * 260, 70, 0.6, 0.06, i * 0.09);
          this.noise(0.5, 0.16, 5200, 300, 0.12 + i * 0.13);
        }
        break;
      case 'nukeDrop':
        this.tone('square', 120, 70, 0.1, 0.07);
        this.tone('sine', 1100, 300, 1.4, 0.045, 0.08);
        break;
      case 'nuke':
        // The detonation, then a long rolling rumble.
        this.noise(0.6, 0.6, 7000, 400);
        this.noise(3.5, 0.5, 900, 25);
        this.tone('sine', 90, 22, 3, 0.45);
        this.tone('sawtooth', 60, 18, 2.2, 0.12, 0.1);
        break;
      case 'slurp':
        // Cheese being hoovered up: a wet, wobbling climb.
        for (let i = 0; i < 9; i++) this.tone('sawtooth', 90 + i * 38, 150 + i * 60, 0.2, 0.05, i * 0.26);
        this.noise(2.4, 0.12, 500, 2600);
        break;
      case 'cheeseShot':
        if (this.throttle(name, 0.09)) {
          this.tone('sawtooth', 880, 220, 0.12, 0.045);
          this.tone('sine', 330, 90, 0.14, 0.07);
        }
        break;
      case 'splat':
        if (this.throttle(name, 0.06)) this.noise(0.14, 0.12, 1400, 180);
        break;
      case 'beep':
        this.tone('square', 1180, 1180, 0.09, 0.05);
        break;
      case 'bombDrop':
        // Release clunk, then the classic falling whistle.
        this.tone('square', 160, 90, 0.06, 0.05);
        this.tone('sine', 1500, 520, 1.0, 0.035, 0.05);
        break;
      case 'blaster':
        if (this.throttle(name, 0.05)) {
          this.tone('sawtooth', 900, 140, 0.16, 0.05);
          this.tone('square', 220, 60, 0.12, 0.04);
        }
        break;
      case 'shockwave':
        this.tone('sine', 130, 28, 0.55, 0.26);
        this.noise(0.45, 0.14, 900, 80);
        break;
      case 'armourBreak':
        this.noise(0.4, 0.22, 5000, 300);
        for (const [f, d] of [[1250, 0], [840, 0.05], [1530, 0.11]]) this.tone('triangle', f, f * 0.6, 0.22, 0.07, d);
        break;
      case 'snipe':
        if (this.throttle(name, 0.05)) this.tone('square', 1800, 500, 0.06, 0.035);
        break;
      case 'wingBomb':
        this.tone('triangle', 260, 120, 0.12, 0.06);
        break;
      case 'shieldUp': {
        // An energy bubble forming: a rising sweep, a shimmering fifth over it and an
        // airy whoosh. Pitched up for each better shield (arg = tier).
        const k = [1, 1.26, 1.5, 1.78, 2][arg] || 1;
        this.tone('sine', 220 * k, 880 * k, 0.32, 0.15);
        this.tone('triangle', 330 * k, 1320 * k, 0.3, 0.07, 0.03);
        this.tone('sine', 1760 * k, 2640 * k, 0.22, 0.04, 0.14);
        this.noise(0.3, 0.08, 5000, 900);
        break;
      }
      case 'shieldBell': {
        // Electric alarm bell: the hammer trills on the bell, and each strike rings a
        // few inharmonic partials that die away fast. arg = loudness (1 = urgent).
        if (!this.throttle(name, 0.3)) break;
        const v = arg || 1, f = 1250;
        for (let i = 0; i < 7; i++) {
          const d = i * 0.055;
          this.tone('sine', f, f * 0.995, 0.16, 0.05 * v, d);
          this.tone('sine', f * 2.76, f * 2.74, 0.09, 0.025 * v, d);
          this.tone('triangle', f * 5.4, f * 5.3, 0.05, 0.012 * v, d);
        }
        break;
      }
      case 'shieldDown':
        this.tone('sine', 700, 200, 0.2, 0.08);
        break;
      case 'deflect':
        if (this.throttle(name, 0.05)) this.tone('triangle', 1500, 1100, 0.04, 0.03);
        break;
      case 'laserCharge':
        this.tone('sawtooth', 90, 900, 1.5, 0.05);
        break;
      case 'laserFire':
        this.noise(1.0, 0.3, 3500, 300);
        this.tone('sawtooth', 140, 60, 1.0, 0.12);
        break;
      case 'alarm':
        [0, 0.35, 0.7].forEach((d) => this.tone('square', 660, 440, 0.25, 0.06, d));
        break;
      case 'rifle':
        if (this.throttle(name, 0.05)) {
          this.tone('sawtooth', 1500, 260, 0.07, 0.035);
          this.noise(0.05, 0.05, 5000, 1500);
        }
        break;
      case 'bark': // two quick robotic yelps
        if (this.throttle(name, 0.5)) {
          for (const at of [0, 0.17]) {
            this.tone('square', 760, 240, 0.1, 0.07, at);
            this.tone('sawtooth', 380, 130, 0.12, 0.08, at);
          }
        }
        break;
      case 'skid':
        if (this.throttle(name, 0.08)) this.noise(0.4, 0.09, 1800, 300);
        break;
      case 'lob':
        if (this.throttle(name, 0.06)) {
          this.tone('sine', 260, 520, 0.12, 0.09);
          this.tone('square', 1900, 1900, 0.03, 0.03, 0.1); // the pin
        }
        break;
      case 'mortar':
        if (this.throttle(name, 0.08)) {
          this.tone('sine', 180, 60, 0.18, 0.12);
          this.noise(0.12, 0.08, 1200, 300);
        }
        break;
      case 'cannon':
        this.noise(0.7, 0.4, 2200, 60);
        this.tone('sine', 85, 28, 0.6, 0.35);
        break;
      case 'missileLaunch':
        if (this.throttle(name, 0.1)) {
          this.noise(0.35, 0.08, 4000, 800);
          this.tone('sawtooth', 220, 520, 0.3, 0.025);
        }
        break;
      case 'specialCharge':
        if (this.throttle(name, 0.12)) this.tone('triangle', 300, 1200, 0.5, 0.04);
        break;
      case 'sonicBoom':
        // A double crack: the shock off the nose, then the one off the tail.
        if (!this.throttle(name, 0.09)) break;
        for (const d of [0, 0.045]) {
          this.tone('square', 210, 30, 0.09, 0.2, d);
          this.tone('sine', 120, 32, 0.3, 0.24, d);
        }
        this.noise(0.05, 0.34, 9000, 1200);
        this.noise(0.55, 0.12, 1500, 90);
        break;
      case 'crash':
        // Wreckage into a vehicle: a thump, a crunch and metal grinding on metal.
        if (this.throttle(name, 0.08)) {
          this.tone('sine', 120, 35, 0.3, 0.2);
          this.noise(0.25, 0.2, 3200, 200);
          this.scrape(0.24, 0.22, rand(230, 320), 0.02);
        }
        break;
      case 'orbHit':
        if (this.throttle(name, 0.05)) {
          this.tone('triangle', 980, 520, 0.12, 0.09);
          this.tone('sine', 190, 80, 0.12, 0.1);
        }
        break;
      case 'jamPulse': {
        // One round of the jammer: a dry electric crack. arg 1 = the accent on every fourth.
        const f = arg ? 2300 : 1750;
        this.noise(0.028, arg ? 0.2 : 0.13, 7500, 2400);
        this.tone('square', f, 260, 0.04, arg ? 0.075 : 0.05);
        if (arg) this.tone('sine', 190, 70, 0.06, 0.14);
        break;
      }
      case 'stall': // an engine coughing, then winding down
        if (this.throttle(name, 0.13)) {
          [0, 0.07, 0.17].forEach((d, i) => this.noise(0.035, 0.13 - i * 0.03, 1100, 300, d));
          this.tone('sawtooth', 420, 45, 0.75, 0.045, 0.05);
        }
        break;
      case 'crashBurn': // into the ground, then the fire catching
        if (this.throttle(name, 0.07)) {
          this.noise(0.3, 0.24, 1300, 120);
          this.tone('sine', 120, 34, 0.32, 0.2);
          this.noise(0.6, 0.07, 500, 2600, 0.12);
        }
        break;
      case 'flyby':
        // A jet going past: the roar swells and its pitch drops as it passes.
        this.noise(1.3, 0.1, 2600, 180);
        this.tone('sawtooth', 340, 90, 1.2, 0.022);
        break;
      case 'radio':
        [0, 0.09].forEach((d) => this.tone('square', 1500, 1500, 0.05, 0.03, d));
        this.tone('square', 1100, 1100, 0.12, 0.03, 0.2);
        break;
      case 'whaleSong': {
        // Two slow voices sliding past each other. arg 1 = the falling call before a dive.
        const [a, b, c] = arg ? [420, 150, 90] : [150, 390, 250];
        this.tone('sine', a, b, 1.5, 0.17);
        this.tone('triangle', a * 1.5, b * 1.48, 1.3, 0.05, 0.15);
        this.tone('sine', b, c, 1.2, 0.12, 1.1);
        break;
      }
      case 'lobsterCall':
        // A huge creaking roar out of a shell. arg 1 = hurt: shorter and higher.
        [1, 1.26, 1.51].forEach((k, i) => this.tone('sawtooth', (arg ? 190 : 62) * k, (arg ? 88 : 118) * k, arg ? 0.6 : 1.3, 0.07, i * 0.03));
        this.tone('sine', arg ? 90 : 38, arg ? 40 : 54, arg ? 0.6 : 1.5, 0.22);
        this.noise(arg ? 0.5 : 1.3, 0.1, arg ? 3000 : 700, arg ? 300 : 2400);
        break;
      case 'clawSnap':
        this.noise(0.05, 0.4, 9000, 3000);
        this.tone('square', 1500, 180, 0.07, 0.16);
        this.tone('sine', 150, 45, 0.22, 0.25, 0.01);
        break;
      case 'whoosh':
        this.noise(arg ? 0.55 : 0.28, 0.24, arg ? 500 : 900, arg ? 3200 : 5000);
        break;
      case 'shellCrack':
        // Splitting plate: a run of sharp clicks, then the lump falling away.
        [0, 0.03, 0.07, 0.1, 0.16].forEach((d, i) => this.tone('square', 2400 - i * 320, 240, 0.035, 0.1, d));
        this.noise(0.4, 0.3, 5200, 260);
        this.tone('sine', 170, 48, 0.35, 0.22);
        break;
      case 'eggLay':
        [0, 0.05, 0.1, 0.16, 0.23].forEach((d, i) => this.tone('sine', 210 + i * 45, 620 + i * 60, 0.13, 0.12, d));
        break;
      case 'mist':
        // arg 1 = a single puff coming off a whisker.
        if (!this.throttle(name + arg, 0.12)) break;
        if (arg) this.noise(0.3, 0.07, 1800, 400);
        else [0, 0.18, 0.36].forEach((d, i) => this.tone('sine', 520 + i * 170, 1300 + i * 260, 0.7, 0.05, d));
        break;
      case 'eelCall':
        // One cry, heard at several moments: each repeat later, quieter and bent further. arg 1 = shorter.
        [0, 0.16, 0.34, 0.55, 0.8].slice(0, arg ? 3 : 5).forEach((at, i) => {
          const k = 1 + i * 0.13, v = 0.13 * 0.68 ** i;
          this.tone('sine', 420 * k, 150 * k, 0.55, v, at);
          this.tone('triangle', 212 * k, 640 * k, 0.5, v * 0.5, at + 0.05);
          this.tone('sawtooth', 61 * k, 96 * k, 0.5, v * 0.5, at);
        });
        break;
      case 'rip': // space tearing
        if (this.throttle(name, 0.12)) {
          this.noise(0.42, 0.15, 700, 9000);
          this.tone('sawtooth', 90, 720, 0.32, 0.05);
          this.tone('sine', 1500, 240, 0.4, 0.05, 0.06);
        }
        break;
      case 'warp': // a singularity forming
        this.tone('sine', 190, 24, 2, 0.34);
        this.tone('triangle', 60, 300, 1.7, 0.07, 0.1);
        this.noise(1.8, 0.12, 180, 1700);
        break;
      case 'chrono': // a clock struck, then wound back
        [880, 1174, 1568].forEach((f, i) => this.tone('triangle', f, f * 0.98, 0.3, 0.07, i * 0.05));
        [1568, 1174, 880].forEach((f, i) => this.tone('sine', f * 0.6, f, 0.22, 0.05, 1.75 + i * 0.07));
        break;
      case 'golemRoar':
        // Rock grinding on glass, with a ring to it.
        if (this.throttle(name, 0.5)) {
          this.tone('sawtooth', 150, 44, 1.1, 0.16);
          this.tone('square', 97, 38, 1.2, 0.09);
          this.noise(1, 0.2, 2600, 160);
          for (const [f, at] of [[1870, 0.05], [2630, 0.12], [3410, 0.22]]) this.tone('sine', f, f * 0.94, 0.7, 0.025, at);
        }
        break;
      case 'golemStep':
        if (this.throttle(name, 0.1)) {
          this.tone('sine', 105, 38, 0.14, 0.15);
          this.noise(0.07, 0.07, 1500, 200);
        }
        break;
      case 'golemSlam':
        this.tone('sine', 88, 26, 0.5, 0.34);
        this.noise(0.45, 0.24, 1900, 90);
        this.tone('sine', 2300, 2100, 0.35, 0.03, 0.03);
        break;
      case 'golemHit':
        if (this.throttle(name, 0.05)) {
          this.tone('triangle', 210, 60, 0.12, 0.14);
          this.noise(0.08, 0.13, 4200, 500);
          this.tone('sine', rand(1900, 3300), 1700, 0.16, 0.03);
        }
        break;
      case 'shard':
        if (this.throttle(name, 0.04)) this.tone('sine', rand(2300, 4200), 2000, 0.13, 0.028);
        break;
      case 'shatter':
        this.noise(0.6, 0.24, 9000, 900);
        this.tone('sine', 120, 40, 0.4, 0.2);
        for (let i = 0; i < 9; i++) this.tone('sine', rand(1500, 5200), rand(1200, 3000), rand(0.15, 0.5), 0.03, i * 0.04);
        break;
      case 'burner':
        // An afterburner lighting: a thud, then a roar tearing upward.
        this.tone('sine', 130, 36, 0.35, 0.15);
        this.noise(0.12, 0.135, 5000, 700);
        this.noise(1.1, 0.072, 500, 3600);
        this.tone('sawtooth', 70, 190, 0.9, 0.04);
        break;
      case 'burnerOff':
        this.noise(0.6, 0.054, 2400, 200);
        this.tone('sawtooth', 170, 45, 0.55, 0.027);
        break;
      case 'implode':
        // Air rushing in to a point (rising), then the clap as it meets. arg = size.
        this.noise(0.42, 0.16 * arg, 260, 4200);
        this.tone('sine', 55, 210, 0.4, 0.2 * arg);
        this.tone('sine', 150, 30, 0.5, 0.34 * arg, 0.4);
        break;
      case 'airThump':
        // A pressure front going over you. arg = how big the jump is.
        if (!this.throttle(name, 0.15)) break;
        this.tone('sine', 95, 38, 0.22, 0.3 * arg);
        this.noise(0.14, 0.07 * arg, 700, 120);
        break;
      case 'voidCollapse':
        this.tone('sine', 240, 26, 3.4, 0.3);
        this.tone('triangle', 90, 700, 3.6, 0.06, 0.2);
        this.noise(3.6, 0.13, 300, 3400);
        break;
      case 'inhale':
        if (this.throttle(name, 0.35)) this.noise(0.6, 0.11, 500, 2400);
        break;
      case 'spout':
        if (this.throttle(name, 0.18)) this.noise(0.35, 0.16, 5200, 900);
        break;
      case 'rumble':
        if (this.throttle(name, 0.3)) this.tone('sawtooth', 46, 34, 0.45, 0.12);
        break;
      case 'rockBreak':
        if (this.throttle(name, 0.06)) {
          this.noise(0.3, 0.2, 1100, 120);
          this.tone('sine', 140, 50, 0.2, 0.1);
        }
        break;
      case 'bounce':
        if (this.throttle(name, 0.06)) this.tone('sine', 220, 90, 0.09, 0.08);
        break;
      case 'split':
        if (this.throttle(name, 0.05)) this.tone('square', 900, 1400, 0.05, 0.03);
        break;
      case 'well':
        if (this.throttle(name, 0.2)) this.tone('sine', 260, 60, 0.6, 0.1);
        break;
      case 'sling':
        this.noise(0.25, 0.12, 2400, 400);
        this.tone('sawtooth', 160, 420, 0.18, 0.04);
        break;
      case 'reflect':
        if (this.throttle(name, 0.05)) this.tone('triangle', 2200, 1600, 0.05, 0.04);
        break;
      case 'extra':
        [660, 880, 1320].forEach((f, i) => this.tone('triangle', f, f, 0.12, 0.1, i * 0.09));
        break;
      default: {
        const far = name in DISTANT, [gap, sound] = (far ? DISTANT : SOUNDS)[name];
        if (gap && !this.throttle(name, gap)) return;
        this.dest = far ? this.distance : null;
        sound(this, arg);
        this.dest = null;
      }
    }
  }
}
