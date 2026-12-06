
"use strict";

// G1296: Conduit Manometer
// Two-level 2D timing and navigation game
// Mobile touch controls + desktop keyboard support

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const ui = {
  overlay: document.getElementById("overlay"),
  overlayTitle: document.getElementById("overlayTitle"),
  overlayMessage: document.getElementById("overlayMessage"),
  mainButton: document.getElementById("mainButton"),
  levelIndicator: document.getElementById("levelIndicator"),
  levelText: document.getElementById("levelText"),
  timeText: document.getElementById("timeText"),
  targetText: document.getElementById("targetText"),
  scoreText: document.getElementById("scoreText"),
  pressureBar: document.getElementById("pressureBar"),
  pressureText: document.getElementById("pressureText"),
  missionText: document.getElementById("missionText"),
  feedback: document.getElementById("feedback"),
  restartButton: document.getElementById("restartButton"),
  mobileAlignButton: document.getElementById("mobileAlignButton"),
  mobileRestartButton: document.getElementById("mobileRestartButton")
};

const WIDTH = canvas.width;
const HEIGHT = canvas.height;

const keys = Object.create(null);
const touchButtons = document.querySelectorAll(".touch-btn");

const pointerQuery = window.matchMedia("(pointer: coarse)");
let isCoarsePointer = pointerQuery.matches;

pointerQuery.addEventListener?.("change", event => {
  isCoarsePointer = event.matches;
});

const CONTROLLED_KEYS = new Set([
  "arrowup",
  "arrowdown",
  "arrowleft",
  "arrowright",
  "w",
  "a",
  "s",
  "d",
  " ",
  "r"
]);

const PLAYER_CONFIG = {
  radius: 15,
  speed: 250,
  color: "#50e4d1"
};

const GAUGE_CONFIG = {
  alignmentDistance: 95,
  successMinimum: 0.32,
  successMaximum: 0.68
};

const GAME_CONFIG = {
  maxDeltaTime: 0.05,
  pressureIncrease: 0.2,
  failedAlignmentIncrease: 3,
  successfulAlignmentDecrease: 22,
  scorePerTarget: 100,
  bonusPerSecond: 5,
  particleCount: 18
};

let gameState = "menu";
let currentLevel = 1;
let score = 0;
let pressure = 20;
let timeLeft = 150;
let elapsed = 0;
let lastFrame = 0;

let player = null;
let targets = [];
let walls = [];
let particles = [];

let previousDisplayedTime = null;
let previousDisplayedPressure = null;
let previousDisplayedScore = null;
let previousPressureState = "";

const activePointers = new Map();

// LEVEL CONFIGURATION

const levels = {
  1: {
    time: 150,
    pressureStart: 20,
    spawn: { x: 75, y: 280 },
    mission:
      "Reach the single glowing console and align its gauge when the needle enters the green zone.",
    walls: [
      { x: 210, y: 0, w: 24, h: 175 },
      { x: 210, y: 270, w: 24, h: 290 },
      { x: 400, y: 105, w: 24, h: 220 },
      { x: 560, y: 0, w: 24, h: 170 },
      { x: 560, y: 260, w: 24, h: 300 }
    ],
    targets: [
      { x: 780, y: 280 }
    ]
  },

  2: {
    time: 180,
    pressureStart: 25,
    spawn: { x: 75, y: 280 },
    mission:
      "Navigate the split lanes, find both glowing consoles and align both gauges before time runs out.",
    walls: [
      { x: 220, y: 0, w: 24, h: 185 },
      { x: 220, y: 260, w: 24, h: 300 },
      { x: 390, y: 80, w: 24, h: 170 },
      { x: 390, y: 330, w: 24, h: 230 },
      { x: 560, y: 0, w: 24, h: 180 },
      { x: 560, y: 255, w: 24, h: 305 },
      { x: 710, y: 120, w: 24, h: 150 },
      { x: 710, y: 360, w: 24, h: 200 }
    ],
    targets: [
      { x: 480, y: 290 },
      { x: 810, y: 300 }
    ]
  }
};

