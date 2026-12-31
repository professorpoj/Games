// Waves 61 to 65: outrunning the implosion.
//
// Each of these waves is a stretch of the way out, and it's over when you've flown it. Nothing has
// to be shot down. THROTTLE is wide open for this: whether or not you ever found a T, it burns for
// as long as it can and refuels in seconds.
//
//   The implosion  really is behind you. It comes on at its own speed, so when you coast it rolls
//                  in from the left, and when you burn it drops back. If it touches you the ship's gone.
//   Blast doors    are shutting all the way along. They start when you're a set distance off, so
//                  the faster you come the wider they still are. They're solid: fly into one and
//                  you stop dead, and have to slide along it to the gap with the implosion coming.
//   Blockades      hang still in the way. There's always a clear line through them, straight from
//                  one door to the next, and at full throttle they're gone before they can take aim.
//
// Everything here has a place along the course, `at`. On the screen that's at `at - dist`.
import { RUN as C, FINALE, SCROLL_SPEED, GROUND_H } from './config.js';
import { Enemy, ENEMY_TYPES } from './enemies.js';
import { canvas, soft, stamp } from './weather.js';
import { keep, develop, lit, poly, line, block, drum, seam, smooth } from './paint.js';
import { rand, choose, clamp, lerp } from './utils.js';

const NOSE = 24, TAIL = 16, BELLY = 8; // your ship, as far as a door is concerned
const GO = '#5dffa0', STEER = '#ffb347';

