// The animals in the MegaZorg, and what each of them does to you. Every attack is something only
// that animal could do, and it's gone when the animal is.
//
//   gaze      the falcon's eye: whatever it looks at burns. But it has to blink, and then you can cross.
//   feathers  the falcon's wings: they hang in the air, find you, and stoop.
//   breath    the lion: breathing in drags you toward it. Then it breathes fire, as chimeras do.
//   charge    the ram: its whole head goes, on a hydraulic neck. No shield stops that.
//   venom     the serpent: it comes round to the front and spits, and what it spits hangs in the air.
//
// Each is called every step while it's happening: (z: the boss, dt, g: the game, p: the player).
import { ZORG as C, GROUND_H, PLAYER, SHIELD, WINGMAN } from './config.js';
import { throwChunks } from './debris.js';
import { blast } from './projectiles.js';
import { puff } from './brood.js';
import { billow, stamp } from './weather.js';
import { piece, AMBER } from './zorgart.js';
import { TAU, rand, clamp, damp, lerp, choose, angleDiff, segDist2, hexToRgba } from './utils.js';

export const VENOM = '#9dff4a';
const NOSE = 84;                                  // from the ram's shoulder to the front of its face
const BURN = [['#fff6d0', '#ffb02e'], ['#ffd27a', '#ff6a1e'], ['#ff8630', '#7a2408']]; // young flame to old

/** How far below level (to the left) one point is from another, in radians. */
const drop = (from, to) => angleDiff(Math.atan2(to.y - from.y, to.x - from.x), Math.PI);

/** Anything on a burning line. A shield of `tier` or better holds it back. */
function sear(g, l, half, tier) {
  const p = g.player, near = (q, r) => segDist2(q.x, q.y, l.x0, l.y0, l.x1, l.y1) < (half + r) ** 2;
  if (p.alive && p.shieldOn && p.shieldTier >= tier) {
    if (near(p, SHIELD.radius) && Math.random() < 0.5) {
      const a = Math.atan2(l.y0 - p.y, l.x0 - p.x) + rand(-0.6, 0.6);
      g.particles.add('spark', p.x + Math.cos(a) * SHIELD.radius, p.y + Math.sin(a) * SHIELD.radius, Math.cos(a) * 220, Math.sin(a) * 220, 0.25, 2.5, p.shieldColor);
      g.sfx.play('deflect');
    }
    return;
  }
  for (const w of p.wings) if (w.level && w.invuln <= 0 && near(w, WINGMAN.hitRadius)) g.wingmanDown(w);
  if (p.alive && p.invuln <= 0 && p.entry <= 0 && near(p, PLAYER.hitRadius)) g.killPlayer();
}

