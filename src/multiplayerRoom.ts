import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { FoulOptionChoice } from './playerSystem';

export interface OnlineRoomRow {
  room_code: string;
  max_players: number;
  best_of: 1 | 3 | 5;
  host_client_id: string;
  status: 'waiting' | 'playing' | 'finished';
  cloth_theme: string;
}

export interface OnlineRoomPlayerRow {
  id: string;
  room_code: string;
  client_id: string;
  slot_index: number;
  player_name: string;
  avatar_id: string;
  is_host: boolean;
}

export interface OnlineRoomSession {
  room: OnlineRoomRow;
  players: OnlineRoomPlayerRow[];
  mySlotIndex: number;
  isHost: boolean;
}

export interface BallTickItem {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  pocketedId: string | null;
  pocketStage: string;
  spinVx?: number;
  spinVz?: number;
  spinSide?: number;
  spinSideVel?: number;
  pocketSlot?: number;
  pocketEntryX?: number;
  pocketEntryZ?: number;
  pocketEntrySpeed?: number;
}

export interface SoundEventItem {
  seq: number;
  shotId: string;
  type: 'hit' | 'cushion' | 'pot' | 'rail';
  ballIds: string[];
  intensity: number;
  t: number;
}

export type OnlineBroadcastEvent =
  | { type: 'lobby_refresh' }
  | { type: 'match_start' }
  | { type: 'aim_update'; slotIndex: number; aimAngle: number; cueSpinX: number; cueSpinY: number }
  | { type: 'd_zone_place'; slotIndex: number; x: number; z: number }
  | {
      type: 'shot_fire';
      shotId: string;
      slotIndex: number;
      aimAngle: number;
      pullRatio: number;
      cueSpinX: number;
      cueSpinY: number;
      cueBallX: number;
      cueBallZ: number;
    }
  | {
      type: 'balls_tick';
      seq: number;
      shotId: string;
      t: number;
      final?: boolean;
      balls: BallTickItem[];
      soundEvents?: SoundEventItem[];
    }
  | { type: 'sound_events'; shotId: string; events: SoundEventItem[] }
  | { type: 'state_sync'; shotId?: string; snapshot: unknown }
  | { type: 'foul_decision'; slotIndex: number; choice: FoulOptionChoice; snapshot?: unknown }
  | { type: 'next_frame'; slotIndex: number; resetMatch?: boolean; snapshot?: unknown };

const CLIENT_ID_STORAGE_KEY = 'snooker_online_client_id_v1';

let cachedClient: SupabaseClient | null = null;
let inMemoryTabClientId: string | null = null;

const DEFAULT_SUPABASE_URL = 'https://vssajtryojyaaiqxjhrg.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_S_WFCBBs22hlyXJEx7eKEQ_X70K0SY7';

export const SHOOTER_STREAM_CONFIG = {
  tickIntervalMs: 50, // ~20 Hz regular tick stream
  immediateCooldownMs: 40, // max peak = 1000 / 40 = 25 ticks/s on collision/pot bursts
  finalRepeatCount: 3,
  finalRepeatGapMs: 40,
  stateSyncDelayAfterFinalMs: 100, // send state_sync ~100ms after the 3rd final tick
} as const;

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const url =
    env.VITE_SUPABASE_URL ||
    env.NEXT_PUBLIC_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL;
  const key =
    env.VITE_SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  cachedClient = createClient(url, key, {
    realtime: {
      // Peak shooter stream is 25 ticks/s (40ms immediate cooldown) + occasional sound/state_sync;
      // 30 eventsPerSecond gives headroom. Actual server rate limit depends on your Supabase plan.
      params: { eventsPerSecond: 30 },
    },
  });
  return cachedClient;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseClient() !== null;
}

export function getOrCreateTabClientId(): string {
  if (inMemoryTabClientId) return inMemoryTabClientId;
  inMemoryTabClientId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return inMemoryTabClientId;
}