// PLAYER

function createPlayer(position) {
  return {
    x: position.x,
    y: position.y,
    radius: PLAYER_CONFIG.radius,
    speed: PLAYER_CONFIG.speed,
    color: PLAYER_CONFIG.color
  };
}

// INPUT MANAGEMENT

function clearInputs() {
  for (const key in keys) {
    keys[key] = false;
  }

  activePointers.clear();

  touchButtons.forEach(button => {
    button.classList.remove("pressed");
  });
}

function isTouchKeyPressed(key) {
  for (const activeKey of activePointers.values()) {
    if (activeKey === key) return true;
  }

  return false;
}

function updateTouchKey(key) {
  keys[key] = isTouchKeyPressed(key);
}

// START LEVEL

function startLevel(levelNumber) {
  if (!levels[levelNumber]) return;

  currentLevel = levelNumber;

  const config = levels[currentLevel];

  clearInputs();

  player = createPlayer(config.spawn);
  walls = config.walls.map(wall => ({ ...wall }));

  targets = config.targets.map((target, index) => ({
    ...target,
    radius: 25,
    completed: false,
    offset: index * 1.8,
    index
  }));

  pressure = config.pressureStart;
  timeLeft = config.time;
  elapsed = 0;
  particles = [];

  previousDisplayedTime = null;
  previousDisplayedPressure = null;
  previousDisplayedScore = null;
  previousPressureState = "";

  lastFrame = 0;
  gameState = "playing";

  ui.overlay.classList.add("hidden");

  ui.levelIndicator.textContent = `LEVEL ${currentLevel}`;
  ui.levelText.textContent = `${currentLevel} / 2`;
  ui.missionText.textContent = config.mission;
  ui.feedback.textContent = "Reach the glowing console.";
  ui.feedback.style.color = "#48d9c5";
  ui.targetText.textContent = `0 / ${targets.length}`;

  updateHUD(true);
}

// RESTART GAME

function restartGame() {
  score = 0;
  startLevel(1);
}

// KEYBOARD CONTROLS

function getKeyboardKey(event) {
  if (event.code === "Space") return " ";
  return event.key.toLowerCase();
}

window.addEventListener("keydown", event => {
  const key = getKeyboardKey(event);

  if (!CONTROLLED_KEYS.has(key)) return;

  if (key !== "r") {
    event.preventDefault();
  }

  const alreadyPressed = keys[key];
  keys[key] = true;

  if (
    key === " " &&
    !alreadyPressed &&
    gameState === "playing"
  ) {
    calibrateTarget();
  }

  if (key === "r" && !event.repeat) {
    if (gameState === "playing") {
      startLevel(currentLevel);
    } else if (
      gameState === "lost" ||
      gameState === "won"
    ) {
      restartGame();
    }
  }
});

window.addEventListener("keyup", event => {
  const key = getKeyboardKey(event);

  if (CONTROLLED_KEYS.has(key)) {
    keys[key] = false;
    updateTouchKey(key);
  }
});

// PREVENT STUCK INPUTS

window.addEventListener("blur", () => {
  clearInputs();
  lastFrame = 0;
});

document.addEventListener("visibilitychange", () => {
  clearInputs();
  lastFrame = 0;
});

// MOBILE TOUCH CONTROLS

touchButtons.forEach(button => {
  const key = (button.dataset.key || "").toLowerCase();

  if (!key) return;

  function pressButton(event) {
    event.preventDefault();

    if (gameState !== "playing") return;

    activePointers.set(event.pointerId, key);
    updateTouchKey(key);
    button.classList.add("pressed");

    if (button.setPointerCapture) {
      try {
        button.setPointerCapture(event.pointerId);
      } catch (error) {
        // Pointer capture is optional.
      }
    }
  }

  function releaseButton(event) {
    if (!event) return;

    event.preventDefault();

    // Ignore duplicate release events.
    if (!activePointers.has(event.pointerId)) return;

    activePointers.delete(event.pointerId);
    updateTouchKey(key);

    const stillPressed = Array.from(
      activePointers.values()
    ).includes(key);

    if (!stillPressed) {
      button.classList.remove("pressed");
    }
  }

  button.addEventListener("pointerdown", pressButton);
  button.addEventListener("pointerup", releaseButton);
  button.addEventListener("pointercancel", releaseButton);
  button.addEventListener("lostpointercapture", releaseButton);

  button.addEventListener("contextmenu", event => {
    event.preventDefault();
  });
});