export const BEASTS = {
  // ---------------------------------------------------------------- the falcon

  gaze(z, dt, g, p) {
    const G = C.gaze, on = z.on - z.quick(G.warn), P = g.particles;
    if (z.fresh) {
      // It starts looking on the side you're furthest from.
      const down = drop(z.eye, p) > (G.from + G.to) / 2;
      z.look = { a: down ? G.from : G.to, dir: down ? 1 : -1, open: false, passes: z.rage > 0.5 ? 2 : 1, until: 0 };
      g.sfx.play('gazeOpen');
    }
    const L = z.look, e = z.eye;
    if (on < 0) {
      if (Math.random() < 0.7) { const a = rand(TAU), d = rand(26, 70); P.add('spark', e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, -Math.cos(a) * d * 4, -Math.sin(a) * d * 4, 0.24, rand(1, 2.2), choose([AMBER, '#fff3c4'])); }
      return;
    }
    if (on >= L.until) {
      // The first blink could come at any time, so nowhere is always safe.
      L.open = !L.open;
      L.until = on + (!L.open ? G.shut : L.until ? G.open : rand(0.35, G.open + G.shut));
      g.sfx.play(L.open ? 'gaze' : 'blink');
    }
    L.a += L.dir * G.speed * (1 + 0.25 * z.rage) * dt;
    if (L.dir > 0 ? L.a >= G.to : L.a <= G.from) {
      if (--L.passes <= 0) return z.rest();
      L.dir = -L.dir;
    }
    if (!L.open) return;
    const b = beam(z, g);
    sear(g, b, G.width, 2);
    if (b.lands && Math.random() < 0.8) { // where it touches the road
      P.ember(b.x1, b.y1, rand(-160, 60), -rand(60, 260), rand(0.4, 0.9), rand(1.5, 3), choose(['#ffd27a', '#ff8a2e']));
      if (Math.random() < 0.4) P.smoke(b.x1, b.y1 - 4, rand(-60, 0), -rand(20, 60), rand(4, 9), rand(0.5, 1), '#5a4a44');
    }
  },

  /** The wings open and let feathers go. */
  feathers(z, dt, g, p) {
    const F = C.feathers, on = z.on - F.warn, n = Math.round(lerp(F.count[0], F.count[1], z.rage));
    if (z.fresh) g.sfx.play('wingFlare');
    if (on < 0) return;
    while (z.count < n && on > z.count * F.every) {
      const side = z.count++ % 2 ? -1 : 1, f = z.feather(side, 0, rand(0.2, 1)), b = p.alive && g.fireEnemy('feather', f.x, f.y, f.a, rand(230, 380), '#6d98ff');
      if (!b) continue;
      b.hp = F.hp;
      b.a = f.a;
      b.dive = F.hang + rand(0, 0.16);
      b.go = false;
      b.steel = z.sections.wings.at > 0;
      z.spread.v -= 1.2;
      g.sfx.play('featherAway');
    }
    if (on > n * F.every + 0.5) z.rest();
  },

  // ---------------------------------------------------------------- the lion

  breath(z, dt, g, p) {
    const B = C.breath, warn = z.quick(B.warn), on = z.on - warn, m = z.maw, P = g.particles;
    if (z.fresh) {
      z.jet = null;
      g.sfx.play('zorgBreath');
    }
    if (on < 0) {
      // In. The air comes from everywhere in front of it, and brings you along.
      z.suck = clamp(z.on / 0.4, 0, 1) * clamp(-on / 0.15, 0, 1);
      g.shake = Math.max(g.shake, 1.5 * z.suck);
      for (let i = 0; i < 2; i++) {
        const a = Math.PI + rand(-0.75, 0.75), d = rand(110, 640), x = m.x + Math.cos(a) * d, y = m.y + Math.sin(a) * d, s = P.add('spark', x, y, -Math.cos(a) * rand(360, 600), -Math.sin(a) * rand(360, 600), rand(0.25, 0.55), rand(1, 2), choose(['#ffd9a8', '#ffb35a', '#fff3dc']));
        if (s) s.drag = -0.8;
      }
      return;
    }
    z.suck = 0;
    const want = Math.PI - clamp(p.alive ? drop(m, p) : 0, -0.62, 0.42);
    if (z.jet === null) { // out, with a roar that shoves everything back
      z.jet = want;
      z.vx += 150;
      z.lean.v += 0.4;
      g.shake = Math.max(g.shake, 11);
      if (p.alive && !p.shieldOn) p.knockX -= B.shove;
      g.air.burst(m.x - 20, m.y, 140);
      for (let k = 0; k < 3; k++) P.ring(m.x, m.y, k % 2 ? '#fff3dc' : '#ffb35a', 20 + k * 16, 220 + k * 50, 0.42 + k * 0.08, 4 - k);
      g.sfx.play('zorgRoar');
      g.sfx.play('fireBreath');
    }
    if (on < B.time) {
      z.jet += clamp(angleDiff(z.jet, want), -B.turn * dt, B.turn * dt);
      g.shake = Math.max(g.shake, 3.5);
      z.vx += 240 * dt; // it's a rocket, if you're holding on to it
      // Just fast enough for the flames to reach the far side before they go out.
      const reach = Math.max(420, m.x - 40), v = (reach * B.drag) / (1 - Math.exp(-B.drag * B.hot * B.life));
      while (z.count < on / B.every) {
        z.count++;
        const b = p.alive && g.fireEnemy('flame', m.x + rand(-6, 6), m.y + rand(-5, 5), z.jet + rand(-B.spread, B.spread), v * rand(0.86, 1.06), '#ff8a2e');
        if (!b) continue;
        b.span = B.life * rand(0.9, 1.12);
        b.seed = rand(TAU);
        b.spin = rand(-3, 3);
        b.size = B.size[0];
      }
    }
    if (on > B.time + 0.6) z.rest();
  },

  // ---------------------------------------------------------------- the ram

  charge(z, dt, g, p) {
    const R = C.charge, P = g.particles, home = z.ramHome;
    if (z.fresh) {
      z.stage = 'aim';
      z.lockAt = z.quick(R.warn) - R.lock;
      g.sfx.play('ramSnort');
    }
    const front = z.ramNose;
    if (z.stage === 'aim') {
      // Head down, steam from its nose, and it lines up on you. After that it's committed.
      if (z.on < z.lockAt || z.line === undefined) z.line = Math.PI - clamp(p.alive ? drop(home, p) : 0, -0.42, 0.62);
      z.reach = reachOf(z, g);
      if (Math.random() < 0.5) P.smoke(front.x + 8, front.y + 8, -rand(60, 170), rand(10, 60), rand(2, 5), rand(0.3, 0.6), '#e6e2da');
      if (z.on < z.lockAt + R.lock) return;
      z.stage = 'go';
      z.ramV = 0;
      z.brushed = false;
      z.vx += 300; // it weighs as much as you'd think
      z.lean.v += 0.9;
      g.air.burst(home.x, home.y, 90);
      g.shake = Math.max(g.shake, 9);
      for (let i = 0; i < 9; i++) P.smoke(home.x + rand(-20, 20), home.y + rand(-20, 20), rand(-40, 160), rand(-90, 90), rand(7, 14), rand(0.5, 1), '#d8d4cc');
      g.sfx.play('ramGo');
    } else if (z.stage === 'go') {
      z.ramV = Math.min(R.speed, z.ramV + R.accel * dt);
      z.out = Math.min(z.reach, z.out + z.ramV * dt);
      for (let i = 0; i < 2; i++) P.add('spark', front.x + rand(0, 90), front.y + rand(-34, 34), rand(100, 420), rand(-60, 60), rand(0.12, 0.3), rand(1, 2.4), choose(['#ffd98a', '#ffffff', '#ffb35a']));
      // The air it pushes aside pushes you.
      const dy = p.y - front.y;
      if (!z.brushed && p.alive && Math.abs(p.x - front.x) < 60 && Math.abs(dy) < 120) {
        z.brushed = true;
        p.knockY += Math.sign(dy || 1) * R.wash * (1 - Math.abs(dy) / 160);
      }
      if (z.out < z.reach) return;
      z.stage = 'hold';
      z.held = R.hold;
      slam(g, z.ramNose);
    } else if (z.stage === 'hold') {
      if ((z.held -= dt) > 0) return;
      z.stage = 'back';
      g.sfx.play('ramBack');
    } else {
      z.out = Math.max(0, z.out - Math.min(R.back, 60 + z.out * 9) * dt);
      if (z.out > 0.5) return;
      z.out = 0;
      z.vx += 60;
      g.shake = Math.max(g.shake, 5);
      g.sfx.play('nukeGrip');
      if (z.rage < 0.4 || z.shots) return z.rest();
      z.shots = 1; // and again, somewhere else
      z.stage = 'aim';
      z.on = 0;
      z.lockAt = R.again - R.lock;
      g.sfx.play('ramSnort');
    }
  },

  // ---------------------------------------------------------------- the serpent

  venom(z, dt, g, p) {
    const V = C.venom, on = z.on - z.quick(V.warn), n = V.volleys + (z.rage > 0.5 ? 1 : 0), m = z.fangs;
    if (z.fresh) g.sfx.play('hiss');
    if (Math.random() < 0.35) g.particles.add('spark', m.x, m.y, rand(-20, 10), rand(20, 90), 0.4, rand(1.4, 2.6), VENOM);
    if (on < 0) return;
    while (z.count < n && on > z.count * V.gap) {
      const turn = rand(TAU);
      z.count++;
      if (p.alive) for (let i = 0; i < V.globs; i++) {
        // One for you, and the rest where you might go.
        const a = turn + (i / (V.globs - 1)) * Math.PI + rand(-0.4, 0.4), d = i ? rand(...V.wide) : 0;
        spit(g, m.x, m.y, clamp(p.x + Math.cos(a) * d, 40, g.W * 0.62), clamp(p.y + Math.sin(a) * d, 46, g.H - GROUND_H - 12));
      }
      z.snake.vx += 300; // it kicks
      z.snake.vy += 90;
      g.sfx.play('spit');
    }
    if (on > n * V.gap + 0.5) z.rest();
  },
};

