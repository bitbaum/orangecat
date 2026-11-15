-- Delivered, read and when; delete for me; what an edited message said.
--
-- Until now "delivered" meant only "stored", read was one moment per person
-- per conversation (last_read_at, overwritten each time), an edit overwrote
-- the words, and deleting was only for everyone.
--
-- 1. last_delivered_at: when this person's device last received the
--    conversation (the sender's second tick), as last_read_at is for reading.
-- 2. message_receipt_marks: a short log of those moments, one row each time a
--    person's device received or read something NEW (not on every open), so
--    "Message info" can say when each message reached and was read by each
--    person. A message's time is the first mark at or after it was sent.
-- 3. message_hidden: "Delete for me". The message stays for everyone else.
-- 4. message_edits: what a message said before each edit. Deleting a message
--    for everyone removes its edits with its words.
--
-- Size: a mark is ~60 bytes and is written only when there was something new
-- to receive or read; an edit row is the old words. All of it is removed with
-- its conversation or message.
--
-- Service role only (RLS on, no policy): the API decides who may read what.
--
-- Rollback: drop table public.message_edits, public.message_hidden,
--   public.message_receipt_marks; alter table public.conversation_participants
--   drop column last_delivered_at;

alter table public.conversation_participants
  add column if not exists last_delivered_at timestamp with time zone;

create table if not exists public.message_receipt_marks (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('delivered', 'read')),
  at timestamp with time zone not null default now()
);
create index if not exists message_receipt_marks_lookup
  on public.message_receipt_marks (conversation_id, kind, at);
alter table public.message_receipt_marks enable row level security;
revoke all on public.message_receipt_marks from anon, authenticated;
comment on table public.message_receipt_marks is
  'When each person received or read something new in a conversation. Service role only.';

create table if not exists public.message_hidden (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  hidden_at timestamp with time zone not null default now(),
  primary key (message_id, user_id)
);
create index if not exists message_hidden_user on public.message_hidden (user_id);
alter table public.message_hidden enable row level security;
revoke all on public.message_hidden from anon, authenticated;
comment on table public.message_hidden is
  'Messages a person deleted for themselves only. Service role only.';

create table if not exists public.message_edits (
  id bigint generated always as identity primary key,
  message_id uuid not null references public.messages (id) on delete cascade,
  body text not null,
  replaced_at timestamp with time zone not null default now()
);
create index if not exists message_edits_message on public.message_edits (message_id, replaced_at);
alter table public.message_edits enable row level security;
revoke all on public.message_edits from anon, authenticated;
comment on table public.message_edits is
  'What a message said before each edit, readable by its conversation. Service role only.';
