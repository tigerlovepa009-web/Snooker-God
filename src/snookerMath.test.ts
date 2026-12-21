import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SNOOKER_TABLE_SPEC,
  BALL_RADIUS,
  YELLOW_IN_POCKET,
  getStandardSnookerBallPlacements,
  computeResponsiveFraming,
  areAllCornersInView,
  computeShotSpeed,
  computeAimPreview,
  stepTablePhysics,
  computePlayCameraPose,
  computeCutAngleCameraPose,
  PLAY_CAMERA_PITCH,
  PLAY_CAMERA_ZOOM,
  clampPlayPitch,
  clampPlayZoom,
  computeCushionRestitution,
  WPBSA_STANDARDS,
  WORLD_UNITS_PER_METER,
  POST_SHOT_CAMERA_CONFIG,
  createInitialPostShotCameraState,
  onShotFiredCameraState,
  computeOverheadCameraPose,
  computePocketCameraPose,
  detectPocketApproach,
  stepPostShotCameraState,
  applyCueSpin,
  computeBallAngularVelocity,
  clampCueBallInDZone,
  getSnookerBallPointValue,
  getSnookerBallLabel,
  createInitialScoreState,
  applyPocketedBallScore,
  AIM_TUNING,
  computeAimDeltaAngle,
  computePitchDelta,
  computeZoomDelta,
  computeArrowAimStep,
  clampRayToTableBed,
  AIM_GUIDE_DISTANCE,
  computeAimGuideVisibility,
  computeCueSpinFromOffset,
  computeCueSpinFromDelta,
  formatCueSpinLabel,
  getPlayFramePlacements,
  resolveColourRespotPosition,
  respotColourBallsInOrder,
  createInitialSnookerFrameState,
  evaluateSnookerShotOutcome,
  computeRemainingPointsOnTable,
  getFreeBallPointValue,
  isCueBallSnookered,
  detectTouchingBalls,
  evaluateAimTargetValidity,
  type PhysicsBall,
  type PhysicsCallbacks,
} from './snookerMath';

test('table dimensions and bed height match specification', () => {
  assert.equal(SNOOKER_TABLE_SPEC.bedWidth, 10);
  assert.equal(SNOOKER_TABLE_SPEC.bedLength, 20);
  assert.equal(SNOOKER_TABLE_SPEC.bedTopY, 0);
  assert.equal(SNOOKER_TABLE_SPEC.cushionHeight, 0.218);
  assert.equal(SNOOKER_TABLE_SPEC.railTopY, 0.235);
  const ballDiameter = BALL_RADIUS * 2;
  assert.ok(
    Math.abs(ballDiameter - 0.29528) < 0.001,
    'ball diameter must match WPBSA 52.5mm relative to 1778mm bed width',
  );
  assert.ok(
    SNOOKER_TABLE_SPEC.cushionHeight <= ballDiameter * 0.76 &&
      SNOOKER_TABLE_SPEC.cushionHeight >= ballDiameter * 0.68,
    'cushion height must sit in international snooker range (~72-76% of 52.5mm ball diameter)',
  );
  assert.ok(
    SNOOKER_TABLE_SPEC.railTopY < ballDiameter * 0.82,
    'wooden rail top must sit clearly below snooker ball apex',
  );
  assert.equal(SNOOKER_TABLE_SPEC.pockets.length, 6);
  for (const p of SNOOKER_TABLE_SPEC.pockets) {
    assert.ok(p.radius <= 0.285, `pocket ${p.id} should match tight tournament snooker size`);
  }
});

test('baulk line, D-zone, and all 6 spot marks match standard coordinates', () => {
  assert.equal(SNOOKER_TABLE_SPEC.baulkZ, 5.87);
  assert.equal(SNOOKER_TABLE_SPEC.dRadius, 1.642);

  const { yellow, green, brown, blue, pink, black } = SNOOKER_TABLE_SPEC.spots;
  assert.deepEqual(yellow, { x: 1.642, y: 0.005, z: 5.87 });
  assert.deepEqual(green, { x: -1.642, y: 0.005, z: 5.87 });
  assert.deepEqual(brown, { x: 0, y: 0.005, z: 5.87 });
  assert.deepEqual(blue, { x: 0, y: 0.005, z: 0 });
  assert.deepEqual(pink, { x: 0, y: 0.005, z: -5 });
  assert.deepEqual(black, { x: 0, y: 0.005, z: -8.184 });
});

test('standard snooker ball placements place all 22 balls on official spots without overlaps', () => {
  const balls = getStandardSnookerBallPlacements();
  assert.equal(balls.length, 22);

  const reds = balls.filter((b) => b.id.startsWith('red_'));
  assert.equal(reds.length, 15);

  const cue = balls.find((b) => b.id === 'cue');
  assert.ok(cue, 'cue ball must exist');
  assert.ok(cue.z >= SNOOKER_TABLE_SPEC.baulkZ, 'cue ball must be in baulk (>= baulkZ)');
  const distFromBrown = Math.hypot(cue.x, cue.z - SNOOKER_TABLE_SPEC.baulkZ);
  assert.ok(distFromBrown <= SNOOKER_TABLE_SPEC.dRadius, 'cue ball must be inside D-zone');

  const yellow = balls.find((b) => b.id === 'yellow');
  assert.ok(yellow, 'yellow ball must exist');
  assert.equal(yellow.x, YELLOW_IN_POCKET.x);
  assert.equal(yellow.y, YELLOW_IN_POCKET.y);
  assert.equal(yellow.z, YELLOW_IN_POCKET.z);
  const bottomRightPocket = SNOOKER_TABLE_SPEC.pockets.find((p) => p.id === 'bottom-right');
  assert.ok(bottomRightPocket, 'bottom-right pocket must exist');
  assert.ok(
    yellow.z < bottomRightPocket.z && yellow.z >= bottomRightPocket.z - 1.28,
    'yellow ball must sit along bottom-right pocket runner rails against the end bracket',
  );

  const colorSpotNames = ['green', 'brown', 'blue', 'pink', 'black'] as const;
  for (const name of colorSpotNames) {
    const ball = balls.find((b) => b.id === name);
    assert.ok(ball, `${name} ball must exist`);
    assert.equal(ball.x, SNOOKER_TABLE_SPEC.spots[name].x);
    assert.equal(ball.z, SNOOKER_TABLE_SPEC.spots[name].z);
  }

  for (const b of balls) {
    if (b.id !== 'yellow') {
      assert.equal(b.y, BALL_RADIUS, `${b.id} must rest flush on bed y = BALL_RADIUS`);
      assert.ok(Math.abs(b.x) < SNOOKER_TABLE_SPEC.bedWidth / 2 - BALL_RADIUS);
      assert.ok(Math.abs(b.z) < SNOOKER_TABLE_SPEC.bedLength / 2 - BALL_RADIUS);
    }
  }

  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const d = Math.hypot(balls[i].x - balls[j].x, balls[i].z - balls[j].z);
      assert.ok(
        d >= BALL_RADIUS * 2 - 1e-9,
        `balls ${balls[i].id} and ${balls[j].id} overlap (d=${d})`,
      );
    }
  }
});

test('responsive framing fits all 6 pockets and outer rails across desktop, mobile landscape, and portrait', () => {
  const viewports = [
    { name: 'Desktop 1440x900', aspect: 1440 / 900 },
    { name: 'Desktop 1920x1080', aspect: 1920 / 1080 },
    { name: 'Mobile Landscape 844x390', aspect: 844 / 390 },
    { name: 'Mobile Landscape 915x412', aspect: 915 / 412 },
    { name: 'Tablet 1024x768', aspect: 1024 / 768 },
    { name: 'Mobile Portrait 390x844', aspect: 390 / 844 },
  ];

  for (const vp of viewports) {
    const framing = computeResponsiveFraming(vp.aspect);
    assert.ok(framing.position.z > 0, `${vp.name}: camera should view from D-Zone (+Z) side`);
    assert.ok(framing.position.y > 0, `${vp.name}: camera should be elevated above felt`);
    assert.equal(
      areAllCornersInView(framing, vp.aspect),
      true,
      `${vp.name}: all outer table corners must stay inside viewport`,
    );
  }
});

test('shot power curve cancels below 5% and scales monotonically up to 100%', () => {
  assert.equal(computeShotSpeed(0), 0);
  assert.equal(computeShotSpeed(0.049), 0);
  const low = computeShotSpeed(0.05);
  const mid = computeShotSpeed(0.5);
  const seventy = computeShotSpeed(0.7);
  const high = computeShotSpeed(1.0);
  assert.ok(low > 0 && mid > low && seventy > mid && high > seventy);
  assert.ok(seventy > 23.0 && seventy < 25.0, `70% power should be ~23.9 units/s, got ${seventy}`);
  assert.equal(high, WPBSA_STANDARDS.maxShotSpeedUnits);
  assert.equal(high, 39.0);
});

test('aim preview hits object ball or exact 4-wall cushion bounds', () => {
  const cue: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 5, vx: 0, vz: 0 };
  const blue: PhysicsBall = { id: 'blue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 };

  const ballHit = computeAimPreview(cue, [cue, blue], Math.PI);
  assert.equal(ballHit.hitType, 'ball');
  assert.equal(ballHit.hitBallId, 'blue');
  assert.ok(Math.abs(ballHit.hitZ - BALL_RADIUS * 2) < 1e-4);

  const sideCushionHit = computeAimPreview(cue, [cue, blue], Math.PI / 2);
  assert.equal(sideCushionHit.hitType, 'cushion');
  assert.ok(Math.abs(sideCushionHit.hitX - (5 - BALL_RADIUS)) < 1e-4);
});

test('cue ball physics bounces off all 4 cushions and comes to rest via felt friction', () => {
  const cue: PhysicsBall = { id: 'cue', x: 4.5, y: BALL_RADIUS, z: 9.2, vx: 14, vz: 10 };
  const balls = [cue];

  let moving = true;
  let bouncedRight = false;
  let bouncedBottom = false;
  for (let i = 0; i < 600 && moving; i++) {
    const prevVx = cue.vx;
    const prevVz = cue.vz;
    moving = stepTablePhysics(balls, 1 / 60);
    if (prevVx > 0 && cue.vx < 0) bouncedRight = true;
    if (prevVz > 0 && cue.vz < 0) bouncedBottom = true;
    assert.ok(Math.abs(cue.x) <= SNOOKER_TABLE_SPEC.bedWidth / 2 - BALL_RADIUS + 1e-6);
    assert.ok(Math.abs(cue.z) <= SNOOKER_TABLE_SPEC.bedLength / 2 - BALL_RADIUS + 1e-6);
  }

  assert.equal(bouncedRight, true, 'cue ball must bounce off +X side cushion');
  assert.equal(bouncedBottom, true, 'cue ball must bounce off +Z end cushion');
  assert.equal(moving, false, 'cue ball must stop via felt friction');
  assert.equal(cue.vx, 0);
  assert.equal(cue.vz, 0);
});

test('play mode camera stays positioned behind cue ball along aim direction', () => {
  const pose = computePlayCameraPose({ x: 0.45, z: 6.52 }, Math.PI, false, 16 / 9);
  assert.ok(pose.position.z > 6.52, 'camera must sit behind cue ball opposite -Z aim');
  assert.ok(pose.target.z < 6.52, 'camera must look ahead down the table');
  assert.ok(pose.position.y > 1.0, 'camera must stay cleanly above rail height');
});

