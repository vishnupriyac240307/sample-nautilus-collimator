import { ROMAN_NUMERALS } from '../core/config.js';
import { GAME_PHASES, isLevelUnlocked } from '../core/state.js';

/**
 * Controls DOM overlays, HUD metrics, buttons, and chamber selection chips.
 */
export class HudController {
  constructor(callbacks) {
    this._cb = callbacks;

    this.hud = document.getElementById('hud');
    this.controlsBar = document.getElementById('controls-bar');
    this.selectedBadgeEl = document.getElementById('hud-selected');
    this.hazardBannerEl = document.getElementById('hud-hazard');
    this.hazardTextEl = document.getElementById('hud-hazard-text');
    this.tutorialEl = document.getElementById('hud-tutorial');
    this.tutorialStepEl = document.getElementById('hud-tutorial-step');
    this.tutorialTextEl = document.getElementById('hud-tutorial-text');
    this.telemetry = document.getElementById('telemetry');

    this.depthEl = document.getElementById('hud-depth');
    this.pressureEl = document.getElementById('hud-pressure');
    this.pressureBarEl = document.getElementById('hud-pressure-bar');
    this.pressureZoneEl = document.getElementById('hud-pressure-zone');
    this.pressureFillEl = document.getElementById('gauge-pressure-fill');

    this.thermalCard = document.querySelector('.telemetry-thermal');
    this.tempEl = document.getElementById('hud-temp');
    this.tempFillEl = document.getElementById('gauge-temp-fill');
    this.thermalPhaseEl = document.getElementById('hud-thermal-phase');
    this.thermalStrainEl = document.getElementById('hud-thermal-strain');
    this.ventStateEl = document.getElementById('hud-vent-state');

    this.chamberEl = document.getElementById('hud-chamber');
    this.chamberNameEl = document.getElementById('hud-chamber-name');
    this.receiversEl = document.getElementById('hud-receivers');
    this.movesEl = document.getElementById('hud-moves');
    this.parEl = document.getElementById('hud-par');
    this.timeEl = document.getElementById('hud-time');
    this.beamWidthEl = document.getElementById('hud-beam-width');
    this.apertureEl = document.getElementById('hud-aperture');
    this.hullEl = document.getElementById('hud-hull');
    this.scoreEl = document.getElementById('hud-score');
    this.balanceAEl = document.getElementById('hud-balance-a');
    this.balanceBEl = document.getElementById('hud-balance-b');

    this.btnStabilize = document.getElementById('btn-stabilize');
    this.btnEmergencyTrim = document.getElementById('btn-emergency-trim');
    this.btnHelp = document.getElementById('btn-help');
    this.btnHint = document.getElementById('btn-hint');
    this.btnReset = document.getElementById('btn-reset');
    this.btnAudio = document.getElementById('btn-audio');
    this.iconAudioOn = document.getElementById('icon-audio-on');
    this.iconAudioOff = document.getElementById('icon-audio-off');
    this.btnPause = document.getElementById('btn-pause');

    this.overlayMenu = document.getElementById('overlay-menu');
    this.overlayPause = document.getElementById('overlay-pause');
    this.overlayComplete = document.getElementById('overlay-level-complete');
    this.overlayGameOver = document.getElementById('overlay-game-over');
    this.overlayHelp = document.getElementById('overlay-help');
    this.overlayVictory = document.getElementById('overlay-victory');

    this.chamberButtons = document.getElementById('chamber-buttons');

    this.completeEyebrow = document.getElementById('complete-eyebrow');
    this.completeTitle = document.getElementById('complete-title');
    this.completeStars = document.getElementById('complete-stars');
    this.completeMoves = document.getElementById('complete-moves');
    this.completePar = document.getElementById('complete-par');
    this.completeTime = document.getElementById('complete-time');
    this.completeScore = document.getElementById('complete-score');
    this.completeRating = document.getElementById('complete-rating');
    this.completeRewards = document.getElementById('complete-rewards');
    this.btnNext = document.getElementById('btn-next');

    this.victoryStars = document.getElementById('victory-stars');
    this.victoryMoves = document.getElementById('victory-moves');
    this.victoryTime = document.getElementById('victory-time');

    this._lastTimeText = '';
    this._lastEnvUpdate = 0;
    this._horizontalGauges = false;
    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById('btn-start')?.addEventListener('click', () => this._cb.onStart?.());
    document.getElementById('btn-resume')?.addEventListener('click', () => this._cb.onResume?.());
    document.getElementById('btn-pause-reset')?.addEventListener('click', () => this._cb.onReset?.());
    document.getElementById('btn-pause-menu')?.addEventListener('click', () => this._cb.onMenu?.());
    document.getElementById('btn-next')?.addEventListener('click', () => this._cb.onNext?.());
    document.getElementById('btn-replay')?.addEventListener('click', () => this._cb.onReset?.());
    document.getElementById('btn-gameover-retry')?.addEventListener('click', () => this._cb.onReset?.());
    document.getElementById('btn-gameover-menu')?.addEventListener('click', () => this._cb.onMenu?.());
    document.getElementById('btn-play-again')?.addEventListener('click', () => this._cb.onStart?.(0));
    document.getElementById('btn-victory-menu')?.addEventListener('click', () => this._cb.onMenu?.());

    this.btnStabilize?.addEventListener('click', () => this._cb.onStabilizePressure?.());
    this.btnEmergencyTrim?.addEventListener('click', () => this._cb.onEmergencyCorrect?.());
    this.btnHelp?.addEventListener('click', () => this._cb.onToggleHelp?.());
    document.getElementById('btn-help-close')?.addEventListener('click', () => this._cb.onToggleHelp?.());
    this.btnHint?.addEventListener('click', () => this._cb.onToggleHint?.());
    this.btnReset?.addEventListener('click', () => this._cb.onReset?.());
    this.btnAudio?.addEventListener('click', () => this._cb.onToggleAudio?.());
    this.btnPause?.addEventListener('click', () => this._cb.onTogglePause?.());
  }

