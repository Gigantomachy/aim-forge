// Settings: defaults, presets, persistence and sensitivity math.

// Degrees turned per mouse count at sensitivity 1.0 ("yaw").
export const GAMES = {
  cs2: { label: 'CS2 / Apex Legends / Source games', yaw: 0.022 },
  valorant: { label: 'Valorant', yaw: 0.07 },
  ow: { label: 'Overwatch 2 / Call of Duty (MW 2019 onward)', yaw: 0.0066 },
  raw: { label: 'Raw: degrees per count', yaw: 1 },
};

export const WEAPON_KEYS = [
  'wAuto', 'wRpm', 'wDamage', 'wHeadMult', 'wMag', 'wReload', 'wRecoilV', 'wRecoilH', 'wRecoilBias',
  'wPattern', 'wFirstShot', 'wRamp', 'wKickTime', 'wRecovery', 'wRecoverySpeed', 'wRecoveryDelay',
  'wAdsRecoil', 'wVisualKick', 'wSpreadHip', 'wSpreadAds', 'wBloom', 'wAdsZoom', 'wScope', 'wModel', 'wSound',
  'wPolarAngle', 'wPolarVar',
];

const BASE_W = {
  wAuto: true, wRpm: 700, wDamage: 30, wHeadMult: 1.5, wMag: 30, wReload: 2, wRecoilV: 0.4, wRecoilH: 0.15,
  wRecoilBias: 0, wPattern: 'random', wFirstShot: 1, wRamp: 0, wKickTime: 55, wRecovery: false,
  wRecoverySpeed: 8, wRecoveryDelay: 100, wAdsRecoil: 0.8, wVisualKick: 0.3, wSpreadHip: 2, wSpreadAds: 0.05,
  wBloom: 0.1, wAdsZoom: 1.35, wScope: false, wModel: 'rifle', wSound: 'rifle', wPolarAngle: -18, wPolarVar: 30,
};

export const WEAPON_PRESETS = {
  laser: { label: 'Laser pistol: no recoil', short: 'Laser', v: { wAuto: false, wRpm: 450, wDamage: 100, wHeadMult: 1, wMag: 999, wReload: 1, wRecoilV: 0, wRecoilH: 0, wRecoilBias: 0, wFirstShot: 1, wKickTime: 30, wRecovery: true, wVisualKick: 0, wSpreadHip: 0, wSpreadAds: 0, wBloom: 0, wAdsZoom: 1.25, wModel: 'pistol', wSound: 'laser' } },
  ar: { label: 'Assault rifle: climbs, you pull down (CoD-style)', short: 'AR', v: { wAuto: true, wRpm: 750, wDamage: 27, wHeadMult: 1.4, wMag: 30, wReload: 2.1, wRecoilV: 0.55, wRecoilH: 0.2, wRecoilBias: 0.05, wFirstShot: 0.6, wRamp: 5, wKickTime: 55, wRecovery: false, wAdsRecoil: 0.8, wVisualKick: 0.35, wSpreadHip: 2.2, wSpreadAds: 0.05, wBloom: 0.15, wAdsZoom: 1.35 } },
  smg: { label: 'SMG: fast and jittery', short: 'SMG', v: { wAuto: true, wRpm: 900, wDamage: 21, wHeadMult: 1.25, wMag: 35, wReload: 1.8, wRecoilV: 0.4, wRecoilH: 0.32, wRecoilBias: -0.02, wFirstShot: 0.7, wRamp: 4, wKickTime: 45, wRecovery: false, wAdsRecoil: 0.85, wVisualKick: 0.25, wSpreadHip: 1.6, wSpreadAds: 0.1, wBloom: 0.12, wAdsZoom: 1.25, wModel: 'smg' } },
  // Numbers from sym.gg's Battlefield 6 data for the M4A1: 0.85° kick per shot, aimed 18° off vertical with a
  // 30° spread of directions, recoil that recovers even while firing, and no first-shot multiplier.
  carbine: { label: 'Carbine: polar kick, recovers while firing (BF6-style)', short: 'Carbine', v: { wAuto: true, wRpm: 900, wDamage: 25, wHeadMult: 1.34, wMag: 30, wReload: 2.2, wRecoilV: 0.85, wRecoilH: 0, wRecoilBias: 0, wPattern: 'polar', wPolarAngle: -18, wPolarVar: 30, wFirstShot: 1, wRamp: 0, wKickTime: 50, wRecovery: true, wRecoverySpeed: 4, wRecoveryDelay: 0, wAdsRecoil: 1, wVisualKick: 0.35, wSpreadHip: 2, wSpreadAds: 0.1, wBloom: 0.05, wAdsZoom: 1.35 } },
  lmg: { label: 'LMG: big first kick, drifts left', short: 'LMG', v: { wAuto: true, wRpm: 620, wDamage: 30, wHeadMult: 1.6, wMag: 100, wReload: 4.5, wRecoilV: 0.62, wRecoilH: 0.25, wRecoilBias: -0.15, wFirstShot: 1.8, wRamp: 0, wKickTime: 70, wRecovery: false, wAdsRecoil: 0.75, wVisualKick: 0.5, wSpreadHip: 3, wSpreadAds: 0.15, wBloom: 0.08, wAdsZoom: 1.5, wModel: 'lmg' } },
  spray: { label: 'Fixed spray pattern that recovers (CS/Valorant-style)', short: 'Spray', v: { wAuto: true, wRpm: 600, wDamage: 36, wHeadMult: 3, wMag: 30, wReload: 2.5, wRecoilV: 0.55, wRecoilH: 0.35, wRecoilBias: 0, wPattern: 'fixed', wFirstShot: 1, wRamp: 0, wKickTime: 45, wRecovery: true, wRecoverySpeed: 6, wRecoveryDelay: 90, wAdsRecoil: 1, wVisualKick: 0.2, wSpreadHip: 0.4, wSpreadAds: 0.4, wBloom: 0.12, wAdsZoom: 1.15 } },
  tactical: { label: 'Tactical rifle: semi-auto', short: 'Tactical', v: { wAuto: false, wRpm: 420, wDamage: 48, wHeadMult: 1.5, wMag: 20, wReload: 2.3, wRecoilV: 1.35, wRecoilH: 0.3, wRecoilBias: 0.05, wFirstShot: 1, wKickTime: 60, wRecovery: true, wRecoverySpeed: 9, wRecoveryDelay: 80, wAdsRecoil: 0.8, wVisualKick: 0.5, wSpreadHip: 1.5, wSpreadAds: 0, wBloom: 0.3, wAdsZoom: 2 } },
  sniper: { label: 'Sniper: bolt action, 4× scope', short: 'Sniper', v: { wAuto: false, wRpm: 45, wDamage: 120, wHeadMult: 2, wMag: 5, wReload: 3, wRecoilV: 4, wRecoilH: 0.6, wRecoilBias: 0, wFirstShot: 1, wKickTime: 80, wRecovery: true, wRecoverySpeed: 5, wRecoveryDelay: 150, wAdsRecoil: 1, wVisualKick: 1.5, wSpreadHip: 5, wSpreadAds: 0, wBloom: 0, wAdsZoom: 4, wScope: true, wModel: 'sniper', wSound: 'sniper' } },
  custom: { label: 'Custom', short: 'Custom' },
};

