import * as THREE from 'three';

export const ARENA = { minX: -30, maxX: 30, minY: 0, maxY: 14, minZ: -30, maxZ: 30 };

function gridTexture(base, line, major, cells = 4) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = base;
  x.fillRect(0, 0, 512, 512);
  x.strokeStyle = line;
  x.lineWidth = 2;
  x.beginPath();
  for (let i = 1; i < cells; i++) {
    const p = (i * 512) / cells;
    x.moveTo(p, 0); x.lineTo(p, 512);
    x.moveTo(0, p); x.lineTo(512, p);
  }
  x.stroke();
  x.strokeStyle = major;
  x.lineWidth = 5;
  x.strokeRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const Z = new THREE.Vector3(0, 0, 1);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.solids = [];
    const aniso = renderer.capabilities.getMaxAnisotropy();

    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a1d26, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 1.7);
    sun.position.set(10, 20, 15);
    scene.add(sun);

    const W = ARENA.maxX - ARENA.minX, D = ARENA.maxZ - ARENA.minZ, H = ARENA.maxY - ARENA.minY;
    const cx = (ARENA.minX + ARENA.maxX) / 2, cz = (ARENA.minZ + ARENA.maxZ) / 2;

    const floorTex = gridTexture('#1a1e2a', '#252a39', '#33405e');
    floorTex.repeat.set(W / 4, D / 4);
    floorTex.anisotropy = aniso;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0, cz);
    scene.add(floor);

    const wallBase = gridTexture('#222738', '#2b3144', '#3a4562');
    const wall = (w, rot, x, z) => {
      const t = wallBase.clone();
      t.needsUpdate = true;
      t.repeat.set(w / 4, H / 4);
      t.anisotropy = aniso;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
      m.rotation.y = rot;
      m.position.set(x, H / 2, z);
      scene.add(m);
    };
    wall(W, 0, cx, ARENA.minZ);
    wall(W, Math.PI, cx, ARENA.maxZ);
    wall(D, Math.PI / 2, ARENA.minX, cz);
    wall(D, -Math.PI / 2, ARENA.maxX, cz);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ color: 0x131826 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(cx, ARENA.maxY, cz);
    scene.add(ceil);

    // Glowing base strips along the walls.
    const stripMat = new THREE.MeshBasicMaterial({ color: 0x2f6bff });
    const strip = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), stripMat); m.position.set(x, 0.03, z); scene.add(m); };
    strip(W, 0.08, cx, ARENA.minZ + 0.04);
    strip(W, 0.08, cx, ARENA.maxZ - 0.04);
    strip(0.08, D, ARENA.minX + 0.04, cz);
    strip(0.08, D, ARENA.maxX - 0.04, cz);

    // Bullet-hole decals (instanced ring buffer).
    this.decalN = 600;
    this.decals = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 12),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      this.decalN,
    );
    this.decals.frustumCulled = false;
    this.decalGroup = new Array(this.decalN).fill(null);
    const col = new THREE.Color();
    for (let i = 0; i < this.decalN; i++) { this.decals.setMatrixAt(i, ZERO); this.decals.setColorAt(i, col); }
    this.decalIdx = 0;
    scene.add(this.decals);

    // Particles (instanced cubes).
    this.pN = 320;
    this.parts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), this.pN);
    this.parts.frustumCulled = false;
    this.pPos = new Float32Array(this.pN * 3);
    this.pVel = new Float32Array(this.pN * 3);
    this.pLife = new Float32Array(this.pN);
    this.pMax = new Float32Array(this.pN).fill(1);
    this.pSize = new Float32Array(this.pN);
    for (let i = 0; i < this.pN; i++) { this.parts.setMatrixAt(i, ZERO); this.parts.setColorAt(i, col); }
    this.pIdx = 0;
    scene.add(this.parts);

    // Tracers + beam.
    const tracerGeo = new THREE.BoxGeometry(1, 1, 1);
    tracerGeo.translate(0, 0, 0.5);
    this.tracers = [];
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false;
      m.life = 0;
      scene.add(m);
      this.tracers.push(m);
    }
    this.tracerIdx = 0;
    this.beam = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0x6ff7ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.beam.visible = false;
    scene.add(this.beam);

    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
  }

  // Ray against the inside of the arena box and any extra solids.
  intersect(o, d) {
    let t = Infinity, nx = 0, ny = 0, nz = 0;
    const test = (num, den, x, y, z) => { const tt = num / den; if (tt > 0 && tt < t) { t = tt; nx = x; ny = y; nz = z; } };
    if (d.x > 1e-9) test(ARENA.maxX - o.x, d.x, -1, 0, 0); else if (d.x < -1e-9) test(ARENA.minX - o.x, d.x, 1, 0, 0);
    if (d.y > 1e-9) test(ARENA.maxY - o.y, d.y, 0, -1, 0); else if (d.y < -1e-9) test(ARENA.minY - o.y, d.y, 0, 1, 0);
    if (d.z > 1e-9) test(ARENA.maxZ - o.z, d.z, 0, 0, -1); else if (d.z < -1e-9) test(ARENA.minZ - o.z, d.z, 0, 0, 1);
    let best = t < Infinity ? { t, normal: new THREE.Vector3(nx, ny, nz) } : null;
    for (const s of this.solids) {
      const h = s.intersect(o, d);
      if (h && (!best || h.t < best.t)) best = h;
    }
    return best;
  }

  addDecal(p, n, color, size = 0.03, group = null) {
    const i = this.decalIdx;
    this.decalIdx = (i + 1) % this.decalN;
    this._q.setFromUnitVectors(Z, n);
    this._v.copy(p).addScaledVector(n, 0.006);
    this._s.set(size, size, size);
    this._m.compose(this._v, this._q, this._s);
    this.decals.setMatrixAt(i, this._m);
    this.decals.setColorAt(i, this._c.set(color));
    this.decalGroup[i] = group;
    this.decals.instanceMatrix.needsUpdate = true;
    this.decals.instanceColor.needsUpdate = true;
  }

  clearDecals(group) {
    for (let i = 0; i < this.decalN; i++) {
      if (group === undefined || this.decalGroup[i] === group) { this.decals.setMatrixAt(i, ZERO); this.decalGroup[i] = null; }
    }
    this.decals.instanceMatrix.needsUpdate = true;
  }

  burst(p, color, count = 14, speed = 4, size = 0.06, life = 0.5) {
    this._c.set(color);
    for (let k = 0; k < count; k++) {
      const i = this.pIdx;
      this.pIdx = (i + 1) % this.pN;
      this.pPos[i * 3] = p.x; this.pPos[i * 3 + 1] = p.y; this.pPos[i * 3 + 2] = p.z;
      const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1), sp = speed * (0.4 + Math.random() * 0.8);
      this.pVel[i * 3] = Math.sin(b) * Math.cos(a) * sp;
      this.pVel[i * 3 + 1] = Math.cos(b) * sp + speed * 0.3;
      this.pVel[i * 3 + 2] = Math.sin(b) * Math.sin(a) * sp;
      this.pLife[i] = this.pMax[i] = life * (0.6 + Math.random() * 0.6);
      this.pSize[i] = size;
      this.parts.setColorAt(i, this._c);
    }
    this.parts.instanceColor.needsUpdate = true;
  }

  addTracer(from, to) {
    const len = from.distanceTo(to);
    if (len < 1.5) return;
    const m = this.tracers[this.tracerIdx];
    this.tracerIdx = (this.tracerIdx + 1) % this.tracers.length;
    m.position.copy(from);
    m.lookAt(to);
    m.scale.set(0.012, 0.012, len);
    m.life = 0.06;
    m.visible = true;
    m.material.opacity = 0.9;
  }

  setBeam(on, from, to) {
    this.beam.visible = !!on;
    if (!on) return;
    this.beam.position.copy(from);
    this.beam.lookAt(to);
    this.beam.scale.set(0.01, 0.01, from.distanceTo(to));
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.pN; i++) {
      if (this.pLife[i] <= 0) continue;
      any = true;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) { this.parts.setMatrixAt(i, ZERO); continue; }
      const j = i * 3;
      this.pVel[j + 1] -= 12 * dt;
      this.pPos[j] += this.pVel[j] * dt; this.pPos[j + 1] += this.pVel[j + 1] * dt; this.pPos[j + 2] += this.pVel[j + 2] * dt;
      if (this.pPos[j + 1] < 0.03) { this.pPos[j + 1] = 0.03; this.pVel[j + 1] *= -0.3; this.pVel[j] *= 0.6; this.pVel[j + 2] *= 0.6; }
      const s = this.pSize[i] * (this.pLife[i] / this.pMax[i]);
      this._m.makeScale(s, s, s).setPosition(this.pPos[j], this.pPos[j + 1], this.pPos[j + 2]);
      this.parts.setMatrixAt(i, this._m);
    }
    if (any) this.parts.instanceMatrix.needsUpdate = true;
    for (const m of this.tracers) {
      if (!m.visible) continue;
      m.life -= dt;
      if (m.life <= 0) m.visible = false;
      else m.material.opacity = 0.9 * (m.life / 0.06);
    }
  }
}

