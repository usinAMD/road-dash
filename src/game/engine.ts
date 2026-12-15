import {
  BASE_SPEED,
  BEST_SCORE_KEY,
  COYOTE_WINDOW,
  DESPAWN_Z,
  FAST_FALL_VELOCITY,
  GRAVITY,
  HIGH_BARRIER_BOTTOM,
  HIGH_BARRIER_LEN,
  HIGH_BARRIER_TOP,
  HOVERBOARD_DURATION,
  INVULN_DURATION,
  JETPACK_ALTITUDE,
  JETPACK_DURATION,
  JUMP_BUFFER_WINDOW,
  JUMP_VELOCITY,
  LANE_WIDTH,
  LOW_BARRIER_H,
  LOW_BARRIER_LEN,
  MAGNET_DURATION,
  MAX_SPEED,
  MULTIPLIER_DURATION,
  PLAYER_HALF_W,
  PLAYER_HEIGHT,
  PLAYER_ROLL_HEIGHT,
  ROLL_DURATION,
  SPEED_ACCEL,
  START_BOARDS,
  STUMBLE_DURATION,
  TRAIN_HALF_W,
  TRAIN_HEIGHT,
  VISIBLE_Z,
  WARP_COIN_GAIN,
  WARP_DRAIN_PER_SEC,
  WARP_MAX_ENERGY,
  WARP_START_ENERGY,
  WARP_TIME_SCALE,
} from './constants';
import type {
  CameraMode,
  GamePhase,
  HudSnapshot,
  Lane,
  Obstacle,
  ObstacleKind,
  PowerUpKind,
  WorldState,
} from './types';

const VEHICLE_PALETTES = [
  { color: '#2b3b4e', accent: '#38bdf8' },
  { color: '#333b48', accent: '#f59e0b' },
  { color: '#1e3246', accent: '#10b981' },
  { color: '#3f2e3b', accent: '#fb7185' },
];

const CAMERA_ORDER: CameraMode[] = ['chase', 'low_pro', 'hyper_4d'];

function readBestScore(): number {
  try {
    const raw = localStorage.getItem(BEST_SCORE_KEY);
    return raw ? Math.max(0, Number.parseInt(raw, 10) || 0) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(score));
  } catch {
    // ignore storage errors
  }
}

export function createWorld(
  phase: GamePhase = 'ready',
  cameraMode: CameraMode = 'chase',
  immortal = true,
): WorldState {
  const world: WorldState = {
    phase,
    distance: 0,
    score: 0,
    coins: 0,
    bestScore: readBestScore(),
    speed: BASE_SPEED,
    elapsed: 0,
    nextChunkZ: 34,
    nextEntityId: 1,
    warpEnergy: WARP_START_ENERGY,
    warpActive: false,
    magnetTimer: 0,
    jetpackTimer: 0,
    multiplierTimer: 0,
    boardTimer: 0,
    boards: START_BOARDS,
    immortal,
    shieldBannerTimer: 0,
    isNewBest: false,
    crashReason: '',
    player: {
      lane: 0,
      prevLane: 0,
      x: 0,
      y: 0,
      vy: 0,
      z: 0,
      onGround: true,
      rolling: false,
      rollTimer: 0,
      jumpBuffer: 0,
      coyoteTimer: 0,
      stumbleTimer: 0,
      invulnTimer: 0,
      shieldPulse: 0,
      runCycle: 0,
      squash: 1,
    },
    camera: {
      x: 0,
      y: 3.5,
      shake: 0,
      tilt: 0,
      mode: cameraMode,
      fovBoost: 0,
    },
    obstacles: [],
    coinItems: [],
    powerUps: [],
    particles: [],
    events: [],
  };

  while (world.nextChunkZ < VISIBLE_Z) {
    spawnChunk(world);
  }
  return world;
}

