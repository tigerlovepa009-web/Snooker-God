import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import {
  DEFAULT_LOGIN_LOCKOUT_MS,
  DEFAULT_LOGIN_MAX_ATTEMPTS,
  DEFAULT_LOGIN_WINDOW_MS,
  DEFAULT_REGISTER_LOCKOUT_MS,
  DEFAULT_REGISTER_MAX_ATTEMPTS,
  DEFAULT_REGISTER_WINDOW_MS,
  GENERIC_LOGIN_ERROR,
  SlidingWindowRateLimiter,
  createRateLimiter,
  hashPassword,
  normalizeUserId,
  runDummyPasswordCheck,
  validateRegistration,
  verifyPassword,
} from './src/authSecurity';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

// Never blindly trust X-Forwarded-For unless explicitly configured via TRUST_PROXY.
// Examples: unset/"false" -> false (uses socket address), "1" -> trust 1 reverse-proxy hop, "loopback" -> trust local proxy.
function parseTrustProxy(value: string | undefined): boolean | number | string {
  const trimmed = value?.trim();
  if (!trimmed || trimmed.toLowerCase() === 'false') return false;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  if (trimmed.toLowerCase() === 'true') return 1;
  return trimmed;
}

export const LOGIN_MAX_FAILURES_PER_USER = parsePositiveInt(
  process.env.LOGIN_MAX_FAILURES_PER_USER,
  DEFAULT_LOGIN_MAX_ATTEMPTS,
);
export const LOGIN_MAX_FAILURES_PER_IP = parsePositiveInt(
  process.env.LOGIN_MAX_FAILURES_PER_IP,
  15,
);
export const LOGIN_WINDOW_MS = parsePositiveInt(
  process.env.LOGIN_WINDOW_MS,
  DEFAULT_LOGIN_WINDOW_MS,
);
export const LOGIN_LOCKOUT_MS = parsePositiveInt(
  process.env.LOGIN_LOCKOUT_MS,
  DEFAULT_LOGIN_LOCKOUT_MS,
);
export const REGISTER_MAX_ATTEMPTS_PER_IP = parsePositiveInt(
  process.env.REGISTER_MAX_PER_IP,
  DEFAULT_REGISTER_MAX_ATTEMPTS,
);
export const REGISTER_WINDOW_MS = parsePositiveInt(
  process.env.REGISTER_WINDOW_MS,
  DEFAULT_REGISTER_WINDOW_MS,
);
export const REGISTER_LOCKOUT_MS = parsePositiveInt(
  process.env.REGISTER_LOCKOUT_MS,
  DEFAULT_REGISTER_LOCKOUT_MS,
);

const RATE_LIMIT_CLEANUP_INTERVAL_MS = 10 * 60 * 1000;

interface AccountRow {
  player_id: string;
  user_id: string;
  display_name: string;
  password_hash?: string | null;
  coins: number;
  unlocked_items: string[];
  equipped_cloth: string;
  equipped_cue: string;
  career_stats: Record<string, unknown>;
}

export interface AuthSupabaseLike {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        maybeSingle: () => Promise<{ data: AccountRow | null; error: { message?: string; code?: string } | null }>;
      };
    };
    insert: (row: Record<string, unknown>) => Promise<{ error: { message?: string; code?: string } | null }>;
  };
}

export interface AuthHandlerDeps {
  supabase: AuthSupabaseLike | null;
  loginUserLimiter?: SlidingWindowRateLimiter;
  loginIpLimiter?: SlidingWindowRateLimiter;
  registerIpLimiter?: SlidingWindowRateLimiter;
  now?: () => number;
}

