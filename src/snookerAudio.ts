/**
 * Procedural Web Audio modal synthesizer and lazy sample playback engine for snooker sounds:
 * - Phenolic resin ball-to-ball clacks (0.3-0.6ms shaped Hertzian impulse + 2.0-5.2 kHz short 2-9ms modes + subtle core)
 * - L77 rubber cushion thumps (500-1600Hz muted slap + 80-185Hz tight thump + 240-480Hz rail wood body, LPF <= 2.6 kHz)
 * - Pocket capture (1-2 collar bounces + bandpass sweeping rail roll)
 * - Cue leather tip strike (900-1800 Hz tight click, low-resonance body)
 * - Lazy sample playback (ogg/mp3/wav) with fallback to procedural synthesis.
 *
 * All sounds pass through a shared master gain, dynamics compressor, and peak ceiling limiter with a hard 12-voice cap.
 */

export const MAX_ACTIVE_VOICES = 12;
export const BALL_HIT_MIN_INTERVAL_MS = 16;
export const CUSHION_HIT_MIN_INTERVAL_MS = 30;
export const POCKET_CAPTURE_MIN_INTERVAL_MS = 40;
export const FREQ_JITTER_RATIO = 0.03;
export const GAIN_JITTER_RATIO = 0.1;
export const MASTER_VOLUME_STORAGE_KEY = 'snooker_master_volume_v1';
export const DEFAULT_MASTER_VOLUME = 1.0;
// +4 dB above previous 0.72 nominal bus gain (0.72 * 10^(4/20) ≈ 1.141)
export const MASTER_BASE_GAIN = 1.14;
export const POCKET_MAX_ENTRY_SPEED = 14;

export interface ModalPartialSpec {
  baseFreqHz: number;
  decaySec: number;
  gain: number;
}

export interface BallHitParams {
  normSpeed: number;
  masterGain: number;
  brightness: number;
  transientDurationSec: number;
  transientBandpassHz: number;
  transientPlaybackRate: number;
  transientGain: number;
  thudFreqHz: number;
  thudDecaySec: number;
  thudGain: number;
  clothFreqHz: number;
  clothDecaySec: number;
  clothGain: number;
  modes: ModalPartialSpec[];
}

export interface CushionHitParams {
  normSpeed: number;
  masterGain: number;
  brightness: number;
  slapCenterHz: number;
  slapDurationSec: number;
  slapGain: number;
  toneFreqHz: number;
  toneEndFreqHz: number;
  toneDecaySec: number;
  toneGain: number;
  bodyFreqHz: number;
  bodyDecaySec: number;
  bodyGain: number;
  noiseLowpassHz: number;
  noiseDecaySec: number;
  noiseGain: number;
  rubberCeilingHz: number;
}

export interface CueStrikeParams {
  normPower: number;
  masterGain: number;
  brightness: number;
  clickFreqHz: number;
  clickEndFreqHz: number;
  clickDecaySec: number;
  clickGain: number;
  tipFreqHz: number;
  tipDecaySec: number;
  tipGain: number;
  noiseCenterHz: number;
  noiseQ: number;
  noiseDurationSec: number;
  noiseGain: number;
}

export interface PocketBounceSpec {
  delaySec: number;
  freqHz: number;
  endFreqHz: number;
  decaySec: number;
  gain: number;
}

export interface PocketCaptureParams {
  bounces: PocketBounceSpec[];
  rollDelaySec: number;
  rollDurationSec: number;
  rollStartFreqHz: number;
  rollEndFreqHz: number;
  rollQ: number;
  rollGain: number;
}

export interface VoiceMeta {
  id: number;
  priorityGain: number;
  startedAtMs: number;
}

export interface CrowdApplauseParams {
  intensity: number;
  durationSec: number;
  clapCount: number;
  clapGain: number;
  washGain: number;
  priorityGain: number;
}

export interface CrowdOohParams {
  intensity: number;
  attackSec: number;
  holdSec: number;
  releaseSec: number;
  durationSec: number;
  formantGain: number;
  airGain: number;
  priorityGain: number;
}

