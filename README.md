# Aim Forge

A browser-based FPS aim trainer built with [three.js](https://threejs.org/). It runs locally from a single HTML file, with no install, no account and no internet needed.

Besides the usual click-timing, switching and tracking drills, it simulates what real shooters have: weapon recoil, aiming down sights, console-style aim assist (slowdown, rotation and zoom snap), sensitivity matched to your game or set in cm/360, and full controller support. Every one of these systems can be turned off.

## Play

1. Download `AimForge.html` and open it in **Chrome or Edge**.
2. If you're using a controller (DualSense, Xbox, etc.), plug it in and press any button so the browser detects it.

Settings, personal bests and every finished run are saved in your browser. **Progress** (main menu or results screen) charts your scores over a week, month, quarter, year or all time, split by the settings you played with. Use **Export backup** there to keep a copy, since clearing browser data erases it.

| | Mouse + keyboard | Controller |
|---|---|---|
| Fire / aim | Left / right click | R2 / L2 |
| Reload / restart | R / T | □ / Create |
| Pause | Esc | Options |
| Move (Combat and Sandbox modes) | WASD | Left stick |

## Modes

- **Click Timing:** Scatter Shot, Micro Spheres
- **Target Switching:** Beam Swarm, Wide Switching
- **Tracking:** Strafe Track, Full Circle
- **Combat:** Strafe Duel, Bot Rush (strafing bots, using your loadout weapon)
- **Sandbox:** Recoil Lab, Free Range (untimed)

## Build from source

Requires [Node.js](https://nodejs.org/) 18 or newer.

```bash
npm install        # three.js + esbuild
npm run build      # bundles src/ into AimForge.html
npm run serve      # optional: serves it at http://localhost:5173
```

Edit the files in `src/`, then rebuild. `AimForge.html` is committed so the game can be played without building.

| File | What it does |
|---|---|
| `src/main.js` | Game loop, shooting, scoring |
| `src/modes.js` | Training modes (copy one to make a new drill) |
| `src/weapon.js` | Recoil, spread, ADS, weapon model |
| `src/aimassist.js` | Aim assist |
| `src/input.js` | Mouse, controller, stick curves |
| `src/settings.js` | Defaults and presets |
| `src/ui.js`, `src/hud.js` | Menus, settings screens, HUD |
