import { BEAM_COLORS, CONFIG } from '../core/config.js';
import { clamp } from '../engine/math.js';

/**
 * Layered HTML5 Canvas renderer for Nautilus Collimator.
 * Draws full-viewport abyssal backdrop, brass astrolabe chamber with
 * logarithmic Nautilus spiral, additive collimated beams, optical nodes,
 * particle FX, and diegetic interaction reticles.
 */
export class GameRenderer {
  constructor(canvasManager, particles) {
    this._cm = canvasManager;
    this._particles = particles;
    this._spiralPoints = this._precomputeSpiral();
  }

  _precomputeSpiral() {
    // Logarithmic spiral fitted cleanly inside the chamber radius
    const points = [];
    const turns = 3.15;
    const steps = 160;
    const maxR = CONFIG.CHAMBER_RADIUS - 18;
    const b = 0.24;
    const maxTheta = turns * Math.PI * 2;
    const a = maxR / Math.exp(b * maxTheta);

    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * maxTheta;
      const r = a * Math.exp(b * t);
      points.push({
        x: Math.cos(t) * r,
        y: Math.sin(t) * r,
        t,
        r,
      });
    }
    return points;
  }

  render(state) {
    const ctx = this._cm.ctx;
    const w = this._cm.cssWidth;
    const h = this._cm.cssHeight;

    // 1. Full-viewport abyssal background (CSS pixels)
    this._cm.beginScreenSpace();
    this._drawAbyssBackground(ctx, w, h, state.clock, state.resonanceFlash);

    // 2. Centered world-space Nautilus chamber
    const shakeX =
      state.shakeIntensity > 0.01 ? (Math.random() - 0.5) * state.shakeIntensity : 0;
    const shakeY =
      state.shakeIntensity > 0.01 ? (Math.random() - 0.5) * state.shakeIntensity : 0;

    this._cm.beginWorldSpace(shakeX, shakeY);
    this._drawAmbientParticles(ctx, state.clock);
    this._drawChamberBase(ctx, state);
    this._drawBeams(ctx, state);
    this._drawHitPoints(ctx, state);
    this._drawNodes(ctx, state);
    this._drawEffects(ctx);

    // Resonance completion flash inside glass dome
    if (state.resonanceFlash > 0.01) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(
        CONFIG.CHAMBER_CENTER_X,
        CONFIG.CHAMBER_CENTER_Y,
        CONFIG.CHAMBER_RADIUS,
        0,
        Math.PI * 2
      );
      const grad = ctx.createRadialGradient(
        CONFIG.CHAMBER_CENTER_X,
        CONFIG.CHAMBER_CENTER_Y,
        10,
        CONFIG.CHAMBER_CENTER_X,
        CONFIG.CHAMBER_CENTER_Y,
        CONFIG.CHAMBER_RADIUS
      );
      grad.addColorStop(0, `rgba(255, 232, 168, ${state.resonanceFlash * 0.42})`);
      grad.addColorStop(0.6, `rgba(62, 240, 228, ${state.resonanceFlash * 0.24})`);
      grad.addColorStop(1, 'rgba(62, 240, 228, 0)');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }
  }

  _drawAbyssBackground(ctx, w, h, clock, flash) {
    const bg = ctx.createRadialGradient(
      w * 0.5,
      h * 0.44,
      Math.min(w, h) * 0.05,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.78
    );
    bg.addColorStop(0, flash > 0.05 ? '#123a4e' : '#0d293b');
    bg.addColorStop(0.48, '#061522');
    bg.addColorStop(1, '#02080f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Slow drifting caustic sun shafts from the ocean surface
    ctx.save();
    ctx.translate(w * 0.5, h * -0.15);
    ctx.globalCompositeOperation = 'screen';
    const rayCount = 5;
    for (let i = 0; i < rayCount; i++) {
      const sway = Math.sin(clock * 0.16 + i * 1.35) * 0.09;
      const angle = (i - (rayCount - 1) / 2) * 0.24 + sway;
      ctx.save();
      ctx.rotate(angle);
      const length = Math.max(w, h) * 1.35;
      const grad = ctx.createLinearGradient(0, 0, 0, length);
      grad.addColorStop(0, 'rgba(72, 210, 222, 0.055)');
      grad.addColorStop(0.55, 'rgba(30, 120, 145, 0.02)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-45, 0);
      ctx.lineTo(45, 0);
      ctx.lineTo(135, length);
      ctx.lineTo(-135, length);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawAmbientParticles(ctx, clock) {
    ctx.save();
    for (const p of this._particles.ambient) {
      const twinkle = 0.65 + 0.35 * Math.sin(clock * 1.8 + p.phase);
      ctx.globalAlpha = p.alpha * twinkle;
      ctx.fillStyle = p.tint;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawChamberBase(ctx, state) {
    const cx = CONFIG.CHAMBER_CENTER_X;
    const cy = CONFIG.CHAMBER_CENTER_Y;
    const R = CONFIG.CHAMBER_RADIUS;

    ctx.save();

    // Soft abyssal shadow under brass housing
    ctx.beginPath();
    ctx.arc(cx, cy + 12, R + 24, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fill();

    // Outer engraved brass bezel
    const rimGrad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    rimGrad.addColorStop(0, '#9c7838');
    rimGrad.addColorStop(0.25, '#f2d99b');
    rimGrad.addColorStop(0.55, '#6d5020');
    rimGrad.addColorStop(0.82, '#d4ab5f');
    rimGrad.addColorStop(1, '#5d4219');

    ctx.beginPath();
    ctx.arc(cx, cy, R + 16, 0, Math.PI * 2);
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // Inner recessed dark lip
    ctx.beginPath();
    ctx.arc(cx, cy, R + 4, 0, Math.PI * 2);
    ctx.fillStyle = '#07141f';
    ctx.fill();

    // Glass optical chamber floor
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();

    const deckGrad = ctx.createRadialGradient(cx, cy, 18, cx, cy, R);
    deckGrad.addColorStop(0, state.allLocked ? '#0e3645' : '#0b2535');
    deckGrad.addColorStop(0.68, '#061825');
    deckGrad.addColorStop(1, '#040e17');
    ctx.fillStyle = deckGrad;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

    // Subtle concentric calibration rings
    ctx.strokeStyle = 'rgba(212, 171, 95, 0.08)';
    ctx.lineWidth = 1;
    for (const frac of [0.28, 0.54, 0.8]) {
      ctx.beginPath();
      ctx.arc(cx, cy, R * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Fine compass crosshairs
    ctx.strokeStyle = 'rgba(120, 195, 210, 0.07)';
    ctx.beginPath();
    ctx.moveTo(cx - R, cy);
    ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R);
    ctx.lineTo(cx, cy + R);
    ctx.stroke();

    // Logarithmic Nautilus spiral motif
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(state.clock * 0.015 + state.chamberIndex * 0.5);
    ctx.strokeStyle = state.allLocked
      ? 'rgba(255, 214, 120, 0.24)'
      : 'rgba(212, 171, 95, 0.14)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    this._spiralPoints.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();

    // Delicate Nautilus septum arcs connecting inner turns
    ctx.strokeStyle = 'rgba(62, 240, 228, 0.075)';
    ctx.lineWidth = 1.1;
    for (let i = 28; i < this._spiralPoints.length; i += 14) {
      const p = this._spiralPoints[i];
      const prev = this._spiralPoints[Math.max(0, i - 36)];
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.quadraticCurveTo(
        (prev.x + p.x) * 0.5 - (p.y - prev.y) * 0.18,
        (prev.y + p.y) * 0.5 + (p.x - prev.x) * 0.18,
        p.x,
        p.y
      );
      ctx.stroke();
    }
    ctx.restore();

    // Subtle glass dome rim vignette
    const vignette = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, R);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(1, 6, 12, 0.58)');
    ctx.fillStyle = vignette;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

    ctx.restore(); // end clip

    // Astrolabe degree ticks on the brass ring
    ctx.save();
    ctx.translate(cx, cy);
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const isMajor = deg % 45 === 0;
      const isMedium = deg % 15 === 0;
      const inner = R + 5;
      const outer = R + (isMajor ? 14 : isMedium ? 11 : 8.5);
      ctx.strokeStyle = isMajor ? 'rgba(255, 240, 198, 0.8)' : 'rgba(24, 16, 6, 0.58)';
      ctx.lineWidth = isMajor ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
      ctx.lineTo(Math.cos(rad) * outer, Math.sin(rad) * outer);
      ctx.stroke();
    }
    ctx.restore();

    // Inner glowing rim seam
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = state.allLocked
      ? 'rgba(255, 203, 87, 0.72)'
      : 'rgba(62, 240, 228, 0.28)';
    ctx.lineWidth = state.allLocked ? 2.5 : 1.5;
    ctx.stroke();

    ctx.restore();
  }

  _drawBeams(ctx, state) {
    if (!state.rays.length) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    const pulseSpeed = 240;

    for (const ray of state.rays) {
      const palette = BEAM_COLORS[ray.color] || BEAM_COLORS.cyan;

      // Pass 1: wide outer atmospheric bloom
      ctx.strokeStyle = palette.glow;
      ctx.lineWidth = 18;
      ctx.globalAlpha = 0.26;
      ctx.beginPath();
      ctx.moveTo(ray.x1, ray.y1);
      ctx.lineTo(ray.x2, ray.y2);
      ctx.stroke();

      // Pass 2: saturated mid beam
      ctx.strokeStyle = palette.mid;
      ctx.lineWidth = 6.5;
      ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.moveTo(ray.x1, ray.y1);
      ctx.lineTo(ray.x2, ray.y2);
      ctx.stroke();

      // Pass 3: incandescent coherent core
      ctx.strokeStyle = palette.core;
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = 0.96;
      ctx.beginPath();
      ctx.moveTo(ray.x1, ray.y1);
      ctx.lineTo(ray.x2, ray.y2);
      ctx.stroke();

      // Traveling photon pulse packet along segment
      const dx = ray.x2 - ray.x1;
      const dy = ray.y2 - ray.y1;
      const len = Math.hypot(dx, dy);
      if (len > 36) {
        const travel = (state.clock * pulseSpeed + ray.depth * 90) % len;
        const px = ray.x1 + (dx / len) * travel;
        const py = ray.y1 + (dy / len) * travel;
        const tailLen = Math.min(28, travel);
        const tx = ray.x1 + (dx / len) * (travel - tailLen);
        const ty = ray.y1 + (dy / len) * (travel - tailLen);

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.2;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(px, py);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  _drawHitPoints(ctx, state) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const hit of state.hitPoints) {
      const palette = BEAM_COLORS[hit.color] || BEAM_COLORS.cyan;
      const pulse = 1 + 0.14 * Math.sin(state.clock * 9);
      const r =
        hit.kind === 'receiver'
          ? 16 * pulse
          : hit.kind === 'reflect' || hit.kind === 'split'
            ? 12 * pulse
            : hit.kind === 'mismatch'
              ? 13 * pulse
              : 9;

      const grad = ctx.createRadialGradient(hit.x, hit.y, 1, hit.x, hit.y, r);
      grad.addColorStop(0, hit.kind === 'mismatch' ? '#ffffff' : palette.core);
      grad.addColorStop(0.45, palette.mid);
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.globalAlpha = hit.kind === 'absorb' || hit.kind === 'wall' ? 0.55 : 0.9;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawNodes(ctx, state) {
    for (const node of state.nodes) {
      const isHovered = node.id === state.hoveredNodeId;
      const isSelected = node.id === state.selectedNodeId;

      if (node.rotatable && (isHovered || isSelected)) {
        this._drawSelectionHalo(ctx, node, isHovered, isSelected, state.clock);
      }

      // Optional angle alignment hint for rotatable nodes
      if (state.hintActive && node.rotatable) {
        this._drawHintGuide(ctx, node, state.clock);
      }

      switch (node.type) {
        case 'emitter':
          this._drawEmitter(ctx, node, state.clock);
          break;
        case 'mirror':
          this._drawMirror(ctx, node, isHovered || isSelected);
          break;
        case 'splitter':
          this._drawSplitter(ctx, node, isHovered || isSelected, state.clock);
          break;
        case 'filter':
          this._drawFilter(ctx, node, state.clock);
          break;
        case 'receiver':
          this._drawReceiver(ctx, node, state.clock);
          break;
        case 'blocker':
          this._drawBlocker(ctx, node);
          break;
        default:
          break;
      }
    }
  }

  _drawSelectionHalo(ctx, node, isHovered, isSelected, clock) {
    ctx.save();
    ctx.translate(node.x, node.y);
    ctx.rotate(clock * (isHovered ? 0.7 : 0.4));

    const r = 41 + (isHovered ? Math.sin(clock * 6) * 1.5 : 0);
    ctx.strokeStyle = isHovered ? 'rgba(62, 240, 228, 0.85)' : 'rgba(255, 203, 87, 0.75)';
    ctx.lineWidth = isHovered ? 2.2 : 1.8;

    // 4 brass caliper corner arcs
    for (let i = 0; i < 4; i++) {
      const start = i * (Math.PI / 2) + 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, r, start, start + 0.55);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawHintGuide(ctx, node, clock) {
    // Check if targetAngle is already aligned modulo 180° (mirrors/splitters are symmetric)
    const diff = Math.abs(Math.sin(node.targetAngle - node.solvedAngle));
    if (diff < 0.05) return;

    ctx.save();
    ctx.translate(node.x, node.y);
    ctx.rotate(node.solvedAngle);
    ctx.strokeStyle = `rgba(255, 203, 87, ${0.42 + 0.2 * Math.sin(clock * 5)})`;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(-node.halfLength - 6, 0);
    ctx.lineTo(node.halfLength + 6, 0);
    ctx.stroke();
    ctx.restore();
  }

  _drawEmitter(ctx, node, clock) {
    const palette = BEAM_COLORS[node.color] || BEAM_COLORS.cyan;
    const pulse = 0.88 + 0.12 * Math.sin(clock * 5);

    ctx.save();
    ctx.translate(node.x, node.y);
    ctx.rotate(node.angle);

    // Directional brass collimator barrel
    ctx.fillStyle = '#4e3a18';
    ctx.strokeStyle = '#d4ab5f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(6, -11, 22, 22, 4);
    ctx.fill();
    ctx.stroke();

    // Glowing muzzle tip
    ctx.fillStyle = palette.core;
    ctx.fillRect(24, -7, 4, 14);

    // Main circular brass lamp housing
    const housingGrad = ctx.createRadialGradient(-5, -6, 3, 0, 0, node.radius);
    housingGrad.addColorStop(0, '#f2d99b');
    housingGrad.addColorStop(0.55, '#9d7736');
    housingGrad.addColorStop(1, '#3d2c11');
    ctx.beginPath();
    ctx.arc(0, 0, node.radius, 0, Math.PI * 2);
    ctx.fillStyle = housingGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f2d99b';
    ctx.stroke();

    // Inner glowing crystal core
    const coreGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 15 * pulse);
    coreGrad.addColorStop(0, '#ffffff');
    coreGrad.addColorStop(0.45, palette.mid);
    coreGrad.addColorStop(1, 'rgba(62, 240, 228, 0.1)');
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fillStyle = coreGrad;
    ctx.fill();

    ctx.restore();
  }

  _drawMirror(ctx, node, highlighted) {
    const half = node.halfLength;
    const flash = clamp(node.justRotated, 0, 1);

    ctx.save();
    ctx.translate(node.x, node.y);

    // Fixed circular detent pedestal with step tick marks
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7, 22, 34, 0.65)';
    ctx.fill();
    ctx.strokeStyle = highlighted ? 'rgba(62, 240, 228, 0.45)' : 'rgba(212, 171, 95, 0.28)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const stepRad = (node.stepDeg * Math.PI) / 180;
    const ticks = Math.round((Math.PI * 2) / stepRad);
    for (let i = 0; i < ticks; i++) {
      const a = i * stepRad;
      ctx.strokeStyle = 'rgba(212, 171, 95, 0.36)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 26, Math.sin(a) * 26);
      ctx.lineTo(Math.cos(a) * 32, Math.sin(a) * 32);
      ctx.stroke();
    }

    // Rotating mirror plate
    ctx.rotate(node.angle);

    // Outer brass mounting frame
    ctx.fillStyle = highlighted || flash > 0.1 ? '#f2d99b' : '#b8904a';
    ctx.strokeStyle = '#3c2a10';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-half - 3, -7, (half + 3) * 2, 14, 7);
    ctx.fill();
    ctx.stroke();

    // Two-sided reflective crystal glass strip
    const glassGrad = ctx.createLinearGradient(0, -4, 0, 4);
    glassGrad.addColorStop(0, '#c8fffc');
    glassGrad.addColorStop(0.5, '#59d7d2');
    glassGrad.addColorStop(1, '#c8fffc');
    ctx.fillStyle = glassGrad;
    ctx.beginPath();
    ctx.roundRect(-half + 1, -3.5, (half - 1) * 2, 7, 3.5);
    ctx.fill();

    // Center brass pivot rivet
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = node.isActive ? '#fff4d4' : '#d4ab5f';
    ctx.fill();
    ctx.strokeStyle = '#3d2c11';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  }

  _drawSplitter(ctx, node, highlighted, clock) {
    const half = node.halfLength;
    const shimmer = 0.65 + 0.35 * Math.sin(clock * 4);

    ctx.save();
    ctx.translate(node.x, node.y);

    // Pedestal ring
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7, 22, 34, 0.58)';
    ctx.fill();
    ctx.strokeStyle = highlighted ? 'rgba(62, 240, 228, 0.55)' : 'rgba(130, 210, 220, 0.32)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.rotate(node.angle);

    // Translucent semi-silvered crystal plate (visually distinct from solid mirror)
    ctx.fillStyle = `rgba(62, 240, 228, ${0.28 + shimmer * 0.16})`;
    ctx.strokeStyle = highlighted ? '#ffffff' : '#6ef7ed';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-half, -6, half * 2, 12, 6);
    ctx.fill();
    ctx.stroke();

    // Diagonal hatch / prism sheen suggesting 50/50 split
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-half + 6, 0);
    ctx.lineTo(half - 6, 0);
    ctx.stroke();

    // Brass end caps
    for (const sx of [-half, half]) {
      ctx.beginPath();
      ctx.arc(sx, 0, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = '#e8cb88';
      ctx.fill();
      ctx.strokeStyle = '#3a2a12';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Center diamond prism icon
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 8);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0c4f57';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.restore();
  }

  _drawFilter(ctx, node, clock) {
    const palette = BEAM_COLORS[node.color] || BEAM_COLORS.gold;
    const pulse = 0.86 + 0.14 * Math.sin(clock * 4 + node.pulsePhase);

    ctx.save();
    ctx.translate(node.x, node.y);

    // Outer brass lens ring
    ctx.beginPath();
    ctx.arc(0, 0, node.radius + 4, 0, Math.PI * 2);
    ctx.fillStyle = '#7f5e27';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f2d99b';
    ctx.stroke();

    // Tinted jewel glass interior
    const grad = ctx.createRadialGradient(-4, -4, 2, 0, 0, node.radius);
    grad.addColorStop(0, palette.core);
    grad.addColorStop(0.55, palette.mid);
    grad.addColorStop(1, 'rgba(10, 22, 32, 0.85)');
    ctx.globalAlpha = node.isActive ? 0.96 : 0.78 * pulse;
    ctx.beginPath();
    ctx.arc(0, 0, node.radius - 1, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Inner prism facet triangle
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3 + clock * 0.25;
      const px = Math.cos(a) * (node.radius * 0.56);
      const py = Math.sin(a) * (node.radius * 0.56);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.restore();
  }

  _drawReceiver(ctx, node, clock) {
    const colorKey = node.requiredColor === 'any' ? 'cyan' : node.requiredColor;
    const palette = BEAM_COLORS[colorKey] || BEAM_COLORS.cyan;
    const charge = clamp(node.charge, 0, 1);
    const locked = charge >= 0.99;

    ctx.save();
    ctx.translate(node.x, node.y);

    // Outer resonance glow when lit/charged
    if (charge > 0.02) {
      const glowR = node.radius + 14 + charge * 12;
      const aura = ctx.createRadialGradient(0, 0, node.radius * 0.4, 0, 0, glowR);
      aura.addColorStop(0, palette.glow);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wrong-color mismatch warning ring
    if (node.isWrongColor && !node.isLit) {
      ctx.strokeStyle = `rgba(255, 94, 140, ${0.45 + 0.35 * Math.sin(clock * 10)})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, node.radius + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Socket base ring
    ctx.beginPath();
    ctx.arc(0, 0, node.radius + 3, 0, Math.PI * 2);
    ctx.fillStyle = '#091c2b';
    ctx.fill();
    ctx.strokeStyle = locked ? palette.core : palette.mid;
    ctx.lineWidth = locked ? 3 : 2;
    ctx.stroke();

    // Radial charge progress arc
    if (charge > 0.01) {
      ctx.beginPath();
      ctx.arc(
        0,
        0,
        node.radius + 8,
        -Math.PI / 2,
        -Math.PI / 2 + charge * Math.PI * 2
      );
      ctx.strokeStyle = locked ? '#fff6d6' : palette.mid;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Inner resonator crystal diamond
    const scale = 0.65 + charge * 0.35;
    ctx.fillStyle = locked
      ? '#ffffff'
      : charge > 0.05
        ? palette.mid
        : 'rgba(15, 34, 48, 0.9)';
    ctx.strokeStyle = palette.mid;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, node.radius * 0.56 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Center star/cross reticle
    ctx.strokeStyle = locked ? palette.mid : palette.core;
    ctx.globalAlpha = locked ? 1 : 0.6;
    ctx.lineWidth = 1.6;
    const arm = 7;
    ctx.beginPath();
    ctx.moveTo(-arm, 0);
    ctx.lineTo(arm, 0);
    ctx.moveTo(0, -arm);
    ctx.lineTo(0, arm);
    ctx.stroke();

    ctx.restore();
  }

  _drawBlocker(ctx, node) {
    ctx.save();
    ctx.translate(node.x, node.y);

    // Subtle dark drop shadow
    ctx.beginPath();
    ctx.arc(0, 4, node.radius + 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fill();

    // Obsidian stone pillar
    const grad = ctx.createRadialGradient(-6, -6, 3, 0, 0, node.radius);
    grad.addColorStop(0, '#33424d');
    grad.addColorStop(0.55, '#131d25');
    grad.addColorStop(1, '#070b10');
    ctx.beginPath();
    ctx.arc(0, 0, node.radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = '#6f552b';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Engraved bronze X sigil
    ctx.strokeStyle = 'rgba(180, 140, 75, 0.42)';
    ctx.lineWidth = 1.8;
    const s = node.radius * 0.42;
    ctx.beginPath();
    ctx.moveTo(-s, -s);
    ctx.lineTo(s, s);
    ctx.moveTo(s, -s);
    ctx.lineTo(-s, s);
    ctx.stroke();

    ctx.restore();
  }

  _drawEffects(ctx) {
    // Expanding shockwaves
    ctx.save();
    for (const w of this._particles.waves) {
      const t = w.life / w.duration;
      ctx.globalAlpha = (1 - t) * 0.72;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 3 * (1 - t) + 0.8;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Sparks
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this._particles.sparks) {
      const t = s.life / s.maxLife;
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * (1 - t * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
