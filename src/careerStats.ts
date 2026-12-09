import { AiDifficulty, SnookerMatchState, normalizeAiDifficulty } from './playerSystem';

export const CAREER_STATS_STORAGE_KEY = 'snooker_career_stats_v1';

export interface AiDifficultyRecord {
  wins: number;
  losses: number;
}

export interface PlayerCareerRecord {
  name: string;
  highBreak: number;
  breaks50Plus: number;
  breaks100Plus: number;
  framesPlayed: number;
  framesWon: number;
  matchesPlayed: number;
  matchesWon: number;
  totalPoints: number;
}

export interface CareerStatsState {
  allTimeHighBreak: number;
  recordHolderName: string;
  breaks50Plus: number;
  breaks100Plus: number;
  matchesPlayed: number;
  matchesWon: number;
  framesPlayed: number;
  framesWon: number;
  vsAi: Record<AiDifficulty, AiDifficultyRecord>;
  players: Record<string, PlayerCareerRecord>;
}

function clampNonNegInt(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function cleanPlayerKey(name: unknown): string {
  if (typeof name !== 'string') return 'Player 1';
  const trimmed = name.trim().replace(/\s+/g, ' ').slice(0, 18);
  return trimmed.length > 0 ? trimmed : 'Player 1';
}

export function createEmptyCareerStats(): CareerStatsState {
  return {
    allTimeHighBreak: 0,
    recordHolderName: '',
    breaks50Plus: 0,
    breaks100Plus: 0,
    matchesPlayed: 0,
    matchesWon: 0,
    framesPlayed: 0,
    framesWon: 0,
    vsAi: {
      easy: { wins: 0, losses: 0 },
      medium: { wins: 0, losses: 0 },
      hard: { wins: 0, losses: 0 },
    },
    players: {},
  };
}

export function normalizeCareerStats(raw: unknown): CareerStatsState {
  const base = createEmptyCareerStats();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  base.allTimeHighBreak = clampNonNegInt(obj.allTimeHighBreak);
  base.recordHolderName =
    typeof obj.recordHolderName === 'string' ? obj.recordHolderName.trim().slice(0, 18) : '';
  base.breaks50Plus = clampNonNegInt(obj.breaks50Plus);
  base.breaks100Plus = clampNonNegInt(obj.breaks100Plus);
  base.matchesPlayed = clampNonNegInt(obj.matchesPlayed);
  base.matchesWon = clampNonNegInt(obj.matchesWon);
  base.framesPlayed = clampNonNegInt(obj.framesPlayed);
  base.framesWon = clampNonNegInt(obj.framesWon);

  const rawVsAi = obj.vsAi && typeof obj.vsAi === 'object' ? (obj.vsAi as Record<string, unknown>) : {};
  for (const diff of ['easy', 'medium', 'hard'] as const) {
    const rec =
      rawVsAi[diff] && typeof rawVsAi[diff] === 'object'
        ? (rawVsAi[diff] as Record<string, unknown>)
        : {};
    base.vsAi[diff] = {
      wins: clampNonNegInt(rec.wins),
      losses: clampNonNegInt(rec.losses),
    };
  }

  const rawPlayers =
    obj.players && typeof obj.players === 'object' ? (obj.players as Record<string, unknown>) : {};
  for (const [key, val] of Object.entries(rawPlayers)) {
    if (!val || typeof val !== 'object') continue;
    const rec = val as Record<string, unknown>;
    const cleanName = cleanPlayerKey(rec.name ?? key);
    base.players[cleanName] = {
      name: cleanName,
      highBreak: clampNonNegInt(rec.highBreak),
      breaks50Plus: clampNonNegInt(rec.breaks50Plus),
      breaks100Plus: clampNonNegInt(rec.breaks100Plus),
      framesPlayed: clampNonNegInt(rec.framesPlayed),
      framesWon: clampNonNegInt(rec.framesWon),
      matchesPlayed: clampNonNegInt(rec.matchesPlayed),
      matchesWon: clampNonNegInt(rec.matchesWon),
      totalPoints: clampNonNegInt(rec.totalPoints),
    };
  }

  return base;
}

function cloneCareerStats(stats: CareerStatsState): CareerStatsState {
  const playersCopy: Record<string, PlayerCareerRecord> = {};
  for (const [k, v] of Object.entries(stats.players)) {
    playersCopy[k] = { ...v };
  }
  return {
    ...stats,
    vsAi: {
      easy: { ...stats.vsAi.easy },
      medium: { ...stats.vsAi.medium },
      hard: { ...stats.vsAi.hard },
    },
    players: playersCopy,
  };
}

function ensurePlayerRecord(stats: CareerStatsState, rawName: string): PlayerCareerRecord {
  const name = cleanPlayerKey(rawName);
  if (!stats.players[name]) {
    stats.players[name] = {
      name,
      highBreak: 0,
      breaks50Plus: 0,
      breaks100Plus: 0,
      framesPlayed: 0,
      framesWon: 0,
      matchesPlayed: 0,
      matchesWon: 0,
      totalPoints: 0,
    };
  }
  return stats.players[name];
}

export function recordLiveBreakPeak(
  stats: CareerStatsState,
  playerName: string,
  breakPoints: number,
): { nextStats: CareerStatsState; isNewAllTimeRecord: boolean } {
  const pts = clampNonNegInt(breakPoints);
  if (pts <= 0) {
    return { nextStats: stats, isNewAllTimeRecord: false };
  }
  const next = cloneCareerStats(stats);
  const pRec = ensurePlayerRecord(next, playerName);
  if (pts > pRec.highBreak) {
    pRec.highBreak = pts;
  }
  const isNewAllTimeRecord = pts > next.allTimeHighBreak;
  if (isNewAllTimeRecord) {
    next.allTimeHighBreak = pts;
    next.recordHolderName = pRec.name;
  }
  return { nextStats: next, isNewAllTimeRecord };
}

export function recordFinishedBreak(
  stats: CareerStatsState,
  playerName: string,
  breakPoints: number,
): CareerStatsState {
  const pts = clampNonNegInt(breakPoints);
  if (pts < 50 && pts <= stats.allTimeHighBreak) {
    const existing = stats.players[cleanPlayerKey(playerName)];
    if (existing && pts <= existing.highBreak) return stats;
  }
  const next = recordLiveBreakPeak(stats, playerName, pts).nextStats;
  const pRec = ensurePlayerRecord(next, playerName);
  if (pts >= 50) {
    next.breaks50Plus += 1;
    pRec.breaks50Plus += 1;
  }
  if (pts >= 100) {
    next.breaks100Plus += 1;
    pRec.breaks100Plus += 1;
  }
  return next;
}

export function recordCompletedFrameStats(
  stats: CareerStatsState,
  match: SnookerMatchState,
  options: { isVsAi: boolean; aiDifficulty: AiDifficulty },
): CareerStatsState {
  const next = cloneCareerStats(stats);
  const winnerIdx = match.frameWinnerIndex ?? 0;
  const matchWinnerIdx = match.matchWinnerIndex;
  const humanSeats = match.players.filter((p) => p.role === 'human');

  if (humanSeats.length === 0) return next;

  next.framesPlayed += 1;
  if (match.players[winnerIdx]?.role === 'human') {
    next.framesWon += 1;
  }

  for (let i = 0; i < match.players.length; i++) {
    const seat = match.players[i];
    if (seat.role !== 'human') continue;
    const pRec = ensurePlayerRecord(next, seat.name);
    pRec.framesPlayed += 1;
    if (i === winnerIdx) pRec.framesWon += 1;
    pRec.totalPoints += clampNonNegInt(seat.score);

    const bestInFrame = Math.max(seat.highBreak, seat.currentBreak);
    if (bestInFrame > pRec.highBreak) pRec.highBreak = bestInFrame;
    if (bestInFrame > next.allTimeHighBreak) {
      next.allTimeHighBreak = bestInFrame;
      next.recordHolderName = pRec.name;
    }

    if (matchWinnerIdx !== null) {
      pRec.matchesPlayed += 1;
      if (i === matchWinnerIdx) {
        pRec.matchesWon += 1;
      }
    }
  }

  if (matchWinnerIdx !== null) {
    next.matchesPlayed += 1;
    const matchWinner = match.players[matchWinnerIdx];
    if (matchWinner?.role === 'human') {
      next.matchesWon += 1;
    }
    if (options.isVsAi && match.players.length === 2 && match.players[1]?.role === 'bot') {
      const diff = normalizeAiDifficulty(options.aiDifficulty);
      if (matchWinnerIdx === 0) {
        next.vsAi[diff].wins += 1;
      } else {
        next.vsAi[diff].losses += 1;
      }
    }
  }

  return next;
}

export function getSortedPlayerLeaderboard(stats: CareerStatsState): PlayerCareerRecord[] {
  return Object.values(stats.players).sort((a, b) => {
    if (b.highBreak !== a.highBreak) return b.highBreak - a.highBreak;
    if (b.matchesWon !== a.matchesWon) return b.matchesWon - a.matchesWon;
    if (b.framesWon !== a.framesWon) return b.framesWon - a.framesWon;
    return b.totalPoints - a.totalPoints;
  });
}
