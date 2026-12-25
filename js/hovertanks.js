// Hover tanks: heavy armoured gun platforms riding on repulsors, in three species.
//
//   Hammerhead  turns its cannon on you and fires single laser blaster pulses
//   Quaker      parks, charges, and lets off shock waves that die out at a set radius
//   Shredder    spools up an array of spinning lasers with a set reach
//
// Each comes in five strength tiers (aqua, green, orange, red, gold). Once 40% of its
// HP is gone the armour is blown off as debris, leaving a bare core 60% of the size.
// The core still fights, and weighs less, so the same thrusters move it faster.
//
// They're ordinary enemies (ENEMY_TYPES), so every weapon works on them. `hurts`
// is how the game asks whether a shock wave or laser is touching something.
import { HOVER as C, GROUND_H } from './config.js';
import { Enemy, ENEMY_TYPES } from './enemies.js';
import { cached, neon, ngon, square, trace } from './neon.js';
import { addWreckage, throwChunks } from './debris.js';
import { TAU, rand, clamp, angleDiff, segDist2, hexToRgba } from './utils.js';

const EDGE = 'rgba(214,222,235,0.75)';
const STEEL = '#434a57', STEEL_LIT = '#5d6675', DARK = '#1b1e27';
const R = C.r, CORE = C.r * C.coreSize;
const MUZZLE = 82; // from the Hammerhead's centre to the end of its cannon

// ---------------------------------------------------------------- shapes (nose at -x)

// Armour plates: [polygon, direction it's blown off in].
const PLATES = {
  // A battering ram: wedge bow, slab turret roof, engine block and toothed skirt.
  hammerhead: [
    [[[-36, 6], [-30, -13], [-13, -22], [-11, 11], [-24, 21]], Math.PI + 0.2],
    [[[-15, -19], [-8, -29], [15, -29], [23, -17], [13, -12], [-11, -12]], -Math.PI / 2],
    [[[14, -17], [31, -20], [36, -4], [32, 15], [13, 13]], -0.2],
    [[[-26, 13], [27, 13], [33, 21], [22, 28], [16, 20], [7, 29], [-1, 20], [-10, 29], [-17, 20], [-27, 25]], Math.PI / 2],
  ],
  // A bunker: thick shell segments with ram blocks, on a broad foot.
  quaker: [
    [[[-37, 11], [-33, -9], [-20, -15], [-15, 2], [-17, 15]], Math.PI],
    [[[-31, -13], [-20, -29], [-7, -30], [-6, -17], [-17, -11]], -2.3],
    [[[-9, -18], [-12, -34], [12, -34], [9, -18]], -Math.PI / 2],
    [[[31, -13], [20, -29], [7, -30], [6, -17], [17, -11]], -0.85],
    [[[37, 11], [33, -9], [20, -15], [15, 2], [17, 15]], 0],
    [[[-30, 14], [30, 14], [36, 26], [15, 23], [11, 29], [-11, 29], [-15, 23], [-36, 26]], Math.PI / 2],
  ],
  // A crusher: four hooked slabs clamped round the rotor.
  shredder: [
    [[[-38, -6], [-26, -24], [-6, -33], [-10, -18], [-19, -8], [-20, 2]], -2.5],
    [[[6, -33], [14, -21], [34, -26], [30, -8], [20, 1], [16, -11], [6, -18]], -0.7],
    [[[38, 6], [26, 24], [6, 33], [10, 18], [19, 8], [20, -2]], 0.6],
    [[[-6, 33], [-14, 21], [-34, 26], [-30, 8], [-20, -1], [-16, 11], [-6, 18]], 2.4],
  ],
};

// Bolted on from the tier given: ram spikes, then horns.
const SPIKES = [
  [2, [[-34, -4], [-46, 1], [-33, 6]]], [2, [[34, -4], [44, 1], [33, 6]]],
  [4, [[-22, -24], [-29, -39], [-13, -28]]], [4, [[22, -24], [29, -39], [13, -28]]],
];

const centre = (pts) => pts.reduce(([a, b], [x, y]) => [a + x / pts.length, b + y / pts.length], [0, 0]);

