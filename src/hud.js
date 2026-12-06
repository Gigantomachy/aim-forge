import * as THREE from 'three';
import { clamp } from './util.js';
import { cm360, AA_PRESETS } from './settings.js';

const fmtClock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// Draws a crosshair centered at (cx, cy). Shared by the HUD and the settings preview.
export function drawCrosshair(c, cx, cy, d, s, ring) {
  const t = Math.max(1, Math.round(s.crossThick * d));
  const L = Math.round(s.crossSize * d), G = Math.round(s.crossGap * d);
  const o = s.crossOutline ? Math.max(1, Math.round(d)) : 0;
  const rects = [];
  if (s.crossStyle === 'cross' || s.crossStyle === 'tcross') {
    rects.push([cx + G, cy - t / 2, L, t], [cx - G - L, cy - t / 2, L, t], [cx - t / 2, cy + G, t, L]);
    if (s.crossStyle === 'cross') rects.push([cx - t / 2, cy - G - L, t, L]);
  }
  if (s.crossDot || s.crossStyle === 'dot') {
    const ds = s.crossStyle === 'dot' ? Math.max(t, Math.round(s.crossSize * d * 0.5)) : t;
    rects.push([cx - ds / 2, cy - ds / 2, ds, ds]);
  }
  if (o) { c.fillStyle = 'rgba(0,0,0,0.85)'; for (const r of rects) c.fillRect(r[0] - o, r[1] - o, r[2] + 2 * o, r[3] + 2 * o); }
  c.fillStyle = s.crossColor;
  for (const r of rects) c.fillRect(r[0], r[1], r[2], r[3]);
  if (s.crossStyle === 'circle') {
    c.beginPath();
    c.arc(cx, cy, G + L / 2, 0, Math.PI * 2);
    if (o) { c.lineWidth = t + 2 * o; c.strokeStyle = 'rgba(0,0,0,.85)'; c.stroke(); }
    c.lineWidth = t; c.strokeStyle = s.crossColor; c.stroke();
  }
  if (ring) {
    c.beginPath();
    c.arc(cx, cy, G + L + 6 * d, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(255,255,255,.35)';
    c.lineWidth = 1.5 * d;
    c.stroke();
  }
}

export class Hud {
  constructor(game) {
    this.g = game;
    this.root = document.getElementById('hud');
    this.cv = document.getElementById('overlay');
    this.ctx = this.cv.getContext('2d');
    this.scope = document.getElementById('scope');
    this.el = {};
    for (const id of ['mode', 'timer', 'score', 'acc', 'kills', 'extra', 'extra-label', 'input', 'aa', 'weapon', 'ammo', 'fps', 'center', 'note']) this.el[id] = document.getElementById('hud-' + id);
    this.hm = { t: 0, kind: 'hit' };
    this.nums = [];
    this.textT = 0;
    this.visible = false;
    this.dpr = 1;
    this._v = new THREE.Vector3();
  }

  resize() {
    this.dpr = window.devicePixelRatio || 1;
    this.cv.width = Math.round(window.innerWidth * this.dpr);
    this.cv.height = Math.round(window.innerHeight * this.dpr);
  }

  show(on) {
    this.visible = on;
    this.root.classList.toggle('hidden', !on);
    this.textT = 0;
  }

  hitmarker(kind) {
    if (!this.g.settings.hitmarkers) return;
    this.hm.t = kind === 'kill' ? 0.28 : 0.18;
    this.hm.kind = kind;
  }

  damageNumber(p, amount, head) {
    this.nums.push({ x: p.x, y: p.y, z: p.z, a: Math.round(amount), head, t: 0 });
    if (this.nums.length > 30) this.nums.shift();
  }

  update(dt) {
    this.hm.t = Math.max(0, this.hm.t - dt);
    for (const n of this.nums) n.t += dt;
    this.nums = this.nums.filter((n) => n.t < 0.8);
    this.scope.classList.toggle('hidden', !(this.visible && this.g.weapon.scoped));
    this.textT -= dt;
    if (this.visible && this.textT <= 0) { this.textT = 0.1; this.updateText(); }
    this.draw();
  }

  updateText() {
    const g = this.g, s = g.settings, st = g.stats, def = g.modeDef, w = g.weapon, E = this.el;
    const r = g.results();
    E.mode.textContent = def.name;
    E.timer.textContent = def.timed ? Math.max(0, g.duration - g.time).toFixed(1) : fmtClock(g.time);
    E.score.textContent = def.scoring === 'none' ? 'Sandbox' : r.score;
    E.acc.textContent = st.shots || st.trackTime > 0 ? (r.acc * 100).toFixed(1) + '%' : '—';
    E.kills.textContent = st.kills;
    if (def.scoring === 'tracking' || r.beam) { E['extra-label'].textContent = 'ON TARGET'; E.extra.textContent = (r.onTargetPct * 100).toFixed(1) + '%'; }
    else if (def.cat === 'combat' || def.cat === 'sandbox') { E['extra-label'].textContent = 'AVG TTK'; E.extra.textContent = r.ttk != null ? Math.round(r.ttk * 1000) + ' ms' : '—'; }
    else { E['extra-label'].textContent = 'KILLS/MIN'; E.extra.textContent = g.time > 1 ? r.kpm.toFixed(0) : '—'; }
    E.weapon.textContent = (w.p.name || 'Weapon') + (w.adsProgress > 0.5 ? ' · ADS' : '');
    E.ammo.textContent = w.p.beam ? 'BEAM' : w.reloadT > 0 ? 'RELOADING' : s.infiniteAmmo ? '∞' : `${w.ammo} / ${w.p.wMag}`;
    E.input.textContent = g.lastInput === 'gamepad' ? `${g.input.shortPadName()} · ${s.padSpeedH}°/s` : `Mouse · ${cm360(s).toFixed(1)} cm/360`;
    const aaOn = g.aa.enabledFor(g.lastInput);
    E.aa.textContent = s.aaPreset === 'off' ? 'Aim assist off' : aaOn ? `Aim assist: ${AA_PRESETS[s.aaPreset].short}` : 'Aim assist: controller only';
    E.aa.classList.toggle('lit', aaOn && !!g.aa.lock);
    E.fps.textContent = s.showFps ? `${Math.round(g.fps)} FPS` : '';
    E.note.textContent = g.mode && g.mode.hudNote ? g.mode.hudNote(g) : '';
    let msg = '';
    if (g.state === 'countdown') msg = String(Math.max(1, Math.ceil(g.countdown / 0.6)));
    else if (g.state === 'playing' && !g.input.locked && g.lastInput === 'mouse') msg = 'Click to capture the mouse';
    E.center.textContent = msg;
    E.center.classList.toggle('small', msg.length > 2);
  }

  draw() {
    const g = this.g, s = g.settings, c = this.ctx, d = this.dpr, W = this.cv.width, H = this.cv.height;
    c.clearRect(0, 0, W, H);
    if (!this.visible) return;
    const cam = g.camera;
    const proj = (x, y, z) => {
      this._v.set(x, y, z).project(cam);
      if (this._v.z > 1 || this._v.z < -1) return null;
      return [((this._v.x + 1) / 2) * W, ((1 - this._v.y) / 2) * H];
    };

    if (s.aaShowBubble && g.aa.active) {
      const th = Math.tan(g.curVfov / 2);
      for (const b of g.aa.debug) {
        const p = proj(b.x, b.y, b.z);
        if (!p) continue;
        const r = (Math.tan(b.bubble) / th) * (H / 2);
        c.beginPath();
        c.arc(p[0], p[1], r, 0, Math.PI * 2);
        c.strokeStyle = b.t === g.aa.lock ? (g.aa.rotating ? 'rgba(80,255,170,.95)' : 'rgba(80,200,255,.9)') : 'rgba(255,255,255,.25)';
        c.lineWidth = 1.5 * d;
        c.stroke();
      }
    }

    if (s.healthBars) {
      for (const t of g.targets) {
        if (t.kind !== 'bot' || !t.alive || t.invulnerable) continue;
        const p = proj(t.pos.x, t.pos.y + 2.0, t.pos.z);
        if (!p) continue;
        const w = 46 * d, h = 5 * d;
        c.fillStyle = 'rgba(0,0,0,.55)';
        c.fillRect(p[0] - w / 2 - d, p[1] - d, w + 2 * d, h + 2 * d);
        c.fillStyle = t.hp < t.maxHp ? '#ff5a5a' : '#ffffff';
        c.fillRect(p[0] - w / 2, p[1], w * clamp(t.hp / t.maxHp, 0, 1), h);
      }
    }

    if (s.damageNumbers) {
      c.textAlign = 'center';
      for (const n of this.nums) {
        const p = proj(n.x, n.y, n.z);
        if (!p) continue;
        const a = 1 - n.t / 0.8, y = p[1] - 18 * d - n.t * 40 * d;
        c.font = `700 ${Math.round((n.head ? 18 : 14) * d)}px system-ui, sans-serif`;
        c.lineWidth = 3 * d;
        c.strokeStyle = `rgba(0,0,0,${a * 0.7})`;
        c.fillStyle = n.head ? `rgba(255,210,70,${a})` : `rgba(255,255,255,${a})`;
        c.strokeText(n.a, p[0] + 14 * d, y);
        c.fillText(n.a, p[0] + 14 * d, y);
      }
    }

    const cx = Math.round(W / 2), cy = Math.round(H / 2);
    const hide = g.weapon.scoped || (s.hideCrosshairAds && s.showViewmodel && s.adsEnabled && g.weapon.adsProgress > 0.6);
    if (!hide) drawCrosshair(c, cx, cy, d, s, g.onTargetNow);

    if (this.hm.t > 0) {
      const k = this.hm.kind, a = clamp(this.hm.t / 0.12, 0, 1);
      c.strokeStyle = k === 'kill' ? `rgba(255,60,60,${a})` : k === 'head' ? `rgba(255,210,60,${a})` : `rgba(255,255,255,${a})`;
      c.lineWidth = 2 * d;
      const r1 = 7 * d, r2 = (k === 'kill' ? 15 : 12) * d;
      c.beginPath();
      for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { c.moveTo(cx + sx * r1, cy + sy * r1); c.lineTo(cx + sx * r2, cy + sy * r2); }
      c.stroke();
    }
  }
}
