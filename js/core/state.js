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
    hitPoints: [],
    lockedReceivers: 0,
    totalReceivers: 0,
    allLocked: false,

    // Interaction state
    hoveredNodeId: null,
    selectedNodeId: null,
    pointerWorld: { x: 600, y: 380, inside: false },

    // Screen-shake impulse for resonance lock
    shakeIntensity: 0,
    resonanceFlash: 0,

    // Campaign progression (persisted in memory + localStorage if available)
    progress: createEmptyProgress(chamberCount),

    // Settings
    audioMuted: false,
  };
}

function createEmptyProgress(count) {
  return {
    bestStars: Array(count).fill(0),
    bestMoves: Array(count).fill(null),
    bestTimes: Array(count).fill(null),
  };
}

export function loadProgress(count, storageKey = 'nautilus_collimator_progress_v1') {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return createEmptyProgress(count);
    const parsed = JSON.parse(raw);
    const bestStars = Array.from({ length: count }, (_, i) => Number(parsed.bestStars?.[i]) || 0);
    const bestMoves = Array.from({ length: count }, (_, i) => {
      const value = parsed.bestMoves?.[i];
      return typeof value === 'number' ? value : null;
    });
    const bestTimes = Array.from({ length: count }, (_, i) => {
      const value = parsed.bestTimes?.[i];
      return typeof value === 'number' ? value : null;
    });
    return { bestStars, bestMoves, bestTimes };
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
