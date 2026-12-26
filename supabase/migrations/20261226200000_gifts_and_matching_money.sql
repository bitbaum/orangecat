-- Gifts, and matching money that counts people.
--
-- 1. gifts: something to give away, or a hand to lend. No price anywhere, no
--    reminder, no tally of who gave how much. The giver chooses who gets it,
--    and a thank-you closes it.
--
-- 2. matching_pots: somebody adds a sum on top of what others give to a few
--    projects. How it is divided depends on how many people gave, more than on
--    how much (Buterin, Hitzig, Weyl 2018). The sum itself never comes near
--    these tables: whoever promised it pays each project like anybody else.
--
-- migration-safety: contract-ok: new tables and functions, and a widen-only
-- CHECK swap (a strict superset of the old list).
--
-- Rollback: DROP FUNCTION gift_give(uuid, uuid, uuid), matching_start(uuid, numeric, text, timestamptz, uuid[]);
--   DROP TABLE matching_projects, matching_pots, gift_asks, gifts;

CREATE TABLE IF NOT EXISTS public.gifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  giver_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  what TEXT NOT NULL CHECK (char_length(what) BETWEEN 2 AND 120),
  details TEXT CHECK (char_length(details) <= 1000),
  place TEXT CHECK (char_length(place) <= 80),
  given_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  given_at TIMESTAMPTZ,
  -- The giver took it back before anybody got it.
  closed_at TIMESTAMPTZ,
  thanks TEXT CHECK (char_length(thanks) <= 500),
  thanked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (given_to IS NULL OR given_to <> giver_id),
  CHECK (thanked_at IS NULL OR given_at IS NOT NULL),
  CHECK (closed_at IS NULL OR given_at IS NULL)
);
CREATE INDEX IF NOT EXISTS gifts_open ON public.gifts (created_at DESC)
  WHERE given_at IS NULL AND closed_at IS NULL;
CREATE INDEX IF NOT EXISTS gifts_giver ON public.gifts (giver_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gifts_given_to ON public.gifts (given_to);

CREATE TABLE IF NOT EXISTS public.gift_asks (
  gift_id UUID NOT NULL REFERENCES public.gifts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note TEXT CHECK (char_length(note) <= 300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (gift_id, user_id)
);
CREATE INDEX IF NOT EXISTS gift_asks_user ON public.gift_asks (user_id);

CREATE TABLE IF NOT EXISTS public.matching_pots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sponsor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount NUMERIC(20, 8) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (char_length(currency) BETWEEN 3 AND 10),
  closes_at TIMESTAMPTZ NOT NULL,
  -- The shares are written down and no longer change.
  settled_at TIMESTAMPTZ,
  -- Set BEFORE people are told, so a crash can lose a message, never send it twice.
  told_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (closes_at > created_at)
);
CREATE INDEX IF NOT EXISTS matching_pots_sponsor ON public.matching_pots (sponsor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS matching_pots_untold ON public.matching_pots (closes_at) WHERE told_at IS NULL;

CREATE TABLE IF NOT EXISTS public.matching_projects (
  pot_id UUID NOT NULL REFERENCES public.matching_pots(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  -- Null until settled.
  share NUMERIC(20, 8) CHECK (share >= 0),
  people INTEGER CHECK (people >= 0),
  PRIMARY KEY (pot_id, project_id)
);
CREATE INDEX IF NOT EXISTS matching_projects_project ON public.matching_projects (project_id);

-- No policies: the server reads these and shows each person what is theirs to see.
ALTER TABLE public.gifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_asks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matching_pots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matching_projects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gifts, public.gift_asks, public.matching_pots, public.matching_projects
  FROM anon, authenticated;
GRANT ALL ON public.gifts, public.gift_asks, public.matching_pots, public.matching_projects
  TO service_role;

-- Give it to one of those who asked. False when it is no longer there to give.
CREATE OR REPLACE FUNCTION public.gift_give(p_gift_id UUID, p_giver_id UUID, p_to UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  PERFORM 1 FROM gifts
    WHERE id = p_gift_id AND giver_id = p_giver_id AND given_at IS NULL AND closed_at IS NULL
    FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM gift_asks WHERE gift_id = p_gift_id AND user_id = p_to
  ) THEN
    RETURN FALSE;
  END IF;
  UPDATE gifts SET given_to = p_to, given_at = now() WHERE id = p_gift_id;
  RETURN TRUE;
END;
$$;

-- A pot and its projects, both or neither.
CREATE OR REPLACE FUNCTION public.matching_start(
  p_sponsor_id UUID, p_amount NUMERIC, p_currency TEXT, p_closes_at TIMESTAMPTZ, p_project_ids UUID[]
)
RETURNS UUID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO matching_pots (sponsor_id, amount, currency, closes_at)
  VALUES (p_sponsor_id, p_amount, p_currency, p_closes_at) RETURNING id INTO v_id;
  INSERT INTO matching_projects (pot_id, project_id) SELECT v_id, unnest(p_project_ids);
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.gift_give(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.matching_start(UUID, NUMERIC, TEXT, TIMESTAMPTZ, UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gift_give(UUID, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.matching_start(UUID, NUMERIC, TEXT, TIMESTAMPTZ, UUID[]) TO service_role;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (
  type = ANY (ARRAY[
    'follow','payment','project_funded','message','comment','like','mention',
    'system','task_attention','task_request','task_completed','task_broadcast',
    'match','tip_dead_end','booking_request','booking_update','deal_review',
    'ticket','crew','group_invite','room_opened','deal_problem','savings_turn','gift'
  ]::text[])
);
