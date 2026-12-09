import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getFullscreenButtonState,
  getPortraitGuardCopy,
  isCompactLandscapeViewport,
  shouldShowLandscapeRotateGuard,
} from './orientationGuard';
import {
  computeOverheadCameraPose,
  computePlayCameraPose,
  computeTitleShowcaseFraming,
  areAllCornersInView,
} from './snookerMath';

test('shouldShowLandscapeRotateGuard triggers only for portrait coarse-pointer devices', () => {
  // Mobile portrait touch device -> must show rotate guard
  assert.equal(
    shouldShowLandscapeRotateGuard({ width: 390, height: 844, isCoarsePointer: true }),
    true,
  );
  assert.equal(
    shouldShowLandscapeRotateGuard({ width: 412, height: 915, isCoarsePointer: true }),
    true,
  );

  // Mobile landscape touch device -> guard stays hidden
  assert.equal(
    shouldShowLandscapeRotateGuard({ width: 844, height: 390, isCoarsePointer: true }),
    false,
  );
  assert.equal(
    shouldShowLandscapeRotateGuard({ width: 915, height: 412, isCoarsePointer: true }),
    false,
  );

  // Desktop fine-pointer (even in tall narrow window) -> never blocks desktop
  assert.equal(
    shouldShowLandscapeRotateGuard({ width: 390, height: 844, isCoarsePointer: false }),
    false,
  );
  assert.equal(
    shouldShowLandscapeRotateGuard({ width: 1440, height: 900, isCoarsePointer: false }),
    false,
  );

  // Invalid dimensions fail safe (hidden)
  assert.equal(
    shouldShowLandscapeRotateGuard({ width: 0, height: 0, isCoarsePointer: true }),
    false,
  );
});

test('isCompactLandscapeViewport matches handheld landscape viewports and excludes desktop/portrait', () => {
  assert.equal(isCompactLandscapeViewport(844, 390), true);
  assert.equal(isCompactLandscapeViewport(915, 412), true);
  assert.equal(isCompactLandscapeViewport(667, 375), true);
  assert.equal(isCompactLandscapeViewport(1440, 900), false);
  assert.equal(isCompactLandscapeViewport(390, 844), false);
});

test('getFullscreenButtonState and getPortraitGuardCopy provide clear Thai labels', () => {
  const enterState = getFullscreenButtonState(false);
  assert.equal(enterState.isFullscreen, false);
  assert.equal(enterState.label, 'เต็มจอ');

  const exitState = getFullscreenButtonState(true);
  assert.equal(exitState.isFullscreen, true);
  assert.equal(exitState.label, 'ออกเต็มจอ');

  const initialGuard = getPortraitGuardCopy(false);
  assert.match(initialGuard.headline, /แนวนอน/);
  assert.match(initialGuard.actionLabel, /เต็มจอแนวนอน/);

  const fallbackGuard = getPortraitGuardCopy(true);
  assert.match(fallbackGuard.fallbackHint, /หมุนจอ|แนวนอน/);
});

test('20:9 mobile landscape camera poses frame cue ball, title showcase, and overhead pockets cleanly', () => {
  const aspects = [844 / 390, 915 / 412];
  for (const aspect of aspects) {
    const playPose = computePlayCameraPose({ x: 0.45, z: 6.52 }, Math.PI, false, aspect);
    assert.ok(playPose.position.z > 6.52, 'play pose sits behind cue ball');
    assert.ok(playPose.position.y > 1.2, 'play pose stays comfortably above cushion height');

    const titleShowcase = computeTitleShowcaseFraming(aspect, true);
    assert.ok(titleShowcase.position.x < -4, 'title showcase offsets table right of left setup column');
    assert.ok(titleShowcase.position.y >= 2.6, 'title showcase maintains clear elevated angle');

    const overhead = computeOverheadCameraPose(aspect, 40);
    assert.equal(areAllCornersInView(overhead, aspect, 40), true);
  }
});
