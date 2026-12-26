import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ACTIVE_VOICES,
  FREQ_JITTER_RATIO,
  GAIN_JITTER_RATIO,
  DEFAULT_MASTER_VOLUME,
  MASTER_BASE_GAIN,
  MASTER_VOLUME_STORAGE_KEY,
  applyHumanize,
  mapImpactToParams,
  mapCushionToParams,
  mapCueStrikeToParams,
  mapPocketCaptureToParams,
  mapCrowdApplauseParams,
  mapCrowdOohParams,
  sanitizeMasterVolume,
  loadStoredMasterVolume,
  saveStoredMasterVolume,
  selectVoiceToSteal,
  selectSampleVariantIndex,
  computeSampleVariation,
  SnookerAudioEngine,
} from './snookerAudio';

test('mapImpactToParams is monotonic in gain & brightness and respects broadcast-TV phenolic bounds', () => {
  const speeds = [0, 0.5, 2, 5, 10, 14, 18, 30];
  let prevGain = -Infinity;
  let prevBrightness = -Infinity;

  for (const s of speeds) {
    const p = mapImpactToParams(s);
    assert.ok(p.masterGain >= prevGain, `gain decreased at speed=${s}`);
    assert.ok(p.brightness >= prevBrightness, `brightness decreased at speed=${s}`);
    prevGain = p.masterGain;
    prevBrightness = p.brightness;

    // Shaped Hertzian contact pulse 0.3-0.6 ms, bandpass 2.2-6.5 kHz
    assert.ok(p.transientDurationSec >= 0.0003 && p.transientDurationSec <= 0.0006);
    assert.ok(p.transientBandpassHz >= 2200 && p.transientBandpassHz <= 6500);
    assert.ok(p.transientPlaybackRate >= 0.8 && p.transientPlaybackRate <= 1.35);
    // Subtle hard core 420-780 Hz, decay 4-10 ms
    assert.ok(p.thudFreqHz >= 420 && p.thudFreqHz <= 780);
    assert.ok(p.thudDecaySec >= 0.004 && p.thudDecaySec <= 0.01);
    assert.ok(p.clothFreqHz >= 90 && p.clothFreqHz <= 180);
    assert.ok(p.clothGain <= p.masterGain * 0.12, 'cloth shadow must stay faint');
    // Cast phenolic modal partials 2.0-5.2 kHz, ultra-short 2-9 ms decay
    assert.equal(p.modes.length, 4);
    for (const m of p.modes) {
      assert.ok(m.baseFreqHz >= 2000 && m.baseFreqHz <= 5200, `mode freq out of range: ${m.baseFreqHz}`);
      assert.ok(m.decaySec >= 0.002 && m.decaySec <= 0.009, `mode decay out of range: ${m.decaySec}`);
      assert.ok(Number.isFinite(m.gain) && m.gain >= 0);
    }
  }

  const soft = mapImpactToParams(1.5);
  const hard = mapImpactToParams(18);
  assert.ok(hard.transientDurationSec < soft.transientDurationSec, 'harder impact must compress Hertzian pulse');
  assert.ok(hard.modes[3].gain / hard.modes[0].gain > soft.modes[3].gain / soft.modes[0].gain);
});

test('pure parameter mappers handle extreme inputs safely (0, negative, huge, NaN, Infinity)', () => {
  const extremes = [0, -1, -999, NaN, Infinity, -Infinity, 1e9];
  for (const x of extremes) {
    const ball = mapImpactToParams(x);
    assert.ok(Number.isFinite(ball.masterGain) && ball.masterGain >= 0 && ball.masterGain <= 0.78);
    assert.ok(Number.isFinite(ball.brightness) && ball.brightness >= 0 && ball.brightness <= 1);
    for (const m of ball.modes) {
      assert.ok(Number.isFinite(m.gain) && m.gain >= 0);
    }

    const cush = mapCushionToParams(x);
    assert.ok(Number.isFinite(cush.masterGain) && cush.masterGain >= 0 && cush.masterGain <= 0.38);
    assert.ok(cush.slapCenterHz >= 500 && cush.slapCenterHz <= 1600);
    assert.ok(cush.slapDurationSec >= 0.006 && cush.slapDurationSec <= 0.014);
    assert.ok(cush.toneFreqHz >= 80 && cush.toneFreqHz <= 185);
    assert.ok(cush.toneDecaySec >= 0.028 && cush.toneDecaySec <= 0.048);
    assert.ok(cush.toneEndFreqHz >= cush.toneFreqHz * 0.72, 'pitch drop must stay shallow to avoid drum boom');
    assert.ok(cush.bodyFreqHz >= 240 && cush.bodyFreqHz <= 480);
    assert.ok(cush.bodyDecaySec >= 0.016 && cush.bodyDecaySec <= 0.028);
    assert.ok(cush.rubberCeilingHz >= 1800 && cush.rubberCeilingHz <= 2600);

    const cue = mapCueStrikeToParams(x);
    assert.ok(Number.isFinite(cue.masterGain) && cue.masterGain >= 0 && cue.masterGain <= 0.44);
    assert.ok(cue.tipFreqHz >= 900 && cue.tipFreqHz <= 1800);
  }

  for (const zeroish of [0, -5, NaN]) {
    assert.equal(mapImpactToParams(zeroish).masterGain, 0);
    assert.equal(mapCushionToParams(zeroish).masterGain, 0);
    assert.equal(mapCueStrikeToParams(zeroish).masterGain, 0);
  }

  assert.ok(mapCushionToParams(0.5).masterGain < 0.01);
});

