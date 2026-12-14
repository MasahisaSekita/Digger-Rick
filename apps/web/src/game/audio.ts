import { loadAudioSettings, saveAudioSettings } from './storage';
import type { AudioSettings } from './types';

export type DigMaterial = 'dirt' | 'root' | 'wood' | 'stone' | 'clang';

export interface MusicLayers {
  moonshine: boolean;
  mushroom: boolean;
  goldRush: boolean;
}

const MUSIC_STEP_SEC = 60 / 132 / 4; // 132 BPM 16th notes (~113.6ms)
const MUSIC_LOOP_STEPS = 32;

const GOLD_RUSH_BAR_COUNT = 12; // Length 3 (1.5x the 8-bar Choir)
const MOONSHINE_BAR_COUNT = 8; // Length 2 (matches the 8-bar Choir)
const MUSHROOM_BAR_COUNT = 8; // Length 2 (matches the 8-bar Choir)
const ENLIGHTENED_LEAD_BAR_COUNT = 12; // Length 3 (1.5x the 8-bar Choir)
const MUSIC_CYCLE_BARS = 24; // LCM(8, 12) keeps all stems phase-aligned

// 12-bar Gold Rush (Length 3): sparkling golden bell chimes & brass fanfares over D-minor progression
const GOLD_RUSH_BAR_BELLS: readonly (readonly (number | null)[])[] = [
  // Bar 0: Classic golden fanfare
  [
    1174.66, null, 880.0, 1174.66, 1396.91, null, 1174.66, null,
    1046.5, null, 880.0, 1046.5, 1318.51, null, 1174.66, null,
    1174.66, null, 932.33, 1174.66, 1567.98, null, 1396.91, null,
    1318.51, null, 1108.73, 1318.51, 1760.0, null, 1318.51, null,
  ],
  // Bar 1: Ascending bell cascade
  [
    1174.66, 1396.91, 1760.0, null, 1396.91, null, 1174.66, null,
    1396.91, 1760.0, 2093.0, null, 1760.0, null, 1396.91, null,
    1567.98, null, 1396.91, 1174.66, 1396.91, null, 1567.98, null,
    1760.0, null, 1318.51, 1108.73, 1318.51, 1760.0, 2217.46, null,
  ],
  // Bar 2: Syncopated coin-sparkle hops
  [
    null, 1760.0, 1396.91, null, 1174.66, 1396.91, null, 1760.0,
    null, 1396.91, 1046.5, null, 1318.51, 1396.91, null, 1760.0,
    null, 1567.98, 1396.91, 1174.66, 1567.98, null, 1864.66, null,
    1760.0, null, 1318.51, 1760.0, 1318.51, null, 1108.73, null,
  ],
  // Bar 3: High celebratory octave turnaround
  [
    1174.66, null, 1760.0, 1174.66, 2349.32, null, 1760.0, null,
    1396.91, null, 2093.0, 1760.0, 1396.91, null, 1318.51, null,
    1567.98, null, 1864.66, 1567.98, 1396.91, null, 1174.66, null,
    1108.73, 1318.51, 1760.0, null, 1318.51, null, 1108.73, null,
  ],
  // Bar 4: Glinting half-time bell tolls
  [
    1760.0, null, null, 1396.91, 1174.66, null, 1318.51, null,
    1396.91, null, null, 1318.51, 1046.5, null, 1174.66, null,
    1567.98, null, null, 1396.91, 1174.66, null, 932.33, null,
    1108.73, null, 1318.51, null, 1760.0, null, 1318.51, null,
  ],
  // Bar 5: Shimmering upper-register trill
  [
    1174.66, 1318.51, 1396.91, 1760.0, 1396.91, 1318.51, 1174.66, null,
    1046.5, 1318.51, 1396.91, 1760.0, 2093.0, null, 1760.0, null,
    1567.98, 1396.91, 1174.66, 1567.98, 1864.66, null, 1567.98, null,
    1760.0, 1318.51, 1108.73, 1318.51, 1760.0, null, 2217.46, null,
  ],
  // Bar 6: Crisp arpeggiated vault motif
  [
    880.0, null, 1174.66, null, 1396.91, null, 1760.0, null,
    1046.5, null, 1396.91, null, 1760.0, null, 2093.0, null,
    932.33, null, 1174.66, null, 1567.98, null, 1864.66, null,
    1108.73, null, 1318.51, null, 1760.0, null, 2217.46, null,
  ],
  // Bar 7: Descending golden shower
  [
    2349.32, null, 1760.0, 1396.91, 1174.66, null, 1396.91, null,
    2093.0, null, 1760.0, 1396.91, 1318.51, null, 1046.5, null,
    1864.66, null, 1567.98, 1396.91, 1174.66, null, 932.33, null,
    1760.0, null, 1318.51, 1108.73, 880.0, null, 1318.51, null,
  ],
  // Bar 8: Playful bouncing coin cadence
  [
    1174.66, 880.0, 1174.66, null, 1396.91, 1174.66, 1396.91, null,
    1396.91, 1046.5, 1396.91, null, 1760.0, 1396.91, 1318.51, null,
    1567.98, 1174.66, 1567.98, null, 1864.66, 1567.98, 1396.91, null,
    1318.51, 1108.73, 1318.51, null, 1760.0, null, 1318.51, null,
  ],
  // Bar 9: Bright upper harmonic answer
  [
    1760.0, null, 1396.91, 1760.0, 2349.32, null, 2093.0, null,
    1760.0, null, 1396.91, 1760.0, 2093.0, null, 1760.0, null,
    1864.66, null, 1567.98, 1864.66, 1567.98, null, 1396.91, null,
    1760.0, null, 1318.51, 1760.0, 2217.46, null, 1760.0, null,
  ],
  // Bar 10: High-energy drive into climax
  [
    1174.66, 1396.91, 1174.66, 1760.0, 1396.91, 1760.0, 2349.32, null,
    1046.5, 1396.91, 1318.51, 1760.0, 2093.0, null, 1760.0, null,
    1174.66, 1567.98, 1396.91, 1864.66, 1567.98, null, 1864.66, null,
    1318.51, 1760.0, 1318.51, 2217.46, 1760.0, null, 1318.51, null,
  ],
  // Bar 11: Grand jackpot finale resolution back to Bar 0
  [
    2349.32, null, 1760.0, null, 1396.91, 1760.0, 2349.32, null,
    2093.0, null, 1760.0, null, 1396.91, 1760.0, 2093.0, null,
    1864.66, null, 1567.98, 1396.91, 1567.98, null, 1864.66, null,
    2217.46, null, 1760.0, null, 1318.51, 1108.73, 880.0, null,
  ],
];

const GOLD_RUSH_BAR_BRASS: readonly Readonly<Record<number, readonly [number, number]>>[] = [
  { 0: [146.83, 220.0], 6: [174.61, 261.63], 12: [146.83, 220.0], 16: [196.0, 293.66], 22: [174.61, 261.63], 26: [220.0, 329.63] },
  { 0: [146.83, 293.66], 8: [174.61, 261.63], 14: [146.83, 220.0], 16: [196.0, 293.66], 24: [220.0, 277.18], 28: [220.0, 329.63] },
  { 2: [146.83, 220.0], 10: [174.61, 261.63], 18: [196.0, 293.66], 24: [164.81, 277.18], 30: [220.0, 329.63] },
  { 0: [146.83, 220.0], 4: [174.61, 261.63], 8: [174.61, 349.23], 16: [196.0, 293.66], 20: [174.61, 261.63], 24: [220.0, 329.63], 28: [220.0, 277.18] },
  { 0: [146.83, 220.0], 8: [174.61, 261.63], 16: [196.0, 293.66], 24: [220.0, 329.63] },
  { 0: [146.83, 220.0], 6: [146.83, 293.66], 8: [174.61, 261.63], 14: [174.61, 349.23], 16: [196.0, 293.66], 24: [220.0, 277.18], 28: [220.0, 329.63] },
  { 0: [146.83, 261.63], 8: [174.61, 293.66], 16: [196.0, 293.66], 22: [196.0, 233.08], 24: [220.0, 329.63] },
  { 0: [146.83, 293.66], 6: [174.61, 261.63], 12: [130.81, 261.63], 16: [196.0, 293.66], 24: [220.0, 329.63], 28: [164.81, 277.18] },
  { 0: [146.83, 220.0], 4: [146.83, 220.0], 8: [174.61, 261.63], 12: [174.61, 261.63], 16: [196.0, 293.66], 20: [196.0, 293.66], 24: [220.0, 329.63], 28: [220.0, 277.18] },
  { 0: [146.83, 261.63], 8: [174.61, 349.23], 16: [196.0, 293.66], 22: [174.61, 261.63], 24: [220.0, 329.63], 30: [220.0, 277.18] },
  { 0: [146.83, 220.0], 6: [174.61, 261.63], 12: [174.61, 349.23], 16: [196.0, 293.66], 20: [233.08, 293.66], 24: [220.0, 329.63], 28: [220.0, 277.18] },
  { 0: [146.83, 293.66], 4: [146.83, 220.0], 8: [174.61, 349.23], 12: [174.61, 261.63], 16: [196.0, 293.66], 20: [174.61, 261.63], 24: [220.0, 329.63], 28: [220.0, 277.18], 30: [164.81, 277.18] },
];

