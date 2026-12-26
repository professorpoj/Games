// The MegaZorg's power supply: small modular reactors that hover in on thrusters, each tied to it
// by a cable as thick as your ship.
//
// A reactor flies to its place, the plug on the end of its cable finds a socket, and forty-five
// thousand amps start to flow. The cables are real chains of weights. They hang, swing and drag
// their reactors about, and when a weapon draws a surge they jump: a current pushes against its
// own magnetic field, so any bend in the cable tries to straighten itself, and four times as hard
// for twice the current. Kill the reactor and the live end thrashes about until the power dies.
import { ZORG, SCROLL_SPEED } from './config.js';
import { addWreckage, throwChunks } from './debris.js';
import { blast } from './projectiles.js';
import { arc } from './depths.js';
import { piece, shardsOf, POWER } from './zorgart.js';
import { TAU, rand, clamp, damp, choose, segDist2, hexToRgba } from './utils.js';

const C = ZORG.reactors;
const N = 20;            // weights in a cable
const GRAVITY = 640;
// Where each one hovers (share of the screen's width, height) and the socket it feeds.
const SLOTS = [[0.515, 152, 0], [0.5, 398, 2], [0.4, 272, 1], [0.365, 142, 3]];
const PODS = [[-34, -38], [34, -38], [-34, 38], [34, 38]];

class Cable {
  /** `end()`: where the reactor holds it. `socket()`: where it's going. `at`: the reactor's slot, so it's cut to length. */
  constructor(g, at, end, socket) {
    this.end = end;
    this.socket = socket;
    const a = end(), b = socket();
    this.link = Math.max(150, Math.hypot(g.W * at[0] + 25 - b.x, at[1] + 27 - b.y) * 1.13) / (N - 1);
    this.nodes = Array.from({ length: N }, (_, i) => { const y = a.y + (N - 1 - i) * this.link * 0.4, x = a.x + 30 + Math.sin(i) * 6; return { x, y, ox: x, oy: y }; });
    this.state = 'seek'; // seek, on, live (its reactor is gone, but not the current), loose
    this.t = 0;
    this.surge = 0;
    this.plug = Math.PI;
    this.dead = false;
  }

  step(dt, g, amps) {
    const n = this.nodes, home = this.socket(), hold = this.end();
    this.t += dt;
    this.surge = Math.max(0, this.surge - dt * 2.6);
    const I = amps + this.surge * 1.6, push = I * I * 560;
    for (let i = 0; i < N; i++) {
      const p = n[i], vx = (p.x - p.ox) * (1 - 1.7 * dt), vy = (p.y - p.oy) * (1 - 1.7 * dt);
      let ax = 0, ay = GRAVITY;
      if (i && i < N - 1 && push > 1) { // straightening itself
        const a = n[i - 1], b = n[i + 1];
        ax += clamp((2 * p.x - a.x - b.x) * push, -5200, 5200);
        ay += clamp((2 * p.y - a.y - b.y) * push, -5200, 5200);
      }
      if (this.state === 'live' && i > N - 5) { // a live end goes where it likes
        const k = 15000 * Math.max(0, 1 - this.t / 1.7) * ((i - N + 5) / 4);
        ax += Math.sin(this.t * 41 + i) * k;
        ay += Math.cos(this.t * 33) * k - GRAVITY * 0.5;
      }
      p.ox = p.x;
      p.oy = p.y;
      p.x += vx + ax * dt * dt;
      p.y += vy + ay * dt * dt;
    }
    if (this.state === 'seek') {
      // The plug steers itself in.
      const p = n[0], dx = home.x - p.x, dy = home.y - p.y, d = Math.hypot(dx, dy) || 1, v = Math.min(d * 5 + 60, 560) * clamp(this.t / 0.5, 0, 1) * dt;
      p.ox = p.x;
      p.oy = p.y;
      p.x += (dx / d) * Math.min(v, d);
      p.y += (dy / d) * Math.min(v, d);
      if (d < 9) this.state = 'on';
    }
    const held = this.state === 'seek' || this.state === 'on', stuck = this.state === 'on' || this.state === 'live';
    for (let k = 0; k < 9; k++) {
      if (stuck) Object.assign(n[0], home);
      if (held) Object.assign(n[N - 1], hold);
      for (let i = 1; i < N; i++) {
        const a = n[i - 1], b = n[i], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = ((d - this.link) / d) * 0.5;
        const wa = (i === 1 && (stuck || this.state === 'seek')) ? 0 : 1, wb = i === N - 1 && held ? 0 : 1, w = 2 / (wa + wb || 1);
        a.x += dx * f * wa * w;
        a.y += dy * f * wa * w;
        b.x -= dx * f * wb * w;
        b.y -= dy * f * wb * w;
      }
    }
    // It's as stiff as you'd think, and it can't go through the road.
    for (let i = 1; i < N - 1; i++) {
      n[i].x += ((n[i - 1].x + n[i + 1].x) / 2 - n[i].x) * 0.07;
      n[i].y += ((n[i - 1].y + n[i + 1].y) / 2 - n[i].y) * 0.07;
    }
    for (const p of n) {
      const gy = g.bg.groundY(p.x, g.scroll) - 5;
      if (p.y < gy) continue;
      p.y = p.oy = gy;
      p.ox = p.x + SCROLL_SPEED * dt;
    }
    this.plug = Math.atan2(n[0].y - n[1].y, n[0].x - n[1].x);
    if (this.state === 'live') {
      const e = n[N - 1];
      if (Math.random() < 0.7) g.particles.add('spark', e.x, e.y, rand(-260, 260), rand(-260, 260), rand(0.1, 0.35), rand(1, 2.4), choose([POWER, '#ffffff', '#ffd27a']));
      if (this.t > 1.7) this.let();
    }
    if (this.state === 'loose' && (this.t > 7 || n.every((p) => p.x < -30))) this.dead = true;
  }

