import {
  CareerStatsState,
  createEmptyCareerStats,
  normalizeCareerStats,
} from './careerStats';
import { getSupabaseClient } from './multiplayerRoom';
import {
  ClothThemeId,
  CueStyleId,
  TableAppearanceConfig,
  normalizeClothThemeId,
  normalizeCueStyleId,
} from './tableAppearance';

export const LOCKER_WALLET_STORAGE_KEY = 'snooker_locker_wallet_v1';
export const MATCH_HISTORY_STORAGE_KEY = 'snooker_match_history_v1';

export type LockerCategory = 'cloth' | 'cue';

export type LockerItemId =
  | `cloth:${ClothThemeId}`
  | `cue:${CueStyleId}`;

export interface LockerCatalogItem {
  id: LockerItemId;
  category: LockerCategory;
  styleId: ClothThemeId | CueStyleId;
  name: string;
  description: string;
  price: number;
  swatchCss: string;
  starter: boolean;
}

export const STARTER_COINS = 300;

export const LOCKER_ITEMS: readonly LockerCatalogItem[] = [
  {
    id: 'cloth:tournament-green',
    category: 'cloth',
    styleId: 'tournament-green',
    name: 'เขียวทัวร์นาเมนต์',
    description: 'ผ้าสักหลาดมาตรฐานแข่งขันชิงแชมป์โลก',
    price: 0,
    swatchCss: '#137a2b',
    starter: true,
  },
  {
    id: 'cloth:royal-blue',
    category: 'cloth',
    styleId: 'royal-blue',
    name: 'น้ำเงินรอยัล',
    description: 'โทนน้ำเงินลึกช่วยขับสีลูกแดงและลูกสีชัดขึ้น',
    price: 150,
    swatchCss: '#1d5bb8',
    starter: false,
  },
  {
    id: 'cloth:wine-red',
    category: 'cloth',
    styleId: 'wine-red',
    name: 'แดงไวน์เบอร์กันดี',
    description: 'คลับส่วนตัวหรูหราโทนเบอร์กันดีเข้ม',
    price: 200,
    swatchCss: '#8b1d2c',
    starter: false,
  },
  {
    id: 'cue:classic-ash',
    category: 'cue',
    styleId: 'classic-ash',
    name: 'ไม้แอชคลาสสิก',
    description: 'ด้ามไม้โรสวูดหัวทองเหลืองมาตรฐานสากล',
    price: 0,
    swatchCss: 'linear-gradient(90deg, #d8be92 55%, #4f1b0d 100%)',
    starter: true,
  },
  {
    id: 'cue:obsidian-maple',
    category: 'cue',
    styleId: 'obsidian-maple',
    name: 'เมเปิลดำคาร์บอน',
    description: 'ก้านคาร์บอนสีเข้มขลิบแดงสปอร์ต พร้อมคอโครเมียม',
    price: 180,
    swatchCss: 'linear-gradient(90deg, #383e4a 55%, #dc2626 100%)',
    starter: false,
  },
  {
    id: 'cue:golden-rosewood',
    category: 'cue',
    styleId: 'golden-rosewood',
    name: 'โรสวูดมังกรทอง',
    description: 'ไม้เนื้อแข็งลวดลายทองคำสำหรับมือโปร',
    price: 250,
    swatchCss: 'linear-gradient(90deg, #dfc08e 50%, #eab308 100%)',
    starter: false,
  },
  {
    id: 'cue:emerald-master',
    category: 'cue',
    styleId: 'emerald-master',
    name: 'เอเมอรัลด์มาสเตอร์',
    description: 'ด้ามเขียวมรกตขลิบทอง โดดเด่นทุกช็อต',
    price: 300,
    swatchCss: 'linear-gradient(90deg, #ebdcc0 50%, #125a3c 100%)',
    starter: false,
  },
] as const;