/** One slab of armour: dark steel, a lit face, tier paint along the seam, rivets and old scars. */
function paintPlate(ctx, pts, color, hot) {
  const [cx, cy] = centre(pts), inset = (k) => pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
  trace(ctx, pts);
  ctx.fillStyle = hot ? '#ffffff' : STEEL;
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = DARK;
  ctx.lineWidth = 3;
  ctx.stroke();
  trace(ctx, inset(0.74));
  ctx.fillStyle = hot ? '#ffffff' : STEEL_LIT;
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  trace(ctx, pts);
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.fillStyle = '#c9d0dc';
  for (const [x, y] of inset(0.5)) ctx.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
  trace(ctx, [[cx - 4, cy + 3], [cx - 1, cy - 2], [cx + 4, cy - 3]], false);
  ctx.strokeStyle = 'rgba(10,12,18,0.7)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

/** The Hammerhead's gun barrel, along +x: a thick ribbed sleeve, the tube, and a heavy muzzle brake. */
function paintBarrel(ctx, color, hot) {
  paintPlate(ctx, [[46, -6], [72, -5.5], [72, 5.5], [46, 6]], color, hot);
  paintPlate(ctx, [[8, -10], [50, -8.5], [50, 8.5], [8, 10]], color, hot);
  // Cooling ribs, glowing between them.
  for (let x = 32; x <= 46; x += 4.5) {
    ctx.fillStyle = hot ? '#ffffff' : color;
    ctx.fillRect(x - 1, -6, 2, 12);
    ctx.fillStyle = DARK;
    ctx.fillRect(x + 1, -9.5, 2, 19);
  }
  paintPlate(ctx, [[65, -11], [77, -13], [MUZZLE, -9], [MUZZLE, 9], [77, 13], [65, 11]], color, hot);
  // Side ports, and the bore.
  ctx.fillStyle = DARK;
  for (const s of [-1, 1]) ctx.fillRect(69.5, s * 8 - 1.6, 6, 3.2);
  ctx.fillRect(MUZZLE - 3, -4.5, 4, 9);
}

/** The bare core: a squat hull in the tier's colour on a repulsor sled. */
function paintCore(ctx, species, color, hot) {
  const hull = { hammerhead: [[-17, 3], [-12, -10], [9, -12], [17, -4], [15, 9], [-12, 10]], quaker: ngon(8, 16, Math.PI / 8), shredder: ngon(6, 16) }[species];
  trace(ctx, [[-16, 8], [16, 8], [12, 17], [-12, 17]]);
  ctx.fillStyle = DARK;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  trace(ctx, hull);
  ctx.fillStyle = hot ? '#ffffff' : color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Bolted straps, and scorched pipework where the armour sat.
  ctx.strokeStyle = 'rgba(20,22,30,0.75)';
  ctx.lineWidth = 2.6;
  for (const x of [-9, 9]) {
    trace(ctx, [[x, -9], [x * 1.1, 9]], false);
    ctx.stroke();
  }
  trace(ctx, ngon(8, 8.5, Math.PI / 8));
  ctx.fillStyle = '#12141c';
  ctx.fill();
  neon(ctx, color, 1.4, 1);
}

// ---------------------------------------------------------------- flight

const areaTank = (e) => e.def.reach && (e.mode === 'charge' || e.mode === 'live');

/** Somewhere new to park: roughly your height, clear of you and the other hover tanks, never chasing your X. */
function pickStation(e, g) {
  const p = g.player, low = g.H - GROUND_H - 60, [x0, x1] = e.def.zone;
  let best = null, room = -1;
  for (let i = 0; i < 6; i++) {
    const s = { x: g.W * rand(x0, x1), y: clamp((p.alive ? p.y : g.H * 0.45) + rand(-110, 110), 60, low) };
    let d = 1e9;
    if (p.alive) d = Math.max(0, Math.hypot(p.x - s.x, p.y - s.y) - 120); // it doesn't park on top of you either
    for (const o of g.enemies) if (o !== e && !o.dead && o.def.hover) d = Math.min(d, Math.hypot(o.goal.x - s.x, o.goal.y - s.y));
    if (d > room) [best, room] = [s, d];
  }
  e.goal = best;
  e.moveT = rand(3, 5);
}

/** Thrust toward the station. Force is fixed, so shedding the armour's mass makes it livelier. */
function fly(e, dt, g, maxV) {
  const mass = e.armoured ? 1 : C.coreMass, top = maxV * (e.armoured ? 1 : C.coreSpeed);
  let vx = (e.goal.x - e.x) * 1.3, vy = (e.goal.y + Math.sin(g.time * 1.7 + e.seed) * 9 - e.y) * 1.6;
  const v = Math.max(1, Math.hypot(vx, vy) / top);
  let ax = (vx / v - e.vx) * 3, ay = (vy / v - e.vy) * 3;
  const a = Math.max(1, (Math.hypot(ax, ay) * mass) / C.thrust);
  ax /= a;
  ay /= a;
  e.burn = Math.min(1, (Math.hypot(ax, ay) * mass) / C.thrust); // share of full thrust
  e.vx += ax * dt;
  e.vy += ay * dt;
  // It leans into its thrust, on a springy gimbal that recoil and blasts can kick.
  e.tiltV += ((clamp(ax * 0.0011, -0.3, 0.3) - e.tilt) * 55 - e.tiltV * 6) * dt;
  e.tilt += e.tiltV * dt;
  // Repulsor wash, and dust when it's low over the ground.
  if (Math.random() < 0.25) g.particles.add('glow', e.x + rand(-9, 9), e.y + e.r * 0.8, -e.vx * 0.1, rand(60, 130), 0.22, 5, e.def.color);
  const gy = g.bg.groundY(e.x, g.scroll);
  if (gy - e.y < 130 && Math.random() < 0.25) g.particles.smoke(e.x + rand(-20, 20), gy - 3, rand(-90, 90), rand(-30, -5), 6, 0.7, '#6d5f72');
}

/** The armour goes: plates fly off with the tank's motion plus a kick, and the core lurches up. */
function blowArmour(e, g) {
  e.armoured = false;
  const c = Math.cos(e.tilt), s = Math.sin(e.tilt), { species, tier, color } = e.def;
  const extra = SPIKES.filter(([from]) => tier >= from).map(([, pts]) => [pts, pts[1][0] < 0 ? -2.6 : -0.5]);
  for (const [pts, dir] of PLATES[species].concat(extra)) {
    const [px, py] = centre(pts), v = rand(170, 330), a = dir + e.tilt + rand(-0.3, 0.3);
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    addWreckage(g, {
      shape: 'rod', len: Math.max(...xs) - Math.min(...xs), thick: Math.max(...ys) - Math.min(...ys),
      pts: pts.map(([x, y]) => [x - px, y - py]), color,
      x: e.x + px * c - py * s, y: e.y + px * s + py * c,
      vx: e.vx + Math.cos(a) * v, vy: e.vy + Math.sin(a) * v - 130, a: e.tilt, av: rand(-9, 9), t: 0, rest: false, mass: 0.6,
    });
  }
  e.r = CORE;
  // The repulsors were still holding up the full weight.
  e.vy -= 120;
  e.tiltV += rand(-5, 5);
  g.particles.explosion(e.x, e.y, color, 1.5);
  g.air.burst(e.x, e.y, 55);
  for (let i = 0; i < 5; i++) g.particles.smoke(e.x + rand(-20, 20), e.y + rand(-15, 15), rand(-50, 50), rand(-60, -10), 9, 0.9, '#4a4452');
  g.shake = Math.max(g.shake, 6);
  g.sfx.play('armourBreak');
}

function update(e, dt, g) {
  const p = g.player;
  if (e.armoured && e.hp <= e.maxHp * (1 - C.armourShare)) blowArmour(e, g);
  if (!e.armoured && Math.random() < 0.06) g.particles.add('spark', e.x + rand(-12, 12), e.y + rand(-12, 8), rand(-90, 90), rand(-120, 20), 0.3, 1.6, '#ffd27a');
  e.age += dt;
  e.timer -= dt;
  if (e.age > C.life && e.mode === 'idle') {
    // Out of time: it pulls back off the right edge.
    e.goal = { x: g.W + 220, y: e.y };
    if (e.x > g.W + 70) {
      e.dead = true;
      e.swarm.remove(e);
      return;
    }
  } else if (e.mode !== 'charge' && (e.moveT -= dt) <= 0) pickStation(e, g);
  e.def.attack(e, dt, g, p);
  fly(e, dt, g, e.def.speed * (e.mode === 'live' ? 0.4 : 1));
}

const rest = (e) => {
  e.mode = 'idle';
  e.fireCd = e.def.every * rand(0.85, 1.15);
};
/** Ready to start an attack? (fireCd only runs down on screen; see updateEnemy.) */
const ready = (e, g) => e.mode === 'idle' && e.fireCd <= 0 && e.age < C.life && g.player.alive && e.x < g.W - 20;
/** Area attacks take turns, so there's always open sky somewhere. */
const clearSky = (e, g) => g.enemies.filter((o) => o !== e && !o.dead && areaTank(o)).length < C.maxArea;

// ---------------------------------------------------------------- the three species

const SPECIES = {
  hammerhead: {
    name: 'Hammerhead', zone: [0.6, 0.86],
    stats: (t) => ({ every: C.hammerhead.every[t], shot: C.hammerhead.speed[t] }),
    attack(e, dt, g, p) {
      const c = C.hammerhead, m = e.armoured ? 1 : C.coreMass;
      e.kick = Math.max(0, e.kick - dt * 4);
      // The gun traverses at a limited rate and locks just before it fires.
      if (p.alive && !(e.mode === 'charge' && e.timer < c.lock)) {
        const turn = c.turn[e.def.tier] * dt;
        e.aim += clamp(angleDiff(e.aim, Math.atan2(p.y - e.y, p.x - e.x)), -turn, turn);
      }
      if (ready(e, g)) {
        e.mode = 'charge';
        e.timer = c.charge;
        g.sfx.play('tankCharge');
      } else if (e.mode === 'charge' && e.timer <= 0) {
        const cx = Math.cos(e.aim), cy = Math.sin(e.aim);
        g.fireEnemy('blaster', e.x + cx * MUZZLE, e.y + cy * MUZZLE, e.aim, e.def.shot * g.difficulty.speed, e.def.color);
        g.particles.add('glow', e.x + cx * (MUZZLE + 4), e.y + cy * (MUZZLE + 4), 0, 0, 0.12, 30, '#ffffff');
        for (const s of [-1, 1]) g.particles.smoke(e.x + cx * (MUZZLE - 8) - cy * s * 12, e.y + cy * (MUZZLE - 8) + cx * s * 12, -cy * s * 90 + e.vx, cx * s * 90 + e.vy, 4, 0.45, '#8a7a8e'); // out of the muzzle brake
        // Equal and opposite: the shot shoves the tank back and rocks it.
        e.vx -= (cx * c.recoil) / m;
        e.vy -= (cy * c.recoil) / m;
        e.tiltV += (cy * 1.5 - cx * 1.2) / m;
        e.kick = 1;
        g.sfx.play('blaster');
        rest(e);
      }
    },
  },

  quaker: {
    name: 'Quaker', zone: [0.3, 0.76],
    stats: (t) => ({ every: C.quaker.every[t], reach: C.quaker.reach[t] }),
    attack(e, dt, g) {
      const c = C.quaker;
      for (const w of e.waves) w.r += c.speed * dt;
      e.waves = e.waves.filter((w) => w.r < e.def.reach);
      if (ready(e, g) && clearSky(e, g)) {
        e.mode = 'charge';
        e.timer = c.charge;
        e.left = c.waves[e.def.tier];
        e.goal = { x: e.x + e.vx * 0.3, y: e.y + e.vy * 0.3 }; // brake and hold
        g.sfx.play('quakeCharge');
      } else if (e.mode === 'charge') {
        // Air is drawn in while it charges.
        if (e.left === c.waves[e.def.tier] && Math.random() < 0.5) {
          const a = rand(TAU), d = rand(50, 90);
          g.particles.add('spark', e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, -Math.cos(a) * d * 3, -Math.sin(a) * d * 3, 0.3, 1.8, e.def.color);
        }
        if (e.timer <= 0) {
          e.waves.push({ x: e.x, y: e.y, r: 16, hit: false });
          e.timer = c.gap;
          e.tiltV += rand(-3, 3);
          g.shake = Math.max(g.shake, 5);
          g.sfx.play('shockwave');
          if (--e.left <= 0) {
            rest(e);
            e.moveT = 0.8;
          }
        }
      }
    },
    hurts(e, x, y, r) {
      for (const w of e.waves) {
        const dx = x - w.x, dy = y - w.y, d = Math.hypot(dx, dy) || 1;
        if (Math.abs(d - w.r) < r + C.quaker.width / 2) return { wave: w, nx: dx / d, ny: dy / d };
      }
      return null;
    },
    telegraph(ctx, e, x, y, t) {
      const { color, reach } = e.def;
      if (e.mode === 'charge') drawLimit(ctx, x, y, reach, color, t, 1 - Math.max(0, e.timer) / C.quaker.charge);
      for (const w of e.waves) {
        // The front thins as it spreads its energy over a longer and longer edge.
        const k = 1 - w.r / reach, on = 0.35 + 0.65 * k;
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.r, 0, TAU);
        for (const [lw, c] of [[20, hexToRgba(color, 0.16 * on)], [C.quaker.width, hexToRgba(color, 0.75 * on)], [2, `rgba(255,255,255,${on})`]]) {
          ctx.strokeStyle = c;
          ctx.lineWidth = lw;
          ctx.stroke();
        }
      }
    },
  },

  shredder: {
    name: 'Shredder', zone: [0.32, 0.78],
    stats: (t) => ({ every: C.shredder.every[t], reach: C.shredder.reach[t], beams: C.shredder.beams[t] }),
    attack(e, dt, g) {
      const c = C.shredder, live = e.mode === 'live';
      // The rotor has inertia: it winds up while charging and runs down afterwards.
      const want = e.mode === 'charge' ? c.spin[e.def.tier] * 0.7 : live ? c.spin[e.def.tier] : 0.3;
      e.omega += clamp(want - e.omega, -c.spool * dt, c.spool * dt);
      e.rot += e.omega * e.spinDir * dt;
      e.beam = clamp(e.beam + (live ? dt : -dt) / 0.25, 0, 1);
      if (ready(e, g) && clearSky(e, g)) {
        e.mode = 'charge';
        e.timer = c.charge;
        e.spinDir = Math.random() < 0.5 ? -1 : 1;
        g.sfx.play('sawCharge');
      } else if (e.mode === 'charge' && e.timer <= 0) {
        e.mode = 'live';
        e.timer = c.live[e.def.tier];
        g.sfx.play('sawLive');
      } else if (live && e.timer <= 0) rest(e);
    },
    hurts(e, x, y, r) {
      if (e.mode !== 'live') return null; // harmless as soon as it starts to fade
      const len = CORE * 0.6 + (e.def.reach - CORE * 0.6) * e.beam;
      for (let i = 0; i < e.def.beams; i++) {
        const a = e.rot + (i / e.def.beams) * TAU, rr = r + C.shredder.width / 2;
        if (segDist2(x, y, e.x, e.y, e.x + Math.cos(a) * len, e.y + Math.sin(a) * len) < rr * rr) return { nx: 0, ny: 0 };
      }
      return null;
    },
    telegraph(ctx, e, x, y, t) {
      const { color, reach, beams } = e.def, charging = e.mode === 'charge';
      if (!charging && e.beam <= 0) return;
      const k = charging ? 1 - e.timer / C.shredder.charge : 1;
      drawLimit(ctx, x, y, reach, color, t, charging ? k : e.beam * 0.5);
      const len = charging ? reach : reach * e.beam, start = 12;
      ctx.save();
      ctx.lineCap = 'round';
      if (charging) ctx.setLineDash([5, 8]);
      ctx.beginPath();
      for (let i = 0; i < beams; i++) {
        const a = e.rot + (i / beams) * TAU;
        ctx.moveTo(x + Math.cos(a) * start, y + Math.sin(a) * start);
        ctx.lineTo(x + Math.cos(a) * Math.max(start, len), y + Math.sin(a) * Math.max(start, len));
      }
      const layers = charging ? [[1.4, hexToRgba(color, 0.25 + 0.5 * k)]]
        : [[16, hexToRgba(color, 0.2)], [C.shredder.width, hexToRgba(color, 0.85)], [2, '#ffffff']];
      for (const [lw, c] of layers) {
        ctx.lineWidth = lw;
        ctx.strokeStyle = c;
        ctx.stroke();
      }
      ctx.restore();
    },
  },
};

