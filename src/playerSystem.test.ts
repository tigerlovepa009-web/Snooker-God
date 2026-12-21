import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BALL_RADIUS,
  PhysicsBall,
  SNOOKER_TABLE_SPEC,
} from './snookerMath';
import {
  AI_DIFFICULTY_PROFILES,
  AVATAR_PRESETS,
  SHOT_CLOCK_SECONDS,
  SHOT_TIMEOUT_PENALTY,
  advanceToNextFrame,
  applyConcedeFrame,
  applyShotTimeoutToMatchState,
  applyShotToMatchState,
  canActivePlayerConcede,
  chooseBotFoulOption,
  computeBotCueBallPlacement,
  computeBotShotPlan,
  createDefaultMatchConfig,
  createInitialMatchState,
  createVsAiMatchConfig,
  formatShotClock,
  getWinsRequiredForBestOf,
  resolveFoulOption,
  normalizeAiDifficulty,
  normalizeBestOfFrames,
  normalizeMatchConfig,
  renderAvatarSvgMarkup,
  shouldBotConcedeFrame,
  syncMatchConfigProfiles,
} from './playerSystem';

function mkStandardTestTable(redsLeft = 15, missing: string[] = []): PhysicsBall[] {
  const arr: PhysicsBall[] = [{ id: 'cue', x: 0.45, y: BALL_RADIUS, z: 6.52, vx: 0, vz: 0 }];
  for (let i = 1; i <= 15; i++) {
    arr.push({
      id: `red_${i}`,
      x: -2.2 + ((i - 1) % 5) * 0.45,
      y: i <= redsLeft ? BALL_RADIUS : -0.69,
      z: -4.2 - Math.floor((i - 1) / 5) * 0.45,
      vx: 0,
      vz: 0,
      pocketedId: i <= redsLeft ? undefined : 'top-left',
    });
  }
  for (const cid of ['yellow', 'green', 'brown', 'blue', 'pink', 'black'] as const) {
    const gone = missing.includes(cid);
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
}

test('normalizeMatchConfig validates seatCount 1..4, trims names, and sanitizes avatars/roles', () => {
  const normalized = normalizeMatchConfig({
    seatCount: 4,
    profiles: [
      { name: '   Somchai   Pro   ', avatarId: 'crimson-pro', role: 'human' },
      { name: '', avatarId: 'invalid-avatar', role: 'bot' },
      { name: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', avatarId: 'emerald-cue', role: 'unknown' },
    ],
  });
  assert.equal(normalized.seatCount, 4);
  assert.equal(normalized.profiles.length, 4);
  assert.equal(normalized.profiles[0].name, 'Somchai Pro');
  assert.equal(normalized.profiles[0].avatarId, 'crimson-pro');
  assert.equal(normalized.profiles[1].name, 'Player 2');
  assert.equal(normalized.profiles[1].avatarId, 'amber-lady');
  assert.equal(normalized.profiles[1].role, 'bot');
  assert.equal(normalized.profiles[2].name.length, 18);
  assert.equal(normalized.profiles[2].role, 'human');
  assert.equal(normalized.profiles[3].role, 'bot');

  // Invalid seat count falls back cleanly to 2
  assert.equal(normalizeMatchConfig({ seatCount: 99 }).seatCount, 2);
});

test('applyShotToMatchState rotates 1..4 player turns, keeps turn on pots, and routes fouls cleanly', () => {
  const cfg = normalizeMatchConfig({
    seatCount: 4,
    profiles: [
      { name: 'P1', avatarId: 'classic-blue', role: 'human' },
      { name: 'P2', avatarId: 'crimson-pro', role: 'human' },
      { name: 'P3', avatarId: 'emerald-cue', role: 'human' },
      { name: 'Bot4', avatarId: 'cyber-bot', role: 'bot' },
    ],
  });
  let match = createInitialMatchState(cfg);
  assert.equal(match.players.length, 4);
  assert.equal(match.activePlayerIndex, 0);
  assert.equal(match.shotClockSec, SHOT_CLOCK_SECONDS);

  // 1. P1 pots red_15 -> keeps turn, +1 score & break
  let res = applyShotToMatchState(
    match,
    { firstContactBallId: 'red_15', pocketedIds: ['red_15'], cueScratched: false },
    mkStandardTestTable(14),
  );
  match = res.nextMatch;
  assert.equal(res.turnChanged, false);
  assert.equal(match.activePlayerIndex, 0);
  assert.equal(match.players[0].score, 1);
  assert.equal(match.players[0].currentBreak, 1);

  // 2. P1 misses cleanly on colour -> break resets, advances to P2 (index 1)
  res = applyShotToMatchState(
    match,
    { firstContactBallId: 'blue', pocketedIds: [], cueScratched: false },
    mkStandardTestTable(14),
  );
  match = res.nextMatch;
  assert.equal(res.turnChanged, true);
  assert.equal(match.activePlayerIndex, 1);
  assert.equal(match.players[0].currentBreak, 0);
  assert.equal(match.players[0].highBreak, 1);

  // 3. P2 scratches cue ball on Black -> +7 foul goes to P3 (index 2), turn moves to P3!
  res = applyShotToMatchState(
    match,
    { firstContactBallId: 'black', pocketedIds: ['cue'], cueScratched: true },
    mkStandardTestTable(14),
  );
  match = res.nextMatch;
  assert.equal(res.isFoul, true);
  assert.equal(res.turnChanged, true);
  assert.equal(res.penaltyRecipientIndex, 2);
  assert.equal(res.penaltyPoints, 7);
  assert.equal(match.players[2].score, 7);
  assert.equal(match.activePlayerIndex, 2);

  // 4. P3 misses -> advances to Bot4 (index 3); Bot4 misses -> wraps around to P1 (index 0)
  match = applyShotToMatchState(
    match,
    { firstContactBallId: 'red_14', pocketedIds: [], cueScratched: false },
    mkStandardTestTable(14),
  ).nextMatch;
  assert.equal(match.activePlayerIndex, 3);

  match = applyShotToMatchState(
    match,
    { firstContactBallId: 'red_14', pocketedIds: [], cueScratched: false },
    mkStandardTestTable(14),
  ).nextMatch;
  assert.equal(match.activePlayerIndex, 0);
});

test('applyShotTimeoutToMatchState awards 4-pt foul, resets clock, and advances turn on 00:00', () => {
  const cfg = createDefaultMatchConfig();
  let match = createInitialMatchState(cfg);
  match.players[0].score = 12;
  match.players[0].currentBreak = 12;
  match.shotClockSec = 0;

  const res = applyShotTimeoutToMatchState(match);
  assert.equal(res.turnChanged, true);
  assert.equal(res.penaltyRecipientIndex, 1);
  assert.equal(res.penaltyPoints, SHOT_TIMEOUT_PENALTY);
  assert.equal(res.nextMatch.activePlayerIndex, 1);
  assert.equal(res.nextMatch.players[0].currentBreak, 0);
  assert.equal(res.nextMatch.players[1].score, SHOT_TIMEOUT_PENALTY);
  assert.equal(res.nextMatch.shotClockSec, SHOT_CLOCK_SECONDS);
  assert.equal(res.nextMatch.frame.lastEvent?.reason, 'หมดเวลา 45 วิ');
});

test('formatShotClock and avatar helpers produce valid broadcast formatting and SVG markup', () => {
  assert.equal(formatShotClock(45), '00:45');
  assert.equal(formatShotClock(9.2), '00:10');
  assert.equal(formatShotClock(0), '00:00');
  for (const preset of AVATAR_PRESETS) {
    const svg = renderAvatarSvgMarkup(preset.id);
    assert.ok(svg.startsWith('<svg') && svg.includes('viewBox="0 0 40 40"'));
  }

  const m = createInitialMatchState(createDefaultMatchConfig());
  m.players[0].score = 24;
  const updatedCfg = normalizeMatchConfig({
    seatCount: 2,
    profiles: [
      { name: 'Ronnie', avatarId: 'crimson-pro', role: 'human' },
      { name: 'Bot', avatarId: 'cyber-bot', role: 'bot' },
    ],
  });
  const synced = syncMatchConfigProfiles(m, updatedCfg);
  assert.equal(synced.players[0].name, 'Ronnie');
  assert.equal(synced.players[0].score, 24);
  assert.equal(synced.players[1].role, 'bot');
});

test('computeBotShotPlan finds clean pocket shot and computeBotCueBallPlacement picks clear D-zone spot', () => {
  const cue: PhysicsBall = { id: 'cue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 };
  const red1: PhysicsBall = { id: 'red_1', x: -3.6, y: BALL_RADIUS, z: -7.1, vx: 0, vz: 0 };
  const blue: PhysicsBall = { id: 'blue', x: 1.5, y: BALL_RADIUS, z: 2.0, vx: 0, vz: 0 };
  const balls = [cue, red1, blue];

  const plan = computeBotShotPlan(cue, balls, 'red', BALL_RADIUS, SNOOKER_TABLE_SPEC, 0);
  assert.equal(plan.isSafety, false);
  assert.equal(plan.targetBallId, 'red_1');
  assert.equal(plan.pocketId, 'top-left');
  assert.ok(plan.powerRatio >= 0.28 && plan.powerRatio <= 0.84);

  // If path to pocket is blocked by Blue, Bot falls back gracefully without fouling
  const blocker: PhysicsBall = { id: 'pink', x: -4.4, y: BALL_RADIUS, z: -8.65, vx: 0, vz: 0 };
  const blockedPlan = computeBotShotPlan(cue, [cue, red1, blocker], 'red', BALL_RADIUS, SNOOKER_TABLE_SPEC, 0);
  assert.equal(blockedPlan.targetBallId, 'red_1');
  assert.equal(blockedPlan.isSafety, true);

  const dSpot = computeBotCueBallPlacement([cue, red1, blue], 'red', BALL_RADIUS, SNOOKER_TABLE_SPEC);
  assert.ok(dSpot.z >= SNOOKER_TABLE_SPEC.baulkZ - 1e-6);
  assert.ok(Math.hypot(dSpot.x, dSpot.z - SNOOKER_TABLE_SPEC.baulkZ) <= SNOOKER_TABLE_SPEC.dRadius + 1e-6);
});

test('AI difficulty profiles scale accuracy, cut angle threshold, and build clean 1v1 vs-AI configs', () => {
  assert.equal(normalizeAiDifficulty('hard'), 'hard');
  assert.equal(normalizeAiDifficulty('invalid'), 'medium');
  assert.ok(AI_DIFFICULTY_PROFILES.hard.dispersionMaxRad < AI_DIFFICULTY_PROFILES.medium.dispersionMaxRad);
  assert.ok(AI_DIFFICULTY_PROFILES.medium.dispersionMaxRad < AI_DIFFICULTY_PROFILES.easy.dispersionMaxRad);

  const base = normalizeMatchConfig({
    seatCount: 4,
    profiles: [{ name: 'Tiger', avatarId: 'royal-gold', role: 'human' }],
    aiDifficulty: 'medium',
  });
  const vsAi = createVsAiMatchConfig(base, 'hard');
  assert.equal(vsAi.seatCount, 2);
  assert.equal(vsAi.aiDifficulty, 'hard');
  assert.equal(vsAi.profiles[0].name, 'Tiger');
  assert.equal(vsAi.profiles[0].role, 'human');
  assert.equal(vsAi.profiles[1].role, 'bot');
  assert.equal(vsAi.profiles[1].name, AI_DIFFICULTY_PROFILES.hard.botName);

  // Steep cut shot (~72 deg, cutCos ~0.30): Hard attempts the pot, Easy declines & plays safety
  const cue: PhysicsBall = { id: 'cue', x: -1.8, y: BALL_RADIUS, z: -7.2, vx: 0, vz: 0 };
  const redSteep: PhysicsBall = { id: 'red_1', x: -4.2, y: BALL_RADIUS, z: -7.5, vx: 0, vz: 0 };
  const hardPlan = computeBotShotPlan(cue, [cue, redSteep], 'red', BALL_RADIUS, SNOOKER_TABLE_SPEC, 0, 'hard');
  const easyPlan = computeBotShotPlan(cue, [cue, redSteep], 'red', BALL_RADIUS, SNOOKER_TABLE_SPEC, 0, 'easy');
  assert.equal(hardPlan.isSafety, false);
  assert.equal(easyPlan.isSafety, true);
});

test('Best-of-N normalization, frame progression, starter rotation, and matchHighBreak tracking', () => {
  assert.equal(normalizeBestOfFrames(1), 1);
  assert.equal(normalizeBestOfFrames(3), 3);
  assert.equal(normalizeBestOfFrames(5), 5);
  assert.equal(normalizeBestOfFrames(7), 3);
  assert.equal(getWinsRequiredForBestOf(1), 1);
  assert.equal(getWinsRequiredForBestOf(3), 2);
  assert.equal(getWinsRequiredForBestOf(5), 3);

  const cfg = normalizeMatchConfig({
    seatCount: 2,
    bestOf: 3,
    profiles: [
      { name: 'Alice', avatarId: 'crimson-pro', role: 'human' },
      { name: 'Bob', avatarId: 'classic-blue', role: 'human' },
    ],
  });
  let match = createInitialMatchState(cfg);
  assert.equal(match.bestOf, 3);
  assert.equal(match.winsRequired, 2);
  assert.equal(match.currentFrameNumber, 1);
  assert.equal(match.frameStarterIndex, 0);
  assert.equal(match.activePlayerIndex, 0);

  // Simulate frame 1 won by Alice clearing black
  match.frame.phase = 'clearing';
  match.frame.target = 'black';
  match.frame.redsRemaining = 0;
  match.players[0].score = 60;
  match.players[0].currentBreak = 55;
  match.players[0].highBreak = 55;
  match.players[0].matchHighBreak = 55;
  match.players[1].score = 20;

  const endFrame1 = applyShotToMatchState(
    match,
    { firstContactBallId: 'black', pocketedIds: ['black'], cueScratched: false },
    mkStandardTestTable(0, ['yellow', 'green', 'brown', 'blue', 'pink', 'black']),
  );
  match = endFrame1.nextMatch;
  assert.equal(match.frame.phase, 'frame_over');
  assert.equal(match.frameWinnerIndex, 0);
  assert.equal(match.matchWinnerIndex, null); // Best of 3 needs 2 frame wins
  assert.equal(match.frameEndReason, 'cleared');
  assert.equal(match.players[0].framesWon, 1);
  assert.equal(match.players[0].matchHighBreak, 62);

  // Advance to Frame 2: Bob breaks off, framesWon & matchHighBreak preserved
  match = advanceToNextFrame(match, cfg);
  assert.equal(match.currentFrameNumber, 2);
  assert.equal(match.frameStarterIndex, 1);
  assert.equal(match.activePlayerIndex, 1);
  assert.equal(match.players[0].framesWon, 1);
  assert.equal(match.players[0].score, 0);
  assert.equal(match.players[0].highBreak, 0);
  assert.equal(match.players[0].matchHighBreak, 62);

  // Alice wins Frame 2 as well -> becomes Best-of-3 Champion!
  match.players[0].score = 50;
  match.players[1].score = 10;
  match.activePlayerIndex = 1; // Bob concedes
  const concededF2 = applyConcedeFrame(match);
  assert.equal(concededF2.winnerIndex, 0);
  assert.equal(concededF2.nextMatch.players[0].framesWon, 2);
  assert.equal(concededF2.nextMatch.matchWinnerIndex, 0);
  assert.equal(concededF2.nextMatch.frameEndReason, 'conceded');

  // Advancing after matchWinnerIndex resets to a clean new match
  const freshMatch = advanceToNextFrame(concededF2.nextMatch, cfg);
  assert.equal(freshMatch.currentFrameNumber, 1);
  assert.equal(freshMatch.players[0].framesWon, 0);
  assert.equal(freshMatch.matchWinnerIndex, null);
});

test('canActivePlayerConcede and shouldBotConcedeFrame strictly follow snooker deficit rules', () => {
  const cfg = normalizeMatchConfig({
    seatCount: 2,
    bestOf: 3,
    profiles: [
      { name: 'You', avatarId: 'classic-blue', role: 'human' },
      { name: 'Bot', avatarId: 'cyber-bot', role: 'bot' },
    ],
  });
  const match = createInitialMatchState(cfg);

  // Tied 0-0 -> cannot concede
  assert.equal(canActivePlayerConcede(match, 147).allowed, false);

  // Trailing by exactly remainingPoints (27 == 27) -> NOT allowed (snooker not required)
  match.players[1].score = 45;
  match.players[0].score = 18;
  assert.equal(canActivePlayerConcede(match, 27).allowed, false);

  // Trailing by strictly more than remainingPoints (28 > 27) -> ALLOWED!
  match.players[1].score = 46;
  const okCheck = canActivePlayerConcede(match, 27);
  assert.equal(okCheck.allowed, true);
  assert.equal(okCheck.deficit, 28);

  // Bot turn: human cannot click concede while it is Bot's turn
  match.activePlayerIndex = 1;
  match.players[0].score = 80;
  match.players[1].score = 20;
  assert.equal(canActivePlayerConcede(match, 18).allowed, false);

  // Bot should NOT concede early when many reds remain, but SHOULD concede when reds <= 3 & deficit > rem + 8
  match.frame.redsRemaining = 10;
  assert.equal(shouldBotConcedeFrame(match, 18), false);
  match.frame.redsRemaining = 0;
  assert.equal(shouldBotConcedeFrame(match, 18), true);

  // Single-player practice mode never triggers concede button, finishes match after Best-of-N frames
  const soloCfg = normalizeMatchConfig({ seatCount: 1, bestOf: 1 });
  const soloMatch = createInitialMatchState(soloCfg);
  assert.equal(canActivePlayerConcede(soloMatch, 0).allowed, false);
  soloMatch.frame.phase = 'clearing';
  soloMatch.frame.target = 'black';
  soloMatch.frame.redsRemaining = 0;
  const soloEnd = applyShotToMatchState(
    soloMatch,
    { firstContactBallId: 'black', pocketedIds: ['black'], cueScratched: false },
    mkStandardTestTable(0, ['yellow', 'green', 'brown', 'blue', 'pink', 'black']),
  );
  assert.equal(soloEnd.nextMatch.matchWinnerIndex, 0);
});

test('Foul Option modal triggers after foul, supports play_self Free Ball and put_back', () => {
  const cfg = normalizeMatchConfig({
    seatCount: 2,
    bestOf: 3,
    profiles: [
      { name: 'P1', avatarId: 'classic-blue', role: 'human' },
      { name: 'P2', avatarId: 'amber-lady', role: 'human' },
    ],
  });
  let match = createInitialMatchState(cfg);

  // Build snookered board: only red_1 exists and Blue blocks cue ball's path to red_1
  const snookerTable: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 6, vx: 0, vz: 0 },
    { id: 'blue', x: 0, y: BALL_RADIUS, z: 2, vx: 0, vz: 0 },
    { id: 'red_1', x: 0, y: BALL_RADIUS, z: -2, vx: 0, vz: 0 },
    { id: 'black', x: 2.5, y: BALL_RADIUS, z: -8, vx: 0, vz: 0 },
  ];

  // P1 fouls without scratching -> creates pendingFoulDecision for P2 with snookeredOnTarget = true
  const foulShot = applyShotToMatchState(
    match,
    { firstContactBallId: 'blue', pocketedIds: [], cueScratched: false },
    snookerTable,
  );
  match = foulShot.nextMatch;
  assert.ok(match.pendingFoulDecision);
  assert.equal(match.pendingFoulDecision.offenderIndex, 0);
  assert.equal(match.pendingFoulDecision.deciderIndex, 1);
  assert.equal(match.pendingFoulDecision.snookeredOnTarget, true);
  assert.equal(match.pendingFoulDecision.cueScratched, false);
  assert.equal(match.frame.freeBallActive, false);

  // Choice A: Put Back -> offender P1 returns to table WITHOUT Free Ball
  const putBackMatch = resolveFoulOption(match, 'put_back');
  assert.equal(putBackMatch.pendingFoulDecision, null);
  assert.equal(putBackMatch.activePlayerIndex, 0);
  assert.equal(putBackMatch.frame.freeBallActive, false);

  // Choice B: Play Self -> decider P2 plays WITH Free Ball active
  const playSelfMatch = resolveFoulOption(match, 'play_self');
  assert.equal(playSelfMatch.pendingFoulDecision, null);
  assert.equal(playSelfMatch.activePlayerIndex, 1);
  assert.equal(playSelfMatch.frame.freeBallActive, true);

  // Bot Free Ball shot planning & chooseBotFoulOption
  const freeBallBotTable: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 6, vx: 0, vz: 0 },
    { id: 'blue', x: 0, y: BALL_RADIUS, z: 2, vx: 0, vz: 0 },
    { id: 'red_1', x: 0, y: BALL_RADIUS, z: -2, vx: 0, vz: 0 },
    { id: 'pink', x: -4.2, y: BALL_RADIUS, z: 9.2, vx: 0, vz: 0 },
  ];
  const freeBotPlan = computeBotShotPlan(
    freeBallBotTable[0],
    freeBallBotTable,
    'red',
    BALL_RADIUS,
    SNOOKER_TABLE_SPEC,
    0,
    'hard',
    true,
  );
  assert.equal(freeBotPlan.isSafety, false);
  assert.equal(freeBotPlan.targetBallId, 'pink');

  const botChoiceWithPot = chooseBotFoulOption(
    freeBallBotTable[0],
    freeBallBotTable,
    match.pendingFoulDecision,
    'red',
    'hard',
  );
  assert.equal(botChoiceWithPot, 'play_self');

  const noPotSnookerTable: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 4.5, vx: 0, vz: 0 },
    { id: 'blue', x: 4.4, y: BALL_RADIUS, z: 4.5, vx: 0, vz: 0 },
    { id: 'red_1', x: 4.75, y: BALL_RADIUS, z: 4.5, vx: 0, vz: 0 },
  ];
  const botChoiceSnookeredNoPot = chooseBotFoulOption(
    noPotSnookerTable[0],
    noPotSnookerTable,
    match.pendingFoulDecision,
    'red',
    'hard',
  );
  assert.equal(botChoiceSnookeredNoPot, 'put_back');

  // Single-player mode automatically activates Free Ball when snookered after foul (no modal)
  const soloMatch = createInitialMatchState(normalizeMatchConfig({ seatCount: 1 }));
  const soloFoul = applyShotToMatchState(
    soloMatch,
    { firstContactBallId: 'blue', pocketedIds: [], cueScratched: false },
    snookerTable,
  );
  assert.equal(soloFoul.nextMatch.pendingFoulDecision, null);
  assert.equal(soloFoul.nextMatch.frame.freeBallActive, true);
});

