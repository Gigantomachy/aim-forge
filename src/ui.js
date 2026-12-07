import { MODES, CATS, modeOpts, optSig } from './modes.js';
import { GAMES, WEAPON_PRESETS, AA_PRESETS, mouseDegPerCount, cm360 } from './settings.js';
import { getRecord } from './stats.js';
import { drawCrosshair } from './hud.js';
import { ProgressView } from './progress.js';
import { clamp } from './util.js';

const $ = (sel) => document.querySelector(sel);
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const fmtNum = (v, step) => {
  const dec = String(step).includes('.') ? String(step).split('.')[1].length : 0;
  return Number(v).toFixed(dec);
};
const entries = (obj) => () => Object.entries(obj).map(([k, v]) => [k, v.label]);
const INPUT_LABEL = { mouse: 'Mouse', 'mouse+aa': 'Mouse + assist', pad: 'Controller', 'pad+aa': 'Controller + assist' };

export const TABS = [
  {
    id: 'mouse', label: 'Mouse', items: [
      { type: 'header', label: 'Sensitivity' },
      { key: 'mouseSensMode', type: 'select', label: 'Enter sensitivity as', options: [['game', 'In-game value (match a game)'], ['cm360', 'cm per 360°']] },
      { key: 'mouseGame', type: 'select', label: 'Game', options: entries(GAMES), showIf: (s) => s.mouseSensMode === 'game' },
      { key: 'mouseSens', type: 'range', label: 'In-game sensitivity', min: 0.01, max: 20, step: 0.001, hardMax: 500, showIf: (s) => s.mouseSensMode === 'game' },
      { key: 'mouseCm360', type: 'range', label: 'cm per 360°', help: 'Battlefield 6 and many converters show this number directly', min: 5, max: 120, step: 0.1, unit: 'cm', showIf: (s) => s.mouseSensMode === 'cm360' },
      { key: 'mouseDpi', type: 'number', label: 'Mouse DPI', min: 100, max: 32000, step: 50 },
      { type: 'info', text: (s) => `${cm360(s).toFixed(2)} cm/360 · ${(cm360(s) / 2.54).toFixed(2)} in/360 · ${mouseDegPerCount(s).toFixed(5)}° per count` },
      { key: 'mouseVertMult', type: 'range', label: 'Vertical multiplier', min: 0.2, max: 2, step: 0.01 },
      { key: 'mouseAdsMult', type: 'range', label: 'ADS multiplier', help: 'On top of the scaling chosen in the ADS tab', min: 0.2, max: 2, step: 0.01 },
      { key: 'mouseInvertY', type: 'toggle', label: 'Invert Y' },
      { key: 'mouseRaw', type: 'toggle', label: 'Raw input', help: 'Skips Windows pointer acceleration (Chrome/Edge). Takes effect next time the mouse is captured.' },
    ],
  },
  {
    id: 'controller', label: 'Controller', items: [
      { type: 'padviz' },
      { type: 'padcal' },
      { type: 'header', label: 'Look' },
      { key: 'padSpeedH', type: 'range', label: 'Horizontal turn speed', unit: '°/s', min: 30, max: 720, step: 5 },
      { key: 'padSpeedV', type: 'range', label: 'Vertical turn speed', unit: '°/s', min: 30, max: 600, step: 5 },
      { key: 'padCurve', type: 'select', label: 'Response curve', options: [['linear', 'Linear'], ['dynamic', 'Dynamic (slow center, fast edge)'], ['exponential', 'Exponential (custom exponent)']] },
      { key: 'padExponent', type: 'range', label: 'Curve exponent', min: 1, max: 4, step: 0.05, showIf: (s) => s.padCurve === 'exponential' },
      { key: 'padInnerDz', type: 'range', label: 'Inner deadzone', min: 0, max: 0.4, step: 0.005 },
      { key: 'padOuterDz', type: 'range', label: 'Outer deadzone', help: 'Stick deflection that counts as 100%', min: 0.6, max: 1, step: 0.005 },
      { key: 'padDzShape', type: 'select', label: 'Deadzone shape', options: [['radial', 'Radial'], ['axial', 'Axial (per axis)']] },
      { key: 'padAdsMult', type: 'range', label: 'ADS multiplier', min: 0.2, max: 2, step: 0.01 },
      { key: 'padInvertY', type: 'toggle', label: 'Invert Y' },
      { type: 'header', label: 'Turn boost' },
      { key: 'padBoost', type: 'toggle', label: 'Turn boost', help: 'Extra turn speed when the stick is held fully sideways (Apex/BF-style acceleration)' },
      { key: 'padBoostSpeed', type: 'range', label: 'Extra speed', unit: '°/s', min: 0, max: 400, step: 5, showIf: (s) => s.padBoost },
      { key: 'padBoostDelay', type: 'range', label: 'Delay before boost', unit: 's', min: 0, max: 0.6, step: 0.01, showIf: (s) => s.padBoost },
      { key: 'padBoostRamp', type: 'range', label: 'Ramp-up time', unit: 's', min: 0.05, max: 1.5, step: 0.05, showIf: (s) => s.padBoost },
      { type: 'header', label: 'Buttons' },
      { key: 'padLayout', type: 'select', label: 'Fire / aim on', options: [['triggers', 'R2 / L2 (triggers)'], ['bumpers', 'R1 / L1 (bumpers)']] },
      { key: 'padTriggerThreshold', type: 'range', label: 'Trigger actuation point', help: 'Lower = hair trigger', min: 0.02, max: 0.9, step: 0.01 },
      { key: 'padMoveDz', type: 'range', label: 'Left stick deadzone', min: 0, max: 0.4, step: 0.005 },
      { key: 'padRumble', type: 'toggle', label: 'Rumble' },
      { type: 'note', text: 'R2 fire · L2 aim · □ reload · Options pause · Create restart · left stick moves in Combat/Sandbox modes. Browsers cannot drive DualSense adaptive triggers, and the Edge back paddles only work if remapped to standard buttons in its profile.' },
    ],
  },
  {
    id: 'aa', label: 'Aim Assist', items: [
      { key: 'aaPreset', type: 'select', label: 'Preset', options: entries(AA_PRESETS) },
      { key: 'aaApplyTo', type: 'select', label: 'Applies to', options: [['controller', 'Controller only'], ['both', 'Controller and mouse']] },
      { type: 'note', text: 'Changing any value below switches the preset to Custom.' },
      { type: 'header', label: 'Slowdown and rotation' },
      { key: 'aaSlowdown', type: 'range', label: 'Slowdown', help: 'How much look speed drops on target. 0.35 = 35% slower', min: 0, max: 0.9, step: 0.01 },
      { key: 'aaRotation', type: 'range', label: 'Rotational strength', help: 'Share of the target’s movement your aim follows on its own. 0.6 = 60%', min: 0, max: 1.5, step: 0.01 },
      { key: 'aaRequireInput', type: 'toggle', label: 'Rotation only while you move or aim', help: 'CoD-style: you must be touching a stick (or the mouse)' },
      { key: 'aaPull', type: 'range', label: 'Magnetism (pull)', unit: '°/s', help: 'Constant pull toward the target. Most modern games keep this at 0', min: 0, max: 20, step: 0.5 },
      { key: 'aaBubble', type: 'range', label: 'Bubble size', unit: '× target', help: 'How far from a target the assist starts', min: 1, max: 6, step: 0.05 },
      { key: 'aaHipScale', type: 'range', label: 'Hip-fire strength', help: 'Multiplier when not aiming down sights', min: 0, max: 1, step: 0.01 },
      { key: 'aaMaxRange', type: 'range', label: 'Max range', unit: 'm', min: 5, max: 120, step: 1 },
      { key: 'aaTargetPoint', type: 'select', label: 'Assist aims at', options: [['chest', 'Chest / center'], ['head', 'Head']] },
      { type: 'header', label: 'Zoom snap' },
      { key: 'aaSnap', type: 'toggle', label: 'Snap on ADS', help: 'Aiming down sights near a target turns you toward it' },
      { key: 'aaSnapStrength', type: 'range', label: 'Snap strength', help: '1 = all the way onto the target', min: 0, max: 1, step: 0.01, showIf: (s) => s.aaSnap },
      { key: 'aaSnapTime', type: 'range', label: 'Snap duration', unit: 's', min: 0.03, max: 0.4, step: 0.01, showIf: (s) => s.aaSnap },
      { key: 'aaSnapBubbleMult', type: 'range', label: 'Snap bubble', unit: '× bubble', min: 1, max: 3, step: 0.05, showIf: (s) => s.aaSnap },
      { type: 'header', label: 'Debug' },
      { key: 'aaShowBubble', type: 'toggle', label: 'Show assist bubbles', help: 'Circles around targets; green while rotation is pulling you' },
    ],
  },
  {
    id: 'weapon', label: 'Weapon & Recoil', items: [
      { key: 'useModeWeapons', type: 'toggle', label: 'Trainer modes use laser/beam', help: 'Turn off to use your loadout weapon (with recoil) in every mode' },
      { key: 'weaponPreset', type: 'select', label: 'Loadout weapon', options: entries(WEAPON_PRESETS) },
      { key: 'recoilEnabled', type: 'toggle', label: 'Recoil' },
      { key: 'recoilScale', type: 'range', label: 'Recoil strength', min: 0, max: 2.5, step: 0.05, showIf: (s) => s.recoilEnabled },
      { key: 'padRecoilReduction', type: 'range', label: 'Controller recoil reduction', help: 'Less recoil when using a controller. Battlefield 6 currently uses 0.05 (5%). 0 = same as mouse', min: 0, max: 0.5, step: 0.01, showIf: (s) => s.recoilEnabled },
      { key: 'spreadEnabled', type: 'toggle', label: 'Bullet spread' },
      { key: 'infiniteAmmo', type: 'toggle', label: 'Infinite ammo', help: 'Off = magazines and reloads (□ / R)' },
      { key: 'shakeScale', type: 'range', label: 'Screen shake (visual only)', min: 0, max: 2, step: 0.05 },
      { type: 'header', label: 'Tuning (any edit switches the loadout to Custom)' },
      { key: 'wAuto', type: 'toggle', label: 'Full auto' },
      { key: 'wRpm', type: 'range', label: 'Fire rate', unit: 'RPM', min: 30, max: 1400, step: 10 },
      { key: 'wDamage', type: 'range', label: 'Damage per bullet', help: 'Bots have 100 HP', min: 5, max: 200, step: 1 },
      { key: 'wHeadMult', type: 'range', label: 'Headshot multiplier', min: 1, max: 4, step: 0.05 },
      { key: 'wMag', type: 'range', label: 'Magazine size', min: 1, max: 200, step: 1 },
      { key: 'wReload', type: 'range', label: 'Reload time', unit: 's', min: 0.3, max: 6, step: 0.1 },
      { type: 'header', label: 'Recoil pattern' },
      { key: 'wPattern', type: 'select', label: 'Pattern', options: [['random', 'Random within limits (CoD / Apex)'], ['polar', 'Polar: set direction with random spread (BF6)'], ['fixed', 'Fixed and learnable (CS / Valorant)']] },
      { key: 'wRecoilV', type: 'range', label: 'Kick per shot', unit: '°/shot', help: 'Vertical kick, or the total kick size for Polar', min: 0, max: 5, step: 0.01 },
      { key: 'wPolarAngle', type: 'range', label: 'Kick direction', unit: '° off vertical', help: 'Negative = up-left, positive = up-right', min: -60, max: 60, step: 1, showIf: (s) => s.wPattern === 'polar' },
      { key: 'wPolarVar', type: 'range', label: 'Direction spread', unit: '° total', help: 'Each shot picks a random direction within this range around the kick direction', min: 0, max: 90, step: 1, showIf: (s) => s.wPattern === 'polar' },
      { key: 'wRecoilH', type: 'range', label: 'Horizontal kick', unit: '±°/shot', min: 0, max: 2, step: 0.01, showIf: (s) => s.wPattern !== 'polar' },
      { key: 'wRecoilBias', type: 'range', label: 'Horizontal drift', unit: '°/shot', help: 'Negative = left, positive = right', min: -1, max: 1, step: 0.01, showIf: (s) => s.wPattern !== 'polar' },
      { key: 'wFirstShot', type: 'range', label: 'First-shot kick multiplier', min: 0, max: 3, step: 0.05 },
      { key: 'wRamp', type: 'range', label: 'Recoil ramp-up', unit: 'shots', help: 'Kick grows from 60% to 100% over this many shots (0 = off)', min: 0, max: 20, step: 1 },
      { key: 'wKickTime', type: 'range', label: 'Kick smoothing', unit: 'ms', min: 5, max: 200, step: 1 },
      { key: 'wAdsRecoil', type: 'range', label: 'ADS recoil multiplier', min: 0.2, max: 1.5, step: 0.01 },
      { key: 'wRecovery', type: 'toggle', label: 'Recoil recovery', help: 'On: your view drifts back after you stop firing (CS/Valorant/Apex-like). Off: you pull down yourself (CoD/BF)' },
      { key: 'wRecoverySpeed', type: 'range', label: 'Recovery speed', min: 1, max: 30, step: 0.5, showIf: (s) => s.wRecovery },
      { key: 'wRecoveryDelay', type: 'range', label: 'Recovery delay', unit: 'ms', min: 0, max: 500, step: 5, showIf: (s) => s.wRecovery },
      { key: 'wVisualKick', type: 'range', label: 'Visual kick', unit: '°', help: 'Camera punch that does not move your aim', min: 0, max: 3, step: 0.05 },
      { type: 'header', label: 'Spread, zoom and model' },
      { key: 'wSpreadHip', type: 'range', label: 'Hip-fire spread', unit: '°', min: 0, max: 8, step: 0.05 },
      { key: 'wSpreadAds', type: 'range', label: 'ADS spread', unit: '°', min: 0, max: 3, step: 0.05 },
      { key: 'wBloom', type: 'range', label: 'Bloom per shot', unit: '°', min: 0, max: 1, step: 0.01 },
      { key: 'wAdsZoom', type: 'range', label: 'ADS zoom', unit: '×', min: 1, max: 8, step: 0.05 },
      { key: 'wScope', type: 'toggle', label: 'Scope overlay when zoomed' },
      { key: 'wModel', type: 'select', label: 'Model', options: [['rifle', 'Rifle'], ['smg', 'SMG'], ['lmg', 'LMG'], ['pistol', 'Pistol'], ['sniper', 'Sniper']] },
      { key: 'wSound', type: 'select', label: 'Sound', options: [['rifle', 'Rifle'], ['laser', 'Laser'], ['sniper', 'Heavy'], ['none', 'None']] },
    ],
  },
  {
    id: 'ads', label: 'ADS', items: [
      { key: 'adsEnabled', type: 'toggle', label: 'Aim down sights', help: 'Right mouse button / L2' },
      { key: 'adsMode', type: 'select', label: 'ADS input', options: [['hold', 'Hold'], ['toggle', 'Toggle']] },
      { key: 'adsTime', type: 'range', label: 'ADS speed', unit: 's', help: 'Time to fully zoom in', min: 0, max: 0.5, step: 0.01 },
      { key: 'adsSensScaling', type: 'select', label: 'ADS sensitivity scaling', help: 'Zoom-relative slows you in proportion to the zoom, so things cross the screen at the same speed as hip-fire', options: [['focal', 'Zoom-relative (0% monitor distance)'], ['none', 'None: same degrees per count as hip-fire']] },
      { type: 'note', text: 'The zoom amount is set per weapon (Weapon & Recoil > ADS zoom). Per-input multipliers are in the Mouse and Controller tabs.' },
      { key: 'hideCrosshairAds', type: 'toggle', label: 'Hide crosshair while ADS', help: 'The red dot takes over' },
      { key: 'showViewmodel', type: 'toggle', label: 'Show weapon model' },
      { key: 'viewmodelFov', type: 'range', label: 'Weapon FOV', unit: '°', min: 40, max: 90, step: 1 },
    ],
  },
  {
    id: 'video', label: 'Video & HUD', items: [
      { key: 'fov', type: 'range', label: 'Field of view', unit: '°', min: 50, max: 130, step: 1 },
      { key: 'fovType', type: 'select', label: 'FOV measured', help: 'CoD and Battlefield 6 both use horizontal. Match your in-game value so targets look the same size', options: [['horizontal', 'Horizontal'], ['vertical', 'Vertical (older Battlefield games)']] },
      { key: 'renderScale', type: 'range', label: 'Render scale', min: 0.5, max: 2, step: 0.05 },
      { key: 'showFps', type: 'toggle', label: 'Show FPS' },
      { type: 'header', label: 'Crosshair' },
      { type: 'crosspreview' },
      { key: 'crossStyle', type: 'select', label: 'Style', options: [['cross', 'Cross'], ['tcross', 'T-cross'], ['dot', 'Dot'], ['circle', 'Circle']] },
      { key: 'crossColor', type: 'color', label: 'Color' },
      { key: 'crossSize', type: 'range', label: 'Length', unit: 'px', min: 1, max: 30, step: 1 },
      { key: 'crossGap', type: 'range', label: 'Gap', unit: 'px', min: 0, max: 20, step: 1 },
      { key: 'crossThick', type: 'range', label: 'Thickness', unit: 'px', min: 1, max: 8, step: 1 },
      { key: 'crossOutline', type: 'toggle', label: 'Outline' },
      { key: 'crossDot', type: 'toggle', label: 'Center dot' },
      { type: 'header', label: 'Feedback' },
      { key: 'hitmarkers', type: 'toggle', label: 'Hit markers' },
      { key: 'damageNumbers', type: 'toggle', label: 'Damage numbers' },
      { key: 'healthBars', type: 'toggle', label: 'Bot health bars' },
      { key: 'tracers', type: 'toggle', label: 'Tracers' },
      { key: 'decals', type: 'toggle', label: 'Bullet holes' },
      { key: 'targetColor', type: 'color', label: 'Sphere color', help: 'Applies to new targets' },
      { key: 'botColor', type: 'color', label: 'Bot color', help: 'Applies to new targets' },
      { key: 'botScale', type: 'range', label: 'Bot size', unit: '×', help: '1.0 is a 1.83 m soldier with gear, roughly a CoD or Battlefield player. Scales the hitbox too', min: 0.8, max: 1.4, step: 0.05 },
    ],
  },
  {
    id: 'audio', label: 'Audio', items: [
      { key: 'volume', type: 'range', label: 'Master volume', min: 0, max: 1, step: 0.01 },
      { key: 'hitVolume', type: 'range', label: 'Hit sounds', min: 0, max: 1, step: 0.01 },
    ],
  },
];