// 8-bar D-minor / Dorian Prohibition stride progression (Length 2, matching the Choir)
const MOONSHINE_BAR_BASS: readonly (readonly (number | null)[])[] = [
  // Bar 0: Classic Dm7 -> F6 -> Gm7 -> A7 stride
  [
    73.42, null, 110.0, null, 87.31, null, 110.0, null,
    73.42, null, 87.31, null, 98.0, null, 110.0, null,
    98.0, null, 146.83, null, 116.54, null, 98.0, null,
    110.0, null, 82.41, null, 110.0, null, 138.59, null,
  ],
  // Bar 1: Bouncy octave ragtime stride
  [
    73.42, null, 146.83, null, 110.0, null, 87.31, null,
    87.31, null, 174.61, null, 130.81, null, 110.0, null,
    98.0, null, 196.0, null, 146.83, null, 116.54, null,
    110.0, null, 164.81, null, 138.59, null, 110.0, null,
  ],
  // Bar 2: Smoky syncopated speakeasy walk
  [
    73.42, null, null, 110.0, 87.31, null, 98.0, null,
    87.31, null, null, 130.81, 110.0, null, 103.83, null,
    98.0, null, null, 116.54, 146.83, null, 130.81, null,
    110.0, null, 82.41, null, 98.0, null, 103.83, null,
  ],
  // Bar 3: Chromatic brass-era turnaround
  [
    73.42, null, 87.31, null, 98.0, null, 103.83, null,
    110.0, null, 130.81, null, 146.83, null, 130.81, null,
    98.0, null, 116.54, null, 146.83, null, 116.54, null,
    110.0, null, 138.59, null, 164.81, null, 138.59, null,
  ],
  // Bar 4: Half-time noir swagger
  [
    73.42, null, null, null, 110.0, null, 87.31, null,
    87.31, null, null, null, 130.81, null, 110.0, null,
    98.0, null, null, null, 146.83, null, 116.54, null,
    110.0, null, 82.41, null, 110.0, null, 138.59, null,
  ],
  // Bar 5: Brisk ragtime double-step
  [
    73.42, 110.0, 146.83, null, 110.0, null, 87.31, null,
    87.31, 130.81, 174.61, null, 130.81, null, 98.0, null,
    98.0, 116.54, 146.83, null, 116.54, null, 98.0, null,
    110.0, 138.59, 164.81, null, 138.59, null, 110.0, null,
  ],
  // Bar 6: Descending F/C noir lament walk
  [
    73.42, null, 110.0, null, 73.42, null, 69.3, null,
    65.41, null, 130.81, null, 87.31, null, 98.0, null,
    98.0, null, 146.83, null, 116.54, null, 98.0, null,
    82.41, null, 110.0, null, 138.59, null, 110.0, null,
  ],
  // Bar 7: Swinging climax pickup into Bar 0
  [
    73.42, null, 146.83, null, 110.0, null, 87.31, null,
    87.31, null, 130.81, null, 174.61, null, 130.81, null,
    98.0, null, 146.83, null, 196.0, null, 146.83, null,
    110.0, null, 138.59, null, 164.81, null, 220.0, null,
  ],
];

const MOONSHINE_BAR_CHORDS: readonly Readonly<Record<number, readonly number[]>>[] = [
  { 2: [293.66, 349.23, 440.0], 6: [293.66, 349.23, 440.0], 10: [349.23, 440.0, 523.25], 14: [349.23, 440.0, 523.25], 18: [392.0, 466.16, 587.33], 22: [392.0, 466.16, 587.33], 26: [329.63, 392.0, 554.37], 30: [329.63, 440.0, 554.37] },
  { 2: [293.66, 349.23, 523.25], 6: [293.66, 440.0, 523.25], 10: [349.23, 440.0, 587.33], 14: [349.23, 523.25, 659.25], 18: [392.0, 466.16, 587.33], 22: [392.0, 523.25, 698.46], 26: [329.63, 392.0, 554.37], 30: [349.23, 440.0, 554.37] },
  { 4: [293.66, 349.23, 440.0], 12: [349.23, 440.0, 523.25], 20: [392.0, 466.16, 587.33], 26: [329.63, 392.0, 554.37], 30: [349.23, 466.16, 554.37] },
  { 2: [293.66, 329.63, 440.0], 6: [293.66, 349.23, 440.0], 10: [349.23, 440.0, 523.25], 14: [392.0, 466.16, 587.33], 18: [392.0, 466.16, 587.33], 22: [349.23, 466.16, 587.33], 26: [329.63, 392.0, 554.37], 30: [392.0, 440.0, 554.37] },
  { 2: [293.66, 349.23, 440.0], 10: [349.23, 440.0, 523.25], 18: [392.0, 466.16, 587.33], 26: [329.63, 392.0, 554.37] },
  { 2: [349.23, 440.0, 587.33], 6: [293.66, 349.23, 440.0], 10: [440.0, 523.25, 659.25], 14: [349.23, 440.0, 523.25], 18: [466.16, 587.33, 698.46], 22: [392.0, 466.16, 587.33], 26: [392.0, 440.0, 554.37], 30: [329.63, 440.0, 554.37] },
  { 2: [293.66, 349.23, 440.0], 6: [293.66, 349.23, 523.25], 10: [261.63, 349.23, 440.0], 14: [261.63, 349.23, 523.25], 18: [392.0, 466.16, 587.33], 22: [349.23, 466.16, 587.33], 26: [329.63, 392.0, 554.37], 30: [329.63, 466.16, 554.37] },
  { 2: [293.66, 349.23, 440.0], 6: [329.63, 440.0, 587.33], 10: [349.23, 440.0, 523.25], 14: [392.0, 523.25, 659.25], 18: [392.0, 466.16, 587.33], 22: [466.16, 587.33, 698.46], 26: [329.63, 392.0, 554.37], 30: [440.0, 554.37, 659.25] },
];