test('ball aimed into corner pocket drops through ring and rolls to end of 3-rail runner', () => {
  const red: PhysicsBall = { id: 'red_1', x: -3.85, y: BALL_RADIUS, z: 8.85, vx: -5.2, vz: 5.2 };
  const balls = [red];

  let moving = true;
  let sawDropThroughRing = false;
  let dropSteps = 0;
  let railSteps = 0;
  for (let i = 0; i < 360 && moving; i++) {
    moving = stepTablePhysics(balls, 1 / 60);
    if (red.pocketedId === 'bottom-left') {
      if (red.pocketStage === 'drop') dropSteps++;
      else if (red.pocketStage === 'rail') railSteps++;
      if (red.y < -0.45 && red.y > -0.58) {
        sawDropThroughRing = true;
        // Must pass cleanly near open brass ring center (-5.2 - 0.075 = -5.275, 10.2 + 0.075 = 10.275)
        assert.ok(Math.hypot(red.x - -5.275, red.z - 10.275) < 0.03);
      }
    }
  }

  const dropSeconds = dropSteps / 60;
  const railSeconds = railSteps / 60;

  assert.equal(red.pocketedId, 'bottom-left');
  assert.equal(sawDropThroughRing, true, 'ball must pass centered through open brass ring');
  assert.ok(
    dropSeconds >= 0.24 && dropSeconds <= 0.48,
    `net-damped pocket drop should be readable (0.24-0.48s), got ${dropSeconds.toFixed(3)}s`,
  );
  assert.ok(
    railSeconds >= 0.55 && railSeconds <= 1.25,
    `3-rail runner flow should glide smoothly (0.55-1.25s), got ${railSeconds.toFixed(3)}s`,
  );
  assert.equal(moving, false);
  assert.ok(Math.abs(red.x - -5.661) < 0.005, 'ball must end centered on 3-rail runner');
  assert.ok(Math.abs(red.y - -0.69) < 0.005, 'ball must rest cleanly in 3-rail cradle');
  assert.ok(Math.abs(red.z - 9.095) < 0.01, 'ball must roll all the way to the T-yoke end stop');
});

test('middle pocket captures ball and multiple balls stack cleanly on runner rails without overlap', () => {
  const red1: PhysicsBall = { id: 'red_1', x: 4.4, y: BALL_RADIUS, z: 0, vx: 6, vz: 0 };
  const red2: PhysicsBall = { id: 'red_2', x: 4.1, y: BALL_RADIUS, z: 0, vx: 3.5, vz: 0 };
  const balls = [red1, red2];

  let moving = true;
  for (let i = 0; i < 360 && moving; i++) {
    moving = stepTablePhysics(balls, 1 / 60);
  }

  assert.equal(red1.pocketedId, 'mid-right');
  assert.equal(red2.pocketedId, 'mid-right');
  assert.equal(moving, false);
  assert.ok(Math.hypot(red1.x - red2.x, red1.z - red2.z) >= BALL_RADIUS * 2 - 1e-6);
});

test('WPBSA calibration: tournament cloth glide distance, 9.81 m/s^2 pocket drop, and jaw knuckle deflection', () => {
  // 1. Medium-soft lag shot (~1.20 m/s = 6.75 units/s) should glide full 12ft table length (~15-21 units = ~2.7-3.7m)
  const lagBall: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 9.0, vx: 0, vz: -6.75 };
  let moving = true;
  for (let i = 0; i < 600 && moving; i++) {
    moving = stepTablePhysics([lagBall], 1 / 60);
  }
  const distUnits = 9.0 - lagBall.z;
  const distMeters = distUnits / WORLD_UNITS_PER_METER;
  assert.equal(moving, false);
  assert.ok(
    distMeters >= 2.7 && distMeters <= 3.7,
    `1.20 m/s lag shot should glide 2.7-3.7m on tournament Strachan cloth, got ${distMeters.toFixed(2)}m`,
  );

  // 2. Corner jaw knuckle deflects off-center ball instead of treating corner mouth as flat wall
  const jawBall: PhysicsBall = { id: 'red_2', x: 4.42, y: BALL_RADIUS, z: 9.5, vx: 1.5, vz: 5.0 };
  for (let i = 0; i < 20; i++) {
    stepTablePhysics([jawBall], 1 / 60);
  }
  assert.ok(!jawBall.pocketedId, 'off-line ball hitting jaw knuckle must deflect rather than drop straight in');
  assert.ok(jawBall.vx < 0 || jawBall.vz < 0, 'jaw knuckle impact must reverse at least one velocity component');
});

test('WPBSA cushion rebound: velocity-dependent L77 hysteresis and oblique tangential loss', () => {
  const softCor = computeCushionRestitution(0.5 * WORLD_UNITS_PER_METER);
  const hardCor = computeCushionRestitution(3.0 * WORLD_UNITS_PER_METER);
  assert.ok(softCor >= 0.72 && softCor <= 0.77, `soft COR should be 0.72-0.77, got ${softCor}`);
  assert.ok(hardCor >= 0.64 && hardCor <= 0.68, `hard smash COR should be 0.64-0.68, got ${hardCor}`);
  assert.ok(hardCor < softCor, 'higher speed cushion impact must lose more energy via rubber hysteresis');

  // 45-degree oblique cushion impact at ~2.2 m/s should lose ~15-21% total speed (never speed up)
  const sideMaxX = SNOOKER_TABLE_SPEC.bedWidth / 2 - BALL_RADIUS;
  const ball: PhysicsBall = {
    id: 'cue',
    x: sideMaxX - 0.04,
    y: BALL_RADIUS,
    z: 2.0,
    vx: 8.8,
    vz: -8.8,
  };
  const speedBefore = Math.hypot(ball.vx, ball.vz);
  stepTablePhysics([ball], 1 / 60);
  const speedAfter = Math.hypot(ball.vx, ball.vz);
  const ratio = speedAfter / speedBefore;
  assert.ok(ball.vx < 0, 'ball must rebound off +X side cushion');
  assert.ok(
    ratio >= 0.78 && ratio <= 0.86,
    `45-deg cushion bounce speed ratio should be 0.78-0.86, got ${ratio.toFixed(3)}`,
  );
});

test('play mode vertical elevation clamps cleanly (~14-43.5 deg) and lifts height & look-ahead monotonically', () => {
  assert.equal(clampPlayPitch(0.01), PLAY_CAMERA_PITCH.minRad);
  assert.equal(clampPlayPitch(1.4), PLAY_CAMERA_PITCH.maxRad);
  assert.equal(clampPlayPitch(Number.NaN), PLAY_CAMERA_PITCH.defaultRad);

  const cue = { x: 0.45, z: 6.52 };
  const aim = Math.PI * 0.85; // angled toward top-left
  const low = computePlayCameraPose(cue, aim, false, 16 / 9, PLAY_CAMERA_PITCH.minRad);
  const mid = computePlayCameraPose(cue, aim, false, 16 / 9, PLAY_CAMERA_PITCH.defaultRad);
  const high = computePlayCameraPose(cue, aim, false, 16 / 9, PLAY_CAMERA_PITCH.maxRad);

  assert.ok(low.position.y > SNOOKER_TABLE_SPEC.railTopY + 0.5, 'low eye-level must stay safely above rail top');
  assert.ok(mid.position.y > 2.4, 'default ~34 deg aiming stance must sit cleanly elevated above table');
  assert.ok(mid.position.y > low.position.y, 'default stance must be higher than low crouch');
  assert.ok(high.position.y > mid.position.y, 'standing peek (~43.5 deg) must elevate cleanly above default stance');

  const dirX = Math.sin(aim);
  const dirZ = Math.cos(aim);
  const lowReach = (low.target.x - cue.x) * dirX + (low.target.z - cue.z) * dirZ;
  const highReach = (high.target.x - cue.x) * dirX + (high.target.z - cue.z) * dirZ;
  assert.ok(highReach > lowReach, 'elevated peek must extend look-ahead down the aim line toward pockets');

  for (const pose of [low, mid, high]) {
    const camAhead = (pose.position.x - cue.x) * dirX + (pose.position.z - cue.z) * dirZ;
    assert.ok(camAhead < -3.0, 'camera must remain anchored behind the cue ball opposite aim direction');
  }

  const midCamBack = Math.hypot(mid.position.x - cue.x, mid.position.z - cue.z);
  assert.ok(midCamBack < 4.2, 'default ~34 deg camera sits closer behind cue ball for clearer distant balls');
});

test('post-shot OVERHEAD pose frames all 4 rails and 6 pockets tightly without excessive height or distance', () => {
  const aspects = [
    { name: 'Desktop 1440x900', aspect: 1440 / 900, maxHeight: 11, maxDist: 20 },
    { name: 'Mobile Landscape 844x390', aspect: 844 / 390, maxHeight: 11, maxDist: 20 },
    { name: 'Mobile Portrait 390x844', aspect: 390 / 844, maxHeight: 26, maxDist: 47 },
  ];

  for (const vp of aspects) {
    const pose = computeOverheadCameraPose(vp.aspect, 40);
    assert.ok(pose.position.z > 0, `${vp.name}: overhead camera stays on baulk (+Z) side`);
    assert.ok(
      pose.position.y > 7 && pose.position.y <= vp.maxHeight,
      `${vp.name}: overhead height (${pose.position.y.toFixed(2)}) must fit snugly in range (7..${vp.maxHeight})`,
    );
    assert.ok(
      pose.distance <= vp.maxDist,
      `${vp.name}: overhead distance (${pose.distance.toFixed(2)}) must stay close (<= ${vp.maxDist})`,
    );
    assert.equal(
      areAllCornersInView(pose, vp.aspect, 40),
      true,
      `${vp.name}: all 4 outer table corners must fit inside OVERHEAD viewport`,
    );
  }
});

test('post-shot POCKET pose stays outside outer rails and frames pocket between camera and incoming ball', () => {
  const cases = [
    {
      pocketId: 'top-right',
      pocket: { x: 5.2, z: -10.2 },
      ball: { x: 3.1, y: BALL_RADIUS, z: -8.1 },
    },
    {
      pocketId: 'bottom-left',
      pocket: { x: -5.2, z: 10.2 },
      ball: { x: -3.2, y: BALL_RADIUS, z: 8.2 },
    },
    {
      pocketId: 'mid-left',
      pocket: { x: -5.22, z: 0 },
      ball: { x: -2.9, y: BALL_RADIUS, z: 0.35 },
    },
  ];

  const outerHalfX =
    SNOOKER_TABLE_SPEC.bedWidth / 2 +
    SNOOKER_TABLE_SPEC.cushionDepth +
    SNOOKER_TABLE_SPEC.railWidth;
  const outerHalfZ =
    SNOOKER_TABLE_SPEC.bedLength / 2 +
    SNOOKER_TABLE_SPEC.cushionDepth +
    SNOOKER_TABLE_SPEC.railWidth;

  for (const c of cases) {
    const pose = computePocketCameraPose(c.pocketId, c.ball, 16 / 9);
    const outsideRails =
      Math.abs(pose.position.x) > outerHalfX ||
      Math.abs(pose.position.z) > outerHalfZ;
    assert.equal(outsideRails, true, `${c.pocketId}: pocket camera must sit outside wooden rails`);
    assert.ok(pose.position.y >= 1.35, `${c.pocketId}: pocket camera must clear leather rim`);

    const camToPocketX = c.pocket.x - pose.position.x;
    const camToPocketZ = c.pocket.z - pose.position.z;
    const pocketToBallX = c.ball.x - c.pocket.x;
    const pocketToBallZ = c.ball.z - c.pocket.z;
    assert.ok(
      camToPocketX * pocketToBallX + camToPocketZ * pocketToBallZ > 0,
      `${c.pocketId}: pocket must sit between camera and incoming ball`,
    );
  }
});

