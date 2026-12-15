export type Lane = -1 | 0 | 1;

export type GamePhase = 'ready' | 'playing' | 'gameover';

export type CameraMode = 'chase' | 'low_pro' | 'hyper_4d';

export type ObstacleKind =
  | 'barrier_low'
  | 'barrier_high'
  | 'train_static'
  | 'train_moving'
  | 'train_ramp';

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  lane: Lane;
  z: number; // front edge (closest to player)
  length: number;
  speed: number;
  color: string;
  accent: string;
}

export interface Coin {
  id: number;
  lane: Lane;
  xOffset: number;
  y: number;
  z: number;
  collected: boolean;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface PlayerState {
  lane: Lane;
  prevLane: Lane;
  x: number;
  y: number;
  vy: number;
  z: number;
  onGround: boolean;
  rolling: boolean;
  rollTimer: number;
  jumpBuffer: number;
  coyoteTimer: number;
  stumbleTimer: number;
  runCycle: number;
  squash: number;
}

export interface CameraState {
  x: number;
  y: number;
  shake: number;
  tilt: number;
  mode: CameraMode;
  fovBoost: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  distance: number;
  coins: number;
  bestScore: number;
  kmh: number;
  warpEnergy: number;
  warpActive: boolean;
  cameraMode: CameraMode;
  stumbling: boolean;
  isNewBest: boolean;
  crashReason: string;
}

export interface WorldState {
  phase: GamePhase;
  distance: number;
  score: number;
  coins: number;
  bestScore: number;
  speed: number;
  elapsed: number;
  nextChunkZ: number;
  nextEntityId: number;
  warpEnergy: number;
  warpActive: boolean;
  isNewBest: boolean;
  crashReason: string;
  player: PlayerState;
  camera: CameraState;
  obstacles: Obstacle[];
  coinItems: Coin[];
  particles: Particle[];
}
