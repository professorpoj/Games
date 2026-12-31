import { CONTROLS, PLAYER, SHIELD, OVERDRIVE, HOMING, ROBOT, NUKE, FINALE, RUN, PLATOON, PULSE, BOMB, TIER_UP, THROTTLE, AIR } from './config.js';
import { depthOf } from './background.js';
import { clock } from './finale.js';
import { TAU, clamp, hexToRgba } from './utils.js';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

function shadowText(ctx, text, x, y, color = '#ffffff') {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(text, x + 1.5, y + 1.5);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function miniShip(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x + 9 * s, y);
  ctx.lineTo(x - 6 * s, y - 6 * s);
  ctx.lineTo(x - 3 * s, y);
  ctx.lineTo(x - 6 * s, y + 6 * s);
  ctx.closePath();
  ctx.fill();
}

export function drawHud(ctx, g) {
  const { W, insets } = g;
  const L = insets.l + 16, T = insets.t + 12;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  ctx.font = `700 22px ${MONO}`;
  shadowText(ctx, String(g.score).padStart(7, '0'), L, T);

  // Lives, pulse rounds (P), missile rounds (H), bombs (B), nukes (N), air support (A), weapon power.
  ctx.fillStyle = '#c9f2ff';
  for (let i = 0; i < g.lives; i++) miniShip(ctx, L + 8 + i * 22, T + 40, 1);
  let bx = L + Math.max(g.lives, 1) * 22 + 14;
  const stock = [[g.pulses, 'P', PULSE.tiers[g.pulseTier].color], [g.missiles, 'H', HOMING.tiers[g.missileTier].color], [g.bombs, 'B', BOMB.tiers[g.bombTier].color], [g.nukes, 'N', '#d4ff2a'], [g.airs, 'A', AIR.tiers[g.airTier].color]];
  // One dot each, or a dot and a number when the row would run into the boss's bar.
  const brief = stock.reduce((x, [n]) => x + (n ? n * 18 + 8 : 0), bx) > W / 2 - 170;
  ctx.textBaseline = 'middle';
  for (const [n, letter, color] of stock) {
    for (let i = 0; i < (brief ? Math.min(n, 1) : n); i++, bx += 18) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(bx + 7, T + 40, 6.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1a0614';
      ctx.font = `800 9px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText(letter, bx + 7, T + 40.5);
    }
    if (brief && n > 1) {
      ctx.textAlign = 'left';
      ctx.font = `800 12px ${SANS}`;
      shadowText(ctx, `x${n}`, bx - 1, T + 41, color);
      bx += 17;
    }
    if (n) bx += 8;
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const power = g.player.power;
  if (power >= PLAYER.maxPower && g.player.overdrive > 0) {
    // Overdrive: one pip per beam chain, coloured by tier (blue / red / neon). A laser that's
    // been knocked out flickers grey.
    for (let i = 0; i < OVERDRIVE.chains; i++) {
      ctx.fillStyle = g.player.laserOut(i) ? (Math.sin(g.time * 19 + i) > 0.4 ? '#6ff0ff' : '#5b6478') : ['#4cc9f0', '#ff9a2e', '#ff3b3b', '#ff3ec8'][g.player.chainTier(i)];
      ctx.fillRect(L + i * 6.3, T + 54, 5, 5);
    }
  } else {
    for (let i = 0; i < PLAYER.maxPower; i++) {
      ctx.fillStyle = i < power ? '#ffd23f' : 'rgba(255,255,255,0.18)';
      ctx.fillRect(L + i * 11, T + 54, 8, 5);
    }
  }
  const [wt, wb] = g.player.wings;
  if (wt.level || wb.level) {
    // Top / bottom wingman levels ("-" = slot empty).
    ctx.font = `800 11px ${SANS}`;
    shadowText(ctx, `W ${wt.level || '-'}/${wb.level || '-'}`, L + PLAYER.maxPower * 11 + 6, T + 51, '#5dff7a');
  }
  if (g.player.rear > 0) {
    ctx.font = `800 11px ${SANS}`;
    shadowText(ctx, `R${g.player.rear}`, L + PLAYER.maxPower * 11 + 62, T + 51, '#e4ecff');
  }

  // Shield meter.
  const p = g.player;
  const ready = p.shield >= SHIELD.minToActivate;
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(L, T + 64, 42, 5);
  ctx.fillStyle = p.shieldOn ? '#ffffff' : hexToRgba(p.shieldColor, ready ? 1 : 0.4);
  ctx.fillRect(L, T + 64, 42 * p.shield, 5);
  ctx.font = `800 10px ${SANS}`;
  shadowText(ctx, `S${p.shieldLevel} ${p.shieldDuration}s`, L + 48, T + 63, p.shieldColor);

  // Throttle meter, once you have one.
  const th = g.throttle;
  if (th.fitted) {
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(L, T + 77, 42, 5);
    ctx.fillStyle = th.lit ? '#ffffff' : hexToRgba(THROTTLE.color, th.fuel >= THROTTLE.least ? 1 : 0.4);
    ctx.fillRect(L, T + 77, 42 * th.fuel, 5);
    shadowText(ctx, `T${th.open ? '' : th.level} ${th.time}s`, L + 48, T + 76, THROTTLE.color);
  }

  if (g.ally && !g.ally.leaving) {
    ctx.font = `800 11px ${SANS}`;
    const kind = AIR.tiers[g.ally.tier];
    shadowText(ctx, `${kind.name} ${Math.max(0, Math.ceil(g.ally.left))}s`, L, T + (th.fitted ? 90 : 76), kind.color);
  }
  if (p.emp > 0 && p.alive) {
    ctx.font = `800 11px ${SANS}`;
    shadowText(ctx, `EMP · SYSTEMS BACK IN ${Math.ceil(p.emp)}s`, L, T + (th.fitted ? 90 : 76) + (g.ally && !g.ally.leaving ? 14 : 0), '#6ff0ff');
  }

  // Chain multiplier.
  if (g.chain > 1) {
    const a = Math.min(1, g.chainTimer * 2);
    ctx.globalAlpha = a;
    ctx.font = `800 16px ${SANS}`;
    shadowText(ctx, `x${g.multiplier().toFixed(2)}  ${g.chain} CHAIN`, L + 112, T + 4, '#ffd23f');
    ctx.globalAlpha = 1;
  }

  // Wave / hi-score.
  ctx.textAlign = 'center';
  ctx.font = `700 13px ${SANS}`;
  const wave = g.director.wave, depth = depthOf(wave, g.finale.run.progress);
  shadowText(ctx, `WAVE ${wave}${depth ? ` · ${depth}` : ''}`, W / 2, T + 2, '#d8c8ff');
  if (g.finale.counting) drawEscape(ctx, g, W / 2, g.H - insets.b - 17);
  ctx.font = `600 11px ${MONO}`;
  shadowText(ctx, `HI ${String(Math.max(g.hiScore, g.score)).padStart(7, '0')}`, W / 2, T + 20, 'rgba(255,255,255,0.6)');

  const bossBar = (fill, color, label, labelColor) => {
    const bw = Math.min(320, W * 0.32), bx0 = W / 2 - bw / 2, by = T + 38;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(bx0 - 2, by - 2, bw + 4, 10);
    ctx.fillStyle = color;
    ctx.fillRect(bx0, by, bw * Math.max(0, fill), 6);
    ctx.font = `800 10px ${SANS}`;
    shadowText(ctx, label, W / 2, by + 10, labelColor);
  };
  // Titan miniboss armour meter (or its self-destruct countdown).
  const rb = g.vehicles.find((v) => v.kind === 'robot' && !v.dying);
  if (rb && rb.x < W + 60) {
    if (rb.phase === 'destruct') bossBar(rb.timer / ROBOT.destructTime, Math.floor(g.time * 8) % 2 ? '#ffffff' : '#ff3b5c', `SELF-DESTRUCT ${Math.max(1, Math.ceil(rb.timer))}`, '#ff6b7f');
    else bossBar(rb.integrity(), rb.color, `TITAN MECH · ${ROBOT.names[rb.tier]}`, rb.color);
  }
  // Platoon miniboss: the whole squad's health together.
  const squad = g.swarms.find((s) => s.boss);
  if (squad) bossBar(squad.health(), PLATOON.color, `${squad.name} · ${squad.alive.length} LEFT`, PLATOON.color);

  // Boss meter (the mothership or a pizza boss).
  const ms = g.mothership;
  if (ms && ms.state !== 'retreat') {
    const meter = ms.meter;
    bossBar(meter.fill, ms.flash > 0 ? '#ffffff' : ms.barColor, meter.label, ms.labelColor);
  }

  // Center banner.
  const bn = g.banner;
  if (bn) {
    const t = bn.t / bn.dur;
    const a = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1;
    ctx.globalAlpha = Math.max(0, a);
    ctx.textBaseline = 'middle';
    ctx.font = `900 46px ${SANS}`;
    const wide = ctx.measureText(bn.text).width, room = W * 0.86; // a long one shrinks to fit a narrow screen
    if (wide > room) ctx.font = `900 ${Math.floor((46 * room) / wide)}px ${SANS}`;
    const y = g.H * 0.36;
    shadowText(ctx, bn.text, W / 2, y, '#ffffff');
    if (bn.sub) {
      ctx.font = `700 16px ${SANS}`;
      shadowText(ctx, bn.sub, W / 2, y + 38, '#ffd23f');
    }
    ctx.globalAlpha = 1;
  }

  if (g.debug) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `600 11px ${MONO}`;
    shadowText(ctx, `${g.fps.toFixed(0)} fps  e:${g.enemies.length} eb:${g.eBullets.list.length} pb:${g.pBullets.list.length} p:${g.particles.pool.list.length}`, L, g.H - insets.b - 18, '#9f9');
  }
}

function drawButton(ctx, b, extra, pressed = b.down) {
  ctx.fillStyle = hexToRgba(b.color, pressed ? 0.42 : 0.14);
  ctx.strokeStyle = hexToRgba(b.color, pressed ? 0.95 : 0.55);
  ctx.lineWidth = pressed ? 3 : 2;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r * (pressed ? 0.94 : 1), 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = hexToRgba('#ffffff', pressed ? 1 : 0.8);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${b.r > 50 ? 17 : 12}px ${SANS}`;
  ctx.fillText(b.label, b.x, b.y - (extra ? 6 : 0));
  if (extra) {
    ctx.font = `700 11px ${SANS}`;
    ctx.fillText(extra, b.x, b.y + 9);
  }
}

/** A pulse, missile or bomb button in its power tier's colour, with the tier next to the count. */
function drawTiered(ctx, b, n, tier, tiers) {
  drawButton(ctx, tier ? { ...b, color: tiers[tier].color } : b, `x${n} ${TIER_UP.names[tier]}`.trim());
}

function drawShieldButton(ctx, b, p) {
  const ready = p.shield >= SHIELD.minToActivate;
  const base = ctx.globalAlpha;
  ctx.globalAlpha = base * (ready || p.shieldOn ? 1 : 0.45);
  // The button takes the shield's tier colour (cyan, purple, gold, ruby).
  drawButton(ctx, { ...b, color: p.shieldColor }, p.shieldOn ? 'ON' : `${Math.floor(p.shield * 100)}%`, b.down || p.shieldOn);
  // Meter ring around the button.
  ctx.strokeStyle = p.shieldOn ? '#ffffff' : p.shieldColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r + 6, -Math.PI / 2, -Math.PI / 2 + p.shield * TAU);
  ctx.stroke();
  ctx.globalAlpha = base;
}

/** THROTTLE: like the shield's button, with its meter as a ring. While you're running for it, it glows when it's ready. */
function drawThrottleButton(ctx, b, th) {
  const base = ctx.globalAlpha, g = th.game;
  if (th.open && !th.lit && th.fuel >= THROTTLE.least) {
    const hurry = g.finale.run.near > 0.4, k = 0.5 + 0.5 * Math.sin(g.time * (hurry ? 16 : 7));
    ctx.globalAlpha = base * (0.35 + 0.5 * k);
    ctx.drawImage(g.sprites.glow(hurry ? '#ff4a5e' : b.color, 24), b.x - 74, b.y - 74, 148, 148);
    ctx.globalAlpha = base;
    if (hurry) b = { ...b, color: k > 0.5 ? '#ff8a96' : b.color };
  }
  ctx.globalAlpha = base * (th.fuel >= THROTTLE.least || th.lit ? 1 : 0.45);
  drawButton(ctx, b, th.lit ? 'ON' : `${Math.floor(th.fuel * 100)}%`, b.down || th.lit);
  ctx.strokeStyle = th.lit ? '#ffffff' : b.color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r + 6, -Math.PI / 2, -Math.PI / 2 + th.fuel * TAU);
  ctx.stroke();
  ctx.globalAlpha = base;
}

