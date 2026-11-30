-- DeskBuddy Cloud: Initial PostgreSQL Schema & Row Level Security
-- Safe to run on a fresh Supabase project.

create extension if not exists pgcrypto;

-- 1. User profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'DeskBuddy User',
  default_timezone text not null default 'Asia/Dhaka',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Registered DeskBuddy devices
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_uid text not null unique,
  name text not null default 'My DeskBuddy',
  hardware_profile text not null default 'ESP32-S3 Mini N4R2',
  oled_driver text not null default 'SSD1306 128x64',
  firmware_version text not null default '0.0.0',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint device_uid_format check (device_uid ~ '^[A-Za-z0-9_-]{6,48}$')
);

create index if not exists idx_devices_user_id on public.devices(user_id);

-- 3. Per-device hashed credentials (never exposed to browser clients)
create table if not exists public.device_credentials (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null unique references public.devices(id) on delete cascade,
  secret_hash text not null,
  secret_prefix text not null,
  last_rotated_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

-- 4. Device live status (reported honestly by device heartbeat)
create table if not exists public.device_status (
  device_id uuid primary key references public.devices(id) on delete cascade,
  is_online boolean not null default false,
  last_seen_at timestamptz,
  last_communication_at timestamptz,
  wifi_connected boolean not null default false,
  wifi_ssid text,
  wifi_rssi integer,
  ip_address text,
  current_emotion text not null default 'Normal',
  current_screen text not null default 'Face',
  uptime_seconds bigint not null default 0,
  firmware_version text not null default 'Not reported',
  free_heap integer,
  last_error text,
  updated_at timestamptz not null default now()
);

-- 5. Device configuration & settings (synced to ESP32)
create table if not exists public.device_settings (
  device_id uuid primary key references public.devices(id) on delete cascade,
  version integer not null default 1,
  emotion_config jsonb not null default '{
    "emotion": "Happy",
    "eyeShape": "classic",
    "mouthExpression": "smile",
    "eyeSize": 1,
    "eyeSpacing": 1,
    "blinkSpeedMs": 850,
    "eyeSpeed": 1,
    "durationSeconds": 0,
    "randomEmotionMode": false,
    "idleEmotionMode": true
  }'::jsonb,
  clock_config jsonb not null default '{
    "format": "12-hour",
    "timezone": "Asia/Dhaka",
    "dateFormat": "EEE, dd MMM yyyy",
    "autoNtpSync": true,
    "syncOnReconnect": true,
    "utcOffsetSeconds": 21600
  }'::jsonb,
  display_config jsonb not null default '{
    "brightness": 82,
    "eyeAnimationSpeed": 1,
    "blinkIntervalMs": 850,
    "animationEnabled": true,
    "defaultScreen": "Face",
    "idleScreen": "Face",
    "screenTimeoutSeconds": 0,
    "startupAnimation": true,
    "sleepMode": false,
    "wakeBehavior": "Touch or command"
  }'::jsonb,
  personality_config jsonb not null default '{
    "robotName": "DeskBuddy",
    "greetingMessage": "Hey there! Ready to make today awesome?",
    "startupGreeting": "I am back. Missed me?",
    "randomGreetings": false,
    "idleBehavior": "Blink & look around",
    "defaultEmotion": "Happy",
    "autoMoodChanges": true
  }'::jsonb,
  weather_config jsonb not null default '{
    "city": "Dhaka",
    "latitude": 23.8103,
    "longitude": 90.4125,
    "refreshIntervalMinutes": 30,
    "showOnOled": true
  }'::jsonb,
  updated_at timestamptz not null default now()
);

-- 6. Saved custom emotion presets
create table if not exists public.emotion_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid references public.devices(id) on delete set null,
  name text not null,
  emotion text not null,
  eye_shape text not null default 'classic',
  mouth_expression text not null default 'smile',
  eye_size numeric(4,2) not null default 1.00,
  eye_spacing numeric(4,2) not null default 1.00,
  blink_speed_ms integer not null default 850,
  eye_speed numeric(4,2) not null default 1.00,
  duration_seconds integer not null default 0,
  created_at timestamptz not null default now(),
  constraint emotion_preset_name_len check (char_length(name) between 1 and 40)
);

create index if not exists idx_emotion_presets_user on public.emotion_presets(user_id);

-- 7. Command queue (ESP32 polls pending commands)
create table if not exists public.command_queue (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  command_type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  priority integer not null default 5,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  dispatched_at timestamptz,
  acked_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  constraint command_status_check check (status in ('pending', 'dispatched', 'acked', 'failed', 'expired'))
);

create index if not exists idx_command_queue_device_status on public.command_queue(device_id, status, created_at);