// COLLISION DETECTION

function circleTouchesRect(x, y, radius, rect) {
  const nearestX = Math.max(
    rect.x,
    Math.min(x, rect.x + rect.w)
  );

  const nearestY = Math.max(
    rect.y,
    Math.min(y, rect.y + rect.h)
  );

  const dx = x - nearestX;
  const dy = y - nearestY;

  return dx * dx + dy * dy < radius * radius;
}

function canMoveTo(x, y) {
  if (
    x - player.radius < 0 ||
    x + player.radius > WIDTH ||
    y - player.radius < 0 ||
    y + player.radius > HEIGHT
  ) {
    return false;
  }

  for (let i = 0; i < walls.length; i++) {
    if (
      circleTouchesRect(
        x,
        y,
        player.radius,
        walls[i]
      )
    ) {
      return false;
    }
  }

  return true;
}

// PLAYER MOVEMENT

function movePlayer(dt) {
  if (!player) return;

  let dx = 0;
  let dy = 0;

  if (keys.w || keys.arrowup) dy--;
  if (keys.s || keys.arrowdown) dy++;

  if (keys.a || keys.arrowleft) dx--;
  if (keys.d || keys.arrowright) dx++;

  if (dx === 0 && dy === 0) return;

  const length = Math.hypot(dx, dy);

  dx /= length;
  dy /= length;

  const distance = player.speed * dt;

  const nextX = player.x + dx * distance;
  const nextY = player.y + dy * distance;

  if (canMoveTo(nextX, player.y)) {
    player.x = nextX;
  }

  if (canMoveTo(player.x, nextY)) {
    player.y = nextY;
  }
}

// GAUGE VALUE

function getGaugeValue(target) {
  return (
    Math.sin(elapsed * 2.1 + target.offset) + 1
  ) / 2;
}

// CALIBRATION

function calibrateTarget() {
  if (gameState !== "playing" || !player) return;

  let nearbyTarget = null;
  let nearestDistanceSquared = Infinity;

  const maxDistanceSquared =
    GAUGE_CONFIG.alignmentDistance ** 2;

  for (const target of targets) {
    if (target.completed) continue;

    const dx = player.x - target.x;
    const dy = player.y - target.y;
    const distanceSquared = dx * dx + dy * dy;

    if (
      distanceSquared < maxDistanceSquared &&
      distanceSquared < nearestDistanceSquared
    ) {
      nearestDistanceSquared = distanceSquared;
      nearbyTarget = target;
    }
  }

  if (!nearbyTarget) {
    ui.feedback.textContent =
      "Move closer to an active console first.";

    ui.feedback.style.color = "#f0a43b";
    return;
  }

  const value = getGaugeValue(nearbyTarget);

  if (
    value >= GAUGE_CONFIG.successMinimum &&
    value <= GAUGE_CONFIG.successMaximum
  ) {
    nearbyTarget.completed = true;

    score += GAME_CONFIG.scorePerTarget;

    pressure = Math.max(
      0,
      pressure - GAME_CONFIG.successfulAlignmentDecrease
    );

    createParticles(nearbyTarget.x, nearbyTarget.y);

    ui.feedback.textContent =
      "SUCCESS! Gauge aligned. Target stabilized.";

    ui.feedback.style.color = "#57e5a5";

    const completedCount = targets.reduce(
      (count, target) =>
        count + (target.completed ? 1 : 0),
      0
    );

    ui.targetText.textContent =
      `${completedCount} / ${targets.length}`;

    if (completedCount === targets.length) {
      completeLevel();
    }
  } else {
    pressure = Math.min(
      100,
      pressure + GAME_CONFIG.failedAlignmentIncrease
    );

    ui.feedback.textContent =
      "Not aligned! Wait for the needle to enter the green zone.";

    ui.feedback.style.color = "#f0a43b";
  }

  updateHUD(true);
}

