import {
  BALL_RADIUS,
  PhysicsBall,
  SNOOKER_COLOUR_IDS,
  SNOOKER_TABLE_SPEC,
  ShotEvaluationTelemetry,
  SnookerColourId,
  SnookerFrameState,
  SnookerTarget,
  TableSpec,
  clampCueBallInDZone,
  createInitialSnookerFrameState,
  evaluateSnookerShotOutcome,
  getSnookerBallPointValue,
  isCueBallSnookered,
  isSnookerColourId,
  isSnookerRedId,
  respotColourBallsInOrder,
} from './snookerMath';

export type PlayerRole = 'human' | 'bot';
export type SeatCount = 1 | 2 | 3 | 4;
export type AiDifficulty = 'easy' | 'medium' | 'hard';
export type BestOfFrames = 1 | 3 | 5;
export type FoulOptionChoice = 'play_self' | 'put_back' | 'miss_replace';

export interface PendingFoulDecision {
  offenderIndex: number;
  offenderName: string;
  deciderIndex: number;
  deciderName: string;
  penaltyPoints: number;
  reason: string;
  cueScratched: boolean;
  snookeredOnTarget: boolean;
  isMissEligible: boolean;
}

export const MAX_PLAYERS = 4;
export const SHOT_CLOCK_SECONDS = 45;
export const SHOT_TIMEOUT_PENALTY = 4;
export const PLAYER_STORAGE_KEY = 'snooker_player_profiles_v1';
export const AI_CONFIG_STORAGE_KEY = 'snooker_ai_mode_v1';

export function normalizeBestOfFrames(raw: unknown): BestOfFrames {
  const n = Number(raw);
  return n === 1 || n === 3 || n === 5 ? n : 3;
}

export function getWinsRequiredForBestOf(bestOf: BestOfFrames): number {
  return Math.ceil(bestOf / 2);
}

export interface AiDifficultyProfile {
  id: AiDifficulty;
  label: string;
  shortLabel: string;
  botName: string;
  avatarId: string;
  dispersionMaxRad: number;
  minCutCos: number;
  powerJitter: number;
  thinkMs: number;
  aimMs: number;
  pullMs: number;
}

export const AI_DIFFICULTY_PROFILES: Record<AiDifficulty, AiDifficultyProfile> = {
  easy: {
    id: 'easy',
    label: 'ง่าย (มือใหม่)',
    shortLabel: 'ง่าย',
    botName: 'AI ฝึกซ้อม',
    avatarId: 'cyber-bot',
    dispersionMaxRad: 0.048,
    minCutCos: 0.52,
    powerJitter: 0.08,
    thinkMs: 520,
    aimMs: 440,
    pullMs: 420,
  },
  medium: {
    id: 'medium',
    label: 'ปานกลาง (สโมสร)',
    shortLabel: 'กลาง',
    botName: 'AI สโมสร',
    avatarId: 'cyber-bot',
    dispersionMaxRad: 0.018,
    minCutCos: 0.34,
    powerJitter: 0.035,
    thinkMs: 480,
    aimMs: 460,
    pullMs: 440,
  },
  hard: {
    id: 'hard',
    label: 'ยาก (มืออาชีพ)',
    shortLabel: 'ยาก',
    botName: 'AI แชมป์โลก',
    avatarId: 'crimson-bot',
    dispersionMaxRad: 0.0045,
    minCutCos: 0.20,
    powerJitter: 0.012,
    thinkMs: 440,
    aimMs: 480,
    pullMs: 460,
  },
};

export function normalizeAiDifficulty(raw: unknown): AiDifficulty {
  return raw === 'easy' || raw === 'medium' || raw === 'hard' ? raw : 'medium';
}

export interface AvatarPreset {
  id: string;
  label: string;
  bg: string;
  accent: string;
  hair: string;
  shirt: string;
  skin: string;
  isBotStyle?: boolean;
}

export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  {
    id: 'classic-blue',
    label: 'นักสนุ๊กน้ำเงิน',
    bg: '#1c3568',
    accent: '#f4c418',
    hair: '#241c1a',
    shirt: '#0f1f42',
    skin: '#f0c7a4',
  },
  {
    id: 'crimson-pro',
    label: 'เสื้อกั๊กแดง',
    bg: '#4b1620',
    accent: '#f5d27a',
    hair: '#3a261c',
    shirt: '#7a1c28',
    skin: '#e9ba94',
  },
  {
    id: 'emerald-cue',
    label: 'แชมป์มรกต',
    bg: '#12462d',
    accent: '#f3d078',
    hair: '#1a1a1d',
    shirt: '#185c3a',
    skin: '#dcb08d',
  },
  {
    id: 'royal-gold',
    label: 'มาสเตอร์ทอง',
    bg: '#3f2e12',
    accent: '#f6cb45',
    hair: '#5c4128',
    shirt: '#292218',
    skin: '#f2ccb0',
  },
  {
    id: 'amber-lady',
    label: 'โปรหญิง',
    bg: '#34234e',
    accent: '#f6c858',
    hair: '#3b2016',
    shirt: '#1a2748',
    skin: '#f1c6a8',
  },
  {
    id: 'slate-veteran',
    label: 'ซีเนียร์',
    bg: '#283344',
    accent: '#dce4f0',
    hair: '#cfd6df',
    shirt: '#18212e',
    skin: '#e6b896',
  },
  {
    id: 'cyber-bot',
    label: 'บอท AI',
    bg: '#1c2638',
    accent: '#4dd4ac',
    hair: '#546880',
    shirt: '#111824',
    skin: '#9ab0c7',
    isBotStyle: true,
  },
  {
    id: 'crimson-bot',
    label: 'บอทมาสเตอร์',
    bg: '#2d1c2f',
    accent: '#f4b942',
    hair: '#69526c',
    shirt: '#1a121d',
    skin: '#b79ec0',
    isBotStyle: true,
  },
] as const;

