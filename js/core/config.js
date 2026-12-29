/**
 * Shared game configuration and optical constants.
 * All chamber geometry operates in the logical WORLD space
 * and scales cleanly onto any DPR-aware responsive canvas.
 */
export const CONFIG = Object.freeze({
  WORLD_WIDTH: 1200,
  WORLD_HEIGHT: 760,
  CHAMBER_RADIUS: 332,
  CHAMBER_CENTER_X: 600,
  CHAMBER_CENTER_Y: 380,

  // Main loop safety bounds
  MAX_DELTA_SECONDS: 0.05,

  // Raycaster limits
  MAX_RAY_BOUNCES: 24,
  MAX_RAYS: 36,
  RAY_EPSILON: 0.75,
  MAX_RAY_LENGTH: 1400,

  // Optic interaction
  NODE_HIT_RADIUS: 42,
  ROTATION_SPEED: 14, // exponential smoothing factor (rad/s feel)
  RECEIVER_CHARGE_RATE: 1.55, // fills in ~0.65s when locked
  RECEIVER_DECAY_RATE: 2.2,
  COMPLETE_DELAY_SECONDS: 0.9,

  // Ambient FX
  AMBIENT_PARTICLE_COUNT: 52,
  MAX_SPARK_PARTICLES: 120,

  // Abyssal trench environment & thermal cycle
  ENVIRONMENT: Object.freeze({
    THERMAL_CYCLE_SECONDS: 34,
    TEMP_MIN_C: 1.8,
    TEMP_MAX_C: 14.2,
    CHAMBER_DEPTHS_METERS: Object.freeze([3200, 4100, 5000, 5900, 6800, 7800]),
    MARINE_SNOW_COUNT: 72,
    MAX_PLUME_PARTICLES: 46,
    MAX_EMBER_PARTICLES: 34,
    MAX_BUBBLE_PARTICLES: 28,
  }),

  // Rig maneuvering & narrow trench boundary constraints (logical world units)
  RIG_CONTROL: Object.freeze({
    MAX_OFFSET_X: 52,
    MAX_OFFSET_Y: 28,
    THRUST_ACCEL_X: 280,
    THRUST_ACCEL_Y: 210,
    MAX_SPEED_X: 118,
    MAX_SPEED_Y: 84,
    WATER_DRAG: 5.2,
    BALLAST_STEP: 0.08,
    BALLAST_MAX_TRIM: 0.42,
    BALLAST_BUOYANCY_PULL: 26, // max resting vertical shift from ballast trim
    POD_FOCUS_STEP: 0.15,
    POD_HIT_RADIUS: 62,
    TANK_HIT_PAD: 10,
  }),

  // Core chamber ballast collimation & beam-width limits
  COLLIMATION: Object.freeze({
    MIN_BEAM_WIDTH: 2.2,
    MAX_BEAM_WIDTH: 14.8,
    MIN_BLOOM_WIDTH: 13,
    MAX_BLOOM_WIDTH: 44,
    LOCK_QUALITY_THRESHOLD: 0.62,
    CHAMBER_OPTIMAL_BAND: 0.08,
    DEFOCUSED_CHARGE_CAP: 0.68,
    // Multi-ray parallel bundle parameters
    BUNDLE_RAY_COUNT: 5,
    MAX_DIVERGENCE_DEG: 7.5, // full half-angle fan when completely defocused
    PARALLEL_OFFSET_PX: 5.5, // tight parallel spacing when razor-collimated
    SCATTER_OFFSET_PX: 11.5, // wider launch offset when defocused
    APERTURE_RADIUS_PX: 15,  // target receiver collimator slit radius
  }),

  // Traveling directional beam photon particles
  BEAM_PARTICLES: Object.freeze({
    MAX_COUNT: 96,
    BASE_SPEED: 220,
    FOCUS_SPEED_BONUS: 150,
    BASE_SPAWN_RATE: 24,
    MAX_SPAWN_RATE: 56,
  }),

  // Dynamic abyssal hazards (thermal expansion, unstable vents, pressure zones)
  HAZARDS: Object.freeze({
    MAX_CHAMBER_SCALE_DELTA: 0.024, // +/-2.4% brass housing thermal breathing
    THERMAL_TARGET_SHIFT: 0.045,
    ZONE_TARGET_SHIFT: 0.035,
    VENT_TARGET_SHIFT: 0.055,
    VENT_INITIAL_DELAY: 11.5,
    VENT_CALM_SECONDS: 14.0,
    VENT_TELEGRAPH_SECONDS: 2.8,
    VENT_ERUPTION_SECONDS: 3.2,
    VENT_RECOVERY_SECONDS: 2.0,
    VENT_PUSH_FORCE: 62,
    PRESSURE_ZONE_PERIOD_SECONDS: 42,
    MAX_DEPTH_ZONE_SHIFT_METERS: 420,
  }),

  // Collision detection & interaction consequence tuning
  COLLISIONS: Object.freeze({
    MAX_HULL_INTEGRITY: 100,
    WALL_IMPACT_DAMAGE: 4.5,
    MISMATCH_DAMAGE_RATE: 6.5, // per second per mismatched aperture
    PRESSURE_BUILD_RATE: 0.24,
    PRESSURE_DECAY_RATE: 0.34,
    PRESSURE_DAMAGE_RATE: 8.0,
    EMERGENCY_PURGE_THRESHOLD: 0.92,
    VENT_PLUME_DAMAGE_RATE: 12.0,
    DEPTH_CRUSH_DAMAGE_RATE: 10.5,
    HULL_RECOVERY_RATE: 3.5,
  }),
});

export const BEAM_COLORS = Object.freeze({
  cyan: {
    name: 'cyan',
    core: '#e8fffd',
    mid: '#3ef0e4',
    glow: 'rgba(62, 240, 228, 0.45)',
    hex: '#3ef0e4',
  },
  gold: {
    name: 'gold',
    core: '#fff9e6',
    mid: '#ffcb57',
    glow: 'rgba(255, 203, 87, 0.45)',
    hex: '#ffcb57',
  },
  coral: {
    name: 'coral',
    core: '#ffeef3',
    mid: '#ff5e8c',
    glow: 'rgba(255, 94, 140, 0.45)',
    hex: '#ff5e8c',
  },
  emerald: {
    name: 'emerald',
    core: '#ebfff4',
    mid: '#52f59f',
    glow: 'rgba(82, 245, 159, 0.45)',
    hex: '#52f59f',
  },
});

export const ROMAN_NUMERALS = Object.freeze(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']);
