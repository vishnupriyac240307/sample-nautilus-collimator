import { CONFIG } from '../core/config.js';
import {
  clamp,
  intersectRayCircle,
  intersectRaySegment,
  reflectRay,
} from './math.js';

/**
 * Trace a single directional ray segment-by-segment through mirrors, splitters,
 * filters, receivers, blockers, and the outer chamber shell.
 */
function traceSingleRayStream(seed, nodes, cfg, collectors) {
  const queue = [seed];
  let rayCount = 0;

  while (queue.length > 0 && rayCount < cfg.maxRays) {
    const ray = queue.shift();
    rayCount += 1;
    if (ray.depth > cfg.maxBounces) continue;

    let closestHit = null;
    let closestNode = null;

    for (const node of nodes) {
      let hit = null;
      const a = cfg.useTargetAngle ? node.targetAngle : node.angle;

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
          cfg.epsilon
        );
        if (hit && node.id === ray.lastNodeId && hit.t < 4) {
          hit = null;
        }
      } else if (node.type === 'filter') {
        hit = intersectRayCircle(
          ray.ox,
          ray.oy,
          ray.dx,
          ray.dy,
          node.x,
          node.y,
          node.radius || 22,
          cfg.epsilon
        );
        if (hit && node.id === ray.lastNodeId && hit.t < (node.radius || 22) * 2 + 4) {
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
          cfg.epsilon
        );
      }

      if (hit && (!closestHit || hit.t < closestHit.t)) {
        closestHit = hit;
        closestNode = node;
      }
    }

    const wallHit = intersectRayCircle(
      ray.ox,
      ray.oy,
      ray.dx,
      ray.dy,
      cfg.cx,
      cfg.cy,
      cfg.chamberRadius,
      cfg.epsilon
    );

    if (wallHit && (!closestHit || wallHit.t < closestHit.t)) {
      closestHit = wallHit;
      closestNode = null;
    }

    if (!closestHit) {
      collectors.outRays.push({
        x1: ray.ox,
        y1: ray.oy,
        x2: ray.ox + ray.dx * CONFIG.MAX_RAY_LENGTH,
        y2: ray.oy + ray.dy * CONFIG.MAX_RAY_LENGTH,
        dx: ray.dx,
        dy: ray.dy,
        color: ray.color,
        depth: ray.depth,
        isAxis: ray.isAxis,
        rayIndex: ray.rayIndex,
        spreadNorm: ray.spreadNorm,
      });
      continue;
    }

    collectors.outRays.push({
      x1: ray.ox,
      y1: ray.oy,
      x2: closestHit.x,
      y2: closestHit.y,
      dx: ray.dx,
      dy: ray.dy,
      color: ray.color,
      depth: ray.depth,
      isAxis: ray.isAxis,
      rayIndex: ray.rayIndex,
      spreadNorm: ray.spreadNorm,
    });

    if (!closestNode) {
      if (ray.isAxis) {
        collectors.hitPoints.push({
          x: closestHit.x,
          y: closestHit.y,
          color: ray.color,
          kind: 'wall',
        });
      }
      continue;
    }

    if (ray.isAxis) {
      collectors.activeNodeIds.add(closestNode.id);
    }

    if (closestNode.type === 'mirror') {
      const reflected = reflectRay(ray.dx, ray.dy, closestHit.nx, closestHit.ny);
      if (ray.isAxis) {
        collectors.hitPoints.push({
          x: closestHit.x,
          y: closestHit.y,
          color: ray.color,
          kind: 'reflect',
        });
      }
      queue.push({
        ox: closestHit.x + reflected.x * cfg.epsilon * 2,
        oy: closestHit.y + reflected.y * cfg.epsilon * 2,
        dx: reflected.x,
        dy: reflected.y,
        color: ray.color,
        depth: ray.depth + 1,
        lastNodeId: closestNode.id,
        isAxis: ray.isAxis,
        rayIndex: ray.rayIndex,
        spreadNorm: ray.spreadNorm,
      });
    } else if (closestNode.type === 'splitter') {
      const reflected = reflectRay(ray.dx, ray.dy, closestHit.nx, closestHit.ny);
      if (ray.isAxis) {
        collectors.hitPoints.push({
          x: closestHit.x,
          y: closestHit.y,
          color: ray.color,
          kind: 'split',
        });
      }
      queue.push({
        ox: closestHit.x + reflected.x * cfg.epsilon * 2,
        oy: closestHit.y + reflected.y * cfg.epsilon * 2,
        dx: reflected.x,
        dy: reflected.y,
        color: ray.color,
        depth: ray.depth + 1,
        lastNodeId: closestNode.id,
        isAxis: ray.isAxis,
        rayIndex: ray.rayIndex,
        spreadNorm: ray.spreadNorm,
      });
      queue.push({
        ox: closestHit.x + ray.dx * cfg.epsilon * 2.5,
        oy: closestHit.y + ray.dy * cfg.epsilon * 2.5,
        dx: ray.dx,
        dy: ray.dy,
        color: ray.color,
        depth: ray.depth + 1,
        lastNodeId: closestNode.id,
        isAxis: ray.isAxis,
        rayIndex: ray.rayIndex,
        spreadNorm: ray.spreadNorm,
      });
    } else if (closestNode.type === 'filter') {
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

      collectors.outRays.push({
        x1: closestHit.x,
        y1: closestHit.y,
        x2: exitX,
        y2: exitY,
        dx: ray.dx,
        dy: ray.dy,
        color: newColor,
        depth: ray.depth,
        isAxis: ray.isAxis,
        rayIndex: ray.rayIndex,
        spreadNorm: ray.spreadNorm,
      });

      if (ray.isAxis) {
        collectors.hitPoints.push({
          x: closestNode.x,
          y: closestNode.y,
          color: newColor,
          kind: 'filter',
        });
      }

      queue.push({
        ox: exitX + ray.dx * cfg.epsilon * 1.5,
        oy: exitY + ray.dy * cfg.epsilon * 1.5,
        dx: ray.dx,
        dy: ray.dy,
        color: newColor,
        depth: ray.depth + 1,
        lastNodeId: closestNode.id,
        isAxis: ray.isAxis,
        rayIndex: ray.rayIndex,
        spreadNorm: ray.spreadNorm,
      });
    } else if (closestNode.type === 'receiver') {
      const matches =
        closestNode.requiredColor === 'any' || closestNode.requiredColor === ray.color;

      // Measure perpendicular miss distance from ray line to receiver aperture center
      const relX = closestNode.x - ray.ox;
      const relY = closestNode.y - ray.oy;
      const perpDist = Math.abs(relX * -ray.dy + relY * ray.dx);
      const apertureR = closestNode.apertureRadius ?? cfg.apertureRadius;
      const insideAperture = perpDist <= apertureR;

      collectors.receiverHits.push({
        receiverId: closestNode.id,
        colorMatches: matches,
        insideAperture,
        perpDist,
        isAxis: ray.isAxis,
        rayIndex: ray.rayIndex,
        entryAngleDeg: Math.round((Math.atan2(ray.dy, ray.dx) * 180) / Math.PI),
      });

      if (ray.isAxis) {
        if (matches) {
          collectors.litReceiverIds.add(closestNode.id);
        } else {
          collectors.wrongColorReceiverIds.add(closestNode.id);
        }
        collectors.hitPoints.push({
          x: closestHit.x,
          y: closestHit.y,
          color: ray.color,
          kind: matches ? 'receiver' : 'mismatch',
        });
      } else if (!insideAperture && matches) {
        collectors.hitPoints.push({
          x: closestHit.x,
          y: closestHit.y,
          color: ray.color,
          kind: 'clip',
        });
      }
    } else if (ray.isAxis) {
      collectors.hitPoints.push({
        x: closestHit.x,
        y: closestHit.y,
        color: ray.color,
        kind: 'absorb',
      });
    }
  }
}