// ------------------------------------------------------------- the falcon's beam

/** From its eye to the far side, or to the road if it gets there first. */
export function beam(z, g) {
  const e = z.eye, a = z.look.a, c = -Math.cos(a), s = Math.sin(a), floor = g.H - GROUND_H + 4;
  const far = 1700, down = s > 0.01 ? (floor - e.y) / s : far, l = Math.min(far, down);
  return { x0: e.x, y0: e.y, x1: e.x + c * l, y1: e.y + s * l, lands: down < far && e.x + c * down > -20 };
}

function drawGaze(ctx, z, g, t) {
  const G = C.gaze, L = z.look, b = beam(z, g), k = clamp(z.on / z.quick(G.warn), 0, 1), steel = z.sections.head.at > 0, hot = steel ? '#ff5a3a' : '#ffc24a';
  const line = (w, color) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke(); };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  if (!L.open) {
    // Where it's looking, and which way it's about to go.
    const a = L.a + L.dir * (k < 1 ? 0.34 : 0.12), q = 900;
    ctx.fillStyle = hexToRgba(hot, 0.05 + 0.08 * k);
    ctx.beginPath();
    ctx.moveTo(b.x0, b.y0);
    ctx.lineTo(b.x0 - Math.cos(L.a) * q, b.y0 + Math.sin(L.a) * q);
    ctx.lineTo(b.x0 - Math.cos(a) * q, b.y0 + Math.sin(a) * q);
    ctx.fill();
    ctx.setLineDash([16, 12]);
    ctx.lineDashOffset = -t * 220;
    line(1.8, hexToRgba(hot, k < 1 ? 0.25 + 0.6 * k : 0.4));
    ctx.restore();
    return;
  }
  const w = G.width + Math.sin(t * 70) * 1.4;
  line(w * 5, hexToRgba(hot, 0.16));
  line(w * 2.5, hexToRgba(hot, 0.5));
  line(w * 1.7, steel ? 'rgba(255,190,170,0.9)' : 'rgba(255,232,170,0.9)');
  line(w * 0.8, '#ffffff');
  const S = g.sprites;
  for (const [x, y, r] of [[b.x0, b.y0, 46], ...(b.lands ? [[b.x1, b.y1, 62]] : [])]) ctx.drawImage(S.glow(hot, 20), x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

// ------------------------------------------------------------- feathers

/** One loses way, hangs, turns to find you, then stoops. */
export function flyFeather(g, b, dt) {
  const F = C.feathers, p = g.player;
  if (b.t < b.dive) {
    const k = Math.exp(-3.4 * dt);
    b.vx *= k;
    b.vy = b.vy * k + 34 * dt;
    b.a += angleDiff(b.a, Math.atan2(p.y - b.y, p.x - b.x)) * damp(b.t > b.dive * 0.45 ? 9 : 0.6, dt);
    return;
  }
  if (!b.go) {
    b.go = true;
    b.speed = F.speed;
    g.sfx.play('featherDive');
  }
  const v = Math.min(b.speed, Math.hypot(b.vx, b.vy) + 2600 * dt);
  b.vx = Math.cos(b.a) * v;
  b.vy = Math.sin(b.a) * v;
  if (Math.random() < 0.5) g.particles.add('glow', b.x, b.y, 0, 0, 0.18, 4, '#8fb0ff');
}

export function drawFeather(ctx, b, x, y, sprites) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(b.a);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(sprites.glow(b.go ? '#ff8a4a' : '#6d98ff', 8), -30, -14, 60, 28);
  ctx.globalCompositeOperation = 'source-over';
  ctx.scale(0.5, 0.5);
  ctx.translate(-52, 0);
  piece(ctx, b.steel ? 'feather.steel' : 'feather.gold', { glow: 1 });
  ctx.restore();
}