// LEVEL COMPLETION

function completeLevel() {
  if (gameState !== "playing") return;

  clearInputs();

  if (currentLevel === 1) {
    gameState = "levelwon";

    ui.overlayTitle.textContent = "LEVEL 1 COMPLETED!";

    ui.overlayMessage.textContent =
      "Excellent work! You mastered basic gauge alignment. Level 2 introduces split lanes and two targets.";

    ui.mainButton.textContent = "NEXT LEVEL";
  } else {
    gameState = "won";

    score += Math.floor(
      timeLeft * GAME_CONFIG.bonusPerSecond
    );

    ui.overlayTitle.textContent = "MISSION COMPLETED!";

    ui.overlayMessage.textContent =
      `Congratulations! You completed both levels. Final score: ${score}.`;

    ui.mainButton.textContent = "PLAY AGAIN";
  }

  updateHUD(true);
  ui.overlay.classList.remove("hidden");
}

// GAME OVER

function loseGame(reason) {
  if (gameState !== "playing") return;

  gameState = "lost";
  clearInputs();

  ui.overlayTitle.textContent = "MISSION FAILED";
  ui.overlayMessage.textContent = reason;
  ui.mainButton.textContent = "RESTART GAME";

  ui.overlay.classList.remove("hidden");
}

// PARTICLES

function createParticles(x, y) {
  for (
    let i = 0;
    i < GAME_CONFIG.particleCount;
    i++
  ) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 40 + Math.random() * 130;

    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.7
    });
  }
}

// PARTICLE UPDATE

function updateParticles(dt) {
  let activeCount = 0;

  for (let i = 0; i < particles.length; i++) {
    const particle = particles[i];

    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.life -= dt;

    if (particle.life > 0) {
      particles[activeCount++] = particle;
    }
  }

  particles.length = activeCount;
}

// GAME UPDATE

function update(dt) {
  if (
    gameState !== "playing" ||
    document.hidden
  ) {
    return;
  }

  elapsed += dt;
  timeLeft = Math.max(0, timeLeft - dt);

  pressure = Math.min(
    100,
    pressure + GAME_CONFIG.pressureIncrease * dt
  );

  movePlayer(dt);
  updateParticles(dt);

  if (pressure >= 100) {
    loseGame(
      "The energy meter reached its game limit. Restart and try again."
    );
  } else if (timeLeft <= 0) {
    loseGame(
      "Time ran out before all targets were completed."
    );
  }

  updateHUD();
}

// HUD UPDATE

function updateHUD(force = false) {
  const displayedTime = `${Math.ceil(timeLeft)}s`;
  const displayedScore = String(score);

  const safePressure = Math.max(
    0,
    Math.min(100, pressure)
  );

  const roundedPressure = Math.round(safePressure);

  if (
    force ||
    displayedTime !== previousDisplayedTime
  ) {
    ui.timeText.textContent = displayedTime;
    previousDisplayedTime = displayedTime;
  }

  if (
    force ||
    displayedScore !== previousDisplayedScore
  ) {
    ui.scoreText.textContent = displayedScore;
    previousDisplayedScore = displayedScore;
  }

  if (
    force ||
    roundedPressure !== previousDisplayedPressure
  ) {
    ui.pressureBar.style.width = `${roundedPressure}%`;
    ui.pressureText.textContent = `${roundedPressure}%`;

    ui.pressureBar.setAttribute(
      "aria-valuenow",
      roundedPressure
    );

    previousDisplayedPressure = roundedPressure;
  }

  let pressureState = "";

  if (safePressure >= 75) {
    pressureState = "danger";
  } else if (safePressure >= 50) {
    pressureState = "warning";
  }

  if (
    force ||
    pressureState !== previousPressureState
  ) {
    ui.pressureBar.classList.remove(
      "warning",
      "danger"
    );

    if (pressureState) {
      ui.pressureBar.classList.add(pressureState);
    }

    previousPressureState = pressureState;
  }
}