export class UI {
  constructor(game) {
    this.g = game;
    this.screens = { menu: $('#menu'), settings: $('#settings'), pause: $('#pause'), results: $('#results'), progress: $('#progress') };
    this.current = null;
    this.selected = MODES.some((m) => m.id === game.settings.lastMode) ? game.settings.lastMode : MODES[0].id;
    this.tab = 'mouse';
    this.settingsReturn = 'menu';
    this.infoEls = [];
    this.padviz = null;
    this.crossPrev = null;
    this.rep = null;
    this.statusT = 0;
    this.buildMenu();
    this.buildSettings();
    this.buildPause();
    this.buildResults();
    this.progress = new ProgressView(game);
    $('#pg-back').addEventListener('click', () => this.closeProgress());
    document.addEventListener('mousemove', () => document.body.classList.remove('pad-nav'));
  }

  // ---------- screens ----------
  hideAll() {
    for (const k in this.screens) this.screens[k].classList.add('hidden');
    if (this.progress) this.progress.close();
    this.current = null;
  }
  show(name) { this.hideAll(); this.screens[name].classList.remove('hidden'); this.current = name; }
  focusFirst(sel) {
    const el = sel ? this.screens[this.current]?.querySelector(sel) : this.focusables()[0];
    if (el) el.focus({ preventScroll: false });
  }

