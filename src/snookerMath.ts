export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TableSpec {
  bedWidth: number;
  bedLength: number;
  bedTopY: number;
  cushionHeight: number;
  cushionDepth: number;
  railWidth: number;
  railTopY: number;
  baulkZ: number;
  dRadius: number;
  spots: {
    yellow: Vec3;
    green: Vec3;
    brown: Vec3;
    blue: Vec3;
    pink: Vec3;
    black: Vec3;
  };
  pockets: {
    id: string;
    x: number;
    z: number;
    radius: number;
    type: 'corner' | 'middle';
  }[];
}

export const SNOOKER_TABLE_SPEC: TableSpec = {
  bedWidth: 10,
  bedLength: 20,
  bedTopY: 0,
  cushionHeight: 0.218,
  cushionDepth: 0.44,
  railWidth: 0.5,
  railTopY: 0.235,
  baulkZ: 5.87,
  dRadius: 1.642,
  spots: {
    yellow: { x: 1.642, y: 0.005, z: 5.87 },
    green: { x: -1.642, y: 0.005, z: 5.87 },
    brown: { x: 0, y: 0.005, z: 5.87 },
    blue: { x: 0, y: 0.005, z: 0 },
    pink: { x: 0, y: 0.005, z: -5 },
    black: { x: 0, y: 0.005, z: -8.184 },
  },
  pockets: [
    { id: 'top-left', x: -5.2, z: -10.2, radius: 0.28, type: 'corner' },
    { id: 'top-right', x: 5.2, z: -10.2, radius: 0.28, type: 'corner' },
    { id: 'mid-left', x: -5.22, z: 0, radius: 0.265, type: 'middle' },
    { id: 'mid-right', x: 5.22, z: 0, radius: 0.265, type: 'middle' },
    { id: 'bottom-left', x: -5.2, z: 10.2, radius: 0.28, type: 'corner' },
    { id: 'bottom-right', x: 5.2, z: 10.2, radius: 0.28, type: 'corner' },
  ],
};

export const BALL_RADIUS = 0.1476;

export const YELLOW_IN_POCKET = { x: 5.661, y: -0.690, z: 9.096 };

export interface BallPlacement {
  id: string;
  color: number;
  x: number;
  y: number;
  z: number;
}

export function getStandardSnookerBallPlacements(r = BALL_RADIUS): BallPlacement[] {
  const balls: BallPlacement[] = [
    { id: 'cue', color: 0xf4f0dc, x: 0.45, y: r, z: 6.52 },
    { id: 'yellow', color: 0xe5a400, x: YELLOW_IN_POCKET.x, y: YELLOW_IN_POCKET.y, z: YELLOW_IN_POCKET.z },
    { id: 'green', color: 0x047858, x: SNOOKER_TABLE_SPEC.spots.green.x, y: r, z: SNOOKER_TABLE_SPEC.spots.green.z },
    { id: 'brown', color: 0x7c2d08, x: SNOOKER_TABLE_SPEC.spots.brown.x, y: r, z: SNOOKER_TABLE_SPEC.spots.brown.z },
    { id: 'blue', color: 0x0452cf, x: SNOOKER_TABLE_SPEC.spots.blue.x, y: r, z: SNOOKER_TABLE_SPEC.spots.blue.z },
    { id: 'pink', color: 0xf570a4, x: SNOOKER_TABLE_SPEC.spots.pink.x, y: r, z: SNOOKER_TABLE_SPEC.spots.pink.z },
    { id: 'black', color: 0x050507, x: SNOOKER_TABLE_SPEC.spots.black.x, y: r, z: SNOOKER_TABLE_SPEC.spots.black.z },
  ];

  // 15 Red balls in 5-row equilateral triangle behind the Pink spot (z = -5)
  const spacing = r * 2 + 0.003;
  const rowStepZ = (spacing * Math.sqrt(3)) / 2;
  const apexZ = SNOOKER_TABLE_SPEC.spots.pink.z - (r * 2 + 0.025);
  let redIdx = 1;
  for (let row = 0; row < 5; row++) {
    const z = apexZ - row * rowStepZ;
    for (let col = 0; col <= row; col++) {
      const x = (col - row / 2) * spacing;
      balls.push({ id: `red_${redIdx++}`, color: 0x9e0608, x, y: r, z });
    }
  }
  return balls;
}

export interface FramingResult {
  distance: number;
  position: Vec3;
  target: Vec3;
}

/**
 * Computes the exact camera position and distance from the D-Zone side (+Z)
 * looking straight down the table in a player-style slightly downward pitch
 * so all 8 outer bounding-box corners fit comfortably inside any viewport.
 */
export function computeResponsiveFraming(
  aspect: number,
  fovDeg = 40,
  pitchDeg = 34,
  fillRatio?: number,
): FramingResult {
  const safeAspect = Math.max(0.25, aspect);
  const vFov = (fovDeg * Math.PI) / 180;
  const tanHalfV = Math.tan(vFov / 2);
  const tanHalfH = tanHalfV * safeAspect;
  const pitch = (pitchDeg * Math.PI) / 180;
  const effectiveFill = fillRatio ?? (safeAspect < 1 ? 0.84 : 0.78);

  const target: Vec3 = { x: 0, y: -0.45, z: 1.25 };

  // Unit vector from target toward camera (+Z D-zone side, elevated by pitch)
  const ux = 0;
  const uy = Math.sin(pitch);
  const uz = Math.cos(pitch);

  // Camera right = (1, 0, 0), Camera up = u x right = (0, cos(pitch), -sin(pitch))
  const vx = 0;
  const vy = Math.cos(pitch);
  const vz = -Math.sin(pitch);

  const halfW =
    SNOOKER_TABLE_SPEC.bedWidth / 2 +
    SNOOKER_TABLE_SPEC.cushionDepth +
    SNOOKER_TABLE_SPEC.railWidth;
  const halfL =
    SNOOKER_TABLE_SPEC.bedLength / 2 +
    SNOOKER_TABLE_SPEC.cushionDepth +
    SNOOKER_TABLE_SPEC.railWidth;
  const minY = -0.7;
  const maxY = 0.55;

  let requiredDist = 0;
  for (const sx of [-1, 1]) {
    for (const sy of [minY, maxY]) {
      for (const sz of [-1, 1]) {
        const qx = sx * halfW - target.x;
        const qy = sy - target.y;
        const qz = sz * halfL - target.z;

        const xCam = Math.abs(qx);
        const yCam = Math.abs(qx * vx + qy * vy + qz * vz);
        const zCam = qx * ux + qy * uy + qz * uz;

        const dH = zCam + xCam / (effectiveFill * tanHalfH);
        const dV = zCam + yCam / (effectiveFill * tanHalfV);
        requiredDist = Math.max(requiredDist, dH, dV);
      }
    }
  }

  return {
    distance: requiredDist,
    target,
    position: {
      x: target.x + ux * requiredDist,
      y: target.y + uy * requiredDist,
      z: target.z + uz * requiredDist,
    },
  };
}

/**
 * Checks whether all 8 outer corners of the snooker table project inside
 * normalized device coordinates [-1, 1] x [-1, 1] for a given camera framing.
 */
export function areAllCornersInView(
  framing: FramingResult,
  aspect: number,
  fovDeg = 40,
): boolean {
  const vFov = (fovDeg * Math.PI) / 180;
  const tanHalfV = Math.tan(vFov / 2);
  const tanHalfH = tanHalfV * aspect;

  const fx = framing.target.x - framing.position.x;
  const fy = framing.target.y - framing.position.y;
  const fz = framing.target.z - framing.position.z;
  const fLen = Math.hypot(fx, fy, fz);
  const fwd = { x: fx / fLen, y: fy / fLen, z: fz / fLen };

  const rx = -fwd.z;
  const ry = 0;
  const rz = fwd.x;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  const right = { x: rx / rLen, y: 0, z: rz / rLen };

  const up = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };

  const halfW =
    SNOOKER_TABLE_SPEC.bedWidth / 2 +
    SNOOKER_TABLE_SPEC.cushionDepth +
    SNOOKER_TABLE_SPEC.railWidth;
  const halfL =
    SNOOKER_TABLE_SPEC.bedLength / 2 +
    SNOOKER_TABLE_SPEC.cushionDepth +
    SNOOKER_TABLE_SPEC.railWidth;

  for (const sx of [-1, 1]) {
    for (const sy of [-0.7, 0.55]) {
      for (const sz of [-1, 1]) {
        const dx = sx * halfW - framing.position.x;
        const dy = sy - framing.position.y;
        const dz = sz * halfL - framing.position.z;

        const depth = dx * fwd.x + dy * fwd.y + dz * fwd.z;
        if (depth <= 0.1) return false;

        const px = dx * right.x + dy * right.y + dz * right.z;
        const py = dx * up.x + dy * up.y + dz * up.z;

        const ndcX = px / (depth * tanHalfH);
        const ndcY = py / (depth * tanHalfV);

        if (Math.abs(ndcX) > 1 || Math.abs(ndcY) > 1) return false;
      }
    }
  }
  return true;
}

export const WORLD_UNITS_PER_METER = 5.6243; // 10 units / 1.778 m WPBSA bed width
export const GRAVITY_MPS2 = 9.81;
export const GRAVITY_UNITS = GRAVITY_MPS2 * WORLD_UNITS_PER_METER; // 55.174 units/s^2

export const WPBSA_STANDARDS = {
  unitsPerMeter: WORLD_UNITS_PER_METER,
  clothFrictionMu: 0.0175, // standard international match worsted cloth (0.014-0.018)
  clothSlideFrictionMu: 0.20, // WPBSA Strachan 6811 kinetic sliding friction (mu_s ~ 0.20)
  maxTipOffsetRatio: 0.48, // 9.5mm snooker tip miscue-safe offset (~0.48R -> max R*w0 = 1.20*v0)
  swerveAccelUnits: 0.46, // subtle lateral swerve from side English at standard cue elevation
  rollDecelUnits: 0.96, // 0.0175 * 55.174 ~= 0.96 units/s^2 (0.171 m/s^2)
  viscousDragPerSec: 0.095, // nap & aerodynamic micro-drag
  stopSpeedUnits: 0.035, // ~6.2 mm/s final nap capture
  cushionRestitution: 0.77, // L77 rubber soft-touch COR (drops to ~0.64 at smash speed)
  cushionMinRestitution: 0.64, // high-speed rubber hysteresis floor
  cushionTangentDamp: 0.925, // rolling spin & cloth-covered cushion nose tangential loss
  jawRestitution: 0.73, // pocket knuckle compression (velocity-damped)
  ballRestitution: 0.96, // tournament phenolic resin balls (0.94-0.97)
  minShotSpeedUnits: 1.4, // ~0.25 m/s dead-weight touch
  maxShotSpeedUnits: 39.0, // ~6.93 m/s full break/power shot
  pocketNetDragPerSec: 14.5, // woven cotton pocket net chute damping
  runnerSlopeSin: 0.028, // ~1.6 deg inclined brass ball runner
  runnerFrictionMu: 0.0025, // brass-on-phenolic rolling resistance
  runnerStopRestitution: 0.08, // crisp tiny brass T-yoke settle tap (~5 mm)
} as const;

export function computeCushionRestitution(
  normalSpeedUnits: number,
  baseRestitution: number = WPBSA_STANDARDS.cushionRestitution,
  minRestitution: number = WPBSA_STANDARDS.cushionMinRestitution,
): number {
  const vMps = Math.max(0, normalSpeedUnits) / WORLD_UNITS_PER_METER;
  return Math.max(minRestitution, Math.min(baseRestitution, baseRestitution - 0.044 * vMps));
}

export interface PhysicsBall {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  vy?: number;
  spinVx?: number;
  spinVz?: number;
  spinSide?: number;
  spinSideVel?: number;
  pocketedId?: string;
  pocketProgress?: number; // 0..1 drop through net & ring, 1..2 roll along 3-rail runner
  pocketStage?: 'drop' | 'rail' | 'rest';
  pocketDropVy?: number;
  pocketRailDist?: number;
  pocketRailVel?: number;
  pocketSlot?: number;
  pocketEntryX?: number;
  pocketEntryZ?: number;
  pocketEntrySpeed?: number;
}

export interface PhysicsCallbacks {
  onBallHit?: (impactSpeed: number, ballAId: string, ballBId: string) => void;
  onCushionHit?: (impactSpeed: number, ballId: string) => void;
  onPocketCapture?: (pocketId: string, ballId: string, entrySpeed: number) => void;
  onPocketRail?: (pocketId: string, ballId: string) => void;
}

export interface AimPreviewResult {
  dirX: number;
  dirZ: number;
  hitX: number;
  hitZ: number;
  distance: number;
  hitType: 'cushion' | 'ball';
  hitBallId?: string;
  targetBallX?: number;
  targetBallZ?: number;
  objectDirX?: number;
  objectDirZ?: number;
  cueDeflectX?: number;
  cueDeflectZ?: number;
}

export function computeShotSpeed(
  pullRatio: number,
  maxSpeed = WPBSA_STANDARDS.maxShotSpeedUnits,
): number {
  if (!Number.isFinite(pullRatio) || pullRatio < 0.05) return 0;
  const clamped = Math.min(1, Math.max(0.05, pullRatio));
  const minSpeed = WPBSA_STANDARDS.minShotSpeedUnits;
  const t = (clamped - 0.05) / 0.95;
  return minSpeed + Math.pow(t, 1.35) * (maxSpeed - minSpeed);
}