function getClientIp(req: Request): string {
  // Relies solely on Express req.ip (respecting app.set('trust proxy', ...)), never raw X-Forwarded-For.
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function toPublicAccount(account: {
  player_id: string;
  user_id: string;
  display_name: string;
  coins: number;
  unlocked_items: string[];
  equipped_cloth: string;
  equipped_cue: string;
  career_stats: Record<string, unknown>;
}) {
  return {
    playerId: account.player_id,
    userId: account.user_id,
    displayName: account.display_name,
    coins: account.coins,
    unlockedItems: account.unlocked_items,
    equippedCloth: account.equipped_cloth,
    equippedCue: account.equipped_cue,
    careerStats: account.career_stats,
  };
}

export function createAuthHandlers(deps: AuthHandlerDeps) {
  const loginUserLimiter =
    deps.loginUserLimiter ??
    createRateLimiter({
      maxAttempts: LOGIN_MAX_FAILURES_PER_USER,
      windowMs: LOGIN_WINDOW_MS,
      lockoutMs: LOGIN_LOCKOUT_MS,
      now: deps.now,
    });
  const loginIpLimiter =
    deps.loginIpLimiter ??
    createRateLimiter({
      maxAttempts: LOGIN_MAX_FAILURES_PER_IP,
      windowMs: LOGIN_WINDOW_MS,
      lockoutMs: LOGIN_LOCKOUT_MS,
      now: deps.now,
    });
  const registerIpLimiter =
    deps.registerIpLimiter ??
    createRateLimiter({
      maxAttempts: REGISTER_MAX_ATTEMPTS_PER_IP,
      windowMs: REGISTER_WINDOW_MS,
      lockoutMs: REGISTER_LOCKOUT_MS,
      now: deps.now,
    });

  const handleRegister = async (req: Request, res: Response) => {
    try {
      const clientIp = getClientIp(req);
      const ipDecision = registerIpLimiter.consume(clientIp);
      if (!ipDecision.allowed) {
        res.set('Retry-After', String(ipDecision.retryAfterSeconds));
        return res.status(429).json({
          error: `สมัครสมาชิกบ่อยเกินไป กรุณารอ ${ipDecision.retryAfterSeconds} วินาทีแล้วลองใหม่อีกครั้ง`,
        });
      }

      const validation = validateRegistration(req.body ?? {});
      if (!validation.ok) {
        return res.status(400).json({ error: validation.error });
      }
      const { displayName: cleanName, userId: cleanUserId, password } = validation.value;

      if (!deps.supabase) {
        return res.status(500).json({ error: 'ยังไม่ได้เชื่อมต่อ Supabase Database' });
      }

      // Check if userId already exists
      const { data: existing, error: lookupErr } = await deps.supabase
        .from('snooker_accounts')
        .select('player_id')
        .eq('user_id', cleanUserId)
        .maybeSingle();

      if (lookupErr) {
        return res.status(500).json({ error: 'ไม่สามารถตรวจสอบบัญชีได้ กรุณาลองใหม่อีกครั้ง' });
      }

      if (existing) {
        return res.status(400).json({ error: 'User ID นี้ถูกใช้งานแล้ว กรุณาเลือก User ID อื่น' });
      }

      const passwordHash = await hashPassword(password);
      const playerId = `SNK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const authUid = `user-${cleanUserId}-${Date.now()}`;

      const newAccount = {
        player_id: playerId,
        auth_uid: authUid,
        user_id: cleanUserId,
        password_hash: passwordHash,
        display_name: cleanName,
        coins: 300,
        unlocked_items: ['cloth:tournament-green', 'cue:classic-ash'],
        equipped_cloth: 'tournament-green',
        equipped_cue: 'classic-ash',
        career_stats: {},
        updated_at: new Date().toISOString(),
      };

      const { error: insertErr } = await deps.supabase
        .from('snooker_accounts')
        .insert(newAccount);

      if (insertErr) {
        if (insertErr.code === '23505') {
          return res.status(400).json({ error: 'User ID นี้ถูกใช้งานแล้ว กรุณาเลือก User ID อื่น' });
        }
        return res.status(500).json({ error: 'ไม่สามารถสร้างบัญชีได้ กรุณาลองใหม่อีกครั้ง' });
      }

      return res.json({
        success: true,
        account: toPublicAccount(newAccount),
      });
    } catch {
      return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการสร้างบัญชี กรุณาลองใหม่อีกครั้ง' });
    }
  };

  const handleLogin = async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const rawUserId = body.userId;
      const rawPassword = body.password;
      if (typeof rawUserId !== 'string' || typeof rawPassword !== 'string' || !rawUserId.trim() || !rawPassword) {
        return res.status(400).json({ error: 'กรุณากรอก User ID และรหัสผ่าน' });
      }

      const cleanUserId = normalizeUserId(rawUserId);
      const clientIp = getClientIp(req);

      const ipStatus = loginIpLimiter.check(clientIp);
      const userStatus = loginUserLimiter.check(cleanUserId);
      if (!ipStatus.allowed || !userStatus.allowed) {
        const retryAfterSeconds = Math.max(ipStatus.retryAfterSeconds, userStatus.retryAfterSeconds);
        res.set('Retry-After', String(retryAfterSeconds));
        return res.status(429).json({
          error: `พยายามเข้าสู่ระบบไม่สำเร็จหลายครั้งเกินไป กรุณารอ ${retryAfterSeconds} วินาทีแล้วลองใหม่อีกครั้ง`,
        });
      }

      if (!deps.supabase) {
        return res.status(500).json({ error: 'ยังไม่ได้เชื่อมต่อ Supabase Database' });
      }

      const { data: account, error } = await deps.supabase
        .from('snooker_accounts')
        .select('*')
        .eq('user_id', cleanUserId)
        .maybeSingle();

      if (error) {
        return res.status(500).json({ error: 'ไม่สามารถตรวจสอบข้อมูลผู้ใช้ได้ กรุณาลองใหม่อีกครั้ง' });
      }

      if (!account) {
        await runDummyPasswordCheck(rawPassword);
        loginIpLimiter.recordFailure(clientIp);
        loginUserLimiter.recordFailure(cleanUserId);
        return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      }

      const isValid = await verifyPassword(
        rawPassword,
        typeof account.password_hash === 'string' ? account.password_hash : '',
      );
      if (!isValid) {
        loginIpLimiter.recordFailure(clientIp);
        loginUserLimiter.recordFailure(cleanUserId);
        return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      }

      loginUserLimiter.reset(cleanUserId);

      return res.json({
        success: true,
        account: toPublicAccount(account),
      });
    } catch {
      return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการเข้าสู่ระบบ กรุณาลองใหม่อีกครั้ง' });
    }
  };

  return {
    handleRegister,
    handleLogin,
    limiters: {
      loginUserLimiter,
      loginIpLimiter,
      registerIpLimiter,
    },
  };
}

const app = express();
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));
app.use(express.json({ limit: '16kb' }));

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
const supabase = (supabaseUrl && supabaseKey) ? createClient(supabaseUrl, supabaseKey) : null;

const { handleRegister, handleLogin, limiters } = createAuthHandlers({
  supabase: supabase as unknown as AuthSupabaseLike | null,
});

// API Routes
app.post('/api/auth/register', handleRegister);
app.post('/api/auth/login', handleLogin);

// Vite middleware
async function startServer() {
  const cleanupTimer = setInterval(() => {
    limiters.loginUserLimiter.cleanup();
    limiters.loginIpLimiter.cleanup();
    limiters.registerIpLimiter.cleanup();
  }, RATE_LIMIT_CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();

  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });

  app.use(vite.middlewares);

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running at http://localhost:${port}`);
  });
}

const isMainModule = process.argv[1]
  ? path.resolve(process.argv[1]) === path.resolve(__filename)
  : false;

if (isMainModule) {
  startServer();
}
