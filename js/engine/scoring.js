import { clamp } from './math.js';

/**
 * Pure scoring, performance rating, and achievement reward calculator.
 */
export const ACHIEVEMENTS = Object.freeze([
  { id: 'first_lock', title: 'First Calibration', desc: 'Complete Level 1' },
  { id: 'laser_focus', title: 'Laser Parallel', desc: 'Finish with ≥98% beam parallelism' },
  { id: 'iron_hull', title: 'Iron Hull', desc: 'Finish with 100% hull integrity' },
  { id: 'par_master', title: 'Precision Engineer', desc: 'Finish at or under par moves' },
  { id: 'abyssal_master', title: 'Abyssal Master', desc: 'Complete Crushing Abyss' },
]);

export function computeChamberScore({
  chamberIndex = 0,
  moves = 0,
  par = 2,
  elapsedTime = 0,
  hullIntegrity = 100,
  parallelism = 1,
  alignedApertures = 1,
  totalApertures = 1,
}) {
  const safePar = Math.max(1, par);
  const parTime = 20 + safePar * 12;

  // 1. Beam alignment accuracy (0..400)
  const accuracyPoints = Math.round(clamp(parallelism, 0, 1) * 400);

  // 2. Calibration efficiency (0..300)
  const extraMoves = Math.max(0, moves - safePar);
  const efficiencyPoints = Math.round(clamp(1 - extraMoves * 0.16, 0.2, 1) * 300);

  // 3. Completion time bonus (0..200)
  const overTimeRatio = Math.max(0, elapsedTime - parTime) / Math.max(30, parTime);
  const timePoints = Math.round(clamp(1 - overTimeRatio * 0.65, 0.2, 1) * 200);

  // 4. Remaining vehicle integrity (0..200)
  const integrityPoints = Math.round(clamp(hullIntegrity / 100, 0, 1) * 200);

  // 5. Successful aperture targeting (+100 per aligned aperture)
  const aperturePoints = Math.max(0, Math.min(totalApertures, alignedApertures)) * 100;

  const total = accuracyPoints + efficiencyPoints + timePoints + integrityPoints + aperturePoints;
  const maxPossible = 1100 + Math.max(1, totalApertures) * 100;
  const ratio = total / maxPossible;

  let rating = 'C';
  if (ratio >= 0.88) rating = 'S';
  else if (ratio >= 0.72) rating = 'A';
  else if (ratio >= 0.55) rating = 'B';

  const unlockedAchievements = [];
  if (chamberIndex === 0) unlockedAchievements.push('first_lock');
  if (parallelism >= 0.98) unlockedAchievements.push('laser_focus');
  if (hullIntegrity >= 99.9) unlockedAchievements.push('iron_hull');
  if (moves <= safePar) unlockedAchievements.push('par_master');
  if (chamberIndex === 3) unlockedAchievements.push('abyssal_master');

  return {
    total,
    maxPossible,
    rating,
    breakdown: {
      accuracyPoints,
      efficiencyPoints,
      timePoints,
      integrityPoints,
      aperturePoints,
    },
    unlockedAchievements,
  };
}