export function computeAimPreview(
  cueBall: Pick<PhysicsBall, 'x' | 'z'>,
  balls: readonly PhysicsBall[],
  aimAngle: number,
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): AimPreviewResult {
  const dirX = Math.sin(aimAngle);
  const dirZ = Math.cos(aimAngle);

  const minX = -spec.bedWidth / 2 + ballRadius;
  const maxX = spec.bedWidth / 2 - ballRadius;
  const minZ = -spec.bedLength / 2 + ballRadius;
  const maxZ = spec.bedLength / 2 - ballRadius;

  let bestT = Infinity;
  let hitType: 'cushion' | 'ball' = 'cushion';
  let hitBallId: string | undefined;

  if (dirX > 1e-7) bestT = Math.min(bestT, Math.max(0, (maxX - cueBall.x) / dirX));
  else if (dirX < -1e-7) bestT = Math.min(bestT, Math.max(0, (minX - cueBall.x) / dirX));

  if (dirZ > 1e-7) bestT = Math.min(bestT, Math.max(0, (maxZ - cueBall.z) / dirZ));
  else if (dirZ < -1e-7) bestT = Math.min(bestT, Math.max(0, (minZ - cueBall.z) / dirZ));

  if (!Number.isFinite(bestT)) bestT = 1;

  const minDistSq = (ballRadius * 2) * (ballRadius * 2);
  let hitTargetBall: PhysicsBall | null = null;
  for (const b of balls) {
    if (b.id === 'cue' || b.y < 0 || b.pocketedId) continue;
    const ocX = b.x - cueBall.x;
    const ocZ = b.z - cueBall.z;
    const proj = ocX * dirX + ocZ * dirZ;
    if (proj <= 0) continue;
    const perpSq = ocX * ocX + ocZ * ocZ - proj * proj;
    if (perpSq >= minDistSq) continue;
    const thc = Math.sqrt(minDistSq - perpSq);
    const tHit = proj - thc;
    if (tHit > 1e-5 && tHit < bestT) {
      bestT = tHit;
      hitType = 'ball';
      hitBallId = b.id;
      hitTargetBall = b;
    }
  }

  const hitX = cueBall.x + dirX * bestT;
  const hitZ = cueBall.z + dirZ * bestT;

  if (hitType === 'ball' && hitTargetBall) {
    const nxRaw = hitTargetBall.x - hitX;
    const nzRaw = hitTargetBall.z - hitZ;
    const nLen = Math.hypot(nxRaw, nzRaw) || 1;
    const objectDirX = nxRaw / nLen;
    const objectDirZ = nzRaw / nLen;

    const projN = dirX * objectDirX + dirZ * objectDirZ;
    const txRaw = dirX - projN * objectDirX;
    const tzRaw = dirZ - projN * objectDirZ;
    const tLen = Math.hypot(txRaw, tzRaw);
    const cueDeflectX = tLen > 1e-3 ? txRaw / tLen : undefined;
    const cueDeflectZ = tLen > 1e-3 ? tzRaw / tLen : undefined;

    return {
      dirX,
      dirZ,
      hitX,
      hitZ,
      distance: bestT,
      hitType,
      hitBallId,
      targetBallX: hitTargetBall.x,
      targetBallZ: hitTargetBall.z,
      objectDirX,
      objectDirZ,
      cueDeflectX,
      cueDeflectZ,
    };
  }

  return {
    dirX,
    dirZ,
    hitX,
    hitZ,
    distance: bestT,
    hitType,
    hitBallId,
  };
}

export function applyCueSpin(
  cueBall: PhysicsBall,
  aimAngle: number,
  shotSpeed: number,
  spinY = 0,
  spinX = 0,
): void {
  const dirX = Math.sin(aimAngle);
  const dirZ = Math.cos(aimAngle);
  const clampedY = Math.max(-1, Math.min(1, Number.isFinite(spinY) ? spinY : 0));
  const clampedX = Math.max(-1, Math.min(1, Number.isFinite(spinX) ? spinX : 0));

  cueBall.vx = dirX * shotSpeed;
  cueBall.vz = dirZ * shotSpeed;

  // Rigid-body solid-sphere impulse: R*w0 / v0 = (5/2) * (h / R), capped at miscue-safe 0.48R
  const tipOffsetY = Math.abs(clampedY) > 0.04 ? clampedY * WPBSA_STANDARDS.maxTipOffsetRatio : 0;
  const surfaceRollSpeed = 2.5 * tipOffsetY * shotSpeed;
  cueBall.spinVx = dirX * surfaceRollSpeed;
  cueBall.spinVz = dirZ * surfaceRollSpeed;
  cueBall.spinSide = Math.abs(clampedX) > 0.04 ? clampedX : 0;
  const tipOffsetX = Math.abs(clampedX) > 0.04 ? clampedX * WPBSA_STANDARDS.maxTipOffsetRatio : 0;
  cueBall.spinSideVel = 2.5 * tipOffsetX * shotSpeed;
}

export function computeBallAngularVelocity(
  ball: Pick<PhysicsBall, 'vx' | 'vz' | 'y' | 'spinVx' | 'spinVz' | 'spinSideVel' | 'pocketedId'>,
  ballRadius = BALL_RADIUS,
): Vec3 {
  if (ball.pocketedId || ball.y < 0 || ballRadius <= 1e-6) {
    return { x: 0, y: 0, z: 0 };
  }
  const sx = ball.spinVx !== undefined ? ball.spinVx : ball.vx;
  const sz = ball.spinVz !== undefined ? ball.spinVz : ball.vz;
  const sSide = ball.spinSideVel ?? 0;
  return {
    x: sz / ballRadius,
    y: sSide / ballRadius,
    z: -sx / ballRadius,
  };
}

export function clampCueBallInDZone(
  desiredX: number,
  desiredZ: number,
  balls: readonly PhysicsBall[],
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): { x: number; z: number } {
  const maxD = spec.dRadius;
  let x = Number.isFinite(desiredX) ? desiredX : 0;
  let z = Math.max(spec.baulkZ, Number.isFinite(desiredZ) ? desiredZ : spec.baulkZ + 0.65);

  const dx = x;
  const dz = z - spec.baulkZ;
  const dist = Math.hypot(dx, dz);
  if (dist > maxD && dist > 1e-6) {
    x = (dx / dist) * maxD;
    z = spec.baulkZ + (dz / dist) * maxD;
  }

  const minClear = ballRadius * 2.08;
  for (let pass = 0; pass < 3; pass++) {
    for (const b of balls) {
      if (b.id === 'cue' || b.pocketedId || b.y < 0) continue;
      const bx = x - b.x;
      const bz = z - b.z;
      const bDist = Math.hypot(bx, bz);
      if (bDist < minClear) {
        const pushX = bDist > 1e-5 ? bx / bDist : 0.707;
        const pushZ = bDist > 1e-5 ? bz / bDist : 0.707;
        x = b.x + pushX * minClear;
        z = Math.max(spec.baulkZ, b.z + pushZ * minClear);
        const rx = x;
        const rz = z - spec.baulkZ;
        const rDist = Math.hypot(rx, rz);
        if (rDist > maxD && rDist > 1e-6) {
          x = (rx / rDist) * maxD;
          z = spec.baulkZ + (rz / rDist) * maxD;
        }
      }
    }
  }

  return { x, z };
}

function smoothstep01(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function getRunnerGeometryForPocket(
  pocketId: string,
  slot: number,
  ballRadius: number,
  spec: TableSpec,
) {
  const p = spec.pockets.find((pk) => pk.id === pocketId) ?? spec.pockets[0];
  const isCorner = p.type === 'corner';
  const nx = Math.sign(p.x);
  const nz = isCorner ? -Math.sign(p.z) : 1;

  const outX = p.x + nx * (isCorner ? 0.075 : 0.095);
  const outZ = p.z + (isCorner ? -nz * 0.075 : 0);
  const ringY = isCorner ? -0.49 : -0.47;

  const wallX = nx * (5.485 - Math.abs(p.x));
  const endXMid = p.x + wallX + nx * 0.176;
  const runZ = p.z + nz * (isCorner ? 1.28 : 1.12);

  // Tangent height (+0.102) on upper guard rails (r=0.1476, tube=0.0145, halfSpan=0.126)
  const cradleOffsetY = 0.102;
  const startY = ringY - 0.28 + cradleOffsetY;
  const endY = ringY - 0.305 + cradleOffsetY;
  const midY = lerpNum(startY, endY, 0.36);

  const stopGap = 0.027 + ballRadius + slot * (ballRadius * 2 + 0.005);
  const endZ = runZ - nz * stopGap;
  const clampedEndZ =
    nz > 0
      ? Math.max(outZ + 0.08, endZ)
      : Math.min(outZ - 0.08, endZ);
  const startZ = outZ + nz * 0.01;
  const midZ = lerpNum(startZ, clampedEndZ, 0.44);
  const totalRunnerDist = Math.hypot(endXMid - outX, endY - startY, clampedEndZ - startZ);

  return {
    p,
    outX,
    outZ,
    startZ,
    midZ,
    endZ: clampedEndZ,
    endXMid,
    startY,
    midY,
    endY,
    totalRunnerDist,
  };
}

export function computePocketedBallPosition(
  pocketId: string,
  progress: number,
  entryX: number,
  entryZ: number,
  slot = 0,
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): Vec3 {
  const g = getRunnerGeometryForPocket(pocketId, slot, ballRadius, spec);

  if (progress <= 1) {
    const u = Math.min(1, Math.max(0, progress));
    const centerT = smoothstep01(u / 0.54);
    const dropT = u * u;
    return {
      x: lerpNum(entryX, g.outX, centerT),
      y: lerpNum(ballRadius, g.startY, dropT),
      z: lerpNum(entryZ, g.startZ, centerT),
    };
  }

  const s = Math.min(1, Math.max(0, progress - 1));
  const xSweep = smoothstep01(Math.min(1, s / 0.55));
  const x = lerpNum(g.outX, g.endXMid, xSweep);
  const y = s < 0.44 ? lerpNum(g.startY, g.midY, s / 0.44) : lerpNum(g.midY, g.endY, (s - 0.44) / 0.56);
  const z = s < 0.44 ? lerpNum(g.startZ, g.midZ, s / 0.44) : lerpNum(g.midZ, g.endZ, (s - 0.44) / 0.56);
  return { x, y, z };
}

interface JawSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

const POCKET_JAW_SEGMENTS: JawSegment[] = (() => {
  const segs: JawSegment[] = [];
  // Corner cushion curved jaws matching bevelled createCushionsGroup in index.html
  // End nose stays at |z|=10.00 to |x|=4.50 then curves back to (4.88, 10.35)
  // Side nose stays at |x|=5.00 to |z|=9.50 then curves back to (5.35, 9.88)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      segs.push({ ax: sx * 4.50, az: sz * 10.0, bx: sx * 4.72, bz: sz * 10.14 });
      segs.push({ ax: sx * 4.72, az: sz * 10.14, bx: sx * 4.88, bz: sz * 10.35 });
      segs.push({ ax: sx * 5.0, az: sz * 9.50, bx: sx * 5.14, bz: sz * 9.72 });
      segs.push({ ax: sx * 5.14, az: sz * 9.72, bx: sx * 5.35, bz: sz * 9.88 });
    }
  }
  // Middle pocket curved jaws on both sides (|z|=0.48 -> |z|=0.307)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      segs.push({ ax: sx * 5.0, az: sz * 0.48, bx: sx * 5.12, bz: sz * 0.34 });
      segs.push({ ax: sx * 5.12, az: sz * 0.34, bx: sx * 5.22, bz: sz * 0.307 });
    }
  }
  return segs;
})();

function collideWithJawSegments(
  b: PhysicsBall,
  ballRadius: number,
  callbacks?: PhysicsCallbacks,
) {
  for (const seg of POCKET_JAW_SEGMENTS) {
    const abx = seg.bx - seg.ax;
    const abz = seg.bz - seg.az;
    const abLenSq = abx * abx + abz * abz;
    if (abLenSq <= 1e-8) continue;

    const apx = b.x - seg.ax;
    const apz = b.z - seg.az;
    const t = Math.min(1, Math.max(0, (apx * abx + apz * abz) / abLenSq));
    const cx = seg.ax + abx * t;
    const cz = seg.az + abz * t;

    const dx = b.x - cx;
    const dz = b.z - cz;
    const distSq = dx * dx + dz * dz;
    if (distSq >= ballRadius * ballRadius) continue;

    const dist = Math.sqrt(distSq) || 1e-6;
    const nx = dx / dist;
    const nz = dz / dist;
    b.x = cx + nx * ballRadius;
    b.z = cz + nz * ballRadius;

    const vn = b.vx * nx + b.vz * nz;
    if (vn < 0) {
      callbacks?.onCushionHit?.(-vn, b.id);
      const jawCor = computeCushionRestitution(
        -vn,
        WPBSA_STANDARDS.jawRestitution,
        WPBSA_STANDARDS.cushionMinRestitution - 0.03,
      );
      const tx = -nz;
      const tz = nx;
      const vt = (b.vx * tx + b.vz * tz) * WPBSA_STANDARDS.cushionTangentDamp;
      const vnAfter = -vn * jawCor;
      b.vx = nx * vnAfter + tx * vt;
      b.vz = nz * vnAfter + tz * vt;
    }
  }
}