test('detectPocketApproach prioritizes object balls, ignores blocked paths, and suppresses break scatters', () => {
  // 1. Clean object-ball approach vs simultaneous cue scratch -> object ball wins
  const redClean: PhysicsBall = { id: 'red_1', x: 3.6, y: BALL_RADIUS, z: -8.6, vx: 4.5, vz: -4.5 };
  const cueScratch: PhysicsBall = { id: 'cue', x: -3.6, y: BALL_RADIUS, z: 8.6, vx: -4.5, vz: 4.5 };
  const detected = detectPocketApproach([cueScratch, redClean]);
  assert.ok(detected);
  assert.equal(detected.ballId, 'red_1');
  assert.equal(detected.pocketId, 'top-right');
  assert.equal(detected.isCaptured, false);

  // 2. Obstructed path -> null
  const blocker: PhysicsBall = { id: 'blue', x: 4.3, y: BALL_RADIUS, z: -9.3, vx: 0, vz: 0 };
  assert.equal(detectPocketApproach([redClean, blocker]), null);

  // 3. Ball moving away -> null
  const away: PhysicsBall = { id: 'red_2', x: 3.6, y: BALL_RADIUS, z: -8.6, vx: -4.5, vz: 4.5 };
  assert.equal(detectPocketApproach([away]), null);

  // 4. Chaotic break (> 4 moving balls with distant candidate > 1.75) -> suppressed
  const breakBalls: PhysicsBall[] = [
    { id: 'red_1', x: 3.6, y: BALL_RADIUS, z: -8.6, vx: 4.0, vz: -4.0 },
    { id: 'red_2', x: 0.2, y: BALL_RADIUS, z: -5.2, vx: -3.0, vz: 1.5 },
    { id: 'red_3', x: -0.4, y: BALL_RADIUS, z: -4.8, vx: 2.5, vz: 2.0 },
    { id: 'red_4', x: 0.6, y: BALL_RADIUS, z: -4.6, vx: -2.2, vz: -1.8 },
    { id: 'red_5', x: -0.9, y: BALL_RADIUS, z: -5.5, vx: 1.9, vz: 3.1 },
  ];
  assert.equal(detectPocketApproach(breakBalls), null);
});

test('stepPostShotCameraState runs full broadcast lifecycle AIM -> OVERHEAD -> POCKET -> OVERHEAD -> AIM', () => {
  let state = createInitialPostShotCameraState();
  assert.equal(state.mode, 'AIM');

  // Strike -> instant cut to OVERHEAD
  state = onShotFiredCameraState();
  assert.equal(state.mode, 'OVERHEAD');
  assert.equal(state.hasUsedPocketCut, false);

  // Object ball approaches top-right -> cuts to POCKET
  const red: PhysicsBall = { id: 'red_1', x: 3.7, y: BALL_RADIUS, z: -8.7, vx: 4.8, vz: -4.8 };
  let res = stepPostShotCameraState(state, [red], 1 / 60, true);
  assert.equal(res.event, 'enter_pocket');
  assert.equal(res.state.mode, 'POCKET');
  assert.equal(res.state.targetPocketId, 'top-right');
  assert.equal(res.state.hasUsedPocketCut, true);
  state = res.state;

  // While still approaching mouth, camera waits without consuming hold timer
  res = stepPostShotCameraState(state, [red], 0.35, true);
  assert.equal(res.state.mode, 'POCKET');
  assert.ok(res.state.pocketApproachElapsed > 0.3);
  assert.equal(res.state.pocketHoldElapsed, 0);
  state = res.state;

  // Suppose ball rattles off jaws and deflects away: holds for pocketHoldDuration then returns to OVERHEAD
  red.vx = -3.2;
  red.vz = 1.4;
  res = stepPostShotCameraState(state, [red], POST_SHOT_CAMERA_CONFIG.pocketHoldDuration - 0.1, true);
  assert.equal(res.state.mode, 'POCKET');
  state = res.state;

  res = stepPostShotCameraState(state, [red], 0.15, true);
  assert.equal(res.event, 'enter_overhead');
  assert.equal(res.state.mode, 'OVERHEAD');
  assert.equal(res.state.hasUsedPocketCut, true);
  state = res.state;

  // Even if another ball approaches a pocket on the same shot, never triggers a 2nd POCKET cut
  const blue: PhysicsBall = { id: 'blue', x: -3.7, y: BALL_RADIUS, z: -8.7, vx: -4.8, vz: -4.8 };
  res = stepPostShotCameraState(state, [red, blue], 1 / 60, true);
  assert.equal(res.state.mode, 'OVERHEAD');
  assert.equal(res.event, 'none');
  state = res.state;

  // Balls stop moving -> after settleReturnDelay, cleanly returns to AIM
  res = stepPostShotCameraState(state, [red, blue], POST_SHOT_CAMERA_CONFIG.settleReturnDelay + 0.01, false);
  assert.equal(res.event, 'return_to_aim');
  assert.equal(res.state.mode, 'AIM');

  // Captured ball holds longer (pocketCaptureHoldDuration = 0.95s) after capture before leaving POCKET
  let capState = onShotFiredCameraState();
  const redPot: PhysicsBall = {
    id: 'red_3',
    x: 5.2,
    y: -0.3,
    z: -10.2,
    vx: 0,
    vz: 0,
    pocketedId: 'top-right',
    pocketStage: 'drop',
  };
  capState = stepPostShotCameraState(capState, [redPot], 1 / 60, true).state;
  assert.equal(capState.mode, 'POCKET');
  // At 0.70s (> miss hold 0.55s, < capture hold 0.95s), must still stay in POCKET
  capState = stepPostShotCameraState(capState, [redPot], 0.7, true).state;
  assert.equal(capState.mode, 'POCKET');
  const afterCaptureHold = stepPostShotCameraState(capState, [redPot], 0.3, true);
  assert.equal(afterCaptureHold.event, 'enter_overhead');
  assert.equal(afterCaptureHold.state.mode, 'OVERHEAD');
});

test('Ghost Ball aim preview computes accurate object ball travel direction and orthogonal cue deflection', () => {
  const cue: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 5, vx: 0, vz: 0 };
  // Offset blue slightly right of center so Ghost Ball makes an angled cut
  const blue: PhysicsBall = { id: 'blue', x: BALL_RADIUS * 1.1, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 };

  const preview = computeAimPreview(cue, [cue, blue], Math.PI);
  assert.equal(preview.hitType, 'ball');
  assert.equal(preview.hitBallId, 'blue');
  assert.ok(preview.objectDirX !== undefined && preview.objectDirZ !== undefined);
  assert.ok(preview.cueDeflectX !== undefined && preview.cueDeflectZ !== undefined);

  // Object ball must be driven forward (-Z) and right (+X)
  assert.ok(preview.objectDirX > 0.4 && preview.objectDirZ < -0.7);
  // Cue stun deflection tangent must be orthogonal to object-ball contact line
  const dot =
    preview.objectDirX * preview.cueDeflectX + preview.objectDirZ * preview.cueDeflectZ;
  assert.ok(Math.abs(dot) < 1e-6, `deflection dot must be ~0, got ${dot}`);
  assert.ok(preview.cueDeflectX < 0, 'cue deflects left when cutting ball on the right');
});

test('WPBSA spin calibration: topspin, 1-2m screw draw, distance decay, stun vs natural roll, and English swerve/cushion kick', () => {
  // 1. Topspin follow: firm center-top hit continues forward smoothly past object ball
  const cueTop: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 4, vx: 0, vz: 0 };
  const objTop: PhysicsBall = { id: 'blue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 };
  applyCueSpin(cueTop, Math.PI, 15, 0.9, 0);
  for (let i = 0; i < 180; i++) stepTablePhysics([cueTop, objTop], 1 / 60);
  assert.ok(cueTop.z < -2.0, `topspin cue ball should follow smoothly past spot z=0 (z=${cueTop.z.toFixed(2)})`);

  // 2. WPBSA pro screw: 70% power (18 units/s) from ~0.9m (5 units) draws back ~1.0-2.0 meters cleanly
  const cueScrew: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 5, vx: 0, vz: 0 };
  const objScrew: PhysicsBall = { id: 'blue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 };
  applyCueSpin(cueScrew, Math.PI, computeShotSpeed(0.7), -1.0, 0);
  const screwBalls = [cueScrew, objScrew];
  let moving = true;
  for (let i = 0; i < 420 && moving; i++) {
    moving = stepTablePhysics(screwBalls, 1 / 60);
  }
  const drawDistUnits = cueScrew.z - BALL_RADIUS * 2;
  const drawDistMeters = drawDistUnits / WORLD_UNITS_PER_METER;
  assert.equal(moving, false);
  assert.ok(
    drawDistMeters >= 0.95 && drawDistMeters <= 2.1,
    `WPBSA 70% max screw from ~0.9m should draw back 0.95-2.1m, got ${drawDistMeters.toFixed(2)}m`,
  );

  // 3. Medium-pace long screw (~1.5m) decays into natural roll before reaching object ball
  const cueLongSoft: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 8.5, vx: 0, vz: 0 };
  const objLongSoft: PhysicsBall = { id: 'blue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 };
  applyCueSpin(cueLongSoft, Math.PI, 10.8, -1.0, 0);
  for (let i = 0; i < 360; i++) stepTablePhysics([cueLongSoft, objLongSoft], 1 / 60);
  assert.ok(objLongSoft.z < -0.5, 'cue ball must actually reach and strike object ball');
  assert.ok(
    cueLongSoft.z <= BALL_RADIUS * 2 + 0.35,
    `medium-pace long screw over 1.5m must decay on Strachan cloth rather than snap back (z=${cueLongSoft.z.toFixed(2)})`,
  );

  // 4. Center ball: short firm -> crisp Stun; long medium-soft -> Natural Roll forward
  const cueStun: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 2.2, vx: 0, vz: 0 };
  const objStun: PhysicsBall = { id: 'blue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 };
  applyCueSpin(cueStun, Math.PI, 18.0, 0, 0);
  for (let i = 0; i < 180; i++) stepTablePhysics([cueStun, objStun], 1 / 60);
  assert.ok(
    Math.abs(cueStun.z - BALL_RADIUS * 2) < 1.8,
    `short firm center shot must hold tight stun near contact (z=${cueStun.z.toFixed(2)})`,
  );

  const cueNat: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 8.5, vx: 0, vz: 0 };
  const objNat: PhysicsBall = { id: 'blue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 };
  applyCueSpin(cueNat, Math.PI, 9.0, 0, 0);
  for (let i = 0; i < 240; i++) stepTablePhysics([cueNat, objNat], 1 / 60);
  assert.ok(
    cueNat.z < -0.35 && cueNat.z < cueStun.z,
    `long medium-soft center shot must acquire natural roll and follow past z=0 (z=${cueNat.z.toFixed(2)})`,
  );

  // 5. Right Side English (+spinX): zero cue squirt at launch, gentle lateral swerve, and +Z kick off +X rail
  const swerveCue: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 6, vx: 0, vz: 0 };
  applyCueSpin(swerveCue, Math.PI, 8.0, 0, 1.0);
  assert.ok(Math.abs(swerveCue.vx) < 1e-6, 'side English must have zero initial cue squirt');
  for (let i = 0; i < 60; i++) stepTablePhysics([swerveCue], 1 / 60);
  assert.ok(
    swerveCue.x > 0.04 && swerveCue.x < 0.45,
    `right side English should produce subtle +X swerve over 1s (x=${swerveCue.x.toFixed(3)})`,
  );

  const sideMaxX = SNOOKER_TABLE_SPEC.bedWidth / 2 - BALL_RADIUS;
  const plainCue: PhysicsBall = { id: 'cue', x: sideMaxX - 0.1, y: BALL_RADIUS, z: 2.5, vx: 0, vz: 0 };
  const rightSpinCue: PhysicsBall = { id: 'cue', x: sideMaxX - 0.1, y: BALL_RADIUS, z: 2.5, vx: 0, vz: 0 };
  applyCueSpin(plainCue, Math.PI / 2, 12, 0, 0);
  applyCueSpin(rightSpinCue, Math.PI / 2, 12, 0, 0.9);
  for (let i = 0; i < 10; i++) {
    stepTablePhysics([plainCue], 1 / 60);
    stepTablePhysics([rightSpinCue], 1 / 60);
  }
  assert.ok(Math.abs(plainCue.vz) < 1e-6);
  assert.ok(rightSpinCue.vz > 1.0, `right side English off +X rail should kick toward +Z (shooter right) (vz=${rightSpinCue.vz})`);
});

