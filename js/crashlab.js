// Where the sound of things being wrecked is made. Nothing here is recorded and nothing is a tune:
// each sound is built from what happens in a real collision.
//
//   - A structure is a bank of resonators: the dozens of vibrations a steel plate really has, none of
//     them in tune with the others, the high ones dying first.
//   - Metal folding is hundreds of tiny buckling impacts a second, thickest at the start.
//   - Metal dragged over anything sticks and slips: it holds, lets go with a jolt, and catches again.
//   - Under it all is the blow itself: a low thump, and the pressure of an explosion falling away.
//
// It's slow work, so it's done once, in the background (see crashlab-worker.js), a few takes of
// each. impacts.js plays them.
export const RATE = 32000;
const TAU = Math.PI * 2, rand = (a, b) => a + Math.random() * (b - a), hiss = () => Math.random() * 2 - 1;
const n = (s) => Math.floor(s * RATE);

/** The vibrations of a slab of metal: [Hz, seconds to die away, strength]. Heavier means lower. */
function plate(f0, t, count = 24, bright = 1) {
  const out = [];
  let f = f0;
  for (let i = 0; i < count && f < RATE * 0.42; i++) {
    out.push([f, t / (1 + f / 700), rand(0.35, 1) * (1 + f / (600 * bright)) ** -0.8]);
    f += f0 * rand(0.35, 0.95) * (1 + i * 0.05);
  }
  return out;
}
/** Rock and dirt don't ring: a few dull knocks, gone in a moment. */
const rubble = () => Array.from({ length: 16 }, () => [rand(140, 1900), rand(0.012, 0.045), rand(0.3, 1)]);

/** Let a structure ring with whatever is hitting it. */
function ring(out, blows, modes, gain) {
  for (const [f, t, a] of modes) {
    const r = 0.001 ** (1 / (t * RATE)), th = (TAU * f) / RATE, c = 2 * r * Math.cos(th), r2 = r * r, k = a * gain * Math.sin(th);
    let y1 = 0, y2 = 0;
    for (let i = 0; i < out.length; i++) {
      const y = blows[i] * k + c * y1 - r2 * y2;
      y2 = y1;
      y1 = y;
      out[i] += y;
    }
  }
}
/** One hard contact, `ms` long. */
function blow(blows, at, amp, ms = 3) {
  const from = n(at), len = Math.max(2, n(ms / 1000));
  for (let i = 0; i < len && from + i < blows.length; i++) blows[from + i] += hiss() * amp * (1 - i / len);
}
/** Buckling: `count` little blows, crowded at the start and thinning out. */
function fold(blows, at, dur, count, amp) {
  for (let i = 0; i < count; i++) {
    const u = Math.random() ** 1.7;
    blow(blows, at + u * dur, amp * Math.random() ** 1.8 * (1 - 0.75 * u) * 1.6, rand(0.4, 4));
  }
}
/** Dragged under load: the force builds until it slips, over and over, never evenly. */
function drag(blows, at, dur, amp, slow = 1) {
  let i = n(at);
  const end = Math.min(blows.length, n(at + dur));
  while (i < end) {
    const len = n(rand(0.004, 0.024) * slow), u = (i - n(at)) / (end - n(at)), swell = Math.min(1, u * 7) * (1 - u) ** 0.8, force = amp * swell * rand(0.35, 1);
    for (let j = 0; j < len && i + j < end; j++) blows[i + j] += hiss() * force * 0.34 * (j / len) ** 2;
    if (i + len < end) blow(blows, (i + len) / RATE, force, rand(0.5, 2.5));
    i += len;
  }
}
/** The thing you feel: a low note falling away, pushed until it's nearly square. */
function thump(out, at, f0, f1, dur, amp) {
  let ph = 0;
  for (let i = n(at), t = 0; i < out.length && t < dur * 2.2; i++, t += 1 / RATE) {
    ph += (TAU * (f1 + (f0 - f1) * Math.exp((-t * 7) / dur))) / RATE;
    out[i] += Math.tanh(2.2 * Math.sin(ph)) * amp * Math.min(1, t * 700) * Math.exp((-t * 3.4) / dur);
  }
}
/** Burning gas: noise whose top end closes down as it cools, tearing as it goes. */
function blast(out, at, dur, f0, f1, amp) {
  let a = 0, b = 0, gust = 0;
  for (let i = n(at), t = 0; i < out.length && t < dur * 1.8; i++, t += 1 / RATE) {
    const k = 1 - Math.exp((-TAU * (f1 + (f0 - f1) * Math.exp((-t * 5) / dur))) / RATE);
    gust += (hiss() - gust) * 0.002;
    a += (hiss() - a) * k;
    b += (a - b) * k;
    out[i] += b * amp * (2.2 + (1 - k) * 5) * (1 + gust * 16) * Math.min(1, t * 900) * Math.exp((-t * 3.6) / dur);
  }
}
/** The front of it: a few milliseconds of everything at once. */
function crack(out, at, amp, ms = 14) {
  let was = 0;
  for (let i = n(at), t = 0; i < out.length && t < ms / 1000; i++, t += 1 / RATE) {
    const x = hiss();
    out[i] += (x - was * 0.6) * amp * Math.exp((-t * 4000) / ms);
    was = x;
  }
}
/** Somewhere for it to happen: the sound coming back off everything around. */
function space(out, wet, size) {
  const dry = out.slice();
  for (const d of [0.0297, 0.0371, 0.0411, 0.0533]) {
    const len = n(d * size), line = new Float32Array(len);
    let p = 0, low = 0;
    for (let i = 0; i < out.length; i++) {
      low += (line[p] - low) * 0.32;
      line[p] = dry[i] + low * 0.66;
      out[i] += low * wet;
      p = (p + 1) % len;
    }
  }
}