export function toHudSnapshot(world: WorldState): HudSnapshot {
  const jetFactor = world.jetpackTimer > 0 ? 1.32 : 1;
  const effectiveSpeed = world.speed * jetFactor * (world.warpActive ? WARP_TIME_SCALE : 1);
  return {
    phase: world.phase,
    score: Math.floor(world.score),
    distance: Math.floor(world.distance),
    coins: world.coins,
    bestScore: world.bestScore,
    kmh: Math.round(effectiveSpeed * 3.6),
    multiplier: world.multiplierTimer > 0 ? 2 : 1,
    warpEnergy: Math.round(world.warpEnergy),
    warpActive: world.warpActive,
    magnetTimer: Math.max(0, Math.round(world.magnetTimer * 10) / 10),
    jetpackTimer: Math.max(0, Math.round(world.jetpackTimer * 10) / 10),
    multiplierTimer: Math.max(0, Math.round(world.multiplierTimer * 10) / 10),
    boardTimer: Math.max(0, Math.round(world.boardTimer * 10) / 10),
    boards: world.boards,
    immortal: world.immortal,
    cameraMode: world.camera.mode,
    stumbling: world.player.stumbleTimer > 0,
    shieldBannerTimer: world.shieldBannerTimer,
    isNewBest: world.isNewBest,
    crashReason: world.crashReason,
  };
}

export function cycleCameraMode(world: WorldState): CameraMode {
  const idx = CAMERA_ORDER.indexOf(world.camera.mode);
  const next = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
  world.camera.mode = next;
  return next;
}

export function toggleImmortal(world: WorldState): boolean {
  world.immortal = !world.immortal;
  if (world.immortal) {
    world.player.shieldPulse = 1;
  }
  return world.immortal;
}

export function toggleWarp(world: WorldState): void {
  if (world.phase !== 'playing') return;
  if (world.warpActive) {
    world.warpActive = false;
  } else if (world.warpEnergy >= 16) {
    world.warpActive = true;
  }
}

export function activateHoverboard(world: WorldState): void {
  if (world.phase !== 'playing') return;
  if (world.boardTimer > 0 || world.boards <= 0 || world.jetpackTimer > 0) return;
  world.boards -= 1;
  world.boardTimer = HOVERBOARD_DURATION;
  world.player.shieldPulse = 1;
  world.events.push({ type: 'board' });
  spawnParticles(world, world.player.x, world.player.y + 0.3, 0, '#38bdf8', 14, 5);
}

export function switchLane(world: WorldState, delta: -1 | 1): void {
  if (world.phase !== 'playing') return;
  const next = Math.max(-1, Math.min(1, world.player.lane + delta)) as Lane;
  if (next === world.player.lane) return;
  world.player.prevLane = world.player.lane;
  world.player.lane = next;
  world.camera.tilt = delta * 0.045;
  world.events.push({ type: 'lane' });
}

export function triggerJump(world: WorldState): void {
  if (world.phase !== 'playing' || world.jetpackTimer > 0) return;
  world.player.jumpBuffer = JUMP_BUFFER_WINDOW;
}

export function triggerRoll(world: WorldState): void {
  if (world.phase !== 'playing' || world.jetpackTimer > 0) return;
  const p = world.player;
  if (!p.onGround) {
    p.vy = Math.min(p.vy, FAST_FALL_VELOCITY);
  }
  p.rolling = true;
  p.rollTimer = ROLL_DURATION;
  p.squash = 0.72;
  world.events.push({ type: 'roll' });
}

function addObstacle(
  world: WorldState,
  kind: ObstacleKind,
  lane: Lane,
  z: number,
  length: number,
  speed = 0,
): void {
  const pal = VEHICLE_PALETTES[world.nextEntityId % VEHICLE_PALETTES.length];
  world.obstacles.push({
    id: world.nextEntityId++,
    kind,
    lane,
    z,
    length,
    speed,
    color: pal.color,
    accent: pal.accent,
  });
}

function addCoinLine(
  world: WorldState,
  lane: Lane,
  startZ: number,
  count: number,
  spacing: number,
  y = 0.85,
): void {
  const x = lane * LANE_WIDTH;
  for (let i = 0; i < count; i++) {
    world.coinItems.push({
      id: world.nextEntityId++,
      lane,
      x,
      y,
      z: startZ + i * spacing,
      collected: false,
      magnetized: false,
    });
  }
}