// Flat board with rings, used by the Recoil Lab.
export class Board {
  constructor(scene, cx, cy, z, w, h) {
    Object.assign(this, { cx, cy, z, w, h });
    const c = document.createElement('canvas');
    c.width = 640; c.height = Math.round((640 * h) / w);
    const x = c.getContext('2d');
    x.fillStyle = '#d9dde6'; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = '#7d8597';
    const ppm = c.width / w;
    for (let r = 0.25; r <= 2; r += 0.25) {
      x.lineWidth = r % 1 === 0 ? 3 : 1.5;
      x.beginPath(); x.arc(c.width / 2, c.height / 2, r * ppm, 0, Math.PI * 2); x.stroke();
    }
    x.strokeStyle = '#4a5060'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(c.width / 2, 0); x.lineTo(c.width / 2, c.height); x.moveTo(0, c.height / 2); x.lineTo(c.width, c.height / 2); x.stroke();
    x.fillStyle = '#4a5060'; x.font = '20px sans-serif';
    for (let r = 0.5; r <= 2; r += 0.5) x.fillText(`${r} m`, c.width / 2 + r * ppm + 4, c.height / 2 - 6);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    this.mesh.position.set(cx, cy, z);
    scene.add(this.mesh);
    this.scene = scene;
    this.normal = new THREE.Vector3(0, 0, 1);
  }
  intersect(o, d) {
    if (d.z >= -1e-9) return null;
    const t = (this.z - o.z) / d.z;
    if (t <= 0) return null;
    const x = o.x + d.x * t, y = o.y + d.y * t;
    if (Math.abs(x - this.cx) > this.w / 2 || Math.abs(y - this.cy) > this.h / 2) return null;
    return { t, normal: this.normal, solid: this };
  }
  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.map.dispose();
    this.mesh.material.dispose();
  }
}
