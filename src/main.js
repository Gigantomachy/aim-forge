import * as THREE from 'three';
import { loadSettings, saveSettings, applySetting, resolveWeapon, mouseDegPerCount, DEFAULTS, WEAPON_KEYS } from './settings.js';
import { Input, stickLook } from './input.js';
import { World, ARENA } from './world.js';
import { Weapon } from './weapon.js';
import { AimAssist } from './aimassist.js';
import { Hud } from './hud.js';
import { UI } from './ui.js';
import { Sfx } from './audio.js';
import { MODES, modeOpts, optSig } from './modes.js';
import { recordRun, addRun } from './stats.js';
import { DEG, clamp, lerp, dirFromAngles, easeInOut } from './util.js';

const BEAM_HITS_PER_SEC = 6;
const EYE = 1.7;

class Game {
  constructor() {
    this.settings = loadSettings();
    const s = this.settings;
    this.canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0e16);
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.03, 400);
    this.camera.rotation.order = 'YXZ';
    this.vmScene = new THREE.Scene();
    this.vmCamera = new THREE.PerspectiveCamera(s.viewmodelFov, 1, 0.01, 10);
    this.vmScene.add(new THREE.HemisphereLight(0xe8eeff, 0x202430, 2.2));
    const vl = new THREE.DirectionalLight(0xffffff, 1.5);
    vl.position.set(1, 2, 1);
    this.vmScene.add(vl);

    this.world = new World(this.scene, this.renderer);
    this.player = { pos: new THREE.Vector3(0, EYE, 14), yaw: 0, pitch: 0, vel: new THREE.Vector3() };
    this.recoil = { pitch: 0, yaw: 0 };
    this.shake = { pitch: 0, yaw: 0 };
    this.targets = [];
    this.time = 0;
    this.duration = Infinity;
    this.state = 'menu';
    this.lastInput = 'mouse';
    this.inputActive = false;
    this.mouseMovedAt = 0;
    this.mouseSwitchAcc = 0;
    this.mouseSwitchT = 0;
    this.padLook = { boostT: 0 };
    this.padMove = { x: 0, y: 0 };
    this.onTargetNow = false;
    this.beamTick = 0;
    this.curVfov = 1;
    this.hipVfov = 1;
    this.fps = 0;
    this.fpsAcc = 0;
    this.fpsN = 0;
    this._dir = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();

    this.sfx = new Sfx();
    this.sfx.setVolume(s.volume, s.hitVolume);
    this.input = new Input(this, this.canvas);
    this.weapon = new Weapon(this);
    this.aa = new AimAssist(this);
    this.hud = new Hud(this);
    this.modeDef = MODES.find((m) => m.id === s.lastMode) || MODES[0];
    this.mode = null;
    this.stats = this.freshStats();
    this.weapon.equip(resolveWeapon(s, null));
    this.ui = new UI(this);

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    this.ui.showMenu();
  }

  freshStats() {
    return { shots: 0, hits: 0, headshots: 0, kills: 0, onTarget: 0, trackTime: 0, ttk: [], reaction: [], padTime: 0, mouseTime: 0, aaTime: 0, botKills: 0 };
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(3, (window.devicePixelRatio || 1) * this.settings.renderScale));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = this.vmCamera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vmCamera.updateProjectionMatrix();
    this.hud.resize();
  }

  // ---------- settings ----------
  setSetting(key, v) {
    const s = this.settings;
    applySetting(s, key, v);
    saveSettings(s);
    if (key === 'renderScale') this.resize();
    if (key === 'volume' || key === 'hitVolume') this.sfx.setVolume(s.volume, s.hitVolume);
    if (key === 'useModeWeapons' || key === 'weaponPreset' || WEAPON_KEYS.includes(key)) this.weaponDirty = true;
    if (key === 'adsEnabled' && !v) this.weapon.adsHeld = false;
  }

  resetTab(tab) {
    if (!tab) return;
    const keys = tab.items.filter((i) => i.key).map((i) => i.key);
    if (tab.id === 'weapon') keys.push(...WEAPON_KEYS);
    for (const k of keys) if (k in DEFAULTS) this.settings[k] = DEFAULTS[k];
    saveSettings(this.settings);
    this.weaponDirty = true;
    this.resize();
    this.sfx.setVolume(this.settings.volume, this.settings.hitVolume);
  }

  // Last input wins: switching device drops whatever the other one was holding.
  setInput(kind) {
    if (this.lastInput === kind) return;
    this.lastInput = kind;
    this.weapon.fireHeld = false;
    this.weapon.adsHeld = false;
    this.padMove.x = this.padMove.y = 0;
    this.padLook.boostT = 0;
    this.mouseSwitchAcc = 0;
  }

  setModeOpt(id, key, value) {
    const all = { ...this.settings.modeOpts };
    all[id] = { ...(all[id] || {}), [key]: value };
    this.setSetting('modeOpts', all);
  }

  // ---------- helpers ----------
  isPlaying() { return this.state === 'playing' || this.state === 'countdown'; }

  aimDir(out) { return dirFromAngles(this.player.yaw + this.recoil.yaw, this.player.pitch + this.recoil.pitch, out); }

  computeHipVfov() {
    const s = this.settings, f = s.fov * DEG;
    return s.fovType === 'horizontal' ? 2 * Math.atan(Math.tan(f / 2) / this.camera.aspect) : f;
  }

  adsSens(mult) {
    const p = this.weapon.adsProgress;
    if (p <= 0) return 1;
    const f = this.settings.adsSensScaling === 'focal' ? Math.tan(this.curVfov / 2) / Math.tan(this.hipVfov / 2) : 1;
    return f * lerp(1, mult, p);
  }

  addTarget(t) { this.targets.push(t); this.scene.add(t.mesh); }

  removeTarget(t) {
    const i = this.targets.indexOf(t);
    if (i >= 0) this.targets.splice(i, 1);
    this.scene.remove(t.mesh);
    t.dispose();
  }

  rumble(dur, strong, weak) {
    if (!this.settings.padRumble || this.lastInput !== 'gamepad') return;
    const va = this.input.pad?.raw?.vibrationActuator;
    if (!va || !va.playEffect) return;
    const now = performance.now();
    if (now - (this.lastRumble || 0) < 30) return;
    this.lastRumble = now;
    try {
      const p = va.playEffect('dual-rumble', { startDelay: 0, duration: dur * 1000, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) });
      if (p && p.catch) p.catch(() => {});
    } catch { /* unsupported */ }
  }

  trace(o, d, targetsOnly) {
    let best = { t: Infinity, target: null, zone: null, normal: null, point: null };
    for (const t of this.targets) {
      if (!t.alive) continue;
      const r = t.intersect(o, d);
      if (r && r.t < best.t) best = { t: r.t, target: t, zone: r.zone, normal: null, point: null };
    }
    if (!targetsOnly) {
      const w = this.world.intersect(o, d);
      if (w && w.t < best.t) best = { t: w.t, target: null, zone: null, normal: w.normal, point: null };
    }
    if (best.t < Infinity) best.point = new THREE.Vector3().copy(o).addScaledVector(d, best.t);
    return best;
  }

  // ---------- shooting ----------
  fireShot(dir, w) {
    const s = this.settings, st = this.stats, o = this.player.pos;
    st.shots++;
    const hit = this.trace(o, dir, false);
    if (this.mode.onShot) this.mode.onShot(this, hit, o, dir);
    if (s.tracers) {
      const end = hit.point || this._v2.copy(o).addScaledVector(dir, 150);
      this.world.addTracer(this.weapon.muzzleWorld(this._v), end);
    }
    if (hit.target) {
      const t = hit.target, head = hit.zone === 'head';
      st.hits++;
      if (head) st.headshots++;
      const dmg = t.kind === 'sphere' ? 1 : w.wDamage * (head ? w.wHeadMult : 1);
      const killed = t.damage(dmg);
      this.hud.hitmarker(killed ? 'kill' : head ? 'head' : 'hit');
      if (t.kind === 'bot' && s.damageNumbers) this.hud.damageNumber(hit.point, dmg, head);
      this.sfx.hit(head);
      if (killed) this.onKill(t);
    } else if (hit.normal && s.decals && !this.modeDef.customDecals) {
      this.world.addDecal(hit.point, hit.normal, 0x07080c, 0.03);
      this.world.burst(hit.point, 0x8d96ad, 4, 2, 0.025, 0.3);
    }
  }

  onKill(t) {
    const st = this.stats;
    st.kills++;
    if (t.kind === 'bot') { st.botKills++; if (t.firstHitTime !== null) st.ttk.push(this.time - t.firstHitTime); }
    st.reaction.push(this.time - t.spawnTime);
    this.world.burst(t.centerPos(this._v), t.baseColor, 18, 5, 0.07, 0.6);
    this.sfx.kill();
    this.rumble(0.08, 0.5, 0.6);
    this.removeTarget(t);
    this.mode.onKill(this, t);
  }

  updateBeam(dt) {
    const w = this.weapon.p, st = this.stats;
    this.onTargetNow = false;
    if (!this.weapon.fireHeld || this.state !== 'playing') { this.world.setBeam(false); return; }
    st.trackTime += dt;
    const dir = this.aimDir(this._dir);
    const hit = this.trace(this.player.pos, dir, !w.beam);
    if (hit.target) {
      const t = hit.target;
      st.onTarget += dt;
      this.onTargetNow = true;
      t.highlight = true;
      if (t.firstOnTarget === null) t.firstOnTarget = this.time;
      if (w.beam) {
        this.beamTick += dt;
        if (this.beamTick > 0.09) { this.beamTick = 0; this.sfx.tick(); }
        if (t.damage(BEAM_HITS_PER_SEC * dt)) { this.hud.hitmarker('kill'); this.onKill(t); }
      }
    }
    if (w.beam) this.world.setBeam(true, this.weapon.muzzleWorld(this._v), hit.point || this._v2.copy(this.player.pos).addScaledVector(dir, 150));
    else this.world.setBeam(false);
  }

  // ---------- input callbacks ----------
  onMouseLook(dx, dy) {
    if (!this.isPlaying()) return;
    const s = this.settings;
    if (this.lastInput !== 'mouse') {
      // Mouse movement is ignored while the controller is in use, unless it is a deliberate move
      // (about 3 mm of travel in one quick burst). Clicks always switch immediately.
      const now = performance.now();
      if (now - this.mouseSwitchT > 150) this.mouseSwitchAcc = 0;
      this.mouseSwitchT = now;
      this.mouseSwitchAcc += Math.abs(dx) + Math.abs(dy);
      if (this.mouseSwitchAcc < s.mouseDpi * 0.12) return;
      this.setInput('mouse');
    }
    this.mouseMovedAt = performance.now();
    let k = mouseDegPerCount(s) * DEG * this.adsSens(s.mouseAdsMult);
    if (this.aa.active) k *= this.aa.slowMult;
    this.player.yaw -= dx * k;
    this.player.pitch = clamp(this.player.pitch - dy * k * s.mouseVertMult * (s.mouseInvertY ? -1 : 1), -89 * DEG, 89 * DEG);
  }

  onMenuMouse() { if (!this.isPlaying()) this.setInput('mouse'); }

  onFire(down, src) {
    if (src && down) this.setInput(src);
    if (src && src !== this.lastInput) return; // a release from the device we're ignoring
    if (this.isPlaying()) this.weapon.setFire(down);
    else if (!down) this.weapon.fireHeld = false;
  }

  onAds(down, src) {
    if (src && down) this.setInput(src);
    if (src && src !== this.lastInput) return;
    const s = this.settings, w = this.weapon;
    if (!s.adsEnabled) { w.adsHeld = false; return; }
    if (!this.isPlaying()) { if (!down) w.adsHeld = false; return; }
    const was = w.adsHeld;
    if (s.adsMode === 'toggle') { if (down) w.adsHeld = !w.adsHeld; }
    else w.adsHeld = down;
    if (!was && w.adsHeld) this.aa.onAdsStart();
  }

  onKey(e) {
    if (this.isPlaying()) {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR'].includes(e.code)) this.setInput('mouse');
      if (e.code === 'KeyR') this.weapon.startReload();
      else if (e.code === 'KeyT') this.restart();
      else if ((e.code === 'Escape' || e.code === 'KeyP') && !this.input.locked) this.pause();
    } else this.ui.onKey(e);
  }

  onLockChange(locked) {
    if (!locked && this.isPlaying()) this.pause();
  }

  onBlur() { if (this.isPlaying()) this.pause(); }

  // ---------- run lifecycle ----------
  startFromUI(id) {
    this.start(id);
    if (this.lastInput !== 'gamepad') this.input.lock();
  }

  start(id) {
    const def = MODES.find((m) => m.id === id) || this.modeDef;
    const s = this.settings;
    this.teardown();
    this.modeDef = def;
    this.player.pos.set(...def.spawn.pos);
    this.player.yaw = def.spawn.yaw;
    this.player.pitch = 0;
    this.player.vel.set(0, 0, 0);
    this.recoil.pitch = this.recoil.yaw = 0;
    this.shake.pitch = this.shake.yaw = 0;
    this.time = 0;
    this.stats = this.freshStats();
    this.weapon.equip(resolveWeapon(s, def.weapon));
    this.weapon.fireHeld = false;
    this.weaponDirty = false;
    this.modeOpts = modeOpts(def, s);
    this.mode = def.create(this.modeOpts);
    this.mode.setup(this);
    this.duration = def.timed ? s.duration : Infinity;
    this.state = 'countdown';
    this.countdown = 1.8;
    this.lastBeep = 99;
    this.ui.hideAll();
    this.hud.show(true);
    this.sfx.ensure();
    document.body.classList.add('in-game');
  }

  restart() {
    const wasLocked = this.input.locked;
    this.start(this.modeDef.id);
    if (!wasLocked && this.lastInput !== 'gamepad') this.input.lock();
  }

  pause() {
    if (!this.isPlaying()) return;
    this.prevState = this.state;
    this.state = 'paused';
    this.weapon.fireHeld = false;
    this.weapon.adsHeld = false;
    this.world.setBeam(false);
    this.input.unlock();
    document.body.classList.remove('in-game');
    this.ui.showPause();
  }

  resume() {
    if (this.state !== 'paused') return;
    if (this.weaponDirty) {
      this.weapon.equip(resolveWeapon(this.settings, this.modeDef.weapon));
      this.weaponDirty = false;
    }
    this.state = this.prevState || 'playing';
    this.ui.hideAll();
    this.hud.show(true);
    document.body.classList.add('in-game');
    this.sfx.ensure();
    if (this.lastInput !== 'gamepad') this.input.lock();
  }

  teardown() {
    for (const t of this.targets) { this.scene.remove(t.mesh); t.dispose(); }
    this.targets.length = 0;
    if (this.mode && this.mode.teardown) this.mode.teardown(this);
    this.mode = null;
    this.world.clearDecals();
    this.world.setBeam(false);
  }

  results() {
    const st = this.stats, def = this.modeDef, w = this.weapon.p, el = Math.max(0.001, this.time);
    const beam = !!w.beam;
    const acc = beam ? (st.trackTime > 0 ? st.onTarget / st.trackTime : 0) : st.shots ? st.hits / st.shots : 0;
    let score = 0;
    if (def.scoring === 'kills') score = Math.round(st.kills * 100 * (0.5 + 0.5 * acc));
    else if (def.scoring === 'tracking') score = Math.round((1000 * st.onTarget) / el);
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const input = (st.padTime > st.mouseTime ? 'pad' : 'mouse') + (st.aaTime > el * 0.3 ? '+aa' : '');
    return {
      mode: def.id, name: def.name, timed: def.timed, duration: def.timed ? this.duration : null, scoring: def.scoring,
      score, acc, beam, kills: st.kills, shots: st.shots, hits: st.hits, hsPct: st.hits ? st.headshots / st.hits : 0,
      onTargetPct: st.onTarget / el, ttk: avg(st.ttk), reaction: avg(st.reaction), kpm: (st.kills / el) * 60,
      anyBot: st.botKills > 0 || def.cat === 'combat', weapon: w.name || 'Weapon', input,
      key: [def.id, this.duration, input, optSig(def, this.modeOpts || {})].filter((x) => x !== '').join('|'), date: Date.now(),
    };
  }

  endRun() {
    if (!this.mode || this.state === 'results') return;
    const r = this.results();
    this.state = 'results';
    this.weapon.fireHeld = false;
    this.weapon.adsHeld = false;
    this.world.setBeam(false);
    this.input.unlock();
    document.body.classList.remove('in-game');
    this.hud.show(false);
    const complete = this.modeDef.timed && this.time >= this.duration - 0.05;
    const rec = complete ? recordRun(r.key, r) : null;
    this.lastRunEntry = this.runEntry(r);
    this.storageFull = complete ? !addRun(this.lastRunEntry) : false;
    this.ui.showResults(r, rec);
  }

  // Compact record of a finished run and the settings it was played with (for the progress charts).
  runEntry(r) {
    const s = this.settings, def = this.modeDef;
    const modeWeapon = def.weapon && s.useModeWeapons ? (def.weapon === 'beam' ? 'beam' : 'laser') : null;
    return {
      t: r.date, m: def.id, d: this.duration, i: r.input.startsWith('pad') ? 'pad' : 'mouse',
      aa: r.input.endsWith('+aa') ? s.aaPreset : 'off', w: modeWeapon || s.weaponPreset,
      r: !modeWeapon && s.recoilEnabled && this.weapon.p.wRecoilV > 0 ? 1 : 0,
      s: r.score, a: Math.round(r.acc * 1000) / 1000, k: r.kills, o: { ...(this.modeOpts || {}) },
    };
  }

  quitToMenu() {
    this.teardown();
    this.state = 'menu';
    this.input.unlock();
    this.hud.show(false);
    document.body.classList.remove('in-game');
    this.ui.showMenu();
  }

  // ---------- per-frame ----------
  handlePad(pad, dt) {
    this.padMove.x = this.padMove.y = 0;
    if (!pad) return;
    const s = this.settings, ax = pad.axes;
    if (this.lastInput !== 'gamepad') {
      // The controller is ignored while the mouse is in use. A resting or drifting stick never takes over:
      // it needs a button press or a stick pushed past halfway.
      let wake = Math.hypot(ax[0] || 0, ax[1] || 0) > 0.5 || Math.hypot(ax[2] || 0, ax[3] || 0) > 0.5;
      for (let i = 0; i < Math.min(18, pad.buttons.length) && !wake; i++) if (pad.pressed(i)) wake = true;
      if (!wake) return;
      this.setInput('gamepad');
    }
    const r = stickLook(ax[2] || 0, ax[3] || 0, s, this.padLook, dt);
    if (r.mag > 0) this.inputActive = true;
    if (r.x || r.y) {
      let k = this.adsSens(s.padAdsMult);
      if (this.aa.active) k *= this.aa.slowMult;
      this.player.yaw -= r.x * k * dt * DEG;
      this.player.pitch = clamp(this.player.pitch - r.y * k * dt * DEG * (s.padInvertY ? -1 : 1), -89 * DEG, 89 * DEG);
    }
    const lx = ax[0] || 0, ly = ax[1] || 0, lm = Math.hypot(lx, ly);
    if (lm > s.padMoveDz) {
      const m = Math.min(1, (lm - s.padMoveDz) / (1 - s.padMoveDz));
      this.padMove.x = (lx / lm) * m;
      this.padMove.y = (ly / lm) * m;
    }
    const fireB = s.padLayout === 'bumpers' ? 5 : 7, adsB = s.padLayout === 'bumpers' ? 4 : 6;
    if (pad.pressed(fireB)) this.onFire(true, 'gamepad'); else if (pad.released(fireB)) this.onFire(false, 'gamepad');
    if (pad.pressed(adsB)) this.onAds(true, 'gamepad'); else if (pad.released(adsB)) this.onAds(false, 'gamepad');
    if (pad.pressed(2)) this.weapon.startReload();
    if (pad.pressed(9)) { this.pause(); return; }
    if (pad.pressed(8)) this.restart();
  }

  updateMovement(dt) {
    const p = this.player;
    if (!this.modeDef.allowMove) { p.vel.set(0, 0, 0); return; }
    const kb = this.lastInput === 'mouse', key = (c) => (kb && this.input.keys.has(c) ? 1 : 0);
    let mx = key('KeyD') - key('KeyA') + this.padMove.x;
    let mf = key('KeyW') - key('KeyS') - this.padMove.y;
    const m = Math.hypot(mx, mf);
    if (m > 1) { mx /= m; mf /= m; }
    if (m > 0.05) this.inputActive = true;
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    const speed = 5.6 * lerp(1, 0.55, this.weapon.adsProgress);
    const wx = (cy * mx - sy * mf) * speed, wz = (-sy * mx - cy * mf) * speed;
    const a = 45 * dt;
    p.vel.x += clamp(wx - p.vel.x, -a, a);
    p.vel.z += clamp(wz - p.vel.z, -a, a);
    p.pos.x = clamp(p.pos.x + p.vel.x * dt, ARENA.minX + 0.6, ARENA.maxX - 0.6);
    p.pos.z = clamp(p.pos.z + p.vel.z * dt, ARENA.minZ + 0.6, ARENA.maxZ - 0.6);
  }

  updateCamera(dt) {
    const p = this.player, s = this.settings;
    const sd = Math.exp(-dt * 22);
    this.shake.pitch *= sd;
    this.shake.yaw *= sd;
    this.hipVfov = this.computeHipVfov();
    let rp = this.recoil.pitch + this.shake.pitch, ry = this.recoil.yaw + this.shake.yaw;
    if (this.state === 'menu') {
      const t = performance.now() / 1000;
      p.pos.set(0, 3.2, 22);
      p.yaw = Math.sin(t * 0.08) * 0.5;
      p.pitch = -0.06;
      rp = ry = 0;
    }
    this.camera.position.copy(p.pos);
    this.camera.rotation.set(p.pitch + rp, p.yaw + ry, 0);
    const th = Math.tan(this.hipVfov / 2), zoom = this.weapon.p.wAdsZoom || 1;
    this.curVfov = 2 * Math.atan(lerp(th, th / zoom, easeInOut(this.weapon.adsProgress)));
    this.camera.fov = this.curVfov / DEG;
    this.camera.updateProjectionMatrix();
    if (this.vmCamera.fov !== s.viewmodelFov) { this.vmCamera.fov = s.viewmodelFov; this.vmCamera.updateProjectionMatrix(); }
  }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    let dt = (now - this.last) / 1000;
    this.last = now;
    dt = clamp(dt, 0.0001, 0.1);
    this.fpsAcc += dt;
    this.fpsN++;
    if (this.fpsAcc >= 0.5) { this.fps = this.fpsN / this.fpsAcc; this.fpsAcc = 0; this.fpsN = 0; }

    const pad = this.input.pollGamepad();
    this.inputActive = performance.now() - this.mouseMovedAt < 90;
    if (this.isPlaying()) {
      this.handlePad(pad, dt);
      if (this.state === 'countdown') {
        this.countdown -= dt;
        const n = Math.ceil(this.countdown / 0.6);
        if (n !== this.lastBeep && n > 0) { this.lastBeep = n; this.sfx.beep(false); }
        if (this.countdown <= 0) { this.state = 'playing'; this.sfx.beep(true); }
        for (const t of this.targets) t.update(0);
        this.weapon.update(dt, false);
      }
      if (this.state === 'playing') {
        this.time += dt;
        if (this.lastInput === 'gamepad') this.stats.padTime += dt; else this.stats.mouseTime += dt;
        this.updateMovement(dt);
        this.mode.update(this, dt);
        for (const t of this.targets.slice()) t.update(dt);
        this.aa.update(dt);
        if (this.aa.active) this.stats.aaTime += dt;
        this.weapon.update(dt, true);
        this.updateBeam(dt);
        if (this.time >= this.duration) this.endRun();
      }
    } else {
      this.ui.handlePad(pad, dt);
      this.aa.active = false;
    }
    this.world.update(dt);
    this.updateCamera(dt);
    this.weapon.updateViewmodel(dt);
    this.hud.update(dt);
    this.ui.update(dt, pad);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (this.weapon.vm.visible && this.state !== 'menu') {
      this.renderer.clearDepth();
      this.renderer.render(this.vmScene, this.vmCamera);
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  try {
    window.__game = new Game();
  } catch (e) {
    console.error(e);
    const el = document.getElementById('fatal');
    if (el) { el.textContent = 'Could not start: ' + (e && e.message ? e.message : e) + '. WebGL may be disabled in this browser.'; el.classList.remove('hidden'); }
  }
});