test('breakBallCounts tracks potted reds and colours per break and resets on miss', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2 });
  let match = createInitialMatchState(cfg);
  const tableWithBalls: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 5, vx: 0, vz: 0 },
    { id: 'red_2', x: 1, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'black', x: 0, y: BALL_RADIUS, z: -8, vx: 0, vz: 0 },
  ];

  match = applyShotToMatchState(
    match,
    { firstContactBallId: 'red_1', pocketedIds: ['red_1'], cueScratched: false },
    tableWithBalls,
  ).nextMatch;
  assert.equal(match.players[0].currentBreak, 1);
  assert.deepEqual(match.players[0].breakBallCounts, { red: 1 });

  match = applyShotToMatchState(
    match,
    { firstContactBallId: 'black', pocketedIds: ['black'], cueScratched: false },
    tableWithBalls,
  ).nextMatch;
  assert.equal(match.players[0].currentBreak, 8);
  assert.deepEqual(match.players[0].breakBallCounts, { red: 1, black: 1 });

  match = applyShotToMatchState(
    match,
    { firstContactBallId: 'red_2', pocketedIds: ['red_2'], cueScratched: false },
    tableWithBalls,
  ).nextMatch;
  assert.equal(match.players[0].currentBreak, 9);
  assert.deepEqual(match.players[0].breakBallCounts, { red: 2, black: 1 });

  // Miss resets break and counts
  match = applyShotToMatchState(
    match,
    { firstContactBallId: 'blue', pocketedIds: [], cueScratched: false },
    tableWithBalls,
  ).nextMatch;
  assert.equal(match.players[0].currentBreak, 0);
  assert.deepEqual(match.players[0].breakBallCounts, {});
});

