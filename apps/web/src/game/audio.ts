export type DigMaterial = 'dirt' | 'root' | 'wood' | 'stone' | 'clang';

export interface MusicLayers {
  moonshine: boolean;
  mushroom: boolean;
  goldRush: boolean;
}

const MUSIC_STEP_SEC = 60 / 132 / 4; // 132 BPM 16th notes (~113.6ms)
const MUSIC_LOOP_STEPS = 32;

const GOLD_RUSH_BELL_NOTES: readonly (number | null)[] = [
  // Sparkling golden octave chimes locked to the D-minor progression
  1174.66, null, 880.0, 1174.66, 1396.91, null, 1174.66, null,
  1046.5, null, 880.0, 1046.5, 1318.51, null, 1174.66, null,
  1174.66, null, 932.33, 1174.66, 1567.98, null, 1396.91, null,
  1318.51, null, 1108.73, 1318.51, 1760.0, null, 1318.51, null,
];

const GOLD_RUSH_BRASS_CHORDS: Readonly<Record<number, readonly [number, number]>> = {
  0: [146.83, 220.0], // D3 + A3
  6: [174.61, 261.63], // F3 + C4
  12: [146.83, 220.0], // D3 + A3
  16: [196.0, 293.66], // G3 + D4
  22: [174.61, 261.63], // F3 + C4
  26: [220.0, 329.63], // A3 + E4
};

// 2-bar D-minor / Dorian progression shared across Moonshine, Mushroom & Enlightened stems
const MOONSHINE_BASS_NOTES: readonly (number | null)[] = [
  // Bar 1: Dm7 -> F6
  73.42, null, 110.0, null, 87.31, null, 110.0, null,
  73.42, null, 87.31, null, 98.0, null, 110.0, null,
  // Bar 2: Gm7 -> A7
  98.0, null, 146.83, null, 116.54, null, 98.0, null,
  110.0, null, 82.41, null, 110.0, null, 138.59, null,
];

const MOONSHINE_CHORD_STABS: Readonly<Record<number, readonly number[]>> = {
  2: [293.66, 349.23, 440.0], // Dm
  6: [293.66, 349.23, 440.0],
  10: [349.23, 440.0, 523.25], // F
  14: [349.23, 440.0, 523.25],
  18: [392.0, 466.16, 587.33], // Gm
  22: [392.0, 466.16, 587.33],
  26: [329.63, 392.0, 554.37], // A7
  30: [329.63, 440.0, 554.37],
};

// Hypnotic psychedelic spore arpeggio locked to the exact same harmony
const MUSHROOM_ARP_NOTES: readonly (number | null)[] = [
  // Bar 1 (Dm9 / Fmaj7)
  293.66, 349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 349.23,
  293.66, 440.0, 523.25, 659.25, 587.33, 523.25, 440.0, 349.23,
  // Bar 2 (Gm7 / A7)
  392.0, 466.16, 587.33, 698.46, 659.25, 587.33, 466.16, 392.0,
  440.0, 554.37, 659.25, 783.99, 659.25, 554.37, 440.0, 329.63,
];

// Soaring epic lead melody added when Moonshine + Mushrooms fuse into Enlightened
const ENLIGHTENED_LEAD_NOTES: Readonly<Record<number, { freq: number; steps: number }>> = {
  0: { freq: 587.33, steps: 3 }, // D5
  3: { freq: 698.46, steps: 3 }, // F5
  6: { freq: 880.0, steps: 2 }, // A5
  8: { freq: 1046.5, steps: 3 }, // C6
  11: { freq: 880.0, steps: 3 }, // A5
  14: { freq: 783.99, steps: 2 }, // G5
  16: { freq: 698.46, steps: 2 }, // F5
  18: { freq: 783.99, steps: 2 }, // G5
  20: { freq: 932.33, steps: 4 }, // Bb5
  24: { freq: 880.0, steps: 3 }, // A5
  27: { freq: 659.25, steps: 2 }, // E5
  29: { freq: 554.37, steps: 3 }, // C#5
};

