# G0435 — Enchanted Forest (Level 1)

A single-screen 2D HTML5 Canvas fantasy game where the player follows magical guiding lights through the Enchanted Forest to locate and awaken a hidden shrine.

## Controls
- **Move**: `WASD` / `Arrow Keys` or `Click / Drag` on the canvas
- **Start / Retry**: `Start Journey` button, `Retry` button, `R` key, or `Journey Again` button

## Level 1 Playthrough & Verification Record

> **Environment Note**: Automated browser execution could not run in this session (`chrome_devtools` MCP and `python`/`node` were unavailable). The behaviors below are verified in `G0435/game.js` and ready for local browser confirmation.

| Step | Input / Action | Expected / Code-Verified Result |
| --- | --- | --- |
| 1. Fresh Load & Start | Open `index.html`, click **Start Journey** | `startOverlay` hides, `state.mode` becomes `"playing"`, `Wisps: 0 / 5`, `Time: 0.0s` starts ticking, and only the first wisp (`revealed: true`) is visible. |
| 2. First Hint | Observe the first wisp on start | `drawTutorialHint()` renders a pulsing golden ring and `"Touch to attune"` label above `wisps[0]`; HUD shows `"Tutorial: Move to the first golden light to attune"`. |
| 3. Incorrect Action (Near Miss / Early Shrine) | Move directly to the shrine before attuning all 5 wisps | `allAttuned` is `false`; shrine enters `"selected"` state, `state.mode` stays `"playing"`, win is blocked, and HUD displays `"Attune all magical lights before awakening the shrine"`. |
| 4. Restart / Retry | Press `R` or click **Retry** | `resetWorld()` restores `player`, `shrine`, and all `wisps` to their `reset` coordinates and `"idle"` state, resets `elapsed` to `0`, and re-enables the tutorial hint. |
| 5. Complete Winning Sequence | Move sequentially through wisps 1–5, then touch the shrine | Each attuned wisp transitions to `"completed"` (emerald-cyan), reveals the next wisp with a golden pulse, and touching the shrine after `5 / 5` wisps transitions `state.mode` to `"won"`, freezes the HUD timer, and shows `#winOverlay`. |