export function presetWeapon(id) {
  return { ...BASE_W, ...(WEAPON_PRESETS[id]?.v || {}) };
}

// Weapons the aim-trainer modes use by default (no recoil, hitscan).
export const MODE_WEAPONS = {
  laserSemi: { ...presetWeapon('laser'), name: 'Laser' },
  beam: { ...presetWeapon('laser'), name: 'Beam', beam: true, wAuto: true, wSound: 'none' },
};

export const AA_KEYS = ['aaSlowdown', 'aaRotation', 'aaPull', 'aaBubble', 'aaHipScale', 'aaRequireInput', 'aaSnap', 'aaSnapStrength', 'aaSnapTime', 'aaSnapBubbleMult'];
const AA_BASE = { aaSlowdown: 0.35, aaRotation: 0.6, aaPull: 0, aaBubble: 2.5, aaHipScale: 0.8, aaRequireInput: true, aaSnap: false, aaSnapStrength: 0.6, aaSnapTime: 0.12, aaSnapBubbleMult: 1.5 };

export const AA_PRESETS = {
  off: { label: 'Off', short: 'Off' },
  light: { label: 'Light: precision', short: 'Light', v: { aaSlowdown: 0.25, aaRotation: 0.3, aaPull: 0, aaBubble: 1.8, aaHipScale: 0.6, aaRequireInput: true, aaSnap: false } },
  standard: { label: 'Standard: rotational (CoD-style)', short: 'Standard', v: { ...AA_BASE } },
  strong: { label: 'Strong: aggressive / legacy', short: 'Strong', v: { aaSlowdown: 0.45, aaRotation: 0.85, aaPull: 3, aaBubble: 3.2, aaHipScale: 1, aaRequireInput: false, aaSnap: true, aaSnapStrength: 0.7, aaSnapTime: 0.1, aaSnapBubbleMult: 1.6 } },
  bf: { label: 'Slowdown + zoom snap (BF-style)', short: 'Zoom snap', v: { aaSlowdown: 0.5, aaRotation: 0.3, aaPull: 0, aaBubble: 2.0, aaHipScale: 0.5, aaRequireInput: true, aaSnap: true, aaSnapStrength: 0.85, aaSnapTime: 0.12, aaSnapBubbleMult: 1.8 } },
  custom: { label: 'Custom', short: 'Custom' },
};

