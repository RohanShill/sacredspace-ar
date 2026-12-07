// Acoustic Sanctuary — Zero-dependency Web Audio API synthesizer
// Synthesizes traditional bronze temple bell (Ghanti), two-tone Sumeru gong chime,
// subtle wooden Tulsi bead click, and continuous C# Tanpura drone.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.tanpuraActive = false;
    this.tanpuraGain = null;
    this.tanpuraNodes = [];
    this.tanpuraTimer = null;
    this.enabled = true;
  }

  ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled && this.tanpuraActive) {
      this.stopTanpura();
    }
  }

  /**
   * Heavy bronze hand-bell (Ghanti):
   * Dual high-frequency metallic sine oscillators + harmonic partials + FM strike transient
   * feeding through exponential gain decay nodes for bright strike and lingering hum.
   */
  playTempleBell() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const bellBus = ctx.createGain();
    bellBus.gain.setValueAtTime(0.45, now);
    bellBus.connect(this.masterGain);

    // Metallic bell partials (inharmonic bronze ratios with subtle beating pairs)
    const partials = [
      { freq: 587.33, amp: 0.34, decay: 3.4 }, // Hum partial
      { freq: 588.9, amp: 0.20, decay: 3.2 },  // Warm bronze beat
      { freq: 1174.66, amp: 0.42, decay: 2.7 }, // Primary strike
      { freq: 1177.1, amp: 0.22, decay: 2.5 },
      { freq: 1760.0, amp: 0.25, decay: 1.9 }, // Tierce/Quint overtone
      { freq: 2349.3, amp: 0.22, decay: 1.45 }, // Nominal
      { freq: 3218.5, amp: 0.14, decay: 0.9 },  // Bright metallic shimmer
      { freq: 4480.0, amp: 0.08, decay: 0.45 }, // Initial clapper ring
    ];

    // FM strike transient for authentic clapper-on-bronze impact
    const modOsc = ctx.createOscillator();
    const modGain = ctx.createGain();
    modOsc.type = 'sine';
    modOsc.frequency.setValueAtTime(1765, now);
    modGain.gain.setValueAtTime(520, now);
    modGain.gain.exponentialRampToValueAtTime(1.0, now + 0.14);
    modOsc.connect(modGain);
    modOsc.start(now);
    modOsc.stop(now + 0.18);

    partials.forEach((p, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();

      osc.type = idx % 3 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      if (idx === 2) {
        modGain.connect(osc.frequency);
      }

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.amp, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(g);
      g.connect(bellBus);
      osc.start(now);
      osc.stop(now + p.decay + 0.05);
    });
  }

  /**
   * Two-tone temple gong chime for Japa round completion (108 mantras / Sumeru).
   */
  playRoundChime() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [
      { freq: 554.37, delay: 0, decay: 2.3, amp: 0.3 },    // C#5
      { freq: 830.61, delay: 0.16, decay: 2.8, amp: 0.34 }, // G#5
    ];

    notes.forEach(({ freq, delay, decay, amp }) => {
      const t = now + delay;
      const harmonics = [1, 2.002, 2.995];
      harmonics.forEach((mult, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq * mult, t);

        const partialAmp = amp / (i * 2.2 + 1);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(partialAmp, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + decay / (i + 1));

        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + decay + 0.05);
      });
    });
  }

  /**
   * Gentle wooden Tulsi bead tap for subtle tactile-audio sync.
   */
  playBeadTick() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.025);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(680, now);
    filter.Q.setValueAtTime(2.5, now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.04);
  }

  /**
   * Meditative C# Tanpura drone (Sa = C#3 = 138.59 Hz).
   * Combines a warm harmonic bed with rhythmic 4-string plucks (Pa - Sa' - Sa' - Sa).
   */
  startTanpura() {
    const ctx = this.ensureContext();
    if (!ctx || this.tanpuraActive) return;

    this.tanpuraActive = true;
    const now = ctx.currentTime;

    const droneBus = ctx.createGain();
    droneBus.gain.setValueAtTime(0.0001, now);
    droneBus.gain.linearRampToValueAtTime(0.22, now + 1.4);

    const warmthFilter = ctx.createBiquadFilter();
    warmthFilter.type = 'lowpass';
    warmthFilter.frequency.setValueAtTime(920, now);
    warmthFilter.Q.setValueAtTime(0.9, now);

    droneBus.connect(warmthFilter);
    warmthFilter.connect(this.masterGain);
    this.tanpuraGain = droneBus;

    // Sustained foundational Sa (C#2 + C#3 + G#3)
    const bedFreqs = [
      { freq: 69.30, type: 'sine', amp: 0.32 },
      { freq: 138.59, type: 'triangle', amp: 0.25 },
      { freq: 207.65, type: 'sine', amp: 0.14 },
    ];

    bedFreqs.forEach(({ freq, type, amp }) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(amp, now);
      osc.connect(g);
      g.connect(droneBus);
      osc.start(now);
      this.tanpuraNodes.push(osc, g);
    });

    // Plucked string cycle: Pa (G#3), Sa' (C#4), Sa' (C#4), Sa (C#3)
    const strings = [207.65, 277.18, 277.18, 138.59];
    let step = 0;

    const pluckString = () => {
      if (!this.tanpuraActive || !this.ctx) return;
      const t = this.ctx.currentTime;
      const baseFreq = strings[step % strings.length];
      step += 1;

      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const pluckFilter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseFreq, t);
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(baseFreq * 2.001, t);

      pluckFilter.type = 'lowpass';
      pluckFilter.frequency.setValueAtTime(320, t);
      pluckFilter.frequency.linearRampToValueAtTime(1350, t + 0.35);
      pluckFilter.frequency.exponentialRampToValueAtTime(360, t + 3.4);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6);

      osc.connect(pluckFilter);
      overtone.connect(pluckFilter);
      pluckFilter.connect(g);
      g.connect(droneBus);

      osc.start(t);
      overtone.start(t);
      osc.stop(t + 3.7);
      overtone.stop(t + 3.7);
    };

    pluckString();
    this.tanpuraTimer = setInterval(pluckString, 1150);
  }

  stopTanpura() {
    this.tanpuraActive = false;
    if (this.tanpuraTimer) {
      clearInterval(this.tanpuraTimer);
      this.tanpuraTimer = null;
    }

    if (this.ctx && this.tanpuraGain) {
      const now = this.ctx.currentTime;
      try {
        this.tanpuraGain.gain.cancelScheduledValues(now);
        this.tanpuraGain.gain.setValueAtTime(this.tanpuraGain.gain.value || 0.01, now);
        this.tanpuraGain.gain.linearRampToValueAtTime(0.0001, now + 0.6);
      } catch {
        // Ignore ramp errors
      }
    }

    const nodesToStop = this.tanpuraNodes;
    this.tanpuraNodes = [];
    setTimeout(() => {
      nodesToStop.forEach((node) => {
        if (typeof node.stop === 'function') {
          try {
            node.stop();
          } catch {
            // Already stopped
          }
        }
        try {
          node.disconnect();
        } catch {
          // Ignore
        }
      });
    }, 650);
  }

  toggleTanpura() {
    if (this.tanpuraActive) {
      this.stopTanpura();
      return false;
    }
    this.startTanpura();
    return true;
  }
}
