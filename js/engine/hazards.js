import { CONFIG } from '../core/config.js';
import { clamp, lerp } from './math.js';

/**
 * Dynamic abyssal trench hazard controller.
 * Coordinates three interacting environmental hazards:
 *   1. Temperature-driven chamber expansion & contraction (thermal strain)
 *   2. Telegraphed unstable trench vent eruptions (seismic push + thermal spike)
 *   3. Gradually shifting depth pressure zones (Upwelling / Nominal / Downdraft)
 */

export const VENT_PHASES = Object.freeze({
  QUIET: 'quiet',
  TELEGRAPH: 'telegraph',
  ERUPTING: 'erupting',
  RECOVERING: 'recovering',
});

export const PRESSURE_ZONES = Object.freeze({
  UPWELLING: { key: 'upwelling', label: 'Upwelling' },
  NOMINAL: { key: 'nominal', label: 'Nominal' },
  DOWNDRAFT: { key: 'downdraft', label: 'Downdraft' },
});

export class AbyssalHazardSystem {
  constructor() {
    this.cfg = CONFIG.HAZARDS;
    this.clock = 0;

    // 1. Thermal expansion/contraction state
    this.chamberScale = 1;
    this.thermalStrain = 0; // [-1..1] negative = contracting, positive = expanding
    this.thermalState = 'nominal'; // 'contracting' | 'nominal' | 'expanding'

    // 2. Unstable vent cycle state
    this.ventPhase = VENT_PHASES.QUIET;
    this.ventSide = 'left'; // 'left' | 'right' | 'both'
    this.ventTimer = this.cfg.VENT_INITIAL_DELAY;
    this.ventIntensity = 0; // [0..1]
    this.eruptionCount = 0;
    this._sideToggle = 0;

    // 3. Gradual depth pressure zone drift
    this.zonePhase = 0;
    this.depthOffsetMeters = 0;
    this.pressureZone = PRESSURE_ZONES.NOMINAL;

    // Chamber difficulty scale (deeper chambers experience slightly faster/stronger hazards)
    this.chamberIndex = 0;

    // Live output effects consumed by environment, collimator, rig & renderer
    this.effects = {
      chamberScale: 1,
      thermalStrain: 0,
      thermalState: 'nominal',
      portTargetShift: 0,
      stbdTargetShift: 0,
      wobbleBonus: 0,
      divergenceBonusDeg: 0,
      pushX: 0,
      pushY: 0,
      ventPhase: VENT_PHASES.QUIET,
      ventSide: 'left',
      ventIntensity: 0,
      ventCountdown: 0,
      depthOffsetMeters: 0,
      pressureZoneKey: 'nominal',
      pressureZoneLabel: 'Nominal',
      activeAlert: '',
      alertTone: 'none', // 'none' | 'info' | 'warn' | 'danger'
    };
  }

  reset(chamberIndex = 0, options = {}) {
    this.chamberIndex = clamp(chamberIndex, 0, 4);
    this.thermalMultiplier = options.thermalMultiplier ?? 1;
    this.depthMultiplier = options.depthMultiplier ?? 1;
    this.forceDualVents = Boolean(options.forceDualVents);
    this.ventPhase = VENT_PHASES.QUIET;
    this.ventIntensity = 0;
    // Slightly shorter calm interval on deeper chambers
    this.ventTimer = Math.max(7.5, this.cfg.VENT_INITIAL_DELAY - this.chamberIndex * 1.1);
    this.zonePhase = (this.chamberIndex * 0.23) % 1;
    this._syncEffects(0);
  }