export const DEFAULTS = {
  duration: 60,
  lastMode: 'scattershot',
  modeOpts: {},
  // Mouse
  mouseSensMode: 'game', mouseGame: 'cs2', mouseSens: 1.6, mouseCm360: 32.5, mouseDpi: 800,
  mouseVertMult: 1, mouseAdsMult: 1, mouseInvertY: false, mouseRaw: true,
  // Controller
  padSpeedH: 220, padSpeedV: 160, padCurve: 'dynamic', padExponent: 2.2, padInnerDz: 0.06, padOuterDz: 0.97,
  padDzShape: 'radial', padBoost: true, padBoostSpeed: 160, padBoostDelay: 0.12, padBoostRamp: 0.35,
  padAdsMult: 1, padInvertY: false, padLayout: 'triggers', padTriggerThreshold: 0.18, padMoveDz: 0.12, padRumble: true,
  // ADS
  adsEnabled: true, adsMode: 'hold', adsTime: 0.16, adsSensScaling: 'focal', hideCrosshairAds: true,
  showViewmodel: true, viewmodelFov: 62,
  // Aim assist
  aaPreset: 'standard', aaApplyTo: 'controller', aaMaxRange: 70, aaTargetPoint: 'chest', aaShowBubble: false, ...AA_BASE,
  // Weapon
  useModeWeapons: true, weaponPreset: 'ar', recoilEnabled: true, recoilScale: 1, padRecoilReduction: 0.05, spreadEnabled: true,
  infiniteAmmo: true, shakeScale: 1, ...presetWeapon('ar'),
  // Video / HUD
  fov: 103, fovType: 'horizontal', renderScale: 1, showFps: true,
  crossStyle: 'cross', crossColor: '#3dff9e', crossSize: 7, crossGap: 4, crossThick: 2, crossOutline: true, crossDot: false,
  hitmarkers: true, damageNumbers: true, healthBars: true, tracers: true, decals: true,
  targetColor: '#ff4655', botColor: '#ff8a3d', botScale: 1,
  // Audio
  volume: 0.6, hitVolume: 0.8,
};

const KEY = 'aimforge.settings.v1';

export function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    const s = { ...DEFAULTS };
    for (const k of Object.keys(saved)) if (k in DEFAULTS && typeof saved[k] === typeof DEFAULTS[k]) s[k] = saved[k];
    // Presets always use their current definitions, so tuning a preset reaches people who picked it earlier.
    if (s.weaponPreset !== 'custom' && WEAPON_PRESETS[s.weaponPreset]?.v) Object.assign(s, presetWeapon(s.weaponPreset));
    if (AA_PRESETS[s.aaPreset]?.v) Object.assign(s, AA_BASE, AA_PRESETS[s.aaPreset].v);
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

let saveTimer = 0;
export function saveSettings(s) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
  }, 250);
}

export function mouseDegPerCount(s) {
  if (s.mouseSensMode === 'cm360') return 360 / ((s.mouseCm360 / 2.54) * s.mouseDpi);
  const g = GAMES[s.mouseGame] || GAMES.cs2;
  return g.yaw * s.mouseSens;
}

export function cm360(s) {
  return (360 / mouseDegPerCount(s) / s.mouseDpi) * 2.54;
}

// Apply a change, keeping presets and the two sensitivity entry modes consistent.
export function applySetting(s, key, value) {
  if (key === 'mouseSensMode' && value !== s.mouseSensMode) {
    const cm = cm360(s);
    if (value === 'cm360') s.mouseCm360 = Math.round(cm * 10) / 10;
    else {
      const g = GAMES[s.mouseGame] || GAMES.cs2;
      s.mouseSens = Math.round((360 / ((cm / 2.54) * s.mouseDpi) / g.yaw) * 1000) / 1000;
    }
  }
  s[key] = value;
  if (key === 'weaponPreset' && value !== 'custom') Object.assign(s, presetWeapon(value));
  else if (WEAPON_KEYS.includes(key)) s.weaponPreset = 'custom';
  if (key === 'aaPreset' && AA_PRESETS[value]?.v) Object.assign(s, AA_BASE, AA_PRESETS[value].v);
  else if (AA_KEYS.includes(key) && s.aaPreset !== 'custom') s.aaPreset = 'custom';
}

export function resolveWeapon(s, modeWeapon) {
  if (s.useModeWeapons && modeWeapon && MODE_WEAPONS[modeWeapon]) return { ...MODE_WEAPONS[modeWeapon] };
  const w = { name: WEAPON_PRESETS[s.weaponPreset]?.short || 'Custom' };
  for (const k of WEAPON_KEYS) w[k] = s[k];
  return w;
}