  renderChamberSelect(chambers, progress) {
    this.chamberButtons.innerHTML = '';
    chambers.forEach((chamber, index) => {
      const unlocked = isLevelUnlocked(progress, index);
      const earned = progress.bestStars[index] || 0;
      const completed = earned > 0;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chamber-chip' + (unlocked ? '' : ' locked') + (completed ? ' completed' : '');
      btn.disabled = !unlocked;
      btn.setAttribute('aria-disabled', String(!unlocked));
      btn.title = unlocked
        ? `${chamber.name}${completed ? ' (Completed)' : ''}`
        : `Locked — complete Chamber ${ROMAN_NUMERALS[index - 1] || index} first`;

      const roman = document.createElement('span');
      roman.className = 'roman';
      roman.textContent = unlocked ? (ROMAN_NUMERALS[index] || String(index + 1)) : '🔒';

      const starsWrap = document.createElement('span');
      starsWrap.className = 'mini-stars';
      if (unlocked) {
        for (let s = 0; s < 3; s++) {
          const star = document.createElement('span');
          star.textContent = '★';
          if (s >= earned) star.className = 'empty';
          starsWrap.appendChild(star);
        }
      } else {
        const lockText = document.createElement('span');
        lockText.className = 'empty';
        lockText.textContent = ROMAN_NUMERALS[index] || String(index + 1);
        starsWrap.appendChild(lockText);
      }

      btn.appendChild(roman);
      btn.appendChild(starsWrap);
      if (unlocked) {
        btn.addEventListener('click', () => this._cb.onSelectChamber?.(index));
      }
      this.chamberButtons.appendChild(btn);
    });
  }

