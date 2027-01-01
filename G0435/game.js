(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const startOverlay = document.getElementById("startOverlay");
  const winOverlay = document.getElementById("winOverlay");
  const startBtn = document.getElementById("startBtn");
  const restartBtn = document.getElementById("restartBtn");
  const nextLevelBtn = document.getElementById("nextLevelBtn");
  const retryBarBtn = document.getElementById("retryBarBtn");
  const muteBtn = document.getElementById("muteBtn");
  const hudTitle = document.querySelector(".hud-title");
  const hudStatus = document.getElementById("hudStatus");
  const hudWisps = document.getElementById("hudWisps");
  const hudTime = document.getElementById("hudTime");
  const winMessage = document.getElementById("winMessage");

  const WIDTH = canvas.width;
  const HEIGHT = canvas.height;
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const LEVEL_CONSTRAINTS = {
    1: {
      wisps: 5,
      activeHazards: false,
      hazardPenalty: "none"
    },
    2: {
      wisps: 6,
      activeHazards: true,
      hazardPenalty: "respawn",
      warningDuration: 1.3,
      activeDuration: 1.5,
      recoveryDuration: 1.6,
      patrolSpeed: 1.35,
      patrolRange: 95
    }
  };

  const keys = new Set();
  const pointer = { active: false, x: 0, y: 0 };

  function mapPointerToCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * WIDTH) / rect.width,
      y: ((event.clientY - rect.top) * HEIGHT) / rect.height
    };
  }

  const state = {
    level: 1,
    mode: "title", // "title" | "playing" | "won"
    muted: false,
    time: 0,
    elapsed: 0,
    player: {
      x: 95,
      y: HEIGHT / 2,
      shape: { type: "circle", radius: 12 },
      radius: 12,
      speed: 190,
      state: "idle",
      reset: { x: 95, y: HEIGHT / 2, state: "idle" }
    },
    shrine: {
      x: WIDTH - 115,
      y: HEIGHT / 2,
      shape: { type: "circle", radius: 28 },
      radius: 28,
      state: "idle", // "idle" | "selected" | "completed"
      discovered: false,
      reset: { x: WIDTH - 115, y: HEIGHT / 2, state: "idle" }
    },
    wisps: [],
    trees: [],
    hazards: [],
    fireflies: [],
    tutorialHintActive: true,
    revealEffect: null,
    shrineLockedTimer: 0
  };

  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  let audioCtx = null;

  function ensureAudio() {
    if (state.muted) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = "sine", gainVal = 0.08, delay = 0) {
    const ctxAudio = ensureAudio();
    if (!ctxAudio || state.muted) return;
    const now = ctxAudio.currentTime + delay;
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctxAudio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playValidCue() {
    playTone(523.25, 0.14, "sine", 0.08, 0);
    playTone(659.25, 0.18, "triangle", 0.08, 0.07);
  }

  function playWarningCue() {
    playTone(220, 0.14, "triangle", 0.09, 0);
    playTone(174.61, 0.18, "sawtooth", 0.06, 0.08);
  }

  function playCompletionCue() {
    playTone(523.25, 0.16, "sine", 0.09, 0);
    playTone(659.25, 0.16, "sine", 0.09, 0.1);
    playTone(783.99, 0.28, "triangle", 0.1, 0.2);
  }

  function toggleMute() {
    state.muted = !state.muted;
    muteBtn.textContent = state.muted ? "Sound: Off" : "Sound: On";
    muteBtn.setAttribute("aria-pressed", String(state.muted));
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function circlesOverlap(a, b) {
    return distance(a, b) < a.shape.radius + b.shape.radius;
  }

  function buildWorld(level = state.level) {
    state.level = level;
    state.elapsed = 0;
    state.tutorialHintActive = level === 1;
    state.revealEffect = null;
    state.shrineLockedTimer = 0;
    const startY = randomRange(110, HEIGHT - 110);
    state.player.reset = { x: 95, y: startY, state: "idle" };
    state.player.x = state.player.reset.x;
    state.player.y = state.player.reset.y;
    state.player.state = state.player.reset.state;

    // Place the hidden shrine on the far side of the forest
    const shrineX = randomRange(WIDTH - 165, WIDTH - 85);
    const shrineY = randomRange(100, HEIGHT - 100);
    state.shrine.reset = { x: shrineX, y: shrineY, state: "idle" };
    state.shrine.x = state.shrine.reset.x;
    state.shrine.y = state.shrine.reset.y;
    state.shrine.state = state.shrine.reset.state;
    state.shrine.discovered = false;

    // Create guiding magical wisps using the active level's constraint config
    const levelConfig = LEVEL_CONSTRAINTS[level] || LEVEL_CONSTRAINTS[1];
    state.wisps = [];
    const totalWisps = levelConfig.wisps;
    for (let i = 0; i < totalWisps; i++) {
      const t = (i + 1) / (totalWisps + 1);
      const baseX = state.player.x + (state.shrine.x - state.player.x) * t;
      const baseY = state.player.y + (state.shrine.y - state.player.y) * t;
      const offsetY = Math.sin(i * 1.9 + 0.6) * (level === 2 ? 130 : 110);
      const wy = Math.max(70, Math.min(HEIGHT - 70, baseY + offsetY));
      state.wisps.push({
        baseX,
        baseY: wy,
        x: baseX,
        y: wy,
        shape: { type: "circle", radius: 14 },
        phase: i * 1.3,
        state: "idle", // "idle" | "selected" | "completed"
        attuned: false,
        revealed: i === 0,
        reset: { x: baseX, y: wy, state: "idle", revealed: i === 0 }
      });
    }

    // Generate forest trees avoiding player start, wisps, and shrine
    state.trees = [];
    let attempts = 0;
    while (state.trees.length < 34 && attempts < 400) {
      attempts++;
      const tx = randomRange(50, WIDTH - 50);
      const ty = randomRange(50, HEIGHT - 50);
      const radius = randomRange(16, 26);

      if (Math.hypot(tx - state.player.x, ty - state.player.y) < 75) continue;
      if (Math.hypot(tx - state.shrine.x, ty - state.shrine.y) < 85) continue;

      const nearWisp = state.wisps.some(
        (w) => Math.hypot(tx - w.baseX, ty - w.baseY) < 60
      );
      if (nearWisp) continue;

      const overlapsTree = state.trees.some(
        (tree) => Math.hypot(tx - tree.x, ty - tree.y) < tree.radius + radius + 16
      );
      if (overlapsTree) continue;

      state.trees.push({ x: tx, y: ty, radius });
    }

    // Hazards: dormant in Level 1 tutorial, active competing briar pattern in Level 2
    if (levelConfig.activeHazards) {
      state.hazards = [
        { baseX: WIDTH * 0.34, baseY: HEIGHT * 0.30, x: WIDTH * 0.34, y: HEIGHT * 0.30, shape: { type: "circle", radius: 24 }, radius: 24, active: true, range: 95, phase: 0, cycleTime: 0, phaseState: "warning" },
        { baseX: WIDTH * 0.54, baseY: HEIGHT * 0.66, x: WIDTH * 0.54, y: HEIGHT * 0.66, shape: { type: "circle", radius: 26 }, radius: 26, active: true, range: 105, phase: 1.7, cycleTime: 1.7, phaseState: "active" },
        { baseX: WIDTH * 0.74, baseY: HEIGHT * 0.42, x: WIDTH * 0.74, y: HEIGHT * 0.42, shape: { type: "circle", radius: 24 }, radius: 24, active: true, range: 100, phase: 3.1, cycleTime: 3.1, phaseState: "recovery" }
      ];
    } else {
      state.hazards = [
        { x: WIDTH * 0.56, y: HEIGHT * 0.28, shape: { type: "circle", radius: 24 }, radius: 24, active: false },
        { x: WIDTH * 0.72, y: HEIGHT * 0.74, shape: { type: "circle", radius: 26 }, radius: 26, active: false }
      ];
    }

    // Ambient fireflies
    state.fireflies = Array.from({ length: 40 }, () => ({
      x: randomRange(0, WIDTH),
      y: randomRange(0, HEIGHT),
      vx: randomRange(-12, 12),
      vy: randomRange(-10, 10),
      phase: randomRange(0, Math.PI * 2),
      size: randomRange(1.2, 2.6)
    }));

    for (const h of state.hazards) {
      if (!h.active) continue;
      h.cycleTime = h.phase;
      h.x = h.baseX;
      h.y = h.baseY;
      h.phaseState = "warning";
    }

    updateHud();
  }

  function updateHud() {
    const attunedCount = state.wisps.filter((w) => w.attuned).length;
    hudTitle.textContent =
      state.level === 2 ? "Level 2 \u2022 Briar Hollow" : "Level 1 \u2022 Enchanted Forest";
    hudWisps.textContent = `Wisps: ${attunedCount} / ${state.wisps.length}`;
    hudTime.textContent = `Time: ${state.elapsed.toFixed(1)}s`;

    if (state.mode === "title") {
      hudStatus.textContent = "Press Start Journey to enter the woods";
    } else if (state.mode === "won") {
      hudStatus.textContent = "The ancient shrine shines once more!";
    } else if (state.tutorialHintActive) {
      hudStatus.textContent = "Tutorial: Move to the first golden light to attune";
    } else if (attunedCount === state.wisps.length) {
      hudStatus.textContent = "The shrine's beacon is revealed — seek its glow!";
    } else {
      hudStatus.textContent = "Follow the remaining lights to the hidden shrine";
    }
  }

  function resetWorld() {
    state.elapsed = 0;
    state.tutorialHintActive = true;
    state.revealEffect = null;
    state.shrineLockedTimer = 0;
    pointer.active = false;

    state.player.x = state.player.reset.x;
    state.player.y = state.player.reset.y;
    state.player.state = state.player.reset.state;

    state.shrine.x = state.shrine.reset.x;
    state.shrine.y = state.shrine.reset.y;
    state.shrine.state = state.shrine.reset.state;
    state.shrine.discovered = false;

    for (const w of state.wisps) {
      w.baseX = w.reset.x;
      w.baseY = w.reset.y;
      w.x = w.reset.x;
      w.y = w.reset.y;
      w.state = w.reset.state;
      w.attuned = false;
      w.revealed = w.reset.revealed;
    }

    for (const h of state.hazards) {
      if (!h.active) continue;
      h.cycleTime = h.phase;
      h.x = h.baseX;
      h.y = h.baseY;
      h.phaseState = "warning";
    }

    updateHud();
  }

  function startGame(level = state.level) {
    ensureAudio();
    clearHeldInputs();
    if (level !== state.level || state.wisps.length === 0) {
      buildWorld(level);
    } else {
      resetWorld();
    }
    state.mode = "playing";
    startOverlay.classList.add("hidden");
    winOverlay.classList.add("hidden");
    nextLevelBtn.classList.add("hidden");
    for (const h of state.hazards) {
      if (!h.active) continue;
      h.cycleTime = h.phase;
      h.x = h.baseX;
      h.y = h.baseY;
      h.phaseState = "warning";
    }

    updateHud();
  }

  function update(dt) {
    state.time += dt;

    // Update ambient fireflies in all modes
    for (const f of state.fireflies) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.x < 0) f.x = WIDTH;
      if (f.x > WIDTH) f.x = 0;
      if (f.y < 0) f.y = HEIGHT;
      if (f.y > HEIGHT) f.y = 0;
    }

    // Update wisp bobbing (skipped when reduced motion is preferred)
    for (const w of state.wisps) {
      if (prefersReducedMotion) {
        w.x = w.baseX;
        w.y = w.baseY;
      } else {
        w.x = w.baseX + Math.cos(state.time * 1.4 + w.phase) * 10;
        w.y = w.baseY + Math.sin(state.time * 1.9 + w.phase) * 12;
      }
    }

    if (state.mode !== "playing") return;

    state.elapsed += dt;
    hudTime.textContent = `Time: ${state.elapsed.toFixed(1)}s`;
    if (state.shrineLockedTimer > 0) {
      state.shrineLockedTimer = Math.max(0, state.shrineLockedTimer - dt);
    }
    if (state.revealEffect) {
      state.revealEffect.timer -= dt;
      if (state.revealEffect.timer <= 0) state.revealEffect = null;
    }

    let dx = 0;
    let dy = 0;
    if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;

    if (dx === 0 && dy === 0 && pointer.active) {
      const pdx = pointer.x - state.player.x;
      const pdy = pointer.y - state.player.y;
      if (Math.hypot(pdx, pdy) > 6) {
        dx = pdx;
        dy = pdy;
      }
    }

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;

      const nextX = state.player.x + dx * state.player.speed * dt;
      const nextY = state.player.y + dy * state.player.speed * dt;

      state.player.x = Math.max(state.player.radius, Math.min(WIDTH - state.player.radius, nextX));
      state.player.y = Math.max(state.player.radius, Math.min(HEIGHT - state.player.radius, nextY));

      // Resolve simple circle collision against trees
      for (const tree of state.trees) {
        const dist = Math.hypot(state.player.x - tree.x, state.player.y - tree.y);
        const minDist = state.player.radius + tree.radius;
        if (dist < minDist && dist > 0.001) {
          const push = minDist - dist;
          state.player.x += ((state.player.x - tree.x) / dist) * push;
          state.player.y += ((state.player.y - tree.y) / dist) * push;
        }
      }
    }

    // Update active Level 2 hazards using LEVEL_CONSTRAINTS timing & patrol limits
    const levelConfig = LEVEL_CONSTRAINTS[state.level] || LEVEL_CONSTRAINTS[1];
    if (levelConfig.activeHazards) {
      const WARNING_DUR = levelConfig.warningDuration;
      const ACTIVE_DUR = levelConfig.activeDuration;
      const RECOVERY_DUR = levelConfig.recoveryDuration;
      const TOTAL_CYCLE = WARNING_DUR + ACTIVE_DUR + RECOVERY_DUR;

      for (const h of state.hazards) {
        if (!h.active) continue;
        h.cycleTime = (h.cycleTime + dt) % TOTAL_CYCLE;
        if (h.cycleTime < WARNING_DUR) {
          h.phaseState = "warning";
        } else if (h.cycleTime < WARNING_DUR + ACTIVE_DUR) {
          h.phaseState = "active";
        } else {
          h.phaseState = "recovery";
        }

        h.y = h.baseY + Math.sin(state.time * levelConfig.patrolSpeed + h.phase) * levelConfig.patrolRange;
        if (h.phaseState === "active" && circlesOverlap(state.player, h) && levelConfig.hazardPenalty === "respawn") {
          state.player.x = state.player.reset.x;
          state.player.y = state.player.reset.y;
          pointer.active = false;
          hudStatus.textContent = "Touched an active briar hazard! Returned to the glade";
          playWarningCue();
        }
      }
    }

    // Update wisp states (idle | selected | completed) using exact sprite bounds and prevent double credit
    let changed = false;
    for (let i = 0; i < state.wisps.length; i++) {
      const w = state.wisps[i];
      if (w.revealed !== true || w.state === "completed" || w.attuned === true) continue;

      if (circlesOverlap(state.player, w)) {
        w.state = "completed";
        w.attuned = true;
        playValidCue();
        if (i + 1 < state.wisps.length) {
          const nextWisp = state.wisps[i + 1];
          nextWisp.revealed = true;
          state.revealEffect = { x: nextWisp.x, y: nextWisp.y, timer: 1.1 };
        }
        if (i === 0 || state.tutorialHintActive) {
          state.tutorialHintActive = false;
        }
        changed = true;
      } else if (distance(state.player, w) < 95) {
        w.state = "selected";
      } else {
        w.state = "idle";
      }
    }
    if (changed) updateHud();

    // Update shrine state (idle | selected | completed) using exact sprite bounds
    const allAttuned = state.wisps.every((w) => w.attuned === true && w.state === "completed");
    if (state.shrine.state !== "completed" && circlesOverlap(state.player, state.shrine)) {
      if (allAttuned) {
        state.shrine.state = "completed";
        state.shrine.discovered = true;
        state.mode = "won";
        playCompletionCue();
        const attunedCount = state.wisps.filter((w) => w.attuned).length;
        winMessage.textContent = `You uncovered the hidden shrine in ${state.elapsed.toFixed(1)}s with ${attunedCount}/${state.wisps.length} wisps attuned.`;
        if (state.level === 1) {
          nextLevelBtn.classList.remove("hidden");
        } else {
          nextLevelBtn.classList.add("hidden");
        }
        winOverlay.classList.remove("hidden");
        for (const h of state.hazards) {
      if (!h.active) continue;
      h.cycleTime = h.phase;
      h.x = h.baseX;
      h.y = h.baseY;
      h.phaseState = "warning";
    }

    updateHud();
      } else {
        const remaining = state.wisps.filter((w) => !w.attuned).length;
        if (state.shrineLockedTimer <= 0) {
          playWarningCue();
        }
        state.shrine.state = "selected";
        state.shrineLockedTimer = 1.4;
        hudStatus.textContent = `Shrine locked: attune ${remaining} more magical ${remaining === 1 ? "light" : "lights"}`;
      }
    } else if (allAttuned && distance(state.player, state.shrine) < 130) {
      state.shrine.state = "selected";
    } else if (state.shrine.state !== "completed") {
      state.shrine.state = "idle";
    }
  }

  function drawBackground() {
    // Low-contrast twilight sky & deep forest backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    grad.addColorStop(0, "#08131d");
    grad.addColorStop(0.55, "#0b1a24");
    grad.addColorStop(1, "#060e14");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Distant misty tree-line silhouettes (muted for background separation)
    ctx.fillStyle = "rgba(14, 32, 40, 0.55)";
    for (let i = 0; i < 14; i++) {
      const x = i * 76 + 20;
      const h = 110 + ((i * 37) % 60);
      ctx.beginPath();
      ctx.moveTo(x - 36, HEIGHT);
      ctx.lineTo(x, HEIGHT - h);
      ctx.lineTo(x + 36, HEIGHT);
      ctx.closePath();
      ctx.fill();
    }

    // Soft moonlight shafts
    ctx.save();
    ctx.fillStyle = "rgba(120, 195, 210, 0.04)";
    for (let i = 0; i < 3; i++) {
      const sx = 180 + i * 280;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx + 90, 0);
      ctx.lineTo(sx + 210, HEIGHT);
      ctx.lineTo(sx + 60, HEIGHT);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Subtle forest floor moss patches
    ctx.fillStyle = "rgba(24, 56, 52, 0.18)";
    for (let i = 0; i < 8; i++) {
      const x = (i * 157) % WIDTH;
      const y = (i * 223) % HEIGHT;
      ctx.beginPath();
      ctx.ellipse(x, y, 70, 34, 0.3 * i, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawShrine() {
    const { x, y, radius, state: shrineState } = state.shrine;
    const pulse = 0.7 + 0.3 * Math.sin(state.time * 2.5);

    // Outer aura: idle (soft teal), selected (brighter gold-teal), completed (radiant)
    const auraRadius = shrineState === "completed" ? 105 : shrineState === "selected" ? 75 : 55;
    const auraColor =
      shrineState === "completed"
        ? "126, 247, 212"
        : shrineState === "selected"
          ? "255, 226, 138"
          : "126, 247, 212";
    const aura = ctx.createRadialGradient(x, y, 6, x, y, auraRadius);
    aura.addColorStop(0, `rgba(${auraColor}, ${(shrineState === "idle" ? 0.32 : 0.55) * pulse})`);
    aura.addColorStop(1, `rgba(${auraColor}, 0)`);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(x, y, auraRadius, 0, Math.PI * 2);
    ctx.fill();

    // Stone pedestal
    ctx.fillStyle = shrineState === "completed" ? "#4b6b78" : "#3c5460";
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle =
      state.shrineLockedTimer > 0
        ? "#ff6b8b"
        : shrineState === "completed"
          ? "#ffffff"
          : shrineState === "selected"
            ? "#ffd97d"
            : "#9bf6df";
    ctx.lineWidth = state.shrineLockedTimer > 0 || shrineState === "selected" ? 3 : 2;
    ctx.stroke();

    // Distinct invalid-action cue ring when shrine is locked
    if (state.shrineLockedTimer > 0) {
      const shake = prefersReducedMotion ? 0 : Math.sin(state.time * 36) * 2.5;
      ctx.strokeStyle = "rgba(255, 107, 139, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x + shake, y, radius + 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Glowing rune core
    ctx.fillStyle =
      shrineState === "completed" ? "#eafff9" : shrineState === "selected" ? "#ffeaa7" : "#9bf6df";
    ctx.beginPath();
    ctx.moveTo(x, y - 12);
    ctx.lineTo(x + 10, y);
    ctx.lineTo(x, y + 12);
    ctx.lineTo(x - 10, y);
    ctx.closePath();
    ctx.fill();
  }

  function drawTrees() {
    for (const tree of state.trees) {
      // Canopy shadow
      ctx.fillStyle = "rgba(4, 10, 14, 0.55)";
      ctx.beginPath();
      ctx.arc(tree.x + 4, tree.y + 6, tree.radius + 3, 0, Math.PI * 2);
      ctx.fill();

      // Tree canopy
      ctx.fillStyle = "#102a2e";
      ctx.beginPath();
      ctx.arc(tree.x, tree.y, tree.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(110, 190, 175, 0.18)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function drawWisps() {
    for (const w of state.wisps) {
      if (!w.revealed) continue;
      const isCompleted = w.state === "completed";
      const isSelected = w.state === "selected";
      const glowRadius = isCompleted ? 38 : isSelected ? 34 : 26;
      const color = isCompleted
        ? "126, 247, 212"
        : isSelected
          ? "255, 240, 170"
          : "255, 217, 125";
      const glow = ctx.createRadialGradient(w.x, w.y, 2, w.x, w.y, glowRadius);
      glow.addColorStop(0, `rgba(${color}, 0.92)`);
      glow.addColorStop(0.45, `rgba(${color}, 0.35)`);
      glow.addColorStop(1, `rgba(${color}, 0)`);

      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(w.x, w.y, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      if (isCompleted) {
        ctx.strokeStyle = "#7ef7d4";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(w.x, w.y, 10, 0, Math.PI * 2);
        ctx.stroke();
      } else if (isSelected) {
        ctx.strokeStyle = "rgba(255, 240, 170, 0.85)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(w.x, w.y, 12, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = isCompleted ? "#eafff9" : isSelected ? "#ffffff" : "#fff5cc";
      ctx.beginPath();
      ctx.arc(w.x, w.y, isSelected ? 6 : 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayer() {
    const { x, y, radius } = state.player;

    // Lantern glow
    const lantern = ctx.createRadialGradient(x, y, 4, x, y, 130);
    lantern.addColorStop(0, "rgba(155, 246, 223, 0.32)");
    lantern.addColorStop(0.5, "rgba(155, 246, 223, 0.10)");
    lantern.addColorStop(1, "rgba(155, 246, 223, 0)");
    ctx.fillStyle = lantern;
    ctx.beginPath();
    ctx.arc(x, y, 130, 0, Math.PI * 2);
    ctx.fill();

    // Player orb
    ctx.fillStyle = "#9bf6df";
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawFireflies() {
    for (const f of state.fireflies) {
      const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(state.time * 3 + f.phase));
      ctx.fillStyle = `rgba(180, 255, 225, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMistOverlay() {
    // Soft twilight vignette that keeps the magical lights visible
    const vignette = ctx.createRadialGradient(
      state.player.x,
      state.player.y,
      90,
      state.player.x,
      state.player.y,
      460
    );
    vignette.addColorStop(0, "rgba(4, 10, 15, 0)");
    vignette.addColorStop(1, "rgba(4, 10, 15, 0.72)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function drawHazards() {
    for (const h of state.hazards) {
      ctx.save();
      if (h.active) {
        if (h.phaseState === "warning") {
          // Visible warning before activation
          const pulse = 0.5 + 0.5 * Math.sin(state.time * 10);
          ctx.strokeStyle = `rgba(255, 195, 100, ${(0.55 + 0.4 * pulse).toFixed(2)})`;
          ctx.setLineDash([5, 4]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.radius + 4, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = "rgba(255, 175, 90, 0.2)";
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
          ctx.fill();
        } else if (h.phaseState === "active") {
          // Active Level 2 briar/shadow hazard
          const pulse = 0.75 + 0.25 * Math.sin(state.time * 5 + (h.phase || 0));
          ctx.fillStyle = `rgba(185, 58, 92, ${(0.36 * pulse).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.radius + 6, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = "#5c1b2e";
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = "#ff6b8b";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        } else {
          // Recovery window (harmless)
          ctx.strokeStyle = "rgba(130, 120, 160, 0.4)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = "rgba(75, 65, 95, 0.24)";
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.radius - 3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Inactive/dormant briar hazards kept harmless during Level 1 tutorial
        ctx.strokeStyle = "rgba(130, 115, 150, 0.28)";
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "rgba(90, 78, 110, 0.18)";
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius - 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawTutorialHint() {
    if (!state.tutorialHintActive || state.mode !== "playing" || state.wisps.length === 0) {
      return;
    }
    const firstWisp = state.wisps[0];
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 4);

    ctx.save();
    ctx.strokeStyle = `rgba(255, 217, 125, ${(0.45 + 0.45 * pulse).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(firstWisp.x, firstWisp.y, 24 + pulse * 6, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = "600 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(8, 18, 26, 0.85)";
    const label = "Touch to attune";
    const textW = ctx.measureText(label).width + 16;
    const boxX = firstWisp.x - textW / 2;
    const boxY = firstWisp.y - 46;
    ctx.fillRect(boxX, boxY, textW, 22);
    ctx.strokeStyle = "rgba(255, 217, 125, 0.6)";
    ctx.lineWidth = 1;
    ctx.strokeRect(boxX, boxY, textW, 22);

    ctx.fillStyle = "#ffeaa7";
    ctx.fillText(label, firstWisp.x, boxY + 15);
    ctx.restore();
  }

  function drawRevealEffect() {
    if (!state.revealEffect) return;
    const { x, y, timer } = state.revealEffect;
    const progress = 1 - timer / 1.1;
    const radius = prefersReducedMotion ? 24 : 14 + progress * 34;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 217, 125, ${(1 - progress).toFixed(2)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function render() {
    drawBackground();
    drawHazards();
    drawShrine();
    drawTrees();
    drawWisps();
    drawRevealEffect();
    drawTutorialHint();
    drawPlayer();
    drawFireflies();
    drawMistOverlay();
  }

  let lastTime = performance.now();
  function gameLoop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  function clearHeldInputs() {
    keys.clear();
    pointer.active = false;
  }

  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === "KeyM" && !e.repeat) {
      toggleMute();
      return;
    }
    if (e.code === "KeyR" && !e.repeat) {
      startGame();
      return;
    }
    if ((e.code === "Enter" || e.code === "Space") && state.mode !== "playing" && !e.repeat) {
      startGame();
      return;
    }
    keys.add(e.code);
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  window.addEventListener("blur", clearHeldInputs);

  startBtn.addEventListener("click", () => startGame(1));
  restartBtn.addEventListener("click", () => startGame(state.level));
  nextLevelBtn.addEventListener("click", () => startGame(2));
  retryBarBtn.addEventListener("click", () => startGame(state.level));
  muteBtn.addEventListener("click", toggleMute);

  canvas.addEventListener("pointerdown", (e) => {
    const pos = mapPointerToCanvas(e);
    pointer.active = true;
    pointer.x = pos.x;
    pointer.y = pos.y;
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!pointer.active) return;
    const pos = mapPointerToCanvas(e);
    pointer.x = pos.x;
    pointer.y = pos.y;
  });

  window.addEventListener("pointerup", () => {
    pointer.active = false;
  });

  buildWorld();
  requestAnimationFrame(gameLoop);
})();
