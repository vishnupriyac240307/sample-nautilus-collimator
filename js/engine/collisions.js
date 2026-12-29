import { CONFIG } from '../core/config.js';
import { clamp } from './math.js';

/**
 * Collision detection & interaction consequence system for Nautilus Collimator.
 * Evaluates:
 *   1. Vehicle component ↔ narrow trench boundary collisions
 *   2. Particle beam ↔ target aperture interactions (mismatch, clipping, absorb)
 *   3. Dangerous ballast/ambient pressure exposure + emergency relief purge
 *   4. Crushing depth-gradient & erupting vent plume collisions
 */
export class CollisionSystem {
  constructor() {
    this.cfg = CONFIG.COLLISIONS;
    this.hullIntegrity = this.cfg.MAX_HULL_INTEGRITY;
    this.pressureExposure = 0; // [0..1]
    this.activeContacts = [];
    this.lastEvent = null;

    // Cooldown timers so warnings & audio cues never spam
    this._mismatchCooldown = 0;
    this._wallCooldown = 0;
    this._pressureCooldown = 0;
    this._ventCooldown = 0;
    this._crushCooldown = 0;
    this._purgeCooldown = 0;
  }

  reset() {
    this.hullIntegrity = this.cfg.MAX_HULL_INTEGRITY;
    this.pressureExposure = 0;
    this.activeContacts = [];
    this.lastEvent = null;
    this._mismatchCooldown = 0;
    this._wallCooldown = 0;
    this._pressureCooldown = 0;
    this._ventCooldown = 0;
    this._crushCooldown = 0;
    this._purgeCooldown = 0;
  }