export const DEFAULT_UNLOCKED_ITEMS: readonly LockerItemId[] = [
  'cloth:tournament-green',
  'cue:classic-ash',
];

export interface PlayerWalletState {
  coins: number;
  unlockedItems: LockerItemId[];
  equippedCloth: ClothThemeId;
  equippedCue: CueStyleId;
}

export type MatchHistoryMode = 'ai' | 'local' | 'online';
export type MatchHistoryResult = 'win' | 'loss' | 'draw';

export interface MatchHistoryRecord {
  id: string;
  mode: MatchHistoryMode;
  opponentName: string;
  result: MatchHistoryResult;
  playerScore: number;
  opponentScore: number;
  highBreak: number;
  framesSummary: string;
  coinsEarned: number;
  playedAt: string;
}

export interface CloudAccountProfile {
  playerId: string;
  authUid: string;
  displayName: string;
  email: string;
  avatarId: string;
  wallet: PlayerWalletState;
  careerStats: CareerStatsState;
  updatedAt: string;
}

export interface CloudSyncStatus {
  supabaseReady: boolean;
  schemaMissing: boolean;
  lastError: string;
  lastSyncedAt: string;
}

const VALID_ITEM_ID_SET = new Set<string>(LOCKER_ITEMS.map((i) => i.id));

export function getClothItemId(id: ClothThemeId): LockerItemId {
  return `cloth:${id}`;
}

export function getCueItemId(id: CueStyleId): LockerItemId {
  return `cue:${id}`;
}

export function createDefaultWalletState(): PlayerWalletState {
  return {
    coins: STARTER_COINS,
    unlockedItems: [...DEFAULT_UNLOCKED_ITEMS],
    equippedCloth: 'tournament-green',
    equippedCue: 'classic-ash',
  };
}

export function normalizeWalletState(raw: unknown): PlayerWalletState {
  const def = createDefaultWalletState();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Record<string, unknown>;
  const coinsRaw = Number(obj.coins);
  const coins = Number.isFinite(coinsRaw) && coinsRaw >= 0 ? Math.floor(coinsRaw) : def.coins;

  const unlockedSet = new Set<LockerItemId>(DEFAULT_UNLOCKED_ITEMS);
  if (Array.isArray(obj.unlockedItems)) {
    for (const item of obj.unlockedItems) {
      if (typeof item === 'string' && VALID_ITEM_ID_SET.has(item)) {
        unlockedSet.add(item as LockerItemId);
      }
    }
  }

  let equippedCloth = normalizeClothThemeId(obj.equippedCloth);
  if (!unlockedSet.has(getClothItemId(equippedCloth))) {
    equippedCloth = 'tournament-green';
  }

  let equippedCue = normalizeCueStyleId(obj.equippedCue);
  if (!unlockedSet.has(getCueItemId(equippedCue))) {
    equippedCue = 'classic-ash';
  }

  return {
    coins,
    unlockedItems: Array.from(unlockedSet),
    equippedCloth,
    equippedCue,
  };
}

export function isItemUnlocked(wallet: PlayerWalletState, itemId: LockerItemId): boolean {
  return wallet.unlockedItems.includes(itemId);
}

export function unlockLockerItem(
  wallet: PlayerWalletState,
  itemId: LockerItemId,
): {
  ok: boolean;
  reason?: 'not_found' | 'already_unlocked' | 'insufficient_coins';
  wallet: PlayerWalletState;
  item?: LockerCatalogItem;
} {
  const item = LOCKER_ITEMS.find((i) => i.id === itemId);
  if (!item) {
    return { ok: false, reason: 'not_found', wallet };
  }
  if (isItemUnlocked(wallet, itemId)) {
    return { ok: false, reason: 'already_unlocked', wallet, item };
  }
  if (wallet.coins < item.price) {
    return { ok: false, reason: 'insufficient_coins', wallet, item };
  }
  const nextUnlocked = Array.from(new Set<LockerItemId>([...wallet.unlockedItems, item.id]));
  const nextWallet: PlayerWalletState = {
    coins: wallet.coins - item.price,
    unlockedItems: nextUnlocked,
    equippedCloth:
      item.category === 'cloth' ? (item.styleId as ClothThemeId) : wallet.equippedCloth,
    equippedCue:
      item.category === 'cue' ? (item.styleId as CueStyleId) : wallet.equippedCue,
  };
  return { ok: true, wallet: nextWallet, item };
}

