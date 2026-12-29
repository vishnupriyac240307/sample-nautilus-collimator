import { BEAM_COLORS, CONFIG } from '../core/config.js';
import { clamp, lerp } from '../engine/math.js';

/**
 * Reusable visual states shared by vehicle rig and connected chamber components.
 */
export const RIG_STATES = Object.freeze({
  STANDBY: 'standby',
  CHARGING: 'charging',
  LOCKED: 'locked',
  THERMAL: 'thermal',
  VENTING: 'venting',
  PRESSURIZED: 'pressurized',
  ALIGNED: 'aligned',
  INACTIVE: 'inactive',
});

/**
 * Reusable particle emitter attached to a hull component (ballast valves,
 * thruster shrouds, conduit vents). Runs in logical world coordinates.
 */
export class RigParticleEmitter {
  constructor({ id, x, y, dirX = 0, dirY = -1, kind = 'bubble', rate = 3.5, maxParticles = 20 }) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.dirX = dirX;
    this.dirY = dirY;
    this.kind = kind; // 'bubble' | 'wake' | 'spark'
    this.baseRate = rate;
    this.activeRate = rate;
    this.maxParticles = maxParticles;
    this.state = RIG_STATES.STANDBY;
    this.particles = [];
    this._accum = 0;
  }

  setState(state, intensity = 1) {
    this.state = state;
    this.activeRate = this.baseRate * Math.max(0.2, intensity);
  }

  burst(count = 6, color = '#9ff5ff') {
    for (let i = 0; i < count; i++) {
      this._spawn(color, 1.45);
    }
  }

  _spawn(overrideColor = null, speedScale = 1) {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }
    const spread = this.kind === 'wake' ? 22 : this.kind === 'spark' ? 40 : 18;
    const speedBase = this.kind === 'wake' ? 46 : this.kind === 'spark' ? 54 : 34;
    const angle = Math.atan2(this.dirY, this.dirX) + (Math.random() - 0.5) * 0.65;
    const speed = (speedBase + Math.random() * spread) * speedScale;
    const color =
      overrideColor ||
      (this.kind === 'spark'
        ? '#ffe5a3'
        : this.kind === 'wake'
          ? 'rgba(130, 232, 244, 0.7)'
          : 'rgba(190, 246, 255, 0.85)');

    this.particles.push({
      x: this.x + (Math.random() - 0.5) * 8,
      y: this.y + (Math.random() - 0.5) * 6,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: this.kind === 'spark' ? 1.6 + Math.random() * 1.8 : 1.8 + Math.random() * 2.8,
      life: 0,
      maxLife: this.kind === 'spark' ? 0.35 + Math.random() * 0.3 : 0.9 + Math.random() * 0.85,
      phase: Math.random() * Math.PI * 2,
      color,
    });
  }

  update(dt, clock) {
    this._accum += dt * this.activeRate;
    while (this._accum >= 1) {
      this._accum -= 1;
      this._spawn();
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      if (this.kind === 'bubble') {
        p.vx += Math.sin(clock * 6 + p.phase) * 14 * dt;
        p.vy -= 18 * dt;
      } else if (this.kind === 'wake') {
        p.vx *= Math.pow(0.28, dt);
        p.vy *= Math.pow(0.28, dt);
      } else {
        p.vx *= Math.pow(0.18, dt);
        p.vy *= Math.pow(0.18, dt);
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }
}

/**
 * Reusable connected collimator chamber pod component (Port & Starboard).
 * Couples physically to the main optical chamber via armored optical conduits
 * and reflects live lock/charge/thermal state visually.
 */
export class CollimatorChamberPod {
  constructor({ id, side, x, y, radius = 58, role = 'intake' }) {
    this.id = id;
    this.side = side; // 'port' | 'starboard'
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.role = role; // 'intake' | 'resonator'
    this.state = RIG_STATES.STANDBY;
    this.energy = 0;
    this.targetEnergy = 0;
    this.focusTrim = 0; // player-adjustable collimator aperture trim [-0.35, +0.35]
    this.accentColor = BEAM_COLORS.cyan.mid;
    this.rotorAngle = 0;
  }

  update(dt, { targetEnergy, state, accentColor, heat }) {
    this.targetEnergy = clamp(targetEnergy + this.focusTrim * 0.45, 0.08, 1);
    this.energy = lerp(this.energy, this.targetEnergy, 1 - Math.exp(-dt * 4.5));
    this.state = state;
    this.accentColor = accentColor;
    const speed =
      state === RIG_STATES.LOCKED
        ? 1.5
        : state === RIG_STATES.CHARGING
          ? 0.9
          : 0.32 + heat * 0.45;
    this.rotorAngle += (this.side === 'port' ? 1 : -1) * speed * (1 + this.focusTrim * 0.7) * dt;
  }
}

/**
 * Reusable cylindrical submarine ballast tank component.
 * Displays live seawater fill derived from hydrostatic pressure, slosh animation,
 * structural collar straps, and purge valve venting state.
 */
export class BallastTank {
  constructor({ id, side, x, y, width = 104, height = 46 }) {
    this.id = id;
    this.side = side;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.fill = 0.35;
    this.targetFill = 0.35;
    this.goalFill = 0.46; // chamber-optimal compression fill target shown in sight glass
    this.pressureState = 'optimal'; // 'under' | 'optimal' | 'over'
    this.pressureMPa = 32;
    this.trimOffset = 0; // manual player ballast trim [-0.42, +0.42]
    this.sloshPhase = side === 'port' ? 0 : Math.PI * 0.85;
    this.state = RIG_STATES.STANDBY;
    this.ventFlash = 0;
  }

  update(dt, { targetFill, state, venting, goalFill, pressureState, pressureMPa }) {
    this.targetFill = clamp(targetFill, 0.14, 0.9);
    this.fill = lerp(this.fill, this.targetFill, 1 - Math.exp(-dt * 2.8));
    this.state = state;
    if (typeof goalFill === 'number') this.goalFill = clamp(goalFill, 0.12, 0.92);
    if (pressureState) this.pressureState = pressureState;
    if (typeof pressureMPa === 'number') this.pressureMPa = pressureMPa;
    if (venting) {
      this.ventFlash = Math.min(1, this.ventFlash + dt * 3.2);
    } else {
      this.ventFlash = Math.max(0, this.ventFlash - dt * 1.8);
    }
  }
}

/**
 * Reusable directional beam indicator mounted along conduits or the hull bezel.
 */
export class DirectionalBeamIndicator {
  constructor({ id, x, y, angle = 0, color = BEAM_COLORS.cyan.mid, group = 'conduit' }) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.color = color;
    this.group = group; // 'conduit' | 'emitter' | 'receiver'
    this.state = RIG_STATES.INACTIVE;
    this.pulsePhase = 0;
    this.intensity = 0.25;
  }

  update(dt, state, intensity, color, phaseSpeed = 2.4) {
    this.state = state;
    this.intensity = lerp(this.intensity, clamp(intensity, 0.12, 1), 1 - Math.exp(-dt * 6));
    if (color) this.color = color;
    this.pulsePhase = (this.pulsePhase + dt * phaseSpeed) % (Math.PI * 2);
  }
}