export function getAvatarPreset(avatarId: string): AvatarPreset {
  return AVATAR_PRESETS.find((a) => a.id === avatarId) ?? AVATAR_PRESETS[0];
}

export function renderAvatarSvgMarkup(avatarId: string): string {
  const a = getAvatarPreset(avatarId);
  if (a.isBotStyle) {
    return `<svg viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true">
      <rect width="40" height="40" fill="${a.bg}"/>
      <path d="M6 40c1.5-8.5 7-12 14-12s12.5 3.5 14 12Z" fill="${a.shirt}"/>
      <rect x="10" y="10" width="20" height="16" rx="5" fill="${a.skin}"/>
      <rect x="13" y="15" width="14" height="5" rx="2.5" fill="#0d1522"/>
      <circle cx="16.5" cy="17.5" r="1.6" fill="${a.accent}"/>
      <circle cx="23.5" cy="17.5" r="1.6" fill="${a.accent}"/>
      <path d="M20 5v5" stroke="${a.accent}" stroke-width="2" stroke-linecap="round"/>
      <circle cx="20" cy="4.5" r="2" fill="${a.accent}"/>
    </svg>`;
  }

  return `<svg viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true">
    <rect width="40" height="40" fill="${a.bg}"/>
    <path d="M5 40c2-9.2 7.6-12.5 15-12.5S33 30.8 35 40Z" fill="${a.shirt}"/>
    <path d="M16.2 28.5 20 33l3.8-4.5-3.8-1.5Z" fill="#f7f4ec"/>
    <path d="M18 28.2 20 30l2-1.8-2-1.1Z" fill="${a.accent}"/>
    <circle cx="20" cy="17.5" r="7.5" fill="${a.skin}"/>
    <path d="M12.3 17c.3-5.2 3.8-8.3 7.8-8.3 4.3 0 7.4 3.1 7.6 8.1-1.6-2.4-4.1-3.3-7.6-3.3-3.5 0-5.8 1.1-7.8 3.5Z" fill="${a.hair}"/>
  </svg>`;
}

export interface PlayerProfile {
  id: string;
  name: string;
  avatarId: string;
  role: PlayerRole;
}

export interface MatchConfig {
  seatCount: SeatCount;
  profiles: PlayerProfile[];
  aiDifficulty: AiDifficulty;
  bestOf: BestOfFrames;
}

export function createDefaultPlayerProfiles(): PlayerProfile[] {
  return [
    { id: 'p1', name: 'Player 1', avatarId: 'classic-blue', role: 'human' },
    { id: 'p2', name: 'Player 2', avatarId: 'amber-lady', role: 'human' },
    { id: 'p3', name: 'Player 3', avatarId: 'emerald-cue', role: 'human' },
    { id: 'p4', name: 'Bot Pro', avatarId: 'cyber-bot', role: 'bot' },
  ];
}

export function createDefaultMatchConfig(): MatchConfig {
  return {
    seatCount: 2,
    profiles: createDefaultPlayerProfiles(),
    aiDifficulty: 'medium',
    bestOf: 3,
  };
}

export function sanitizePlayerName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function normalizeMatchConfig(raw: unknown): MatchConfig {
  const defaults = createDefaultMatchConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as {
    seatCount?: unknown;
    profiles?: unknown;
    aiDifficulty?: unknown;
    bestOf?: unknown;
  };
  const n = Number(obj.seatCount);
  const seatCount: SeatCount = n === 1 || n === 2 || n === 3 || n === 4 ? n : defaults.seatCount;
  const aiDifficulty = normalizeAiDifficulty(obj.aiDifficulty);
  const bestOf = normalizeBestOfFrames(obj.bestOf);
  const rawProfiles = Array.isArray(obj.profiles) ? obj.profiles : [];
  const validAvatarIds = new Set(AVATAR_PRESETS.map((a) => a.id));

  const profiles = defaults.profiles.map((def, idx) => {
    const item = rawProfiles[idx];
    if (!item || typeof item !== 'object') return { ...def };
    const rec = item as Record<string, unknown>;
    const role: PlayerRole = rec.role === 'bot' || rec.role === 'human' ? rec.role : def.role;
    const avatarId =
      typeof rec.avatarId === 'string' && validAvatarIds.has(rec.avatarId)
        ? rec.avatarId
        : def.avatarId;
    return {
      id: def.id,
      name: sanitizePlayerName(rec.name, def.name),
      avatarId,
      role,
    };
  });

  return { seatCount, profiles, aiDifficulty, bestOf };
}

export function createVsAiMatchConfig(
  baseConfig: MatchConfig,
  difficulty?: AiDifficulty,
): MatchConfig {
  const normalized = normalizeMatchConfig(baseConfig);
  const diff = normalizeAiDifficulty(difficulty ?? normalized.aiDifficulty);
  const diffProf = AI_DIFFICULTY_PROFILES[diff];
  const p1 = normalized.profiles[0] ?? createDefaultPlayerProfiles()[0];
  const profiles = normalized.profiles.map((p, idx) => {
    if (idx === 0) {
      return { ...p1, role: 'human' as const };
    }
    if (idx === 1) {
      return {
        id: 'p2',
        name: diffProf.botName,
        avatarId: diffProf.avatarId,
        role: 'bot' as const,
      };
    }
    return { ...p };
  });
  return {
    seatCount: 2,
    profiles,
    aiDifficulty: diff,
    bestOf: normalized.bestOf,
  };
}