function findPocketMouthCapture(
  x: number,
  z: number,
  ballRadius: number,
  spec: TableSpec,
): TableSpec['pockets'][number] | null {
  for (const p of spec.pockets) {
    const dx = x - p.x;
    const dz = z - p.z;
    const dist = Math.hypot(dx, dz);

    if (p.type === 'corner') {
      if (dist <= p.radius + ballRadius * 0.85) return p;

      const sx = Math.sign(p.x);
      const sz = Math.sign(p.z);
      if (x * sx > 4.55 && z * sz > 9.55) {
        const perp = Math.abs(dx * sz - dz * sx) / Math.SQRT2;
        if (perp <= 0.21 && dist <= 0.56) {
          return p;
        }
      }
    } else {
      if (dist <= p.radius + ballRadius * 0.85) return p;
      const sx = Math.sign(p.x);
      if (x * sx >= spec.bedWidth / 2 - ballRadius * 0.85 && Math.abs(z) <= 0.25) {
        return p;
      }
    }
  }
  return null;
}

export function stepTablePhysics(
  balls: PhysicsBall[],
  totalDt: number,
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
  callbacks?: PhysicsCallbacks,
): boolean {
  const safeDt = Math.min(0.05, Math.max(0, totalDt));
  if (safeDt <= 0) {
    return balls.some(
      (b) =>
        (b.pocketedId && (b.pocketStage ? b.pocketStage !== 'rest' : (b.pocketProgress ?? 2) < 2)) ||
        (!b.pocketedId &&
          b.y >= 0 &&
          (b.vx !== 0 ||
            b.vz !== 0 ||
            (b.spinVx !== undefined &&
              b.spinVz !== undefined &&
              Math.hypot(b.vx - b.spinVx, b.vz - b.spinVz) > 0.04))),
    );
  }

  const minX = -spec.bedWidth / 2 + ballRadius;
  const maxX = spec.bedWidth / 2 - ballRadius;
  const minZ = -spec.bedLength / 2 + ballRadius;
  const maxZ = spec.bedLength / 2 - ballRadius;

  const tangentDamp = WPBSA_STANDARDS.cushionTangentDamp;
  const ballRestitution = WPBSA_STANDARDS.ballRestitution;
  const rollDecel = WPBSA_STANDARDS.rollDecelUnits;
  const slideDecel = WPBSA_STANDARDS.clothSlideFrictionMu * GRAVITY_UNITS;
  const stopSpeed = WPBSA_STANDARDS.stopSpeedUnits;
  const minSep = ballRadius * 2;
  const minSepSq = minSep * minSep;

  const maxStep = 1 / 300;
  const steps = Math.max(1, Math.ceil(safeDt / maxStep));
  const dt = safeDt / steps;

  // Advance pocketed balls under real 9.81 m/s^2 gravity drop & inclined 3-rail runner physics
  const runnerSubSteps = 4;
  const rDt = safeDt / runnerSubSteps;
  for (const b of balls) {
    if (!b.pocketedId) continue;
    if (b.pocketStage === 'rest' || (b.pocketStage === undefined && (b.pocketProgress ?? 2) >= 2)) {
      b.pocketStage = 'rest';
      b.pocketProgress = 2;
      continue;
    }

    const gGeom = getRunnerGeometryForPocket(b.pocketedId, b.pocketSlot ?? 0, ballRadius, spec);
    const totalDropH = ballRadius - gGeom.startY;
    const entryX = b.pocketEntryX ?? gGeom.p.x;
    const entryZ = b.pocketEntryZ ?? gGeom.p.z;

    for (let rs = 0; rs < runnerSubSteps; rs++) {
      if (b.pocketStage === 'rest') break;

      if (!b.pocketStage || b.pocketStage === 'drop') {
        b.pocketStage = 'drop';
        const curVy = b.pocketDropVy ?? -0.35;
        // Gravity minus woven diamond pocket net chute damping (~0.32s readable drop)
        b.pocketDropVy = curVy + (-GRAVITY_UNITS - WPBSA_STANDARDS.pocketNetDragPerSec * curVy) * rDt;
        b.y += b.pocketDropVy * rDt;

        const dropFrac = Math.min(1, Math.max(0, (ballRadius - b.y) / totalDropH));
        b.pocketProgress = dropFrac;
        const centerT = smoothstep01(dropFrac / 0.54);
        b.x = lerpNum(entryX, gGeom.outX, centerT);
        b.z = lerpNum(entryZ, gGeom.startZ, centerT);

        if (b.y <= gGeom.startY) {
          b.y = gGeom.startY;
          b.x = gGeom.outX;
          b.z = gGeom.startZ;
          b.pocketStage = 'rail';
          b.pocketProgress = 1;
          b.pocketRailDist = 0;
          // Gentle entry into 3-rail U-cradle after vertical net drop (~0.75-0.95s smooth roll to T-yoke)
          b.pocketRailVel = Math.min(1.65, 0.75 + 0.08 * (b.pocketEntrySpeed ?? 3.5));
          callbacks?.onPocketRail?.(b.pocketedId, b.id);
        }
      } else if (b.pocketStage === 'rail') {
        const railAccel =
          (WPBSA_STANDARDS.runnerSlopeSin - WPBSA_STANDARDS.runnerFrictionMu) * GRAVITY_UNITS;
        let vel = (b.pocketRailVel ?? 2.5) + railAccel * rDt;
        let dist = (b.pocketRailDist ?? 0) + vel * rDt;

        if (dist <= 0) {
          dist = 0;
          if (vel < 0) vel = 0;
        }

        if (dist >= gGeom.totalRunnerDist) {
          dist = gGeom.totalRunnerDist;
          if (vel > 0.35) {
            // Crisp tiny tap settle against the brass T-yoke / parked ball (~4-6 mm rebound)
            vel = -Math.min(0.32, vel * WPBSA_STANDARDS.runnerStopRestitution);
          } else {
            vel = 0;
            b.pocketStage = 'rest';
          }
        }

        b.pocketRailVel = vel;
        b.pocketRailDist = dist;
        const railU = Math.min(1, Math.max(0, dist / gGeom.totalRunnerDist));
        b.pocketProgress = b.pocketStage === 'rest' ? 2 : Math.min(1.999, 1 + railU);
        const pos = computePocketedBallPosition(
          b.pocketedId,
          1 + railU,
          entryX,
          entryZ,
          b.pocketSlot ?? 0,
          ballRadius,
          spec,
        );
        b.x = pos.x;
        b.y = pos.y;
        b.z = pos.z;
        if (b.pocketStage === 'rest') {
          b.vx = 0;
          b.vz = 0;
        }
      }
    }
  }

  for (let s = 0; s < steps; s++) {
    const active = balls.filter((b) => !b.pocketedId && b.y >= 0);

    for (const b of active) {
      const hasSpinVec = b.spinVx !== undefined && b.spinVz !== undefined;
      const slipSpeedInit = hasSpinVec
        ? Math.hypot(b.vx - (b.spinVx as number), b.vz - (b.spinVz as number))
        : 0;
      const speed = Math.hypot(b.vx, b.vz);
      if (speed <= 0 && slipSpeedInit <= 0.04) continue;

      // Subtle side-English lateral swerve while traveling on cloth (zero cue squirt at launch)
      if (b.spinSide && Math.abs(b.spinSide) > 0.01 && speed > stopSpeed) {
        const dirX = b.vx / speed;
        const dirZ = b.vz / speed;
        const rightX = -dirZ;
        const rightZ = dirX;
        const swerveMag =
          b.spinSide * WPBSA_STANDARDS.swerveAccelUnits * Math.min(1, speed / 4.5);
        b.vx += rightX * swerveMag * dt;
        b.vz += rightZ * swerveMag * dt;
        const sideDecay = Math.exp(-0.85 * dt);
        b.spinSide *= sideDecay;
        if (b.spinSideVel !== undefined) b.spinSideVel *= sideDecay;
        if (Math.abs(b.spinSide) < 0.01) {
          b.spinSide = 0;
          b.spinSideVel = 0;
        }
      } else if (b.spinSideVel && Math.abs(b.spinSideVel) > 0.01) {
        b.spinSideVel *= Math.exp(-0.85 * dt);
        if (Math.abs(b.spinSideVel) <= 0.01) b.spinSideVel = 0;
      }

      b.x += b.vx * dt;
      b.z += b.vz * dt;

      // Capture ball entering pocket mouth
      const captured = findPocketMouthCapture(b.x, b.z, ballRadius, spec);
      if (captured) {
        const existingInPocket = balls.filter(
          (other) => other !== b && other.pocketedId === captured.id,
        ).length;
        b.pocketedId = captured.id;
        b.pocketStage = 'drop';
        b.pocketProgress = 0;
        b.pocketDropVy = -0.4;
        b.pocketSlot = Math.min(3, existingInPocket);
        b.pocketEntryX = b.x;
        b.pocketEntryZ = b.z;
        b.pocketEntrySpeed = speed;
        b.vx = 0;
        b.vz = 0;
        delete b.spinVx;
        delete b.spinVz;
        b.spinSide = 0;
        b.spinSideVel = 0;
        callbacks?.onPocketCapture?.(captured.id, b.id, speed);
        continue;
      }

      // Curved / angled pocket jaw knuckle collisions
      if (Math.abs(b.x) > 4.30 || Math.abs(b.z) > 9.30 || (Math.abs(b.x) > 4.75 && Math.abs(b.z) < 0.70)) {
        collideWithJawSegments(b, ballRadius, callbacks);
      }

      // Straight cushion rebounds (only along actual cushion spans outside pocket mouths)
      // Unified CCW (+spinSide) cushion kick along (+nz, -nx) for inward normal (nx, nz)
      const inSideCushionSpan = Math.abs(b.z) >= 0.48 && Math.abs(b.z) <= 9.50;
      const inEndCushionSpan = Math.abs(b.x) <= 4.50;

      if (inSideCushionSpan) {
        if (b.x < minX) {
          const imp = Math.abs(b.vx);
          b.x = minX + (minX - b.x);
          const cor = computeCushionRestitution(imp);
          b.vx = imp * cor;
          b.vz *= tangentDamp;
          if (b.spinSide) {
            // Inward normal (+1, 0): right English (+spinSide) kicks toward -Z (shooter's right)
            b.vz -= b.spinSide * Math.max(imp * 0.24, 0.45 * Math.min(1, imp / 2));
            b.spinSide *= 0.48;
            if (b.spinSideVel !== undefined) b.spinSideVel *= 0.48;
          }
          if (hasSpinVec) {
            b.spinVx = -(b.spinVx as number) * 0.45;
            b.spinVz = (b.spinVz as number) * 0.85;
          }
          callbacks?.onCushionHit?.(imp, b.id);
        } else if (b.x > maxX) {
          const imp = Math.abs(b.vx);
          b.x = maxX - (b.x - maxX);
          const cor = computeCushionRestitution(imp);
          b.vx = -imp * cor;
          b.vz *= tangentDamp;
          if (b.spinSide) {
            // Inward normal (-1, 0): right English (+spinSide) kicks toward +Z (shooter's right)
            b.vz += b.spinSide * Math.max(imp * 0.24, 0.45 * Math.min(1, imp / 2));
            b.spinSide *= 0.48;
            if (b.spinSideVel !== undefined) b.spinSideVel *= 0.48;
          }
          if (hasSpinVec) {
            b.spinVx = -(b.spinVx as number) * 0.45;
            b.spinVz = (b.spinVz as number) * 0.85;
          }
          callbacks?.onCushionHit?.(imp, b.id);
        }
      }

      if (inEndCushionSpan) {
        if (b.z < minZ) {
          const imp = Math.abs(b.vz);
          b.z = minZ + (minZ - b.z);
          const cor = computeCushionRestitution(imp);
          b.vz = imp * cor;
          b.vx *= tangentDamp;
          if (b.spinSide) {
            // Inward normal (0, +1): right English (+spinSide) kicks toward +X (shooter's right)
            b.vx += b.spinSide * Math.max(imp * 0.24, 0.45 * Math.min(1, imp / 2));
            b.spinSide *= 0.48;
            if (b.spinSideVel !== undefined) b.spinSideVel *= 0.48;
          }
          if (hasSpinVec) {
            b.spinVx = (b.spinVx as number) * 0.85;
            b.spinVz = -(b.spinVz as number) * 0.45;
          }
          callbacks?.onCushionHit?.(imp, b.id);
        } else if (b.z > maxZ) {
          const imp = Math.abs(b.vz);
          b.z = maxZ - (b.z - maxZ);
          const cor = computeCushionRestitution(imp);
          b.vz = -imp * cor;
          b.vx *= tangentDamp;
          if (b.spinSide) {
            // Inward normal (0, -1): right English (+spinSide) kicks toward -X (shooter's right)
            b.vx -= b.spinSide * Math.max(imp * 0.24, 0.45 * Math.min(1, imp / 2));
            b.spinSide *= 0.48;
            if (b.spinSideVel !== undefined) b.spinSideVel *= 0.48;
          }
          if (hasSpinVec) {
            b.spinVx = (b.spinVx as number) * 0.85;
            b.spinVz = -(b.spinVz as number) * 0.45;
          }
          callbacks?.onCushionHit?.(imp, b.id);
        }
      }

      // Real WPBSA sliding-to-rolling transition (2/7 momentum rule) -> pure rolling deceleration
      if (hasSpinVec) {
        const ux = b.vx - (b.spinVx as number);
        const uz = b.vz - (b.spinVz as number);
        const uMag = Math.hypot(ux, uz);
        if (uMag > 0.04) {
          const maxSlipStep = 3.5 * slideDecel * dt;
          const slipDrop = Math.min(uMag, maxSlipStep);
          const invU = 1 / uMag;
          const dv = (2 / 7) * slipDrop;
          const ds = (5 / 7) * slipDrop;
          b.vx -= ux * invU * dv;
          b.vz -= uz * invU * dv;
          b.spinVx = (b.spinVx as number) + ux * invU * ds;
          b.spinVz = (b.spinVz as number) + uz * invU * ds;
        } else {
          b.spinVx = b.vx;
          b.spinVz = b.vz;
          const curSpeed = Math.hypot(b.vx, b.vz);
          if (curSpeed <= stopSpeed) {
            b.vx = 0;
            b.vz = 0;
            b.spinVx = 0;
            b.spinVz = 0;
            b.spinSide = 0;
            b.spinSideVel = 0;
          } else {
            const drop = (rollDecel + WPBSA_STANDARDS.viscousDragPerSec * curSpeed) * dt;
            if (drop >= curSpeed || curSpeed - drop <= stopSpeed) {
              b.vx = 0;
              b.vz = 0;
              b.spinVx = 0;
              b.spinVz = 0;
              b.spinSide = 0;
              b.spinSideVel = 0;
            } else {
              const scale = (curSpeed - drop) / curSpeed;
              b.vx *= scale;
              b.vz *= scale;
              b.spinVx = b.vx;
              b.spinVz = b.vz;
            }
          }
        }

        const postSpeed = Math.hypot(b.vx, b.vz);
        const postSlip = Math.hypot(b.vx - (b.spinVx as number), b.vz - (b.spinVz as number));
        if (postSpeed <= stopSpeed && postSlip <= 0.04) {
          b.vx = 0;
          b.vz = 0;
          b.spinVx = 0;
          b.spinVz = 0;
          b.spinSide = 0;
          b.spinSideVel = 0;
        }
      } else {
        const newSpeed = Math.hypot(b.vx, b.vz);
        if (newSpeed <= stopSpeed) {
          b.vx = 0;
          b.vz = 0;
        } else {
          const drop = (rollDecel + WPBSA_STANDARDS.viscousDragPerSec * newSpeed) * dt;
          if (drop >= newSpeed || newSpeed - drop <= stopSpeed) {
            b.vx = 0;
            b.vz = 0;
          } else {
            const scale = (newSpeed - drop) / newSpeed;
            b.vx *= scale;
            b.vz *= scale;
          }
        }
      }
    }

    // Elastic phenolic-resin ball-ball collisions on bed
    const onBed = balls.filter((b) => !b.pocketedId && b.y >= 0);
    for (let i = 0; i < onBed.length; i++) {
      const a = onBed[i];
      for (let j = i + 1; j < onBed.length; j++) {
        const c = onBed[j];
        const dx = c.x - a.x;
        const dz = c.z - a.z;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minSepSq) continue;

        const dist = Math.sqrt(distSq) || 1e-6;
        const nx = dx / dist;
        const nz = dz / dist;

        const overlap = minSep - dist;
        a.x -= nx * overlap * 0.5;
        a.z -= nz * overlap * 0.5;
        c.x += nx * overlap * 0.5;
        c.z += nz * overlap * 0.5;

        const rvx = c.vx - a.vx;
        const rvz = c.vz - a.vz;
        const velAlongNormal = rvx * nx + rvz * nz;
        if (velAlongNormal < 0) {
          const impulse = -((1 + ballRestitution) * velAlongNormal) * 0.5;
          a.vx -= impulse * nx;
          a.vz -= impulse * nz;
          c.vx += impulse * nx;
          c.vz += impulse * nz;

          // Surface spin persists on colliding ball; newly struck resting ball starts sliding (spin=0)
          if (a.spinVx !== undefined && c.spinVx === undefined) {
            c.spinVx = 0;
            c.spinVz = 0;
          } else if (c.spinVx !== undefined && a.spinVx === undefined) {
            a.spinVx = 0;
            a.spinVz = 0;
          }
          if (a.spinSide) a.spinSide *= 0.65;
          if (a.spinSideVel !== undefined) a.spinSideVel *= 0.65;
          if (c.spinSide) c.spinSide *= 0.65;
          if (c.spinSideVel !== undefined) c.spinSideVel *= 0.65;
          callbacks?.onBallHit?.(-velAlongNormal, a.id, c.id);
        }
      }
    }
  }

  return balls.some(
    (b) =>
      (b.pocketedId && (b.pocketStage ? b.pocketStage !== 'rest' : (b.pocketProgress ?? 2) < 2)) ||
      (!b.pocketedId &&
        b.y >= 0 &&
        (b.vx !== 0 ||
          b.vz !== 0 ||
          (b.spinVx !== undefined &&
            b.spinVz !== undefined &&
            Math.hypot(b.vx - b.spinVx, b.vz - b.spinVz) > 0.04))),
  );
}