function addCoinArc(world: WorldState, lane: Lane, centerZ: number, peakY = 2.2): void {
  const offsets = [-3.2, -1.6, 0, 1.6, 3.2];
  const x = lane * LANE_WIDTH;
  for (let i = 0; i < offsets.length; i++) {
    const t = (i - 2) / 2;
    const y = peakY - t * t * 1.15;
    world.coinItems.push({
      id: world.nextEntityId++,
      lane,
      x,
      y,
      z: centerZ + offsets[i],
      collected: false,
      magnetized: false,
    });
  }
}

function addPowerUp(world: WorldState, kind: PowerUpKind, lane: Lane, z: number, y = 1.05): void {
  world.powerUps.push({
    id: world.nextEntityId++,
    kind,
    lane,
    y,
    z,
    collected: false,
  });
}

function spawnParticles(
  world: WorldState,
  x: number,
  y: number,
  z: number,
  color: string,
  count: number,
  spread = 4,
): void {
  for (let i = 0; i < count; i++) {
    world.particles.push({
      x,
      y,
      z,
      vx: (Math.random() - 0.5) * spread,
      vy: Math.random() * spread * 0.9 + 1.5,
      vz: (Math.random() - 0.5) * spread,
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
      color,
      size: 0.09 + Math.random() * 0.1,
    });
  }
}

function spawnChunk(world: WorldState): void {
  const z = world.nextChunkZ;
  const lanes: Lane[] = [-1, 0, 1];
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const pattern = Math.floor(Math.random() * 6);
  const difficulty = Math.min(1, world.distance / 1500);

  // If jetpack is active, populate aerial coin lanes high above obstacles!
  if (world.jetpackTimer > 0.8) {
    const airLane = pick(lanes);
    addCoinLine(world, airLane, z + 2, 7, 3.0, JETPACK_ALTITUDE);
  }

  // Occasional power-up spawn in safe corridor or atop train
  const maybeSpawnPowerUp = (lane: Lane, pz: number, py = 1.05) => {
    if (Math.random() < 0.34) {
      const kinds: PowerUpKind[] = ['magnet', 'jetpack', 'multiplier', 'board'];
      addPowerUp(world, pick(kinds), lane, pz, py);
    }
  };

  if (pattern === 0) {
    const safe = pick(lanes);
    for (const l of lanes) {
      if (l === safe) {
        addCoinLine(world, l, z, 5, 2.8, 0.85);
        maybeSpawnPowerUp(l, z + 15.5, 1.05);
      } else if (Math.random() < 0.55) {
        addObstacle(world, 'barrier_low', l, z + 4, LOW_BARRIER_LEN);
        if (Math.random() < 0.55) addCoinArc(world, l, z + 4.4);
      } else {
        addObstacle(world, 'barrier_high', l, z + 4, HIGH_BARRIER_LEN);
        addCoinLine(world, l, z + 2, 3, 2.2, 0.55);
      }
    }
    world.nextChunkZ = z + 25;
  } else if (pattern === 1) {
    const rampLane = pick(lanes);
    const otherLanes = lanes.filter((l) => l !== rampLane);
    addObstacle(world, 'train_ramp', rampLane, z, 4.8);
    addObstacle(world, 'train_static', rampLane, z + 4.8, 15);
    addCoinLine(world, rampLane, z + 5.8, 5, 2.8, TRAIN_HEIGHT + 0.85);
    maybeSpawnPowerUp(rampLane, z + 19.2, TRAIN_HEIGHT + 1.0);

    const blocked = pick(otherLanes);
    addObstacle(world, 'train_static', blocked, z + 3, 13);
    const free = otherLanes.find((l) => l !== blocked)!;
    addObstacle(world, 'barrier_high', free, z + 8, HIGH_BARRIER_LEN);
    addCoinLine(world, free, z + 5, 4, 2.4, 0.55);
    world.nextChunkZ = z + 31;
  } else if (pattern === 2) {
    const movingLane = pick(lanes);
    const otherLanes = lanes.filter((l) => l !== movingLane);
    const extraSpeed = 9 + difficulty * 9;
    addObstacle(world, 'train_moving', movingLane, z + 18, 14, extraSpeed);
    addObstacle(world, 'barrier_low', otherLanes[0], z + 4, LOW_BARRIER_LEN);
    addCoinArc(world, otherLanes[0], z + 4.4);
    addCoinLine(world, otherLanes[1], z + 2, 5, 3, 0.85);
    maybeSpawnPowerUp(otherLanes[1], z + 17, 1.05);
    world.nextChunkZ = z + 29;
  } else if (pattern === 3) {
    const open1 = pick(lanes);
    for (const l of lanes) {
      if (l !== open1) addObstacle(world, 'train_static', l, z, 11.5);
    }
    addCoinLine(world, open1, z + 1.5, 4, 2.6, 0.85);

    const open2 = lanes[(lanes.indexOf(open1) + 1) % 3];
    for (const l of lanes) {
      if (l !== open2) addObstacle(world, 'barrier_low', l, z + 17, LOW_BARRIER_LEN);
    }
    addCoinLine(world, open2, z + 15, 4, 2.6, 0.85);
    world.nextChunkZ = z + 33;
  } else if (pattern === 4) {
    const l1 = pick(lanes);
    addObstacle(world, 'barrier_low', l1, z + 2, LOW_BARRIER_LEN);
    addObstacle(world, 'barrier_high', l1, z + 12, HIGH_BARRIER_LEN);
    addCoinLine(world, l1, z + 9, 4, 2.5, 0.55);

    const rest = lanes.filter((l) => l !== l1);
    addObstacle(world, 'train_ramp', rest[0], z + 3, 4.8);
    addObstacle(world, 'train_static', rest[0], z + 7.8, 13);
    addCoinLine(world, rest[0], z + 8.8, 4, 2.8, TRAIN_HEIGHT + 0.85);
    addCoinLine(world, rest[1], z + 4, 5, 3, 0.85);
    maybeSpawnPowerUp(rest[1], z + 19, 1.05);
    world.nextChunkZ = z + 31;
  } else {
    const clearLane = pick(lanes);
    for (const l of lanes) {
      if (l === clearLane) {
        addCoinLine(world, l, z + 2, 6, 2.7, 0.85);
        maybeSpawnPowerUp(l, z + 19, 1.05);
      } else {
        const extra = 8 + difficulty * 7 + (l === -1 ? 1.5 : 0);
        addObstacle(world, 'train_moving', l, z + 15, 13, extra);
      }
    }
    world.nextChunkZ = z + 30;
  }
}