test('clampCueBallInDZone keeps cue ball strictly inside baulk D semicircle and clear of spotted balls', () => {
  const green: PhysicsBall = { id: 'green', x: SNOOKER_TABLE_SPEC.spots.green.x, y: BALL_RADIUS, z: SNOOKER_TABLE_SPEC.spots.green.z, vx: 0, vz: 0 };
  const brown: PhysicsBall = { id: 'brown', x: SNOOKER_TABLE_SPEC.spots.brown.x, y: BALL_RADIUS, z: SNOOKER_TABLE_SPEC.spots.brown.z, vx: 0, vz: 0 };
  const yellow: PhysicsBall = { id: 'yellow', x: SNOOKER_TABLE_SPEC.spots.yellow.x, y: BALL_RADIUS, z: SNOOKER_TABLE_SPEC.spots.yellow.z, vx: 0, vz: 0 };
  const spots = [green, brown, yellow];

  // Try placing far up-table past baulk line and far wide outside D-zone
  const outFar = clampCueBallInDZone(4.0, -2.0, spots);
  assert.ok(outFar.z >= SNOOKER_TABLE_SPEC.baulkZ, 'must clamp at or behind baulkZ');
  assert.ok(
    Math.hypot(outFar.x, outFar.z - SNOOKER_TABLE_SPEC.baulkZ) <= SNOOKER_TABLE_SPEC.dRadius + 1e-6,
    'must clamp inside D semicircle',
  );

  // Try dropping right on top of brown spot -> pushed cleanly clear
  const onBrown = clampCueBallInDZone(brown.x, brown.z + 0.02, spots);
  assert.ok(
    Math.hypot(onBrown.x - brown.x, onBrown.z - brown.z) >= BALL_RADIUS * 2 - 1e-5,
    'must separate cleanly from brown ball on spot',
  );
  assert.ok(onBrown.z >= SNOOKER_TABLE_SPEC.baulkZ);

  // Anywhere inside D, right on D arc, and along baulk line between spots remain exact
  const insideD = clampCueBallInDZone(0.75, SNOOKER_TABLE_SPEC.baulkZ + 0.72, spots);
  assert.ok(Math.abs(insideD.x - 0.75) < 1e-6 && Math.abs(insideD.z - (SNOOKER_TABLE_SPEC.baulkZ + 0.72)) < 1e-6);

  const onArc = clampCueBallInDZone(0, SNOOKER_TABLE_SPEC.baulkZ + SNOOKER_TABLE_SPEC.dRadius, spots);
  assert.ok(Math.abs(onArc.z - (SNOOKER_TABLE_SPEC.baulkZ + SNOOKER_TABLE_SPEC.dRadius)) < 1e-6);

  const onBaulkLine = clampCueBallInDZone(-0.82, SNOOKER_TABLE_SPEC.baulkZ, spots);
  assert.ok(Math.abs(onBaulkLine.x - -0.82) < 1e-6 && Math.abs(onBaulkLine.z - SNOOKER_TABLE_SPEC.baulkZ) < 1e-6);
});

test('stepTablePhysics emits sound/gameplay callbacks for ball hits, cushions, pocket capture, and runner rail', () => {
  const events: string[] = [];
  const callbacks: PhysicsCallbacks = {
    onBallHit: (speed, a, b) => events.push(`hit:${a}:${b}:${speed > 0}`),
    onCushionHit: (speed, id) => events.push(`cushion:${id}:${speed > 0}`),
    onPocketCapture: (pocketId, ballId) => events.push(`capture:${pocketId}:${ballId}`),
    onPocketRail: (pocketId, ballId) => events.push(`rail:${pocketId}:${ballId}`),
  };

  // Cushion + ball collision
  const cue: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 2, vx: 0, vz: -12 };
  const blue: PhysicsBall = { id: 'blue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 };
  const redCorner: PhysicsBall = { id: 'red_1', x: -3.9, y: BALL_RADIUS, z: 8.9, vx: -5.5, vz: 5.5 };
  const cushionWall: PhysicsBall = { id: 'red_2', x: 4.75, y: BALL_RADIUS, z: 2.0, vx: 6.0, vz: 0 };

  const all = [cue, blue, redCorner, cushionWall];
  for (let i = 0; i < 60; i++) {
    stepTablePhysics(all, 1 / 60, BALL_RADIUS, SNOOKER_TABLE_SPEC, callbacks);
  }

  assert.ok(events.some((e) => e.startsWith('hit:cue:blue:true') || e.startsWith('hit:blue:cue:true')));
  assert.ok(events.some((e) => e === 'cushion:red_2:true'));
  assert.ok(events.some((e) => e === 'capture:bottom-left:red_1'));
  assert.ok(events.some((e) => e === 'rail:bottom-left:red_1'));
});

test('snooker scoring calculates official WPBSA ball values and tracks sunk balls cleanly', () => {
  assert.equal(getSnookerBallPointValue('red_1'), 1);
  assert.equal(getSnookerBallPointValue('red_15'), 1);
  assert.equal(getSnookerBallPointValue('yellow'), 2);
  assert.equal(getSnookerBallPointValue('green'), 3);
  assert.equal(getSnookerBallPointValue('brown'), 4);
  assert.equal(getSnookerBallPointValue('blue'), 5);
  assert.equal(getSnookerBallPointValue('pink'), 6);
  assert.equal(getSnookerBallPointValue('black'), 7);
  assert.equal(getSnookerBallPointValue('cue'), 0);
  assert.equal(getSnookerBallLabel('red_12'), 'Red');
  assert.equal(getSnookerBallLabel('black'), 'Black');

  let scoreState = createInitialScoreState();
  assert.equal(scoreState.score, 0);
  assert.equal(scoreState.pottedCount, 0);

  // Pot Red (1) -> Black (7) -> Blue (5) -> Cue scratch (0) = 13 pts, 3 legal pots
  scoreState = applyPocketedBallScore(scoreState, 'red_4');
  assert.equal(scoreState.score, 1);
  assert.equal(scoreState.lastPotPoints, 1);

  scoreState = applyPocketedBallScore(scoreState, 'black');
  assert.equal(scoreState.score, 8);
  assert.equal(scoreState.lastPotPoints, 7);

  scoreState = applyPocketedBallScore(scoreState, 'blue');
  assert.equal(scoreState.score, 13);
  assert.equal(scoreState.pottedCount, 3);

  scoreState = applyPocketedBallScore(scoreState, 'cue');
  assert.equal(scoreState.score, 13);
  assert.equal(scoreState.lastPotPoints, 0);
  assert.equal(scoreState.lastPotBallId, 'cue');
  assert.equal(scoreState.pottedCount, 3);

  // Verify live physics pocket capture triggers score updates strictly once per ball
  let liveScore = createInitialScoreState();
  const redCorner: PhysicsBall = { id: 'red_1', x: -3.9, y: BALL_RADIUS, z: 8.9, vx: -5.5, vz: 5.5 };
  for (let i = 0; i < 60; i++) {
    stepTablePhysics([redCorner], 1 / 60, BALL_RADIUS, SNOOKER_TABLE_SPEC, {
      onPocketCapture: (_p, ballId) => {
        liveScore = applyPocketedBallScore(liveScore, ballId);
      },
    });
  }
  assert.equal(liveScore.score, 1);
  assert.equal(liveScore.pottedCount, 1);
});

test('pot demo settles pocketed ball to rest and next shot never cuts camera back to prior pocket', () => {
  // 1. Reproduce exact pot demo physics shot: red_1 must finish in pocketStage='rest' when stepTablePhysics stops
  const balls = getStandardSnookerBallPlacements(BALL_RADIUS).map((b) => ({
    ...b,
    vx: 0,
    vz: 0,
    ...(b.id === 'yellow'
      ? { pocketedId: 'bottom-right', pocketProgress: 2, pocketStage: 'rest' as const, pocketSlot: 0 }
      : {}),
  }));
  const red = balls.find((b) => b.id === 'red_1')!;
  const cue = balls.find((b) => b.id === 'cue')!;
  red.x = -3.85;
  red.y = BALL_RADIUS;
  red.z = 8.85;
  cue.x = -2.75;
  cue.y = BALL_RADIUS;
  cue.z = 7.75;
  const aim = -Math.PI / 4;
  cue.vx = Math.sin(aim) * 4.6;
  cue.vz = Math.cos(aim) * 4.6;

  let moving = true;
  for (let i = 0; i < 400 && moving; i++) {
    moving = stepTablePhysics(balls, 1 / 60, BALL_RADIUS);
  }
  assert.equal(moving, false);
  assert.equal(red.pocketedId, 'bottom-left');
  assert.equal(red.pocketStage, 'rest', 'pot demo red ball must reach rest instead of stopping in rail');
  assert.equal(red.pocketProgress, 2);

  // 2. Even if an earlier pocketed ball is still mid-rail when the next shot fires toward middle pocket,
  //    post-shot camera must ignore the already-pocketed ball and never cut back to bottom-left.
  const priorPocketedRed: PhysicsBall = {
    id: 'red_1',
    x: -5.66,
    y: -0.69,
    z: 9.2,
    vx: 0,
    vz: 0,
    pocketedId: 'bottom-left',
    pocketStage: 'rail',
    pocketProgress: 1.9,
  };
  const nextCue: PhysicsBall = {
    id: 'cue',
    x: -3.6,
    y: BALL_RADIUS,
    z: 8.6,
    vx: 3.5,
    vz: -8.5,
  };
  const midTarget: PhysicsBall = {
    id: 'red_2',
    x: 4.55,
    y: BALL_RADIUS,
    z: 0.05,
    vx: 0,
    vz: 0,
  };

  let camState = onShotFiredCameraState([priorPocketedRed, nextCue, midTarget]);
  assert.ok(camState.ignoredPocketedIds.includes('red_1'));

  const step1 = stepPostShotCameraState(camState, [priorPocketedRed, nextCue, midTarget], 1 / 60, true);
  assert.equal(step1.state.mode, 'OVERHEAD', 'camera must not cut back to prior bottom-left pocket');
  assert.notEqual(step1.state.targetPocketId, 'bottom-left');
  camState = step1.state;

  // If a NEW ball actually approaches mid-right, camera cuts to mid-right (never bottom-left)
  midTarget.vx = 4.2;
  midTarget.vz = -0.3;
  const step2 = stepPostShotCameraState(camState, [priorPocketedRed, nextCue, midTarget], 1 / 60, true);
  assert.equal(step2.state.mode, 'POCKET');
  assert.equal(step2.state.targetPocketId, 'mid-right');
  assert.equal(step2.state.targetBallId, 'red_2');
});

