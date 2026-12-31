// Pizzaborg: a single cyborg pizza slice, built like a pizza shop's neon sign, that
// flies point first and keeps that point on you. Its toppings lift off the neon layer
// and attack as ships, then the sine wave blaster fires from the tip (see PizzaBoss
// for the fight). Beaten, it gets eaten: bite by bite from the tip to the crust.
//
// Drawn in its own frame: the tip is at -x, the crust at +x, and the whole slice is
// turned to match its line of fire.
import { PIZZABORG as Z } from './config.js';
import { PizzaBoss } from './pizzaboss.js';
import { CHEESE } from './cheese.js';
import { cached, drawTopping, neon, ngon, trace } from './neon.js';
import { takeFlight } from './toppings.js';
import { TAU, rand, choose, clamp, lerp, nearPoly } from './utils.js';

const TIP = 112;                      // centre to tip
const CRUST = 72;                     // centre to the start of the crust
const HALF = 66;                      // half the width at the crust
const METAL = '#3d4170';
const EDGE = '#a9b0ff';
/** Half the slice's width at x. */
const half = (x) => ((x + TIP) / (TIP + CRUST)) * HALF;

const OUTLINE = [[-TIP, 0], [CRUST + 7, -HALF - 10], [CRUST + 24, -HALF + 2], [CRUST + 33, 0], [CRUST + 24, HALF - 2], [CRUST + 7, HALF + 10]];
const BACKING = [[-TIP - 15, 0], [CRUST + 2, -HALF - 19], [CRUST + 27, -HALF - 11], [CRUST + 43, -20], [CRUST + 43, 20], [CRUST + 27, HALF + 11], [CRUST + 2, HALF + 19]];
const SAUCE = [[-TIP, 0], [CRUST - 3, -HALF - 1], [CRUST + 9, 0], [CRUST - 3, HALF + 1]];
const CRUST_SHAPE = [
  [CRUST - 3, -HALF - 2], [CRUST + 7, -HALF - 10], [CRUST + 20, -HALF - 5], [CRUST + 28, -HALF + 16], [CRUST + 34, -18], [CRUST + 30, 4],
  [CRUST + 33, 26], [CRUST + 27, HALF - 14], [CRUST + 21, HALF + 5], [CRUST + 8, HALF + 10], [CRUST - 3, HALF + 2], [CRUST + 5, 34], [CRUST + 9, 0], [CRUST + 5, -34],
];
// The corner that's been replaced with armour plate, and the eye set into it.
const PLATE = [[CRUST - 1, -HALF + 1], [16, -half(16)], [32, -15], [CRUST + 7, -12]];
const EYE = { x: 54, y: -33, r: 13 };
// Melted cheese hanging off the lower edge: [x, length, half width].
const DRIPS = [[-58, 13, 3.5], [-22, 25, 5], [10, 15, 4], [34, 31, 5.5], [60, 18, 4.5]];
// Where the toppings sit, in the order later Mks fill them: [kind, x, y, r].
const LAYOUT = [
  ['pepperoni', -9, -19, 12], ['olive', -62, 1, 9], ['pepperoni', 48, 8, 12], ['mushroom', 2, 26, 11], ['pepperoni', 18, -3, 12], ['olive', 38, 41, 9],
  ['pepper', -34, 14, 11], ['pepper', 60, 33, 11],
  ['mushroom', -37, -9, 10], ['olive', 23, 22, 9],
  ['pepperoni', -13, 6, 10],
];

/** The cheese layer from the tip back to x = xb. Its back edge gets wavier as `melt` grows. */
function paintCheese(ctx, xb, melt, tube) {
  const edge = Math.max(0, half(xb) - 7);
  const back = [-1, -0.6, -0.2, 0.2, 0.6, 1].map((f, i) => [xb + (i % 2 ? melt + 5 : -melt) * Math.min(1, edge / 25), f * edge]);
  trace(ctx, [[-TIP + 20, 0], ...back]);
  ctx.fillStyle = '#d4921c';
  ctx.fill();
  ctx.fillStyle = 'rgba(255,225,120,0.22)'; // melted patches
  for (const [x, y, r] of [[-46, 4, 9], [-22, -10, 10], [30, -17, 9], [16, 12, 13], [44, 24, 11], [60, 48, 7]]) {
    if (x + r > xb) continue;
    trace(ctx, ngon(5, r, x, x, y));
    ctx.fill();
  }
  trace(ctx, [[-TIP + 20, 0], ...back]);
  neon(ctx, CHEESE, 2.2, tube);
}

/** One drip hanging from the origin. */
function paintDrip(ctx, len, w, tube) {
  trace(ctx, [[-w * 1.9, -2], [-w * 0.8, len * 0.3], [-w, len * 0.74], [-w * 0.45, len], [w * 0.45, len], [w, len * 0.74], [w * 0.8, len * 0.3], [w * 1.9, -2]], false);
  ctx.fillStyle = '#d4921c';
  ctx.fill();
  neon(ctx, CHEESE, 1.8, tube);
}

