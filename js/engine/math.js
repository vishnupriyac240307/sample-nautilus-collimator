/**
 * 2D vector, angle, and ray intersection helpers for optical physics.
 */

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

export function degToRad(deg) {
  return deg * DEG_TO_RAD;
}

export function normalizeAngle(rad) {
  const twoPi = Math.PI * 2;
  let a = rad % twoPi;
  if (a < 0) a += twoPi;
  return a;
}

/**
 * Shortest signed angular delta from `from` to `to` in [-PI, PI].
 */
export function shortestAngleDelta(from, to) {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function dot(ax, ay, bx, by) {
  return ax * bx + ay * by;
}

export function normalizeVec(x, y) {
  const len = Math.hypot(x, y) || 1;
  return { x: x / len, y: y / len };
}

/**
 * Reflect incoming direction (dx, dy) across unit normal (nx, ny).
 * Automatically flips normal to oppose incoming ray for two-sided mirrors.
 */
export function reflectRay(dx, dy, nx, ny) {
  let effNx = nx;
  let effNy = ny;
  let d = dx * effNx + dy * effNy;
  if (d > 0) {
    effNx = -effNx;
    effNy = -effNy;
    d = -d;
  }
  return normalizeVec(dx - 2 * d * effNx, dy - 2 * d * effNy);
}

/**
 * Intersect ray P(t) = O + t*D (t > epsilon) with segment A-B.
 * Returns { t, x, y, nx, ny } or null.
 */
export function intersectRaySegment(ox, oy, dx, dy, ax, ay, bx, by, epsilon = 0.75) {
  const sx = bx - ax;
  const sy = by - ay;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-7) return null;

  const qpx = ax - ox;
  const qpy = ay - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * dy - qpy * dx) / denom;

  if (t > epsilon && u >= 0 && u <= 1) {
    const segLen = Math.hypot(sx, sy) || 1;
    let nx = -sy / segLen;
    let ny = sx / segLen;
    if (dx * nx + dy * ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    return {
      t,
      x: ox + dx * t,
      y: oy + dy * t,
      nx,
      ny,
    };
  }
  return null;
}

/**
 * Intersect ray P(t) = O + t*D (t > epsilon) with circle (cx, cy, r).
 * Returns nearest forward hit { t, x, y, nx, ny, inside } or null.
 */
export function intersectRayCircle(ox, oy, dx, dy, cx, cy, r, epsilon = 0.75) {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;

  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-b - sqrtDisc) * 0.5;
  const t2 = (-b + sqrtDisc) * 0.5;

  let t = null;
  let inside = false;
  if (t1 > epsilon) {
    t = t1;
  } else if (t2 > epsilon) {
    t = t2;
    inside = true;
  } else {
    return null;
  }

  const x = ox + dx * t;
  const y = oy + dy * t;
  let nx = (x - cx) / r;
  let ny = (y - cy) / r;
  if (inside) {
    nx = -nx;
    ny = -ny;
  }
  return { t, x, y, nx, ny, inside };
}