test('computeBallAngularVelocity maps 1:1 rigid-body spin across natural roll, stun, screw, topspin, and side English', () => {
  // 1. Pure natural roll toward -Z (no spinVx/spinVz override) -> wx = vz / R < 0
  const naturalBall: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: -10 };
  const natOmega = computeBallAngularVelocity(naturalBall, BALL_RADIUS);
  assert.ok(Math.abs(natOmega.x - -10 / BALL_RADIUS) < 1e-6);
  assert.equal(natOmega.y, 0);
  assert.equal(Math.abs(natOmega.z), 0);

  // 2. Center stun launch starts sliding with zero angular roll -> ramps via 2/7 friction
  const stunCue: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 5, vx: 0, vz: 0 };
  applyCueSpin(stunCue, Math.PI, 12, 0, 0);
  const stunInitOmega = computeBallAngularVelocity(stunCue, BALL_RADIUS);
  assert.ok(Math.abs(stunInitOmega.x) < 1e-6 && Math.abs(stunInitOmega.y) < 1e-6 && Math.abs(stunInitOmega.z) < 1e-6);
  stepTablePhysics([stunCue], 1 / 60);
  const stunAfterOmega = computeBallAngularVelocity(stunCue, BALL_RADIUS);
  assert.ok(stunAfterOmega.x < -1.0, 'sliding friction must ramp forward roll on stun ball');

  // 3. Full screw toward -Z: forward linear velocity (vz < 0), strong backward angular spin (wx > 0)
  const screwCue: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 5, vx: 0, vz: 0 };
  applyCueSpin(screwCue, Math.PI, 15, -1.0, 0);
  const screwOmega = computeBallAngularVelocity(screwCue, BALL_RADIUS);
  assert.ok(screwCue.vz < 0);
  assert.ok(screwOmega.x > 0, `full screw moving -Z must spin backwards (+X), got wx=${screwOmega.x}`);
  const expectedMaxSurfaceSpeed = 2.5 * WPBSA_STANDARDS.maxTipOffsetRatio * 15;
  assert.ok(Math.abs(screwOmega.x - expectedMaxSurfaceSpeed / BALL_RADIUS) < 1e-5);

  // 4. Topspin follow toward -Z: angular spin exceeds translational roll speed
  const followCue: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 5, vx: 0, vz: 0 };
  applyCueSpin(followCue, Math.PI, 15, 1.0, 0);
  const followOmega = computeBallAngularVelocity(followCue, BALL_RADIUS);
  assert.ok(followOmega.x < -15 / BALL_RADIUS, 'topspin must overspin faster than linear roll');

  // 5. Right side English (+spinX) produces CCW rotation (+wy > 0) and decays cleanly on cushion bounce
  const sideCue: PhysicsBall = {
    id: 'cue',
    x: SNOOKER_TABLE_SPEC.bedWidth / 2 - BALL_RADIUS - 0.1,
    y: BALL_RADIUS,
    z: 2.5,
    vx: 0,
    vz: 0,
  };
  applyCueSpin(sideCue, Math.PI / 2, 12, 0, 1.0);
  const sideInitOmega = computeBallAngularVelocity(sideCue, BALL_RADIUS);
  assert.ok(
    Math.abs(sideInitOmega.y - (2.5 * WPBSA_STANDARDS.maxTipOffsetRatio * 12) / BALL_RADIUS) < 1e-5,
  );
  for (let i = 0; i < 6; i++) stepTablePhysics([sideCue], 1 / 60);
  const sideAfterBounce = computeBallAngularVelocity(sideCue, BALL_RADIUS);
  assert.ok(sideAfterBounce.y > 0 && sideAfterBounce.y < sideInitOmega.y * 0.65);

  // 6. Pocketed ball returns zero bed angular velocity
  const pocketed: PhysicsBall = {
    id: 'cue',
    x: -5.2,
    y: -0.3,
    z: 10.2,
    vx: 0,
    vz: 0,
    pocketedId: 'bottom-left',
    spinVz: 5,
  };
  assert.deepEqual(computeBallAngularVelocity(pocketed, BALL_RADIUS), { x: 0, y: 0, z: 0 });
});

test('computeAimDeltaAngle scales nonlinearly from slow micro-precision to fast sweep and respects Fine Aim 0.25x', () => {
  const slowRight = computeAimDeltaAngle(1, false);
  const fastRight = computeAimDeltaAngle(28, false);
  assert.ok(slowRight < 0, 'dragging right (+dx) must decrease aimAngle');
  assert.ok(fastRight < 0, 'fast right drag must decrease aimAngle');

  const slowRate = Math.abs(slowRight) / 1;
  const fastRate = Math.abs(fastRight) / 28;
  assert.ok(
    Math.abs(slowRate - AIM_TUNING.slowSensitivityRadPerPx) < 1e-7,
    `1px slow drag rate (${slowRate}) should match slowSensitivityRadPerPx`,
  );
  assert.ok(
    Math.abs(fastRate - AIM_TUNING.fastSensitivityRadPerPx) < 1e-7,
    `28px fast drag rate (${fastRate}) should saturate at fastSensitivityRadPerPx`,
  );
  assert.ok(fastRate >= slowRate * 3.8, 'fast sweep per-pixel turn rate must be ~4x faster than micro drag');

  // Symmetry and monotonic transition
  assert.equal(computeAimDeltaAngle(-12, false), -computeAimDeltaAngle(12, false));
  const midRate = Math.abs(computeAimDeltaAngle(12, false)) / 12;
  assert.ok(midRate > slowRate && midRate < fastRate);

  // Fine Aim multiplies rotation by 0.25x
  const fineSlow = computeAimDeltaAngle(1, true);
  assert.ok(Math.abs(fineSlow - slowRight * AIM_TUNING.fineAimMultiplier) < 1e-9);
  assert.equal(computeAimDeltaAngle(0, false), 0);
  assert.equal(computeAimDeltaAngle(Number.NaN, false), 0);
});

test('computePitchDelta suppresses accidental tilt during horizontal aiming and locks in Fine Aim', () => {
  // Pure horizontal & noisy horizontal drags must produce zero pitch shift
  assert.equal(computePitchDelta(14, 0, false), 0);
  assert.equal(computePitchDelta(12, 1.5, false), 0);
  assert.equal(computePitchDelta(-15, -3.5, false), 0);
  assert.equal(computePitchDelta(0, 1.4, false), 0);

  // Intentional vertical drag tilts cleanly: drag up (dy < 0) raises camera pitch, drag down (dy > 0) lowers it
  const tiltUp = computePitchDelta(0, -18, false);
  const tiltDown = computePitchDelta(0, 18, false);
  assert.ok(tiltUp > 0, 'deliberate upward drag tilts pitch up');
  assert.ok(tiltDown < 0, 'deliberate downward drag tilts pitch down');
  assert.equal(tiltUp, -tiltDown);

  // Fine Aim locks pointer pitch completely so micro-aiming never wobbles perspective
  assert.equal(computePitchDelta(0, 24, true), 0);
  assert.equal(computePitchDelta(6, -18, true), 0);
});

test('play mode zoom clamps cleanly and drag up/down moves camera closer/farther along aim line', () => {
  assert.equal(clampPlayZoom(0.1), PLAY_CAMERA_ZOOM.minScale);
  assert.equal(clampPlayZoom(3.0), PLAY_CAMERA_ZOOM.maxScale);
  assert.equal(clampPlayZoom(Number.NaN), PLAY_CAMERA_ZOOM.defaultScale);

  assert.ok(computeZoomDelta(0, -18, false) > 0, 'drag up zooms out (larger scale)');
  assert.ok(computeZoomDelta(0, 18, false) < 0, 'drag down zooms in (smaller scale)');
  assert.equal(computeZoomDelta(14, 1.5, false), 0, 'horizontal drag suppresses accidental zoom');

  const cue = { x: 0.45, z: 6.52 };
  const aim = Math.PI;
  const zoomedIn = computePlayCameraPose(cue, aim, false, 16 / 9, PLAY_CAMERA_PITCH.defaultRad, PLAY_CAMERA_ZOOM.minScale);
  const normal = computePlayCameraPose(cue, aim, false, 16 / 9, PLAY_CAMERA_PITCH.defaultRad, PLAY_CAMERA_ZOOM.defaultScale);
  const zoomedOut = computePlayCameraPose(cue, aim, false, 16 / 9, PLAY_CAMERA_PITCH.defaultRad, PLAY_CAMERA_ZOOM.maxScale);

  const distIn = Math.hypot(zoomedIn.position.x - cue.x, zoomedIn.position.z - cue.z);
  const distNorm = Math.hypot(normal.position.x - cue.x, normal.position.z - cue.z);
  const distOut = Math.hypot(zoomedOut.position.x - cue.x, zoomedOut.position.z - cue.z);
  assert.ok(distIn < distNorm && distNorm < distOut, 'zoom scale moves camera closer/farther monotonically');
  assert.ok(zoomedIn.position.y > SNOOKER_TABLE_SPEC.railTopY + 0.4, 'zoomed in stays above rail top');
});

test('computeCutAngleCameraPose positions camera behind target ball looking down object-ball pot line', () => {
  const hitBall = { x: -1.5, z: -2.0 };
  const dirX = -Math.SQRT1_2;
  const dirZ = -Math.SQRT1_2;
  const pose = computeCutAngleCameraPose(hitBall, dirX, dirZ, 16 / 9);

  const toCamX = pose.position.x - hitBall.x;
  const toCamZ = pose.position.z - hitBall.z;
  const camDot = toCamX * dirX + toCamZ * dirZ;
  assert.ok(camDot < -2.5, 'camera must sit behind hitBall opposite object-ball travel direction');

  const toTargetX = pose.target.x - hitBall.x;
  const toTargetZ = pose.target.z - hitBall.z;
  const targetDot = toTargetX * dirX + toTargetZ * dirZ;
  assert.ok(targetDot > 4.0, 'camera must look ahead along object-ball travel direction');
  assert.ok(pose.position.y > SNOOKER_TABLE_SPEC.railTopY + 0.5, 'cut-angle peek stays safely above rail height');
});

test('computeArrowAimStep and clampRayToTableBed enforce fine steps and inner cushion bounds', () => {
  const tapNormal = computeArrowAimStep(1, false);
  const tapFine = computeArrowAimStep(1, true);
  assert.equal(tapNormal, AIM_TUNING.arrowTapStepRad);
  assert.equal(tapFine, AIM_TUNING.arrowTapStepRad * AIM_TUNING.fineAimMultiplier);

  const holdFine = computeArrowAimStep(-1, true, 0.5);
  assert.ok(Math.abs(holdFine - -AIM_TUNING.arrowHoldRadPerSec * AIM_TUNING.fineAimMultiplier * 0.5) < 1e-9);

  // Ray starting near right cushion aimed +X must stop exactly at bed inner edge (5 - BALL_RADIUS)
  const clamped = clampRayToTableBed(4.0, 0, 1, 0, AIM_TUNING.objectGuideLength, BALL_RADIUS);
  const maxAllowedX = SNOOKER_TABLE_SPEC.bedWidth / 2 - BALL_RADIUS;
  assert.ok(Math.abs(clamped.endX - maxAllowedX) < 1e-6);
  assert.equal(clamped.endZ, 0);
  assert.ok(clamped.length < 1.0);

  // Ray in open bed reaches full objectGuideLength
  const openRay = clampRayToTableBed(0, 5, 0, -1, AIM_TUNING.objectGuideLength, BALL_RADIUS);
  assert.ok(Math.abs(openRay.length - AIM_TUNING.objectGuideLength) < 1e-6);
  assert.ok(Math.abs(openRay.endZ - (5 - AIM_TUNING.objectGuideLength)) < 1e-6);
});

