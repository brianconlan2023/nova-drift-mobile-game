// Procedural WebAudio Arcade Synthesizer (zero external audio dependencies)
class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  playTone(freqStart, freqEnd, duration, type = 'triangle', gainPeak = 0.08) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  shoot() { this.playTone(760, 220, 0.07, 'square', 0.035); }
  hit() { this.playTone(320, 120, 0.06, 'sawtooth', 0.045); }
  explode() { this.playTone(180, 42, 0.24, 'sawtooth', 0.11); }
  powerup() {
    this.playTone(520, 880, 0.11, 'sine', 0.09);
    setTimeout(() => this.playTone(880, 1240, 0.14, 'sine', 0.09), 70);
  }
  nova() {
    this.playTone(220, 880, 0.35, 'sawtooth', 0.12);
    setTimeout(() => this.playTone(880, 90, 0.45, 'triangle', 0.14), 120);
  }
  hurt() { this.playTone(210, 65, 0.28, 'sawtooth', 0.14); }
}

window.arcadeAudio = new ArcadeAudio();
