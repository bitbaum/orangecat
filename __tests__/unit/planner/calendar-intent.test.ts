import { describe, expect, it } from 'vitest';
import { calendarWriteIntent, entryParams } from '@/services/planner/calendar-intent';

/** 2026-11-14 is a Saturday. */
const today = '2026-11-14';
const ask = (m: string) => calendarWriteIntent(m, today);

describe('an instruction to put something in the calendar', () => {
  it('is heard when it names the calendar and says when', () => {
    expect(ask('Put dentist on Monday at 9 in my calendar')).toMatchObject({
      title: 'dentist',
      day: '2026-11-16',
      time: '09:00',
    });
    expect(ask('add lunch with Ana tomorrow 12:30 to my calendar')).toMatchObject({
      title: 'lunch with Ana',
      day: '2026-11-15',
      time: '12:30',
    });
    expect(ask('Calendar: Flight to Berlin 2026-12-03 7am')).toMatchObject({
      title: 'Flight to Berlin',
      day: '2026-12-03',
      time: '07:00',
    });
    expect(
      ask('Can you schedule a call with the accountant Friday 3pm for 30 min in my calendar?')
    ).toMatchObject({
      title: 'a call with the accountant',
      day: '2026-11-20',
      time: '15:00',
      minutes: 30,
    });
  });

  it('is heard in German', () => {
    expect(ask('Trag Zahnarzt am Montag um 9 Uhr in meinen Kalender ein')).toMatchObject({
      title: 'Zahnarzt',
      day: '2026-11-16',
      time: '09:00',
    });
  });

  it('puts a time with no day said on today', () => {
    expect(ask('put yoga at 6pm in my calendar')).toMatchObject({ day: today, time: '18:00' });
  });

  it('is not heard when the calendar is not named, or nothing says when', () => {
    expect(ask('Put dentist on Monday at 9')).toBeNull();
    expect(ask('what is in my calendar tomorrow')).toBeNull();
    expect(ask('add the dentist to my calendar')).toBeNull();
    expect(ask('How do I use my calendar?')).toBeNull();
  });

  it('becomes what the calendar’s write takes', () => {
    expect(entryParams(ask('Put dentist Monday 9am at Chur in my calendar')!)).toEqual({
      title: 'dentist',
      start: '2026-11-16T09:00',
      minutes: 60,
      location: 'Chur',
    });
    expect(entryParams(ask('add holiday on 18.11. to my calendar')!)).toEqual({
      title: 'holiday',
      start: '2026-11-18',
    });
  });
});

/** G's message, live 2026-12-03 21:17 Zurich. */
const G_MESSAGE =
  'Please add this event to my calendar: "Meet Agatha at Hiltl Dachterrasse", Friday 4 December 2026, 12:00-13:30 Zurich time, at Bahnhofstrasse 88, 8001 Zürich.';

describe('a full calendar request with a quoted title', () => {
  const entry = calendarWriteIntent(G_MESSAGE, '2026-12-03');

  it('reads title, day, start, end, zone and place', () => {
    expect(entry).toMatchObject({
      title: 'Meet Agatha at Hiltl Dachterrasse',
      day: '2026-12-04',
      time: '12:00',
      endTime: '13:30',
      minutes: 90,
      zone: 'Europe/Zurich',
      place: 'Bahnhofstrasse 88, 8001 Zürich',
    });
  });

  it('is written with an end and the zone, not a default hour', () => {
    expect(entryParams(entry!)).toEqual({
      title: 'Meet Agatha at Hiltl Dachterrasse',
      start: '2026-12-04T12:00',
      end: '2026-12-04T13:30',
      zone: 'Europe/Zurich',
      location: 'Bahnhofstrasse 88, 8001 Zürich',
    });
  });

  it('leaves it to the model when the weekday contradicts the date', () => {
    expect(calendarWriteIntent(G_MESSAGE.replace('Friday', 'Monday'), '2026-12-03')).toBeNull();
  });

  it('reads German and am/pm ranges', () => {
    expect(
      calendarWriteIntent(
        'Trag "Zahnarzt" am 4. Dezember 2026 von 9:00 bis 10:30 Uhr in meinen Kalender ein',
        '2026-12-03'
      )
    ).toMatchObject({ title: 'Zahnarzt', day: '2026-12-04', time: '09:00', endTime: '10:30' });
    expect(
      calendarWriteIntent('Add "Call" on December 4, 2026 9am-10am to my calendar', '2026-12-03')
    ).toMatchObject({ time: '09:00', endTime: '10:00' });
  });
});
