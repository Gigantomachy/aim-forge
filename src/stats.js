// Personal bests (per mode/settings key) and a full run log for progress charts, stored in localStorage.
const KEY = 'aimforge.stats.v1';
const RUNS_KEY = 'aimforge.runs.v1';
let data = null;
let runs = null;

function load() {
  if (data) return data;
  try { data = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { data = {}; }
  return data;
}

function saveBests() {
  try { localStorage.setItem(KEY, JSON.stringify(load())); } catch { /* storage full or blocked */ }
}

export function getRecord(key) {
  return load()[key] || null;
}

export function recordRun(key, r) {
  const d = load();
  const rec = d[key] || (d[key] = { best: null, history: [] });
  const prevBest = rec.best ? rec.best.score : null;
  const entry = { score: r.score, acc: Math.round(r.acc * 1000) / 1000, kills: r.kills, date: r.date, weapon: r.weapon };
  rec.history.push(entry);
  if (rec.history.length > 50) rec.history.shift();
  const isPB = prevBest === null || r.score > prevBest;
  if (isPB) rec.best = entry;
  saveBests();
  return { isPB, prevBest, best: rec.best.score, history: rec.history.slice() };
}

export function clearStats() {
  data = {};
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

// ---------- run log ----------
// One compact entry per finished timed run:
// t time (ms) · m mode · d duration (s) · i input ('mouse' | 'pad') · aa aim assist preset ('off' when not used)
// w weapon ('laser' | 'beam' | loadout preset) · r recoil (1 on, 0 off, null unknown)
// s score · a accuracy (0-1) · k kills · o mode options ({ size, speed, ... })

const WEAPON_IDS = { Laser: 'laser', Beam: 'beam', AR: 'ar', SMG: 'smg', LMG: 'lmg', Spray: 'spray', Tactical: 'tactical', Sniper: 'sniper', Carbine: 'carbine', Custom: 'custom' };

// Builds a run log from the personal-best history kept before the log existed (up to 50 runs per setup).
function fromBestHistory() {
  const out = [];
  for (const [key, rec] of Object.entries(load())) {
    const [m, dur, inp = 'mouse', sig] = key.split('|');
    const o = {};
    if (sig) for (const part of sig.split(',')) {
      const [k, v] = part.split('=');
      if (k) o[k] = v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v;
    }
    for (const h of (rec && rec.history) || []) {
      const w = WEAPON_IDS[h.weapon] || 'custom';
      out.push({ t: h.date, m, d: Number(dur), i: inp.startsWith('pad') ? 'pad' : 'mouse', aa: inp.endsWith('+aa') ? 'on' : 'off', w, r: w === 'laser' || w === 'beam' ? 0 : null, s: h.score, a: h.acc, k: h.kills, o });
    }
  }
  return out.filter((r) => typeof r.t === 'number' && typeof r.s === 'number').sort((a, b) => a.t - b.t);
}

function saveRuns() {
  try { localStorage.setItem(RUNS_KEY, JSON.stringify(runs)); return true; } catch { return false; }
}

export function getRuns() {
  if (runs) return runs;
  try { runs = JSON.parse(localStorage.getItem(RUNS_KEY) || 'null'); } catch { runs = null; }
  if (!Array.isArray(runs)) { runs = fromBestHistory(); saveRuns(); }
  return runs;
}

// Returns false if the browser refused to store it (storage full).
export function addRun(entry) {
  getRuns().push(entry);
  return saveRuns();
}

// Keeps only known fields with the right types (imported files are untrusted).
function cleanRun(r) {
  if (!r || typeof r !== 'object' || typeof r.t !== 'number' || typeof r.m !== 'string' || typeof r.s !== 'number') return null;
  const o = {};
  if (r.o && typeof r.o === 'object') for (const [k, v] of Object.entries(r.o)) if (['string', 'number', 'boolean'].includes(typeof v)) o[k] = v;
  return {
    t: r.t, m: r.m.slice(0, 40), d: typeof r.d === 'number' ? r.d : null, i: r.i === 'pad' ? 'pad' : 'mouse',
    aa: typeof r.aa === 'string' ? r.aa.slice(0, 20) : 'off', w: typeof r.w === 'string' ? r.w.slice(0, 20) : 'custom',
    r: r.r === 1 || r.r === 0 ? r.r : null, s: r.s, a: typeof r.a === 'number' ? r.a : 0, k: typeof r.k === 'number' ? r.k : 0, o,
  };
}

export function exportData() {
  return { app: 'aim-forge', kind: 'progress', version: 1, exported: new Date().toISOString(), runs: getRuns(), bests: load() };
}

// Merges a backup into this browser's data. Returns the number of runs added.
export function importData(obj) {
  if (!obj || obj.app !== 'aim-forge' || !Array.isArray(obj.runs)) throw new Error('This is not an Aim Forge progress file.');
  const list = getRuns();
  const id = (r) => `${r.t}|${r.m}|${r.s}`;
  const have = new Set(list.map(id));
  let added = 0;
  for (const raw of obj.runs) {
    const r = cleanRun(raw);
    if (!r || have.has(id(r))) continue;
    have.add(id(r));
    list.push(r);
    added++;
  }
  list.sort((a, b) => a.t - b.t);
  const d = load();
  const sameEntry = (a, b) => a.date === b.date && a.score === b.score;
  for (const [k, rec] of Object.entries(obj.bests || {})) {
    if (!rec || !rec.best || typeof rec.best.score !== 'number' || !Array.isArray(rec.history)) continue;
    const mine = d[k];
    if (!mine || !mine.best) { d[k] = { best: rec.best, history: rec.history.slice(-50) }; continue; }
    const hist = mine.history.concat(rec.history.filter((h) => !mine.history.some((x) => sameEntry(x, h)))).sort((a, b) => a.date - b.date).slice(-50);
    d[k] = { best: rec.best.score > mine.best.score ? rec.best : mine.best, history: hist };
  }
  saveBests();
  if (!saveRuns()) throw new Error('The browser ran out of storage space while importing.');
  return added;
}