export const PLAY_CAMERA_PITCH = {
  minRad: 0.245, // ~14.0 deg low cue crouch
  defaultRad: 0.593, // ~34.0 deg elevated broadcast-aiming stance
  maxRad: 0.76, // ~43.5 deg high standing peek to inspect pockets & ball clusters
} as const;

export const PLAY_CAMERA_ZOOM = {
  minScale: 0.55, // zoomed in close behind cue ball
  defaultScale: 1.0,
  maxScale: 1.55, // zoomed out wide table view
} as const;

export function clampPlayPitch(pitchRad: number): number {
  if (!Number.isFinite(pitchRad)) return PLAY_CAMERA_PITCH.defaultRad;
  return Math.min(PLAY_CAMERA_PITCH.maxRad, Math.max(PLAY_CAMERA_PITCH.minRad, pitchRad));
}

export function clampPlayZoom(zoomScale: number): number {
  if (!Number.isFinite(zoomScale)) return PLAY_CAMERA_ZOOM.defaultScale;
  return Math.min(PLAY_CAMERA_ZOOM.maxScale, Math.max(PLAY_CAMERA_ZOOM.minScale, zoomScale));
}

export function computePlayCameraPose(
  cueBall: Pick<PhysicsBall, 'x' | 'z'>,
  aimAngle: number,
  isRolling: boolean,
  aspect: number,
  pitchRad: number = PLAY_CAMERA_PITCH.defaultRad,
  zoomScale: number = PLAY_CAMERA_ZOOM.defaultScale,
): { position: Vec3; target: Vec3 } {
  const dirX = Math.sin(aimAngle);
  const dirZ = Math.cos(aimAngle);
  const safeAspect = Math.max(0.25, Number.isFinite(aspect) ? aspect : 16 / 9);
  const compactFactor =
    safeAspect < 1 ? 1.16 : safeAspect >= 1.9 ? 1.05 : 1.0;

  if (isRolling) {
    const backDist = 6.2 * compactFactor;
    const height = 4.35 * compactFactor;
    return {
      position: {
        x: cueBall.x - dirX * backDist,
        y: height,
        z: cueBall.z - dirZ * backDist,
      },
      target: {
        x: cueBall.x + dirX * 3.0,
        y: 0.08,
        z: cueBall.z + dirZ * 3.0,
      },
    };
  }

  const pitch = clampPlayPitch(pitchRad);
  const zoom = clampPlayZoom(zoomScale);
  const t =
    (pitch - PLAY_CAMERA_PITCH.minRad) /
    (PLAY_CAMERA_PITCH.maxRad - PLAY_CAMERA_PITCH.minRad);
  const orbitRadius = (4.15 + 0.55 * t) * compactFactor * zoom;
  const backDist = orbitRadius * Math.cos(pitch);
  const height = BALL_RADIUS + orbitRadius * Math.sin(pitch);
  const lookAhead = 2.6 + 1.1 * t;
  const targetY = 0.1 - 0.03 * t;

  return {
    position: {
      x: cueBall.x - dirX * backDist,
      y: height,
      z: cueBall.z - dirZ * backDist,
    },
    target: {
      x: cueBall.x + dirX * lookAhead,
      y: targetY,
      z: cueBall.z + dirZ * lookAhead,
    },
  };
}

export function computeCutAngleCameraPose(
  hitBall: Pick<PhysicsBall, 'x' | 'z'>,
  objectDirX: number,
  objectDirZ: number,
  aspect: number,
): { position: Vec3; target: Vec3 } {
  const len = Math.hypot(objectDirX, objectDirZ) || 1;
  const dirX = objectDirX / len;
  const dirZ = objectDirZ / len;
  const safeAspect = Math.max(0.25, Number.isFinite(aspect) ? aspect : 16 / 9);
  const compactFactor =
    safeAspect < 1 ? 1.15 : safeAspect >= 1.9 ? 1.06 : 1.0;

  const backDist = 3.55 * compactFactor;
  const height = 1.48 * compactFactor;
  const lookAhead = 5.2;

  return {
    position: {
      x: hitBall.x - dirX * backDist,
      y: height,
      z: hitBall.z - dirZ * backDist,
    },
    target: {
      x: hitBall.x + dirX * lookAhead,
      y: BALL_RADIUS * 0.8,
      z: hitBall.z + dirZ * lookAhead,
    },
  };
}

export function computeTitleShowcaseFraming(
  aspect: number,
  isCompactLandscape = false,
  fovDeg = 40,
): FramingResult {
  const safeAspect = Math.max(0.25, Number.isFinite(aspect) ? aspect : 16 / 9);
  const base = computeResponsiveFraming(safeAspect, fovDeg);
  if (isCompactLandscape && safeAspect >= 1.3) {
    // Mobile landscape 2-column split: left ~44% setup panel, right-top open 3D table showcase,
    // right-bottom compact action CTA cluster -> nudge table slightly right & higher in frame.
    const shiftX = -3.85;
    const shiftY = -0.95;
    const shiftZ = 1.45;
    return {
      distance: base.distance,
      target: {
        x: base.target.x + shiftX,
        y: base.target.y + shiftY,
        z: base.target.z - 0.35,
      },
      position: {
        x: base.position.x + shiftX - 1.15,
        y: Math.max(2.6, base.position.y - 0.65),
        z: base.position.z + shiftZ,
      },
    };
  }
  if (safeAspect >= 1.15) {
    const shiftX = -4.2;
    return {
      distance: base.distance,
      target: {
        x: base.target.x + shiftX,
        y: base.target.y,
        z: base.target.z - 0.3,
      },
      position: {
        x: base.position.x + shiftX - 1.1,
        y: base.position.y - 1.2,
        z: base.position.z + 0.8,
      },
    };
  }
  if (safeAspect < 0.85) {
    return {
      distance: base.distance,
      target: {
        x: base.target.x,
        y: base.target.y,
        z: base.target.z + 5.2,
      },
      position: {
        x: base.position.x,
        y: base.position.y + 1.4,
        z: base.position.z + 3.6,
      },
    };
  }
  return base;
}

export type PostShotCameraMode = 'AIM' | 'POCKET' | 'OVERHEAD';

export interface PostShotCameraState {
  mode: PostShotCameraMode;
  targetPocketId: string | null;
  targetBallId: string | null;
  pocketApproachElapsed: number;
  pocketHoldElapsed: number;
  hasUsedPocketCut: boolean;
  settleElapsed: number;
  ignoredPocketedIds: string[];
}

export interface PocketApproachCandidate {
  ballId: string;
  pocketId: string;
  eta: number;
  isCaptured: boolean;
}

export interface PostShotCameraStepResult {
  state: PostShotCameraState;
  modeChanged: boolean;
  event: 'none' | 'enter_pocket' | 'enter_overhead' | 'return_to_aim';
}

export const POST_SHOT_CAMERA_CONFIG = {
  overheadPitchDeg: 30, // low broadcast overview framing all 4 rails & 6 pockets close to eye-level
  overheadFillRatioDesktop: 0.90,
  overheadFillRatioPortrait: 0.90,
  pocketApproachDist: 3.2, // predictive trigger radius near pocket mouth for crisp close-up
  pocketMinSpeed: 0.38, // minimum speed (units/s) to trigger predictive approach
  pocketAlignCos: 0.90, // velocity must aim tightly toward pocket mouth
  pocketMaxPerpErrorFactor: 1.25, // perp miss <= pocket.radius + ballRadius * factor
  pocketMaxEtaSec: 1.15, // avoid locking camera onto very slow distant drifts
  pocketMaxCrowdMoving: 4, // suppress predictive cut on chaotic break scatters
  pocketCrowdOverrideDist: 1.75, // unless a ball is right at the mouth or captured
  pocketCamBackOffset: 2.25, // distance behind pocket center outside rails
  pocketCamSideOffset: 0.78, // lateral offset so pocket jaws & incoming ball stay clear
  pocketCamHeight: 1.40, // low close-up clearing the cream leather pocket rim
  pocketMaxApproachWaitSec: 1.25, // max time waiting for approaching ball to reach pocket mouth
  pocketHoldDuration: 0.55, // hold beat after miss / jaw rattle-out
  pocketCaptureHoldDuration: 0.95, // hold beat after ball is potted to show net drop & runner
  pocketMaxTotalDuration: 2.2, // hard safety cap so POCKET view never lingers too long
  settleReturnDelay: 0.15, // calm pause after all balls stop before returning to AIM
} as const;

export function createInitialPostShotCameraState(): PostShotCameraState {
  return {
    mode: 'AIM',
    targetPocketId: null,
    targetBallId: null,
    pocketApproachElapsed: 0,
    pocketHoldElapsed: 0,
    hasUsedPocketCut: false,
    settleElapsed: 0,
    ignoredPocketedIds: [],
  };
}

