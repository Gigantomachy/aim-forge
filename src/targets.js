import * as THREE from 'three';
import { raySphere, rayCapsule, rand, clamp, easeOut } from './util.js';
import { ARENA } from './world.js';

const WHITE = new THREE.Color(1, 1, 1);
let SPHERE_GEO = null;

// ---- Bot body ----
// Metres at bot size 1.0, measured from the feet, bot facing -Z (+X is its right). About 1.83 m tall with
// the helmet and 0.6 m across the shoulders, roughly a CoD / Battlefield soldier. Every part is drawn AND
// used as a hitbox: [zone, ax, ay, az, bx, by, bz, radius]. A part whose two ends match is a sphere.
const PARTS = [
  ['body', 0, 0.98, 0, 0, 1.36, 0, 0.22], // torso
  ['body', -0.21, 1.45, 0, 0.21, 1.45, 0, 0.1], // shoulders
  ['body', -0.11, 0.86, 0, -0.12, 0.1, 0.02, 0.1], // legs
  ['body', 0.11, 0.86, 0, 0.12, 0.1, -0.02, 0.1],
  ['body', -0.29, 1.43, 0, -0.13, 1.15, -0.32, 0.07], // arms, reaching forward to the rifle
  ['body', 0.29, 1.43, 0, 0.08, 1.2, -0.38, 0.07],
  ['head', 0, 1.68, 0, 0, 1.68, 0, 0.125], // head
];
const CHEST_Y = 1.2, HEAD_Y = 1.68, BAR_Y = 2.05;
let PART_GEO = null, GEAR_GEO = null;

function botGeometry() {
  if (PART_GEO) return;
  const up = new THREE.Vector3(0, 1, 0);
  PART_GEO = PARTS.map(([, ax, ay, az, bx, by, bz, r]) => {
    const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), len = a.distanceTo(b);
    const geo = len < 1e-6 ? new THREE.SphereGeometry(r, 22, 16) : new THREE.CapsuleGeometry(r, len, 6, 16);
    if (len >= 1e-6) geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
    geo.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    return geo;
  });
  // Visual-only gear (no hitbox): helmet dome, visor, plate carrier, rifle.
  GEAR_GEO = {
    helmet: new THREE.SphereGeometry(0.138, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    visor: new THREE.BoxGeometry(0.19, 0.055, 0.05),
    vest: new THREE.BoxGeometry(0.48, 0.44, 0.34),
    rifle: new THREE.BoxGeometry(0.06, 0.09, 0.62),
  };
}

class BaseTarget {
  constructor(game, color) {
    this.g = game;
    this.alive = true;
    this.hp = this.maxHp = 1;
    this.invulnerable = false;
    this.spawnTime = game.time;
    this.firstHitTime = null;
    this.firstOnTarget = null;
    this.flash = 0;
    this.highlight = false;
    this.spawnAnim = 0;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.baseColor = new THREE.Color(color);
    this.mat = new THREE.MeshStandardMaterial({ color: this.baseColor, emissive: this.baseColor.clone(), emissiveIntensity: 0.25, roughness: 0.45, metalness: 0.05 });
  }

  damage(amount) {
    if (!this.alive) return false;
    if (this.firstHitTime === null) this.firstHitTime = this.g.time;
    this.flash = 1;
    if (this.invulnerable) return false;
    this.hp -= amount;
    if (this.hp <= 1e-6) { this.hp = 0; this.alive = false; return true; }
    return false;
  }

  updateMaterial(dt) {
    this.flash = Math.max(0, this.flash - dt * 8);
    this.mat.emissive.copy(this.baseColor).lerp(WHITE, this.flash * 0.85);
    this.mat.emissiveIntensity = 0.22 + (this.highlight ? 0.6 : 0) + this.flash * 0.9;
    this.highlight = false;
    this.spawnAnim = Math.min(1, this.spawnAnim + dt / 0.09);
  }

  dispose() { this.mat.dispose(); }
}