async function fetchRoomAndPlayers(
  supabase: SupabaseClient,
  roomCode: string,
): Promise<{ room: OnlineRoomRow; players: OnlineRoomPlayerRow[] } | null> {
  const { data: room, error: roomErr } = await supabase
    .from('snooker_rooms')
    .select('*')
    .eq('room_code', roomCode)
    .maybeSingle();

  if (roomErr) throw roomErr;
  if (!room) return null;

  const { data: players, error: playersErr } = await supabase
    .from('snooker_room_players')
    .select('*')
    .eq('room_code', roomCode)
    .order('slot_index', { ascending: true });

  if (playersErr) throw playersErr;
  return {
    room: room as OnlineRoomRow,
    players: (players ?? []) as OnlineRoomPlayerRow[],
  };
}

export async function createOnlineRoom(params: {
  maxPlayers: number;
  bestOf: 1 | 3 | 5;
  clothTheme: string;
  playerName: string;
  avatarId: string;
}): Promise<OnlineRoomSession> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('ยังไม่ได้ตั้งค่า Supabase URL / Key');
  }
  const clientId = getOrCreateTabClientId();
  const maxPlayers = Math.max(2, Math.min(4, Math.round(params.maxPlayers)));

  let roomCode = '';
  let createdRoom: OnlineRoomRow | null = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = String(Math.floor(1000 + Math.random() * 9000));
    const { data, error } = await supabase
      .from('snooker_rooms')
      .insert({
        room_code: candidate,
        max_players: maxPlayers,
        best_of: params.bestOf,
        host_client_id: clientId,
        status: 'waiting',
        cloth_theme: params.clothTheme,
      })
      .select()
      .single();

    if (!error && data) {
      roomCode = candidate;
      createdRoom = data as OnlineRoomRow;
      break;
    }
  }

  if (!createdRoom || !roomCode) {
    throw new Error('ไม่สามารถสร้างเลขห้องได้ กรุณาลองใหม่อีกครั้ง');
  }

  const { data: playerRow, error: playerErr } = await supabase
    .from('snooker_room_players')
    .insert({
      room_code: roomCode,
      client_id: clientId,
      slot_index: 0,
      player_name: params.playerName.trim() || 'ผู้เล่น 1',
      avatar_id: params.avatarId || 'classic',
      is_host: true,
    })
    .select()
    .single();

  if (playerErr || !playerRow) {
    await supabase.from('snooker_rooms').delete().eq('room_code', roomCode);
    throw new Error(playerErr?.message || 'ไม่สามารถเข้าห้องที่สร้างได้');
  }

  return {
    room: createdRoom,
    players: [playerRow as OnlineRoomPlayerRow],
    mySlotIndex: 0,
    isHost: true,
  };
}

export async function joinOnlineRoom(params: {
  roomCode: string;
  playerName: string;
  avatarId: string;
}): Promise<OnlineRoomSession> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('ยังไม่ได้ตั้งค่า Supabase URL / Key');
  }
  const cleanCode = params.roomCode.replace(/\D+/g, '');
  if (!cleanCode) {
    throw new Error('กรุณากรอกเลขห้องเป็นตัวเลข');
  }
  const clientId = getOrCreateTabClientId();

  const snapshot = await fetchRoomAndPlayers(supabase, cleanCode);
  if (!snapshot) {
    throw new Error(`ไม่พบห้องเลข ${cleanCode}`);
  }
  const { room, players } = snapshot;

  const existing = players.find((p) => p.client_id === clientId);
  if (existing) {
    return {
      room,
      players,
      mySlotIndex: existing.slot_index,
      isHost: existing.is_host,
    };
  }

  if (room.status !== 'waiting') {
    throw new Error(`ห้อง ${cleanCode} เริ่มเกมไปแล้ว`);
  }

  const usedSlots = new Set(players.map((p) => p.slot_index));
  let openSlot = -1;
  for (let i = 0; i < room.max_players; i++) {
    if (!usedSlots.has(i)) {
      openSlot = i;
      break;
    }
  }
  if (openSlot < 0) {
    throw new Error(`ห้อง ${cleanCode} เต็มแล้ว (${players.length}/${room.max_players})`);
  }

  const distinctName = resolveDistinctJoinName(
    params.playerName,
    openSlot,
    players.map((p) => p.player_name),
  );

  const { error: insertErr } = await supabase.from('snooker_room_players').insert({
    room_code: cleanCode,
    client_id: clientId,
    slot_index: openSlot,
    player_name: distinctName,
    avatar_id: params.avatarId || 'classic',
    is_host: false,
  });

  if (insertErr) {
    throw new Error('เข้าห้องไม่สำเร็จ (ช่องอาจถูกแย่งไปพอดี) กรุณาลองใหม่');
  }

  const updated = await fetchRoomAndPlayers(supabase, cleanCode);
  if (!updated) {
    throw new Error('ไม่พบข้อมูลห้องหลังเข้าร่วม');
  }

  return {
    room: updated.room,
    players: updated.players,
    mySlotIndex: openSlot,
    isHost: false,
  };
}