export function onShotFiredCameraState(balls?: readonly PhysicsBall[]): PostShotCameraState {
  return {
    mode: 'OVERHEAD',
    targetPocketId: null,
    targetBallId: null,
    pocketApproachElapsed: 0,
    pocketHoldElapsed: 0,
    hasUsedPocketCut: false,
    settleElapsed: 0,
    ignoredPocketedIds: balls ? balls.filter((b) => Boolean(b.pocketedId)).map((b) => b.id) : [],
  };
}

export function computeOverheadCameraPose(
  aspect: number,
  fovDeg = 40,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): FramingResult {
  const safeAspect = Math.max(0.25, aspect);
  const vFov = (fovDeg * Math.PI) / 180;
  const tanHalfV = Math.tan(vFov / 2);
  const tanHalfH = tanHalfV * safeAspect;
  const pitch = (POST_SHOT_CAMERA_CONFIG.overheadPitchDeg * Math.PI) / 180;
  const effectiveFill =
    safeAspect < 1
      ? POST_SHOT_CAMERA_CONFIG.overheadFillRatioPortrait
      : POST_SHOT_CAMERA_CONFIG.overheadFillRatioDesktop;

  const uy = Math.sin(pitch);
  const uz = Math.cos(pitch);
  const vy = Math.cos(pitch);
  const vz = -Math.sin(pitch);

  const halfW = spec.bedWidth / 2 + spec.cushionDepth + spec.railWidth;
  const halfL = spec.bedLength / 2 + spec.cushionDepth + spec.railWidth;
  const minY = -0.08;
  const maxY = 0.25;

  // Perspective-center look-at along Z so top & bottom table rails fill viewport evenly without excessive height
  let bestTarget: Vec3 = { x: 0, y: 0.08, z: 2.2 };
  let bestDist = Infinity;
  for (let tz = 0.5; tz <= 3.5; tz += 0.1) {
    const candidateTarget: Vec3 = { x: 0, y: 0.08, z: tz };
    let requiredDist = 0;
    for (const sx of [-1, 1]) {
      for (const sy of [minY, maxY]) {
        for (const sz of [-1, 1]) {
          const qx = sx * halfW - candidateTarget.x;
          const qy = sy - candidateTarget.y;
          const qz = sz * halfL - candidateTarget.z;
          const xCam = Math.abs(qx);
          const yCam = Math.abs(qy * vy + qz * vz);
          const zCam = qy * uy + qz * uz;
          const dH = zCam + xCam / (effectiveFill * tanHalfH);
          const dV = zCam + yCam / (effectiveFill * tanHalfV);
          requiredDist = Math.max(requiredDist, dH, dV);
        }
      }
    }
    if (requiredDist < bestDist) {
      bestDist = requiredDist;
      bestTarget = candidateTarget;
    }
  }

  return {
    distance: bestDist,
    target: bestTarget,
    position: {
      x: bestTarget.x,
      y: bestTarget.y + uy * bestDist,
      z: bestTarget.z + uz * bestDist,
    },
  };
}

export function computePocketCameraPose(
  pocketId: string,
  ballPos: Pick<PhysicsBall, 'x' | 'y' | 'z'> | null,
  aspect: number,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): { position: Vec3; target: Vec3 } {
  const p = spec.pockets.find((pk) => pk.id === pocketId) ?? spec.pockets[0];
  const compact = aspect < 1 ? 1.24 : 1.0;

  let ox = Math.sign(p.x) || 1;
  let oz = p.type === 'corner' ? Math.sign(p.z) || 1 : 0;
  const oLen = Math.hypot(ox, oz) || 1;
  ox /= oLen;
  oz /= oLen;

  const tx = -oz;
  const tz = ox;
  let sideSign = 1;
  if (ballPos) {
    const bx = ballPos.x - p.x;
    const bz = ballPos.z - p.z;
    const lateral = bx * tx + bz * tz;
    if (Math.abs(lateral) > 1e-4) {
      sideSign = lateral > 0 ? -1 : 1;
    }
  }

  const back = POST_SHOT_CAMERA_CONFIG.pocketCamBackOffset * compact;
  const side = POST_SHOT_CAMERA_CONFIG.pocketCamSideOffset * compact * sideSign;
  const height = POST_SHOT_CAMERA_CONFIG.pocketCamHeight * compact;

  const pos: Vec3 = {
    x: p.x + ox * back + tx * side,
    y: height,
    z: p.z + oz * back + tz * side,
  };

  let target: Vec3 = { x: p.x, y: -0.05, z: p.z };
  if (ballPos) {
    if (ballPos.y < 0) {
      target = { x: p.x, y: -0.14, z: p.z };
    } else {
      const dx = ballPos.x - p.x;
      const dz = ballPos.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      const clamped = Math.min(1.1, d);
      target = {
        x: p.x + (dx / d) * clamped * 0.32,
        y: 0.06,
        z: p.z + (dz / d) * clamped * 0.32,
      };
    }
  }

  return { position: pos, target };
}