test('tied scores after final black enter Re-spotted Black and decide frame cleanly', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2, bestOf: 3 });
  let match = createInitialMatchState(cfg);
  match.frame.phase = 'clearing';
  match.frame.target = 'black';
  match.frame.redsRemaining = 0;
  // Player 1 trails by 7 (43 vs 50), pots final black -> 50 vs 50 tie!
  match.players[0].score = 43;
  match.players[1].score = 50;

  const cueOnly: PhysicsBall[] = [{ id: 'cue', x: 0, y: BALL_RADIUS, z: 6, vx: 0, vz: 0 }];
  const tieShot = applyShotToMatchState(
    match,
    { firstContactBallId: 'black', pocketedIds: ['black'], cueScratched: false },
    cueOnly,
  );
  assert.equal(tieShot.enteredRespottedBlack, true);
  assert.deepEqual(tieShot.coloursToRespot, ['black']);
  assert.equal(tieShot.nextMatch.frame.phase, 'respotted_black');
  assert.equal(tieShot.nextMatch.frame.target, 'black');
  assert.equal(tieShot.nextMatch.frameWinnerIndex, null);
  assert.equal(tieShot.nextMatch.activePlayerIndex, 1);

  // Clean safety keeps respotted_black and passes turn back to Player 1
  const blackOnTable: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 6.5, vx: 0, vz: 0 },
    { id: 'black', x: 0, y: BALL_RADIUS, z: -8.1, vx: 0, vz: 0 },
  ];
  const safeRes = applyShotToMatchState(
    tieShot.nextMatch,
    { firstContactBallId: 'black', pocketedIds: [], cueScratched: false },
    blackOnTable,
  );
  assert.equal(safeRes.nextMatch.frame.phase, 'respotted_black');
  assert.equal(safeRes.nextMatch.activePlayerIndex, 0);

  // Player 1 pots black -> wins frame via respotted_black!
  const winRes = applyShotToMatchState(
    safeRes.nextMatch,
    { firstContactBallId: 'black', pocketedIds: ['black'], cueScratched: false },
    cueOnly,
  );
  assert.equal(winRes.nextMatch.frame.phase, 'frame_over');
  assert.equal(winRes.nextMatch.frameWinnerIndex, 0);
  assert.equal(winRes.nextMatch.frameEndReason, 'respotted_black');
  assert.equal(winRes.nextMatch.players[0].framesWon, 1);
  assert.equal(winRes.nextMatch.players[0].score, 57);

  // Also test shot-clock timeout during respotted_black immediately ends frame in opponent favor
  const timeoutRes = applyShotTimeoutToMatchState(tieShot.nextMatch);
  assert.equal(timeoutRes.penaltyPoints, 7);
  assert.equal(timeoutRes.nextMatch.frame.phase, 'frame_over');
  assert.equal(timeoutRes.nextMatch.frameWinnerIndex, 0);
  assert.equal(timeoutRes.nextMatch.frameEndReason, 'respotted_black');
  assert.equal(timeoutRes.nextMatch.players[0].score, 57);
});