test('computeAimGuideVisibility hides Ghost Ball and split lines on close shots and reveals them on far shots', () => {
  assert.equal(computeAimGuideVisibility(0.5), 0);
  assert.equal(computeAimGuideVisibility(2.2), 0);
  assert.equal(computeAimGuideVisibility(AIM_GUIDE_DISTANCE.closeHideDist), 0);

  const midDist = (AIM_GUIDE_DISTANCE.closeHideDist + AIM_GUIDE_DISTANCE.farFullDist) / 2;
  const midVis = computeAimGuideVisibility(midDist);
  assert.ok(midVis > 0.45 && midVis < 0.55, `midpoint visibility should be ~0.5, got ${midVis}`);

  assert.equal(computeAimGuideVisibility(AIM_GUIDE_DISTANCE.farFullDist), 1);
  assert.equal(computeAimGuideVisibility(12.5), 1);
  assert.equal(computeAimGuideVisibility(Number.NaN), 0);
});

test('computeCueSpinFromOffset and computeCueSpinFromDelta clamp circle, invert screen Y, and snap center deadzone', () => {
  // Deadzone snap near center (< 14% of 66px)
  assert.deepEqual(computeCueSpinFromOffset(4, -3, 66), { x: 0, y: 0 });

  // Screen down (+dy) -> screw (-y); screen right (+dx) -> right English (+x)
  const screwRight = computeCueSpinFromOffset(33, 33, 66);
  assert.ok(Math.abs(screwRight.x - 0.5) < 1e-6);
  assert.ok(Math.abs(screwRight.y - -0.5) < 1e-6);

  // Far beyond radius clamps to unit circle
  const clamped = computeCueSpinFromOffset(120, -120, 66);
  assert.ok(Math.abs(Math.hypot(clamped.x, clamped.y) - 1) < 1e-6);
  assert.ok(clamped.x > 0 && clamped.y > 0);

  // Delta continuation from existing spin (0, 0) dragging down 50px on 66px radius -> strong screw
  const deltaScrew = computeCueSpinFromDelta(0, 0, 0, 50, 66);
  assert.equal(deltaScrew.x, 0);
  assert.ok(deltaScrew.y < -0.7 && deltaScrew.y > -0.8);

  // Delta drags across center cleanly snaps at deadzone
  assert.deepEqual(computeCueSpinFromDelta(0.5, 0, -33, 0, 66), { x: 0, y: 0 });
});

test('formatCueSpinLabel formats Thai spin labels and numeric breakdown accurately', () => {
  assert.deepEqual(formatCueSpinLabel(0, 0), { title: 'จุดกลาง', detail: 'แทงกลางลูก' });
  assert.deepEqual(formatCueSpinLabel(0, 0.8), { title: 'ตามลูก', detail: 'บน 80%' });
  assert.deepEqual(formatCueSpinLabel(0, -0.4), { title: 'สกรูเบา', detail: 'ล่าง 40%' });
  assert.deepEqual(formatCueSpinLabel(0.25, -0.85), { title: 'สกรูเต็ม', detail: 'ล่าง 85% · ขวา 25%' });
  assert.deepEqual(formatCueSpinLabel(-0.7, 0.1), { title: 'ไซด์ซ้าย', detail: 'บน 10% · ซ้าย 70%' });
  assert.deepEqual(formatCueSpinLabel(0.75, 0), { title: 'ไซด์ขวา', detail: 'ขวา 75%' });
});

test('getPlayFramePlacements spots all 22 balls on table bed including yellow on baulk corner', () => {
  const playBalls = getPlayFramePlacements();
  assert.equal(playBalls.length, 22);
  const yellow = playBalls.find((b) => b.id === 'yellow');
  assert.ok(yellow);
  assert.equal(yellow.x, SNOOKER_TABLE_SPEC.spots.yellow.x);
  assert.equal(yellow.y, BALL_RADIUS);
  assert.equal(yellow.z, SNOOKER_TABLE_SPEC.spots.yellow.z);
  for (const b of playBalls) {
    assert.equal(b.y, BALL_RADIUS, `${b.id} must sit on bed top in play frame`);
  }
});

test('resolveColourRespotPosition follows WPBSA 3.7: own spot -> highest free spot -> top-cushion line', () => {
  const mkBall = (id: string, x: number, z: number, pocketedId?: string): PhysicsBall => ({
    id,
    x,
    y: pocketedId ? -0.6 : BALL_RADIUS,
    z,
    vx: 0,
    vz: 0,
    pocketedId,
    pocketStage: pocketedId ? 'rest' : undefined,
    pocketSlot: pocketedId ? 0 : undefined,
  });

  // 1. Own spot free -> Blue spots on (0, 0)
  const ballsClear: PhysicsBall[] = [
    mkBall('cue', 0.4, 6.5),
    mkBall('blue', 5.2, 0, 'mid-right'),
  ];
  const ownSpotRes = resolveColourRespotPosition('blue', ballsClear);
  assert.equal(ownSpotRes.spotUsed, 'blue');
  assert.equal(ownSpotRes.x, SNOOKER_TABLE_SPEC.spots.blue.x);
  assert.equal(ownSpotRes.z, SNOOKER_TABLE_SPEC.spots.blue.z);

  // 2. Blue spot occupied by Red, Black & Pink free -> Blue takes Black spot (highest value)
  const ballsBlueBlocked: PhysicsBall[] = [
    mkBall('cue', 0.4, 6.5),
    mkBall('red_1', SNOOKER_TABLE_SPEC.spots.blue.x, SNOOKER_TABLE_SPEC.spots.blue.z),
    mkBall('blue', 5.2, 0, 'mid-right'),
  ];
  const highestRes = resolveColourRespotPosition('blue', ballsBlueBlocked);
  assert.equal(highestRes.spotUsed, 'black');
  assert.equal(highestRes.x, SNOOKER_TABLE_SPEC.spots.black.x);
  assert.equal(highestRes.z, SNOOKER_TABLE_SPEC.spots.black.z);

  // 3. All 6 spots occupied -> Blue places on center line as close as possible toward Top Cushion (-Z)
  const allSpotsBlocked: PhysicsBall[] = [
    mkBall('red_1', SNOOKER_TABLE_SPEC.spots.black.x, SNOOKER_TABLE_SPEC.spots.black.z),
    mkBall('red_2', SNOOKER_TABLE_SPEC.spots.pink.x, SNOOKER_TABLE_SPEC.spots.pink.z),
    mkBall('red_3', SNOOKER_TABLE_SPEC.spots.blue.x, SNOOKER_TABLE_SPEC.spots.blue.z),
    mkBall('red_4', SNOOKER_TABLE_SPEC.spots.brown.x, SNOOKER_TABLE_SPEC.spots.brown.z),
    mkBall('red_5', SNOOKER_TABLE_SPEC.spots.green.x, SNOOKER_TABLE_SPEC.spots.green.z),
    mkBall('red_6', SNOOKER_TABLE_SPEC.spots.yellow.x, SNOOKER_TABLE_SPEC.spots.yellow.z),
    mkBall('blue', 5.2, 0, 'mid-right'),
  ];
  const lineRes = resolveColourRespotPosition('blue', allSpotsBlocked);
  assert.equal(lineRes.spotUsed, 'top_line');
  assert.equal(lineRes.x, SNOOKER_TABLE_SPEC.spots.blue.x);
  assert.ok(
    lineRes.z < SNOOKER_TABLE_SPEC.spots.blue.z &&
      Math.abs(lineRes.z - (SNOOKER_TABLE_SPEC.spots.blue.z - (BALL_RADIUS * 2 + 0.003))) < 0.02,
    `expected Blue just toward -Z top cushion from its spot, got z=${lineRes.z}`,
  );
});

test('respotColourBallsInOrder prioritizes highest-value colour first and compacts remaining pocket slots', () => {
  const balls: PhysicsBall[] = [
    { id: 'cue', x: 0.4, y: BALL_RADIUS, z: 6.5, vx: 0, vz: 0 },
    // Blue spot blocked by Red
    { id: 'red_1', x: SNOOKER_TABLE_SPEC.spots.blue.x, y: BALL_RADIUS, z: SNOOKER_TABLE_SPEC.spots.blue.z, vx: 0, vz: 0 },
    // Black and Blue potted in same pocket along with red_2
    { id: 'blue', x: 5.5, y: -0.69, z: 9.1, vx: 0, vz: 0, pocketedId: 'bottom-right', pocketStage: 'rest', pocketSlot: 0, pocketProgress: 2 },
    { id: 'red_2', x: 5.5, y: -0.69, z: 8.8, vx: 0, vz: 0, pocketedId: 'bottom-right', pocketStage: 'rest', pocketSlot: 1, pocketProgress: 2 },
    { id: 'black', x: 5.5, y: -0.69, z: 8.5, vx: 0, vz: 0, pocketedId: 'bottom-right', pocketStage: 'rest', pocketSlot: 2, pocketProgress: 2 },
  ];

  // Even though ['blue', 'black'] passed in low-to-high order, Black must respot first onto Black spot,
  // forcing Blue to take Pink spot (highest remaining free spot)!
  const records = respotColourBallsInOrder(['blue', 'black'], balls);
  assert.equal(records.length, 2);
  assert.equal(records[0].ballId, 'black');
  assert.equal(records[0].spotUsed, 'black');
  assert.equal(records[1].ballId, 'blue');
  assert.equal(records[1].spotUsed, 'pink');

  const blackBall = balls.find((b) => b.id === 'black')!;
  const blueBall = balls.find((b) => b.id === 'blue')!;
  const red2 = balls.find((b) => b.id === 'red_2')!;
  assert.equal(blackBall.pocketedId, undefined);
  assert.equal(blueBall.pocketedId, undefined);
  assert.equal(red2.pocketedId, 'bottom-right');
  assert.equal(red2.pocketSlot, 0, 'remaining red on runner rail must compact to slot 0');
});