export async function startOnlineRoomMatch(roomCode: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase
    .from('snooker_rooms')
    .update({ status: 'playing' })
    .eq('room_code', roomCode);
  if (error) throw error;
}

export async function leaveOnlineRoom(roomCode: string, isHost: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase || !roomCode) return;
  const clientId = getOrCreateTabClientId();
  if (isHost) {
    await supabase.from('snooker_rooms').delete().eq('room_code', roomCode);
  } else {
    await supabase
      .from('snooker_room_players')
      .delete()
      .eq('room_code', roomCode)
      .eq('client_id', clientId);
  }
}

export interface RoomSubscriptionHandle {
  sendBroadcast: (event: OnlineBroadcastEvent) => Promise<void>;
  unsubscribe: () => Promise<void>;
}

export function subscribeToOnlineRoom(
  roomCode: string,
  handlers: {
    onRoomStateChange: (room: OnlineRoomRow | null, players: OnlineRoomPlayerRow[]) => void;
    onBroadcast: (event: OnlineBroadcastEvent) => void;
  },
): RoomSubscriptionHandle {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      sendBroadcast: async () => {},
      unsubscribe: async () => {},
    };
  }

  const refresh = async () => {
    try {
      const data = await fetchRoomAndPlayers(supabase, roomCode);
      if (!data) {
        lastRoomStatus = '';
        handlers.onRoomStateChange(null, []);
      } else {
        lastRoomStatus = data.room.status;
        handlers.onRoomStateChange(data.room, data.players);
      }
    } catch {}
  };

  let stopped = false;
  let lastRoomStatus = '';
  let pollTick = 0;
  const pollTimer = window.setInterval(() => {
    if (stopped) return;
    pollTick += 1;
    if (lastRoomStatus !== 'playing' || pollTick % 3 === 0) {
      void refresh();
    }
  }, 1500);

  const channel: RealtimeChannel = supabase
    .channel(`snooker-room-${roomCode}`, {
      config: { broadcast: { self: false } },
    })
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'snooker_room_players',
        filter: `room_code=eq.${roomCode}`,
      },
      () => {
        void refresh();
      },
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'snooker_rooms',
        filter: `room_code=eq.${roomCode}`,
      },
      () => {
        void refresh();
      },
    )
    .on('broadcast', { event: 'game' }, ({ payload }) => {
      if (payload && typeof payload === 'object') {
        const evt = payload as OnlineBroadcastEvent;
        if (evt.type === 'lobby_refresh') {
          void refresh();
          return;
        }
        handlers.onBroadcast(evt);
      }
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void refresh();
        void channel.send({
          type: 'broadcast',
          event: 'game',
          payload: { type: 'lobby_refresh' },
        });
      }
    });

  return {
    sendBroadcast: async (event: OnlineBroadcastEvent) => {
      const status = await channel.send({
        type: 'broadcast',
        event: 'game',
        payload: event,
      });
      if (status !== 'ok') {
        throw new Error(`Supabase broadcast status: ${status}`);
      }
    },
    unsubscribe: async () => {
      stopped = true;
      window.clearInterval(pollTimer);
      await supabase.removeChannel(channel);
    },
  };
}

