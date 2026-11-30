// audio.js — every sound in Emberfall Arena, synthesised with WebAudio. No audio files.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
  }

  // Browsers only let audio start after a gesture: call from the first key or click.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.35;
    this.master.connect(this.ctx.destination);
  }

  ready() {
    return !!this.ctx && this.ctx.state === 'running' && !this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  // A short oscillator blip, optionally sliding down in pitch.
  blip(freq, dur, type, gain, slideTo) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // Filtered white noise: the body of punches, whooshes and the crowd.
  noise(dur, filterFreq, gain, type = 'lowpass') {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filt).connect(g).connect(this.master);
    src.start(t);
  }

  punch() {
    this.noise(0.09, 900, 0.9);
    this.blip(140, 0.1, 'sine', 0.8, 55);
  }

  kick() {
    this.noise(0.13, 600, 0.9);
    this.blip(110, 0.14, 'sine', 0.9, 40);
  }

  specialHit() {
    this.noise(0.25, 1400, 1.0);
    this.blip(220, 0.3, 'sawtooth', 0.5, 50);
    this.blip(90, 0.25, 'sine', 0.9, 35);
  }

  block() {
    this.blip(1250, 0.08, 'square', 0.25, 900);
    this.noise(0.05, 3000, 0.25, 'highpass');
  }

  swing() {
    this.noise(0.12, 1800, 0.3, 'bandpass');
  }

  jump() {
    this.blip(300, 0.12, 'sine', 0.25, 520);
  }

  land() {
    this.noise(0.07, 400, 0.4);
  }

  dash() {
    this.noise(0.1, 2200, 0.3, 'bandpass');
  }

  bell() {
    this.blip(880, 0.7, 'sine', 0.5);
    this.blip(1318, 0.5, 'sine', 0.25);
  }

  koSting() {
    this.blip(392, 0.22, 'sawtooth', 0.4, 380);
    this.blip(311, 0.22, 'sawtooth', 0.4, 300);
    this.blip(233, 0.6, 'sawtooth', 0.5, 110);
  }

  cheer() {
    this.noise(1.4, 1200, 0.35, 'bandpass');
    this.noise(1.4, 2400, 0.2, 'highpass');
  }

  select() {
    this.blip(660, 0.07, 'square', 0.2, 880);
  }
}