/**
 * Main Nautilus Collimator Vehicle Rig assembling:
 * - Submarine-inspired dorsal conning tower, armored keel, dive planes & thruster pods
 * - Two connected CollimatorChamberPod components (Port & Starboard)
 * - Two BallastTank components with live hydrostatic fill & purge vents
 * - Reusable RigParticleEmitter nozzles (ballast bubbles, thruster wakes, conduit sparks)
 * - DirectionalBeamIndicator chevrons along conduits and outer hull alignment ports
 */
export class NautilusVehicleRig {
  constructor() {
    const cx = CONFIG.CHAMBER_CENTER_X;
    const cy = CONFIG.CHAMBER_CENTER_Y;
    const R = CONFIG.CHAMBER_RADIUS;

    this.centerX = cx;
    this.centerY = cy;
    this.mainRadius = R;

    // Two connected collimator chamber pods flanking the main optical ring
    this.chambers = [
      new CollimatorChamberPod({
        id: 'port-chamber',
        side: 'port',
        x: 164,
        y: cy,
        radius: 56,
        role: 'intake',
      }),
      new CollimatorChamberPod({
        id: 'starboard-chamber',
        side: 'starboard',
        x: 1036,
        y: cy,
        radius: 56,
        role: 'resonator',
      }),
    ];

    // Two cylindrical ballast tanks slung beneath the collimator pods
    this.ballastTanks = [
      new BallastTank({
        id: 'port-ballast',
        side: 'port',
        x: 164,
        y: cy + 124,
        width: 106,
        height: 46,
      }),
      new BallastTank({
        id: 'starboard-ballast',
        side: 'starboard',
        x: 1036,
        y: cy + 124,
        width: 106,
        height: 46,
      }),
    ];

    // Reusable particle emitters anchored to ballast valves, thrusters & conduits
    this.emitters = [
      new RigParticleEmitter({
        id: 'port-ballast-vent',
        x: 133,
        y: cy + 93,
        dirX: -0.22,
        dirY: -1,
        kind: 'bubble',
        rate: 2.8,
        maxParticles: 18,
      }),
      new RigParticleEmitter({
        id: 'starboard-ballast-vent',
        x: 1067,
        y: cy + 93,
        dirX: 0.22,
        dirY: -1,
        kind: 'bubble',
        rate: 2.8,
        maxParticles: 18,
      }),
      new RigParticleEmitter({
        id: 'port-thruster-wake',
        x: 74,
        y: cy,
        dirX: -1,
        dirY: -0.06,
        kind: 'wake',
        rate: 4.5,
        maxParticles: 16,
      }),
      new RigParticleEmitter({
        id: 'starboard-thruster-wake',
        x: 1126,
        y: cy,
        dirX: 1,
        dirY: -0.06,
        kind: 'wake',
        rate: 4.5,
        maxParticles: 16,
      }),
      new RigParticleEmitter({
        id: 'port-conduit-spark',
        x: cx - R - 16,
        y: cy,
        dirX: 1,
        dirY: 0,
        kind: 'spark',
        rate: 0.7,
        maxParticles: 12,
      }),
      new RigParticleEmitter({
        id: 'starboard-conduit-spark',
        x: cx + R + 16,
        y: cy,
        dirX: 1,
        dirY: 0,
        kind: 'spark',
        rate: 0.7,
        maxParticles: 12,
      }),
    ];

    // Static directional conduit indicators bridging Port Pod → Main Chamber → Starboard Pod
    this.conduitIndicators = [
      new DirectionalBeamIndicator({ id: 'ind-port-1', x: 236, y: cy, angle: 0, group: 'conduit' }),
      new DirectionalBeamIndicator({ id: 'ind-port-2', x: 254, y: cy, angle: 0, group: 'conduit' }),
      new DirectionalBeamIndicator({ id: 'ind-stbd-1', x: 944, y: cy, angle: 0, group: 'conduit' }),
      new DirectionalBeamIndicator({ id: 'ind-stbd-2', x: 962, y: cy, angle: 0, group: 'conduit' }),
    ];

    // Dynamic directional hull indicators synced to active chamber emitters & receivers
    this.nodeIndicators = [];

    // Submarine propulsion / instrumentation animation values
    this.propAngle = 0;
    this.sonarSweep = 0;
    this.hullState = RIG_STATES.STANDBY;
    this._prevLockedCount = 0;
    this._prevChamberIndex = 0;
    this._ventBurstTimer = 0;

    // Player maneuvering & narrow trench boundary enforcement
    this.offsetX = 0;
    this.offsetY = 0;
    this.velX = 0;
    this.velY = 0;
    this.trenchClamp = { left: false, right: false, top: false, bottom: false };
    this._bumpCooldown = 0;
  }

