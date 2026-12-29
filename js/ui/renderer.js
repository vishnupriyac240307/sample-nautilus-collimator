import { BEAM_COLORS, CONFIG } from '../core/config.js';
import { clamp } from '../engine/math.js';

/**
 * Layered HTML5 Canvas renderer for Nautilus Collimator.
 * Draws full-viewport abyssal backdrop, brass astrolabe chamber with
 * logarithmic Nautilus spiral, additive collimated beams, optical nodes,
 * particle FX, and diegetic interaction reticles.
 */
export class GameRenderer {
  constructor(canvasManager, particles, environment = null, vehicleRig = null, beamParticles = null) {
    this._cm = canvasManager;
    this._particles = particles;
    this._env = environment;
    this._rig = vehicleRig;
    this._beamParticles = beamParticles;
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

    // 1. Full-viewport layered abyssal trench background (CSS pixels)
    this._cm.beginScreenSpace();
    this._drawAbyssBackground(ctx, w, h, state);

    // 2. Centered world-space Nautilus chamber + maneuvering rig offset
    const shakeX =
      state.shakeIntensity > 0.01 ? (Math.random() - 0.5) * state.shakeIntensity : 0;
    const shakeY =
      state.shakeIntensity > 0.01 ? (Math.random() - 0.5) * state.shakeIntensity : 0;
    const rigX = state.rigOffset?.x ?? 0;
    const rigY = state.rigOffset?.y ?? 0;

    this._cm.beginWorldSpace(shakeX, shakeY, rigX, rigY);
    this._drawAmbientParticles(ctx, state.clock);
    if (this._rig) {
      this._drawVehicleRigBack(ctx, state);
    }
    this._drawChamberBase(ctx, state);
    if (this._rig) {
      this._drawVehicleRigFront(ctx, state);
    }
    this._drawBeams(ctx, state);
    if (this._beamParticles) {
      this._drawBeamParticles(ctx);
    }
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

    // 3. Subtle atmospheric depth rim & thermal bounce in screen space
    this._cm.beginScreenSpace();
    this._drawForegroundAtmosphere(ctx, w, h, state);
  }

  _drawAbyssBackground(ctx, w, h, state) {
    const clock = state.clock;
    const flash = state.resonanceFlash;
    const env = state.environment || {};
    const heat = clamp(env.heat ?? 0, 0, 1);
    const depthNorm = clamp(((env.depthMeters ?? 3200) - 3200) / 3600, 0, 1);

    // Layer 1: Deep ocean vertical gradient shifting darker with depth
    const topR = Math.round(13 - depthNorm * 6 + heat * 6);
    const topG = Math.round(44 - depthNorm * 14 + (flash > 0.05 ? 16 : 0));
    const topB = Math.round(64 - depthNorm * 16 - heat * 10);
    const midR = Math.round(5 - depthNorm * 2 + heat * 9);
    const midG = Math.round(21 - depthNorm * 7 + heat * 3);
    const midB = Math.round(35 - depthNorm * 10 - heat * 6);

    const oceanGrad = ctx.createLinearGradient(0, 0, 0, h);
    oceanGrad.addColorStop(0, `rgb(${topR}, ${topG}, ${topB})`);
    oceanGrad.addColorStop(0.46, `rgb(${midR}, ${midG}, ${midB})`);
    oceanGrad.addColorStop(1, `rgb(${Math.round(3 + heat * 14)}, ${Math.round(8 + heat * 4)}, 14)`);
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, w, h);

    // Layer 2: Ambient radial water glow behind chamber + pressure-zone depth wash
    const zoneKey = state.hazards?.pressureZoneKey || 'nominal';
    const zoneTint =
      zoneKey === 'downdraft'
        ? 'rgba(18, 36, 86, 0.24)'
        : zoneKey === 'upwelling'
          ? 'rgba(26, 98, 108, 0.22)'
          : 'rgba(20, 74, 96, 0.28)';
    const centerGlow = ctx.createRadialGradient(
      w * 0.5,
      h * 0.44,
      Math.min(w, h) * 0.04,
      w * 0.5,
      h * 0.48,
      Math.max(w, h) * 0.65
    );
    centerGlow.addColorStop(0, flash > 0.05 ? 'rgba(30, 108, 128, 0.34)' : zoneTint);
    centerGlow.addColorStop(0.58, 'rgba(6, 26, 40, 0.12)');
    centerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = centerGlow;
    ctx.fillRect(0, 0, w, h);