test('mapCushionToParams and mapCueStrikeToParams are monotonic', () => {
  let prevCG = -Infinity;
  let prevCB = -Infinity;
  for (const s of [0, 0.3, 1, 4, 8, 12, 16, 25]) {
    const c = mapCushionToParams(s);
    assert.ok(c.masterGain >= prevCG);
    assert.ok(c.brightness >= prevCB);
    prevCG = c.masterGain;
    prevCB = c.brightness;
  }

  let prevQG = -Infinity;
  let prevQB = -Infinity;
  for (const p of [0, 0.1, 0.25, 0.5, 0.75, 1, 2]) {
    const q = mapCueStrikeToParams(p);
    assert.ok(q.masterGain >= prevQG);
    assert.ok(q.brightness >= prevQB);
    prevQG = q.masterGain;
    prevQB = q.brightness;
  }
});

test('mapPocketCaptureToParams produces 1-2 collar bounces and 0.4-0.8s total roll duration', () => {
  const p = mapPocketCaptureToParams();
  assert.ok(p.bounces.length >= 1 && p.bounces.length <= 2);
  const totalDur = p.rollDelaySec + p.rollDurationSec;
  assert.ok(totalDur >= 0.4 && totalDur <= 0.8, `totalDur=${totalDur}`);
  assert.ok(p.rollEndFreqHz < p.rollStartFreqHz, 'bandpass must sweep down');
});

test('applyHumanize stays strictly within ±3% freq and ±10% gain', () => {
  const low = applyHumanize(2000, 0.4, 0, 0);
  const high = applyHumanize(2000, 0.4, 1, 1);
  assert.ok(Math.abs(low.freqHz - 2000 * (1 - FREQ_JITTER_RATIO)) < 1e-6);
  assert.ok(Math.abs(high.freqHz - 2000 * (1 + FREQ_JITTER_RATIO)) < 1e-6);
  assert.ok(Math.abs(low.gain - 0.4 * (1 - GAIN_JITTER_RATIO)) < 1e-6);
  assert.ok(Math.abs(high.gain - 0.4 * (1 + GAIN_JITTER_RATIO)) < 1e-6);
});

test('voice pool stealing caps concurrency at MAX_ACTIVE_VOICES (quietest, then oldest)', () => {
  assert.equal(MAX_ACTIVE_VOICES, 12);
  assert.equal(selectVoiceToSteal([{ id: 1, priorityGain: 0.2, startedAtMs: 10 }], 12), null);

  const voices = Array.from({ length: 12 }, (_, idx) => ({
    id: idx + 1,
    priorityGain: idx === 5 || idx === 8 ? 0.05 : 0.3,
    startedAtMs: idx === 5 ? 100 : idx === 8 ? 200 : 100 + idx,
  }));
  assert.equal(selectVoiceToSteal(voices, 12), 6);
});

test('sample variant selection avoids repeating last index and handles extremes', () => {
  assert.equal(selectSampleVariantIndex(0, -1), -1);
  assert.equal(selectSampleVariantIndex(1, 0), 0);
  assert.equal(selectSampleVariantIndex(2, 0, 0.1), 1);
  assert.equal(selectSampleVariantIndex(2, 1, 0.9), 0);
  assert.equal(selectSampleVariantIndex(3, 1, 0.35), 2);

  const v1 = computeSampleVariation(0, 0);
  assert.ok(v1.rate >= 0.96 && v1.rate <= 1.04);
  assert.ok(v1.gainMultiplier >= 0.92 && v1.gainMultiplier <= 1.08);
});