export type BreakBallKey = 'red' | 'yellow' | 'green' | 'brown' | 'blue' | 'pink' | 'black';
export type BreakBallCounts = Partial<Record<BreakBallKey, number>>;

export interface PlayerSeatState {
  id: string;
  name: string;
  avatarId: string;
  role: PlayerRole;
  score: number;
  currentBreak: number;
  breakBallCounts: BreakBallCounts;
  highBreak: number;
  matchHighBreak: number;
  framesWon: number;
}

export interface SnookerMatchState {
  frame: SnookerFrameState;
  players: PlayerSeatState[];
  activePlayerIndex: number;
  shotClockSec: number;
  lastTurnReason: 'pot' | 'miss' | 'foul' | 'timeout' | 'frame_over' | null;
  lastPenaltyRecipientIndex: number | null;
  bestOf: BestOfFrames;
  winsRequired: number;
  currentFrameNumber: number;
  frameStarterIndex: number;
  frameWinnerIndex: number | null;
  matchWinnerIndex: number | null;
  frameEndReason: 'cleared' | 'conceded' | 'respotted_black' | null;
  pendingFoulDecision: PendingFoulDecision | null;
}

export interface CreateMatchPreserveOptions {
  framesWon?: readonly number[];
  matchHighBreaks?: readonly number[];
  currentFrameNumber?: number;
  frameStarterIndex?: number;
}

export function createInitialMatchState(
  config: MatchConfig,
  preserve?: readonly number[] | CreateMatchPreserveOptions,
): SnookerMatchState {
  const normalized = normalizeMatchConfig(config);
  const preserveOpts: CreateMatchPreserveOptions = Array.isArray(preserve)
    ? { framesWon: preserve as readonly number[] }
    : ((preserve ?? {}) as CreateMatchPreserveOptions);
  const starterIdx = Math.max(
    0,
    Math.min(normalized.seatCount - 1, preserveOpts.frameStarterIndex ?? 0),
  );
  const frameNum = Math.max(1, Math.round(preserveOpts.currentFrameNumber ?? 1));

  const players: PlayerSeatState[] = [];
  for (let i = 0; i < normalized.seatCount; i++) {
    const p = normalized.profiles[i];
    players.push({
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      role: p.role,
      score: 0,
      currentBreak: 0,
      breakBallCounts: {},
      highBreak: 0,
      matchHighBreak: preserveOpts.matchHighBreaks?.[i] ?? 0,
      framesWon: preserveOpts.framesWon?.[i] ?? 0,
    });
  }

  return {
    frame: createInitialSnookerFrameState(),
    players,
    activePlayerIndex: starterIdx,
    shotClockSec: SHOT_CLOCK_SECONDS,
    lastTurnReason: null,
    lastPenaltyRecipientIndex: null,
    bestOf: normalized.bestOf,
    winsRequired: getWinsRequiredForBestOf(normalized.bestOf),
    currentFrameNumber: frameNum,
    frameStarterIndex: starterIdx,
    frameWinnerIndex: null,
    matchWinnerIndex: null,
    frameEndReason: null,
    pendingFoulDecision: null,
  };
}

export function syncMatchConfigProfiles(
  match: SnookerMatchState,
  config: MatchConfig,
): SnookerMatchState {
  const normalized = normalizeMatchConfig(config);
  if (normalized.seatCount !== match.players.length) {
    return createInitialMatchState(normalized);
  }
  const nextPlayers = match.players.map((seat, idx) => {
    const prof = normalized.profiles[idx];
    return {
      ...seat,
      name: prof.name,
      avatarId: prof.avatarId,
      role: prof.role,
    };
  });
  const nextWinsReq = getWinsRequiredForBestOf(normalized.bestOf);
  let nextMatchWinner = match.matchWinnerIndex;
  if (nextPlayers.length > 1) {
    const champIdx = nextPlayers.findIndex((p) => p.framesWon >= nextWinsReq);
    nextMatchWinner = champIdx >= 0 ? champIdx : null;
  }
  return {
    ...match,
    players: nextPlayers,
    bestOf: normalized.bestOf,
    winsRequired: nextWinsReq,
    matchWinnerIndex: nextMatchWinner,
  };
}