// 8-bar hypnotic psychedelic spore arpeggio (Length 2, matching the Choir)
const MUSHROOM_BAR_ARPS: readonly (readonly (number | null)[])[] = [
  // Bar 0: Classic rising-falling Dm9 / Fmaj7 / Gm7 / A7 wave
  [
    293.66, 349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 349.23,
    293.66, 440.0, 523.25, 659.25, 587.33, 523.25, 440.0, 349.23,
    392.0, 466.16, 587.33, 698.46, 659.25, 587.33, 466.16, 392.0,
    440.0, 554.37, 659.25, 783.99, 659.25, 554.37, 440.0, 329.63,
  ],
  // Bar 1: Wide upper shimmer cascade
  [
    440.0, 523.25, 659.25, 880.0, 698.46, 659.25, 523.25, 440.0,
    349.23, 523.25, 659.25, 783.99, 698.46, 659.25, 523.25, 440.0,
    466.16, 587.33, 698.46, 783.99, 880.0, 783.99, 587.33, 466.16,
    554.37, 659.25, 880.0, 932.33, 880.0, 659.25, 554.37, 440.0,
  ],
  // Bar 2: Calm dreamy sparse break (echoes Choir bar 2)
  [
    293.66, null, 440.0, null, 523.25, null, 440.0, null,
    349.23, null, 523.25, null, 659.25, null, 523.25, null,
    392.0, null, 466.16, null, 587.33, null, 466.16, null,
    440.0, null, 554.37, null, 659.25, null, 554.37, null,
  ],
  // Bar 3: Spiraling triplet-feel hypno loop
  [
    293.66, 440.0, 587.33, 349.23, 523.25, 698.46, 440.0, 349.23,
    349.23, 523.25, 659.25, 440.0, 587.33, 783.99, 659.25, 523.25,
    392.0, 466.16, 698.46, 466.16, 587.33, 783.99, 698.46, 587.33,
    440.0, 554.37, 659.25, 554.37, 659.25, 880.0, 659.25, 554.37,
  ],
  // Bar 4: Suspended minor-9th tide
  [
    329.63, 440.0, 523.25, 587.33, 659.25, 587.33, 523.25, 440.0,
    349.23, 440.0, 523.25, 659.25, 783.99, 659.25, 523.25, 440.0,
    392.0, 466.16, 587.33, 698.46, 783.99, 698.46, 587.33, 466.16,
    440.0, 523.25, 554.37, 659.25, 783.99, 659.25, 554.37, 440.0,
  ],
  // Bar 5: Bouncing spore droplets
  [
    587.33, 440.0, 349.23, 440.0, 659.25, 523.25, 440.0, 523.25,
    698.46, 523.25, 349.23, 523.25, 783.99, 659.25, 523.25, 440.0,
    783.99, 587.33, 466.16, 587.33, 880.0, 698.46, 587.33, 466.16,
    880.0, 659.25, 554.37, 440.0, 659.25, 554.37, 440.0, 329.63,
  ],
  // Bar 6: Deep descending trance
  [
    587.33, 523.25, 440.0, 349.23, 329.63, 349.23, 440.0, 523.25,
    523.25, 440.0, 349.23, 329.63, 293.66, 329.63, 349.23, 440.0,
    466.16, 392.0, 349.23, 293.66, 392.0, 466.16, 587.33, 698.46,
    659.25, 554.37, 440.0, 329.63, 440.0, 554.37, 659.25, 554.37,
  ],
  // Bar 7: Swelling cosmic ascent back to Bar 0
  [
    293.66, 349.23, 440.0, 587.33, 659.25, 698.46, 783.99, 880.0,
    349.23, 440.0, 523.25, 659.25, 698.46, 783.99, 880.0, 1046.5,
    392.0, 466.16, 587.33, 698.46, 783.99, 880.0, 932.33, 880.0,
    659.25, 554.37, 440.0, 554.37, 659.25, 554.37, 440.0, 329.63,
  ],
];

const MUSHROOM_BAR_PADS: readonly Readonly<Record<number, readonly [number, number]>>[] = [
  { 0: [146.83, 220.0], 16: [196.0, 293.66] },
  { 0: [146.83, 261.63], 16: [196.0, 233.08] },
  { 0: [146.83, 220.0], 16: [174.61, 261.63] },
  { 0: [146.83, 329.63], 16: [196.0, 293.66] },
  { 0: [146.83, 220.0], 16: [220.0, 277.18] },
  { 0: [174.61, 261.63], 16: [196.0, 293.66] },
  { 0: [130.81, 220.0], 16: [196.0, 277.18] },
  { 0: [146.83, 293.66], 16: [220.0, 329.63] },
];

// 12-bar soaring Enlightened lead (Length 3: 1.5x the 8-bar Choir for rich 3:2 phrasing interplay)
const ENLIGHTENED_LEAD_BARS: readonly Readonly<
  Record<number, { freq: number; steps: number }>
>[] = [
  // Bar 0: Signature heroic theme
  {
    0: { freq: 587.33, steps: 3 },
    3: { freq: 698.46, steps: 3 },
    6: { freq: 880.0, steps: 2 },
    8: { freq: 1046.5, steps: 3 },
    11: { freq: 880.0, steps: 3 },
    14: { freq: 783.99, steps: 2 },
    16: { freq: 698.46, steps: 2 },
    18: { freq: 783.99, steps: 2 },
    20: { freq: 932.33, steps: 4 },
    24: { freq: 880.0, steps: 3 },
    27: { freq: 659.25, steps: 2 },
    29: { freq: 554.37, steps: 3 },
  },
  // Bar 1: Answering climb to high D6
  {
    0: { freq: 587.33, steps: 2 },
    2: { freq: 698.46, steps: 2 },
    4: { freq: 880.0, steps: 4 },
    8: { freq: 1046.5, steps: 2 },
    10: { freq: 1174.66, steps: 4 },
    14: { freq: 1046.5, steps: 2 },
    16: { freq: 932.33, steps: 3 },
    19: { freq: 880.0, steps: 3 },
    22: { freq: 783.99, steps: 2 },
    24: { freq: 880.0, steps: 4 },
    28: { freq: 698.46, steps: 2 },
    30: { freq: 659.25, steps: 2 },
  },
  // Bar 2: Syncopated staccato drive
  {
    0: { freq: 587.33, steps: 2 },
    4: { freq: 659.25, steps: 2 },
    6: { freq: 698.46, steps: 2 },
    8: { freq: 880.0, steps: 2 },
    12: { freq: 783.99, steps: 2 },
    14: { freq: 698.46, steps: 2 },
    16: { freq: 783.99, steps: 3 },
    19: { freq: 932.33, steps: 3 },
    22: { freq: 880.0, steps: 2 },
    24: { freq: 880.0, steps: 3 },
    27: { freq: 1108.73, steps: 3 },
    30: { freq: 880.0, steps: 2 },
  },
  // Bar 3: Lyrical long-arc resolution
  {
    0: { freq: 1174.66, steps: 4 },
    4: { freq: 1046.5, steps: 4 },
    8: { freq: 880.0, steps: 4 },
    12: { freq: 698.46, steps: 4 },
    16: { freq: 783.99, steps: 4 },
    20: { freq: 698.46, steps: 4 },
    24: { freq: 659.25, steps: 4 },
    28: { freq: 554.37, steps: 4 },
  },
  // Bar 4: Breath space call-and-response (lets choir shine on beats 1 & 3)
  {
    2: { freq: 659.25, steps: 3 },
    5: { freq: 698.46, steps: 3 },
    10: { freq: 783.99, steps: 3 },
    13: { freq: 880.0, steps: 3 },
    18: { freq: 932.33, steps: 4 },
    22: { freq: 783.99, steps: 2 },
    24: { freq: 698.46, steps: 3 },
    27: { freq: 659.25, steps: 3 },
  },
  // Bar 5: Rising octave leap variation
  {
    0: { freq: 440.0, steps: 2 },
    2: { freq: 587.33, steps: 2 },
    4: { freq: 880.0, steps: 4 },
    8: { freq: 523.25, steps: 2 },
    10: { freq: 698.46, steps: 2 },
    12: { freq: 1046.5, steps: 4 },
    16: { freq: 587.33, steps: 2 },
    18: { freq: 783.99, steps: 2 },
    20: { freq: 932.33, steps: 4 },
    24: { freq: 880.0, steps: 3 },
    27: { freq: 659.25, steps: 2 },
    29: { freq: 554.37, steps: 3 },
  },
  // Bar 6: High cascading peak
  {
    0: { freq: 1174.66, steps: 3 },
    3: { freq: 1046.5, steps: 3 },
    6: { freq: 880.0, steps: 2 },
    8: { freq: 1046.5, steps: 3 },
    11: { freq: 880.0, steps: 3 },
    14: { freq: 698.46, steps: 2 },
    16: { freq: 783.99, steps: 3 },
    19: { freq: 698.46, steps: 3 },
    22: { freq: 587.33, steps: 2 },
    24: { freq: 659.25, steps: 3 },
    27: { freq: 783.99, steps: 2 },
    29: { freq: 880.0, steps: 3 },
  },
  // Bar 7: Urgent rhythmic fanfare bridge
  {
    0: { freq: 587.33, steps: 2 },
    2: { freq: 587.33, steps: 2 },
    4: { freq: 698.46, steps: 2 },
    6: { freq: 880.0, steps: 2 },
    8: { freq: 698.46, steps: 2 },
    10: { freq: 698.46, steps: 2 },
    12: { freq: 880.0, steps: 2 },
    14: { freq: 1046.5, steps: 2 },
    16: { freq: 932.33, steps: 3 },
    19: { freq: 783.99, steps: 3 },
    22: { freq: 698.46, steps: 2 },
    24: { freq: 659.25, steps: 4 },
    28: { freq: 554.37, steps: 4 },
  },
  // Bar 8: Dark suspended tension build
  {
    0: { freq: 659.25, steps: 6 },
    6: { freq: 587.33, steps: 2 },
    8: { freq: 698.46, steps: 6 },
    14: { freq: 659.25, steps: 2 },
    16: { freq: 783.99, steps: 4 },
    20: { freq: 932.33, steps: 4 },
    24: { freq: 880.0, steps: 4 },
    28: { freq: 1108.73, steps: 4 },
  },
  // Bar 9: Counter-melody sparkle
  {
    0: { freq: 880.0, steps: 2 },
    2: { freq: 698.46, steps: 2 },
    4: { freq: 587.33, steps: 2 },
    6: { freq: 880.0, steps: 2 },
    8: { freq: 1046.5, steps: 2 },
    10: { freq: 880.0, steps: 2 },
    12: { freq: 698.46, steps: 2 },
    14: { freq: 1046.5, steps: 2 },
    16: { freq: 932.33, steps: 2 },
    18: { freq: 783.99, steps: 2 },
    20: { freq: 698.46, steps: 2 },
    22: { freq: 932.33, steps: 2 },
    24: { freq: 880.0, steps: 3 },
    27: { freq: 659.25, steps: 2 },
    29: { freq: 554.37, steps: 3 },
  },
  // Bar 10: Triumphant soaring ascent
  {
    0: { freq: 587.33, steps: 3 },
    3: { freq: 698.46, steps: 3 },
    6: { freq: 880.0, steps: 2 },
    8: { freq: 1046.5, steps: 2 },
    10: { freq: 1174.66, steps: 2 },
    12: { freq: 1318.51, steps: 4 },
    16: { freq: 1174.66, steps: 3 },
    19: { freq: 1046.5, steps: 3 },
    22: { freq: 932.33, steps: 2 },
    24: { freq: 880.0, steps: 4 },
    28: { freq: 1108.73, steps: 4 },
  },
  // Bar 11: Grand heroic finale cadence back to Bar 0
  {
    0: { freq: 1174.66, steps: 4 },
    4: { freq: 880.0, steps: 4 },
    8: { freq: 1046.5, steps: 4 },
    12: { freq: 1396.91, steps: 4 },
    16: { freq: 1174.66, steps: 3 },
    19: { freq: 932.33, steps: 3 },
    22: { freq: 783.99, steps: 2 },
    24: { freq: 880.0, steps: 3 },
    27: { freq: 659.25, steps: 2 },
    29: { freq: 554.37, steps: 3 },
  },
];

