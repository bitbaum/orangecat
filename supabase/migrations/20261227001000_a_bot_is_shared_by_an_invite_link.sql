-- A private bot is shared by an invite link.
--
-- A bot was either public (anyone, and listed) or its owner's alone. There
-- was no way to give it to a colleague or a friend. Now its owner can make an
-- invite link: whoever opens it while signed in and says yes gets the bot in
-- their own list. They talk to it in chats of their own, which its owner
-- cannot read (the owner's view of other people's conversations was removed
-- on 2026-09-15), and they may copy it. They cannot change it, and it has
-- its owner's abilities only when its owner talks to it.
--
-- bot_share_links: one per bot, made when the owner first asks. The token is
-- sealed with the cipher bot_connections uses (AES-256-GCM,
-- WEBHOOK_SECRET_KEY), so the owner can be shown the link again and a copy of
-- the database does not open any bot. A new link replaces the token; `accepting`
-- false keeps the people and stops new ones. Service role only.
--
-- bot_shares: who took an invitation. owner_id is written with the row so
-- the policy below needs no look back at ai_assistants (that would loop:
-- the bots' own policy reads this table). Read by its two people; written
-- only by the service role, through the routes.
--
-- Rollback:
--   drop policy "AI assistants viewable if public, owned or shared" on public.ai_assistants;
--   create policy "AI assistants viewable if public or owned" on public.ai_assistants for select
--     using (((status = 'active'::public.ai_assistant_status) and (is_public = true))
--            or ((select auth.uid()) = user_id));
--   drop table public.bot_shares;
--   drop table public.bot_share_links;

create table if not exists public.bot_share_links (
  assistant_id uuid primary key references public.ai_assistants (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  token_encrypted text not null,
  accepting boolean not null default true,
  created_at timestamp with time zone not null default now(),
  renewed_at timestamp with time zone not null default now()
);

comment on table public.bot_share_links is
  'The invite link of a bot, its token sealed. Read and written only by the service role.';

alter table public.bot_share_links enable row level security;

revoke all on table public.bot_share_links from anon, authenticated;
grant all on table public.bot_share_links to service_role;

create table if not exists public.bot_shares (
  assistant_id uuid not null references public.ai_assistants (id) on delete cascade,
  -- The person the bot is shared with.
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The bot's owner when the invitation was taken.
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamp with time zone not null default now(),
  primary key (assistant_id, user_id),
  constraint bot_shares_not_with_its_owner check (user_id <> owner_id)
);

create index if not exists bot_shares_user_id_idx on public.bot_shares (user_id);

comment on table public.bot_shares is
  'People who took the invitation to a bot. Written only by the service role.';

alter table public.bot_shares enable row level security;

revoke all on table public.bot_shares from anon, authenticated;
-- A signed-out visitor reads public bots, and the bots' policy below looks
-- into this table for every reader: without the right to select here that
-- read would be refused outright. The visitor still sees no row of it (row
-- level security is on, and the only policy is for signed-in people).
grant select on table public.bot_shares to anon, authenticated;
grant all on table public.bot_shares to service_role;

drop policy if exists "A share is seen by its two people" on public.bot_shares;
create policy "A share is seen by its two people" on public.bot_shares
  for select to authenticated
  using (user_id = (select auth.uid()) or owner_id = (select auth.uid()));

-- A bot can be read by the people it is shared with, whatever its status:
-- its owner chose them.
drop policy if exists "AI assistants viewable if public or owned" on public.ai_assistants;
drop policy if exists "AI assistants viewable if public, owned or shared" on public.ai_assistants;
create policy "AI assistants viewable if public, owned or shared" on public.ai_assistants
  for select
  using (
    ((status = 'active'::public.ai_assistant_status) and (is_public = true))
    or ((select auth.uid()) = user_id)
    or exists (
      select 1
      from public.bot_shares s
      where s.assistant_id = ai_assistants.id
        and s.user_id = (select auth.uid())
    )
  );
