/**
 * Handcrafted Nautilus Collimator chambers.
 * Coordinates live in the 1200x760 world space centered at (600, 380)
 * inside a circular glass chamber of radius 332.
 *
 * Angles are in degrees (canvas coords: 0 = right, 90 = down, 180 = left, 270 = up).
 * Mirrors & splitters reflect orthogonally at 45° and 135° tangents.
 */
export const CHAMBERS = [
  {
    id: 'trench-calibration',
    name: 'Trench Calibration',
    par: 2,
    isTutorial: true,
    collimation: { targetPortFill: 0.56, targetStbdFill: 0.56, tolerance: 0.22 },
    nodes: [
      { id: 'e1', type: 'emitter', x: 420, y: 480, angle: 0, color: 'cyan' },
      { id: 'm1', type: 'mirror', x: 720, y: 480, startAngle: 90, solvedAngle: 135, stepDeg: 45 },
      { id: 'm2', type: 'mirror', x: 720, y: 260, startAngle: 0, solvedAngle: 45, stepDeg: 45 },
      { id: 'r1', type: 'receiver', x: 480, y: 260, requiredColor: 'cyan' },
    ],
  },
  {
    id: 'thermal-instability',
    name: 'Thermal Instability',
    par: 3,
    thermalMultiplier: 1.55,
    collimation: { targetPortFill: 0.60, targetStbdFill: 0.46, tolerance: 0.19 },
    nodes: [
      { id: 'e1', type: 'emitter', x: 370, y: 380, angle: 0, color: 'cyan' },
      { id: 's1', type: 'splitter', x: 540, y: 380, startAngle: 0, solvedAngle: 45, stepDeg: 45 },
      { id: 'm1', type: 'mirror', x: 780, y: 380, startAngle: 90, solvedAngle: 135, stepDeg: 45 },
      { id: 'm2', type: 'mirror', x: 540, y: 560, startAngle: 90, solvedAngle: 135, stepDeg: 45 },
      { id: 'r1', type: 'receiver', x: 780, y: 210, requiredColor: 'cyan', apertureRadius: 12.5 },
      { id: 'r2', type: 'receiver', x: 390, y: 560, requiredColor: 'cyan', apertureRadius: 12.5 },
    ],
  },
  {
    id: 'twin-vent-passage',
    name: 'Twin Vent Passage',
    par: 4,
    thermalMultiplier: 1.85,
    forceDualVents: true,
    collimation: { targetPortFill: 0.66, targetStbdFill: 0.42, tolerance: 0.18 },
    nodes: [
      { id: 'e1', type: 'emitter', x: 350, y: 480, angle: 0, color: 'cyan' },
      { id: 'b1', type: 'blocker', x: 600, y: 360, radius: 30 },
      { id: 'b2', type: 'blocker', x: 740, y: 560, radius: 26 },
      { id: 's1', type: 'splitter', x: 470, y: 480, startAngle: 90, solvedAngle: 135, stepDeg: 45 },
      { id: 'm1', type: 'mirror', x: 470, y: 230, startAngle: 90, solvedAngle: 135, stepDeg: 45 },
      { id: 'f1', type: 'filter', x: 600, y: 230, color: 'gold' },
      { id: 'm2', type: 'mirror', x: 740, y: 230, startAngle: 0, solvedAngle: 45, stepDeg: 45 },
      { id: 'm3', type: 'mirror', x: 600, y: 480, startAngle: 0, solvedAngle: 45, stepDeg: 45 },
      { id: 'r1', type: 'receiver', x: 740, y: 410, requiredColor: 'gold', apertureRadius: 12 },
      { id: 'r2', type: 'receiver', x: 600, y: 600, requiredColor: 'cyan', apertureRadius: 12 },
    ],
  },
  {
    id: 'twin-spiral',
    name: 'Twin Spiral',
    par: 4,
    collimation: { targetPortFill: 0.46, targetStbdFill: 0.72, tolerance: 0.19 },
    nodes: [
      { id: 'e1', type: 'emitter', x: 600, y: 145, angle: 90, color: 'cyan' },
      { id: 's1', type: 'splitter', x: 600, y: 290, startAngle: 90, solvedAngle: 135, stepDeg: 45 },
      { id: 's2', type: 'splitter', x: 600, y: 430, startAngle: 0, solvedAngle: 45, stepDeg: 45 },
      { id: 'f1', type: 'filter', x: 495, y: 290, color: 'coral' },
      { id: 'm1', type: 'mirror', x: 390, y: 290, startAngle: 90, solvedAngle: 135, stepDeg: 45 },
      { id: 'f2', type: 'filter', x: 705, y: 430, color: 'gold' },
      { id: 'm2', type: 'mirror', x: 810, y: 430, startAngle: 90, solvedAngle: 135, stepDeg: 45 },
      { id: 'b1', type: 'blocker', x: 495, y: 475, radius: 24 },
      { id: 'b2', type: 'blocker', x: 710, y: 255, radius: 24 },
      { id: 'r1', type: 'receiver', x: 390, y: 490, requiredColor: 'coral' },
      { id: 'r2', type: 'receiver', x: 810, y: 260, requiredColor: 'gold' },
      { id: 'r3', type: 'receiver', x: 600, y: 585, requiredColor: 'cyan' },
    ],
  },
  {
    id: 'grand-nautilus',
    name: 'Grand Nautilus',
    par: 7,
    collimation: { targetPortFill: 0.62, targetStbdFill: 0.78, tolerance: 0.18 },
    nodes: [
      { id: 'e1', type: 'emitter', x: 345, y: 380, angle: 0, color: 'cyan' },
      { id: 's1', type: 'splitter', x: 470, y: 380, startAngle: 45, solvedAngle: 135, stepDeg: 45 },
      { id: 'f1', type: 'filter', x: 470, y: 285, color: 'gold' },
      { id: 'm1', type: 'mirror', x: 470, y: 195, startAngle: 90, solvedAngle: 135, stepDeg: 45 },
      { id: 's3', type: 'splitter', x: 620, y: 195, startAngle: 0, solvedAngle: 45, stepDeg: 45 },
      { id: 's2', type: 'splitter', x: 680, y: 380, startAngle: 135, solvedAngle: 45, stepDeg: 45 },
      { id: 'f2', type: 'filter', x: 770, y: 380, color: 'emerald' },
      { id: 'm2', type: 'mirror', x: 680, y: 560, startAngle: 90, solvedAngle: 135, stepDeg: 45 },
      { id: 'f3', type: 'filter', x: 560, y: 560, color: 'coral' },
      { id: 'b1', type: 'blocker', x: 385, y: 245, radius: 22 },
      { id: 'b2', type: 'blocker', x: 805, y: 505, radius: 22 },
      { id: 'r1', type: 'receiver', x: 750, y: 195, requiredColor: 'gold' },
      { id: 'r2', type: 'receiver', x: 620, y: 300, requiredColor: 'gold' },
      { id: 'r3', type: 'receiver', x: 860, y: 380, requiredColor: 'emerald' },
      { id: 'r4', type: 'receiver', x: 425, y: 560, requiredColor: 'coral' },
    ],
  },
];