export function equipLockerItem(
  wallet: PlayerWalletState,
  itemId: LockerItemId,
): { ok: boolean; wallet: PlayerWalletState } {
  const item = LOCKER_ITEMS.find((i) => i.id === itemId);
  if (!item || !isItemUnlocked(wallet, itemId)) {
    return { ok: false, wallet };
  }
  return {
    ok: true,
    wallet: {
      ...wallet,
      equippedCloth:
        item.category === 'cloth' ? (item.styleId as ClothThemeId) : wallet.equippedCloth,
      equippedCue:
        item.category === 'cue' ? (item.styleId as CueStyleId) : wallet.equippedCue,
    },
  };
}

export function walletToTableAppearance(wallet: PlayerWalletState): TableAppearanceConfig {
  return {
    clothTheme: wallet.equippedCloth,
    cueStyle: wallet.equippedCue,
  };
}

export function computeMatchCoinReward(input: {
  result: MatchHistoryResult;
  highBreak: number;
  framesWon: number;
  mode: MatchHistoryMode;
}): number {
  let coins = input.result === 'win' ? 60 : input.result === 'draw' ? 35 : 25;
  coins += Math.max(0, Math.floor(input.framesWon)) * 15;
  if (input.highBreak >= 100) coins += 70;
  else if (input.highBreak >= 50) coins += 30;
  else if (input.highBreak >= 25) coins += 10;
  if (input.mode === 'online' && input.result === 'win') {
    coins += 20;
  }
  return coins;
}

export function normalizeMatchHistoryList(raw: unknown): MatchHistoryRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: MatchHistoryRecord[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const mode: MatchHistoryMode =
      r.mode === 'online' || r.mode === 'local' ? r.mode : 'ai';
    const result: MatchHistoryResult =
      r.result === 'win' || r.result === 'draw' ? r.result : 'loss';
    out.push({
      id: String(r.id ?? `m_${out.length}`),
      mode,
      opponentName: String(r.opponentName ?? r.opponent_name ?? 'คู่แข่ง').slice(0, 24),
      result,
      playerScore: Math.max(0, Math.floor(Number(r.playerScore ?? r.player_score ?? 0) || 0)),
      opponentScore: Math.max(0, Math.floor(Number(r.opponentScore ?? r.opponent_score ?? 0) || 0)),
      highBreak: Math.max(0, Math.floor(Number(r.highBreak ?? r.high_break ?? 0) || 0)),
      framesSummary: String(r.framesSummary ?? r.frames_summary ?? '').slice(0, 32),
      coinsEarned: Math.max(0, Math.floor(Number(r.coinsEarned ?? r.coins_earned ?? 0) || 0)),
      playedAt: String(r.playedAt ?? r.played_at ?? new Date().toISOString()),
    });
    if (out.length >= 40) break;
  }
  return out;
}