// ------------------------------------------------------------- fire

/** Burning gas: the air stops it, it swells as it slows, and being hot, it rises. */
export function flyFlame(g, b, dt) {
  const B = C.breath, k = b.t / b.span, q = Math.exp(-B.drag * dt);
  b.vx *= q;
  b.vy = b.vy * q - B.rise * dt + Math.sin(b.seed + b.t * 9) * 120 * k * dt;
  b.size = lerp(B.size[0], B.size[1], Math.sqrt(Math.min(1, k)));
  b.r = b.size * 0.66;
  // It splashes along the road rather than going through it.
  const low = g.bg.groundY(b.x, g.scroll) - b.size * 0.4;
  if (b.y > low) {
    b.y = low;
    b.vy = -Math.abs(b.vy) * 0.12;
  }
  if (k < B.hot) return;
  b.dead = true;
  if (Math.random() < 0.45) g.particles.smoke(b.x, b.y, b.vx * 0.5, b.vy - 30, b.size * 0.4, rand(0.5, 0.9), '#4a3a38');
  if (Math.random() < 0.3) g.particles.ember(b.x, b.y, b.vx * 0.6 + rand(-40, 40), b.vy - rand(20, 90), rand(0.5, 1), rand(1.2, 2.6), '#ff9a3c');
}