test('final black foul (WPBSA 3.4(a)): non-tied score ends frame and leader wins', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2, bestOf: 3 });

  // Case 1: Offender (P1) leads 50-40, scratches -> P2 gets +7 (50-47), P1 still wins frame
  let match = createInitialMatchState(cfg);
  match.frame.phase = 'clearing';
  match.frame.target = 'black';
  match.frame.redsRemaining = 0;
  match.players[0].score = 50;
  match.players[1].score = 40;

  const onlyBlackLeft: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 6, vx: 0, vz: 0, pocketedId: 'top-left' },
    { id: 'black', x: 0, y: BALL_RADIUS, z: -8.184, vx: 0, vz: 0 },
  ];

  const resLead = applyShotToMatchState(
    match,
    { firstContactBallId: 'black', pocketedIds: ['cue'], cueScratched: true },
    onlyBlackLeft,
  );
  assert.equal(resLead.isFoul, true);
  assert.equal(resLead.penaltyPoints, 7);
  assert.equal(resLead.penaltyRecipientIndex, 1);
  assert.equal(resLead.enteredRespottedBlack, false);
  assert.deepEqual(resLead.coloursToRespot, []);
  assert.equal(resLead.nextMatch.frame.phase, 'frame_over');
  assert.equal(resLead.nextMatch.frame.target, 'none');
  assert.equal(resLead.nextMatch.lastTurnReason, 'frame_over');
  assert.equal(resLead.nextMatch.pendingFoulDecision, null);
  assert.equal(resLead.nextMatch.players[0].score, 50);
  assert.equal(resLead.nextMatch.players[1].score, 47);
  assert.equal(resLead.nextMatch.frameWinnerIndex, 0);
  assert.equal(resLead.nextMatch.players[0].framesWon, 1);

  // Case 2: Offender (P1) leads 45-40, misses black -> P2 gets +7 (45-47), P2 wins frame
  let match2 = createInitialMatchState(cfg);
  match2.frame.phase = 'clearing';
  match2.frame.target = 'black';
  match2.frame.redsRemaining = 0;
  match2.players[0].score = 45;
  match2.players[1].score = 40;

  const resFlip = applyShotToMatchState(
    match2,
    { firstContactBallId: null, pocketedIds: [], cueScratched: false },
    [
      { id: 'cue', x: 0, y: BALL_RADIUS, z: 6, vx: 0, vz: 0 },
      { id: 'black', x: 0, y: BALL_RADIUS, z: -8.184, vx: 0, vz: 0 },
    ],
  );
  assert.equal(resFlip.isFoul, true);
  assert.equal(resFlip.enteredRespottedBlack, false);
  assert.equal(resFlip.nextMatch.frame.phase, 'frame_over');
  assert.equal(resFlip.nextMatch.pendingFoulDecision, null);
  assert.equal(resFlip.nextMatch.players[0].score, 45);
  assert.equal(resFlip.nextMatch.players[1].score, 47);
  assert.equal(resFlip.nextMatch.frameWinnerIndex, 1);
  assert.equal(resFlip.nextMatch.players[1].framesWon, 1);
});

