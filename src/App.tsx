import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createWorld,
  cycleCameraMode,
  stepWorld,
  switchLane,
  toHudSnapshot,
  toggleWarp,
  triggerJump,
  triggerRoll,
} from './game/engine';
import { RoadDashScene } from './game/scene3d';
import type { CameraMode, HudSnapshot } from './game/types';

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: '3D Chase',
  low_pro: 'Low Apex',
  hyper_4d: '4D Skew',
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<RoadDashScene | null>(null);
  const worldRef = useRef(createWorld('ready', 'chase'));
  const pausedRef = useRef(false);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(() => toHudSnapshot(worldRef.current));

  const startOrRestart = useCallback(() => {
    const camMode = worldRef.current.camera.mode;
    pausedRef.current = false;
    setPaused(false);
    worldRef.current = createWorld('playing', camMode);
    setHud(toHudSnapshot(worldRef.current));
  }, []);

  const togglePause = useCallback(() => {
    if (worldRef.current.phase !== 'playing') return;
    pausedRef.current = !pausedRef.current;
    setPaused(pausedRef.current);
  }, []);

  const handleCycleCamera = useCallback(() => {
    cycleCameraMode(worldRef.current);
    setHud(toHudSnapshot(worldRef.current));
  }, []);

  const handleToggleWarp = useCallback(() => {
    if (pausedRef.current) return;
    toggleWarp(worldRef.current);
    setHud(toHudSnapshot(worldRef.current));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const world = worldRef.current;

      if (e.code === 'KeyV') {
        e.preventDefault();
        handleCycleCamera();
        return;
      }

      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (world.phase === 'playing') {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (world.phase !== 'playing') {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          startOrRestart();
        }
        return;
      }

      if (pausedRef.current) {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        switchLane(world, -1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        switchLane(world, 1);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
        e.preventDefault();
        triggerJump(world);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        triggerRoll(world);
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') {
        e.preventDefault();
        handleToggleWarp();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCycleCamera, handleToggleWarp, startOrRestart, togglePause]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene3d = new RoadDashScene(canvas);
    sceneRef.current = scene3d;

    const resize = () => {
      scene3d.resize(canvas.clientWidth, canvas.clientHeight);
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastTime = performance.now();
    let hudTick = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const world = worldRef.current;
      const prevPhase = world.phase;
      if (!pausedRef.current) {
        stepWorld(world, dt);
      }
      scene3d.render(world, pausedRef.current ? 0 : dt);

      hudTick += dt;
      if (hudTick >= 0.08 || world.phase !== prevPhase) {
        hudTick = 0;
        setHud(toHudSnapshot(world));
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      scene3d.dispose();
      sceneRef.current = null;
    };
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    touchOriginRef.current = { x: e.clientX, y: e.clientY };
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = touchOriginRef.current;
    touchOriginRef.current = null;
    if (!start || worldRef.current.phase !== 'playing' || pausedRef.current) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) < 22) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      switchLane(worldRef.current, dx < 0 ? -1 : 1);
    } else if (dy < 0) {
      triggerJump(worldRef.current);
    } else {
      triggerRoll(worldRef.current);
    }
  };

  return (
    <div
      className="runner-shell"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      <canvas ref={canvasRef} className="runner-canvas" />
      {hud.warpActive && <div className="warp-vignette" />}

      <div className="hud">
        <div className="hud-group">
          <div className="telemetry-cell">
            <span className="cell-label">Score</span>
            <span className="cell-value">{hud.score}</span>
          </div>
          <div className="telemetry-cell">
            <span className="cell-label">Dist</span>
            <span className="cell-value">{hud.distance}m</span>
          </div>
          <div className="telemetry-cell accent-amber">
            <span className="cell-label">Credits</span>
            <span className="cell-value">{hud.coins}</span>
          </div>
        </div>

        <button
          type="button"
          className={`warp-panel ${hud.warpActive ? 'active' : ''}`}
          onClick={handleToggleWarp}
          title="Toggle 4D Chrono-Shift (Shift / E)"
        >
          <div className="warp-header">
            <span>4D Chrono-Shift [Shift]</span>
            <strong>{hud.warpActive ? 'ACTIVE' : `${hud.warpEnergy}%`}</strong>
          </div>
          <div className="warp-track">
            <div className="warp-fill" style={{ width: `${hud.warpEnergy}%` }} />
          </div>
        </button>

        <div className="hud-group">
          <div className="telemetry-cell accent-cyan">
            <span className="cell-label">Speed</span>
            <span className="cell-value">{hud.kmh} km/h</span>
          </div>
          <div className="telemetry-cell">
            <span className="cell-label">Best</span>
            <span className="cell-value">{hud.bestScore}</span>
          </div>
          <button
            type="button"
            className="hud-btn"
            onClick={handleCycleCamera}
            title="Switch Camera Angle (V)"
          >
            Cam: {CAMERA_LABELS[hud.cameraMode]}
          </button>
          {hud.phase === 'playing' && (
            <button
              type="button"
              className="hud-btn"
              onClick={togglePause}
              aria-label={paused ? 'Resume' : 'Pause'}
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
          )}
        </div>
      </div>

      {hud.phase === 'playing' && !paused && hud.stumbling && (
        <div className="alert-banner">Side Impact Warning — Stabilizing</div>
      )}

      {hud.phase === 'ready' && (
        <div className="overlay">
          <div className="panel">
            <div className="panel-eyebrow">3D / 4D Expressway Runner</div>
            <h1>Road Dash</h1>
            <p className="panel-desc">
              Navigate the three-lane metro expressway in real-time 3D. Ride steel
              ramps onto transit roofs, vault road barriers, duck gantries, and
              engage 4D Chrono-Shift to bend speed through tight corridors.
            </p>
            <div className="btn-row">
              <button type="button" className="btn-primary" onClick={startOrRestart}>
                Start Run
              </button>
              <button type="button" className="btn-secondary" onClick={handleCycleCamera}>
                Angle: {CAMERA_LABELS[hud.cameraMode]}
              </button>
            </div>
            <div className="key-grid">
              <div className="key-item">
                <span>Switch Lane</span>
                <kbd>A / D / Arrows</kbd>
              </div>
              <div className="key-item">
                <span>Jump</span>
                <kbd>W / Space</kbd>
              </div>
              <div className="key-item">
                <span>Roll / Drop</span>
                <kbd>S / Down</kbd>
              </div>
              <div className="key-item">
                <span>4D Time-Warp</span>
                <kbd>Shift / E</kbd>
              </div>
              <div className="key-item">
                <span>Camera Angle</span>
                <kbd>V</kbd>
              </div>
              <div className="key-item">
                <span>Pause</span>
                <kbd>P / Esc</kbd>
              </div>
            </div>
          </div>
        </div>
      )}

      {hud.phase === 'playing' && paused && (
        <div className="overlay">
          <div className="panel">
            <div className="panel-eyebrow">Simulation Paused</div>
            <h1>Hold Position</h1>
            <p className="panel-desc">
              Current telemetry locked at {hud.distance}m and {hud.kmh} km/h.
            </p>
            <div className="btn-row">
              <button type="button" className="btn-primary" onClick={togglePause}>
                Resume
              </button>
              <button type="button" className="btn-secondary" onClick={startOrRestart}>
                Restart
              </button>
            </div>
          </div>
        </div>
      )}

      {hud.phase === 'gameover' && (
        <div className="overlay">
          <div className="panel">
            {hud.isNewBest && <div className="record-tag">New Sector Record</div>}
            <div className="panel-eyebrow">Run Terminated</div>
            <h1>Impact Detected</h1>
            <p className="panel-desc">{hud.crashReason}.</p>
            <div className="debrief-grid">
              <div className="debrief-cell">
                <span>Score</span>
                <strong>{hud.score}</strong>
              </div>
              <div className="debrief-cell">
                <span>Dist</span>
                <strong>{hud.distance}m</strong>
              </div>
              <div className="debrief-cell">
                <span>Credits</span>
                <strong>{hud.coins}</strong>
              </div>
              <div className="debrief-cell">
                <span>Best</span>
                <strong>{hud.bestScore}</strong>
              </div>
            </div>
            <div className="btn-row">
              <button type="button" className="btn-primary" onClick={startOrRestart}>
                Run Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
