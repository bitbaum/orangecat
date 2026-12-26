-- When a deal goes wrong, and savings circles.
--
-- 1. deal_problems: one side of a deal says what went wrong, the other answers,
--    both agree on one person, and that person decides. OrangeCat takes no side
--    and moves no money: the decision is words between three people.
--
-- 2. savings_circles: the members of a group each pay the same sum every week
--    or month, and each time a different one of them receives it all. They pay
--    each other directly. Whose turn is when is drawn here, by chance, when the
--    circle starts, so nobody can pick the first turn for themselves.
--
-- migration-safety: contract-ok: new tables and functions, and a widen-only
-- CHECK swap (a strict superset of the old list).
--
-- Rollback: DROP FUNCTION savings_start(uuid, uuid, date), savings_join(uuid, uuid);
--   DROP TABLE savings_told, savings_payments, savings_seats, savings_circles, deal_problems;

CREATE TABLE IF NOT EXISTS public.deal_problems (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  opened_by TEXT NOT NULL CHECK (opened_by IN ('customer', 'provider')),
  customer_story TEXT CHECK (char_length(customer_story) <= 2000),
  provider_story TEXT CHECK (char_length(provider_story) <= 2000),
  helper_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  helper_named_by TEXT CHECK (helper_named_by IN ('customer', 'provider')),
  -- The other side said yes to this person.
  helper_agreed_at TIMESTAMPTZ,
  -- The person said yes to both. Only from here on do they read the stories.
  helper_accepted_at TIMESTAMPTZ,
  decision TEXT CHECK (char_length(decision) <= 2000),
  decided_at TIMESTAMPTZ,
  -- Whoever opened it says it is sorted.
  sorted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((decision IS NULL) = (decided_at IS NULL)),
  CHECK (decided_at IS NULL OR helper_accepted_at IS NOT NULL),
  CHECK (helper_accepted_at IS NULL OR helper_agreed_at IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS deal_problems_one_open
  ON public.deal_problems (deal_id) WHERE sorted_at IS NULL;
CREATE INDEX IF NOT EXISTS deal_problems_helper ON public.deal_problems (helper_user_id);

CREATE TABLE IF NOT EXISTS public.savings_circles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  amount NUMERIC(20, 8) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (char_length(currency) BETWEEN 3 AND 10),
  every TEXT NOT NULL CHECK (every IN ('week', 'month')),
  -- The day of the first turn. Set when it starts.
  first_on DATE,
  started_at TIMESTAMPTZ,
  stopped_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((started_at IS NULL) = (first_on IS NULL))
);
CREATE INDEX IF NOT EXISTS savings_circles_group ON public.savings_circles (group_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.savings_seats (
  circle_id UUID NOT NULL REFERENCES public.savings_circles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  turn INTEGER CHECK (turn > 0),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (circle_id, user_id),
  UNIQUE (circle_id, turn)
);
CREATE INDEX IF NOT EXISTS savings_seats_user ON public.savings_seats (user_id);

-- One row per person per turn, from the moment they say they paid.
CREATE TABLE IF NOT EXISTS public.savings_payments (
  circle_id UUID NOT NULL REFERENCES public.savings_circles(id) ON DELETE CASCADE,
  turn INTEGER NOT NULL CHECK (turn > 0),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  said_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- The one who received it says so.
  received_at TIMESTAMPTZ,
  PRIMARY KEY (circle_id, turn, user_id)
);

-- Which message has gone out for which turn. Written BEFORE sending, so a crash
-- can lose a message, never send it twice.
CREATE TABLE IF NOT EXISTS public.savings_told (
  circle_id UUID NOT NULL REFERENCES public.savings_circles(id) ON DELETE CASCADE,
  turn INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('due', 'late')),
  told_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (circle_id, turn, kind)
);

-- No policies: the server reads these and shows each person what is theirs to see.
ALTER TABLE public.deal_problems ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_circles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_told ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.deal_problems, public.savings_circles, public.savings_seats,
  public.savings_payments, public.savings_told FROM anon, authenticated;
GRANT ALL ON public.deal_problems, public.savings_circles, public.savings_seats,
  public.savings_payments, public.savings_told TO service_role;

-- Take a seat. Nobody can join once turns are drawn: everybody's sum would change.
CREATE OR REPLACE FUNCTION public.savings_join(p_circle_id UUID, p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_circle savings_circles;
BEGIN
  SELECT * INTO v_circle FROM savings_circles WHERE id = p_circle_id FOR UPDATE;
  IF v_circle.id IS NULL OR v_circle.started_at IS NOT NULL OR v_circle.stopped_at IS NOT NULL THEN
    RAISE EXCEPTION 'savings: closed' USING ERRCODE = 'P0001';
  END IF;
  -- 20 = SAVINGS.MAX_PEOPLE in src/config/savings.ts.
  IF (SELECT count(*) FROM savings_seats WHERE circle_id = p_circle_id) >= 20 THEN
    RAISE EXCEPTION 'savings: full' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO savings_seats (circle_id, user_id) VALUES (p_circle_id, p_user_id)
  ON CONFLICT DO NOTHING;
END;
$$;

-- Draw the turns and start. Only whoever made it, and only once.
CREATE OR REPLACE FUNCTION public.savings_start(p_circle_id UUID, p_user_id UUID, p_first_on DATE)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_circle savings_circles;
BEGIN
  SELECT * INTO v_circle FROM savings_circles WHERE id = p_circle_id FOR UPDATE;
  IF v_circle.id IS NULL OR v_circle.created_by IS DISTINCT FROM p_user_id
     OR v_circle.started_at IS NOT NULL OR v_circle.stopped_at IS NOT NULL THEN
    RAISE EXCEPTION 'savings: closed' USING ERRCODE = 'P0001';
  END IF;
  -- 3 = SAVINGS.MIN_PEOPLE.
  IF (SELECT count(*) FROM savings_seats WHERE circle_id = p_circle_id) < 3 THEN
    RAISE EXCEPTION 'savings: too few' USING ERRCODE = 'P0001';
  END IF;
  UPDATE savings_seats s SET turn = drawn.n
    FROM (SELECT user_id, row_number() OVER (ORDER BY gen_random_uuid()) AS n
            FROM savings_seats WHERE circle_id = p_circle_id) drawn
   WHERE s.circle_id = p_circle_id AND s.user_id = drawn.user_id;
  UPDATE savings_circles SET started_at = now(), first_on = p_first_on WHERE id = p_circle_id;
END;
$$;

REVOKE ALL ON FUNCTION public.savings_join(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.savings_start(UUID, UUID, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.savings_join(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.savings_start(UUID, UUID, DATE) TO service_role;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (
  type = ANY (ARRAY[
    'follow','payment','project_funded','message','comment','like','mention',
    'system','task_attention','task_request','task_completed','task_broadcast',
    'match','tip_dead_end','booking_request','booking_update','deal_review',
    'ticket','crew','group_invite','room_opened','deal_problem','savings_turn'
  ]::text[])
);
