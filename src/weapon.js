import * as THREE from 'three';
import { DEG, clamp, lerp, rand, wrapAngle, easeInOut } from './util.js';

const HIP = new THREE.Vector3(0.19, -0.19, -0.47);
const ADS_DIST = 0.4;

function flashTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,245,210,1)');
  g.addColorStop(0.3, 'rgba(255,190,80,0.8)');
  g.addColorStop(1, 'rgba(255,120,20,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Simple procedural gun models. The red dot sits at (0, sightY, sightZ) in gun space.
function buildGun(model) {
  const g = new THREE.Group();
  const M = (c, r = 0.55, m = 0.35) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const dark = M(0x2b313d, 0.6, 0.3), mid = M(0x3d4555, 0.55, 0.3), acc = M(0x3d8bff, 0.5, 0.2);
  acc.emissive = new THREE.Color(0x0b2a66);
  const box = (w, h, d, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
  const cyl = (r, l, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 14), mat); m.rotation.x = Math.PI / 2; m.position.set(x, y, z); g.add(m); return m; };
  const DIMS = {
    rifle: { rw: 0.055, rh: 0.07, rl: 0.34, bl: 0.26, stock: true, mag: [0.04, 0.13, 0.06], sightY: 0.105 },
    smg: { rw: 0.05, rh: 0.065, rl: 0.25, bl: 0.12, stock: true, mag: [0.035, 0.16, 0.045], sightY: 0.098 },
    lmg: { rw: 0.07, rh: 0.085, rl: 0.4, bl: 0.34, stock: true, mag: [0.09, 0.09, 0.09], sightY: 0.115 },
    pistol: { rw: 0.035, rh: 0.05, rl: 0.18, bl: 0.03, stock: false, mag: null, sightY: 0.075 },
    sniper: { rw: 0.055, rh: 0.065, rl: 0.42, bl: 0.5, stock: true, mag: [0.04, 0.08, 0.06], sightY: 0.1 },
  };
  const D = DIMS[model] || DIMS.rifle;
  box(D.rw, D.rh, D.rl, dark, 0, 0, 0);
  box(D.rw + 0.002, 0.006, D.rl * 0.6, acc, 0, D.rh * 0.15, -D.rl * 0.1);
  const bz0 = -D.rl / 2;
  cyl(0.013, D.bl + 0.02, mid, 0, 0.012, bz0 - D.bl / 2);
  if (model !== 'pistol') box(D.rw * 0.9, D.rh * 0.8, Math.min(D.bl, 0.18), mid, 0, 0.002, bz0 - Math.min(D.bl, 0.18) / 2);
  box(0.035, 0.1, 0.045, dark, 0, -D.rh / 2 - 0.045, D.rl / 2 - 0.07, 0.25);
  if (D.mag) box(D.mag[0], D.mag[1], D.mag[2], mid, 0, -D.rh / 2 - D.mag[1] / 2 + 0.01, -0.04, -0.12);
  if (D.stock) box(0.04, 0.06, 0.12, dark, 0, -0.035, D.rl / 2 + 0.06);
  const sightZ = -0.02, sightY = D.sightY;
  if (model === 'sniper') {
    cyl(0.022, 0.2, dark, 0, sightY, sightZ);
    box(0.02, sightY - D.rh / 2, 0.03, dark, 0, D.rh / 2 + (sightY - D.rh / 2) / 2, sightZ);
  } else {
    // Two thin legs hold the sight so the area under the dot stays visible.
    const R = 0.024, legTop = sightY - R * 0.7, legH = legTop - D.rh / 2;
    for (const sx of [-1, 1]) box(0.004, legH, 0.03, dark, sx * R * 0.72, D.rh / 2 + legH / 2, sightZ);
    box(0.05, 0.006, 0.04, dark, 0, D.rh / 2 + 0.003, sightZ);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.004, 8, 32), dark);
    ring.position.set(0, sightY, sightZ);
    g.add(ring);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(R - 0.001, 28), new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.07, depthWrite: false }));
    glass.position.set(0, sightY, sightZ + 0.001);
    g.add(glass);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0017, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
    dot.position.set(0, sightY, sightZ - 0.002);
    g.add(dot);
  }
  return { group: g, sightY, sightZ, muzzle: new THREE.Vector3(0, 0.012, bz0 - D.bl - 0.01) };
}

function disposeGroup(o) {
  o.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
    if (c.material && !c.isSprite) c.material.dispose();
  });
}

