-- A project can say where its facts come from, and when it last matched it.
--
-- projects.source_url: a public GitHub repository, a website or a Loki project.
-- The owner enters it on the form and it stands on the project's page as a link.
--
-- project_source_checks: one row per project, written only by the server. What
-- the source said when it was last read, and what it said when the owner last
-- confirmed the page against it, each as a fingerprint of the text. When the two
-- differ the page may be out of date. The text itself is not kept. The address
-- is kept with them, so a new source starts as unconfirmed.
--
-- Not columns on projects: an owner's own session may write those, and "this
-- was read and compared" is something the server says, not something typed in.
--
-- migration-safety: contract-ok: one new empty column and one new table.
--
-- Rollback: DROP TABLE public.project_source_checks;
--   ALTER TABLE public.projects DROP COLUMN source_url;

ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS source_url text;

COMMENT ON COLUMN public.projects.source_url IS
  'Where the project''s facts come from: a public GitHub repository, a website or a Loki project (optional).';

CREATE TABLE IF NOT EXISTS public.project_source_checks (
  project_id UUID PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  source_url TEXT NOT NULL CHECK (char_length(source_url) BETWEEN 1 AND 2000),
  read_fingerprint TEXT NOT NULL CHECK (char_length(read_fingerprint) = 64),
  read_at TIMESTAMPTZ NOT NULL,
  confirmed_fingerprint TEXT CHECK (char_length(confirmed_fingerprint) = 64),
  confirmed_at TIMESTAMPTZ,
  CHECK ((confirmed_fingerprint IS NULL) = (confirmed_at IS NULL))
);

-- No policies: only the server reads or writes this.
ALTER TABLE public.project_source_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_source_checks FROM anon, authenticated;
GRANT ALL ON public.project_source_checks TO service_role;