  showMenu() {
    this.renderModeDetail();
    this.show('menu');
    this.focusFirst('.mode-card.selected');
  }
  showPause() { this.show('pause'); this.focusFirst('#p-resume'); }

  // ---------- main menu ----------
  buildMenu() {
    const list = $('#mode-list');
    list.innerHTML = '';
    for (const [cat, info] of Object.entries(CATS)) {
      const modes = MODES.filter((m) => m.cat === cat);
      if (!modes.length) continue;
      const grid = h('div', { class: 'cards' });
      for (const m of modes) {
        grid.append(h('button', {
          class: 'mode-card', 'data-mode': m.id,
          onclick: () => { this.select(m.id); $('#start-btn').focus(); },
          ondblclick: () => this.startSelected(),
        }, h('b', {}, m.name), h('span', {}, m.short)));
      }
      list.append(h('section', { class: 'cat', style: `--cat:${info.color}` }, h('h3', {}, info.label), grid));
    }
    const chips = $('#md-chips');
    for (const d of [30, 60, 90, 120]) chips.append(h('button', { class: 'chip', 'data-dur': d, onclick: () => { this.g.setSetting('duration', d); this.renderModeDetail(); } }, `${d}s`));
    const qw = $('#q-weapon');
    for (const [k, v] of Object.entries(WEAPON_PRESETS)) qw.append(h('option', { value: k }, v.short));
    qw.addEventListener('change', () => { this.g.setSetting('weaponPreset', qw.value); this.renderModeDetail(); });
    const qa = $('#q-aa');
    for (const [k, v] of Object.entries(AA_PRESETS)) qa.append(h('option', { value: k }, v.short));
    qa.addEventListener('change', () => { this.g.setSetting('aaPreset', qa.value); this.renderModeDetail(); });
    $('#q-loadout').addEventListener('change', (e) => { this.g.setSetting('useModeWeapons', !e.target.checked); this.renderModeDetail(); });
    $('#q-recoil').addEventListener('change', (e) => { this.g.setSetting('recoilEnabled', e.target.checked); this.renderModeDetail(); });
    $('#start-btn').addEventListener('click', () => this.startSelected());
    $('#menu-settings').addEventListener('click', () => this.openSettings('menu'));
    $('#menu-progress').addEventListener('click', () => this.openProgress(this.selected));
  }