export function drawFlame(ctx, b, x, y) {
  const k = b.t / b.span / C.breath.hot, [light, dark] = BURN[k < 0.22 ? 0 : k < 0.6 ? 1 : 2], r = b.size * 1.35;
  ctx.save();
  ctx.translate(x, y);
  if (k < 0.3) { // still a jet: drawn out along the way it's going
    const long = 1 + 1.7 * (1 - k / 0.3);
    ctx.rotate(Math.atan2(b.vy, b.vx));
    ctx.scale(long, 1);
  } else ctx.rotate(b.seed + b.t * b.spin);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, 1.2 - 0.85 * k);
  stamp(ctx, billow(light, dark, Math.floor(b.seed * 3) % 4), 0, 0, r);
  if (k < 0.5) { // white hot in the middle, at first
    ctx.globalAlpha = 0.8 * (1 - k * 2);
    stamp(ctx, billow('#ffffff', '#ffd98a', 1), 0, 0, r * 0.62);
  }
  ctx.restore();
}

// ------------------------------------------------------------- the ram

/** How far it can go before its nose meets the edge of the screen, the road or the roof. */
function reachOf(z, g) {
  const h = z.ramHome, c = -Math.cos(z.line), s = Math.sin(z.line);
  const wall = (h.x - 20) / Math.max(0.2, c), floor = s > 0.01 ? (g.H - GROUND_H - 12 - h.y) / s : 1e4, roof = s < -0.01 ? (h.y - 14) / -s : 1e4;
  return Math.max(70, Math.min(wall, floor, roof) - NOSE);
}

