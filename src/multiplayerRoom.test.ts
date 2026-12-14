import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canLocalOnlinePlayerAct,
  createPendingStateSyncController,
  createSpectatorShotBuffer,
  extractNewSoundEvents,
  getSpectatorTargetSimTime,
  pushBallTickToBuffer,
  resolveDistinctJoinName,
  resolveFrameAdvanceUiState,
  routeIncomingStateSync,
  sampleInterpolatedBalls,
  shouldRunAuthoritativeShotTimeout,
} from './multiplayerRoom';

test('SpectatorShotBuffer ignores stale shotIds and out-of-order seq numbers', () => {
  const buf = createSpectatorShotBuffer('shot_2', 1000);

  assert.equal(
    pushBallTickToBuffer(
      buf,
      { seq: 1, shotId: 'shot_1', t: 0.03, balls: [] },
      1030,
    ),
    false,
  );
  assert.equal(
    pushBallTickToBuffer(
      buf,
      { seq: 2, shotId: 'shot_2', t: 0.06, balls: [{ id: 'cue', x: 1, y: 0.1476, z: 0, vx: 2, vz: 0, pocketedId: null, pocketStage: 'on_table' }] },
      1060,
    ),
    true,
  );
  // Out-of-order older seq=1 must be dropped
  assert.equal(
    pushBallTickToBuffer(
      buf,
      { seq: 1, shotId: 'shot_2', t: 0.03, balls: [] },
      1070,
    ),
    false,
  );
  assert.equal(buf.ticks.length, 1);
});

test('sampleInterpolatedBalls interpolates between ticks and caps extrapolation at 100ms', () => {
  const buf = createSpectatorShotBuffer('shot_1', 1000);
  pushBallTickToBuffer(
    buf,
    {
      seq: 1,
      shotId: 'shot_1',
      t: 0,
      balls: [{ id: 'cue', x: 0, y: 0.1476, z: 0, vx: 10, vz: 0, pocketedId: null, pocketStage: 'on_table' }],
    },
    1000,
  );
  pushBallTickToBuffer(
    buf,
    {
      seq: 2,
      shotId: 'shot_1',
      t: 0.1,
      balls: [{ id: 'cue', x: 1.0, y: 0.1476, z: 0, vx: 10, vz: 0, pocketedId: null, pocketStage: 'on_table' }],
    },
    1100,
  );

  // At nowMs = 1130 with 80ms delay -> targetSimTime = 0.05 -> midpoint x = 0.5
  const mid = sampleInterpolatedBalls(buf, 1130, 80, 100);
  assert.ok(mid);
  assert.ok(Math.abs(mid.get('cue')!.x - 0.5) < 1e-6);

  // At nowMs = 1380 with 80ms delay -> targetSimTime = 0.30 (200ms past latest 0.10)
  // Extrapolation must cap at 100ms (0.1s * 10 = +1.0 => x = 2.0, not 3.0)
  const ext = sampleInterpolatedBalls(buf, 1380, 80, 100);
  assert.ok(ext);
  assert.ok(Math.abs(ext.get('cue')!.x - 2.0) < 1e-6);
});

test('extractNewSoundEvents deduplicates repeated sound events by seq', () => {
  const buf = createSpectatorShotBuffer('shot_1', 1000);
  const ev1 = { seq: 1, shotId: 'shot_1', type: 'hit' as const, ballIds: ['cue', 'red_1'], intensity: 4, t: 0.1 };
  const ev2 = { seq: 2, shotId: 'shot_1', type: 'pot' as const, ballIds: ['red_1'], intensity: 1, t: 0.4 };

  const batch1 = extractNewSoundEvents(buf, [ev2, ev1]);
  assert.deepEqual(batch1.map((e) => e.seq), [1, 2]);

  // Repeated events attached to subsequent ticks must be deduplicated
  const batch2 = extractNewSoundEvents(buf, [ev1, ev2]);
  assert.equal(batch2.length, 0);
});

