-- Each computer is its own sign-in.
--
-- A program on a person's computer signs in with the person's own account and
-- keeps the sign-in with a renewal token that is replaced at every use. Three
-- things the provider could not express before:
--
-- 1. WHICH computer. All sign-ins of one app looked the same, so ending the
--    one on a lost laptop ended the one at home too. oauth_sign_ins has one
--    row per sign-in, with the person's own name for the computer. Every
--    renewal token points at its sign-in; ended_at on the sign-in is what
--    refuses all of them at once.
--
-- 2. WHICH renewal token is the current one. The sign-in counts its renewals
--    in `turn`, each token carries the turn it was issued on, and the current
--    token is the one whose turn equals the sign-in's. A renewal takes the
--    next turn with one conditional update, so two calls at once cannot both
--    get a working token, and two tokens can never tie the way two timestamps
--    can. That order is also what tells a lost answer (nothing issued later
--    was ever used: issue again) from a copied token (something later was
--    used: end the sign-in). See src/services/auth/signIns.ts.
--
-- 3. SEVERAL servers in one sign-in (RFC 8707 lets `resource` repeat). The
--    code and the renewal token remember the whole set in `resources`; each
--    access token is still for exactly one of them. The old `resource` column
--    stays and is still written when there is exactly one, so the release
--    before this one can read every row it could write.
--
-- Tokens from before this have no sign_in_id and keep working as they did.
--
-- No foreign key to the person, like the other oauth_* tables: account
-- deletion and handover remove these rows themselves (revokeAllConnectedApps).
-- Deleting a sign-in deletes its tokens, so none can outlive it.
--
-- Rollback: ALTER TABLE public.oauth_refresh_tokens DROP COLUMN sign_in_id,
--             DROP COLUMN turn, DROP COLUMN resources;
--           ALTER TABLE public.oauth_auth_codes DROP COLUMN device_name,
--             DROP COLUMN resources;
--           DROP TABLE public.oauth_sign_ins;

CREATE TABLE IF NOT EXISTS public.oauth_sign_ins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  client_id text NOT NULL,
  device_name text NOT NULL CHECK (char_length(device_name) BETWEEN 1 AND 60),
  scopes text[] NOT NULL DEFAULT '{}'::text[],
  resources text[] NOT NULL DEFAULT '{}'::text[],
  turn integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  last_used_at timestamp with time zone,
  ended_at timestamp with time zone
);

CREATE INDEX IF NOT EXISTS oauth_sign_ins_open_by_person
  ON public.oauth_sign_ins (user_id, client_id) WHERE ended_at IS NULL;

-- Row-level security with no policy: only the server, with the service role,
-- reads or writes this. The grants go as well, so a policy added by mistake
-- would still open nothing.
ALTER TABLE public.oauth_sign_ins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.oauth_sign_ins FROM anon, authenticated;
GRANT ALL ON public.oauth_sign_ins TO service_role;

ALTER TABLE public.oauth_refresh_tokens
  ADD COLUMN IF NOT EXISTS sign_in_id uuid
    REFERENCES public.oauth_sign_ins (id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS turn integer,
  ADD COLUMN IF NOT EXISTS resources text[] NOT NULL DEFAULT '{}'::text[];

-- One token per turn, held by the database and not only by the code.
CREATE UNIQUE INDEX IF NOT EXISTS oauth_refresh_tokens_one_per_turn
  ON public.oauth_refresh_tokens (sign_in_id, turn) WHERE sign_in_id IS NOT NULL;

ALTER TABLE public.oauth_auth_codes
  ADD COLUMN IF NOT EXISTS resources text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS device_name text;

COMMENT ON TABLE public.oauth_sign_ins IS
  'One row per sign-in of an app that keeps no secret (a program on a computer). ended_at refuses every renewal token of it.';
COMMENT ON COLUMN public.oauth_sign_ins.device_name IS
  'The person''s own words for the computer; shown as text in Settings, nowhere else.';
COMMENT ON COLUMN public.oauth_sign_ins.turn IS
  'How many times this sign-in was renewed. The current renewal token is the one with the same turn.';
COMMENT ON COLUMN public.oauth_refresh_tokens.turn IS
  'The turn of the sign-in this token was issued on. NULL for a token with no sign-in.';
COMMENT ON COLUMN public.oauth_refresh_tokens.resources IS
  'RFC 8707 resources this token may be renewed for. Empty: see the older resource column.';
COMMENT ON COLUMN public.oauth_auth_codes.resources IS
  'RFC 8707 resources asked for at /oauth/authorize. Empty: see the older resource column.';

NOTIFY pgrst, 'reload schema';
