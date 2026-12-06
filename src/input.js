import { clamp } from './util.js';

// Converts right-stick position into turn rates (deg/s) using deadzones, curve and turn boost.
export function stickLook(x, y, s, st, dt) {
  const inner = s.padInnerDz;
  const outer = Math.max(inner + 0.01, s.padOuterDz);
  const curve = (m) => {
    m = clamp(m, 0, 1);
    if (s.padCurve === 'linear') return m;
    if (s.padCurve === 'exponential') return Math.pow(m, s.padExponent);
    return 0.35 * m + 0.65 * m * m * m; // dynamic
  };
  let ox = 0, oy = 0, mag = 0;
  if (s.padDzShape === 'axial') {
    const ax = (v) => { const a = Math.abs(v); return a < inner ? 0 : Math.sign(v) * clamp((a - inner) / (outer - inner), 0, 1); };
    const nx = ax(x), ny = ax(y);
    ox = Math.sign(nx) * curve(Math.abs(nx));
    oy = Math.sign(ny) * curve(Math.abs(ny));
    mag = Math.max(Math.abs(nx), Math.abs(ny));
  } else {
    const raw = Math.hypot(x, y);
    if (raw > inner) {
      const m = clamp((raw - inner) / (outer - inner), 0, 1);
      const c = curve(m);
      ox = (x / raw) * c;
      oy = (y / raw) * c;
      mag = m;
    }
  }
  let rx = ox * s.padSpeedH;
  const ry = oy * s.padSpeedV;
  if (s.padBoost && mag >= 0.98 && Math.abs(ox) > 0.85) {
    st.boostT += dt;
    if (st.boostT > s.padBoostDelay) {
      const k = clamp((st.boostT - s.padBoostDelay) / Math.max(0.01, s.padBoostRamp), 0, 1);
      rx += Math.sign(ox) * s.padBoostSpeed * k;
    }
  } else st.boostT = 0;
  return { x: rx, y: ry, mag };
}

export class Input {
  constructor(game, canvas) {
    this.g = game;
    this.canvas = canvas;
    this.keys = new Set();
    this.locked = false;
    this.pad = null;
    this.padIndex = -1;
    this.padName = '';
    this.prevButtons = [];

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      game.onLockChange(this.locked);
    });
    document.addEventListener('pointerlockerror', () => { this.locked = false; });

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) {
        if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) game.onMenuMouse();
        return;
      }
      const dx = e.movementX, dy = e.movementY;
      if (Math.abs(dx) > 4000 || Math.abs(dy) > 4000) return; // ignore rare browser spikes
      if (dx || dy) game.onMouseLook(dx, dy);
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.locked) {
        if (e.target === canvas && game.isPlaying() && e.button === 0) { game.setInput('mouse'); this.lock(); }
        return;
      }
      if (e.button === 0) game.onFire(true, 'mouse');
      else if (e.button === 2) game.onAds(true, 'mouse');
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) game.onFire(false, 'mouse');
      else if (e.button === 2) game.onAds(false, 'mouse');
    });
    document.addEventListener('contextmenu', (e) => { if (this.locked || e.target === canvas) e.preventDefault(); });
    window.addEventListener('keydown', (e) => {
      if (this.locked && ['Space', 'Tab'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (!e.repeat) game.onKey(e);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); game.onBlur(); });
  }

  async lock() {
    if (this.locked) return true;
    const raw = this.g.settings.mouseRaw;
    try {
      const p = this.canvas.requestPointerLock(raw ? { unadjustedMovement: true } : undefined);
      if (p && p.then) await p;
      return true;
    } catch (e) {
      if (raw && e && e.name === 'NotSupportedError') {
        try {
          const p2 = this.canvas.requestPointerLock();
          if (p2 && p2.then) await p2;
          this.rawUnsupported = true;
          return true;
        } catch { /* fall through */ }
      }
      return false;
    }
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  shortPadName() {
    const n = this.padName || '';
    if (/dualsense edge/i.test(n) || /0df2/i.test(n)) return 'DualSense Edge';
    if (/dualsense/i.test(n) || /0ce6/i.test(n)) return 'DualSense';
    if (/054c/i.test(n) || /wireless controller/i.test(n)) return 'PlayStation controller';
    if (/xbox|xinput/i.test(n)) return 'Xbox controller';
    return n ? n.replace(/\(.*?\)/g, '').trim().slice(0, 28) || 'Controller' : 'Controller';
  }

  pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad = null;
    if (this.padIndex >= 0 && pads[this.padIndex] && pads[this.padIndex].connected) pad = pads[this.padIndex];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      if (!pad) pad = p;
      else if (p.index !== pad.index && (p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > 0.5))) pad = p;
    }
    if (!pad) { this.pad = null; this.padIndex = -1; this.padName = ''; return null; }
    if (pad.index !== this.padIndex) { this.padIndex = pad.index; this.prevButtons = []; this.padName = pad.id; }
    const thr = this.g.settings.padTriggerThreshold;
    const buttons = pad.buttons.map((b) => ({ pressed: b.pressed, value: b.value }));
    const prev = this.prevButtons;
    const isDown = (arr, i) => { const b = arr[i]; if (!b) return false; return i === 6 || i === 7 ? b.value > thr : b.pressed; };
    const snap = {
      id: pad.id,
      mapping: pad.mapping,
      axes: Array.from(pad.axes),
      buttons,
      raw: pad,
      down: (i) => isDown(buttons, i),
      pressed: (i) => isDown(buttons, i) && !isDown(prev, i),
      released: (i) => !isDown(buttons, i) && isDown(prev, i),
    };
    this.prevButtons = buttons;
    this.pad = snap;
    return snap;
  }
}