/** Dashed circle at the edge of an area attack's reach: outside it you're safe. */
function drawLimit(ctx, x, y, r, color, t, k) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = hexToRgba(color, 0.05 + 0.05 * k);
  ctx.fill();
  ctx.setLineDash([10, 9]);
  ctx.lineDashOffset = -t * 40;
  ctx.strokeStyle = hexToRgba(color, 0.3 + 0.5 * k);
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------- drawing

function draw(ctx, e, t) {
  const { species, tier, color } = e.def, hot = e.flash > 0, charging = e.mode === 'charge';
  ctx.rotate(e.tilt);
  // Repulsor glow under the sled.
  const w = e.r * 0.75, y = e.r * 0.85, puls = 1 + Math.sin(t * 38 + e.seed) * 0.2;
  trace(ctx, [[-w, y], [w, y], [w * 0.5, y + 13 * puls], [-w * 0.5, y + 13 * puls]]);
  ctx.fillStyle = hexToRgba(color, 0.35);
  ctx.fill();
  cached(ctx, `hover|${species}|${color}|${hot}`, square(22), (k) => paintCore(k, species, color, hot));
  if (species === 'shredder') {
    ctx.save();
    ctx.rotate(e.rot - e.tilt);
    ctx.strokeStyle = '#e8edf5';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < e.def.beams; i++) {
      const a = (i / e.def.beams) * TAU;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
    }
    ctx.stroke();
    ctx.restore();
  }
  if (e.armoured) {
    cached(ctx, `plates|${species}|${tier}|${hot}`, square(50), (k) => {
      for (const [from, pts] of SPIKES) if (tier >= from) paintPlate(k, pts, color, hot);
      for (const [pts] of PLATES[species]) paintPlate(k, pts, color, hot);
    });
    // Cracks glow through as the armour is worn down.
    const worn = clamp((1 - e.hp / e.maxHp) / C.armourShare, 0, 1);
    if (worn > 0.15) {
      ctx.beginPath();
      for (const [x, y2, s] of [[-26, -6, 1], [2, -25, -1], [24, 2, 1], [-4, 21, -1]]) {
        ctx.moveTo(x - 7 * worn, y2 - 5 * s);
        ctx.lineTo(x, y2 + 2 * s);
        ctx.lineTo(x + 3, y2 - 3 * s);
        ctx.lineTo(x + 9 * worn, y2 + 5 * s);
      }
      ctx.strokeStyle = `rgba(255,170,80,${worn})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  if (species === 'hammerhead') {
    // Heavy blaster cannon, sliding back on its recoil.
    ctx.save();
    ctx.rotate(e.aim - e.tilt);
    // Only the barrel recoils: it slides back into the breech.
    ctx.save();
    ctx.translate(-e.kick * 14, 0);
    cached(ctx, `barrel|${color}|${hot}`, [2, -18, 90, 18], (k) => paintBarrel(k, color, hot));
    if (charging) glow(ctx, color, MUZZLE + 2, 8 + 11 * (1 - e.timer / C.hammerhead.charge));
    ctx.restore();
    cached(ctx, `breech|${color}|${hot}`, [-20, -18, 24, 18], (k) => {
      paintPlate(k, [[-14, -7], [-9, -11], [10, -12], [18, -8], [18, 8], [10, 12], [-9, 11], [-14, 7]], color, hot);
      for (const s of [-1, 1]) paintPlate(k, [[-6, s * 9], [14, s * 9], [11, s * 14], [-3, s * 14]], color, hot); // recoil cylinders
    });
    ctx.restore();
  } else if (charging) glow(ctx, color, 0, 8 + 10 * (1 - Math.max(0, e.timer) / C[species].charge));
}

function glow(ctx, color, x, r) {
  for (const [k, c] of [[1.7, hexToRgba(color, 0.3)], [1, hexToRgba(color, 0.7)], [0.5, '#ffffff']]) {
    ctx.beginPath();
    ctx.arc(x, 0, r * k, 0, TAU);
    ctx.fillStyle = c;
    ctx.fill();
  }
}

/** Armour plates lying around (see debris.js for how they move). */
/** A torn slab of hull, or a boulder: thick edge, lit face and either a glowing tear or a crack. */
function paintChunk(ctx, pts, color, rock) {
  const face = pts.map(([x, y]) => [x * 0.68 - 1.2, y * 0.62 - 1.8]);
  ctx.lineJoin = 'round';
  trace(ctx, pts);
  ctx.fillStyle = rock ? '#4b3f4d' : DARK;
  ctx.fill();
  ctx.strokeStyle = rock ? '#a8929c' : EDGE;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  trace(ctx, face);
  ctx.fillStyle = rock ? '#7d6a78' : STEEL_LIT;
  ctx.fill();
  trace(ctx, rock ? [face[0], [0, 0], face[3]] : [face[1], face[2], face[3]], false);
  ctx.strokeStyle = rock ? '#43384a' : color;
  ctx.lineWidth = rock ? 1.2 : 2.2;
  ctx.stroke();
}

export function drawWreckage(ctx, list) {
  for (const d of list) {
    ctx.save();
    ctx.globalAlpha = clamp((d.life || 7) - d.t, 0, 1);
    ctx.translate(d.x, d.y);
    ctx.rotate(d.a);
    if (d.draw) d.draw(ctx, d);
    else if (d.look) paintChunk(ctx, d.pts, d.color, d.look === 'rock');
    else paintPlate(ctx, d.pts, d.color, false);
    ctx.restore();
  }
}

/** A blaster pulse: a short, fat bolt with a white-hot middle. */
export function drawBlaster(ctx, b, x, y, sprites) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(b.vy, b.vx));
  ctx.drawImage(sprites.glow(b.color, 8), -26, -13, 52, 26);
  for (const [l, w, c] of [[14, 8, b.color], [11, 3.5, '#ffffff']]) {
    ctx.beginPath();
    ctx.moveTo(-l, 0);
    ctx.lineTo(l, 0);
    ctx.lineCap = 'round';
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- setup

for (const [species, s] of Object.entries(SPECIES)) {
  C.colors.forEach((color, tier) => {
    const { stats, ...rules } = s;
    ENEMY_TYPES[`${species}${tier}`] = {
      ...rules, ...stats(tier), hover: true, species, tier, color, r: R, hp: Math.round(C[species].hp * C.hpMul[tier]), score: C.score * (tier + 1),
      speed: C[species].move, fire: [1.5, 2.5], drop: C.drop[tier], update, draw,
      onDeath: (e, g) => {
        if (e.armoured) blowArmour(e, g);
        throwChunks(g, e.x, e.y, 2, { color: e.def.color, size: 13, vx: e.vx, vy: e.vy });
      },
    };
  });
}

export function spawnHoverTank(g, species, tier) {
  // Its own one-ship swarm, so the wave isn't over until it's gone.
  const crew = { total: 1, dead: false, update() {}, remove: (e) => { e.dead = crew.dead = true; return false; } };
  const e = new Enemy(`${species}${tier}`, g.W + 60, rand(0.25, 0.65) * g.H, crew, g.difficulty);
  Object.assign(e, { armoured: true, mode: 'idle', age: 0, moveT: 0, goal: { x: g.W, y: e.y }, tilt: 0, tiltV: 0, kick: 0, waves: [], left: 0, rot: rand(TAU), omega: 0, beam: 0 });
  pickStation(e, g);
  g.enemies.push(e);
  g.swarms.push(crew);
  return e;
}