  resetControls() {
    this.offsetX = 0;
    this.offsetY = 0;
    this.velX = 0;
    this.velY = 0;
    this.trenchClamp = { left: false, right: false, top: false, bottom: false };
    for (const tank of this.ballastTanks) tank.trimOffset = 0;
    for (const pod of this.chambers) pod.focusTrim = 0;
    this.onChamberChange();
  }

  getAverageBallastTrim() {
    if (!this.ballastTanks.length) return 0;
    const sum = this.ballastTanks.reduce((acc, t) => acc + t.trimOffset, 0);
    return sum / this.ballastTanks.length;
  }

  /**
   * Adjust ballast trim for a single tank ('port-ballast' / 'starboard-ballast') or 'all'.
   * Positive delta floods (heavier, deeper), negative blows/purges (buoyant, rises).
   * Returns { changed, clamped, avgFill, trim }.
   */
  adjustBallast(target, delta) {
    const cfg = CONFIG.RIG_CONTROL;
    const step = delta * cfg.BALLAST_STEP;
    const targets =
      target === 'all'
        ? this.ballastTanks
        : this.ballastTanks.filter((t) => t.id === target);

    let changed = false;
    let clamped = false;
    for (const tank of targets) {
      const next = clamp(tank.trimOffset + step, -cfg.BALLAST_MAX_TRIM, cfg.BALLAST_MAX_TRIM);
      if (Math.abs(next - tank.trimOffset) > 0.001) {
        tank.trimOffset = next;
        changed = true;
      } else {
        clamped = true;
      }

      // Emit crisp purge/flood bubble burst at matching valve emitter
      const ventId = tank.side === 'port' ? 'port-ballast-vent' : 'starboard-ballast-vent';
      const em = this.emitters.find((e) => e.id === ventId);
      if (em) {
        em.burst(delta < 0 ? 10 : 4, delta < 0 ? '#d8fbff' : '#58e8e0');
      }
      if (delta < 0) tank.ventFlash = Math.min(1, tank.ventFlash + 0.65);
    }

    if (delta < 0 && changed) {
      this._ventBurstTimer = Math.max(this._ventBurstTimer, 0.7);
    }

    const refTank = targets[0] || this.ballastTanks[0];
    return {
      changed,
      clamped,
      trim: refTank ? refTank.trimOffset : 0,
      fill: refTank ? clamp(refTank.targetFill + refTank.trimOffset, 0.12, 0.92) : 0.5,
      id: refTank ? refTank.id : 'ballast',
    };
  }