// BACKGROUND

function drawBackground() {
  ctx.fillStyle = "#121d29";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.strokeStyle = "rgba(100, 150, 175, 0.09)";
  ctx.lineWidth = 1;

  for (let x = 0; x <= WIDTH; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, HEIGHT);
    ctx.stroke();
  }

  for (let y = 0; y <= HEIGHT; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WIDTH, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(72, 217, 197, 0.17)";
  ctx.setLineDash([8, 12]);

  ctx.beginPath();
  ctx.moveTo(0, HEIGHT / 2);
  ctx.lineTo(WIDTH, HEIGHT / 2);
  ctx.stroke();

  ctx.setLineDash([]);
}

// WALLS

function drawWalls() {
  for (const wall of walls) {
    ctx.fillStyle = "#344556";
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);

    ctx.strokeStyle = "#536b7d";
    ctx.lineWidth = 2;
    ctx.strokeRect(wall.x, wall.y, wall.w, wall.h);

    ctx.fillStyle = "rgba(255,255,255,0.07)";
    ctx.fillRect(
      wall.x + 5,
      wall.y + 5,
      Math.max(2, wall.w - 10),
      Math.max(2, wall.h - 10)
    );
  }
}

// GAUGE DRAWING

function drawGauge(target) {
  const { x, y } = target;
  const value = getGaugeValue(target);

  ctx.save();

  ctx.beginPath();
  ctx.arc(x, y, 33, 0, Math.PI * 2);

  ctx.fillStyle = target.completed
    ? "#174b40"
    : "#203746";

  ctx.fill();

  ctx.strokeStyle = target.completed
    ? "#57e5a5"
    : "#48d9c5";

  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, 22, 0, Math.PI * 2);
  ctx.fillStyle = "#0c1720";
  ctx.fill();

  // Full gauge track
  ctx.beginPath();
  ctx.arc(
    x,
    y,
    18,
    Math.PI,
    Math.PI * 2
  );

  ctx.strokeStyle = "#526574";
  ctx.lineWidth = 5;
  ctx.stroke();

  // Green zone matches the actual success range
  const greenStart =
    Math.PI + GAUGE_CONFIG.successMinimum * Math.PI;

  const greenEnd =
    Math.PI + GAUGE_CONFIG.successMaximum * Math.PI;

  ctx.beginPath();
  ctx.arc(
    x,
    y,
    18,
    greenStart,
    greenEnd
  );

  ctx.strokeStyle = "#57e5a5";
  ctx.lineWidth = 5;
  ctx.stroke();

  // Gauge needle
  const angle = Math.PI + value * Math.PI;

  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(
    x + Math.cos(angle) * 16,
    y + Math.sin(angle) * 16
  );

  ctx.strokeStyle = target.completed
    ? "#57e5a5"
    : "#fff";

  ctx.lineWidth = 3;
  ctx.stroke();

  // Needle center
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();

  ctx.fillStyle = target.completed
    ? "#57e5a5"
    : "#c7d5df";

  ctx.font = "bold 11px Arial";
  ctx.textAlign = "center";

  ctx.fillText(
    target.completed
      ? "STABLE"
      : `TARGET ${target.index + 1}`,
    x,
    y + 49
  );

  if (target.completed) {
    ctx.font = "bold 16px Arial";
    ctx.fillStyle = "#57e5a5";
    ctx.fillText("✓", x, y - 42);
  }

  ctx.restore();
}

// PLAYER DRAWING

function drawPlayer() {
  if (!player) return;

  ctx.save();

  ctx.shadowBlur = 18;
  ctx.shadowColor = "#48d9c5";

  ctx.beginPath();
  ctx.arc(
    player.x,
    player.y,
    player.radius,
    0,
    Math.PI * 2
  );

  ctx.fillStyle = player.color;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#d8fff8";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(
    player.x + 5,
    player.y - 4,
    3,
    0,
    Math.PI * 2
  );

  ctx.fillStyle = "#102a32";
  ctx.fill();

  ctx.restore();
}

