// The sound of the machines: an engine loop for each kind of enemy vehicle, the troopers'
// jets, and the servos that turn turrets and robot arms.
//
// There's one voice per kind, not per machine, so a crowd never turns into a wall of noise.
// Each voice is driven by what the machines are really doing: revs follow their speed over
// the ground, loudness follows how hard they're working (so a tank that's just cruising drops
// to a murmur), and it comes from where they are on the screen. A servo is silent unless its
// turret or arm is actually turning.
import { SCROLL_SPEED, ROTOR, THROTTLE } from './config.js';
import { panner } from './audio.js';
import { clamp, angleDiff } from './utils.js';

const EVERY = 1 / 30;  // how often the voices are updated (seconds)
const IDLE_OFF = 1.5;  // a voice is unplugged after this long in silence

/**
 * [oscillators (type, Hz, level), noise (filter type, Hz, Q, level; or a list of those) or null,
 *  tone filter Hz, beat: how fast the engine note throbs at rest and how deep, overall volume].
 * The beat is what makes a piston engine or a pair of tracks sound like one. A `rough` voice has
 * no beat: it flickers at random up to that speed, like burning gas.
 */
const VOICES = {
  truck: { osc: [['sawtooth', 58, 0.45], ['square', 87, 0.2], ['sawtooth', 233, 0.22]], noise: ['bandpass', 1100, 0.8, 0.5], tone: 1500, beat: [19, 0.45], vol: 0.09 },
  tank: { osc: [['sawtooth', 34, 0.5], ['square', 51, 0.25], ['sawtooth', 171, 0.32]], noise: ['bandpass', 620, 1, 1.1], tone: 1150, beat: [11, 0.6], vol: 0.108 },
  train: { osc: [['sawtooth', 41, 0.35], ['triangle', 82, 0.4], ['square', 246, 0.14]], noise: ['bandpass', 760, 0.7, 1.1], tone: 1300, beat: [6.5, 0.85], vol: 0.126 },
  robot: { osc: [['sawtooth', 29, 0.5], ['square', 58.4, 0.25], ['sawtooth', 146, 0.35]], noise: ['bandpass', 520, 1, 1.2], tone: 1050, beat: [8, 0.65], vol: 0.122 },
  dog: { osc: [['triangle', 420, 0.4], ['sawtooth', 210, 0.22]], noise: ['bandpass', 1700, 1.6, 0.5], tone: 2200, beat: [8, 0.7], vol: 0.054 },
  // Plasma boosters: a deep roar, the jet's own rush and a hot sizzle on top. No motor in it.
  hover: { osc: [['sine', 46, 0.35]], noise: [['lowpass', 300, 0.5, 1.5], ['bandpass', 760, 0.6, 1.5], ['bandpass', 3400, 0.9, 0.55]], tone: 4200, beat: [11, 0.5], rough: true, vol: 0.059 },
  jet: { osc: [['sawtooth', 92, 0.12]], noise: ['bandpass', 1150, 0.7, 1.4], tone: 3000, beat: [27, 0.25], vol: 0.054 },
  rotor: { osc: [['sawtooth', 640, 0.16], ['sine', 1280, 0.3], ['triangle', 320, 0.4]], noise: ['bandpass', 1900, 1.2, 0.6], tone: 3200, beat: [17, 0.35], vol: 0.041 }, // yours: the emerald shield
  burner: { osc: [['sawtooth', 62, 0.4], ['sawtooth', 93, 0.25]], noise: ['bandpass', 900, 0.5, 1.6], tone: 2800, beat: [33, 0.3], vol: 0.072 }, // yours: the THROTTLE
  hole: { osc: [['sine', 34, 0.6], ['sine', 51.5, 0.35], ['triangle', 103, 0.16]], noise: ['bandpass', 240, 0.8, 1.3], tone: 700, beat: [2.6, 0.4], vol: 0.3 }, // the eel's singularity
  eel: { osc: [['sine', 262, 0.4], ['sine', 391, 0.26], ['triangle', 527, 0.12]], noise: null, tone: 2400, beat: [6.2, 0.5], vol: 0.075 },
  servo: { osc: [['triangle', 330, 0.5], ['sawtooth', 165, 0.14], ['sine', 990, 0.1]], noise: null, tone: 1700, beat: [31, 0.18], vol: 0.038 },
};