  resetBallast() {
    let hadTrim = false;
    for (const tank of this.ballastTanks) {
      if (Math.abs(tank.trimOffset) > 0.005) hadTrim = true;
      tank.trimOffset = 0;
      tank.ventFlash = Math.min(1, tank.ventFlash + 0.55);
    }
    this._ventBurstTimer = Math.max(this._ventBurstTimer, 0.8);
    for (const em of this.emitters) {
      if (em.kind === 'bubble') em.burst(6, '#c6f8ff');
    }
    return hadTrim;
  }

  adjustPodFocus(podId, delta) {
    const pod = this.chambers.find((p) => p.id === podId);
    if (!pod) return null;
    const step = delta * CONFIG.RIG_CONTROL.POD_FOCUS_STEP;
    const next = clamp(pod.focusTrim + step, -0.35, 0.35);
    const changed = Math.abs(next - pod.focusTrim) > 0.001;
    pod.focusTrim = next;
    const sparkId = pod.side === 'port' ? 'port-conduit-spark' : 'starboard-conduit-spark';
    const spark = this.emitters.find((e) => e.id === sparkId);
    if (spark && changed) spark.burst(5, pod.accentColor);
    return {
      changed,
      clamped: !changed,
      focusPct: Math.round(clamp(0.5 + pod.focusTrim / 0.7, 0, 1) * 100),
      label: pod.role === 'intake' ? 'COL-A Pod' : 'COL-B Pod',
    };
  }

  findComponentAt(worldX, worldY) {
    const cfg = CONFIG.RIG_CONTROL;
    for (const pod of this.chambers) {
      const d = Math.hypot(worldX - pod.x, worldY - pod.y);
      if (d <= cfg.POD_HIT_RADIUS) {
        return {
          id: pod.id,
          kind: 'pod',
          label: pod.role === 'intake' ? 'COL-A Intake' : 'COL-B Resonator',
        };
      }
    }
    for (const tank of this.ballastTanks) {
      const hw = tank.width * 0.5 + cfg.TANK_HIT_PAD;
      const hh = tank.height * 0.5 + cfg.TANK_HIT_PAD;
      if (
        worldX >= tank.x - hw &&
        worldX <= tank.x + hw &&
        worldY >= tank.y - hh &&
        worldY <= tank.y + hh
      ) {
        return {
          id: tank.id,
          kind: 'ballast',
          label: tank.side === 'port' ? 'Port Ballast' : 'Starboard Ballast',
        };
      }
    }
    return null;
  }

  getComponentInfo(id) {
    const pod = this.chambers.find((p) => p.id === id);
    if (pod) {
      const focusPct = Math.round(clamp(0.5 + pod.focusTrim / 0.7, 0, 1) * 100);
      return {
        id: pod.id,
        kind: 'pod',
        label: pod.role === 'intake' ? 'COL-A' : 'COL-B',
        detail: `Focus ${focusPct}% · ${pod.state}`,
      };
    }
    const tank = this.ballastTanks.find((t) => t.id === id);
    if (tank) {
      const fillPct = Math.round(clamp(tank.fill, 0, 1) * 100);
      const goalPct = Math.round(clamp(tank.goalFill, 0, 1) * 100);
      return {
        id: tank.id,
        kind: 'ballast',
        label: tank.side === 'port' ? 'Port Ballast' : 'Stbd Ballast',
        detail: `${fillPct}%/${goalPct}% · ${tank.pressureState.toUpperCase()}`,
      };
    }
    return null;
  }

