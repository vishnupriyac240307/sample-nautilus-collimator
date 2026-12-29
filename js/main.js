import { BEAM_COLORS, CONFIG } from './core/config.js';
import { GameLoop } from './core/gameLoop.js';
import {
  GAME_PHASES,
  computeStars,
  createInitialState,
  loadProgress,
  saveProgress,
} from './core/state.js';
import { SoundEngine } from './engine/audio.js';
import { CanvasManager } from './engine/canvas.js';
import { AbyssalEnvironment } from './engine/environment.js';
import { InputController } from './engine/input.js';
import { degToRad, dist, shortestAngleDelta } from './engine/math.js';
import { traceOpticalSystem } from './engine/raycaster.js';
import { instantiateChamberNodes, isRotatableNode } from './entities/opticalNodes.js';
import { ParticleSystem } from './entities/particles.js';
import { NautilusVehicleRig } from './entities/vehicleRig.js';
import { CHAMBERS } from './levels/chambers.js';
import { HudController } from './ui/hud.js';
import { GameRenderer } from './ui/renderer.js';

/**
 * Nautilus Collimator bootstrap controller.
 * Wires together the responsive canvas, input controller, procedural audio,
 * optical simulation, particle FX, renderer, HUD, and main rAF game loop.
 */
class NautilusCollimatorGame {
  constructor() {
    const canvas = document.getElementById('game-canvas');
    if (!canvas) {
      throw new Error('Missing #game-canvas element.');
    }

    this.state = createInitialState(CHAMBERS.length);
    this.state.progress = loadProgress(CHAMBERS.length);

    this.canvasManager = new CanvasManager(canvas);
    this.environment = new AbyssalEnvironment();
    this.particles = new ParticleSystem();
    this.vehicleRig = new NautilusVehicleRig();
    this.renderer = new GameRenderer(
      this.canvasManager,
      this.particles,
      this.environment,
      this.vehicleRig
    );
    this.sound = new SoundEngine();

    this.hud = new HudController({
      onStart: (index) => this.startGame(index ?? this._getFirstUnsolvedIndex()),
      onSelectChamber: (index) => this.startGame(index),
      onResume: () => this.setPhase(GAME_PHASES.PLAYING),
      onReset: () => this.resetChamber(),
      onNext: () => this.advanceChamber(),
      onMenu: () => this.returnToMenu(),
      onToggleHint: () => this.toggleHint(),
      onToggleAudio: () => this.toggleAudio(),
      onTogglePause: () => this.togglePause(),
    });

    this.input = new InputController(this.canvasManager, {
      onPointerMove: (x, y) => this.handlePointerMove(x, y),
      onPointerLeave: () => this.handlePointerLeave(),
      onPointerDown: (x, y, meta) => this.handlePointerDown(x, y, meta),
      onCycleSelection: (dir) => this.cycleSelection(dir),
      onRotateSelected: (dir) => this.rotateSelected(dir),
      onReset: () => {
        if (this.state.phase === GAME_PHASES.PLAYING || this.state.phase === GAME_PHASES.PAUSED) {
          this.resetChamber();
        }
      },
      onToggleHint: () => {
        if (this.state.phase === GAME_PHASES.PLAYING) {
          this.toggleHint();
        }
      },
      onToggleAudio: () => this.toggleAudio(),
      onTogglePause: () => this.togglePause(),
      onConfirm: () => this.handleConfirm(),
    });

    this.loop = new GameLoop({
      update: (dt) => this.update(dt),
      render: () => this.render(),
    });
  }

  init() {
    this.canvasManager.mount();
    this.input.mount();

    // Load Chamber I as a live animated backdrop behind the title screen
    this._loadChamber(0);
    this.hud.renderChamberSelect(CHAMBERS, this.state.progress);
    this.hud.syncPhase(this.state.phase);
    this.hud.updateMetrics(this.state);

    this.loop.start();
  }

  destroy() {
    this.loop.stop();
    this.input.destroy();
    this.canvasManager.destroy();
  }

  _getFirstUnsolvedIndex() {
    const idx = this.state.progress.bestStars.findIndex((s) => s === 0);
    return idx >= 0 ? idx : 0;
  }

  _loadChamber(index) {
    const clampedIndex = Math.max(0, Math.min(CHAMBERS.length - 1, index));
    const chamber = CHAMBERS[clampedIndex];

    this.state.chamberIndex = clampedIndex;
    this.state.chamberName = chamber.name;
    this.state.parMoves = chamber.par;
    this.state.moves = 0;
    this.state.elapsedTime = 0;
    this.state.completeTimer = 0;
    this.state.hintActive = false;
    this.state.allLocked = false;
    this.state.lockedReceivers = 0;
    this.state.hoveredNodeId = null;
    this.state.resonanceFlash = 0;
    this.state.shakeIntensity = 0;

    this.state.nodes = instantiateChamberNodes(chamber.nodes);
    this.state.totalReceivers = this.state.nodes.filter((n) => n.type === 'receiver').length;

    const firstRotatable = this.state.nodes.find(isRotatableNode);
    this.state.selectedNodeId = firstRotatable ? firstRotatable.id : null;

    this.particles.clearEffects();
    this.environment.setChamberIndex(clampedIndex);
    this._recomputeOptics();
    this.hud.updateMetrics(this.state, true);
  }