export class Pizzaborg extends PizzaBoss {
  constructor(game, visit) {
    super(game, visit, Z, 'PIZZABORG');
    this.beatenText = 'PIZZABORG DEVOURED';
    this.first = visit <= 2; // (see bossFor)
    this.rx = 104;           // rough extents, for aiming at it and blast distances
    this.ry = 62;
    this.top = this.bottom = 100; // room above and below its centre
    this.homeX = game.W - 158;
    this.x = this.px = game.W + 150;
    this.sway = this.swayV = 0;   // the drips swing like pendulums
    this.bites = 0;
    this.fall = null;        // the crust, once the rest has been eaten
    this.setToppings(LAYOUT.slice(0, this.tier(Z.toppings)).map(([kind, x, y, r]) => ({ kind, type: `${kind}Ship`, x, y, r, turn: rand(-0.6, 0.6) })));
  }

  /** How far the slice is turned from pointing straight left. */
  get tilt() {
    return this.aim - Math.PI;
  }

  /** World position of a point on the slice. */
  at(lx, ly) {
    const c = Math.cos(this.tilt), s = Math.sin(this.tilt);
    return { x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c };
  }

  partPos(part) {
    return this.at(part.x, part.y);
  }

  get target() {
    return this.at(-20, 0);
  }

  muzzle() {
    return this.at(-TIP - 10, 0);
  }

  hits(x, y, r, shrink = 1) {
    const dx = x - this.x, dy = y - this.y, c = Math.cos(this.tilt), s = Math.sin(this.tilt);
    return nearPoly(OUTLINE, dx * c + dy * s, dy * c - dx * s, r, shrink);
  }

  // ------------------------------------------------------------- toppings

  nextTopping() {
    const ready = this.parts.filter((part) => part.alive && !part.lift);
    return ready.length ? choose(ready) : null;
  }

  /** Peels off over or under the slice, then loops round to attack. */
  takeOff(e, part) {
    const g = this.game, side = part.y < 0 ? -1 : 1;
    takeFlight(e, g, this.aim - side * 0.9, { x: e.x - 150, y: side < 0 ? rand(50, 120) : g.H - rand(130, 190) });
    g.sfx.play('takeOff');
  }

  // ------------------------------------------------------------- movement

  /** Keeps its point on you, except while the blaster has its aim set. */
  pose(dt) {
    if (this.phase !== 'charge' && this.phase !== 'fire' && this.game.player.alive) this.track(dt, Z.aimRate);
    // Drips hang straight down and wobble as the slice turns or fires.
    this.swayV += ((-this.tilt - this.sway) * 40 - this.swayV * 3.5) * dt;
    if (this.phase === 'fire' && this.firing) this.swayV += Math.sin(this.t * 40) * 9 * dt;
    this.sway += this.swayV * dt;
  }

  /** Where the cheese ends: at the crust when whole, drawing in to the tip as it's eaten. */
  get cheeseEdge() {
    return lerp(-TIP + 21, CRUST + 1, this.cheese);
  }

  /** The cheese runs down the slice and into the tip. */
  eatFx() {
    const x = this.cheeseEdge, m = this.muzzle();
    for (let i = 0; i < 2; i++) {
      const p = this.at(x, rand(-1, 1) * Math.max(2, half(x) - 8));
      this.game.particles.add('glow', p.x, p.y, (m.x - p.x) * 2.6, (m.y - p.y) * 2.6, 0.4, rand(5, 9), CHEESE);
    }
  }

  // ------------------------------------------------------------- the end

  startBreakup() {
    this.eaten = 0;
  }

  breakup(dt) {
    const g = this.game;
    this.eaten += dt;
    const bites = Math.min(4, Math.ceil(this.eaten / 0.36));
    if (bites > this.bites) {
      // Chomp: crumbs, sauce and cheese spray out of the new edge.
      this.bites = bites;
      g.shake = Math.max(g.shake, 8);
      g.sfx.play('explode');
      for (let i = 0; i < 26; i++) {
        const x = -TIP + bites * 46 - rand(40), p = this.at(x, rand(-1, 1) * half(Math.min(x, CRUST)));
        g.particles.add('debris', p.x, p.y, rand(-190, 90), rand(-210, 90), rand(0.5, 1), rand(3, 6), choose([CHEESE, '#ff4b3e', '#c98a4b']));
      }
    }
    if (this.eaten > 1.6) {
      // Nobody eats the crust.
      this.fall ??= { y: 0, v: -120, a: 0 };
      this.fall.v += 620 * dt;
      this.fall.y += this.fall.v * dt;
      this.fall.a += 1.6 * dt;
    }
  }

