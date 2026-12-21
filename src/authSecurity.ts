import crypto from 'crypto';

export const AUTH_PASSWORD_MIN_LENGTH = 8;
export const AUTH_PASSWORD_MAX_LENGTH = 128;
export const AUTH_USER_ID_MIN_LENGTH = 3;
export const AUTH_USER_ID_MAX_LENGTH = 24;
export const AUTH_DISPLAY_NAME_MIN_LENGTH = 1;
export const AUTH_DISPLAY_NAME_MAX_LENGTH = 24;

export const AUTH_USER_ID_PATTERN = /^[a-z0-9_-]+$/;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001F\u007F]/;
const HEX_PATTERN = /^[0-9a-f]+$/i;

export const SCRYPT_SALT_BYTES = 16;
export const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_HASH_HEX_LENGTH = SCRYPT_KEY_LENGTH * 2;

export const GENERIC_LOGIN_ERROR = 'User ID หรือรหัสผ่านไม่ถูกต้อง';

export const RESERVED_USER_IDS: ReadonlySet<string> = new Set([
  'admin',
  'administrator',
  'root',
  'system',
  'support',
  'moderator',
  'mod',
  'staff',
  'official',
  'snooker',
  'guest',
  'null',
  'undefined',
]);

// Valid-format dummy hash (16-byte salt + 64-byte hex key) used to equalize timing when a user is not found.
export const DUMMY_SCRYPT_HASH = `${'0'.repeat(SCRYPT_SALT_BYTES * 2)}:${'0'.repeat(SCRYPT_HASH_HEX_LENGTH)}`;

export const DEFAULT_LOGIN_MAX_ATTEMPTS = 5;
export const DEFAULT_LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const DEFAULT_LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

export const DEFAULT_REGISTER_MAX_ATTEMPTS = 5;
export const DEFAULT_REGISTER_WINDOW_MS = 60 * 60 * 1000;
export const DEFAULT_REGISTER_LOCKOUT_MS = 60 * 60 * 1000;

export const DEFAULT_MAX_RATE_LIMIT_ENTRIES = 10_000;

export interface RegistrationInput {
  name?: unknown;
  userId?: unknown;
  password?: unknown;
}

export interface ValidatedRegistration {
  displayName: string;
  userId: string;
  password: string;
}

export type RegistrationValidationResult =
  | { ok: true; value: ValidatedRegistration }
  | { ok: false; error: string };

export function normalizeUserId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function validateRegistration(input: RegistrationInput): RegistrationValidationResult {
  const rawName = input?.name;
  const rawUserId = input?.userId;
  const rawPassword = input?.password;

  if (
    typeof rawName !== 'string' ||
    typeof rawUserId !== 'string' ||
    typeof rawPassword !== 'string'
  ) {
    return { ok: false, error: 'กรุณากรอกชื่อ, User ID และรหัสผ่านให้ครบถ้วน' };
  }

  const displayName = rawName.trim();
  const userId = normalizeUserId(rawUserId);

  if (!displayName || !userId || rawPassword.length === 0) {
    return { ok: false, error: 'กรุณากรอกชื่อ, User ID และรหัสผ่านให้ครบถ้วน' };
  }

  if (
    displayName.length < AUTH_DISPLAY_NAME_MIN_LENGTH ||
    displayName.length > AUTH_DISPLAY_NAME_MAX_LENGTH
  ) {
    return {
      ok: false,
      error: `ชื่อที่แสดงต้องมีความยาว ${AUTH_DISPLAY_NAME_MIN_LENGTH}-${AUTH_DISPLAY_NAME_MAX_LENGTH} ตัวอักษร`,
    };
  }

  if (CONTROL_CHAR_PATTERN.test(displayName)) {
    return { ok: false, error: 'ชื่อที่แสดงห้ามมีอักขระควบคุม' };
  }

  if (userId.length < AUTH_USER_ID_MIN_LENGTH || userId.length > AUTH_USER_ID_MAX_LENGTH) {
    return {
      ok: false,
      error: `User ID ต้องมีความยาว ${AUTH_USER_ID_MIN_LENGTH}-${AUTH_USER_ID_MAX_LENGTH} ตัวอักษร`,
    };
  }

  if (!AUTH_USER_ID_PATTERN.test(userId)) {
    return {
      ok: false,
      error: 'User ID ใช้ได้เฉพาะตัวอักษรภาษาอังกฤษตัวเล็ก ตัวเลข _ และ -',
    };
  }

  if (RESERVED_USER_IDS.has(userId)) {
    return { ok: false, error: 'User ID นี้เป็นคำสงวน กรุณาเลือก User ID อื่น' };
  }

  if (rawPassword.length < AUTH_PASSWORD_MIN_LENGTH) {
    return {
      ok: false,
      error: `รหัสผ่านต้องมีความยาวอย่างน้อย ${AUTH_PASSWORD_MIN_LENGTH} ตัวอักษร`,
    };
  }

  if (rawPassword.length > AUTH_PASSWORD_MAX_LENGTH) {
    return {
      ok: false,
      error: `รหัสผ่านต้องมีความยาวไม่เกิน ${AUTH_PASSWORD_MAX_LENGTH} ตัวอักษร`,
    };
  }

  return {
    ok: true,
    value: {
      displayName,
      userId,
      password: rawPassword,
    },
  };
}