// PARTICLE DRAWING

function drawParticles() {
  for (const particle of particles) {
    ctx.globalAlpha = Math.max(
      0,
      Math.min(1, particle.life)
    );

    ctx.fillStyle = "#57e5a5";
    ctx.beginPath();
    ctx.arc(
      particle.x,
      particle.y,
      3,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  ctx.globalAlpha = 1;
}

// INTERACTION HINT

function drawInteractionHint() {
  if (gameState !== "playing" || !player) return;

  const maxDistanceSquared =
    GAUGE_CONFIG.alignmentDistance ** 2;

  let nearby = false;

  for (const target of targets) {
    if (target.completed) continue;

    const dx = player.x - target.x;
    const dy = player.y - target.y;

    if (
      dx * dx + dy * dy <
      maxDistanceSquared
    ) {
      nearby = true;
      break;
    }
  }

  if (nearby) {
    ctx.fillStyle = "#57e5a5";
    ctx.font = "bold 14px Arial";
    ctx.textAlign = "center";

    ctx.fillText(
      isCoarsePointer
        ? "TAP ALIGN BUTTON"
        : "PRESS SPACE TO ALIGN",
      player.x,
      player.y - 30
    );
  }
}

// LEVEL 2 FOG

function drawFog() {
  if (currentLevel !== 2) return;

  const fog = ctx.createLinearGradient(
    0,
    0,
    WIDTH,
    HEIGHT
  );

  fog.addColorStop(0, "rgba(160, 180, 195, 0.01)");
  fog.addColorStop(0.5, "rgba(160, 180, 195, 0.045)");
  fog.addColorStop(1, "rgba(160, 180, 195, 0.075)");

  ctx.fillStyle = fog;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

// RENDER

function render() {
  drawBackground();
  drawWalls();

  for (const target of targets) {
    drawGauge(target);
  }

  drawFog();
  drawParticles();
  drawPlayer();
  drawInteractionHint();

  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = "12px Arial";
  ctx.textAlign = "left";

  ctx.fillText(`LEVEL ${currentLevel}`, 18, 25);
}

// GAME LOOP

function gameLoop(timestamp) {
  if (document.hidden) {
    lastFrame = 0;
    requestAnimationFrame(gameLoop);
    return;
  }

  const rawDelta = lastFrame
    ? (timestamp - lastFrame) / 1000
    : 0;

  const dt = Math.min(
    Math.max(rawDelta, 0),
    GAME_CONFIG.maxDeltaTime
  );

  lastFrame = timestamp;

  update(dt);
  render();

  requestAnimationFrame(gameLoop);
}

// MAIN BUTTON

ui.mainButton.addEventListener("click", () => {
  if (gameState === "menu") {
    restartGame();
  } else if (gameState === "levelwon") {
    startLevel(2);
  } else if (
    gameState === "won" ||
    gameState === "lost"
  ) {
    restartGame();
  }
});

// DESKTOP RESTART

ui.restartButton.addEventListener("click", () => {
  if (gameState === "playing") {
    startLevel(currentLevel);
  } else {
    restartGame();
  }
});

// MOBILE RESTART

if (ui.mobileRestartButton) {
  ui.mobileRestartButton.addEventListener("click", () => {
    if (gameState === "playing") {
      startLevel(currentLevel);
    } else {
      restartGame();
    }
  });
}

// MOBILE ALIGN

if (ui.mobileAlignButton) {
  ui.mobileAlignButton.addEventListener("click", event => {
    event.preventDefault();
    calibrateTarget();
  });
}

// INITIAL SCREEN

drawBackground();

ctx.fillStyle = "#48d9c5";
ctx.font = "bold 24px Arial";
ctx.textAlign = "center";

ctx.fillText(
  "G1296 CONDUIT MANOMETER",
  WIDTH / 2,
  HEIGHT / 2
);

// START GAME LOOP

requestAnimationFrame(gameLoop);