export function detectPocketApproach(
  balls: readonly PhysicsBall[],
  spec: TableSpec = SNOOKER_TABLE_SPEC,
  ballRadius = BALL_RADIUS,
  ignoredPocketedIds: readonly string[] = [],
): PocketApproachCandidate | null {
  // 1. Prioritize any ball already newly pocketed and dropping (excluding previously pocketed balls)
  const ignoredSet = ignoredPocketedIds.length > 0 ? new Set(ignoredPocketedIds) : null;
  let capturedCandidate: PocketApproachCandidate | null = null;
  for (const b of balls) {
    if (ignoredSet && ignoredSet.has(b.id)) continue;
    if (b.pocketedId && b.pocketStage && b.pocketStage !== 'rest') {
      if (b.id !== 'cue') {
        return {
          ballId: b.id,
          pocketId: b.pocketedId,
          eta: 0,
          isCaptured: true,
        };
      }
      if (!capturedCandidate) {
        capturedCandidate = {
          ballId: b.id,
          pocketId: b.pocketedId,
          eta: 0,
          isCaptured: true,
        };
      }
    }
  }
  if (capturedCandidate) return capturedCandidate;

  // 2. Predictive scan for active balls heading cleanly toward a pocket mouth
  const active = balls.filter((b) => !b.pocketedId && b.y >= 0);
  let movingCount = 0;
  for (const b of active) {
    if (Math.hypot(b.vx, b.vz) > 0.45) movingCount++;
  }

  let best: { candidate: PocketApproachCandidate; score: number } | null = null;

  for (const b of active) {
    const speed = Math.hypot(b.vx, b.vz);
    if (speed < POST_SHOT_CAMERA_CONFIG.pocketMinSpeed) continue;
    const vxUnit = b.vx / speed;
    const vzUnit = b.vz / speed;

    for (const p of spec.pockets) {
      const toPX = p.x - b.x;
      const toPZ = p.z - b.z;
      const dist = Math.hypot(toPX, toPZ);
      if (dist > POST_SHOT_CAMERA_CONFIG.pocketApproachDist || dist < 1e-4) continue;
      if (
        movingCount > POST_SHOT_CAMERA_CONFIG.pocketMaxCrowdMoving &&
        dist > POST_SHOT_CAMERA_CONFIG.pocketCrowdOverrideDist
      ) {
        continue;
      }

      const alignCos = (vxUnit * toPX + vzUnit * toPZ) / dist;
      if (alignCos < POST_SHOT_CAMERA_CONFIG.pocketAlignCos) continue;

      const perp = Math.abs(vxUnit * toPZ - vzUnit * toPX);
      const maxPerp = p.radius + ballRadius * POST_SHOT_CAMERA_CONFIG.pocketMaxPerpErrorFactor;
      if (perp > maxPerp) continue;

      const eta = dist / speed;
      if (eta > POST_SHOT_CAMERA_CONFIG.pocketMaxEtaSec) continue;

      // Skip if another on-bed ball directly blocks the path to the pocket
      let blocked = false;
      for (const other of active) {
        if (other === b) continue;
        const ox = other.x - b.x;
        const oz = other.z - b.z;
        const proj = ox * vxUnit + oz * vzUnit;
        if (proj <= 0 || proj >= dist - ballRadius * 1.4) continue;
        const cross = Math.abs(vxUnit * oz - vzUnit * ox);
        if (cross < ballRadius * 1.85) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const cuePenalty = b.id === 'cue' ? 10 : 0;
      const score = cuePenalty + eta + perp * 1.5;
      if (!best || score < best.score) {
        best = {
          candidate: {
            ballId: b.id,
            pocketId: p.id,
            eta,
            isCaptured: false,
          },
          score,
        };
      }
    }
  }

  return best ? best.candidate : null;
}

export function stepPostShotCameraState(
  state: PostShotCameraState,
  balls: readonly PhysicsBall[],
  dt: number,
  anyMoving: boolean,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): PostShotCameraStepResult {
  if (state.mode === 'AIM') {
    return { state, modeChanged: false, event: 'none' };
  }

  const safeDt = Math.max(0, dt);

  if (state.mode === 'POCKET') {
    const settleElapsed = anyMoving ? 0 : state.settleElapsed + safeDt;
    const tracked = balls.find((b) => b.id === state.targetBallId);
    const pocket = spec.pockets.find((p) => p.id === state.targetPocketId);
    const isCaptured = Boolean(tracked && tracked.pocketedId === state.targetPocketId);

    let stillApproaching = false;
    if (
      !isCaptured &&
      tracked &&
      pocket &&
      !tracked.pocketedId &&
      state.pocketApproachElapsed < POST_SHOT_CAMERA_CONFIG.pocketMaxApproachWaitSec
    ) {
      const speed = Math.hypot(tracked.vx, tracked.vz);
      const toPX = pocket.x - tracked.x;
      const toPZ = pocket.z - tracked.z;
      const dist = Math.hypot(toPX, toPZ);
      if (
        speed >= POST_SHOT_CAMERA_CONFIG.pocketMinSpeed &&
        dist > 1e-4 &&
        dist <= POST_SHOT_CAMERA_CONFIG.pocketApproachDist + 0.3
      ) {
        const alignCos = (tracked.vx * toPX + tracked.vz * toPZ) / (speed * dist);
        if (alignCos >= 0.72) {
          stillApproaching = true;
        }
      }
    }

    const pocketApproachElapsed = stillApproaching
      ? state.pocketApproachElapsed + safeDt
      : state.pocketApproachElapsed;
    const pocketHoldElapsed = stillApproaching
      ? state.pocketHoldElapsed
      : state.pocketHoldElapsed + safeDt;
    const maxHold = isCaptured
      ? POST_SHOT_CAMERA_CONFIG.pocketCaptureHoldDuration
      : POST_SHOT_CAMERA_CONFIG.pocketHoldDuration;
    const totalPocketTime = pocketApproachElapsed + pocketHoldElapsed;

    if (
      pocketHoldElapsed >= maxHold ||
      totalPocketTime >= POST_SHOT_CAMERA_CONFIG.pocketMaxTotalDuration
    ) {
      if (!anyMoving && settleElapsed >= POST_SHOT_CAMERA_CONFIG.settleReturnDelay) {
        return {
          state: createInitialPostShotCameraState(),
          modeChanged: true,
          event: 'return_to_aim',
        };
      }
      return {
        state: {
          mode: 'OVERHEAD',
          targetPocketId: null,
          targetBallId: null,
          pocketApproachElapsed: 0,
          pocketHoldElapsed: 0,
          hasUsedPocketCut: true,
          settleElapsed,
          ignoredPocketedIds: state.ignoredPocketedIds,
        },
        modeChanged: true,
        event: 'enter_overhead',
      };
    }

    return {
      state: {
        ...state,
        pocketApproachElapsed,
        pocketHoldElapsed,
        settleElapsed,
      },
      modeChanged: false,
      event: 'none',
    };
  }

  // state.mode === 'OVERHEAD'
  if (!state.hasUsedPocketCut) {
    const candidate = detectPocketApproach(balls, spec, BALL_RADIUS, state.ignoredPocketedIds);
    if (candidate) {
      return {
        state: {
          mode: 'POCKET',
          targetPocketId: candidate.pocketId,
          targetBallId: candidate.ballId,
          pocketApproachElapsed: 0,
          pocketHoldElapsed: 0,
          hasUsedPocketCut: true,
          settleElapsed: 0,
          ignoredPocketedIds: state.ignoredPocketedIds,
        },
        modeChanged: true,
        event: 'enter_pocket',
      };
    }
  }

  if (!anyMoving) {
    const settleElapsed = state.settleElapsed + safeDt;
    if (settleElapsed >= POST_SHOT_CAMERA_CONFIG.settleReturnDelay) {
      return {
        state: createInitialPostShotCameraState(),
        modeChanged: true,
        event: 'return_to_aim',
      };
    }
    return {
      state: {
        ...state,
        settleElapsed,
      },
      modeChanged: false,
      event: 'none',
    };
  }

  return {
    state: state.settleElapsed !== 0 ? { ...state, settleElapsed: 0 } : state,
    modeChanged: false,
    event: 'none',
  };
}

export const SNOOKER_BALL_POINTS = {
  red: 1,
  yellow: 2,
  green: 3,
  brown: 4,
  blue: 5,
  pink: 6,
  black: 7,
  cue: 0,
} as const;

export function getSnookerBallPointValue(ballId: string): number {
  if (!ballId) return 0;
  if (ballId === 'red' || ballId.startsWith('red_')) return SNOOKER_BALL_POINTS.red;
  if (ballId in SNOOKER_BALL_POINTS) {
    return SNOOKER_BALL_POINTS[ballId as keyof typeof SNOOKER_BALL_POINTS];
  }
  return 0;
}

export function getSnookerBallLabel(ballId: string): string {
  if (!ballId) return '';
  if (ballId === 'red' || ballId.startsWith('red_')) return 'Red';
  return ballId.charAt(0).toUpperCase() + ballId.slice(1);
}

export interface SnookerScoreState {
  score: number;
  lastPotPoints: number;
  lastPotBallId: string | null;
  pottedCount: number;
}

export function createInitialScoreState(): SnookerScoreState {
  return {
    score: 0,
    lastPotPoints: 0,
    lastPotBallId: null,
    pottedCount: 0,
  };
}

export function applyPocketedBallScore(
  state: SnookerScoreState,
  ballId: string,
): SnookerScoreState {
  const points = getSnookerBallPointValue(ballId);
  return {
    score: state.score + points,
    lastPotPoints: points,
    lastPotBallId: ballId,
    pottedCount: state.pottedCount + (points > 0 ? 1 : 0),
  };
}

export const AIM_TUNING = {
  slowSensitivityRadPerPx: 0.0011,
  fastSensitivityRadPerPx: 0.0044,
  slowThresholdPx: 2,
  fastThresholdPx: 24,
  fineAimMultiplier: 0.25,
  arrowTapStepRad: 0.004,
  arrowHoldRadPerSec: 0.58,
  pitchDeadzonePx: 1.5,
  pitchHorizontalDominanceRatio: 1.15,
  pitchSensitivityRadPerPx: 0.0024,
  zoomSensitivityScalePerPx: 0.0045,
  objectGuideLength: 5.8,
  deflectGuideLength: 1.45,
} as const;

export function computeAimDeltaAngle(dx: number, fineAim = false): number {
  if (!Number.isFinite(dx) || dx === 0) return 0;
  const absDx = Math.abs(dx);
  const span = Math.max(1e-5, AIM_TUNING.fastThresholdPx - AIM_TUNING.slowThresholdPx);
  const t = Math.max(0, Math.min(1, (absDx - AIM_TUNING.slowThresholdPx) / span));
  const smoothT = t * t * (3 - 2 * t);
  const radPerPx =
    AIM_TUNING.slowSensitivityRadPerPx +
    smoothT * (AIM_TUNING.fastSensitivityRadPerPx - AIM_TUNING.slowSensitivityRadPerPx);
  const scale = fineAim ? AIM_TUNING.fineAimMultiplier : 1;
  return -dx * radPerPx * scale;
}

export function computePitchDelta(dx: number, dy: number, fineAim = false): number {
  if (fineAim || !Number.isFinite(dy) || dy === 0) return 0;
  const absDx = Number.isFinite(dx) ? Math.abs(dx) : 0;
  const absDy = Math.abs(dy);
  const threshold = Math.max(
    AIM_TUNING.pitchDeadzonePx,
    absDx * AIM_TUNING.pitchHorizontalDominanceRatio,
  );
  if (absDy <= threshold) return 0;
  const effectiveDy = absDy - threshold;
  return -Math.sign(dy) * effectiveDy * AIM_TUNING.pitchSensitivityRadPerPx;
}

export function computeZoomDelta(dx: number, dy: number, fineAim = false): number {
  if (fineAim || !Number.isFinite(dy) || dy === 0) return 0;
  const absDx = Number.isFinite(dx) ? Math.abs(dx) : 0;
  const absDy = Math.abs(dy);
  const threshold = Math.max(
    AIM_TUNING.pitchDeadzonePx,
    absDx * AIM_TUNING.pitchHorizontalDominanceRatio,
  );
  if (absDy <= threshold) return 0;
  const effectiveDy = absDy - threshold;
  // Drag up (dy < 0) zooms out (+scale), drag down (dy > 0) zooms in (-scale)
  return -Math.sign(dy) * effectiveDy * AIM_TUNING.zoomSensitivityScalePerPx;
}

export function computeArrowAimStep(
  direction: -1 | 0 | 1,
  fineAim = false,
  holdDt?: number,
): number {
  if (direction === 0) return 0;
  const scale = fineAim ? AIM_TUNING.fineAimMultiplier : 1;
  if (holdDt !== undefined) {
    if (!Number.isFinite(holdDt) || holdDt <= 0) return 0;
    return direction * AIM_TUNING.arrowHoldRadPerSec * scale * holdDt;
  }
  return direction * AIM_TUNING.arrowTapStepRad * scale;
}

export function clampRayToTableBed(
  startX: number,
  startZ: number,
  dirX: number,
  dirZ: number,
  maxLength: number,
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): { endX: number; endZ: number; length: number } {
  const safeMax = Number.isFinite(maxLength) && maxLength > 0 ? maxLength : 0;
  const minX = -spec.bedWidth / 2 + ballRadius;
  const maxX = spec.bedWidth / 2 - ballRadius;
  const minZ = -spec.bedLength / 2 + ballRadius;
  const maxZ = spec.bedLength / 2 - ballRadius;

  let bestT = safeMax;
  if (dirX > 1e-7) bestT = Math.min(bestT, Math.max(0, (maxX - startX) / dirX));
  else if (dirX < -1e-7) bestT = Math.min(bestT, Math.max(0, (minX - startX) / dirX));

  if (dirZ > 1e-7) bestT = Math.min(bestT, Math.max(0, (maxZ - startZ) / dirZ));
  else if (dirZ < -1e-7) bestT = Math.min(bestT, Math.max(0, (minZ - startZ) / dirZ));

  const length = Math.max(0, Number.isFinite(bestT) ? bestT : 0);
  return {
    endX: startX + dirX * length,
    endZ: startZ + dirZ * length,
    length,
  };
}

export const AIM_GUIDE_DISTANCE = {
  closeHideDist: 2.3,
  farFullDist: 3.5,
} as const;

export function computeAimGuideVisibility(distance: number): number {
  if (!Number.isFinite(distance) || distance <= AIM_GUIDE_DISTANCE.closeHideDist) {
    return 0;
  }
  if (distance >= AIM_GUIDE_DISTANCE.farFullDist) {
    return 1;
  }
  const t =
    (distance - AIM_GUIDE_DISTANCE.closeHideDist) /
    (AIM_GUIDE_DISTANCE.farFullDist - AIM_GUIDE_DISTANCE.closeHideDist);
  return t * t * (3 - 2 * t);
}

export function computeCueSpinFromOffset(
  dxPx: number,
  dyPx: number,
  maxRadiusPx: number,
  deadzoneRatio = 0.14,
): { x: number; y: number } {
  if (!Number.isFinite(dxPx) || !Number.isFinite(dyPx) || !Number.isFinite(maxRadiusPx) || maxRadiusPx <= 0) {
    return { x: 0, y: 0 };
  }
  let nx = dxPx / maxRadiusPx;
  let ny = -dyPx / maxRadiusPx;
  const len = Math.hypot(nx, ny);
  if (len < deadzoneRatio) {
    return { x: 0, y: 0 };
  }
  if (len > 1) {
    nx /= len;
    ny /= len;
  }
  return { x: nx, y: ny };
}

export function computeCueSpinFromDelta(
  startSpinX: number,
  startSpinY: number,
  dxPx: number,
  dyPx: number,
  dialRadiusPx: number,
  deadzoneRatio = 0.08,
): { x: number; y: number } {
  const baseX = Number.isFinite(startSpinX) ? startSpinX : 0;
  const baseY = Number.isFinite(startSpinY) ? startSpinY : 0;
  const deltaX = Number.isFinite(dxPx) && dialRadiusPx > 0 ? dxPx / dialRadiusPx : 0;
  const deltaY = Number.isFinite(dyPx) && dialRadiusPx > 0 ? -dyPx / dialRadiusPx : 0;
  let nx = baseX + deltaX;
  let ny = baseY + deltaY;
  const len = Math.hypot(nx, ny);
  if (len < deadzoneRatio) {
    return { x: 0, y: 0 };
  }
  if (len > 1) {
    nx /= len;
    ny /= len;
  }
  return { x: nx, y: ny };
}

export function formatCueSpinLabel(
  spinX: number,
  spinY: number,
): { title: string; detail: string } {
  const x = Number.isFinite(spinX) ? spinX : 0;
  const y = Number.isFinite(spinY) ? spinY : 0;
  const mag = Math.hypot(x, y);
  if (mag < 0.08) {
    return { title: 'จุดกลาง', detail: 'แทงกลางลูก' };
  }

  let title = 'จุดกลาง';
  if (Math.abs(y) >= Math.abs(x)) {
    if (y > 0) title = 'ตามลูก';
    else title = Math.abs(y) >= 0.65 ? 'สกรูเต็ม' : 'สกรูเบา';
  } else {
    title = x < 0 ? 'ไซด์ซ้าย' : 'ไซด์ขวา';
  }

  const parts: string[] = [];
  const yPct = Math.round(Math.abs(y) * 100);
  const xPct = Math.round(Math.abs(x) * 100);
  if (yPct >= 8) {
    parts.push(`${y > 0 ? 'บน' : 'ล่าง'} ${yPct}%`);
  }
  if (xPct >= 8) {
    parts.push(`${x < 0 ? 'ซ้าย' : 'ขวา'} ${xPct}%`);
  }
  return {
    title,
    detail: parts.length > 0 ? parts.join(' · ') : 'แทงกลางลูก',
  };
}

export const SNOOKER_COLOUR_IDS = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'] as const;
export type SnookerColourId = (typeof SNOOKER_COLOUR_IDS)[number];

export const SNOOKER_SPOT_PRIORITY_ORDER: readonly SnookerColourId[] = [
  'black',
  'pink',
  'blue',
  'brown',
  'green',
  'yellow',
];

export type SnookerFramePhase =
  | 'reds_cycle'
  | 'post_last_red_colour'
  | 'clearing'
  | 'respotted_black'
  | 'frame_over';
export type SnookerTarget = 'red' | 'colour' | SnookerColourId | 'none';
export type AimTargetValidity = 'none' | 'valid' | 'foul' | 'free_ball';

export function isSnookerRedId(ballId: string): boolean {
  return ballId === 'red' || ballId.startsWith('red_');
}

export function isSnookerColourId(ballId: string): ballId is SnookerColourId {
  return (SNOOKER_COLOUR_IDS as readonly string[]).includes(ballId);
}

export function getSnookerBallThaiLabel(ballId: string): string {
  if (isSnookerRedId(ballId)) return 'ลูกแดง';
  switch (ballId) {
    case 'yellow':
      return 'ลูกเหลือง';
    case 'green':
      return 'ลูกเขียว';
    case 'brown':
      return 'ลูกน้ำตาล';
    case 'blue':
      return 'ลูกน้ำเงิน';
    case 'pink':
      return 'ลูกชมพู';
    case 'black':
      return 'ลูกดำ';
    case 'cue':
      return 'ลูกขาว';
    case 'colour':
      return 'ลูกสี';
    default:
      return ballId;
  }
}

export function getSnookerBallSwatchHex(target: SnookerTarget): string {
  switch (target) {
    case 'red':
      return '#c62828';
    case 'yellow':
      return '#eab308';
    case 'green':
      return '#059669';
    case 'brown':
      return '#9a4319';
    case 'blue':
      return '#2563eb';
    case 'pink':
      return '#f472b6';
    case 'black':
      return '#1f2937';
    case 'colour':
      return 'conic-gradient(#eab308, #059669, #9a4319, #2563eb, #f472b6, #1f2937, #eab308)';
    default:
      return '#9ca3af';
  }
}

export function getPlayFramePlacements(r = BALL_RADIUS): BallPlacement[] {
  return getStandardSnookerBallPlacements(r).map((b) =>
    b.id === 'yellow'
      ? {
          ...b,
          x: SNOOKER_TABLE_SPEC.spots.yellow.x,
          y: r,
          z: SNOOKER_TABLE_SPEC.spots.yellow.z,
        }
      : b,
  );
}

export function isSpotPositionClear(
  x: number,
  z: number,
  balls: readonly PhysicsBall[],
  ignoreBallId: string,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
  ballRadius = BALL_RADIUS,
): boolean {
  const maxX = spec.bedWidth / 2 - ballRadius - 0.004;
  const maxZ = spec.bedLength / 2 - ballRadius - 0.004;
  if (Math.abs(x) > maxX || Math.abs(z) > maxZ) {
    return false;
  }
  const minSepSq = Math.pow(ballRadius * 2 + 0.003, 2);
  for (const b of balls) {
    if (b.id === ignoreBallId || b.pocketedId || b.y < 0) continue;
    const dx = b.x - x;
    const dz = b.z - z;
    if (dx * dx + dz * dz < minSepSq) {
      return false;
    }
  }
  return true;
}

export interface RespotPositionResult {
  x: number;
  z: number;
  spotUsed: SnookerColourId | 'top_line' | 'fallback';
}

export function resolveColourRespotPosition(
  ballId: SnookerColourId,
  balls: readonly PhysicsBall[],
  spec: TableSpec = SNOOKER_TABLE_SPEC,
  ballRadius = BALL_RADIUS,
): RespotPositionResult {
  const ownSpot = spec.spots[ballId];
  if (isSpotPositionClear(ownSpot.x, ownSpot.z, balls, ballId, spec, ballRadius)) {
    return { x: ownSpot.x, z: ownSpot.z, spotUsed: ballId };
  }

  for (const candidate of SNOOKER_SPOT_PRIORITY_ORDER) {
    if (candidate === ballId) continue;
    const spot = spec.spots[candidate];
    if (isSpotPositionClear(spot.x, spot.z, balls, ballId, spec, ballRadius)) {
      return { x: spot.x, z: spot.z, spotUsed: candidate };
    }
  }

  // WPBSA Rule 3.7(c): all 6 spots occupied -> place as near as possible to own spot toward top cushion (-Z)
  const minZ = -(spec.bedLength / 2 - ballRadius - 0.006);
  const maxZ = spec.bedLength / 2 - ballRadius - 0.006;
  const step = 0.01;
  for (let z = ownSpot.z - step; z >= minZ; z -= step) {
    if (isSpotPositionClear(ownSpot.x, z, balls, ballId, spec, ballRadius)) {
      return { x: ownSpot.x, z, spotUsed: 'top_line' };
    }
  }
  for (let z = ownSpot.z + step; z <= maxZ; z += step) {
    if (isSpotPositionClear(ownSpot.x, z, balls, ballId, spec, ballRadius)) {
      return { x: ownSpot.x, z, spotUsed: 'top_line' };
    }
  }

  // Emergency radial spiral if an entire vertical line is packed
  for (let radius = step; radius <= 3.0; radius += 0.04) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      const cx = ownSpot.x + Math.cos(ang) * radius;
      const cz = ownSpot.z + Math.sin(ang) * radius;
      if (isSpotPositionClear(cx, cz, balls, ballId, spec, ballRadius)) {
        return { x: cx, z: cz, spotUsed: 'fallback' };
      }
    }
  }

  return { x: ownSpot.x, z: ownSpot.z, spotUsed: ballId };
}

