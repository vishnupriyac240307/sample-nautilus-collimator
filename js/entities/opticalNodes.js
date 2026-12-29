import { CONFIG } from '../core/config.js';
import { degToRad } from '../engine/math.js';

/**
 * Factory helpers for constructing runtime optical node instances
 * from clean declarative chamber definitions.
 */
export function instantiateChamberNodes(definitions) {
  return definitions.map((def) => {
    const startAngle = degToRad(def.startAngle ?? def.angle ?? 0);
    const solvedAngle = def.solvedAngle !== undefined ? degToRad(def.solvedAngle) : startAngle;

    const base = {
      id: def.id,
      type: def.type,
      x: def.x,
      y: def.y,
      angle: startAngle,
      targetAngle: startAngle,
      solvedAngle,
      stepDeg: def.stepDeg ?? 45,
      rotatable: def.rotatable ?? (def.type === 'mirror' || def.type === 'splitter'),
      color: def.color ?? 'cyan',
      requiredColor: def.requiredColor ?? 'any',
      halfLength: def.halfLength ?? 34,
      radius: def.radius ?? getDefaultRadius(def.type),
      apertureRadius:
        def.type === 'receiver'
          ? def.apertureRadius ?? CONFIG.COLLIMATION.APERTURE_RADIUS_PX
          : undefined,

      // Live visual feedback state
      charge: 0,
      isLit: false,
      isWrongColor: false,
      isActive: false,
      pulsePhase: Math.random() * Math.PI * 2,
      justRotated: 0,
    };

    return base;
  });
}

function getDefaultRadius(type) {
  switch (type) {
    case 'emitter':
      return 26;
    case 'receiver':
      return 25;
    case 'filter':
      return 22;
    case 'blocker':
      return 24;
    default:
      return 34;
  }
}

export function isRotatableNode(node) {
  return Boolean(node && node.rotatable);
}