export class Weapon {
  constructor(game) {
    this.g = game;
    this.p = null;
    this.adsProgress = 0;
    this.adsHeld = false;
    this.fireHeld = false;
    this.ammo = 0;
    this.reloadT = 0;
    this.nextShot = 0;
    this.lastShot = -10;
    this.shotIndex = 0;
    this.bloom = 0;
    this.pending = { p: 0, y: 0 };
    this.vmKick = 0;
    this.flashT = 0;
    this.sway = { x: 0, y: 0 };
    this.lastYaw = 0;
    this.lastPitch = 0;
    this.bob = 0;
    this.scoped = false;
    this.vm = new THREE.Group();
    game.vmScene.add(this.vm);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.flash.scale.set(0.13, 0.13, 0.13);
    this.flash.visible = false;
    this.gun = null;
    this.model = '';
    this.pattern = [];
    this._dir = new THREE.Vector3();
    this._r = new THREE.Vector3();
    this._u = new THREE.Vector3();
  }

  equip(p) {
    this.p = p;
    this.ammo = p.wMag;
    this.reloadT = 0;
    this.shotIndex = 0;
    this.bloom = 0;
    this.pending.p = this.pending.y = 0;
    this.nextShot = 0;
    this.lastShot = -10;
    if (this.model !== p.wModel) {
      if (this.gun) { this.gun.group.remove(this.flash); this.vm.remove(this.gun.group); disposeGroup(this.gun.group); }
      this.gun = buildGun(p.wModel);
      this.vm.add(this.gun.group);
      this.gun.group.add(this.flash);
      this.flash.position.copy(this.gun.muzzle);
      this.model = p.wModel;
    }
    this.pattern = [];
    for (let i = 0; i < 80; i++) {
      const v = p.wRecoilV * (i < 9 ? 1 : 0.3);
      const h = p.wRecoilBias + (i < 4 ? 0 : p.wRecoilH * 1.7 * Math.sin((i - 4) * 0.42));
      this.pattern.push({ v, h });
    }
  }

  get interval() { return 60 / Math.max(1, this.p.wRpm); }

  setFire(down) {
    this.fireHeld = down;
    if (down) this.tryFire(true);
  }

  startReload() {
    const p = this.p;
    if (!p || p.beam || this.reloadT > 0 || this.ammo >= p.wMag || this.g.settings.infiniteAmmo) return;
    this.reloadT = p.wReload;
    this.g.sfx.reload();
  }

  tryFire(press) {
    const g = this.g, p = this.p;
    if (g.state !== 'playing' || p.beam || this.reloadT > 0) return false;
    if (!press && !p.wAuto) return false;
    if (g.time + 1e-4 < this.nextShot) return false;
    if (this.ammo <= 0 && !g.settings.infiniteAmmo) {
      if (press) g.sfx.empty();
      this.startReload();
      return false;
    }
    const iv = this.interval;
    this.nextShot = g.time - this.nextShot > iv ? g.time + iv : this.nextShot + iv;
    this.fire();
    return true;
  }

  kick(i) {
    const p = this.p;
    let mult = i === 0 ? p.wFirstShot : 1;
    if (p.wRamp > 0) mult *= lerp(0.6, 1, Math.min(1, i / p.wRamp));
    if (p.wPattern === 'fixed') {
      const e = this.pattern[Math.min(i, this.pattern.length - 1)];
      return { v: e.v * mult, h: e.h * mult };
    }
    if (p.wPattern === 'polar') {
      // Fixed kick size; direction = base angle off vertical (negative = left) plus a random share of the spread.
      const a = (p.wPolarAngle + rand(-0.5, 0.5) * p.wPolarVar) * DEG;
      return { v: p.wRecoilV * mult * Math.cos(a), h: p.wRecoilV * mult * Math.sin(a) };
    }
    return { v: p.wRecoilV * mult * rand(0.85, 1.15), h: (p.wRecoilBias + rand(-1, 1) * p.wRecoilH) * mult };
  }

  fire() {
    const g = this.g, p = this.p, s = g.settings;
    if (!s.infiniteAmmo) this.ammo--;
    this.shotIndex = g.time - this.lastShot > this.interval * 1.6 + 0.06 ? 0 : this.shotIndex + 1;
    this.lastShot = g.time;

    const dir = g.aimDir(this._dir);
    const spread = s.spreadEnabled ? (lerp(p.wSpreadHip, p.wSpreadAds, this.adsProgress) + this.bloom) * DEG : 0;
    if (spread > 0) {
      this._r.set(0, 1, 0).cross(dir).normalize();
      this._u.copy(dir).cross(this._r).normalize();
      const r = Math.tan(spread * Math.sqrt(Math.random())), th = Math.random() * Math.PI * 2;
      dir.addScaledVector(this._r, Math.cos(th) * r).addScaledVector(this._u, Math.sin(th) * r).normalize();
    }
    g.fireShot(dir, p);

    if (s.recoilEnabled) {
      const k = this.kick(this.shotIndex);
      const pad = g.lastInput === 'gamepad' ? 1 - s.padRecoilReduction : 1;
      const m = lerp(1, p.wAdsRecoil, this.adsProgress) * s.recoilScale * pad;
      this.pending.p += k.v * m;
      this.pending.y += k.h * m;
    }
    this.bloom = Math.min(this.bloom + p.wBloom, p.wBloom * 8);
    const vk = p.wVisualKick * s.shakeScale;
    if (vk > 0) {
      g.shake.pitch += vk * DEG * rand(0.6, 1);
      g.shake.yaw += vk * DEG * rand(-0.35, 0.35);
    }
    this.vmKick = Math.min(1.5, this.vmKick + 1);
    this.flashT = 0.045;
    g.sfx.shot(p.wSound);
    g.rumble(0.035, Math.min(0.7, 0.12 + p.wRecoilV * 0.25), 0.35);
    if (this.ammo <= 0 && !s.infiniteAmmo) this.startReload();
  }