test('evaluateSnookerShotOutcome enforces alternating Red-Colour cycle, post-last-red colour, clearing order, and fouls', () => {
  const mkTable = (redsLeft: number, coloursMissing: string[] = []): PhysicsBall[] => {
    const arr: PhysicsBall[] = [
      { id: 'cue', x: 0, y: BALL_RADIUS, z: 6, vx: 0, vz: 0 },
    ];
    for (let i = 1; i <= 15; i++) {
      arr.push({
        id: `red_${i}`,
        x: -3 + i * 0.35,
        y: i <= redsLeft ? BALL_RADIUS : -0.69,
        z: -5,
        vx: 0,
        vz: 0,
        pocketedId: i <= redsLeft ? undefined : 'top-left',
      });
    }
    for (const cid of ['yellow', 'green', 'brown', 'blue', 'pink', 'black'] as const) {
      const gone = coloursMissing.includes(cid);
      arr.push({
        id: cid,
        x: SNOOKER_TABLE_SPEC.spots[cid].x,
        y: gone ? -0.69 : BALL_RADIUS,
        z: SNOOKER_TABLE_SPEC.spots[cid].z,
        vx: 0,
        vz: 0,
        pocketedId: gone ? 'top-right' : undefined,
      });
    }
    return arr;
  };

  let frame = createInitialSnookerFrameState();

  // 1. Pot Red_15 cleanly -> +1, break=1, next target='colour'
  let res = evaluateSnookerShotOutcome(
    frame,
    { firstContactBallId: 'red_15', pocketedIds: ['red_15'], cueScratched: false },
    mkTable(14),
  );
  frame = res.nextState;
  assert.equal(res.isFoul, false);
  assert.deepEqual(res.coloursToRespot, []);
  assert.equal(frame.playerScore, 1);
  assert.equal(frame.currentBreak, 1);
  assert.equal(frame.target, 'colour');

  // 2. Pot Black cleanly -> +7, break=8, Black respots, next target='red'
  res = evaluateSnookerShotOutcome(
    frame,
    { firstContactBallId: 'black', pocketedIds: ['black'], cueScratched: false },
    mkTable(14, ['black']),
  );
  frame = res.nextState;
  assert.equal(res.isFoul, false);
  assert.deepEqual(res.coloursToRespot, ['black']);
  assert.equal(frame.playerScore, 8);
  assert.equal(frame.currentBreak, 8);
  assert.equal(frame.target, 'red');

  // 3. Foul: scratch when potting Blue on Red turn -> opponent +5, break resets, Blue respots!
  res = evaluateSnookerShotOutcome(
    frame,
    { firstContactBallId: 'red_14', pocketedIds: ['blue', 'cue'], cueScratched: true },
    mkTable(14, ['blue']),
  );
  frame = res.nextState;
  assert.equal(res.isFoul, true);
  assert.deepEqual(res.coloursToRespot, ['blue']);
  assert.equal(frame.opponentScore, 5);
  assert.equal(frame.currentBreak, 0);
  assert.equal(frame.playerScore, 8);
  assert.equal(frame.target, 'red');

  // 4. Last Red potted -> still entitled to free Colour shot (`post_last_red_colour`)
  res = evaluateSnookerShotOutcome(
    frame,
    { firstContactBallId: 'red_1', pocketedIds: ['red_1'], cueScratched: false },
    mkTable(0),
  );
  frame = res.nextState;
  assert.equal(frame.phase, 'post_last_red_colour');
  assert.equal(frame.target, 'colour');

  // 5. Pot Pink after last red -> Pink respots and transitions to `clearing` starting at `yellow`
  res = evaluateSnookerShotOutcome(
    frame,
    { firstContactBallId: 'pink', pocketedIds: ['pink'], cueScratched: false },
    mkTable(0, ['pink']),
  );
  frame = res.nextState;
  assert.deepEqual(res.coloursToRespot, ['pink']);
  assert.equal(frame.phase, 'clearing');
  assert.equal(frame.target, 'yellow');

  // 6. Clearing Yellow cleanly -> does NOT respot Yellow, advances to `green`
  res = evaluateSnookerShotOutcome(
    frame,
    { firstContactBallId: 'yellow', pocketedIds: ['yellow'], cueScratched: false },
    mkTable(0, ['yellow']),
  );
  frame = res.nextState;
  assert.deepEqual(res.coloursToRespot, []);
  assert.equal(frame.phase, 'clearing');
  assert.equal(frame.target, 'green');

  // 7. Foul during clearing: hit Blue instead of Green and pot Green -> opponent +5, Green respots, stays `green`
  res = evaluateSnookerShotOutcome(
    frame,
    { firstContactBallId: 'blue', pocketedIds: ['green'], cueScratched: false },
    mkTable(0, ['yellow', 'green']),
  );
  frame = res.nextState;
  assert.equal(res.isFoul, true);
  assert.deepEqual(res.coloursToRespot, ['green']);
  assert.equal(frame.opponentScore, 10);
  assert.equal(frame.target, 'green');
});

test('computeRemainingPointsOnTable calculates exact maximum points across all snooker frame phases', () => {
  const mkTable = (redsLeft: number, coloursMissing: string[] = []): PhysicsBall[] => {
    const arr: PhysicsBall[] = [{ id: 'cue', x: 0, y: BALL_RADIUS, z: 6, vx: 0, vz: 0 }];
    for (let i = 1; i <= 15; i++) {
      arr.push({
        id: `red_${i}`,
        x: -3 + i * 0.35,
        y: i <= redsLeft ? BALL_RADIUS : -0.69,
        z: -5,
        vx: 0,
        vz: 0,
        pocketedId: i <= redsLeft ? undefined : 'top-left',
      });
    }
    for (const cid of ['yellow', 'green', 'brown', 'blue', 'pink', 'black'] as const) {
      const gone = coloursMissing.includes(cid);
      arr.push({
        id: cid,
        x: SNOOKER_TABLE_SPEC.spots[cid].x,
        y: gone ? -0.69 : BALL_RADIUS,
        z: SNOOKER_TABLE_SPEC.spots[cid].z,
        vx: 0,
        vz: 0,
        pocketedId: gone ? 'top-right' : undefined,
      });
    }
    return arr;
  };

  assert.equal(computeRemainingPointsOnTable({ phase: 'reds_cycle' }, mkTable(15)), 147);
  assert.equal(computeRemainingPointsOnTable({ phase: 'reds_cycle' }, mkTable(1)), 35);
  assert.equal(computeRemainingPointsOnTable({ phase: 'post_last_red_colour' }, mkTable(0)), 34);
  assert.equal(computeRemainingPointsOnTable({ phase: 'clearing' }, mkTable(0)), 27);
  assert.equal(
    computeRemainingPointsOnTable({ phase: 'clearing' }, mkTable(0, ['yellow', 'green', 'brown'])),
    18,
  );
  assert.equal(
    computeRemainingPointsOnTable(
      { phase: 'clearing' },
      mkTable(0, ['yellow', 'green', 'brown', 'blue', 'pink']),
    ),
    7,
  );
  assert.equal(computeRemainingPointsOnTable({ phase: 'frame_over' }, mkTable(0)), 0);
});

test('isCueBallSnookered enforces WPBSA Rule 3.10 full-ball edge visibility', () => {
  const cue: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 6, vx: 0, vz: 0 };
  const red1: PhysicsBall = { id: 'red_1', x: 0, y: BALL_RADIUS, z: -2, vx: 0, vz: 0 };

  // 1. Open table -> not snookered
  assert.equal(isCueBallSnookered(cue, [cue, red1], 'red'), false);

  // 2. Blue directly between cue and red -> snookered
  const blueCenter: PhysicsBall = { id: 'blue', x: 0, y: BALL_RADIUS, z: 2, vx: 0, vz: 0 };
  assert.equal(isCueBallSnookered(cue, [cue, red1, blueCenter], 'red'), true);

  // 3. Partial snooker: Blue clips only the left extreme edge of red_1 -> still snookered (WPBSA 3.10)
  const bluePartial: PhysicsBall = {
    id: 'blue',
    x: -BALL_RADIUS * 1.4,
    y: BALL_RADIUS,
    z: 2,
    vx: 0,
    vz: 0,
  };
  assert.equal(isCueBallSnookered(cue, [cue, red1, bluePartial], 'red'), true);

  // 4. Second unblocked Red elsewhere on table -> NOT snookered on Reds
  const redOpen: PhysicsBall = { id: 'red_2', x: 3.0, y: BALL_RADIUS, z: -2, vx: 0, vz: 0 };
  assert.equal(isCueBallSnookered(cue, [cue, red1, blueCenter, redOpen], 'red'), false);

  // 5. Clearing phase: snookered on Yellow behind Pink -> snookered on 'yellow', not on 'colour'
  const yellow: PhysicsBall = { id: 'yellow', x: 1.642, y: BALL_RADIUS, z: 5.87, vx: 0, vz: 0 };
  const pinkBlock: PhysicsBall = { id: 'pink', x: 0.821, y: BALL_RADIUS, z: 5.935, vx: 0, vz: 0 };
  assert.equal(isCueBallSnookered(cue, [cue, yellow, pinkBlock], 'yellow'), true);
});

test('Free Ball scoring, respotting, and remaining points bonus follow WPBSA rules', () => {
  const mkTable = (redsLeft: number, coloursMissing: string[] = []): PhysicsBall[] => {
    const arr: PhysicsBall[] = [{ id: 'cue', x: 0, y: BALL_RADIUS, z: 6, vx: 0, vz: 0 }];
    for (let i = 1; i <= 15; i++) {
      arr.push({
        id: `red_${i}`,
        x: -3 + i * 0.35,
        y: i <= redsLeft ? BALL_RADIUS : -0.69,
        z: -5,
        vx: 0,
        vz: 0,
        pocketedId: i <= redsLeft ? undefined : 'top-left',
      });
    }
    for (const cid of ['yellow', 'green', 'brown', 'blue', 'pink', 'black'] as const) {
      const gone = coloursMissing.includes(cid);
      arr.push({
        id: cid,
        x: SNOOKER_TABLE_SPEC.spots[cid].x,
        y: gone ? -0.69 : BALL_RADIUS,
        z: SNOOKER_TABLE_SPEC.spots[cid].z,
        vx: 0,
        vz: 0,
        pocketedId: gone ? 'top-right' : undefined,
      });
    }
    return arr;
  };

  assert.equal(getFreeBallPointValue({ phase: 'reds_cycle', target: 'red' }), 1);
  assert.equal(getFreeBallPointValue({ phase: 'clearing', target: 'pink' }), 6);

  // Free Ball adds +8 when reds remain (possible 155 break) and +target when clearing
  assert.equal(
    computeRemainingPointsOnTable({ phase: 'reds_cycle', target: 'red', freeBallActive: true }, mkTable(15)),
    155,
  );
  assert.equal(
    computeRemainingPointsOnTable(
      { phase: 'clearing', target: 'pink', freeBallActive: true },
      mkTable(0, ['yellow', 'green', 'brown', 'blue']),
    ),
    19, // pink (6) + black (7) + free ball pink (6)
  );

  // 1. Free Ball on Reds: pot Blue as nominated red -> +1 pt, Blue respots, next target = colour
  const redFreeRes = evaluateSnookerShotOutcome(
    {
      phase: 'reds_cycle',
      target: 'red',
      playerScore: 10,
      opponentScore: 4,
      currentBreak: 0,
      highBreak: 0,
      redsRemaining: 10,
      freeBallActive: true,
      lastEvent: null,
    },
    { firstContactBallId: 'blue', pocketedIds: ['blue'], cueScratched: false },
    mkTable(10, ['blue']),
  );
  assert.equal(redFreeRes.isFoul, false);
  assert.deepEqual(redFreeRes.coloursToRespot, ['blue']);
  assert.equal(redFreeRes.nextState.playerScore, 11);
  assert.equal(redFreeRes.nextState.currentBreak, 1);
  assert.equal(redFreeRes.nextState.target, 'colour');
  assert.equal(redFreeRes.nextState.freeBallActive, false);
  assert.equal(redFreeRes.nextState.lastEvent?.wasFreeBall, true);

  // 2. Free Ball during clearing on Yellow: pot Brown -> +2 pts, Brown respots, target stays 'yellow'
  const clearFreeRes = evaluateSnookerShotOutcome(
    {
      phase: 'clearing',
      target: 'yellow',
      playerScore: 40,
      opponentScore: 30,
      currentBreak: 0,
      highBreak: 20,
      redsRemaining: 0,
      freeBallActive: true,
      lastEvent: null,
    },
    { firstContactBallId: 'brown', pocketedIds: ['brown'], cueScratched: false },
    mkTable(0, ['brown']),
  );
  assert.equal(clearFreeRes.isFoul, false);
  assert.deepEqual(clearFreeRes.coloursToRespot, ['brown']);
  assert.equal(clearFreeRes.nextState.playerScore, 42);
  assert.equal(clearFreeRes.nextState.target, 'yellow');
  assert.equal(clearFreeRes.nextState.phase, 'clearing');
  assert.equal(clearFreeRes.nextState.freeBallActive, false);

  // 3. Free Ball foul: hit Blue, also pot Pink -> foul (6 pts), both Blue and Pink respot
  const foulFreeRes = evaluateSnookerShotOutcome(
    {
      phase: 'reds_cycle',
      target: 'red',
      playerScore: 10,
      opponentScore: 4,
      currentBreak: 0,
      highBreak: 0,
      redsRemaining: 10,
      freeBallActive: true,
      lastEvent: null,
    },
    { firstContactBallId: 'blue', pocketedIds: ['blue', 'pink'], cueScratched: false },
    mkTable(10, ['blue', 'pink']),
  );
  assert.equal(foulFreeRes.isFoul, true);
  assert.equal(foulFreeRes.nextState.opponentScore, 10);
  assert.deepEqual(foulFreeRes.coloursToRespot.sort(), ['blue', 'pink']);
});