/** The small stuff, thrown clear and coming down: far too many bits to hear any one of them. */
function shards(out, at, dur, count) {
  for (let k = 0; k < count; k++) {
    const u = Math.random() ** 1.5, f = rand(2100, 8200), t = rand(0.004, 0.022), a = Math.random() ** 2 * (1 - 0.7 * u), ph = rand(0, TAU);
    for (let i = n(at + u * dur), j = 0; i < out.length && j < t * 5 * RATE; i++, j++) out[i] += (Math.sin((TAU * f * j) / RATE + ph) * 0.6 + hiss() * 0.4) * a * Math.exp(-j / (t * RATE));
  }
}

/**
 * `layers`: [how loud, (samples) => fill them in], each brought to its own level before they're
 * mixed. Then it's overloaded, the way a big sound overloads whatever is listening.
 */
function make(secs, layers, drive, wet = 0.2, size = 1) {
  const out = new Float32Array(n(secs)), level = (buf, to) => {
    let peak = 0;
    for (const v of buf) peak = Math.max(peak, Math.abs(v));
    return to / (peak || 1);
  };
  for (const [vol, fill] of layers) {
    const b = new Float32Array(out.length);
    fill(b);
    const k = level(b, vol);
    for (let i = 0; i < out.length; i++) out[i] += b[i] * k;
  }
  space(out, wet, size);
  let dc = 0;
  const k = level(out, drive), end = n(0.05);
  for (let i = 0; i < out.length; i++) {
    const v = Math.tanh(out[i] * k);
    dc += (v - dc) * 0.0012;
    out[i] = (v - dc) * Math.min(1, (out.length - i) / end);
  }
  const m = level(out, 0.95);
  for (let i = 0; i < out.length; i++) out[i] *= m;
  return out;
}
/** A layer of metal: slabs [lowest Hz, ring, strength], all worked over the same way. */
const metal = (slabs, work, bright = 1) => (out) => {
  for (const [f, t, a] of slabs) {
    const h = new Float32Array(out.length);
    work(h, f);
    ring(out, h, plate(f, t, 28, bright), a);
  }
};

