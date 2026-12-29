import { clamp } from './math.js';

/**
 * Pure chamber-ballast collimation physics engine.
 * Translates dual ballast tank fill levels (Port / COL-A and Starboard / COL-B),
 * ambient hydrostatic depth pressure, thermal drift, and pod focus trim into
 * real-time beam width, scatter, wobble, pressure states, and receiver lock rate.
 */

export const COLLIMATION_STATES = Object.freeze({
  COLLIMATED: 'collimated',
  CONVERGING: 'converging',
  SCATTERED: 'scattered',
  IMBALANCED: 'imbalanced',
});

export const CHAMBER_PRESSURE_STATES = Object.freeze({
  UNDER: 'under',
  OPTIMAL: 'optimal',
  OVER: 'over',
});

/**
 * Compute physical pressure reading (MPa) inside a connected ballast chamber
 * relative to ambient trench hydrostatic pressure.
 */
export function computeChamberPressureMPa(fill, ambientMPa) {
  const safeFill = clamp(fill, 0, 1);
  const safeAmbient = Math.max(1, ambientMPa);
  return safeAmbient * (0.72 + safeFill * 0.56);
}

/**
 * Classify a single chamber's pressure deviation against its target fill.
 */
export function classifyChamberPressure(fill, targetFill, optimalBand = 0.085) {
  const delta = fill - targetFill;
  if (Math.abs(delta) <= optimalBand) {
    return { state: CHAMBER_PRESSURE_STATES.OPTIMAL, delta };
  }
  return {
    state: delta < 0 ? CHAMBER_PRESSURE_STATES.UNDER : CHAMBER_PRESSURE_STATES.OVER,
    delta,
  };
}

/**
 * Functional beam-width & alignment calculation across both connected chambers.
 *
 * @param {object} params
 * @param {number} params.portFill         Port ballast fill [0..1]
 * @param {number} params.stbdFill         Starboard ballast fill [0..1]
 * @param {number} params.targetPortFill   Target optimal Port fill [0..1]
 * @param {number} params.targetStbdFill   Target optimal Starboard fill [0..1]
 * @param {number} params.ambientMPa       Ambient trench hydrostatic pressure (MPa)
 * @param {number} [params.heat=0]         Thermal cycle heat [0..1] (mildly widens defocused beams)
 * @param {number} [params.podFocusAvg=0]  Average pod focus trim [-0.35..0.35]
 * @param {number} [params.tolerance=0.22] Allowable combined error for collimation lock
 * @param {object} [params.limits]         Width limits from CONFIG.COLLIMATION
 */