/**
 * Pure optical raycaster for the Nautilus Collimator chamber.
 * Generates both the central axis beam AND a multi-ray parallel/diverging
 * collimation bundle driven by live dual-chamber ballast pressure.
 *
 * Returns existing fields (`rays`, `hitPoints`, `litReceiverIds`,
 * `wrongColorReceiverIds`, `activeNodeIds`) plus parallel bundle trajectories
 * and per-receiver aperture alignment reports.
 */
export function traceOpticalSystem(nodes, options = {}) {
  const cfg = {
    maxBounces: options.maxBounces ?? CONFIG.MAX_RAY_BOUNCES,
    maxRays: options.maxRays ?? CONFIG.MAX_RAYS,
    epsilon: options.epsilon ?? CONFIG.RAY_EPSILON,
    cx: options.chamberX ?? CONFIG.CHAMBER_CENTER_X,
    cy: options.chamberY ?? CONFIG.CHAMBER_CENTER_Y,
    chamberRadius: options.chamberRadius ?? CONFIG.CHAMBER_RADIUS,
    useTargetAngle: Boolean(options.useTargetAngle),
    apertureRadius: options.apertureRadius ?? CONFIG.COLLIMATION.APERTURE_RADIUS_PX,
  };

  const col = options.collimation || null;
  const colQuality = col ? clamp(col.quality ?? 1, 0, 1) : 1;
  const spread = 1 - colQuality;

  // Divergence angle smoothly collapses to 0° (perfectly parallel rays!) when collimated
  const maxDivDeg = CONFIG.COLLIMATION.MAX_DIVERGENCE_DEG;
  const hazardDivDeg = options.hazards?.divergenceBonusDeg ?? 0;
  const divergenceDeg = Number(clamp(spread * maxDivDeg + hazardDivDeg * (0.25 + spread * 0.75), 0, 11).toFixed(2));
  const divergenceRad = (divergenceDeg * Math.PI) / 180;
  const parallelism = Number(clamp(1 - divergenceDeg / maxDivDeg, 0, 1).toFixed(3));

  const bundleCount = Math.max(1, options.bundleCount ?? CONFIG.COLLIMATION.BUNDLE_RAY_COUNT);
  const halfIndex = Math.floor(bundleCount / 2);
  const launchSpan =
    CONFIG.COLLIMATION.PARALLEL_OFFSET_PX +
    spread * (CONFIG.COLLIMATION.SCATTER_OFFSET_PX - CONFIG.COLLIMATION.PARALLEL_OFFSET_PX);

  const axisRays = [];
  const bundleRays = [];
  const hitPoints = [];
  const litReceiverIds = new Set();
  const wrongColorReceiverIds = new Set();
  const activeNodeIds = new Set();
  const receiverHits = [];

  for (const node of nodes) {
    if (node.type !== 'emitter') continue;
    activeNodeIds.add(node.id);
    const a = cfg.useTargetAngle ? node.targetAngle : node.angle;
    const baseDx = Math.cos(a);
    const baseDy = Math.sin(a);
    const perpX = -baseDy;
    const perpY = baseDx;
    const startOffset = (node.radius || 26) + 2;

    for (let idx = 0; idx < bundleCount; idx++) {
      const spreadNorm = halfIndex > 0 ? (idx - halfIndex) / halfIndex : 0; // [-1..1]
      const isAxis = idx === halfIndex;

      // Imbalanced pressure biases side-ray angle slightly asymmetric
      const skewBias =
        col && Math.abs(col.diffError || 0) > 0.05 && !isAxis
          ? (col.portDelta - col.stbdDelta) * 0.06
          : 0;
      const rayAngle = a + spreadNorm * divergenceRad + skewBias;
      const dx = Math.cos(rayAngle);
      const dy = Math.sin(rayAngle);
      const lateralOffset = spreadNorm * launchSpan;

      const seed = {
        ox: node.x + baseDx * startOffset + perpX * lateralOffset,
        oy: node.y + baseDy * startOffset + perpY * lateralOffset,
        dx,
        dy,
        color: node.color || 'cyan',
        depth: 0,
        lastNodeId: node.id,
        isAxis,
        rayIndex: idx,
        spreadNorm,
      };

      const targetList = isAxis ? axisRays : bundleRays;
      traceSingleRayStream(
        seed,
        nodes,
        { ...cfg, maxRays: isAxis ? cfg.maxRays : Math.min(20, cfg.maxRays) },
        {
          outRays: targetList,
          hitPoints,
          litReceiverIds,
          wrongColorReceiverIds,
          activeNodeIds,
          receiverHits,
        }
      );
    }
  }

  // Combine axis rays + side rays for particle trajectory advection
  const allBundleRays = [...axisRays, ...bundleRays];

  // Aggregate accurate per-receiver target aperture detection reports
  const apertureReports = {};
  let alignedApertures = 0;
  let capturedTotal = 0;
  const receivers = nodes.filter((n) => n.type === 'receiver');

  for (const r of receivers) {
    const hits = receiverHits.filter((h) => h.receiverId === r.id);
    const matching = hits.filter((h) => h.colorMatches);
    const entered = matching.filter((h) => h.insideAperture);
    const clipped = matching.filter((h) => !h.insideAperture);
    const wrongHits = hits.filter((h) => !h.colorMatches);
    const axisHit = hits.some((h) => h.isAxis && h.colorMatches);

    // Closest ray perpendicular offset from aperture center
    const minOffsetPx = hits.length
      ? Number(Math.min(...hits.map((h) => h.perpDist)).toFixed(1))
      : null;

    const uniqueRayIndices = new Set(entered.map((h) => h.rayIndex));
    const raysEntering = Math.min(bundleCount, uniqueRayIndices.size);
    const raysClipped = Math.min(bundleCount, new Set(clipped.map((h) => h.rayIndex)).size);
    const alignmentScore = axisHit
      ? clamp((raysEntering / bundleCount) * 0.8 + (1 - clamp((minOffsetPx ?? 0) / 25, 0, 1)) * 0.2, 0, 1)
      : 0;

    let status = 'miss';
    if (axisHit) {
      if (raysEntering >= bundleCount) {
        status = 'aligned';
        alignedApertures += 1;
      } else if (raysEntering >= Math.ceil(bundleCount * 0.6)) {
        status = 'partial';
      } else {
        status = 'clipped';
      }
    } else if (wrongHits.length > 0) {
      status = 'mismatch';
    } else if (raysClipped > 0) {
      status = 'clipped';
    }

    capturedTotal += raysEntering;
    apertureReports[r.id] = {
      id: r.id,
      axisHit,
      raysEntering,
      raysClipped,
      totalRays: bundleCount,
      minOffsetPx,
      entryAngleDeg: hits[0]?.entryAngleDeg ?? null,
      alignmentScore,
      apertureRadius: r.apertureRadius ?? cfg.apertureRadius,
      status,
    };
  }

  return {
    rays: axisRays,
    bundleRays: allBundleRays,
    sideRays: bundleRays,
    hitPoints,
    litReceiverIds,
    wrongColorReceiverIds,
    activeNodeIds,
    apertureReports,
    beamMetrics: {
      divergenceDeg,
      parallelism,
      capturedRays: capturedTotal,
      expectedRays: receivers.length * bundleCount,
      alignedApertures,
      totalApertures: receivers.length,
    },
  };
}