  /** Nothing is holding either end any more. */
  let() {
    this.state = 'loose';
    this.t = 0;
  }

  draw(ctx, t, amps, sprites) {
    const n = this.nodes, line = () => {
      ctx.beginPath();
      ctx.moveTo(n[0].x, n[0].y);
      for (let i = 1; i < N - 1; i++) ctx.quadraticCurveTo(n[i].x, n[i].y, (n[i].x + n[i + 1].x) / 2, (n[i].y + n[i + 1].y) / 2);
      ctx.lineTo(n[N - 1].x, n[N - 1].y);
    };
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.globalAlpha = this.state === 'loose' ? clamp(7 - this.t, 0, 1) : 1;
    for (const [w, color, dy] of [[14, '#07060c', 0], [11, '#1c1f2b', 0], [6.5, '#343a4e', -1.6], [2, '#7b87a5', -3.4]]) {
      ctx.save();
      ctx.translate(0, dy);
      line();
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.stroke();
      ctx.restore();
    }
    // Copper bands, every so often.
    for (let i = 2; i < N - 1; i += 3) {
      const a = Math.atan2(n[i + 1].y - n[i - 1].y, n[i + 1].x - n[i - 1].x);
      ctx.save();
      ctx.translate(n[i].x, n[i].y);
      ctx.rotate(a);
      ctx.fillStyle = '#07060c';
      ctx.fillRect(-4.2, -8.4, 8.4, 16.8);
      ctx.fillStyle = '#b95d2c';
      ctx.fillRect(-3, -7.4, 6, 14.8);
      ctx.fillStyle = '#ffc89a';
      ctx.fillRect(-3, -6, 6, 2.6);
      ctx.restore();
    }
    const k = this.state === 'on' ? amps : this.state === 'live' ? Math.max(0, 1 - this.t / 1.7) : 0;
    if (k > 0.03) { // what's going down it
      ctx.globalCompositeOperation = 'lighter';
      line();
      ctx.strokeStyle = hexToRgba(POWER, 0.2 * k + 0.3 * this.surge);
      ctx.lineWidth = 15 + this.surge * 12;
      ctx.stroke();
      ctx.setLineDash([16, 34]);
      ctx.lineDashOffset = t * 420; // toward the socket
      for (const [w, color] of [[6 + this.surge * 5, hexToRgba(POWER, 0.75 * k)], [2.6, `rgba(255,255,255,${k})`]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.save();
    ctx.translate(n[0].x, n[0].y);
    ctx.rotate(this.plug);
    piece(ctx, 'plug', { glow: k });
    ctx.restore();
    if (this.state === 'live' && Math.sin(t * 60) > -0.2) {
      const e = n[N - 1], a = t * 37;
      arc(ctx, e.x, e.y, e.x + Math.cos(a) * 46, e.y + Math.sin(a * 1.3) * 46, t, POWER, 3);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(sprites.glow(POWER, 12), e.x - 24, e.y - 24, 48, 48);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  }
}

export class Grid {
  constructor(boss) {
    this.boss = boss;
    this.game = boss.game;
    this.list = [];    // reactors
    this.cables = [];
    this.due = [];     // slots still to be filled, and when
    this.t = rand(10);
    this.amps = 0;     // what's arriving, as a number of reactors' worth
  }

  /** `n` more of them are on their way. */
  call(n) {
    const free = SLOTS.map((_, i) => i).filter((i) => !this.list.some((r) => r.slot === i));
    free.slice(0, n).forEach((slot, i) => this.due.push({ slot, at: i * C.stagger }));
  }

  get coming() {
    return this.due.length + this.list.length > 0;
  }
  get kA() {
    return Math.round((this.amps * C.kA) / 5) * 5;
  }

  launch(slot) {
    const g = this.game, [sx, , socket] = SLOTS[slot], x = g.W * sx + 170;
    const r = { kind: 'smr', slot, alive: true, hp: C.hp, maxHp: C.hp, r: 29, flash: 0, x, y: -95, vx: -60, vy: 90, tilt: 0, thrust: 1, load: 0, ph: rand(TAU), hit: 0 };
    r.cable = new Cable(g, SLOTS[slot], () => this.port(r), () => this.boss.socket(socket));
    this.list.push(r);
    this.cables.push(r.cable);
    g.sfx.play('reactorIn');
  }

  /** The end of a reactor's cable. */
  port(r) {
    const c = Math.cos(r.tilt), s = Math.sin(r.tilt);
    return { x: r.x + 25 * c - 27 * s, y: r.y + 25 * s + 27 * c };
  }

  update(dt) {
    const g = this.game;
    this.t += dt;
    for (const d of this.due) if ((d.at -= dt) <= 0) this.launch(d.slot);
    this.due = this.due.filter((d) => d.at > 0);
    let amps = 0;
    for (const r of this.list) {
      this.fly(r, dt);
      if (r.cable.state !== 'on') continue;
      if (!r.load) {
        const s = r.cable.socket();
        g.particles.ring(s.x, s.y, POWER, 4, 46, 0.3, 4);
        for (let i = 0; i < 16; i++) g.particles.add('spark', s.x, s.y, rand(-320, 120), rand(-260, 260), rand(0.15, 0.4), 2, i % 2 ? POWER : '#ffffff');
        g.shake = Math.max(g.shake, 4);
        g.sfx.play('plugIn');
      }
      r.load = Math.min(1, r.load + dt / 0.8);
      amps += r.load;
    }
    this.amps += (amps - this.amps) * damp(amps < this.amps ? 7 : 3, dt);
    if (this.amps < 0.02) this.amps = 0;
    for (const c of this.cables) c.step(dt, g, c.state === 'on' ? 0.35 : 0);
    this.cables = this.cables.filter((c) => !c.dead);
    this.list = this.list.filter((r) => r.alive);
  }

  /** A heavy thing on four thrusters, with a heavier one pulling at its side. */
  fly(r, dt) {
    const g = this.game, [sx, sy] = SLOTS[r.slot];
    const tx = g.W * sx + Math.sin(this.t * 0.7 + r.ph) * 18, ty = sy + Math.cos(this.t * 0.93 + r.ph) * 13;
    let ax = (tx - r.x) * 7.5 - r.vx * 4.4, ay = (ty - r.y) * 7.5 - r.vy * 4.4;
    const k = Math.max(1, Math.hypot(ax, ay) / 950);
    ax /= k;
    ay /= k;
    r.vx += ax * dt;
    r.vy += ay * dt;
    r.x += r.vx * dt;
    r.y += r.vy * dt;
    r.tilt += (clamp(ax * 0.0008 + r.vx * 0.0006, -0.4, 0.4) - r.tilt) * damp(5, dt);
    r.thrust += (clamp(0.7 - ay / 1100, 0.25, 1.5) - r.thrust) * damp(9, dt);
    r.flash = Math.max(0, r.flash - dt);
    const hurt = 1 - r.hp / r.maxHp;
    if (Math.random() < hurt * 0.5) g.particles.smoke(r.x + rand(-14, 14), r.y + rand(-20, 20), rand(-40, 0), rand(-70, -20), rand(3, 7), rand(0.5, 1), '#8fb6c8');
  }

  /** The reactor a circle touches, if any. */
  at(x, y, rr) {
    for (const r of this.list) if (r.alive && segDist2(x, y, r.x, r.y - 26, r.x, r.y + 26) < (24 + rr) ** 2) return r;
    return null;
  }

  hurt(r, d, hx, hy, quiet) {
    if (!r.alive) return;
    const g = this.game;
    r.hp -= d;
    r.flash = quiet ? Math.max(r.flash, 0.02) : 0.05;
    if (!quiet) {
      r.vx += 5;
      g.particles.hit(hx, hy, POWER);
      g.sfx.play('strike', 'metal');
    }
    if (r.hp <= 0) this.melt(r);
  }

  /** It goes. Not like a bomb (a reactor can't), but there's a lot of steam in there. */
  melt(r, silent) {
    const g = this.game, P = g.particles, { x, y } = r;
    r.alive = false;
    blast(g, x, y, C.blast, '#7fd8ff', !silent);
    P.add('glow', x, y, 0, 0, 0.35, 120, '#4fb8ff');
    P.ring(x, y, POWER, 10, 170, 0.45, 5);
    for (let i = 0; i < 12; i++) P.smoke(x + rand(-20, 20), y + rand(-26, 26), rand(-120, 120), rand(-190, 20), rand(9, 18), rand(0.8, 1.5), i % 3 ? '#cfe6ee' : '#7fa8b8');
    const tilt = r.tilt;
    for (const [sx, sy, cell] of shardsOf('reactor', 6)) {
      const c = Math.cos(tilt), s = Math.sin(tilt), xs = cell.map((p) => p[0]), ys = cell.map((p) => p[1]);
      addWreckage(g, {
        shape: 'rod', len: Math.max(...xs) - Math.min(...xs), thick: Math.max(...ys) - Math.min(...ys), x: x + sx * c - sy * s, y: y + sx * s + sy * c, a: tilt, av: rand(-9, 9), t: 0, rest: false, life: 7,
        mass: 0.7, vx: r.vx + sx * 7 + rand(-90, 60), vy: r.vy + sy * 4 - rand(120, 300),
        draw: (ctx) => {
          ctx.beginPath();
          cell.forEach(([px, py], i) => (i ? ctx.lineTo(px - sx, py - sy) : ctx.moveTo(px - sx, py - sy)));
          ctx.clip();
          ctx.translate(-sx, -sy);
          piece(ctx, 'reactor', { wear: 2 });
        },
      });
    }
    throwChunks(g, x, y, 2, { color: '#505d74', size: 11, vx: r.vx, vy: r.vy });
    const c = r.cable;
    if (c.state === 'on' && !silent) {
      c.state = 'live';
      c.t = 0;
      this.boss.backfire(SLOTS[r.slot][2]);
    } else c.let();
    if (silent || !g.player.alive) return;
    g.addScore(ZORG.score.reactor, x, y);
    if (Math.random() < C.drop) g.spawnPowerup(choose(['U', 'P', 'B', 'S', 'W', 'H', 'P', 'B']), x, y);
  }

  /** A weapon has just drawn everything it could get. */
  surge(k) {
    for (const c of this.cables) if (c.state === 'on') c.surge = Math.max(c.surge, k);
  }

  /** Lost, all of them at once. */
  scram() {
    this.due = [];
    for (const r of this.list) if (r.alive) this.melt(r, true);
    for (const c of this.cables) if (c.state !== 'loose') c.let();
    this.list = [];
    this.amps = 0;
  }

  draw(ctx, t) {
    const S = this.game.sprites;
    for (const c of this.cables) c.draw(ctx, t, c.state === 'on' ? this.list.find((r) => r.cable === c)?.load || 0 : 0, S);
    for (const r of this.list) this.paint(ctx, r, t, S);
  }

  paint(ctx, r, t, S) {
    const hurt = 1 - r.hp / r.maxHp, alarm = hurt > 0.6 && Math.sin(t * 22) > 0;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.tilt);
    ctx.globalCompositeOperation = 'lighter';
    // The blue of water with something in it that's going faster than light can.
    const R = 62 + 6 * Math.sin(t * 3 + r.ph);
    ctx.globalAlpha = 0.35 + 0.4 * r.load;
    ctx.drawImage(S.glow(alarm ? '#ff5a4a' : '#3fa8ff', 20), -R, -R, R * 2, R * 2);
    for (const [px, py] of PODS) {
      const l = 26 * r.thrust * rand(0.8, 1.15);
      ctx.globalAlpha = 0.8;
      ctx.drawImage(S.glow('#7fdcff', 6), px - 8, py + 6, 16, l);
      ctx.drawImage(S.glow('#ffffff', 3), px - 4, py + 6, 8, l * 0.6);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    for (const [px, py] of PODS) {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-r.tilt * 1.5);
      piece(ctx, 'thruster', { glow: 1 });
      ctx.restore();
    }
    piece(ctx, 'reactor', { wear: hurt > 0.66 ? 2 : hurt > 0.33 ? 1 : 0, glow: 0.75 + 0.25 * Math.sin(t * 5 + r.ph), flash: r.flash });
    ctx.restore();
    if (hurt > 0.01) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(r.x - 25, r.y - 74, 50, 5);
      ctx.fillStyle = alarm ? '#ffffff' : POWER;
      ctx.fillRect(r.x - 25, r.y - 74, 50 * (1 - hurt), 5);
    }
  }
}
