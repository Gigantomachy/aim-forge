import * as THREE from 'three';
import { SphereTarget, Humanoid } from './targets.js';
import { Board, ARENA } from './world.js';
import { DEG, rand, pick, clamp, dirFromAngles, anglesTo, wrapAngle } from './util.js';

const V3 = THREE.Vector3;
const FRONT = { pos: [0, 1.7, 14], yaw: 0 };
const CENTER = { pos: [0, 1.7, 0], yaw: 0 };
const _d = new V3();

export const CATS = {
  click: { label: 'Click Timing', color: '#3f7cff' },
  switch: { label: 'Target Switching', color: '#e0485f' },
  track: { label: 'Tracking', color: '#8a5cff' },
  combat: { label: 'Combat (FPS)', color: '#ff9f2e' },
  sandbox: { label: 'Sandbox', color: '#22c79a' },
};

// Point at an angle from an eye position. yawRight > 0 = to the right, 0 = straight down -Z.
function pointAt(eye, yawRightDeg, pitchDeg, dist) {
  dirFromAngles(-yawRightDeg * DEG, pitchDeg * DEG, _d);
  return new V3().copy(eye).addScaledVector(_d, dist);
}
const randInBox = (b) => new V3(rand(b.min.x, b.max.x), rand(b.min.y, b.max.y), rand(b.min.z, b.max.z));
function angleFromAim(g, p) {
  const a = anglesTo(g.player.pos, p);
  return Math.hypot(wrapAngle(a.yaw - (g.player.yaw + g.recoil.yaw)), a.pitch - (g.player.pitch + g.recoil.pitch));
}
function angleBetween(eye, a, b) {
  const da = new V3().subVectors(a, eye).normalize(), db = new V3().subVectors(b, eye).normalize();
  return Math.acos(clamp(da.dot(db), -1, 1));
}

// ---- Sphere movement patterns ----
function bounceMover(box) {
  return (t, dt) => {
    t.pos.addScaledVector(t.vel, dt);
    for (const ax of ['x', 'y', 'z']) {
      if (t.pos[ax] < box.min[ax]) { t.pos[ax] = box.min[ax]; t.vel[ax] = Math.abs(t.vel[ax]); }
      else if (t.pos[ax] > box.max[ax]) { t.pos[ax] = box.max[ax]; t.vel[ax] = -Math.abs(t.vel[ax]); }
    }
  };
}
function wanderMover(box, sMin, sMax, accel = 16) {
  const desired = new V3();
  return (t, dt) => {
    t.wpT = (t.wpT ?? 0) - dt;
    if (!t.wp || t.wpT <= 0 || t.pos.distanceToSquared(t.wp) < 0.5) { t.wp = randInBox(box); t.wpT = rand(0.4, 1.4); t.wpSpeed = rand(sMin, sMax); }
    desired.copy(t.wp).sub(t.pos).normalize().multiplyScalar(t.wpSpeed).sub(t.vel);
    const m = desired.length(), lim = accel * dt;
    if (m > lim) desired.multiplyScalar(lim / m);
    t.vel.add(desired);
    t.pos.addScaledVector(t.vel, dt);
    t.pos.clamp(box.min, box.max);
  };
}
function strafeXMover(minX, maxX, sMin, sMax, tMin, tMax, accel = 30, reverse = 0.82) {
  return (t, dt) => {
    t.sT = (t.sT ?? 0) - dt;
    if (t.sT <= 0) {
      t.sDir = t.sDir ? (Math.random() < reverse ? -t.sDir : t.sDir) : Math.random() < 0.5 ? -1 : 1;
      t.sT = rand(tMin, tMax);
      t.sSpeed = rand(sMin, sMax);
    }
    if (t.pos.x > maxX - 0.5 && t.sDir > 0) t.sDir = -1;
    if (t.pos.x < minX + 0.5 && t.sDir < 0) t.sDir = 1;
    t.vel.x += clamp(t.sDir * t.sSpeed - t.vel.x, -accel * dt, accel * dt);
    t.pos.x = clamp(t.pos.x + t.vel.x * dt, minX, maxX);
  };
}
function orbitMover(center, yMin, yMax) {
  return (t, dt) => {
    if (t.orbA === undefined) { t.orbA = Math.atan2(t.pos.x - center.x, t.pos.z - center.z); t.orbR = Math.hypot(t.pos.x - center.x, t.pos.z - center.z); t.angV = 0; t.curV = 0; t.vY = 0; }
    t.oT = (t.oT ?? 0) - dt;
    if (t.oT <= 0) { t.oT = rand(0.3, 0.9); t.angV = (Math.random() < 0.5 ? -1 : 1) * rand(0.25, 0.6); t.vY = rand(-2.2, 2.2); }
    t.curV += clamp(t.angV - t.curV, -2.5 * dt, 2.5 * dt);
    t.orbA += t.curV * dt;
    t.pos.x = center.x + Math.sin(t.orbA) * t.orbR;
    t.pos.z = center.z + Math.cos(t.orbA) * t.orbR;
    t.pos.y += t.vY * dt;
    if (t.pos.y < yMin) { t.pos.y = yMin; t.vY = Math.abs(t.vY); }
    if (t.pos.y > yMax) { t.pos.y = yMax; t.vY = -Math.abs(t.vY); }
  };
}