type ChoirVowel = 'oo' | 'oh' | 'ah' | 'eh';

const CHOIR_VOWELS: Readonly<Record<ChoirVowel, { f1: number; f2: number; f3: number }>> = {
  oo: { f1: 340, f2: 760, f3: 2220 },
  oh: { f1: 470, f2: 860, f3: 2350 },
  ah: { f1: 710, f2: 1160, f3: 2500 },
  eh: { f1: 520, f2: 1700, f3: 2550 },
};

const CHOIR_BAR_COUNT = 8;

// 8 bars of varied D-minor -> F -> Gm -> A7 chord voicings (open fifths, Dm9, Fmaj9, F/C, warm alto inversions)
const CHOIR_BAR_CHORDS: readonly Readonly<Record<number, readonly [number, number, number]>>[] = [
  // Bar 0: Classic solemn root voicings
  {
    0: [146.83, 220.0, 293.66],
    8: [174.61, 220.0, 349.23],
    16: [196.0, 233.08, 392.0],
    24: [164.81, 220.0, 329.63],
  },
  // Bar 1: Brighter upper cathedral inversions
  {
    0: [146.83, 220.0, 349.23],
    8: [174.61, 261.63, 349.23],
    16: [196.0, 293.66, 392.0],
    24: [164.81, 277.18, 329.63],
  },
  // Bar 2: Low dark liturgical chant (quiet breath bar)
  {
    0: [146.83, 174.61, 220.0],
    8: [174.61, 220.0, 261.63],
    16: [146.83, 196.0, 233.08],
    24: [146.83, 220.0, 277.18],
  },
  // Bar 3: Warm mid-register flowing harmonies
  {
    0: [146.83, 261.63, 349.23],
    8: [174.61, 261.63, 440.0],
    16: [196.0, 293.66, 466.16],
    24: [164.81, 220.0, 349.23],
  },
  // Bar 4: Suspended cinematic 9ths (Dm9 -> Fmaj9 -> Gm -> A)
  {
    0: [146.83, 220.0, 329.63],
    8: [174.61, 261.63, 392.0],
    16: [196.0, 293.66, 440.0],
    24: [164.81, 277.18, 349.23],
  },
  // Bar 5: Open dramatic fifths & octaves
  {
    0: [146.83, 293.66, 440.0],
    8: [174.61, 261.63, 349.23],
    16: [196.0, 233.08, 349.23],
    24: [164.81, 220.0, 329.63],
  },
  // Bar 6: Deep descending bass motion (Dm -> F/C -> Gm -> A)
  {
    0: [146.83, 174.61, 293.66],
    8: [130.81, 220.0, 349.23],
    16: [196.0, 233.08, 293.66],
    24: [164.81, 220.0, 329.63],
  },
  // Bar 7: Triumphant full register finale swell
  {
    0: [146.83, 220.0, 349.23],
    8: [174.61, 261.63, 440.0],
    16: [196.0, 293.66, 392.0],
    24: [164.81, 277.18, 440.0],
  },
];

// 256-step (~37s) 8-bar lyrical choir arrangement with varied phrasing, rests & vowel changes
const CHOIR_LYRIC_EVENTS: Readonly<
  Record<number, { freq: number; vowel: ChoirVowel; amp: number }>