function getSupportHeight(obs: Obstacle, px: number, pz: number): number | null {
  const ox = obs.lane * LANE_WIDTH;
  if (Math.abs(px - ox) > TRAIN_HALF_W + PLAYER_HALF_W * 0.45) return null;
  if (pz < obs.z - 0.15 || pz > obs.z + obs.length + 0.15) return null;

  if (obs.kind === 'train_static' || obs.kind === 'train_moving') {
    return TRAIN_HEIGHT;
  }
  if (obs.kind === 'train_ramp') {
    const t = Math.max(0, Math.min(1, (pz - obs.z) / obs.length));
    return t * TRAIN_HEIGHT;
  }
  return null;
}

function handleImpact(world: WorldState, reason: string): boolean {
  const p = world.player;
  if (p.invulnTimer > 0) return false;

  if (world.immortal) {
    p.invulnTimer = 0.65;
    p.shieldPulse = 1;
    world.shieldBannerTimer = 1.3;
    world.camera.shake = 0.25;
    world.events.push({ type: 'shield' });
    spawnParticles(world, p.x, p.y + 0.9, 0.3, '#22d3ee', 14, 6);
    return false;
  }

  if (world.boardTimer > 0) {
    world.boardTimer = 0;
    p.invulnTimer = INVULN_DURATION;
    p.shieldPulse = 1;
    world.shieldBannerTimer = 1.3;
    world.camera.shake = 0.45;
    world.events.push({ type: 'shield' });
    // Blast away obstacles close to the player
    world.obstacles = world.obstacles.filter((o) => o.z > 16 || o.z + o.length < -2);
    spawnParticles(world, p.x, p.y + 0.7, 0.4, '#38bdf8', 24, 9);
    return false;
  }

  world.phase = 'gameover';
  world.warpActive = false;
  world.crashReason = reason;
  world.camera.shake = 0.65;
  world.events.push({ type: 'crash' });
  const finalScore = Math.floor(world.score);
  if (finalScore > world.bestScore) {
    world.bestScore = finalScore;
    world.isNewBest = true;
    saveBestScore(finalScore);
  }
  spawnParticles(world, p.x, p.y + 0.8, 0.5, '#ef4444', 26, 9);
  return true;
}

