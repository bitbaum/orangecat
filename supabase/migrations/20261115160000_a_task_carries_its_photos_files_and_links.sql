-- A to-do can carry what it is about: a photo of the landlord's letter, a
-- text file, the link to the hackathon page. Before this, a task was only
-- its words.
--
-- attachments: a JSON array, at most 8 entries, each one of
--   { "kind": "image", "path": "<user-id>/tasks/<uuid>.<ext>", "name": "...", "mimeType": "image/png" }
--   { "kind": "text",  "path": "<user-id>/tasks/<uuid>.txt", "name": "notes.txt" }
--   { "kind": "link",  "url": "https://…", "label": "example.com" }
-- Files live in the private `documents` bucket under the owner's folder and
-- are served only to the owner, through signed URLs the server issues
-- (services/planner/task-attachments.ts). The row's existing policies decide
-- who can read the list; the files are never public.
--
-- Rollback: ALTER TABLE public.tasks DROP COLUMN attachments;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tasks_attachments_is_a_short_list'
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_attachments_is_a_short_list
      CHECK (jsonb_typeof(attachments) = 'array' AND jsonb_array_length(attachments) <= 8);
  END IF;
END $$;
