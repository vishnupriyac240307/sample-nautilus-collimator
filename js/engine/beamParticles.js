import { BEAM_COLORS, CONFIG } from '../core/config.js';

/**
 * Simulates visible photon particles traveling along exact traced beam
 * ray segments (axis + parallel/diverging side rays) from emitters through
 * mirrors, splitters, chromatic filters, and into target apertures.
 */
export class BeamParticleSystem {
  constructor() {
    this.particles = [];
    this._spawnAccum = 0;
  }

  clear() {
    this.particles.length = 0;
    this._spawnAccum = 0;
  }

  update(dt, bundleRays, collimation = null) {
    const cfg = CONFIG.BEAM_PARTICLES;
    const maxParticles = cfg.MAX_COUNT;
    const speed = cfg.BASE_SPEED + (collimation?.quality ?? 0.8) * cfg.FOCUS_SPEED_BONUS;

    // 1. Advance existing particles along their current ray segments
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      p.dist += p.speed * dt;
      if (p.age >= p.maxAge || p.dist >= p.length) {
        this.particles.splice(i, 1);
        continue;
      }
      const nx = p.dx;
      const ny = p.dy;
      p.x = p.x1 + nx * p.dist;
      p.y = p.y1 + ny * p.dist;
    }

    if (!bundleRays || bundleRays.length === 0) return;

    // 2. Spawn fresh directional photon packets distributed across active rays
    const spawnRate = Math.min(cfg.MAX_SPAWN_RATE, cfg.BASE_SPAWN_RATE + bundleRays.length * 1.4);
    this._spawnAccum += dt * spawnRate;

    while (this._spawnAccum >= 1) {
      this._spawnAccum -= 1;
      if (this.particles.length >= maxParticles) {
        this.particles.shift();
      }
      const ray = bundleRays[Math.floor(Math.random() * bundleRays.length)];
      const dx = ray.x2 - ray.x1;
      const dy = ray.y2 - ray.y1;
      const length = Math.hypot(dx, dy);
      if (length < 18) continue;

      const palette = BEAM_COLORS[ray.color] || BEAM_COLORS.cyan;
      const isAxis = Boolean(ray.isAxis);
      const speedJitter = 0.88 + Math.random() * 0.24;
      const pSpeed = speed * speedJitter;
      const startOffset = Math.random() * Math.min(24, length * 0.25);

      this.particles.push({
        x1: ray.x1,
        y1: ray.y1,
        x: ray.x1 + (dx / length) * startOffset,
        y: ray.y1 + (dy / length) * startOffset,
        dx: dx / length,
        dy: dy / length,
        dist: startOffset,
        length,
        speed: pSpeed,
        size: isAxis ? 2.6 : 1.7,
        tail: isAxis ? 22 : 14,
        color: isAxis ? '#ffffff' : palette.mid,
        glow: palette.mid,
        isAxis,
        age: 0,
        maxAge: length / pSpeed + 0.05,
      });
    }
  }
}