  update(dt, live) {
    const g = this.g, s = g.settings, p = this.p;
    const want = this.adsHeld && s.adsEnabled ? 1 : 0;
    const rate = s.adsTime > 0.001 ? dt / s.adsTime : 1;
    this.adsProgress = want ? Math.min(1, this.adsProgress + rate) : Math.max(0, this.adsProgress - rate);
    if (!live) return;

    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { this.reloadT = 0; this.ammo = p.wMag; g.sfx.reloadDone(); }
    }
    if (this.fireHeld && p.wAuto && !p.beam) {
      let n = 0;
      while (n < 8 && this.tryFire(false)) n++;
    }

    // Kick is applied smoothly over ~wKickTime. Without recovery it moves your real aim (you pull down);
    // with recovery it goes into an offset that drifts back to zero after you stop firing.
    const tau = Math.max(0.004, p.wKickTime / 1000 / 3);
    const k = 1 - Math.exp(-dt / tau);
    const ap = this.pending.p * k, ay = this.pending.y * k;
    this.pending.p -= ap;
    this.pending.y -= ay;
    if (p.wRecovery) {
      g.recoil.pitch += ap * DEG;
      g.recoil.yaw -= ay * DEG;
    } else {
      g.player.pitch = clamp(g.player.pitch + ap * DEG, -89 * DEG, 89 * DEG);
      g.player.yaw -= ay * DEG;
    }
    if (!p.wRecovery || g.time - this.lastShot > p.wRecoveryDelay / 1000) {
      const r = Math.exp(-dt * (p.wRecovery ? p.wRecoverySpeed : 10));
      g.recoil.pitch *= r;
      g.recoil.yaw *= r;
    }
    this.bloom *= Math.exp(-dt * 5);
  }

  updateViewmodel(dt) {
    const g = this.g, s = g.settings, p = this.p;
    if (!this.gun) return;
    const e = easeInOut(this.adsProgress);
    let x = lerp(HIP.x, 0, e), y = lerp(HIP.y, -this.gun.sightY, e), z = lerp(HIP.z, -ADS_DIST - this.gun.sightZ, e);

    const dYaw = wrapAngle(g.player.yaw - this.lastYaw), dPitch = g.player.pitch - this.lastPitch;
    this.lastYaw = g.player.yaw;
    this.lastPitch = g.player.pitch;
    const sw = 1 - 0.85 * e, kS = 1 - Math.exp(-dt * 12), idt = 1 / Math.max(dt, 1e-3);
    this.sway.x = lerp(this.sway.x, clamp(dYaw * idt * 0.004, -0.03, 0.03), kS);
    this.sway.y = lerp(this.sway.y, clamp(-dPitch * idt * 0.004, -0.03, 0.03), kS);
    x += this.sway.x * sw;
    y += this.sway.y * sw;

    const spd = Math.hypot(g.player.vel.x, g.player.vel.z);
    this.bob += dt * spd * 1.7;
    const bobA = Math.min(1, spd / 5) * 0.008 * sw;
    x += Math.sin(this.bob) * bobA;
    y += Math.abs(Math.cos(this.bob)) * bobA;

    this.vmKick = Math.max(0, this.vmKick - dt * 10);
    z += this.vmKick * 0.035 * (1 - 0.5 * e);
    let rx = this.vmKick * 0.07 * (1 - 0.6 * e);
    if (this.reloadT > 0) {
      const k = Math.sin(Math.PI * (1 - this.reloadT / p.wReload));
      y -= 0.08 * k;
      rx -= 0.7 * k;
    }
    this.vm.position.set(x, y, z);
    this.vm.rotation.set(rx, 0, 0);
    this.flashT -= dt;
    this.flash.visible = this.flashT > 0 && !p.beam;
    if (this.flash.visible) this.flash.material.rotation = Math.random() * Math.PI;
    this.scoped = !!p.wScope && this.adsProgress > 0.85;
    this.vm.visible = s.showViewmodel && !this.scoped;
  }

  // Approximate muzzle position in world space (for tracers / the beam).
  muzzleWorld(out) {
    const cam = this.g.camera, e = easeInOut(this.adsProgress);
    return out.set(lerp(0.17, 0, e), lerp(-0.15, -0.05, e), -0.7).applyQuaternion(cam.quaternion).add(cam.position);
  }
}
