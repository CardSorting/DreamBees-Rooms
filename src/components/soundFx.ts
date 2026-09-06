/**
 * DreamBees Rooms - Pure Web Audio Micro-Feedback
 * Generates subtle, pleasant synth chimes & high-velocity audio effects.
 */

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (!audioCtx && typeof window !== 'undefined') {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

export const SoundFx = {
  // Pleasant crystal chime on generation resolution
  playSuccess(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6 chord

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);

        gain.gain.setValueAtTime(0.001, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.04, now + idx * 0.06 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.45);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.5);
      });
    } catch (_e) {
      // Audio fallback
    }
  },

  // Soft organic pop for peer reactions & likes
  playPop(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);

      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.12);
    } catch (_e) {
      // Audio fallback
    }
  },

  // Esports victory fanfare airhorn synth
  playAirhorn(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const freqs = [466.16, 466.16, 466.16, 622.25]; // Bb4, Bb4, Bb4, Eb5

      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + idx * 0.12);

        gain.gain.setValueAtTime(0.001, now + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.12 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.2);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.12);
        osc.stop(now + idx * 0.12 + 0.22);
      });
    } catch (_e) {
      // Audio fallback
    }
  },

  // Buzzer on match decider
  playBuzzer(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(160, now);

      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.45);
    } catch (_e) {
      // Audio fallback
    }
  },

  // Rapid combo hit with dynamic rising frequency
  playComboHit(comboCount = 1): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      const baseFreq = 300 + Math.min(600, comboCount * 45);
      osc.type = comboCount > 5 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.08);

      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.1);
    } catch (_e) {
      // Audio fallback
    }
  },

  // Overclock speed whoosh sound
  playOverclock(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(900, now + 0.18);

      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.25);
    } catch (_e) {
      // Audio fallback
    }
  },

  // Heavy 808 Sub-Bass Drop for Fever Mode / Bombs
  playSubDrop(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.5);

      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.6);
    } catch (_e) {
      // Audio fallback
    }
  },

  // Balatro-style multiplier synth chord
  playBalatroChime(comboLevel = 1): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const baseFreq = 440 * Math.pow(2, (comboLevel % 12) / 12);
      const chord = [baseFreq, baseFreq * 1.25, baseFreq * 1.5]; // Major triad

      chord.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + idx * 0.03);

        gain.gain.setValueAtTime(0.035, now + idx * 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.03 + 0.28);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.03);
        osc.stop(now + idx * 0.03 + 0.3);
      });
    } catch (_e) {
      // Audio fallback
    }
  },

  // Rapid gold coin chime shower
  playCoinShower(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      [880, 1174.66, 1760].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + idx * 0.05);

        gain.gain.setValueAtTime(0.04, now + idx * 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.05 + 0.15);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.05);
        osc.stop(now + idx * 0.05 + 0.16);
      });
    } catch (_e) {
      // Audio fallback
    }
  },

  // Rapid-fire laser blaster pulse
  playLaserFire(pitchMod = 1): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(880 * pitchMod, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.07);

      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.08);
    } catch (_e) {
      // Audio fallback
    }
  },

  // High-octane nitro engine rev turbo
  playNitroRev(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(80, now);
      osc.frequency.exponentialRampToValueAtTime(450, now + 0.25);

      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.3);
    } catch (_e) {
      // Audio fallback
    }
  },

  // Heavy shockwave impact thump
  playShockwaveImpact(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(200, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.35);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.4);
    } catch (_e) {
      // Audio fallback
    }
  },

  // Dynamic ascending pitch corresponding directly to win probability %
  playOddsSurge(probabilityPercent = 50): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const baseFreq = 300 + (probabilityPercent / 100) * 600; // 300Hz (0%) to 900Hz (100%)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = probabilityPercent >= 70 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.35, now + 0.1);

      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.12);
    } catch (_e) {
      // Audio fallback
    }
  },

  // Electrifying power surge on Tug of War lead takeover
  playLeadTakeover(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const notes = [587.33, 739.99, 880.00, 1174.66]; // D5, F#5, A5, D6 chord
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + idx * 0.04);

        gain.gain.setValueAtTime(0.05, now + idx * 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.04 + 0.25);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.04);
        osc.stop(now + idx * 0.04 + 0.28);
      });
    } catch (_e) {
      // Audio fallback
    }
  },

  // Crisp broadcaster radio click & mic pulse
  playCasterRadio(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(700, now + 0.04);

      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.06);
    } catch (_e) {
      // Audio fallback
    }
  },

  // Dual-tone urgent siren for Sudden Death Overclock
  playAlarm(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      [0, 0.22, 0.44].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(880, now + offset);
        osc.frequency.linearRampToValueAtTime(587.33, now + offset + 0.18);

        gain.gain.setValueAtTime(0.06, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.2);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + offset);
        osc.stop(now + offset + 0.21);
      });
    } catch (_e) {
      // Audio fallback
    }
  },

  // Heavy distorted metallic impact for Technical Knockouts (T.K.O.)
  playTkoImpact(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      // Sub boom
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(30, now + 0.6);

      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.7);

      // Metallic high hit
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'square';
      osc2.frequency.setValueAtTime(1480, now);
      osc2.frequency.exponentialRampToValueAtTime(300, now + 0.2);

      gain2.gain.setValueAtTime(0.08, now);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      osc2.connect(gain2);
      gain2.connect(ctx.destination);

      osc2.start(now);
      osc2.stop(now + 0.26);
    } catch (_e) {
      // Audio fallback
    }
  },

  // Triumphant brass chord sequence for round victories
  playVictoryFanfare(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      // Fanfare: C5 -> E5 -> G5 -> C6 held
      const chords = [
        { freqs: [523.25, 659.25], start: 0, dur: 0.12 },
        { freqs: [587.33, 698.46], start: 0.14, dur: 0.12 },
        { freqs: [659.25, 783.99], start: 0.28, dur: 0.14 },
        { freqs: [783.99, 1046.50, 1318.51], start: 0.44, dur: 0.6 }
      ];

      chords.forEach(c => {
        c.freqs.forEach(freq => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();

          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + c.start);

          gain.gain.setValueAtTime(0.001, now + c.start);
          gain.gain.exponentialRampToValueAtTime(0.045, now + c.start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + c.start + c.dur);

          osc.connect(gain);
          gain.connect(ctx.destination);

          osc.start(now + c.start);
          osc.stop(now + c.start + c.dur + 0.02);
        });
      });
    } catch (_e) {
      // Audio fallback
    }
  },

  // Cascading golden harmonic arpeggios + sub-bass celebration for tournament champions
  playChampionshipTrophy(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      // Grand arpeggio: C4, G4, C5, E5, G5, B5, C6
      const arpeggio = [261.63, 392.00, 523.25, 659.25, 783.99, 987.77, 1046.50];
      arpeggio.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);

        gain.gain.setValueAtTime(0.001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.05, now + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.5);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.52);
      });

      // Sub drop impact underneath
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(90, now + 0.45);
      sub.frequency.exponentialRampToValueAtTime(32, now + 1.2);

      subGain.gain.setValueAtTime(0.12, now + 0.45);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);

      sub.connect(subGain);
      subGain.connect(ctx.destination);

      sub.start(now + 0.45);
      sub.stop(now + 1.3);
    } catch (_e) {
      // Audio fallback
    }
  },

  // Authentic hardwood judicial gavel strike with acoustic sound block resonance
  playGavelKnock(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      // Double strike: Primary impact followed by immediate bounce resonance
      const strikes = [
        { timeOffset: 0, freq: 240, endFreq: 120, gainVal: 0.18, dur: 0.14 },
        { timeOffset: 0.09, freq: 210, endFreq: 110, gainVal: 0.12, dur: 0.12 }
      ];

      strikes.forEach(s => {
        const strikeTime = now + s.timeOffset;

        // Fundamental wood resonance
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(s.freq, strikeTime);
        osc.frequency.exponentialRampToValueAtTime(s.endFreq, strikeTime + s.dur);

        gain.gain.setValueAtTime(0.001, strikeTime);
        gain.gain.exponentialRampToValueAtTime(s.gainVal, strikeTime + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, strikeTime + s.dur);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(strikeTime);
        osc.stop(strikeTime + s.dur + 0.01);

        // Acoustic wood block click transient
        const clickOsc = ctx.createOscillator();
        const clickGain = ctx.createGain();
        clickOsc.type = 'sine';
        clickOsc.frequency.setValueAtTime(860, strikeTime);
        clickOsc.frequency.exponentialRampToValueAtTime(320, strikeTime + 0.025);

        clickGain.gain.setValueAtTime(0.08, strikeTime);
        clickGain.gain.exponentialRampToValueAtTime(0.0001, strikeTime + 0.025);

        clickOsc.connect(clickGain);
        clickGain.connect(ctx.destination);

        clickOsc.start(strikeTime);
        clickOsc.stop(strikeTime + 0.03);
      });
    } catch (_e) {
      // Audio fallback
    }
  },

  // Combat sports ringside timekeeper's 10-second warning wooden clapper (3 rapid wood clacks)
  playTenSecondClapper(): void {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      // 3 rhythmic clacks at 0.08s intervals
      [0, 0.09, 0.18].forEach(offset => {
        const t = now + offset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'square';
        osc.frequency.setValueAtTime(740, t);
        osc.frequency.exponentialRampToValueAtTime(360, t + 0.035);

        gain.gain.setValueAtTime(0.07, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(t);
        osc.stop(t + 0.045);
      });
    } catch (_e) {
      // Audio fallback
    }
  }
};
