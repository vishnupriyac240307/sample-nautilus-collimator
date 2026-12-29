/**
 * Unified pointer + keyboard input controller.
 * Translates raw DOM events into semantic actions via callback hooks.
 */
export class InputController {
  constructor(canvasManager, callbacks) {
    this._canvasManager = canvasManager;
    this._canvas = canvasManager.canvas;
    this._cb = callbacks;

    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onContextMenu = this._handleContextMenu.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
  }

  mount() {
    this._canvas.addEventListener('pointermove', this._onPointerMove);
    this._canvas.addEventListener('pointerdown', this._onPointerDown);
    this._canvas.addEventListener('pointerleave', this._onPointerLeave);
    this._canvas.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('keydown', this._onKeyDown);
  }

  destroy() {
    this._canvas.removeEventListener('pointermove', this._onPointerMove);
    this._canvas.removeEventListener('pointerdown', this._onPointerDown);
    this._canvas.removeEventListener('pointerleave', this._onPointerLeave);
    this._canvas.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('keydown', this._onKeyDown);
  }

  _handlePointerMove(e) {
    const world = this._canvasManager.clientToWorld(e.clientX, e.clientY);
    this._cb.onPointerMove?.(world.x, world.y);
  }

  _handlePointerLeave() {
    this._cb.onPointerLeave?.();
  }

  _handleContextMenu(e) {
    e.preventDefault();
  }

  _handlePointerDown(e) {
    const world = this._canvasManager.clientToWorld(e.clientX, e.clientY);
    const isRightClick = e.button === 2;
    const ccw = isRightClick || e.shiftKey;
    this._cb.onPointerDown?.(world.x, world.y, { ccw, button: e.button });
  }

  _handleKeyDown(e) {
    if (e.repeat && (e.key === 'r' || e.key === 'R' || e.key === 'p' || e.key === 'P')) {
      return;
    }

    switch (e.key) {
      case 'Tab':
        e.preventDefault();
        this._cb.onCycleSelection?.(e.shiftKey ? -1 : 1);
        break;
      case 'q':
      case 'Q':
      case 'ArrowLeft':
        this._cb.onRotateSelected?.(-1);
        break;
      case 'e':
      case 'E':
      case 'ArrowRight':
      case ' ':
        if (e.key === ' ') e.preventDefault();
        this._cb.onRotateSelected?.(1);
        break;
      case 'r':
      case 'R':
        this._cb.onReset?.();
        break;
      case 'h':
      case 'H':
        this._cb.onToggleHint?.();
        break;
      case 'm':
      case 'M':
        this._cb.onToggleAudio?.();
        break;
      case 'p':
      case 'P':
      case 'Escape':
        this._cb.onTogglePause?.();
        break;
      case 'Enter':
        this._cb.onConfirm?.();
        break;
      default:
        break;
    }
  }
}
