import { describe, expect, it } from 'vitest';
import {
  EVERY_DAY,
  WEEKDAYS,
  isRoutineDue,
  nextRoutineDue,
  parseRoutineDays,
  parseTimeLocal,
  routineAsk,
  scheduleWords,
  type RoutineState,
} from '@/services/cat/routine-schedule';

/** 08:00 in Zurich; in November Zurich is UTC+1, so 07:00Z. */
const morning = (over: Partial<RoutineState> = {}): RoutineState => ({
  timeLocal: '08:00',
  zone: 'Europe/Zurich',
  days: [...EVERY_DAY],
  enabled: true,
  nextRunAt: '2026-11-16T07:00:00.000Z',
  lastRunAt: null,
  ...over,
});

describe('when a routine is due', () => {
  it('is due at its time in the person’s zone, not in UTC', () => {
    expect(isRoutineDue(morning(), new Date('2026-11-16T07:05:00Z'))).toBe(true);
    // 08:05 UTC would be 09:05 in Zurich; 06:55Z is 07:55 there: not yet.
    expect(isRoutineDue(morning(), new Date('2026-11-16T06:55:00Z'))).toBe(false);
    const newYork = morning({ zone: 'America/New_York', nextRunAt: '2026-11-16T13:00:00.000Z' });
    expect(isRoutineDue(newYork, new Date('2026-11-16T07:05:00Z'))).toBe(false);
    expect(isRoutineDue(newYork, new Date('2026-11-16T13:05:00Z'))).toBe(true);
  });

  it('runs once a day, never twice', () => {
    const ran = morning({ lastRunAt: '2026-11-16T07:00:30.000Z' });
    expect(isRoutineDue(ran, new Date('2026-11-16T07:15:00Z'))).toBe(false);
    // Yesterday's run does not count against today.
    const yesterday = morning({ lastRunAt: '2026-11-15T07:00:30.000Z' });
    expect(isRoutineDue(yesterday, new Date('2026-11-16T07:15:00Z'))).toBe(true);
  });

  it('keeps to weekdays', () => {
    const weekdays = morning({ days: [...WEEKDAYS], nextRunAt: '2026-11-15T07:00:00.000Z' });
    // 2026-11-15 is a Sunday.
    expect(isRoutineDue(weekdays, new Date('2026-11-15T07:05:00Z'))).toBe(false);
    expect(isRoutineDue(weekdays, new Date('2026-11-16T07:05:00Z'))).toBe(true);
    // From Saturday, the next run is Monday 08:00 in Zurich.
    expect(
      nextRoutineDue(new Date('2026-11-14T10:00:00Z'), {
        timeLocal: '08:00',
        zone: 'Europe/Zurich',
        days: WEEKDAYS,
      })
    ).toBe('2026-11-16T07:00:00.000Z');
  });

  it('does not send a morning routine hours late, nor before its next run, nor when paused', () => {
    expect(isRoutineDue(morning(), new Date('2026-11-16T11:30:00Z'))).toBe(false);
    expect(
      isRoutineDue(
        morning({ nextRunAt: '2026-11-17T07:00:00.000Z' }),
        new Date('2026-11-16T07:05:00Z')
      )
    ).toBe(false);
    expect(isRoutineDue(morning({ enabled: false }), new Date('2026-11-16T07:05:00Z'))).toBe(false);
  });

  it('a routine set after today’s time first runs tomorrow', () => {
    expect(
      nextRoutineDue(new Date('2026-11-15T10:00:00Z'), {
        timeLocal: '08:00',
        zone: 'Europe/Zurich',
        days: EVERY_DAY,
      })
    ).toBe('2026-11-16T07:00:00.000Z');
  });
});

describe('reading what was said', () => {
  it('reads days and times', () => {
    expect(parseRoutineDays(undefined)).toEqual([...EVERY_DAY]);
    expect(parseRoutineDays('daily')).toEqual([...EVERY_DAY]);
    expect(parseRoutineDays('weekdays')).toEqual([...WEEKDAYS]);
    expect(parseRoutineDays('mon, thu')).toEqual([1, 4]);
    expect(parseRoutineDays('Monday')).toEqual([1]);
    expect(parseRoutineDays('someday')).toBeNull();
    expect(parseTimeLocal('8')).toBe('08:00');
    expect(parseTimeLocal('8:30 pm')).toBe('20:30');
    expect(parseTimeLocal('07:45')).toBe('07:45');
    expect(parseTimeLocal('25:00')).toBeNull();
  });

  it('says the schedule in words', () => {
    expect(scheduleWords({ timeLocal: '08:00', zone: 'Europe/Zurich', days: EVERY_DAY })).toBe(
      'every day at 08:00 (Europe/Zurich)'
    );
    expect(scheduleWords({ timeLocal: '09:00', zone: 'UTC', days: [1, 4] })).toBe(
      'on Mondays and Thursdays at 09:00 (UTC)'
    );
  });

  it('knows a routine ask from a one-off', () => {
    expect(routineAsk('Every morning at 8, send me the weather in Zurich.')).toEqual({
      time: '08:00',
      days: 'daily',
    });
    expect(routineAsk('Each Monday at 9 list my week')).toEqual({ time: '09:00', days: 'monday' });
    expect(routineAsk('On weekdays at 7:30 tell me the bitcoin price')?.days).toBe('weekdays');
    expect(routineAsk('What is the weather in Zurich?')).toBeNull();
    expect(routineAsk('I go running every morning')).toBeNull();
  });
});
