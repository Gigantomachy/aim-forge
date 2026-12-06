import * as THREE from 'three';
import { raySphere, rayCapsule, rand, clamp, easeOut } from './util.js';
import { ARENA } from './world.js';

const WHITE = new THREE.Color(1, 1, 1);
let SPHERE_GEO = null;

// Humanoid hitbox (metres, relative to feet).
export const BOT = { headY: 1.62, headR: 0.13, capA: 0.36, capB: 1.28, capR: 0.27, chestY: 1.2 };
let CAPSULE_GEO = null, HEAD_GEO = null, VISOR_GEO = null;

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

// Capsule-body bot with a head hitbox. AI: 'strafe' (ADAD around an anchor), 'roam', 'static'.
export class Humanoid extends BaseTarget {
  constructor(game, { pos, hp = 100, color, ai = 'strafe', anchor, range = 6, speed = [4, 6], switchT = [0.25, 0.9], jumpChance = 0, invulnerable = false } = {}) {
    super(game, color ?? game.settings.botColor);
    this.kind = 'bot';
    this.hp = this.maxHp = hp;
    this.invulnerable = invulnerable;
    this.assistRadius = 0.45;
    this.pos.copy(pos);
    this.anchor = (anchor ?? pos).clone();
    Object.assign(this, { ai, range, speedR: speed, switchT, jumpChance });
    this.dir = Math.random() < 0.5 ? -1 : 1;
    this.timer = rand(...switchT);
    this.speed = rand(...speed);
    this.vy = 0;
    this.waypoint = null;
    this.wait = 0;

    if (!CAPSULE_GEO) {
      CAPSULE_GEO = new THREE.CapsuleGeometry(BOT.capR, BOT.capB - BOT.capA, 6, 16);
      HEAD_GEO = new THREE.SphereGeometry(BOT.headR, 24, 16);
      VISOR_GEO = new THREE.BoxGeometry(0.2, 0.06, 0.06);
    }
    const grp = new THREE.Group();
    const body = new THREE.Mesh(CAPSULE_GEO, this.mat);
    body.position.y = (BOT.capA + BOT.capB) / 2;
    grp.add(body);
    const head = new THREE.Mesh(HEAD_GEO, this.mat);
    head.position.y = BOT.headY;
    grp.add(head);
    this.visorMat = new THREE.MeshBasicMaterial({ color: 0x14161c });
    const visor = new THREE.Mesh(VISOR_GEO, this.visorMat);
    visor.position.set(0, BOT.headY + 0.015, -BOT.headR * 0.85);
    grp.add(visor);
    this.mesh = grp;
    this.mesh.position.copy(this.pos);
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._h = new THREE.Vector3();
  }

  aimPoint(pref, out) { return out.set(this.pos.x, this.pos.y + (pref === 'head' ? BOT.headY : BOT.chestY), this.pos.z); }
  centerPos(out) { return out.set(this.pos.x, this.pos.y + 1.0, this.pos.z); }
  headPos(out) { return out.set(this.pos.x, this.pos.y + BOT.headY, this.pos.z); }

  intersect(o, d) {
    this._h.set(this.pos.x, this.pos.y + BOT.headY, this.pos.z);
    const th = raySphere(o, d, this._h, BOT.headR);
    this._a.set(this.pos.x, this.pos.y + BOT.capA, this.pos.z);
    this._b.set(this.pos.x, this.pos.y + BOT.capB, this.pos.z);
    const tb = rayCapsule(o, d, this._a, this._b, BOT.capR);
    if (th > 0 && (tb < 0 || th <= tb + 0.05)) return { t: th, zone: 'head' };
    if (tb > 0) return { t: tb, zone: 'body' };
    return null;
  }

  update(dt) {
    const p = this.g.player.pos;
    const tx = p.x - this.pos.x, tz = p.z - this.pos.z;
    const tl = Math.hypot(tx, tz) || 1;
    this.mesh.rotation.y = Math.atan2(-tx, -tz);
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
    this.updateMaterial(dt);
    this.mesh.position.copy(this.pos);
    const s = 0.6 + 0.4 * easeOut(this.spawnAnim);
    this.mesh.scale.set(s, s, s);
  }

  dispose() { super.dispose(); this.visorMat.dispose(); }
}