  onChamberChange() {
    // Trigger crisp ballast purge bursts as the submarine dives to the next depth
    this._ventBurstTimer = 1.6;
    for (const em of this.emitters) {
      if (em.kind === 'bubble') em.burst(9, '#c6f8ff');
    }
  }

  update(dt, state, moveVector = { x: 0, y: 0 }) {
    const env = state.environment || {};
    const cfg = CONFIG.RIG_CONTROL;
    const heat = clamp(env.heat ?? 0, 0, 1);
    const pressureNorm = clamp(env.pressureNorm ?? 0.2, 0, 1);
    const total = Math.max(1, state.totalReceivers || 1);
    const lockedRatio = clamp((state.lockedReceivers || 0) / total, 0, 1);

    // Narrow trench maneuvering physics (gentle buoyancy pull from ballast + vent push)
    const haz = state.hazards || null;
    const avgTrim = this.getAverageBallastTrim();
    const buoyancyTargetY = (avgTrim / cfg.BALLAST_MAX_TRIM) * cfg.BALLAST_BUOYANCY_PULL;
    if (haz && (haz.pushX || haz.pushY)) {
      this.velX = clamp(this.velX + haz.pushX * dt, -cfg.MAX_SPEED_X, cfg.MAX_SPEED_X);
      this.velY = clamp(this.velY + haz.pushY * dt, -cfg.MAX_SPEED_Y, cfg.MAX_SPEED_Y);
    }
    if (moveVector.x !== 0) {
      this.velX = clamp(this.velX + moveVector.x * cfg.THRUST_ACCEL_X * dt, -cfg.MAX_SPEED_X, cfg.MAX_SPEED_X);
    } else {
      this.velX *= Math.exp(-cfg.WATER_DRAG * dt);
    }
    if (moveVector.y !== 0) {
      this.velY = clamp(this.velY + moveVector.y * cfg.THRUST_ACCEL_Y * dt, -cfg.MAX_SPEED_Y, cfg.MAX_SPEED_Y);
    } else {
      // Gently drift toward natural buoyancy depth equilibrium
      const pull = (buoyancyTargetY - this.offsetY) * 2.2;
      this.velY += pull * dt;
      this.velY *= Math.exp(-cfg.WATER_DRAG * dt);
    }

    this.offsetX += this.velX * dt;
    this.offsetY += this.velY * dt;

    let hitWall = false;
    const clampFlags = { left: false, right: false, top: false, bottom: false };
    if (this.offsetX <= -cfg.MAX_OFFSET_X) {
      this.offsetX = -cfg.MAX_OFFSET_X;
      if (this.velX < -10) hitWall = true;
      this.velX = Math.max(0, this.velX * -0.18);
      clampFlags.left = true;
    } else if (this.offsetX >= cfg.MAX_OFFSET_X) {
      this.offsetX = cfg.MAX_OFFSET_X;
      if (this.velX > 10) hitWall = true;
      this.velX = Math.min(0, this.velX * -0.18);
      clampFlags.right = true;
    }
    if (this.offsetY <= -cfg.MAX_OFFSET_Y) {
      this.offsetY = -cfg.MAX_OFFSET_Y;
      if (this.velY < -10) hitWall = true;
      this.velY = Math.max(0, this.velY * -0.18);
      clampFlags.top = true;
    } else if (this.offsetY >= cfg.MAX_OFFSET_Y) {
      this.offsetY = cfg.MAX_OFFSET_Y;
      if (this.velY > 10) hitWall = true;
      this.velY = Math.min(0, this.velY * -0.18);
      clampFlags.bottom = true;
    }
    this.trenchClamp = clampFlags;

    if (this._bumpCooldown > 0) this._bumpCooldown = Math.max(0, this._bumpCooldown - dt);
    let bumpedWall = false;
    if (hitWall && this._bumpCooldown <= 0) {
      this._bumpCooldown = 0.55;
      bumpedWall = true;
    }

    if (state.rigOffset) {
      state.rigOffset.x = this.offsetX;
      state.rigOffset.y = this.offsetY;
    }
    if (state.trenchClamp) {
      state.trenchClamp = clampFlags;
    }

    // Detect chamber transition & receiver lock pulses
    if (state.chamberIndex !== this._prevChamberIndex) {
      this._prevChamberIndex = state.chamberIndex;
      this.onChamberChange();
    }
    if ((state.lockedReceivers || 0) > this._prevLockedCount) {
      for (const em of this.emitters) {
        if (em.kind === 'spark') em.burst(6, state.allLocked ? '#ffcb57' : '#3ef0e4');
      }
    }
    this._prevLockedCount = state.lockedReceivers || 0;

    // Overall vehicle rig state
    if (state.allLocked) {
      this.hullState = RIG_STATES.LOCKED;
    } else if (heat > 0.62) {
      this.hullState = RIG_STATES.THERMAL;
    } else if (lockedRatio > 0) {
      this.hullState = RIG_STATES.CHARGING;
    } else {
      this.hullState = RIG_STATES.STANDBY;
    }

    // Propeller & sonar sweep kinematics respond to thrust
    const thrustMag = Math.hypot(moveVector.x, moveVector.y);
    const propSpeed = (state.allLocked ? 14 : 6.2 + heat * 4.5) + thrustMag * 12;
    this.propAngle += propSpeed * dt;
    this.sonarSweep = (this.sonarSweep + dt * 1.15) % (Math.PI * 2);

    // Determine primary emitter color for the Port intake pod
    const emitter = state.nodes?.find((n) => n.type === 'emitter');
    const emitterHex = BEAM_COLORS[emitter?.color || 'cyan']?.mid || BEAM_COLORS.cyan.mid;

    // Update Port (intake) & Starboard (resonator) collimator chamber pods
    const portState = state.allLocked
      ? RIG_STATES.LOCKED
      : heat > 0.62
        ? RIG_STATES.THERMAL
        : emitter
          ? RIG_STATES.CHARGING
          : RIG_STATES.STANDBY;
    this.chambers[0].update(dt, {
      targetEnergy: state.allLocked ? 1 : 0.62 + heat * 0.25,
      state: portState,
      accentColor: state.allLocked ? BEAM_COLORS.gold.mid : emitterHex,
      heat,
    });

    const stbdState = state.allLocked
      ? RIG_STATES.LOCKED
      : lockedRatio > 0
        ? RIG_STATES.CHARGING
        : heat > 0.68
          ? RIG_STATES.THERMAL
          : RIG_STATES.STANDBY;
    this.chambers[1].update(dt, {
      targetEnergy: state.allLocked ? 1 : lockedRatio * 0.92 + 0.08,
      state: stbdState,
      accentColor: state.allLocked
        ? BEAM_COLORS.gold.mid
        : lockedRatio > 0
          ? BEAM_COLORS.cyan.mid
          : '#4c8ca0',
      heat,
    });

    // Update ballast tanks & vent state
    if (this._ventBurstTimer > 0) {
      this._ventBurstTimer = Math.max(0, this._ventBurstTimer - dt);
    }
    const col = state.collimation || {};
    const isVenting = this._ventBurstTimer > 0 || env.thermalPhaseKey === 'surge';
    const baseFill = clamp(0.24 + pressureNorm * 0.62 - (isVenting ? 0.06 : 0), 0.16, 0.88);
    for (const tank of this.ballastTanks) {
      const isPort = tank.side === 'port';
      const pState = isPort ? col.portState || 'optimal' : col.stbdState || 'optimal';
      const pMPa = isPort ? col.portMPa ?? env.pressureMPa ?? 32 : col.stbdMPa ?? env.pressureMPa ?? 32;
      const gFill = isPort ? col.targetPortFill ?? 0.46 : col.targetStbdFill ?? 0.46;
      const tankState = isVenting
        ? RIG_STATES.VENTING
        : pState === 'over'
          ? RIG_STATES.PRESSURIZED
          : pState === 'optimal'
            ? RIG_STATES.LOCKED
            : RIG_STATES.STANDBY;
      const targetFill = clamp(baseFill + tank.trimOffset, 0.12, 0.92);
      tank.update(dt, {
        targetFill,
        state: tankState,
        venting: isVenting,
        goalFill: gFill,
        pressureState: pState,
        pressureMPa: pMPa,
      });
    }

    // Update attached particle emitters
    for (const em of this.emitters) {
      if (em.kind === 'bubble') {
        em.setState(
          isVenting ? RIG_STATES.VENTING : RIG_STATES.STANDBY,
          isVenting ? 2.4 : 0.75 + pressureNorm * 0.45
        );
      } else if (em.kind === 'wake') {
        em.setState(
          this.hullState,
          (state.allLocked ? 1.8 : 0.95 + heat * 0.55) + thrustMag * 1.4
        );
      } else {
        em.setState(
          state.allLocked ? RIG_STATES.LOCKED : lockedRatio > 0 ? RIG_STATES.CHARGING : RIG_STATES.STANDBY,
          state.allLocked ? 2.2 : lockedRatio > 0 ? 1.2 : 0.45
        );
      }
      em.update(dt, state.clock);
    }

    // Update conduit directional beam indicators
    const conduitState = state.allLocked
      ? RIG_STATES.LOCKED
      : lockedRatio > 0
        ? RIG_STATES.ALIGNED
        : RIG_STATES.CHARGING;
    this.conduitIndicators.forEach((ind, idx) => {
      const isPort = idx < 2;
      const color = state.allLocked
        ? BEAM_COLORS.gold.mid
        : isPort
          ? emitterHex
          : lockedRatio > 0
            ? BEAM_COLORS.cyan.mid
            : '#4d7c8d';
      const intensity = state.allLocked ? 1 : isPort ? 0.85 : 0.22 + lockedRatio * 0.72;
      ind.update(dt, conduitState, intensity, color, state.allLocked ? 5.2 : 2.8);
    });

    // Sync outer hull directional beam indicators to active emitter & receivers
    this._syncNodeIndicators(dt, state);

    return { bumpedWall, clampFlags };
  }

