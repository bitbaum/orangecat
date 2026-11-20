import { describe, expect, it } from 'vitest';
import { isStaleReminder, reminderNotice, sendDueReminders } from '@/services/planner/reminders';

// QA 2026-11-19: the Cat said "Set reminder", and no reminder ever came.
describe('a reminder tells you when it is due', () => {
  it('names the reminder and leads to it, without the Cat boilerplate', () => {
    const n = reminderNotice({
      id: 't1',
      title: 'Call the landlord',
      description: 'Reminder set by My Cat\nNotes: about the boiler',
    });
    expect(n.title).toBe('Reminder: Call the landlord');
    expect(n.message).toBe('about the boiler');
    expect(n.actionUrl).toBe('/dashboard/tasks/t1');
    expect(
      reminderNotice({ id: 't2', title: 'X', description: 'Reminder set by My Cat' }).message
    ).toBeNull();
  });

  it('a reminder over a week late is not announced now', () => {
    const now = new Date('2026-11-19T10:00:00Z');
    expect(isStaleReminder('2026-11-19T09:00:00Z', now)).toBe(false);
    expect(isStaleReminder('2026-11-10T09:00:00Z', now)).toBe(true);
  });

  it('sends each due reminder once, and only the ones it claimed', async () => {
    const notices: unknown[] = [];
    const due = [
      {
        id: 'a',
        created_by: 'u1',
        title: 'A',
        due_date: '2026-11-19T09:55:00Z',
        description: null,
      },
      {
        id: 'b',
        created_by: 'u2',
        title: 'B',
        due_date: '2026-11-19T09:58:00Z',
        description: null,
      },
    ];
    const claimedIds = new Set(['a']); // b was claimed by an overlapping run
    const client = {
      from(table: string) {
        if (table === 'notifications') {
          return {
            insert: (row: unknown) => {
              notices.push(row);
              const chain = {
                select: () => chain,
                single: async () => ({ data: { id: 'n' }, error: null }),
                then: (r: (v: unknown) => unknown) => r({ data: null, error: null }),
              };
              return chain;
            },
          };
        }
        let updating = false;
        let id = '';
        const chain: Record<string, unknown> = {};
        const self = () => chain;
        Object.assign(chain, {
          select: () =>
            updating ? Promise.resolve({ data: claimedIds.has(id) ? [{ id }] : [] }) : chain,
          eq: (col: string, v: string) => {
            if (col === 'id') {
              id = v;
            }
            return chain;
          },
          is: self,
          lte: self,
          order: self,
          limit: async () => ({ data: due, error: null }),
          update: () => {
            updating = true;
            return chain;
          },
        });
        return chain;
      },
    };
    const run = await sendDueReminders(client as never, 50, new Date('2026-11-19T10:00:00Z'));
    expect(run).toEqual({ due: 2, sent: 1, skippedStale: 0, failed: 0 });
    expect(JSON.stringify(notices)).toContain('Reminder: A');
    expect(JSON.stringify(notices)).not.toContain('Reminder: B');
  });
});
