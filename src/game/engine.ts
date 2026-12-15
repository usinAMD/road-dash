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
  JUMP_BUFFER_WINDOW,
  JUMP_VELOCITY,
  LANE_WIDTH,
  LOW_BARRIER_H,
  LOW_BARRIER_LEN,
  MAX_SPEED,
  PLAYER_HALF_W,
  PLAYER_HEIGHT,
  PLAYER_ROLL_HEIGHT,
  ROLL_DURATION,
  SPEED_ACCEL,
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
  WorldState,
} from './types';

const VEHICLE_PALETTES = [
  { color: '#2b394a', accent: '#38bdf8' },
  { color: '#333942', accent: '#f59e0b' },
  { color: '#1f2d3d', accent: '#10b981' },
  { color: '#3b2f38', accent: '#fb7185' },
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
): WorldState {
  const world: WorldState = {
    phase,
    distance: 0,
    score: 0,
    coins: 0,
    bestScore: readBestScore(),
    speed: BASE_SPEED,
    elapsed: 0,
    nextChunkZ: 36,
    nextEntityId: 1,
    warpEnergy: WARP_START_ENERGY,
    warpActive: false,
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
      runCycle: 0,
      squash: 1,
    },
    camera: {
      x: 0,
      y: 3.2,
      shake: 0,
      tilt: 0,
      mode: cameraMode,
      fovBoost: 0,
    },
    obstacles: [],
    coinItems: [],
    particles: [],
  };

  while (world.nextChunkZ < VISIBLE_Z) {
    spawnChunk(world);
  }
  return world;
}

