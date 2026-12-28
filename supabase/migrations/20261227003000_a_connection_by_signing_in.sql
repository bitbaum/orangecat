-- A connection made by signing in at the server.
--
-- Until now a person could only paste an access token for an MCP server.
-- Most hosted servers hand out none: they ask the person to sign in there
-- and say yes (OAuth). After that sign-in we hold an access token that runs
-- out, and what is needed to ask for the next one: the refresh token, the
-- client we registered as, and where to ask.
--
-- oauth_encrypted: that, as JSON, sealed with the cipher token_encrypted
-- uses (AES-256-GCM, WEBHOOK_SECRET_KEY). Null for a connection with a
-- pasted token or none. Like the rest of the table it is read and written
-- only by the service role.
--
-- Rollback: alter table public.bot_connections drop column oauth_encrypted;

alter table public.bot_connections
  add column if not exists oauth_encrypted text;

comment on column public.bot_connections.oauth_encrypted is
  'For a connection the person signed in to: refresh token, client and token endpoint, sealed.';