export function timingSafeEqualHex(hexA: string, hexB: string): boolean {
  if (typeof hexA !== 'string' || typeof hexB !== 'string') return false;
  if (hexA.length === 0 || hexB.length === 0) return false;
  if (hexA.length !== hexB.length) return false;
  if (hexA.length % 2 !== 0) return false;
  if (!HEX_PATTERN.test(hexA) || !HEX_PATTERN.test(hexB)) return false;

  const bufA = Buffer.from(hexA, 'hex');
  const bufB = Buffer.from(hexB, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;

  return crypto.timingSafeEqual(bufA, bufB);
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(SCRYPT_SALT_BYTES).toString('hex');
    crypto.scrypt(password, salt, SCRYPT_KEY_LENGTH, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof password !== 'string' || typeof storedHash !== 'string') {
      resolve(false);
      return;
    }
    if (password.length === 0 || password.length > AUTH_PASSWORD_MAX_LENGTH) {
      resolve(false);
      return;
    }
    if (storedHash.length === 0) {
      resolve(false);
      return;
    }

    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }

    const [salt, keyHex] = parts;
    if (!salt || !keyHex || keyHex.length !== SCRYPT_HASH_HEX_LENGTH || !HEX_PATTERN.test(keyHex)) {
      resolve(false);
      return;
    }

    crypto.scrypt(password, salt, SCRYPT_KEY_LENGTH, (err, derivedKey) => {
      if (err) {
        resolve(false);
        return;
      }
      resolve(timingSafeEqualHex(derivedKey.toString('hex'), keyHex));
    });
  });
}

export async function runDummyPasswordCheck(password: string): Promise<void> {
  const safeCandidate =
    typeof password === 'string' && password.length > 0 && password.length <= AUTH_PASSWORD_MAX_LENGTH
      ? password
      : 'dummy-candidate';
  await verifyPassword(safeCandidate, DUMMY_SCRYPT_HASH);
}

export interface RateLimiterOptions {
  maxAttempts: number;
  windowMs: number;
  lockoutMs?: number;
  maxEntries?: number;
  now?: () => number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  lockedUntil: number;
}

interface RateLimitEntry {
  count: number;
  windowStart: number;
  lockedUntil: number;
  lastSeen: number;
}

export class SlidingWindowRateLimiter {
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly lockoutMs: number;
  private readonly maxEntries: number;
  private readonly nowFn: () => number;
  private readonly entries = new Map<string, RateLimitEntry>();

  constructor(options: RateLimiterOptions) {
    this.maxAttempts = Math.max(1, Math.floor(options.maxAttempts));
    this.windowMs = Math.max(1, Math.floor(options.windowMs));
    this.lockoutMs = Math.max(1, Math.floor(options.lockoutMs ?? options.windowMs));
    this.maxEntries = Math.max(1, Math.floor(options.maxEntries ?? DEFAULT_MAX_RATE_LIMIT_ENTRIES));
    this.nowFn = options.now ?? (() => Date.now());
  }