test('repeated final tick with identical seq deduplicates when 1st arrives and recovers when 1st is lost', () => {
  const finalPacket = {
    seq: 12,
    shotId: 'shot_9',
    t: 1.25,
    final: true,
    balls: [{ id: 'cue', x: 0.4, y: 0.1476, z: 2.1, vx: 0, vz: 0, pocketedId: null, pocketStage: 'on_table' }],
  };

  // Case A: 1st final tick arrives -> 2nd and 3rd identical repeats are ignored
  const bufA = createSpectatorShotBuffer('shot_9', 2000);
  assert.equal(pushBallTickToBuffer(bufA, finalPacket, 2100), true);
  assert.equal(bufA.finalReceived, true);
  assert.equal(pushBallTickToBuffer(bufA, finalPacket, 2140), false);
  assert.equal(pushBallTickToBuffer(bufA, finalPacket, 2180), false);
  assert.equal(bufA.ticks.length, 1);

  // Case B: 1st final tick is lost -> 2nd identical repeat is accepted cleanly
  const bufB = createSpectatorShotBuffer('shot_9', 2000);
  assert.equal(pushBallTickToBuffer(bufB, { ...finalPacket, seq: 11, t: 1.2, final: false }, 2050), true);
  assert.equal(bufB.finalReceived, false);
  // (1st final tick dropped by network) -> 2nd final tick arrives
  assert.equal(pushBallTickToBuffer(bufB, finalPacket, 2140), true);
  assert.equal(bufB.finalReceived, true);
  // 3rd repeat is ignored
  assert.equal(pushBallTickToBuffer(bufB, finalPacket, 2180), false);
  assert.equal(bufB.ticks.length, 2);
});

test('PendingStateSyncController flushes frozen snapshot on new shot and discards only on cleanup', async () => {
  const sent: Array<{ shotId: string; snapshot: { score: number } }> = [];
  const ctrl = createPendingStateSyncController<{ score: number }>((shotId, snapshot) => {
    sent.push({ shotId, snapshot });
  });

  ctrl.schedule('shot_A', { score: 12 }, 40);
  assert.equal(ctrl.hasPending(), true);

  // Starting a new shot flushes shot_A immediately with its frozen snapshot
  assert.equal(ctrl.flush(), true);
  assert.equal(ctrl.hasPending(), false);
  assert.deepEqual(sent, [{ shotId: 'shot_A', snapshot: { score: 12 } }]);

  // Waiting past original delay must not double-send
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(sent.length, 1);

  // Leaving the room (cleanupOnlineSession) discards without sending
  ctrl.schedule('shot_B', { score: 25 }, 30);
  assert.equal(ctrl.hasPending(), true);
  ctrl.discard();
  assert.equal(ctrl.hasPending(), false);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(sent.length, 1);
});

test('routeIncomingStateSync queues current shot during spectator rolling and drops stale overlapping shots', () => {
  // Spectator still finishing shot_A when state_sync(shot_A) arrives -> must queue, not drop
  assert.equal(
    routeIncomingStateSync(
      {
        playPhase: 'rolling',
        shotRole: 'spectator',
        shotRoleShotId: 'shot_A',
        olderShotIds: new Set(),
      },
      'shot_A',
    ),
    'queue_pending',
  );

  // Spectator already on shot_B when late state_sync(shot_A) arrives -> must drop
  assert.equal(
    routeIncomingStateSync(
      {
        playPhase: 'rolling',
        shotRole: 'spectator',
        shotRoleShotId: 'shot_B',
        olderShotIds: new Set(['shot_A']),
      },
      'shot_A',
    ),
    'drop',
  );

  // Shooter already on shot_B when late state_sync(shot_A) arrives -> must drop
  assert.equal(
    routeIncomingStateSync(
      {
        playPhase: 'shooting',
        shotRole: 'shooter',
        shotRoleShotId: 'shot_B',
        olderShotIds: new Set(['shot_A']),
      },
      'shot_A',
    ),
    'drop',
  );

  // Spectator already exited rolling after shot_A -> state_sync(shot_A) applies immediately
  assert.equal(
    routeIncomingStateSync(
      {
        playPhase: 'aiming',
        shotRole: null,
        shotRoleShotId: '',
        olderShotIds: new Set(),
      },
      'shot_A',
    ),
    'apply_now',
  );

  // Late state_sync(shot_A) arriving after shot_B started/completed -> must drop
  assert.equal(
    routeIncomingStateSync(
      {
        playPhase: 'aiming',
        shotRole: null,
        shotRoleShotId: '',
        olderShotIds: new Set(['shot_A']),
      },
      'shot_A',
    ),
    'drop',
  );
});

