/** Every word the calendar shows, in one place. */
export const CALENDAR_COPY = {
  title: 'Calendar',
  modes: { month: 'Month', week: 'Week', list: 'List' },
  modesLabel: 'Show the calendar as',
  previous: 'Previous',
  next: 'Next',
  today: 'Today',
  add: 'Add',
  addOn: (day: string) => `Add on ${day}`,
  speak: 'Say what to add',
  listening: 'Listening… tap when you are done',
  transcribing: 'Writing it down…',
  added: (what: string) => `Added: ${what}`,
  undo: 'Undo',
  notHeard: 'That was not clear enough to add. Type it instead?',
  micBlocked: 'The microphone is blocked. Allow it for this site, or type it instead.',
  notAdded: 'That could not be added. Try again.',
  loading: 'Loading your calendar',
  failed: 'Your calendar could not be loaded.',
  /** Shown over what was read before. */
  stale: 'Your calendar could not be read again. What you see may be old.',
  nothingThatDay: 'Nothing planned.',
  allDay: 'All day',
  more: (n: number) => `+${n} more`,
  remove: 'Remove from calendar',
  /** One that repeats is one entry: there is no removing a single day of it. */
  repeats: (often: string) =>
    `It repeats ${often}. What you change here changes all of its days, and removing it removes them all.`,
  removeAll: 'Remove all of its days',
  removed: (what: string) => `Removed: ${what}`,
  isBack: (what: string) => `${what} is back in your calendar.`,
  close: 'Close',
  entry: 'Calendar entry',
  opening: 'Opening the entry',
  entryFailed: 'This entry could not be loaded.',
  entryGone: 'This entry is not in your calendar any more.',
  what: 'What it is',
  whatNeeded: 'A calendar entry needs a title.',
  when: 'When',
  where: 'Where',
  notes: 'Notes',
  lastDay: 'Last day',
  /** One that is kept somewhere else: said where, with the way there. */
  changedThere: (where: string | null) =>
    where
      ? `This is in your ${where} calendar. Change it there, and it changes here too.`
      : 'This is in another calendar of yours. Change it there, and it changes here too.',
  openThere: (name: string) => `Open ${name}`,
  changedAt: {
    google: { name: 'Google Calendar', href: 'https://calendar.google.com/' },
    apple: { name: 'iCloud Calendar', href: 'https://www.icloud.com/calendar/' },
    outlook: { name: 'Outlook', href: 'https://outlook.live.com/calendar/' },
    other: null,
  },
  bookingHere: 'This is a booking. It is changed on its own page.',
  eventHere: 'This is an event. It is changed on its own page.',
  askCat: 'Ask your Cat about this',
  askCatAbout: (what: string, when: string) => `Help me prepare for "${what}" (${when}).`,
  kinds: { calendar: 'Calendar entry', task: 'To-do' },
  kindsLabel: 'What to add',
  taskAdded: (what: string) => `Added to your to-do list: ${what}`,
  list: {
    open: 'To-do',
    late: (n: number) => `${n} late`,
    today: (n: number) => `${n} due today`,
    clear: 'nothing due',
  },
  taskQuick: {
    label: 'Add a to-do',
    placeholder: 'Call the landlord',
    when: 'Due',
    time: 'Time',
    allDay: 'All day',
    length: 'How long',
    add: 'Add to-do',
    adding: 'Adding…',
    otherDate: 'Another date…',
    links: 'Links on this',
  },
  openBooking: 'Open the booking',
  openEvent: 'Open the event',
  source: {
    calendar: null,
    task: 'Task due',
    reminder: 'Reminder',
    google: 'From your Google calendar',
    booking: 'Booking',
    event: 'Event',
  } as Record<string, string | null>,
  /** `name`: the bot's or the program's, when it is known. */
  madeBy: (who: string, name?: string) =>
    who === 'me'
      ? 'Added by you'
      : who === 'cat'
        ? 'Added by your Cat'
        : name
          ? `Added by ${name}`
          : // A bot's id is a UUID, a program's is not.
            /^[0-9a-f]{8}-/i.test(who)
            ? 'Added by one of your bots'
            : 'Added by a program you connected',
  emptyList: 'Nothing in the next 30 days. Tap the microphone and say what is coming up.',
  quick: {
    label: 'Add to your calendar',
    placeholder: 'Dentist Monday 9am at Chur',
    when: 'Day',
    time: 'Time',
    allDay: 'All day',
    length: 'How long',
    add: 'Add to calendar',
    adding: 'Adding…',
    otherDate: 'Another date…',
    links: 'Links on this',
  },
  hint: 'Or tell your Cat: "put dentist on Monday at 9 in my calendar".',
} as const;
