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
  PLAY_CAMERA_PITCH,
  clampPlayPitch,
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
  clampCueBallInDZone,
  getSnookerBallPointValue,
  getSnookerBallLabel,
  createInitialScoreState,
  applyPocketedBallScore,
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
  assert.ok(Math.abs(seventy - 18.0) < 0.05, `70% power should match previous 100% (18.0), got ${seventy}`);
  assert.equal(high, WPBSA_STANDARDS.maxShotSpeedUnits);
  assert.equal(high, 31.3);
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

test('play mode vertical elevation clamps cleanly (~11-35.5 deg) and lifts height & look-ahead monotonically', () => {
  assert.equal(clampPlayPitch(0.01), PLAY_CAMERA_PITCH.minRad);
  assert.equal(clampPlayPitch(1.4), PLAY_CAMERA_PITCH.maxRad);
  assert.equal(clampPlayPitch(Number.NaN), PLAY_CAMERA_PITCH.defaultRad);

  const cue = { x: 0.45, z: 6.52 };
  const aim = Math.PI * 0.85; // angled toward top-left
  const low = computePlayCameraPose(cue, aim, false, 16 / 9, PLAY_CAMERA_PITCH.minRad);
  const mid = computePlayCameraPose(cue, aim, false, 16 / 9, PLAY_CAMERA_PITCH.defaultRad);
  const high = computePlayCameraPose(cue, aim, false, 16 / 9, PLAY_CAMERA_PITCH.maxRad);

  assert.ok(low.position.y > SNOOKER_TABLE_SPEC.railTopY + 0.5, 'low eye-level must stay safely above rail top');
  assert.ok(mid.position.y > low.position.y, 'default stance must be higher than low crouch');
  assert.ok(high.position.y > mid.position.y, 'standing peek (~35 deg) must elevate cleanly above default stance');

  const dirX = Math.sin(aim);
  const dirZ = Math.cos(aim);
  const lowReach = (low.target.x - cue.x) * dirX + (low.target.z - cue.z) * dirZ;
  const highReach = (high.target.x - cue.x) * dirX + (high.target.z - cue.z) * dirZ;
  assert.ok(highReach > lowReach, 'elevated peek must extend look-ahead down the aim line toward pockets');

  for (const pose of [low, mid, high]) {
    const camAhead = (pose.position.x - cue.x) * dirX + (pose.position.z - cue.z) * dirZ;
    assert.ok(camAhead < -3.0, 'camera must remain anchored behind the cue ball opposite aim direction');
  }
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






