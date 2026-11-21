-- The Cat keeps a routine: "Every morning at 8, send me the weather in
-- Zurich." One row per routine. The person says it in the Cat chat, the Cat
-- proposes routine_add, the person confirms, and the row is written.
--
-- The cron (api/cron/companion-routines, every 15 minutes) runs the rows
-- whose next_run_at has passed, once per day in the owner's zone, and writes
-- the answer as the Cat in the owner's Messages. The answer is worked out in
-- code first (weather, bitcoin price, calendar, list); a model is asked only
-- on the person's own key (budget rule 2026-09-25: a free key is never spent
-- on a timer).
--
-- Private to its owner, like calendar_entries and companion_routines.
--
-- Rollback: DROP TABLE public.cat_routines;

CREATE TABLE IF NOT EXISTS public.cat_routines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- What to do, in the person's words.
  instruction TEXT NOT NULL CHECK (char_length(instruction) BETWEEN 1 AND 500),
  -- Wall-clock time of day and the IANA zone it is read in.
  time_local TEXT NOT NULL CHECK (time_local ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  zone TEXT NOT NULL CHECK (char_length(zone) BETWEEN 1 AND 64),
  -- ISO weekdays it runs on, Monday = 1 … Sunday = 7.
  days SMALLINT[] NOT NULL DEFAULT '{1,2,3,4,5,6,7}'
    CHECK (cardinality(days) BETWEEN 1 AND 7 AND days <@ '{1,2,3,4,5,6,7}'::SMALLINT[]),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  next_run_at TIMESTAMPTZ NOT NULL,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cat_routines_due_idx
  ON public.cat_routines (next_run_at)
  WHERE enabled;

CREATE INDEX IF NOT EXISTS cat_routines_owner_idx
  ON public.cat_routines (user_id, created_at);

ALTER TABLE public.cat_routines ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'cat_routines'
      AND policyname = 'A routine is its owner''s'
  ) THEN
    CREATE POLICY "A routine is its owner's" ON public.cat_routines
      FOR ALL USING ((SELECT auth.uid()) = user_id)
      WITH CHECK ((SELECT auth.uid()) = user_id);
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cat_routines TO authenticated;
GRANT ALL ON public.cat_routines TO service_role;