/**
 * The way out, a bar for each wave: you, how far you've got, and the implosion coming along behind.
 * Its distance is drawn bigger than it is, or you'd never see it move.
 */
function drawEscape(ctx, g, x, y) {
  const { left, run } = g.finale, n = FINALE.waves, w = 48, gap = 5, x0 = x - (n * (w + gap) - gap) / 2;
  const leg = clamp(g.director.wave - FINALE.wave - 1, 0, n), at = Math.min(n, leg + (g.director.phase === 'active' ? run.progress : g.director.wave > FINALE.wave ? 1 : 0));
  const place = (k) => x0 + Math.min(n - 1, Math.floor(k)) * (w + gap) + (k - Math.min(n - 1, Math.floor(k))) * w;
  const me = place(at), it = Math.max(x0 - 12, me - 9 - 44 * (run.lead / RUN.lead));
  for (let i = 0; i < n; i++) {
    const a = x0 + i * (w + gap), part = (from, to, color) => {
      const l = Math.max(a, from), r = Math.min(a + w, to);
      if (r <= l) return;
      ctx.fillStyle = color;
      ctx.fillRect(l, y, r - l, 5);
    };
    part(a, a + w, 'rgba(180,140,255,0.3)');
    part(x0, me, '#8fffc8');
    part(x0, it, '#8a4dff'); // what it has already taken
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(g.sprites.glow('#b07cff', 12), it - 15, y - 12.5, 30, 30);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#ffffff';
  miniShip(ctx, me, y + 2.5, 0.9);
  // Close behind you, and there's fuel to run on: say so.
  const close = run.near > 0.45 && !g.throttle.lit && g.throttle.fuel >= THROTTLE.least && g.player.alive;
  ctx.font = `800 ${close ? 13 : 10}px ${SANS}`;
  if (close) shadowText(ctx, g.input.showTouch ? 'HIT THROTTLE!' : 'HIT THROTTLE! (T)', x, y - 15, Math.floor(g.time * 8) % 2 ? '#ffffff' : '#ff4a5e');
  else shadowText(ctx, `ESCAPE THE IMPLOSION · MACH ${g.throttle.mach.toFixed(1)}`, x, y - 13, '#e2d4ff');
  // The clock: white, then red for the last minute, and swelling with each of the last seconds.
  const late = left <= FINALE.hurry, last = left <= FINALE.ticks, beat = last ? 1 - (Math.ceil(left) - left) : 0;
  ctx.font = `900 ${Math.round(34 + 12 * beat)}px ${MONO}`;
  ctx.textBaseline = 'alphabetic';
  shadowText(ctx, clock(left), x, y - 19, late ? (last && beat > 0.6 ? '#ffffff' : '#ff4a5e') : '#ffffff');
  ctx.textBaseline = 'top';
}

/** NUKE: only while you carry one; the ring fills as you hold it down. In the core it plants the antimatter. */
function drawNukeButton(ctx, b, g) {
  const base = ctx.globalAlpha, t = g.time;
  ctx.globalAlpha = base * (0.75 + Math.sin(t * 5) * 0.25);
  if (g.finale.armed) {
    b = { ...b, color: '#d9c2ff', label: 'PLANT' };
    ctx.globalAlpha = base * (0.2 + 0.12 * Math.sin(t * 5));
    ctx.drawImage(g.sprites.glow(b.color, 24), b.x - 62, b.y - 62, 124, 124);
    ctx.globalAlpha = base;
  }
  drawButton(ctx, b, g.nukes > 1 && !g.finale.armed ? `HOLD x${g.nukes}` : 'HOLD', b.down);
  ctx.globalAlpha = base;
  ctx.strokeStyle = b.color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r + 6, -Math.PI / 2, -Math.PI / 2 + clamp(g.finale.armed ? g.finale.hold / FINALE.hold : g.nukeHold / NUKE.hold, 0, 1) * TAU);
  ctx.stroke();
}