export interface RespottedBallRecord {
  ballId: SnookerColourId;
  x: number;
  z: number;
  spotUsed: RespotPositionResult['spotUsed'];
}

export function respotColourBallsInOrder(
  ballIds: readonly string[],
  balls: PhysicsBall[],
  spec: TableSpec = SNOOKER_TABLE_SPEC,
  ballRadius = BALL_RADIUS,
): RespottedBallRecord[] {
  const uniqueColours = Array.from(new Set(ballIds.filter(isSnookerColourId)));
  uniqueColours.sort((a, b) => getSnookerBallPointValue(b) - getSnookerBallPointValue(a));

  const touchedPockets = new Set<string>();
  const respotted: RespottedBallRecord[] = [];

  for (const colourId of uniqueColours) {
    const ball = balls.find((b) => b.id === colourId);
    if (!ball) continue;
    if (ball.pocketedId) {
      touchedPockets.add(ball.pocketedId);
    }

    const pos = resolveColourRespotPosition(colourId, balls, spec, ballRadius);
    ball.x = pos.x;
    ball.y = ballRadius;
    ball.z = pos.z;
    ball.vx = 0;
    ball.vz = 0;
    delete ball.spinVx;
    delete ball.spinVz;
    delete ball.spinSide;
    delete ball.spinSideVel;
    delete ball.pocketedId;
    delete ball.pocketProgress;
    delete ball.pocketStage;
    delete ball.pocketDropVy;
    delete ball.pocketRailDist;
    delete ball.pocketRailVel;
    delete ball.pocketSlot;
    delete ball.pocketEntryX;
    delete ball.pocketEntryZ;
    delete ball.pocketEntrySpeed;

    respotted.push({
      ballId: colourId,
      x: pos.x,
      z: pos.z,
      spotUsed: pos.spotUsed,
    });
  }

  // Re-compact runner-rail slots in any pocket from which a colour ball was removed
  for (const pocketId of touchedPockets) {
    const remaining = balls
      .filter((b) => b.pocketedId === pocketId)
      .sort((a, b) => (a.pocketSlot ?? 0) - (b.pocketSlot ?? 0));
    remaining.forEach((b, idx) => {
      const slot = Math.min(3, idx);
      b.pocketSlot = slot;
      if (b.pocketStage === 'rest' || (b.pocketProgress ?? 0) >= 2) {
        const restPos = computePocketedBallPosition(
          pocketId,
          2,
          b.pocketEntryX ?? 0,
          b.pocketEntryZ ?? 0,
          slot,
          ballRadius,
          spec,
        );
        b.x = restPos.x;
        b.y = restPos.y;
        b.z = restPos.z;
      }
    });
  }

  return respotted;
}

export interface ShotEvaluationTelemetry {
  firstContactBallId: string | null;
  pocketedIds: readonly string[];
  cueScratched: boolean;
  touchingOnBallIds?: readonly string[];
}

export interface SnookerFrameEvent {
  type: 'pot' | 'foul' | 'miss' | 'frame_over';
  points: number;
  foulPenalty: number;
  reason?: string;
  pottedLabels: string[];
  respotted: RespottedBallRecord[];
  wasFreeBall?: boolean;
}

export interface SnookerFrameState {
  phase: SnookerFramePhase;
  target: SnookerTarget;
  playerScore: number;
  opponentScore: number;
  currentBreak: number;
  highBreak: number;
  redsRemaining: number;
  freeBallActive: boolean;
  lastEvent: SnookerFrameEvent | null;
}

export function createInitialSnookerFrameState(): SnookerFrameState {
  return {
    phase: 'reds_cycle',
    target: 'red',
    playerScore: 0,
    opponentScore: 0,
    currentBreak: 0,
    highBreak: 0,
    redsRemaining: 15,
    freeBallActive: false,
    lastEvent: null,
  };
}

export function countRedsOnTable(balls: readonly PhysicsBall[]): number {
  let count = 0;
  for (const b of balls) {
    if (!b.pocketedId && b.y >= 0 && isSnookerRedId(b.id)) {
      count++;
    }
  }
  return count;
}

export function getFreeBallPointValue(
  frame: Pick<SnookerFrameState, 'phase' | 'target'>,
): number {
  if (frame.target === 'red') return SNOOKER_BALL_POINTS.red;
  if (frame.phase === 'clearing' && isSnookerColourId(frame.target)) {
    return getSnookerBallPointValue(frame.target);
  }
  return SNOOKER_BALL_POINTS.red;
}

export function computeRemainingPointsOnTable(
  frame: Pick<SnookerFrameState, 'phase'> &
    Partial<Pick<SnookerFrameState, 'freeBallActive' | 'target'>>,
  balls: readonly PhysicsBall[],
): number {
  if (frame.phase === 'frame_over') return 0;

  const reds = countRedsOnTable(balls);
  const allColoursTotal = 27; // 2 + 3 + 4 + 5 + 6 + 7
  const freeBallBonus = frame.freeBallActive
    ? frame.target === 'red'
      ? 8
      : frame.phase === 'clearing' && frame.target && isSnookerColourId(frame.target)
        ? getSnookerBallPointValue(frame.target)
        : 0
    : 0;

  if (frame.phase === 'respotted_black') {
    return SNOOKER_BALL_POINTS.black;
  }

  if (frame.phase === 'post_last_red_colour') {
    return 7 + allColoursTotal;
  }

  if (frame.phase === 'reds_cycle') {
    return reds * 8 + allColoursTotal + freeBallBonus;
  }

  // clearing phase: sum remaining colour balls still on table
  let colourPts = 0;
  for (const cid of SNOOKER_COLOUR_IDS) {
    const b = balls.find((ball) => ball.id === cid);
    if (b && !b.pocketedId && b.y >= 0) {
      colourPts += getSnookerBallPointValue(cid);
    }
  }
  return reds * 8 + colourPts + freeBallBonus;
}

function isRayCorridorBlocked(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  balls: readonly PhysicsBall[],
  ignoreIds: ReadonlySet<string>,
  minClearDist: number,
): boolean {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-8) return false;
  const minClearSq = minClearDist * minClearDist;
  for (const b of balls) {
    if (b.pocketedId || b.y < 0 || ignoreIds.has(b.id)) continue;
    const t = Math.max(0, Math.min(1, ((b.x - ax) * vx + (b.z - az) * vz) / lenSq));
    const px = ax + vx * t;
    const pz = az + vz * t;
    const dSq = (b.x - px) * (b.x - px) + (b.z - pz) * (b.z - pz);
    if (dSq < minClearSq) return true;
  }
  return false;
}

/**
 * Checks official WPBSA Rule 3.10: a player is snookered when the cue ball
 * cannot strike ANY ball-on directly in a straight line on both extreme edges.
 */
export function isCueBallSnookered(
  cueBall: Pick<PhysicsBall, 'x' | 'z' | 'y' | 'pocketedId'> | null | undefined,
  balls: readonly PhysicsBall[],
  target: SnookerTarget,
  ballRadius = BALL_RADIUS,
): boolean {
  if (!cueBall || cueBall.pocketedId || cueBall.y < 0) return false;
  if (target === 'none') return false;

  const activeBalls = balls.filter((b) => !b.pocketedId && b.y >= 0 && b.id !== 'cue');
  const targets =
    target === 'red'
      ? activeBalls.filter((b) => isSnookerRedId(b.id))
      : target === 'colour'
        ? activeBalls.filter((b) => isSnookerColourId(b.id))
        : isSnookerColourId(target)
          ? activeBalls.filter((b) => b.id === target)
          : [];

  if (targets.length === 0) return false;

  const edgeClearRadius = ballRadius * 1.98;
  const edgeSweepRadius = ballRadius * 1.98;

  for (const tb of targets) {
    const dx = tb.x - cueBall.x;
    const dz = tb.z - cueBall.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= edgeSweepRadius + 1e-4) {
      // Touching or near-touching ball-on: both extreme edges are open
      return false;
    }

    const baseAngle = Math.atan2(dx, dz);
    const sinPhi = Math.min(0.995, edgeSweepRadius / dist);
    const tangentDist = Math.sqrt(Math.max(0, dist * dist - (sinPhi * dist) ** 2));
    const phi = Math.asin(sinPhi);
    const ignore = new Set(['cue', tb.id]);

    let bothEdgesOpen = true;
    for (const side of [-1, 1] as const) {
      const ang = baseAngle + side * phi;
      const gx = cueBall.x + Math.sin(ang) * tangentDist;
      const gz = cueBall.z + Math.cos(ang) * tangentDist;
      if (isRayCorridorBlocked(cueBall.x, cueBall.z, gx, gz, balls, ignore, edgeClearRadius)) {
        bothEdgesOpen = false;
        break;
      }
    }

    if (bothEdgesOpen) {
      return false;
    }
  }

  return true;
}

export function isBallValidTarget(
  ballId: string | null | undefined,
  target: SnookerTarget,
  phase: SnookerFramePhase,
  freeBallActive = false,
): boolean {
  if (!ballId || ballId === 'cue' || target === 'none' || phase === 'frame_over') return false;
  if (phase === 'respotted_black') {
    return ballId === 'black';
  }
  if (freeBallActive && (target === 'red' || phase === 'clearing')) {
    return isSnookerRedId(ballId) || isSnookerColourId(ballId);
  }
  if (target === 'red') return isSnookerRedId(ballId);
  if (target === 'colour') return isSnookerColourId(ballId);
  if (isSnookerColourId(target)) return ballId === target;
  return false;
}

export function evaluateAimTargetValidity(
  hitType: 'cushion' | 'ball',
  hitBallId: string | undefined,
  frame: Pick<SnookerFrameState, 'target' | 'phase' | 'freeBallActive'>,
): AimTargetValidity {
  if (hitType !== 'ball' || !hitBallId || frame.phase === 'frame_over' || frame.target === 'none') {
    return 'none';
  }
  if (
    frame.freeBallActive &&
    frame.phase !== 'respotted_black' &&
    (frame.target === 'red' || frame.phase === 'clearing')
  ) {
    return 'free_ball';
  }
  return isBallValidTarget(hitBallId, frame.target, frame.phase, false) ? 'valid' : 'foul';
}

export function detectTouchingBalls(
  cueBall: Pick<PhysicsBall, 'x' | 'z' | 'y' | 'pocketedId'> | null | undefined,
  balls: readonly PhysicsBall[],
  target: SnookerTarget,
  phase: SnookerFramePhase,
  freeBallActive = false,
  ballRadius = BALL_RADIUS,
): { allTouchingIds: string[]; touchingOnIds: string[] } {
  if (!cueBall || cueBall.pocketedId || cueBall.y < 0 || phase === 'frame_over') {
    return { allTouchingIds: [], touchingOnIds: [] };
  }
  const touchThreshold = ballRadius * 2 + 0.014;
  const allTouchingIds: string[] = [];
  const touchingOnIds: string[] = [];
  for (const b of balls) {
    if (b.id === 'cue' || b.pocketedId || b.y < 0) continue;
    const dist = Math.hypot(b.x - cueBall.x, b.z - cueBall.z);
    if (dist <= touchThreshold) {
      allTouchingIds.push(b.id);
      if (isBallValidTarget(b.id, target, phase, freeBallActive)) {
        touchingOnIds.push(b.id);
      }
    }
  }
  return { allTouchingIds, touchingOnIds };
}