export class Run {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.flying = false;            // a wave's stretch is being flown (not the pause between two)
    this.dist = this.pdist = 0;     // how far along it you are
    this.lead = C.lead * C.respite; // how far behind you the implosion is
    this.doors = [];
    this.ahead = [];                // blockades that haven't come into sight yet
    this.down = false;              // you've lost a ship, and the next one isn't in yet
    this.stuck = 0;                 // seconds since you were last up against a door
    this.took = false;              // it got your last ship
  }

  /** How fast you're going, all told. */
  get speed() {
    return SCROLL_SPEED + this.game.throttle.v;
  }
  /** 0: as far ahead of it as you can get. 1: it has you. */
  get near() {
    return 1 - this.lead / C.lead;
  }
  /** Where its rim is on the screen. */
  get edge() {
    return lerp(-46, this.game.W * C.reach, this.near ** 2.2) + this.game.finale.surge * 22;
  }
  /** 0 to 1, over the last stretch before it gets you: how hard it pulls, and how loud it is. */
  get grip() {
    return clamp((this.near - 0.5) / 0.35, 0, 1);
  }
  /** How much of this wave's stretch is behind you, 0 to 1. */
  get progress() {
    return this.flying ? clamp(this.dist / C.leg, 0, 1) : 0;
  }

  // ---------------------------------------------------------------- the course

  /** Lay out a wave: doors all the way along, and ships between most of them. */
  begin(wave) {
    const g = this.game, n = clamp(wave - FINALE.wave - 1, 0, FINALE.waves - 1), floor = g.H - GROUND_H;
    this.flying = true;
    this.dist = this.pdist = 0;
    this.doors = [];
    this.ahead = [];
    this.skin = g.bg.key;
    g.throttle.fuel = 1;
    let c = floor * 0.5, last = null;
    for (let at = g.W + C.door.first; at < C.leg - 300; at += C.door.every[n] * rand(0.92, 1.08)) {
      const by = rand(...C.door.shift), way = c < 180 ? 1 : c > floor - 180 ? -1 : choose([-1, 1]);
      c = clamp(c + by * way, 118, floor - 118);
      const door = { at, c, open: C.door.open[n], t: 0, y0: 0, y1: 0, done: false, through: false };
      this.doors.push(door);
      if (last && Math.random() < C.crowd[n]) this.ahead.push(this.blockade(last, door, n));
      last = door;
    }
  }

  /** Ships either side of the clear line from one door to the next. */
  blockade(a, b, n) {
    const top = 34, low = this.game.H - GROUND_H - 18, at = lerp(a.at, b.at, 0.54), slots = [];
    const lane = (dx) => lerp(a.c, b.c, smooth(clamp((at + dx - a.at) / (b.at - a.at), 0, 1)));
    const type = choose(C.ships), r = ENEMY_TYPES[type].r;
    /** A column of them from the edge of the lane outward. */
    const column = (kind, side, dx, most) => {
      const q = ENEMY_TYPES[kind].r;
      let y = lane(dx) + side * (C.lane + q);
      for (let i = 0; i < most && y > top && y < low; i++, y += side * (q * 2 + 16)) slots.push({ type: kind, dx, y });
    };
    const roomy = lane(0) > (top + low) / 2 ? -1 : 1; // the side with more space
    const form = choose(n > 0 ? ['picket', 'steps', 'pack', 'flagship'] : ['picket', 'steps', 'pack']);
    if (form === 'picket') for (const s of [-1, 1]) column(type, s, 0, 5);
    else if (form === 'steps') for (const s of [-1, 1]) column(type, s, s * 150, 5);
    else if (form === 'pack') for (const dx of [-r * 1.5, r * 1.5]) for (const s of [-1, 1]) column(type, s, dx, s === roomy ? 3 : 1);
    else {
      column('bulwark', roomy, 0, 1);
      column('drone', -roomy, 40, 4);
      column('drone', -roomy, 90, 3);
    }
    return { at, slots };
  }

  // ---------------------------------------------------------------- flying it

  update(dt) {
    this.chase(dt);
    this.fly(dt);
  }

  fly(dt) {
    const g = this.game, p = g.player;
    this.pdist = this.dist;
    if (!this.flying) return;
    this.dist += this.speed * dt;
    while (this.ahead.length && this.ahead[0].at - 240 - this.dist < g.W) g.swarms.push(new Blockade(this, this.ahead.shift()));
    this.stuck += dt;
    for (const d of this.doors) {
      const x = d.at - this.dist;
      if (x - p.x < C.door.sees) d.t += dt;
      const w = Math.max(C.door.least, d.open - C.door.close * d.t);
      d.y0 = d.c - w / 2;
      d.y1 = d.c + w / 2;
      if (x < g.W + 40) {
        this.meet(d, x, dt);
        this.stop(d, x, g.pBullets.list);
        this.stop(d, x, g.eBullets.list);
      }
      if (!d.done && x + C.door.thick < p.x - TAIL) {
        d.done = true;
        if (p.alive && this.speed > 600) g.sfx.play('doorPass');
      }
    }
    while (this.doors.length && this.doors[0].at - this.dist < -160) this.doors.shift();
    if (this.dist >= C.leg) this.flying = false;
  }

  /** The implosion comes after you: faster the further ahead you are, so it's never out of mind. */
  chase(dt) {
    const g = this.game, p = g.player;
    if (!p.alive) {
      this.down = true;
      return;
    }
    if (this.down) {
      this.down = false;
      this.lead = Math.max(this.lead, C.lead * C.respite);
    }
    const gain = this.speed - lerp(...C.chase, this.lead / C.lead);
    this.lead = clamp(this.lead + (this.flying ? gain : Math.max(0, gain)) * dt, 0, C.lead); // it waits while you change levels
    const x = this.edge;
    // Whatever it reaches is gone.
    if (x > -20) for (const e of g.enemies) if (!e.dead && e.x < x) {
      e.swarm.remove(e, false);
      g.particles.add('glow', e.x, e.y, -260, 0, 0.3, 15, '#cbb8ff');
    }
    if (x > 0) for (const b of g.eBullets.list) if (b.x < x) b.dead = true;
    if (p.x - 6 > x || p.invuln > 0 || p.entry > 0 || g.state !== 'playing') return;
    g.particles.text(Math.max(p.x, 150), p.y - 40, 'THE IMPLOSION GOT YOU', '#d9c2ff', 17);
    g.particles.ring(p.x, p.y, '#d9c2ff', 120, 6, 0.5, 5);
    g.sfx.play('surge');
    p.shieldOn = false;
    g.killPlayer();
    this.took = g.lives <= 0;
  }

  /** Another piece of the planet goes, and it jumps closer. */
  lunge() {
    if (this.flying) this.lead = Math.max(Math.min(this.lead, C.lead * 0.3), this.lead - C.lunge);
  }

  /** A NUKE takes the doors and the ships with it, and pushes the implosion back. The distance is still there. */
  sweep() {
    this.doors = [];
    this.ahead = [];
    this.lead = C.lead;
  }

  /** You and a door. */
  meet(d, x, dt) {
    const g = this.game, p = g.player, into = p.x + NOSE - x;
    if (!p.alive || d.through || into < 0 || p.x - TAIL > x + C.door.thick) return;
    if (p.invuln > 0 || p.entry > 0) {
      d.through = true; // a new ship flies straight through
      return;
    }
    const top = d.y0 + BELLY, low = d.y1 - BELLY;
    if (p.y >= top && p.y <= low) return; // through the gap
    const P = g.particles, v = this.speed, side = p.y < top ? -1 : 1;
    if (into > 16 + v * dt * 1.5) {
      // Already inside: it's the edge of the leaf, closing on you.
      p.y = clamp(p.y, top, low);
      if (p.vy * side > 0) p.vy = 0;
      if (Math.random() < 0.5) P.add('spark', p.x + rand(-14, 18), p.y + side * BELLY, -rand(200, 600), -side * rand(20, 160), rand(0.15, 0.35), 2, '#ffd27a');
      g.sfx.play('slide', 0.7);
      return;
    }
    // Into its face. You've stopped, so the world has too, all but what's behind you.
    p.x -= into;
    p.vx = Math.min(p.vx, 0);
    if (v > 260 && this.stuck > 0.25) {
      const hard = clamp(v / 1100, 0.35, 1);
      g.shake = Math.max(g.shake, 22 * hard);
      g.flash = Math.max(g.flash, 0.16 * hard);
      P.ring(p.x + NOSE, p.y, '#ffd27a', 6, 90 * hard, 0.35, 4);
      for (let i = 0; i < 30 * hard; i++) P.add('spark', p.x + NOSE, p.y, -rand(60, 520), rand(-420, 420), rand(0.25, 0.7), rand(1.5, 3), i % 3 ? '#ffd27a' : '#ffffff');
      g.sfx.play('doorHit', hard);
      try {
        navigator.vibrate?.(60);
      } catch {
        /* unsupported */
      }
    } else {
      if (Math.random() < 0.4) P.add('spark', p.x + NOSE, p.y, -rand(40, 240), rand(-60, 60) - side * 120, rand(0.15, 0.4), 2, '#ffd27a');
      g.sfx.play('slide', 0.5);
    }
    this.stuck = 0;
    g.throttle.v = -SCROLL_SPEED;
    p.y -= side * C.door.slip * dt; // it slides you toward the gap
  }

  /** Doors stop shots. */
  stop(d, x, list) {
    const g = this.game;
    for (const b of list) {
      if (b.dead || b.kind === 'pnuke' || b.x < x || b.x > x + C.door.thick || (b.y > d.y0 && b.y < d.y1)) continue;
      b.dead = true;
      if (list !== g.pBullets.list || g.detonate(b)) continue;
      g.particles.hit(b.x, b.y, '#ffd27a');
      g.missileBurst(b);
    }
  }

  /** How far a beam gets before a door's in the way, up to `far`. */
  sight(x, y, dx, dy, far) {
    for (const d of this.doors) {
      const s = (d.at - this.dist - x) / dx, at = y + dy * s;
      if (s > 0 && s < far && (at < d.y0 || at > d.y1)) return s;
    }
    return far;
  }

  // ---------------------------------------------------------------- drawing

  /** The doors, and the lights that lead you to the next one. */
  draw(ctx, alpha) {
    if (!this.flying) return;
    const g = this.game, p = g.player, H = g.H, T = C.door.thick, dist = lerp(this.pdist, this.dist, alpha);
    const next = this.doors.find((d) => d.at + T - dist > p.x);
    if (next) this.guide(ctx, next, next.at - dist);
    for (const d of this.doors) {
      const x = d.at - dist;
      if (x > g.W + 40) break;
      if (x < -T - 30) continue;
      const img = leaf(this.skin), blink = Math.sin(g.time * 13) > 0;
      if (d.y0 > 0) ctx.drawImage(img, x - 12, d.y0 - TALL, T + 24, TALL);
      if (d.y1 < H) {
        ctx.save();
        ctx.translate(x - 12, d.y1 + TALL);
        ctx.scale(1, -1);
        ctx.drawImage(img, 0, 0, T + 24, TALL);
        ctx.restore();
      }
      // Warning lamps on both edges.
      ctx.globalCompositeOperation = 'lighter';
      const lamp = soft('#ff3b4e');
      if (blink) for (const y of [d.y0 - 27, d.y1 + 27]) stamp(ctx, lamp, x + T / 2, y, 30);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  /** Two rails of light running out from the gap: green when you're lined up with it. */
  guide(ctx, d, x) {
    const p = this.game.player, far = 1250, ok = p.y > d.y0 + BELLY && p.y < d.y1 - BELLY, k = clamp((C.door.sees - (x - p.x)) / 700, 0, 1);
    if (k <= 0) return;
    const q = ctx.createLinearGradient(x - far, 0, x, 0), color = ok ? GO : STEER;
    q.addColorStop(0, lit(color, 0));
    q.addColorStop(1, lit(color, 0.85 * k));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = q;
    ctx.setLineDash([34, 22]);
    ctx.lineDashOffset = -this.game.time * 420;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (const y of [d.y0, d.y1]) {
      ctx.moveTo(x - far, y);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }
}

/** Ships holding their place in the way. It stands in for a Swarm, but it doesn't go anywhere: you do. */
class Blockade {
  constructor(run, { at, slots }) {
    const g = run.game;
    this.run = run;
    this.at = at;
    this.leaders = [];
    this.members = slots.map(({ type, dx, y }) => {
      const e = new Enemy(type, at + dx - run.dist, y, this, g.difficulty);
      e.berth = { dx, y };
      g.enemies.push(e);
      return e;
    });
    this.total = this.members.length;
    this.escaped = 0;
    this.dead = !this.total;
  }

  get count() {
    return this.members.length;
  }

  update() {
    // Each is put back where it was a moment ago and given the speed the world's going by at, and
    // Game.updateEnemies moves it on from there (so it's drawn smoothly in between).
    const { pdist, speed } = this.run;
    for (const e of this.members.slice()) {
      e.x = this.at + e.berth.dx - pdist;
      e.vx = -speed;
      e.vy = (e.berth.y + 5 * Math.sin(this.run.game.time * 1.7 + e.seed) - e.y) * 5;
      if (e.x < -70) this.remove(e, false);
    }
  }

  /** The same deal as Swarm.remove. */
  remove(e, killed) {
    e.dead = true;
    const i = this.members.indexOf(e);
    if (i >= 0) this.members.splice(i, 1);
    if (!killed) this.escaped++;
    if (this.members.length) return false;
    this.dead = true;
    return this.escaped === 0;
  }
}

// ---------------------------------------------------------------- what the doors look like

const TALL = 560, WIDE = C.door.thick + 24;
// On each level: their metal (in shade, body, catching the light), and the colour of their stripes and
// edge lights. It's paler than anything behind it, because it's the one thing you have to see.
const SKINS = {
  forge: [['#2b2523', '#6e625a', '#d8c8b6'], '#ff9a3a'], mind: [['#1b1f3c', '#4b5690', '#bccaff'], '#c08aff'], freight: [['#33291a', '#85703c', '#ffe6a0'], '#ffd23f'],
  surface: [['#1d2036', '#56608c', '#cfd8ff'], '#ff6ad8'], orbit: [['#26303e', '#6c7f94', '#e2eefa'], '#4fe3ff'],
};

/** One leaf of a door, hanging down: its closing edge is at the bottom. The other leaf is this one upside down. */
const leaf = (key) => keep(`door/${key}`, () => {
  const [pal, glow] = SKINS[key] || SKINS.freight, [dark, body, bright] = pal, b = { pal, k: 1, light: 0 };
  const [c, g] = canvas(WIDE, TALL, 2), T = C.door.thick, x = 12;
  const halo = g.createLinearGradient(0, 0, WIDE, 0); // a shadow round it, to lift it off the scenery
  [[0, 0], [0.16, 0.7], [0.84, 0.7], [1, 0]].forEach(([o, a]) => halo.addColorStop(o, `rgba(4,2,10,${a})`));
  g.fillStyle = halo;
  g.fillRect(0, 0, WIDE, TALL - 74);
  block(g, b, x, 0, T, TALL - 8, null);
  for (const [ex, w] of [[x, 1.5], [x + T, 0.9]]) seam(g, [[ex, 0], [ex, TALL - 70]], glow, w); // lit down both sides, so you can see it coming
  // The ram that drives it, down the middle, in its groove.
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(x + T * 0.36, 0, T * 0.28, TALL - 74);
  drum(g, b, x + T * 0.41, 0, T * 0.18, TALL - 80);
  for (let y = 20; y < TALL - 90; y += 66) {
    // Ribs across it, bolted on, with a plate between each.
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.fillRect(x - 3, y + 15, T + 6, 4);
    block(g, b, x - 4, y, T + 8, 15, null);
    for (const bx of [3, 11, T - 13, T - 5]) {
      g.fillStyle = dark;
      g.beginPath();
      g.arc(x + bx, y + 7.5, 2.3, 0, 7);
      g.fill();
      g.fillStyle = lit(bright, 0.9);
      g.fillRect(x + bx - 1.3, y + 5.6, 1.6, 1.2);
    }
    line(g, [[x + 5, y + 26], [x + T * 0.3, y + 26], [x + T * 0.3, y + 58], [x + 5, y + 58], [x + 5, y + 26]], lit(bright, 0.35), 1);
    line(g, [[x + T * 0.7, y + 26], [x + T - 6, y + 26], [x + T - 6, y + 58], [x + T * 0.7, y + 58], [x + T * 0.7, y + 26]], 'rgba(0,0,0,0.5)', 1);
  }
  // The lip: thick, striped, and lit along the edge that's coming at you.
  const y = TALL - 74;
  block(g, b, x - 8, y, T + 16, 66, null);
  g.save();
  g.beginPath();
  g.rect(x - 8, y + 12, T + 16, 22);
  g.clip();
  g.fillStyle = '#17141c';
  g.fillRect(x - 8, y + 12, T + 16, 22);
  for (let i = -30; i < T + 30; i += 22) poly(g, [[x + i, y + 34], [x + i + 11, y + 34], [x + i + 25, y + 12], [x + i + 14, y + 12]], lit(glow, 0.9));
  g.restore();
  g.fillStyle = '#0b0a10';
  g.beginPath();
  g.roundRect(x + T / 2 - 11, y + 41, 22, 12, 4);
  g.fill();
  g.fillStyle = '#ff5a68';
  g.fillRect(x + T / 2 - 6, y + 45, 12, 4);
  g.fillStyle = body;
  g.fillRect(x - 8, TALL - 14, T + 16, 6);
  seam(g, [[x - 8, TALL - 9], [x + T + 8, TALL - 9]], glow, 2);
  line(g, [[x - 7.4, y], [x - 7.4, TALL - 12]], lit(bright, 0.9), 1.4);
  return c;
});

/** Paint the next level's door that isn't yet, while there's nothing going on. */
export function paintDoors() {
  const key = Object.keys(SKINS).find((k) => !painted.has(k));
  if (!key) return;
  painted.add(key);
  develop(leaf(key));
}
const painted = new Set();
