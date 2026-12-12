// Synthesized sound for Lantern Hollow — no audio files, everything is
// WebAudio oscillators shaped by small envelopes. A slow pentatonic
// music-box loop runs under play; effects are one-shot chimes and thuds.

export class LanternAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.melodyTimer = null;
    this.noteIndex = 0;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startMelody();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, { type = 'sine', dur = 0.25, gain = 0.16, slide = 0, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env); env.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  startMelody() {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33];
    const bass = [130.81, 196.0, 164.81, 196.0];
    const tick = () => {
      if (!this.muted && this.ctx) {
        const i = this.noteIndex++;
        if (i % 2 === 0) this.tone(scale[(i / 2) % scale.length | 0], { type: 'triangle', dur: 1.4, gain: 0.045 });
        if (i % 8 === 0) this.tone(bass[(i / 8) % bass.length | 0], { dur: 3.2, gain: 0.05 });
      }
      this.melodyTimer = setTimeout(tick, 620);
    };
    tick();
  }

  step()    { this.tone(210 + Math.random() * 40, { type: 'triangle', dur: 0.07, gain: 0.03 }); }
  bump()    { this.tone(110, { type: 'square', dur: 0.09, gain: 0.05, slide: -40 }); }
  shard()   { this.tone(1318, { dur: 0.35, gain: 0.12 }); this.tone(1975, { dur: 0.4, gain: 0.08, delay: 0.07 }); }
  crystal() { [880, 1174, 1568].forEach((f, i) => this.tone(f, { dur: 0.5, gain: 0.12, delay: i * 0.09 })); }
  star()    { [1568, 2093, 2637].forEach((f, i) => this.tone(f, { dur: 0.45, gain: 0.1, delay: i * 0.07 })); }
  tool()    { this.tone(740, { type: 'triangle', dur: 0.2, gain: 0.1 }); this.tone(1108, { dur: 0.3, gain: 0.09, delay: 0.08 }); }
  reveal()  { this.tone(392, { dur: 0.9, gain: 0.1, slide: 784 }); }
  freeze()  { this.tone(2349, { dur: 0.7, gain: 0.08, slide: -900 }); }
  portal()  { this.tone(330, { dur: 0.55, gain: 0.12, slide: 660 }); this.tone(990, { dur: 0.5, gain: 0.07, delay: 0.12, slide: -440 }); }
  gate()    { this.tone(196, { type: 'square', dur: 0.3, gain: 0.07 }); this.tone(523, { dur: 0.4, gain: 0.1, delay: 0.15 }); }
  hurt()    { this.tone(220, { type: 'sawtooth', dur: 0.35, gain: 0.11, slide: -130 }); }
  unlock()  { [659, 880, 1318, 1760].forEach((f, i) => this.tone(f, { dur: 0.7, gain: 0.12, delay: i * 0.12 })); }
  win()     { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.9, gain: 0.13, delay: i * 0.14 })); }
}