-- 8. Command history (completed/expired/failed audit trail)
create table if not exists public.command_history (
  id uuid primary key default gen_random_uuid(),
  command_id uuid not null,
  device_id uuid not null references public.devices(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  command_type text not null,
  payload jsonb not null default '{}'::jsonb,
  final_status text not null,
  attempts integer not null default 0,
  error_message text,
  device_response jsonb,
  created_at timestamptz not null,
  completed_at timestamptz not null default now()
);

create index if not exists idx_command_history_device on public.command_history(device_id, completed_at desc);

-- 9. Notifications (messages, alarms, focus timers)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'message',
  title text not null,
  body text not null default '',
  duration_seconds integer not null default 12,
  delivery_status text not null default 'queued',
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notification_kind_check check (kind in ('message', 'alarm', 'pomodoro', 'countdown', 'system')),
  constraint notification_status_check check (delivery_status in ('queued', 'dispatched', 'delivered', 'failed', 'expired', 'local'))
);

create index if not exists idx_notifications_device on public.notifications(device_id, created_at desc);

-- 10. Scheduled reminders & visual alarms
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  message text not null default '',
  kind text not null default 'reminder',
  scheduled_for timestamptz not null,
  repeat_rule text not null default 'once',
  enabled boolean not null default true,
  triggered_at timestamptz,
  created_at timestamptz not null default now(),
  constraint reminder_kind_check check (kind in ('reminder', 'alarm')),
  constraint reminder_repeat_check check (repeat_rule in ('once', 'daily', 'weekdays'))
);

create index if not exists idx_reminders_due on public.reminders(device_id, enabled, scheduled_for);

-- 11. Firmware catalog (for OTA preparation & version tracking)
create table if not exists public.firmware_versions (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  hardware_target text not null default 'ESP32-S3 Mini N4R2',
  release_notes text not null default '',
  checksum_sha256 text not null default '',
  download_url text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.firmware_versions (version, hardware_target, release_notes, is_active)
values ('1.0.0', 'ESP32-S3 Mini N4R2', 'Initial DeskBuddy Cloud firmware with OLED animations, TTP223 touch, NTP clock, Open-Meteo weather, and HTTPS command polling.', true)
on conflict (version) do nothing;

-- 12. DB-backed API rate limiting
create table if not exists public.api_rate_limits (
  rate_key text primary key,
  window_start timestamptz not null default now(),
  request_count integer not null default 1
);

create or replace function public.check_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security definer
as $$
declare
  v_now timestamptz := now();
  v_row public.api_rate_limits%rowtype;
begin
  select * into v_row from public.api_rate_limits where rate_key = p_key for update;

  if not found then
    insert into public.api_rate_limits(rate_key, window_start, request_count)
    values (p_key, v_now, 1);
    return true;
  end if;

  if v_row.window_start + make_interval(secs => p_window_seconds) <= v_now then
    update public.api_rate_limits
    set window_start = v_now, request_count = 1
    where rate_key = p_key;
    return true;
  end if;

  if v_row.request_count >= p_limit then
    return false;
  end if;

  update public.api_rate_limits
  set request_count = request_count + 1
  where rate_key = p_key;
  return true;
end;
$$;

-- Trigger to auto-create profile on user signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1), 'DeskBuddy User'))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Helper function for RLS ownership
create or replace function public.user_owns_device(p_device_id uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.devices d
    where d.id = p_device_id and d.user_id = auth.uid()
  );
$$;

-- Enable Row Level Security across all tables
alter table public.profiles enable row level security;
alter table public.devices enable row level security;
alter table public.device_credentials enable row level security;
alter table public.device_status enable row level security;
alter table public.device_settings enable row level security;
alter table public.emotion_presets enable row level security;
alter table public.command_queue enable row level security;
alter table public.command_history enable row level security;
alter table public.notifications enable row level security;
alter table public.reminders enable row level security;
alter table public.firmware_versions enable row level security;
alter table public.api_rate_limits enable row level security;

-- Revoke client access to sensitive credential & rate limit tables
revoke all on public.device_credentials from anon, authenticated;
revoke all on public.api_rate_limits from anon, authenticated;

-- RLS Policies
create policy "profiles_own_select" on public.profiles for select using (auth.uid() = id);
create policy "profiles_own_update" on public.profiles for update using (auth.uid() = id);

create policy "devices_own_all" on public.devices
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "device_status_own_select" on public.device_status
  for select using (public.user_owns_device(device_id));

create policy "device_settings_own_all" on public.device_settings
  for all using (public.user_owns_device(device_id)) with check (public.user_owns_device(device_id));

create policy "emotion_presets_own_all" on public.emotion_presets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "command_queue_own_select" on public.command_queue
  for select using (auth.uid() = user_id and public.user_owns_device(device_id));

create policy "command_history_own_select" on public.command_history
  for select using (auth.uid() = user_id and public.user_owns_device(device_id));

create policy "notifications_own_all" on public.notifications
  for all using (auth.uid() = user_id and public.user_owns_device(device_id))
  with check (auth.uid() = user_id and public.user_owns_device(device_id));

create policy "reminders_own_all" on public.reminders
  for all using (auth.uid() = user_id and public.user_owns_device(device_id))
  with check (auth.uid() = user_id and public.user_owns_device(device_id));

create policy "firmware_versions_read_authenticated" on public.firmware_versions
  for select to authenticated using (is_active = true);

-- Realtime publications (idempotent)
do $$
begin
  alter publication supabase_realtime add table public.device_status;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.command_queue;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.device_settings;
exception when duplicate_object then null;
end $$;
