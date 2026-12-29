// Procedural Web Audio matchday soundscape (no external audio files required)
export class MatchAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.venue = 'city'; // 'city' | 'stadium'
    this.ambienceGain = null;
    this.crowdGain = null;
    this.crowdFilterLow = null;
    this.crowdFilterMid = null;
    this.crowdLfoGain = null;
    this.masterGain = null;
    this.started = false;
    this.crowdExcitement = 0; // 0..1 dynamic intensity
    this.drumTimer = null;
    this.drumStep = 0;
    this.drumPatternIdx = 0;
    this.chantTimer = null;
    this.chantIdx = 0;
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
      this.startStadiumCrowd();
      this.startStadiumDrumsAndChants();
      this.started = true;
    } catch {
      this.ctx = null;
    }
  }

  setVenue(venue) {
    this.venue = venue === 'stadium' ? 'stadium' : 'city';
    if (!this.ctx || !this.crowdGain) return;
    const t = this.ctx.currentTime;
    const isStad = this.venue === 'stadium';
    this.crowdGain.gain.setTargetAtTime(isStad ? 0.14 : 0.0, t, 0.35);
    if (this.ambienceGain) {
      this.ambienceGain.gain.setTargetAtTime(isStad ? 0.04 : 0.09, t, 0.35);
    }
  }

  /**
   * Smoothly modulates continuous stadium crowd energy (0 = midfield calm, 1 = intense box attack).
   */
  setCrowdExcitement(level) {
    this.crowdExcitement = Math.max(0, Math.min(1, level));
    if (!this.ctx || !this.crowdGain || this.venue !== 'stadium') return;
    const t = this.ctx.currentTime;
    const e = this.crowdExcitement;
    const targetVol = 0.12 + e * 0.22;
    this.crowdGain.gain.setTargetAtTime(targetVol, t, 0.28);
    if (this.crowdFilterMid) {
      this.crowdFilterMid.frequency.setTargetAtTime(620 + e * 540, t, 0.25);
    }
    if (this.crowdFilterLow) {
      this.crowdFilterLow.frequency.setTargetAtTime(240 + e * 140, t, 0.25);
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
    this.ambienceGain.gain.value = this.venue === 'stadium' ? 0.04 : 0.09;

    noise.connect(filter);
    filter.connect(this.ambienceGain);
    this.ambienceGain.connect(this.masterGain);
    noise.start();
  }

  startStadiumCrowd() {
    if (!this.ctx) return;
    // Pink-ish warm stadium crowd bed (4s seamless loop)
    const sr = this.ctx.sampleRate;
    const len = sr * 4;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
      b6 = white * 0.115926;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    // Two vocal-formant filters give a realistic human crowd murmur instead of harsh static
    const lowBand = this.ctx.createBiquadFilter();
    lowBand.type = 'bandpass';
    lowBand.frequency.value = 260;
    lowBand.Q.value = 1.1;

    const midBand = this.ctx.createBiquadFilter();
    midBand.type = 'bandpass';
    midBand.frequency.value = 680;
    midBand.Q.value = 1.4;

    const mix = this.ctx.createGain();
    mix.gain.value = 0.85;

    // Gentle organic breathing / chant swell LFO (0.28 Hz)
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.28;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.14;
    lfo.connect(lfoGain);
    lfoGain.connect(mix.gain);
    lfo.start();

    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = this.venue === 'stadium' ? 0.14 : 0.0;
    this.crowdFilterLow = lowBand;
    this.crowdFilterMid = midBand;
    this.crowdLfoGain = lfoGain;

    src.connect(lowBand);
    src.connect(midBand);
    lowBand.connect(mix);
    midBand.connect(mix);
    mix.connect(this.crowdGain);
    this.crowdGain.connect(this.masterGain);
    src.start();
  }

  /**
   * Starts authentic stadium ultras bass drum rhythms, rhythmic crowd clapping,
   * and melodic terrace crowd chants ("Ooooh / Ole-Ole") when playing in Stadion Megah.
   */
  startStadiumDrumsAndChants() {
    if (!this.ctx || this.drumTimer) return;

    // 3 classic football terrace drum patterns (16 eighth-note steps per bar):
    // 'B' = deep bass drum hit, 'b' = softer double beat, 'C' = crowd clap, '.' = rest
    const patterns = [
      ['B', '.', 'B', '.', 'B', 'b', 'B', '.', 'C', '.', 'C', '.', 'B', '.', 'C', '.'],
      ['B', '.', '.', 'B', 'B', '.', 'C', '.', 'B', '.', 'b', 'B', '.', 'C', 'C', '.'],
      ['B', '.', 'C', '.', 'B', 'b', 'C', '.', 'B', '.', 'C', '.', 'B', 'b', 'B', 'C'],
    ];

    const stepMs = 245; // ~122 BPM energetic football stadium pulse
    this.drumTimer = setInterval(() => {
      if (!this.ctx || !this.enabled || this.venue !== 'stadium' || this.ctx.state !== 'running') return;
      const pat = patterns[this.drumPatternIdx % patterns.length];
      const sym = pat[this.drumStep % pat.length];
      const energy = 0.72 + this.crowdExcitement * 0.45;

      if (sym === 'B') this._playStadiumDrum(0.24 * energy, 88);
      else if (sym === 'b') this._playStadiumDrum(0.16 * energy, 98);
      else if (sym === 'C') this._playCrowdClap(0.11 * energy);

      this.drumStep++;
      // Rotate drum pattern every 4 bars (64 steps)
      if (this.drumStep % 64 === 0) {
        this.drumPatternIdx = (this.drumPatternIdx + 1) % patterns.length;
      }
    }, stepMs);

    // Periodic melodic stadium terrace crowd chants (every ~7.5s)
    const scheduleNextChant = () => {
      const delay = 6500 + Math.random() * 4500;
      this.chantTimer = setTimeout(() => {
        if (this.ctx && this.enabled && this.venue === 'stadium' && this.ctx.state === 'running') {
          this._playCrowdChantPhrase(this.chantIdx % 3);
          this.chantIdx++;
        }
        scheduleNextChant();
      }, delay);
    };
    scheduleNextChant();
  }

  _playStadiumDrum(vol = 0.22, startHz = 90) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // Deep resonant surdo / stadium bass drum body
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.19);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);

    // Subtle stadium echo tail (+110ms)
    const echoGain = this.ctx.createGain();
    echoGain.gain.value = 0.32;
    const delay = this.ctx.createDelay(0.3);
    delay.delayTime.value = 0.11;

    osc.connect(gain);
    gain.connect(this.masterGain);
    gain.connect(delay);
    delay.connect(echoGain);
    echoGain.connect(this.masterGain);

    osc.start(t);
    osc.stop(t + 0.28);

    // Soft mallet skin attack
    this._noiseBurst(0.04, 240, vol * 0.35, 'lowpass');
  }

  _playCrowdClap(vol = 0.1) {
    if (!this.ctx) return;
    // Two slightly staggered bursts simulate thousands of hands clapping together across the stands
    this._noiseBurst(0.075, 1150, vol, 'bandpass');
    setTimeout(() => {
      if (this.ctx && this.enabled && this.venue === 'stadium') {
        this._noiseBurst(0.065, 1380, vol * 0.72, 'bandpass');
      }
    }, 24);
  }

  /**
   * Synthesizes a multi-voice formant-filtered stadium crowd singing a football terrace chant!
   */
  _playCrowdChantPhrase(melodyIdx = 0) {
    if (!this.ctx || !this.enabled) return;
    // Frequencies in Hz (low male-dominated stadium chorus baritone register: ~130-260 Hz)
    // Each note: [freqHz, durationSec, vowelFormantF1, vowelFormantF2]
    const melodies = [
      // 0: Classic rising terrace anthem ("Oooh - ooooh - ooooh - oooooh!")
      [
        [164.8, 0.55, 450, 880],
        [164.8, 0.35, 450, 880],
        [196.0, 0.45, 620, 1150],
        [164.8, 0.45, 450, 880],
        [146.8, 0.50, 420, 820],
        [130.8, 0.85, 580, 1080],
      ],
      // 1: "Olé, Olé, Olé, Olé!" stadium chant
      [
        [196.0, 0.38, 480, 920],
        [220.0, 0.50, 680, 1280],
        [196.0, 0.38, 480, 920],
        [220.0, 0.50, 680, 1280],
        [246.9, 0.48, 650, 1220],
        [220.0, 0.78, 520, 980],
      ],
      // 2: Indonesian / Ultras rhythmic chant ("Hoo - hoo - hooo - hoo!")
      [
        [146.8, 0.42, 460, 880],
        [164.8, 0.42, 540, 1020],
        [196.0, 0.62, 680, 1240],
        [196.0, 0.36, 680, 1240],
        [164.8, 0.45, 520, 980],
        [146.8, 0.75, 440, 850],
      ],
    ];

    const notes = melodies[melodyIdx % melodies.length];
    const volScale = 0.055 + this.crowdExcitement * 0.032;
    let cursor = this.ctx.currentTime + 0.05;

    notes.forEach(([freq, dur, f1Hz, f2Hz]) => {
      // 4 detuned chorus voices per note so it sounds like a wide crowd singing, never a single synth
      const detunes = [-14, -5, 6, 15];
      const noteGain = this.ctx.createGain();
      noteGain.gain.setValueAtTime(0.0008, cursor);
      noteGain.gain.linearRampToValueAtTime(volScale, cursor + 0.09);
      noteGain.gain.setValueAtTime(volScale * 0.88, cursor + dur * 0.68);
      noteGain.gain.exponentialRampToValueAtTime(0.0008, cursor + dur);

      const f1 = this.ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.value = f1Hz;
      f1.Q.value = 2.6;

      const f2 = this.ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.value = f2Hz;
      f2.Q.value = 3.2;

      f1.connect(noteGain);
      f2.connect(noteGain);
      noteGain.connect(this.masterGain);

      detunes.forEach((cents) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, cursor);
        osc.detune.setValueAtTime(cents, cursor);
        osc.connect(f1);
        osc.connect(f2);
        osc.start(cursor);
        osc.stop(cursor + dur + 0.03);
      });

      cursor += dur + 0.05;
    });
  }

  /**
   * Sculpted crowd vocal swell helper (roar, ooh, applause, groan, boo).
   */
  _crowdSwell({ dur = 1.6, startFreq = 500, peakFreq = 1100, endFreq = 450, vol = 0.3, q = 1.4, attack = 0.12 }) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.14 * w) / 1.14;
      data[i] = last * 2.4;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(startFreq, t);
    filter.frequency.exponentialRampToValueAtTime(peakFreq, t + attack + dur * 0.2);
    filter.frequency.exponentialRampToValueAtTime(endFreq, t + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + attack);
    gain.gain.setValueAtTime(vol * 0.85, t + dur * 0.55);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);
    src.stop(t + dur + 0.03);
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
    this.playCrowdNearMiss();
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
    const isStad = this.venue === 'stadium';
    // Explosive multi-layer stadium roar when Home scores!
    this._crowdSwell({
      dur: isStad ? 3.2 : 1.3,
      startFreq: 420,
      peakFreq: isStad ? 1320 : 880,
      endFreq: 520,
      vol: isStad ? 0.46 : 0.22,
      q: 0.9,
      attack: 0.14,
    });
    if (isStad) {
      // High-energy upper-tier cheer + applause shimmer
      this._crowdSwell({
        dur: 2.8,
        startFreq: 1100,
        peakFreq: 2150,
        endFreq: 950,
        vol: 0.22,
        q: 1.2,
        attack: 0.22,
      });
    }
    this.playWhistle(true);
  }

  playConcedeGroan() {
    if (!this.ctx || !this.enabled || this.venue !== 'stadium') return;
    // Disappointed low descending groan from home stands + distant away celebration
    this._crowdSwell({
      dur: 2.1,
      startFreq: 560,
      peakFreq: 420,
      endFreq: 210,
      vol: 0.30,
      q: 1.8,
      attack: 0.16,
    });
  }

  playCrowdNearMiss() {
    if (!this.ctx || !this.enabled || this.venue !== 'stadium') return;
    // Collective "OOOOH!" gasp on crossbar/post hit or dramatic save
    this._crowdSwell({
      dur: 1.45,
      startFreq: 480,
      peakFreq: 760,
      endFreq: 310,
      vol: 0.32,
      q: 2.1,
      attack: 0.1,
    });
  }

  playCrowdSave() {
    if (!this.ctx || !this.enabled || this.venue !== 'stadium') return;
    // Short gasp followed by appreciative applause burst
    this._crowdSwell({
      dur: 1.35,
      startFreq: 540,
      peakFreq: 980,
      endFreq: 480,
      vol: 0.26,
      q: 1.6,
      attack: 0.08,
    });
  }

  playCrowdBoo() {
    if (!this.ctx || !this.enabled || this.venue !== 'stadium') return;
    // Brief low-mid crowd protest / whistle reaction on fouls, penalties & offsides
    this._crowdSwell({
      dur: 1.3,
      startFreq: 340,
      peakFreq: 430,
      endFreq: 240,
      vol: 0.25,
      q: 2.4,
      attack: 0.12,
    });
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
