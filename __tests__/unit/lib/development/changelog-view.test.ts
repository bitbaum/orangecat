import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  forReaders,
  groupChangelog,
  isHousekeeping,
  shippedHeadlines,
  splitLead,
} from '@/lib/development/changelog-view';

describe('splitLead', () => {
  it('takes the first sentence as the headline', () => {
    expect(
      splitLead('Your tasks are yours. A task is seen by the person who made it. Before, all.')
    ).toEqual({
      lead: 'Your tasks are yours.',
      rest: 'A task is seen by the person who made it. Before, all.',
    });
  });

  it('keeps a one-sentence line whole', () => {
    expect(splitLead('Nothing disappears in dark mode.')).toEqual({
      lead: 'Nothing disappears in dark mode.',
      rest: '',
    });
  });
});

describe('groupChangelog', () => {
  const day = (date: string, n = 1) => ({ date, lines: Array.from({ length: n }, () => ({})) });

  it('keeps the last 30 days open and folds older days per month, newest first', () => {
    const days = [
      day('2026-11-12', 2),
      day('2026-10-20'),
      day('2026-10-10', 3),
      day('2026-10-01'),
      day('2026-09-15'),
    ];
    const { recent, months } = groupChangelog(days);
    expect(recent.map(d => d.date)).toEqual(['2026-11-12', '2026-10-20']);
    expect(months.map(m => [m.key, m.label, m.lineCount])).toEqual([
      ['2026-10', 'October 2026', 4],
      ['2026-09', 'September 2026', 1],
    ]);
  });

  it('returns nothing for an empty record', () => {
    expect(groupChangelog([])).toEqual({ recent: [], months: [] });
  });
});

describe('isHousekeeping', () => {
  // Seen on orangecat.ch/changelog on 2026-12-07, written by agent runs.
  const housekeeping = [
    'e2e ok — no changes (mwdwf70c)',
    'e2e ok — no changes (probe ran git status on a clean tree; no files changed, nothing committed or pushed).',
    'picked up the Cat Bot QA findings (P0 1-5, P1 1-11)',
    'Opened PR #1664 (docs/cat-bot-parity, auto-merge on) adding docs/PARITY.md: names the platform Cat Bot',
    'PARITY.md committed on docs/cat-bot-parity (f89df0cc), push with pre-push hooks running',
    'PR #1601 opened (fix/auth-first-paint-418, a1efa319)',
    'PR https://github.com/bitbaum/orangecat/pull/1657 (test/box-safe-unit-tests, auto-merge on) makes the unit suite pass',
    'PR bitbaum/orangecat#1601 fixes /auth React #418',
    'took over Developer+QA companions workstream from cloud session',
    'step1 confirmed (accountkit 0.29.0 on npm; #1606/#1607 deployed)',
  ];

  it.each(housekeeping)('hides %s', line => {
    expect(isHousekeeping(line)).toBe(true);
  });

  it('keeps every entry CHANGELOG.md holds for readers', () => {
    // The map carries the bullets with their bold dropped; read them the same way.
    const entries = readFileSync(join(process.cwd(), 'CHANGELOG.md'), 'utf8')
      .split('\n')
      .filter(line => line.startsWith('- '))
      .map(line => line.slice(2).replace(/\*\*/g, ''));
    expect(entries.length).toBeGreaterThan(100);
    expect(entries.filter(isHousekeeping)).toEqual([]);
  });
});

describe('forReaders', () => {
  it('drops housekeeping lines, and a day left with none', () => {
    const days = [
      { date: '2026-11-13', lines: [{ text: 'Fixed: a wallet shows its balance.' }] },
      { date: '2026-11-12', lines: [{ text: 'e2e ok — no changes (mwdwf70c)' }] },
    ];
    expect(forReaders(days)).toEqual([days[0]]);
  });
});

describe('shippedHeadlines', () => {
  const day = [
    'Listening together. Under every playlist there is a link, and whoever opens it hears it.',
    'e2e ok — no changes (mwdwf70c)',
    'Klangy knows how a record is built. Intro, break, drop and outro are measured.',
    'Give a playlist away.',
    'Twenty pieces by one artist. Titles are as the artist gave them.',
    '',
  ].join('\n');

  it('shows the lead sentence of the first entries and counts the rest', () => {
    expect(shippedHeadlines(day)).toEqual({
      headlines: [
        'Listening together.',
        'Klangy knows how a record is built.',
        'Give a playlist away.',
      ],
      more: 1,
    });
  });

  it('never hands the page more text than its headlines', () => {
    const long = Array.from({ length: 40 }, (_, i) => `Entry ${i}. ${'word '.repeat(200)}`).join(
      '\n'
    );
    const { headlines, more } = shippedHeadlines(long);
    expect(headlines.join(' ').length).toBeLessThan(60);
    expect(more).toBe(37);
  });

  it('a day of housekeeping only has nothing to show', () => {
    expect(shippedHeadlines('e2e ok\npicked up the QA findings')).toEqual({
      headlines: [],
      more: 0,
    });
  });
});
