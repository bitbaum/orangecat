-- Changes to a published article wait for Update, and a published draft tells
-- the people it names.
--
-- 1. The article editor now saves by itself. For a draft that is simple: only
--    its writer can read the row. A published article's row is what readers are
--    shown, so half-finished changes cannot go there. They are kept here, one
--    set for each article, until the author presses Update or throws them away.
--    They are the author's alone, like the earlier versions of an article.
--
-- 2. A post is checked for @names when its row is inserted. A draft is inserted
--    from its first words, long before anybody may read it, so an article
--    published from a draft would have told nobody it names. Leaving "Only me"
--    now queues the same check. The queue takes each post once, so a post
--    that was already checked is not checked again.
--
-- Safe to run twice.
-- Rollback: drop table public.article_pending_edits;
--           drop trigger trg_note_mentions_on_release on public.timeline_events;

create table if not exists public.article_pending_edits (
  article_id uuid primary key references public.timeline_events (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default '',
  body text not null default '',
  excerpt text not null default '',
  cover_image text not null default '',
  visibility text not null default 'public'
    check (visibility in ('public', 'followers', 'private')),
  updated_at timestamp with time zone not null default now()
);

create index if not exists article_pending_edits_author
  on public.article_pending_edits (author_id);

alter table public.article_pending_edits enable row level security;
revoke all on public.article_pending_edits from anon, authenticated;
grant select, insert, update, delete on public.article_pending_edits to authenticated;

drop policy if exists "An author keeps pending changes to their own article"
  on public.article_pending_edits;
create policy "An author keeps pending changes to their own article"
  on public.article_pending_edits for all to authenticated
  using (author_id = (select auth.uid()))
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.timeline_events e
      where e.id = article_id and e.actor_id = (select auth.uid())
    )
  );

comment on table public.article_pending_edits is
  'Changes to a published article that readers do not have yet. Read and written by its author only.';

drop trigger if exists trg_note_mentions_on_release on public.timeline_events;
create trigger trg_note_mentions_on_release
  after update of visibility on public.timeline_events
  for each row
  when (old.visibility = 'private' and new.visibility is distinct from 'private')
  execute function public.note_mentions_on_timeline_event();

notify pgrst, 'reload schema';