function sanitizePositive(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

/**
 * Applies deterministic or random humanization strictly within ±3% freq and ±10% gain.
 */
export function applyHumanize(
  freqHz: number,
  gain: number,
  freqRand = Math.random(),
  gainRand = Math.random(),
): { freqHz: number; gain: number } {
  const fR = clamp(freqRand, 0, 1) * 2 - 1;
  const gR = clamp(gainRand, 0, 1) * 2 - 1;
  const safeFreq = sanitizePositive(freqHz);
  const safeGain = sanitizePositive(gain);
  return {
    freqHz: safeFreq * (1 + fR * FREQ_JITTER_RATIO),
    gain: safeGain * (1 + gR * GAIN_JITTER_RATIO),
  };
}

/**
 * Maps ball-to-ball impact speed to broadcast-TV dry cast phenolic resin parameters:
 * - Deterministic shaped Hertzian impulse (0.3-0.55 ms contact pulse, bandpass 2.4-6.2 kHz)
 * - Short phenolic modal partials (2.0-5.2 kHz, ultra-short 2-9 ms decay -> crisp & dry, zero glass ring)
 * - Subtle hard core (420-780 Hz, decay 4-10 ms)
 * - Faint bed shadow (90-180 Hz, near-silent on soft hits)
 */
export function mapImpactToParams(impactSpeed: number): BallHitParams {
  const speed = sanitizePositive(impactSpeed);
  const norm = clamp01(speed / 18);
  const masterGain = norm === 0 ? 0 : clamp(0.09 + Math.pow(norm, 0.82) * 0.69, 0, 0.78);
  const brightness = clamp01(0.18 + Math.pow(norm, 0.88) * 0.82);

  // Hertzian contact pulse shrinks slightly at higher impact velocities (0.55 ms soft -> 0.30 ms hard)
  const transientDurationSec = clamp(0.00055 - brightness * 0.00025, 0.0003, 0.0006);
  const transientBandpassHz = clamp(2400 + brightness * 3800, 2200, 6500);
  const transientPlaybackRate = clamp(0.84 + brightness * 0.44, 0.8, 1.35);
  const transientGain = masterGain * (0.72 + 0.48 * brightness);

  // Subtle hard core (420-780 Hz, decay 4-10 ms) - supports click without wooden knock
  const thudFreqHz = clamp(420 + brightness * 360, 420, 780);
  const thudDecaySec = clamp(0.004 + brightness * 0.006, 0.004, 0.01);
  const thudGain = masterGain * (0.22 + 0.14 * brightness);

  // Faint table cloth/bed weight shadow (90-180 Hz, noticeable only on harder shots)
  const clothFreqHz = clamp(90 + brightness * 90, 90, 180);
  const clothDecaySec = clamp(0.012 + brightness * 0.01, 0.012, 0.022);
  const clothGain = masterGain * (0.03 + 0.08 * brightness * brightness);

  // Cast phenolic resin modal partials (2.0-5.2 kHz, ultra-short 2-9 ms decay)
  const modes: ModalPartialSpec[] = [
    {
      baseFreqHz: 2080,
      decaySec: 0.009,
      gain: masterGain * (0.5 - 0.06 * brightness),
    },
    {
      baseFreqHz: 3120,
      decaySec: 0.0065,
      gain: masterGain * (0.3 + 0.24 * brightness),
    },
    {
      baseFreqHz: 4260,
      decaySec: 0.0042,
      gain: masterGain * (0.14 + 0.3 * brightness),
    },
    {
      baseFreqHz: 5180,
      decaySec: 0.0026,
      gain: masterGain * (0.06 + 0.26 * brightness),
    },
  ];

  return {
    normSpeed: norm,
    masterGain,
    brightness,
    transientDurationSec,
    transientBandpassHz,
    transientPlaybackRate,
    transientGain,
    thudFreqHz,
    thudDecaySec,
    thudGain,
    clothFreqHz,
    clothDecaySec,
    clothGain,
    modes,
  };
}

/**
 * Maps cushion impact speed to L77 natural gum rubber + hardwood rail parameters (broadcast-TV tight & dry):
 * - Muted rubber-cloth slap (500-1600 Hz, 6-14 ms)
 * - Tight dense low thump (80-185 Hz, 28-48 ms, minimal pitch drop -> zero tom-drum boom)
 * - Hardwood rail body resonance (240-480 Hz, 16-28 ms)
 * - Lowpass ceiling <= 2600 Hz to preserve L77 gum rubber warmth
 */
export function mapCushionToParams(impactSpeed: number): CushionHitParams {
  const speed = sanitizePositive(impactSpeed);
  const norm = clamp01(speed / 16);
  const masterGain = norm <= 0.02 ? 0 : clamp(Math.pow(norm, 1.3) * 0.38, 0, 0.38);
  const brightness = clamp01(0.08 + norm * 0.72);
  const toneFreqHz = clamp(96 + norm * 84, 80, 185);

  return {
    normSpeed: norm,
    masterGain,
    brightness,
    slapCenterHz: clamp(560 + norm * 940, 500, 1600),
    slapDurationSec: clamp(0.006 + norm * 0.008, 0.006, 0.014),
    slapGain: masterGain * (0.28 + 0.72 * Math.pow(norm, 0.75)),
    toneFreqHz,
    // Shallow ~22% drop mimics rubber compression rather than a drum pitch sweep
    toneEndFreqHz: clamp(toneFreqHz * 0.78, 62, 145),
    toneDecaySec: clamp(0.028 + norm * 0.02, 0.028, 0.048),
    toneGain: masterGain * 0.72,
    bodyFreqHz: clamp(255 + norm * 205, 240, 480),
    bodyDecaySec: clamp(0.016 + norm * 0.012, 0.016, 0.028),
    bodyGain: masterGain * (0.2 + 0.24 * brightness),
    noiseLowpassHz: clamp(280 + brightness * 200, 240, 500),
    noiseDecaySec: clamp(0.02 + norm * 0.018, 0.018, 0.042),
    noiseGain: masterGain * 0.28,
    rubberCeilingHz: clamp(1850 + brightness * 700, 1800, 2600),
  };
}

/**
 * Maps cue strike power ratio (0..1) to tight leather-tip-on-phenolic click parameters.
 */
export function mapCueStrikeToParams(powerRatio: number): CueStrikeParams {
  const norm = clamp01(sanitizePositive(powerRatio));
  const masterGain = norm === 0 ? 0 : clamp(0.06 + Math.pow(norm, 0.85) * 0.38, 0, 0.44);
  const brightness = clamp01(0.18 + Math.pow(norm, 0.9) * 0.82);

  return {
    normPower: norm,
    masterGain,
    brightness,
    clickFreqHz: clamp(260 + brightness * 130, 180, 420),
    clickEndFreqHz: 92,
    clickDecaySec: 0.032,
    clickGain: masterGain * 0.62,
    tipFreqHz: clamp(900 + brightness * 900, 900, 1800), // Reduced from 1680-2880 Hz to 900-1800 Hz
    tipDecaySec: 0.018,
    tipGain: masterGain * (0.18 + 0.34 * brightness),
    noiseCenterHz: clamp(1200 + brightness * 1500, 1000, 3000),
    noiseQ: 1.7,
    noiseDurationSec: clamp(0.008 + brightness * 0.006, 0.005, 0.016),
    noiseGain: masterGain * (0.28 + 0.42 * brightness),
  };
}

/**
 * Builds pocket drop parameters: 2 collar/mouth bounces + bandpass-sweeping rail roll (0.4-0.8s).
 */
export function mapPocketCaptureToParams(entrySpeed?: number): PocketCaptureParams {
  if (entrySpeed === undefined) {
    return {
      bounces: [
        { delaySec: 0, freqHz: 215, endFreqHz: 96, decaySec: 0.068, gain: 0.24 },
        { delaySec: 0.088, freqHz: 168, endFreqHz: 78, decaySec: 0.058, gain: 0.145 },
      ],
      rollDelaySec: 0.12,
      rollDurationSec: 0.48,
      rollStartFreqHz: 960,
      rollEndFreqHz: 260,
      rollQ: 1.6,
      rollGain: 0.14,
    };
  }

  const speed = sanitizePositive(entrySpeed);
  const norm = clamp01(speed / POCKET_MAX_ENTRY_SPEED);
  const gainScale = norm === 0 ? 0 : clamp(0.42 + Math.pow(norm, 0.85) * 0.58, 0, 1);
  const freqScale = 0.86 + 0.14 * gainScale;

  return {
    bounces: [
      {
        delaySec: 0,
        freqHz: 215 * freqScale,
        endFreqHz: 96 * freqScale,
        decaySec: 0.068,
        gain: 0.24 * gainScale,
      },
      {
        delaySec: 0.088,
        freqHz: 168 * freqScale,
        endFreqHz: 78 * freqScale,
        decaySec: 0.058,
        gain: 0.145 * gainScale,
      },
    ],
    rollDelaySec: 0.12,
    rollDurationSec: 0.48,
    rollStartFreqHz: 960 * (0.9 + 0.1 * gainScale),
    rollEndFreqHz: 260,
    rollQ: 1.6,
    rollGain: 0.14 * gainScale,
  };
}

/**
 * Maps intensity (0..1) to polite snooker-tournament crowd applause parameters.
 */
export function mapCrowdApplauseParams(intensity = 0.7): CrowdApplauseParams {
  const norm = Number.isFinite(intensity) ? clamp01(intensity) : 0.7;
  if (norm <= 0) {
    return {
      intensity: 0,
      durationSec: 0,
      clapCount: 0,
      clapGain: 0,
      washGain: 0,
      priorityGain: 0,
    };
  }
  return {
    intensity: norm,
    durationSec: clamp(1.3 + norm * 0.95, 1.2, 2.3),
    clapCount: Math.round(18 + norm * 18),
    clapGain: clamp(0.11 + norm * 0.14, 0, 0.25),
    washGain: clamp(0.035 + norm * 0.055, 0, 0.09),
    priorityGain: clamp(0.18 + norm * 0.16, 0.1, 0.34),
  };
}

/**
 * Maps intensity (0..1) to subtle crowd "ooh" near-miss gasp/groan parameters.
 */
export function mapCrowdOohParams(intensity = 0.7): CrowdOohParams {
  const norm = Number.isFinite(intensity) ? clamp01(intensity) : 0.7;
  if (norm <= 0) {
    return {
      intensity: 0,
      attackSec: 0,
      holdSec: 0,
      releaseSec: 0,
      durationSec: 0,
      formantGain: 0,
      airGain: 0,
      priorityGain: 0,
    };
  }
  const attackSec = clamp(0.12 + norm * 0.05, 0.1, 0.18);
  const holdSec = clamp(0.18 + norm * 0.14, 0.15, 0.35);
  const releaseSec = clamp(0.55 + norm * 0.28, 0.5, 0.85);
  return {
    intensity: norm,
    attackSec,
    holdSec,
    releaseSec,
    durationSec: attackSec + holdSec + releaseSec,
    formantGain: clamp(0.12 + norm * 0.14, 0, 0.26),
    airGain: clamp(0.025 + norm * 0.035, 0, 0.06),
    priorityGain: clamp(0.16 + norm * 0.14, 0.1, 0.3),
  };
}

/**
 * Clamps master volume ratio safely to [0, 1], falling back to DEFAULT_MASTER_VOLUME on invalid values.
 */
export function sanitizeMasterVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MASTER_VOLUME;
  return clamp01(value);
}