test('clock anchor clamps jitter spikes to 15ms per tick and tracks slow-mo smoothly', () => {
  const buf = createSpectatorShotBuffer('shot_jitter', 1000);
  // First tick at t=0.05s, recvMs=1050 -> baseLocalMs = 1000
  assert.equal(
    pushBallTickToBuffer(buf, { seq: 1, shotId: 'shot_jitter', t: 0.05, balls: [] }, 1050),
    true,
  );
  assert.equal(buf.baseLocalMs, 1000);

  // Jitter spike: +100ms late packet (t=0.10s, recvMs=1200 -> candidate=1100), clamped to +15ms
  assert.equal(
    pushBallTickToBuffer(buf, { seq: 2, shotId: 'shot_jitter', t: 0.1, balls: [] }, 1200),
    true,
  );
  assert.equal(buf.baseLocalMs, 1015);

  // Slow-mo progression (0.76x) from clean baseline: 50ms wall time -> 38ms sim time
  const slowBuf = createSpectatorShotBuffer('shot_slowmo', 1000);
  pushBallTickToBuffer(slowBuf, { seq: 1, shotId: 'shot_slowmo', t: 0.05, balls: [] }, 1050);
  pushBallTickToBuffer(slowBuf, { seq: 2, shotId: 'shot_slowmo', t: 0.088, balls: [] }, 1100);
  const targetT = getSpectatorTargetSimTime(slowBuf, 1100, 80);
  assert.ok(targetT !== null && targetT <= 0.088);
});

test('sampleInterpolatedBalls preserves spin and pocket metadata from tickB', () => {
  const buf = createSpectatorShotBuffer('shot_meta', 1000);
  pushBallTickToBuffer(
    buf,
    {
      seq: 1,
      shotId: 'shot_meta',
      t: 0.0,
      balls: [
        {
          id: 'cue',
          x: 0,
          y: 0.1476,
          z: 0,
          vx: 1,
          vz: 0,
          pocketedId: null,
          pocketStage: 'on_table',
          spinVx: 0.2,
          spinVz: 0.1,
          spinSide: 0.5,
        },
      ],
    },
    1000,
  );
  pushBallTickToBuffer(
    buf,
    {
      seq: 2,
      shotId: 'shot_meta',
      t: 0.1,
      balls: [
        {
          id: 'cue',
          x: 0.1,
          y: 0.1476,
          z: 0,
          vx: 0.8,
          vz: 0,
          pocketedId: 'corner_tl',
          pocketStage: 'drop',
          spinVx: 0.15,
          spinVz: 0.05,
          spinSide: 0.4,
          pocketSlot: 2,
          pocketEntryX: -4.9,
          pocketEntryZ: -9.9,
          pocketEntrySpeed: 0.9,
        },
      ],
    },
    1100,
  );

  // Sample at nowMs=1130 -> targetSimTime = (1130 - 80 - 1000)/1000 = 0.05s (midpoint)
  const sampled = sampleInterpolatedBalls(buf, 1130, 80, 100);
  const cue = sampled?.get('cue');
  assert.ok(cue);
  assert.equal(cue.pocketStage, 'drop');
  assert.equal(cue.pocketSlot, 2);
  assert.equal(cue.pocketEntrySpeed, 0.9);
  assert.equal(cue.spinSide, 0.4);
});