function slam(g, { x, y }) {
  const P = g.particles, road = y > g.H - GROUND_H - 60;
  g.shake = Math.max(g.shake, 17);
  g.air.burst(x, y, 130);
  P.ring(x, y, '#ffe2a0', 12, 190, 0.4, 6);
  P.ring(x, y, '#ffffff', 8, 120, 0.3, 3);
  for (let i = 0; i < 22; i++) P.add('spark', x, y, rand(-60, 520), rand(-380, 380), rand(0.2, 0.5), rand(1.4, 3), i % 3 ? '#ffd27a' : '#ffffff');
  for (let i = 0; i < 10; i++) P.smoke(x + rand(-10, 40), y + rand(-24, 24), rand(-20, 170), rand(-130, 30), rand(7, 15), rand(0.6, 1.2), '#6b5f58');
  if (road) throwChunks(g, x + 20, g.H - GROUND_H - 6, 4, { color: '#4a5270', size: 12, vx: 120, vy: -220 });
  g.sfx.play('ramHit');
}

function drawLane(ctx, z, t) {
  const n = z.ramNose, l = z.reach - z.out + 6, k = clamp(z.on / Math.max(0.1, z.lockAt), 0, 1), locked = z.on >= z.lockAt, H = 40, flash = locked && Math.floor(t * 24) % 2, color = flash ? '#ffffff' : locked ? '#ff5a3a' : '#ffbe3c';
  if (l < 20) return;
  ctx.save();
  ctx.translate(n.x, n.y);
  ctx.rotate(z.line);
  const q = ctx.createLinearGradient(0, 0, l, 0);
  q.addColorStop(0, hexToRgba(color, 0.05 + 0.2 * k));
  q.addColorStop(1, hexToRgba(color, 0.03 + 0.08 * k));
  ctx.fillStyle = q;
  ctx.fillRect(0, -H, l, H * 2);
  ctx.strokeStyle = hexToRgba(color, 0.3 + 0.5 * k);
  ctx.lineWidth = 2;
  ctx.setLineDash(locked ? [] : [14, 9]);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, s * H);
    ctx.lineTo(l, s * H);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // Which way it's coming.
  ctx.lineWidth = 5;
  ctx.lineJoin = 'miter';
  for (let i = 0; i < 6; i++) {
    const u = (i / 6 + t * (locked ? 1.6 : 0.7)) % 1, x = u * l;
    ctx.strokeStyle = hexToRgba(color, (0.12 + 0.5 * k) * Math.sin(u * Math.PI));
    ctx.beginPath();
    ctx.moveTo(x - 16, -22);
    ctx.lineTo(x, 0);
    ctx.lineTo(x - 16, 22);
    ctx.stroke();
  }
  ctx.restore();
}

/** Its neck: steel sleeves, each sliding out of the last, with the hoses that drive them. */
export function drawNeck(ctx, from, to) {
  const l = Math.hypot(to.x - from.x, to.y - from.y);
  if (l < 8) return;
  const n = Math.min(6, 2 + Math.floor(l / 90)), bar = (x0, x1, r, stops) => {
    const q = ctx.createLinearGradient(0, -r, 0, r);
    stops.forEach(([o, c]) => q.addColorStop(o, c));
    ctx.fillStyle = '#07060c';
    ctx.fillRect(x0 - 1.5, -r - 1.8, x1 - x0 + 3, r * 2 + 3.6);
    ctx.fillStyle = q;
    ctx.fillRect(x0, -r, x1 - x0, r * 2);
  };
  ctx.save();
  ctx.translate(from.x, from.y);
  ctx.rotate(Math.atan2(to.y - from.y, to.x - from.x));
  ctx.lineCap = 'round';
  for (const [s, color] of [[1, '#b03a24'], [-1, '#2343bd']]) { // they hang when it's slack
    const sag = 16 + 40 * Math.exp(-l / 260);
    for (const [w, c] of [[7, '#07060c'], [4.4, color], [1.2, 'rgba(255,255,255,0.45)']]) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(0, s * 13);
      ctx.quadraticCurveTo(l * 0.5, s * 13 + sag, l, s * 11);
      ctx.stroke();
    }
  }
  for (let i = 0; i < n; i++) {
    const r = 18 - i * (9 / n), x0 = (l * i) / n, x1 = (l * (i + 1)) / n;
    bar(x0, x1, r, [[0, '#39435a'], [0.26, '#e8f0ff'], [0.42, '#93a3c0'], [1, '#1c2231']]);
    bar(x1 - 9, x1, r + 2.5, [[0, '#7a4a0c'], [0.28, '#fff0b8'], [0.5, '#d2942a'], [1, '#4a2806']]);
  }
  ctx.restore();
}