export function loadStoredMasterVolume(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_MASTER_VOLUME;
    const raw = window.localStorage.getItem(MASTER_VOLUME_STORAGE_KEY);
    if (raw === null || raw.trim() === '') return DEFAULT_MASTER_VOLUME;
    const parsed = Number(raw);
    return sanitizeMasterVolume(parsed);
  } catch {
    return DEFAULT_MASTER_VOLUME;
  }
}

export function saveStoredMasterVolume(volume: number): void {
  const safe = sanitizeMasterVolume(volume);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(MASTER_VOLUME_STORAGE_KEY, String(safe));
  } catch {
    // Ignore storage errors (private browsing / quota / disabled storage)
  }
}

/**
 * Chooses which active voice to steal when at or above maxVoices:
 * prefers the quietest voice; breaks ties by oldest startedAtMs.
 */
export function selectVoiceToSteal(
  voices: readonly VoiceMeta[],
  maxVoices = MAX_ACTIVE_VOICES,
): number | null {
  if (maxVoices <= 0 || voices.length < maxVoices) return null;
  let victim = voices[0];
  for (let i = 1; i < voices.length; i++) {
    const v = voices[i];
    if (
      v.priorityGain < victim.priorityGain ||
      (v.priorityGain === victim.priorityGain && v.startedAtMs < victim.startedAtMs)
    ) {
      victim = v;
    }
  }
  return victim.id;
}

/**
 * Soft-ceiling waveshaper curve: linear up to 0.72, smoothly limits peaks below -0.5 dBFS (~0.925 ceiling).
 */
function createPeakCeilingCurve(samples = 1024): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const knee = 0.72;
  const ceiling = 0.925;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    const ax = Math.abs(x);
    if (ax <= knee) {
      curve[i] = x;
    } else {
      const sign = x < 0 ? -1 : 1;
      const excess = ax - knee;
      curve[i] = sign * (knee + (ceiling - knee) * Math.tanh(excess / (ceiling - knee)));
    }
  }
  return curve;
}

interface ActiveVoiceRecord extends VoiceMeta {
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  output: GainNode;
  cleaned: boolean;
}

export type SampleSoundKey = 'ball_hit_soft' | 'ball_hit_hard' | 'cushion' | 'pocket' | 'cue_soft' | 'cue_hard';