export const SPECTATOR_INTERP_CONFIG = {
  delayMs: 80,
  maxExtrapolateMs: 100,
  staleTimeoutMs: 1500,
  noFirstTickTimeoutMs: 2500,
} as const;

export interface BufferedBallTick {
  seq: number;
  shotId: string;
  t: number;
  recvMs: number;
  final: boolean;
  balls: Map<string, BallTickItem>;
}

export interface SpectatorShotBuffer {
  shotId: string;
  highestSeq: number;
  baseLocalMs: number | null;
  lastRecvMs: number;
  finalReceived: boolean;
  ticks: BufferedBallTick[];
  seenSoundSeqs: Set<number>;
}

export function createSpectatorShotBuffer(shotId: string, nowMs: number): SpectatorShotBuffer {
  return {
    shotId,
    highestSeq: 0,
    baseLocalMs: null,
    lastRecvMs: nowMs,
    finalReceived: false,
    ticks: [],
    seenSoundSeqs: new Set<number>(),
  };
}

export function pushBallTickToBuffer(
  buffer: SpectatorShotBuffer,
  packet: {
    seq: number;
    shotId: string;
    t: number;
    final?: boolean;
    balls: readonly BallTickItem[];
  },
  recvMs: number,
): boolean {
  if (!packet || packet.shotId !== buffer.shotId) return false;
  if (packet.seq <= buffer.highestSeq) return false;

  buffer.highestSeq = packet.seq;
  buffer.lastRecvMs = recvMs;
  if (packet.final) buffer.finalReceived = true;

  const candidateBase = recvMs - packet.t * 1000;
  if (buffer.baseLocalMs === null) {
    buffer.baseLocalMs = candidateBase;
  } else {
    // Clamp per-tick clock anchor adjustment to +/-15 ms to resist network jitter while tracking slow-mo
    const delta = Math.max(-15, Math.min(15, candidateBase - buffer.baseLocalMs));
    buffer.baseLocalMs += delta;
  }

  const ballsMap = new Map<string, BallTickItem>();
  for (const b of packet.balls) {
    ballsMap.set(b.id, b);
  }

  buffer.ticks.push({
    seq: packet.seq,
    shotId: packet.shotId,
    t: packet.t,
    recvMs,
    final: Boolean(packet.final),
    balls: ballsMap,
  });

  // Keep buffer bounded (~32 recent ticks) while preserving interpolation window
  if (buffer.ticks.length > 32) {
    buffer.ticks.splice(0, buffer.ticks.length - 32);
  }
  return true;
}

export function extractNewSoundEvents(
  buffer: SpectatorShotBuffer,
  events: readonly SoundEventItem[] | undefined,
): SoundEventItem[] {
  if (!events || events.length === 0) return [];
  const fresh: SoundEventItem[] = [];
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  for (const ev of sorted) {
    if (ev.shotId !== buffer.shotId) continue;
    if (buffer.seenSoundSeqs.has(ev.seq)) continue;
    buffer.seenSoundSeqs.add(ev.seq);
    fresh.push(ev);
  }
  return fresh;
}

export function getSpectatorTargetSimTime(
  buffer: SpectatorShotBuffer,
  nowMs: number,
  delayMs = SPECTATOR_INTERP_CONFIG.delayMs,
): number | null {
  if (buffer.baseLocalMs === null) return null;
  return (nowMs - delayMs - buffer.baseLocalMs) / 1000;
}

