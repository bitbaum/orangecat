-- A calendar entry that repeats, and to-dos in the subscribed calendar.
--
-- repeat_rule: one rule in RFC 5545 words, the same as on a to-do.
-- zone: the clock the entry was written in. "Every Monday at nine" is nine on
--   that clock in winter and in summer, and a whole day keeps its day when the
--   person travels. NULL on rows written before this.
-- words_from: the least trusted source of its words (see tasks.words_from).
--
-- include_todos on the private address: the feed holds dated to-dos only when
-- the person switches that on. Off unless said, because whoever already has the
-- address was given a calendar, not a to-do list.
--
-- Safe to run twice.

ALTER TABLE public.calendar_entries
  ADD COLUMN IF NOT EXISTS repeat_rule text,
  ADD COLUMN IF NOT EXISTS zone text,
  ADD COLUMN IF NOT EXISTS words_from text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'calendar_entries_repeat_rule_check') THEN
    ALTER TABLE public.calendar_entries ADD CONSTRAINT calendar_entries_repeat_rule_check
      CHECK (repeat_rule IS NULL OR (repeat_rule ~ '^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)' AND char_length(repeat_rule) <= 200));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'calendar_entries_zone_check') THEN
    ALTER TABLE public.calendar_entries ADD CONSTRAINT calendar_entries_zone_check
      CHECK (zone IS NULL OR char_length(zone) BETWEEN 1 AND 64);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'calendar_entries_words_from_check') THEN
    ALTER TABLE public.calendar_entries ADD CONSTRAINT calendar_entries_words_from_check
      CHECK (words_from IS NULL OR words_from IN ('me', 'cat', 'bot', 'others'));
  END IF;
END $$;

-- A repeating entry is read however long ago it began, so it has its own index.
CREATE INDEX IF NOT EXISTS calendar_entries_repeating_idx
  ON public.calendar_entries (user_id) WHERE repeat_rule IS NOT NULL;

-- updated_at was only ever the day it was made: a subscribed calendar and a
-- program asking "has anything changed" both read it.
DROP TRIGGER IF EXISTS calendar_entries_updated_at ON public.calendar_entries;
CREATE TRIGGER calendar_entries_updated_at BEFORE UPDATE ON public.calendar_entries
  FOR EACH ROW EXECUTE FUNCTION public.update_task_updated_at();

ALTER TABLE public.calendar_share_tokens
  ADD COLUMN IF NOT EXISTS include_todos boolean NOT NULL DEFAULT false;