export function toHudSnapshot(world: WorldState): HudSnapshot {
  const effectiveSpeed = world.speed * (world.warpActive ? WARP_TIME_SCALE : 1);
  return {
    phase: world.phase,
    score: Math.floor(world.score),
    distance: Math.floor(world.distance),
    coins: world.coins,
    bestScore: world.bestScore,
    kmh: Math.round(effectiveSpeed * 3.6),
    warpEnergy: Math.round(world.warpEnergy),
    warpActive: world.warpActive,
    cameraMode: world.camera.mode,
    stumbling: world.player.stumbleTimer > 0,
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

export function toggleWarp(world: WorldState): void {
  if (world.phase !== 'playing') return;
  if (world.warpActive) {
    world.warpActive = false;
  } else if (world.warpEnergy >= 18) {
    world.warpActive = true;
  }
}

export function switchLane(world: WorldState, delta: -1 | 1): void {
  if (world.phase !== 'playing') return;
  const next = Math.max(-1, Math.min(1, world.player.lane + delta)) as Lane;
  if (next === world.player.lane) return;
  world.player.prevLane = world.player.lane;
  world.player.lane = next;
  world.camera.tilt = delta * 0.04;
}

export function triggerJump(world: WorldState): void {
  if (world.phase !== 'playing') return;
  world.player.jumpBuffer = JUMP_BUFFER_WINDOW;
}

export function triggerRoll(world: WorldState): void {
  if (world.phase !== 'playing') return;
  const p = world.player;
  if (!p.onGround) {
    p.vy = Math.min(p.vy, FAST_FALL_VELOCITY);
  }
  p.rolling = true;
  p.rollTimer = ROLL_DURATION;
  p.squash = 0.72;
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
  y = 0.8,
): void {
  for (let i = 0; i < count; i++) {
    world.coinItems.push({
      id: world.nextEntityId++,
      lane,
      xOffset: 0,
      y,
      z: startZ + i * spacing,
      collected: false,
    });
  }
}

function addCoinArc(world: WorldState, lane: Lane, centerZ: number, peakY = 2.1): void {
  const offsets = [-3.2, -1.6, 0, 1.6, 3.2];
  for (let i = 0; i < offsets.length; i++) {
    const t = (i - 2) / 2;
    const y = peakY - t * t * 1.15;
    world.coinItems.push({
      id: world.nextEntityId++,
      lane,
      xOffset: 0,
      y,
      z: centerZ + offsets[i],
      collected: false,
    });
  }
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
      life: 0.36 + Math.random() * 0.24,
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

  if (pattern === 0) {
    const safe = pick(lanes);
    for (const l of lanes) {
      if (l === safe) {
        addCoinLine(world, l, z, 5, 2.8, 0.8);
      } else if (Math.random() < 0.55) {
        addObstacle(world, 'barrier_low', l, z + 4, LOW_BARRIER_LEN);
        if (Math.random() < 0.5) addCoinArc(world, l, z + 4.4);
      } else {
        addObstacle(world, 'barrier_high', l, z + 4, HIGH_BARRIER_LEN);
        addCoinLine(world, l, z + 2, 3, 2.2, 0.52);
      }
    }
    world.nextChunkZ = z + 25;
  } else if (pattern === 1) {
    const rampLane = pick(lanes);
    const otherLanes = lanes.filter((l) => l !== rampLane);
    addObstacle(world, 'train_ramp', rampLane, z, 4.8);
    addObstacle(world, 'train_static', rampLane, z + 4.8, 15);
    addCoinLine(world, rampLane, z + 5.8, 5, 2.8, TRAIN_HEIGHT + 0.8);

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
    addCoinLine(world, otherLanes[1], z + 2, 5, 3, 0.8);
    world.nextChunkZ = z + 29;
  } else if (pattern === 3) {
    const open1 = pick(lanes);
    for (const l of lanes) {
      if (l !== open1) addObstacle(world, 'train_static', l, z, 11.5);
    }
    addCoinLine(world, open1, z + 1.5, 4, 2.6, 0.8);

    const open2 = lanes[(lanes.indexOf(open1) + 1) % 3];
    for (const l of lanes) {
      if (l !== open2) addObstacle(world, 'barrier_low', l, z + 17, LOW_BARRIER_LEN);
    }
    addCoinLine(world, open2, z + 15, 4, 2.6, 0.8);
    world.nextChunkZ = z + 33;
  } else if (pattern === 4) {
    const l1 = pick(lanes);
    addObstacle(world, 'barrier_low', l1, z + 2, LOW_BARRIER_LEN);
    addObstacle(world, 'barrier_high', l1, z + 12, HIGH_BARRIER_LEN);
    addCoinLine(world, l1, z + 9, 4, 2.5, 0.52);

    const rest = lanes.filter((l) => l !== l1);
    addObstacle(world, 'train_ramp', rest[0], z + 3, 4.8);
    addObstacle(world, 'train_static', rest[0], z + 7.8, 13);
    addCoinLine(world, rest[0], z + 8.8, 4, 2.8, TRAIN_HEIGHT + 0.8);
    addCoinLine(world, rest[1], z + 4, 5, 3, 0.8);
    world.nextChunkZ = z + 31;
  } else {
    const clearLane = pick(lanes);
    for (const l of lanes) {
      if (l === clearLane) {
        addCoinLine(world, l, z + 2, 6, 2.7, 0.8);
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

function triggerGameOver(world: WorldState, reason: string): void {
  world.phase = 'gameover';
  world.warpActive = false;
  world.crashReason = reason;
  world.camera.shake = 0.6;
  const finalScore = Math.floor(world.score);
  if (finalScore > world.bestScore) {
    world.bestScore = finalScore;
    world.isNewBest = true;
    saveBestScore(finalScore);
  }
  spawnParticles(world, world.player.x, world.player.y + 0.8, 0.5, '#ef4444', 24, 9);
}

export function stepWorld(world: WorldState, rawDt: number): void {
  const realDt = Math.min(rawDt, 0.05);
  world.elapsed += realDt;

  world.camera.shake = Math.max(0, world.camera.shake - realDt * 2.0);
  world.camera.tilt *= Math.pow(0.001, realDt);

  const targetFovBoost = world.warpActive ? 11 : Math.max(0, (world.speed - BASE_SPEED) * 0.25);
  world.camera.fovBoost += (targetFovBoost - world.camera.fovBoost) * Math.min(1, realDt * 8);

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
    world.player.runCycle += realDt * 7;
    world.camera.x = Math.sin(world.elapsed * 0.7) * 0.6;
    return;
  }

  if (world.phase !== 'playing') {
    return;
  }

  if (world.warpActive) {
    world.warpEnergy = Math.max(0, world.warpEnergy - WARP_DRAIN_PER_SEC * realDt);
    if (world.warpEnergy <= 0) {
      world.warpActive = false;
    }
  } else {
    world.warpEnergy = Math.min(WARP_MAX_ENERGY, world.warpEnergy + realDt * 2.4);
  }

  const timeScale = world.warpActive ? WARP_TIME_SCALE : 1;
  const worldDt = realDt * timeScale;

  world.speed = Math.min(MAX_SPEED, world.speed + SPEED_ACCEL * worldDt);
  const dz = world.speed * worldDt;
  world.distance += dz;
  world.score += dz * 1.25;
  world.nextChunkZ -= dz;

  const p = world.player;
  p.runCycle += worldDt * (world.speed * 0.45);
  p.squash += (1 - p.squash) * Math.min(1, realDt * 14);
  if (p.stumbleTimer > 0) p.stumbleTimer = Math.max(0, p.stumbleTimer - realDt);

  if (p.rolling) {
    p.rollTimer -= realDt;
    if (p.rollTimer <= 0) {
      p.rolling = false;
      p.rollTimer = 0;
    }
  }

  // Keep lane switch crisp even during 4D time-dilation
  const targetX = p.lane * LANE_WIDTH;
  const prevX = p.x;
  p.x += (targetX - p.x) * Math.min(1, realDt * 19);

  for (const obs of world.obstacles) {
    obs.z -= (world.speed + obs.speed) * worldDt;
  }
  for (const coin of world.coinItems) {
    coin.z -= dz;
  }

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
    p.squash = 1.26;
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

  const playerHeight = p.rolling ? PLAYER_ROLL_HEIGHT : PLAYER_HEIGHT;
  const pTop = p.y + playerHeight;
  const pBot = p.y;
  const pLeft = p.x - PLAYER_HALF_W;
  const pRight = p.x + PLAYER_HALF_W;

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
        triggerGameOver(world, 'Clipped a steel loading ramp');
        return;
      }
      continue;
    }

    if (obs.kind === 'barrier_low') {
      if (pBot < LOW_BARRIER_H - 0.12) {
        triggerGameOver(world, 'Impacted a concrete road barrier');
        return;
      }
      continue;
    }

    if (obs.kind === 'barrier_high') {
      if (pTop > HIGH_BARRIER_BOTTOM + 0.08 && pBot < HIGH_BARRIER_TOP) {
        triggerGameOver(world, 'Struck an overhead highway gantry');
        return;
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
        triggerGameOver(world, 'Sideswiped a heavy transit rig');
        return;
      }
      p.lane = p.prevLane;
      p.x = prevX;
      p.stumbleTimer = STUMBLE_DURATION;
      world.camera.shake = 0.28;
      spawnParticles(world, p.x, p.y + 0.9, 0.2, '#f59e0b', 12, 5.5);
      continue;
    }

    triggerGameOver(
      world,
      obs.kind === 'train_moving'
        ? 'Head-on impact with an oncoming express rig'
        : 'Collided with a parked transit rig',
    );
    return;
  }

  for (const coin of world.coinItems) {
    if (coin.collected) continue;
    const cx = coin.lane * LANE_WIDTH + coin.xOffset;
    if (
      Math.abs(coin.z) < 1.2 &&
      Math.abs(p.x - cx) < 1.0 &&
      coin.y >= pBot - 0.35 &&
      coin.y <= pTop + 0.45
    ) {
      coin.collected = true;
      world.coins += 1;
      world.score += 25;
      world.warpEnergy = Math.min(WARP_MAX_ENERGY, world.warpEnergy + WARP_COIN_GAIN);
      spawnParticles(world, cx, coin.y, 0.1, '#fbbf24', 9, 4.8);
    }
  }

  world.obstacles = world.obstacles.filter((o) => o.z + o.length > DESPAWN_Z);
  world.coinItems = world.coinItems.filter((c) => !c.collected && c.z > DESPAWN_Z);
  while (world.nextChunkZ < VISIBLE_Z) {
    spawnChunk(world);
  }

  const camTargetX = p.x * 0.56;
  const camTargetY = 3.1 + p.y * 0.58;
  world.camera.x += (camTargetX - world.camera.x) * Math.min(1, realDt * 10);
  world.camera.y += (camTargetY - world.camera.y) * Math.min(1, realDt * 9);
}