export function sampleInterpolatedBalls(
  buffer: SpectatorShotBuffer,
  nowMs: number,
  delayMs = SPECTATOR_INTERP_CONFIG.delayMs,
  maxExtrapolateMs = SPECTATOR_INTERP_CONFIG.maxExtrapolateMs,
): Map<string, BallTickItem> | null {
  const ticks = buffer.ticks;
  if (ticks.length === 0 || buffer.baseLocalMs === null) return null;

  const latest = ticks[ticks.length - 1];
  if (buffer.finalReceived && nowMs - latest.recvMs >= delayMs) {
    return new Map(latest.balls);
  }

  const targetSimTime = getSpectatorTargetSimTime(buffer, nowMs, delayMs) ?? latest.t;
  const earliest = ticks[0];

  if (targetSimTime <= earliest.t) {
    return new Map(earliest.balls);
  }

  if (targetSimTime >= latest.t) {
    if (latest.final) {
      return new Map(latest.balls);
    }
    const extraSec = Math.min(maxExtrapolateMs / 1000, Math.max(0, targetSimTime - latest.t));
    const out = new Map<string, BallTickItem>();
    for (const [id, b] of latest.balls.entries()) {
      if (b.pocketedId || extraSec <= 0) {
        out.set(id, b);
      } else {
        out.set(id, {
          ...b,
          x: b.x + b.vx * extraSec,
          z: b.z + b.vz * extraSec,
        });
      }
    }
    return out;
  }

  let tickA = earliest;
  let tickB = latest;
  for (let i = 0; i < ticks.length - 1; i++) {
    if (ticks[i].t <= targetSimTime && ticks[i + 1].t >= targetSimTime) {
      tickA = ticks[i];
      tickB = ticks[i + 1];
      break;
    }
  }

  const span = Math.max(1e-5, tickB.t - tickA.t);
  const alpha = Math.min(1, Math.max(0, (targetSimTime - tickA.t) / span));
  const out = new Map<string, BallTickItem>();

  for (const [id, bB] of tickB.balls.entries()) {
    const bA = tickA.balls.get(id);
    if (!bA || (bA.pocketedId !== bB.pocketedId && bB.pocketedId !== null)) {
      out.set(id, bB);
      continue;
    }
    out.set(id, {
      ...bB,
      id,
      x: bA.x + (bB.x - bA.x) * alpha,
      y: bA.y + (bB.y - bA.y) * alpha,
      z: bA.z + (bB.z - bA.z) * alpha,
      vx: bA.vx + (bB.vx - bA.vx) * alpha,
      vz: bA.vz + (bB.vz - bA.vz) * alpha,
      pocketedId: bB.pocketedId,
      pocketStage: bB.pocketStage,
    });
  }
  return out;
}

export interface PendingStateSyncController<TSnapshot = unknown> {
  schedule: (shotId: string, snapshot: TSnapshot, delayMs: number) => void;
  flush: () => boolean;
  discard: () => void;
  hasPending: () => boolean;
}

export function createPendingStateSyncController<TSnapshot = unknown>(
  onSend: (shotId: string, snapshot: TSnapshot) => void,
): PendingStateSyncController<TSnapshot> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { shotId: string; snapshot: TSnapshot } | null = null;

  const flush = (): boolean => {
    if (!pending) return false;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const item = pending;
    pending = null;
    onSend(item.shotId, item.snapshot);
    return true;
  };

  const discard = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pending = null;
  };

  const schedule = (shotId: string, snapshot: TSnapshot, delayMs: number): void => {
    if (pending) {
      flush();
    }
    pending = { shotId, snapshot };
    timer = setTimeout(() => {
      timer = null;
      const item = pending;
      pending = null;
      if (item) {
        onSend(item.shotId, item.snapshot);
      }
    }, delayMs);
  };

  return {
    schedule,
    flush,
    discard,
    hasPending: () => pending !== null,
  };
}

export interface StateSyncRoutingContext {
  playPhase: string;
  shotRole: 'shooter' | 'spectator' | null;
  shotRoleShotId: string;
  olderShotIds?: ReadonlySet<string>;
}

export type StateSyncRouteAction = 'queue_pending' | 'apply_now' | 'drop';

