# Nautilus Collimator

An optical-precision puzzle game built from scratch with **HTML5**, **CSS3**, **Vanilla JS (ES Modules)**, and **HTML5 Canvas**.

Align brass mirrors, semi-silvered beam splitters, and chromatic prism filters inside a deep-sea logarithmic Nautilus chamber to collimate coherent light into every harmonic receiver.

## Running Locally

Because the project uses native ES modules (`<script type="module">`), serve the folder over HTTP:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

## Project Structure

```text
sample-nautilus-collimator/
├── index.html                  # App shell, canvas mount, HUD & modal overlays
├── README.md                   # Overview, architecture, and controls
├── css/
│   ├── reset.css               # Lightweight base reset
│   ├── variables.css           # Design tokens (palette, typography, radii)
│   └── styles.css              # HUD, overlays, glassmorphism, responsive layout
└── js/
    ├── main.js                 # Game controller wiring canvas, loop, input, audio & UI
    ├── core/
    │   ├── config.js           # Logical world coordinates, ray limits, colors
    │   ├── eventBus.js         # Lightweight pub/sub utility
    │   ├── gameLoop.js         # Clamped requestAnimationFrame main loop + FPS counter
    │   └── state.js            # Explicit state factory, phases, localStorage progress
    ├── engine/
    │   ├── math.js             # Vector math, ray-segment & ray-circle intersections
    │   ├── canvas.js           # Responsive DPR-aware Canvas manager & transforms
    │   ├── collimator.js       # Dual-chamber ballast pressure & beam-width physics
    │   ├── beamParticles.js    # Directional photon trajectories along ray segments
    │   ├── environment.js      # Abyssal trench depth, pressure, vents & thermal cycle
    │   ├── hazards.js          # Thermal expansion, unstable vents & pressure zones
    │   ├── collisions.js       # Trench, beam, pressure, vent & crush collisions
    │   ├── raycaster.js        # Optical tracer (reflection, splitters, filters, blockers)
    │   ├── audio.js            # Procedural Web Audio synthesizer (no external assets)
    │   └── input.js            # Unified pointer + keyboard input controller
    ├── entities/
    │   ├── opticalNodes.js     # Runtime optical node instantiation helpers
    │   ├── vehicleRig.js       # Submarine rig, connected pods, ballast tanks, emitters
    │   └── particles.js        # Ambient plankton, spark bursts & resonance shockwaves
    ├── levels/
    │   └── chambers.js         # 5 handcrafted Nautilus chambers (I–V)
    └── ui/
        ├── renderer.js         # Layered Canvas renderer (spiral shell, beams, nodes)
        └── hud.js              # DOM HUD, chamber select, pause & completion screens
```

## Controls

| Action | Input |
| :--- | :--- |
| Rotate optic / adjust pod focus / trim tank | Left-click (CW/+) or Right-click / `Shift + Click` (CCW/-), or Mouse Wheel |
| Steer submarine rig in narrow trench | `W` `A` `S` `D` or `↑` / `↓` |
| Blow / flood / auto-trim chamber ballast | `Z` / `[` / `-` (purge), `X` / `]` / `=` (flood), `B` (auto-trim) |
| Cycle rotatable optics | `Tab` / `Shift + Tab` |
| Cycle all rig control points | `C` / `Shift + C` |
| Quick-select rig stations | `1` COL-A, `2` Port Ballast, `3` Stbd Ballast, `4` COL-B, `0` First Optic |
| Operate selected component | `Q` / `E` / `←` / `→` / `Space` |
| Toggle alignment hint | `H` or Hint button |
| Reset current chamber & rig trim | `R` or Reset button |
| Toggle audio | `M` or Audio button |
| Pause / Resume | `P` or `Esc` or Pause button |
