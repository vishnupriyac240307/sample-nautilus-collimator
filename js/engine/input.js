/**
 * Unified pointer + keyboard input controller.
 * Translates raw DOM events into semantic actions via callback hooks.
 */
export class InputController {
  constructor(canvasManager, callbacks) {
    this._canvasManager = canvasManager;
    this._canvas = canvasManager.canvas;
    this._cb = callbacks;
    this._heldKeys = new Set();

    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onContextMenu = this._handleContextMenu.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = this._handleBlur.bind(this);
  }

  mount() {
    this._canvas.addEventListener('pointermove', this._onPointerMove);
    this._canvas.addEventListener('pointerdown', this._onPointerDown);
    this._canvas.addEventListener('pointerleave', this._onPointerLeave);
    this._canvas.addEventListener('contextmenu', this._onContextMenu);
    this._canvas.addEventListener('wheel', this._onWheel, { passive: false });
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  destroy() {
    this._canvas.removeEventListener('pointermove', this._onPointerMove);
    this._canvas.removeEventListener('pointerdown', this._onPointerDown);
    this._canvas.removeEventListener('pointerleave', this._onPointerLeave);
    this._canvas.removeEventListener('contextmenu', this._onContextMenu);
    this._canvas.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this._heldKeys.clear();
  }

  /**
   * Returns normalized steering thrust vector { x, y } in [-1, 1]
   * from held WASD / ArrowUp / ArrowDown keys.
   */
  getMoveVector() {
    let x = 0;
    let y = 0;
    if (this._heldKeys.has('a') || this._heldKeys.has('A')) x -= 1;
    if (this._heldKeys.has('d') || this._heldKeys.has('D')) x += 1;
    if (this._heldKeys.has('w') || this._heldKeys.has('W') || this._heldKeys.has('ArrowUp')) y -= 1;
    if (this._heldKeys.has('s') || this._heldKeys.has('S') || this._heldKeys.has('ArrowDown')) y += 1;

    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.SQRT2;
      x *= inv;
      y *= inv;
    }
    return { x, y };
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

  _handleWheel(e) {
    e.preventDefault();
    const world = this._canvasManager.clientToWorld(e.clientX, e.clientY);
    const dir = e.deltaY < 0 ? 1 : -1;
    this._cb.onWheel?.(world.x, world.y, dir, { shiftKey: e.shiftKey });
  }

  _handlePointerDown(e) {
    const world = this._canvasManager.clientToWorld(e.clientX, e.clientY);
    const isRightClick = e.button === 2;
    const ccw = isRightClick || e.shiftKey;
    this._cb.onPointerDown?.(world.x, world.y, { ccw, button: e.button });
  }

  _handleKeyUp(e) {
    this._heldKeys.delete(e.key);
  }

  _handleBlur() {
    this._heldKeys.clear();
  }

  _handleKeyDown(e) {
    this._heldKeys.add(e.key);

    if (
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === ' '
    ) {
      e.preventDefault();
    }

    if (e.repeat && (e.key === 'r' || e.key === 'R' || e.key === 'p' || e.key === 'P')) {
      return;
    }

    switch (e.key) {
      case 'Tab':
        e.preventDefault();
        this._cb.onCycleSelection?.(e.shiftKey ? -1 : 1);
        break;
      case 'c':
      case 'C':
        this._cb.onCycleControlPoint?.(e.shiftKey ? -1 : 1);
        break;
      case '1':
        this._cb.onQuickSelect?.('port-chamber');
        break;
      case '2':
        this._cb.onQuickSelect?.('port-ballast');
        break;
      case '3':
        this._cb.onQuickSelect?.('starboard-ballast');
        break;
      case '4':
        this._cb.onQuickSelect?.('starboard-chamber');
        break;
      case '0':
        this._cb.onQuickSelect?.('first-optic');
        break;
      case 'q':
      case 'Q':
      case 'ArrowLeft':
        this._cb.onOperateSelected?.(-1);
        break;
      case 'e':
      case 'E':
      case 'ArrowRight':
      case ' ':
        this._cb.onOperateSelected?.(1);
        break;
      case 'z':
      case 'Z':
      case '[':
      case '-':
        this._cb.onAdjustBallast?.(-1);
        break;
      case 'x':
      case 'X':
      case ']':
      case '=':
        this._cb.onAdjustBallast?.(1);
        break;
      case 'b':
      case 'B':
        this._cb.onAutoTrimBallast?.();
        break;
      case 'f':
      case 'F':
        this._cb.onStabilizePressure?.();
        break;
      case 'g':
      case 'G':
        this._cb.onEmergencyCorrect?.();
        break;
      case 'r':
      case 'R':
        this._cb.onReset?.();
        break;
      case 'h':
      case 'H':
        this._cb.onToggleHint?.();
        break;
      case '?':
        this._cb.onToggleHelp?.();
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