  syncPhase(phase) {
    this.overlayHelp?.classList.add('hidden');
    const inGame =
      phase === GAME_PHASES.PLAYING ||
      phase === GAME_PHASES.COMPLETING ||
      phase === GAME_PHASES.PAUSED;

    this.hud.classList.toggle('hidden', !inGame);
    this.telemetry?.classList.toggle('hidden', !inGame);
    this.controlsBar.classList.toggle('hidden', phase !== GAME_PHASES.PLAYING);
    if (phase !== GAME_PHASES.PLAYING) {
      this.hazardBannerEl?.classList.add('hidden');
      this.tutorialEl?.classList.add('hidden');
    }

    this.overlayMenu.classList.toggle('hidden', phase !== GAME_PHASES.MENU);
    this.overlayPause.classList.toggle('hidden', phase !== GAME_PHASES.PAUSED);
    this.overlayComplete.classList.toggle('hidden', phase !== GAME_PHASES.LEVEL_COMPLETE);
    this.overlayGameOver?.classList.toggle('hidden', phase !== GAME_PHASES.GAME_OVER);
    this.overlayVictory.classList.toggle('hidden', phase !== GAME_PHASES.VICTORY);
  }

  updateMetrics(state, forceTelemetry = false) {
    const currentRoman = ROMAN_NUMERALS[state.chamberIndex] || String(state.chamberIndex + 1);
    const totalRoman = ROMAN_NUMERALS[state.chamberCount - 1] || String(state.chamberCount);

    this.chamberEl.textContent = `${currentRoman} / ${totalRoman}`;
    this.chamberNameEl.textContent = state.chamberName;
    this.receiversEl.textContent = `${state.lockedReceivers} / ${state.totalReceivers}`;
    this.movesEl.textContent = String(state.moves);
    this.parEl.textContent = String(state.parMoves);

    const formatted = formatTime(state.elapsedTime);
    if (formatted !== this._lastTimeText) {
      this._lastTimeText = formatted;
      this.timeEl.textContent = formatted;
    }

    this.btnStabilize?.classList.toggle('active', (state.stabilizerTimer || 0) > 0);
    this.btnEmergencyTrim?.classList.toggle('active', (state.emergencyCharges || 0) > 0);
    this.btnHint.classList.toggle('active', state.hintActive);
    this.iconAudioOn.classList.toggle('hidden', state.audioMuted);
    this.iconAudioOff.classList.toggle('hidden', !state.audioMuted);

    this.updateControlBadge(state);
    this.updateCollimationReadout(state.collimation, state.beamMetrics);
    this.updateHazardDisplay(state.hazards, state.phase === GAME_PHASES.PLAYING);
    this.updateTutorialHint(state);
    this.updateHullReadout(state.hullIntegrity);
    this.updateScoreReadout(state.liveScore);
    this.updateTelemetry(state.environment, state.clock, forceTelemetry);
  }

  updateScoreReadout(score = 0) {
    if (!this.scoreEl) return;
    this.scoreEl.textContent = String(Math.max(0, Math.round(score || 0)));
  }

  updateTutorialHint(state) {
    if (!this.tutorialEl || !this.tutorialStepEl || !this.tutorialTextEl) return;
    const show = Boolean(
      state.phase === GAME_PHASES.PLAYING && state.chamberIndex === 0 && !state.allLocked
    );
    this.tutorialEl.classList.toggle('hidden', !show);
    if (!show) return;

    const r1 = state.apertureReports?.r1;
    const axisHit = Boolean(r1?.axisHit);
    const col = state.collimation || {};
    const aligned = Boolean(r1?.status === 'aligned' && col.canLock);

    if (!axisHit) {
      this.tutorialStepEl.textContent = 'Step 1/3';
      this.tutorialTextEl.textContent = 'Click both mirrors (or Tab + Q/E) to aim the beam at the aperture';
    } else if (!aligned) {
      this.tutorialStepEl.textContent = 'Step 2/3';
      this.tutorialTextEl.textContent = 'Flood ballast (X or click tanks A/B) to match the notch & narrow rays';
    } else {
      this.tutorialStepEl.textContent = 'Step 3/3';
      this.tutorialTextEl.textContent = 'Parallel rays aligned (5/5) — holding lock to complete calibration!';
    }
  }