test('final black foul (WPBSA 3.4(a)): +7 penalty tying scores enters respotted_black instead of ending frame', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2, bestOf: 3 });
  let match = createInitialMatchState(cfg);
  match.frame.phase = 'clearing';
  match.frame.target = 'black';
  match.frame.redsRemaining = 0;
  // P1 leads 50-43; P1 fouls on final black -> +7 to P2 -> 50-50 tie -> Re-spotted Black!
  match.players[0].score = 50;
  match.players[1].score = 43;

  const blackOnTable: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 6, vx: 0, vz: 0, pocketedId: 'bottom-left' },
    { id: 'black', x: 0, y: BALL_RADIUS, z: -8.184, vx: 0, vz: 0 },
  ];

  const tieFoul = applyShotToMatchState(
    match,
    { firstContactBallId: 'black', pocketedIds: ['cue'], cueScratched: true },
    blackOnTable,
  );
  assert.equal(tieFoul.isFoul, true);
  assert.equal(tieFoul.penaltyPoints, 7);
  assert.equal(tieFoul.enteredRespottedBlack, true);
  assert.deepEqual(tieFoul.coloursToRespot, ['black']);
  assert.equal(tieFoul.nextMatch.frame.phase, 'respotted_black');
  assert.equal(tieFoul.nextMatch.frame.target, 'black');
  assert.equal(tieFoul.nextMatch.frameWinnerIndex, null);
  assert.equal(tieFoul.nextMatch.pendingFoulDecision, null);
  assert.equal(tieFoul.nextMatch.players[0].score, 50);
  assert.equal(tieFoul.nextMatch.players[1].score, 50);
  assert.equal(tieFoul.nextMatch.players[0].framesWon, 0);
  assert.equal(tieFoul.nextMatch.players[1].framesWon, 0);
  assert.equal(tieFoul.nextMatch.lastTurnReason, 'foul');
});

