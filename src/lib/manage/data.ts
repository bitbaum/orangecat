import type { InboxItem } from '@bitbaum/adminkit';
import { brand } from '@/config/brand';
import { DATABASE_TABLES } from '@/config/database-tables';
import { getAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';

/** What the back office reads and the one thing it writes: a message read by a person. */
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

export interface FeedbackRow {
  id: string;
  created_at: string;
  message: string;
  kind: string;
  email: string | null;
  page_path: string | null;
  cat_answer: string | null;
  status: string;
}

/** A message from /feedback as an Inbox row: what they wrote, what the Cat answered, how to reach them. */
export function toInboxItem(row: FeedbackRow): InboxItem {
  const question = row.kind === 'question';
  return {
    id: row.id,
    receivedAt: row.created_at,
    from: row.email ?? 'A visitor',
    kind: question ? 'Question' : 'Feedback',
    ...(row.page_path ? { byline: `From ${row.page_path}` } : {}),
    message: row.cat_answer
      ? `${row.message}\n\nThe Cat answered: ${row.cat_answer}`
      : `${row.message}\n\nThe Cat could not answer.`,
    done: row.status === 'resolved',
    ...(row.email
      ? {
          act: {
            label: 'Write to them',
            href: `mailto:${encodeURIComponent(row.email)}?subject=${encodeURIComponent(`Your message to ${brand.name}`)}`,
          },
        }
      : {}),
  };
}

export async function messages(limit = 100): Promise<InboxItem[]> {
  const { data, error } = await fromTable(getAdminClient(), DATABASE_TABLES.PLATFORM_FEEDBACK)
    .select('id, created_at, message, kind, email, page_path, cat_answer, status')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    throw new Error(`feedback not readable: ${error.message}`);
  }
  return ((data ?? []) as FeedbackRow[]).map(toInboxItem);
}

/** Read by a person (`resolved`), or open again: back to whether the Cat had answered it. */
export async function markRead(id: string, done: boolean): Promise<void> {
  const db = getAdminClient();
  if (done) {
    await fromTable(db, DATABASE_TABLES.PLATFORM_FEEDBACK)
      .update({ status: 'resolved' })
      .eq('id', id);
    return;
  }
  const { data } = await fromTable(db, DATABASE_TABLES.PLATFORM_FEEDBACK)
    .select('cat_answer')
    .eq('id', id)
    .maybeSingle();
  if (data) {
    await fromTable(db, DATABASE_TABLES.PLATFORM_FEEDBACK)
      .update({ status: data.cat_answer ? 'answered' : 'new' })
      .eq('id', id);
  }
}

async function count(table: string, from?: string, to?: string): Promise<number> {
  let query = fromTable(getAdminClient(), table).select('id', { count: 'exact', head: true });
  if (from) {
    query = query.gt('created_at', from);
  }
  if (to) {
    query = query.lte('created_at', to);
  }
  const { count: n, error } = await query;
  if (error) {
    throw new Error(`${table} not countable: ${error.message}`);
  }
  return n ?? 0;
}

export const waiting = async (): Promise<{ open: number; oldest: string | null }> => {
  const {
    data,
    count: n,
    error,
  } = await fromTable(getAdminClient(), DATABASE_TABLES.PLATFORM_FEEDBACK)
    .select('created_at', { count: 'exact' })
    .neq('status', 'resolved')
    .order('created_at', { ascending: true })
    .limit(1);
  if (error) {
    throw new Error(`feedback not countable: ${error.message}`);
  }
  return { open: n ?? 0, oldest: (data?.[0]?.created_at as string | undefined) ?? null };
};

export const week = async (table: string): Promise<{ now: number; before: number }> => {
  const [now, before] = await Promise.all([count(table, ago(7)), count(table, ago(14), ago(7))]);
  return { now, before };
};

export const total = (table: string) => count(table);
