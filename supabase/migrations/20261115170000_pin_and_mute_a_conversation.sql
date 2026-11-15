-- Pin and mute a conversation, for one person.
--
-- pinned_at: when this person pinned the conversation (null = not pinned).
--   Their list keeps pinned conversations at the top.
-- muted: this person is not told about new messages in it. Today that means
--   the navigation's unread badge leaves it out (the list still shows a quiet
--   count); notifications for messages, when they are sent, read it too.
--
-- Both are this person's own setting on their own participant row: nobody
-- else in the conversation can see them.
--
-- Rollback: alter table public.conversation_participants drop column
--   pinned_at, drop column muted; and restore get_total_unread_count from the
--   baseline (without the muted condition).

alter table public.conversation_participants
  add column if not exists pinned_at timestamp with time zone,
  add column if not exists muted boolean not null default false;

create or replace function public.get_total_unread_count(p_user_id uuid) returns bigint
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  total_count bigint;
begin
  select count(m.id)::bigint into total_count
  from conversation_participants cp
  left join messages m on
    m.conversation_id = cp.conversation_id
    and m.sender_id != p_user_id
    and m.is_deleted = false
    and (cp.last_read_at is null or m.created_at > cp.last_read_at)
  where cp.user_id = p_user_id
    and cp.is_active = true
    -- A muted conversation does not call for attention.
    and cp.muted = false;

  return coalesce(total_count, 0);
end;
$$;
