# G0435 — Enchanted Forest

A single-screen 2D HTML5 Canvas & vanilla JavaScript fantasy game with sprite collision, state-driven motion/audio feedback, and HUD state tracking.

## Objective
Precisely follow the sequential magical lights to locate and awaken the hidden shrine in the Enchanted Forest.

## Static Release Structure (Relative Paths)
- `index.html` — loads `./style.css` and `./game.js` via relative paths
- `style.css` — responsive `100dvh` layout fitting the `960x540` logical canvas, HUD, and controls bar
- `game.js` — single `requestAnimationFrame` loop, Level 1 & Level 2 state machines, Web Audio cues, and collision logic

*(No debug overlays are present.)*

## Controls
- **Move**: `WASD` / `Arrow Keys` or `Click / Drag` on the canvas
- **Retry Current Level**: `R` key or **Retry** button
- **Play Again (Return to Level 1 Tutorial)**: **Play Again** button on the victory overlay
- **Mute / Unmute Audio**: `M` key or **Sound: On / Off** button

## Winning Steps
1. **Level 1 — Enchanted Forest (Tutorial)**:
   - Click **Start Journey**.
   - Follow the pulsing `"Touch to attune"` hint to attune to the first golden wisp.
   - Attune to each newly revealed wisp in sequence (`5 / 5`) while avoiding trees (later hazards remain dormant).
   - Touch the hidden shrine to awaken it and unlock **Next Level**.
2. **Level 2 — Briar Hollow**:
   - Click **Next Level** after Level 1.
   - Navigate around the patrolling briar hazards—wait out their **Warning** (amber dashed) and **Active** (crimson) phases and cross during **Recovery** (muted violet).
   - Attune to all `6 / 6` guiding wisps in sequence, then touch the shrine to win.

## AI Assistance & Team Changes
- Implemented iteratively with AI assistance across layout (`960x540` + pointer bounding-rect mapping), Enchanted Forest scene art, interactive object state machines (`idle` / `selected` / `completed` + `reset`), sequential wisp reveals, Level 1 & Level 2 rules, reduced-motion feedback, Web Audio cues with mute, and full level flow.

## Open Issues / Unrun Checks
- **Live Browser Verification**: Automated browser testing from a clean folder could not run in this environment because `chrome_devtools` MCP and `python`/`node` were unavailable. Please run a quick local static-server check before tagging/committing `G0435 release check`.
