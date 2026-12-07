// Progress screen: charts finished runs over time, filtered and split by the settings they were played with.
import { MODES } from './modes.js';
import { WEAPON_PRESETS, AA_PRESETS } from './settings.js';
import { getRuns, exportData, importData } from './stats.js';

const $ = (sel) => document.querySelector(sel);
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}

// Categorical slots in fixed order (dark-mode steps). Validated against the chart surface #0e1430:
// worst adjacent CVD ΔE 10.1, normal-vision ΔE 21.1, every slot ≥ 3:1 contrast.
const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const OTHER = '#6b7394';
const C = { surface: '#0e1430', ink: '#e8ecff', ink2: '#8b94c0', grid: '#1d2545', axis: '#2e3a6a' };
const FONT = '12px system-ui, -apple-system, "Segoe UI", sans-serif';
const DAY = 864e5;

const RANGES = [
  { id: 'week', label: 'Past week', days: 7, unit: 'day' },
  { id: 'month', label: 'Past month', days: 30, unit: 'day' },
  { id: 'quarter', label: 'Past quarter', days: 91, unit: 'week' },
  { id: 'year', label: 'Past year', days: 365, unit: 'week' },
  { id: 'all', label: 'All time', days: null, unit: null },
];
const UNIT_NAME = { run: 'run', day: 'day', week: 'week', month: 'month' };

const vk = (v) => JSON.stringify(v === undefined ? null : v);
const num = (v) => Math.round(v).toLocaleString();
const avgOf = (list) => list.reduce((a, r) => a + r.s, 0) / list.length;
const fmtDate = (t, o) => new Date(t).toLocaleDateString(undefined, o);