> = {
  // Bar 0: Solemn opening call
  0: { freq: 587.33, vowel: 'ah', amp: 0.98 },
  6: { freq: 523.25, vowel: 'oh', amp: 0.84 },
  8: { freq: 698.46, vowel: 'ah', amp: 1.02 },
  12: { freq: 659.25, vowel: 'eh', amp: 0.9 },
  16: { freq: 587.33, vowel: 'oh', amp: 0.92 },
  20: { freq: 466.16, vowel: 'oo', amp: 0.85 },
  24: { freq: 440.0, vowel: 'ah', amp: 0.94 },
  29: { freq: 440.0, vowel: 'oo', amp: 0.06 }, // breath rest

  // Bar 1: Rising melodic answer
  32: { freq: 698.46, vowel: 'ah', amp: 1.0 },
  38: { freq: 783.99, vowel: 'oh', amp: 0.92 },
  40: { freq: 880.0, vowel: 'ah', amp: 1.1 },
  45: { freq: 783.99, vowel: 'eh', amp: 0.94 },
  48: { freq: 698.46, vowel: 'oh', amp: 0.96 },
  52: { freq: 587.33, vowel: 'ah', amp: 0.92 },
  56: { freq: 659.25, vowel: 'eh', amp: 0.96 },
  60: { freq: 554.37, vowel: 'ah', amp: 0.94 },
  63: { freq: 554.37, vowel: 'oo', amp: 0.05 }, // breath rest

  // Bar 2: Quiet liturgical break (soprano rests first half, gently re-enters at 80)
  64: { freq: 440.0, vowel: 'oo', amp: 0.05 },
  80: { freq: 466.16, vowel: 'oo', amp: 0.72 },
  84: { freq: 587.33, vowel: 'oh', amp: 0.82 },
  88: { freq: 523.25, vowel: 'ah', amp: 0.86 },
  92: { freq: 440.0, vowel: 'oh', amp: 0.78 },
  95: { freq: 440.0, vowel: 'oo', amp: 0.12 },

  // Bar 3: Flowing stepped arch
  96: { freq: 587.33, vowel: 'eh', amp: 0.92 },
  100: { freq: 659.25, vowel: 'ah', amp: 0.98 },
  104: { freq: 698.46, vowel: 'ah', amp: 1.04 },
  108: { freq: 880.0, vowel: 'oh', amp: 1.08 },
  112: { freq: 783.99, vowel: 'eh', amp: 0.96 },
  116: { freq: 698.46, vowel: 'ah', amp: 0.92 },
  120: { freq: 659.25, vowel: 'oh', amp: 0.9 },
  124: { freq: 554.37, vowel: 'eh', amp: 0.88 },
  127: { freq: 554.37, vowel: 'oo', amp: 0.06 },

  // Bar 4: Long expressive suspended tones
  128: { freq: 659.25, vowel: 'oo', amp: 0.95 }, // E5 over Dm9!
  134: { freq: 698.46, vowel: 'ah', amp: 1.02 },
  138: { freq: 783.99, vowel: 'oh', amp: 1.06 }, // G5 over Fmaj9!
  144: { freq: 698.46, vowel: 'eh', amp: 0.96 },
  150: { freq: 587.33, vowel: 'ah', amp: 0.92 },
  154: { freq: 554.37, vowel: 'oh', amp: 0.88 },
  158: { freq: 554.37, vowel: 'oo', amp: 0.05 },

  // Bar 5: Dramatic staggered call & peak response
  160: { freq: 440.0, vowel: 'oh', amp: 0.88 },
  163: { freq: 587.33, vowel: 'ah', amp: 0.98 },
  166: { freq: 698.46, vowel: 'ah', amp: 1.04 },
  171: { freq: 698.46, vowel: 'oo', amp: 0.06 }, // brief dramatic breath pause
  176: { freq: 783.99, vowel: 'oh', amp: 1.04 },
  180: { freq: 932.33, vowel: 'ah', amp: 1.12 }, // soaring Bb5 peak!
  184: { freq: 880.0, vowel: 'eh', amp: 1.04 },
  188: { freq: 698.46, vowel: 'ah', amp: 0.92 },
  190: { freq: 659.25, vowel: 'oo', amp: 0.14 },

  // Bar 6: Dark descending lament
  192: { freq: 880.0, vowel: 'oh', amp: 1.0 },
  196: { freq: 783.99, vowel: 'ah', amp: 0.96 },
  200: { freq: 698.46, vowel: 'eh', amp: 0.92 },
  204: { freq: 659.25, vowel: 'oh', amp: 0.88 },
  208: { freq: 587.33, vowel: 'oo', amp: 0.86 },
  212: { freq: 523.25, vowel: 'oh', amp: 0.82 },
  216: { freq: 466.16, vowel: 'ah', amp: 0.84 },
  220: { freq: 440.0, vowel: 'oo', amp: 0.78 },
  223: { freq: 440.0, vowel: 'oo', amp: 0.05 },

  // Bar 7: Grand climax ascent & resolution back to Bar 0
  224: { freq: 587.33, vowel: 'ah', amp: 1.0 },
  228: { freq: 698.46, vowel: 'oh', amp: 1.05 },
  232: { freq: 880.0, vowel: 'ah', amp: 1.12 },
  236: { freq: 932.33, vowel: 'ah', amp: 1.14 },
  240: { freq: 880.0, vowel: 'eh', amp: 1.08 },
  244: { freq: 783.99, vowel: 'oh', amp: 1.0 },
  248: { freq: 698.46, vowel: 'ah', amp: 0.98 },
  251: { freq: 659.25, vowel: 'eh', amp: 0.94 },
  254: { freq: 659.25, vowel: 'oo', amp: 0.06 },
};

class SoundFX {
  private ctx: AudioContext | null = null;
  private settings: AudioSettings = loadAudioSettings();
  private muted = this.settings.muted;
  private masterBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicMasterBus: GainNode | null = null;
  private lastWarningAt = 0;
  private lastSteamAt = 0;
  private lastGravelAt = 0;
  private lastBoreAt = 0;
  private lastExplosionAt = 0;
  private lastLootAt = 0;
  private lastRicochetAt = 0;
  private lastFuseAt = 0;
  private lastCritterAt = 0;
  private lastWormAlertAt = 0;
  private lastLizardAlertAt = 0;
  private noiseCache = new Map<string, AudioBuffer>();
  private musicBus: GainNode | null = null;
  private musicActive = false;
  private musicStep = 0;
  private musicBar = 0;
  private choirBar = 0;
  private nextStepTime = 0;
  private choirRig: {
    master: GainNode;
    chordEnv: GainNode;
    sopranoEnv: GainNode;
    f1: BiquadFilterNode;
    f2: BiquadFilterNode;
    f3: BiquadFilterNode;
    harmonyVoices: OscillatorNode[];
    sopranoVoices: OscillatorNode[];
  } | null = null;
  private lastChoirLevel = 0;

  isMuted(): boolean {
    return this.muted;
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  setMuted(value: boolean): void {
    this.muted = Boolean(value);
    this.settings = { ...this.settings, muted: this.muted };
    saveAudioSettings(this.settings);
    this.syncBusGains();
    this.syncMusicMute();
    if (!this.muted) {
      this.unlock();
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMasterVolume(volume: number): AudioSettings {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
    this.settings = { ...this.settings, masterVolume: clamped };
    saveAudioSettings(this.settings);
    this.syncBusGains();
    this.unlock();
    return this.getSettings();
  }

  setMusicVolume(volume: number): AudioSettings {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.85));
    this.settings = { ...this.settings, musicVolume: clamped };
    saveAudioSettings(this.settings);
    this.syncBusGains();
    this.unlock();
    return this.getSettings();
  }

  setSfxVolume(volume: number): AudioSettings {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
    this.settings = { ...this.settings, sfxVolume: clamped };
    saveAudioSettings(this.settings);
    this.syncBusGains();
    this.unlock();
    return this.getSettings();
  }

  /**
   * Synchronously wakes or recreates the Web Audio context from a user gesture
   * (or tab resume) so suspended/interrupted browsers recover cleanly after pause.
   */
  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.syncBusGains();
  }

  private ensureBuses(ctx: AudioContext): void {
    if (!this.masterBus || !this.sfxBus || !this.musicMasterBus) {
      const now = ctx.currentTime;
      const master = ctx.createGain();
      const sfx = ctx.createGain();
      const music = ctx.createGain();
      master.gain.setValueAtTime(this.muted ? 0 : this.settings.masterVolume, now);
      sfx.gain.setValueAtTime(this.settings.sfxVolume, now);
      music.gain.setValueAtTime(this.settings.musicVolume, now);
      sfx.connect(master);
      music.connect(master);
      master.connect(ctx.destination);
      this.masterBus = master;
      this.sfxBus = sfx;
      this.musicMasterBus = music;
    }
  }

  private getSfxOut(ctx: AudioContext): AudioNode {
    this.ensureBuses(ctx);
    return this.sfxBus ?? ctx.destination;
  }

  private getMusicOut(ctx: AudioContext): AudioNode {
    this.ensureBuses(ctx);
    return this.musicMasterBus ?? ctx.destination;
  }

  private rampParam(param: AudioParam, target: number, now: number, timeConstant: number): void {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.setTargetAtTime(target, now, timeConstant);
  }

  private resetAudioGraph(): void {
    this.ctx = null;
    this.masterBus = null;
    this.sfxBus = null;
    this.musicMasterBus = null;
    this.musicBus = null;
    this.choirRig = null;
    this.musicActive = false;
    this.lastChoirLevel = 0;
  }

  private syncBusGains(): void {
    if (!this.ctx || this.ctx.state === 'closed') return;
    const now = this.ctx.currentTime;
    if (this.masterBus) {
      this.rampParam(this.masterBus.gain, this.muted ? 0 : this.settings.masterVolume, now, 0.02);
    }
    if (this.sfxBus) {
      this.rampParam(this.sfxBus.gain, this.settings.sfxVolume, now, 0.02);
    }
    if (this.musicMasterBus) {
      this.rampParam(this.musicMasterBus.gain, this.settings.musicVolume, now, 0.02);
    }
  }

