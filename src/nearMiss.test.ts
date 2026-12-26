import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNearMissTracker,
  resetNearMissTracker,
  updateNearMissTracker,
  shouldTriggerCrowdOoh,
} from './nearMiss';

const POCKETS = [
  { id: 'top-left', x: -5.2, z: -10.2, radius: 0.28 },
  { id: 'mid-right', x: 5.22, z: 0, radius: 0.265 },
];
const BALL_RADIUS = 0.1476;

test('nearMiss triggers crowd ooh when moving object ball grazes pocket jaw and misses', () => {
  const tracker = createNearMissTracker();
  updateNearMissTracker(
    tracker,
    [{ id: 'red_1', x: -4.82, z: -9.85, vx: -1.5, vz: -1.2 }],
    POCKETS,
    BALL_RADIUS,
  );
  const res = shouldTriggerCrowdOoh(tracker, {
    eventType: 'miss',
    pocketedCount: 0,
    firstContactBallId: 'red_1',
    cueScratched: false,
    ballRadius: BALL_RADIUS,
    pockets: POCKETS,
  });
  assert.equal(res.trigger, true);
  assert.ok(res.intensity >= 0.45 && res.intensity <= 1.0);
});

test('nearMiss ignores stationary balls, cue ball, pots, scratches, no-contact fouls, and frame_over', () => {
  const tracker = createNearMissTracker();
  // Stationary ball sitting right next to pocket must NOT trigger
  updateNearMissTracker(
    tracker,
    [{ id: 'red_1', x: -4.85, z: -9.88, vx: 0, vz: 0 }],
    POCKETS,
    BALL_RADIUS,
  );
  assert.equal(tracker.closestBallId, null);

  // Cue ball grazing pocket must NOT trigger
  updateNearMissTracker(
    tracker,
    [{ id: 'cue', x: -4.85, z: -9.88, vx: -2, vz: -2 }],
    POCKETS,
    BALL_RADIUS,
  );
  assert.equal(tracker.closestBallId, null);

  // Valid moving near miss, suppressed under pot / scratch / frame_over / no-contact
  updateNearMissTracker(
    tracker,
    [{ id: 'blue', x: 4.8, z: 0.05, vx: 2.0, vz: 0.2 }],
    POCKETS,
    BALL_RADIUS,
  );
  assert.equal(
    shouldTriggerCrowdOoh(tracker, {
      eventType: 'miss',
      pocketedCount: 1,
      firstContactBallId: 'blue',
      cueScratched: false,
      ballRadius: BALL_RADIUS,
      pockets: POCKETS,
    }).trigger,
    false,
  );
  assert.equal(
    shouldTriggerCrowdOoh(tracker, {
      eventType: 'miss',
      pocketedCount: 0,
      firstContactBallId: 'blue',
      cueScratched: true,
      ballRadius: BALL_RADIUS,
      pockets: POCKETS,
    }).trigger,
    false,
  );
  assert.equal(
    shouldTriggerCrowdOoh(tracker, {
      eventType: 'frame_over',
      pocketedCount: 0,
      firstContactBallId: 'blue',
      cueScratched: false,
      ballRadius: BALL_RADIUS,
      pockets: POCKETS,
    }).trigger,
    false,
  );
  assert.equal(
    shouldTriggerCrowdOoh(tracker, {
      eventType: 'miss',
      pocketedCount: 0,
      firstContactBallId: null,
      cueScratched: false,
      ballRadius: BALL_RADIUS,
      pockets: POCKETS,
    }).trigger,
    false,
  );

  resetNearMissTracker(tracker);
  assert.equal(tracker.closestBallId, null);
  assert.equal(tracker.closestDist, Infinity);
});
