import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
const supabase = (supabaseUrl && supabaseKey) ? createClient(supabaseUrl, supabaseKey) : null;

// Helper for scrypt password hashing
function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, hash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const [salt, key] = hash.split(':');
    if (!salt || !key) {
      resolve(false);
      return;
    }
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      resolve(derivedKey.toString('hex') === key);
    });
  });
}

// API Routes
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, userId, password } = req.body;
    if (!name || !userId || !password) {
      return res.status(400).json({ error: 'กรุณากรอกชื่อ, User ID และรหัสผ่านให้ครบถ้วน' });
    }
    const cleanUserId = String(userId).trim().toLowerCase();
    const cleanName = String(name).trim();

    if (!supabase) {
      return res.status(500).json({ error: 'ยังไม่ได้เชื่อมต่อ Supabase Database' });
    }

    // Check if userId already exists
    const { data: existing } = await supabase
      .from('snooker_accounts')
      .select('player_id')
      .eq('user_id', cleanUserId)
      .maybeSingle();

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
      updated_at: new Date().toISOString()
    };

    const { error: insertErr } = await supabase
      .from('snooker_accounts')
      .insert(newAccount);

    if (insertErr) {
      return res.status(500).json({ error: insertErr.message });
    }

    return res.json({
      success: true,
      account: {
        playerId,
        userId: cleanUserId,
        displayName: cleanName,
        coins: 300,
        unlockedItems: newAccount.unlocked_items,
        equippedCloth: newAccount.equipped_cloth,
        equippedCue: newAccount.equipped_cue,
        careerStats: {},
      }
    });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { userId, password } = req.body;
    if (!userId || !password) {
      return res.status(400).json({ error: 'กรุณากรอก User ID และรหัสผ่าน' });
    }
    const cleanUserId = String(userId).trim().toLowerCase();

    if (!supabase) {
      return res.status(500).json({ error: 'ยังไม่ได้เชื่อมต่อ Supabase Database' });
    }

    const { data: account, error } = await supabase
      .from('snooker_accounts')
      .select('*')
      .eq('user_id', cleanUserId)
      .maybeSingle();

    if (error || !account) {
      return res.status(404).json({ error: 'ไม่พบ User ID นี้ในระบบ' });
    }

    const isValid = await verifyPassword(password, account.password_hash || '');
    if (!isValid) {
      return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
    }

    return res.json({
      success: true,
      account: {
        playerId: account.player_id,
        userId: account.user_id,
        displayName: account.display_name,
        coins: account.coins,
        unlockedItems: account.unlocked_items,
        equippedCloth: account.equipped_cloth,
        equippedCue: account.equipped_cue,
        careerStats: account.career_stats,
      }
    });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Login failed' });
  }
});

// Vite middleware
async function startServer() {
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

startServer();
