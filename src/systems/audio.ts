type Ctx = AudioContext;

/** Small procedural WebAudio sound engine — no external assets. */
export class AudioSystem {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private ambience: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private ambSource: AudioBufferSourceNode | null = null;
  private ambFilter: BiquadFilterNode | null = null;
  private ambGain: GainNode | null = null;
  private masterVol = 0.8;
  private sfxVol = 0.85;
  private ambVol = 0.55;
  private last: Record<string, number> = {};
  /** Temporary stereo panner used for spatial one-shots. */
  private spatial: StereoPannerNode | null = null;

  get unlocked() {
    return !!this.ctx;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.masterVol;
      this.master.connect(this.ctx.destination);
      this.sfx = this.ctx.createGain();
      this.sfx.gain.value = this.sfxVol;
      this.sfx.connect(this.master);
      this.ambience = this.ctx.createGain();
      this.ambience.gain.value = 0;
      this.ambience.connect(this.master);

      // white noise buffer
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.startAmbience();
    } catch {
      this.ctx = null;
    }
  }

  setVolumes(master: number, sfx: number, ambience: number) {
    this.masterVol = master;
    this.sfxVol = sfx;
    this.ambVol = ambience;
    if (this.master) this.master.gain.value = master;
    if (this.sfx) this.sfx.gain.value = sfx;
  }

  setAmbience(level: number, rain = 0, fog = 0) {
    this.ambVol = level;
    if (!this.ctx || !this.ambGain || !this.ambFilter) return;
    const target = level * (0.35 + rain * 0.45 + fog * 0.08);
    this.ambGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.8);
    if (this.ambFilter) this.ambFilter.frequency.setTargetAtTime(260 + rain * 950, this.ctx.currentTime, 1.0);
  }

  private startAmbience() {
    if (!this.ctx || !this.noiseBuf || !this.ambience) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.4;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambience);
    src.start();
    this.ambSource = src;
    this.ambFilter = filter;
    this.ambGain = gain;
  }

  private gate(name: string, minGap: number) {
    const now = performance.now();
    if (now - (this.last[name] ?? -1e9) < minGap * 1000) return false;
    this.last[name] = now;
    return true;
  }

  private env(gain: GainNode, t0: number, a: number, peak: number, d: number) {
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0, dest?: AudioNode) {
    if (!this.ctx || !this.sfx) return;
    const out = dest ?? this.spatial ?? this.sfx;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    this.env(g, t0, 0.004, gain, dur);
    osc.connect(g);
    g.connect(out);
    osc.start(t0);
    osc.stop(t0 + dur + 0.06);
  }

  private noise(dur: number, gain: number, filterType: BiquadFilterType, f0: number, f1: number, delay = 0, q = 0.8, dest?: AudioNode) {
    if (!this.ctx || !this.sfx || !this.noiseBuf) return;
    const out = dest ?? this.spatial ?? this.sfx;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
    const g = this.ctx.createGain();
    this.env(g, t0, 0.005, gain, dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.08);
  }

  shoot(kind: string) {
    if (!this.ctx) return;
    if (!this.gate('shoot', 0.028)) return;
    switch (kind) {
      case 'pistol':
        this.noise(0.09, 0.24, 'bandpass', 1900, 520, 0, 1.1); this.tone('triangle', 190, 70, 0.09, 0.2);
        break;
      case 'pistol_heavy':
        this.noise(0.12, 0.28, 'bandpass', 1400, 380, 0, 1.0); this.tone('triangle', 150, 55, 0.13, 0.26);
        break;
      case 'revolver':
        this.noise(0.18, 0.36, 'bandpass', 1100, 240, 0, 0.9); this.tone('sawtooth', 130, 42, 0.2, 0.28);
        break;
      case 'rifle':
        this.noise(0.085, 0.26, 'bandpass', 1500, 500, 0, 1.2); this.tone('square', 170, 64, 0.07, 0.13);
        break;
      case 'smg':
        this.noise(0.055, 0.19, 'highpass', 1600, 900, 0, 0.7); this.tone('square', 230, 100, 0.05, 0.08);
        break;
      case 'burst':
        this.noise(0.07, 0.24, 'bandpass', 1700, 520, 0, 1.1); this.tone('sawtooth', 190, 70, 0.07, 0.11);
        break;
      case 'shotgun':
        this.noise(0.28, 0.5, 'lowpass', 1700, 180, 0, 0.6); this.tone('sine', 110, 35, 0.25, 0.36);
        break;
      case 'minigun':
        this.noise(0.04, 0.16, 'bandpass', 1300, 700, 0, 0.9); this.tone('square', 150, 90, 0.035, 0.06);
        break;
      case 'crossbow':
        this.tone('triangle', 420, 130, 0.14, 0.22); this.noise(0.05, 0.16, 'highpass', 2400, 900, 0.01, 0.6);
        break;
      case 'shock':
        this.tone('sine', 1500, 420, 0.12, 0.16); this.tone('square', 780, 1500, 0.07, 0.06, 0.02); this.noise(0.07, 0.1, 'highpass', 2600, 1200);
        break;
      case 'drone':
        this.tone('sine', 1100, 520, 0.07, 0.08); this.noise(0.04, 0.06, 'highpass', 2200, 1400);
        break;
      default:
        this.noise(0.08, 0.22, 'bandpass', 1600, 500); this.tone('triangle', 180, 70, 0.08, 0.16);
    }
  }

  /** Weapon-class reload foley: shell-by-shell for shotguns, cylinder clicks for revolvers, mag swaps for rifles. */
  reload(kind: string, phase: 'start' | 'end') {
    if (!this.ctx) return;
    if (phase === 'start') {
      if (!this.gate('reload', 0.1)) return;
      if (kind === 'shotgun') {
        this.noise(0.045, 0.16, 'highpass', 1900, 900, 0, 0.8); this.tone('square', 300, 220, 0.03, 0.07, 0.02);
        this.noise(0.05, 0.14, 'highpass', 1500, 800, 0.1, 0.8); this.tone('square', 320, 240, 0.03, 0.07, 0.12);
      } else if (kind === 'revolver') {
        for (let i = 0; i < 4; i++) this.tone('square', 520 - i * 30, 360, 0.02, 0.07, i * 0.045);
      } else if (kind === 'rifle' || kind === 'burst' || kind === 'minigun' || kind === 'crossbow') {
        this.tone('square', 300, 180, 0.05, 0.09); this.noise(0.07, 0.13, 'bandpass', 1300, 500, 0.05, 1.0);
      } else {
        this.tone('square', 380, 250, 0.035, 0.08); this.noise(0.045, 0.09, 'highpass', 1900, 1000, 0.07);
      }
    } else {
      if (!this.gate('reloadend', 0.06)) return;
      if (kind === 'shotgun') {
        this.tone('square', 420, 560, 0.035, 0.09); this.noise(0.05, 0.16, 'highpass', 2200, 1000, 0.02, 0.7);
      } else if (kind === 'revolver') {
        this.tone('square', 480, 660, 0.03, 0.09); this.tone('square', 620, 760, 0.03, 0.08, 0.05);
      } else {
        this.noise(0.045, 0.15, 'highpass', 2100, 1000); this.tone('square', 520, 720, 0.04, 0.08, 0.03);
      }
    }
  }

  /** Plays a one-shot panned left or right relative to the listener. dx > 0 is to the right. */
  playAt(name: string, dx: number, intensity = 1) {
    this.play(name, intensity, Math.max(-0.9, Math.min(0.9, dx / 480)));
  }

  play(name: string, intensity = 1, pan = 0) {
    if (!this.ctx) return;
    if (pan !== 0 && typeof this.ctx.createStereoPanner === 'function') {
      try {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = pan;
        panner.connect(this.sfx!);
        this.spatial = panner;
      } catch { this.spatial = null; }
    } else this.spatial = null;
    this.dispatch(name, intensity);
    if (this.spatial) {
      const p = this.spatial;
      this.spatial = null;
      window.setTimeout(() => { try { p.disconnect(); } catch { /* ignore */ } }, 2500);
    }
  }

  private dispatch(name: string, intensity = 1) {
    switch (name) {
      case 'step':
        if (this.gate('step', 0.2)) this.noise(0.07, 0.055, 'bandpass', 900, 380, 0, 0.9);
        break;
      case 'empty':
        if (this.gate('empty', 0.18)) this.tone('square', 900, 500, 0.025, 0.08);
        break;
      case 'reload_start':
        if (this.gate('reload', 0.12)) { this.tone('square', 360, 240, 0.04, 0.08); this.noise(0.05, 0.1, 'highpass', 1800, 900, 0.08); }
        break;
      case 'reload_end':
        if (this.gate('reloadend', 0.08)) { this.noise(0.04, 0.15, 'highpass', 2100, 1000); this.tone('square', 520, 700, 0.04, 0.08, 0.03); }
        break;
      case 'hit':
        if (this.gate('hit', 0.035)) this.noise(0.06, 0.16 * intensity, 'bandpass', 900, 300, 0, 1.0);
        break;
      case 'headshot':
        if (this.gate('headshot', 0.045)) {
          this.tone('sine', 1180, 1760, 0.08, 0.17); this.tone('triangle', 1760, 2200, 0.1, 0.08, 0.035);
          this.noise(0.045, 0.2, 'highpass', 3200, 1600, 0, 0.7);
        }
        break;
      case 'kill':
        if (this.gate('kill', 0.04)) { this.tone('triangle', 210, 65, 0.12, 0.15); this.noise(0.1, 0.12, 'lowpass', 600, 160); }
        break;
      case 'hurt':
        if (this.gate('hurt', 0.12)) { this.tone('sawtooth', 170, 60, 0.2, 0.3); this.noise(0.16, 0.24, 'lowpass', 500, 120); }
        break;
      case 'death':
        this.tone('sawtooth', 170, 36, 1.2, 0.32); this.noise(0.9, 0.3, 'lowpass', 700, 80);
        break;
      case 'coin':
        if (this.gate('coin', 0.045)) { this.tone('sine', 1320, 1320, 0.05, 0.1); this.tone('sine', 1840, 1840, 0.08, 0.08, 0.045); }
        break;
      case 'charm':
        if (this.gate('charm', 0.035)) { this.tone('sine', 780, 1170, 0.09, 0.09); this.tone('triangle', 1170, 1560, 0.12, 0.06, 0.05); }
        break;
      case 'ammo':
        if (this.gate('ammo', 0.08)) { this.noise(0.06, 0.14, 'bandpass', 700, 400); this.tone('square', 260, 190, 0.05, 0.07, 0.04); }
        break;
      case 'health':
        if (this.gate('health', 0.08)) { this.tone('sine', 440, 660, 0.14, 0.12); this.tone('sine', 660, 880, 0.16, 0.1, 0.09); }
        break;
      case 'upgrade_ready':
        [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f * 1.01, 0.24, 0.14, i * 0.075));
        break;
      case 'upgrade_pick':
        [392, 523, 659, 784, 1047].forEach((f, i) => this.tone('sine', f, f, 0.2, 0.13, i * 0.055));
        break;
      case 'melee':
        if (this.gate('melee', 0.06)) { this.noise(0.12, 0.22, 'bandpass', 700, 2400, 0, 1.3); this.tone('triangle', 320, 150, 0.08, 0.09, 0.05); }
        break;
      case 'melee_heavy':
        if (this.gate('melee', 0.08)) { this.noise(0.18, 0.32, 'bandpass', 420, 1200, 0, 1.1); this.tone('sine', 110, 40, 0.2, 0.24, 0.06); }
        break;
      case 'explosion':
        if (this.gate('explosion', 0.06)) {
          this.noise(0.55, 0.62 * intensity, 'lowpass', 1500, 70, 0, 0.7); this.tone('sine', 90, 28, 0.45, 0.5 * intensity);
        }
        break;
      case 'throw':
        if (this.gate('throw', 0.08)) this.noise(0.12, 0.14, 'bandpass', 600, 1500, 0, 1.2);
        break;
      case 'heal':
        [520, 660, 790, 990].forEach((f, i) => this.tone('sine', f, f * 1.02, 0.16, 0.11, i * 0.06));
        break;
      case 'deploy':
        this.tone('sawtooth', 220, 660, 0.18, 0.12); this.tone('sine', 990, 1320, 0.16, 0.1, 0.15);
        break;
      case 'click':
        if (this.gate('click', 0.03)) this.tone('triangle', 640, 420, 0.035, 0.09);
        break;
      case 'error':
        if (this.gate('error', 0.1)) this.tone('square', 160, 120, 0.11, 0.1);
        break;
      case 'pickup_misc':
        this.tone('sine', 880, 1320, 0.08, 0.08);
        break;
      case 'thunder':
        this.noise(1.8, 0.42, 'lowpass', 420, 45, 0, 0.5); this.tone('sine', 62, 28, 1.4, 0.25, 0.05);
        break;
      case 'weather_alert':
        if (this.gate('weather', 0.4)) {
          this.tone('sine', 520, 620, 0.16, 0.09); this.tone('triangle', 780, 780, 0.22, 0.06, 0.12);
          this.noise(0.5, 0.06, 'lowpass', 700, 180, 0.04);
        }
        break;
      case 'boss_roar':
        this.tone('sawtooth', 95, 42, 0.9, 0.35); this.tone('square', 62, 34, 1.1, 0.2, 0.15); this.noise(0.8, 0.2, 'lowpass', 380, 100, 0.1);
        break;
      case 'boss_death':
        this.noise(1.2, 0.6, 'lowpass', 1100, 50, 0, 0.6); this.tone('sawtooth', 160, 28, 1.3, 0.36); this.tone('sine', 70, 24, 1.0, 0.4, 0.1);
        break;
      case 'shock':
        if (this.gate('shock', 0.06)) { this.tone('square', 1500, 300, 0.14, 0.1); this.noise(0.14, 0.12, 'highpass', 2500, 900); }
        break;
      case 'boss_slam':
        if (this.gate('slam', 0.08)) { this.noise(0.4, 0.45, 'lowpass', 500, 55); this.tone('sine', 85, 30, 0.35, 0.4); }
        break;
      case 'scream':
        if (this.gate('scream', 0.4)) { this.tone('sawtooth', 520, 820, 0.35, 0.12); this.tone('sawtooth', 540, 900, 0.3, 0.09, 0.08); }
        break;
      case 'portal':
        if (this.gate('portal', 0.2)) { this.tone('sine', 140, 720, 0.25, 0.14); this.noise(0.25, 0.14, 'bandpass', 500, 2400, 0, 1.4); }
        break;
      case 'boss_arrive':
        [62, 78, 62, 105].forEach((f, i) => this.tone('sawtooth', f, f * 0.8, 0.5, 0.22, i * 0.32));
        this.noise(1.8, 0.22, 'lowpass', 240, 80, 0.1);
        break;
      case 'victory':
        [392, 523, 659, 784, 1047, 1319].forEach((f, i) => this.tone('triangle', f, f, 0.3, 0.14, i * 0.08));
        break;
      case 'drone_shot':
        if (this.gate('droneshot', 0.07)) { this.tone('square', 1250, 520, 0.055, 0.09); this.noise(0.04, 0.09, 'highpass', 2600, 1400); }
        break;
      case 'ultimate':
        [196, 294, 392, 587, 784].forEach((f, i) => this.tone('sawtooth', f, f * 1.5, 0.35, 0.16, i * 0.07));
        this.noise(0.7, 0.3, 'lowpass', 1800, 140, 0.05);
        break;
      case 'nuke':
        this.noise(2.6, 0.75, 'lowpass', 2600, 35, 0.1, 0.6);
        this.tone('sine', 110, 22, 2.2, 0.55, 0.05);
        this.tone('sawtooth', 70, 18, 2.0, 0.3, 0.2);
        break;
      case 'gunship':
        if (this.gate('gunship', 0.2)) { this.tone('sawtooth', 95, 110, 0.18, 0.08); this.noise(0.16, 0.08, 'lowpass', 520, 260); }
        break;
      case 'max_tier':
        [62, 70, 62, 116, 62, 70, 62, 116].forEach((f, i) => this.tone('sawtooth', f, f * 2.2, 0.28, 0.2, i * 0.18));
        this.noise(1.6, 0.24, 'lowpass', 420, 110, 0.1);
        break;
      case 'alarm':
        if (this.gate('alarm', 0.4)) { this.tone('square', 780, 980, 0.16, 0.09); this.tone('square', 980, 780, 0.16, 0.09, 0.18); }
        break;
      case 'revive':
        this.noise(0.5, 0.3, 'lowpass', 1600, 180); [440, 660, 880, 1320].forEach((f, i) => this.tone('sine', f, f * 1.2, 0.3, 0.14, i * 0.07));
        break;
      case 'phoenix':
        this.noise(0.9, 0.4, 'lowpass', 1800, 180, 0, 0.7); [440, 660, 880, 1320].forEach((f, i) => this.tone('sine', f, f * 1.5, 0.6, 0.14, i * 0.05));
        break;
    }
  }
}