  startGame(chamberIndex = 0) {
    this.sound.unlock();
    this._loadChamber(chamberIndex);
    this.setPhase(GAME_PHASES.PLAYING);
  }

  resetChamber() {
    this.sound.unlock();
    this.sound.playReset();
    this._loadChamber(this.state.chamberIndex);
    this.setPhase(GAME_PHASES.PLAYING);
  }

  advanceChamber() {
    this.sound.unlock();
    if (this.state.chamberIndex + 1 < CHAMBERS.length) {
      this._loadChamber(this.state.chamberIndex + 1);
      this.setPhase(GAME_PHASES.PLAYING);
    } else {
      this.hud.showVictory(this.state.progress, CHAMBERS.length);
      this.setPhase(GAME_PHASES.VICTORY);
    }
  }

  returnToMenu() {
    this.hud.renderChamberSelect(CHAMBERS, this.state.progress);
    this.setPhase(GAME_PHASES.MENU);
  }

  setPhase(phase) {
    this.state.phase = phase;
    this.hud.syncPhase(phase);
    if (phase !== GAME_PHASES.PLAYING) {
      this.canvasManager.canvas.style.cursor = 'default';
    }
  }

  togglePause() {
    if (this.state.phase === GAME_PHASES.PLAYING) {
      this.setPhase(GAME_PHASES.PAUSED);
    } else if (this.state.phase === GAME_PHASES.PAUSED) {
      this.setPhase(GAME_PHASES.PLAYING);
    }
  }

  toggleHint() {
    this.sound.unlock();
    this.state.hintActive = !this.state.hintActive;
    this.hud.updateMetrics(this.state);
  }

  toggleAudio() {
    this.sound.unlock();
    this.state.audioMuted = !this.state.audioMuted;
    this.sound.setMuted(this.state.audioMuted);
    this.hud.updateMetrics(this.state);
  }

  handleConfirm() {
    if (this.state.phase === GAME_PHASES.MENU) {
      this.startGame(this._getFirstUnsolvedIndex());
    } else if (this.state.phase === GAME_PHASES.LEVEL_COMPLETE) {
      this.advanceChamber();
    } else if (this.state.phase === GAME_PHASES.VICTORY) {
      this.startGame(0);
    }
  }

  _findRotatableAt(worldX, worldY) {
    let best = null;
    let bestDist = CONFIG.NODE_HIT_RADIUS;
    for (const node of this.state.nodes) {
      if (!isRotatableNode(node)) continue;
      const d = dist(worldX, worldY, node.x, node.y);
      if (d <= bestDist) {
        bestDist = d;
        best = node;
      }
    }
    return best;
  }

  handlePointerMove(worldX, worldY) {
    this.state.pointerWorld.x = worldX;
    this.state.pointerWorld.y = worldY;
    this.state.pointerWorld.inside = true;

    if (this.state.phase !== GAME_PHASES.PLAYING) return;

    const hit = this._findRotatableAt(worldX, worldY);
    this.state.hoveredNodeId = hit ? hit.id : null;
    this.canvasManager.canvas.style.cursor = hit ? 'pointer' : 'default';
  }

  handlePointerLeave() {
    this.state.pointerWorld.inside = false;
    this.state.hoveredNodeId = null;
    this.canvasManager.canvas.style.cursor = 'default';
  }

  handlePointerDown(worldX, worldY, meta = {}) {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;

    const node = this._findRotatableAt(worldX, worldY);
    if (!node) return;

    this.state.selectedNodeId = node.id;
    this._rotateNode(node, meta.ccw ? -1 : 1);
  }

  cycleSelection(direction = 1) {
    if (this.state.phase !== GAME_PHASES.PLAYING) return;
    const rotatables = this.state.nodes.filter(isRotatableNode);
    if (!rotatables.length) return;

    const idx = rotatables.findIndex((n) => n.id === this.state.selectedNodeId);
    const nextIdx = (idx + direction + rotatables.length) % rotatables.length;
    this.state.selectedNodeId = rotatables[nextIdx].id;
  }

  rotateSelected(direction = 1) {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;
    const node = this.state.nodes.find(
      (n) => n.id === this.state.selectedNodeId && isRotatableNode(n)
    );
    if (!node) return;
    this._rotateNode(node, direction);
  }

  _rotateNode(node, direction) {
    const step = degToRad(node.stepDeg || 45);
    node.targetAngle += direction * step;
    node.justRotated = 1;
    this.state.moves += 1;

    this.sound.playRotate(direction > 0);
    this.particles.spawnBurst(node.x, node.y, '#f2d99b', 8, 95);
    this.hud.updateMetrics(this.state);
  }