test('clearing foul with yellow pocketed detects snooker after respot (blocked on spot)', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2 });
  let match = createInitialMatchState(cfg);
  match.frame.phase = 'clearing';
  match.frame.target = 'yellow';
  match.frame.redsRemaining = 0;

  // Yellow spot is (1.642, 5.87); pink sits directly between cue (1.642, 0) and yellow's spot.
  const ballsAfterShot: PhysicsBall[] = [
    { id: 'cue', x: 1.642, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'pink', x: 1.642, y: BALL_RADIUS, z: 3, vx: 0, vz: 0 },
    { id: 'yellow', x: 4.5, y: -0.5, z: 9.2, vx: 0, vz: 0, pocketedId: 'bottom-right' },
    { id: 'black', x: -3.0, y: BALL_RADIUS, z: -8, vx: 0, vz: 0 },
  ];

  const res = applyShotToMatchState(
    match,
    { firstContactBallId: 'pink', pocketedIds: ['yellow'], cueScratched: false },
    ballsAfterShot,
  );

  assert.equal(res.isFoul, true);
  assert.deepEqual(res.coloursToRespot, ['yellow']);
  assert.ok(res.nextMatch.pendingFoulDecision);
  assert.equal(res.nextMatch.pendingFoulDecision.snookeredOnTarget, true);
  // Original balls array must not be mutated
  assert.equal(ballsAfterShot[2].pocketedId, 'bottom-right');
  assert.equal(ballsAfterShot[2].y, -0.5);

  const playSelf = resolveFoulOption(res.nextMatch, 'play_self');
  assert.equal(playSelf.frame.freeBallActive, true);
  const putBack = resolveFoulOption(res.nextMatch, 'put_back');
  assert.equal(putBack.frame.freeBallActive, false);
});

