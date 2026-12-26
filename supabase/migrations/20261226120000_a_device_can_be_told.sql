-- A device can be told: web push.
--
-- A bot that finishes while its owner is elsewhere had no way to say so, and
-- neither had a person who wrote. public/sw.js could show a notification for
-- years, but nothing registered it and nothing kept an address to send to.
--
-- push_subscriptions: one row per browser or installed app that said yes. The
-- endpoint is the push service's address for that device, and the two keys
-- are what a message to it is encrypted with (RFC 8291), so the push service
-- carries it without being able to read it.
--
-- push_identity: the one key pair this site signs its pushes with (VAPID,
-- RFC 8292). Made by the server the first time it is needed, so no deploy
-- depends on somebody putting a key in an environment file. One row, ever.
-- Replacing it silently invalidates every subscription: do not.
--
-- Both are service role only, as companion_seats is: RLS on, no policy. The
-- routes check who is asking; nothing in a browser reads these tables.
--
-- Rollback: drop table public.push_subscriptions; drop table public.push_identity;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  -- What the person sees when they look at where they are told ("Firefox on Linux").
  device text,
  created_at timestamp with time zone not null default now(),
  -- The last time the push service took a message for this device.
  last_ok_at timestamp with time zone
);

create index if not exists push_subscriptions_user_id_idx
  on public.push_subscriptions (user_id);

comment on table public.push_subscriptions is
  'Devices that asked to be notified (web push). Read and written only by the service role.';

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

create table if not exists public.push_identity (
  only_one boolean primary key default true check (only_one),
  public_key text not null,
  private_key text not null,
  created_at timestamp with time zone not null default now()
);

comment on table public.push_identity is
  'The key pair this site signs web pushes with (VAPID). One row. Service role only.';

alter table public.push_identity enable row level security;
revoke all on public.push_identity from anon, authenticated;