export function routeIncomingStateSync(
  ctx: StateSyncRoutingContext,
  eventShotId?: string,
): StateSyncRouteAction {
  const inActiveShotPhase = ctx.playPhase === 'rolling' || ctx.playPhase === 'shooting';

  if (ctx.shotRole === 'spectator' && inActiveShotPhase) {
    if (eventShotId && ctx.shotRoleShotId && eventShotId !== ctx.shotRoleShotId) {
      return 'drop';
    }
    return 'queue_pending';
  }

  if (ctx.shotRole === 'shooter' && inActiveShotPhase) {
    if (!eventShotId || eventShotId !== ctx.shotRoleShotId) {
      return 'drop';
    }
  }

  if (eventShotId && ctx.olderShotIds?.has(eventShotId)) {
    return 'drop';
  }

  return 'apply_now';
}

export interface FrameAdvancePermissionContext {
  isOnline: boolean;
  mySlotIndex: number;
  winnerIndex: number | null;
  isMatchDone: boolean;
  winnerName: string;
}

export interface FrameAdvanceUiState {
  canAdvance: boolean;
  buttonText: string;
  waitingMessage: string | null;
}

export function resolveFrameAdvanceUiState(
  ctx: FrameAdvancePermissionContext,
): FrameAdvanceUiState {
  const actionLabel = ctx.isMatchDone ? 'แข่งแมตช์ใหม่อีกครั้ง' : 'เล่นเฟรมถัดไป';
  if (!ctx.isOnline) {
    return {
      canAdvance: true,
      buttonText: actionLabel,
      waitingMessage: null,
    };
  }
  const isWinner = ctx.winnerIndex !== null && ctx.mySlotIndex === ctx.winnerIndex;
  if (isWinner) {
    return {
      canAdvance: true,
      buttonText: actionLabel,
      waitingMessage: null,
    };
  }
  const safeWinner = ctx.winnerName.trim() || 'ผู้ชนะ';
  return {
    canAdvance: false,
    buttonText: actionLabel,
    waitingMessage: ctx.isMatchDone
      ? `รอ ${safeWinner} กดเริ่มแมตช์ใหม่...`
      : `รอ ${safeWinner} กดเล่นเฟรมถัดไป...`,
  };
}

export interface OnlineTurnAuthorityContext {
  isOnline: boolean;
  mySlotIndex: number;
  activePlayerIndex: number;
  awaitingStateSync: boolean;
  shotRole: 'shooter' | 'spectator' | null;
}

export function canLocalOnlinePlayerAct(ctx: OnlineTurnAuthorityContext): boolean {
  if (!ctx.isOnline) return true;
  if (ctx.awaitingStateSync) return false;
  if (ctx.shotRole !== null) return false;
  return ctx.activePlayerIndex === ctx.mySlotIndex;
}

export function shouldRunAuthoritativeShotTimeout(ctx: OnlineTurnAuthorityContext): boolean {
  if (!ctx.isOnline) return true;
  if (ctx.awaitingStateSync || ctx.shotRole !== null) return false;
  return ctx.activePlayerIndex === ctx.mySlotIndex;
}

export function resolveDistinctJoinName(
  rawName: string,
  openSlot: number,
  existingNames: readonly string[],
): string {
  const clean = rawName.trim().replace(/\s+/g, ' ').slice(0, 18);
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  const seatNum = Math.max(1, Math.round(openSlot) + 1);

  if (!clean) {
    let n = seatNum;
    while (taken.has(`ผู้เล่น ${n}`.toLowerCase())) n += 1;
    return `ผู้เล่น ${n}`;
  }

  if (!taken.has(clean.toLowerCase())) {
    return clean;
  }

  if (/^player\s*\d*$/i.test(clean)) {
    let n = seatNum;
    while (taken.has(`player ${n}`)) n += 1;
    return `Player ${n}`;
  }

  if (/^ผู้เล่น(\s*\d+)?$/.test(clean)) {
    let n = seatNum;
    while (taken.has(`ผู้เล่น ${n}`)) n += 1;
    return `ผู้เล่น ${n}`;
  }

  let suffix = seatNum;
  while (taken.has(`${clean} (${suffix})`.toLowerCase())) suffix += 1;
  return `${clean} (${suffix})`.slice(0, 18);
}

