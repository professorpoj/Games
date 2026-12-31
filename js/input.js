// Unified input: multi-touch on-screen controls (floating analog stick
// on the left, FIRE / SHIELD / PULSE / BOMB... on the right) plus
// keyboard for desktop testing.
import { CONTROLS } from './config.js';

const KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  fire: ['Space', 'Comma', 'Period'],
  pulse: ['KeyX', 'KeyC'],
  bomb: ['KeyB', 'KeyL'],
  shield: ['KeyV', 'KeyE'],
  missile: ['KeyM', 'KeyQ'],
  nuke: ['KeyN'],
  air: ['KeyF', 'KeyG'],
  throttle: ['KeyT', 'ShiftLeft', 'ShiftRight'],
  pause: ['Escape', 'KeyP'],
};
const GAME_KEYS = new Set(Object.values(KEYS).flat());

const hit = (b, p, slack = 1) => {
  const dx = p.x - b.x, dy = p.y - b.y, r = b.r * slack;
  return dx * dx + dy * dy <= r * r;
};

export class Input {
  constructor(game) {
    this.game = game;
    this.keys = new Set();
    this.pointers = new Map();
    this.stick = { id: null, bx: 0, by: 0, kx: 0, ky: 0, homeX: 0, homeY: 0 };
    this.btn = {
      fire: { x: 0, y: 0, r: 60, label: 'FIRE', color: '#4cc9f0', down: false },
      pulse: { x: 0, y: 0, r: 40, label: 'PULSE', color: '#ff5fd2', down: false },
      shield: { x: 0, y: 0, r: 40, label: 'SHIELD', color: '#7df9ff', down: false },
      missile: { x: 0, y: 0, r: 36, label: 'MISSILE', color: '#ff7b3a', down: false },
      bomb: { x: 0, y: 0, r: 36, label: 'BOMB', color: '#ffb347', down: false },
      nuke: { x: 0, y: 0, r: 34, label: 'NUKE', color: '#d4ff2a', down: false },
      air: { x: 0, y: 0, r: 34, label: 'AIR', color: '#ff9a2e', down: false },
      throttle: { x: 0, y: 0, r: 38, label: 'THROTTLE', color: '#5a8cff', down: false },
      pause: { x: 0, y: 0, r: 22, label: 'II', color: '#ffffff', down: false },
    };
    this.leftZone = 0;
    this.moveX = 0;
    this.moveY = 0;
    this.analog = false;
    this.fire = false;
    this.pulseQueued = false;
    this.missileQueued = false;
    this.bombQueued = false;
    this.shieldQueued = false;
    this.airQueued = false;
    this.throttleQueued = false;
    this.pauseQueued = false;
    this.showTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    this.bind();
  }