export function resolveFrameWinnerIndex(
  players: readonly PlayerSeatState[],
  excludeIndex?: number,
): number {
  let bestScore = -Infinity;
  let bestBreak = -Infinity;
  let bestIdx = 0;

  for (let i = 0; i < players.length; i++) {
    if (excludeIndex !== undefined && players.length > 1 && i === excludeIndex) continue;
    const p = players[i];
    if (p.score > bestScore || (p.score === bestScore && p.highBreak > bestBreak)) {
      bestScore = p.score;
      bestBreak = p.highBreak;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function applyShotToMatchState(
  match: SnookerMatchState,
  telemetry: ShotEvaluationTelemetry,
  ballsAfterShot: readonly PhysicsBall[],
): {
  nextMatch: SnookerMatchState;
  coloursToRespot: SnookerColourId[];
  enteredRespottedBlack: boolean;
  isFoul: boolean;
  turnChanged: boolean;
  penaltyRecipientIndex: number | null;
  penaltyPoints: number;
} {
  const seatCount = match.players.length;
  const activeIdx = Math.max(0, Math.min(seatCount - 1, match.activePlayerIndex));
  const activeSeat = match.players[activeIdx];

  // Feed current active seat's score & break into pure WPBSA frame evaluator
  const seededFrame: SnookerFrameState = {
    ...match.frame,
    playerScore: activeSeat.score,
    currentBreak: activeSeat.currentBreak,
  };

  const evalRes = evaluateSnookerShotOutcome(seededFrame, telemetry, ballsAfterShot);
  const potDelta = Math.max(0, evalRes.nextState.playerScore - seededFrame.playerScore);
  const foulDelta = Math.max(0, evalRes.nextState.opponentScore - seededFrame.opponentScore);

  const nextPlayers = match.players.map((p) => ({
    ...p,
    breakBallCounts: { ...(p.breakBallCounts ?? {}) },
  }));
  let nextActiveIdx = activeIdx;
  let penaltyRecipientIndex: number | null = null;
  let penaltyPoints = 0;
  let turnChanged = false;
  let lastTurnReason: SnookerMatchState['lastTurnReason'] = 'miss';

  let pendingFoulDecision: PendingFoulDecision | null = null;
  let nextFreeBallActive = false;

  if (evalRes.isFoul) {
    nextPlayers[activeIdx].currentBreak = 0;
    nextPlayers[activeIdx].breakBallCounts = {};
    penaltyPoints = foulDelta;
    let snookerCheckBalls: readonly PhysicsBall[] = ballsAfterShot;
    let cueAfter = ballsAfterShot.find((b) => b.id === 'cue');
    if (
      evalRes.nextState.phase !== 'frame_over' &&
      !telemetry.cueScratched &&
      evalRes.coloursToRespot.length > 0
    ) {
      const clonedBalls = ballsAfterShot.map((b) => ({ ...b }));
      respotColourBallsInOrder(
        evalRes.coloursToRespot,
        clonedBalls,
        SNOOKER_TABLE_SPEC,
        BALL_RADIUS,
      );
      snookerCheckBalls = clonedBalls;
      cueAfter = clonedBalls.find((b) => b.id === 'cue');
    }
    const snookeredOnTarget =
      evalRes.nextState.phase !== 'frame_over' &&
      !telemetry.cueScratched &&
      isCueBallSnookered(cueAfter, snookerCheckBalls, evalRes.nextState.target, BALL_RADIUS);

    const hitAnyBall = Boolean(
      telemetry.firstContactBallId ||
      (telemetry.touchingOnBallIds && telemetry.touchingOnBallIds.length > 0),
    );
    const isMissEligible = !hitAnyBall;

    if (seatCount > 1) {
      const nextIdx = (activeIdx + 1) % seatCount;
      nextPlayers[nextIdx].score += foulDelta;
      penaltyRecipientIndex = nextIdx;
      if (evalRes.nextState.phase !== 'frame_over') {
        nextActiveIdx = nextIdx;
        turnChanged = true;
        pendingFoulDecision = {
          offenderIndex: activeIdx,
          offenderName: nextPlayers[activeIdx]?.name ?? 'คู่แข่ง',
          deciderIndex: nextIdx,
          deciderName: nextPlayers[nextIdx]?.name ?? 'ผู้เล่น',
          penaltyPoints: foulDelta,
          reason: evalRes.nextState.lastEvent?.reason ?? 'ทำฟาวล์',
          cueScratched: Boolean(telemetry.cueScratched),
          snookeredOnTarget,
          isMissEligible,
        };
      }
    } else if (snookeredOnTarget) {
      // Single-player mode: automatically award Free Ball when snookered after a foul
      nextFreeBallActive = true;
    }
    lastTurnReason = evalRes.nextState.phase === 'frame_over' ? 'frame_over' : 'foul';
  } else if (potDelta > 0) {
    nextPlayers[activeIdx].score += potDelta;
    nextPlayers[activeIdx].currentBreak += potDelta;
    const nextCounts: BreakBallCounts = { ...(nextPlayers[activeIdx].breakBallCounts ?? {}) };
    for (const rawId of telemetry.pocketedIds) {
      if (rawId === 'cue') continue;
      if (isSnookerRedId(rawId)) {
        nextCounts.red = (nextCounts.red ?? 0) + 1;
      } else if (isSnookerColourId(rawId)) {
        nextCounts[rawId] = (nextCounts[rawId] ?? 0) + 1;
      }
    }
    nextPlayers[activeIdx].breakBallCounts = nextCounts;
    nextPlayers[activeIdx].highBreak = Math.max(
      nextPlayers[activeIdx].highBreak,
      nextPlayers[activeIdx].currentBreak,
    );
    nextPlayers[activeIdx].matchHighBreak = Math.max(
      nextPlayers[activeIdx].matchHighBreak,
      nextPlayers[activeIdx].highBreak,
    );
    turnChanged = false;
    lastTurnReason = evalRes.nextState.phase === 'frame_over' ? 'frame_over' : 'pot';
  } else {
    nextPlayers[activeIdx].currentBreak = 0;
    nextPlayers[activeIdx].breakBallCounts = {};
    if (seatCount > 1 && evalRes.nextState.phase !== 'frame_over') {
      nextActiveIdx = (activeIdx + 1) % seatCount;
      turnChanged = true;
    }
    lastTurnReason = evalRes.nextState.phase === 'frame_over' ? 'frame_over' : 'miss';
  }

  let frameWinnerIndex = match.frameWinnerIndex;
  let matchWinnerIndex = match.matchWinnerIndex;
  let frameEndReason = match.frameEndReason;
  let coloursToRespot = [...evalRes.coloursToRespot];
  let enteredRespottedBlack = false;
  let finalFrameState: SnookerFrameState = evalRes.nextState;

  if (finalFrameState.phase === 'frame_over') {
    const topScore = nextPlayers.reduce((mx, p) => Math.max(mx, p.score), -Infinity);
    const tiedAtTopCount = nextPlayers.filter((p) => p.score === topScore).length;
    if (match.frame.phase !== 'respotted_black' && seatCount > 1 && tiedAtTopCount > 1) {
      // Official WPBSA Tie-Break: Re-spotted Black!
      enteredRespottedBlack = true;
      nextActiveIdx = (activeIdx + 1) % seatCount;
      turnChanged = true;
      pendingFoulDecision = null;
      nextFreeBallActive = false;
      coloursToRespot = ['black'];
      for (const p of nextPlayers) {
        p.currentBreak = 0;
        p.breakBallCounts = {};
      }
      lastTurnReason = evalRes.isFoul ? 'foul' : 'pot';
      finalFrameState = {
        ...evalRes.nextState,
        phase: 'respotted_black',
        target: 'black',
        freeBallActive: false,
        currentBreak: 0,
        lastEvent: {
          type: evalRes.isFoul ? 'foul' : 'pot',
          points: potDelta,
          foulPenalty: foulDelta,
          reason: 'คะแนนเท่ากัน! เข้าสู่ชิงดำ (Re-spotted Black)',
          pottedLabels: evalRes.nextState.lastEvent?.pottedLabels ?? [],
          respotted: [],
        },
      };
    } else {
      const bestIdx = resolveFrameWinnerIndex(nextPlayers);
      nextPlayers[bestIdx].framesWon += 1;
      frameWinnerIndex = bestIdx;
      frameEndReason = match.frame.phase === 'respotted_black' ? 'respotted_black' : 'cleared';
      if (seatCount === 1) {
        if (match.currentFrameNumber >= match.bestOf) {
          matchWinnerIndex = 0;
        }
      } else if (nextPlayers[bestIdx].framesWon >= match.winsRequired) {
        matchWinnerIndex = bestIdx;
      }
    }
  }

  const nextLeaderOppScore =
    seatCount > 1
      ? nextPlayers.reduce(
          (mx, p, idx) => (idx === nextActiveIdx ? mx : Math.max(mx, p.score)),
          0,
        )
      : finalFrameState.opponentScore;

  return {
    coloursToRespot,
    enteredRespottedBlack,
    isFoul: evalRes.isFoul,
    turnChanged,
    penaltyRecipientIndex,
    penaltyPoints,
    nextMatch: {
      ...match,
      frame: {
        ...finalFrameState,
        freeBallActive: nextFreeBallActive,
        playerScore: nextPlayers[nextActiveIdx].score,
        opponentScore: nextLeaderOppScore,
        currentBreak: nextPlayers[nextActiveIdx].currentBreak,
        highBreak: Math.max(match.frame.highBreak, nextPlayers[activeIdx].highBreak),
      },
      players: nextPlayers,
      activePlayerIndex: nextActiveIdx,
      shotClockSec: SHOT_CLOCK_SECONDS,
      lastTurnReason,
      lastPenaltyRecipientIndex: penaltyRecipientIndex,
      frameWinnerIndex,
      matchWinnerIndex,
      frameEndReason,
      pendingFoulDecision,
    },
  };
}

export function resolveFoulOption(
  match: SnookerMatchState,
  choice: FoulOptionChoice,
): SnookerMatchState {
  const decision = match.pendingFoulDecision;
  if (!decision || match.frame.phase === 'frame_over') {
    return {
      ...match,
      pendingFoulDecision: null,
    };
  }

  if (choice === 'miss_replace' && !decision.isMissEligible) {
    return match;
  }

  const nextActiveIdx =
    choice === 'put_back' || choice === 'miss_replace'
      ? decision.offenderIndex
      : decision.deciderIndex;
  // WPBSA Rule 3.12: Free Ball only applies if the non-offending player elects to play;
  // if the offender is put back in to play again (or replays after a Miss), they do NOT receive a Free Ball.
  const freeBallActive = choice === 'play_self' && decision.snookeredOnTarget;
  const nextOppScore =
    match.players.length > 1
      ? match.players.reduce(
          (mx, p, idx) => (idx === nextActiveIdx ? mx : Math.max(mx, p.score)),
          0,
        )
      : match.frame.opponentScore;

  return {
    ...match,
    activePlayerIndex: nextActiveIdx,
    shotClockSec: SHOT_CLOCK_SECONDS,
    pendingFoulDecision: null,
    frame: {
      ...match.frame,
      freeBallActive,
      playerScore: match.players[nextActiveIdx]?.score ?? 0,
      opponentScore: nextOppScore,
      currentBreak: 0,
    },
  };
}

export function canActivePlayerConcede(
  match: SnookerMatchState,
  remainingPointsOnTable: number,
): {
  allowed: boolean;
  deficit: number;
  leaderIndex: number;
  leaderScore: number;
} {
  if (match.frame.phase === 'frame_over' || match.players.length <= 1) {
    return { allowed: false, deficit: 0, leaderIndex: 0, leaderScore: 0 };
  }
  const activeIdx = Math.max(0, Math.min(match.players.length - 1, match.activePlayerIndex));
  const activeSeat = match.players[activeIdx];
  const leaderIndex = resolveFrameWinnerIndex(match.players);
  const leaderScore = match.players[leaderIndex]?.score ?? 0;
  const deficit = Math.max(0, leaderScore - activeSeat.score);
  const safeRemaining = Math.max(0, remainingPointsOnTable);

  return {
    allowed: activeSeat.role === 'human' && leaderScore > activeSeat.score && deficit > safeRemaining,
    deficit,
    leaderIndex,
    leaderScore,
  };
}

export function shouldBotConcedeFrame(
  match: SnookerMatchState,
  remainingPointsOnTable: number,
): boolean {
  if (match.frame.phase === 'frame_over' || match.players.length <= 1) return false;
  const activeSeat = match.players[match.activePlayerIndex];
  if (!activeSeat || activeSeat.role !== 'bot') return false;
  const leaderIndex = resolveFrameWinnerIndex(match.players, match.activePlayerIndex);
  const leaderScore = match.players[leaderIndex]?.score ?? 0;
  const deficit = leaderScore - activeSeat.score;
  return deficit > Math.max(0, remainingPointsOnTable) + 8 && match.frame.redsRemaining <= 3;
}

export function applyConcedeFrame(match: SnookerMatchState): {
  nextMatch: SnookerMatchState;
  winnerIndex: number;
  concededByIndex: number;
} {
  if (match.frame.phase === 'frame_over') {
    const winnerIndex = match.frameWinnerIndex ?? resolveFrameWinnerIndex(match.players);
    return {
      nextMatch: match,
      winnerIndex,
      concededByIndex: match.activePlayerIndex,
    };
  }

  const seatCount = match.players.length;
  const concededByIndex = Math.max(0, Math.min(seatCount - 1, match.activePlayerIndex));
  const winnerIndex = resolveFrameWinnerIndex(match.players, concededByIndex);
  const nextPlayers = match.players.map((p, idx) => ({
    ...p,
    currentBreak: 0,
    breakBallCounts: {},
    framesWon: idx === winnerIndex ? p.framesWon + 1 : p.framesWon,
  }));

  let matchWinnerIndex = match.matchWinnerIndex;
  if (seatCount === 1) {
    if (match.currentFrameNumber >= match.bestOf) {
      matchWinnerIndex = 0;
    }
  } else if (nextPlayers[winnerIndex].framesWon >= match.winsRequired) {
    matchWinnerIndex = winnerIndex;
  }

  const concederName = nextPlayers[concededByIndex]?.name ?? 'ผู้เล่น';
  const nextOppScore =
    seatCount > 1
      ? nextPlayers.reduce((mx, p, idx) => (idx === winnerIndex ? mx : Math.max(mx, p.score)), 0)
      : match.frame.opponentScore;

  return {
    winnerIndex,
    concededByIndex,
    nextMatch: {
      ...match,
      frame: {
        ...match.frame,
        phase: 'frame_over',
        target: 'none',
        playerScore: nextPlayers[winnerIndex].score,
        opponentScore: nextOppScore,
        currentBreak: 0,
        lastEvent: {
          type: 'frame_over',
          points: 0,
          foulPenalty: 0,
          reason: `${concederName} ยอมแพ้เฟรม`,
          pottedLabels: [],
          respotted: [],
        },
      },
      players: nextPlayers,
      activePlayerIndex: winnerIndex,
      shotClockSec: SHOT_CLOCK_SECONDS,
      lastTurnReason: 'frame_over',
      lastPenaltyRecipientIndex: null,
      frameWinnerIndex: winnerIndex,
      matchWinnerIndex,
      frameEndReason: 'conceded',
      pendingFoulDecision: null,
    },
  };
}

export function advanceToNextFrame(
  match: SnookerMatchState,
  config: MatchConfig,
): SnookerMatchState {
  const normalized = normalizeMatchConfig(config);
  if (match.matchWinnerIndex !== null) {
    return createInitialMatchState(normalized);
  }
  const nextFrameNumber = match.currentFrameNumber + 1;
  const starterIdx = (nextFrameNumber - 1) % normalized.seatCount;
  const preserveWins =
    match.players.length === normalized.seatCount
      ? match.players.map((p) => p.framesWon)
      : undefined;
  const preserveHighBreaks =
    match.players.length === normalized.seatCount
      ? match.players.map((p) => Math.max(p.matchHighBreak, p.highBreak))
      : undefined;

  return createInitialMatchState(normalized, {
    framesWon: preserveWins,
    matchHighBreaks: preserveHighBreaks,
    currentFrameNumber: nextFrameNumber,
    frameStarterIndex: starterIdx,
  });
}

export function applyShotTimeoutToMatchState(match: SnookerMatchState): {
  nextMatch: SnookerMatchState;
  penaltyRecipientIndex: number | null;
  penaltyPoints: number;
  turnChanged: boolean;
} {
  if (match.frame.phase === 'frame_over') {
    return {
      nextMatch: match,
      penaltyRecipientIndex: null,
      penaltyPoints: 0,
      turnChanged: false,
    };
  }

  const seatCount = match.players.length;
  const activeIdx = Math.max(0, Math.min(seatCount - 1, match.activePlayerIndex));
  const nextPlayers = match.players.map((p) => ({
    ...p,
    breakBallCounts: { ...(p.breakBallCounts ?? {}) },
  }));
  nextPlayers[activeIdx].currentBreak = 0;
  nextPlayers[activeIdx].breakBallCounts = {};

  const isRespottedBlack = match.frame.phase === 'respotted_black';
  const penalty = isRespottedBlack ? 7 : SHOT_TIMEOUT_PENALTY;
  let nextActiveIdx = activeIdx;
  let penaltyRecipientIndex: number | null = null;
  let turnChanged = false;
  let nextOppScore = match.frame.opponentScore;
  let frameWinnerIndex = match.frameWinnerIndex;
  let matchWinnerIndex = match.matchWinnerIndex;
  let frameEndReason = match.frameEndReason;
  let nextPhase: SnookerFrameState['phase'] = match.frame.phase;
  let nextTarget: SnookerTarget = match.frame.target;

  if (seatCount > 1) {
    const nextIdx = (activeIdx + 1) % seatCount;
    nextPlayers[nextIdx].score += penalty;
    penaltyRecipientIndex = nextIdx;
    nextActiveIdx = nextIdx;
    turnChanged = true;
    if (isRespottedBlack) {
      nextPhase = 'frame_over';
      nextTarget = 'none';
      const bestIdx = resolveFrameWinnerIndex(nextPlayers);
      nextPlayers[bestIdx].framesWon += 1;
      frameWinnerIndex = bestIdx;
      frameEndReason = 'respotted_black';
      if (nextPlayers[bestIdx].framesWon >= match.winsRequired) {
        matchWinnerIndex = bestIdx;
      }
      nextActiveIdx = bestIdx;
    }
    nextOppScore = nextPlayers.reduce(
      (mx, p, idx) => (idx === nextActiveIdx ? mx : Math.max(mx, p.score)),
      0,
    );
  } else {
    nextOppScore += penalty;
  }

  return {
    penaltyRecipientIndex,
    penaltyPoints: penalty,
    turnChanged,
    nextMatch: {
      ...match,
      frame: {
        ...match.frame,
        phase: nextPhase,
        target: nextTarget,
        playerScore: nextPlayers[nextActiveIdx].score,
        opponentScore: nextOppScore,
        currentBreak: 0,
        lastEvent: {
          type: isRespottedBlack ? 'frame_over' : 'foul',
          points: 0,
          foulPenalty: penalty,
          reason: isRespottedBlack ? 'หมดเวลา 45 วิ ในช็อตชิงดำ' : 'หมดเวลา 45 วิ',
          pottedLabels: [],
          respotted: [],
        },
        freeBallActive: false,
      },
      players: nextPlayers,
      activePlayerIndex: nextActiveIdx,
      shotClockSec: SHOT_CLOCK_SECONDS,
      lastTurnReason: isRespottedBlack ? 'frame_over' : 'timeout',
      lastPenaltyRecipientIndex: penaltyRecipientIndex,
      frameWinnerIndex,
      matchWinnerIndex,
      frameEndReason,
      pendingFoulDecision: null,
    },
  };
}

export function formatShotClock(seconds: number): string {
  const clamped = Math.max(0, Math.min(99, Math.ceil(Number.isFinite(seconds) ? seconds : 0)));
  return `00:${String(clamped).padStart(2, '0')}`;
}

// =============================================================================
// Bot (AI) Target & Shot Solver
// =============================================================================

export interface BotShotPlan {
  aimAngle: number;
  powerRatio: number;
  targetBallId: string;
  pocketId: string | null;
  isSafety: boolean;
}

function segmentMinClearance(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  balls: readonly PhysicsBall[],
  ignoreIds: ReadonlySet<string>,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-8) return Infinity;
  let minDist = Infinity;
  for (const b of balls) {
    if (b.pocketedId || b.y < 0 || ignoreIds.has(b.id)) continue;
    const t = Math.max(0, Math.min(1, ((b.x - ax) * vx + (b.z - az) * vz) / lenSq));
    const px = ax + vx * t;
    const pz = az + vz * t;
    const d = Math.hypot(b.x - px, b.z - pz);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function getValidTargetBalls(
  balls: readonly PhysicsBall[],
  target: SnookerTarget,
  freeBallActive = false,
): PhysicsBall[] {
  const active = balls.filter((b) => !b.pocketedId && b.y >= 0 && b.id !== 'cue');
  if (freeBallActive && (target === 'red' || isSnookerColourId(target))) {
    return active;
  }
  if (target === 'red') {
    return active.filter((b) => isSnookerRedId(b.id));
  }
  if (target === 'colour') {
    return active.filter((b) => isSnookerColourId(b.id));
  }
  if (isSnookerColourId(target)) {
    return active.filter((b) => b.id === target);
  }
  return [];
}

export function computeBotCueBallPlacement(
  balls: readonly PhysicsBall[],
  target: SnookerTarget,
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
  freeBallActive = false,
): { x: number; z: number } {
  const candidates = [
    { x: 0.45, z: 6.52 },
    { x: -0.45, z: 6.52 },
    { x: 0.0, z: 7.02 },
    { x: 0.92, z: 6.24 },
    { x: -0.92, z: 6.24 },
  ];
  const targets = getValidTargetBalls(balls, target, freeBallActive);
  if (targets.length === 0) {
    return clampCueBallInDZone(0.45, 6.52, balls, ballRadius, spec);
  }

  let bestSpot = clampCueBallInDZone(0.45, 6.52, balls, ballRadius, spec);
  let bestScore = -Infinity;

  for (const raw of candidates) {
    const spot = clampCueBallInDZone(raw.x, raw.z, balls, ballRadius, spec);
    let spotScore = 0;
    for (const tb of targets) {
      const dist = Math.hypot(tb.x - spot.x, tb.z - spot.z);
      const ignore = new Set(['cue', tb.id]);
      const clear = segmentMinClearance(spot.x, spot.z, tb.x, tb.z, balls, ignore);
      if (clear > ballRadius * 2.02) {
        spotScore = Math.max(spotScore, 20 - dist * 0.5);
      } else {
        spotScore = Math.max(spotScore, -10 - dist);
      }
    }
    if (spotScore > bestScore) {
      bestScore = spotScore;
      bestSpot = spot;
    }
  }
  return bestSpot;
}

export function computeBotShotPlan(
  cueBall: PhysicsBall,
  balls: readonly PhysicsBall[],
  target: SnookerTarget,
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
  dispersionRad = 0,
  difficulty: AiDifficulty = 'medium',
  freeBallActive = false,
): BotShotPlan {
  const targets = getValidTargetBalls(balls, target, freeBallActive);
  if (targets.length === 0) {
    return {
      aimAngle: Math.PI,
      powerRatio: 0.42,
      targetBallId: 'red_1',
      pocketId: null,
      isSafety: true,
    };
  }

  const profile = AI_DIFFICULTY_PROFILES[normalizeAiDifficulty(difficulty)];
  const halfBedX = spec.bedWidth * 0.5 - ballRadius;
  const halfBedZ = spec.bedLength * 0.5 - ballRadius;
  const clearanceThreshold = ballRadius * 1.98;

  let bestPotScore = -Infinity;
  let bestPotPlan: BotShotPlan | null = null;

  for (const tb of targets) {
    const ballVal = getSnookerBallPointValue(tb.id);
    for (const pocket of spec.pockets) {
      const toPocketX = pocket.x - tb.x;
      const toPocketZ = pocket.z - tb.z;
      const pocketDist = Math.hypot(toPocketX, toPocketZ);
      if (pocketDist < 1e-4) continue;
      const dirPX = toPocketX / pocketDist;
      const dirPZ = toPocketZ / pocketDist;

      // Ghost cue ball impact position
      const gx = tb.x - dirPX * (ballRadius * 2);
      const gz = tb.z - dirPZ * (ballRadius * 2);
      if (Math.abs(gx) > halfBedX || Math.abs(gz) > halfBedZ) continue;

      const toGhostX = gx - cueBall.x;
      const toGhostZ = gz - cueBall.z;
      const cueDist = Math.hypot(toGhostX, toGhostZ);
      if (cueDist < ballRadius * 1.5) continue;
      const dirCX = toGhostX / cueDist;
      const dirCZ = toGhostZ / cueDist;

      // Cut alignment dot product (1 = dead straight, 0 = 90 deg)
      const cutCos = dirCX * dirPX + dirCZ * dirPZ;
      if (cutCos < profile.minCutCos) continue;

      const ignoreCuePath = new Set(['cue', tb.id]);
      const cueClear = segmentMinClearance(cueBall.x, cueBall.z, gx, gz, balls, ignoreCuePath);
      if (cueClear < clearanceThreshold) continue;

      const pocketClear = segmentMinClearance(tb.x, tb.z, pocket.x, pocket.z, balls, ignoreCuePath);
      if (pocketClear < clearanceThreshold) continue;

      const valueBonus = target === 'colour' ? ballVal * 0.35 : 0;
      const score = cutCos * 12 - (cueDist + pocketDist) * 0.32 + valueBonus;
      if (score > bestPotScore) {
        bestPotScore = score;
        const totalDist = cueDist + pocketDist;
        const rawPower = 0.34 + totalDist * 0.024 + (1 - cutCos) * 0.14;
        bestPotPlan = {
          aimAngle: Math.atan2(dirCX, dirCZ) + dispersionRad,
          powerRatio: Math.max(0.28, Math.min(0.84, rawPower)),
          targetBallId: tb.id,
          pocketId: pocket.id,
          isSafety: false,
        };
      }
    }
  }

  if (bestPotPlan) return bestPotPlan;

  // Smart safety / opening break fallback:
  // When all reds are packed on an opening break, aim toward a side flank red at medium pace
  const isOpeningBreak = target === 'red' && targets.length >= 14;
  let bestSafeScore = -Infinity;
  let bestSafeAngle = Math.PI;
  let bestSafeId = targets[0].id;
  let bestSafePower = isOpeningBreak ? 0.50 : 0.40;

  for (const tb of targets) {
    const dx = tb.x - cueBall.x;
    const dz = tb.z - cueBall.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-4) continue;
    const ignore = new Set(['cue', tb.id]);
    const clear = segmentMinClearance(cueBall.x, cueBall.z, tb.x, tb.z, balls, ignore);
    const clearScore = clear >= clearanceThreshold ? 40 : clear * 10;
    const flankBonus = isOpeningBreak ? Math.abs(tb.x) * 3.5 : 0;
    const score = clearScore + flankBonus - dist * 0.45;
    if (score > bestSafeScore) {
      bestSafeScore = score;
      bestSafeAngle = Math.atan2(dx, dz) + dispersionRad * 0.5;
      bestSafeId = tb.id;
      bestSafePower = isOpeningBreak ? 0.50 : Math.max(0.32, Math.min(0.55, 0.26 + dist * 0.015));
    }
  }

  return {
    aimAngle: bestSafeAngle,
    powerRatio: bestSafePower,
    targetBallId: bestSafeId,
    pocketId: null,
    isSafety: true,
  };
}

export function chooseBotFoulOption(
  cueBall: PhysicsBall | null | undefined,
  balls: readonly PhysicsBall[],
  decision: PendingFoulDecision,
  target: SnookerTarget,
  difficulty: AiDifficulty = 'medium',
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): FoulOptionChoice {
  const normDiff = normalizeAiDifficulty(difficulty);
  if (decision.cueScratched) {
    return 'play_self';
  }
  if (!cueBall || cueBall.pocketedId || cueBall.y < 0) {
    return 'play_self';
  }

  if (decision.snookeredOnTarget) {
    // With Free Ball active, check if Bot has an obvious pot; otherwise pass back so human plays snookered
    const freePlan = computeBotShotPlan(
      cueBall,
      balls,
      target,
      ballRadius,
      spec,
      0,
      normDiff,
      true,
    );
    if (!freePlan.isSafety) return 'play_self';
    return normDiff === 'easy' ? 'play_self' : 'put_back';
  }

  const normalPlan = computeBotShotPlan(
    cueBall,
    balls,
    target,
    ballRadius,
    spec,
    0,
    normDiff,
    false,
  );
  if (!normalPlan.isSafety) {
    return 'play_self';
  }
  return normDiff === 'hard' ? 'put_back' : 'play_self';
}

