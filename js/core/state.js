/**
 * Central game state factory.
 * Keeps simulation state explicit, inspectable, and easy to reset.
 */
export const GAME_PHASES = Object.freeze({
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  COMPLETING: 'completing', // golden lock-in animation before overlay
  LEVEL_COMPLETE: 'level_complete',
  GAME_OVER: 'game_over',
  VICTORY: 'victory',
});

export function createInitialState(chamberCount) {
  return {
    phase: GAME_PHASES.MENU,
    clock: 0, // continuous animation clock (runs in menu too)

    // Active chamber data
    chamberIndex: 0,
    chamberName: '',
    chamberCount,
    parMoves: 0,
    moves: 0,
    elapsedTime: 0,
    completeTimer: 0,
    hintActive: false,

    // Live optical entities & raycast results
    nodes: [],
    rays: [],
    bundleRays: [],
    hitPoints: [],
    apertureReports: {},
    beamMetrics: {
      divergenceDeg: 0,
      parallelism: 1,
      capturedRays: 0,
      expectedRays: 5,
      alignedApertures: 0,
      totalApertures: 0,
    },
    lockedReceivers: 0,
    totalReceivers: 0,
    allLocked: false,

    // Interaction state
    hoveredNodeId: null,
    selectedNodeId: null,
    hoveredComponent: null, // { id, kind, label }
    selectedComponent: null, // { id, kind, label, detail }
    controlFeedback: '',
    controlFeedbackTimer: 0,
    controlFeedbackTone: 'info', // 'info' | 'warn' | 'lock'
    pointerWorld: { x: 600, y: 380, inside: false },

    // Rig maneuvering offset & trench boundary warnings
    rigOffset: { x: 0, y: 0 },
    trenchClamp: { left: false, right: false, top: false, bottom: false },

    // Screen-shake impulse for resonance lock
    shakeIntensity: 0,
    resonanceFlash: 0,

    // Live abyssal trench telemetry (driven by AbyssalEnvironment)
    environment: {
      cyclePhase: 0.14,
      heat: 0,
      ventActivity: 0.32,
      depthMeters: 3200,
      pressureMPa: 32.3,
      pressureBar: 323,
      pressureNorm: 0.15,
      tempC: 2.1,
      tempNorm: 0.02,
      thermalPhase: 'Frigid Drift',
      thermalPhaseKey: 'cold',
    },

    // Live dual-chamber ballast collimation state (driven by collimator.js)
    collimation: {
      portFill: 0.45,
      stbdFill: 0.45,
      targetPortFill: 0.46,
      targetStbdFill: 0.46,
      portMPa: 31.4,
      stbdMPa: 31.4,
      pressureDiffMPa: 0,
      portDelta: 0,
      stbdDelta: 0,
      portState: 'optimal',
      stbdState: 'optimal',
      pressureState: 'optimal',
      quality: 0.9,
      beamWidthPx: 3.2,
      bloomWidthPx: 16,
      coreWidthPx: 2.0,
      scatterAlpha: 0.03,
      wobbleAmp: 0,
      beamState: 'collimated',
      canLock: true,
      chargeMultiplier: 1.2,
      tolerance: 0.24,
    },

    // Live dynamic abyssal hazards state (driven by AbyssalHazardSystem)
    hazards: {
      chamberScale: 1,
      thermalStrain: 0,
      thermalState: 'nominal',
      portTargetShift: 0,
      stbdTargetShift: 0,
      wobbleBonus: 0,
      divergenceBonusDeg: 0,
      pushX: 0,
      pushY: 0,
      ventPhase: 'quiet',
      ventSide: 'left',
      ventIntensity: 0,
      ventCountdown: 0,
      depthOffsetMeters: 0,
      pressureZoneKey: 'nominal',
      pressureZoneLabel: 'Nominal',
      activeAlert: '',
      alertTone: 'none',
    },

    // Live collision & hull integrity state (driven by CollisionSystem)
    hullIntegrity: 100,
    pressureExposure: 0,
    activeContacts: [],

    // Campaign progression (persisted in memory + localStorage if available)
    progress: createEmptyProgress(chamberCount),

    // Settings
    audioMuted: false,
  };
}

function createEmptyProgress(count) {
  return {
    unlockedIndex: 0, // Level 1 (index 0) is always unlocked
    bestStars: Array(count).fill(0),
    bestScores: Array(count).fill(0),
    bestRatings: Array(count).fill(null),
    bestMoves: Array(count).fill(null),
    bestTimes: Array(count).fill(null),
    achievements: [],
  };
}

export function isLevelUnlocked(progress, index) {
  if (index <= 0) return true;
  if (!progress) return false;
  if (typeof progress.unlockedIndex === 'number' && index <= progress.unlockedIndex) {
    return true;
  }
  return (progress.bestStars?.[index - 1] || 0) > 0;
}

export function getHighestUnlockedIndex(progress, count) {
  let highest = 0;
  for (let i = 1; i < count; i++) {
    if (isLevelUnlocked(progress, i)) highest = i;
    else break;
  }
  return highest;
}

export function unlockNextLevel(progress, completedIndex, count) {
  const next = Math.min(count - 1, completedIndex + 1);
  if (typeof progress.unlockedIndex !== 'number' || next > progress.unlockedIndex) {
    progress.unlockedIndex = next;
  }
  return progress.unlockedIndex;
}

export function loadProgress(count, storageKey = 'nautilus_collimator_progress_v1') {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return createEmptyProgress(count);
    const parsed = JSON.parse(raw);
    const bestStars = Array.from({ length: count }, (_, i) => Number(parsed.bestStars?.[i]) || 0);
    const bestScores = Array.from({ length: count }, (_, i) => Number(parsed.bestScores?.[i]) || 0);
    const bestRatings = Array.from({ length: count }, (_, i) => parsed.bestRatings?.[i] || null);
    const bestMoves = Array.from({ length: count }, (_, i) => {
      const value = parsed.bestMoves?.[i];
      return typeof value === 'number' ? value : null;
    });
    const bestTimes = Array.from({ length: count }, (_, i) => {
      const value = parsed.bestTimes?.[i];
      return typeof value === 'number' ? value : null;
    });
    const achievements = Array.isArray(parsed.achievements)
      ? Array.from(new Set(parsed.achievements.map(String)))
      : [];
    // Derive highest unlocked sequentially from completions + persisted unlockedIndex
    let derivedUnlocked = 0;
    for (let i = 1; i < count; i++) {
      if (bestStars[i - 1] > 0) derivedUnlocked = i;
      else break;
    }
    const storedUnlocked = Number.isFinite(Number(parsed.unlockedIndex))
      ? Math.max(0, Math.min(count - 1, Math.floor(Number(parsed.unlockedIndex))))
      : 0;
    const unlockedIndex = Math.max(derivedUnlocked, storedUnlocked);
    return { unlockedIndex, bestStars, bestScores, bestRatings, bestMoves, bestTimes, achievements };
  } catch {
    return createEmptyProgress(count);
  }
}

export function saveProgress(progress, storageKey = 'nautilus_collimator_progress_v1') {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(progress));
  } catch {
    // Ignore storage errors (private mode / restricted context)
  }
}

export function computeStars(moves, par) {
  if (moves <= par) return 3;
  if (moves <= par + 2) return 2;
  return 1;
}