class SoundFX {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastWarningAt = 0;
  private lastSteamAt = 0;
  private lastGravelAt = 0;
  private lastBoreAt = 0;
  private lastExplosionAt = 0;
  private lastLootAt = 0;
  private lastRicochetAt = 0;
  private lastFuseAt = 0;
  private noiseCache = new Map<string, AudioBuffer>();
  private musicBus: GainNode | null = null;
  private musicActive = false;
  private musicStep = 0;
  private nextStepTime = 0;
  private choirRig: {
    master: GainNode;
    f1: BiquadFilterNode;
    f2: BiquadFilterNode;
    voices: OscillatorNode[];
  } | null = null;
  private lastChoirLevel = 1;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(value: boolean): void {
    this.muted = value;
    this.syncMusicMute();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.syncMusicMute();
    return this.muted;
  }

  private syncMusicMute(): void {
    if (this.muted && this.ctx) {
      if (this.musicBus) {
        this.musicBus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
      }
      if (this.choirRig) {
        this.choirRig.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
      }
      this.musicActive = false;
      this.lastChoirLevel = 1;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseSource(ctx: AudioContext, durationSec: number, decayRatio: number): AudioBufferSourceNode {
    const durKey = Math.round(durationSec * 100);
    const decayKey = Math.round(decayRatio * 100);
    const cacheKey = `${ctx.sampleRate}|${durKey}|${decayKey}`;
    let buffer = this.noiseCache.get(cacheKey);
    if (!buffer) {
      const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
      buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      const invDecay = 1 / (bufferSize * decayRatio);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i * invDecay);
      }
      if (this.noiseCache.size < 32) {
        this.noiseCache.set(cacheKey, buffer);
      }
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    return noise;
  }

  playDig(material: DigMaterial): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const jitter = 0.93 + Math.random() * 0.14;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (material === 'clang') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(620 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(240 * jitter, now + 0.14);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      const ping = ctx.createOscillator();
      const pingGain = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(1180 * jitter, now);
      ping.frequency.exponentialRampToValueAtTime(740 * jitter, now + 0.1);
      pingGain.gain.setValueAtTime(0.07, now);
      pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      ping.connect(pingGain);
      pingGain.connect(ctx.destination);
      ping.start(now);
      ping.stop(now + 0.12);
    } else if (material === 'wood') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(195 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.09);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      this.playDigCrunch(ctx, now, 0.075, 1100 * jitter, 420, 1.4, 0.12);
    } else if (material === 'root') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(260 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
      gain.gain.setValueAtTime(0.085, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      this.playDigCrunch(ctx, now, 0.08, 1350 * jitter, 520, 1.3, 0.12);
    } else if (material === 'stone') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(410 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.075);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      this.playDigCrunch(ctx, now, 0.085, 2250 * jitter, 860, 1.5, 0.17);
    } else {
      // Shovel biting & scooping dirt/clay/moss earth: warm soil thud + gritty scoop crunch
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(54, now + 0.085);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      this.playDigCrunch(ctx, now, 0.11, 1480 * jitter, 420 * jitter, 1.05, 0.21);
    }

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  private playDigCrunch(
    ctx: AudioContext,
    now: number,
    dur: number,
    startHz: number,
    endHz: number,
    q: number,
    peakGain: number
  ): void {
    const noise = this.createNoiseSource(ctx, dur, 0.42);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(q, now);
    filter.frequency.setValueAtTime(startHz, now);
    filter.frequency.exponentialRampToValueAtTime(endHz, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  playPowerStrike(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playJackhammer(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.032;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(190, t);
      osc.frequency.exponentialRampToValueAtTime(70, t + 0.028);
      gain.gain.setValueAtTime(0.095, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.032);
    }
  }

  playSwing(isPower: boolean, isJackhammer: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (isJackhammer) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.055);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
      return;
    }

    // Crisp filtered air whoosh for empty shovel / power swings
    const dur = isPower ? 0.16 : 0.11;
    const noise = this.createNoiseSource(ctx, dur, 0.35);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.8, now);
    filter.frequency.setValueAtTime(isPower ? 720 : 940, now);
    filter.frequency.exponentialRampToValueAtTime(isPower ? 240 : 340, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(isPower ? 0.16 : 0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  playLand(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 130 : 105, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + (heavy ? 0.11 : 0.065));
    gain.gain.setValueAtTime(heavy ? 0.15 : 0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.12 : 0.07));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playJump(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(390, now + 0.1);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playPickup(kind: 'loot' | 'buff' | 'flare'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (kind === 'loot') {
      const nowMs = performance.now();
      if (nowMs - this.lastLootAt < 45) return;
      this.lastLootAt = nowMs;
    }

    const now = ctx.currentTime;
    const notes = kind === 'loot' ? [523, 659] : kind === 'flare' ? [440, 660, 880] : [392, 523, 784];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const start = now + idx * 0.05;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.1, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.13);
    });
  }

  playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (nowMs - this.lastExplosionAt < 65) return;
    this.lastExplosionAt = nowMs;

    const now = ctx.currentTime;

    // Deep chest-thumping dynamite bass boom
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(155, now);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    subGain.gain.setValueAtTime(0.34, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    subOsc.connect(subGain);
    subGain.connect(ctx.destination);
    subOsc.start(now);
    subOsc.stop(now + 0.45);

    // Mid-low punch transient so it carries on laptop/small speakers
    const punchOsc = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(210, now);
    punchOsc.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    punchGain.gain.setValueAtTime(0.22, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    punchOsc.connect(punchGain);
    punchGain.connect(ctx.destination);
    punchOsc.start(now);
    punchOsc.stop(now + 0.2);

    // Full-bodied blast roar sweeping from crisp crackle down to rumble
    const noise = this.createNoiseSource(ctx, 0.46, 0.32);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2100, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.45);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.34, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  playFuseHiss(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (nowMs - this.lastFuseAt < 100) return;
    this.lastFuseAt = nowMs;

    const now = ctx.currentTime;
    const noise = this.createNoiseSource(ctx, 0.34, 0.45);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(2600, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  playSteamVent(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (!heavy && nowMs - this.lastSteamAt < 450) return;
    this.lastSteamAt = nowMs;

    const now = ctx.currentTime;
    const dur = heavy ? 0.35 : 0.22;
    const noise = this.createNoiseSource(ctx, dur, 0.5);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.2, now);
    filter.frequency.setValueAtTime(2200, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.2 : 0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  playGravelCrumble(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (nowMs - this.lastGravelAt < 160) return;
    this.lastGravelAt = nowMs;

    const now = ctx.currentTime;
    const noise = this.createNoiseSource(ctx, 0.14, 0.38);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(580, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  playGoldRush(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  playEnlightened(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [392, 523.25, 659.25, 987.77].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.05;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.06, t + 0.24);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  /**
   * Valorant-style escalating multi-chain SFX: ascends in pitch, harmonic richness & punch,
   * reaching an epic resonant bell climax at 5 chains (and staying peaked above 5).
   */
  playEnlightenedChain(chain: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const tier = Math.max(2, Math.min(5, chain));
    const now = ctx.currentTime;

    // Ascending tonal roots per tier (x2 -> D4, x3 -> F#4, x4 -> A4, x5 -> D5 climax)
    const tierChords: Record<number, readonly number[]> = {
      2: [293.66, 440.0],
      3: [369.99, 554.37, 739.99],
      4: [440.0, 659.25, 880.0, 1108.73],
      5: [587.33, 739.99, 880.0, 1174.66, 1479.98],
    };

    // Punchy low sub-thump scaled with tier
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115 + (tier - 2) * 18, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    subGain.gain.setValueAtTime(0.14 + (tier - 2) * 0.025, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.19);

    // Ascending metallic bell + harmonic shimmer chord
    const notes = tierChords[tier];
    const sustain = tier === 5 ? 0.56 : 0.24 + (tier - 2) * 0.07;
    notes.forEach((freq, idx) => {
      const startT = now + idx * 0.026;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq * 0.992, startT);
      osc.frequency.exponentialRampToValueAtTime(freq, startT + 0.03);

      const amp = (tier === 5 ? 0.11 : 0.085) * Math.pow(0.88, idx);
      gain.gain.setValueAtTime(0.001, startT);
      gain.gain.linearRampToValueAtTime(amp, startT + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, startT + sustain);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startT);
      osc.stop(startT + sustain + 0.02);
    });

    // Extra shimmering high-end air riser & crisp finish sparkle on tier 4 and 5 ("ACE" climax)
    if (tier >= 4) {
      const sweepDur = tier === 5 ? 0.24 : 0.15;
      const noise = this.createNoiseSource(ctx, sweepDur, 0.55);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(2.6, now);
      filter.frequency.setValueAtTime(tier === 5 ? 1600 : 1200, now);
      filter.frequency.exponentialRampToValueAtTime(tier === 5 ? 4800 : 3200, now + sweepDur);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(tier === 5 ? 0.13 : 0.07, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + sweepDur);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
    }
  }

  private ensureChoirRig(ctx: AudioContext) {
    if (this.choirRig) return this.choirRig;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);

    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowpass';
    warmth.frequency.setValueAtTime(1850, ctx.currentTime);
    warmth.Q.setValueAtTime(0.6, ctx.currentTime);

    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(480, ctx.currentTime);
    f1.Q.setValueAtTime(3.0, ctx.currentTime);

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(960, ctx.currentTime);
    f2.Q.setValueAtTime(4.0, ctx.currentTime);

    const f1Gain = ctx.createGain();
    f1Gain.gain.setValueAtTime(0.85, ctx.currentTime);
    const f2Gain = ctx.createGain();
    f2Gain.gain.setValueAtTime(0.55, ctx.currentTime);

    f1.connect(f1Gain);
    f2.connect(f2Gain);
    f1Gain.connect(warmth);
    f2Gain.connect(warmth);
    warmth.connect(master);
    master.connect(ctx.destination);

    // Subtle ensemble vibrato LFO shared across voices
    const vibrato = ctx.createOscillator();
    const vibratoGain = ctx.createGain();
    vibrato.type = 'sine';
    vibrato.frequency.setValueAtTime(5.1, ctx.currentTime);
    vibratoGain.gain.setValueAtTime(2.6, ctx.currentTime);
    vibrato.connect(vibratoGain);
    vibrato.start(ctx.currentTime);

    const baseFreqs = [146.83, 220.0, 293.66, 349.23];
    const detunes = [-5, 4, -6, 6];
    const voices = baseFreqs.map((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.detune.setValueAtTime(detunes[idx], ctx.currentTime);
      vibratoGain.connect(osc.frequency);

      const vGain = ctx.createGain();
      vGain.gain.setValueAtTime(idx === 0 ? 0.34 : 0.25, ctx.currentTime);
      osc.connect(vGain);
      vGain.connect(f1);
      vGain.connect(f2);
      osc.start(ctx.currentTime);
      return osc;
    });

    this.choirRig = { master, f1, f2, voices };
    return this.choirRig;
  }

  /**
   * Persistent low-CPU orchestral choir bed that swells louder and brighter
   * as Rick's multiplier rises from 2x up to 5x.
   */
  updateStreakChoir(combo: number): void {
    const level = this.muted ? 1 : Math.max(1, Math.min(5, Math.floor(combo)));
    if (level === this.lastChoirLevel) return;

    if (level <= 1) {
      this.lastChoirLevel = 1;
      if (this.choirRig && this.ctx) {
        this.choirRig.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.16);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    const rig = this.ensureChoirRig(ctx);
    const now = ctx.currentTime;
    this.lastChoirLevel = level;

    const volumeByLevel: Record<number, number> = {
      2: 0.042,
      3: 0.088,
      4: 0.145,
      5: 0.21,
    };
    const chordByLevel: Record<number, readonly [number, number, number, number]> = {
      2: [146.83, 220.0, 293.66, 220.0 * 1.006], // Open dark D3-A3-D4
      3: [146.83, 220.0, 293.66, 349.23], // Cathedral Dm (F4 harmony)
      4: [174.61, 261.63, 349.23, 440.0], // Rising dramatic Fmaj (A4 soprano)
      5: [146.83, 220.0, 369.99, 587.33], // Triumphant bright Dmaj climax (D5 soprano)
    };
    const formantsByLevel: Record<number, readonly [number, number]> = {
      2: [450, 900], // Warm dark "Ooooh"
      3: [540, 1020], // Swelling "Ooh-Aah"
      4: [620, 1140], // Open dramatic "Aah"
      5: [720, 1280], // Radiant full orchestral "AAAH!"
    };

    const targetVol = volumeByLevel[level] ?? 0.04;
    const chord = chordByLevel[level] ?? chordByLevel[2];
    const [f1Freq, f2Freq] = formantsByLevel[level] ?? formantsByLevel[2];

    rig.master.gain.setTargetAtTime(targetVol, now, 0.14);
    rig.f1.frequency.setTargetAtTime(f1Freq, now, 0.18);
    rig.f2.frequency.setTargetAtTime(f2Freq, now, 0.18);
    for (let i = 0; i < rig.voices.length; i++) {
      rig.voices[i].frequency.setTargetAtTime(chord[i], now, 0.09);
    }
  }

  /**
   * Valorant-style escalating streak rank sting (2x..4x) culminating in a
   * triumphant Ace fanfare jingle when reaching 5x!
   */
  playComboStep(combo: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const level = Math.max(2, Math.min(5, Math.floor(combo)));
    const now = ctx.currentTime;

    // Punchy low impact pulse scaled with multiplier rank
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(level === 5 ? 165 : 110 + (level - 2) * 16, now);
    sub.frequency.exponentialRampToValueAtTime(40, now + (level === 5 ? 0.28 : 0.14));
    subGain.gain.setValueAtTime(level === 5 ? 0.22 : 0.11 + (level - 2) * 0.025, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (level === 5 ? 0.3 : 0.16));
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + (level === 5 ? 0.32 : 0.17));

    if (level < 5) {
      // Escalating crystalline kill-banner chime per rank (2x -> 3x -> 4x)
      const tierNotes: Record<number, readonly number[]> = {
        2: [523.25, 783.99],
        3: [587.33, 880.0, 1174.66],
        4: [659.25, 880.0, 1174.66, 1318.51],
      };
      const notes = tierNotes[level];
      const sustain = 0.2 + (level - 2) * 0.08;
      notes.forEach((freq, idx) => {
        const startT = now + idx * 0.032;
        const osc = ctx.createOscillator();
        const over = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        over.type = 'sine';
        osc.frequency.setValueAtTime(freq * 0.994, startT);
        osc.frequency.exponentialRampToValueAtTime(freq, startT + 0.025);
        over.frequency.setValueAtTime(freq * 2, startT);

        const amp = (0.085 + (level - 2) * 0.015) * Math.pow(0.88, idx);
        gain.gain.setValueAtTime(0.001, startT);
        gain.gain.linearRampToValueAtTime(amp, startT + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, startT + sustain);

        const overGain = ctx.createGain();
        overGain.gain.setValueAtTime(0.28, startT);

        osc.connect(gain);
        over.connect(overGain);
        overGain.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startT);
        over.start(startT);
        osc.stop(startT + sustain + 0.02);
        over.stop(startT + sustain + 0.02);
      });

      if (level === 4) {
        const noise = this.createNoiseSource(ctx, 0.16, 0.55);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.setValueAtTime(2.4, now);
        filter.frequency.setValueAtTime(1400, now);
        filter.frequency.exponentialRampToValueAtTime(3400, now + 0.16);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.075, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        noise.connect(filter);
        filter.connect(nGain);
        nGain.connect(ctx.destination);
        noise.start(now);
      }
      return;
    }

    // 5x ACE Climax: triumphant multi-voice Valorant-style fanfare jingle!
    const fanfareSteps: ReadonlyArray<{ offset: number; freqs: readonly number[]; dur: number }> = [
      { offset: 0.0, freqs: [440.0, 587.33], dur: 0.14 },
      { offset: 0.075, freqs: [587.33, 739.99], dur: 0.14 },
      { offset: 0.15, freqs: [739.99, 880.0], dur: 0.16 },
      { offset: 0.23, freqs: [587.33, 880.0, 1174.66, 1479.98], dur: 0.68 },
    ];

    fanfareSteps.forEach((step, stepIdx) => {
      const t = now + step.offset;
      const isFinalChord = stepIdx === fanfareSteps.length - 1;
      step.freqs.forEach((freq, voiceIdx) => {
        const bell = ctx.createOscillator();
        const shimmer = ctx.createOscillator();
        const gain = ctx.createGain();
        bell.type = isFinalChord ? 'triangle' : 'sawtooth';
        shimmer.type = 'sine';
        bell.frequency.setValueAtTime(freq, t);
        shimmer.frequency.setValueAtTime(freq * 2, t);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(isFinalChord ? 3800 : 2400, t);
        filter.frequency.exponentialRampToValueAtTime(1500, t + step.dur);

        const shimmerGain = ctx.createGain();
        shimmerGain.gain.setValueAtTime(isFinalChord ? 0.35 : 0.18, t);

        const amp = (isFinalChord ? 0.095 : 0.075) * Math.pow(0.86, voiceIdx);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(amp, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, t + step.dur);

        bell.connect(filter);
        shimmer.connect(shimmerGain);
        shimmerGain.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        bell.start(t);
        shimmer.start(t);
        bell.stop(t + step.dur + 0.02);
        shimmer.stop(t + step.dur + 0.02);
      });
    });

    // Crisp airy ACE shimmer sweep
    const sweep = this.createNoiseSource(ctx, 0.28, 0.52);
    const sweepFilter = ctx.createBiquadFilter();
    sweepFilter.type = 'bandpass';
    sweepFilter.Q.setValueAtTime(2.8, now + 0.16);
    sweepFilter.frequency.setValueAtTime(1800, now + 0.16);
    sweepFilter.frequency.exponentialRampToValueAtTime(5200, now + 0.42);
    const sweepGain = ctx.createGain();
    sweepGain.gain.setValueAtTime(0.11, now + 0.16);
    sweepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    sweep.connect(sweepFilter);
    sweepFilter.connect(sweepGain);
    sweepGain.connect(ctx.destination);
    sweep.start(now + 0.16);
  }

  playBoreBlast(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBoreAt < 65) return;
    this.lastBoreAt = nowMs;

    const now = ctx.currentTime;
    // Punchy downward seismic thump
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    oscGain.gain.setValueAtTime(0.26, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);

    // Bright directional crack using cached noise buffer
    const noise = this.createNoiseSource(ctx, 0.2, 0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(920, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.2, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  playBounce(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.16);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playRicochet(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (nowMs - this.lastRicochetAt < 70) return;
    this.lastRicochetAt = nowMs;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq = 1650 + Math.random() * 550;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(520 + Math.random() * 220, now + 0.13);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playFlareBurst(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Bright flashbang pop + sizzle
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.18);
    oscGain.gain.setValueAtTime(0.18, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);

    const noise = this.createNoiseSource(ctx, 0.24, 0.25);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1400, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.16, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  playWarning(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (nowMs - this.lastWarningAt < 450) return;
    this.lastWarningAt = nowMs;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(760, now);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playTommyBurst(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    for (let shot = 0; shot < 4; shot++) {
      const t = now + shot * 0.065;
      const bufferSize = Math.floor(ctx.sampleRate * 0.055);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950 + shot * 60, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(t);
    }
  }

  playMoonshine(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Cork pop + rising sparkling invincibility glug
    [330, 440, 587, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.15, t + 0.14);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  playMushroomNausea(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Woozy warbling pitch-bent drone
    [310, 235].forEach((baseFreq, idx) => {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      const t = now + idx * 0.08;
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, t + 0.36);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(9, t);
      lfoGain.gain.setValueAtTime(28, t);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);

      lfo.start(t);
      osc.start(t);
      lfo.stop(t + 0.39);
      osc.stop(t + 0.39);
    });
  }

  playCheckpoint(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [392, 494, 587, 784].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  playGameOver(escaped: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = escaped ? [392, 523, 659, 784] : [260, 210, 155, 110];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = escaped ? 'triangle' : 'sawtooth';
      const t = now + idx * 0.1;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  private ensureMusicBus(ctx: AudioContext): GainNode {
    if (!this.musicBus) {
      const bus = ctx.createGain();
      bus.gain.setValueAtTime(0.0001, ctx.currentTime);
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(12, ctx.currentTime);
      comp.ratio.setValueAtTime(5, ctx.currentTime);
      comp.attack.setValueAtTime(0.005, ctx.currentTime);
      comp.release.setValueAtTime(0.14, ctx.currentTime);
      bus.connect(comp);
      comp.connect(ctx.destination);
      this.musicBus = bus;
    }
    return this.musicBus;
  }

  updateMusic(layers: MusicLayers | null): void {
    const anyActive =
      !this.muted &&
      layers !== null &&
      (layers.moonshine || layers.mushroom || layers.goldRush);

    if (!anyActive || !layers) {
      if (this.musicActive && this.musicBus && this.ctx) {
        this.musicBus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
      }
      this.musicActive = false;
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    const bus = this.ensureMusicBus(ctx);
    const now = ctx.currentTime;

    if (!this.musicActive) {
      this.musicStep = 0;
      this.nextStepTime = now + 0.04;
    } else if (this.nextStepTime < now - 0.15) {
      this.nextStepTime = now + 0.02;
    }
    this.musicActive = true;

    const activeCount =
      (layers.moonshine ? 1 : 0) + (layers.mushroom ? 1 : 0) + (layers.goldRush ? 1 : 0);
    const targetGain = activeCount >= 3 ? 0.58 : activeCount === 2 ? 0.52 : 0.44;
    bus.gain.setTargetAtTime(targetGain, now, 0.08);

    const scheduleAhead = now + 0.12;
    while (this.nextStepTime < scheduleAhead) {
      this.scheduleMusicStep(ctx, bus, this.musicStep, this.nextStepTime, layers);
      this.nextStepTime += MUSIC_STEP_SEC;
      this.musicStep = (this.musicStep + 1) % MUSIC_LOOP_STEPS;
    }
  }

  private scheduleMusicStep(
    ctx: AudioContext,
    bus: GainNode,
    step: number,
    baseTime: number,
    layers: MusicLayers
  ): void {
    const playMoonshine = layers.moonshine;
    const playMushroom = layers.mushroom;
    const playGoldRush = layers.goldRush;
    const isEnlightened = playMoonshine && playMushroom;
    const fullClimax = isEnlightened && playGoldRush;

    // Subtle swing on off-beat 16ths gives Moonshine / Enlightened a lively noir bounce
    const t = baseTime + (playMoonshine && step % 2 === 1 ? 0.011 : 0);

    // 1. Nausea I (Moonshine): Prohibition stride bass & off-beat ragtime chops
    if (playMoonshine) {
      const bassFreq = MOONSHINE_BASS_NOTES[step];
      if (bassFreq) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(bassFreq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(isEnlightened ? 0.12 : 0.15, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
        osc.connect(g);
        g.connect(bus);
        osc.start(t);
        osc.stop(t + 0.2);
      }

      const chord = MOONSHINE_CHORD_STABS[step];
      if (chord) {
        for (let i = 0; i < chord.length; i++) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(chord[i], t);
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(fullClimax ? 0.032 : 0.042, t + 0.008);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
          osc.connect(g);
          g.connect(bus);
          osc.start(t);
          osc.stop(t + 0.13);
        }
      }
    }

    // 2. Nausea II (Mushroom): Trippy swirling minor-9th arpeggio & dreamy pad
    if (playMushroom) {
      const arpFreq = MUSHROOM_ARP_NOTES[step];
      if (arpFreq) {
        const oscA = ctx.createOscillator();
        const oscB = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();

        oscA.type = 'sine';
        oscB.type = 'triangle';
        oscA.frequency.setValueAtTime(arpFreq, t);
        oscB.frequency.setValueAtTime(arpFreq * 1.005, t); // warm chorus shimmer

        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(5.5, t);
        lfoGain.gain.setValueAtTime(6, t);
        lfo.connect(lfoGain);
        lfoGain.connect(oscA.frequency);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(isEnlightened ? 2100 : 1450, t);

        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(fullClimax ? 0.042 : isEnlightened ? 0.055 : 0.075, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

        oscA.connect(filter);
        oscB.connect(filter);
        filter.connect(g);
        g.connect(bus);

        lfo.start(t);
        oscA.start(t);
        oscB.start(t);
        lfo.stop(t + 0.19);
        oscA.stop(t + 0.19);
        oscB.stop(t + 0.19);
      }

      if (step === 0 || step === 16) {
        const padNotes = step === 0 ? [146.83, 220.0] : [196.0, 293.66];
        for (const freq of padNotes) {
          const pad = ctx.createOscillator();
          const g = ctx.createGain();
          pad.type = 'sine';
          pad.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(fullClimax ? 0.036 : 0.05, t + 0.35);
          g.gain.exponentialRampToValueAtTime(0.001, t + 1.7);
          pad.connect(g);
          g.connect(bus);
          pad.start(t);
          pad.stop(t + 1.75);
        }
      }
    }

    // 3. Enlightened / Gold Rush Driving Percussion & Heroic Lead
    if (isEnlightened || playGoldRush) {
      // Quarter-note kick punch
      if (step % 4 === 0) {
        const kick = ctx.createOscillator();
        const kg = ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(140, t);
        kick.frequency.exponentialRampToValueAtTime(38, t + 0.11);
        kg.gain.setValueAtTime(playGoldRush && !isEnlightened ? 0.2 : 0.22, t);
        kg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        kick.connect(kg);
        kg.connect(bus);
        kick.start(t);
        kick.stop(t + 0.13);
      }

      // Snare backbeat on beats 2 & 4 during Enlightened (or climax)
      if (isEnlightened && step % 8 === 4) {
        const snare = this.createNoiseSource(ctx, 0.1, 0.3);
        const sf = ctx.createBiquadFilter();
        sf.type = 'bandpass';
        sf.frequency.setValueAtTime(1450, t);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.105, t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        snare.connect(sf);
        sf.connect(sg);
        sg.connect(bus);
        snare.start(t);
      }

      // Off-beat hi-hats (plus extra 16th golden tambourine shimmer in Gold Rush!)
      if (step % 2 === 1 || step >= 30 || playGoldRush) {
        const hat = this.createNoiseSource(ctx, 0.04, 0.22);
        const hf = ctx.createBiquadFilter();
        hf.type = 'highpass';
        hf.frequency.setValueAtTime(playGoldRush ? 7400 : 6200, t);
        const hg = ctx.createGain();
        const accent = step % 4 === 2 || step >= 30;
        hg.gain.setValueAtTime(
          playGoldRush ? (accent ? 0.045 : 0.025) : accent ? 0.055 : 0.035,
          t
        );
        hg.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
        hat.connect(hf);
        hf.connect(hg);
        hg.connect(bus);
        hat.start(t);
      }
    }

    if (isEnlightened) {
      const lead = ENLIGHTENED_LEAD_NOTES[step];
      if (lead) {
        const dur = lead.steps * MUSIC_STEP_SEC;
        const leadOsc = ctx.createOscillator();
        const octOsc = ctx.createOscillator();
        const leadFilter = ctx.createBiquadFilter();
        const lg = ctx.createGain();

        leadOsc.type = 'sawtooth';
        octOsc.type = 'triangle';
        leadOsc.frequency.setValueAtTime(lead.freq, t);
        octOsc.frequency.setValueAtTime(lead.freq * 0.5, t);

        leadFilter.type = 'lowpass';
        leadFilter.Q.setValueAtTime(2.4, t);
        leadFilter.frequency.setValueAtTime(2600, t);
        leadFilter.frequency.exponentialRampToValueAtTime(950, t + dur);

        lg.gain.setValueAtTime(0.001, t);
        lg.gain.linearRampToValueAtTime(fullClimax ? 0.052 : 0.068, t + 0.018);
        lg.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.04);

        leadOsc.connect(leadFilter);
        octOsc.connect(leadFilter);
        leadFilter.connect(lg);
        lg.connect(bus);

        leadOsc.start(t);
        octOsc.start(t);
        leadOsc.stop(t + dur + 0.05);
        octOsc.stop(t + dur + 0.05);
      }
    }

    // 4. Gold Rush Layer: shimmering golden bell arps, driving pulse bass (if Moonshine absent), & royal brass fifths
    if (playGoldRush) {
      const bellFreq = GOLD_RUSH_BELL_NOTES[step];
      if (bellFreq) {
        const bell = ctx.createOscillator();
        const bg = ctx.createGain();
        bell.type = 'sine';
        bell.frequency.setValueAtTime(bellFreq, t);
        bg.gain.setValueAtTime(0.001, t);
        bg.gain.linearRampToValueAtTime(fullClimax ? 0.042 : 0.062, t + 0.006);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
        bell.connect(bg);
        bg.connect(bus);
        bell.start(t);
        bell.stop(t + 0.18);
      }

      const brass = GOLD_RUSH_BRASS_CHORDS[step];
      if (brass) {
        for (const freq of brass) {
          const osc = ctx.createOscillator();
          const bf = ctx.createBiquadFilter();
          const bg = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, t);
          bf.type = 'lowpass';
          bf.frequency.setValueAtTime(1250, t);
          bg.gain.setValueAtTime(0.001, t);
          bg.gain.linearRampToValueAtTime(fullClimax ? 0.036 : 0.055, t + 0.02);
          bg.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
          osc.connect(bf);
          bf.connect(bg);
          bg.connect(bus);
          osc.start(t);
          osc.stop(t + 0.36);
        }
      }

      // Pumping octave bass when Gold Rush runs solo (without Moonshine's walking bass)
      if (!playMoonshine && step % 2 === 0) {
        const bassFreq = MOONSHINE_BASS_NOTES[Math.floor(step / 2) * 2] ?? 73.42;
        const osc = ctx.createOscillator();
        const bg = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(step % 4 === 2 ? bassFreq * 2 : bassFreq, t);
        bg.gain.setValueAtTime(0.001, t);
        bg.gain.linearRampToValueAtTime(0.11, t + 0.01);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.connect(bg);
        bg.connect(bus);
        osc.start(t);
        osc.stop(t + 0.16);
      }
    }
  }
}

export const soundFx = new SoundFX();