  private syncMusicMute(): void {
    if (this.muted && this.ctx && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      if (this.musicBus) {
        this.rampParam(this.musicBus.gain, 0.0001, now, 0.03);
      }
      if (this.choirRig) {
        this.rampParam(this.choirRig.master.gain, 0.0001, now, 0.04);
      }
      this.musicActive = false;
      this.lastChoirLevel = 0;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (this.ctx && this.ctx.state === 'closed') {
      this.resetAudioGraph();
    }
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    // Resume both 'suspended' and Safari/iOS 'interrupted' contexts
    if ((this.ctx.state as string) !== 'running') {
      void this.ctx.resume().catch(() => {
        // Browsers may block resume() outside a user gesture; next gesture will retry via unlock()
      });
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
      pingGain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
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
      gain.connect(this.getSfxOut(ctx));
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
      gain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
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
      gain.connect(this.getSfxOut(ctx));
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
    subGain.connect(this.getSfxOut(ctx));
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
    punchGain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
    noise.start(now);
  }

  playCritterStomp(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (nowMs - this.lastCritterAt < 45) return;
    this.lastCritterAt = nowMs;

    const now = ctx.currentTime;
    // Juicy cartoon squish pop + chitin/shell crunch
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.095);
    oscGain.gain.setValueAtTime(0.11, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(oscGain);
    oscGain.connect(this.getSfxOut(ctx));
    osc.start(now);
    osc.stop(now + 0.11);

    const crunch = this.createNoiseSource(ctx, 0.08, 0.45);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.8, now);
    filter.frequency.setValueAtTime(1750, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.08);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.13, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    crunch.connect(filter);
    filter.connect(ng);
    ng.connect(this.getSfxOut(ctx));
    crunch.start(now);
  }

  playWormAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (nowMs - this.lastWormAlertAt < 250) return;
    this.lastWormAlertAt = nowMs;

    const now = ctx.currentTime;
    // Low subterranean rumble + mandible click
    const rumble = ctx.createOscillator();
    const rg = ctx.createGain();
    rumble.type = 'sawtooth';
    rumble.frequency.setValueAtTime(92, now);
    rumble.frequency.exponentialRampToValueAtTime(52, now + 0.22);
    rg.gain.setValueAtTime(0.11, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    rumble.connect(rg);
    rg.connect(this.getSfxOut(ctx));
    rumble.start(now);
    rumble.stop(now + 0.24);

    const click = ctx.createOscillator();
    const cg = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(620, now + 0.03);
    click.frequency.exponentialRampToValueAtTime(190, now + 0.09);
    cg.gain.setValueAtTime(0.09, now + 0.03);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    click.connect(cg);
    cg.connect(this.getSfxOut(ctx));
    click.start(now + 0.03);
    click.stop(now + 0.1);
  }

  playWormKill(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.2);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    osc.connect(gain);
    gain.connect(this.getSfxOut(ctx));
    osc.start(now);
    osc.stop(now + 0.22);

    const crunch = this.createNoiseSource(ctx, 0.16, 0.35);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.5, now);
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.16);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    crunch.connect(filter);
    filter.connect(ng);
    ng.connect(this.getSfxOut(ctx));
    crunch.start(now);
  }

  playLizardAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (nowMs - this.lastLizardAlertAt < 250) return;
    this.lastLizardAlertAt = nowMs;

    const now = ctx.currentTime;
    // Sharp two-tone reptilian scanner chirp
    [680, 960].forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.065, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.connect(gain);
      gain.connect(this.getSfxOut(ctx));
      osc.start(t);
      osc.stop(t + 0.07);
    });
  }

  playLizardShot(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.14);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.getSfxOut(ctx));
    osc.start(now);
    osc.stop(now + 0.16);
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
      gain.connect(this.getSfxOut(ctx));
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
      gain.connect(this.getSfxOut(ctx));
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  playEnlightenedEnd(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Smooth descending wind-down chime resolving Enlightened into the 1s exit grace
    [587.33, 440, 293.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 2 ? 'triangle' : 'sine';
      const t = now + idx * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.92, t + 0.28);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(gain);
      gain.connect(this.getSfxOut(ctx));
      osc.start(t);
      osc.stop(t + 0.31);
    });
  }

  /**
   * Valorant-style escalating multi-chain SFX for Moonshine + Mushroom Enlightened chains:
   * ascends in pitch, harmonic richness & punch across 2x..4x and culminates in a
   * triumphant Ace fanfare jingle at 5x!
   */
  playEnlightenedChain(chain: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const level = Math.max(2, Math.min(5, Math.floor(chain)));
    const now = ctx.currentTime;

    // Punchy low sub-thump scaled with chain tier
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(level === 5 ? 165 : 110 + (level - 2) * 16, now);
    sub.frequency.exponentialRampToValueAtTime(40, now + (level === 5 ? 0.28 : 0.14));
    subGain.gain.setValueAtTime(level === 5 ? 0.22 : 0.11 + (level - 2) * 0.025, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (level === 5 ? 0.3 : 0.16));
    sub.connect(subGain);
    subGain.connect(this.getSfxOut(ctx));
    sub.start(now);
    sub.stop(now + (level === 5 ? 0.32 : 0.17));

    if (level < 5) {
      // Escalating crystalline banner chime per tier (2x -> 3x -> 4x)
      const tierNotes: Record<number, readonly number[]> = {
        2: [523.25, 783.99],
        3: [587.33, 880.0, 1174.66],
        4: [659.25, 880.0, 1174.66, 1318.51],
      };
      const notes = tierNotes[level];
      const sustain = 0.22 + (level - 2) * 0.08;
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

        const amp = (0.09 + (level - 2) * 0.015) * Math.pow(0.88, idx);
        gain.gain.setValueAtTime(0.001, startT);
        gain.gain.linearRampToValueAtTime(amp, startT + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, startT + sustain);

        const overGain = ctx.createGain();
        overGain.gain.setValueAtTime(0.28, startT);

        osc.connect(gain);
        over.connect(overGain);
        overGain.connect(gain);
        gain.connect(this.getSfxOut(ctx));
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
        nGain.gain.setValueAtTime(0.08, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        noise.connect(filter);
        filter.connect(nGain);
        nGain.connect(this.getSfxOut(ctx));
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
        gain.connect(this.getSfxOut(ctx));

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
    sweepGain.connect(this.getSfxOut(ctx));
    sweep.start(now + 0.16);
  }

  private ensureChoirRig(ctx: AudioContext) {
    if (this.choirRig) return this.choirRig;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);

    // Warm cathedral smoothing stage
    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowpass';
    warmth.frequency.setValueAtTime(2400, now);
    warmth.Q.setValueAtTime(0.55, now);

    // Subtle chest warmth path so bass/tenor sections stay full-bodied
    const chestBody = ctx.createBiquadFilter();
    chestBody.type = 'lowpass';
    chestBody.frequency.setValueAtTime(320, now);
    const chestGain = ctx.createGain();
    chestGain.gain.setValueAtTime(0.22, now);

    // Three vocal formant filters (F1, F2, F3) shaped into Ah / Oh / Eh / Ooh
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(470, now);
    f1.Q.setValueAtTime(3.6, now);

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(860, now);
    f2.Q.setValueAtTime(4.8, now);

    const f3 = ctx.createBiquadFilter();
    f3.type = 'bandpass';
    f3.frequency.setValueAtTime(2350, now);
    f3.Q.setValueAtTime(5.5, now);

    const f1Gain = ctx.createGain();
    f1Gain.gain.setValueAtTime(0.95, now);
    const f2Gain = ctx.createGain();
    f2Gain.gain.setValueAtTime(0.65, now);
    const f3Gain = ctx.createGain();
    f3Gain.gain.setValueAtTime(0.24, now);

    f1.connect(f1Gain);
    f2.connect(f2Gain);
    f3.connect(f3Gain);
    f1Gain.connect(warmth);
    f2Gain.connect(warmth);
    f3Gain.connect(warmth);
    chestBody.connect(chestGain);
    chestGain.connect(master);
    warmth.connect(master);
    master.connect(this.getMusicOut(ctx));

    // Separate phrase breath envelopes for harmony choir vs lyrical soprano lead
    const chordEnv = ctx.createGain();
    chordEnv.gain.setValueAtTime(0.75, now);
    chordEnv.connect(f1);
    chordEnv.connect(f2);
    chordEnv.connect(f3);
    chordEnv.connect(chestBody);

    const sopranoEnv = ctx.createGain();
    sopranoEnv.gain.setValueAtTime(0.5, now);
    sopranoEnv.connect(f1);
    sopranoEnv.connect(f2);
    sopranoEnv.connect(f3);

    // Harmony section (Bass + Tenor + Alto): clean chorus detune, zero pitch LFO warble
    const harmonyBase = [146.83, 220.0, 293.66];
    const harmonyDetune = [-4, 3, -5];
    const harmonyVoices = harmonyBase.map((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 1 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime(harmonyDetune[idx], now);

      const vGain = ctx.createGain();
      vGain.gain.setValueAtTime(idx === 0 ? 0.34 : 0.24, now);
      osc.connect(vGain);
      vGain.connect(chordEnv);
      osc.start(now);
      return osc;
    });

    // Subtle refined vibrato ONLY on the soprano lead voices (~±4 cents, natural singing shimmer)
    const vibrato = ctx.createOscillator();
    const vibratoGain = ctx.createGain();
    vibrato.type = 'sine';
    vibrato.frequency.setValueAtTime(4.6, now);
    vibratoGain.gain.setValueAtTime(1.1, now);
    vibrato.connect(vibratoGain);
    vibrato.start(now);

    const sopranoDetune = [-5, 5];
    const sopranoVoices = sopranoDetune.map((det) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(587.33, now);
      osc.detune.setValueAtTime(det, now);
      vibratoGain.connect(osc.frequency);

      const vGain = ctx.createGain();
      vGain.gain.setValueAtTime(0.24, now);
      osc.connect(vGain);
      vGain.connect(sopranoEnv);
      osc.start(now);
      return osc;
    });

    this.choirRig = {
      master,
      chordEnv,
      sopranoEnv,
      f1,
      f2,
      f3,
      harmonyVoices,
      sopranoVoices,
    };
    return this.choirRig;
  }

  /**
   * Scales orchestral choir volume & register cleanly as Rick's Moonshine + Mushroom
   * Enlightened chain climbs from 1x to 5x. Musical phrasing is driven by scheduleChoirStep.
   */
  updateStreakChoir(enlightenedChain: number): void {
    const level = this.muted ? 0 : Math.max(0, Math.min(5, Math.floor(enlightenedChain)));
    if (level === this.lastChoirLevel) return;

    if (level <= 0) {
      this.lastChoirLevel = 0;
      if (this.choirRig && this.ctx && this.ctx.state !== 'closed') {
        this.rampParam(this.choirRig.master.gain, 0.0001, this.ctx.currentTime, 0.16);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const rig = this.ensureChoirRig(ctx);
    const now = ctx.currentTime;
    const prevLevel = this.lastChoirLevel;
    this.lastChoirLevel = level;

    // Sync current bar chord & soprano register immediately on entry or 1x -> 2x jump
    if (prevLevel === 0 || (prevLevel === 1 && level >= 2)) {
      const barTable = CHOIR_BAR_CHORDS[this.choirBar % CHOIR_BAR_COUNT] ?? CHOIR_BAR_CHORDS[0];
      const chordBaseStep = Math.floor((this.musicStep % 32) / 8) * 8;
      const chord = barTable[chordBaseStep] ?? barTable[0];
      for (let i = 0; i < rig.harmonyVoices.length; i++) {
        rig.harmonyVoices[i].frequency.setTargetAtTime(chord[i], now, 0.04);
      }
      const sopranoFreq = level <= 1 ? 293.66 : 587.33;
      for (let i = 0; i < rig.sopranoVoices.length; i++) {
        rig.sopranoVoices[i].frequency.setTargetAtTime(sopranoFreq, now, 0.04);
      }
    }

    const volumeByLevel: Record<number, number> = {
      1: 0.045,
      2: 0.09,
      3: 0.145,
      4: 0.205,
      5: 0.275,
    };
    const targetVol = volumeByLevel[level] ?? 0.045;
    this.rampParam(rig.master.gain, targetVol, now, 0.14);
  }

  private scheduleChoirStep(ctx: AudioContext, globalStep: number, t: number): void {
    if (this.lastChoirLevel <= 0 || this.muted) return;
    const rig = this.ensureChoirRig(ctx);
    const barIndex = Math.floor(globalStep / 32) % CHOIR_BAR_COUNT;
    const localStep = globalStep % 32;

    // 1. Varied bar-by-bar chord progression swells every half-bar (Dm -> F -> Gm -> A7)
    const barTable = CHOIR_BAR_CHORDS[barIndex] ?? CHOIR_BAR_CHORDS[0];
    const chord = barTable[localStep];
    if (chord) {
      for (let i = 0; i < rig.harmonyVoices.length; i++) {
        rig.harmonyVoices[i].frequency.setTargetAtTime(chord[i], t, 0.055);
      }
      // Subtle breath dip then warm harmonic swell on chord change (softer during calm bar 2)
      const swellTarget = barIndex === 2 ? 0.62 : 0.88;
      rig.chordEnv.gain.setTargetAtTime(0.42, t, 0.03);
      rig.chordEnv.gain.setTargetAtTime(swellTarget, t + 0.06, 0.14);
    }

    // 2. Sung soprano melody syllables & moving vowel formants ("Ah / Oh / Eh / Ooh")
    const ev = CHOIR_LYRIC_EVENTS[globalStep];
    if (ev) {
      // At 1x start an octave lower (warm alto register); 2x+ rises into full soaring soprano
      const octaveScale = this.lastChoirLevel <= 1 ? 0.5 : 1;
      const targetFreq = ev.freq * octaveScale;
      for (let i = 0; i < rig.sopranoVoices.length; i++) {
        rig.sopranoVoices[i].frequency.setTargetAtTime(targetFreq, t, 0.032);
      }

      const vowel = CHOIR_VOWELS[ev.vowel];
      // Higher tiers open F1/F2 slightly brighter ("Ooh" -> open cathedral "AAH")
      const brightLift = 0.88 + this.lastChoirLevel * 0.04;
      rig.f1.frequency.setTargetAtTime(vowel.f1 * brightLift, t, 0.06);
      rig.f2.frequency.setTargetAtTime(vowel.f2 * brightLift, t, 0.06);
      rig.f3.frequency.setTargetAtTime(vowel.f3, t, 0.06);

      // Articulate syllable onset + smooth breath sustain
      const sopranoScale = this.lastChoirLevel >= 5 ? 1.12 : 0.72 + this.lastChoirLevel * 0.08;
      const peak = Math.min(1.15, ev.amp * sopranoScale);
      rig.sopranoEnv.gain.setTargetAtTime(peak * 0.3, t, 0.018);
      rig.sopranoEnv.gain.setTargetAtTime(peak, t + 0.03, 0.07);
    }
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
    oscGain.connect(this.getSfxOut(ctx));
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
    nGain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playTarSplash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.22);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.getSfxOut(ctx));
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playAcidSplash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Bubbly battery-acid hiss + wet caustic squelch
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.26);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.getSfxOut(ctx));
    osc.start(now);
    osc.stop(now + 0.29);
  }

  playShockWindup(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.65);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.55);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    osc.connect(gain);
    gain.connect(this.getSfxOut(ctx));
    osc.start(now);
    osc.stop(now + 0.72);
  }

  playSpiderHiss(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Pressurized Dwemer steam-hiss + rising brass coil whine
    const hiss = this.createNoiseSource(ctx, 0.48, 0.35);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.6, now);
    filter.frequency.setValueAtTime(3200, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + 0.48);
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0.01, now);
    hg.gain.linearRampToValueAtTime(0.14, now + 0.04);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    hiss.connect(filter);
    filter.connect(hg);
    hg.connect(this.getSfxOut(ctx));
    hiss.start(now);

    const coil = ctx.createOscillator();
    const cg = ctx.createGain();
    coil.type = 'sawtooth';
    coil.frequency.setValueAtTime(360, now);
    coil.frequency.exponentialRampToValueAtTime(1120, now + 0.56);
    cg.gain.setValueAtTime(0.03, now);
    cg.gain.linearRampToValueAtTime(0.095, now + 0.46);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    coil.connect(cg);
    cg.connect(this.getSfxOut(ctx));
    coil.start(now);
    coil.stop(now + 0.6);
  }

  playBileSpiderAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Wet fleshy mandible chitter + swelling pus-sac bubble
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.065;
      const click = ctx.createOscillator();
      const gain = ctx.createGain();
      click.type = 'triangle';
      click.frequency.setValueAtTime(640 + i * 110, t);
      click.frequency.exponentialRampToValueAtTime(240, t + 0.05);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      click.connect(gain);
      gain.connect(this.getSfxOut(ctx));
      click.start(t);
      click.stop(t + 0.06);
    }
  }

  playBileSpiderLunge(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.28);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(this.getSfxOut(ctx));
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playShockZap(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.2);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.getSfxOut(ctx));
    osc.start(now);
    osc.stop(now + 0.23);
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
    gain.connect(this.getSfxOut(ctx));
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
    oscGain.connect(this.getSfxOut(ctx));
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
    nGain.connect(this.getSfxOut(ctx));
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
    gain.connect(this.getSfxOut(ctx));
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
      gain.connect(this.getSfxOut(ctx));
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
      gain.connect(this.getSfxOut(ctx));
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
      gain.connect(this.getSfxOut(ctx));

      lfo.start(t);
      osc.start(t);
      lfo.stop(t + 0.39);
      osc.stop(t + 0.39);
    });
  }

  playPuke(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Wet gagging downward sweep
    [220, 155, 112].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + idx * 0.09;
      osc.type = idx === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(48, freq * 0.45), t + 0.16);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      osc.connect(gain);
      gain.connect(this.getSfxOut(ctx));
      osc.start(t);
      osc.stop(t + 0.18);
    });

    // Chunky splatter burst
    const dur = 0.42;
    const noise = this.createNoiseSource(ctx, dur, 0.55);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.6, now + 0.08);
    filter.frequency.setValueAtTime(820, now + 0.08);
    filter.frequency.exponentialRampToValueAtTime(290, now + 0.08 + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08 + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.getSfxOut(ctx));
    noise.start(now + 0.08);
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
      gain.connect(this.getSfxOut(ctx));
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
      gain.connect(this.getSfxOut(ctx));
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
      comp.connect(this.getMusicOut(ctx));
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
      if (this.musicActive && this.musicBus && this.ctx && this.ctx.state !== 'closed') {
        this.rampParam(this.musicBus.gain, 0.0001, this.ctx.currentTime, 0.06);
      }
      this.musicActive = false;
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') {
      // Wait until AudioContext is actively running so currentTime isn't frozen
      this.musicActive = false;
      return;
    }

    const bus = this.ensureMusicBus(ctx);
    const now = ctx.currentTime;

    if (!this.musicActive) {
      this.musicStep = 0;
      this.musicBar = 0;
      this.choirBar = 0;
      this.nextStepTime = now + 0.04;
    } else if (this.nextStepTime < now - 0.15) {
      this.nextStepTime = now + 0.02;
    }
    this.musicActive = true;

    const activeCount =
      (layers.moonshine ? 1 : 0) + (layers.mushroom ? 1 : 0) + (layers.goldRush ? 1 : 0);
    const soloMushroom = layers.mushroom && !layers.moonshine && !layers.goldRush;
    const targetGain = soloMushroom
      ? 0.31
      : activeCount >= 3
      ? 0.58
      : activeCount === 2
      ? 0.52
      : 0.44;
    this.rampParam(bus.gain, targetGain, now, 0.08);

    const scheduleAhead = now + 0.12;
    while (this.nextStepTime < scheduleAhead) {
      this.scheduleMusicStep(ctx, bus, this.musicStep, this.musicBar, this.nextStepTime, layers);
      this.nextStepTime += MUSIC_STEP_SEC;
      this.musicStep = (this.musicStep + 1) % MUSIC_LOOP_STEPS;
      if (this.musicStep === 0) {
        this.musicBar = (this.musicBar + 1) % MUSIC_CYCLE_BARS;
        this.choirBar = this.musicBar % CHOIR_BAR_COUNT;
      }
    }
  }

  private scheduleMusicStep(
    ctx: AudioContext,
    bus: GainNode,
    step: number,
    barIndex: number,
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
    const choirBar = barIndex % CHOIR_BAR_COUNT;
    const globalChoirStep = choirBar * MUSIC_LOOP_STEPS + step;

    // 0. Sung Orchestral Choir Phrases (Length 2 = 8 bars, when Enlightened streak >= 1)
    if (this.lastChoirLevel > 0) {
      this.scheduleChoirStep(ctx, globalChoirStep, t);
    }

    const moonshineBar = barIndex % MOONSHINE_BAR_COUNT;
    const moonshineBass = MOONSHINE_BAR_BASS[moonshineBar] ?? MOONSHINE_BAR_BASS[0];

    // 1. Nausea I (Moonshine, Length 2 = 8 bars): Prohibition stride bass & off-beat ragtime chops
    if (playMoonshine) {
      const bassFreq = moonshineBass[step];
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

      const chordTable = MOONSHINE_BAR_CHORDS[moonshineBar] ?? MOONSHINE_BAR_CHORDS[0];
      const chord = chordTable[step];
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

    // 2. Nausea II (Mushroom, Length 2 = 8 bars): Trippy swirling minor-9th arpeggio & dreamy pad
    //    Softer & warmer when playing solo (Nausea II) so it sits comfortably in the background
    if (playMushroom) {
      const mushroomBar = barIndex % MUSHROOM_BAR_COUNT;
      const soloMushroom = !isEnlightened && !playGoldRush;
      const arpFreq = (MUSHROOM_BAR_ARPS[mushroomBar] ?? MUSHROOM_BAR_ARPS[0])[step];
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
        lfoGain.gain.setValueAtTime(soloMushroom ? 4.2 : 6, t);
        lfo.connect(lfoGain);
        lfoGain.connect(oscA.frequency);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(soloMushroom ? 1020 : isEnlightened ? 2100 : 1450, t);

        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(
          soloMushroom ? 0.044 : fullClimax ? 0.042 : isEnlightened ? 0.055 : 0.075,
          t + 0.015
        );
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

      const padTable = MUSHROOM_BAR_PADS[mushroomBar] ?? MUSHROOM_BAR_PADS[0];
      const padNotes = padTable[step];
      if (padNotes) {
        for (const freq of padNotes) {
          const pad = ctx.createOscillator();
          const g = ctx.createGain();
          pad.type = 'sine';
          pad.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(
            soloMushroom ? 0.028 : fullClimax ? 0.036 : 0.05,
            t + 0.35
          );
          g.gain.exponentialRampToValueAtTime(0.001, t + 1.7);
          pad.connect(g);
          g.connect(bus);
          pad.start(t);
          pad.stop(t + 1.75);
        }
      }
    }

    // 3. Enlightened / Gold Rush Driving Percussion & Heroic Lead (Length 3 = 12 bars)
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
      const leadBar = barIndex % ENLIGHTENED_LEAD_BAR_COUNT;
      const lead = (ENLIGHTENED_LEAD_BARS[leadBar] ?? ENLIGHTENED_LEAD_BARS[0])[step];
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

    // 4. Gold Rush Layer (Length 3 = 12 bars): shimmering golden bell arps, driving pulse bass (if Moonshine absent), & royal brass fifths
    if (playGoldRush) {
      const goldRushBar = barIndex % GOLD_RUSH_BAR_COUNT;
      const bellFreq = (GOLD_RUSH_BAR_BELLS[goldRushBar] ?? GOLD_RUSH_BAR_BELLS[0])[step];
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

      const brassTable = GOLD_RUSH_BAR_BRASS[goldRushBar] ?? GOLD_RUSH_BAR_BRASS[0];
      const brass = brassTable[step];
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
        const bassFreq = moonshineBass[Math.floor(step / 2) * 2] ?? 73.42;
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
