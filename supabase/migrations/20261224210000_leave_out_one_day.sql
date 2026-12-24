-- One day of a repeating entry can be left out ("no yoga this Monday").
--
-- skipped: the days the rule falls on that do not happen, on the entry's own
-- clock (`zone`). NULL is none.
--
-- Safe to run twice.
ALTER TABLE public.calendar_entries ADD COLUMN IF NOT EXISTS skipped date[];

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'calendar_entries_skipped_check') THEN
    ALTER TABLE public.calendar_entries ADD CONSTRAINT calendar_entries_skipped_check
      CHECK (skipped IS NULL OR cardinality(skipped) BETWEEN 1 AND 400);
  END IF;
END $$;
