-- Fund together or not at all, and people you know who dealt with someone.
--
-- 1. A project's owner names an amount and a day. People promise a sum; nobody
--    pays before the promises reach the amount. If they do not by that day,
--    nobody pays at all. The money itself never comes near these tables: once
--    the amount is reached each person pays the owner like on any other page,
--    and who has paid is read from payment_intents, never typed in here.
--
--    Whether the amount is reached is decided here, under a lock on the round,
--    so two people joining at the same moment cannot both miss it.
--    No status column: open, reached, missed and stopped follow from the dates.
--
-- 2. people_i_know_dealt_with(): how many people the viewer knows bought from
--    a seller. "Know" = they follow each other. Under three it returns zero,
--    because a count of one tells the viewer who it was, and what somebody
--    bought is never public (ADR-0010).
--
-- migration-safety: contract-ok: new tables and functions only.
--
-- Rollback: DROP FUNCTION people_i_know_dealt_with(uuid), together_leave(uuid, uuid, boolean),
--   together_join(uuid, uuid, numeric), together_start(uuid, numeric, text, timestamptz, uuid);
--   DROP TABLE together_promises, together_rounds;

CREATE TABLE IF NOT EXISTS public.together_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  target_amount NUMERIC(20, 8) NOT NULL CHECK (target_amount > 0),
  currency TEXT NOT NULL CHECK (char_length(currency) BETWEEN 3 AND 10),
  closes_at TIMESTAMPTZ NOT NULL,
  reached_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  -- Set BEFORE people are told, so a crash can lose a message, never send it twice.
  told_at TIMESTAMPTZ,
  reminded_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (closes_at > created_at),
  CHECK (reached_at IS NULL OR cancelled_at IS NULL)
);
CREATE INDEX IF NOT EXISTS together_rounds_project ON public.together_rounds (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS together_rounds_untold ON public.together_rounds (closes_at) WHERE told_at IS NULL;

CREATE TABLE IF NOT EXISTS public.together_promises (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id UUID NOT NULL REFERENCES public.together_rounds(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount NUMERIC(20, 8) NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  withdrawn_at TIMESTAMPTZ,
  -- The owner took the promise out. That person cannot promise again in this round.
  removed_at TIMESTAMPTZ,
  UNIQUE (round_id, user_id)
);
CREATE INDEX IF NOT EXISTS together_promises_user ON public.together_promises (user_id);

-- No policies: who promised what is between that person and the owner. The
-- server reads these tables and shows everyone else only the total and a count.
ALTER TABLE public.together_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.together_promises ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.together_rounds, public.together_promises FROM anon, authenticated;
GRANT ALL ON public.together_rounds, public.together_promises TO service_role;

CREATE OR REPLACE FUNCTION public.together_start(
  p_project_id UUID, p_target NUMERIC, p_currency TEXT, p_closes_at TIMESTAMPTZ, p_by UUID
)
RETURNS UUID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  PERFORM 1 FROM projects WHERE id = p_project_id FOR UPDATE;
  -- 30 days = TOGETHER.PAY_DAYS in src/config/together.ts.
  IF EXISTS (
    SELECT 1 FROM together_rounds
    WHERE project_id = p_project_id AND cancelled_at IS NULL
      AND (
        (reached_at IS NULL AND closes_at > now())
        OR reached_at > now() - interval '30 days'
      )
  ) THEN
    RAISE EXCEPTION 'together: already running' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO together_rounds (project_id, target_amount, currency, closes_at, created_by)
  VALUES (p_project_id, p_target, upper(p_currency), p_closes_at, p_by)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Promise a sum, or change it. True when this promise is the one that reached the amount.
CREATE OR REPLACE FUNCTION public.together_join(p_round_id UUID, p_user_id UUID, p_amount NUMERIC)
RETURNS BOOLEAN
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_round together_rounds;
BEGIN
  SELECT * INTO v_round FROM together_rounds WHERE id = p_round_id FOR UPDATE;
  IF v_round.id IS NULL OR v_round.reached_at IS NOT NULL OR v_round.cancelled_at IS NOT NULL
     OR v_round.closes_at <= now() THEN
    RAISE EXCEPTION 'together: closed' USING ERRCODE = 'P0001';
  END IF;
  -- Never one person alone: a single promise of the whole amount would set
  -- everybody else paying on one stranger's word.
  IF p_amount * 2 > v_round.target_amount THEN
    RAISE EXCEPTION 'together: more than half' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO together_promises AS p (round_id, user_id, amount)
  VALUES (p_round_id, p_user_id, p_amount)
  ON CONFLICT (round_id, user_id) DO UPDATE
    SET amount = EXCLUDED.amount, withdrawn_at = NULL
    WHERE p.removed_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'together: removed' USING ERRCODE = 'P0001';
  END IF;

  IF (SELECT sum(amount) FROM together_promises
      WHERE round_id = p_round_id AND withdrawn_at IS NULL AND removed_at IS NULL)
     >= v_round.target_amount THEN
    UPDATE together_rounds SET reached_at = now() WHERE id = p_round_id;
    RETURN TRUE;
  END IF;
  RETURN FALSE;
END;
$$;

-- Step back (the person), or be taken out (the owner, only while it is open).
-- After the amount is reached a person can still say they cannot pay after all;
-- it stays reached, and the owner sees it.
CREATE OR REPLACE FUNCTION public.together_leave(p_round_id UUID, p_user_id UUID, p_by_owner BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_round together_rounds;
BEGIN
  SELECT * INTO v_round FROM together_rounds WHERE id = p_round_id FOR UPDATE;
  IF p_by_owner AND (v_round.reached_at IS NOT NULL OR v_round.cancelled_at IS NOT NULL) THEN
    RETURN FALSE;
  END IF;
  UPDATE together_promises
  SET withdrawn_at = CASE WHEN p_by_owner THEN withdrawn_at ELSE now() END,
      removed_at = CASE WHEN p_by_owner THEN now() ELSE removed_at END
  WHERE round_id = p_round_id AND user_id = p_user_id
    AND withdrawn_at IS NULL AND removed_at IS NULL;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.together_start(UUID, NUMERIC, TEXT, TIMESTAMPTZ, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.together_join(UUID, UUID, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.together_leave(UUID, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.together_start(UUID, NUMERIC, TEXT, TIMESTAMPTZ, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.together_join(UUID, UUID, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION public.together_leave(UUID, UUID, BOOLEAN) TO service_role;

CREATE OR REPLACE FUNCTION public.people_i_know_dealt_with(p_actor_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN count(DISTINCT a.user_id) >= 3 THEN count(DISTINCT a.user_id)::int ELSE 0 END
  FROM deals d
  JOIN actors a ON a.id = d.customer_actor_id
  JOIN follows mine ON mine.follower_id = (SELECT auth.uid()) AND mine.following_id = a.user_id
  JOIN follows theirs ON theirs.follower_id = a.user_id AND theirs.following_id = (SELECT auth.uid())
  WHERE d.provider_actor_id = p_actor_id
    AND d.status IN ('settled', 'completed')
$$;

REVOKE ALL ON FUNCTION public.people_i_know_dealt_with(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.people_i_know_dealt_with(UUID) TO authenticated, service_role;
