import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSpectatorShotBuffer,
  extractNewSoundEvents,
  pushBallTickToBuffer,
  sampleInterpolatedBalls,
} from './multiplayerRoom';

test('SpectatorShotBuffer ignores stale shotIds and out-of-order seq numbers', () => {
  const buf = createSpectatorShotBuffer('shot_2', 1000);

  assert.equal(
    pushBallTickToBuffer(
      buf,
      { seq: 1, shotId: 'shot_1', t: 0.03, balls: [] },
      1030,
    ),
    false,
  );
  assert.equal(
    pushBallTickToBuffer(
      buf,
      { seq: 2, shotId: 'shot_2', t: 0.06, balls: [{ id: 'cue', x: 1, y: 0.1476, z: 0, vx: 2, vz: 0, pocketedId: null, pocketStage: 'on_table' }] },
      1060,
    ),
    true,
  );
  // Out-of-order older seq=1 must be dropped
  assert.equal(
    pushBallTickToBuffer(
      buf,
      { seq: 1, shotId: 'shot_2', t: 0.03, balls: [] },
      1070,
    ),
    false,
  );
  assert.equal(buf.ticks.length, 1);
});

test('sampleInterpolatedBalls interpolates between ticks and caps extrapolation at 100ms', () => {
  const buf = createSpectatorShotBuffer('shot_1', 1000);
  pushBallTickToBuffer(
    buf,
    {
      seq: 1,
      shotId: 'shot_1',
      t: 0,
      balls: [{ id: 'cue', x: 0, y: 0.1476, z: 0, vx: 10, vz: 0, pocketedId: null, pocketStage: 'on_table' }],
    },
    1000,
  );
  pushBallTickToBuffer(
    buf,
    {
      seq: 2,
      shotId: 'shot_1',
      t: 0.1,
      balls: [{ id: 'cue', x: 1.0, y: 0.1476, z: 0, vx: 10, vz: 0, pocketedId: null, pocketStage: 'on_table' }],
    },
    1100,
  );

  // At nowMs = 1130 with 80ms delay -> targetSimTime = 0.05 -> midpoint x = 0.5
  const mid = sampleInterpolatedBalls(buf, 1130, 80, 100);
  assert.ok(mid);
  assert.ok(Math.abs(mid.get('cue')!.x - 0.5) < 1e-6);

  // At nowMs = 1380 with 80ms delay -> targetSimTime = 0.30 (200ms past latest 0.10)
  // Extrapolation must cap at 100ms (0.1s * 10 = +1.0 => x = 2.0, not 3.0)
  const ext = sampleInterpolatedBalls(buf, 1380, 80, 100);
  assert.ok(ext);
  assert.ok(Math.abs(ext.get('cue')!.x - 2.0) < 1e-6);
});

test('extractNewSoundEvents deduplicates repeated sound events by seq', () => {
  const buf = createSpectatorShotBuffer('shot_1', 1000);
  const ev1 = { seq: 1, shotId: 'shot_1', type: 'hit' as const, ballIds: ['cue', 'red_1'], intensity: 4, t: 0.1 };
  const ev2 = { seq: 2, shotId: 'shot_1', type: 'pot' as const, ballIds: ['red_1'], intensity: 1, t: 0.4 };

  const batch1 = extractNewSoundEvents(buf, [ev2, ev1]);
  assert.deepEqual(batch1.map((e) => e.seq), [1, 2]);

  // Repeated events attached to subsequent ticks must be deduplicated
  const batch2 = extractNewSoundEvents(buf, [ev1, ev2]);
  assert.equal(batch2.length, 0);
});
