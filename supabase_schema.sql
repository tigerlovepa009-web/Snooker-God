-- Snooker-God Multiplayer Room Schema for Supabase
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run

create table if not exists public.snooker_rooms (
  room_code text primary key,
  max_players int not null check (max_players between 2 and 4),
  best_of int not null check (best_of in (1, 3, 5)),
  host_client_id text not null,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
  cloth_theme text not null default 'tournament-green',
  created_at timestamptz not null default now()
);

create table if not exists public.snooker_room_players (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references public.snooker_rooms(room_code) on delete cascade,
  client_id text not null,
  slot_index int not null check (slot_index between 0 and 3),
  player_name text not null,
  avatar_id text not null default 'classic',
  is_host boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (room_code, slot_index),
  unique (room_code, client_id)
);

alter table public.snooker_rooms enable row level security;
alter table public.snooker_room_players enable row level security;

drop policy if exists "Allow anon read rooms" on public.snooker_rooms;
create policy "Allow anon read rooms" on public.snooker_rooms
  for select to anon, authenticated using (true);

drop policy if exists "Allow anon insert rooms" on public.snooker_rooms;
create policy "Allow anon insert rooms" on public.snooker_rooms
  for insert to anon, authenticated with check (true);

drop policy if exists "Allow anon update rooms" on public.snooker_rooms;
create policy "Allow anon update rooms" on public.snooker_rooms
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "Allow anon delete rooms" on public.snooker_rooms;
create policy "Allow anon delete rooms" on public.snooker_rooms
  for delete to anon, authenticated using (true);

drop policy if exists "Allow anon read room players" on public.snooker_room_players;
create policy "Allow anon read room players" on public.snooker_room_players
  for select to anon, authenticated using (true);

drop policy if exists "Allow anon insert room players" on public.snooker_room_players;
create policy "Allow anon insert room players" on public.snooker_room_players
  for insert to anon, authenticated with check (true);

drop policy if exists "Allow anon update room players" on public.snooker_room_players;
create policy "Allow anon update room players" on public.snooker_room_players
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "Allow anon delete room players" on public.snooker_room_players;
create policy "Allow anon delete room players" on public.snooker_room_players
  for delete to anon, authenticated using (true);

alter publication supabase_realtime add table public.snooker_rooms;
alter publication supabase_realtime add table public.snooker_room_players;