test('SnookerAudioEngine caps active voices at 12 and disconnects nodes on mute/teardown/end', () => {
  let disconnects = 0;
  let stops = 0;
  const fakeParam = () => ({
    value: 0,
    setValueAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
    cancelScheduledValues: () => {},
  });
  const fakeNode = () => ({
    connect(dest: unknown) {
      return dest;
    },
    disconnect() {
      disconnects += 1;
    },
  });
  const fakeSource = () => {
    const src = {
      ...fakeNode(),
      buffer: null,
      frequency: fakeParam(),
      type: 'sine',
      onended: null as null | (() => void),
      start: () => {},
      stop: () => {
        stops += 1;
      },
    };
    return src;
  };
  const fakeCtx = {
    sampleRate: 44100,
    currentTime: 0,
    state: 'running',
    destination: {},
    createGain: () => ({ ...fakeNode(), gain: fakeParam() }),
    createDynamicsCompressor: () => ({
      ...fakeNode(),
      threshold: fakeParam(),
      knee: fakeParam(),
      ratio: fakeParam(),
      attack: fakeParam(),
      release: fakeParam(),
    }),
    createWaveShaper: () => ({ ...fakeNode(), curve: null, oversample: '2x' }),
    createBiquadFilter: () => ({ ...fakeNode(), type: 'lowpass', frequency: fakeParam(), Q: fakeParam() }),
    createOscillator: fakeSource,
    createBufferSource: fakeSource,
    createBuffer: (_ch: number, len: number) => ({
      sampleRate: 44100,
      getChannelData: () => new Float32Array(len),
    }),
  } as unknown as BaseAudioContext;

  const engine = new SnookerAudioEngine();
  engine.attachContext(fakeCtx);

  for (let i = 0; i < 20; i++) {
    engine.playCueStrike(0.5 + (i % 5) * 0.1);
    assert.ok(engine.getActiveVoiceCount() <= MAX_ACTIVE_VOICES);
  }
  assert.equal(engine.getActiveVoiceCount(), MAX_ACTIVE_VOICES);
  assert.ok(stops > 0, 'stolen voices must stop their sources');
  assert.ok(disconnects > 0, 'stolen voices must disconnect their nodes');

  engine.setMuted(true);
  assert.equal(engine.isMuted(), true);
  const countBeforeMuted = engine.getActiveVoiceCount();
  engine.playCueStrike(1);
  engine.playPocketCapture();
  assert.equal(engine.getActiveVoiceCount(), countBeforeMuted);
});

test('mapPocketCaptureToParams supports optional entrySpeed (default, monotonic, extremes)', () => {
  const def = mapPocketCaptureToParams();
  assert.equal(def.bounces.length, 2);
  assert.equal(def.bounces[0].gain, 0.24);
  assert.equal(def.bounces[1].gain, 0.145);
  assert.equal(def.rollGain, 0.14);

  assert.deepEqual(mapPocketCaptureToParams(undefined), def);

  const speeds = [0, 1, 3, 6, 10, 14, 24];
  let prevB0 = -Infinity;
  let prevB1 = -Infinity;
  let prevRoll = -Infinity;
  let prevFreq = -Infinity;
  for (const s of speeds) {
    const p = mapPocketCaptureToParams(s);
    assert.ok(p.bounces[0].gain >= prevB0 && p.bounces[0].gain <= def.bounces[0].gain);
    assert.ok(p.bounces[1].gain >= prevB1 && p.bounces[1].gain <= def.bounces[1].gain);
    assert.ok(p.rollGain >= prevRoll && p.rollGain <= def.rollGain);
    assert.ok(p.bounces[0].freqHz >= prevFreq && p.bounces[0].freqHz <= def.bounces[0].freqHz);
    prevB0 = p.bounces[0].gain;
    prevB1 = p.bounces[1].gain;
    prevRoll = p.rollGain;
    prevFreq = p.bounces[0].freqHz;
  }

  const slow = mapPocketCaptureToParams(2.5);
  const fast = mapPocketCaptureToParams(14);
  assert.ok(fast.bounces[0].gain > slow.bounces[0].gain);
  assert.ok(fast.rollGain > slow.rollGain);
  assert.ok(fast.bounces[0].freqHz > slow.bounces[0].freqHz);

  for (const zeroish of [0, -1, -999, NaN, Infinity, -Infinity]) {
    const z = mapPocketCaptureToParams(zeroish);
    assert.equal(z.bounces[0].gain, 0);
    assert.equal(z.bounces[1].gain, 0);
    assert.equal(z.rollGain, 0);
  }
  const huge = mapPocketCaptureToParams(1e9);
  assert.equal(huge.bounces[0].gain, def.bounces[0].gain);
  assert.equal(huge.rollGain, def.rollGain);
});