  /**
   * Advance all three hazard timers and compute live calibration perturbations.
   * Returns one-shot event flags ({ ventTelegraphStarted, ventErupted }) for audio/FX hooks.
   */
  update(dt, env = {}) {
    this.clock += dt;
    const heat = clamp(env.heat ?? 0, 0, 1);
    const depthScale = 0.72 + this.chamberIndex * 0.14; // 0.72 (Ch I) → 1.28 (Ch V)

    // 1. Temperature-driven chamber expansion & contraction
    // Neutral around heat = 0.36; below contracts slightly, above expands smoothly
    const tMult = this.thermalMultiplier || 1;
    const rawStrain = clamp((heat - 0.36) / 0.64, -1, 1);
    this.thermalStrain = lerp(this.thermalStrain, rawStrain, 1 - Math.exp(-dt * 2.4));
    this.chamberScale = 1 + this.thermalStrain * this.cfg.MAX_CHAMBER_SCALE_DELTA * tMult;

    if (this.thermalStrain >= 0.42) {
      this.thermalState = 'expanding';
    } else if (this.thermalStrain <= -0.45) {
      this.thermalState = 'contracting';
    } else {
      this.thermalState = 'nominal';
    }

    // 2. Unstable trench vent eruption state machine
    let ventTelegraphStarted = false;
    let ventErupted = false;

    this.ventTimer -= dt;
    if (this.ventPhase === VENT_PHASES.QUIET) {
      this.ventIntensity = Math.max(0, this.ventIntensity - dt * 1.5);
      if (this.ventTimer <= 0) {
        this.ventPhase = VENT_PHASES.TELEGRAPH;
        this.ventTimer = this.cfg.VENT_TELEGRAPH_SECONDS;
        this.ventSide = this._pickNextVentSide();
        ventTelegraphStarted = true;
      }
    } else if (this.ventPhase === VENT_PHASES.TELEGRAPH) {
      // Gentle rumble ramp-up during telegraph
      const prog = 1 - clamp(this.ventTimer / this.cfg.VENT_TELEGRAPH_SECONDS, 0, 1);
      this.ventIntensity = lerp(0.1, 0.38, prog);
      if (this.ventTimer <= 0) {
        this.ventPhase = VENT_PHASES.ERUPTING;
        this.ventTimer = this.cfg.VENT_ERUPTION_SECONDS;
        this.eruptionCount += 1;
        ventErupted = true;
      }
    } else if (this.ventPhase === VENT_PHASES.ERUPTING) {
      this.ventIntensity = lerp(this.ventIntensity, 1, 1 - Math.exp(-dt * 6));
      if (this.ventTimer <= 0) {
        this.ventPhase = VENT_PHASES.RECOVERING;
        this.ventTimer = this.cfg.VENT_RECOVERY_SECONDS;
      }
    } else if (this.ventPhase === VENT_PHASES.RECOVERING) {
      this.ventIntensity = Math.max(0, this.ventIntensity - dt * 0.55);
      if (this.ventTimer <= 0) {
        this.ventPhase = VENT_PHASES.QUIET;
        const baseCalm = Math.max(8, this.cfg.VENT_CALM_SECONDS - this.chamberIndex * 1.15);
        this.ventTimer = baseCalm;
      }
    }

    // 3. Gradually changing depth pressure zones (faster/stronger when depthMultiplier > 1)
    const dMult = this.depthMultiplier || 1;
    this.zonePhase = (this.zonePhase + (dt * dMult) / this.cfg.PRESSURE_ZONE_PERIOD_SECONDS) % 1;
    const zoneWave = Math.sin(this.zonePhase * Math.PI * 2);
    const maxShift = this.cfg.MAX_DEPTH_ZONE_SHIFT_METERS * (0.75 + this.chamberIndex * 0.1) * dMult;
    this.depthOffsetMeters = zoneWave * maxShift;

    if (zoneWave > 0.38) {
      this.pressureZone = PRESSURE_ZONES.DOWNDRAFT;
    } else if (zoneWave < -0.38) {
      this.pressureZone = PRESSURE_ZONES.UPWELLING;
    } else {
      this.pressureZone = PRESSURE_ZONES.NOMINAL;
    }

    this._syncEffects(depthScale);

    return {
      ventTelegraphStarted,
      ventErupted,
      effects: this.effects,
    };
  }

  _pickNextVentSide() {
    this._sideToggle += 1;
    if (this.forceDualVents) {
      return 'both';
    }
    if (this.chamberIndex >= 3 && this._sideToggle % 3 === 0) {
      return 'both';
    }
    return this._sideToggle % 2 === 1 ? 'left' : 'right';
  }

