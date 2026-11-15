import { describe, expect, it, vi } from 'vitest';
import { OUTSIDE_CONTENT_NOTE } from '@/services/connectors/hands';
import {
  calendarAnswerNote,
  calendarReach,
  connectorIntent,
  preReadForTurn,
} from '@/services/connectors/pre-read';
import { buildCompanionSystemPrompt } from '@/services/companions/system-prompt';

/**
 * The read happens in code, before the model speaks: whether a calendar is
 * opened when a person asks about their week must not depend on how well
 * the model on duty chooses tools. Seen live on 2026-11-13: "Check my email.
 * What do I have next week / And calendar" came back with nothing read.
 */
describe('what a message plainly asks to have read', () => {
  it('hears the calendar, in the owner’s languages, and how far ahead', () => {
    expect(connectorIntent('What do I have next week')).toEqual({ calendar: { days: 14 } });
    expect(connectorIntent('And calendar')).toEqual({ calendar: { days: 7 } });
    expect(connectorIntent("what's on tomorrow?")).toEqual({ calendar: { days: 2 } });
    expect(connectorIntent('Was steht heute an?')).toEqual({ calendar: { days: 1 } });
    expect(connectorIntent('Welche Termine habe ich diese Woche')).toEqual({
      calendar: { days: 7 },
    });
    expect(calendarReach('anything this month')).toBe(31);
  });

  it('hears the mail, and "unread" as unread', () => {
    expect(connectorIntent('Check my email')).toEqual({
      mail: { query: 'in:inbox newer_than:7d' },
    });
    expect(connectorIntent('any unread e-mails?')).toEqual({
      mail: { query: 'is:unread in:inbox' },
    });
    expect(connectorIntent('Was ist im Posteingang')).toEqual({
      mail: { query: 'in:inbox newer_than:7d' },
    });
  });

  it('hears both in one message', () => {
    expect(connectorIntent('Check my email. What do I have next week')).toEqual({
      calendar: { days: 14 },
      mail: { query: 'in:inbox newer_than:7d' },
    });
  });

  it('hears nothing in a message about something else', () => {
    for (const other of [
      'How much Bitcoin have I received so far?',
      'Write a mailing list signup page',
      'Make an event on Saturday at Rote Fabrik',
      'What can I sell on OrangeCat?',
      'email me when it is done',
    ]) {
      // "email me" is a verb, not the mailbox; a page about mail is not the inbox.
      expect(connectorIntent(other), other).toBeNull();
    }
  });
});