// ------------------------------------------------------------- venom

/** A glob of it, thrown so that it's at (tx, ty) when it bursts. */
function spit(g, x, y, tx, ty) {
  const V = C.venom, b = g.fireEnemy('venom', x, y, 0, 0, VENOM);
  if (!b) return;
  b.fuse = V.flight * rand(0.9, 1.12);
  b.vx = (tx - x) / b.fuse;
  b.vy = (ty - y) / b.fuse - 0.5 * V.gravity * b.fuse;
  b.hp = V.hp;
  b.tx = tx;
  b.ty = ty;
}

export function updateVenom(b, dt, g) {
  const p = g.player, V = C.venom;
  b.vy += V.gravity * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if (Math.random() < 0.5) g.particles.add('spark', b.x, b.y, b.vx * 0.2 + rand(-24, 24), b.vy * 0.2 + rand(-10, 40), rand(0.2, 0.45), rand(1.2, 2.6), VENOM);
  const close = p.alive && p.invuln <= 0 && segDist2(p.x, p.y, b.px, b.py, b.x, b.y) < 15 * 15;
  if (b.t < b.fuse && b.y + 5 < g.bg.groundY(b.x, g.scroll) && !close) return;
  b.dead = true;
  blast(g, b.x, b.y, V.splash, VENOM, true, 'venomSplash');
  for (let i = 0; i < 9; i++) g.particles.add('spark', b.x, b.y, rand(-210, 210), rand(-260, 40), rand(0.25, 0.6), rand(1.6, 3.4), i % 3 ? VENOM : '#f0ffd0');
  for (let i = 0; i < V.puffs; i++) puff(g, b.x + rand(-10, 10), b.y + rand(-10, 10), rand(-120, 120), rand(-110, 60), { look: 3, size: V.size, life: V.life });
}

export function drawVenom(ctx, b, x, y, t, sprites) {
  const v = Math.hypot(b.vx, b.vy), s = clamp(v / 520, 0, 0.7);
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(sprites.glow(VENOM, 10), -22, -22, 44, 44);
  ctx.globalCompositeOperation = 'source-over';
  ctx.rotate(Math.atan2(b.vy, b.vx));
  const w = 1 + 0.12 * Math.sin(t * 22 + b.tx);
  ctx.fillStyle = '#143d10';
  ctx.beginPath();
  ctx.ellipse(-3 * s, 0, 9.5 * (1 + s), 8 / (1 + s * 0.6), 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = VENOM;
  ctx.beginPath();
  ctx.ellipse(-3 * s, 0, 7.6 * (1 + s) * w, 6.2 / (1 + s * 0.6) / w, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f4ffd8';
  ctx.beginPath();
  ctx.ellipse(2, -2, 2.6, 1.6, -0.4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Where one will land. */
export function drawVenomMark(ctx, b, t) {
  const k = clamp(b.t / b.fuse, 0, 1);
  ctx.save();
  ctx.strokeStyle = hexToRgba(VENOM, 0.2 + 0.5 * k);
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 6]);
  ctx.lineDashOffset = t * 26;
  ctx.beginPath();
  ctx.arc(b.tx, b.ty, C.venom.splash + 8 * (1 - k), 0, TAU);
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------- over everything

/** The beam, and the lane the ram is about to come down. */
export function drawBeasts(ctx, z, t) {
  if (z.state !== 'fight' || z.fresh) return;
  if (z.mode === 'gaze') drawGaze(ctx, z, z.game, t);
  if (z.mode === 'charge' && z.stage === 'aim') drawLane(ctx, z, t);
}
