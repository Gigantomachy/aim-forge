// Personal bests and run history, stored in localStorage.
const KEY = 'aimforge.stats.v1';
let data = null;

function load() {
  if (data) return data;
  try { data = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { data = {}; }
  return data;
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
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* ignore */ }
  return { isPB, prevBest, best: rec.best.score, history: rec.history.slice() };
}

export function clearStats() {
  data = {};
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