  select(id) {
    this.selected = id;
    this.g.setSetting('lastMode', id);
    this.renderModeDetail();
  }

  startSelected() {
    this.g.startFromUI(this.selected);
  }

  renderModeDetail() {
    const m = MODES.find((x) => x.id === this.selected) || MODES[0];
    const s = this.g.settings, cat = CATS[m.cat];
    document.querySelectorAll('.mode-card').forEach((c) => c.classList.toggle('selected', c.dataset.mode === m.id));
    $('#mode-detail').style.setProperty('--cat', cat.color);
    $('#md-cat').textContent = cat.label;
    $('#md-name').textContent = m.name;
    $('#md-desc').textContent = m.desc;
    const trainer = !!m.weapon;
    const usesLoadout = !trainer || !s.useModeWeapons;
    const beam = !usesLoadout && m.weapon === 'beam';
    const weapon = usesLoadout ? `Loadout: ${WEAPON_PRESETS[s.weaponPreset].short}` : beam ? 'Beam: hold fire' : 'Laser: one click, one shot';
    const recoil = usesLoadout && s.recoilEnabled && s.weaponPreset !== 'laser' ? 'Recoil on' : 'No recoil';
    const tags = [m.timed ? `${s.duration}s` : 'Untimed', weapon, recoil, m.allowMove ? 'Movement on' : 'Stationary'];
    $('#md-tags').replaceChildren(...tags.map((t) => h('span', { class: 'tag' }, t)));

    // Options that only this mode has (e.g. target count).
    const opts = modeOpts(m, s);
    const optBox = $('#md-options');
    optBox.classList.toggle('hidden', !m.options);
    optBox.replaceChildren(...(m.options || []).map((opt) => h('div', { class: 'md-section' },
      h('label', {}, opt.label),
      h('div', { class: 'chips' }, ...opt.values.map((v, i) => h('button', {
        class: 'chip' + (opts[opt.key] === v ? ' active' : ''), 'data-opt': `${opt.key}:${v}`,
        onclick: () => { this.g.setModeOpt(m.id, opt.key, v); this.renderModeDetail(); $(`[data-opt="${opt.key}:${v}"]`)?.focus(); },
      }, opt.labels ? opt.labels[i] : String(v)))))));

    $('#md-duration').classList.toggle('hidden', !m.timed);
    document.querySelectorAll('#md-chips .chip').forEach((c) => c.classList.toggle('active', Number(c.dataset.dur) === s.duration));

    // Only show weapon settings when this mode actually uses the loadout weapon.
    $('#qr-loadout').classList.toggle('hidden', !trainer);
    $('#qr-weapon').classList.toggle('hidden', !usesLoadout);
    $('#qr-recoil').classList.toggle('hidden', !usesLoadout);
    $('#q-aa-label').textContent = s.aaApplyTo === 'both' ? 'Aim assist' : 'Aim assist (controller)';

    const pb = $('#md-pb');
    if (!m.timed) pb.replaceChildren(h('div', { class: 'muted' }, 'Sandbox modes are not scored.'));
    else {
      const sig = optSig(m, opts);
      const keyFor = (k) => [m.id, s.duration, k, sig].filter((x) => x !== '').join('|');
      const rows = Object.keys(INPUT_LABEL).map((k) => [k, getRecord(keyFor(k))]).filter(([, r]) => r && r.best);
      pb.replaceChildren(...(rows.length ? rows.map(([k, r]) => h('div', { class: 'pb-row' }, h('span', {}, INPUT_LABEL[k]), h('b', {}, r.best.score), h('small', {}, `${r.history.length} run${r.history.length === 1 ? '' : 's'}`))) : [h('div', { class: 'muted' }, `No ${s.duration}s runs with these options yet.`)]));
    }
    $('#q-weapon').value = s.weaponPreset;
    $('#q-aa').value = s.aaPreset;
    $('#q-loadout').checked = !s.useModeWeapons;
    $('#q-recoil').checked = s.recoilEnabled;
    this.renderHints(m, usesLoadout, beam);
  }