function farFromPlayer(g, minDist, gen) {
  let p = gen();
  for (let k = 0; k < 25 && Math.hypot(p.x - g.player.pos.x, p.z - g.player.pos.z) < minDist; k++) p = gen();
  return p;
}

// A queue of delayed respawns.
function respawner(spawn) {
  const q = [];
  return {
    add(delay) { q.push(delay); },
    update(g, dt) { for (let i = q.length - 1; i >= 0; i--) { q[i] -= dt; if (q[i] <= 0) { q.splice(i, 1); spawn(g); } } },
  };
}

export const MODES = [
  {
    id: 'scattershot', name: 'Scatter Shot', cat: 'click', short: 'Spheres at mixed depths', weapon: 'laserSemi', timed: true, spawn: FRONT, scoring: 'kills',
    desc: 'Static spheres appear across a wide area at different distances, so near ones look big and far ones small. Shoot one and the next appears somewhere new, never right on your crosshair.',
    options: [
      { key: 'count', label: 'Targets at once', values: [1, 2, 3, 4, 5, 6], default: 3 },
      { key: 'size', label: 'Target size', values: [22, 30, 42], labels: ['Small', 'Medium', 'Large'], default: 30 }, // radius in cm
    ],
    create(opts) {
      const eye = new V3(...FRONT.pos);
      const radius = opts.size / 100;
      const m = {
        setup(g) { for (let i = 0; i < opts.count; i++) m.spawn(g); },
        spawn(g) {
          // Random spot in a ~76° x 27° window, 7-24 m away. Prefer spots at least 7° from the
          // crosshair and 10° from other targets; keep the best candidate if none fully qualifies.
          let best = null, bestScore = -1;
          for (let k = 0; k < 50; k++) {
            const p = pointAt(eye, rand(-38, 38), rand(-7, 20), rand(7, 24));
            if (p.y < radius + 0.15) continue;
            let dOther = Infinity;
            for (const t of g.targets) if (t.alive) dOther = Math.min(dOther, angleBetween(eye, t.pos, p));
            const score = Math.min(angleFromAim(g, p) / (7 * DEG), dOther / (10 * DEG));
            if (score > bestScore) { bestScore = score; best = p; }
            if (score >= 1) break;
          }
          g.addTarget(new SphereTarget(g, { radius, pos: best || pointAt(eye, 0, 5, 12) }));
        },
        onKill(g) { m.spawn(g); },
        update() {},
      };
      return m;
    },
  },
  {
    id: 'microspheres', name: 'Micro Spheres', cat: 'click', short: '1 tiny drifting sphere', weapon: 'laserSemi', timed: true, spawn: FRONT, scoring: 'kills',
    desc: 'One small sphere drifting slowly. Make small adjustments and click the moment you are on it. Tracks your reaction time.',
    create() {
      const box = { min: new V3(-9, 0.6, -2), max: new V3(9, 6, -2) };
      const m = {
        setup(g) { m.spawn(g); },
        spawn(g) {
          const t = new SphereTarget(g, { radius: 0.19, pos: randInBox(box), mover: bounceMover(box) });
          const a = Math.random() * Math.PI * 2, sp = rand(1.0, 2.4);
          t.vel.set(Math.cos(a) * sp, Math.sin(a) * sp, 0);
          g.addTarget(t);
        },
        onKill(g) { m.spawn(g); },
        update() {},
      };
      return m;
    },
  },
  {
    id: 'beamswarm', name: 'Beam Swarm', cat: 'switch', short: '4 movers · beam', weapon: 'beam', timed: true, spawn: FRONT, scoring: 'kills',
    desc: 'Four spheres moving unpredictably. Hold fire and keep the beam on one for about 0.7 s to pop it, then switch fast.',
    create() {
      const box = { min: new V3(-10, 0.8, -4), max: new V3(10, 6.5, 2) };
      const m = {
        setup(g) { for (let i = 0; i < 4; i++) m.spawn(g); },
        spawn(g) { g.addTarget(new SphereTarget(g, { radius: 0.5, hp: 4, pos: randInBox(box), mover: wanderMover(box, 3, 5.5) })); },
        onKill(g) { m.spawn(g); },
        update() {},
      };
      return m;
    },
  },
  {
    id: 'wideswitch', name: 'Wide Switching', cat: 'switch', short: '3 static · 130° arc', weapon: 'laserSemi', timed: true, spawn: FRONT, scoring: 'kills',
    desc: 'Three static targets spread across a 130° arc. Each new one spawns away from your crosshair: big flicks, clean stops.',
    create() {
      const eye = new V3(...FRONT.pos);
      const m = {
        setup(g) { for (let i = 0; i < 3; i++) m.spawn(g); },
        spawn(g) {
          let p;
          for (let k = 0; k < 40; k++) {
            p = pointAt(eye, rand(-62, 62), rand(-4, 14), rand(10, 17));
            if (angleFromAim(g, p) < 25 * DEG) continue;
            if (g.targets.some((t) => t.alive && angleBetween(eye, t.pos, p) < 15 * DEG)) continue;
            break;
          }
          g.addTarget(new SphereTarget(g, { radius: 0.4, pos: p }));
        },
        onKill(g) { m.spawn(g); },
        update() {},
      };
      return m;
    },
  },
  {
    id: 'strafetrack', name: 'Strafe Track', cat: 'track', short: 'ADAD sphere · beam', weapon: 'beam', timed: true, spawn: FRONT, scoring: 'tracking',
    desc: 'A sphere strafing left and right with random direction changes and speeds. Hold fire and stay on it. Score = time on target. Speed sets how fast it moves; Erratic sets how often and how sharply it changes direction.',
    options: [
      { key: 'speed', label: 'Speed', values: ['slow', 'normal', 'fast', 'extreme'], labels: ['Slow', 'Normal', 'Fast', 'Extreme'], default: 'normal' },
      { key: 'erratic', label: 'Erratic', values: ['smooth', 'normal', 'erratic', 'chaotic'], labels: ['Smooth', 'Normal', 'Erratic', 'Chaotic'], default: 'normal' },
      { key: 'size', label: 'Target size', values: [22, 30, 42], labels: ['Small', 'Medium', 'Large'], default: 22 }, // radius in cm, same scale as Scatter Shot
    ],
    create(opts) {
      // Speed: m/s range (target is 13 m away, so 1 m/s is about 4.4°/s).
      const speed = { slow: [2, 4.5], normal: [3, 7.5], fast: [5, 10], extreme: [7, 13] }[opts.speed] || [3, 7.5];
      // Erratic: time between direction changes (s), how hard it turns around (m/s²), chance a change is a reversal.
      const er = { smooth: [0.7, 1.8, 14, 0.75], normal: [0.25, 1.3, 30, 0.82], erratic: [0.15, 0.7, 55, 0.85], chaotic: [0.08, 0.4, 100, 0.88] }[opts.erratic] || [0.25, 1.3, 30, 0.82];
      return {
        setup(g) { g.addTarget(new SphereTarget(g, { radius: opts.size / 100, pos: new V3(0, 1.9, 1), invulnerable: true, mover: strafeXMover(-10, 10, speed[0], speed[1], er[0], er[1], er[2], er[3]) })); },
        onKill() {},
        update() {},
      };
    },
  },
  {
    id: 'fullcircle', name: 'Full Circle', cat: 'track', short: 'All around you · beam', weapon: 'beam', timed: true, spawn: CENTER, scoring: 'kills',
    desc: 'Targets appear anywhere around you and dodge erratically. Find it, react, and track it until it pops (about 1 s on target).',
    create() {
      const center = new V3(...CENTER.pos);
      const m = {
        setup(g) { m.spawn(g); },
        spawn(g) {
          let p;
          for (let k = 0; k < 30; k++) { p = pointAt(center, rand(-180, 180), rand(-2, 18), rand(9, 14)); if (angleFromAim(g, p) > 70 * DEG) break; }
          p.y = clamp(p.y, 1, 7);
          g.addTarget(new SphereTarget(g, { radius: 0.55, hp: 6, pos: p, mover: orbitMover(center, 1, 7.5) }));
        },
        onKill(g) { m.spawn(g); },
        update() {},
      };
      return m;
    },
  },
  {
    id: 'strafeduel', name: 'Strafe Duel', cat: 'combat', short: '1 bot · ADAD + jumps', weapon: null, timed: true, spawn: FRONT, allowMove: true, scoring: 'kills',
    desc: 'One bot strafing left and right (and sometimes jumping) 10–28 m away. Uses your loadout weapon, so recoil, ADS and aim assist all apply. Tracks time-to-kill and headshots.',
    create() {
      const spawn = (g) => {
        const pp = g.player.pos, yaw = rand(-25, 25) * DEG, d = rand(10, 28);
        const pos = new V3(clamp(pp.x - Math.sin(yaw) * d, ARENA.minX + 3, ARENA.maxX - 3), 0, clamp(pp.z - Math.cos(yaw) * d, ARENA.minZ + 3, ARENA.maxZ - 3));
        g.addTarget(new Humanoid(g, { pos, ai: 'strafe', range: 5, speed: [4.2, 6.2], switchT: [0.22, 0.85], jumpChance: 0.12 }));
      };
      const rs = respawner(spawn);
      return { setup: spawn, onKill() { rs.add(0.35); }, update: (g, dt) => rs.update(g, dt) };
    },
  },
  {
    id: 'botrush', name: 'Bot Rush', cat: 'combat', short: '3 bots · varied range', weapon: null, timed: true, spawn: FRONT, allowMove: true, scoring: 'kills',
    desc: 'Three strafing bots at different distances. Kill one, switch to the next. Uses your loadout weapon.',
    create() {
      const spawn = (g) => {
        let pos;
        for (let k = 0; k < 30; k++) {
          pos = farFromPlayer(g, 9, () => new V3(rand(-18, 18), 0, rand(-24, 4)));
          if (!g.targets.some((t) => t.alive && t.pos.distanceTo(pos) < 6)) break;
        }
        g.addTarget(new Humanoid(g, { pos, ai: 'strafe', range: 4, speed: [3.5, 6], switchT: [0.25, 1.0], jumpChance: 0.06 }));
      };
      const rs = respawner(spawn);
      return { setup(g) { for (let i = 0; i < 3; i++) spawn(g); }, onKill() { rs.add(0.5); }, update: (g, dt) => rs.update(g, dt) };
    },
  },
  {
    id: 'recoillab', name: 'Recoil Lab', cat: 'sandbox', short: 'Spray pattern board', weapon: null, timed: false, spawn: FRONT, scoring: 'none', customDecals: true,
    desc: 'A static bot 16 m away in front of a ring board. Each spray leaves a color-coded trail (yellow is the first shot, red the last) so you can see how well you pull down. Untimed.',
    create() {
      let board, spray = { n: 0, hits: 0, head: 0, last: -10 };
      const c = new THREE.Color(), c1 = new THREE.Color('#ffe14a'), c2 = new THREE.Color('#ff2a2a');
      return {
        setup(g) {
          board = new Board(g.scene, 0, 1.45, -3.6, 5, 2.9);
          g.world.solids.push(board);
          g.addTarget(new Humanoid(g, { pos: new V3(0, 0, -2), ai: 'static', invulnerable: true }));
        },
        onShot(g, hit, o, d) {
          if (g.time - spray.last > 0.6) { spray = { n: 0, hits: 0, head: 0, last: g.time }; g.world.clearDecals('spray'); }
          spray.n++;
          spray.last = g.time;
          if (hit.target) { spray.hits++; if (hit.zone === 'head') spray.head++; }
          const b = board.intersect(o, d);
          if (b) {
            const p = new V3().copy(o).addScaledVector(d, b.t);
            c.copy(c1).lerp(c2, Math.min(1, (spray.n - 1) / 25));
            g.world.addDecal(p, b.normal, c, 0.045, 'spray');
          }
        },
        hudNote() {
          return spray.n ? `Last spray: ${spray.n} shots · ${Math.round((spray.hits / spray.n) * 100)}% on bot · ${spray.head} head` : 'Hold fire on the bot. Pause > End run when done.';
        },
        teardown(g) { g.world.solids = g.world.solids.filter((s) => s !== board); board.dispose(); },
        onKill() {},
        update() {},
      };
    },
  },
  {
    id: 'freerange', name: 'Free Range', cat: 'sandbox', short: '5 roaming bots · no clock', weapon: null, timed: false, spawn: FRONT, allowMove: true, scoring: 'none',
    desc: 'Five bots roaming the arena and respawning forever. Use it to tune sensitivity, aim assist and recoil without a timer. Tip: turn on "Show assist bubbles" in Aim Assist settings.',
    create() {
      const spawn = (g) => {
        const pos = farFromPlayer(g, 9, () => new V3(rand(-24, 24), 0, rand(-24, 8)));
        g.addTarget(new Humanoid(g, { pos, ai: Math.random() < 0.5 ? 'roam' : 'strafe', range: 6, speed: [2.5, 5], switchT: [0.3, 1.1], jumpChance: 0.05 }));
      };
      const rs = respawner(spawn);
      return { setup(g) { for (let i = 0; i < 5; i++) spawn(g); }, onKill() { rs.add(1.2); }, update: (g, dt) => rs.update(g, dt) };
    },
  },
];

// Per-mode options (e.g. target count). Saved in settings.modeOpts[modeId].
export function modeOpts(def, s) {
  const saved = (s.modeOpts && s.modeOpts[def.id]) || {};
  const o = {};
  for (const opt of def.options || []) o[opt.key] = opt.values.includes(saved[opt.key]) ? saved[opt.key] : opt.default;
  return o;
}

// Short signature so personal bests with different options are kept apart.
export function optSig(def, opts) {
  if (!def.options) return '';
  return def.options.map((opt) => `${opt.key}=${opts[opt.key]}`).join(',');
}