export class SphereTarget extends BaseTarget {
  constructor(game, { radius = 0.4, hp = 1, color, pos, invulnerable = false, mover = null } = {}) {
    super(game, color ?? game.settings.targetColor);
    if (!SPHERE_GEO) SPHERE_GEO = new THREE.SphereGeometry(1, 32, 20);
    this.kind = 'sphere';
    this.radius = radius;
    this.assistRadius = radius;
    this.hp = this.maxHp = hp;
    this.invulnerable = invulnerable;
    this.mover = mover;
    if (pos) this.pos.copy(pos);
    this.mesh = new THREE.Mesh(SPHERE_GEO, this.mat);
    this.mesh.position.copy(this.pos);
    this.mesh.scale.setScalar(radius * 0.4);
  }
  aimPoint(_pref, out) { return out.copy(this.pos); }
  centerPos(out) { return out.copy(this.pos); }
  intersect(o, d) {
    const t = raySphere(o, d, this.pos, this.radius);
    return t > 0 ? { t, zone: 'body' } : null;
  }
  update(dt) {
    if (this.mover && dt > 0) this.mover(this, dt);
    this.updateMaterial(dt);
    this.mesh.scale.setScalar(this.radius * (0.4 + 0.6 * easeOut(this.spawnAnim)));
    this.mesh.position.copy(this.pos);
  }
}

