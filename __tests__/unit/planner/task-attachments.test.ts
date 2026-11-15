import { describe, expect, it } from 'vitest';
import {
  isOwnTaskFilePath,
  linksIn,
  taskAttachmentsOf,
} from '@/services/planner/task-attachment-shape';
import { parseQuickAdd, titleWithLinks } from '@/services/planner/quick-add';
import { entryParams } from '@/services/planner/calendar-intent';

const USER = '0b7c4a1e-1111-2222-3333-444455556666';

describe('a link in the line becomes a link on the task', () => {
  it('takes the address out of the words, sentence punctuation left behind', () => {
    expect(linksIn('Read https://hack.zurich/rules, then sign up')).toEqual({
      rest: 'Read , then sign up',
      links: [{ kind: 'link', url: 'https://hack.zurich/rules', label: 'hack.zurich' }],
    });
    expect(linksIn('See (https://www.example.com/a?b=1).').links[0]).toEqual({
      kind: 'link',
      url: 'https://www.example.com/a?b=1',
      label: 'example.com',
    });
  });

  it('keeps each address once, and leaves a line with none alone', () => {
    expect(linksIn('a https://x.ch b https://x.ch').links).toHaveLength(1);
    expect(linksIn('Call the landlord tomorrow')).toEqual({
      rest: 'Call the landlord tomorrow',
      links: [],
    });
  });

  it('never reads a day out of a path', () => {
    const read = parseQuickAdd('Rules https://hack.zurich/2026/11/21/rules tomorrow', '2026-11-15');
    expect(read.title).toBe('Rules');
    expect(read.day).toBe('2026-11-16');
    expect(read.links).toEqual(['https://hack.zurich/2026/11/21/rules']);
    expect(titleWithLinks(read)).toBe('Rules https://hack.zurich/2026/11/21/rules');
  });

  it('a calendar entry keeps its link in its words, having nowhere else to keep it', () => {
    const read = parseQuickAdd('Call https://meet.example.com/abc Monday 9am', '2026-11-15');
    expect(entryParams({ ...read, day: read.day ?? '2026-11-15' }).title).toBe(
      'Call https://meet.example.com/abc'
    );
  });
});

describe('what a task carries', () => {
  it('is read back defensively: only well-formed entries survive', () => {
    expect(
      taskAttachmentsOf([
        { kind: 'image', path: `${USER}/tasks/a.png`, name: 'letter.png', mimeType: 'image/png' },
        { kind: 'text', path: `${USER}/tasks/b.txt` },
        { kind: 'link', url: 'javascript:alert(1)', label: 'x' },
        { kind: 'link', url: 'https://x.ch/', label: 'x.ch' },
        null,
        'nope',
      ])
    ).toEqual([
      { kind: 'image', path: `${USER}/tasks/a.png`, name: 'letter.png', mimeType: 'image/png' },
      { kind: 'text', path: `${USER}/tasks/b.txt`, name: 'b.txt' },
      { kind: 'link', url: 'https://x.ch/', label: 'x.ch' },
    ]);
    expect(taskAttachmentsOf(null)).toEqual([]);
  });

  it('a file is served only from its owner’s own tasks folder', () => {
    expect(isOwnTaskFilePath(`${USER}/tasks/9f.png`, USER)).toBe(true);
    expect(isOwnTaskFilePath(`someone-else/tasks/9f.png`, USER)).toBe(false);
    expect(isOwnTaskFilePath(`${USER}/cat/9f.png`, USER)).toBe(false);
    expect(isOwnTaskFilePath(`${USER}/tasks/../../x.png`, USER)).toBe(false);
  });
});
