(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const startOverlay = document.getElementById("startOverlay");
  const winOverlay = document.getElementById("winOverlay");
  const startBtn = document.getElementById("startBtn");
  const restartBtn = document.getElementById("restartBtn");
  const retryBarBtn = document.getElementById("retryBarBtn");
  const hudStatus = document.getElementById("hudStatus");
  const hudWisps = document.getElementById("hudWisps");
  const winMessage = document.getElementById("winMessage");

  const WIDTH = canvas.width;
  const HEIGHT = canvas.height;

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
    mode: "title", // "title" | "playing" | "won"
    time: 0,
    elapsed: 0,
    player: {
      x: 110,
      y: HEIGHT / 2,
      radius: 12,
      speed: 190
    },
    shrine: {
      x: WIDTH - 115,
      y: HEIGHT / 2,
      radius: 28,
      discovered: false
    },
    wisps: [],
    trees: [],
    fireflies: []
  };

  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function buildWorld() {
    state.elapsed = 0;
    state.player.x = 95;
    state.player.y = randomRange(110, HEIGHT - 110);

    // Place the hidden shrine on the far side of the forest
    state.shrine.x = randomRange(WIDTH - 165, WIDTH - 85);
    state.shrine.y = randomRange(100, HEIGHT - 100);
    state.shrine.discovered = false;

    // Create 5 guiding magical wisps along a winding path toward the shrine
    state.wisps = [];
    const totalWisps = 5;
    for (let i = 0; i < totalWisps; i++) {
      const t = (i + 1) / (totalWisps + 1);
      const baseX = state.player.x + (state.shrine.x - state.player.x) * t;
      const baseY = state.player.y + (state.shrine.y - state.player.y) * t;
      const offsetY = Math.sin(i * 1.9 + 0.6) * 110;
      state.wisps.push({
        baseX,
        baseY: Math.max(70, Math.min(HEIGHT - 70, baseY + offsetY)),
        x: baseX,
        y: baseY,
        phase: i * 1.3,
        attuned: false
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

    // Ambient fireflies
    state.fireflies = Array.from({ length: 40 }, () => ({
      x: randomRange(0, WIDTH),
      y: randomRange(0, HEIGHT),
      vx: randomRange(-12, 12),
      vy: randomRange(-10, 10),
      phase: randomRange(0, Math.PI * 2),
      size: randomRange(1.2, 2.6)
    }));

    updateHud();
  }

  function updateHud() {
    const attunedCount = state.wisps.filter((w) => w.attuned).length;
    hudWisps.textContent = `Wisps Attuned: ${attunedCount} / ${state.wisps.length}`;

    if (state.mode === "title") {
      hudStatus.textContent = "Press Start Journey to enter the woods";
    } else if (state.mode === "won") {
      hudStatus.textContent = "The ancient shrine shines once more!";
    } else if (attunedCount === state.wisps.length) {
      hudStatus.textContent = "The shrine's beacon is revealed — seek its glow!";
    } else {
      hudStatus.textContent = "Follow the magical lights through the mist";
    }
  }

  function startGame() {
    buildWorld();
    state.mode = "playing";
    startOverlay.classList.add("hidden");
    winOverlay.classList.add("hidden");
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

    // Update wisp bobbing
    for (const w of state.wisps) {
      w.x = w.baseX + Math.cos(state.time * 1.4 + w.phase) * 10;
      w.y = w.baseY + Math.sin(state.time * 1.9 + w.phase) * 12;
    }

    if (state.mode !== "playing") return;

    state.elapsed += dt;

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

    // Attune with nearby wisps
    let changed = false;
    for (const w of state.wisps) {
      if (!w.attuned && distance(state.player, w) < state.player.radius + 22) {
        w.attuned = true;
        changed = true;
      }
    }
    if (changed) updateHud();

    // Check shrine discovery
    if (distance(state.player, state.shrine) < state.player.radius + state.shrine.radius) {
      state.shrine.discovered = true;
      state.mode = "won";
      const attunedCount = state.wisps.filter((w) => w.attuned).length;
      winMessage.textContent = `You uncovered the hidden shrine in ${state.elapsed.toFixed(1)}s with ${attunedCount}/${state.wisps.length} wisps attuned.`;
      winOverlay.classList.remove("hidden");
      updateHud();
    }
  }

  function drawBackground() {
    const grad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    grad.addColorStop(0, "#0a1924");
    grad.addColorStop(1, "#07121a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Subtle forest floor moss patches
    ctx.fillStyle = "rgba(35, 84, 72, 0.16)";
    for (let i = 0; i < 8; i++) {
      const x = ((i * 157) % WIDTH);
      const y = ((i * 223) % HEIGHT);
      ctx.beginPath();
      ctx.ellipse(x, y, 70, 34, 0.3 * i, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawShrine() {
    const { x, y, radius, discovered } = state.shrine;
    const pulse = 0.7 + 0.3 * Math.sin(state.time * 2.5);

    // Outer aura
    const auraRadius = discovered ? 95 : 55;
    const aura = ctx.createRadialGradient(x, y, 6, x, y, auraRadius);
    aura.addColorStop(0, `rgba(126, 247, 212, ${0.42 * pulse})`);
    aura.addColorStop(1, "rgba(126, 247, 212, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(x, y, auraRadius, 0, Math.PI * 2);
    ctx.fill();

    // Stone pedestal
    ctx.fillStyle = "#3c5460";
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#9bf6df";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Glowing rune core
    ctx.fillStyle = "#9bf6df";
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
      const glowRadius = w.attuned ? 36 : 28;
      const color = w.attuned ? "155, 246, 223" : "255, 217, 125";
      const glow = ctx.createRadialGradient(w.x, w.y, 2, w.x, w.y, glowRadius);
      glow.addColorStop(0, `rgba(${color}, 0.9)`);
      glow.addColorStop(0.45, `rgba(${color}, 0.35)`);
      glow.addColorStop(1, `rgba(${color}, 0)`);

      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(w.x, w.y, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = w.attuned ? "#eafff9" : "#fff5cc";
      ctx.beginPath();
      ctx.arc(w.x, w.y, 5, 0, Math.PI * 2);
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

  function render() {
    drawBackground();
    drawShrine();
    drawTrees();
    drawWisps();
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

  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  startBtn.addEventListener("click", startGame);
  restartBtn.addEventListener("click", startGame);
  retryBarBtn.addEventListener("click", startGame);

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