test('evaluateAimTargetValidity flags valid, foul, free_ball, and none correctly', () => {
  assert.equal(
    evaluateAimTargetValidity('cushion', undefined, {
      phase: 'reds_cycle',
      target: 'red',
      freeBallActive: false,
    }),
    'none',
  );
  assert.equal(
    evaluateAimTargetValidity('ball', 'red_3', {
      phase: 'reds_cycle',
      target: 'red',
      freeBallActive: false,
    }),
    'valid',
  );
  assert.equal(
    evaluateAimTargetValidity('ball', 'blue', {
      phase: 'reds_cycle',
      target: 'red',
      freeBallActive: false,
    }),
    'foul',
  );
  assert.equal(
    evaluateAimTargetValidity('ball', 'blue', {
      phase: 'reds_cycle',
      target: 'red',
      freeBallActive: true,
    }),
    'free_ball',
  );
  assert.equal(
    evaluateAimTargetValidity('ball', 'pink', {
      phase: 'clearing',
      target: 'yellow',
      freeBallActive: false,
    }),
    'foul',
  );
  assert.equal(
    evaluateAimTargetValidity('ball', 'black', {
      phase: 'respotted_black',
      target: 'black',
      freeBallActive: false,
    }),
    'valid',
  );
});

test('detectTouchingBalls and WPBSA Rule 3.11 allow playing away from a touching ball-on', () => {
  const cue: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 };
  const redTouch: PhysicsBall = {
    id: 'red_1',
    x: 0,
    y: BALL_RADIUS,
    z: -(BALL_RADIUS * 2 + 0.005),
    vx: 0,
    vz: 0,
  };
  const pinkFar: PhysicsBall = { id: 'pink', x: 1.5, y: BALL_RADIUS, z: 1.5, vx: 0, vz: 0 };

  const touchRedOn = detectTouchingBalls(cue, [cue, redTouch, pinkFar], 'red', 'reds_cycle', false);
  assert.deepEqual(touchRedOn.allTouchingIds, ['red_1']);
  assert.deepEqual(touchRedOn.touchingOnIds, ['red_1']);

  const touchWrongPhase = detectTouchingBalls(cue, [cue, redTouch, pinkFar], 'colour', 'reds_cycle', false);
  assert.deepEqual(touchWrongPhase.allTouchingIds, ['red_1']);
  assert.deepEqual(touchWrongPhase.touchingOnIds, []);

  // Playing away cleanly without hitting any ball after shot does NOT foul when touching red-on
  const playAway = evaluateSnookerShotOutcome(
    {
      phase: 'reds_cycle',
      target: 'red',
      playerScore: 10,
      opponentScore: 0,
      currentBreak: 0,
      highBreak: 10,
      redsRemaining: 1,
      freeBallActive: false,
      lastEvent: null,
    },
    {
      firstContactBallId: null,
      pocketedIds: [],
      cueScratched: false,
      touchingOnBallIds: ['red_1'],
    },
    [cue, redTouch, pinkFar],
  );
  assert.equal(playAway.isFoul, false);
  assert.equal(playAway.nextState.lastEvent?.type, 'miss');

  // Playing away while accidentally potting a wrong colour still fouls
  const playAwayFoulPot = evaluateSnookerShotOutcome(
    {
      phase: 'reds_cycle',
      target: 'red',
      playerScore: 10,
      opponentScore: 0,
      currentBreak: 0,
      highBreak: 10,
      redsRemaining: 1,
      freeBallActive: false,
      lastEvent: null,
    },
    {
      firstContactBallId: null,
      pocketedIds: ['pink'],
      cueScratched: false,
      touchingOnBallIds: ['red_1'],
    },
    [cue, redTouch],
  );
  assert.equal(playAwayFoulPot.isFoul, true);
  assert.deepEqual(playAwayFoulPot.coloursToRespot, ['pink']);
});

test('respotted_black phase handles safety, pot win, and foul loss cleanly', () => {
  const blackOnTable: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 6.5, vx: 0, vz: 0 },
    { id: 'black', x: 0, y: BALL_RADIUS, z: -8.1, vx: 0, vz: 0 },
  ];
  assert.equal(computeRemainingPointsOnTable({ phase: 'respotted_black' }, blackOnTable), 7);

  // Clean safety stays respotted_black
  const safetyRes = evaluateSnookerShotOutcome(
    {
      phase: 'respotted_black',
      target: 'black',
      playerScore: 50,
      opponentScore: 50,
      currentBreak: 0,
      highBreak: 20,
      redsRemaining: 0,
      freeBallActive: false,
      lastEvent: null,
    },
    { firstContactBallId: 'black', pocketedIds: [], cueScratched: false },
    blackOnTable,
  );
  assert.equal(safetyRes.isFoul, false);
  assert.equal(safetyRes.nextState.phase, 'respotted_black');
  assert.equal(safetyRes.nextState.target, 'black');

  // Potting black ends frame immediately (+7)
  const potRes = evaluateSnookerShotOutcome(
    {
      phase: 'respotted_black',
      target: 'black',
      playerScore: 50,
      opponentScore: 50,
      currentBreak: 0,
      highBreak: 20,
      redsRemaining: 0,
      freeBallActive: false,
      lastEvent: null,
    },
    { firstContactBallId: 'black', pocketedIds: ['black'], cueScratched: false },
    [blackOnTable[0]],
  );
  assert.equal(potRes.isFoul, false);
  assert.equal(potRes.nextState.playerScore, 57);
  assert.equal(potRes.nextState.phase, 'frame_over');

  // Foul during respotted_black awards +7 to opponent and ends frame immediately
  const foulRes = evaluateSnookerShotOutcome(
    {
      phase: 'respotted_black',
      target: 'black',
      playerScore: 50,
      opponentScore: 50,
      currentBreak: 0,
      highBreak: 20,
      redsRemaining: 0,
      freeBallActive: false,
      lastEvent: null,
    },
    { firstContactBallId: null, pocketedIds: [], cueScratched: true },
    blackOnTable,
  );
  assert.equal(foulRes.isFoul, true);
  assert.equal(foulRes.nextState.opponentScore, 57);
  assert.equal(foulRes.nextState.phase, 'frame_over');
  assert.deepEqual(foulRes.coloursToRespot, []);
});

test('final black foul (WPBSA 3.4(a)): cue scratch ends frame immediately with +7 penalty and no respot', () => {
  const blackOnTable: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 6.5, vx: 0, vz: 0, pocketedId: 'top-left' },
    { id: 'black', x: 0, y: BALL_RADIUS, z: -8.1, vx: 0, vz: 0 },
  ];
  const baseState = {
    phase: 'clearing' as const,
    target: 'black' as const,
    playerScore: 50,
    opponentScore: 40,
    currentBreak: 0,
    highBreak: 20,
    redsRemaining: 0,
    freeBallActive: false,
    lastEvent: null,
  };

  // Scratch while leaving black on table
  const scratchRes = evaluateSnookerShotOutcome(
    baseState,
    { firstContactBallId: 'black', pocketedIds: ['cue'], cueScratched: true },
    blackOnTable,
  );
  assert.equal(scratchRes.isFoul, true);
  assert.equal(scratchRes.nextState.opponentScore, 47);
  assert.equal(scratchRes.nextState.playerScore, 50);
  assert.equal(scratchRes.nextState.phase, 'frame_over');
  assert.equal(scratchRes.nextState.target, 'none');
  assert.deepEqual(scratchRes.coloursToRespot, []);

  // Scratch while also potting the final black -> still frame_over, no redundant respot (tie-break handled by applyShotToMatchState)
  const scratchAndPotBlackRes = evaluateSnookerShotOutcome(
    baseState,
    { firstContactBallId: 'black', pocketedIds: ['black', 'cue'], cueScratched: true },
    [{ ...blackOnTable[0] }, { ...blackOnTable[1], pocketedId: 'top-right', y: -0.69 }],
  );
  assert.equal(scratchAndPotBlackRes.isFoul, true);
  assert.equal(scratchAndPotBlackRes.nextState.opponentScore, 47);
  assert.equal(scratchAndPotBlackRes.nextState.phase, 'frame_over');
  assert.equal(scratchAndPotBlackRes.nextState.target, 'none');
  assert.deepEqual(scratchAndPotBlackRes.coloursToRespot, []);
});

test('final black foul (WPBSA 3.4(a)): failing to hit black ends frame immediately with +7 penalty', () => {
  const blackOnTable: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 6.5, vx: 0, vz: 0 },
    { id: 'black', x: 0, y: BALL_RADIUS, z: -8.1, vx: 0, vz: 0 },
  ];
  const missRes = evaluateSnookerShotOutcome(
    {
      phase: 'clearing',
      target: 'black',
      playerScore: 45,
      opponentScore: 40,
      currentBreak: 0,
      highBreak: 15,
      redsRemaining: 0,
      freeBallActive: false,
      lastEvent: null,
    },
    { firstContactBallId: null, pocketedIds: [], cueScratched: false },
    blackOnTable,
  );
  assert.equal(missRes.isFoul, true);
  assert.equal(missRes.nextState.opponentScore, 47);
  assert.equal(missRes.nextState.phase, 'frame_over');
  assert.equal(missRes.nextState.target, 'none');
  assert.deepEqual(missRes.coloursToRespot, []);
});

test('final black foul (WPBSA 3.4(a)): wrong first contact telemetry ends frame immediately with +7 penalty', () => {
  // Note: when only cue and black remain physically on the table, no other ball exists to strike first.
  // This simulates telemetry reporting another ball ('pink') as first contact during the final black.
  const blackOnTable: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 6.5, vx: 0, vz: 0 },
    { id: 'black', x: 0, y: BALL_RADIUS, z: -8.1, vx: 0, vz: 0 },
  ];
  const wrongHitRes = evaluateSnookerShotOutcome(
    {
      phase: 'clearing',
      target: 'black',
      playerScore: 50,
      opponentScore: 40,
      currentBreak: 0,
      highBreak: 15,
      redsRemaining: 0,
      freeBallActive: false,
      lastEvent: null,
    },
    { firstContactBallId: 'pink', pocketedIds: [], cueScratched: false },
    blackOnTable,
  );
  assert.equal(wrongHitRes.isFoul, true);
  assert.equal(wrongHitRes.nextState.opponentScore, 47);
  assert.equal(wrongHitRes.nextState.lastEvent?.reason, 'ต้องโดนลูกดำก่อน');
  assert.equal(wrongHitRes.nextState.phase, 'frame_over');
  assert.equal(wrongHitRes.nextState.target, 'none');
  assert.deepEqual(wrongHitRes.coloursToRespot, []);
});

test('final black legal pot still ends frame immediately (+7, frame_over)', () => {
  const cueOnly: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 6.5, vx: 0, vz: 0 },
  ];
  const potRes = evaluateSnookerShotOutcome(
    {
      phase: 'clearing',
      target: 'black',
      playerScore: 50,
      opponentScore: 40,
      currentBreak: 0,
      highBreak: 20,
      redsRemaining: 0,
      freeBallActive: false,
      lastEvent: null,
    },
    { firstContactBallId: 'black', pocketedIds: ['black'], cueScratched: false },
    cueOnly,
  );
  assert.equal(potRes.isFoul, false);
  assert.equal(potRes.nextState.playerScore, 57);
  assert.equal(potRes.nextState.phase, 'frame_over');
  assert.equal(potRes.nextState.target, 'none');
  assert.deepEqual(potRes.coloursToRespot, []);
});