export function drawControls(ctx, g) {
  const input = g.input;
  const b = input.btn;

  // Pause button is always available (mouse / touch).
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(b.pause.x, b.pause.y, b.pause.r, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.fillRect(b.pause.x - 6, b.pause.y - 7, 4, 14);
  ctx.fillRect(b.pause.x + 2, b.pause.y - 7, 4, 14);
  ctx.globalAlpha = 1;

  if (!input.showTouch) return;
  if (g.state === 'paused') ctx.globalAlpha = 0.4;

  // Movement control.
  const s = input.stick, R = CONTROLS.stickRadius;
  const active = s.id !== null;
  const bx = active ? s.bx : s.homeX, by = active ? s.by : s.homeY;
  let kx = active ? s.kx - bx : 0, ky = active ? s.ky - by : 0;
  const d = Math.hypot(kx, ky);
  if (d > R) {
    kx *= R / d;
    ky *= R / d;
  }
  ctx.fillStyle = `rgba(255,255,255,${active ? 0.1 : 0.05})`;
  ctx.strokeStyle = `rgba(255,255,255,${active ? 0.45 : 0.2})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(bx, by, R, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Dead-zone ring helps with precise small nudges.
  ctx.strokeStyle = `rgba(255,255,255,${active ? 0.18 : 0.08})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(bx, by, R * CONTROLS.deadZone + 6, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = `rgba(76,201,240,${active ? 0.55 : 0.2})`;
  ctx.beginPath();
  ctx.arc(bx + kx, by + ky, 27, 0, TAU);
  ctx.fill();
  if (!active) {
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = `700 10px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MOVE', bx, by);
  }

  drawButton(ctx, b.fire, g.settings.autoFire ? 'AUTO' : '');
  drawShieldButton(ctx, b.shield, g.player);
  // Pulse, missile and bomb run on ammo: their buttons dim when empty.
  const base = ctx.globalAlpha;
  ctx.globalAlpha = base * (g.pulses > 0 ? 1 : 0.4);
  drawTiered(ctx, b.pulse, g.pulses, g.pulseTier, PULSE.tiers);
  ctx.globalAlpha = base * (g.missiles > 0 ? 1 : 0.4);
  if (g.player.emp > 0) { // they'll only drop
    if (g.missiles > 0) ctx.globalAlpha = base * (0.55 + 0.35 * Math.sin(g.time * 23));
    drawButton(ctx, { ...b.missile, color: '#6ff0ff' }, `x${g.missiles} JAMMED`);
  } else drawTiered(ctx, b.missile, g.missiles, g.missileTier, HOMING.tiers);
  ctx.globalAlpha = base * (g.bombs > 0 ? 1 : 0.4);
  drawTiered(ctx, b.bomb, g.bombs, g.bombTier, BOMB.tiers);
  ctx.globalAlpha = base;
  if (g.finale.armed || (g.nukes > 0 && !g.finale.quiet)) drawNukeButton(ctx, b.nuke, g);
  if (g.throttle.fitted) drawThrottleButton(ctx, b.throttle, g.throttle);
  if (g.airs > 0) {
    ctx.globalAlpha = base * (g.ally ? 0.4 : 1);
    drawTiered(ctx, b.air, g.airs, g.airTier, AIR.tiers);
  }
  ctx.globalAlpha = 1;
}
