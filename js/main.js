import { BEAM_COLORS, CONFIG } from './core/config.js';
import { GameLoop } from './core/gameLoop.js';
import {
  GAME_PHASES,
  computeStars,
  createInitialState,
  isLevelUnlocked,
  loadProgress,
  saveProgress,
  unlockNextLevel,
} from './core/state.js';
import { SoundEngine } from './engine/audio.js';
import { BeamParticleSystem } from './engine/beamParticles.js';
import { CanvasManager } from './engine/canvas.js';
import { CollisionSystem } from './engine/collisions.js';
import { computeBeamCollimation } from './engine/collimator.js';
import { AbyssalEnvironment } from './engine/environment.js';
import { AbyssalHazardSystem } from './engine/hazards.js';
import { InputController } from './engine/input.js';
import { ACHIEVEMENTS, computeChamberScore } from './engine/scoring.js';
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
    this.hazards = new AbyssalHazardSystem();
    this.collisions = new CollisionSystem();
    this.particles = new ParticleSystem();
    this.beamParticles = new BeamParticleSystem();
    this.vehicleRig = new NautilusVehicleRig();
    this.renderer = new GameRenderer(
      this.canvasManager,
      this.particles,
      this.environment,
      this.vehicleRig,
      this.beamParticles
    );
    this.sound = new SoundEngine();

    this.hud = new HudController({
      onStart: (index) => this.startGame(index ?? this._getFirstUnsolvedIndex()),
      onSelectChamber: (index) => this.startGame(index),
      onResume: () => this.setPhase(GAME_PHASES.PLAYING),
      onReset: () => this.resetChamber(),
      onNext: () => this.advanceChamber(),
      onMenu: () => this.returnToMenu(),
      onToggleHelp: () => this.toggleHelp(),
      onStabilizePressure: () => this.activatePressureStabilizer(),
      onEmergencyCorrect: () => this.triggerEmergencyBallastCorrection(),
      onToggleHint: () => this.toggleHint(),
      onToggleAudio: () => this.toggleAudio(),
      onTogglePause: () => this.togglePause(),
    });

    this.input = new InputController(this.canvasManager, {
      onPointerMove: (x, y) => this.handlePointerMove(x, y),
      onPointerLeave: () => this.handlePointerLeave(),
      onPointerDown: (x, y, meta) => this.handlePointerDown(x, y, meta),
      onWheel: (x, y, dir, meta) => this.handleWheel(x, y, dir, meta),
      onCycleSelection: (dir) => this.cycleSelection(dir),
      onCycleControlPoint: (dir) => this.cycleControlPoint(dir),
      onQuickSelect: (id) => this.quickSelectComponent(id),
      onOperateSelected: (dir) => this.operateSelected(dir),
      onAdjustBallast: (dir) => this.adjustBallast('all', dir),
      onAutoTrimBallast: () => this.autoTrimBallast(),
      onStabilizePressure: () => this.activatePressureStabilizer(),
      onEmergencyCorrect: () => this.triggerEmergencyBallastCorrection(),
      onReset: () => {
        if (
          this.state.phase === GAME_PHASES.PLAYING ||
          this.state.phase === GAME_PHASES.PAUSED ||
          this.state.phase === GAME_PHASES.GAME_OVER ||
          this.state.phase === GAME_PHASES.LEVEL_COMPLETE
        ) {
          this.resetChamber();
        }
      },
      onToggleHelp: () => this.toggleHelp(),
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
    this.state.chamberCollimation = chamber.collimation || {
      targetPortFill: 0.48,
      targetStbdFill: 0.48,
      tolerance: 0.22,
    };
    this._wasCollimated = false;
    this.state.moves = 0;
    this.state.elapsedTime = 0;
    this.state.completeTimer = 0;
    this.state.hintActive = false;
    this.state.allLocked = false;
    this.state.lockedReceivers = 0;
    this.state.hoveredNodeId = null;
    this.state.hoveredComponent = null;
    this.state.controlFeedback = '';
    this.state.controlFeedbackTimer = 0;
    this.state.resonanceFlash = 0;
    this.state.shakeIntensity = 0;

    this.state.nodes = instantiateChamberNodes(chamber.nodes);
    this.state.totalReceivers = this.state.nodes.filter((n) => n.type === 'receiver').length;

    const firstRotatable = this.state.nodes.find(isRotatableNode);
    this.state.selectedNodeId = firstRotatable ? firstRotatable.id : null;

    this.particles.clearEffects();
    this.beamParticles.clear();
    this.environment.setChamberIndex(clampedIndex);
    this.hazards.reset(clampedIndex, {
      thermalMultiplier: chamber.thermalMultiplier ?? 1,
      depthMultiplier: chamber.depthMultiplier ?? 1,
      forceDualVents: Boolean(chamber.forceDualVents),
    });
    this.collisions.reset();
    this.state.hullIntegrity = this.collisions.hullIntegrity;
    this.state.pressureExposure = 0;
    this.state.activeContacts = [];
    this.state.stabilizerTimer = 0;
    this.state.stabilizerCooldown = 0;
    this.state.emergencyCharges = 2;
    this.state.hazards = { ...this.hazards.effects };
    this.vehicleRig.resetControls();
    this._updateCollimationState();
    this._syncSelectedComponentState();
    this._recomputeOptics();
    this.hud.updateMetrics(this.state, true);
  }

  startGame(chamberIndex = 0) {
    if (!isLevelUnlocked(this.state.progress, chamberIndex)) {
      this._setFeedback('Complete previous chamber to unlock', 'warn', 1.6);
      return;
    }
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

  toggleHelp() {
    this.sound.unlock();
    this._helpOpen = !this._helpOpen;
    this.hud.setHelpOpen(this._helpOpen);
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
    } else if (this.state.phase === GAME_PHASES.GAME_OVER) {
      this.resetChamber();
    } else if (this.state.phase === GAME_PHASES.VICTORY) {
      this.startGame(0);
    }
  }

  _findNodeAt(worldX, worldY, rotatableOnly = false) {
    let best = null;
    let bestDist = CONFIG.NODE_HIT_RADIUS;
    for (const node of this.state.nodes) {
      if (rotatableOnly && !isRotatableNode(node)) continue;
      const d = dist(worldX, worldY, node.x, node.y);
      if (d <= bestDist) {
        bestDist = d;
        best = node;
      }
    }
    return best;
  }

  _setFeedback(text, tone = 'info', duration = 1.45) {
    this.state.controlFeedback = text;
    this.state.controlFeedbackTone = tone;
    this.state.controlFeedbackTimer = duration;
    this.hud.updateControlBadge(this.state);
  }

  _describeNode(node) {
    const deg = Math.round((((node.targetAngle * 180) / Math.PI) % 360 + 360) % 360);
    switch (node.type) {
      case 'mirror':
        return { id: node.id, kind: 'optic', label: `Mirror ${node.id.toUpperCase()}`, detail: `${deg}°` };
      case 'splitter':
        return { id: node.id, kind: 'optic', label: `Splitter ${node.id.toUpperCase()}`, detail: `${deg}°` };
      case 'emitter':
        return { id: node.id, kind: 'optic', label: `Emitter`, detail: `${node.color} · ${deg}°` };
      case 'filter':
        return { id: node.id, kind: 'optic', label: `Prism`, detail: `${node.color}` };
      case 'receiver': {
        const rep = this.state.apertureReports?.[node.id];
        const cap = rep ? `${rep.raysEntering}/${rep.totalRays}` : '0/5';
        return {
          id: node.id,
          kind: 'optic',
          label: `Receiver`,
          detail: `${node.requiredColor} · ${cap} · ${Math.round((node.charge || 0) * 100)}%`,
        };
      }
      default:
        return { id: node.id, kind: 'optic', label: `Blocker`, detail: 'Fixed' };
    }
  }

  _syncSelectedComponentState() {
    if (this.state.selectedNodeId) {
      const node = this.state.nodes.find((n) => n.id === this.state.selectedNodeId);
      if (node) {
        this.state.selectedComponent = this._describeNode(node);
        return;
      }
    }
    if (this.state.selectedComponent?.id) {
      const info = this.vehicleRig.getComponentInfo(this.state.selectedComponent.id);
      if (info) {
        this.state.selectedComponent = info;
        return;
      }
    }
    this.state.selectedComponent = null;
  }

  handlePointerMove(worldX, worldY) {
    this.state.pointerWorld.x = worldX;
    this.state.pointerWorld.y = worldY;
    this.state.pointerWorld.inside = true;

    if (this.state.phase !== GAME_PHASES.PLAYING) return;

    const nodeHit = this._findNodeAt(worldX, worldY, false);
    if (nodeHit) {
      this.state.hoveredNodeId = nodeHit.id;
      this.state.hoveredComponent = null;
      this.canvasManager.canvas.style.cursor = isRotatableNode(nodeHit) ? 'pointer' : 'help';
      return;
    }

    const rigHit = this.vehicleRig.findComponentAt(worldX, worldY);
    this.state.hoveredNodeId = null;
    this.state.hoveredComponent = rigHit;
    this.canvasManager.canvas.style.cursor = rigHit ? 'pointer' : 'default';
  }

  handlePointerLeave() {
    this.state.pointerWorld.inside = false;
    this.state.hoveredNodeId = null;
    this.state.hoveredComponent = null;
    this.canvasManager.canvas.style.cursor = 'default';
  }

  handlePointerDown(worldX, worldY, meta = {}) {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;

    const node = this._findNodeAt(worldX, worldY, false);
    if (node) {
      this.state.selectedNodeId = node.id;
      this.state.selectedComponent = this._describeNode(node);
      if (isRotatableNode(node)) {
        this._rotateNode(node, meta.ccw ? -1 : 1);
      } else {
        this.sound.playSelect();
        this._syncSelectedComponentState();
        this._setFeedback(
          `${this.state.selectedComponent.label} · ${this.state.selectedComponent.detail}`,
          'info',
          1.4
        );
      }
      return;
    }

    const rigHit = this.vehicleRig.findComponentAt(worldX, worldY);
    if (rigHit) {
      this.state.selectedNodeId = null;
      this.state.selectedComponent = this.vehicleRig.getComponentInfo(rigHit.id);
      const dir = meta.ccw ? -1 : 1;
      if (rigHit.kind === 'ballast') {
        this.adjustBallast(rigHit.id, dir);
      } else if (rigHit.kind === 'pod') {
        this.adjustPodFocus(rigHit.id, dir);
      }
    }
  }

  handleWheel(worldX, worldY, dir) {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;

    const node = this._findNodeAt(worldX, worldY, true);
    if (node) {
      this.state.selectedNodeId = node.id;
      this._rotateNode(node, dir > 0 ? 1 : -1);
      return;
    }

    const rigHit = this.vehicleRig.findComponentAt(worldX, worldY);
    if (rigHit) {
      this.state.selectedNodeId = null;
      this.state.selectedComponent = this.vehicleRig.getComponentInfo(rigHit.id);
      if (rigHit.kind === 'ballast') {
        this.adjustBallast(rigHit.id, dir > 0 ? 1 : -1);
      } else if (rigHit.kind === 'pod') {
        this.adjustPodFocus(rigHit.id, dir > 0 ? 1 : -1);
      }
      return;
    }

    // Open-water scroll adjusts global ballast trim (scroll up = blow/rise, down = flood/sink)
    this.adjustBallast('all', dir > 0 ? -1 : 1);
  }

  _getAllControlPoints() {
    return [
      { kind: 'pod', id: 'port-chamber' },
      ...this.state.nodes.map((n) => ({ kind: 'node', id: n.id })),
      { kind: 'pod', id: 'starboard-chamber' },
      { kind: 'ballast', id: 'port-ballast' },
      { kind: 'ballast', id: 'starboard-ballast' },
    ];
  }

  cycleSelection(direction = 1) {
    if (this.state.phase !== GAME_PHASES.PLAYING) return;
    const rotatables = this.state.nodes.filter(isRotatableNode);
    if (!rotatables.length) return;

    const idx = rotatables.findIndex((n) => n.id === this.state.selectedNodeId);
    const nextIdx = (idx + direction + rotatables.length) % rotatables.length;
    const node = rotatables[nextIdx];
    this.state.selectedNodeId = node.id;
    this.state.selectedComponent = this._describeNode(node);
    this.sound.playSelect();
    this._setFeedback(
      `${this.state.selectedComponent.label} · ${this.state.selectedComponent.detail}`,
      'info',
      1.2
    );
  }

  cycleControlPoint(direction = 1) {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;
    const points = this._getAllControlPoints();
    if (!points.length) return;

    const currentId = this.state.selectedNodeId || this.state.selectedComponent?.id;
    const idx = points.findIndex((p) => p.id === currentId);
    const next = points[(idx + direction + points.length) % points.length];
    this.quickSelectComponent(next.id);
  }

  quickSelectComponent(id) {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;

    if (id === 'first-optic') {
      const first = this.state.nodes.find(isRotatableNode);
      if (first) {
        this.state.selectedNodeId = first.id;
        this.state.selectedComponent = this._describeNode(first);
        this.sound.playSelect();
        this._setFeedback(`${this.state.selectedComponent.label} · ${this.state.selectedComponent.detail}`, 'info', 1.2);
      }
      return;
    }

    const node = this.state.nodes.find((n) => n.id === id);
    if (node) {
      this.state.selectedNodeId = node.id;
      this.state.selectedComponent = this._describeNode(node);
      this.sound.playSelect();
      this._setFeedback(`${this.state.selectedComponent.label} · ${this.state.selectedComponent.detail}`, 'info', 1.2);
      return;
    }

    const rigInfo = this.vehicleRig.getComponentInfo(id);
    if (rigInfo) {
      this.state.selectedNodeId = null;
      this.state.selectedComponent = rigInfo;
      this.sound.playSelect();
      this._setFeedback(`${rigInfo.label} · ${rigInfo.detail}`, 'info', 1.4);
    }
  }

  operateSelected(direction = 1) {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;

    if (this.state.selectedNodeId) {
      const node = this.state.nodes.find(
        (n) => n.id === this.state.selectedNodeId && isRotatableNode(n)
      );
      if (node) {
        this._rotateNode(node, direction);
        return;
      }
      this._setFeedback('Fixed optic · Select mirror/splitter', 'warn', 1.1);
      return;
    }

    const sel = this.state.selectedComponent;
    if (sel?.kind === 'ballast') {
      this.adjustBallast(sel.id, direction);
    } else if (sel?.kind === 'pod') {
      this.adjustPodFocus(sel.id, direction);
    }
  }

  adjustBallast(target, direction) {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;

    const result = this.vehicleRig.adjustBallast(target, direction);
    const pct = Math.round(result.fill * 100);
    const targetName =
      target === 'port-ballast'
        ? 'Port Ballast'
        : target === 'starboard-ballast'
          ? 'Stbd Ballast'
          : 'Ballast';

    if (result.changed) {
      this.sound.playBallastAdjust(direction > 0);
      this._setFeedback(
        `${targetName} ${direction > 0 ? 'Flood' : 'Purge'} · ${pct}%`,
        direction > 0 ? 'info' : 'lock',
        1.25
      );
    } else if (result.clamped) {
      this.sound.playWallBump();
      this._setFeedback(`${targetName} Limit · ${pct}%`, 'warn', 1.1);
    }
    this._syncSelectedComponentState();
  }

  autoTrimBallast() {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;

    const changed = this.vehicleRig.resetBallast();
    if (changed) {
      this.sound.playBallastAdjust(false);
    } else {
      this.sound.playSelect();
    }
    this._setFeedback('Ballast Auto-Trimmed', 'info', 1.3);
    this._syncSelectedComponentState();
  }

  activatePressureStabilizer() {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;
    if ((this.state.stabilizerTimer || 0) > 0) {
      this._setFeedback('Stabilizer Already Active', 'info', 1.0);
      return;
    }
    if ((this.state.stabilizerCooldown || 0) > 0) {
      this._setFeedback(`Stabilizer Cooling · ${Math.ceil(this.state.stabilizerCooldown)}s`, 'warn', 1.1);
      return;
    }
    this.state.stabilizerTimer = 6.0;
    this.state.stabilizerCooldown = 12.0;
    this.sound.playReceiverLock(2);
    this._setFeedback('Pressure Stabilized · 6.0s', 'lock', 1.6);
  }

  triggerEmergencyBallastCorrection() {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;
    if ((this.state.emergencyCharges || 0) <= 0) {
      this.sound.playWallBump();
      this._setFeedback('No Emergency Charges Left', 'warn', 1.2);
      return;
    }
    const target = this.state.chamberCollimation || { targetPortFill: 0.5, targetStbdFill: 0.5 };
    const env = this.state.environment || {};
    const pNorm = Math.max(0.08, Math.min(1, ((env.pressureMPa ?? 32) - 25) / 50));
    const baseFill = Math.max(0.16, Math.min(0.88, 0.24 + pNorm * 0.62));
    const [portTank, stbdTank] = this.vehicleRig.ballastTanks;
    if (portTank) {
      portTank.trimOffset = Math.max(-0.42, Math.min(0.42, target.targetPortFill - baseFill));
      portTank.fill = target.targetPortFill;
      portTank.ventFlash = 1;
    }
    if (stbdTank) {
      stbdTank.trimOffset = Math.max(-0.42, Math.min(0.42, target.targetStbdFill - baseFill));
      stbdTank.fill = target.targetStbdFill;
      stbdTank.ventFlash = 1;
    }
    this.state.emergencyCharges -= 1;
    this.sound.playBallastAdjust(false);
    this.particles.spawnWave(CONFIG.CHAMBER_CENTER_X, CONFIG.CHAMBER_CENTER_Y, '#3ef0e4', CONFIG.CHAMBER_RADIUS, 0.6);
    this._setFeedback(`Emergency Trim · ${this.state.emergencyCharges} left`, 'lock', 1.6);
    this._updateCollimationState();
  }

  adjustPodFocus(podId, direction) {
    this.sound.unlock();
    if (this.state.phase !== GAME_PHASES.PLAYING) return;

    const result = this.vehicleRig.adjustPodFocus(podId, direction);
    if (!result) return;
    if (result.changed) {
      this.sound.playRotate(direction > 0);
      this._setFeedback(`${result.label} · Focus ${result.focusPct}%`, 'info', 1.25);
    } else {
      this.sound.playWallBump();
      this._setFeedback(`${result.label} Limit · ${result.focusPct}%`, 'warn', 1.1);
    }
    this._syncSelectedComponentState();
  }

  _rotateNode(node, direction) {
    const step = degToRad(node.stepDeg || 45);
    node.targetAngle += direction * step;
    node.justRotated = 1;
    this.state.moves += 1;

    this.sound.playRotate(direction > 0);
    this.particles.spawnBurst(node.x, node.y, '#f2d99b', 8, 95);
    this.state.selectedComponent = this._describeNode(node);
    this._setFeedback(
      `${this.state.selectedComponent.label} · ${this.state.selectedComponent.detail}`,
      'info',
      1.15
    );
    this.hud.updateMetrics(this.state);
  }

  _updateCollimationState() {
    const portTank = this.vehicleRig.ballastTanks[0];
    const stbdTank = this.vehicleRig.ballastTanks[1];
    const pods = this.vehicleRig.chambers;
    const podFocusAvg = pods.length
      ? pods.reduce((sum, p) => sum + p.focusTrim, 0) / pods.length
      : 0;
    const target = this.state.chamberCollimation || {
      targetPortFill: 0.48,
      targetStbdFill: 0.48,
      tolerance: 0.22,
    };

    const result = computeBeamCollimation({
      portFill: portTank ? portTank.fill : 0.48,
      stbdFill: stbdTank ? stbdTank.fill : 0.48,
      targetPortFill: target.targetPortFill,
      targetStbdFill: target.targetStbdFill,
      ambientMPa: this.state.environment?.pressureMPa ?? 32.3,
      heat: this.state.environment?.heat ?? 0,
      podFocusAvg,
      tolerance: target.tolerance,
      limits: CONFIG.COLLIMATION,
      hazards: this.state.hazards,
    });

    this.state.collimation = result;

    // Tactile lock-in chime + pulse when transitioning into razor-tight collimation
    const isNowCollimated = result.beamState === 'collimated';
    if (this.state.phase === GAME_PHASES.PLAYING && isNowCollimated && !this._wasCollimated) {
      this.sound.playReceiverLock(3);
      this._setFeedback(`Beam Collimated · ${result.beamWidthPx.toFixed(1)} px`, 'lock', 1.45);
    }
    this._wasCollimated = isNowCollimated;
  }

  _recomputeOptics() {
    const result = traceOpticalSystem(this.state.nodes, {
      collimation: this.state.collimation,
      hazards: this.state.hazards,
    });
    this.state.rays = result.rays;
    this.state.sideRays = result.sideRays;
    this.state.bundleRays = result.bundleRays;
    this.state.hitPoints = result.hitPoints;
    this.state.apertureReports = result.apertureReports;
    this.state.beamMetrics = result.beamMetrics;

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

    // Gentle decay of camera shake, flash, and control toast feedback
    this.state.shakeIntensity *= Math.pow(0.015, dt);
    this.state.resonanceFlash = Math.max(0, this.state.resonanceFlash - dt * 1.15);
    if (this.state.controlFeedbackTimer > 0) {
      this.state.controlFeedbackTimer = Math.max(0, this.state.controlFeedbackTimer - dt);
    }

    const moveVec =
      this.state.phase === GAME_PHASES.PLAYING ? this.input.getMoveVector() : { x: 0, y: 0 };

    this.particles.update(dt, this.state.clock);
    this.environment.update(dt, this.state);

    // Advance dynamic abyssal hazards during active gameplay (calm ambient drift on menu)
    if (this.state.phase === GAME_PHASES.PLAYING) {
      if ((this.state.stabilizerTimer || 0) > 0) {
        this.state.stabilizerTimer = Math.max(0, this.state.stabilizerTimer - dt);
      }
      if ((this.state.stabilizerCooldown || 0) > 0) {
        this.state.stabilizerCooldown = Math.max(0, this.state.stabilizerCooldown - dt);
      }
      const hazStep = this.hazards.update(dt, this.state.environment);
      const stabilized = (this.state.stabilizerTimer || 0) > 0;
      this.state.hazards = stabilized
        ? {
            ...hazStep.effects,
            portTargetShift: 0,
            stbdTargetShift: 0,
            wobbleBonus: hazStep.effects.wobbleBonus * 0.35,
            divergenceBonusDeg: hazStep.effects.divergenceBonusDeg * 0.3,
            pushX: hazStep.effects.pushX * 0.4,
            pushY: hazStep.effects.pushY * 0.4,
            ventBlocked: true,
          }
        : hazStep.effects;
      if (hazStep.ventTelegraphStarted) {
        this.sound.playHazardWarning();
      } else if (hazStep.ventErupted) {
        this.sound.playVentEruption();
        this.state.shakeIntensity = Math.max(this.state.shakeIntensity, 4.5);
      }
    }

    this._updateCollimationState();
    const rigStatus = this.vehicleRig.update(dt, this.state, moveVec);

    if (this.state.phase === GAME_PHASES.PLAYING) {
      const colRes = this.collisions.update(dt, this.state, rigStatus);
      this.state.hullIntegrity = colRes.hullIntegrity;
      this.state.pressureExposure = colRes.pressureExposure;
      this.state.activeContacts = colRes.contacts;

      if (colRes.shake > 0) {
        this.state.shakeIntensity = Math.max(this.state.shakeIntensity, colRes.shake);
      }
      if (colRes.soundCue === 'bump') {
        this.sound.playWallBump();
      } else if (colRes.soundCue === 'warn') {
        this.sound.playHazardWarning();
      } else if (colRes.soundCue === 'eruption') {
        this.sound.playVentEruption();
      }
      if (colRes.feedback) {
        this._setFeedback(colRes.feedback.text, colRes.feedback.tone, 1.5);
      }
      if (colRes.emergencyPurge) {
        // Automatic safety relief valve drops excess ballast pressure back down
        this.vehicleRig.adjustBallast('all', -3);
        this.particles.spawnWave(
          CONFIG.CHAMBER_CENTER_X,
          CONFIG.CHAMBER_CENTER_Y,
          '#ff9c54',
          CONFIG.CHAMBER_RADIUS + 20,
          0.75
        );
      }
      if (colRes.hullBreached) {
        this.sound.playReset();
        this.setPhase(GAME_PHASES.GAME_OVER);
        return;
      }
    }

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

    // Re-trace coherent multi-ray beam bundle after smooth motion
    this._recomputeOptics();
    this.beamParticles.update(dt, this.state.bundleRays, this.state.collimation);

    if (this.state.phase === GAME_PHASES.PLAYING) {
      this.state.elapsedTime += dt;

      // Update harmonic receiver charging (scaled by dual-chamber ballast collimation)
      const col = this.state.collimation;
      const canLock = col ? col.canLock : true;
      const chargeMult = col ? col.chargeMultiplier : 1;
      const defocusedCap = CONFIG.COLLIMATION.DEFOCUSED_CHARGE_CAP;

      let lockedCount = 0;
      let receiverIdx = 0;
      for (const node of this.state.nodes) {
        if (node.type !== 'receiver') continue;
        const wasLocked = node.charge >= 0.99;

        if (node.isLit) {
          const ceiling = canLock ? 1 : defocusedCap;
          if (node.charge < ceiling) {
            node.charge = Math.min(ceiling, node.charge + dt * CONFIG.RECEIVER_CHARGE_RATE * chargeMult);
          } else if (!canLock && node.charge > ceiling) {
            node.charge = Math.max(ceiling, node.charge - dt * CONFIG.RECEIVER_DECAY_RATE * 0.45);
          }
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
      this.state.liveScore = computeChamberScore({
        chamberIndex: this.state.chamberIndex,
        moves: this.state.moves,
        par: this.state.parMoves,
        elapsedTime: this.state.elapsedTime,
        hullIntegrity: this.state.hullIntegrity,
        parallelism: this.state.beamMetrics?.parallelism ?? 0,
        alignedApertures: this.state.beamMetrics?.alignedApertures ?? lockedCount,
        totalApertures: this.state.totalReceivers,
      }).total;
      this._syncSelectedComponentState();

      if (this.state.allLocked) {
        this._triggerChamberComplete();
      } else {
        this.hud.updateMetrics(this.state);
      }
    } else if (this.state.phase === GAME_PHASES.COMPLETING) {
      this.state.completeTimer += dt;
      if (this.state.completeTimer >= CONFIG.COMPLETE_DELAY_SECONDS) {
        const stars = computeStars(this.state.moves, this.state.parMoves);
        const scoreInfo = computeChamberScore({
          chamberIndex: this.state.chamberIndex,
          moves: this.state.moves,
          par: this.state.parMoves,
          elapsedTime: this.state.elapsedTime,
          hullIntegrity: this.state.hullIntegrity,
          parallelism: this.state.beamMetrics?.parallelism ?? 1,
          alignedApertures: this.state.beamMetrics?.alignedApertures ?? this.state.lockedReceivers,
          totalApertures: this.state.totalReceivers,
        });
        const rewardTitles = scoreInfo.unlockedAchievements
          .map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.title)
          .filter(Boolean);
        this._recordProgress(this.state.chamberIndex, stars, this.state.moves, this.state.elapsedTime, scoreInfo);
        const isLast = this.state.chamberIndex >= CHAMBERS.length - 1;
        this.hud.showLevelComplete(this.state, stars, isLast, scoreInfo, rewardTitles);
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

  _recordProgress(index, stars, moves, time, scoreInfo = null) {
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
    if (scoreInfo) {
      if (!Array.isArray(p.bestScores)) p.bestScores = [];
      if (!Array.isArray(p.bestRatings)) p.bestRatings = [];
      if (!Array.isArray(p.achievements)) p.achievements = [];
      if (scoreInfo.total > (p.bestScores[index] || 0)) {
        p.bestScores[index] = scoreInfo.total;
        p.bestRatings[index] = scoreInfo.rating;
      }
      for (const id of scoreInfo.unlockedAchievements) {
        if (!p.achievements.includes(id)) p.achievements.push(id);
      }
    }
    unlockNextLevel(p, index, CHAMBERS.length);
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