test('clearing foul with yellow pocketed returns snookeredOnTarget = false when spot is open after respot', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2 });
  let match = createInitialMatchState(cfg);
  match.frame.phase = 'clearing';
  match.frame.target = 'yellow';
  match.frame.redsRemaining = 0;

  // Pink is far to the side, leaving clear straight-line view from cue to yellow's spot (1.642, 5.87).
  const ballsAfterShot: PhysicsBall[] = [
    { id: 'cue', x: 1.642, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'pink', x: -2.5, y: BALL_RADIUS, z: 3, vx: 0, vz: 0 },
    { id: 'yellow', x: 4.5, y: -0.5, z: 9.2, vx: 0, vz: 0, pocketedId: 'bottom-right' },
    { id: 'black', x: -3.0, y: BALL_RADIUS, z: -8, vx: 0, vz: 0 },
  ];

  const res = applyShotToMatchState(
    match,
    { firstContactBallId: 'pink', pocketedIds: ['yellow'], cueScratched: false },
    ballsAfterShot,
  );

  assert.equal(res.isFoul, true);
  assert.deepEqual(res.coloursToRespot, ['yellow']);
  assert.ok(res.nextMatch.pendingFoulDecision);
  assert.equal(res.nextMatch.pendingFoulDecision.snookeredOnTarget, false);
  assert.equal(ballsAfterShot[2].pocketedId, 'bottom-right');
});

test('normal foul without any pocketed colour preserves exact behaviour', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2 });
  const match = createInitialMatchState(cfg);
  const ballsAfterShot: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'red_1', x: 2, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'blue', x: 0, y: BALL_RADIUS, z: 3, vx: 0, vz: 0 },
  ];

  const res = applyShotToMatchState(
    match,
    { firstContactBallId: 'blue', pocketedIds: [], cueScratched: false },
    ballsAfterShot,
  );

  assert.equal(res.isFoul, true);
  assert.deepEqual(res.coloursToRespot, []);
  assert.equal(res.penaltyPoints, 5);
  assert.equal(res.turnChanged, true);
  assert.equal(res.nextMatch.activePlayerIndex, 1);
  assert.equal(res.nextMatch.players[1].score, 5);
  assert.equal(res.nextMatch.pendingFoulDecision?.snookeredOnTarget, false);
  assert.equal(res.nextMatch.frame.freeBallActive, false);
});

test('cue scratch foul never grants Free Ball even if target would be blocked on yellow spot', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2 });
  const match = createInitialMatchState(cfg);
  match.frame.phase = 'clearing';
  match.frame.target = 'yellow';
  match.frame.redsRemaining = 0;

  const ballsAfterShot: PhysicsBall[] = [
    { id: 'cue', x: 1.642, y: -0.5, z: 0, vx: 0, vz: 0, pocketedId: 'top-left' },
    { id: 'pink', x: 1.642, y: BALL_RADIUS, z: 3, vx: 0, vz: 0 },
    { id: 'yellow', x: 4.5, y: -0.5, z: 9.2, vx: 0, vz: 0, pocketedId: 'bottom-right' },
  ];

  const res = applyShotToMatchState(
    match,
    { firstContactBallId: 'pink', pocketedIds: ['cue', 'yellow'], cueScratched: true },
    ballsAfterShot,
  );

  assert.equal(res.isFoul, true);
  assert.equal(res.nextMatch.pendingFoulDecision?.cueScratched, true);
  assert.equal(res.nextMatch.pendingFoulDecision?.snookeredOnTarget, false);
  assert.equal(resolveFoulOption(res.nextMatch, 'play_self').frame.freeBallActive, false);
});