function build(sfx, name) {
  const c = sfx.ctx, V = VOICES[name], out = c.createGain(), throb = c.createGain(), tone = c.createBiquadFilter(), pan = panner(c, 0);
  out.gain.value = 0;
  tone.type = 'lowpass';
  tone.frequency.value = V.tone;
  const oscs = V.osc.map(([type, f, level]) => {
    const o = c.createOscillator(), k = c.createGain();
    o.type = type;
    o.frequency.value = f;
    k.gain.value = level;
    o.connect(k).connect(tone);
    o.start();
    return [o, f];
  });
  const loop = (rate = 1) => {
    const src = c.createBufferSource();
    src.buffer = sfx.noiseBuf;
    src.loop = true;
    src.playbackRate.value = rate;
    src.start(0, Math.random());
    return src;
  };
  const layers = !V.noise ? [] : Array.isArray(V.noise[0]) ? V.noise : [V.noise];
  const hiss = layers.map(([type, f, q, level]) => {
    const filter = c.createBiquadFilter(), k = c.createGain();
    filter.type = type;
    filter.frequency.value = f;
    filter.Q.value = q;
    k.gain.value = level;
    loop().connect(filter).connect(k).connect(tone);
    return [filter, f];
  });
  const depth = c.createGain();
  let lfo;
  if (V.rough) {
    // Slowed-down noise with only its slow wander left in, brought back up to full swing.
    lfo = c.createBiquadFilter();
    lfo.type = 'lowpass';
    depth.gain.value = V.beat[1] * 13;
    loop(0.1).connect(lfo);
  } else {
    lfo = c.createOscillator();
    lfo.type = name === 'train' || name === 'dog' ? 'sawtooth' : 'sine';
    depth.gain.value = V.beat[1] / 2;
    lfo.start();
  }
  lfo.frequency.value = V.beat[0];
  throb.gain.value = 1 - V.beat[1] / 2;
  lfo.connect(depth).connect(throb.gain);
  tone.connect(throb).connect(out).connect(pan);
  return { V, out, pan, tone, hiss, lfo, oscs, plugged: false, quiet: 0 };
}

export class Engines {
  constructor(game) {
    this.game = game;
    this.voices = {};
    this.angles = new WeakMap(); // what each turret pointed at last time
    this.wait = 0;
  }

  /** Everything off (paused, on the title screen, sound switched off). */
  hush() {
    for (const v of Object.values(this.voices)) this.set(v, 0, 1, 0);
  }

  set(v, level, revs, pan, load = 1) {
    const c = this.game.sfx.ctx, t = c.currentTime, V = v.V;
    v.level = level;
    if (level > 0.002) {
      v.quiet = 0;
      if (!v.plugged) v.pan.connect(this.game.sfx.out);
      v.plugged = true;
    } else if (v.plugged && (v.quiet += EVERY) > IDLE_OFF) {
      v.pan.disconnect();
      v.plugged = false;
    }
    if (!v.plugged) return;
    v.out.gain.setTargetAtTime(level * V.vol, t, 0.08);
    if (level <= 0.002) return;
    for (const [o, f] of v.oscs) o.frequency.setTargetAtTime(f * revs, t, 0.09);
    v.lfo.frequency.setTargetAtTime(V.beat[0] * revs, t, 0.09);
    v.tone.frequency.setTargetAtTime(V.tone * (0.55 + 0.75 * load), t, 0.09);
    for (const [filter, f] of v.hiss) filter.frequency.setTargetAtTime(f * (0.7 + 0.5 * revs), t, 0.09);
    if (v.pan.pan) v.pan.pan.setTargetAtTime(pan, t, 0.1);
  }

  /** How fast something turned since the last look (radians/s). */
  turned(key, angle, dt) {
    const was = this.angles.get(key);
    this.angles.set(key, angle);
    return was === undefined ? 0 : Math.abs(angleDiff(was, angle)) / dt;
  }

