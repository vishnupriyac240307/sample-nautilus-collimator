import { CONFIG } from '../core/config.js';

/**
 * Responsive DPR-aware HTML5 Canvas manager.
 * Maps the logical world chamber onto any viewport aspect ratio cleanly
 * and provides exact screen-to-world coordinate conversion for pointer hit-testing.
 */
export class CanvasManager {
  constructor(canvas, worldWidth = CONFIG.WORLD_WIDTH, worldHeight = CONFIG.WORLD_HEIGHT) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;

    this.cssWidth = 0;
    this.cssHeight = 0;
    this.dpr = 1;

    // World-to-CSS transform (uniform scale, centered)
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.cameraOffsetX = 0;
    this.cameraOffsetY = 0;

    this._onResize = this.resize.bind(this);
    this._resizeObserver = null;
  }

  mount() {
    this.resize();
    window.addEventListener('resize', this._onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(this._onResize);
      this._resizeObserver.observe(this.canvas.parentElement || this.canvas);
    }
  }

  destroy() {
    window.removeEventListener('resize', this._onResize);
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width || window.innerWidth));
    const height = Math.max(1, Math.floor(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (width === this.cssWidth && height === this.cssHeight && dpr === this.dpr) {
      return;
    }

    this.cssWidth = width;
    this.cssHeight = height;
    this.dpr = dpr;

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);

    // Reserve breathing room for HUD on narrow viewports while keeping chamber huge
    const padX = width < 640 ? 18 : 32;
    const padY = width < 640 ? 104 : 84;
    const availW = Math.max(100, width - padX * 2);
    const availH = Math.max(100, height - padY * 2);

    const scaleX = availW / this.worldWidth;
    const scaleY = availH / this.worldHeight;
    this.scale = Math.min(scaleX, scaleY);

    // Center world chamber with a slight downward balance for top HUD
    const verticalBias = width < 640 ? 10 : 8;
    this.offsetX = (width - this.worldWidth * this.scale) * 0.5;
    this.offsetY = (height - this.worldHeight * this.scale) * 0.5 + verticalBias;
  }

  /**
   * Prepare context for full-viewport background drawing in CSS pixels.
   */
  beginScreenSpace() {
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /**
   * Apply uniform world transform (with optional camera/rig offset + shake in world units).
   */
  beginWorldSpace(shakeX = 0, shakeY = 0, offsetX = 0, offsetY = 0) {
    this.cameraOffsetX = offsetX;
    this.cameraOffsetY = offsetY;
    this.ctx.setTransform(
      this.dpr * this.scale,
      0,
      0,
      this.dpr * this.scale,
      this.dpr * (this.offsetX + (offsetX + shakeX) * this.scale),
      this.dpr * (this.offsetY + (offsetY + shakeY) * this.scale)
    );
  }

  /**
   * Convert client pointer coordinates into logical world coordinates,
   * accounting for live rig maneuvering offset.
   */
  clientToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;
    return {
      x: (cssX - this.offsetX) / this.scale - this.cameraOffsetX,
      y: (cssY - this.offsetY) / this.scale - this.cameraOffsetY,
    };
  }
}
