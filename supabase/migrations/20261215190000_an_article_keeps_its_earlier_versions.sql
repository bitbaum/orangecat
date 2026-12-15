-- An article keeps its earlier versions.
--
-- An article is one timeline_events row, and saving it replaces the text. Now
-- that an article is changed by saying what to change (and Cat writes the
-- change), a save must not be able to lose what was there: each save first
-- keeps the version it replaces. The author reads their own versions and can
-- put one back; nobody else can read them, a released article's included,
-- because an earlier version is a draft the author chose not to show.
--
-- Rows are written by the author's own session (the save runs in the
-- browser), so the insert rule checks both that the row is theirs and that
-- the article is. Deleting the article deletes its versions.
--
-- Rollback: drop table public.article_versions;

create table if not exists public.article_versions (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.timeline_events (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null,
  excerpt text,
  words integer not null default 0,
  created_at timestamp with time zone not null default now()
);

create index if not exists article_versions_article_newest
  on public.article_versions (article_id, created_at desc);

alter table public.article_versions enable row level security;
revoke all on public.article_versions from anon, authenticated;
grant select, insert, delete on public.article_versions to authenticated;

drop policy if exists "An author reads the earlier versions of their article"
  on public.article_versions;
create policy "An author reads the earlier versions of their article"
  on public.article_versions for select to authenticated
  using (author_id = (select auth.uid()));

drop policy if exists "An author keeps a version of their own article"
  on public.article_versions;
create policy "An author keeps a version of their own article"
  on public.article_versions for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.timeline_events e
      where e.id = article_id and e.actor_id = (select auth.uid())
    )
  );

drop policy if exists "An author deletes versions of their own article"
  on public.article_versions;
create policy "An author deletes versions of their own article"
  on public.article_versions for delete to authenticated
  using (author_id = (select auth.uid()));

comment on table public.article_versions is
  'What an article said before each save. Read and written by its author only.';
