// Procedural Web Audio matchday soundscape (no external audio files required)
export class MatchAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.ambienceGain = null;
    this.masterGain = null;
    this.started = false;
  }

  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended' && this.enabled) {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 0.65 : 0;
      this.masterGain.connect(this.ctx.destination);
      this.startAmbience();
      this.started = true;
    } catch {
      this.ctx = null;
    }
  }

  setEnabled(flag) {
    this.enabled = flag;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(flag ? 0.65 : 0, this.ctx.currentTime, 0.04);
      if (flag && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
  }

  startAmbience() {
    if (!this.ctx) return;
    // Soft outdoor breeze / distant city air bed
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.025 * white) / 1.025;
      lastOut = data[i];
      data[i] *= 1.8;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;

    this.ambienceGain = this.ctx.createGain();
    this.ambienceGain.gain.value = 0.09;

    noise.connect(filter);
    filter.connect(this.ambienceGain);
    this.ambienceGain.connect(this.masterGain);
    noise.start();
  }

  playKick(power = 0.7) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const p = Math.max(0.2, Math.min(1.0, power));

    // Leather thump body
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118 + p * 46, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.14);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.45 * p, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.17);

    // Boot snap transient
    this._noiseBurst(0.045, 950 + p * 600, 0.22 * p, 'bandpass');
  }

  playHeader(power = 0.7) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const p = Math.max(0.25, Math.min(1.0, power));

    // Distinct dull forehead-on-leather thump (lower, rounder transient than boot kick)
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 + p * 35, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.11);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.36 * p, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.13);

    this._noiseBurst(0.035, 540 + p * 220, 0.14 * p, 'lowpass');
  }

  playTouch() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(105, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.06);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  playFootstep(sprinting = false) {
    if (!this.ctx || !this.enabled) return;
    this._noiseBurst(0.04, sprinting ? 520 : 380, sprinting ? 0.085 : 0.045, 'lowpass');
  }

  playNetSwish() {
    if (!this.ctx || !this.enabled) return;
    this._noiseBurst(0.28, 1200, 0.26, 'bandpass');
    setTimeout(() => this._noiseBurst(0.22, 850, 0.16, 'bandpass'), 60);
  }

  playPostClang() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(395, t + 0.3);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 840;
    filter.Q.value = 6;
    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.38);
  }

  playWhistle(long = false) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const dur = long ? 0.58 : 0.28;

    const osc = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2820, t);
    mod.type = 'sine';
    mod.frequency.value = 42;
    modGain.gain.value = 115;

    mod.connect(modGain);
    modGain.connect(osc.frequency);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.02);
    gain.gain.setValueAtTime(0.2, t + dur - 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    mod.start(t);
    osc.stop(t + dur + 0.02);
    mod.stop(t + dur + 0.02);
  }

  playGoalCheer() {
    if (!this.ctx || !this.enabled) return;
    // Brief warm outdoor cheer burst from teammates on the pitch
    this._noiseBurst(1.1, 720, 0.22, 'bandpass');
    this.playWhistle(true);
  }

  _noiseBurst(duration, freq, volume, type) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = type === 'bandpass' ? 1.2 : 0.7;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);
    src.stop(t + duration + 0.02);
  }
}