export function mergeCareerStats(
  localStats: CareerStatsState,
  cloudStats: CareerStatsState,
): CareerStatsState {
  const a = normalizeCareerStats(localStats);
  const b = normalizeCareerStats(cloudStats);
  const useLocalHigh = a.allTimeHighBreak >= b.allTimeHighBreak;

  const mergedPlayers: CareerStatsState['players'] = { ...b.players };
  for (const [k, recA] of Object.entries(a.players)) {
    const recB = mergedPlayers[k];
    if (!recB) {
      mergedPlayers[k] = { ...recA };
    } else {
      mergedPlayers[k] = {
        name: recB.name || recA.name,
        highBreak: Math.max(recA.highBreak, recB.highBreak),
        breaks50Plus: Math.max(recA.breaks50Plus, recB.breaks50Plus),
        breaks100Plus: Math.max(recA.breaks100Plus, recB.breaks100Plus),
        framesPlayed: Math.max(recA.framesPlayed, recB.framesPlayed),
        framesWon: Math.max(recA.framesWon, recB.framesWon),
        matchesPlayed: Math.max(recA.matchesPlayed, recB.matchesPlayed),
        matchesWon: Math.max(recA.matchesWon, recB.matchesWon),
        totalPoints: Math.max(recA.totalPoints, recB.totalPoints),
      };
    }
  }

  return {
    allTimeHighBreak: Math.max(a.allTimeHighBreak, b.allTimeHighBreak),
    recordHolderName: useLocalHigh
      ? a.recordHolderName || b.recordHolderName
      : b.recordHolderName || a.recordHolderName,
    breaks50Plus: Math.max(a.breaks50Plus, b.breaks50Plus),
    breaks100Plus: Math.max(a.breaks100Plus, b.breaks100Plus),
    matchesPlayed: Math.max(a.matchesPlayed, b.matchesPlayed),
    matchesWon: Math.max(a.matchesWon, b.matchesWon),
    framesPlayed: Math.max(a.framesPlayed, b.framesPlayed),
    framesWon: Math.max(a.framesWon, b.framesWon),
    vsAi: {
      easy: {
        wins: Math.max(a.vsAi.easy.wins, b.vsAi.easy.wins),
        losses: Math.max(a.vsAi.easy.losses, b.vsAi.easy.losses),
      },
      medium: {
        wins: Math.max(a.vsAi.medium.wins, b.vsAi.medium.wins),
        losses: Math.max(a.vsAi.medium.losses, b.vsAi.medium.losses),
      },
      hard: {
        wins: Math.max(a.vsAi.hard.wins, b.vsAi.hard.wins),
        losses: Math.max(a.vsAi.hard.losses, b.vsAi.hard.losses),
      },
    },
    players: mergedPlayers,
  };
}

export function mergeWalletsForCloudSync(
  guestWallet: PlayerWalletState,
  cloudWallet: PlayerWalletState,
): PlayerWalletState {
  const g = normalizeWalletState(guestWallet);
  const c = normalizeWalletState(cloudWallet);
  const unlockedSet = new Set<LockerItemId>([...c.unlockedItems, ...g.unlockedItems]);
  return {
    coins: Math.max(c.coins, g.coins),
    unlockedItems: Array.from(unlockedSet),
    equippedCloth: unlockedSet.has(getClothItemId(c.equippedCloth))
      ? c.equippedCloth
      : g.equippedCloth,
    equippedCue: unlockedSet.has(getCueItemId(c.equippedCue))
      ? c.equippedCue
      : g.equippedCue,
  };
}

export function mergeMatchHistoryRecords(
  localList: readonly MatchHistoryRecord[],
  cloudList: readonly MatchHistoryRecord[],
): MatchHistoryRecord[] {
  const byId = new Map<string, MatchHistoryRecord>();
  for (const item of [...cloudList, ...localList]) {
    if (!item?.id) continue;
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt))
    .slice(0, 40);
}

function getAccountCacheKey(playerId: string | null): string {
  return playerId ? `${LOCKER_WALLET_STORAGE_KEY}_${playerId}` : LOCKER_WALLET_STORAGE_KEY;
}

function getHistoryCacheKey(playerId: string | null): string {
  return playerId ? `${MATCH_HISTORY_STORAGE_KEY}_${playerId}` : MATCH_HISTORY_STORAGE_KEY;
}