  // ------------------------------------------------------------- drawing

  draw(ctx, x, y, t) {
    const power = this.flicker(t), { glow } = this.game.sprites, light = (color, r, gx, gy, w, h = w) => ctx.drawImage(glow.call(this.game.sprites, color, r), gx - w, gy - h, w * 2, h * 2);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.tilt);
    if (this.fall) {
      ctx.translate(CRUST + 15, this.fall.y);
      ctx.rotate(this.fall.a);
      ctx.translate(-CRUST - 15, 0);
    }
    if (this.bites) this.clipBites(ctx);
    else {
      ctx.globalAlpha = 0.75;
      light('#ff7a2e', 60, 0, 0, 185, 140);
      ctx.globalAlpha = 1;
      this.drawEngines(ctx, t);
    }
    if (this.open > 0 && !this.bites) this.drawBlaster(ctx);

    // Bottom to top: the sign's dark backing board and the sauce, cheese, then crust.
    const lit = power > 0.6, tube = lit ? 0.92 : 0.35;
    cached(ctx, `slice-base|${lit}`, [-TIP - 18, -HALF - 22, CRUST + 46, HALF + 22], (k) => {
      trace(k, BACKING);
      k.fillStyle = 'rgba(20,14,34,0.92)';
      k.fill();
      k.strokeStyle = 'rgba(169,176,255,0.55)';
      k.lineWidth = 1.5;
      k.stroke();
      trace(k, SAUCE);
      k.fillStyle = '#5e1720';
      k.fill();
      trace(k, [[CRUST - 3, -HALF - 1], [-TIP, 0], [CRUST - 3, HALF + 1]], false);
      neon(k, '#ff3b5c', 2.4, tube);
    });
    if (this.cheese > 0.02) this.drawCheese(ctx, lit, tube);
    cached(ctx, `slice-crust|${lit}`, [CRUST - 18, -HALF - 24, CRUST + 48, HALF + 24], (k) => {
      trace(k, CRUST_SHAPE);
      k.fillStyle = '#93531f';
      k.fill();
      k.fillStyle = 'rgba(255,205,130,0.28)'; // toasted facets
      for (const f of [[[CRUST + 7, -HALF - 10], [CRUST + 20, -HALF - 5], [CRUST + 28, -HALF + 16], [CRUST + 12, -HALF + 14]], [[CRUST + 34, -18], [CRUST + 30, 4], [CRUST + 16, 0], [CRUST + 18, -20]], [[CRUST + 33, 26], [CRUST + 27, HALF - 14], [CRUST + 14, HALF - 18], [CRUST + 17, 24]]]) {
        trace(k, f);
        k.fill();
      }
      trace(k, CRUST_SHAPE);
      neon(k, '#ff7a2e', 3, tube);
    });

    for (const part of this.parts) this.drawPart(ctx, part, t, power, light);
    this.drawPlate(ctx, power, light);

