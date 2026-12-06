import * as THREE from 'three';
import { DEG, clamp, lerp, smoothstep, wrapAngle, dirFromAngles } from './util.js';

const ease = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

/*
  Aim assist model (inspired by console shooters, not a copy of any one game):
  - Slowdown: look speed drops as your crosshair gets close to a target.
  - Rotation: your view follows a fraction of the target's movement relative to you
    (the target strafing, or you strafing around it). Optionally needs stick input.
  - Magnetism: a constant pull toward the target (off in most presets).
  - Zoom snap: pressing ADS near a target turns you part of the way onto it.
  Each target has a "bubble" = target size × bubble multiplier where assist works.
*/
export class AimAssist {
  constructor(game) {
    this.g = game;
    this.active = false;
    this.slowMult = 1;
    this.lock = null;
    this.lastA = null;
    this.snap = null;
    this.snapCd = 0;
    this.rotating = false;
    this.debug = [];
    this._f = new THREE.Vector3();
    this._p = new THREE.Vector3();
  }

  enabledFor(kind) {
    const s = this.g.settings;
    if (s.aaPreset === 'off') return false;
    return kind === 'gamepad' || s.aaApplyTo === 'both';
  }

  scan(mult) {
    const g = this.g, s = g.settings, eye = g.player.pos;
    dirFromAngles(g.player.yaw + g.recoil.yaw, g.player.pitch + g.recoil.pitch, this._f);
    let best = null;
    this.debug.length = 0;
    for (const t of g.targets) {
      if (!t.alive) continue;
      t.aimPoint(s.aaTargetPoint, this._p);
      const dx = this._p.x - eye.x, dy = this._p.y - eye.y, dz = this._p.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 0.3 || dist > s.aaMaxRange) continue;
      const ang = Math.acos(clamp((dx * this._f.x + dy * this._f.y + dz * this._f.z) / dist, -1, 1));
      const bubble = Math.atan((t.assistRadius * s.aaBubble * mult) / dist);
      const n = ang / bubble;
      this.debug.push({ t, x: this._p.x, y: this._p.y, z: this._p.z, bubble });
      if (n < 1 && (!best || n < best.n)) best = { t, n, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
    }
    return best;
  }

  update(dt) {
    const g = this.g, s = g.settings;
    this.snapCd = Math.max(0, this.snapCd - dt);
    this.active = g.state === 'playing' && this.enabledFor(g.lastInput);
    this.slowMult = 1;
    this.rotating = false;
    if (!this.active) { this.lock = null; this.lastA = null; this.snap = null; this.debug.length = 0; return; }

    const scale = lerp(s.aaHipScale, 1, g.weapon.adsProgress);
    const best = this.scan(1);
    const input = !s.aaRequireInput || g.inputActive;
    if (best) {
      const near = 1 - best.n; // 0 at the bubble edge, 1 dead center
      this.slowMult = 1 - clamp(s.aaSlowdown * scale * smoothstep(0, 0.8, near), 0, 0.95);
      if (this.lock === best.t && this.lastA) {
        const dY = wrapAngle(best.yaw - this.lastA.yaw), dP = best.pitch - this.lastA.pitch;
        if (input && Math.abs(dY) < 0.15 && Math.abs(dP) < 0.15) {
          const f = s.aaRotation * scale * smoothstep(0, 0.3, near);
          if (f > 0 && Math.abs(dY) + Math.abs(dP) > 1e-7) {
            g.player.yaw += dY * f;
            g.player.pitch = clamp(g.player.pitch + dP * f * 0.85, -89 * DEG, 89 * DEG);
            this.rotating = true;
          }
        }
      }
      if (s.aaPull > 0 && input) {
        const eY = wrapAngle(best.yaw - (g.player.yaw + g.recoil.yaw)), eP = best.pitch - (g.player.pitch + g.recoil.pitch);
        const m = Math.hypot(eY, eP), step = Math.min(m, s.aaPull * DEG * dt * scale);
        if (m > 1e-5) { g.player.yaw += (eY / m) * step; g.player.pitch += (eP / m) * step; }
      }
      this.lock = best.t;
      this.lastA = { yaw: best.yaw, pitch: best.pitch };
    } else {
      this.lock = null;
      this.lastA = null;
    }

    if (this.snap) {
      const sn = this.snap, e0 = ease(sn.t / sn.dur);
      sn.t = Math.min(sn.dur, sn.t + dt);
      const k = ease(sn.t / sn.dur) - e0;
      g.player.yaw += sn.dY * k;
      g.player.pitch = clamp(g.player.pitch + sn.dP * k, -89 * DEG, 89 * DEG);
      if (sn.t >= sn.dur) this.snap = null;
    }
  }

  onAdsStart() {
    const g = this.g, s = g.settings;
    if (g.state !== 'playing' || !this.enabledFor(g.lastInput) || !s.aaSnap || this.snapCd > 0) return;
    const best = this.scan(s.aaSnapBubbleMult);
    if (!best) return;
    const dY = wrapAngle(best.yaw - (g.player.yaw + g.recoil.yaw)), dP = best.pitch - (g.player.pitch + g.recoil.pitch);
    this.snap = { t: 0, dur: Math.max(0.01, s.aaSnapTime), dY: dY * s.aaSnapStrength, dP: dP * s.aaSnapStrength };
    this.snapCd = 0.4;
  }
}
