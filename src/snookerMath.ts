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
  maxShotSpeedUnits: 31.3, // ~5.56 m/s full break/power shot (70% pull == 18.0 units/s)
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
  return minSpeed + Math.pow(t, 1.55) * (maxSpeed - minSpeed);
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
}

export function clampCueBallInDZone(
  desiredX: number,
  desiredZ: number,
  balls: readonly PhysicsBall[],
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): { x: number; z: number } {
  const maxD = spec.dRadius - ballRadius * 0.25;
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
        b.spinSide *= Math.exp(-0.85 * dt);
        if (Math.abs(b.spinSide) < 0.01) b.spinSide = 0;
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
          } else {
            const drop = (rollDecel + WPBSA_STANDARDS.viscousDragPerSec * curSpeed) * dt;
            if (drop >= curSpeed || curSpeed - drop <= stopSpeed) {
              b.vx = 0;
              b.vz = 0;
              b.spinVx = 0;
              b.spinVz = 0;
              b.spinSide = 0;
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
          if (c.spinSide) c.spinSide *= 0.65;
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
  minRad: 0.192, // ~11.0 deg low cue eye-level crouch
  defaultRad: 0.305, // ~17.5 deg balanced stance
  maxRad: 0.62, // ~35.5 deg standing peek to inspect pockets & ball clusters
} as const;

export function clampPlayPitch(pitchRad: number): number {
  if (!Number.isFinite(pitchRad)) return PLAY_CAMERA_PITCH.defaultRad;
  return Math.min(PLAY_CAMERA_PITCH.maxRad, Math.max(PLAY_CAMERA_PITCH.minRad, pitchRad));
}

export function computePlayCameraPose(
  cueBall: Pick<PhysicsBall, 'x' | 'z'>,
  aimAngle: number,
  isRolling: boolean,
  aspect: number,
  pitchRad: number = PLAY_CAMERA_PITCH.defaultRad,
): { position: Vec3; target: Vec3 } {
  const dirX = Math.sin(aimAngle);
  const dirZ = Math.cos(aimAngle);
  const compactFactor = aspect < 1 ? 1.18 : 1.0;

  if (isRolling) {
    const backDist = 7.2 * compactFactor;
    const height = 3.85 * compactFactor;
    return {
      position: {
        x: cueBall.x - dirX * backDist,
        y: height,
        z: cueBall.z - dirZ * backDist,
      },
      target: {
        x: cueBall.x + dirX * 3.4,
        y: 0.08,
        z: cueBall.z + dirZ * 3.4,
      },
    };
  }

  const pitch = clampPlayPitch(pitchRad);
  const t =
    (pitch - PLAY_CAMERA_PITCH.minRad) /
    (PLAY_CAMERA_PITCH.maxRad - PLAY_CAMERA_PITCH.minRad);
  const orbitRadius = (5.05 + 1.35 * t) * compactFactor;
  const backDist = orbitRadius * Math.cos(pitch);
  const height = BALL_RADIUS + orbitRadius * Math.sin(pitch);
  const lookAhead = 3.6 + 1.6 * t;
  const targetY = 0.12 - 0.04 * t;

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