  _recomputeOptics() {
    const result = traceOpticalSystem(this.state.nodes);
    this.state.rays = result.rays;
    this.state.hitPoints = result.hitPoints;

    for (const node of this.state.nodes) {
      node.isActive = result.activeNodeIds.has(node.id);
      if (node.type === 'receiver') {
        node.isLit = result.litReceiverIds.has(node.id);
        node.isWrongColor = result.wrongColorReceiverIds.has(node.id);
      }
    }
  }

  update(dt) {
    this.state.clock += dt;

    // Gentle decay of camera shake and flash
    this.state.shakeIntensity *= Math.pow(0.015, dt);
    this.state.resonanceFlash = Math.max(0, this.state.resonanceFlash - dt * 1.15);

    this.particles.update(dt, this.state.clock);
    this.environment.update(dt, this.state);
    this.vehicleRig.update(dt, this.state);

    if (this.state.phase === GAME_PHASES.PAUSED) {
      return;
    }

    // Smoothly interpolate node angles toward target detents
    const smoothFactor = 1 - Math.exp(-CONFIG.ROTATION_SPEED * dt);
    for (const node of this.state.nodes) {
      if (node.rotatable) {
        const delta = shortestAngleDelta(node.angle, node.targetAngle);
        if (Math.abs(delta) < 0.001) {
          node.angle = node.targetAngle;
        } else {
          node.angle += delta * smoothFactor;
        }
        node.justRotated = Math.max(0, node.justRotated - dt * 3.5);
      }
    }

    // Re-trace coherent beams after smooth motion
    this._recomputeOptics();

    if (this.state.phase === GAME_PHASES.PLAYING) {
      this.state.elapsedTime += dt;

      // Update harmonic receiver charging
      let lockedCount = 0;
      let receiverIdx = 0;
      for (const node of this.state.nodes) {
        if (node.type !== 'receiver') continue;
        const wasLocked = node.charge >= 0.99;

        if (node.isLit) {
          node.charge = Math.min(1, node.charge + dt * CONFIG.RECEIVER_CHARGE_RATE);
        } else {
          node.charge = Math.max(0, node.charge - dt * CONFIG.RECEIVER_DECAY_RATE);
        }

        const isNowLocked = node.charge >= 0.99;
        if (isNowLocked) {
          lockedCount += 1;
          if (!wasLocked) {
            const colorKey = node.requiredColor === 'any' ? 'cyan' : node.requiredColor;
            const hex = BEAM_COLORS[colorKey]?.hex || '#3ef0e4';
            this.sound.playReceiverLock(receiverIdx);
            this.particles.spawnWave(node.x, node.y, hex, 115, 0.7);
            this.particles.spawnBurst(node.x, node.y, hex, 18, 160);
          }
        }
        receiverIdx += 1;
      }

      this.state.lockedReceivers = lockedCount;
      this.state.allLocked =
        this.state.totalReceivers > 0 && lockedCount === this.state.totalReceivers;

      if (this.state.allLocked) {
        this._triggerChamberComplete();
      } else {
        this.hud.updateMetrics(this.state);
      }
    } else if (this.state.phase === GAME_PHASES.COMPLETING) {
      this.state.completeTimer += dt;
      if (this.state.completeTimer >= CONFIG.COMPLETE_DELAY_SECONDS) {
        const stars = computeStars(this.state.moves, this.state.parMoves);
        this._recordProgress(this.state.chamberIndex, stars, this.state.moves, this.state.elapsedTime);
        const isLast = this.state.chamberIndex >= CHAMBERS.length - 1;
        this.hud.showLevelComplete(this.state, stars, isLast);
        this.setPhase(GAME_PHASES.LEVEL_COMPLETE);
      }
    }
  }

  _triggerChamberComplete() {
    this.state.phase = GAME_PHASES.COMPLETING;
    this.state.completeTimer = 0;
    this.state.resonanceFlash = 1;
    this.state.shakeIntensity = 7;

    this.sound.playChamberComplete();
    this.particles.spawnWave(
      CONFIG.CHAMBER_CENTER_X,
      CONFIG.CHAMBER_CENTER_Y,
      '#ffcb57',
      CONFIG.CHAMBER_RADIUS + 40,
      0.95
    );
    this.particles.spawnBurst(
      CONFIG.CHAMBER_CENTER_X,
      CONFIG.CHAMBER_CENTER_Y,
      '#ffcb57',
      32,
      260
    );
    this.hud.updateMetrics(this.state);
  }

  _recordProgress(index, stars, moves, time) {
    const p = this.state.progress;
    if (stars > p.bestStars[index]) {
      p.bestStars[index] = stars;
    }
    if (p.bestMoves[index] === null || moves < p.bestMoves[index]) {
      p.bestMoves[index] = moves;
    }
    if (p.bestTimes[index] === null || time < p.bestTimes[index]) {
      p.bestTimes[index] = time;
    }
    saveProgress(p);
  }

  render() {
    this.renderer.render(this.state);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const game = new NautilusCollimatorGame();
  game.init();
});