interface SampleVariantState {
  buffers: AudioBuffer[];
  lastIdx: number;
}

/**
 * Pure helper to select a sample variant index that is not equal to lastIdx (if multiple exist).
 */
export function selectSampleVariantIndex(variantCount: number, lastIdx = -1, rand = Math.random()): number {
  if (variantCount <= 0) return -1;
  if (variantCount === 1) return 0;
  let idx = Math.floor(clamp(rand, 0, 0.999999) * variantCount);
  if (idx === lastIdx) {
    idx = (idx + 1) % variantCount;
  }
  return idx;
}

/**
 * Pure helper to compute playback rate (±4%) and gain adjustment (±8%).
 */
export function computeSampleVariation(rateRand = Math.random(), gainRand = Math.random()): { rate: number; gainMultiplier: number } {
  const r = clamp(rateRand, 0, 1) * 2 - 1;
  const g = clamp(gainRand, 0, 1) * 2 - 1;
  return {
    rate: 1 + r * 0.04,
    gainMultiplier: 1 + g * 0.08,
  };
}

export class SnookerAudioEngine {
  private ctx: BaseAudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private limiter: WaveShaperNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private impulseBuffer: AudioBuffer | null = null;
  private muted = false;
  private masterVolume = loadStoredMasterVolume();
  private lastBallClickMs = -Infinity;
  private lastCushionMs = -Infinity;
  private lastPocketMs = -Infinity;
  private nextVoiceId = 1;
  private readonly activeVoices = new Map<number, ActiveVoiceRecord>();

  private sampleVariants = new Map<SampleSoundKey, SampleVariantState>();
  private sampleLoadAttempted = new Set<SampleSoundKey>();

  private getEffectiveMasterGain(): number {
    return this.muted ? 0 : this.masterVolume * MASTER_BASE_GAIN;
  }

  private syncMasterGain(): void {
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.getEffectiveMasterGain(), now);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public setMasterVolume(volume: number, persist = true): void {
    this.masterVolume = sanitizeMasterVolume(volume);
    this.syncMasterGain();
    if (persist) {
      saveStoredMasterVolume(this.masterVolume);
    }
  }