  // Footer: only the controls that matter for the selected mode.
  renderHints(m, usesLoadout, beam) {
    const s = this.g.settings;
    const fire = s.padLayout === 'bumpers' ? 'R1' : 'R2', ads = s.padLayout === 'bumpers' ? 'L1' : 'L2';
    const reload = usesLoadout && !s.infiniteAmmo;
    const mouse = [beam ? 'hold left click to fire' : 'left click fire', s.adsEnabled && 'right click aim', m.allowMove && 'WASD move', reload && 'R reload', 'T restart', 'Esc pause'];
    const pad = [beam ? `hold ${fire} to fire` : `${fire} fire`, s.adsEnabled && `${ads} aim`, m.allowMove && 'left stick move', reload && '□ reload', 'Create restart', 'Options pause'];
    $('#hint-mouse').textContent = mouse.filter(Boolean).join(' · ');
    $('#hint-pad').textContent = pad.filter(Boolean).join(' · ');
  }

  // ---------- settings ----------
  buildSettings() {
    const tabs = $('#settings-tabs');
    for (const t of TABS) tabs.append(h('button', { class: 'tab', 'data-tab': t.id, onclick: () => this.renderTab(t.id) }, t.label));
    $('#settings-back').addEventListener('click', () => this.closeSettings());
    $('#settings-reset').addEventListener('click', () => { this.g.resetTab(TABS.find((t) => t.id === this.tab)); this.renderTab(this.tab); });
  }

  openSettings(from) {
    this.settingsReturn = from;
    this.show('settings');
    this.renderTab(this.tab);
    this.focusFirst();
  }

  closeSettings() {
    if (this.settingsReturn === 'pause') this.showPause();
    else if (this.settingsReturn === 'results') { this.show('results'); this.focusFirst('#r-retry'); }
    else this.showMenu();
  }

  cycleTab(dir) {
    if (this.current !== 'settings') return;
    const i = TABS.findIndex((t) => t.id === this.tab);
    this.renderTab(TABS[(i + dir + TABS.length) % TABS.length].id);
    this.focusFirst();
  }

