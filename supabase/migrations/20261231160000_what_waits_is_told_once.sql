-- What waits for a person is told to them once.
--
-- The "needs you" list (src/domain/needs-you) is read from data already
-- stored: a payment somebody says they made, a paid order not sent, an
-- unanswered message, a booking request, an event or booking coming up. For
-- the ones where somebody else is waiting, the person is told outside the
-- app: one email (and a push where they switched it on), one reminder after a
-- wait, then nothing more.
--
-- needs_you_told: one row per person, item and step, written BEFORE the step
-- is sent. The primary key is what makes "never twice": a second run, or two
-- runs at once, cannot write the same row again. A crash between the row and
-- the email loses that one email; it never sends two.
--
-- needs_you_start: one row, the moment this table came to exist. Only what
-- began to wait after it is told. Everything that was already waiting on the
-- day of the release stays on the list and is never mailed, so switching the
-- job on sends nothing to anyone.
--
-- All of it is the server's: RLS on, no policy, as push_subscriptions is.
--
-- Rollback: drop table public.needs_you_told; drop table public.needs_you_start;

create table if not exists public.needs_you_told (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- "claim:<payment id>", "order:<order id>", "message:<conversation id>:<read mark>" ...
  item_key text not null check (char_length(item_key) between 3 and 200),
  -- 'first', 'again', 'day', 'soon' (TellStep in src/config/needs-you.ts)
  step text not null check (char_length(step) between 1 and 20),
  told_at timestamp with time zone not null default now(),
  primary key (user_id, item_key, step)
);

comment on table public.needs_you_told is
  'Which step of which waiting item a person was already told about (service role only; src/domain/needs-you/tell.ts).';

alter table public.needs_you_told enable row level security;
revoke all on public.needs_you_told from anon, authenticated;
grant all on public.needs_you_told to service_role;

create table if not exists public.needs_you_start (
  only_one boolean primary key default true check (only_one),
  started_at timestamp with time zone not null default now()
);

comment on table public.needs_you_start is
  'When telling began: what was already waiting before this moment is never mailed. One row, ever.';

insert into public.needs_you_start default values on conflict (only_one) do nothing;

alter table public.needs_you_start enable row level security;
revoke all on public.needs_you_start from anon, authenticated;
grant all on public.needs_you_start to service_role;
