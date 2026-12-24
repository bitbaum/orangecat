-- Starting a study asked for eight answers, most of which nobody has on day
-- one, and a goal nobody named was stored as 0.00001 bitcoin and shown.
--
-- What was not said is now empty, and the page leaves it out. The checks on
-- the values stay as they are: they let an empty one through.
--
-- Safe to run twice.
ALTER TABLE public.research_entities ALTER COLUMN methodology DROP NOT NULL;
ALTER TABLE public.research_entities ALTER COLUMN expected_outcome DROP NOT NULL;
ALTER TABLE public.research_entities ALTER COLUMN timeline DROP NOT NULL;
ALTER TABLE public.research_entities ALTER COLUMN lead_researcher DROP NOT NULL;
ALTER TABLE public.research_entities ALTER COLUMN funding_goal_btc DROP NOT NULL;