test('resolveFrameAdvanceUiState grants Next Frame exclusively to winner in online mode', () => {
  // Offline: always allowed
  assert.deepEqual(
    resolveFrameAdvanceUiState({
      isOnline: false,
      mySlotIndex: 1,
      winnerIndex: 0,
      isMatchDone: false,
      winnerName: 'เสือ',
    }),
    {
      canAdvance: true,
      buttonText: 'เล่นเฟรมถัดไป',
      waitingMessage: null,
    },
  );

  // Online winner (frame over)
  assert.deepEqual(
    resolveFrameAdvanceUiState({
      isOnline: true,
      mySlotIndex: 0,
      winnerIndex: 0,
      isMatchDone: false,
      winnerName: 'เสือ',
    }),
    {
      canAdvance: true,
      buttonText: 'เล่นเฟรมถัดไป',
      waitingMessage: null,
    },
  );

  // Online non-winner (frame over)
  assert.deepEqual(
    resolveFrameAdvanceUiState({
      isOnline: true,
      mySlotIndex: 1,
      winnerIndex: 0,
      isMatchDone: false,
      winnerName: 'เสือ',
    }),
    {
      canAdvance: false,
      buttonText: 'เล่นเฟรมถัดไป',
      waitingMessage: 'รอ เสือ กดเล่นเฟรมถัดไป...',
    },
  );

  // Online non-winner (match over + blank winner fallback)
  assert.deepEqual(
    resolveFrameAdvanceUiState({
      isOnline: true,
      mySlotIndex: 1,
      winnerIndex: 0,
      isMatchDone: true,
      winnerName: '   ',
    }),
    {
      canAdvance: false,
      buttonText: 'แข่งแมตช์ใหม่อีกครั้ง',
      waitingMessage: 'รอ ผู้ชนะ กดเริ่มแมตช์ใหม่...',
    },
  );
});

test('canLocalOnlinePlayerAct blocks non-active slots, awaitingStateSync, and active shotRole', () => {
  assert.equal(
    canLocalOnlinePlayerAct({
      isOnline: false,
      mySlotIndex: 1,
      activePlayerIndex: 0,
      awaitingStateSync: true,
      shotRole: 'spectator',
    }),
    true,
  );

  // Blocked while awaiting authoritative state_sync even if turn appears to match
  assert.equal(
    canLocalOnlinePlayerAct({
      isOnline: true,
      mySlotIndex: 0,
      activePlayerIndex: 0,
      awaitingStateSync: true,
      shotRole: null,
    }),
    false,
  );

  // Blocked while a shot animation/role is active
  assert.equal(
    canLocalOnlinePlayerAct({
      isOnline: true,
      mySlotIndex: 0,
      activePlayerIndex: 0,
      awaitingStateSync: false,
      shotRole: 'shooter',
    }),
    false,
  );

  // Blocked when it is another player's turn
  assert.equal(
    canLocalOnlinePlayerAct({
      isOnline: true,
      mySlotIndex: 1,
      activePlayerIndex: 0,
      awaitingStateSync: false,
      shotRole: null,
    }),
    false,
  );

  // Allowed only when local slot matches activePlayerIndex, not awaiting sync, and no shotRole
  assert.equal(
    canLocalOnlinePlayerAct({
      isOnline: true,
      mySlotIndex: 1,
      activePlayerIndex: 1,
      awaitingStateSync: false,
      shotRole: null,
    }),
    true,
  );
});

test('shouldRunAuthoritativeShotTimeout only lets active local shooter time out in online mode', () => {
  assert.equal(
    shouldRunAuthoritativeShotTimeout({
      isOnline: true,
      mySlotIndex: 0,
      activePlayerIndex: 1,
      awaitingStateSync: false,
      shotRole: null,
    }),
    false,
  );

  assert.equal(
    shouldRunAuthoritativeShotTimeout({
      isOnline: true,
      mySlotIndex: 0,
      activePlayerIndex: 0,
      awaitingStateSync: true,
      shotRole: null,
    }),
    false,
  );

  assert.equal(
    shouldRunAuthoritativeShotTimeout({
      isOnline: true,
      mySlotIndex: 0,
      activePlayerIndex: 0,
      awaitingStateSync: false,
      shotRole: null,
    }),
    true,
  );
});

test('resolveDistinctJoinName prevents duplicate Player 1 / Thai default and custom names on room join', () => {
  assert.equal(resolveDistinctJoinName('Player 1', 1, ['Player 1']), 'Player 2');
  assert.equal(resolveDistinctJoinName('Player 1', 2, ['Player 1', 'Player 2']), 'Player 3');
  assert.equal(resolveDistinctJoinName('ผู้เล่น 1', 1, ['ผู้เล่น 1']), 'ผู้เล่น 2');
  assert.equal(resolveDistinctJoinName('   ', 1, ['ผู้เล่น 1']), 'ผู้เล่น 2');
  assert.equal(resolveDistinctJoinName('เสือ', 1, ['Player 1']), 'เสือ');
  assert.equal(resolveDistinctJoinName('เสือ', 1, ['เสือ']), 'เสือ (2)');
});



