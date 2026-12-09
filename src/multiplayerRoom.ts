import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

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

export type OnlineBroadcastEvent =
  | { type: 'lobby_refresh' }
  | { type: 'match_start' }
  | { type: 'aim_update'; slotIndex: number; aimAngle: number; cueSpinX: number; cueSpinY: number }
  | { type: 'd_zone_place'; slotIndex: number; x: number; z: number }
  | {
      type: 'shot_fire';
      slotIndex: number;
      aimAngle: number;
      pullRatio: number;
      cueSpinX: number;
      cueSpinY: number;
      cueBallX: number;
      cueBallZ: number;
    }
  | { type: 'state_sync'; snapshot: unknown }
  | { type: 'foul_decision'; slotIndex: number; choice: 'play_self' | 'put_back'; snapshot?: unknown }
  | { type: 'next_frame'; slotIndex: number };

const CLIENT_ID_STORAGE_KEY = 'snooker_online_client_id_v1';

let cachedClient: SupabaseClient | null = null;
let inMemoryTabClientId: string | null = null;

const DEFAULT_SUPABASE_URL = 'https://vssajtryojyaaiqxjhrg.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_S_WFCBBs22hlyXJEx7eKEQ_X70K0SY7';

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

  const { error: insertErr } = await supabase.from('snooker_room_players').insert({
    room_code: cleanCode,
    client_id: clientId,
    slot_index: openSlot,
    player_name: params.playerName.trim() || `ผู้เล่น ${openSlot + 1}`,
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
  const pollTimer = window.setInterval(() => {
    if (!stopped && lastRoomStatus !== 'playing') {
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
      await channel.send({
        type: 'broadcast',
        event: 'game',
        payload: event,
      });
    },
    unsubscribe: async () => {
      stopped = true;
      window.clearInterval(pollTimer);
      await supabase.removeChannel(channel);
    },
  };
}