/** name: [how many takes, one take]. */
export const RECIPES = {
  // A small ship going up: the crack, the blow, and its hull coming apart in the middle of it.
  burst: [5, () => make(1.3, [
    [0.75, (o) => crack(o, 0, 1)],
    [0.8, (o) => blast(o, 0, rand(0.38, 0.5), 5600, 210, 1)],
    [0.55, (o) => thump(o, 0, rand(135, 165), 41, 0.36, 1)],
    [0.95, metal([[rand(120, 170), 0.26, 1], [rand(230, 330), 0.16, 0.9]], (h) => fold(h, 0.012, 0.6, 46, 1), 1.6)],
    [0.5, (o) => shards(o, 0.03, 0.8, 90)],
  ], 3, 0.2)],
  // Something big: it keeps coming apart long after the flash.
  wreckage: [4, () => make(3.1, [
    [0.8, (o) => { crack(o, 0, 1, 20); crack(o, rand(0.035, 0.06), 0.7, 18); }],
    [0.85, (o) => blast(o, 0, 1.25, 4600, 80, 1)],
    [0.4, (o) => blast(o, 0.1, 2.2, 700, 60, 1)],
    [0.6, (o) => thump(o, 0, 92, 27, 0.95, 1)],
    [1.1, metal([[rand(62, 80), 0.8, 1], [rand(96, 128), 0.5, 1], [rand(210, 290), 0.24, 0.9]], (h, f) => { fold(h, 0.02, 1.8, 90, 1); if (f < 130) drag(h, 0.3, 1.6, 0.5, 1.9); }, 1.5)],
    [0.6, (o) => shards(o, 0.05, 1.9, 240)],
  ], 3.2, 0.3, 1.5)],
  // Steel into steel, fast, and neither side stopping.
  collide: [5, () => make(1.8, [
    [0.7, (o) => crack(o, 0, 1)],
    [0.5, (o) => thump(o, 0, 118, 38, 0.36, 1)],
    [0.95, metal([[rand(66, 90), 0.8, 1.3], [rand(125, 165), 0.5, 1.1], [rand(300, 380), 0.2, 0.9]], (h) => {
      blow(h, 0, 2.4, 6);
      blow(h, rand(0.05, 0.09), 1.4, 5);
      blow(h, rand(0.13, 0.2), 1, 5);
      fold(h, 0.01, 0.8, 64, 1);
    }, 1.8)],
    [0.55, metal([[rand(110, 150), 0.25, 1], [rand(330, 460), 0.12, 1], [rand(700, 900), 0.06, 0.8]], (h) => drag(h, 0.08, 1.4, 1, 1.2), 2.2)],
    [0.55, (o) => shards(o, 0.01, 1, 130)],
  ], 3.1, 0.2, 1.2)],
  // Dragged along by its own speed.
  grind: [4, () => make(1.6, [
    [1, metal([[rand(95, 135), 0.3, 1], [rand(210, 300), 0.16, 1.1], [rand(520, 760), 0.07, 1]], (h) => { drag(h, 0, 1.5, 1, rand(0.8, 1.5)); fold(h, 0, 1.2, 18, 0.7); }, 2.4)],
    [0.3, (o) => blast(o, 0, 1, 2600, 420, 1)],
    [0.3, (o) => shards(o, 0, 1.3, 200)],
  ], 2.6, 0.14)],
  // A slab of hull meeting the ground, and not staying down.
  land: [6, () => {
    const beats = [0, rand(0.1, 0.15), rand(0.2, 0.27), rand(0.3, 0.36), rand(0.38, 0.44)];
    return make(1.25, [
      [0.5, (o) => { thump(o, 0, rand(98, 124), 46, 0.17, 1); thump(o, beats[1], 120, 55, 0.1, 0.4); }],
      [0.5, (o) => blast(o, 0, 0.16, 1300, 170, 1)],
      [0.85, metal([[rand(88, 140), 0.26, 1.2], [rand(210, 320), 0.14, 1]], (h) => { beats.forEach((at, i) => { blow(h, at, 1.9 * 0.6 ** i, 5); fold(h, at, 0.07, 9, 0.8 * 0.7 ** i); }); drag(h, 0.12, 0.8, 0.3); }, 1.8)],
      [0.4, (o) => shards(o, 0, 0.7, 60)],
    ], 2.5, 0.16);
  }],
  // Plate folding, torn off its bolts.
  crumple: [4, () => make(1.3, [
    [0.6, (o) => crack(o, 0, 1)],
    [0.42, (o) => thump(o, 0, 124, 48, 0.24, 1)],
    [1, metal([[rand(74, 104), 0.45, 1.1], [rand(150, 210), 0.28, 1.1], [rand(380, 520), 0.12, 1]], (h) => { blow(h, 0, 1.5, 5); fold(h, 0, 1, 90, 1); drag(h, 0.05, 1, 0.5, 1.6); }, 2)],
    [0.5, (o) => shards(o, 0, 0.8, 110)],
  ], 2.8, 0.18)],
  // A round going into armour.
  punch: [6, () => make(0.32, [
    [0.32, (o) => crack(o, 0, 1, 5)],
    [0.3, (o) => thump(o, 0, rand(180, 220), 84, 0.06, 1)],
    [1, metal([[rand(150, 230), 0.08, 1]], (h) => { blow(h, 0, 1.8, 1.6); fold(h, 0.002, 0.06, 8, 0.7); }, 2)],
    [0.2, (o) => shards(o, 0, 0.14, 14)],
  ], 2.2, 0.1)],
  // Stone breaking, and stone landing on stone.
  stone: [5, () => make(1.2, [
    [0.5, (o) => thump(o, 0, 112, 38, 0.34, 1)],
    [0.7, (o) => blast(o, 0, 0.34, 2000, 130, 1)],
    [1.1, (o) => { for (let i = 0; i < 2; i++) { const h = new Float32Array(o.length); blow(h, 0, 1.6, 6); fold(h, 0, 1, 110, 1.1); ring(o, h, rubble(), 1); } }],
  ], 2.6, 0.18, 1.1)],
};
export const bake = (name) => RECIPES[name][1]();
