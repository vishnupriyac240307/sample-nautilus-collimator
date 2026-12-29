import { CONFIG } from '../core/config.js';

/**
 * Manages ambient bioluminescent plankton motes, beam spark bursts,
 * and expanding resonance shockwaves inside the Nautilus chamber.
 */
export class ParticleSystem {
  constructor() {
    this.ambient = [];
    this.sparks = [];
    this.waves = [];
    this._seedAmbient();
  }

  _seedAmbient() {
    this.ambient.length = 0;
    const cx = CONFIG.CHAMBER_CENTER_X;
    const cy = CONFIG.CHAMBER_CENTER_Y;
    const maxR = CONFIG.CHAMBER_RADIUS * 1.45;

    for (let i = 0; i < CONFIG.AMBIENT_PARTICLE_COUNT; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * maxR;
      this.ambient.push({
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
        vx: (Math.random() - 0.5) * 10,
        vy: -5 - Math.random() * 11,
        size: 1.2 + Math.random() * 2.2,
        alpha: 0.16 + Math.random() * 0.4,
        phase: Math.random() * Math.PI * 2,
        tint: i % 5 === 0 ? '#ffcb57' : '#3ef0e4',
      });
    }
  }

  spawnBurst(x, y, color = '#3ef0e4', count = 14, speed = 130) {
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= CONFIG.MAX_SPARK_PARTICLES) {
        this.sparks.shift();
      }
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.8);
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.35,
        size: 1.8 + Math.random() * 2.6,
        color,
      });
    }
  }

  spawnWave(x, y, color = '#3ef0e4', maxRadius = 110, duration = 0.65) {
    this.waves.push({
      x,
      y,
      color,
      radius: 14,
      maxRadius,
      life: 0,
      duration,
    });
  }

  clearEffects() {
    this.sparks.length = 0;
    this.waves.length = 0;
  }

  update(dt, clock) {
    // Drift ambient plankton gently inside world bounds
    for (const p of this.ambient) {
      p.x += (p.vx + Math.sin(clock * 0.6 + p.phase) * 6) * dt;
      p.y += p.vy * dt;

      if (p.y < -30) {
        p.y = CONFIG.WORLD_HEIGHT + 30;
        p.x = Math.random() * CONFIG.WORLD_WIDTH;
      }
      if (p.x < -30) p.x = CONFIG.WORLD_WIDTH + 30;
      if (p.x > CONFIG.WORLD_WIDTH + 30) p.x = -30;
    }

    // Update burst sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.vx *= Math.pow(0.08, dt);
      s.vy *= Math.pow(0.08, dt);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }

    // Update expanding shockwaves
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.life += dt;
      if (w.life >= w.duration) {
        this.waves.splice(i, 1);
        continue;
      }
      const t = w.life / w.duration;
      const eased = 1 - Math.pow(1 - t, 3);
      w.radius = 14 + (w.maxRadius - 14) * eased;
    }
  }
}
