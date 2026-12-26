export interface NearMissBallLike {
  id: string;
  x: number;
  z: number;
  vx?: number;
  vz?: number;
  pocketedId?: string;
}

export interface NearMissPocketLike {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface NearMissTracker {
  closestDist: number;
  closestBallId: string | null;
  closestPocketId: string | null;
}

export interface NearMissDecisionInput {
  eventType?: string;
  pocketedCount: number;
  firstContactBallId: string | null;
  cueScratched: boolean;
  ballRadius: number;
  pockets: readonly NearMissPocketLike[];
}

export const NEAR_MISS_RADIUS_FACTOR = 3.8;

export function createNearMissTracker(): NearMissTracker {
  return {
    closestDist: Infinity,
    closestBallId: null,
    closestPocketId: null,
  };
}

export function resetNearMissTracker(tracker: NearMissTracker): void {
  tracker.closestDist = Infinity;
  tracker.closestBallId = null;
  tracker.closestPocketId = null;
}

/**
 * Tracks moving object balls that narrowly approach any pocket mouth/jaw during a shot.
 * Ignores the cue ball, pocketed balls, and stationary balls already resting near a pocket.
 */
export function updateNearMissTracker(
  tracker: NearMissTracker,
  balls: readonly NearMissBallLike[],
  pockets: readonly NearMissPocketLike[],
  ballRadius: number,
  speedThreshold = 0.25,
): void {
  for (const b of balls) {
    if (b.id === 'cue' || b.pocketedId) continue;
    const speed = Math.hypot(b.vx ?? 0, b.vz ?? 0);
    if (speed < speedThreshold) continue;
    for (const p of pockets) {
      const dist = Math.hypot(b.x - p.x, b.z - p.z);
      const maxZone = p.radius + ballRadius * NEAR_MISS_RADIUS_FACTOR;
      if (dist <= maxZone && dist < tracker.closestDist) {
        tracker.closestDist = dist;
        tracker.closestBallId = b.id;
        tracker.closestPocketId = p.id;
      }
    }
  }
}

/**
 * Decides whether to play the crowd "ooh" near-miss reaction after a shot concludes.
 */
export function shouldTriggerCrowdOoh(
  tracker: NearMissTracker,
  input: NearMissDecisionInput,
): { trigger: boolean; intensity: number } {
  if (input.eventType === 'frame_over') return { trigger: false, intensity: 0 };
  if (input.pocketedCount > 0 || input.cueScratched) return { trigger: false, intensity: 0 };
  if (!input.firstContactBallId || !tracker.closestBallId || !tracker.closestPocketId) {
    return { trigger: false, intensity: 0 };
  }
  const pocket = input.pockets.find((p) => p.id === tracker.closestPocketId);
  if (!pocket) return { trigger: false, intensity: 0 };

  const maxZone = pocket.radius + input.ballRadius * NEAR_MISS_RADIUS_FACTOR;
  const minRim = pocket.radius * 0.85;
  if (tracker.closestDist > maxZone) return { trigger: false, intensity: 0 };

  const span = Math.max(0.01, maxZone - minRim);
  const closeness = Math.max(0, Math.min(1, 1 - (tracker.closestDist - minRim) / span));
  return {
    trigger: true,
    intensity: 0.45 + closeness * 0.55,
  };
}
