import { ROMAN_NUMERALS } from '../core/config.js';
import { GAME_PHASES } from '../core/state.js';

/**
 * Controls DOM overlays, HUD metrics, buttons, and chamber selection chips.
 */
export class HudController {
  constructor(callbacks) {
    this._cb = callbacks;

    this.hud = document.getElementById('hud');
    this.controlsBar = document.getElementById('controls-bar');

    this.chamberEl = document.getElementById('hud-chamber');
    this.chamberNameEl = document.getElementById('hud-chamber-name');
    this.receiversEl = document.getElementById('hud-receivers');
    this.movesEl = document.getElementById('hud-moves');
    this.parEl = document.getElementById('hud-par');
    this.timeEl = document.getElementById('hud-time');

    this.btnHint = document.getElementById('btn-hint');
    this.btnReset = document.getElementById('btn-reset');
    this.btnAudio = document.getElementById('btn-audio');
    this.iconAudioOn = document.getElementById('icon-audio-on');
    this.iconAudioOff = document.getElementById('icon-audio-off');
    this.btnPause = document.getElementById('btn-pause');

    this.overlayMenu = document.getElementById('overlay-menu');
    this.overlayPause = document.getElementById('overlay-pause');
    this.overlayComplete = document.getElementById('overlay-level-complete');
    this.overlayVictory = document.getElementById('overlay-victory');

    this.chamberButtons = document.getElementById('chamber-buttons');

    this.completeEyebrow = document.getElementById('complete-eyebrow');
    this.completeTitle = document.getElementById('complete-title');
    this.completeStars = document.getElementById('complete-stars');
    this.completeMoves = document.getElementById('complete-moves');
    this.completePar = document.getElementById('complete-par');
    this.completeTime = document.getElementById('complete-time');
    this.btnNext = document.getElementById('btn-next');

    this.victoryStars = document.getElementById('victory-stars');
    this.victoryMoves = document.getElementById('victory-moves');
    this.victoryTime = document.getElementById('victory-time');

    this._lastTimeText = '';
    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById('btn-start')?.addEventListener('click', () => this._cb.onStart?.());
    document.getElementById('btn-resume')?.addEventListener('click', () => this._cb.onResume?.());
    document.getElementById('btn-pause-reset')?.addEventListener('click', () => this._cb.onReset?.());
    document.getElementById('btn-pause-menu')?.addEventListener('click', () => this._cb.onMenu?.());
    document.getElementById('btn-next')?.addEventListener('click', () => this._cb.onNext?.());
    document.getElementById('btn-replay')?.addEventListener('click', () => this._cb.onReset?.());
    document.getElementById('btn-play-again')?.addEventListener('click', () => this._cb.onStart?.(0));
    document.getElementById('btn-victory-menu')?.addEventListener('click', () => this._cb.onMenu?.());

    this.btnHint?.addEventListener('click', () => this._cb.onToggleHint?.());
    this.btnReset?.addEventListener('click', () => this._cb.onReset?.());
    this.btnAudio?.addEventListener('click', () => this._cb.onToggleAudio?.());
    this.btnPause?.addEventListener('click', () => this._cb.onTogglePause?.());
  }

  renderChamberSelect(chambers, progress) {
    this.chamberButtons.innerHTML = '';
    chambers.forEach((chamber, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chamber-chip';
      btn.title = chamber.name;

      const roman = document.createElement('span');
      roman.className = 'roman';
      roman.textContent = ROMAN_NUMERALS[index] || String(index + 1);

      const starsWrap = document.createElement('span');
      starsWrap.className = 'mini-stars';
      const earned = progress.bestStars[index] || 0;
      for (let s = 0; s < 3; s++) {
        const star = document.createElement('span');
        star.textContent = '★';
        if (s >= earned) star.className = 'empty';
        starsWrap.appendChild(star);
      }

      btn.appendChild(roman);
      btn.appendChild(starsWrap);
      btn.addEventListener('click', () => this._cb.onSelectChamber?.(index));
      this.chamberButtons.appendChild(btn);
    });
  }

  syncPhase(phase) {
    const inGame =
      phase === GAME_PHASES.PLAYING ||
      phase === GAME_PHASES.COMPLETING ||
      phase === GAME_PHASES.PAUSED;

    this.hud.classList.toggle('hidden', !inGame);
    this.controlsBar.classList.toggle('hidden', phase !== GAME_PHASES.PLAYING);

    this.overlayMenu.classList.toggle('hidden', phase !== GAME_PHASES.MENU);
    this.overlayPause.classList.toggle('hidden', phase !== GAME_PHASES.PAUSED);
    this.overlayComplete.classList.toggle('hidden', phase !== GAME_PHASES.LEVEL_COMPLETE);
    this.overlayVictory.classList.toggle('hidden', phase !== GAME_PHASES.VICTORY);
  }

  updateMetrics(state) {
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

    this.btnHint.classList.toggle('active', state.hintActive);
    this.iconAudioOn.classList.toggle('hidden', state.audioMuted);
    this.iconAudioOff.classList.toggle('hidden', !state.audioMuted);
  }

  showLevelComplete(state, earnedStars, isLastChamber) {
    const roman = ROMAN_NUMERALS[state.chamberIndex] || String(state.chamberIndex + 1);
    this.completeEyebrow.textContent = isLastChamber ? 'Final Chamber Aligned' : 'Resonance Achieved';
    this.completeTitle.textContent = `Chamber ${roman} Locked`;
    this.completeMoves.textContent = String(state.moves);
    this.completePar.textContent = String(state.parMoves);
    this.completeTime.textContent = formatTime(state.elapsedTime);
    this.btnNext.textContent = isLastChamber ? 'View Alignment' : 'Next Chamber';

    this.completeStars.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const span = document.createElement('span');
      span.className = 'star-glyph' + (i < earnedStars ? ' earned' : '');
      span.style.animationDelay = `${i * 0.11}s`;
      span.textContent = '★';
      this.completeStars.appendChild(span);
    }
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
