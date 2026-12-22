import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldOpenFrameSummary,
  resolvePostShotBreakAction,
} from './frameFlow';
import {
  createInitialMatchState,
  createDefaultMatchConfig,
  createVsAiMatchConfig,
  applyShotToMatchState,
  applyConcedeFrame,
  applyShotTimeoutToMatchState,
  type SnookerMatchState,
} from './playerSystem';
import {
  createEmptyCareerStats,
  recordCompletedFrameStats,
  recordFinishedBreak,
  recordLiveBreakPeak,
} from './careerStats';

function makeMatch(opts: {
  playerCount?: 1 | 2;
  vsAi?: boolean;
  phase: SnookerMatchState['frame']['phase'];
  target: SnookerMatchState['frame']['target'];
  redsRemaining?: number;
  scoreA?: number;
  scoreB?: number;
  breakA?: number;
  highBreakA?: number;
}): SnookerMatchState {
  const baseCfg = createDefaultMatchConfig();
  const cfg =
    opts.playerCount === 1
      ? {
          ...baseCfg,
          seatCount: 1 as const,
          bestOf: 3 as const,
        }
      : opts.vsAi
        ? createVsAiMatchConfig(baseCfg, 'medium')
        : baseCfg;
  const m = createInitialMatchState(cfg);
  m.frame.phase = opts.phase;
  m.frame.target = opts.target;
  m.frame.redsRemaining = opts.redsRemaining ?? 0;
  m.players[0].name = 'Player A';
  m.players[0].score = opts.scoreA ?? 0;
  m.players[0].currentBreak = opts.breakA ?? 0;
  m.players[0].highBreak = opts.highBreakA ?? opts.breakA ?? 0;
  if (m.players[1]) {
    m.players[1].name = opts.vsAi ? 'AI' : 'Player B';
    m.players[1].score = opts.scoreB ?? 0;
  }
  m.activePlayerIndex = 0;
  return m;
}

test('shouldOpenFrameSummary decides solely by phaseAfterShot and prevents duplicate open', () => {
  // Legal final black pot ends frame
  assert.equal(shouldOpenFrameSummary('frame_over', 'frame_over', false), true);
  // Final-black foul & respotted-black foul emit eventType='foul' yet phaseAfterShot='frame_over'
  assert.equal(shouldOpenFrameSummary('foul', 'frame_over', false), true);
  // Concede / timeout respotted black
  assert.equal(shouldOpenFrameSummary('frame_over', 'frame_over', false), true);
  // Must NOT re-open when summary modal is already open (idempotency)
  assert.equal(shouldOpenFrameSummary('frame_over', 'frame_over', true), false);
  assert.equal(shouldOpenFrameSummary('foul', 'frame_over', true), false);
  // Must NOT open when frame is still active
  assert.equal(shouldOpenFrameSummary('foul', 'reds_cycle', false), false);
  assert.equal(shouldOpenFrameSummary('foul', 'clearing', false), false);
  assert.equal(shouldOpenFrameSummary('foul', 'respotted_black', false), false);
  assert.equal(shouldOpenFrameSummary('pot', 'respotted_black', false), false);
  assert.equal(shouldOpenFrameSummary('miss', 'clearing', false), false);
  assert.equal(shouldOpenFrameSummary(null, 'reds_cycle', false), false);
  // Safety: if phase is not frame_over, even unexpected eventType='frame_over' does not open
  assert.equal(shouldOpenFrameSummary('frame_over', 'clearing', false), false);
});