  renderTab(id, focusKey) {
    this.tab = id;
    const tab = TABS.find((t) => t.id === id);
    const s = this.g.settings;
    document.querySelectorAll('#settings-tabs .tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === id));
    const box = $('#settings-content');
    const scroll = box.scrollTop;
    box.replaceChildren();
    this.infoEls = [];
    this.padviz = null;
    this.crossPrev = null;
    for (const item of tab.items) {
      if (item.showIf && !item.showIf(s)) continue;
      box.append(this.row(item));
    }
    box.scrollTop = scroll;
    if (focusKey) {
      const el = box.querySelector(`[data-key="${focusKey}"]`);
      if (el) el.focus({ preventScroll: true });
    }
    this.refreshInfo();
  }

  set(key, v) { this.g.setSetting(key, v); }

  row(item) {
    const s = this.g.settings, key = item.key;
    if (item.type === 'header') return h('h4', { class: 'set-h' }, item.label);
    if (item.type === 'note') return h('p', { class: 'set-note' }, item.text);
    if (item.type === 'info') { const e = h('div', { class: 'set-info' }); this.infoEls.push([e, item.text]); return e; }
    if (item.type === 'padviz') {
      const cv = h('canvas', { class: 'padviz', width: 560, height: 150 });
      const name = h('div', { class: 'padname' });
      this.padviz = { cv, name };
      return h('div', { class: 'padbox' }, name, cv);
    }
    if (item.type === 'padcal') {
      const btn = h('button', { class: 'btn', 'data-key': 'padcal', onclick: () => this.startCal() }, this.cal ? 'Measuring…' : 'Measure drift');
      const msg = this.calMsg || 'Leave both sticks alone and press Measure. Each deadzone is then set just above where that stick rests.';
      return h('div', { class: 'row' }, h('div', { class: 'row-label' }, 'Stick drift check', h('small', {}, msg)), btn);
    }
    if (item.type === 'crosspreview') {
      const cv = h('canvas', { class: 'crossprev', width: 240, height: 90 });
      this.crossPrev = cv;
      return h('div', { class: 'padbox' }, cv);
    }
    const label = h('div', { class: 'row-label' }, item.label, item.help ? h('small', {}, item.help) : null);
    let ctrl;
    if (item.type === 'toggle') {
      const inp = h('input', { type: 'checkbox', 'data-key': key });
      inp.checked = !!s[key];
      inp.addEventListener('change', () => { this.set(key, inp.checked); this.renderTab(this.tab, key); });
      ctrl = h('label', { class: 'switch' }, inp, h('span'));
    } else if (item.type === 'select') {
      const sel = h('select', { 'data-key': key });
      const opts = typeof item.options === 'function' ? item.options() : item.options;
      for (const [v, l] of opts) sel.append(h('option', { value: v }, l));
      sel.value = String(s[key]);
      sel.addEventListener('change', () => { this.set(key, sel.value); this.renderTab(this.tab, key); });
      ctrl = sel;
    } else if (item.type === 'range') {
      const r = h('input', { type: 'range', min: item.min, max: item.max, step: item.step, 'data-key': key });
      r.value = s[key];
      const n = h('input', { type: 'number', class: 'num', min: item.min, max: item.hardMax ?? item.max, step: item.step, tabindex: '-1' });
      n.value = fmtNum(s[key], item.step);
      r.addEventListener('input', () => { const v = Number(r.value); n.value = fmtNum(v, item.step); this.set(key, v); this.refreshInfo(); });
      r.addEventListener('change', () => this.renderTab(this.tab, key));
      n.addEventListener('change', () => {
        const v = Number(n.value);
        if (!Number.isFinite(v)) return;
        this.set(key, clamp(v, item.min, item.hardMax ?? item.max));
        this.renderTab(this.tab, key);
      });
      ctrl = h('div', { class: 'range' }, r, n, item.unit ? h('span', { class: 'unit' }, item.unit) : null);
    } else if (item.type === 'number') {
      const n = h('input', { type: 'number', class: 'num wide', min: item.min, max: item.max, step: item.step, 'data-key': key });
      n.value = s[key];
      n.addEventListener('change', () => {
        const v = Number(n.value);
        if (!Number.isFinite(v)) return;
        this.set(key, clamp(v, item.min, item.max));
        this.renderTab(this.tab, key);
      });
      ctrl = n;
    } else if (item.type === 'color') {
      const c = h('input', { type: 'color', 'data-key': key });
      c.value = s[key];
      c.addEventListener('input', () => this.set(key, c.value));
      ctrl = c;
    }
    return h('div', { class: 'row' }, label, ctrl);
  }

  refreshInfo() {
    const s = this.g.settings;
    for (const [el, fn] of this.infoEls) el.textContent = fn(s);
  }

  drawPadViz(pad) {
    const { cv, name } = this.padviz, c = cv.getContext('2d'), s = this.g.settings;
    name.textContent = pad ? `${this.g.input.shortPadName()} (${pad.mapping === 'standard' ? 'standard mapping' : 'non-standard mapping: use Chrome or Edge'})` : 'No controller detected. Press any button on it.';
    name.classList.toggle('on', !!pad);
    c.clearRect(0, 0, cv.width, cv.height);
    const stick = (cx, x, y, label, dz) => {
      const R = 55;
      c.strokeStyle = '#3a4566'; c.lineWidth = 2;
      c.beginPath(); c.arc(cx, 75, R, 0, Math.PI * 2); c.stroke();
      if (dz > 0) { c.fillStyle = 'rgba(255,90,90,.18)'; c.beginPath(); c.arc(cx, 75, R * dz, 0, Math.PI * 2); c.fill(); }
      c.strokeStyle = 'rgba(78,240,192,.35)'; c.beginPath(); c.arc(cx, 75, R * s.padOuterDz, 0, Math.PI * 2); c.stroke();
      c.fillStyle = '#4ef0c0'; c.beginPath(); c.arc(cx + clamp(x, -1.2, 1.2) * R, 75 + clamp(y, -1.2, 1.2) * R, 6, 0, Math.PI * 2); c.fill();
      const raw = Math.hypot(x, y);
      c.fillStyle = raw > dz ? '#ffb86b' : '#8b94c0'; c.font = '12px system-ui'; c.textAlign = 'center'; c.fillText(`${label} · ${raw.toFixed(3)}`, cx, 146);
    };
    const ax = pad ? pad.axes : [0, 0, 0, 0];
    stick(80, ax[0] || 0, ax[1] || 0, 'Left stick (move)', s.padMoveDz);
    stick(220, ax[2] || 0, ax[3] || 0, 'Right stick (look)', s.padInnerDz);
    const trig = (x, v, label) => {
      c.fillStyle = '#1d2440'; c.fillRect(x, 20, 26, 110);
      c.fillStyle = v > s.padTriggerThreshold ? '#4ef0c0' : '#3d8bff'; c.fillRect(x, 130 - 110 * v, 26, 110 * v);
      c.fillStyle = '#ff5a5a'; c.fillRect(x - 3, 130 - 110 * s.padTriggerThreshold, 32, 2);
      c.fillStyle = '#8b94c0'; c.fillText(label, x + 13, 146);
    };
    trig(330, pad ? pad.buttons[6]?.value || 0 : 0, 'L2');
    trig(380, pad ? pad.buttons[7]?.value || 0 : 0, 'R2');
    c.textAlign = 'left'; c.fillStyle = '#c9d0f0'; c.font = '12px system-ui';
    const pressed = pad ? pad.buttons.map((b, i) => (b.pressed ? i : -1)).filter((i) => i >= 0) : [];
    c.fillText('Buttons down:', 430, 40);
    c.fillText(pressed.length ? pressed.join(', ') : '—', 430, 58);
    c.fillText('Red = deadzone', 430, 100);
    c.fillText('Green ring = 100%', 430, 118);
  }

  drawCrossPreview() {
    const cv = this.crossPrev, c = cv.getContext('2d');
    c.fillStyle = '#2b3044'; c.fillRect(0, 0, cv.width / 2, cv.height);
    c.fillStyle = '#a8b0c8'; c.fillRect(cv.width / 2, 0, cv.width / 2, cv.height);
    drawCrosshair(c, Math.round(cv.width / 4), Math.round(cv.height / 2), 1, this.g.settings, false);
    drawCrosshair(c, Math.round((cv.width * 3) / 4), Math.round(cv.height / 2), 1, this.g.settings, false);
  }

  // ---------- progress ----------
  openProgress(modeId, run) {
    this.progressReturn = this.current === 'results' ? 'results' : 'menu';
    this.show('progress');
    this.progress.open(modeId, run);
    this.focusFirst('#pg-mode');
  }

  closeProgress() {
    if (this.progressReturn === 'results') { this.show('results'); this.focusFirst('#r-retry'); }
    else this.showMenu();
  }

  // ---------- pause / results ----------
  buildPause() {
    $('#p-resume').addEventListener('click', () => this.g.resume());
    $('#p-restart').addEventListener('click', () => this.g.restart());
    $('#p-settings').addEventListener('click', () => this.openSettings('pause'));
    $('#p-end').addEventListener('click', () => this.g.endRun(true));
    $('#p-quit').addEventListener('click', () => this.g.quitToMenu());
  }

  buildResults() {
    $('#r-retry').addEventListener('click', () => this.g.restart());
    $('#r-settings').addEventListener('click', () => this.openSettings('results'));
    $('#r-menu').addEventListener('click', () => this.g.quitToMenu());
    $('#r-progress').addEventListener('click', () => this.openProgress(this.g.modeDef.id, this.g.lastRunEntry));
  }

  showResults(r, rec) {
    $('#res-mode').textContent = r.name + (r.duration ? ` · ${Math.round(r.duration)}s` : '');
    $('#res-score').textContent = r.scoring === 'none' ? 'Session' : r.score;
    let pbText = '';
    if (rec) pbText = rec.isPB ? (rec.prevBest == null ? 'First recorded run' : `New personal best! (previous ${rec.prevBest})`) : `Personal best: ${rec.best}`;
    else pbText = r.timed ? 'Ended early, so not recorded' : 'Sandbox session, not recorded';
    const pbEl = $('#res-pb');
    pbEl.textContent = pbText + (this.g.storageFull ? ' · Browser storage is full, so this run was not added to Progress' : '');
    pbEl.classList.toggle('pb', !!(rec && rec.isPB && rec.prevBest != null));
    const ms = (v) => (v == null ? '—' : `${Math.round(v * 1000)} ms`);
    const pct = (v) => `${(v * 100).toFixed(1)}%`;
    const stats = [
      [r.beam || r.scoring === 'tracking' ? 'Accuracy (on target while firing)' : 'Accuracy', pct(r.acc)],
      ['Kills', r.kills],
      r.beam || r.scoring === 'tracking' ? ['Time on target', pct(r.onTargetPct)] : ['Shots / hits', `${r.shots} / ${r.hits}`],
      ['Kills per minute', r.kpm.toFixed(1)],
    ];
    if (r.anyBot) stats.push(['Headshot rate', pct(r.hsPct)], ['Avg time-to-kill', ms(r.ttk)]);
    else stats.push(['Avg time per kill', ms(r.reaction)]);
    stats.push(['Input', INPUT_LABEL[r.input] || r.input], ['Weapon', r.weapon]);
    $('#res-stats').replaceChildren(...stats.map(([k, v]) => h('div', { class: 'stat' }, h('span', {}, k), h('b', {}, String(v)))));
    const hist = $('#res-hist');
    const H = rec ? rec.history.slice(-15) : [];
    if (H.length > 1) {
      const max = Math.max(...H.map((x) => x.score), 1);
      hist.replaceChildren(h('div', { class: 'hist-label' }, 'Recent runs'), h('div', { class: 'bars' }, ...H.map((x, i) => h('div', { class: 'bar' + (i === H.length - 1 ? ' last' : ''), style: `height:${Math.max(4, (x.score / max) * 100)}%`, title: String(x.score) }))));
    } else hist.replaceChildren();
    this.show('results');
    this.focusFirst('#r-retry');
  }

  // ---------- per-frame + controller navigation ----------
  update(dt, pad) {
    this.statusT -= dt;
    if (this.current === 'menu' && this.statusT <= 0) {
      this.statusT = 0.5;
      const el = $('#pad-status');
      el.textContent = pad ? `${this.g.input.shortPadName()} connected · ✕ select · ○ back · Options start` : 'No controller: press any button on it';
      el.classList.toggle('on', !!pad);
    }
    if (this.cal) this.stepCal(dt, pad);
    if (this.current === 'settings') {
      if (this.padviz) this.drawPadViz(pad);
      if (this.crossPrev) this.drawCrossPreview();
    }
  }

  // ---------- stick drift calibration ----------
  startCal() {
    if (!this.g.input.pad) this.calMsg = 'No controller detected. Press any button on it first.';
    else { this.cal = { t: 2, l: 0, r: 0 }; this.calMsg = 'Measuring for 2 seconds. Keep your hands off both sticks.'; }
    this.renderTab(this.tab, 'padcal');
  }

  stepCal(dt, pad) {
    if (!pad) { this.cal = null; this.calMsg = 'Controller disconnected while measuring.'; }
    else {
      const a = pad.axes;
      this.cal.l = Math.max(this.cal.l, Math.hypot(a[0] || 0, a[1] || 0));
      this.cal.r = Math.max(this.cal.r, Math.hypot(a[2] || 0, a[3] || 0));
      this.cal.t -= dt;
      if (this.cal.t > 0) return;
      const up = (v, min) => clamp(Math.ceil((v * 1.15 + 0.02) * 200) / 200, min, 0.4);
      const inner = up(this.cal.r, 0.03), move = up(this.cal.l, 0.08);
      this.g.setSetting('padInnerDz', inner);
      this.g.setSetting('padMoveDz', move);
      this.calMsg = `Right stick rests at ${this.cal.r.toFixed(3)}, so the look deadzone is now ${inner.toFixed(3)}. Left stick rests at ${this.cal.l.toFixed(3)}, so the move deadzone is now ${move.toFixed(3)}.`;
      this.cal = null;
    }
    if (this.current === 'settings' && this.tab === 'controller') this.renderTab(this.tab, 'padcal');
  }

  onKey(e) {
    if (e.code === 'Escape') this.back();
    else if (this.current === 'results' && e.code === 'KeyR') this.g.restart();
  }

  handlePad(pad, dt) {
    if (!pad || !this.current) return;
    let any = false;
    for (let i = 0; i < Math.min(18, pad.buttons.length); i++) if (pad.pressed(i)) any = true;
    const dir = this.navDir(pad, dt);
    if (dir || any) { this.g.setInput('gamepad'); document.body.classList.add('pad-nav'); }
    if (dir) this.move(dir);
    if (pad.pressed(0)) this.activate();
    if (pad.pressed(1)) this.back();
    if (pad.pressed(4)) this.cycleTab(-1);
    if (pad.pressed(5)) this.cycleTab(1);
    if (pad.pressed(9)) {
      if (this.current === 'pause') this.g.resume();
      else if (this.current === 'results') this.g.restart();
      else if (this.current === 'menu') this.startSelected();
    }
  }

  navDir(pad, dt) {
    const x = pad.axes[0] || 0, y = pad.axes[1] || 0;
    const d = pad.down(12) || y < -0.6 ? 'up' : pad.down(13) || y > 0.6 ? 'down' : pad.down(14) || x < -0.6 ? 'left' : pad.down(15) || x > 0.6 ? 'right' : null;
    if (!d) { this.rep = null; return null; }
    if (!this.rep || this.rep.d !== d) { this.rep = { d, t: 0.38, n: 0 }; return d; }
    this.rep.t -= dt;
    if (this.rep.t <= 0) { this.rep.t = 0.07; this.rep.n++; return d; }
    return null;
  }

  focusables() {
    const root = this.screens[this.current];
    if (!root) return [];
    const ok = (e) => !e.disabled && e.offsetParent !== null;
    const sel = 'button, select, input:not([tabindex="-1"]), canvas[tabindex="0"]';
    // In settings, tabs are switched with L1/R1, so D-pad only walks the controls, then Done / Reset.
    if (this.current === 'settings') return [...$('#settings-content').querySelectorAll(sel), $('#settings-back'), $('#settings-reset')].filter(ok);
    return [...root.querySelectorAll(sel)].filter(ok);
  }

  move(dir) {
    const list = this.focusables();
    if (!list.length) return;
    const a = document.activeElement;
    let i = list.indexOf(a);
    if (i < 0) { list[0].focus(); return; }
    if (dir === 'left' || dir === 'right') {
      const mult = this.rep && this.rep.n > 12 ? 5 : 1;
      if (this.adjust(a, (dir === 'right' ? 1 : -1) * mult)) return;
    }
    i = dir === 'up' || dir === 'left' ? (i - 1 + list.length) % list.length : (i + 1) % list.length;
    list[i].focus();
    list[i].scrollIntoView({ block: 'nearest' });
  }

  adjust(el, delta) {
    if (el.id === 'pg-canvas') { this.progress.step(Math.sign(delta)); return true; }
    if (el.type === 'range') {
      const st = Number(el.step) || 1;
      el.value = clamp(Number(el.value) + delta * st, Number(el.min), Number(el.max));
      el.dispatchEvent(new Event('input'));
      clearTimeout(this.chgT);
      this.chgT = setTimeout(() => el.dispatchEvent(new Event('change')), 350);
      return true;
    }
    if (el.tagName === 'SELECT') {
      const n = el.options.length;
      el.selectedIndex = (el.selectedIndex + Math.sign(delta) + n) % n;
      el.dispatchEvent(new Event('change'));
      return true;
    }
    return false;
  }

  activate() {
    const a = document.activeElement;
    if (!a || a === document.body || !this.screens[this.current]?.contains(a)) { this.focusFirst(); return; }
    if (a.type === 'checkbox') { a.checked = !a.checked; a.dispatchEvent(new Event('change')); }
    else if (a.tagName === 'SELECT') this.adjust(a, 1);
    else if (a.type === 'range') { /* use left/right */ }
    else a.click();
  }

  back() {
    if (this.current === 'settings') this.closeSettings();
    else if (this.current === 'pause') this.g.resume();
    else if (this.current === 'results') this.g.quitToMenu();
    else if (this.current === 'progress') this.closeProgress();
  }
}