export function loadLocalWallet(playerId: string | null = null): PlayerWalletState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return createDefaultWalletState();
    const raw =
      window.localStorage.getItem(getAccountCacheKey(playerId)) ??
      window.localStorage.getItem(LOCKER_WALLET_STORAGE_KEY);
    return raw ? normalizeWalletState(JSON.parse(raw)) : createDefaultWalletState();
  } catch {
    return createDefaultWalletState();
  }
}

export function saveLocalWallet(wallet: PlayerWalletState, playerId: string | null = null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const normalized = normalizeWalletState(wallet);
    window.localStorage.setItem(getAccountCacheKey(playerId), JSON.stringify(normalized));
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalMatchHistory(playerId: string | null = null): MatchHistoryRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw =
      window.localStorage.getItem(getHistoryCacheKey(playerId)) ??
      window.localStorage.getItem(MATCH_HISTORY_STORAGE_KEY);
    return raw ? normalizeMatchHistoryList(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveLocalMatchHistory(
  records: readonly MatchHistoryRecord[],
  playerId: string | null = null,
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      getHistoryCacheKey(playerId),
      JSON.stringify(records.slice(0, 40)),
    );
  } catch {
    // Ignore storage errors
  }
}

function isMissingRelationError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  const msg = String(err.message ?? '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

export async function fetchAndSyncCloudAccount(input: {
  playerId: string;
  authUid: string;
  displayName: string;
  email: string;
  avatarId: string;
  localWallet: PlayerWalletState;
  localStats: CareerStatsState;
  localHistory: MatchHistoryRecord[];
}): Promise<{
  account: CloudAccountProfile;
  history: MatchHistoryRecord[];
  status: CloudSyncStatus;
}> {
  const supabase = getSupabaseClient();
  const nowIso = new Date().toISOString();
  const fallbackProfile: CloudAccountProfile = {
    playerId: input.playerId,
    authUid: input.authUid,
    displayName: input.displayName,
    email: input.email,
    avatarId: input.avatarId,
    wallet: normalizeWalletState(input.localWallet),
    careerStats: normalizeCareerStats(input.localStats),
    updatedAt: nowIso,
  };

  if (!supabase) {
    return {
      account: fallbackProfile,
      history: [...input.localHistory],
      status: {
        supabaseReady: false,
        schemaMissing: false,
        lastError: 'ยังไม่ได้ตั้งค่า Supabase',
        lastSyncedAt: '',
      },
    };
  }

  try {
    const { data: existingRow, error: fetchErr } = await supabase
      .from('snooker_accounts')
      .select('*')
      .eq('auth_uid', input.authUid)
      .maybeSingle();

    if (fetchErr) {
      if (isMissingRelationError(fetchErr)) {
        return {
          account: fallbackProfile,
          history: [...input.localHistory],
          status: {
            supabaseReady: false,
            schemaMissing: true,
            lastError: 'ยังไม่ได้รัน SQL สร้างตาราง snooker_accounts ใน Supabase',
            lastSyncedAt: '',
          },
        };
      }
      throw new Error(fetchErr.message);
    }

    let finalWallet = fallbackProfile.wallet;
    let finalStats = fallbackProfile.careerStats;
    let finalAvatar = input.avatarId || 'classic';
    const canonicalId =
      typeof existingRow?.player_id === 'string' && existingRow.player_id
        ? existingRow.player_id
        : input.playerId;

    if (existingRow) {
      const cloudWallet = normalizeWalletState({
        coins: existingRow.coins,
        unlockedItems: existingRow.unlocked_items,
        equippedCloth: existingRow.equipped_cloth,
        equippedCue: existingRow.equipped_cue,
      });
      const cloudStats = normalizeCareerStats(existingRow.career_stats ?? createEmptyCareerStats());
      finalWallet = mergeWalletsForCloudSync(fallbackProfile.wallet, cloudWallet);
      finalStats = mergeCareerStats(fallbackProfile.careerStats, cloudStats);
      finalAvatar = String(existingRow.avatar_id || finalAvatar);
    }

    const { error: upsertErr } = await supabase.from('snooker_accounts').upsert(
      {
        player_id: canonicalId,
        auth_uid: input.authUid,
        display_name: input.displayName,
        email: input.email,
        avatar_id: finalAvatar,
        coins: finalWallet.coins,
        unlocked_items: finalWallet.unlockedItems,
        equipped_cloth: finalWallet.equippedCloth,
        equipped_cue: finalWallet.equippedCue,
        career_stats: finalStats,
        updated_at: nowIso,
      },
      { onConflict: 'player_id' },
    );

    if (upsertErr) {
      if (isMissingRelationError(upsertErr)) {
        return {
          account: fallbackProfile,
          history: [...input.localHistory],
          status: {
            supabaseReady: false,
            schemaMissing: true,
            lastError: 'ยังไม่ได้รัน SQL สร้างตาราง snooker_accounts ใน Supabase',
            lastSyncedAt: '',
          },
        };
      }
      throw new Error(upsertErr.message);
    }

    const { data: historyRows, error: historyErr } = await supabase
      .from('snooker_match_history')
      .select('*')
      .eq('player_id', canonicalId)
      .order('played_at', { ascending: false })
      .limit(40);

    let mergedHistory = [...input.localHistory];
    if (!historyErr && Array.isArray(historyRows)) {
      const cloudHistory = normalizeMatchHistoryList(historyRows);
      mergedHistory = mergeMatchHistoryRecords(input.localHistory, cloudHistory);
    }

    const finalAccount: CloudAccountProfile = {
      playerId: canonicalId,
      authUid: input.authUid,
      displayName: input.displayName,
      email: input.email,
      avatarId: finalAvatar,
      wallet: finalWallet,
      careerStats: finalStats,
      updatedAt: nowIso,
    };

    saveLocalWallet(finalWallet, canonicalId);
    saveLocalMatchHistory(mergedHistory, canonicalId);

    return {
      account: finalAccount,
      history: mergedHistory,
      status: {
        supabaseReady: true,
        schemaMissing: false,
        lastError: '',
        lastSyncedAt: nowIso,
      },
    };
  } catch (err) {
    return {
      account: fallbackProfile,
      history: [...input.localHistory],
      status: {
        supabaseReady: false,
        schemaMissing: false,
        lastError: err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ Supabase ได้',
        lastSyncedAt: '',
      },
    };
  }
}

export async function pushCloudAccountState(account: CloudAccountProfile): Promise<CloudSyncStatus> {
  saveLocalWallet(account.wallet, account.playerId);
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      supabaseReady: false,
      schemaMissing: false,
      lastError: 'ยังไม่ได้ตั้งค่า Supabase',
      lastSyncedAt: '',
    };
  }
  const nowIso = new Date().toISOString();
  try {
    const { error } = await supabase.from('snooker_accounts').upsert(
      {
        player_id: account.playerId,
        auth_uid: account.authUid,
        display_name: account.displayName,
        email: account.email,
        avatar_id: account.avatarId,
        coins: account.wallet.coins,
        unlocked_items: account.wallet.unlockedItems,
        equipped_cloth: account.wallet.equippedCloth,
        equipped_cue: account.wallet.equippedCue,
        career_stats: account.careerStats,
        updated_at: nowIso,
      },
      { onConflict: 'player_id' },
    );
    if (error) {
      if (isMissingRelationError(error)) {
        return {
          supabaseReady: false,
          schemaMissing: true,
          lastError: 'ยังไม่ได้รัน SQL สร้างตารางบัญชีผู้เล่นใน Supabase',
          lastSyncedAt: '',
        };
      }
      throw new Error(error.message);
    }
    return {
      supabaseReady: true,
      schemaMissing: false,
      lastError: '',
      lastSyncedAt: nowIso,
    };
  } catch (err) {
    return {
      supabaseReady: false,
      schemaMissing: false,
      lastError: err instanceof Error ? err.message : 'ซิงก์บัญชีไม่สำเร็จ',
      lastSyncedAt: '',
    };
  }
}