test('every frame-ending path opens summary exactly once and increments framesPlayed by 1', () => {
  const simulateSummaryGuard = (
    events: Array<{ evType: 'pot' | 'foul' | 'miss' | 'frame_over' | null; phase: SnookerMatchState['frame']['phase'] }>,
    match: SnookerMatchState,
  ) => {
    let summaryOpen = false;
    let openCalls = 0;
    let frameStatsRecorded = false;
    let stats = createEmptyCareerStats();

    for (const step of events) {
      if (shouldOpenFrameSummary(step.evType, step.phase, summaryOpen)) {
        openCalls += 1;
        summaryOpen = true;
        if (!frameStatsRecorded) {
          frameStatsRecorded = true;
          stats = recordCompletedFrameStats(stats, match, {
            isVsAi: match.players.some((p) => p.role === 'bot'),
            aiDifficulty: 'medium',
          });
        }
      }
    }
    return { openCalls, framesPlayed: stats.framesPlayed };
  };

  // 1) Legal final-black pot (including repeated check simulating no double-open)
  const legalRes = applyShotToMatchState(
    makeMatch({ phase: 'clearing', target: 'black', scoreA: 53, scoreB: 10, breakA: 53 }),
    { firstContactBallId: 'black', touchingOnBallIds: [], pocketedIds: ['black'], cueScratched: false },
    [
      { id: 'cue', x: 0, y: 0.026, z: 0, vx: 0, vz: 0 },
      { id: 'black', x: 0.5, y: 0.026, z: 0, vx: 0, vz: 0, pocketedId: 'p0' },
    ],
  );
  assert.deepEqual(
    simulateSummaryGuard(
      [
        { evType: legalRes.nextMatch.frame.lastEvent?.type ?? null, phase: legalRes.nextMatch.frame.phase },
        { evType: legalRes.nextMatch.frame.lastEvent?.type ?? null, phase: legalRes.nextMatch.frame.phase },
      ],
      legalRes.nextMatch,
    ),
    { openCalls: 1, framesPlayed: 1 },
  );

  // 2) Final-black foul (solo, vs bot, online shooter)
  for (const cfg of [
    { playerCount: 1 as const, vsAi: false },
    { playerCount: 2 as const, vsAi: true },
    { playerCount: 2 as const, vsAi: false },
  ]) {
    const foulRes = applyShotToMatchState(
      makeMatch({ ...cfg, phase: 'clearing', target: 'black', scoreA: 60, scoreB: 10, breakA: 60 }),
      { firstContactBallId: null, touchingOnBallIds: [], pocketedIds: ['cue'], cueScratched: true },
      [
        { id: 'cue', x: 0, y: 0.026, z: 0, vx: 0, vz: 0, pocketedId: 'p0' },
        { id: 'black', x: 0.5, y: 0.026, z: 0, vx: 0, vz: 0 },
      ],
    );
    assert.equal(foulRes.nextMatch.frame.lastEvent?.type, 'foul');
    assert.equal(foulRes.nextMatch.frame.phase, 'frame_over');
    assert.deepEqual(
      simulateSummaryGuard(
        [
          { evType: foulRes.nextMatch.frame.lastEvent?.type ?? null, phase: foulRes.nextMatch.frame.phase },
          { evType: foulRes.nextMatch.frame.lastEvent?.type ?? null, phase: foulRes.nextMatch.frame.phase },
        ],
        foulRes.nextMatch,
      ),
      { openCalls: 1, framesPlayed: 1 },
    );
  }

  // 3) Foul during respotted_black
  const rbFoulRes = applyShotToMatchState(
    makeMatch({ phase: 'respotted_black', target: 'black', scoreA: 60, scoreB: 60, breakA: 0 }),
    { firstContactBallId: null, touchingOnBallIds: [], pocketedIds: ['cue'], cueScratched: true },
    [
      { id: 'cue', x: 0, y: 0.026, z: 0, vx: 0, vz: 0, pocketedId: 'p0' },
      { id: 'black', x: 0.5, y: 0.026, z: 0, vx: 0, vz: 0 },
    ],
  );
  assert.equal(rbFoulRes.nextMatch.frame.lastEvent?.type, 'foul');
  assert.equal(rbFoulRes.nextMatch.frame.phase, 'frame_over');
  assert.deepEqual(
    simulateSummaryGuard(
      [{ evType: rbFoulRes.nextMatch.frame.lastEvent?.type ?? null, phase: rbFoulRes.nextMatch.frame.phase }],
      rbFoulRes.nextMatch,
    ),
    { openCalls: 1, framesPlayed: 1 },
  );

  // 4) Concede frame
  const concedeRes = applyConcedeFrame(
    makeMatch({ phase: 'clearing', target: 'pink', scoreA: 10, scoreB: 80 }),
  );
  assert.deepEqual(
    simulateSummaryGuard(
      [{ evType: concedeRes.nextMatch.frame.lastEvent?.type ?? null, phase: concedeRes.nextMatch.frame.phase }],
      concedeRes.nextMatch,
    ),
    { openCalls: 1, framesPlayed: 1 },
  );

  // 5) Timeout during respotted_black
  const timeoutRes = applyShotTimeoutToMatchState(
    makeMatch({ phase: 'respotted_black', target: 'black', scoreA: 60, scoreB: 60 }),
  );
  assert.deepEqual(
    simulateSummaryGuard(
      [{ evType: timeoutRes.nextMatch.frame.lastEvent?.type ?? null, phase: timeoutRes.nextMatch.frame.phase }],
      timeoutRes.nextMatch,
    ),
    { openCalls: 1, framesPlayed: 1 },
  );
});