export function stepWorld(world: WorldState, rawDt: number): void {
  const realDt = Math.min(rawDt, 0.05);
  world.elapsed += realDt;

  world.camera.shake = Math.max(0, world.camera.shake - realDt * 2.0);
  world.camera.tilt *= Math.exp(-9 * realDt);
  world.player.shieldPulse = Math.max(0, world.player.shieldPulse - realDt * 1.6);
  if (world.shieldBannerTimer > 0) {
    world.shieldBannerTimer = Math.max(0, world.shieldBannerTimer - realDt);
  }

  const targetFovBoost =
    world.warpActive
      ? 11
      : (world.jetpackTimer > 0 ? 7 : 0) + Math.max(0, (world.speed - BASE_SPEED) * 0.24);
  world.camera.fovBoost +=
    (targetFovBoost - world.camera.fovBoost) * (1 - Math.exp(-8 * realDt));

  for (let i = world.particles.length - 1; i >= 0; i--) {
    const pt = world.particles[i];
    pt.life -= realDt;
    pt.x += pt.vx * realDt;
    pt.y += pt.vy * realDt;
    pt.z += pt.vz * realDt;
    pt.vy -= 18 * realDt;
    if (pt.life <= 0) world.particles.splice(i, 1);
  }

  if (world.phase === 'ready') {
    world.player.runCycle += realDt * 7.5;
    world.camera.x = Math.sin(world.elapsed * 0.7) * 0.45;
    return;
  }

  if (world.phase !== 'playing') {
    return;
  }

  // Power-up timers
  if (world.magnetTimer > 0) world.magnetTimer = Math.max(0, world.magnetTimer - realDt);
  if (world.multiplierTimer > 0) {
    world.multiplierTimer = Math.max(0, world.multiplierTimer - realDt);
  }
  if (world.boardTimer > 0) world.boardTimer = Math.max(0, world.boardTimer - realDt);
  if (world.jetpackTimer > 0) {
    world.jetpackTimer = Math.max(0, world.jetpackTimer - realDt);
    if (world.jetpackTimer === 0) {
      world.player.invulnTimer = Math.max(world.player.invulnTimer, INVULN_DURATION);
    }
  }

  if (world.warpActive) {
    world.warpEnergy = Math.max(0, world.warpEnergy - WARP_DRAIN_PER_SEC * realDt);
    if (world.warpEnergy <= 0) {
      world.warpActive = false;
    }
  } else {
    world.warpEnergy = Math.min(WARP_MAX_ENERGY, world.warpEnergy + realDt * 2.8);
  }

  const timeScale = world.warpActive ? WARP_TIME_SCALE : 1;
  const worldDt = realDt * timeScale;
  const jetSpeedBoost = world.jetpackTimer > 0 ? 1.32 : 1;

  world.speed = Math.min(MAX_SPEED, world.speed + SPEED_ACCEL * worldDt);
  const dz = world.speed * jetSpeedBoost * worldDt;
  const mult = world.multiplierTimer > 0 ? 2 : 1;
  world.distance += dz;
  world.score += dz * 1.25 * mult;
  world.nextChunkZ -= dz;

  const p = world.player;
  p.runCycle += worldDt * (world.speed * 0.48);
  p.squash += (1 - p.squash) * (1 - Math.exp(-15 * realDt));
  if (p.stumbleTimer > 0) p.stumbleTimer = Math.max(0, p.stumbleTimer - realDt);
  if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - realDt);

  if (p.rolling) {
    p.rollTimer -= realDt;
    if (p.rollTimer <= 0) {
      p.rolling = false;
      p.rollTimer = 0;
    }
  }

  // Frame-rate independent lane glide
  const targetX = p.lane * LANE_WIDTH;
  const prevX = p.x;
  p.x += (targetX - p.x) * (1 - Math.exp(-19 * realDt));

  for (const obs of world.obstacles) {
    obs.z -= (world.speed * jetSpeedBoost + obs.speed) * worldDt;
  }
  for (const pu of world.powerUps) {
    pu.z -= dz;
  }

  // Coins & Magnet attraction
  for (const coin of world.coinItems) {
    if (coin.collected) continue;
    coin.z -= dz;
    if (world.magnetTimer > 0 && coin.z < 28 && coin.z > -3) {
      coin.magnetized = true;
    }
    if (coin.magnetized) {
      const pull = 1 - Math.exp(-16 * realDt);
      coin.x += (p.x - coin.x) * pull;
      coin.y += (p.y + 0.9 - coin.y) * pull;
      coin.z += (0 - coin.z) * pull;
    }
  }

  // Vertical movement (Jetpack vs ground/rooftop gravity)
  if (world.jetpackTimer > 0) {
    p.y += (JETPACK_ALTITUDE - p.y) * (1 - Math.exp(-6.5 * realDt));
    p.vy = 0;
    p.onGround = false;
    p.rolling = false;
    if (Math.random() < 0.65) {
      spawnParticles(world, p.x, p.y + 0.4, 0.35, '#fb923c', 1, 1.5);
    }
  } else {
    let floorY = 0;
    for (const obs of world.obstacles) {
      const h = getSupportHeight(obs, p.x, 0);
      if (h !== null && p.y >= h - 0.55) {
        floorY = Math.max(floorY, h);
      }
    }

    if (p.onGround) {
      p.coyoteTimer = COYOTE_WINDOW;
    } else {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - realDt);
    }
    if (p.jumpBuffer > 0) {
      p.jumpBuffer = Math.max(0, p.jumpBuffer - realDt);
    }

    if (p.jumpBuffer > 0 && p.coyoteTimer > 0) {
      p.vy = JUMP_VELOCITY;
      p.onGround = false;
      p.rolling = false;
      p.rollTimer = 0;
      p.jumpBuffer = 0;
      p.coyoteTimer = 0;
      p.squash = 1.25;
      world.events.push({ type: 'jump' });
      spawnParticles(world, p.x, p.y + 0.1, 0, '#93c5fd', 7, 3.2);
    }

    p.vy -= GRAVITY * realDt;
    p.y += p.vy * realDt;

    if (p.y <= floorY) {
      if (!p.onGround && p.vy < -10) {
        p.squash = 0.78;
      }
      p.y = floorY;
      p.vy = 0;
      p.onGround = true;
    } else {
      p.onGround = false;
    }
  }

  // Collisions (skip while flying high on jetpack or when collisions are off)
  const playerHeight = p.rolling ? PLAYER_ROLL_HEIGHT : PLAYER_HEIGHT;
  const pTop = p.y + playerHeight;
  const pBot = p.y;
  const pLeft = p.x - PLAYER_HALF_W;
  const pRight = p.x + PLAYER_HALF_W;

  if (world.jetpackTimer <= 0 && !world.immortal) {
    for (const obs of world.obstacles) {
      if (obs.z > 2 || obs.z + obs.length < -1.2) continue;

      const ox = obs.lane * LANE_WIDTH;
      const halfW =
        obs.kind === 'train_static' || obs.kind === 'train_moving' || obs.kind === 'train_ramp'
          ? TRAIN_HALF_W
          : 1.02;
      const oLeft = ox - halfW;
      const oRight = ox + halfW;

      if (pRight <= oLeft || pLeft >= oRight) continue;

      const pZMin = -0.35;
      const pZMax = 0.45;
      if (obs.z + obs.length < pZMin || obs.z > pZMax) continue;

      if (obs.kind === 'train_ramp') {
        const rampY = getSupportHeight(obs, p.x, 0) ?? 0;
        if (pBot < rampY - 0.55) {
          if (handleImpact(world, 'Clipped a steel loading ramp')) return;
        }
        continue;
      }

      if (obs.kind === 'barrier_low') {
        if (pBot < LOW_BARRIER_H - 0.12) {
          if (handleImpact(world, 'Impacted a concrete road barrier')) return;
        }
        continue;
      }

      if (obs.kind === 'barrier_high') {
        if (pTop > HIGH_BARRIER_BOTTOM + 0.08 && pBot < HIGH_BARRIER_TOP) {
          if (handleImpact(world, 'Struck an overhead highway gantry')) return;
        }
        continue;
      }

      if (pBot >= TRAIN_HEIGHT - 0.45) {
        continue;
      }

      const wasOutsideX =
        Math.abs(prevX - ox) >= halfW + PLAYER_HALF_W * 0.65 && obs.z < 0.05;
      if (wasOutsideX) {
        if (p.stumbleTimer > 0) {
          if (handleImpact(world, 'Sideswiped a metro express train')) return;
          continue;
        }
        p.lane = p.prevLane;
        p.x = prevX;
        p.stumbleTimer = STUMBLE_DURATION;
        world.camera.shake = 0.25;
        spawnParticles(world, p.x, p.y + 0.9, 0.2, '#f59e0b', 10, 5);
        continue;
      }

      if (
        handleImpact(
          world,
          obs.kind === 'train_moving'
            ? 'Head-on impact with an oncoming express train'
            : 'Collided with a parked metro train',
        )
      ) {
        return;
      }
    }
  }

  // Coin pickups
  for (const coin of world.coinItems) {
    if (coin.collected) continue;
    const hitDist = coin.magnetized ? 1.55 : 1.15;
    if (
      Math.abs(coin.z) < hitDist &&
      Math.abs(p.x - coin.x) < 1.1 &&
      coin.y >= pBot - 0.45 &&
      coin.y <= pTop + 0.55
    ) {
      coin.collected = true;
      world.coins += 1;
      world.score += 25 * mult;
      world.warpEnergy = Math.min(WARP_MAX_ENERGY, world.warpEnergy + WARP_COIN_GAIN);
      world.events.push({ type: 'coin' });
      spawnParticles(world, coin.x, coin.y, 0.1, '#fbbf24', 8, 4.5);
    }
  }

  // Power-up pickups
  for (const pu of world.powerUps) {
    if (pu.collected) continue;
    const px = pu.lane * LANE_WIDTH;
    if (
      Math.abs(pu.z) < 1.35 &&
      Math.abs(p.x - px) < 1.15 &&
      pu.y >= pBot - 0.5 &&
      pu.y <= pTop + 0.7
    ) {
      pu.collected = true;
      world.events.push({ type: 'powerup' });
      if (pu.kind === 'magnet') {
        world.magnetTimer = MAGNET_DURATION;
        spawnParticles(world, px, pu.y, 0.1, '#38bdf8', 14, 6);
      } else if (pu.kind === 'jetpack') {
        world.jetpackTimer = JETPACK_DURATION;
        // Immediately seed an aerial coin ribbon ahead
        addCoinLine(world, p.lane, 14, 10, 3.0, JETPACK_ALTITUDE);
        spawnParticles(world, px, pu.y, 0.1, '#fb923c', 16, 6);
      } else if (pu.kind === 'multiplier') {
        world.multiplierTimer = MULTIPLIER_DURATION;
        spawnParticles(world, px, pu.y, 0.1, '#a855f7', 14, 6);
      } else if (pu.kind === 'board') {
        world.boards += 1;
        spawnParticles(world, px, pu.y, 0.1, '#10b981', 14, 6);
      }
    }
  }

  world.obstacles = world.obstacles.filter((o) => o.z + o.length > DESPAWN_Z);
  world.coinItems = world.coinItems.filter((c) => !c.collected && c.z > DESPAWN_Z);
  world.powerUps = world.powerUps.filter((pu) => !pu.collected && pu.z > DESPAWN_Z);
  while (world.nextChunkZ < VISIBLE_Z) {
    spawnChunk(world);
  }

  const camTargetX = p.x * 0.72;
  const camTargetY = 3.5 + p.y * 0.68;
  world.camera.x += (camTargetX - world.camera.x) * (1 - Math.exp(-12 * realDt));
  world.camera.y += (camTargetY - world.camera.y) * (1 - Math.exp(-10 * realDt));
}
