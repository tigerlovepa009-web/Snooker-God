import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import {
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
  GENERIC_LOGIN_ERROR,
  createRateLimiter,
  hashPassword,
  runDummyPasswordCheck,
  timingSafeEqualHex,
  validateRegistration,
  verifyPassword,
} from './authSecurity';
import { createAuthHandlers, type AuthSupabaseLike } from '../server';

interface MockResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
  status: (code: number) => MockResponse;
  set: (name: string, value: string) => MockResponse;
  json: (payload: Record<string, unknown>) => MockResponse;
}

function createMockResponse(): MockResponse {
  const res: MockResponse = {
    statusCode: 200,
    headers: {},
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    set(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
      return this;
    },
    json(payload: Record<string, unknown>) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function createMockRequest(body: Record<string, unknown>, ip = '127.0.0.1'): Request {
  return {
    body,
    ip,
    socket: { remoteAddress: ip },
  } as unknown as Request;
}

function createInMemorySupabase(seedAccounts: Array<Record<string, unknown>> = []): {
  supabase: AuthSupabaseLike;
  rows: Array<Record<string, unknown>>;
} {
  const rows = [...seedAccounts];
  const supabase: AuthSupabaseLike = {
    from() {
      return {
        select() {
          return {
            eq(column: string, value: string) {
              return {
                async maybeSingle() {
                  const found = rows.find((row) => row[column] === value) ?? null;
                  return { data: found as never, error: null };
                },
              };
            },
          };
        },
        async insert(row: Record<string, unknown>) {
          if (rows.some((existing) => existing.user_id === row.user_id)) {
            return { error: { code: '23505', message: 'duplicate key value' } };
          }
          rows.push(row);
          return { error: null };
        },
      };
    },
  };
  return { supabase, rows };
}

test('validateRegistration normalizes uppercase userId and trims displayName', () => {
  const result = validateRegistration({
    name: '  Tong Pro  ',
    userId: '  Tong_99-A  ',
    password: 'StrongPassword123',
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.displayName, 'Tong Pro');
    assert.equal(result.value.userId, 'tong_99-a');
    assert.equal(result.value.password, 'StrongPassword123');
  }
});

test('validateRegistration rejects passwords shorter than 8 or longer than 128 chars', () => {
  const tooShort = validateRegistration({
    name: 'Player One',
    userId: 'player1',
    password: 'a'.repeat(AUTH_PASSWORD_MIN_LENGTH - 1),
  });
  assert.equal(tooShort.ok, false);

  const tooLong = validateRegistration({
    name: 'Player One',
    userId: 'player1',
    password: 'a'.repeat(AUTH_PASSWORD_MAX_LENGTH + 1),
  });
  assert.equal(tooLong.ok, false);

  const minOk = validateRegistration({
    name: 'Player One',
    userId: 'player1',
    password: 'a'.repeat(AUTH_PASSWORD_MIN_LENGTH),
  });
  assert.equal(minOk.ok, true);

  const maxOk = validateRegistration({
    name: 'Player One',
    userId: 'player1',
    password: 'a'.repeat(AUTH_PASSWORD_MAX_LENGTH),
  });
  assert.equal(maxOk.ok, true);
});

test('validateRegistration rejects invalid userId formats, lengths, and reserved names', () => {
  for (const badUserId of ['ab', 'a'.repeat(25), 'bad user', 'user@name', 'ผู้เล่น', 'admin', 'ADMIN', 'root', 'guest']) {
    const res = validateRegistration({
      name: 'Player One',
      userId: badUserId,
      password: 'ValidPassword123',
    });
    assert.equal(res.ok, false, `Expected userId "${badUserId}" to be rejected`);
  }
});

test('validateRegistration rejects invalid displayName values including control characters', () => {
  for (const badName of ['', '   ', 'x'.repeat(25), 'hello\nworld', 'bad\u0000name', 'bad\u007fname']) {
    const res = validateRegistration({
      name: badName,
      userId: 'player1',
      password: 'ValidPassword123',
    });
    assert.equal(res.ok, false, `Expected displayName ${JSON.stringify(badName)} to be rejected`);
  }
});

test('timingSafeEqualHex handles equal, unequal, malformed, and empty values without throwing', () => {
  assert.equal(timingSafeEqualHex('aabbcc', 'aabbcc'), true);
  assert.equal(timingSafeEqualHex('aabbcc', 'aabbcd'), false);
  assert.equal(timingSafeEqualHex('aa', 'aaaa'), false);
  assert.equal(timingSafeEqualHex('abc', 'abc'), false);
  assert.equal(timingSafeEqualHex('zzzz', 'zzzz'), false);
  assert.equal(timingSafeEqualHex('', ''), false);
});

test('verifyPassword matches valid hash, rejects wrong password and malformed hashes without throwing', async () => {
  const hash = await hashPassword('SecretPass!99');
  assert.equal(await verifyPassword('SecretPass!99', hash), true);
  assert.equal(await verifyPassword('WrongPass!99', hash), false);
  assert.equal(await verifyPassword('', hash), false);
  assert.equal(await verifyPassword('SecretPass!99', ''), false);
  assert.equal(await verifyPassword('SecretPass!99', 'not-a-valid-hash'), false);
  assert.equal(await verifyPassword('SecretPass!99', 'salt:short'), false);
  assert.equal(await verifyPassword('SecretPass!99', `salt:${'0'.repeat(126)}`), false);
  assert.equal(await verifyPassword('SecretPass!99', `salt:${'z'.repeat(128)}`), false);
  assert.equal(await verifyPassword('SecretPass!99', 'a:b:c'), false);
  await runDummyPasswordCheck('SecretPass!99');
  await runDummyPasswordCheck('');
});

test('rate limiter locks after 5 failures, unlocks after timeout, resets on success, isolates keys, and cleans up', () => {
  let now = 1_000_000;
  const windowMs = 15 * 60 * 1000;
  const limiter = createRateLimiter({
    maxAttempts: 5,
    windowMs,
    lockoutMs: windowMs,
    now: () => now,
  });

  // Fail 4 times for alice: still allowed.
  for (let i = 0; i < 4; i += 1) {
    const decision = limiter.recordFailure('alice');
    assert.equal(decision.allowed, true);
  }
  assert.equal(limiter.check('alice').allowed, true);

  // 5th failure locks alice.
  const locked = limiter.recordFailure('alice');
  assert.equal(locked.allowed, false);
  assert.ok(locked.retryAfterSeconds > 0);
  assert.equal(limiter.check('alice').allowed, false);

  // Other userId is unaffected.
  assert.equal(limiter.check('bob').allowed, true);

  // Reset clears bob's failures immediately.
  limiter.recordFailure('bob');
  limiter.recordFailure('bob');
  limiter.reset('bob');
  assert.equal(limiter.check('bob').remaining, 5);

  // Advance clock past lockout: alice unlocks and cleanup removes expired entry.
  now += windowMs + 1;
  assert.equal(limiter.cleanup(), 1);
  assert.equal(limiter.size(), 0);
  assert.equal(limiter.check('alice').allowed, true);
});

test('rate limiter consume allows up to limit then blocks, and evicts oldest entries at capacity', () => {
  let now = 2_000_000;
  const limiter = createRateLimiter({
    maxAttempts: 5,
    windowMs: 60_000,
    lockoutMs: 60_000,
    maxEntries: 2,
    now: () => now,
  });

  for (let i = 0; i < 5; i += 1) {
    assert.equal(limiter.consume('ip-1').allowed, true);
  }
  const blocked = limiter.consume('ip-1');
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);

  now += 1000;
  limiter.consume('ip-2');
  now += 1000;
  limiter.consume('ip-3');
  assert.equal(limiter.size(), 2);
});

test('login handler returns identical 401 message for missing user and wrong password, allows legacy short password, and enforces 429 lockout', async () => {
  let now = 5_000_000;
  const legacyHash = await hashPassword('1234');
  const { supabase } = createInMemorySupabase([
    {
      player_id: 'SNK-LEGACY',
      user_id: 'legacyuser',
      display_name: 'Legacy Player',
      password_hash: legacyHash,
      coins: 450,
      unlocked_items: ['cloth:tournament-green', 'cue:classic-ash'],
      equipped_cloth: 'tournament-green',
      equipped_cue: 'classic-ash',
      career_stats: { wins: 3 },
    },
  ]);

  const { handleLogin } = createAuthHandlers({
    supabase,
    loginUserLimiter: createRateLimiter({ maxAttempts: 5, windowMs: 15 * 60_000, now: () => now }),
    loginIpLimiter: createRateLimiter({ maxAttempts: 20, windowMs: 15 * 60_000, now: () => now }),
    now: () => now,
  });

  // Missing user
  const missingRes = createMockResponse();
  await handleLogin(createMockRequest({ userId: 'nobody', password: 'SomePassword1' }, '10.0.0.1'), missingRes as unknown as Response);
  assert.equal(missingRes.statusCode, 401);
  assert.deepEqual(missingRes.body, { error: GENERIC_LOGIN_ERROR });

  // Wrong password on existing user
  const wrongRes = createMockResponse();
  await handleLogin(createMockRequest({ userId: 'legacyuser', password: 'WrongPassword1' }, '10.0.0.1'), wrongRes as unknown as Response);
  assert.equal(wrongRes.statusCode, 401);
  assert.deepEqual(wrongRes.body, missingRes.body);

  // Legacy short password (<8 chars) still logs in with exact response shape
  const okRes = createMockResponse();
  await handleLogin(createMockRequest({ userId: 'LegacyUser', password: '1234' }, '10.0.0.1'), okRes as unknown as Response);
  assert.equal(okRes.statusCode, 200);
  assert.deepEqual(okRes.body, {
    success: true,
    account: {
      playerId: 'SNK-LEGACY',
      userId: 'legacyuser',
      displayName: 'Legacy Player',
      coins: 450,
      unlockedItems: ['cloth:tournament-green', 'cue:classic-ash'],
      equippedCloth: 'tournament-green',
      equippedCue: 'classic-ash',
      careerStats: { wins: 3 },
    },
  });

  // 5 consecutive failures lock out legacyuser with 429 + Retry-After
  for (let i = 0; i < 5; i += 1) {
    const res = createMockResponse();
    await handleLogin(createMockRequest({ userId: 'legacyuser', password: 'wrong' }, '10.0.0.1'), res as unknown as Response);
    assert.equal(res.statusCode, 401);
  }
  const lockedRes = createMockResponse();
  await handleLogin(createMockRequest({ userId: 'legacyuser', password: '1234' }, '10.0.0.1'), lockedRes as unknown as Response);
  assert.equal(lockedRes.statusCode, 429);
  assert.ok(Number(lockedRes.headers['retry-after']) > 0);

  // After lockout expires, valid login succeeds again
  now += 15 * 60_000 + 1;
  const recoveredRes = createMockResponse();
  await handleLogin(createMockRequest({ userId: 'legacyuser', password: '1234' }, '10.0.0.1'), recoveredRes as unknown as Response);
  assert.equal(recoveredRes.statusCode, 200);
  assert.equal(recoveredRes.body?.success, true);
});

test('register handler preserves response shape, rejects reserved userId, and rate-limits per IP', async () => {
  const now = 9_000_000;
  const { supabase } = createInMemorySupabase();
  const { handleRegister } = createAuthHandlers({
    supabase,
    registerIpLimiter: createRateLimiter({ maxAttempts: 2, windowMs: 60 * 60_000, now: () => now }),
    now: () => now,
  });

  // Attempt 1: reserved word -> 400
  const reservedRes = createMockResponse();
  await handleRegister(
    createMockRequest({ name: 'Boss', userId: 'admin', password: 'StrongPassword1' }, '10.0.0.5'),
    reservedRes as unknown as Response,
  );
  assert.equal(reservedRes.statusCode, 400);

  // Attempt 2: valid registration -> 200 with exact response keys
  const okRes = createMockResponse();
  await handleRegister(
    createMockRequest({ name: 'New Player', userId: 'Player_01', password: 'StrongPassword1' }, '10.0.0.5'),
    okRes as unknown as Response,
  );
  assert.equal(okRes.statusCode, 200);
  assert.equal(okRes.body?.success, true);
  const account = okRes.body?.account as Record<string, unknown>;
  assert.deepEqual(Object.keys(account).sort(), [
    'careerStats',
    'coins',
    'displayName',
    'equippedCloth',
    'equippedCue',
    'playerId',
    'unlockedItems',
    'userId',
  ]);
  assert.equal(account.userId, 'player_01');
  assert.equal(account.displayName, 'New Player');
  assert.equal(account.coins, 300);

  // Attempt 3 from same IP -> 429 + Retry-After
  const limitedRes = createMockResponse();
  await handleRegister(
    createMockRequest({ name: 'Another', userId: 'player_02', password: 'StrongPassword1' }, '10.0.0.5'),
    limitedRes as unknown as Response,
  );
  assert.equal(limitedRes.statusCode, 429);
  assert.ok(Number(limitedRes.headers['retry-after']) > 0);
});