    // Layer 3: Slow drifting caustic sun shafts from the distant surface
    ctx.save();
    ctx.translate(w * 0.5, h * -0.14);
    ctx.globalCompositeOperation = 'screen';
    const rayAlphaBase = 0.062 - depthNorm * 0.022;
    const rayCount = 6;
    for (let i = 0; i < rayCount; i++) {
      const sway = Math.sin(clock * 0.15 + i * 1.28) * 0.085;
      const angle = (i - (rayCount - 1) / 2) * 0.21 + sway;
      ctx.save();
      ctx.rotate(angle);
      const length = Math.max(w, h) * 1.32;
      const grad = ctx.createLinearGradient(0, 0, 0, length);
      grad.addColorStop(0, `rgba(82, 224, 232, ${rayAlphaBase})`);
      grad.addColorStop(0.52, `rgba(34, 132, 160, ${rayAlphaBase * 0.36})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-42, 0);
      ctx.lineTo(42, 0);
      ctx.lineTo(148, length);
      ctx.lineTo(-148, length);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    if (!this._env) return;

    // Layer 4: Distant parallax abyssal canyon walls (shift subtly opposite rig steering)
    const rigX = state.rigOffset?.x ?? 0;
    const rigY = state.rigOffset?.y ?? 0;
    const swayX = Math.sin(clock * 0.11) * w * 0.008 - rigX * 0.35;
    const swayY = Math.cos(clock * 0.08) * h * 0.004 - rigY * 0.25;
    this._drawTrenchRidge(ctx, w, h, this._env.farRidgeLeft, 'left', '#05131f', 0.86, swayX * 0.5, swayY);
    this._drawTrenchRidge(ctx, w, h, this._env.farRidgeRight, 'right', '#05131f', 0.86, swayX * 0.5, swayY);

    // Layer 5: Mid-depth haze band & hydrothermal thermal underglow
    this._drawThermalUnderGlow(ctx, w, h, heat, clock);

    // Layer 6: Midground basalt shelves framing the chasm
    this._drawTrenchRidge(ctx, w, h, this._env.midRidgeLeft, 'left', '#07111a', 0.96, swayX, -rigY * 0.4);
    this._drawTrenchRidge(ctx, w, h, this._env.midRidgeRight, 'right', '#07111a', 0.96, swayX, -rigY * 0.4);

    // Layer 7: Vent mineral smoke plumes rising behind foreground spires
    this._drawVentPlumes(ctx, w, h, heat);

    // Layer 8: Trench floor contour
    this._drawTrenchFloor(ctx, w, h, heat);

    // Layer 9: Hydrothermal vent chimneys & deep-sea flora
    this._drawDeepSeaFlora(ctx, w, h, clock, heat);
    this._drawVentFormations(ctx, w, h, clock, heat);

    // Layer 10: Rising embers, hydrothermal bubbles & heat shimmer arcs
    this._drawVentParticles(ctx, w, h, clock, heat);

    // Layer 10b: Unstable trench vent telegraph rings & eruption columns
    if (state.hazards && state.hazards.ventPhase !== 'quiet') {
      this._drawVentHazardWarnings(ctx, w, h, clock, state.hazards);
    }

    // Layer 11: Multi-depth marine snow
    this._drawMarineSnow(ctx, w, h, clock);
  }

  _drawVentHazardWarnings(ctx, w, h, clock, haz) {
    const isErupting = haz.ventPhase === 'erupting';
    const isTelegraph = haz.ventPhase === 'telegraph';
    const sides =
      haz.ventSide === 'both' ? ['left', 'right'] : [haz.ventSide || 'left'];
    const intensity = clamp(haz.ventIntensity ?? 0, 0, 1);

    ctx.save();
    for (const side of sides) {
      const ventX = side === 'left' ? w * 0.105 : w * 0.895;
      const ventY = h * 0.72;
      const pulse = 0.6 + 0.4 * Math.sin(clock * (isErupting ? 18 : 9));

      // Expanding seismic danger rings telegraphing imminent/active vent eruption
      for (let i = 0; i < 2; i++) {
        const ringT = (clock * (isErupting ? 1.8 : 1.05) + i * 0.5) % 1;
        const ringR = 24 + ringT * Math.min(w, h) * (isErupting ? 0.28 : 0.18);
        ctx.globalAlpha = (1 - ringT) * (isErupting ? 0.55 : 0.36) * Math.max(0.35, intensity);
        ctx.strokeStyle = isErupting ? '#ff5e3a' : '#ffad4d';
        ctx.lineWidth = isErupting ? 3.2 : 2.2;
        ctx.beginPath();
        ctx.arc(ventX, ventY, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Dramatic upward eruption plume column during active surge
      if (isErupting) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.34 * intensity * pulse;
        const colW = Math.max(46, w * 0.08);
        const colGrad = ctx.createLinearGradient(ventX, h, ventX, h * 0.12);
        colGrad.addColorStop(0, 'rgba(255, 118, 42, 0.95)');
        colGrad.addColorStop(0.42, 'rgba(255, 82, 36, 0.45)');
        colGrad.addColorStop(1, 'rgba(255, 82, 36, 0)');
        ctx.fillStyle = colGrad;
        ctx.fillRect(ventX - colW * 0.5, h * 0.12, colW, h * 0.88);
        ctx.restore();
      }

      // Pulsing directional danger indicator strip along threatening wall
      if (isTelegraph || isErupting) {
        const edgeGrad =
          side === 'left'
            ? ctx.createLinearGradient(0, 0, 56, 0)
            : ctx.createLinearGradient(w, 0, w - 56, 0);
        edgeGrad.addColorStop(0, isErupting ? `rgba(255, 84, 48, ${0.32 * pulse})` : `rgba(255, 174, 76, ${0.22 * pulse})`);
        edgeGrad.addColorStop(1, 'rgba(255, 84, 48, 0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = edgeGrad;
        ctx.fillRect(side === 'left' ? 0 : w - 56, 0, 56, h);
      }
    }
    ctx.restore();
  }

  _drawTrenchRidge(ctx, w, h, points, side, color, alpha, offsetX = 0, offsetY = 0) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (side === 'left') {
      ctx.moveTo(0, h);
      ctx.lineTo(0, points[0].y * h + offsetY);
      for (const p of points) {
        ctx.lineTo(p.x * w + offsetX, p.y * h + offsetY);
      }
      ctx.lineTo(0, h);
    } else {
      ctx.moveTo(w, h);
      ctx.lineTo(w, points[0].y * h + offsetY);
      for (const p of points) {
        ctx.lineTo(p.x * w + offsetX, p.y * h + offsetY);
      }
      ctx.lineTo(w, h);
    }
    ctx.closePath();
    ctx.fill();

    // Faint cold rim highlight along cliff edge
    ctx.strokeStyle = 'rgba(72, 168, 194, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    points.forEach((p, idx) => {
      const px = p.x * w + offsetX;
      const py = p.y * h + offsetY;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  _drawThermalUnderGlow(ctx, w, h, heat, clock) {
    const pulse = 0.92 + 0.08 * Math.sin(clock * 2.1);
    const leftAlpha = (0.1 + heat * 0.28) * pulse;
    const rightAlpha = (0.1 + heat * 0.3) * (0.94 + 0.06 * Math.sin(clock * 2.4 + 1.2));

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Left vent thermal bloom
    const lg = ctx.createRadialGradient(w * 0.11, h * 0.92, 8, w * 0.11, h * 0.85, Math.max(w, h) * 0.36);
    lg.addColorStop(0, `rgba(255, 138, 62, ${leftAlpha})`);
    lg.addColorStop(0.45, `rgba(204, 72, 46, ${leftAlpha * 0.45})`);
    lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, w, h);

    // Right vent thermal bloom
    const rg = ctx.createRadialGradient(w * 0.89, h * 0.92, 8, w * 0.89, h * 0.85, Math.max(w, h) * 0.38);
    rg.addColorStop(0, `rgba(255, 148, 68, ${rightAlpha})`);
    rg.addColorStop(0.45, `rgba(196, 68, 48, ${rightAlpha * 0.45})`);
    rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);

    // Subtle cool-to-warm horizon band deep inside the chasm
    const band = ctx.createLinearGradient(0, h * 0.65, 0, h);
    band.addColorStop(0, 'rgba(8, 28, 42, 0)');
    band.addColorStop(
      1,
      `rgba(${Math.round(16 + heat * 62)}, ${Math.round(42 + heat * 20)}, ${Math.round(58 - heat * 18)}, ${0.24 + heat * 0.16})`
    );
    ctx.fillStyle = band;
    ctx.fillRect(0, h * 0.65, w, h * 0.35);

    ctx.restore();
  }

  _drawTrenchFloor(ctx, w, h, heat) {
    const pts = this._env.floorPoints;
    ctx.save();
    const grad = ctx.createLinearGradient(0, h * 0.86, 0, h);
    grad.addColorStop(0, '#07111a');
    grad.addColorStop(1, '#02060b');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (const p of pts) {
      ctx.lineTo(p.x * w, p.y * h);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Subtle mineral shelf rim catching ambient cyan + thermal amber
    ctx.strokeStyle =
      heat > 0.35
        ? `rgba(${Math.round(120 + heat * 120)}, ${Math.round(145 - heat * 25)}, ${Math.round(150 - heat * 85)}, 0.24)`
        : 'rgba(62, 180, 198, 0.16)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x * w, p.y * h);
      else ctx.lineTo(p.x * w, p.y * h);
    });
    ctx.stroke();
    ctx.restore();
  }

  _drawVentPlumes(ctx, w, h, heat) {
    const minDim = Math.min(w, h);
    ctx.save();
    for (const p of this._env.plumes) {
      const t = p.life / p.maxLife;
      const fade = Math.sin(clamp(t, 0, 1) * Math.PI);
      const px = p.x * w;
      const py = p.y * h;
      const r = p.radius * minDim * 1.15;

      const grad = ctx.createRadialGradient(px, py, r * 0.1, px, py, r);
      const warmMix = clamp((1 - t * 1.4) * heat * p.warmth, 0, 1);
      const cr = Math.round(28 + warmMix * 165);
      const cg = Math.round(42 + warmMix * 64);
      const cb = Math.round(54 - warmMix * 18);

      grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${fade * (0.34 + heat * 0.16)})`);
      grad.addColorStop(0.55, `rgba(${Math.round(18 + warmMix * 55)}, ${Math.round(28 + warmMix * 16)}, 38, ${fade * 0.22})`);
      grad.addColorStop(1, 'rgba(6, 14, 20, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawVentFormations(ctx, w, h, clock, heat) {
    ctx.save();
    for (const vent of this._env.vents) {
      const bx = vent.x * w;
      const by = vent.baseY * h + 18;
      const vh = vent.height * h;
      const vw = Math.max(24, vent.width * w);
      const topY = by - vh;
      const topW = vw * 0.44;
      const shimmer = 0.85 + 0.15 * Math.sin(clock * 4.2 + vent.phase);
      const glowStrength = vent.active ? clamp(0.18 + heat * 0.82, 0, 1) * shimmer : 0.08;

      // Sculpted basalt black-smoker chimney silhouette
      const bodyGrad = ctx.createLinearGradient(bx - vw, topY, bx + vw, by);
      bodyGrad.addColorStop(0, '#0a1621');
      bodyGrad.addColorStop(0.45, '#13212c');
      bodyGrad.addColorStop(1, '#040a10');

      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(bx - vw * 0.95, by);
      ctx.lineTo(bx - vw * 0.72, by - vh * 0.36);
      ctx.lineTo(bx - vw * 0.56, by - vh * 0.68);
      ctx.lineTo(bx - topW * 0.75, topY + vh * 0.08);
      ctx.lineTo(bx - topW * 0.52, topY);
      ctx.lineTo(bx + topW * 0.52, topY + vh * 0.02);
      ctx.lineTo(bx + topW * 0.78, topY + vh * 0.12);
      ctx.lineTo(bx + vw * 0.62, by - vh * 0.58);
      ctx.lineTo(bx + vw * 0.84, by - vh * 0.28);
      ctx.lineTo(bx + vw * 1.02, by);
      ctx.closePath();
      ctx.fill();

      // Subtle mineral strata ledge highlights facing the chasm center
      const rimDir = vent.side === 'left' ? 1 : -1;
      ctx.strokeStyle = vent.active
        ? `rgba(${Math.round(80 + heat * 165)}, ${Math.round(145 - heat * 20)}, ${Math.round(165 - heat * 95)}, ${0.18 + heat * 0.22})`
        : 'rgba(72, 140, 160, 0.12)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx + rimDir * topW * 0.5, topY + 2);
      ctx.lineTo(bx + rimDir * topW * 0.74, topY + vh * 0.11);
      ctx.lineTo(bx + rimDir * vw * 0.6, by - vh * 0.56);
      ctx.lineTo(bx + rimDir * vw * 0.82, by - vh * 0.28);
      ctx.stroke();

      // Volcanic fissure cracks along the chimney wall
      if (vent.active) {
        ctx.strokeStyle = `rgba(255, ${Math.round(115 + heat * 85)}, 42, ${glowStrength * 0.8})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(bx - rimDir * vw * 0.12, topY + vh * 0.18);
        ctx.lineTo(bx + rimDir * vw * 0.08, topY + vh * 0.36);
        ctx.lineTo(bx - rimDir * vw * 0.05, topY + vh * 0.58);
        ctx.stroke();

        // Superheated crater mouth glow
        const craterR = topW * (1.25 + heat * 0.9);
        const cg = ctx.createRadialGradient(bx, topY + 2, 1, bx, topY - 4, craterR);
        cg.addColorStop(0, `rgba(255, 240, 178, ${glowStrength * 0.95})`);
        cg.addColorStop(0.4, `rgba(255, 118, 42, ${glowStrength * 0.68})`);
        cg.addColorStop(1, 'rgba(255, 70, 20, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(bx, topY, craterR, 0, Math.PI * 2);
        ctx.fill();

        // Heat shimmer arcs rising above active vents during warming/surge
        if (heat > 0.28) {
          ctx.strokeStyle = `rgba(255, 186, 110, ${(heat - 0.28) * 0.24})`;
          ctx.lineWidth = 1.3;
          for (let s = 0; s < 2; s++) {
            const waveOffset = ((clock * 1.1 + vent.phase + s * 0.5) % 1);
            const wy = topY - waveOffset * vh * 0.48;
            const wr = topW * (0.65 + waveOffset * 0.7);
            ctx.globalAlpha = (1 - waveOffset) * 0.8;
            ctx.beginPath();
            ctx.arc(bx + Math.sin(clock * 4 + s * 2) * 3, wy, wr, Math.PI * 1.15, Math.PI * 1.85);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }
    }
    ctx.restore();
  }

  _drawDeepSeaFlora(ctx, w, h, clock, heat) {
    ctx.save();
    for (const s of this._env.flora) {
      const bx = s.x * w;
      const by = s.y * h;
      const sh = s.height * h;
      const sway = Math.sin(clock * 1.3 + s.phase) * (5 + heat * 4);
      const tx = bx + s.curve * w + sway;
      const ty = by - sh;

      ctx.strokeStyle = '#0e2833';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + sway * 0.4, by - sh * 0.5, tx, ty);
      ctx.stroke();

      // Tiny bioluminescent / crimson gill tip
      ctx.fillStyle =
        heat > 0.45
          ? `rgba(255, 122, 92, ${0.55 + heat * 0.35})`
          : 'rgba(62, 240, 228, 0.55)';
      ctx.beginPath();
      ctx.arc(tx, ty, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawVentParticles(ctx, w, h, clock, heat) {
    // Embers
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const e of this._env.embers) {
      const t = e.life / e.maxLife;
      const alpha = (1 - t) * (0.45 + heat * 0.55);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = t < 0.35 ? '#ffe79e' : '#ff7b3b';
      ctx.beginPath();
      ctx.arc(e.x * w, e.y * h, e.size * (1 - t * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Hydrothermal bubbles
    ctx.save();
    for (const b of this._env.bubbles) {
      const t = b.life / b.maxLife;
      const alpha = Math.sin(clamp(t, 0, 1) * Math.PI) * 0.46;
      const bx = b.x * w;
      const by = b.y * h;
      const br = b.radius * (0.85 + 0.15 * Math.sin(clock * 6 + b.phase));

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = 'rgba(175, 242, 250, 0.72)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(230, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(bx - br * 0.32, by - br * 0.32, Math.max(0.7, br * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawMarineSnow(ctx, w, h, clock) {
    ctx.save();
    for (const s of this._env.snow) {
      const twinkle = 0.72 + 0.28 * Math.sin(clock * 1.4 + s.phase);
      ctx.globalAlpha = s.alpha * twinkle * s.depth;
      ctx.fillStyle = '#c8ecf2';
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.radius * s.depth, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawForegroundAtmosphere(ctx, w, h, state) {
    const env = state.environment || {};
    const heat = clamp(env.heat ?? 0, 0, 1);

    // Subtle deep-sea perimeter vignette anchoring pressure immersion
    ctx.save();
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.46,
      Math.min(w, h) * 0.32,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, `rgba(1, 5, 10, ${0.42 + (env.pressureNorm ?? 0.2) * 0.14})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Faint warm hydrothermal wash licking the bottom corners during peak surge
    if (heat > 0.15) {
      ctx.globalCompositeOperation = 'screen';
      const cornerGrad = ctx.createLinearGradient(0, h, 0, h * 0.74);
      cornerGrad.addColorStop(0, `rgba(255, 128, 56, ${(heat - 0.15) * 0.12})`);
      cornerGrad.addColorStop(1, 'rgba(255, 128, 56, 0)');
      ctx.fillStyle = cornerGrad;
      ctx.fillRect(0, h * 0.74, w, h * 0.26);
    }

    // Subtle rising thermal distortion shimmer bands during high heat / vent eruptions
    if (heat > 0.45 || state.hazards?.ventPhase === 'erupting') {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 210, 150, ${0.06 + heat * 0.06})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const yBase = ((h - ((state.clock * 38 + i * (h * 0.25)) % h)) + h) % h;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 64) {
          const wy = yBase + Math.sin(x * 0.014 + state.clock * 3.6 + i * 1.4) * 5;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Pulsing pressure / critical hull warning perimeter animation
    const exposure = clamp(state.pressureExposure ?? 0, 0, 1);
    const hullLow = clamp((45 - (state.hullIntegrity ?? 100)) / 45, 0, 1);
    const dangerLevel = Math.max(exposure > 0.35 ? (exposure - 0.35) / 0.65 : 0, hullLow);
    if (dangerLevel > 0.05) {
      const pulse = 0.55 + 0.45 * Math.sin(state.clock * 7.5);
      const warnGrad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.34,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.66
      );
      warnGrad.addColorStop(0, 'rgba(255, 76, 54, 0)');
      warnGrad.addColorStop(1, `rgba(255, 76, 54, ${dangerLevel * 0.28 * pulse})`);
      ctx.fillStyle = warnGrad;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle narrow-trench boundary warning glow when rig contacts hull clearance limit
    const clampFlags = state.trenchClamp;
    if (clampFlags) {
      const pulse = 0.55 + 0.45 * Math.sin(state.clock * 10);
      const warnAlpha = 0.28 * pulse;
      if (clampFlags.left) {
        const g = ctx.createLinearGradient(0, 0, 72, 0);
        g.addColorStop(0, `rgba(255, 148, 72, ${warnAlpha})`);
        g.addColorStop(1, 'rgba(255, 148, 72, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 72, h);
      }
      if (clampFlags.right) {
        const g = ctx.createLinearGradient(w, 0, w - 72, 0);
        g.addColorStop(0, `rgba(255, 148, 72, ${warnAlpha})`);
        g.addColorStop(1, 'rgba(255, 148, 72, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(w - 72, 0, 72, h);
      }
      if (clampFlags.top) {
        const g = ctx.createLinearGradient(0, 0, 0, 62);
        g.addColorStop(0, `rgba(255, 148, 72, ${warnAlpha})`);
        g.addColorStop(1, 'rgba(255, 148, 72, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, 62);
      }
      if (clampFlags.bottom) {
        const g = ctx.createLinearGradient(0, h, 0, h - 62);
        g.addColorStop(0, `rgba(255, 148, 72, ${warnAlpha})`);
        g.addColorStop(1, 'rgba(255, 148, 72, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, h - 62, w, 62);
      }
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

  _drawVehicleRigBack(ctx, state) {
    const rig = this._rig;
    const cx = rig.centerX;
    const cy = rig.centerY;
    const R = rig.mainRadius;
    const heat = clamp(state.environment?.heat ?? 0, 0, 1);

    ctx.save();

    // Subtle submarine hull drop shadow uniting central chamber + side wings
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 16, R + 210, 118, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dorsal conning tower / submarine sail + hydrophone mast
    this._drawConningTower(ctx, cx, cy - R, state, heat);

    // Ventral keel beam & stabilizing dive skids
    this._drawVentralKeel(ctx, cx, cy + R, state, heat);

    // Structural horizontal stabilizer dive planes extending behind both wings
    this._drawHullStruts(ctx, rig, state, heat);

    // Shrouded port & starboard thruster pods with spinning brass propellers
    this._drawThrusterPod(ctx, 94, cy, 'left', rig.propAngle, state.allLocked, heat);
    this._drawThrusterPod(ctx, 1106, cy, 'right', -rig.propAngle, state.allLocked, heat);

    // Armored optical conduit bridges linking pods to central chamber
    this._drawBridgeConduits(ctx, rig, state);

    ctx.restore();
  }

  _drawConningTower(ctx, cx, topY, state, heat) {
    ctx.save();
    ctx.translate(cx, topY);

    // Faint rotating sonar ping arc above the mast
    const sweepAngle = -Math.PI * 0.85 + (Math.sin(this._rig.sonarSweep) * 0.5 + 0.5) * Math.PI * 0.7;
    ctx.strokeStyle = state.allLocked ? 'rgba(255, 203, 87, 0.42)' : 'rgba(62, 240, 228, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -34, 24, sweepAngle - 0.38, sweepAngle + 0.14);
    ctx.stroke();

    // Periscope / sonar mast
    ctx.strokeStyle = '#9b7b3d';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(0, -44);
    ctx.stroke();

    ctx.fillStyle = state.allLocked ? '#ffcb57' : '#3ef0e4';
    ctx.beginPath();
    ctx.arc(0, -45, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Armored brass conning sail silhouette
    const towerGrad = ctx.createLinearGradient(-74, -30, 74, 10);
    towerGrad.addColorStop(0, '#142632');
    towerGrad.addColorStop(0.5, '#2b404d');
    towerGrad.addColorStop(1, '#0d1a24');

    ctx.fillStyle = towerGrad;
    ctx.strokeStyle = heat > 0.45 ? '#e6b86a' : '#a98444';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-78, 12);
    ctx.quadraticCurveTo(-56, -24, -28, -26);
    ctx.lineTo(28, -26);
    ctx.quadraticCurveTo(56, -24, 78, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Illuminated bridge viewport slits
    const slitColor = state.allLocked ? '#ffdf85' : heat > 0.62 ? '#ff9d57' : '#4ff2e7';
    ctx.fillStyle = slitColor;
    for (const sx of [-22, 0, 22]) {
      ctx.beginPath();
      ctx.roundRect(sx - 7, -14, 14, 5, 2.5);
      ctx.fill();
    }

    // Subtle brass rivets along tower skirt
    ctx.fillStyle = '#d4ab5f';
    for (let rx = -52; rx <= 52; rx += 26) {
      ctx.beginPath();
      ctx.arc(rx, -2, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawVentralKeel(ctx, cx, bottomY, state, heat) {
    ctx.save();
    ctx.translate(cx, bottomY);

    // Armored keel cradle wrapping lower hull rim
    const keelGrad = ctx.createLinearGradient(-112, -8, 112, 34);
    keelGrad.addColorStop(0, '#0a1620');
    keelGrad.addColorStop(0.5, '#21323d');
    keelGrad.addColorStop(1, '#07111a');
    ctx.fillStyle = keelGrad;
    ctx.strokeStyle = heat > 0.35 ? '#d99a56' : '#8d6c34';
    ctx.lineWidth = 2.2;

    ctx.beginPath();
    ctx.moveTo(-118, -10);
    ctx.quadraticCurveTo(-84, 30, -44, 30);
    ctx.lineTo(44, 30);
    ctx.quadraticCurveTo(84, 30, 118, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ventral running lights / stabilizer lamps
    const lampColor = heat > 0.55 ? '#ff9c54' : state.allLocked ? '#ffcb57' : '#3ef0e4';
    ctx.fillStyle = lampColor;
    for (const lx of [-58, 0, 58]) {
      ctx.beginPath();
      ctx.roundRect(lx - 8, 16, 16, 4.5, 2.2);
      ctx.fill();
    }

    // Flank dive skids
    ctx.strokeStyle = '#6f552b';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-98, 22);
    ctx.lineTo(-144, 32);
    ctx.moveTo(98, 22);
    ctx.lineTo(144, 32);
    ctx.stroke();

    ctx.restore();
  }

  _drawHullStruts(ctx, rig, state, heat) {
    const cy = rig.centerY;
    const strokeCol = heat > 0.45 ? '#b3834a' : '#7a5d2e';

    ctx.save();
    // Port & starboard swept submarine hydroplane fins behind pods
    for (const dir of [-1, 1]) {
      const baseX = dir < 0 ? 164 : 1036;
      const finGrad = ctx.createLinearGradient(baseX, cy - 110, baseX + dir * 70, cy + 12);
      finGrad.addColorStop(0, '#102230');
      finGrad.addColorStop(1, '#223644');
      ctx.fillStyle = finGrad;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 2;

      // Upper swept hydroplane fin
      ctx.beginPath();
      ctx.moveTo(baseX - dir * 18, cy - 42);
      ctx.lineTo(baseX + dir * 48, cy - 92);
      ctx.lineTo(baseX + dir * 64, cy - 72);
      ctx.lineTo(baseX + dir * 24, cy - 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Structural twin vertical struts connecting collimator pod down to ballast tank
      ctx.strokeStyle = '#8b6a35';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(baseX - 24, cy + 44);
      ctx.lineTo(baseX - 24, cy + 108);
      ctx.moveTo(baseX + 24, cy + 44);
      ctx.lineTo(baseX + 24, cy + 108);
      ctx.stroke();

      ctx.strokeStyle = '#253947';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(baseX - 24, cy + 44);
      ctx.lineTo(baseX - 24, cy + 108);
      ctx.moveTo(baseX + 24, cy + 44);
      ctx.lineTo(baseX + 24, cy + 108);
      ctx.stroke();

      // Diagonal pressure brace from ballast tank back to main chamber ring
      ctx.strokeStyle = '#6f552b';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(baseX + dir * -42, cy + 122);
      ctx.lineTo(rig.centerX + dir * (rig.mainRadius - 24), cy + 132);
      ctx.stroke();

      // Upper truss strut from pod shoulder to main chamber ring
      ctx.strokeStyle = '#7e5f2e';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(baseX + dir * -32, cy - 46);
      ctx.lineTo(rig.centerX + dir * (rig.mainRadius - 20), cy - 86);
      ctx.stroke();

      // Subtle glowing pressure seam along diagonal brace when pressurized or locked
      if (state.allLocked || state.environment?.pressureNorm > 0.55) {
        ctx.strokeStyle = state.allLocked
          ? 'rgba(255, 203, 87, 0.55)'
          : 'rgba(62, 240, 228, 0.32)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(baseX + dir * -42, cy + 122);
        ctx.lineTo(rig.centerX + dir * (rig.mainRadius - 24), cy + 132);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawThrusterPod(ctx, x, y, side, propAngle, locked, heat) {
    const dir = side === 'left' ? -1 : 1;
    ctx.save();
    ctx.translate(x, y);

    // Armored shroud nacelle
    const nacGrad = ctx.createLinearGradient(0, -24, 0, 24);
    nacGrad.addColorStop(0, '#c8a156');
    nacGrad.addColorStop(0.5, '#3b2c14');
    nacGrad.addColorStop(1, '#8c6930');
    ctx.fillStyle = nacGrad;
    ctx.strokeStyle = '#1e160a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(dir < 0 ? -24 : -4, -22, 28, 44, 6);
    ctx.fill();
    ctx.stroke();

    // Animated spinning brass propeller blades
    ctx.save();
    ctx.translate(dir * 16, 0);
    const bladeScale = Math.sin(propAngle);
    ctx.fillStyle = locked ? '#ffe18c' : heat > 0.6 ? '#f0b16a' : '#d4ab5f';
    ctx.beginPath();
    ctx.ellipse(0, -9 * bladeScale, 3.2, Math.max(3, Math.abs(bladeScale) * 14), 0, 0, Math.PI * 2);
    ctx.ellipse(0, 9 * bladeScale, 3.2, Math.max(3, Math.abs(bladeScale) * 14), 0, 0, Math.PI * 2);
    ctx.fill();

    // Hub cone
    ctx.fillStyle = locked ? '#ffffff' : '#6f552b';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  _drawBridgeConduits(ctx, rig, state) {
    const cy = rig.centerY;
    const col = state.collimation || {};
    const stateColor = (pState, fallback) =>
      pState === 'optimal'
        ? '#52f59f'
        : pState === 'over'
          ? '#ff9854'
          : pState === 'under'
            ? '#52b8e8'
            : fallback;
    const bridges = [
      {
        x1: 214,
        x2: rig.centerX - rig.mainRadius + 4,
        color: state.allLocked ? '#ffcb57' : stateColor(col.portState, rig.chambers[0].accentColor),
        energy: rig.chambers[0].energy,
      },
      {
        x1: rig.centerX + rig.mainRadius - 4,
        x2: 986,
        color: state.allLocked ? '#ffcb57' : stateColor(col.stbdState, rig.chambers[1].accentColor),
        energy: rig.chambers[1].energy,
      },
    ];

    ctx.save();
    for (const b of bridges) {
      const len = b.x2 - b.x1;
      // Outer steel housing flange
      ctx.fillStyle = '#182b38';
      ctx.strokeStyle = '#9e7939';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(b.x1, cy - 22, len, 44, 6);
      ctx.fill();
      ctx.stroke();

      // Inner dark optical glass channel
      ctx.fillStyle = '#040e17';
      ctx.beginPath();
      ctx.roundRect(b.x1 + 4, cy - 11, len - 8, 22, 4);
      ctx.fill();

      // Glowing coherent energy bus flowing between pod & main chamber
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = 0.25 + b.energy * 0.6;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(b.x1 + 8, cy);
      ctx.lineTo(b.x2 - 8, cy);
      ctx.stroke();

      ctx.globalAlpha = 0.55 + b.energy * 0.45;
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(b.x1 + 8, cy);
      ctx.lineTo(b.x2 - 8, cy);
      ctx.stroke();
      ctx.restore();

      // Brass bolt collars at conduit seams
      ctx.fillStyle = '#d4ab5f';
      for (const sx of [b.x1 + 7, b.x2 - 7]) {
        ctx.fillRect(sx - 2.5, cy - 24, 5, 48);
      }

      // Subtle animated pulse dot traveling along conduit
      const travel = (state.clock * 90) % Math.max(12, len - 16);
      ctx.fillStyle = b.color;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(b.x1 + 8 + travel, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  _drawVehicleRigFront(ctx, state) {
    const rig = this._rig;
    const selectedId = state.selectedComponent?.id || null;
    const hoveredId = state.hoveredComponent?.id || null;

    // 1. Two connected collimator chamber pods (Port & Starboard)
    for (const pod of rig.chambers) {
      this._drawCollimatorPod(ctx, pod, state.clock);
      if (pod.id === selectedId || pod.id === hoveredId) {
        this._drawPodSelectionHalo(ctx, pod, pod.id === hoveredId, state.clock);
      }
    }

    // 2. Two cylindrical ballast tanks with live hydrostatic seawater fill
    for (const tank of rig.ballastTanks) {
      this._drawBallastTank(ctx, tank, state.clock);
      if (tank.id === selectedId || tank.id === hoveredId) {
        this._drawTankSelectionHalo(ctx, tank, tank.id === hoveredId, state.clock);
      }
    }

    // 3. Directional beam indicators (conduits + outer hull alignment chevrons)
    this._drawDirectionalIndicators(ctx, rig.conduitIndicators, state.clock);
    this._drawDirectionalIndicators(ctx, rig.nodeIndicators, state.clock);

    // 4. Rig particle emitters (ballast purge bubbles, thruster wakes, conduit sparks)
    this._drawRigParticles(ctx, rig.emitters);
  }

  _drawPodSelectionHalo(ctx, pod, isHovered, clock) {
    ctx.save();
    ctx.translate(pod.x, pod.y);
    ctx.rotate(clock * (isHovered ? 0.65 : 0.35));
    ctx.strokeStyle = isHovered ? 'rgba(62, 240, 228, 0.9)' : 'rgba(255, 203, 87, 0.85)';
    ctx.lineWidth = 2.4;
    const r = pod.radius + 13;
    for (let i = 0; i < 4; i++) {
      const a = i * (Math.PI / 2) + 0.28;
      ctx.beginPath();
      ctx.arc(0, 0, r, a, a + 0.56);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawTankSelectionHalo(ctx, tank, isHovered, clock) {
    const hw = tank.width * 0.5 + 8;
    const hh = tank.height * 0.5 + 8;
    const pulse = 0.65 + 0.35 * Math.sin(clock * 6);
    ctx.save();
    ctx.translate(tank.x, tank.y);
    ctx.strokeStyle = isHovered
      ? `rgba(62, 240, 228, ${0.65 + pulse * 0.3})`
      : `rgba(255, 203, 87, ${0.6 + pulse * 0.3})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, hw * 2, hh * 2, hh);
    ctx.stroke();
    ctx.restore();
  }

  _drawCollimatorPod(ctx, pod, clock) {
    const R = pod.radius;
    const isLocked = pod.state === 'locked';
    const isThermal = pod.state === 'thermal';
    const pulse = 0.88 + 0.12 * Math.sin(clock * (isLocked ? 7 : 3.2) + (pod.side === 'port' ? 0 : 1.7));

    ctx.save();
    ctx.translate(pod.x, pod.y);

    // Outer ambient glow reflecting current visual state
    if (pod.energy > 0.08 || isThermal) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glowR = R + 22 + pod.energy * 14;
      const aura = ctx.createRadialGradient(0, 0, R * 0.45, 0, 0, glowR);
      aura.addColorStop(
        0,
        isLocked
          ? 'rgba(255, 203, 87, 0.36)'
          : isThermal
            ? 'rgba(255, 138, 62, 0.28)'
            : 'rgba(62, 240, 228, 0.24)'
      );
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Heavy riveted brass bezel housing
    const bezelGrad = ctx.createLinearGradient(-R, -R, R, R);
    bezelGrad.addColorStop(0, '#8d6c32');
    bezelGrad.addColorStop(0.28, '#f2d99b');
    bezelGrad.addColorStop(0.55, '#5c4218');
    bezelGrad.addColorStop(0.84, '#d4ab5f');
    bezelGrad.addColorStop(1, '#4c3513');
    ctx.fillStyle = bezelGrad;
    ctx.beginPath();
    ctx.arc(0, 0, R + 6, 0, Math.PI * 2);
    ctx.fill();

    // Recessed glass optical chamber interior
    ctx.fillStyle = '#061522';
    ctx.beginPath();
    ctx.arc(0, 0, R - 4, 0, Math.PI * 2);
    ctx.fill();

    // Internal radial charge/energy ring
    ctx.beginPath();
    ctx.arc(0, 0, R - 11, -Math.PI / 2, -Math.PI / 2 + pod.energy * Math.PI * 2);
    ctx.strokeStyle = isLocked ? '#ffe082' : isThermal ? '#ff9d57' : pod.accentColor;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Rotating internal collimator iris shutter blades
    ctx.save();
    ctx.rotate(pod.rotorAngle);
    ctx.strokeStyle = isLocked ? 'rgba(255, 224, 130, 0.72)' : 'rgba(130, 214, 226, 0.42)';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
      ctx.lineTo(Math.cos(a + 0.35) * (R - 17), Math.sin(a + 0.35) * (R - 17));
      ctx.stroke();
    }
    ctx.restore();

    // Center focusing lens core
    const coreGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 22 * pulse);
    coreGrad.addColorStop(0, '#ffffff');
    coreGrad.addColorStop(0.45, isLocked ? '#ffcb57' : isThermal ? '#ff924d' : pod.accentColor);
    coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = 0.35 + pod.energy * 0.65;
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 22 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Brass rim bolts
    ctx.fillStyle = '#3b2910';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (R + 1), Math.sin(a) * (R + 1), 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Small engraved role indicator below pod bezel ('IN' / 'OUT')
    ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isLocked ? '#ffdf85' : 'rgba(212, 232, 238, 0.72)';
    ctx.fillText(pod.role === 'intake' ? 'COL-A' : 'COL-B', 0, R + 17);

    ctx.restore();
  }

  _drawBallastTank(ctx, tank, clock) {
    const hw = tank.width * 0.5;
    const hh = tank.height * 0.5;
    const r = hh;
    const isVenting = tank.state === 'venting';
    const isPressurized = tank.state === 'pressurized';

    ctx.save();
    ctx.translate(tank.x, tank.y);

    // Top purge valve nozzle
    ctx.fillStyle = isVenting ? '#f2d99b' : '#8b6a35';
    ctx.fillRect(tank.side === 'port' ? -36 : 26, -hh - 8, 10, 9);

    // Outer cylindrical steel-and-brass capsule body
    const hullGrad = ctx.createLinearGradient(0, -hh, 0, hh);
    hullGrad.addColorStop(0, '#364d5c');
    hullGrad.addColorStop(0.5, '#192a36');
    hullGrad.addColorStop(1, '#09141d');
    ctx.fillStyle = hullGrad;
    ctx.strokeStyle = isVenting ? '#ffba75' : isPressurized ? '#5ceae0' : '#b58e48';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, tank.width, tank.height, r);
    ctx.fill();
    ctx.stroke();

    // Recessed sight-glass window showing live seawater fill & sloshing surface
    const winW = tank.width - 34;
    const winH = tank.height - 16;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-winW * 0.5, -winH * 0.5, winW, winH, 6);
    ctx.clip();

    // Dark interior backing
    ctx.fillStyle = '#030b12';
    ctx.fillRect(-winW * 0.5, -winH * 0.5, winW, winH);

    // Animated seawater level
    const waterTopY = winH * 0.5 - winH * tank.fill;
    const slosh = Math.sin(clock * 2.8 + tank.sloshPhase) * 2.2;
    const waterGrad = ctx.createLinearGradient(0, waterTopY, 0, winH * 0.5);
    waterGrad.addColorStop(0, isVenting ? '#ffd38a' : '#58f3e8');
    waterGrad.addColorStop(1, isVenting ? '#c96b2e' : '#0f566e');
    ctx.fillStyle = waterGrad;
    ctx.beginPath();
    ctx.moveTo(-winW * 0.5, winH * 0.5);
    ctx.lineTo(-winW * 0.5, waterTopY + slosh);
    ctx.quadraticCurveTo(0, waterTopY - slosh, winW * 0.5, waterTopY + slosh * 0.6);
    ctx.lineTo(winW * 0.5, winH * 0.5);
    ctx.closePath();
    ctx.fill();

    // Subtle horizontal sight-glass graduation marks
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    for (const frac of [0.25, 0.5, 0.75]) {
      const ly = winH * 0.5 - winH * frac;
      ctx.beginPath();
      ctx.moveTo(-winW * 0.5, ly);
      ctx.lineTo(-winW * 0.5 + 8, ly);
      ctx.moveTo(winW * 0.5 - 8, ly);
      ctx.lineTo(winW * 0.5, ly);
      ctx.stroke();
    }

    // Optimal target pressure notch line (glows green/gold when chamber hits optimal pressure!)
    const goalY = winH * 0.5 - winH * clamp(tank.goalFill ?? 0.5, 0.12, 0.92);
    const isOpt = tank.pressureState === 'optimal';
    const isOver = tank.pressureState === 'over';
    ctx.strokeStyle = isOpt ? '#52f59f' : isOver ? '#ff9854' : '#ffe082';
    ctx.lineWidth = isOpt ? 2.6 : 1.9;
    ctx.beginPath();
    ctx.moveTo(-winW * 0.5, goalY);
    ctx.lineTo(winW * 0.5, goalY);
    ctx.stroke();
    ctx.restore();

    // Brass structural saddle straps
    ctx.fillStyle = '#c59d52';
    for (const sx of [-winW * 0.5 - 2, winW * 0.5 - 2]) {
      ctx.fillRect(sx, -hh + 1, 4, tank.height - 2);
    }

    // Status LED reflecting chamber pressure state
    const ledX = tank.side === 'port' ? hw - 9 : -hw + 9;
    ctx.fillStyle = isOpt
      ? '#52f59f'
      : isOver
        ? '#ff8a4c'
        : isVenting
          ? '#ffd38a'
          : '#52b8e8';
    ctx.beginPath();
    ctx.arc(ledX, 0, 3.4, 0, Math.PI * 2);
    ctx.fill();

    // Concise pressure readout & state tag below each ballast tank
    const arrow = isOpt ? '●' : isOver ? '▼' : '▲';
    const tag = `${tank.side === 'port' ? 'A' : 'B'} ${arrow} ${tank.pressureMPa.toFixed(0)}MPa`;
    ctx.font = '700 8.5px "Cascadia Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isOpt ? '#52f59f' : isOver ? '#ffb16b' : 'rgba(182, 234, 246, 0.88)';
    ctx.fillText(tag, 0, hh + 12);

    // Subtle valve purge flare when actively venting
    if (tank.ventFlash > 0.05) {
      ctx.fillStyle = `rgba(182, 244, 255, ${tank.ventFlash * 0.55})`;
      const vx = tank.side === 'port' ? -31 : 31;
      ctx.beginPath();
      ctx.arc(vx, -hh - 10, 6 + tank.ventFlash * 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawDirectionalIndicators(ctx, indicators, clock) {
    if (!indicators || !indicators.length) return;
    ctx.save();
    for (const ind of indicators) {
      const pulse = 0.6 + 0.4 * Math.sin(clock * 4 + ind.pulsePhase);
      const scale = ind.group === 'conduit' ? 0.92 : 1.05;
      const offset = ind.group === 'conduit' ? Math.sin(ind.pulsePhase) * 2.5 : 0;

      ctx.save();
      ctx.translate(ind.x, ind.y);
      ctx.rotate(ind.angle);
      ctx.translate(offset, 0);
      ctx.scale(scale, scale);

      ctx.globalAlpha = clamp(ind.intensity * (ind.state === 'inactive' ? 0.55 : pulse), 0.18, 1);
      ctx.strokeStyle = ind.color;
      ctx.fillStyle = ind.color;
      ctx.lineWidth = ind.group === 'conduit' ? 2.4 : 2.1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (ind.group === 'conduit') {
        // Sleek directional chevron pointing along conduit beam flow
        ctx.beginPath();
        ctx.moveTo(-5, -6);
        ctx.lineTo(3, 0);
        ctx.lineTo(-5, 6);
        ctx.stroke();
      } else {
        // Outer hull triangular directional marker for emitter / receiver alignment
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-5, -5.5);
        ctx.lineTo(-2.5, 0);
        ctx.lineTo(-5, 5.5);
        ctx.closePath();
        if (ind.state === 'locked' || ind.state === 'aligned') {
          ctx.fill();
        } else {
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawRigParticles(ctx, emitters) {
    ctx.save();
    for (const em of emitters) {
      for (const p of em.particles) {
        const t = p.life / p.maxLife;
        const alpha = (1 - t) * (em.kind === 'spark' ? 0.9 : 0.62);
        ctx.globalAlpha = alpha;
        if (em.kind === 'bubble' || em.kind === 'wake') {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius * (0.8 + t * 0.45), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius * (1 - t * 0.45), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  _drawChamberBase(ctx, state) {
    const cx = CONFIG.CHAMBER_CENTER_X;
    const cy = CONFIG.CHAMBER_CENTER_Y;
    // Temperature-driven subtle brass housing expansion/contraction (optical nodes stay exact)
    const thermalScale = clamp(state.hazards?.chamberScale ?? 1, 0.96, 1.04);
    const R = CONFIG.CHAMBER_RADIUS * thermalScale;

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

    // Inner glowing rim seam (cool cyan top, subtle thermal amber bounce below)
    const heat = clamp(state.environment?.heat ?? 0, 0, 1);
    if (heat > 0.1 && !state.allLocked) {
      const rimBounce = ctx.createLinearGradient(cx, cy - R, cx, cy + R);
      rimBounce.addColorStop(0, 'rgba(62, 240, 228, 0.34)');
      rimBounce.addColorStop(0.65, 'rgba(62, 240, 228, 0.22)');
      rimBounce.addColorStop(1, `rgba(255, 148, 72, ${0.24 + heat * 0.36})`);
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = rimBounce;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Subtle outer brass bevel warm bounce from nearby vents
      ctx.beginPath();
      ctx.arc(cx, cy, R + 16, Math.PI * 0.12, Math.PI * 0.88);
      ctx.strokeStyle = `rgba(255, 138, 56, ${heat * 0.32})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = state.allLocked
        ? 'rgba(255, 203, 87, 0.72)'
        : 'rgba(62, 240, 228, 0.28)';
      ctx.lineWidth = state.allLocked ? 2.5 : 1.5;
      ctx.stroke();
    }

    // Thermal expansion/contraction structural stress arcs
    const hazState = state.hazards?.thermalState || 'nominal';
    if (hazState !== 'nominal') {
      const stressPulse = 0.55 + 0.45 * Math.sin(state.clock * 5.2);
      const isExp = hazState === 'expanding';
      ctx.save();
      ctx.strokeStyle = isExp
        ? `rgba(255, 132, 58, ${0.42 * stressPulse})`
        : `rgba(104, 214, 255, ${0.42 * stressPulse})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 12]);
      ctx.beginPath();
      ctx.arc(cx, cy, R + 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Subtle diegetic depth / thermal micro-arc on outer compass housing
    const tempNorm = clamp(state.environment?.tempNorm ?? 0, 0, 1);
    const pressNorm = clamp(state.environment?.pressureNorm ?? 0, 0, 1);
    ctx.save();
    ctx.lineCap = 'round';
    // Left outer pressure bracket arc
    ctx.beginPath();
    ctx.arc(cx, cy, R + 24, Math.PI * 0.72, Math.PI * 1.28);
    ctx.strokeStyle = 'rgba(212, 171, 95, 0.16)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R + 24, Math.PI * 1.28 - pressNorm * Math.PI * 0.56, Math.PI * 1.28);
    ctx.strokeStyle = 'rgba(62, 240, 228, 0.56)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Right outer thermal bracket arc
    ctx.beginPath();
    ctx.arc(cx, cy, R + 24, -Math.PI * 0.28, Math.PI * 0.28);
    ctx.strokeStyle = 'rgba(212, 171, 95, 0.16)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R + 24, Math.PI * 0.28 - tempNorm * Math.PI * 0.56, Math.PI * 0.28);
    ctx.strokeStyle = tempNorm > 0.55 ? 'rgba(255, 138, 62, 0.72)' : 'rgba(72, 210, 222, 0.56)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  _drawBeams(ctx, state) {
    if (!state.rays.length && (!state.sideRays || !state.sideRays.length)) return;

    const col = state.collimation || {};
    const quality = clamp(col.quality ?? 0.85, 0, 1);
    const bloomW = col.bloomWidthPx ?? 18;
    const midW = col.beamWidthPx ?? 6.5;
    const coreW = col.coreWidthPx ?? 2.2;
    const scatterAlpha = col.scatterAlpha ?? 0;
    const wobbleAmp = col.wobbleAmp ?? 0;
    const isCollimated = col.beamState === 'collimated';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    // Parallel / diverging outer bundle ray trajectories (visually converge as ballast aligns!)
    if (state.sideRays && state.sideRays.length > 0) {
      for (const sr of state.sideRays) {
        const palette = BEAM_COLORS[sr.color] || BEAM_COLORS.cyan;
        const outer = Math.abs(sr.spreadNorm || 0) > 0.7;
        const alpha = isCollimated
          ? outer ? 0.34 : 0.48
          : outer ? 0.24 : 0.34;
        ctx.strokeStyle = palette.mid;
        ctx.lineWidth = outer ? 1.25 : 1.7;
        ctx.globalAlpha = alpha;
        if (!isCollimated && outer) {
          ctx.setLineDash([8, 6]);
        } else {
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.moveTo(sr.x1, sr.y1);
        ctx.lineTo(sr.x2, sr.y2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    const pulseSpeed = 210 + quality * 110;

    for (const ray of state.rays) {
      const palette = BEAM_COLORS[ray.color] || BEAM_COLORS.cyan;
      const dx = ray.x2 - ray.x1;
      const dy = ray.y2 - ray.y1;
      const len = Math.hypot(dx, dy);

      // Lateral normal used for subtle pressure-imbalance beam shimmer
      const nx = len > 1 ? -dy / len : 0;
      const ny = len > 1 ? dx / len : 0;
      const wobble =
        wobbleAmp > 0.08
          ? Math.sin(state.clock * 14 + ray.depth * 2.1) * wobbleAmp
          : 0;
      const mx = (ray.x1 + ray.x2) * 0.5 + nx * wobble;
      const my = (ray.y1 + ray.y2) * 0.5 + ny * wobble;

      const traceRayPath = () => {
        ctx.beginPath();
        ctx.moveTo(ray.x1, ray.y1);
        if (wobble !== 0 && len > 24) {
          ctx.quadraticCurveTo(mx, my, ray.x2, ray.y2);
        } else {
          ctx.lineTo(ray.x2, ray.y2);
        }
      };

      // Pass 0: Wide feathered scatter halo when ballast chambers are defocused
      if (scatterAlpha > 0.03) {
        ctx.strokeStyle = palette.glow;
        ctx.lineWidth = bloomW * 1.45;
        ctx.globalAlpha = scatterAlpha * 0.55;
        traceRayPath();
        ctx.stroke();
      }

      // Pass 1: Atmospheric optical bloom driven by ballast collimation width
      ctx.strokeStyle = palette.glow;
      ctx.lineWidth = bloomW;
      ctx.globalAlpha = 0.22 + quality * 0.12;
      traceRayPath();
      ctx.stroke();

      // Pass 2: Main beam ribbon (visibly narrows from ~14.8px → ~2.2px!)
      ctx.strokeStyle = palette.mid;
      ctx.lineWidth = midW;
      ctx.globalAlpha = 0.62 + quality * 0.28;
      traceRayPath();
      ctx.stroke();

      // Pass 3: Incandescent coherent core
      ctx.strokeStyle = isCollimated ? '#ffffff' : palette.core;
      ctx.lineWidth = coreW;
      ctx.globalAlpha = 0.78 + quality * 0.22;
      traceRayPath();
      ctx.stroke();

      // Traveling photon pulse packet along segment
      if (len > 36) {
        const travel = (state.clock * pulseSpeed + ray.depth * 90) % len;
        const px = ray.x1 + (dx / len) * travel;
        const py = ray.y1 + (dy / len) * travel;
        const tailLen = Math.min(isCollimated ? 34 : 20, travel);
        const tx = ray.x1 + (dx / len) * (travel - tailLen);
        const ty = ray.y1 + (dy / len) * (travel - tailLen);

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isCollimated ? 3.0 : Math.max(2.6, coreW * 0.9);
        ctx.globalAlpha = isCollimated ? 0.82 : 0.45;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(px, py);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  _drawBeamParticles(ctx) {
    const list = this._beamParticles?.particles;
    if (!list || !list.length) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (const p of list) {
      const t = p.dist / Math.max(1, p.length);
      const fade = Math.sin(clamp(t, 0, 1) * Math.PI);
      const tailLen = Math.min(p.tail, p.dist);
      const tx = p.x - p.dx * tailLen;
      const ty = p.y - p.dy * tailLen;

      // Velocity streak along ray trajectory
      ctx.strokeStyle = p.glow;
      ctx.lineWidth = p.isAxis ? 2.4 : 1.5;
      ctx.globalAlpha = fade * (p.isAxis ? 0.72 : 0.48);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      // Bright traveling photon head
      ctx.fillStyle = p.color;
      ctx.globalAlpha = fade * (p.isAxis ? 0.96 : 0.74);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.72, 0, Math.PI * 2);
      ctx.fill();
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
              : hit.kind === 'clip'
                ? 8.5 * pulse
                : 9;

      const grad = ctx.createRadialGradient(hit.x, hit.y, 1, hit.x, hit.y, r);
      grad.addColorStop(
        0,
        hit.kind === 'mismatch' ? '#ffffff' : hit.kind === 'clip' ? '#ffd480' : palette.core
      );
      grad.addColorStop(0.45, hit.kind === 'clip' ? '#ff8b4a' : palette.mid);
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.globalAlpha =
        hit.kind === 'absorb' || hit.kind === 'wall' ? 0.55 : hit.kind === 'clip' ? 0.72 : 0.9;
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

      if (isHovered || isSelected) {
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
          this._drawReceiver(ctx, node, state.clock, state.apertureReports?.[node.id] || null);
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

  _drawReceiver(ctx, node, clock, report = null) {
    const colorKey = node.requiredColor === 'any' ? 'cyan' : node.requiredColor;
    const palette = BEAM_COLORS[colorKey] || BEAM_COLORS.cyan;
    const charge = clamp(node.charge, 0, 1);
    const locked = charge >= 0.99;
    const apR = node.apertureRadius ?? CONFIG.COLLIMATION.APERTURE_RADIUS_PX;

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

    // Center target aperture collimator slit ring + iris jaws
    ctx.strokeStyle =
      report?.status === 'aligned' || locked
        ? '#52f59f'
        : report?.status === 'clipped' || report?.status === 'partial'
          ? '#ffad5e'
          : 'rgba(212, 171, 95, 0.52)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, apR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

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

    // Compact aperture capture pip badge when beam interacts with this receiver
    if (report && (report.raysEntering > 0 || report.raysClipped > 0)) {
      ctx.globalAlpha = 0.95;
      ctx.font = '700 8.5px "Cascadia Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = `${report.raysEntering}/${report.totalRays}`;
      ctx.fillStyle =
        report.status === 'aligned'
          ? '#52f59f'
          : report.status === 'partial'
            ? '#ffe082'
            : '#ff9c54';
      ctx.fillText(label, 0, node.radius + 16);
    }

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