  public getActiveVoiceCount(): number {
    return this.activeVoices.size;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.attachContext(new AudioCtx());
      } catch {
        this.ctx = null;
        return;
      }
    }

    if (this.ctx && 'resume' in this.ctx && this.ctx.state === 'suspended') {
      (this.ctx as AudioContext).resume().catch(() => {});
    }

    // Trigger lazy sample loading on first unlock
    this.lazyLoadAllSamples();
  }

  /**
   * Connects an AudioContext or OfflineAudioContext to the shared master bus.
   */
  public attachContext(ctx: BaseAudioContext): void {
    this.cleanupAllVoices();
    this.ctx = ctx;
    this.noiseBuffer = null;
    this.impulseBuffer = null;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.getEffectiveMasterGain();

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 6;
    compressor.ratio.value = 14;
    compressor.attack.value = 0.002;
    compressor.release.value = 0.085;

    const limiter = ctx.createWaveShaper();
    limiter.curve = createPeakCeilingCurve();
    limiter.oversample = '2x';

    masterGain.connect(compressor);
    compressor.connect(limiter);
    limiter.connect(ctx.destination);

    this.masterGain = masterGain;
    this.compressor = compressor;
    this.limiter = limiter;
  }

  private getReadyBus(): { ctx: BaseAudioContext; master: GainNode } | null {
    if (this.muted || !this.ctx || !this.masterGain) return null;
    const isOffline =
      typeof OfflineAudioContext !== 'undefined' && this.ctx instanceof OfflineAudioContext;
    if (!isOffline && 'resume' in this.ctx && this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, master: this.masterGain };
  }

  private lazyLoadAllSamples(): void {
    if (typeof window === 'undefined' || !this.ctx || this.sampleLoadAttempted.size > 0) return;
    // Load only the real ZapSplat ball-hit WAVs bundled in public/assets/sounds/ (zero wasted 404/SPA requests)
    this.sampleLoadAttempted.add('ball_hit_soft');
    void this.loadBallHitSamples();
  }

  private async loadBallHitSamples(): Promise<void> {
    if (!this.ctx) return;
    const urls = [
      '/assets/sounds/ball_hit_soft_1.wav',
      '/assets/sounds/ball_hit_soft_2.wav',
    ];
    const buffers: AudioBuffer[] = [];
    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const arrayBuf = await res.arrayBuffer();
        if (!this.ctx) break;
        const decoded = await this.ctx.decodeAudioData(arrayBuf);
        if (decoded) buffers.push(decoded);
      } catch {
        // Fallback seamlessly to procedural modal synthesis
      }
    }
    if (buffers.length > 0) {
      this.sampleVariants.set('ball_hit_soft', { buffers, lastIdx: -1 });
    }
  }

  private playRealBallHitSample(params: BallHitParams): boolean {
    const variant = this.sampleVariants.get('ball_hit_soft');
    if (!variant || variant.buffers.length === 0 || !this.ctx) return false;

    const bus = this.getReadyBus();
    if (!bus) return false;

    const idx = selectSampleVariantIndex(variant.buffers.length, variant.lastIdx);
    variant.lastIdx = idx;
    const buf = variant.buffers[idx];
    if (!buf) return false;

    const { ctx, master } = bus;
    const now = ctx.currentTime;
    const jitter = computeSampleVariation();
    const rate = clamp((0.9 + params.normSpeed * 0.24) * jitter.rate, 0.82, 1.24);
    const finalGain = clamp(params.masterGain * 0.74 * jitter.gainMultiplier, 0.0001, 0.64);
    const voice = this.allocateVoice(ctx, master, params.masterGain);

    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.playbackRate.setValueAtTime(rate, now);

    // Velocity-sensitive tone shaping: soft hits stay silky/warm, hard hits brighten cleanly
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.setValueAtTime(2400, now);
    shelf.gain.setValueAtTime(-4 + params.brightness * 7.5, now);

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(finalGain, now);

    source.connect(shelf).connect(gainNode).connect(voice.output);
    source.start(now);
    voice.sources.push(source);
    voice.nodes.push(source, shelf, gainNode);
    this.finalizeVoice(voice);
    return true;
  }

  private getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 2.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /**
   * Cached deterministic Hertzian-like contact impulse buffer (~0.45 ms main bipolar pulse)
   * so every ball-to-ball click attack is razor-consistent instead of fluctuating with random noise.
   */
  private getImpulseBuffer(ctx: BaseAudioContext): AudioBuffer {
    if (this.impulseBuffer && this.impulseBuffer.sampleRate === ctx.sampleRate) {
      return this.impulseBuffer;
    }
    const len = Math.max(32, Math.floor(ctx.sampleRate * 0.002));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    const pulseSamples = Math.max(8, Math.floor(ctx.sampleRate * 0.00045));
    for (let i = 0; i < len; i++) {
      if (i < pulseSamples) {
        const u = i / pulseSamples;
        // Asymmetric single-cycle Hertzian contact snap
        data[i] = Math.sin(Math.PI * u) ** 1.45 * (1 - 0.85 * u) * (u < 0.58 ? 1 : -0.72);
      } else {
        const t = (i - pulseSamples) / Math.max(1, len - pulseSamples);
        // Very brief damped rebound tail (0.45-1.4 ms)
        data[i] = -Math.sin(t * Math.PI * 3.5) * Math.exp(-t * 7.5) * 0.24;
      }
    }
    this.impulseBuffer = buf;
    return buf;
  }

  private allocateVoice(
    ctx: BaseAudioContext,
    master: GainNode,
    priorityGain: number,
  ): ActiveVoiceRecord {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.activeVoices.size >= MAX_ACTIVE_VOICES) {
      const victimId = selectVoiceToSteal(
        Array.from(this.activeVoices.values()),
        MAX_ACTIVE_VOICES,
      );
      if (victimId !== null) {
        this.disposeVoice(victimId, true);
      }
    }

    const id = this.nextVoiceId++;
    const output = ctx.createGain();
    output.gain.value = 1;
    output.connect(master);

    const record: ActiveVoiceRecord = {
      id,
      priorityGain,
      startedAtMs: nowMs,
      sources: [],
      nodes: [output],
      output,
      cleaned: false,
    };
    this.activeVoices.set(id, record);
    return record;
  }

  private finalizeVoice(record: ActiveVoiceRecord): void {
    let remaining = record.sources.length;
    if (remaining === 0) {
      this.disposeVoice(record.id, false);
      return;
    }
    for (const src of record.sources) {
      src.onended = () => {
        remaining -= 1;
        if (remaining <= 0) {
          this.disposeVoice(record.id, false);
        }
      };
    }
  }

  private disposeVoice(id: number, stopSources: boolean): void {
    const rec = this.activeVoices.get(id);
    if (!rec || rec.cleaned) return;
    rec.cleaned = true;
    this.activeVoices.delete(id);

    if (stopSources) {
      for (const src of rec.sources) {
        try {
          src.onended = null;
          src.stop();
        } catch {
          // Already stopped or not started
        }
      }
    }
    for (const node of rec.nodes) {
      try {
        node.disconnect();
      } catch {
        // Already disconnected
      }
    }
  }

  private cleanupAllVoices(): void {
    for (const id of Array.from(this.activeVoices.keys())) {
      this.disposeVoice(id, true);
    }
    try {
      this.masterGain?.disconnect();
      this.compressor?.disconnect();
      this.limiter?.disconnect();
    } catch {
      // Ignore disconnect errors on teardown
    }
  }

  private checkThrottle(nowMs: number, lastMs: number, minGapMs: number): boolean {
    if (nowMs - lastMs < minGapMs) return false;
    return true;
  }

  public playCueStrike(powerRatio: number): void {
    const params = mapCueStrikeToParams(powerRatio);
    if (params.masterGain <= 0.001) return;

    // Real sample loader currently targets bundled ZapSplat ball-hit WAVs only; cue uses tuned synthesis.
    const bus = this.getReadyBus();
    if (!bus) return;

    const { ctx, master } = bus;
    const now = ctx.currentTime;
    const voice = this.allocateVoice(ctx, master, params.masterGain);

    // Tight wood/leather click body
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    const bh = applyHumanize(params.clickFreqHz, params.clickGain);
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(bh.freqHz, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(params.clickEndFreqHz, now + params.clickDecaySec);
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(Math.max(0.0001, bh.gain), now + 0.0015);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + params.clickDecaySec + 0.008);
    bodyOsc.connect(bodyGain).connect(voice.output);
    bodyOsc.start(now);
    bodyOsc.stop(now + params.clickDecaySec + 0.012);
    voice.sources.push(bodyOsc);
    voice.nodes.push(bodyOsc, bodyGain);

    // Ferrule/tip resin click (900-1800 Hz)
    const tipOsc = ctx.createOscillator();
    const tipGain = ctx.createGain();
    const th = applyHumanize(params.tipFreqHz, params.tipGain);
    tipOsc.type = 'sine';
    tipOsc.frequency.setValueAtTime(th.freqHz, now);
    tipGain.gain.setValueAtTime(Math.max(0.0001, th.gain), now);
    tipGain.gain.exponentialRampToValueAtTime(0.0001, now + params.tipDecaySec);
    tipOsc.connect(tipGain).connect(voice.output);
    tipOsc.start(now);
    tipOsc.stop(now + params.tipDecaySec + 0.004);
    voice.sources.push(tipOsc);
    voice.nodes.push(tipOsc, tipGain);

    // Chalk transient snap
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bpf = ctx.createBiquadFilter();
    const nh = applyHumanize(params.noiseCenterHz, params.noiseGain);
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(nh.freqHz, now);
    bpf.Q.value = params.noiseQ;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(Math.max(0.0001, nh.gain), now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + params.noiseDurationSec);
    noise.connect(bpf).connect(nGain).connect(voice.output);
    noise.start(now);
    noise.stop(now + params.noiseDurationSec + 0.003);
    voice.sources.push(noise);
    voice.nodes.push(noise, bpf, nGain);

    this.finalizeVoice(voice);
  }

  public playBallHit(impactSpeed: number): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!this.checkThrottle(nowMs, this.lastBallClickMs, BALL_HIT_MIN_INTERVAL_MS)) return;
    this.lastBallClickMs = nowMs;

    const params = mapImpactToParams(impactSpeed);
    if (params.masterGain <= 0.001) return;

    // Play real recorded ZapSplat ball-hit WAV across all velocities when loaded
    if (this.playRealBallHitSample(params)) return;

    const bus = this.getReadyBus();
    if (!bus) return;

    const { ctx, master } = bus;
    const now = ctx.currentTime;
    const voice = this.allocateVoice(ctx, master, params.masterGain);

    // 1) Deterministic shaped Hertzian contact impulse (0.3-0.55 ms, bandpass 2.4-6.2 kHz)
    const transient = ctx.createBufferSource();
    transient.buffer = this.getImpulseBuffer(ctx);
    const trH = applyHumanize(params.transientBandpassHz, params.transientGain);
    transient.playbackRate.setValueAtTime(params.transientPlaybackRate, now);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(trH.freqHz, now);
    bpf.Q.value = 0.7;
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(Math.max(0.0001, trH.gain), now);
    tGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.001, params.transientDurationSec * 2.6));
    transient.connect(bpf).connect(tGain).connect(voice.output);
    transient.start(now);
    transient.stop(now + 0.003);
    voice.sources.push(transient);
    voice.nodes.push(transient, bpf, tGain);

    // 2) Subtle hard phenolic core (420-780 Hz, decay 4-10 ms)
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    const thH = applyHumanize(params.thudFreqHz, params.thudGain);
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(thH.freqHz, now);
    thudOsc.frequency.exponentialRampToValueAtTime(thH.freqHz * 0.58, now + params.thudDecaySec);
    thudGain.gain.setValueAtTime(0.0001, now);
    thudGain.gain.linearRampToValueAtTime(Math.max(0.0001, thH.gain), now + 0.0005);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + params.thudDecaySec);
    thudOsc.connect(thudGain).connect(voice.output);
    thudOsc.start(now);
    thudOsc.stop(now + params.thudDecaySec + 0.003);
    voice.sources.push(thudOsc);
    voice.nodes.push(thudOsc, thudGain);

    // 3) Faint table bed shadow (90-180 Hz, decay 12-22 ms)
    if (params.clothGain > 0.002) {
      const clothOsc = ctx.createOscillator();
      const clothGain = ctx.createGain();
      const clH = applyHumanize(params.clothFreqHz, params.clothGain);
      clothOsc.type = 'sine';
      clothOsc.frequency.setValueAtTime(clH.freqHz, now);
      clothGain.gain.setValueAtTime(Math.max(0.0001, clH.gain), now);
      clothGain.gain.exponentialRampToValueAtTime(0.0001, now + params.clothDecaySec);
      clothOsc.connect(clothGain).connect(voice.output);
      clothOsc.start(now);
      clothOsc.stop(now + params.clothDecaySec + 0.003);
      voice.sources.push(clothOsc);
      voice.nodes.push(clothOsc, clothGain);
    }

    // 4) Cast phenolic resin modal partials (2.0-5.2 kHz, ultra-short 2-9 ms decay)
    for (const mode of params.modes) {
      const mH = applyHumanize(mode.baseFreqHz, mode.gain);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(mH.freqHz, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(Math.max(0.0001, mH.gain), now + 0.0003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + mode.decaySec);
      osc.connect(g).connect(voice.output);
      osc.start(now);
      osc.stop(now + mode.decaySec + 0.002);
      voice.sources.push(osc);
      voice.nodes.push(osc, g);
    }

    this.finalizeVoice(voice);
  }

  public playCushionHit(impactSpeed: number): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!this.checkThrottle(nowMs, this.lastCushionMs, CUSHION_HIT_MIN_INTERVAL_MS)) return;
    this.lastCushionMs = nowMs;

    const params = mapCushionToParams(impactSpeed);
    if (params.masterGain <= 0.001) return;

    const bus = this.getReadyBus();
    if (!bus) return;

    const { ctx, master } = bus;
    const now = ctx.currentTime;
    const voice = this.allocateVoice(ctx, master, params.masterGain);

    // L77 natural gum rubber ceiling filter (cuts harsh treble > 2.6 kHz)
    const ceilingFilter = ctx.createBiquadFilter();
    ceilingFilter.type = 'lowpass';
    ceilingFilter.frequency.setValueAtTime(params.rubberCeilingHz, now);
    ceilingFilter.Q.value = 0.6;
    ceilingFilter.connect(voice.output);
    voice.nodes.push(ceilingFilter);

    // 1) Muted rubber-cloth slap (500-1600 Hz, 6-14 ms)
    const slapNoise = ctx.createBufferSource();
    slapNoise.buffer = this.getNoiseBuffer(ctx);
    const slapBpf = ctx.createBiquadFilter();
    const slapH = applyHumanize(params.slapCenterHz, params.slapGain);
    slapBpf.type = 'bandpass';
    slapBpf.frequency.setValueAtTime(slapH.freqHz, now);
    slapBpf.Q.value = 1.25;
    const slapGain = ctx.createGain();
    slapGain.gain.setValueAtTime(0.0001, now);
    slapGain.gain.linearRampToValueAtTime(Math.max(0.0001, slapH.gain), now + 0.0012);
    slapGain.gain.exponentialRampToValueAtTime(0.0001, now + params.slapDurationSec);
    slapNoise.connect(slapBpf).connect(slapGain).connect(ceilingFilter);
    slapNoise.start(now);
    slapNoise.stop(now + params.slapDurationSec + 0.004);
    voice.sources.push(slapNoise);
    voice.nodes.push(slapNoise, slapBpf, slapGain);

    // 2) Tight dense rubber compression thump (80-185 Hz, 28-48 ms, minimal pitch drop)
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const h1 = applyHumanize(params.toneFreqHz, params.toneGain);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(h1.freqHz, now);
    osc.frequency.exponentialRampToValueAtTime(params.toneEndFreqHz, now + params.toneDecaySec);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, h1.gain), now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + params.toneDecaySec);
    osc.connect(g).connect(ceilingFilter);
    osc.start(now);
    osc.stop(now + params.toneDecaySec + 0.005);
    voice.sources.push(osc);
    voice.nodes.push(osc, g);

    // 3) Short hardwood rail body knock (240-480 Hz, 16-28 ms)
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    const h2 = applyHumanize(params.bodyFreqHz, params.bodyGain);
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(h2.freqHz, now);
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(Math.max(0.0001, h2.gain), now + 0.0015);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + params.bodyDecaySec);
    bodyOsc.connect(bodyGain).connect(ceilingFilter);
    bodyOsc.start(now);
    bodyOsc.stop(now + params.bodyDecaySec + 0.005);
    voice.sources.push(bodyOsc);
    voice.nodes.push(bodyOsc, bodyGain);

    // Dull rubber wool-cloth lowpass puff
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const lpf = ctx.createBiquadFilter();
    const hn = applyHumanize(params.noiseLowpassHz, params.noiseGain);
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(hn.freqHz, now);
    lpf.Q.value = 0.7;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(Math.max(0.0001, hn.gain), now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + params.noiseDecaySec);
    noise.connect(lpf).connect(nGain).connect(ceilingFilter);
    noise.start(now);
    noise.stop(now + params.noiseDecaySec + 0.005);
    voice.sources.push(noise);
    voice.nodes.push(noise, lpf, nGain);

    this.finalizeVoice(voice);
  }

  public playPocketCapture(entrySpeed?: number): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!this.checkThrottle(nowMs, this.lastPocketMs, POCKET_CAPTURE_MIN_INTERVAL_MS)) return;
    this.lastPocketMs = nowMs;

    const params = mapPocketCaptureToParams(entrySpeed);
    const maxBounceGain = params.bounces.reduce((acc, b) => Math.max(acc, b.gain), 0);
    if (maxBounceGain <= 0.001 && params.rollGain <= 0.001) return;

    const bus = this.getReadyBus();
    if (!bus) return;

    const { ctx, master } = bus;
    const now = ctx.currentTime;
    const priorityGain = Math.min(0.28, Math.max(0.04, maxBounceGain * 1.16));
    const voice = this.allocateVoice(ctx, master, priorityGain);

    // 1-2 leather pocket collar bounces
    for (const bounce of params.bounces) {
      const t0 = now + bounce.delaySec;
      const h = applyHumanize(bounce.freqHz, bounce.gain);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(h.freqHz, t0);
      osc.frequency.exponentialRampToValueAtTime(bounce.endFreqHz, t0 + bounce.decaySec);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(Math.max(0.0001, h.gain), t0 + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + bounce.decaySec);
      osc.connect(g).connect(voice.output);
      osc.start(t0);
      osc.stop(t0 + bounce.decaySec + 0.006);
      voice.sources.push(osc);
      voice.nodes.push(osc, g);
    }

    // Rail roll: bandpass noise sweeping down in frequency (total event ~0.60s)
    const rollStart = now + params.rollDelaySec;
    const rollEnd = rollStart + params.rollDurationSec;
    const rollNoise = ctx.createBufferSource();
    rollNoise.buffer = this.getNoiseBuffer(ctx);
    const bpf = ctx.createBiquadFilter();
    const rH = applyHumanize(params.rollStartFreqHz, params.rollGain);
    bpf.type = 'bandpass';
    bpf.Q.value = params.rollQ;
    bpf.frequency.setValueAtTime(rH.freqHz, rollStart);
    bpf.frequency.exponentialRampToValueAtTime(params.rollEndFreqHz, rollEnd);
    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(0.0001, rollStart);
    rGain.gain.linearRampToValueAtTime(Math.max(0.0001, rH.gain), rollStart + 0.035);
    rGain.gain.exponentialRampToValueAtTime(0.0001, rollEnd);
    rollNoise.connect(bpf).connect(rGain).connect(voice.output);
    rollNoise.start(rollStart);
    rollNoise.stop(rollEnd + 0.01);
    voice.sources.push(rollNoise);
    voice.nodes.push(rollNoise, bpf, rGain);

    this.finalizeVoice(voice);
  }

  public playPocketRail(): void {
    const bus = this.getReadyBus();
    if (!bus) return;

    const { ctx, master } = bus;
    const now = ctx.currentTime;
    const voice = this.allocateVoice(ctx, master, 0.1);
    const h = applyHumanize(980, 0.09);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(h.freqHz, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.06);
    gain.gain.setValueAtTime(Math.max(0.0001, h.gain), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(gain).connect(voice.output);
    osc.start(now);
    osc.stop(now + 0.07);
    voice.sources.push(osc);
    voice.nodes.push(osc, gain);

    this.finalizeVoice(voice);
  }

  public playFrameWin(isConceded = false): void {
    const bus = this.getReadyBus();
    if (!bus) return;

    const { ctx, master } = bus;
    const now = ctx.currentTime;
    const voice = this.allocateVoice(ctx, master, 0.35);
    const notes = isConceded ? [440, 554.37] : [523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) {
      const start = now + i * 0.095;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.36);
      osc.connect(gain).connect(voice.output);
      osc.start(start);
      osc.stop(start + 0.38);
      voice.sources.push(osc);
      voice.nodes.push(osc, gain);
    }

    this.finalizeVoice(voice);
  }

  public playClockTick(urgent = false): void {
    const bus = this.getReadyBus();
    if (!bus) return;

    const { ctx, master } = bus;
    const now = ctx.currentTime;
    const voice = this.allocateVoice(ctx, master, urgent ? 0.11 : 0.075);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 1040 : 820, now);
    osc.frequency.exponentialRampToValueAtTime(urgent ? 720 : 580, now + 0.045);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(urgent ? 0.11 : 0.075, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(gain).connect(voice.output);
    osc.start(now);
    osc.stop(now + 0.06);
    voice.sources.push(osc);
    voice.nodes.push(osc, gain);

    this.finalizeVoice(voice);
  }

  public playFoulAlert(): void {
    const bus = this.getReadyBus();
    if (!bus) return;

    const { ctx, master } = bus;
    const now = ctx.currentTime;
    const voice = this.allocateVoice(ctx, master, 0.2);
    const freqs = [245, 185];
    for (let i = 0; i < freqs.length; i++) {
      const start = now + i * 0.105;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
      osc.connect(gain).connect(voice.output);
      osc.start(start);
      osc.stop(start + 0.12);
      voice.sources.push(osc);
      voice.nodes.push(osc, gain);
    }

    this.finalizeVoice(voice);
  }

  /**
   * Polite snooker tournament applause synthesized via staggered bandpass hand-clap impulses + soft room wash.
   */
  public playCrowdApplause(intensity = 0.7): void {
    const bus = this.getReadyBus();
    if (!bus) return;
    const params = mapCrowdApplauseParams(intensity);
    if (params.clapCount <= 0 || params.durationSec <= 0) return;

    const { ctx, master } = bus;
    const now = ctx.currentTime;
    const noiseBuf = this.getNoiseBuffer(ctx);
    const voice = this.allocateVoice(ctx, master, params.priorityGain);

    // Soft room wash bed for cohesive hall applause feel
    const wash = ctx.createBufferSource();
    wash.buffer = noiseBuf;
    const washBpf = ctx.createBiquadFilter();
    washBpf.type = 'bandpass';
    washBpf.frequency.setValueAtTime(1150, now);
    washBpf.Q.value = 0.75;
    const washGain = ctx.createGain();
    washGain.gain.setValueAtTime(0.0001, now);
    washGain.gain.linearRampToValueAtTime(params.washGain, now + 0.24);
    washGain.gain.setValueAtTime(params.washGain * 0.85, now + Math.max(0.3, params.durationSec * 0.55));
    washGain.gain.exponentialRampToValueAtTime(0.0001, now + params.durationSec);
    wash.connect(washBpf).connect(washGain).connect(voice.output);
    wash.start(now);
    wash.stop(now + params.durationSec + 0.02);
    voice.sources.push(wash);
    voice.nodes.push(wash, washBpf, washGain);

    // Staggered individual palm-clap micro-bursts (uses 1 voice record total)
    const maxOffset = Math.max(0.3, params.durationSec - 0.14);
    for (let i = 0; i < params.clapCount; i++) {
      // Natural cluster: denser during the middle of the applause swell
      const u = (i + Math.random() * 0.9) / params.clapCount;
      const offset = u * maxOffset;
      const t0 = now + offset;
      const envShape =
        offset < 0.22
          ? 0.45 + 0.55 * (offset / 0.22)
          : Math.max(0.18, 1 - (offset - 0.22) / Math.max(0.25, maxOffset - 0.22));
      const clapDur = 0.009 + Math.random() * 0.011;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.setValueAtTime(950 + Math.random() * 2200, t0);
      bpf.Q.value = 1.2 + Math.random() * 1.1;
      const g = ctx.createGain();
      const peak = Math.max(0.0001, params.clapGain * envShape * (0.65 + Math.random() * 0.55));
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.0018);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + clapDur);
      src.connect(bpf).connect(g).connect(voice.output);
      src.start(t0, Math.random() * 0.8);
      src.stop(t0 + clapDur + 0.004);
      voice.sources.push(src);
      voice.nodes.push(src, bpf, g);
    }

    this.finalizeVoice(voice);
  }

  /**
   * Subtle crowd "ooh" / disappointed gasp when an object ball narrowly misses a pocket.
   * Built with downward-gliding vowel formants over filtered noise (no robotic oscillator buzz).
   */
  public playCrowdOoh(intensity = 0.7): void {
    const bus = this.getReadyBus();
    if (!bus) return;
    const params = mapCrowdOohParams(intensity);
    if (params.durationSec <= 0 || params.formantGain <= 0) return;

    const { ctx, master } = bus;
    const now = ctx.currentTime;
    const noiseBuf = this.getNoiseBuffer(ctx);
    const voice = this.allocateVoice(ctx, master, params.priorityGain);
    const total = params.durationSec;

    const formants = [
      { startHz: 425, endHz: 310, q: 4.4, gain: params.formantGain * 0.95, delay: 0 },
      { startHz: 860, endHz: 615, q: 5.0, gain: params.formantGain * 0.62, delay: 0.02 },
      { startHz: 215, endHz: 170, q: 2.8, gain: params.formantGain * 0.52, delay: 0.01 },
      { startHz: 2250, endHz: 1720, q: 2.2, gain: params.airGain, delay: 0.03 },
    ];

    for (const f of formants) {
      const t0 = now + f.delay;
      const tPeak = t0 + params.attackSec;
      const tHold = tPeak + params.holdSec;
      const tEnd = now + total;

      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.Q.value = f.q;
      const jitterFreq = 1 + (Math.random() * 2 - 1) * 0.03;
      bpf.frequency.setValueAtTime(f.startHz * jitterFreq, t0);
      bpf.frequency.exponentialRampToValueAtTime(f.endHz * jitterFreq, tEnd);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(Math.max(0.0001, f.gain), tPeak);
      g.gain.setValueAtTime(Math.max(0.0001, f.gain * 0.88), tHold);
      g.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      src.connect(bpf).connect(g).connect(voice.output);
      src.start(t0, Math.random() * 0.5);
      src.stop(tEnd + 0.02);
      voice.sources.push(src);
      voice.nodes.push(src, bpf, g);
    }

    this.finalizeVoice(voice);
  }
}