  check(key: string, currentTime = this.nowFn()): RateLimitDecision {
    const entry = this.entries.get(key);
    if (!entry) {
      return { allowed: true, remaining: this.maxAttempts, retryAfterSeconds: 0, lockedUntil: 0 };
    }

    if (entry.lockedUntil > 0) {
      if (currentTime < entry.lockedUntil) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - currentTime) / 1000)),
          lockedUntil: entry.lockedUntil,
        };
      }
      this.entries.delete(key);
      return { allowed: true, remaining: this.maxAttempts, retryAfterSeconds: 0, lockedUntil: 0 };
    }

    if (currentTime - entry.windowStart >= this.windowMs) {
      this.entries.delete(key);
      return { allowed: true, remaining: this.maxAttempts, retryAfterSeconds: 0, lockedUntil: 0 };
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxAttempts - entry.count),
      retryAfterSeconds: 0,
      lockedUntil: 0,
    };
  }

  recordFailure(key: string, currentTime = this.nowFn()): RateLimitDecision {
    const existing = this.entries.get(key);

    if (existing && existing.lockedUntil > 0 && currentTime < existing.lockedUntil) {
      existing.lastSeen = currentTime;
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.lockedUntil - currentTime) / 1000)),
        lockedUntil: existing.lockedUntil,
      };
    }

    const isFresh =
      !existing ||
      (existing.lockedUntil > 0 && currentTime >= existing.lockedUntil) ||
      currentTime - existing.windowStart >= this.windowMs;

    if (isFresh) {
      this.evictIfNeeded(currentTime);
      const lockedUntil = this.maxAttempts <= 1 ? currentTime + this.lockoutMs : 0;
      this.entries.set(key, {
        count: 1,
        windowStart: currentTime,
        lockedUntil,
        lastSeen: currentTime,
      });
      if (lockedUntil > 0) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil(this.lockoutMs / 1000)),
          lockedUntil,
        };
      }
      return {
        allowed: true,
        remaining: Math.max(0, this.maxAttempts - 1),
        retryAfterSeconds: 0,
        lockedUntil: 0,
      };
    }

    existing.count += 1;
    existing.lastSeen = currentTime;

    if (existing.count >= this.maxAttempts) {
      existing.lockedUntil = currentTime + this.lockoutMs;
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(this.lockoutMs / 1000)),
        lockedUntil: existing.lockedUntil,
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxAttempts - existing.count),
      retryAfterSeconds: 0,
      lockedUntil: 0,
    };
  }

  consume(key: string, currentTime = this.nowFn()): RateLimitDecision {
    const status = this.check(key, currentTime);
    if (!status.allowed) {
      return status;
    }

    const existing = this.entries.get(key);
    if (!existing) {
      this.evictIfNeeded(currentTime);
      const lockedUntil = this.maxAttempts <= 1 ? currentTime + this.lockoutMs : 0;
      this.entries.set(key, {
        count: 1,
        windowStart: currentTime,
        lockedUntil,
        lastSeen: currentTime,
      });
      return {
        allowed: true,
        remaining: Math.max(0, this.maxAttempts - 1),
        retryAfterSeconds: 0,
        lockedUntil,
      };
    }

    existing.count += 1;
    existing.lastSeen = currentTime;
    if (existing.count >= this.maxAttempts) {
      existing.lockedUntil = currentTime + this.lockoutMs;
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxAttempts - existing.count),
      retryAfterSeconds: 0,
      lockedUntil: existing.lockedUntil,
    };
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  cleanup(currentTime = this.nowFn()): number {
    let removed = 0;
    for (const [key, entry] of this.entries) {
      const lockExpired = entry.lockedUntil > 0 && currentTime >= entry.lockedUntil;
      const windowExpired = entry.lockedUntil === 0 && currentTime - entry.windowStart >= this.windowMs;
      if (lockExpired || windowExpired) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  size(): number {
    return this.entries.size;
  }

  private evictIfNeeded(currentTime: number): void {
    if (this.entries.size < this.maxEntries) return;
    this.cleanup(currentTime);
    if (this.entries.size < this.maxEntries) return;

    let oldestKey: string | null = null;
    let oldestTime = Number.POSITIVE_INFINITY;
    for (const [key, entry] of this.entries) {
      if (entry.lastSeen < oldestTime) {
        oldestTime = entry.lastSeen;
        oldestKey = key;
      }
    }
    if (oldestKey !== null) {
      this.entries.delete(oldestKey);
    }
  }
}

export function createRateLimiter(options: RateLimiterOptions): SlidingWindowRateLimiter {
  return new SlidingWindowRateLimiter(options);
}