test('resolvePostShotBreakAction records tying respotted-black pot break without affecting other outcomes', () => {
  // Tying final-black pot 53 -> 60 (enters respotted_black) must record finished break 60
  const tie50 = resolvePostShotBreakAction({
    eventType: 'pot',
    preShotBreak: 53,
    postShotBreak: 0,
    shotPoints: 7,
    enteredRespottedBlackNow: true,
  });
  assert.deepEqual(tie50, {
    action: 'record_finished',
    breakPoints: 60,
    allowNewRecordToast: true,
  });

  // Century tying pot 93 -> 100
  const tie100 = resolvePostShotBreakAction({
    eventType: 'pot',
    preShotBreak: 93,
    postShotBreak: 0,
    shotPoints: 7,
    enteredRespottedBlackNow: true,
  });
  let stats = recordLiveBreakPeak(createEmptyCareerStats(), 'Player A', 93).nextStats;
  stats = recordFinishedBreak(stats, 'Player A', tie100.breakPoints);
  assert.equal(stats.breaks50Plus, 1);
  assert.equal(stats.breaks100Plus, 1);
  assert.equal(stats.allTimeHighBreak, 100);

  // Sub-50 tying pot 30 -> 37 (even if earlier break in same frame was higher)
  const tie37 = resolvePostShotBreakAction({
    eventType: 'pot',
    preShotBreak: 30,
    postShotBreak: 0,
    shotPoints: 7,
    enteredRespottedBlackNow: true,
  });
  assert.deepEqual(tie37, {
    action: 'record_live_peak',
    breakPoints: 37,
    allowNewRecordToast: true,
  });

  // Tying final-black FOUL after break 60 still uses preShotBreak=60 (not double-counted)
  assert.deepEqual(
    resolvePostShotBreakAction({
      eventType: 'foul',
      preShotBreak: 60,
      postShotBreak: 0,
      shotPoints: 0,
      enteredRespottedBlackNow: true,
    }),
    {
      action: 'record_finished',
      breakPoints: 60,
      allowNewRecordToast: false,
    },
  );

  // Normal pot / miss / foul / frame_over keep exact existing behavior
  assert.deepEqual(
    resolvePostShotBreakAction({
      eventType: 'pot',
      preShotBreak: 20,
      postShotBreak: 27,
      shotPoints: 7,
      enteredRespottedBlackNow: false,
    }),
    { action: 'record_live_peak', breakPoints: 27, allowNewRecordToast: true },
  );
  assert.deepEqual(
    resolvePostShotBreakAction({
      eventType: 'miss',
      preShotBreak: 55,
      postShotBreak: 0,
      shotPoints: 0,
      enteredRespottedBlackNow: false,
    }),
    { action: 'record_finished', breakPoints: 55, allowNewRecordToast: false },
  );
  assert.deepEqual(
    resolvePostShotBreakAction({
      eventType: 'frame_over',
      preShotBreak: 53,
      postShotBreak: 60,
      shotPoints: 7,
      enteredRespottedBlackNow: false,
    }),
    { action: 'none', breakPoints: 0, allowNewRecordToast: false },
  );
});