  updateHullReadout(integrity = 100) {
    if (!this.hullEl) return;
    const pct = Math.max(0, Math.min(100, Math.round(integrity)));
    this.hullEl.textContent = `${pct}%`;
    this.hullEl.dataset.state = pct <= 35 ? 'danger' : pct <= 65 ? 'warn' : 'nominal';
  }

  updateHazardDisplay(haz, visible) {
    if (this.hazardBannerEl && this.hazardTextEl) {
      const show = Boolean(visible && haz && haz.activeAlert);
      this.hazardBannerEl.classList.toggle('hidden', !show);
      if (show) {
        this.hazardTextEl.textContent = haz.activeAlert;
        this.hazardBannerEl.dataset.tone = haz.alertTone || 'warn';
      }
    }
    if (this.pressureZoneEl && haz) {
      this.pressureZoneEl.textContent = haz.pressureZoneLabel || 'Nominal';
      this.pressureZoneEl.dataset.zone = haz.pressureZoneKey || 'nominal';
    }
    if (this.thermalStrainEl && haz) {
      const pct = ((haz.chamberScale ?? 1) - 1) * 100;
      const prefix = pct >= 0.05 ? '+' : '';
      this.thermalStrainEl.textContent = `${prefix}${pct.toFixed(1)}%`;
      this.thermalStrainEl.dataset.strain = haz.thermalState || 'nominal';
    }
  }

  updateCollimationReadout(col, beamMetrics = null) {
    if (!col || !this.beamWidthEl) return;
    this.beamWidthEl.textContent = `${col.beamWidthPx.toFixed(1)} px`;
    this.beamWidthEl.dataset.state = col.beamState || 'converging';

    if (this.apertureEl && beamMetrics) {
      const cap = beamMetrics.capturedRays ?? 0;
      const exp = beamMetrics.expectedRays ?? 5;
      const div = (beamMetrics.divergenceDeg ?? 0).toFixed(1);
      this.apertureEl.textContent = `${cap}/${exp} · ${div}°`;
      this.apertureEl.classList.toggle('accent-cyan', cap < exp);
      this.apertureEl.style.color =
        cap >= exp && exp > 0 ? 'var(--beam-emerald)' : beamMetrics.divergenceDeg > 3.5 ? '#ffb16b' : '';
    }

    const fmt = (label, pState) =>
      `${label} ${pState === 'optimal' ? '●' : pState === 'over' ? '▼' : '▲'}`;
    if (this.balanceAEl) {
      this.balanceAEl.textContent = fmt('A', col.portState);
      this.balanceAEl.dataset.state = col.portState || 'under';
      this.balanceAEl.title = `Port Chamber: ${col.portState} (${col.portMPa.toFixed(1)} MPa)`;
    }
    if (this.balanceBEl) {
      this.balanceBEl.textContent = fmt('B', col.stbdState);
      this.balanceBEl.dataset.state = col.stbdState || 'under';
      this.balanceBEl.title = `Starboard Chamber: ${col.stbdState} (${col.stbdMPa.toFixed(1)} MPa)`;
    }
  }

  updateControlBadge(state) {
    if (!this.selectedBadgeEl) return;
    if (state.controlFeedbackTimer > 0 && state.controlFeedback) {
      this.selectedBadgeEl.textContent = state.controlFeedback;
      this.selectedBadgeEl.dataset.tone = state.controlFeedbackTone || 'info';
      return;
    }
    if (state.selectedComponent) {
      const comp = state.selectedComponent;
      this.selectedBadgeEl.textContent = comp.detail ? `${comp.label} · ${comp.detail}` : comp.label;
      this.selectedBadgeEl.dataset.tone = state.allLocked ? 'lock' : 'info';
    } else {
      this.selectedBadgeEl.textContent = 'Rig Ready';
      this.selectedBadgeEl.dataset.tone = 'info';
    }
  }