function startOf(t, unit) {
  const d = new Date(t);
  if (unit === 'day') return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (unit === 'week') return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime(); // Monday
  if (unit === 'month') return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  if (unit === 'year') return new Date(d.getFullYear(), 0, 1).getTime();
  if (unit === 'hour') return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()).getTime();
  return t;
}
function addUnit(t, unit, n = 1) {
  const d = new Date(t);
  if (unit === 'hour') return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + n).getTime();
  if (unit === 'day') return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
  if (unit === 'week') return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n).getTime();
  if (unit === 'month') return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
  if (unit === 'year') return new Date(d.getFullYear() + n, 0, 1).getTime();
  return t;
}
function bucketLabel(t, unit) {
  if (unit === 'run') return new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  if (unit === 'day') return fmtDate(t, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  if (unit === 'week') return 'Week of ' + fmtDate(t, { month: 'short', day: 'numeric', year: 'numeric' });
  return fmtDate(t, { month: 'long', year: 'numeric' });
}

function niceTicks(min, max, count = 5) {
  if (!(max > min)) { const pad = Math.max(1, Math.abs(min) * 0.1); min -= pad; max += pad; }
  const span = max - min, mag = Math.pow(10, Math.floor(Math.log10(span / count)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) || 10 * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { lo, hi, ticks };
}

const TICK_STEPS = [['hour', 1], ['hour', 3], ['hour', 6], ['hour', 12], ['day', 1], ['day', 2], ['week', 1], ['week', 2], ['month', 1], ['month', 2], ['month', 3], ['month', 6], ['year', 1], ['year', 2], ['year', 5], ['year', 10]];
const STEP_MS = { hour: 36e5, day: DAY, week: 7 * DAY, month: 30.44 * DAY, year: 365.25 * DAY };
function timeTicks(t0, t1, maxTicks) {
  const span = t1 - t0;
  const [unit, n] = TICK_STEPS.find(([u, k]) => span / (STEP_MS[u] * k) <= maxTicks) || ['year', 20];
  const out = [];
  let t = startOf(t0, unit);
  for (let guard = 0; t <= t1 && guard < 400; guard++, t = addUnit(t, unit, n)) if (t >= t0) out.push(t);
  let prevYear = null;
  return out.map((x, i) => {
    let label;
    const year = new Date(x).getFullYear();
    if (unit === 'hour') label = new Date(x).toLocaleTimeString(undefined, { hour: 'numeric' });
    else if (unit === 'day' || unit === 'week') label = fmtDate(x, { month: 'short', day: 'numeric' });
    else if (unit === 'month') label = i === 0 || year !== prevYear ? fmtDate(x, { month: 'short', year: 'numeric' }) : fmtDate(x, { month: 'short' });
    else label = String(year);
    prevYear = year;
    return { t: x, label };
  });
}

// Settings a run can differ in. Mode options (size, speed, …) are added per mode.
function facetsFor(def) {
  const list = [
    { key: 'd', label: 'Duration', get: (r) => r.d, fmt: (v) => (v == null ? 'Duration not recorded' : `${v}s`) },
    { key: 'i', label: 'Input', get: (r) => r.i, fmt: (v) => (v === 'pad' ? 'Controller' : 'Mouse') },
    { key: 'aa', label: 'Aim assist', get: (r) => r.aa, fmt: (v) => (v === 'off' ? 'Aim assist off' : v === 'on' ? 'Aim assist on (preset not recorded)' : `Aim assist: ${AA_PRESETS[v]?.short || v}`) },
    { key: 'w', label: 'Weapon', get: (r) => r.w, fmt: (v) => (v === 'beam' ? 'Beam' : WEAPON_PRESETS[v]?.short || String(v)) },
    { key: 'r', label: 'Recoil', get: (r) => r.r, fmt: (v) => (v === 1 ? 'Recoil on' : v === 0 ? 'Recoil off' : 'Recoil not recorded') },
  ];
  for (const opt of def.options || []) {
    list.push({
      key: 'o.' + opt.key, label: opt.label, get: (r) => (r.o ? r.o[opt.key] : undefined),
      fmt: (v) => (v == null ? `${opt.label}: not recorded` : `${opt.label}: ${opt.labels ? opt.labels[opt.values.indexOf(v)] ?? v : v}`),
    });
  }
  return list;
}

function bucketize(runs, unit) {
  if (unit === 'run') return runs.map((r) => ({ x: r.t, avg: r.s, best: r.s, n: 1, acc: r.a || 0 }));
  const m = new Map();
  for (const r of runs) {
    const b = startOf(r.t, unit);
    let e = m.get(b);
    if (!e) m.set(b, (e = { x: b, sum: 0, best: -Infinity, n: 0, acc: 0 }));
    e.sum += r.s; e.best = Math.max(e.best, r.s); e.n++; e.acc += r.a || 0;
  }
  return [...m.values()].sort((a, b) => a.x - b.x).map((e) => ({ x: e.x, avg: e.sum / e.n, best: e.best, n: e.n, acc: e.acc / e.n }));
}

export class ProgressView {
  constructor(game) {
    this.g = game;
    this.cv = $('#pg-canvas');
    this.tip = $('#pg-tip');
    this.st = { mode: null, range: 'all', unit: 'auto', metric: 'avg', split: '', filters: {}, table: false };
    this.model = null;
    this.hover = -1;
    this.xs = [];
    this.geom = null;
    this.visible = false;

    const rangeBox = $('#pg-range');
    for (const r of RANGES) rangeBox.append(h('button', { class: 'chip', 'data-range': r.id, onclick: () => { this.st.range = r.id; this.render(); } }, r.label));
    $('#pg-unit').addEventListener('change', (e) => { this.st.unit = e.target.value; this.render(); $('#pg-unit').focus(); });
    $('#pg-metric').addEventListener('change', (e) => { this.st.metric = e.target.value; this.render(); });
    $('#pg-mode').addEventListener('change', (e) => this.setMode(e.target.value));
    $('#pg-tablebtn').addEventListener('click', () => { this.st.table = !this.st.table; this.render(); });
    $('#pg-export').addEventListener('click', () => this.exportFile());
    $('#pg-import').addEventListener('click', () => $('#pg-file').click());
    $('#pg-file').addEventListener('change', (e) => this.importFile(e.target.files && e.target.files[0]));

    this.cv.addEventListener('pointermove', (e) => this.pointer(e));
    this.cv.addEventListener('pointerleave', () => { if (document.activeElement !== this.cv) { this.hover = -1; this.draw(); } });
    this.cv.addEventListener('focus', () => { if (this.hover < 0 && this.xs.length) { this.hover = this.xs.length - 1; this.draw(); } });
    this.cv.addEventListener('blur', () => { this.hover = -1; this.draw(); });
    this.cv.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); this.step(e.key === 'ArrowLeft' ? -1 : 1); }
    });
    window.addEventListener('resize', () => { if (this.visible) this.draw(); });
  }

  // Opens on a mode, preset to the settings of `run` (or of the latest run of that mode).
  open(modeId, run) {
    this.visible = true;
    $('#pg-note').textContent = '';
    const timed = MODES.filter((m) => m.timed);
    const runs = getRuns();
    const mode = timed.some((m) => m.id === modeId) ? modeId : runs.length ? runs[runs.length - 1].m : timed[0].id;
    $('#pg-mode').replaceChildren(...timed.map((m) => {
      const n = runs.filter((r) => r.m === m.id).length;
      return h('option', { value: m.id }, n ? `${m.name} (${n} run${n === 1 ? '' : 's'})` : `${m.name} (no runs yet)`);
    }));
    this.setMode(mode, run);
  }

  close() { this.visible = false; this.tip.classList.add('hidden'); }

  setMode(modeId, run) {
    const def = MODES.find((m) => m.id === modeId) || MODES[0];
    const pool = getRuns().filter((r) => r.m === def.id);
    const ref = run && run.m === def.id ? run : pool[pool.length - 1];
    this.st.mode = def.id;
    this.st.split = '';
    this.st.filters = {};
    // Start like-for-like: every setting matches the reference run.
    for (const f of facetsFor(def)) this.st.filters[f.key] = ref ? vk(f.get(ref)) : '*';
    $('#pg-mode').value = def.id;
    this.render();
  }

  compute() {
    const s = this.st, def = MODES.find((m) => m.id === s.mode) || MODES[0];
    const pool = getRuns().filter((r) => r.m === def.id);
    const facets = facetsFor(def);
    for (const f of facets) {
      // Values in order of first appearance, so a value keeps its line color whatever the filters are.
      const seen = new Set();
      f.values = [];
      for (const r of pool) { const k = vk(f.get(r)); if (!seen.has(k)) { seen.add(k); f.values.push(k); } }
    }
    const split = facets.find((f) => f.key === s.split && f.values.length > 1) || null;
    const passes = (r, skip) => facets.every((f) => f === skip || f === split || !s.filters[f.key] || s.filters[f.key] === '*' || vk(f.get(r)) === s.filters[f.key]);
    const matching = pool.filter((r) => passes(r));
    const now = Date.now();
    const range = RANGES.find((x) => x.id === s.range) || RANGES[4];
    const t0 = range.days ? startOf(now - (range.days - 1) * DAY, 'day') : matching.length ? matching[0].t : now;
    const inRange = matching.filter((r) => r.t >= t0 && r.t <= now);

    let unit = s.unit;
    if (unit === 'auto') {
      if (range.unit) unit = range.unit;
      else {
        const span = (inRange.length ? inRange[inRange.length - 1].t : now) - t0;
        unit = span <= 2 * DAY ? 'run' : span <= 60 * DAY ? 'day' : span <= 548 * DAY ? 'week' : 'month';
      }
    }

    const groups = new Map();
    for (const r of inRange) {
      const k = split ? vk(split.get(r)) : 'all';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    const series = [], other = [];
    for (const k of split ? split.values : ['all']) {
      if (!groups.has(k)) continue;
      const gi = split ? split.values.indexOf(k) : 0;
      if (gi >= SERIES.length) { other.push(...groups.get(k)); continue; }
      series.push({ key: k, name: split ? split.fmt(JSON.parse(k)) : def.name, color: SERIES[gi], runs: groups.get(k) });
    }
    if (other.length) series.push({ key: 'other', name: 'Other', color: OTHER, runs: other.sort((a, b) => a.t - b.t) });
    for (const se of series) se.points = bucketize(se.runs, unit);

    let change = null;
    if (split) change = { note: 'Shown when comparing a single line' };
    else if (inRange.length) {
      if (range.days) {
        const prev = matching.filter((r) => r.t >= t0 - range.days * DAY && r.t < t0);
        change = prev.length
          ? { pct: (avgOf(inRange) - avgOf(prev)) / Math.max(1, Math.abs(avgOf(prev))), note: `vs the ${range.days} days before` }
          : { note: `No runs in the ${range.days} days before` };
      } else {
        const p = series[0] ? series[0].points : [];
        change = p.length > 1
          ? { pct: (p[p.length - 1].avg - p[0].avg) / Math.max(1, Math.abs(p[0].avg)), note: `Latest ${UNIT_NAME[unit]} vs first` }
          : { note: `Needs runs on more than one ${UNIT_NAME[unit]}` };
      }
    }
    return { def, facets, pool, matching, inRange, split, t0, now, unit, range, series, change, passes };
  }

  render() {
    const s = this.st;
    const m = (this.model = this.compute());
    this.hover = -1;

    document.querySelectorAll('#pg-range .chip').forEach((c) => c.classList.toggle('active', c.dataset.range === s.range));
    const unitSel = $('#pg-unit');
    const autoUnit = s.unit === 'auto' ? m.unit : m.range.unit || 'day';
    unitSel.replaceChildren(
      h('option', { value: 'auto' }, `Auto (${autoUnit === 'run' ? 'each run' : 'per ' + UNIT_NAME[autoUnit]})`),
      h('option', { value: 'run' }, 'Each run'), h('option', { value: 'day' }, 'Per day'), h('option', { value: 'week' }, 'Per week'), h('option', { value: 'month' }, 'Per month'),
    );
    unitSel.value = s.unit;
    const metricSel = $('#pg-metric');
    metricSel.value = s.metric;
    metricSel.disabled = m.unit === 'run';

    // One select per setting that varies between runs; settings that never varied are listed as text.
    const box = $('#pg-filters'), fixed = [];
    box.replaceChildren();
    for (const f of m.facets) {
      if (f.values.length === 0) continue;
      if (f.values.length === 1) { fixed.push(f.fmt(JSON.parse(f.values[0]))); continue; }
      const sel = h('select', { 'data-facet': f.key, disabled: m.split === f });
      sel.append(h('option', { value: '*' }, `Any ${f.label.toLowerCase()}`));
      for (const v of f.values) {
        const n = m.pool.filter((r) => vk(f.get(r)) === v && m.passes(r, f)).length;
        sel.append(h('option', { value: v }, `${f.fmt(JSON.parse(v))} (${n})`));
      }
      sel.value = m.split === f ? '*' : s.filters[f.key] || '*';
      sel.addEventListener('change', () => { s.filters[f.key] = sel.value; this.render(); $(`[data-facet="${f.key}"]`)?.focus(); });
      box.append(h('label', { class: 'pg-ctl' }, h('span', {}, f.label), sel));
    }
    const varying = m.facets.filter((f) => f.values.length > 1);
    if (varying.length) {
      const sp = h('select', { id: 'pg-split' }, h('option', { value: '' }, 'One line'), ...varying.map((f) => h('option', { value: f.key }, `One line per ${f.label.toLowerCase()}`)));
      sp.value = m.split ? m.split.key : '';
      sp.addEventListener('change', () => { s.split = sp.value; this.render(); $('#pg-split')?.focus(); });
      box.append(h('label', { class: 'pg-ctl' }, h('span', {}, 'Compare'), sp));
    }
    $('#pg-fixed').textContent = fixed.length ? `Same in every run: ${fixed.join(' · ')}` : '';

    // Stat tiles for everything in range.
    const runs = m.inRange;
    const tile = (label, value, sub, cls) => h('div', { class: 'pg-tile' }, h('span', {}, label), h('b', { class: cls || '' }, value), sub ? h('small', {}, sub) : null);
    if (runs.length) {
      const best = runs.reduce((a, r) => (r.s > a.s ? r : a), runs[0]);
      const ch = m.change;
      const chTile = ch && ch.pct != null
        ? tile('Change in average', `${ch.pct >= 0 ? '▲' : '▼'} ${Math.abs(ch.pct * 100).toFixed(1)}%`, ch.note, ch.pct >= 0 ? 'up' : 'down')
        : tile('Change in average', '—', ch ? ch.note : '');
      $('#pg-tiles').replaceChildren(
        tile('Runs', runs.length.toLocaleString(), m.split ? 'All lines combined' : m.range.label),
        tile('Best score', num(best.s), fmtDate(best.t, { month: 'short', day: 'numeric', year: 'numeric' })),
        tile('Average score', num(avgOf(runs)), `Accuracy ${((runs.reduce((a, r) => a + (r.a || 0), 0) / runs.length) * 100).toFixed(1)}%`),
        chTile,
      );
    } else $('#pg-tiles').replaceChildren();

    const metricName = s.metric === 'best' ? 'best score' : 'average score';
    $('#pg-title').textContent = m.unit === 'run' ? `${m.def.name}: score of each run` : `${m.def.name}: ${metricName} per ${UNIT_NAME[m.unit]}`;
    $('#pg-legend').replaceChildren(...(m.series.length > 1 ? m.series.map((se) => h('span', { class: 'pg-key' }, h('i', { style: `border-color:${se.color}` }), se.name)) : []));
    const empty = $('#pg-empty');
    if (!m.pool.length) empty.textContent = 'No finished runs of this mode yet. Complete a timed run and it will show up here.';
    else if (!m.matching.length) empty.textContent = 'No runs match these settings.';
    else if (!runs.length) empty.textContent = `No runs with these settings in the ${m.range.label.toLowerCase()}. Try a longer time range.`;
    else empty.textContent = '';
    empty.classList.toggle('hidden', !empty.textContent);

    $('#pg-tablebtn').textContent = s.table ? 'Hide table' : 'Show table';
    $('#pg-tablebtn').disabled = !runs.length;
    $('#pg-table').classList.toggle('hidden', !s.table || !runs.length);
    if (s.table && runs.length) this.renderTable();
    this.draw();
  }

  renderTable() {
    const m = this.model, split = m.series.length > 1;
    const rows = [];
    for (const se of m.series) for (const p of se.points) rows.push({ p, se });
    rows.sort((a, b) => b.p.x - a.p.x);
    const head = h('tr', {}, h('th', {}, m.unit === 'run' ? 'Run' : 'Period'), split ? h('th', {}, 'Line') : null, h('th', {}, 'Runs'), h('th', {}, 'Average'), h('th', {}, 'Best'), h('th', {}, 'Accuracy'));
    const body = rows.map(({ p, se }) => h('tr', {},
      h('td', {}, bucketLabel(p.x, m.unit)),
      split ? h('td', {}, h('i', { class: 'pg-swatch', style: `border-color:${se.color}` }), se.name) : null,
      h('td', {}, p.n), h('td', {}, num(p.avg)), h('td', {}, num(p.best)), h('td', {}, `${(p.acc * 100).toFixed(1)}%`)));
    $('#pg-table').replaceChildren(h('table', {}, h('thead', {}, head), h('tbody', {}, ...body)));
  }

  // ---------- chart ----------
  draw() {
    const m = this.model, cv = this.cv;
    if (!m || !this.visible) return;
    const wrap = cv.parentElement, W = Math.max(320, wrap.clientWidth), H = 300, dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const key = m.unit === 'run' ? 'avg' : this.st.metric;
    const pts = m.series.flatMap((se) => se.points);
    this.tip.classList.add('hidden');
    cv.setAttribute('aria-label', pts.length ? `${$('#pg-title').textContent}. ${pts.length} points. Show table for exact values.` : 'No data');
    if (!pts.length) { this.xs = []; this.geom = null; return; }

    const vals = pts.map((p) => p[key]);
    const vMin = Math.min(...vals), vMax = Math.max(...vals);
    const pad = (vMax - vMin || Math.max(1, Math.abs(vMax) * 0.1)) * 0.12;
    const yt = niceTicks(vMin >= 0 ? Math.max(0, vMin - pad) : vMin - pad, vMax + pad, 5);
    const xsAll = pts.map((p) => p.x);
    let x0, x1;
    if (m.unit === 'run') { x0 = Math.min(...xsAll); x1 = Math.max(...xsAll); }
    else { x0 = startOf(m.t0, m.unit); x1 = Math.max(startOf(m.now, m.unit), Math.max(...xsAll)); }
    if (x1 - x0 < 1) { const half = m.unit === 'run' ? 30 * 60e3 : (addUnit(x0, m.unit) - x0) / 2; x0 -= half; x1 += half; }
    else { const p = (x1 - x0) * 0.02; x0 -= p; x1 += p; }

    c.font = FONT;
    const L = Math.ceil(Math.max(...yt.ticks.map((v) => c.measureText(num(v)).width))) + 14, T = 14, B = 30;
    const py = (v) => T + (1 - (v - yt.lo) / (yt.hi - yt.lo)) * (H - T - B);
    // Direct end labels: the latest value for one line; line names for 2-4 lines unless they would collide.
    const ends = m.series.map((se) => se.points[se.points.length - 1]);
    let endText = null;
    if (m.series.length === 1) endText = [num(ends[0][key])];
    else if (m.series.length <= 4) {
      const ys = ends.map((p) => py(p[key])).sort((a, b) => a - b);
      if (ys.every((y, i) => i === 0 || y - ys[i - 1] >= 15)) endText = m.series.map((se) => se.name);
    }
    const R = endText ? Math.ceil(Math.max(...endText.map((t) => c.measureText(t).width))) + 18 : 16;
    const px = (t) => L + ((t - x0) / (x1 - x0)) * (W - L - R);
    this.geom = { px, py, W, T, key };

    // Gridlines, baseline, tick labels.
    c.lineWidth = 1;
    c.strokeStyle = C.grid;
    c.beginPath();
    for (const v of yt.ticks) { const y = Math.round(py(v)) + 0.5; c.moveTo(L, y); c.lineTo(W - R, y); }
    c.stroke();
    c.strokeStyle = C.axis;
    c.beginPath();
    c.moveTo(L, Math.round(H - B) + 0.5);
    c.lineTo(W - R, Math.round(H - B) + 0.5);
    c.stroke();
    c.fillStyle = C.ink2;
    c.textAlign = 'right';
    for (const v of yt.ticks) c.fillText(num(v), L - 8, py(v) + 4);
    c.textAlign = 'center';
    let lastRight = -Infinity;
    for (const tk of timeTicks(x0, x1, Math.max(2, Math.floor((W - L - R) / 95)))) {
      const x = px(tk.t), w = c.measureText(tk.label).width;
      if (x - w / 2 < lastRight + 8 || x < L - 2 || x > W - R + 2) continue;
      c.fillText(tk.label, x, H - B + 19);
      lastRight = x + w / 2;
    }

    // Crosshair snaps to the nearest data position.
    this.xs = [...new Set(xsAll)].sort((a, b) => a - b);
    if (this.hover >= this.xs.length) this.hover = this.xs.length - 1;
    const hx = this.hover >= 0 ? this.xs[this.hover] : null;
    if (hx != null) {
      c.strokeStyle = C.axis;
      c.beginPath();
      c.moveTo(Math.round(px(hx)) + 0.5, T);
      c.lineTo(Math.round(px(hx)) + 0.5, H - B);
      c.stroke();
    }

    // 2px lines; 8px markers with a 2px surface ring.
    for (const se of m.series) {
      c.strokeStyle = se.color;
      c.lineWidth = 2;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.beginPath();
      se.points.forEach((p, i) => (i ? c.lineTo(px(p.x), py(p[key])) : c.moveTo(px(p.x), py(p[key]))));
      c.stroke();
      const showAll = se.points.length <= 60;
      se.points.forEach((p, i) => {
        const hot = p.x === hx;
        if (!showAll && !hot && i !== se.points.length - 1) return;
        const r = hot ? 5 : 4;
        c.fillStyle = C.surface;
        c.beginPath(); c.arc(px(p.x), py(p[key]), r + 2, 0, Math.PI * 2); c.fill();
        c.fillStyle = se.color;
        c.beginPath(); c.arc(px(p.x), py(p[key]), r, 0, Math.PI * 2); c.fill();
      });
    }

    if (endText) {
      c.textAlign = 'left';
      ends.forEach((p, i) => {
        c.fillStyle = m.series.length === 1 ? C.ink : C.ink2;
        c.fillText(endText[i], px(p.x) + 10, py(p[key]) + 4);
      });
    }

    if (hx != null) this.showTip(hx);
  }

  showTip(x) {
    const m = this.model, g = this.geom, tip = this.tip;
    const rows = [];
    for (const se of m.series) {
      const p = se.points.find((q) => q.x === x);
      if (!p) continue;
      const name = m.series.length > 1 ? se.name : m.unit === 'run' ? 'score' : g.key === 'best' ? 'best' : 'average';
      const acc = `${(p.acc * 100).toFixed(1)}% accuracy`;
      const extra = m.unit === 'run' ? acc : `${g.key === 'best' ? `average ${num(p.avg)}` : `best ${num(p.best)}`} · ${p.n} run${p.n === 1 ? '' : 's'} · ${acc}`;
      rows.push(h('div', { class: 'pg-tip-row' }, h('i', { style: `border-color:${se.color}` }), h('b', {}, num(p[g.key])), h('span', {}, name), h('small', {}, extra)));
    }
    tip.replaceChildren(h('div', { class: 'pg-tip-head' }, bucketLabel(x, m.unit)), ...rows);
    tip.classList.remove('hidden');
    const left = g.px(x), tw = tip.offsetWidth;
    tip.style.left = `${left + 14 + tw > g.W ? Math.max(0, left - 14 - tw) : left + 14}px`;
    tip.style.top = `${g.T}px`;
  }

  pointer(e) {
    if (!this.geom || !this.xs.length) return;
    const mx = e.clientX - this.cv.getBoundingClientRect().left;
    let best = 0, bd = Infinity;
    this.xs.forEach((x, i) => { const d = Math.abs(this.geom.px(x) - mx); if (d < bd) { bd = d; best = i; } });
    if (best !== this.hover) { this.hover = best; this.draw(); }
  }

  // Keyboard / controller: move the crosshair one data position.
  step(dir) {
    if (!this.xs.length) return;
    this.hover = this.hover < 0 ? this.xs.length - 1 : Math.max(0, Math.min(this.xs.length - 1, this.hover + dir));
    this.draw();
  }

  // ---------- backup ----------
  exportFile() {
    const blob = new Blob([JSON.stringify(exportData())], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `aim-forge-progress-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    $('#pg-note').textContent = `Exported ${getRuns().length} runs.`;
  }

  async importFile(file) {
    if (!file) return;
    try {
      const added = importData(JSON.parse(await file.text()));
      const mode = this.st.mode;
      this.open(mode);
      $('#pg-note').textContent = `Imported ${added} new run${added === 1 ? '' : 's'}.`;
    } catch (err) {
      $('#pg-note').textContent = `Import failed: ${(err && err.message) || err}`;
    }
    $('#pg-file').value = '';
  }
}