  bind() {
    const c = this.game.canvas;
    const opts = { passive: false };
    c.addEventListener('pointerdown', (e) => this.onDown(e), opts);
    c.addEventListener('pointermove', (e) => this.onMove(e), opts);
    c.addEventListener('pointerup', (e) => this.onUp(e), opts);
    c.addEventListener('pointercancel', (e) => this.onUp(e), opts);
    c.addEventListener('lostpointercapture', (e) => this.onUp(e), opts);
    // iOS: block magnifier, double-tap zoom, pinch and long-press callouts on the canvas.
    for (const ev of ['touchstart', 'touchmove', 'touchend']) c.addEventListener(ev, (e) => e.preventDefault(), opts);
    document.addEventListener('gesturestart', (e) => e.preventDefault(), opts);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.reset());
  }

  layout() {
    const { W, H, insets } = this.game;
    const R = W - insets.r, B = H - insets.b;
    const b = this.btn;
    // Packed into the bottom corners: FIRE in the corner, SHIELD to its left, PULSE above.
    Object.assign(b.fire, { x: R - 70, y: B - 70 });
    Object.assign(b.shield, { x: R - 180, y: B - 52 });
    Object.assign(b.missile, { x: R - 180, y: B - 146 });
    Object.assign(b.pulse, { x: R - 52, y: B - 178 });
    Object.assign(b.bomb, { x: R - 128, y: B - 246 });
    Object.assign(b.nuke, { x: R - 52, y: B - 284 });
    Object.assign(b.air, { x: R - 212, y: B - 232 });
    Object.assign(b.throttle, { x: R - 276, y: B - 52 });
    Object.assign(b.pause, { x: R - 36, y: insets.t + 34 });
    this.stick.homeX = insets.l + 86;
    this.stick.homeY = B - 86;
    this.leftZone = W * 0.5;
  }

  reset() {
    this.keys.clear();
    this.pointers.clear();
    this.stick.id = null;
    this.pulseQueued = this.missileQueued = this.bombQueued = this.shieldQueued = this.airQueued = this.throttleQueued = this.pauseQueued = false;
    for (const b of Object.values(this.btn)) b.down = false;
  }

  onKey(e, down) {
    if (!GAME_KEYS.has(e.code)) return;
    if (this.game.state === 'playing') e.preventDefault();
    if (down) {
      if (!e.repeat && KEYS.pulse.includes(e.code)) this.pulseQueued = true;
      if (!e.repeat && KEYS.missile.includes(e.code)) this.missileQueued = true;
      if (!e.repeat && KEYS.bomb.includes(e.code)) this.bombQueued = true;
      if (!e.repeat && KEYS.shield.includes(e.code)) this.shieldQueued = true;
      if (!e.repeat && KEYS.air.includes(e.code)) this.airQueued = true;
      if (!e.repeat && KEYS.throttle.includes(e.code)) this.throttleQueued = true;
      if (!e.repeat && KEYS.pause.includes(e.code)) this.pauseQueued = true;
      this.keys.add(e.code);
    } else this.keys.delete(e.code);
  }

  onDown(e) {
    e.preventDefault();
    if (e.pointerType === 'touch' && !this.showTouch) {
      this.showTouch = true;
      this.game.onTouchDetected?.();
    }
    this.game.sfx.unlock();
    if (this.game.state !== 'playing') return;
    const p = this.game.toLogical(e.clientX, e.clientY);
    const rec = { kind: 'none', button: null, x: p.x, y: p.y };
    const b = this.btn;
    if (hit(b.pause, p, 1.5)) {
      this.pauseQueued = true;
    } else if (this.showTouch && this.pressTarget(p)) {
      // Buttons sit close together, so a touch goes to the nearest one it reaches.
      rec.kind = 'button';
      rec.button = this.pressTarget(p);
      if (rec.button === 'pulse') this.pulseQueued = true;
      if (rec.button === 'missile') this.missileQueued = true;
      if (rec.button === 'bomb') this.bombQueued = true;
      if (rec.button === 'shield') this.shieldQueued = true;
      if (rec.button === 'air') this.airQueued = true;
      if (rec.button === 'throttle') this.throttleQueued = true;
    } else if (p.x < this.leftZone) {
      if (this.stick.id === null) {
        rec.kind = 'stick';
        const s = this.stick;
        s.id = e.pointerId;
        s.bx = s.kx = p.x;
        s.by = s.ky = p.y;
      }
    } else {
      // Right side but not on a button: becomes a "rolling" thumb that can slide onto FIRE.
      rec.kind = 'button';
      rec.button = this.rollTarget(p);
    }
    this.pointers.set(e.pointerId, rec);
    try {
      this.game.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* not supported */
    }
  }

  pressTarget(p) {
    if (this.inFireCorner(p)) return 'fire';
    let best = null, bestD = Infinity;
    for (const [name, slack] of [['fire', 1.3], ['shield', 1.25], ['pulse', 1.25], ['missile', 1.2], ['bomb', 1.2], ['nuke', 1.15], ['air', 1.15], ['throttle', 1.15]]) {
      if (name === 'nuke' && !this.game.nukes && !this.game.finale.armed) continue; // only while carrying one
      if (name === 'air' && !this.game.airs) continue;
      if (name === 'throttle' && !this.game.throttle.fitted) continue;
      const btn = this.btn[name];
      const d = Math.hypot(p.x - btn.x, p.y - btn.y) / btn.r;
      if (d <= slack && d < bestD) {
        best = name;
        bestD = d;
      }
    }
    return best;
  }

  /** Everything between FIRE and the screen corner counts as FIRE. */
  inFireCorner(p) {
    const f = this.btn.fire;
    return p.x >= f.x - 10 && p.y >= f.y - 10;
  }

  rollTarget(p) {
    if (hit(this.btn.fire, p, 1.3) || this.inFireCorner(p)) return 'fire';
    return null;
  }

  onMove(e) {
    const rec = this.pointers.get(e.pointerId);
    if (!rec) return;
    e.preventDefault();
    // Coalesced events give every intermediate touch sample for smoother tracking.
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    const last = events && events.length ? events[events.length - 1] : e;
    const p = this.game.toLogical(last.clientX, last.clientY);
    if (rec.kind === 'stick') {
      const s = this.stick, R = CONTROLS.stickRadius;
      let dx = p.x - s.bx, dy = p.y - s.by;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        // The base follows the thumb so reversing direction is always instant.
        const k = (d - R) / d;
        s.bx += dx * k;
        s.by += dy * k;
      }
      s.kx = p.x;
      s.ky = p.y;
    } else if (rec.kind === 'button' && rec.button === 'fire' || (rec.kind === 'button' && !rec.button)) {
      const cur = rec.button && this.btn[rec.button];
      if (!cur || !hit(cur, p, 1.45)) rec.button = this.rollTarget(p);
    }
    rec.x = p.x;
    rec.y = p.y;
  }

  onUp(e) {
    const rec = this.pointers.get(e.pointerId);
    if (!rec) return;
    if (rec.kind === 'stick') this.stick.id = null;
    this.pointers.delete(e.pointerId);
  }

  /** Called once per simulation step. */
  poll() {
    const k = this.keys, any = (list) => list.some((c) => k.has(c));
    const b = this.btn;
    b.fire.down = b.pulse.down = b.bomb.down = b.shield.down = b.missile.down = b.nuke.down = b.air.down = false;
    for (const rec of this.pointers.values()) if (rec.button) b[rec.button].down = true;

    const s = this.stick;
    if (s.id !== null) {
      const R = CONTROLS.stickRadius, dz = CONTROLS.deadZone;
      const dx = (s.kx - s.bx) / R, dy = (s.ky - s.by) / R;
      const m = Math.min(1, Math.hypot(dx, dy));
      if (m < dz) {
        this.moveX = this.moveY = 0;
      } else {
        const mm = Math.pow((m - dz) / (1 - dz), CONTROLS.curve);
        const len = Math.hypot(dx, dy);
        this.moveX = (dx / len) * mm;
        this.moveY = (dy / len) * mm;
      }
      this.analog = true;
    } else {
      let x = (any(KEYS.right) ? 1 : 0) - (any(KEYS.left) ? 1 : 0);
      let y = (any(KEYS.down) ? 1 : 0) - (any(KEYS.up) ? 1 : 0);
      if (x && y) {
        x *= Math.SQRT1_2;
        y *= Math.SQRT1_2;
      }
      this.moveX = x;
      this.moveY = y;
      if (x || y) this.analog = false; // letting go of the stick stops the ship as hard as the stick starts it
    }
    this.fire = b.fire.down || any(KEYS.fire) || this.game.settings.autoFire;
    this.nukeHeld = b.nuke.down || any(KEYS.nuke);
  }

  consumePulse() {
    const v = this.pulseQueued;
    this.pulseQueued = false;
    return v;
  }

  consumeMissile() {
    const v = this.missileQueued;
    this.missileQueued = false;
    return v;
  }

  consumeBomb() {
    const v = this.bombQueued;
    this.bombQueued = false;
    return v;
  }

  consumeShield() {
    const v = this.shieldQueued;
    this.shieldQueued = false;
    return v;
  }

  consumeThrottle() {
    const v = this.throttleQueued;
    this.throttleQueued = false;
    return v;
  }

  consumeAir() {
    const v = this.airQueued;
    this.airQueued = false;
    return v;
  }

  consumePause() {
    const v = this.pauseQueued;
    this.pauseQueued = false;
    return v;
  }
}
