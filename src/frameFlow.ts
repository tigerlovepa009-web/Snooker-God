import type { SnookerFrameEvent, SnookerFramePhase } from './snookerMath';

export type FrameFlowEventType = SnookerFrameEvent['type'] | null | undefined;
export type FrameFlowPhase = SnookerFramePhase | null | undefined;

export function shouldOpenFrameSummary(
  eventType: FrameFlowEventType,
  phaseAfterShot: FrameFlowPhase,
  summaryAlreadyOpen: boolean,
): boolean {
  void eventType;
  if (summaryAlreadyOpen) return false;
  return phaseAfterShot === 'frame_over';
}

export interface PostShotBreakDecision {
  action: 'none' | 'record_live_peak' | 'record_finished';
  breakPoints: number;
  allowNewRecordToast: boolean;
}

export function resolvePostShotBreakAction(params: {
  eventType: FrameFlowEventType;
  preShotBreak: number;
  postShotBreak: number;
  shotPoints: number;
  enteredRespottedBlackNow: boolean;
}): PostShotBreakDecision {
  const preBreak = Math.max(0, Math.floor(params.preShotBreak || 0));
  const postBreak = Math.max(0, Math.floor(params.postShotBreak || 0));
  const shotPoints = Math.max(0, Math.floor(params.shotPoints || 0));

  if (params.enteredRespottedBlackNow && params.eventType === 'pot') {
    const tyingBreak = preBreak + shotPoints;
    if (tyingBreak >= 50) {
      return {
        action: 'record_finished',
        breakPoints: tyingBreak,
        allowNewRecordToast: true,
      };
    }
    if (tyingBreak > preBreak) {
      return {
        action: 'record_live_peak',
        breakPoints: tyingBreak,
        allowNewRecordToast: true,
      };
    }
    return { action: 'none', breakPoints: 0, allowNewRecordToast: false };
  }

  if (params.eventType === 'pot' && postBreak > preBreak) {
    return {
      action: 'record_live_peak',
      breakPoints: postBreak,
      allowNewRecordToast: true,
    };
  }

  if ((params.eventType === 'miss' || params.eventType === 'foul') && preBreak >= 50) {
    return {
      action: 'record_finished',
      breakPoints: preBreak,
      allowNewRecordToast: false,
    };
  }

  return { action: 'none', breakPoints: 0, allowNewRecordToast: false };
}
