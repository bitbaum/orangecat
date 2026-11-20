-- The Workshop: one private room where all of a person's names can speak.
--
-- ADR-0014 gives one person several identities, each a whole account. The
-- Workshop is a conversation whose members are the holder and every identity
-- the holder holds, and nobody else: a place to draft, rehearse, or let one
-- name answer another. Its messages are ordinary messages, written by
-- whichever member the holder chose to speak as (the API checks the circle).
--
-- identity_workshops says which conversation is a holder's Workshop. Service
-- role only, as identity_links is: nothing a browser reads joins two names.
--
-- An identity leaves the Workshop the moment it stops being the holder's
-- alone: when its link is deleted (it was handed over, ADR-0014 D9) or when it
-- gets a way in of its own (lost_circle_at, D6a). Its new owner must never read
-- what the names said to each other.
--
-- Rollback: drop trigger identity_leaves_workshop_on_delete on
--   public.identity_links; drop trigger identity_leaves_workshop_on_loss on
--   public.identity_links; drop function public.identity_leaves_workshop();
--   drop table public.identity_workshops;

create table if not exists public.identity_workshops (
  holder_user_id uuid primary key references public.profiles (id) on delete cascade,
  conversation_id uuid not null unique references public.conversations (id) on delete cascade,
  created_at timestamp with time zone not null default now()
);
alter table public.identity_workshops enable row level security;
revoke all on public.identity_workshops from anon, authenticated;
comment on table public.identity_workshops is
  'Which conversation is a holder''s Workshop (ADR-0014). Service role only.';

create or replace function public.identity_leaves_workshop() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  delete from conversation_participants cp
  using identity_workshops w
  where w.holder_user_id = old.holder_user_id
    and cp.conversation_id = w.conversation_id
    and cp.user_id = old.identity_user_id;
  return null;
end;
$$;

drop trigger if exists identity_leaves_workshop_on_delete on public.identity_links;
create trigger identity_leaves_workshop_on_delete
  after delete on public.identity_links
  for each row execute function public.identity_leaves_workshop();

drop trigger if exists identity_leaves_workshop_on_loss on public.identity_links;
create trigger identity_leaves_workshop_on_loss
  after update of lost_circle_at on public.identity_links
  for each row when (new.lost_circle_at is not null and old.lost_circle_at is null)
  execute function public.identity_leaves_workshop();