  _syncNodeIndicators(dt, state) {
    const nodes = state.nodes || [];
    const desired = [];
    const markerRadius = this.mainRadius + 30;

    for (const node of nodes) {
      if (node.type === 'emitter') {
        const angle = Math.atan2(node.y - this.centerY, node.x - this.centerX);
        desired.push({
          id: `dir-${node.id}`,
          x: this.centerX + Math.cos(angle) * markerRadius,
          y: this.centerY + Math.sin(angle) * markerRadius,
          angle: node.angle,
          color: BEAM_COLORS[node.color || 'cyan']?.mid || BEAM_COLORS.cyan.mid,
          group: 'emitter',
          state: state.allLocked ? RIG_STATES.LOCKED : RIG_STATES.ALIGNED,
          intensity: 0.92,
        });
      } else if (node.type === 'receiver') {
        const angle = Math.atan2(node.y - this.centerY, node.x - this.centerX);
        const colorKey = node.requiredColor === 'any' ? 'cyan' : node.requiredColor;
        const lit = Boolean(node.isLit || node.charge >= 0.95);
        desired.push({
          id: `dir-${node.id}`,
          x: this.centerX + Math.cos(angle) * markerRadius,
          y: this.centerY + Math.sin(angle) * markerRadius,
          angle: angle + Math.PI, // points inward toward receiver target on the hull rim
          color: BEAM_COLORS[colorKey]?.mid || BEAM_COLORS.cyan.mid,
          group: 'receiver',
          state: lit ? RIG_STATES.LOCKED : node.isWrongColor ? RIG_STATES.THERMAL : RIG_STATES.INACTIVE,
          intensity: lit ? 1 : node.isWrongColor ? 0.7 : 0.34,
        });
      }
    }

    // Reuse existing indicator instances by ID when possible to keep pulse continuity
    const prevById = new Map(this.nodeIndicators.map((i) => [i.id, i]));
    this.nodeIndicators = desired.map((cfg) => {
      const existing = prevById.get(cfg.id);
      const ind =
        existing ||
        new DirectionalBeamIndicator({
          id: cfg.id,
          x: cfg.x,
          y: cfg.y,
          angle: cfg.angle,
          color: cfg.color,
          group: cfg.group,
        });
      ind.x = cfg.x;
      ind.y = cfg.y;
      ind.angle = cfg.angle;
      ind.update(dt, cfg.state, cfg.intensity, cfg.color, cfg.state === RIG_STATES.LOCKED ? 4.8 : 2.1);
      return ind;
    });
  }
}