test('Foul & a Miss (a): foul where cue ball hits no ball sets isMissEligible = true', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2 });
  const match = createInitialMatchState(cfg);
  const ballsAfterShot: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'pink', x: 0, y: BALL_RADIUS, z: 1, vx: 0, vz: 0 },
    { id: 'red_1', x: 0, y: BALL_RADIUS, z: 2, vx: 0, vz: 0 },
  ];

  const res = applyShotToMatchState(
    match,
    { firstContactBallId: null, pocketedIds: [], cueScratched: false },
    ballsAfterShot,
  );

  assert.equal(res.isFoul, true);
  assert.ok(res.nextMatch.pendingFoulDecision);
  assert.equal(res.nextMatch.pendingFoulDecision.isMissEligible, true);
});

test('Foul & a Miss (b): foul after hitting wrong ball sets isMissEligible = false', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2 });
  const match = createInitialMatchState(cfg);
  const ballsAfterShot: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'red_1', x: 2, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'blue', x: 0, y: BALL_RADIUS, z: 3, vx: 0, vz: 0 },
  ];

  const res = applyShotToMatchState(
    match,
    { firstContactBallId: 'blue', pocketedIds: [], cueScratched: false },
    ballsAfterShot,
  );

  assert.equal(res.isFoul, true);
  assert.ok(res.nextMatch.pendingFoulDecision);
  assert.equal(res.nextMatch.pendingFoulDecision.isMissEligible, false);
});

test('Foul & a Miss (c): cue scratch after hitting a ball sets isMissEligible = false', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2 });
  const match = createInitialMatchState(cfg);
  const ballsAfterShot: PhysicsBall[] = [
    { id: 'cue', x: 4.5, y: -0.5, z: 9.2, vx: 0, vz: 0, pocketedId: 'bottom-right' },
    { id: 'red_1', x: 2, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
  ];

  const res = applyShotToMatchState(
    match,
    { firstContactBallId: 'red_1', pocketedIds: ['cue'], cueScratched: true },
    ballsAfterShot,
  );

  assert.equal(res.isFoul, true);
  assert.ok(res.nextMatch.pendingFoulDecision);
  assert.equal(res.nextMatch.pendingFoulDecision.cueScratched, true);
  assert.equal(res.nextMatch.pendingFoulDecision.isMissEligible, false);
});

test('Foul & a Miss (d): miss_replace when eligible returns turn to offender, keeps foul points, clears freeBallActive & pendingFoulDecision', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2 });
  const match = createInitialMatchState(cfg);
  const ballsAfterShot: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'pink', x: 0, y: BALL_RADIUS, z: 1, vx: 0, vz: 0 },
    { id: 'red_1', x: 0, y: BALL_RADIUS, z: 2, vx: 0, vz: 0 },
  ];

  const foulRes = applyShotToMatchState(
    match,
    { firstContactBallId: null, pocketedIds: [], cueScratched: false },
    ballsAfterShot,
  );
  assert.equal(foulRes.nextMatch.players[0].score, 0);
  assert.equal(foulRes.nextMatch.players[1].score, 4);
  assert.equal(foulRes.nextMatch.pendingFoulDecision?.snookeredOnTarget, true);
  assert.equal(foulRes.nextMatch.pendingFoulDecision?.isMissEligible, true);

  const replayed = resolveFoulOption(foulRes.nextMatch, 'miss_replace');
  assert.equal(replayed.activePlayerIndex, 0);
  assert.equal(replayed.frame.freeBallActive, false);
  assert.equal(replayed.players[0].score, 0);
  assert.equal(replayed.players[1].score, 4);
  assert.equal(replayed.pendingFoulDecision, null);
});

test('Foul & a Miss (e): miss_replace when NOT eligible leaves match state unchanged', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2 });
  const match = createInitialMatchState(cfg);
  const ballsAfterShot: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'red_1', x: 2, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'blue', x: 0, y: BALL_RADIUS, z: 3, vx: 0, vz: 0 },
  ];

  const foulRes = applyShotToMatchState(
    match,
    { firstContactBallId: 'blue', pocketedIds: [], cueScratched: false },
    ballsAfterShot,
  );
  assert.equal(foulRes.nextMatch.pendingFoulDecision?.isMissEligible, false);

  const unchanged = resolveFoulOption(foulRes.nextMatch, 'miss_replace');
  assert.deepEqual(unchanged, foulRes.nextMatch);
});

test('Foul & a Miss (f): play_self and put_back preserve existing behaviour on miss-eligible foul', () => {
  const cfg = normalizeMatchConfig({ seatCount: 2 });
  const match = createInitialMatchState(cfg);
  const ballsAfterShot: PhysicsBall[] = [
    { id: 'cue', x: 0, y: BALL_RADIUS, z: 0, vx: 0, vz: 0 },
    { id: 'pink', x: 0, y: BALL_RADIUS, z: 1, vx: 0, vz: 0 },
    { id: 'red_1', x: 0, y: BALL_RADIUS, z: 2, vx: 0, vz: 0 },
  ];

  const foulRes = applyShotToMatchState(
    match,
    { firstContactBallId: null, pocketedIds: [], cueScratched: false },
    ballsAfterShot,
  );

  const playSelf = resolveFoulOption(foulRes.nextMatch, 'play_self');
  assert.equal(playSelf.activePlayerIndex, 1);
  assert.equal(playSelf.frame.freeBallActive, true);
  assert.equal(playSelf.players[1].score, 4);
  assert.equal(playSelf.pendingFoulDecision, null);

  const putBack = resolveFoulOption(foulRes.nextMatch, 'put_back');
  assert.equal(putBack.activePlayerIndex, 0);
  assert.equal(putBack.frame.freeBallActive, false);
  assert.equal(putBack.players[1].score, 4);
  assert.equal(putBack.pendingFoulDecision, null);
});
