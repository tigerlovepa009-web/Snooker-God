import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialMatchState,
  normalizeMatchConfig,
  applyShotToMatchState,
  applyConcedeFrame,
} from './playerSystem';
import {
  createEmptyCareerStats,
  getSortedPlayerLeaderboard,
  normalizeCareerStats,
  recordCompletedFrameStats,
  recordFinishedBreak,
  recordLiveBreakPeak,
} from './careerStats';
import {
  CLOTH_THEMES,
  CUE_STYLES,
  createDefaultTableAppearance,
  getClothThemeSpec,
  getCueStyleSpec,
  normalizeTableAppearance,
} from './tableAppearance';

test('normalizeCareerStats sanitizes invalid fields and preserves valid AI and player records', () => {
  const empty = normalizeCareerStats(null);
  assert.deepEqual(empty, createEmptyCareerStats());

  const sanitized = normalizeCareerStats({
    allTimeHighBreak: 147.9,
    recordHolderName: '  Ronnie   ',
    breaks50Plus: -3,
    breaks100Plus: 2,
    vsAi: {
      easy: { wins: 5, losses: 1 },
      hard: { wins: '2', losses: -1 },
    },
    players: {
      Alice: {
        name: '  Alice  ',
        highBreak: 88,
        breaks50Plus: 3,
        breaks100Plus: 0,
        framesPlayed: 4,
        framesWon: 3,
        matchesPlayed: 2,
        matchesWon: 1,
        totalPoints: 250,
      },
    },
  });

  assert.equal(sanitized.allTimeHighBreak, 147);
  assert.equal(sanitized.recordHolderName, 'Ronnie');
  assert.equal(sanitized.breaks50Plus, 0);
  assert.equal(sanitized.breaks100Plus, 2);
  assert.deepEqual(sanitized.vsAi.easy, { wins: 5, losses: 1 });
  assert.deepEqual(sanitized.vsAi.medium, { wins: 0, losses: 0 });
  assert.deepEqual(sanitized.vsAi.hard, { wins: 2, losses: 0 });
  assert.equal(sanitized.players.Alice.highBreak, 88);
  assert.equal(sanitized.players.Alice.totalPoints, 250);
});

test('recordLiveBreakPeak and recordFinishedBreak track records and 50+/100+ milestones', () => {
  let stats = createEmptyCareerStats();

  const live1 = recordLiveBreakPeak(stats, 'Somchai', 34);
  stats = live1.nextStats;
  assert.equal(live1.isNewAllTimeRecord, true);
  assert.equal(stats.allTimeHighBreak, 34);
  assert.equal(stats.recordHolderName, 'Somchai');
  assert.equal(stats.players.Somchai.highBreak, 34);

  const live2 = recordLiveBreakPeak(stats, 'Preecha', 28);
  stats = live2.nextStats;
  assert.equal(live2.isNewAllTimeRecord, false);
  assert.equal(stats.allTimeHighBreak, 34);
  assert.equal(stats.players.Preecha.highBreak, 28);

  // Finished break of 112 counts as both 50+ and 100+ and claims all-time record
  stats = recordFinishedBreak(stats, 'Preecha', 112);
  assert.equal(stats.allTimeHighBreak, 112);
  assert.equal(stats.recordHolderName, 'Preecha');
  assert.equal(stats.breaks50Plus, 1);
  assert.equal(stats.breaks100Plus, 1);
  assert.equal(stats.players.Preecha.breaks50Plus, 1);
  assert.equal(stats.players.Preecha.breaks100Plus, 1);

  // 64 break increments 50+ only
  stats = recordFinishedBreak(stats, 'Somchai', 64);
  assert.equal(stats.breaks50Plus, 2);
  assert.equal(stats.breaks100Plus, 1);
  assert.equal(stats.players.Somchai.breaks50Plus, 1);
  assert.equal(stats.players.Somchai.breaks100Plus, 0);
});