test('master volume sanitizes invalid values, persists safely, and respects mute', () => {
  assert.equal(DEFAULT_MASTER_VOLUME, 1.0);
  assert.ok(MASTER_BASE_GAIN > 1.1 && MASTER_BASE_GAIN < 1.2);
  assert.equal(sanitizeMasterVolume(0.5), 0.5);
  assert.equal(sanitizeMasterVolume(-0.2), 0);
  assert.equal(sanitizeMasterVolume(2.5), 1);
  assert.equal(sanitizeMasterVolume(NaN), DEFAULT_MASTER_VOLUME);
  assert.equal(sanitizeMasterVolume(Infinity), DEFAULT_MASTER_VOLUME);

  const origWindow = (globalThis as { window?: unknown }).window;
  try {
    const store = new Map<string, string>();
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    };
    saveStoredMasterVolume(0.65);
    assert.equal(store.get(MASTER_VOLUME_STORAGE_KEY), '0.65');
    assert.equal(loadStoredMasterVolume(), 0.65);

    store.set(MASTER_VOLUME_STORAGE_KEY, 'not-a-number');
    assert.equal(loadStoredMasterVolume(), DEFAULT_MASTER_VOLUME);

    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
    };
    assert.equal(loadStoredMasterVolume(), DEFAULT_MASTER_VOLUME);
    saveStoredMasterVolume(0.3);

    const gainValues: number[] = [];
    const fakeParam = () => ({
      value: 0,
      setValueAtTime: (v: number) => {
        gainValues.push(v);
      },
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
      cancelScheduledValues: () => {},
    });
    const fakeNode = () => ({ connect: (d: unknown) => d, disconnect: () => {} });
    const fakeCtx = {
      sampleRate: 44100,
      currentTime: 0,
      state: 'running',
      destination: {},
      createGain: () => ({ ...fakeNode(), gain: fakeParam() }),
      createDynamicsCompressor: () => ({
        ...fakeNode(),
        threshold: fakeParam(),
        knee: fakeParam(),
        ratio: fakeParam(),
        attack: fakeParam(),
        release: fakeParam(),
      }),
      createWaveShaper: () => ({ ...fakeNode(), curve: null, oversample: '2x' }),
    } as unknown as BaseAudioContext;

    const engine = new SnookerAudioEngine();
    engine.attachContext(fakeCtx);
    engine.setMasterVolume(0.5, false);
    assert.equal(engine.getMasterVolume(), 0.5);
    assert.ok(Math.abs(gainValues[gainValues.length - 1] - 0.5 * MASTER_BASE_GAIN) < 1e-6);

    engine.setMuted(true);
    assert.equal(gainValues[gainValues.length - 1], 0);
    engine.setMasterVolume(0.8, false);
    assert.equal(engine.getMasterVolume(), 0.8);
    assert.equal(gainValues[gainValues.length - 1], 0);

    engine.setMuted(false);
    assert.ok(Math.abs(gainValues[gainValues.length - 1] - 0.8 * MASTER_BASE_GAIN) < 1e-6);
  } finally {
    (globalThis as { window?: unknown }).window = origWindow;
  }
});

test('mapCrowdApplauseParams and mapCrowdOohParams scale safely across valid and extreme inputs', () => {
  const zeroA = mapCrowdApplauseParams(0);
  assert.equal(zeroA.clapCount, 0);
  assert.equal(zeroA.durationSec, 0);
  const softA = mapCrowdApplauseParams(0.4);
  const loudA = mapCrowdApplauseParams(1.0);
  assert.ok(loudA.durationSec > softA.durationSec);
  assert.ok(loudA.clapCount > softA.clapCount);
  assert.ok(loudA.clapGain > softA.clapGain);
  assert.ok(mapCrowdApplauseParams(NaN).clapCount > 0);
  assert.equal(mapCrowdApplauseParams(-5).clapCount, 0);

  const zeroO = mapCrowdOohParams(0);
  assert.equal(zeroO.durationSec, 0);
  assert.equal(zeroO.formantGain, 0);
  const softO = mapCrowdOohParams(0.4);
  const loudO = mapCrowdOohParams(1.0);
  assert.ok(loudO.durationSec > softO.durationSec);
  assert.ok(loudO.formantGain > softO.formantGain);
  assert.ok(mapCrowdOohParams(NaN).durationSec > 0);
  assert.equal(mapCrowdOohParams(-2).durationSec, 0);
});