// Soldier-shaped bot. AI: 'strafe' (ADAD around an anchor), 'roam', 'static'.
export class Humanoid extends BaseTarget {
  constructor(game, { pos, hp = 100, color, ai = 'strafe', anchor, range = 6, speed = [4, 6], switchT = [0.25, 0.9], jumpChance = 0, invulnerable = false } = {}) {
    super(game, color ?? game.settings.botColor);
    this.kind = 'bot';
    this.hp = this.maxHp = hp;
    this.invulnerable = invulnerable;
    this.pos.copy(pos);
    this.anchor = (anchor ?? pos).clone();
    Object.assign(this, { ai, range, speedR: speed, switchT, jumpChance });
    this.dir = Math.random() < 0.5 ? -1 : 1;
    this.timer = rand(...switchT);
    this.speed = rand(...speed);
    this.vy = 0;
    this.waypoint = null;
    this.wait = 0;

    botGeometry();
    const grp = new THREE.Group();
    for (const geo of PART_GEO) grp.add(new THREE.Mesh(geo, this.mat));
    this.gearMat = new THREE.MeshStandardMaterial({ color: this.baseColor.clone().multiplyScalar(0.5), roughness: 0.75 });
    this.darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.6, metalness: 0.3 });
    const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; grp.add(m); };
    add(GEAR_GEO.helmet, this.gearMat, 0, HEAD_Y + 0.01, 0);
    add(GEAR_GEO.visor, this.darkMat, 0, HEAD_Y, -0.115);
    add(GEAR_GEO.vest, this.gearMat, 0, 1.22, 0);
    add(GEAR_GEO.rifle, this.darkMat, 0.02, 1.2, -0.44, 0.08);
    this.mesh = grp;

    this.hb = PARTS.map(([zone, ax, ay, az, bx, by, bz]) => ({ zone, sphere: ax === bx && ay === by && az === bz, a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 }));
    this.scale = 1;
    this.facing = 0;
    this.refreshBody();
  }

  // Size, facing and world-space hitboxes for the current position.
  refreshBody() {
    this.scale = this.g.settings.botScale || 1;
    this.assistRadius = 0.45 * this.scale;
    const p = this.g.player.pos;
    this.facing = Math.atan2(-(p.x - this.pos.x), -(p.z - this.pos.z));
    const s = this.scale, c = Math.cos(this.facing), sn = Math.sin(this.facing), o = this.pos;
    const set = (v, x, y, z) => v.set(o.x + (x * c + z * sn) * s, o.y + y * s, o.z + (-x * sn + z * c) * s);
    PARTS.forEach((pt, i) => {
      const h = this.hb[i];
      set(h.a, pt[1], pt[2], pt[3]);
      set(h.b, pt[4], pt[5], pt[6]);
      h.r = pt[7] * s;
    });
  }

  aimPoint(pref, out) { return out.set(this.pos.x, this.pos.y + (pref === 'head' ? HEAD_Y : CHEST_Y) * this.scale, this.pos.z); }
  centerPos(out) { return out.set(this.pos.x, this.pos.y + 1.0 * this.scale, this.pos.z); }
  headPos(out) { return out.set(this.pos.x, this.pos.y + HEAD_Y * this.scale, this.pos.z); }
  barY() { return this.pos.y + BAR_Y * this.scale; }

  intersect(o, d) {
    let tb = -1, th = -1;
    for (const h of this.hb) {
      const t = h.sphere ? raySphere(o, d, h.a, h.r) : rayCapsule(o, d, h.a, h.b, h.r);
      if (t <= 0) continue;
      if (h.zone === 'head') { if (th < 0 || t < th) th = t; }
      else if (tb < 0 || t < tb) tb = t;
    }
    // A shot that clips the shoulders right below the head still counts as a headshot.
    if (th > 0 && (tb < 0 || th <= tb + 0.05)) return { t: th, zone: 'head' };
    if (tb > 0) return { t: tb, zone: 'body' };
    return null;
  }

  update(dt) {
    const p = this.g.player.pos;
    const tx = p.x - this.pos.x, tz = p.z - this.pos.z;
    const tl = Math.hypot(tx, tz) || 1;
    let wx = 0, wz = 0;
    if (dt > 0 && this.ai === 'strafe') {
      this.timer -= dt;
      if (this.timer <= 0) {
        if (Math.random() < 0.8) this.dir = -this.dir;
        this.timer = rand(...this.switchT);
        this.speed = rand(...this.speedR);
        if (this.pos.y <= 0.001 && Math.random() < this.jumpChance) this.vy = 4.6;
      }
      const ax = -tz / tl, az = tx / tl; // strafe axis: perpendicular to the line to the player
      const off = (this.pos.x - this.anchor.x) * ax + (this.pos.z - this.anchor.z) * az;
      if (off > this.range && this.dir > 0) { this.dir = -1; this.timer = rand(...this.switchT); }
      if (off < -this.range && this.dir < 0) { this.dir = 1; this.timer = rand(...this.switchT); }
      wx = ax * this.dir * this.speed;
      wz = az * this.dir * this.speed;
    } else if (dt > 0 && this.ai === 'roam') {
      if (this.wait > 0) this.wait -= dt;
      else {
        if (!this.waypoint || Math.hypot(this.waypoint.x - this.pos.x, this.waypoint.z - this.pos.z) < 1) {
          this.waypoint = new THREE.Vector3(rand(ARENA.minX + 3, ARENA.maxX - 3), 0, rand(ARENA.minZ + 3, ARENA.maxZ - 3));
          this.speed = rand(...this.speedR);
          if (Math.random() < 0.3) this.wait = rand(0.2, 1.0);
        }
        const dx = this.waypoint.x - this.pos.x, dz = this.waypoint.z - this.pos.z, l = Math.hypot(dx, dz) || 1;
        wx = (dx / l) * this.speed;
        wz = (dz / l) * this.speed;
      }
    }
    if (dt > 0) {
      const acc = 32 * dt;
      this.vel.x += clamp(wx - this.vel.x, -acc, acc);
      this.vel.z += clamp(wz - this.vel.z, -acc, acc);
      this.pos.x = clamp(this.pos.x + this.vel.x * dt, ARENA.minX + 1, ARENA.maxX - 1);
      this.pos.z = clamp(this.pos.z + this.vel.z * dt, ARENA.minZ + 1, ARENA.maxZ - 1);
      if (this.vy !== 0 || this.pos.y > 0) {
        this.vy -= 14 * dt;
        this.pos.y += this.vy * dt;
        if (this.pos.y <= 0) { this.pos.y = 0; this.vy = 0; }
      }
    }
    this.refreshBody();
    this.updateMaterial(dt);
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.facing;
    this.mesh.scale.setScalar(this.scale * (0.6 + 0.4 * easeOut(this.spawnAnim)));
  }

  dispose() { super.dispose(); this.gearMat.dispose(); this.darkMat.dispose(); }
}