export async function recordCloudMatchHistory(
  playerId: string | null,
  record: MatchHistoryRecord,
): Promise<{ history: MatchHistoryRecord[]; status: CloudSyncStatus }> {
  const existing = loadLocalMatchHistory(playerId);
  const nextLocal = mergeMatchHistoryRecords([record], existing);
  saveLocalMatchHistory(nextLocal, playerId);

  if (!playerId) {
    return {
      history: nextLocal,
      status: {
        supabaseReady: false,
        schemaMissing: false,
        lastError: '',
        lastSyncedAt: '',
      },
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      history: nextLocal,
      status: {
        supabaseReady: false,
        schemaMissing: false,
        lastError: 'ยังไม่ได้ตั้งค่า Supabase',
        lastSyncedAt: '',
      },
    };
  }

  try {
    const { error } = await supabase.from('snooker_match_history').insert({
      player_id: playerId,
      mode: record.mode,
      opponent_name: record.opponentName,
      result: record.result,
      player_score: record.playerScore,
      opponent_score: record.opponentScore,
      high_break: record.highBreak,
      frames_summary: record.framesSummary,
      coins_earned: record.coinsEarned,
      played_at: record.playedAt,
    });
    if (error) {
      if (isMissingRelationError(error)) {
        return {
          history: nextLocal,
          status: {
            supabaseReady: false,
            schemaMissing: true,
            lastError: 'ยังไม่ได้รัน SQL สร้างตารางประวัติการแข่งใน Supabase',
            lastSyncedAt: '',
          },
        };
      }
      throw new Error(error.message);
    }
    return {
      history: nextLocal,
      status: {
        supabaseReady: true,
        schemaMissing: false,
        lastError: '',
        lastSyncedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      history: nextLocal,
      status: {
        supabaseReady: false,
        schemaMissing: false,
        lastError: err instanceof Error ? err.message : 'บันทึกประวัติการแข่งไม่สำเร็จ',
        lastSyncedAt: '',
      },
    };
  }
}

export interface QuickAdminSessionAccount {
  playerId: string;
  userId: string;
  displayName: string;
  role: 'admin';
  coins: number;
  unlockedItems: LockerItemId[];
  equippedCloth: ClothThemeId;
  equippedCue: CueStyleId;
  careerStats: Record<string, unknown>;
}

export function createQuickAdminSessionAccount(): QuickAdminSessionAccount {
  return {
    playerId: 'SNK-ADMIN',
    userId: 'admin',
    displayName: 'Admin',
    role: 'admin',
    coins: 99999,
    unlockedItems: LOCKER_ITEMS.map((item) => item.id),
    equippedCloth: 'tournament-green',
    equippedCue: 'golden-rosewood',
    careerStats: {},
  };
}

export const SUPABASE_ACCOUNT_SQL_SNIPPET = `create table if not exists public.snooker_accounts (
  player_id text primary key,
  auth_uid text unique not null,
  display_name text not null,
  email text default '',
  avatar_id text not null default 'classic',
  coins int not null default 300,
  unlocked_items jsonb not null default '["cloth:tournament-green","cue:classic-ash"]'::jsonb,
  equipped_cloth text not null default 'tournament-green',
  equipped_cue text not null default 'classic-ash',
  career_stats jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.snooker_match_history (
  id uuid primary key default gen_random_uuid(),
  player_id text not null references public.snooker_accounts(player_id) on delete cascade,
  mode text not null check (mode in ('ai', 'local', 'online')),
  opponent_name text not null,
  result text not null check (result in ('win', 'loss', 'draw')),
  player_score int not null default 0,
  opponent_score int not null default 0,
  high_break int not null default 0,
  frames_summary text not null default '',
  coins_earned int not null default 0,
  played_at timestamptz not null default now()
);`;
