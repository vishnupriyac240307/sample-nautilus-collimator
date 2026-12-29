import { CONFIG } from '../core/config.js';
import {
  intersectRayCircle,
  intersectRaySegment,
  reflectRay,
} from './math.js';

/**
 * Pure optical raycaster for the Nautilus Collimator chamber.
 * Traces coherent beams from emitters through mirrors, splitters,
 * chromatic filters, blockers, receivers, and the circular outer shell.
 *
 * Uses each node's active `angle` (smoothly animated visual angle or exact target angle)
 * so the beam tracks rotations fluidly in real time.
 */
export function traceOpticalSystem(nodes, options = {}) {
  const maxBounces = options.maxBounces ?? CONFIG.MAX_RAY_BOUNCES;
  const maxRays = options.maxRays ?? CONFIG.MAX_RAYS;
  const epsilon = options.epsilon ?? CONFIG.RAY_EPSILON;
  const cx = options.chamberX ?? CONFIG.CHAMBER_CENTER_X;
  const cy = options.chamberY ?? CONFIG.CHAMBER_CENTER_Y;
  const chamberRadius = options.chamberRadius ?? CONFIG.CHAMBER_RADIUS;
  const useTargetAngle = Boolean(options.useTargetAngle);

  // Clear per-frame lit markers
  const litReceiverIds = new Set();
  const wrongColorReceiverIds = new Set();
  const activeNodeIds = new Set();

  const rays = [];
  const hitPoints = [];
  const queue = [];

  for (const node of nodes) {
    if (node.type === 'emitter') {
      const a = useTargetAngle ? node.targetAngle : node.angle;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const startOffset = node.radius + 2;
      queue.push({
        ox: node.x + dx * startOffset,
        oy: node.y + dy * startOffset,
        dx,
        dy,
        color: node.color || 'cyan',
        depth: 0,
        lastNodeId: node.id,
      });
      activeNodeIds.add(node.id);
    }
  }

  let rayCount = 0;

  while (queue.length > 0 && rayCount < maxRays) {
    const ray = queue.shift();
    rayCount += 1;

    if (ray.depth > maxBounces) continue;

    let closestHit = null;
    let closestNode = null;

    // 1. Intersect against all optical nodes in chamber
    for (const node of nodes) {
      let hit = null;
      const a = useTargetAngle ? node.targetAngle : node.angle;

      if (node.type === 'mirror' || node.type === 'splitter') {
        const half = node.halfLength || 34;
        const tx = Math.cos(a) * half;
        const ty = Math.sin(a) * half;
        hit = intersectRaySegment(
          ray.ox,
          ray.oy,
          ray.dx,
          ray.dy,
          node.x - tx,
          node.y - ty,
          node.x + tx,
          node.y + ty,
          epsilon
        );
        // Prevent immediate self-re-hit on splitters/mirrors at spawn point
        if (hit && node.id === ray.lastNodeId && hit.t < 4) {
          hit = null;
        }
      } else if (node.type === 'filter') {
        // Intersect perpendicular chord at node center so color shifts cleanly inside lens
        hit = intersectRayCircle(
          ray.ox,
          ray.oy,
          ray.dx,
          ray.dy,
          node.x,
          node.y,
          node.radius || 22,
          epsilon
        );
        if (hit && node.id === ray.lastNodeId && hit.t < node.radius * 2 + 4) {
          hit = null;
        }
      } else if (node.type === 'receiver' || node.type === 'blocker' || node.type === 'emitter') {
        if (node.id === ray.lastNodeId) continue;
        hit = intersectRayCircle(
          ray.ox,
          ray.oy,
          ray.dx,
          ray.dy,
          node.x,
          node.y,
          node.radius || 24,
          epsilon
        );
      }

      if (hit && (!closestHit || hit.t < closestHit.t)) {
        closestHit = hit;
        closestNode = node;
      }
    }

    // 2. Intersect against outer circular Nautilus chamber wall
    const wallHit = intersectRayCircle(
      ray.ox,
      ray.oy,
      ray.dx,
      ray.dy,
      cx,
      cy,
      chamberRadius,
      epsilon
    );

    if (wallHit && (!closestHit || wallHit.t < closestHit.t)) {
      closestHit = wallHit;
      closestNode = null;
    }

    if (!closestHit) {
      // Fallback safeguard: cap at max ray length
      rays.push({
        x1: ray.ox,
        y1: ray.oy,
        x2: ray.ox + ray.dx * CONFIG.MAX_RAY_LENGTH,
        y2: ray.oy + ray.dy * CONFIG.MAX_RAY_LENGTH,
        color: ray.color,
        depth: ray.depth,
      });
      continue;
    }

    rays.push({
      x1: ray.ox,
      y1: ray.oy,
      x2: closestHit.x,
      y2: closestHit.y,
      color: ray.color,
      depth: ray.depth,
    });

    if (!closestNode) {
      hitPoints.push({
        x: closestHit.x,
        y: closestHit.y,
        color: ray.color,
        kind: 'wall',
      });
      continue;
    }

    activeNodeIds.add(closestNode.id);

    if (closestNode.type === 'mirror') {
      const reflected = reflectRay(ray.dx, ray.dy, closestHit.nx, closestHit.ny);
      hitPoints.push({
        x: closestHit.x,
        y: closestHit.y,
        color: ray.color,
        kind: 'reflect',
      });
      queue.push({
        ox: closestHit.x + reflected.x * epsilon * 2,
        oy: closestHit.y + reflected.y * epsilon * 2,
        dx: reflected.x,
        dy: reflected.y,
        color: ray.color,
        depth: ray.depth + 1,
        lastNodeId: closestNode.id,
      });
    } else if (closestNode.type === 'splitter') {
      const reflected = reflectRay(ray.dx, ray.dy, closestHit.nx, closestHit.ny);
      hitPoints.push({
        x: closestHit.x,
        y: closestHit.y,
        color: ray.color,
        kind: 'split',
      });
      // Reflected branch
      queue.push({
        ox: closestHit.x + reflected.x * epsilon * 2,
        oy: closestHit.y + reflected.y * epsilon * 2,
        dx: reflected.x,
        dy: reflected.y,
        color: ray.color,
        depth: ray.depth + 1,
        lastNodeId: closestNode.id,
      });
      // Transmitted branch
      queue.push({
        ox: closestHit.x + ray.dx * epsilon * 2.5,
        oy: closestHit.y + ray.dy * epsilon * 2.5,
        dx: ray.dx,
        dy: ray.dy,
        color: ray.color,
        depth: ray.depth + 1,
        lastNodeId: closestNode.id,
      });
    } else if (closestNode.type === 'filter') {
      // Shift color and emerge from the far side of the prism circle
      const exitHit = intersectRayCircle(
        closestHit.x + ray.dx * 0.5,
        closestHit.y + ray.dy * 0.5,
        ray.dx,
        ray.dy,
        closestNode.x,
        closestNode.y,
        closestNode.radius || 22,
        0.1
      );
      const exitX = exitHit ? exitHit.x : closestNode.x + ray.dx * (closestNode.radius || 22);
      const exitY = exitHit ? exitHit.y : closestNode.y + ray.dy * (closestNode.radius || 22);
      const newColor = closestNode.color || ray.color;

      // Internal tinted segment inside filter lens
      rays.push({
        x1: closestHit.x,
        y1: closestHit.y,
        x2: exitX,
        y2: exitY,
        color: newColor,
        depth: ray.depth,
      });

      hitPoints.push({
        x: closestNode.x,
        y: closestNode.y,
        color: newColor,
        kind: 'filter',
      });

      queue.push({
        ox: exitX + ray.dx * epsilon * 1.5,
        oy: exitY + ray.dy * epsilon * 1.5,
        dx: ray.dx,
        dy: ray.dy,
        color: newColor,
        depth: ray.depth + 1,
        lastNodeId: closestNode.id,
      });
    } else if (closestNode.type === 'receiver') {
      const matches =
        closestNode.requiredColor === 'any' || closestNode.requiredColor === ray.color;
      if (matches) {
        litReceiverIds.add(closestNode.id);
      } else {
        wrongColorReceiverIds.add(closestNode.id);
      }
      hitPoints.push({
        x: closestHit.x,
        y: closestHit.y,
        color: ray.color,
        kind: matches ? 'receiver' : 'mismatch',
      });
    } else {
      // Blocker or emitter housing absorbs beam
      hitPoints.push({
        x: closestHit.x,
        y: closestHit.y,
        color: ray.color,
        kind: 'absorb',
      });
    }
  }

  return {
    rays,
    hitPoints,
    litReceiverIds,
    wrongColorReceiverIds,
    activeNodeIds,
  };
}
