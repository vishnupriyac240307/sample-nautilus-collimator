import { CONFIG } from '../core/config.js';
import { clamp, lerp } from './math.js';

/**
 * Abyssal trench environment simulation.
 * Models hydrostatic depth/pressure per chamber, a continuous hydrothermal
 * temperature cycle, layered trench ridge silhouettes, underwater vent
 * formations, rising mineral plumes, embers, bubbles, and marine snow.
 *
 * All layout coordinates are normalized [0..1] against the viewport so the
 * trench adapts smoothly to any aspect ratio without obscuring the chamber.
 */
export class AbyssalEnvironment {
  constructor() {
    this.cfg = CONFIG.ENVIRONMENT;
    this.clock = 0;

    // Normalized thermal cycle phase [0..1)
    this.cyclePhase = 0.14;
    this.depthMeters = this.cfg.CHAMBER_DEPTHS_METERS[0];
    this.targetDepthMeters = this.depthMeters;

    // Precomputed static terrain silhouettes (deterministic for clean visuals)
    this.farRidgeLeft = this._buildRidgeProfile('left', 14, 0.34, 0.62, 1.3);
    this.farRidgeRight = this._buildRidgeProfile('right', 14, 0.32, 0.64, 2.7);
    this.midRidgeLeft = this._buildRidgeProfile('left', 12, 0.24, 0.72, 4.1);
    this.midRidgeRight = this._buildRidgeProfile('right', 12, 0.22, 0.74, 5.5);

    this.floorPoints = this._buildFloorProfile(28);
    this.vents = this._buildVentFormations();
    this.flora = this._buildDeepSeaFlora();

    // Dynamic atmospheric particle pools (normalized viewport coordinates)
    this.plumes = [];
    this.embers = [];
    this.bubbles = [];
    this.snow = [];
    this._plumeTimer = 0;
    this._emberTimer = 0;
    this._bubbleTimer = 0;

    this._seedParticles();
  }

