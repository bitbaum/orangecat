-- A voice message keeps the words that were said in it.
--
-- So that the Cat and a person's bots can answer a voice message, and a
-- person can read one instead of listening (owner, 2026-11-15). Made once, the
-- first time somebody needs it (a bot is asked about it, or a person taps
-- "Show text"), and kept: a recording is transcribed at most once, whoever
-- asks after that reads the stored words.
--
-- On the attachments ledger, not on messages: the words belong to the file,
-- they go when the file goes, and realtime does not ship them to every reader
-- of the hot messages table.
--
-- Rollback: alter table public.message_attachments drop column transcript,
-- drop column transcribed_at;

alter table public.message_attachments
  add column if not exists transcript text,
  add column if not exists transcribed_at timestamp with time zone;

comment on column public.message_attachments.transcript is
  'What was said in a recording, made once on demand (features/messaging/server/attachment-media.ts). Null until somebody needed it.';
