-- A person adds a connection: an MCP server their bots may use.
--
-- The accounts a bot could read were the two we built in (GitHub, Google).
-- Anything else a person works with was out of reach. A connection is the
-- address of a server that speaks MCP, with the access token the person has
-- for it, and the list of tools that server offers.
--
-- token_encrypted: sealed with the cipher cat_connection_tokens uses
-- (AES-256-GCM, WEBHOOK_SECRET_KEY). It is never sent to a browser again.
--
-- tools: what the server listed when it was last asked, each with the
-- person's switch: [{ name, title, about, reads, mode }], mode 'ask' or
-- 'off'. A tool is never run without the person's yes for that one call, so
-- there is no third mode here.
--
-- Service role only, as cat_connection_tokens is: RLS on, no policy. The
-- routes check who is asking.
--
-- Rollback: drop table public.bot_connections;

create table if not exists public.bot_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The person's own name for it, and how a bot names it. One per person.
  name text not null,
  url text not null,
  token_encrypted text,
  tools jsonb not null default '[]'::jsonb,
  created_at timestamp with time zone not null default now(),
  -- The last time the server answered with its tools.
  checked_at timestamp with time zone,
  constraint bot_connections_one_name_per_person unique (user_id, name)
);

create index if not exists bot_connections_user_id_idx
  on public.bot_connections (user_id);

comment on table public.bot_connections is
  'MCP servers a person connected for their bots. Read and written only by the service role.';

alter table public.bot_connections enable row level security;

revoke all on table public.bot_connections from anon, authenticated;
grant all on table public.bot_connections to service_role;
