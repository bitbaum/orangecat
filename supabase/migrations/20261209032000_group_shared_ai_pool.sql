-- Shared AI pool for groups (families, teams, clubs): a founder or admin
-- opts in to let group members fall back to their BYOK AI keys when a member
-- has no key of their own, bounded by a per-member daily message cap.
--
-- Privacy invariant (Google One model): members keep completely separate
-- accounts, chats, memories, and wallets. Raw keys never leave the server;
-- only integer daily usage counts are tracked per member.
--
-- Rollback: DROP TABLE public.group_ai_pool_usage; DROP TABLE public.group_ai_pools;

CREATE TABLE IF NOT EXISTS public.group_ai_pools (
  group_id uuid PRIMARY KEY REFERENCES public.groups(id) ON DELETE CASCADE,
  sponsor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  daily_limit_per_member integer NOT NULL DEFAULT 30
    CHECK (daily_limit_per_member >= 1 AND daily_limit_per_member <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_group_ai_pools_sponsor
  ON public.group_ai_pools (sponsor_user_id);

ALTER TABLE public.group_ai_pools ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Group members can view shared AI pool status"
  ON public.group_ai_pools
  FOR SELECT
  TO authenticated
  USING (public.is_group_member(group_id, (SELECT auth.uid())));

CREATE POLICY "Group admins can sponsor their own AI pool"
  ON public.group_ai_pools
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sponsor_user_id = (SELECT auth.uid())
    AND public.get_user_group_role(group_id, (SELECT auth.uid())) = ANY (ARRAY['founder'::text, 'admin'::text])
  );

CREATE POLICY "Group admins can update their own AI pool"
  ON public.group_ai_pools
  FOR UPDATE
  TO authenticated
  USING (
    public.get_user_group_role(group_id, (SELECT auth.uid())) = ANY (ARRAY['founder'::text, 'admin'::text])
  )
  WITH CHECK (
    sponsor_user_id = (SELECT auth.uid())
    AND public.get_user_group_role(group_id, (SELECT auth.uid())) = ANY (ARRAY['founder'::text, 'admin'::text])
  );

CREATE POLICY "Sponsor or group admins can remove AI pool"
  ON public.group_ai_pools
  FOR DELETE
  TO authenticated
  USING (
    sponsor_user_id = (SELECT auth.uid())
    OR public.get_user_group_role(group_id, (SELECT auth.uid())) = ANY (ARRAY['founder'::text, 'admin'::text])
  );

CREATE TABLE IF NOT EXISTS public.group_ai_pool_usage (
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'UTC')::date),
  requests_used integer NOT NULL DEFAULT 0 CHECK (requests_used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id, usage_date)
);

ALTER TABLE public.group_ai_pool_usage ENABLE ROW LEVEL SECURITY;

-- Members see their own usage; group founders/admins see aggregate counts for
-- their group (never any chat content or memory). Writes happen server-side via
-- service role inside provider resolution.
CREATE POLICY "Members and group admins can view AI pool usage counts"
  ON public.group_ai_pool_usage
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.get_user_group_role(group_id, (SELECT auth.uid())) = ANY (ARRAY['founder'::text, 'admin'::text])
  );