  _buildRidgeProfile(side, segments, maxWidth, startY, seed) {
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const y = lerp(startY * 0.42, 1.04, t);
      const ridgeWave =
        Math.sin(t * 7.2 + seed) * 0.036 +
        Math.cos(t * 15.6 + seed * 1.9) * 0.018 +
        Math.sin(t * 28.4 + seed * 0.7) * 0.008;
      // Widen toward the trench floor to frame a dramatic abyssal V-chasm
      const shelfReach = lerp(maxWidth * 0.48, maxWidth * 1.18, Math.pow(t, 1.15));
      const x =
        side === 'left'
          ? clamp(shelfReach + ridgeWave, 0.02, 0.46)
          : clamp(1 - shelfReach - ridgeWave, 0.54, 0.98);
      pts.push({ x, y });
    }
    return pts;
  }

  _buildFloorProfile(segments) {
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const x = i / segments;
      // Dip deeper toward the center trench chasm
      const centerDist = Math.abs(x - 0.5) * 2;
      const basin = 0.96 - Math.pow(centerDist, 1.85) * 0.085;
      const crag =
        Math.sin(x * 19.5 + 0.8) * 0.012 + Math.cos(x * 37.0 + 1.4) * 0.006;
      pts.push({ x, y: basin + crag });
    }
    return pts;
  }

  _buildVentFormations() {
    // Positioned cleanly on left & right trench shelves flanking the central chamber
    return [
      // Left hydrothermal cluster
      { id: 'v-l1', side: 'left', x: 0.075, baseY: 0.97, height: 0.25, width: 0.044, power: 1.0, phase: 0.0, active: true },
      { id: 'v-l2', side: 'left', x: 0.135, baseY: 0.99, height: 0.175, width: 0.036, power: 0.82, phase: 1.7, active: true },
      { id: 'v-l3', side: 'left', x: 0.195, baseY: 1.01, height: 0.115, width: 0.028, power: 0.58, phase: 3.1, active: false },
      // Right hydrothermal cluster
      { id: 'v-r1', side: 'right', x: 0.925, baseY: 0.97, height: 0.27, width: 0.046, power: 1.05, phase: 0.9, active: true },
      { id: 'v-r2', side: 'right', x: 0.862, baseY: 0.99, height: 0.185, width: 0.037, power: 0.84, phase: 2.4, active: true },
      { id: 'v-r3', side: 'right', x: 0.802, baseY: 1.01, height: 0.11, width: 0.027, power: 0.55, phase: 4.2, active: false },
    ];
  }

  _buildDeepSeaFlora() {
    // Subtle swaying hydrothermal tube-worm stalks anchored along vent shoulders
    const stalks = [];
    const anchorGroups = [
      { x: 0.042, y: 0.92, count: 4 },
      { x: 0.165, y: 0.955, count: 3 },
      { x: 0.835, y: 0.955, count: 3 },
      { x: 0.958, y: 0.92, count: 4 },
    ];

    let idx = 0;
    for (const g of anchorGroups) {
      for (let i = 0; i < g.count; i++) {
        const offset = (i - (g.count - 1) / 2) * 0.0085;
        stalks.push({
          x: g.x + offset,
          y: g.y + (i % 2) * 0.012,
          height: 0.032 + ((idx * 17) % 10) * 0.0038,
          phase: idx * 0.95,
          curve: (i - (g.count - 1) / 2) * 0.006,
        });
        idx += 1;
      }
    }
    return stalks;
  }

  _seedParticles() {
    // Marine snow & deep silt motes spanning full viewport
    this.snow.length = 0;
    for (let i = 0; i < this.cfg.MARINE_SNOW_COUNT; i++) {
      this.snow.push({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.008,
        vy: 0.007 + Math.random() * 0.014,
        radius: 0.8 + Math.random() * 1.9,
        alpha: 0.12 + Math.random() * 0.28,
        phase: Math.random() * Math.PI * 2,
        depth: 0.35 + Math.random() * 0.65,
      });
    }

    // Pre-warm plume puffs so hydrothermal vents look active on frame 1
    for (let i = 0; i < 22; i++) {
      const vent = this.vents[i % this.vents.length];
      if (!vent.active) continue;
      const age = Math.random();
      this.plumes.push(this._createPlume(vent, age));
    }

    // Pre-warm rising bubbles
    for (let i = 0; i < 16; i++) {
      const vent = this.vents[i % this.vents.length];
      this.bubbles.push(this._createBubble(vent, Math.random() * 0.8));
    }
  }

  _createPlume(vent, initialAge = 0) {
    const maxLife = 3.4 + Math.random() * 2.2;
    const mouthX = vent.x + (Math.random() - 0.5) * vent.width * 0.38;
    const mouthY = vent.baseY - vent.height;
    const rise = initialAge * 0.42;
    return {
      x: mouthX + (Math.random() - 0.5) * 0.015 + (vent.side === 'left' ? 0.012 : -0.012) * initialAge,
      y: mouthY - rise,
      vx: (vent.side === 'left' ? 0.007 : -0.007) + (Math.random() - 0.5) * 0.012,
      vy: -(0.068 + Math.random() * 0.042) * vent.power,
      radius: 0.016 + Math.random() * 0.012,
      growth: 0.032 + Math.random() * 0.022,
      life: initialAge * maxLife,
      maxLife,
      warmth: vent.power,
      phase: Math.random() * Math.PI * 2,
    };
  }

  _createEmber(vent) {
    const mouthX = vent.x + (Math.random() - 0.5) * vent.width * 0.36;
    const mouthY = vent.baseY - vent.height + 0.005;
    return {
      x: mouthX,
      y: mouthY,
      vx: (Math.random() - 0.5) * 0.022,
      vy: -(0.09 + Math.random() * 0.095) * vent.power,
      size: 1.5 + Math.random() * 2.2,
      life: 0,
      maxLife: 1.3 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
    };
  }

  _createBubble(vent, initialAge = 0) {
    const maxLife = 3.2 + Math.random() * 2.4;
    const mouthX = vent.x + (Math.random() - 0.5) * vent.width * 0.5;
    const mouthY = vent.baseY - vent.height * (0.85 + Math.random() * 0.15);
    return {
      x: mouthX,
      y: mouthY - initialAge * 0.45,
      vx: (Math.random() - 0.5) * 0.008,
      vy: -(0.08 + Math.random() * 0.075),
      radius: 1.6 + Math.random() * 3.1,
      life: initialAge * maxLife,
      maxLife,
      phase: Math.random() * Math.PI * 2,
    };
  }

  setChamberIndex(index) {
    const depths = this.cfg.CHAMBER_DEPTHS_METERS;
    const clamped = clamp(index, 0, depths.length - 1);
    this.targetDepthMeters = depths[clamped];
  }

  update(dt, state) {
    this.clock += dt;

    // Advance smooth periodic thermal cycle
    this.cyclePhase = (this.cyclePhase + dt / this.cfg.THERMAL_CYCLE_SECONDS) % 1;

    // Smoothly descend/ascend to active chamber's trench depth + gradual depth pressure zone drift
    const hazardEffects = state?.hazards || null;
    const zoneOffset = hazardEffects?.depthOffsetMeters ?? 0;
    const effectiveTargetDepth = this.targetDepthMeters + zoneOffset;
    const depthSmooth = 1 - Math.exp(-dt * 2.2);
    this.depthMeters = lerp(this.depthMeters, effectiveTargetDepth, depthSmooth);

    // Shaped thermal surge curve: calm cool trough, pronounced warm hydrothermal peak
    const rawWave = 0.5 - 0.5 * Math.cos(this.cyclePhase * Math.PI * 2);
    const heat = Math.pow(rawWave, 1.35);

    // Ambient temperature readout (°C): cold abyssal baseline rising during thermal surge
    const depthColdBias = ((this.depthMeters - 3200) / 3600) * -0.4;
    const microFlicker = Math.sin(this.clock * 1.4) * 0.18 + Math.cos(this.clock * 2.9) * 0.08;
    const tempC = clamp(
      this.cfg.TEMP_MIN_C +
        depthColdBias +
        heat * (this.cfg.TEMP_MAX_C - this.cfg.TEMP_MIN_C) +
        microFlicker,
      this.cfg.TEMP_MIN_C - 0.5,
      this.cfg.TEMP_MAX_C + 0.6
    );
    const tempNorm = clamp(
      (tempC - this.cfg.TEMP_MIN_C) / (this.cfg.TEMP_MAX_C - this.cfg.TEMP_MIN_C),
      0,
      1
    );

    // Hydrostatic pressure: P = P0 + rho * g * h (~1.01 MPa per 100 m seawater)
    const baseMPa = 0.1013 + (this.depthMeters * 1025 * 9.81) / 1e6;
    const pressureRipple =
      Math.sin(this.clock * 0.72) * 0.16 +
      Math.cos(this.clock * 1.9) * 0.06 +
      heat * 0.42;
    const pressureMPa = baseMPa + pressureRipple;
    const pressureBar = pressureMPa * 10;
    const pressureNorm = clamp((pressureMPa - 25) / 50, 0.08, 1);

    // Thermal phase classification
    let thermalPhase = 'Frigid Drift';
    let thermalPhaseKey = 'cold';
    if (this.cyclePhase >= 0.18 && this.cyclePhase < 0.38) {
      thermalPhase = 'Rising Current';
      thermalPhaseKey = 'warming';
    } else if (this.cyclePhase >= 0.38 && this.cyclePhase < 0.64) {
      thermalPhase = 'Thermal Surge';
      thermalPhaseKey = 'surge';
    } else if (this.cyclePhase >= 0.64 && this.cyclePhase < 0.84) {
      thermalPhase = 'Cooling Plume';
      thermalPhaseKey = 'cooling';
    }

    // Resonance slightly calms or illuminates ambient readings
    const ventActivity = clamp(0.32 + heat * 0.68 + (state?.allLocked ? 0.08 : 0), 0, 1);

    // Update live environment snapshot on shared game state
    if (state?.environment) {
      const env = state.environment;
      env.cyclePhase = this.cyclePhase;
      env.heat = heat;
      env.ventActivity = ventActivity;
      env.depthMeters = this.depthMeters;
      env.pressureMPa = pressureMPa;
      env.pressureBar = pressureBar;
      env.pressureNorm = pressureNorm;
      env.tempC = tempC;
      env.tempNorm = tempNorm;
      env.thermalPhase = thermalPhase;
      env.thermalPhaseKey = thermalPhaseKey;
    }

    // Boost plume & ember activity on unstable/erupting trench vents
    const ventBoost = hazardEffects?.ventIntensity ?? 0;
    const eruptSide = hazardEffects?.ventSide || 'left';
    const eruptActive = hazardEffects?.ventPhase === 'erupting' || hazardEffects?.ventPhase === 'telegraph';
    const pickHazardVent = (list) => {
      if (eruptActive && eruptSide !== 'both') {
        const sided = list.filter((v) => v.side === eruptSide);
        if (sided.length) return sided[Math.floor(Math.random() * sided.length)];
      }
      return list[Math.floor(Math.random() * list.length)];
    };

    // Spawn mineral plumes, embers, and bubbles scaled by thermal + hazard activity
    this._plumeTimer += dt * (0.65 + ventActivity * 1.15 + ventBoost * 1.8);
    while (this._plumeTimer >= 0.18) {
      this._plumeTimer -= 0.18;
      if (this.plumes.length < this.cfg.MAX_PLUME_PARTICLES) {
        const candidates = this.vents.filter((v) => v.active);
        const vent = pickHazardVent(candidates);
        if (vent) this.plumes.push(this._createPlume(vent, 0));
      }
    }

    this._emberTimer += dt * (Math.max(0, heat - 0.12) * 3.8 + (eruptActive ? ventBoost * 5.2 : 0));
    while (this._emberTimer >= 0.22) {
      this._emberTimer -= 0.22;
      if (this.embers.length < this.cfg.MAX_EMBER_PARTICLES) {
        const candidates = this.vents.filter((v) => v.active);
        const vent = pickHazardVent(candidates);
        if (vent) this.embers.push(this._createEmber(vent));
      }
    }

    this._bubbleTimer += dt * (0.7 + ventActivity * 0.9);
    while (this._bubbleTimer >= 0.28) {
      this._bubbleTimer -= 0.28;
      if (this.bubbles.length < this.cfg.MAX_BUBBLE_PARTICLES) {
        const vent = this.vents[Math.floor(Math.random() * this.vents.length)];
        if (vent) this.bubbles.push(this._createBubble(vent, 0));
      }
    }

    this._updateParticles(dt, heat);
  }

  _updateParticles(dt, heat) {
    const currentDrift = Math.sin(this.clock * 0.32) * 0.006;

    // Marine snow drifts downward slowly with horizontal abyssal current
    for (const s of this.snow) {
      s.x += (s.vx + currentDrift * s.depth + Math.sin(this.clock * 0.8 + s.phase) * 0.003) * dt;
      s.y += s.vy * dt * (1 - heat * 0.18);

      if (s.y > 1.03) {
        s.y = -0.03;
        s.x = Math.random();
      }
      if (s.x < -0.03) s.x = 1.03;
      if (s.x > 1.03) s.x = -0.03;
    }

    // Hydrothermal smoke plumes expand and swirl upward
    const plumeSpeedScale = 0.8 + heat * 0.55;
    for (let i = this.plumes.length - 1; i >= 0; i--) {
      const p = this.plumes[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.plumes.splice(i, 1);
        continue;
      }
      p.x += (p.vx + currentDrift * 0.8 + Math.sin(this.clock * 1.1 + p.phase) * 0.006) * dt;
      p.y += p.vy * plumeSpeedScale * dt;
      p.radius += p.growth * dt;
    }

    // Buoyant volcanic embers
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.life += dt;
      if (e.life >= e.maxLife) {
        this.embers.splice(i, 1);
        continue;
      }
      e.x += (e.vx + Math.sin(this.clock * 4.5 + e.phase) * 0.012) * dt;
      e.y += e.vy * (0.85 + heat * 0.5) * dt;
    }

    // Translucent vent bubbles wobbling upward
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.life += dt;
      if (b.life >= b.maxLife || b.y < -0.04) {
        this.bubbles.splice(i, 1);
        continue;
      }
      b.x += (b.vx + Math.sin(this.clock * 3.2 + b.phase) * 0.007) * dt;
      b.y += b.vy * dt;
    }
  }
}