    if (this.heat > 0 && !this.bites) {
      // The tip heats up as it swallows the cheese and charges.
      const q = 16 + this.heat * 34;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = this.heat;
      light('#ffd23f', 16, -TIP - 4, 0, q);
      if (this.heat > 0.7) light('#ffffff', 8, -TIP - 6, 0, q * 0.4);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.flash > 0) {
      trace(ctx, OUTLINE);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fill();
    }
    ctx.restore();
  }

  drawCheese(ctx, lit, tube) {
    const xb = this.cheeseEdge;
    if (this.cheese < 1) paintCheese(ctx, xb, (1 - this.cheese) * 5, tube);
    else cached(ctx, `slice-cheese|${lit}`, [-TIP + 8, -HALF - 6, CRUST + 18, HALF + 6], (k) => paintCheese(k, xb, 0, tube));
    for (const drip of DRIPS) {
      const [x, len, w] = drip, k = clamp((xb - x) / 14, 0, 1); // a drip goes once the cheese above it has
      if (!k) continue;
      ctx.save();
      ctx.translate(x, half(x) - 8);
      ctx.rotate(this.sway * (0.8 + len / 80));
      if (k < 1) paintDrip(ctx, len * k, w, tube);
      else cached(ctx, `drip|${len}|${lit}`, [-w * 1.9 - 8, -10, w * 1.9 + 8, len + 8], (c) => paintDrip(c, len, w, tube));
      ctx.restore();
    }
  }

  drawPart(ctx, part, t, power, light) {
    ctx.save();
    ctx.translate(part.x, part.y);
    ctx.rotate(part.turn);
    if (part.alive) {
      if (part.lift > 0) {
        // Powering up: it flares, shakes and rises off the slice.
        const k = part.lift;
        ctx.globalAlpha = k;
        light('#ffffff', 10, 0, 0, 14 + 22 * k);
        ctx.globalAlpha = 1;
        ctx.translate(Math.sin(t * 90) * 1.5 * k, Math.cos(t * 77) * 1.5 * k);
        ctx.scale(1 + 0.4 * k, 1 + 0.4 * k);
      }
      drawTopping(ctx, part.kind, part.r, part.flash, part.lift > 0 ? 1 : power);
    } else {
      // A dark socket where its neon used to be.
      trace(ctx, ngon(8, part.r * 0.85));
      ctx.fillStyle = 'rgba(30,8,14,0.4)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The cyborg corner: riveted plate, crust clamp, and a red eye that never leaves you. */
  drawPlate(ctx, power, light) {
    cached(ctx, 'slice-plate', [8, -HALF - 12, CRUST + 40, 56], (k) => {
      k.fillStyle = METAL;
      k.strokeStyle = EDGE;
      k.lineWidth = 1.8;
      for (const shape of [PLATE, [[CRUST - 8, 36], [CRUST + 32, 32], [CRUST + 31, 46], [CRUST - 8, 48]], [[CRUST - 6, -HALF - 3], [CRUST + 24, -HALF + 1], [CRUST + 32, -HALF + 30], [CRUST + 2, -HALF + 28]]]) {
        trace(k, shape);
        k.fill();
        k.stroke();
      }
      k.strokeStyle = 'rgba(169,176,255,0.45)';
      k.lineWidth = 1.2;
      trace(k, [[26, -46], [38, -20]], false);
      k.stroke();
      k.fillStyle = EDGE;
      for (const [x, y] of [[23, -40], [36, -20], [70, -20], [66, -57], [CRUST - 2, 42], [CRUST + 26, 39], [CRUST + 4, -HALF + 6], [CRUST + 24, -HALF + 25]]) {
        k.beginPath();
        k.arc(x, y, 1.6, 0, TAU);
        k.fill();
      }
      trace(k, ngon(8, EYE.r, Math.PI / 8, EYE.x, EYE.y));
      k.fillStyle = '#120c18';
      k.fill();
    });
    trace(ctx, ngon(8, EYE.r, Math.PI / 8, EYE.x, EYE.y));
    neon(ctx, this.heat > 0.3 ? CHEESE : '#ff3b5c', 1.7, power);
    const p = this.game.player, e = this.at(EYE.x, EYE.y), a = Math.atan2(p.y - e.y, p.x - e.x) - this.tilt;
    const ex = EYE.x + Math.cos(a) * 4.5, ey = EYE.y + Math.sin(a) * 4.5;
    light('#ff3b5c', 7, ex, ey, 12);
    ctx.fillStyle = this.heat > 0.8 ? '#ffffff' : '#ff8a9a';
    ctx.beginPath();
    ctx.arc(ex, ey, 3.8, 0, TAU);
    ctx.fill();
  }

  /** Twin engines behind the crust. */
  drawEngines(ctx, t) {
    for (const y of [-26, 26]) {
      const len = 26 + Math.sin(t * 55 + y) * 5;
      for (const [w, l, c] of [[7, 1, 'rgba(255,120,50,0.85)'], [3.5, 0.6, 'rgba(255,240,190,0.95)']]) {
        trace(ctx, [[CRUST + 50, y - w], [CRUST + 50 + len * l, y], [CRUST + 50, y + w]]);
        ctx.fillStyle = c;
        ctx.fill();
      }
      trace(ctx, [[CRUST + 32, y - 7], [CRUST + 51, y - 10], [CRUST + 51, y + 10], [CRUST + 32, y + 7]]);
      ctx.fillStyle = '#23264a';
      ctx.fill();
      ctx.strokeStyle = EDGE;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  /** The sine wave blaster: rails that slide out on both sides of the tip. */
  drawBlaster(ctx) {
    const out = 30 * this.open;
    for (const s of [-1, 1]) {
      trace(ctx, [[-TIP + 34, s * 17], [-TIP + 20 - out, s * 9], [-TIP + 8 - out, s * 13], [-TIP + 14 - out, s * 19], [-TIP + 34, s * 25]]);
      ctx.fillStyle = METAL;
      ctx.fill();
      ctx.strokeStyle = EDGE;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      trace(ctx, [[-TIP + 30, s * 20], [-TIP + 17 - out, s * 13.5]], false);
      neon(ctx, CHEESE, 1.8, this.heat);
    }
  }

  /** Leave only what hasn't been bitten off: everything right of a toothy edge. */
  clipBites(ctx) {
    const x = -TIP + this.bites * 46;
    ctx.beginPath();
    ctx.moveTo(180, -150);
    ctx.lineTo(x, -150);
    for (let y = -150; y < 150; y += 30) ctx.quadraticCurveTo(x + 24, y + 15, x, y + 30);
    ctx.lineTo(180, 150);
    ctx.closePath();
    ctx.clip();
  }
}
