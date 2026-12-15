export type Lane = -1 | 0 | 1;

export type GamePhase = 'ready' | 'playing' | 'gameover';

export type CameraMode = 'chase' | 'low_pro' | 'hyper_4d';

export type ObstacleKind =
  | 'barrier_low'
  | 'barrier_high'
  | 'train_static'
  | 'train_moving'
  | 'train_ramp';

export type PowerUpKind = 'magnet' | 'jetpack' | 'multiplier' | 'board';

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  lane: Lane;
  z: number;
  length: number;
  speed: number;
  color: string;
  accent: string;
}

export interface Coin {
  id: number;
  lane: Lane;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  magnetized: boolean;
}

export interface PowerUpItem {
  id: number;
  kind: PowerUpKind;
  lane: Lane;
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
  invulnTimer: number;
  shieldPulse: number;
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

export interface GameEvent {
  type: 'lane' | 'jump' | 'roll' | 'coin' | 'powerup' | 'board' | 'shield' | 'crash';
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  distance: number;
  coins: number;
  bestScore: number;
  kmh: number;
  multiplier: number;
  warpEnergy: number;
  warpActive: boolean;
  magnetTimer: number;
  jetpackTimer: number;
  multiplierTimer: number;
  boardTimer: number;
  boards: number;
  immortal: boolean;
  cameraMode: CameraMode;
  stumbling: boolean;
  shieldBannerTimer: number;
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
  magnetTimer: number;
  jetpackTimer: number;
  multiplierTimer: number;
  boardTimer: number;
  boards: number;
  immortal: boolean;
  shieldBannerTimer: number;
  isNewBest: boolean;
  crashReason: string;
  player: PlayerState;
  camera: CameraState;
  obstacles: Obstacle[];
  coinItems: Coin[];
  powerUps: PowerUpItem[];
  particles: Particle[];
  events: GameEvent[];
}