  updateTelemetry(env, clock = 0, force = false) {
    if (!env || !this.pressureEl || !this.tempEl) return;

    // Throttle DOM writes slightly (~10 Hz) for smooth, low-overhead rendering
    if (!force && clock > 0 && Math.abs(clock - this._lastEnvUpdate) < 0.1) return;
    this._lastEnvUpdate = clock;

    const pPct = Math.round(Math.max(4, Math.min(100, (env.pressureNorm ?? 0) * 100)));
    const tPct = Math.round(Math.max(4, Math.min(100, (env.tempNorm ?? 0) * 100)));
    const horizontal = window.innerWidth <= 1080;

    if (this.depthEl) this.depthEl.textContent = `${Math.round(env.depthMeters)} m`;
    this.pressureEl.textContent = env.pressureMPa.toFixed(1);
    if (this.pressureBarEl) this.pressureBarEl.textContent = `${Math.round(env.pressureBar)} bar`;
    if (this.pressureFillEl) {
      if (horizontal) {
        this.pressureFillEl.style.width = `${pPct}%`;
        this.pressureFillEl.style.height = '100%';
      } else {
        this.pressureFillEl.style.height = `${pPct}%`;
        this.pressureFillEl.style.width = '100%';
      }
    }

    this.tempEl.textContent = env.tempC.toFixed(1);
    if (this.tempFillEl) {
      if (horizontal) {
        this.tempFillEl.style.width = `${tPct}%`;
        this.tempFillEl.style.height = '100%';
      } else {
        this.tempFillEl.style.height = `${tPct}%`;
        this.tempFillEl.style.width = '100%';
      }
    }
    if (this.thermalPhaseEl) this.thermalPhaseEl.textContent = env.thermalPhase;
    if (this.thermalCard) this.thermalCard.dataset.phase = env.thermalPhaseKey || 'cold';
    if (this.ventStateEl) {
      this.ventStateEl.textContent = env.heat > 0.55 ? 'Active' : env.heat > 0.22 ? 'Warming' : 'Calm';
    }
  }

  showLevelComplete(state, earnedStars, isLastChamber, scoreInfo = null, rewardTitles = []) {
    const roman = ROMAN_NUMERALS[state.chamberIndex] || String(state.chamberIndex + 1);
    this.completeEyebrow.textContent = isLastChamber ? 'Final Chamber Aligned' : 'Resonance Achieved';
    this.completeTitle.textContent = `Chamber ${roman} Locked`;
    this.completeMoves.textContent = String(state.moves);
    this.completePar.textContent = String(state.parMoves);
    this.completeTime.textContent = formatTime(state.elapsedTime);
    this.btnNext.textContent = isLastChamber ? 'View Alignment' : 'Next Chamber';

    if (scoreInfo && this.completeScore && this.completeRating) {
      this.completeScore.textContent = `${scoreInfo.total} pts`;
      this.completeRating.textContent = scoreInfo.rating;
      this.completeRating.dataset.grade = scoreInfo.rating;
    }
    if (this.completeRewards) {
      this.completeRewards.innerHTML = '';
      for (const title of rewardTitles) {
        const chip = document.createElement('span');
        chip.className = 'reward-chip';
        chip.textContent = `★ ${title}`;
        this.completeRewards.appendChild(chip);
      }
    }

    this.completeStars.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const span = document.createElement('span');
      span.className = 'star-glyph' + (i < earnedStars ? ' earned' : '');
      span.style.animationDelay = `${i * 0.11}s`;
      span.textContent = '★';
      this.completeStars.appendChild(span);
    }
  }

  setHelpOpen(open) {
    this.overlayHelp?.classList.toggle('hidden', !open);
  }

  showVictory(progress, chamberCount) {
    const totalStars = progress.bestStars.reduce((sum, s) => sum + s, 0);
    const totalMoves = progress.bestMoves.reduce((sum, m) => sum + (m ?? 0), 0);
    const totalTime = progress.bestTimes.reduce((sum, t) => sum + (t ?? 0), 0);

    this.victoryStars.textContent = `${totalStars} / ${chamberCount * 3}`;
    this.victoryMoves.textContent = String(totalMoves);
    this.victoryTime.textContent = formatTime(totalTime);
  }
}

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