export function computeBeamCollimation({
  portFill = 0.5,
  stbdFill = 0.5,
  targetPortFill = 0.5,
  targetStbdFill = 0.5,
  ambientMPa = 32.3,
  heat = 0,
  podFocusAvg = 0,
  tolerance = 0.22,
  limits = {},
  hazards = null,
}) {
  const minBeamWidth = limits.MIN_BEAM_WIDTH ?? 2.2;
  const maxBeamWidth = limits.MAX_BEAM_WIDTH ?? 14.8;
  const minBloomWidth = limits.MIN_BLOOM_WIDTH ?? 13;
  const maxBloomWidth = limits.MAX_BLOOM_WIDTH ?? 44;
  const lockQualityThreshold = limits.LOCK_QUALITY_THRESHOLD ?? 0.62;
  const optimalBand = limits.CHAMBER_OPTIMAL_BAND ?? 0.08;

  const pFill = clamp(portFill, 0, 1);
  const sFill = clamp(stbdFill, 0, 1);
  // Dynamic thermal expansion/contraction, depth zone & unstable vent calibration shift
  const portShift = hazards?.portTargetShift ?? 0;
  const stbdShift = hazards?.stbdTargetShift ?? 0;
  const tpFill = clamp(targetPortFill + portShift, 0.14, 0.9);
  const tsFill = clamp(targetStbdFill + stbdShift, 0.14, 0.9);

  const portMPa = computeChamberPressureMPa(pFill, ambientMPa);
  const stbdMPa = computeChamberPressureMPa(sFill, ambientMPa);
  const pressureDiffMPa = Math.abs(portMPa - stbdMPa);

  const portCheck = classifyChamberPressure(pFill, tpFill, optimalBand);
  const stbdCheck = classifyChamberPressure(sFill, tsFill, optimalBand);

  // Target differential between chambers (0 for symmetric chambers, non-zero for skewed chambers)
  const targetDiff = Math.abs(tpFill - tsFill);
  const actualDiff = Math.abs(pFill - sFill);
  const diffError = Math.abs(actualDiff - targetDiff);

  // Combined weighted error: per-chamber deviation + relative balance error
  const rmsError = Math.hypot(portCheck.delta, stbdCheck.delta) / Math.SQRT2;
  const thermalSpread = clamp(heat, 0, 1) * 0.04;
  const rawError = rmsError * 0.78 + diffError * 0.42 + thermalSpread;

  // Normalize against chamber tolerance so 0 = razor-locked, 1 = wide scatter
  const effectiveTol = Math.max(0.08, tolerance);
  const normError = clamp(rawError / (effectiveTol * 1.65), 0, 1);

  // Fine pod focus trim provides up to +/-12% tightening bonus
  const focusBonus = clamp(podFocusAvg * 0.34, -0.1, 0.12);
  const quality = clamp(1 - normError + focusBonus * (1 - normError * 0.5), 0, 1);
  const spread = 1 - quality;

  // Non-linear width curve makes near-optimal alignment snap tightly into focus
  const widthCurve = Math.pow(spread, 1.18);
  const beamWidthPx = Number((minBeamWidth + widthCurve * (maxBeamWidth - minBeamWidth)).toFixed(2));
  const bloomWidthPx = Number((minBloomWidth + widthCurve * (maxBloomWidth - minBloomWidth)).toFixed(2));
  const coreWidthPx = Number((1.7 + Math.pow(spread, 1.35) * 3.8).toFixed(2));
  const scatterAlpha = clamp(Math.pow(spread, 1.25) * 0.46, 0, 0.46);
  const hazardWobble = hazards?.wobbleBonus ?? 0;
  const wobbleAmp = clamp(diffError * 5.2 + heat * 0.35 * spread + hazardWobble, 0, 3.8);

  // Determine overall beam alignment state
  let beamState = COLLIMATION_STATES.SCATTERED;
  if (quality >= 0.84) {
    beamState = COLLIMATION_STATES.COLLIMATED;
  } else if (diffError > 0.19 && rmsError > 0.09) {
    beamState = COLLIMATION_STATES.IMBALANCED;
  } else if (quality >= lockQualityThreshold) {
    beamState = COLLIMATION_STATES.CONVERGING;
  }

  // Allow locking once beam is reasonably focused; tighter focus accelerates lock speed
  const canLock = quality >= lockQualityThreshold;
  const chargeMultiplier = canLock
    ? 0.82 + ((quality - lockQualityThreshold) / Math.max(0.05, 1 - lockQualityThreshold)) * 0.65
    : 0.25 + (quality / Math.max(0.05, lockQualityThreshold)) * 0.45;

  // Overall composite pressure state label
  let pressureState = 'balanced';
  if (
    portCheck.state === CHAMBER_PRESSURE_STATES.OPTIMAL &&
    stbdCheck.state === CHAMBER_PRESSURE_STATES.OPTIMAL
  ) {
    pressureState = 'optimal';
  } else if (portCheck.state === CHAMBER_PRESSURE_STATES.OVER && stbdCheck.state === CHAMBER_PRESSURE_STATES.OVER) {
    pressureState = 'over';
  } else if (portCheck.state === CHAMBER_PRESSURE_STATES.UNDER && stbdCheck.state === CHAMBER_PRESSURE_STATES.UNDER) {
    pressureState = 'under';
  } else if (diffError > 0.14) {
    pressureState = 'skewed';
  }

  return {
    portFill: pFill,
    stbdFill: sFill,
    targetPortFill: tpFill,
    targetStbdFill: tsFill,
    portMPa,
    stbdMPa,
    pressureDiffMPa,
    portDelta: portCheck.delta,
    stbdDelta: stbdCheck.delta,
    portState: portCheck.state,
    stbdState: stbdCheck.state,
    pressureState,
    diffError,
    rmsError,
    quality,
    beamWidthPx,
    bloomWidthPx,
    coreWidthPx,
    scatterAlpha,
    wobbleAmp,
    beamState,
    canLock,
    chargeMultiplier,
    tolerance: effectiveTol,
  };
}