test('recordCompletedFrameStats records frames, match outcomes, AI difficulty stats, and leaderboard order', () => {
  const cfg = normalizeMatchConfig({
    seatCount: 2,
    bestOf: 3,
    aiDifficulty: 'hard',
    profiles: [
      { name: 'Champ', avatarId: 'royal-gold', role: 'human' },
      { name: 'AI แชมป์โลก', avatarId: 'crimson-bot', role: 'bot' },
    ],
  });

  // Frame 1 won by Champ (match not yet finished -> vsAi still 0-0)
  let match1 = createInitialMatchState(cfg);
  match1.players[0].score = 72;
  match1.players[0].highBreak = 72;
  match1.players[1].score = 12;
  match1.activePlayerIndex = 1;
  match1 = applyConcedeFrame(match1).nextMatch;
  assert.equal(match1.matchWinnerIndex, null);

  let stats = recordCompletedFrameStats(createEmptyCareerStats(), match1, {
    isVsAi: true,
    aiDifficulty: 'hard',
  });
  assert.equal(stats.framesPlayed, 1);
  assert.equal(stats.framesWon, 1);
  assert.equal(stats.matchesPlayed, 0);
  assert.deepEqual(stats.vsAi.hard, { wins: 0, losses: 0 });
  // Bot is not added to human leaderboard
  assert.equal(stats.players['AI แชมป์โลก'], undefined);

  // Frame 2 won by Champ -> wins Best-of-3 match against Hard AI!
  match1.players[0].framesWon = 1;
  match1.players[0].score = 68;
  match1.players[0].highBreak = 44;
  match1.players[1].score = 10;
  match1.frame.phase = 'reds_cycle';
  match1.activePlayerIndex = 1;
  const match2End = applyConcedeFrame(match1).nextMatch;
  assert.equal(match2End.matchWinnerIndex, 0);

  stats = recordCompletedFrameStats(stats, match2End, {
    isVsAi: true,
    aiDifficulty: 'hard',
  });
  assert.equal(stats.framesPlayed, 2);
  assert.equal(stats.framesWon, 2);
  assert.equal(stats.matchesPlayed, 1);
  assert.equal(stats.matchesWon, 1);
  assert.deepEqual(stats.vsAi.hard, { wins: 1, losses: 0 });
  assert.equal(stats.players.Champ.totalPoints, 140);

  // Ensure AI defeat records losses accurately
  let lossMatch = createInitialMatchState(
    normalizeMatchConfig({
      seatCount: 2,
      bestOf: 1,
      aiDifficulty: 'medium',
      profiles: [
        { name: 'Challenger', avatarId: 'classic-blue', role: 'human' },
        { name: 'AI สโมสร', avatarId: 'cyber-bot', role: 'bot' },
      ],
    }),
  );
  lossMatch.players[0].score = 15;
  lossMatch.players[1].score = 65;
  lossMatch.activePlayerIndex = 0;
  lossMatch = applyConcedeFrame(lossMatch).nextMatch;

  stats = recordCompletedFrameStats(stats, lossMatch, {
    isVsAi: true,
    aiDifficulty: 'medium',
  });
  assert.deepEqual(stats.vsAi.medium, { wins: 0, losses: 1 });

  const board = getSortedPlayerLeaderboard(stats);
  assert.equal(board.length, 2);
  assert.equal(board[0].name, 'Champ');
  assert.equal(board[1].name, 'Challenger');
});

test('tableAppearance presets and normalizers validate all 3 cloth themes and 4 cue styles', () => {
  assert.equal(CLOTH_THEMES.length, 3);
  assert.equal(CUE_STYLES.length, 4);
  assert.deepEqual(createDefaultTableAppearance(), {
    clothTheme: 'tournament-green',
    cueStyle: 'classic-ash',
  });

  const valid = normalizeTableAppearance({
    clothTheme: 'wine-red',
    cueStyle: 'obsidian-maple',
  });
  assert.deepEqual(valid, {
    clothTheme: 'wine-red',
    cueStyle: 'obsidian-maple',
  });

  const fallback = normalizeTableAppearance({
    clothTheme: 'neon-pink',
    cueStyle: 'unknown-cue',
  });
  assert.deepEqual(fallback, createDefaultTableAppearance());

  assert.equal(getClothThemeSpec('royal-blue').label, 'น้ำเงินรอยัล');
  assert.equal(getCueStyleSpec('obsidian-maple').buttTrimMaterial, 'chrome');
  assert.equal(getCueStyleSpec('golden-rosewood').buttTrimMaterial, 'brass');
});
