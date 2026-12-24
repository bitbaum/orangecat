-- The time zone a person's browser reported last.
--
-- A bot that works on a task by itself has no browser to ask, so everyone who
-- never set a zone was on Swiss time there: "tomorrow at nine" was written an
-- hour or nine off for anyone elsewhere. time_zone stays what the person chose
-- and always comes first; this one is only what was seen, and it follows them
-- when they travel.
--
-- The column belongs to the row, so the row's own rules cover it.
-- Safe to run twice.

ALTER TABLE public.user_ai_preferences
  ADD COLUMN IF NOT EXISTS seen_time_zone text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_ai_preferences_seen_time_zone_len'
  ) THEN
    ALTER TABLE public.user_ai_preferences
      ADD CONSTRAINT user_ai_preferences_seen_time_zone_len
      CHECK (seen_time_zone IS NULL OR char_length(seen_time_zone) <= 64);
  END IF;
END $$;