  _syncEffects(depthScale) {
    const e = this.effects;
    const er = this.ventPhase === VENT_PHASES.ERUPTING ? this.ventIntensity : 0;
    const tele = this.ventPhase === VENT_PHASES.TELEGRAPH ? this.ventIntensity : 0;

    // Gentle thermal + depth pressure calibration shifts (kept fair inside +/-0.42 ballast trim)
    const tMult = this.thermalMultiplier || 1;
    const thermalShift = this.thermalStrain * this.cfg.THERMAL_TARGET_SHIFT * tMult;
    const zoneShift = (this.depthOffsetMeters / this.cfg.MAX_DEPTH_ZONE_SHIFT_METERS) * this.cfg.ZONE_TARGET_SHIFT;
    const ventShiftPort =
      (this.ventSide === 'left' || this.ventSide === 'both' ? er : 0) * this.cfg.VENT_TARGET_SHIFT;
    const ventShiftStbd =
      (this.ventSide === 'right' || this.ventSide === 'both' ? er : 0) * this.cfg.VENT_TARGET_SHIFT;

    // Lateral current push during vent eruption nudges the submarine rig inside the trench
    let pushX = 0;
    let pushY = 0;
    if (er > 0.05) {
      const pushMag = this.cfg.VENT_PUSH_FORCE * er * depthScale;
      if (this.ventSide === 'left') pushX = pushMag;
      else if (this.ventSide === 'right') pushX = -pushMag;
      else pushX = Math.sin(this.clock * 4.5) * pushMag * 0.55;
      pushY = -pushMag * 0.42; // hot updraft buoys submarine slightly upward
    }

    e.chamberScale = this.chamberScale;
    e.thermalStrain = this.thermalStrain;
    e.thermalState = this.thermalState;
    e.portTargetShift = clamp(thermalShift + zoneShift + ventShiftPort, -0.11, 0.11);
    e.stbdTargetShift = clamp(thermalShift * 0.85 + zoneShift + ventShiftStbd, -0.11, 0.11);
    e.wobbleBonus = er * 1.15 + tele * 0.35 + Math.max(0, this.thermalStrain) * 0.35;
    e.divergenceBonusDeg = er * 1.6 + Math.max(0, this.thermalStrain) * 0.75;
    e.pushX = pushX;
    e.pushY = pushY;
    e.ventPhase = this.ventPhase;
    e.ventSide = this.ventSide;
    e.ventIntensity = this.ventIntensity;
    e.ventCountdown = Math.max(0, this.ventTimer);
    e.depthOffsetMeters = this.depthOffsetMeters;
    e.pressureZoneKey = this.pressureZone.key;
    e.pressureZoneLabel = this.pressureZone.label;

    // Clear priority-ordered warning banner string
    const sideLabel =
      this.ventSide === 'both' ? 'DUAL VENTS' : this.ventSide === 'left' ? 'PORT VENT' : 'STBD VENT';
    if (this.ventPhase === VENT_PHASES.ERUPTING) {
      e.activeAlert = `${sideLabel} ERUPTING · Stabilize Ballast`;
      e.alertTone = 'danger';
    } else if (this.ventPhase === VENT_PHASES.TELEGRAPH) {
      e.activeAlert = `${sideLabel} UNSTABLE · ${Math.ceil(this.ventTimer)}s`;
      e.alertTone = 'warn';
    } else if (this.thermalState === 'expanding') {
      e.activeAlert = `Thermal Expansion · +${((this.chamberScale - 1) * 100).toFixed(1)}%`;
      e.alertTone = 'warn';
    } else if (this.thermalState === 'contracting') {
      e.activeAlert = `Thermal Contraction · ${((this.chamberScale - 1) * 100).toFixed(1)}%`;
      e.alertTone = 'info';
    } else if (this.pressureZone.key === 'downdraft') {
      e.activeAlert = `Hadal Downdraft · +${Math.round(this.depthOffsetMeters)} m`;
      e.alertTone = 'info';
    } else if (this.pressureZone.key === 'upwelling') {
      e.activeAlert = `Upwelling Zone · ${Math.round(this.depthOffsetMeters)} m`;
      e.alertTone = 'info';
    } else {
      e.activeAlert = '';
      e.alertTone = 'none';
    }
  }
}
