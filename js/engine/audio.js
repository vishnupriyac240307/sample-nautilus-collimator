/**
 * Procedural Web Audio synthesizer for Nautilus Collimator.
 * Requires zero external audio assets and unlocks cleanly on first interaction.
 */
export class SoundEngine {
  constructor() {
    this._ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this._ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this._ctx = new AudioCtx();
    }
    if (this._ctx.state === 'suspended') {
      this._ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  /**
   * Tactile brass detent click when rotating an optic node.
   */
  playRotate(clockwise = true) {
    if (this.muted || !this._ctx) return;
    const now = this._ctx.currentTime;

    const osc = this._ctx.createOscillator();
    const gain = this._ctx.createGain();
    osc.type = 'triangle';
    const startFreq = clockwise ? 460 : 410;
    const endFreq = clockwise ? 620 : 310;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.055);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(gain);
    gain.connect(this._ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  /**
   * Soft shimmering chime when a receiver locks onto a matching beam.
   */
  playReceiverLock(index = 0) {
    if (this.muted || !this._ctx) return;
    const now = this._ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77]; // C5, E5, G5, B5
    const freq = notes[index % notes.length];

    const osc = this._ctx.createOscillator();
    const overtone = this._ctx.createOscillator();
    const gain = this._ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, now);

    const overtoneGain = this._ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.22, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(this._ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.6);
    overtone.stop(now + 0.6);
  }

  /**
   * Warm harmonic chord when the entire chamber achieves resonance.
   */
  playChamberComplete() {
    if (this.muted || !this._ctx) return;
    const now = this._ctx.currentTime;
    const chord = [261.63, 329.63, 392.0, 523.25, 659.25];

    chord.forEach((freq, i) => {
      const start = now + i * 0.065;
      const osc = this._ctx.createOscillator();
      const gain = this._ctx.createGain();

      osc.type = i < 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.085, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 1.1);

      osc.connect(gain);
      gain.connect(this._ctx.destination);

      osc.start(start);
      osc.stop(start + 1.15);
    });
  }

  /**
   * Subtle reset whoosh.
   */
  playReset() {
    if (this.muted || !this._ctx) return;
    const now = this._ctx.currentTime;
    const osc = this._ctx.createOscillator();
    const gain = this._ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(170, now + 0.14);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this._ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /**
   * Soft pneumatic valve hiss / water fill cue for ballast adjustment.
   */
  playBallastAdjust(flooding = true) {
    if (this.muted || !this._ctx) return;
    const now = this._ctx.currentTime;
    const osc = this._ctx.createOscillator();
    const gain = this._ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(flooding ? 210 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(flooding ? 125 : 490, now + 0.11);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(this._ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /**
   * Crisp muted tick when selecting an individual chamber or hull component.
   */
  playSelect() {
    if (this.muted || !this._ctx) return;
    const now = this._ctx.currentTime;
    const osc = this._ctx.createOscillator();
    const gain = this._ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.04);

    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(this._ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /**
   * Low damped thud when the rig gently bumps a narrow trench boundary.
   */
  playWallBump() {
    if (this.muted || !this._ctx) return;
    const now = this._ctx.currentTime;
    const osc = this._ctx.createOscillator();
    const gain = this._ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(112, now);
    osc.frequency.exponentialRampToValueAtTime(54, now + 0.1);

    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this._ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /**
   * Subtle sonar double-pulse warning when a trench vent becomes unstable.
   */
  playHazardWarning() {
    if (this.muted || !this._ctx) return;
    const now = this._ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.16;
      const osc = this._ctx.createOscillator();
      const gain = this._ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(510, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.1);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(this._ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    }
  }

  /**
   * Low underwater hydrothermal vent eruption rumble.
   */
  playVentEruption() {
    if (this.muted || !this._ctx) return;
    const now = this._ctx.currentTime;
    const osc = this._ctx.createOscillator();
    const gain = this._ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.45);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    const filter = this._ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(190, now);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this._ctx.destination);
    osc.start(now);
    osc.stop(now + 0.52);
  }
}