describe('the read itself', () => {
  const db = {} as never;
  const calendar = vi.fn(async () => ({ success: true, data: { text: '1 events: Dentist' } }));
  const mail = vi.fn(async () => ({ success: true, data: { text: '2 messages' } }));
  const tasks = vi.fn(async () => ({ success: true, data: { text: '1 open: tax form' } }));
  const hands = { calendar_read: calendar, gmail_read: mail, tasks_read: tasks };

  it('runs what was asked, as the person, and hands the model the result', async () => {
    const read = await preReadForTurn(db, 'u1', 'Check my email. What do I have next week', {
      hands,
    });
    expect(calendar).toHaveBeenCalledWith(db, 'u1', { days: 14 });
    expect(mail).toHaveBeenCalledWith(db, 'u1', { query: 'in:inbox newer_than:7d' });
    expect(read?.block).toMatch(/## Read just now, for this message/);
    expect(read?.block).toMatch(/### Their calendar\n1 events: Dentist/);
    expect(read?.block).toMatch(/### Their mail\n2 messages/);
    // What comes from outside is marked as someone else's words.
    expect(read?.block).toContain(OUTSIDE_CONTENT_NOTE);
    expect(read?.evidence).toEqual(['1 events: Dentist', '2 messages']);
  });

  it('reads nothing, and adds nothing, for a message about something else', async () => {
    calendar.mockClear();
    expect(await preReadForTurn(db, 'u1', 'What can I sell?', { hands })).toBeNull();
    expect(calendar).not.toHaveBeenCalled();
  });

  it('says why when a read fails, and invents nothing in its place', async () => {
    const failing = {
      calendar_read: async () => ({ success: false, error: 'not switched on for OrangeCat yet' }),
    };
    const read = await preReadForTurn(db, 'u1', 'my calendar', { hands: failing });
    expect(read?.block).toMatch(/It could not be read: not switched on for OrangeCat yet/);
    expect(read?.block).not.toContain(OUTSIDE_CONTENT_NOTE);
    expect(read?.evidence).toEqual([]);
  });

  it('leaves out a read that is not allowed here (a hand switched off, an account not connected)', async () => {
    mail.mockClear();
    const read = await preReadForTurn(db, 'u1', 'Check my email and my calendar', {
      hands,
      allowed: id => id === 'calendar_read',
    });
    expect(mail).not.toHaveBeenCalled();
    expect(read?.block).not.toMatch(/Their mail/);
    expect(
      await preReadForTurn(db, 'u1', 'Check my email', { hands, allowed: () => false })
    ).toBeNull();
  });

  it('survives a hand that throws', async () => {
    const read = await preReadForTurn(db, 'u1', 'my calendar', {
      hands: {
        calendar_read: async () => {
          throw new Error('boom');
        },
      },
    });
    expect(read?.block).toMatch(/It could not be read: the read failed just now/);
  });
});

describe('the to-do list', () => {
  const db = {} as never;
  it('is heard as a thing to look at, not in an instruction to add to it', () => {
    expect(connectorIntent('What is on my to-do list?')).toEqual({ tasks: true });
    expect(connectorIntent('what should I do today')).toEqual({
      calendar: { days: 1 },
      tasks: true,
    });
    expect(connectorIntent('Was muss ich erledigen?')).toEqual({ tasks: true });
    expect(connectorIntent('create a task to call the landlord')).toBeNull();
  });

  it('is read in code, and is the person’s own words, not marked as outside content', async () => {
    const tasks = vi.fn(async () => ({ success: true, data: { text: '1 open: tax form' } }));
    const read = await preReadForTurn(db, 'u1', 'my tasks', { hands: { tasks_read: tasks } });
    expect(tasks).toHaveBeenCalledWith(db, 'u1', {});
    expect(read?.block).toMatch(/### Their to-do list\n1 open: tax form/);
    expect(read?.block).not.toContain(OUTSIDE_CONTENT_NOTE);
  });
});

describe('a bot’s prompt', () => {
  it('ends with what was read for this message', () => {
    const prompt = buildCompanionSystemPrompt({
      definition: 'You plan days.',
      memories: [],
      readNow: '## Read just now, for this message\n\n### Their calendar\nDentist',
    });
    expect(prompt?.endsWith('### Their calendar\nDentist')).toBe(true);
  });
});

describe('the calendar read before the model answers', () => {
  it('carries the zone the browser sent, for a person who never set one', async () => {
    const seen: Array<Record<string, unknown>> = [];
    const hands = {
      calendar_read: async (_s: unknown, _u: string, params: Record<string, unknown>) => {
        seen.push(params);
        return { success: true, data: { text: 'Nothing in your calendar for the next 7 days.' } };
      },
    };
    await preReadForTurn({} as never, 'u1', "what's my day?", {
      hands: hands as never,
      zone: 'Europe/Zurich',
    });
    expect(seen).toEqual([{ days: 1, zone: 'Europe/Zurich' }]);
  });
});

describe('asking about one’s day in plain words', () => {
  it('reads today for "my day" and a week for "my week"', () => {
    expect(connectorIntent("what's my day?")).toEqual({ calendar: { days: 1 } });
    expect(connectorIntent('Wie sieht mein Tag aus?')).toEqual({ calendar: { days: 1 } });
    expect(connectorIntent('how does my week look')).toEqual({ calendar: { days: 7 } });
  });
});

describe('a sum in the message', () => {
  it('is worked out before the model answers, with no hand needed', async () => {
    const read = await preReadForTurn({} as never, 'u1', 'What is 17.5% of 2,348.60?', {
      allowed: () => false,
    });
    expect(read?.block).toMatch(/17\.5% of 2348\.60 = 411\.005/);
    expect(read?.plain).toBe('17.5% of 2348.60 = 411.005.');
  });
});

describe('a read that hangs (live, 2026-11-15)', () => {
  it('is stopped after 12 seconds and said so; the answer goes on without it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const hang = () => new Promise<never>(() => undefined);
      const read = preReadForTurn({} as never, 'u1', 'what do I have next week', {
        hands: { calendar_read: hang, tasks_read: hang, gmail_read: hang } as never,
      });
      await vi.advanceTimersByTimeAsync(12_000);
      const got = await read;
      expect(got?.block).toMatch(/took longer than 12 seconds/);
      expect(got?.evidence).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('what the owner saw live, 2026-11-15', () => {
  it('a sentence in quotes is the subject, not an ask to read the calendar', () => {
    expect(connectorIntent("Translate 'I will be late for the meeting' into German")).toBeNull();
    expect(connectorIntent('Translate "my calendar is full" into French')).toBeNull();
    expect(connectorIntent('What is in my calendar next week?')).not.toBeNull();
  });

  it('a calendar answer is a list by day that flags what needs attention', () => {
    const note = calendarAnswerNote('Europe/Zurich');
    expect(note).toMatch(/grouped by day/);
    expect(note).toMatch(/Europe\/Zurich/);
    expect(note).toMatch(/Do not list what you cannot do/);
  });
});