  /**
   * Evaluate all collision & hazard interactions for one simulation tick.
   * Returns structured consequence flags consumed by main.js.
   */
  update(dt, state, rigStatus = null) {
    this._mismatchCooldown = Math.max(0, this._mismatchCooldown - dt);
    this._wallCooldown = Math.max(0, this._wallCooldown - dt);
    this._pressureCooldown = Math.max(0, this._pressureCooldown - dt);
    this._ventCooldown = Math.max(0, this._ventCooldown - dt);
    this._crushCooldown = Math.max(0, this._crushCooldown - dt);
    this._purgeCooldown = Math.max(0, this._purgeCooldown - dt);

    const contacts = [];
    let damage = 0;
    let shake = 0;
    let emergencyPurge = false;
    let soundCue = null; // 'bump' | 'warn' | 'eruption' | null
    let feedback = null; // { text, tone }

    const col = state.collimation || {};
    const haz = state.hazards || {};
    const clampFlags = state.trenchClamp || {};
    const rigX = state.rigOffset?.x ?? 0;
    const rigY = state.rigOffset?.y ?? 0;
    const maxX = CONFIG.RIG_CONTROL.MAX_OFFSET_X;
    const maxY = CONFIG.RIG_CONTROL.MAX_OFFSET_Y;

    // 1. Vehicle ↔ narrow trench boundary collision
    if (rigStatus?.bumpedWall && this._wallCooldown <= 0) {
      this._wallCooldown = 0.65;
      contacts.push('trench-wall');
      damage += this.cfg.WALL_IMPACT_DAMAGE;
      shake = Math.max(shake, 3.2);
      soundCue = 'bump';
      feedback = { text: 'Hull Contact · Trench Wall', tone: 'warn' };
    }

    // 2. Particle beam ↔ target aperture incorrect contact
    const reports = state.apertureReports || {};
    let mismatchCount = 0;
    let clippedCount = 0;
    for (const rep of Object.values(reports)) {
      if (rep.status === 'mismatch') mismatchCount += 1;
      else if (rep.status === 'clipped') clippedCount += 1;
    }

    if (mismatchCount > 0) {
      contacts.push('beam-mismatch');
      damage += this.cfg.MISMATCH_DAMAGE_RATE * dt * mismatchCount;
      if (this._mismatchCooldown <= 0) {
        this._mismatchCooldown = 2.0;
        soundCue = soundCue || 'warn';
        feedback = feedback || { text: 'Aperture Mismatch · Wrong Color', tone: 'warn' };
      }
    }

    if (clippedCount > 0) {
      contacts.push('beam-clip');
    }

    // 3. Dangerous ballast / ambient over-pressure exposure
    const bothOver = col.portState === 'over' && col.stbdState === 'over';
    const anyOver = col.portState === 'over' || col.stbdState === 'over';
    const deepDowndraft = haz.pressureZoneKey === 'downdraft';

    if (bothOver || (anyOver && deepDowndraft)) {
      contacts.push('over-pressure');
      const rate = bothOver ? this.cfg.PRESSURE_BUILD_RATE : this.cfg.PRESSURE_BUILD_RATE * 0.55;
      this.pressureExposure = clamp(this.pressureExposure + rate * dt, 0, 1);

      if (this.pressureExposure >= 0.45 && this._pressureCooldown <= 0) {
        this._pressureCooldown = 2.2;
        soundCue = soundCue || 'warn';
        feedback = feedback || { text: 'High Pressure Exposure · Purge Ballast', tone: 'warn' };
      }

      if (this.pressureExposure >= 0.72) {
        damage += this.cfg.PRESSURE_DAMAGE_RATE * dt;
        shake = Math.max(shake, 2.2);
      }

      // Automatic safety relief valve purge prevents unfair instant loss
      if (this.pressureExposure >= this.cfg.EMERGENCY_PURGE_THRESHOLD && this._purgeCooldown <= 0) {
        this._purgeCooldown = 4.0;
        this.pressureExposure = 0.25;
        emergencyPurge = true;
        soundCue = 'eruption';
        shake = Math.max(shake, 4.5);
        feedback = { text: 'Emergency Relief Purge Triggered', tone: 'danger' };
      }
    } else {
      this.pressureExposure = clamp(this.pressureExposure - this.cfg.PRESSURE_DECAY_RATE * dt, 0, 1);
    }

    // 4. Erupting vent plume collision (rig pushed/steered into erupting wall zone)
    if (haz.ventPhase === 'erupting') {
      const side = haz.ventSide;
      const inLeftZone = (side === 'left' || side === 'both') && rigX < -maxX * 0.55;
      const inRightZone = (side === 'right' || side === 'both') && rigX > maxX * 0.55;
      if (inLeftZone || inRightZone) {
        contacts.push('vent-plume');
        damage += this.cfg.VENT_PLUME_DAMAGE_RATE * dt * (0.6 + (haz.ventIntensity ?? 0.5));
        shake = Math.max(shake, 4.0);
        if (this._ventCooldown <= 0) {
          this._ventCooldown = 1.6;
          soundCue = 'eruption';
          feedback = { text: 'Vent Plume Collision · Steer Clear', tone: 'danger' };
        }
      }
    }

    // 5. Crushing depth-gradient collision (Hadal Downdraft + bottom trench floor)
    const nearFloor = Boolean(clampFlags.bottom) || rigY >= maxY * 0.82;
    if (deepDowndraft && nearFloor) {
      contacts.push('depth-crush');
      damage += this.cfg.DEPTH_CRUSH_DAMAGE_RATE * dt;
      shake = Math.max(shake, 3.0);
      if (this._crushCooldown <= 0) {
        this._crushCooldown = 1.8;
        soundCue = soundCue || 'warn';
        feedback = feedback || { text: 'Crushing Depth Gradient · Ascend (W)', tone: 'danger' };
      }
    }

    // Apply damage or gentle hull recovery when clear of all damaging contacts
    const damagingContact =
      contacts.includes('trench-wall') ||
      contacts.includes('beam-mismatch') ||
      contacts.includes('over-pressure') ||
      contacts.includes('vent-plume') ||
      contacts.includes('depth-crush');

    if (damage > 0) {
      this.hullIntegrity = clamp(this.hullIntegrity - damage, 0, this.cfg.MAX_HULL_INTEGRITY);
    } else if (!damagingContact) {
      this.hullIntegrity = clamp(
        this.hullIntegrity + this.cfg.HULL_RECOVERY_RATE * dt,
        0,
        this.cfg.MAX_HULL_INTEGRITY
      );
    }

    const hullBreached = this.hullIntegrity <= 0.01;
    this.activeContacts = contacts;
    this.lastEvent = feedback ? { ...feedback, contacts: [...contacts] } : this.lastEvent;

    return {
      contacts,
      hullIntegrity: this.hullIntegrity,
      pressureExposure: this.pressureExposure,
      damageApplied: damage,
      shake,
      emergencyPurge,
      hullBreached,
      soundCue,
      feedback,
    };
  }
}
