import { CONFIG } from './config.js';

/**
 * Main requestAnimationFrame loop with clamped delta-time
 * so physics, charging, and animations stay smooth across refresh rates
 * and never explode after backgrounding a tab.
 */
export class GameLoop {
  constructor({ update, render, maxDt = CONFIG.MAX_DELTA_SECONDS }) {
    this._update = update;
    this._render = render;
    this._maxDt = maxDt;

    this._rafId = null;
    this._running = false;
    this._lastTimestamp = 0;

    // Lightweight frame metrics
    this.fps = 60;
    this._fpsAccum = 0;
    this._fpsFrames = 0;

    this._tick = this._tick.bind(this);
  }

  get isRunning() {
    return this._running;
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._lastTimestamp = performance.now();
    this._rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    if (!this._running) return;
    this._running = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _tick(timestamp) {
    if (!this._running) return;

    const rawDt = (timestamp - this._lastTimestamp) / 1000;
    this._lastTimestamp = timestamp;
    const dt = Math.min(Math.max(rawDt, 0), this._maxDt);

    // Smooth FPS readout (updates twice per second)
    this._fpsAccum += rawDt;
    this._fpsFrames += 1;
    if (this._fpsAccum >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsAccum);
      this._fpsAccum = 0;
      this._fpsFrames = 0;
    }

    this._update(dt);
    this._render(dt);

    this._rafId = requestAnimationFrame(this._tick);
  }
}