export function evaluateSnookerShotOutcome(
  state: SnookerFrameState,
  telemetry: ShotEvaluationTelemetry,
  ballsAfterShot: readonly PhysicsBall[],
): {
  nextState: SnookerFrameState;
  coloursToRespot: SnookerColourId[];
  isFoul: boolean;
} {
  const redsLeft = countRedsOnTable(ballsAfterShot);
  const nonCuePocketed = telemetry.pocketedIds.filter((id) => id !== 'cue');
  const pottedReds = nonCuePocketed.filter(isSnookerRedId);
  const pottedColours = Array.from(new Set(nonCuePocketed.filter(isSnookerColourId)));
  const touchingOnId = telemetry.touchingOnBallIds?.[0] ?? null;
  // WPBSA Rule 3.11: if cue ball was already touching a ball-on, playing away cleanly counts as hitting that ball-on first
  const firstContact = touchingOnId ?? telemetry.firstContactBallId;
  const isRespottedBlack = state.phase === 'respotted_black';
  const isFreeBallShot =
    !isRespottedBlack &&
    Boolean(state.freeBallActive) &&
    (state.target === 'red' || state.phase === 'clearing');

  const targetValue =
    isRespottedBlack
      ? SNOOKER_BALL_POINTS.black
      : state.target === 'red' || state.target === 'colour' || state.target === 'none'
        ? 1
        : getSnookerBallPointValue(state.target);
  const firstContactValue = firstContact ? getSnookerBallPointValue(firstContact) : 0;
  const maxPottedValue = nonCuePocketed.reduce(
    (mx, id) => Math.max(mx, getSnookerBallPointValue(id)),
    0,
  );

  let isFoul = false;
  let foulReason = '';
  let freeBallNominatedId: string | null = null;
  let freeBallRespottedColour: SnookerColourId | null = null;

  if (telemetry.cueScratched) {
    isFoul = true;
    foulReason = 'ลูกขาวลงหลุม';
  } else if (!firstContact) {
    isFoul = true;
    foulReason = 'แทงไม่โดนลูกเป้า';
  } else if (isRespottedBlack) {
    if (firstContact !== 'black') {
      isFoul = true;
      foulReason = 'ต้องโดนลูกดำในช็อตชิงดำ';
    } else if (pottedReds.length > 0 || pottedColours.some((c) => c !== 'black')) {
      isFoul = true;
      foulReason = 'ลงลูกผิดกติกาในช็อตชิงดำ';
    }
  } else if (isFreeBallShot) {
    freeBallNominatedId = firstContact;
    if (state.target === 'red') {
      if (isSnookerColourId(firstContact)) {
        // Free ball on Reds: nominated a colour as red-equivalent (1 pt)
        if (pottedColours.some((c) => c !== firstContact)) {
          const wrongC = pottedColours.find((c) => c !== firstContact)!;
          isFoul = true;
          foulReason = `ลง${getSnookerBallThaiLabel(wrongC)}ผิดกติกา Free Ball`;
        } else if (pottedColours.includes(firstContact)) {
          freeBallRespottedColour = firstContact;
        }
      } else {
        // Hit a real red during Free Ball on Reds
        if (pottedColours.length > 0) {
          isFoul = true;
          foulReason = `ลง${getSnookerBallThaiLabel(pottedColours[0])}ผิดกติกา`;
        }
      }
    } else if (state.phase === 'clearing' && isSnookerColourId(state.target)) {
      if (firstContact === state.target) {
        if (pottedReds.length > 0 || pottedColours.some((c) => c !== state.target)) {
          const wrongId = pottedColours.find((c) => c !== state.target) ?? pottedReds[0];
          isFoul = true;
          foulReason = `ลง${getSnookerBallThaiLabel(wrongId)}ผิดลำดับ`;
        }
      } else if (isSnookerColourId(firstContact)) {
        // Free ball in clearing phase: nominated another colour worth target's value
        if (pottedReds.length > 0 || pottedColours.some((c) => c !== firstContact && c !== state.target)) {
          const wrongId =
            pottedColours.find((c) => c !== firstContact && c !== state.target) ?? pottedReds[0];
          isFoul = true;
          foulReason = `ลง${getSnookerBallThaiLabel(wrongId)}ผิดกติกา Free Ball`;
        } else if (pottedColours.includes(firstContact)) {
          freeBallRespottedColour = firstContact;
        }
      }
    }
  } else if (state.target === 'red') {
    if (!isSnookerRedId(firstContact)) {
      isFoul = true;
      foulReason = `โดน${getSnookerBallThaiLabel(firstContact)}ก่อนลูกแดง`;
    } else if (pottedColours.length > 0) {
      isFoul = true;
      foulReason = `ลง${getSnookerBallThaiLabel(pottedColours[0])}ผิดกติกา`;
    }
  } else if (state.target === 'colour') {
    if (!isSnookerColourId(firstContact)) {
      isFoul = true;
      foulReason = 'รอบลูกสีแต่โดนลูกแดงก่อน';
    } else if (pottedReds.length > 0) {
      isFoul = true;
      foulReason = 'ลงลูกแดงในรอบลูกสี';
    } else if (pottedColours.length > 1) {
      isFoul = true;
      foulReason = 'ลงลูกสีพร้อมกันหลายลูก';
    } else if (pottedColours.length === 1 && pottedColours[0] !== firstContact) {
      isFoul = true;
      foulReason = `โดน${getSnookerBallThaiLabel(firstContact)}แต่ลง${getSnookerBallThaiLabel(pottedColours[0])}`;
    }
  } else if (state.phase === 'clearing' && isSnookerColourId(state.target)) {
    if (firstContact !== state.target) {
      isFoul = true;
      foulReason = `ต้องโดน${getSnookerBallThaiLabel(state.target)}ก่อน`;
    } else if (pottedReds.length > 0 || pottedColours.some((c) => c !== state.target)) {
      const wrongId = pottedColours.find((c) => c !== state.target) ?? pottedReds[0];
      isFoul = true;
      foulReason = `ลง${getSnookerBallThaiLabel(wrongId)}ผิดลำดับ`;
    }
  }

  // Decide which colours must respot
  let coloursToRespot: SnookerColourId[] = [];
  if (isRespottedBlack) {
    coloursToRespot = [];
  } else if (isFoul) {
    coloursToRespot = [...pottedColours];
  } else if (state.phase === 'reds_cycle' || state.phase === 'post_last_red_colour') {
    coloursToRespot = [...pottedColours];
  } else if (freeBallRespottedColour) {
    coloursToRespot = [freeBallRespottedColour];
  }

  // Compute lowest remaining colour on bed (including colours that will respot)
  const respotSet = new Set<string>(coloursToRespot);
  const nextClearingColour =
    SNOOKER_COLOUR_IDS.find((cid) => {
      if (respotSet.has(cid)) return true;
      const b = ballsAfterShot.find((ball) => ball.id === cid);
      return Boolean(b && !b.pocketedId && b.y >= 0);
    }) ?? null;

  if (isFoul) {
    const penalty = Math.max(4, targetValue, firstContactValue, maxPottedValue);
    const isFinalBlackFoul =
      state.phase === 'clearing' &&
      state.target === 'black' &&
      redsLeft === 0 &&
      !SNOOKER_COLOUR_IDS.some((cid) => {
        if (cid === 'black') return false;
        if (respotSet.has(cid)) return true;
        const b = ballsAfterShot.find((ball) => ball.id === cid);
        return Boolean(b && !b.pocketedId && b.y >= 0);
      });
    let nextPhase: SnookerFramePhase = state.phase;
    let nextTarget: SnookerTarget = state.target;

    if (isRespottedBlack) {
      nextPhase = 'frame_over';
      nextTarget = 'none';
    } else if (redsLeft > 0) {
      nextPhase = 'reds_cycle';
      nextTarget = 'red';
    } else if (isFinalBlackFoul) {
      // WPBSA Section 3 Rule 4(a): first score or foul on the final black ends the frame;
      // applyShotToMatchState resolves winner or enters respotted_black if scores tie.
      nextPhase = 'frame_over';
      nextTarget = 'none';
      coloursToRespot = [];
    } else if (nextClearingColour) {
      nextPhase = 'clearing';
      nextTarget = nextClearingColour;
    } else {
      nextPhase = 'frame_over';
      nextTarget = 'none';
    }

    return {
      isFoul: true,
      coloursToRespot,
      nextState: {
        phase: nextPhase,
        target: nextTarget,
        playerScore: state.playerScore,
        opponentScore: state.opponentScore + penalty,
        currentBreak: 0,
        highBreak: state.highBreak,
        redsRemaining: redsLeft,
        freeBallActive: false,
        lastEvent: {
          type: 'foul',
          points: 0,
          foulPenalty: penalty,
          reason: foulReason,
          pottedLabels: nonCuePocketed.map(getSnookerBallThaiLabel),
          respotted: [],
          wasFreeBall: isFreeBallShot,
        },
      },
    };
  }

  // Legal shot (pot or clean safety/miss)
  let gainedPoints = 0;
  let pottedLabels: string[] = [];
  let pottedAsFreeBallColour = false;

  if (isFreeBallShot) {
    if (state.target === 'red') {
      if (freeBallRespottedColour) {
        gainedPoints = SNOOKER_BALL_POINTS.red + pottedReds.length * SNOOKER_BALL_POINTS.red;
        pottedLabels = [
          pottedReds.length > 0
            ? `Free Ball (${getSnookerBallThaiLabel(freeBallRespottedColour)}) + ลูกแดง ×${pottedReds.length}`
            : `Free Ball (${getSnookerBallThaiLabel(freeBallRespottedColour)})`,
        ];
        pottedAsFreeBallColour = true;
      } else if (pottedReds.length > 0) {
        gainedPoints = pottedReds.length * SNOOKER_BALL_POINTS.red;
        pottedLabels = [pottedReds.length > 1 ? `ลูกแดง ×${pottedReds.length}` : 'ลูกแดง'];
      }
    } else if (state.phase === 'clearing' && isSnookerColourId(state.target)) {
      const targetPts = getSnookerBallPointValue(state.target);
      if (freeBallRespottedColour) {
        gainedPoints = targetPts + (pottedColours.includes(state.target) ? targetPts : 0);
        pottedLabels = [`Free Ball (${getSnookerBallThaiLabel(freeBallRespottedColour)})`];
        pottedAsFreeBallColour = true;
      } else if (pottedColours.includes(state.target)) {
        gainedPoints = targetPts;
        pottedLabels = [getSnookerBallThaiLabel(state.target)];
      }
    }
  } else if (isRespottedBlack) {
    if (pottedColours.includes('black')) {
      gainedPoints = SNOOKER_BALL_POINTS.black;
      pottedLabels = ['ลูกดำ (ชิงดำ)'];
    }
  } else if (state.target === 'red' && pottedReds.length > 0) {
    gainedPoints = pottedReds.length * SNOOKER_BALL_POINTS.red;
    pottedLabels = [pottedReds.length > 1 ? `ลูกแดง ×${pottedReds.length}` : 'ลูกแดง'];
  } else if (state.target === 'colour' && pottedColours.length === 1) {
    gainedPoints = getSnookerBallPointValue(pottedColours[0]);
    pottedLabels = [getSnookerBallThaiLabel(pottedColours[0])];
  } else if (state.phase === 'clearing' && isSnookerColourId(state.target) && pottedColours.includes(state.target)) {
    gainedPoints = getSnookerBallPointValue(state.target);
    pottedLabels = [getSnookerBallThaiLabel(state.target)];
  }

  let nextPhase: SnookerFramePhase = state.phase;
  let nextTarget: SnookerTarget = state.target;

  if (isRespottedBlack) {
    if (gainedPoints > 0) {
      nextPhase = 'frame_over';
      nextTarget = 'none';
    } else {
      nextPhase = 'respotted_black';
      nextTarget = 'black';
    }
  } else if (gainedPoints > 0) {
    if (state.target === 'red') {
      nextTarget = 'colour';
      nextPhase = redsLeft > 0 ? 'reds_cycle' : 'post_last_red_colour';
    } else if (state.target === 'colour') {
      if (redsLeft > 0) {
        nextPhase = 'reds_cycle';
        nextTarget = 'red';
      } else if (nextClearingColour) {
        nextPhase = 'clearing';
        nextTarget = nextClearingColour;
      } else {
        nextPhase = 'frame_over';
        nextTarget = 'none';
      }
    } else if (state.phase === 'clearing') {
      if (pottedAsFreeBallColour && !pottedColours.includes(state.target as SnookerColourId)) {
        // After Free Ball potted in clearing phase, the real ball-on remains next
        nextPhase = 'clearing';
        nextTarget = state.target;
      } else if (nextClearingColour) {
        nextPhase = 'clearing';
        nextTarget = nextClearingColour;
      } else {
        nextPhase = 'frame_over';
        nextTarget = 'none';
      }
    }
  } else {
    // Clean miss / safety
    if (redsLeft > 0) {
      nextPhase = 'reds_cycle';
      nextTarget = 'red';
    } else if (nextClearingColour) {
      nextPhase = 'clearing';
      nextTarget = nextClearingColour;
    } else {
      nextPhase = 'frame_over';
      nextTarget = 'none';
    }
  }

  const nextBreak = gainedPoints > 0 ? state.currentBreak + gainedPoints : 0;
  const nextScore = state.playerScore + gainedPoints;
  const nextHighBreak = Math.max(state.highBreak, nextBreak);

  return {
    isFoul: false,
    coloursToRespot,
    nextState: {
      phase: nextPhase,
      target: nextTarget,
      playerScore: nextScore,
      opponentScore: state.opponentScore,
      currentBreak: nextBreak,
      highBreak: nextHighBreak,
      redsRemaining: redsLeft,
      freeBallActive: false,
      lastEvent:
        nextPhase === 'frame_over'
          ? {
              type: 'frame_over',
              points: gainedPoints,
              foulPenalty: 0,
              pottedLabels,
              respotted: [],
              wasFreeBall: Boolean(freeBallNominatedId && gainedPoints > 0 && pottedAsFreeBallColour),
            }
          : gainedPoints > 0
            ? {
                type: 'pot',
                points: gainedPoints,
                foulPenalty: 0,
                pottedLabels,
                respotted: [],
                wasFreeBall: pottedAsFreeBallColour,
              }
            : {
                type: 'miss',
                points: 0,
                foulPenalty: 0,
                pottedLabels: [],
                respotted: [],
                wasFreeBall: isFreeBallShot,
              },
    },
  };
}