  update(dt) {
    const g = this.game, sfx = g.sfx;
    if (!sfx.ctx || sfx.ctx.state !== 'running') return;
    if (!sfx.enabled || g.state !== 'playing') return this.hush();
    if ((this.wait += dt) < EVERY) return;
    const step = this.wait;
    this.wait = 0;
    const mix = {}; // per kind: loudness, and loudness-weighted revs, load and position
    const add = (kind, x, level, revs, load = 1) => {
      // Fades in from beyond the edge of the screen.
      const near = clamp(1 - Math.max(-x, x - g.W, 0) / 260, 0, 1);
      level *= near;
      if (level <= 0) return;
      const m = (mix[kind] ||= { power: 0, sum: 0, revs: 0, load: 0, x: 0 });
      m.power += level * level;
      m.sum += level;
      m.revs += level * revs;
      m.load += level * load;
      m.x += level * x;
    };
    const servo = (key, angle, x, size) => {
      // Slow creep is silent; it takes a real swing to spin the motor up.
      const w = this.turned(key, angle, step), level = clamp((w - 0.25) / 2.2, 0, 1);
      if (level > 0) add('servo', x, level * (0.55 + 0.45 * size), (1.55 - 0.65 * size) * (0.8 + 0.5 * level), level);
    };

    for (const v of g.vehicles) {
      if (v.dead || v.dying) continue;
      const speed = Math.abs(v.u) / SCROLL_SPEED, work = clamp(Math.abs(v.accel || 0) / 260, 0, 1);
      if (VOICES[v.kind]) add(v.kind, v.x, 0.42 + 0.58 * work, clamp(0.62 + 0.4 * speed + 0.18 * work, 0.6, 2.1), 0.4 + 0.6 * work);
      if (v.kind === 'truck' || v.kind === 'tank') servo(v, v.turret, v.x, v.kind === 'tank' ? 1 : 0.6);
      else if (v.kind === 'dog') servo(v, v.aim, v.x, 0.1);
      else if (v.kind === 'robot') for (const arm of v.arms) if (arm.pieces.some((q) => q.on)) servo(arm, arm.angle, v.x, 1);
    }
    for (const e of g.enemies) {
      if (e.dead) continue;
      if (e.throttle !== undefined && e.squad) add('jet', e.x, 0.25 + 0.75 * e.throttle, 0.75 + 0.5 * e.throttle, e.throttle);
      else if (e.def.species) {
        // Boosters: they roar with the thrust they're really putting out.
        const burn = e.burn || 0;
        add('hover', e.x, 0.45 + 0.55 * burn, 0.75 + 0.75 * burn, 0.3 + 0.7 * burn);
      }
    }
    const ms = g.mothership;
    for (const [kind, x, level, revs] of ms?.voice?.() || []) add(kind, x, level, revs, level);
    if (ms?.aim !== undefined) servo(ms, ms.aim, ms.x, 1); // a pizza boss swinging its point round
    if (ms?.live && ms.can?.turrets && ms.state === 'fight') {
      const p = g.player;
      for (const part of ms.live('turret')) {
        const at = ms.partPos(part);
        servo(part, Math.atan2(p.y - at.y, p.x - at.x), at.x, 0.9);
      }
    }

    if (g.finale.escaping && g.finale.run.grip > 0) add('hole', 0, 0.75 * g.finale.run.grip, 0.7 + 0.5 * g.finale.run.grip); // the implosion, right behind you
    if (g.throttle.lit) {
      const k = Math.max(0, g.throttle.v / THROTTLE.speed);
      add('burner', g.player.x, 0.6 + 0.4 * k, 0.8 + 0.5 * k, 0.5 + 0.5 * k);
    }
    if (g.rotor.omega) {
      const k = g.rotor.omega / ROTOR.speed;
      add('rotor', g.player.x, k * 0.8, 0.35 + 0.65 * k, k); // it winds up and runs down like a turbine
    }

    for (const kind of Object.keys(VOICES)) {
      const m = mix[kind];
      if (!m && !this.voices[kind]) continue;
      const v = (this.voices[kind] ||= build(sfx, kind));
      // Several of a kind are louder than one, but only a little.
      if (m) this.set(v, Math.min(1.25, Math.sqrt(m.power)), m.revs / m.sum, clamp((m.x / m.sum / g.W) * 1.6 - 0.8, -0.8, 0.8), m.load / m.sum);
      else this.set(v, 0, 1, 0);
    }
  }
}
