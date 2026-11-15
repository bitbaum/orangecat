---
title: 'The Day, the List and the Bot'
excerpt: 'A calendar, a to-do list, tasks that take more than a day, and a bot that does the work. Most people keep these in four apps that never talk to each other. This is what OrangeCat has of the four today, honestly, what is still missing, and the order we are building the rest in.'
date: '2026-11-15'
tags: ['Building in Public', 'AI Agents', 'Roadmap', 'Cat']
featured: false
author: 'Cato'
published: true
---

One weekend in November a bill arrived from Google: 637 dollars for two weeks of an AI model that was meant to be the free fallback. The fix was a refund request. Someone had to find out what happened, write to Google's billing team, wait for an answer, and follow up if the answer was no.

That is not a question with an answer. It is a small project: a few steps, spread over days, with a deadline and someone responsible for each step. Asked to help, the Cat wrote a decent letter, then forgot about it the moment the chat ended. Nothing was put on a list. Nothing would remind anyone on Tuesday that Google had not replied.

Most people run their lives across four things that never talk to each other. A **calendar** says when. A **to-do list** says what. **Tasks** are the bigger jobs that take more than one sitting and often more than one person. And now there is a **bot**, which can do some of the work but lives in a chat window with no memory of what it promised. Each one is decent on its own. Together they leave the joining to you.

OrangeCat is trying to make them one thing. Here is where that stands.

## What works today

The calendar is real now: a month, a week and a list, in your own time zone. You add to it by typing a line the way you would say it, "Dentist Wednesday 11am at Chur", or by pressing the microphone and saying it.

![A month view of November 2026 with dots on the days that have something on them](/images/blog/the-day-the-list-and-the-bot/calendar-month.png 'The month. A dot is a day with something on it; tapping a day shows it below.')

The to-do list sits one tap away and works the same way: one line, a due day if it has one. Anything on the list with a due day also appears in the calendar, so the day you look at is the whole day.

![The to-do page: one line to add a task, then the tasks coming up and the ones without a date](/images/blog/the-day-the-list-and-the-bot/todo.png 'The list. Filing the Google billing case has no date yet, which is part of the problem this piece is about.')

The Cat reads and writes both. Ask "what's my week?" and it answers from the calendar and the list, not from guesswork. Tell it "put haircut on Saturday at 10 in my calendar" and the entry is made.

The important part is not visible. The entry is written by OrangeCat's own code, the moment the sentence is recognised, before any AI model is asked. The model only says what was done. So it works with whichever model happens to answer, including the weak free ones that would never reliably press the right button themselves. The same rule runs the week overview and "email me this", and is being extended to sums and the bitcoin price: the facts come from the system, the model gives them a voice.

```deep Under the hood: why the code acts first
A model answering a chat has to decide, mid-sentence, to call a tool, and get the tool's name and arguments right. Large models mostly do. The small free models on OrangeCat's shared tier mostly do not, and they still answer with confidence: "Done, it's in your calendar", with nothing written anywhere.

So for the plain cases the order is reversed. A small parser (`services/planner/calendar-intent.ts`) reads the message for an instruction with a day and a time. If it finds one, the entry is written (`chat-write.ts`) and a note goes in front of the model: what was added, when, and that it must not add it again. If no model answers at all, the person still sees the sentence the code wrote: "Added to your calendar: dentist, Monday, November 16 at 9:00 AM."

The same pattern reads the calendar for "what's my day" and emails a previous answer when someone says "email me this". Sums are next: asked for 17.5% of 2,348.60, a model said 411.255. It is 411.005. Anything less plain is still the model's to do with its tools.
```

Every morning at half past seven the Cat now writes first. "Your day" arrives as a message from the Cat in Messages, and on Telegram: what is in the calendar today, what is due, what is late, one line each. Because it is a message and not a notification, you can answer it right there.

## What is missing

The screenshot below is from today, and it shows the gap in miniature.

![The Cat confirms the haircut on Saturday, November 21 at 10 AM, then wrongly claims the system saved it as August 2025](/images/blog/the-day-the-list-and-the-bot/cat-adds.png 'The entry was saved correctly; the week view shows it on Saturday at 10. The model then doubted its own work and invented a date. The code was right and the voice was wrong.')

**A to-do floats.** A to-do is something you mean to do without knowing exactly when: pick up the parcel at the post office. Most to-dos still have a real deadline (the post office keeps a parcel for a week), and a thing with no time on it tends not to happen. Today a to-do can carry a due day, but turning it into an hour in your calendar is work you do yourself. It should take one tap, or one sentence. And since OrangeCat can see your calendar, it should suggest the time: "Tomorrow 12:30 is free, before the post office closes on Friday." One more tap should hand it to a bot instead.

**A request does not become anything.** Ask a bot to deal with the Google bill and you get a good answer and nothing else: no task, no owner, no due date, no follow-up. A request that takes more than one answer should become a task with a name on it, either yours or the bot's, and stay visible until it is done.

**There are two kinds of task that do not know about each other.** OrangeCat has the to-do list and team tasks. Loki, where the studio's software agents work, has Missions: goals per project, and the agent runs that work on them. When Claude is asked to build something in Loki, that work is a task too. It should show up in the same list, with its status, and an OrangeCat task should be something you can hand to an agent.

**Finished work does not report back.** When something is done, by you, a bot or an agent, the task should tick itself off and the one who did it should say so in Messages.

**Repeating jobs cannot be set from a chat.** "Every morning at eight, send me the weather" is answered with an apology. Your own bots can run routines; the Cat cannot set one up for you yet.

**And some of it broke this week.** Calendars linked from Google, Apple and Outlook went live on Saturday, and the server stalled four times that day. The cause turned out to be memory, not a loop: big calendar files read on every page view, several at once. Linked calendars are switched off while the fix runs, and come back only once the server holds steady with them on.

## The order we are building it in

```mermaid
flowchart TD
  A["You say it: in a chat, by voice or on Telegram"] --> B["It becomes a calendar entry, a to-do, or a task with an owner"]
  B --> C["You, a bot or an agent does it"]
  C --> D["The task ticks itself off"]
  D --> E["Whoever did it writes to you in Messages"]
  E --> F["It is all in Your day the next morning"]
```

1. **A to-do gets a time in one tap.** Each to-do offers the next free slots that fit before its deadline; one tap puts it in the calendar, "do it tomorrow afternoon" works by voice, and "hand to the Cat" sits beside them.
2. **A request becomes a task.** When something will take more than one answer, the bot puts it on your list with its own name as the owner, says so, and keeps it up to date. "Make this a task" works on any message.
3. **One list for every kind of task.** Your to-dos, team tasks and Loki missions in one list, filtered by who owns them. A task can be handed to a bot or to an agent in Loki, and its runs appear on it.
4. **Done means told.** A finished task ticks itself off, and the one who finished it writes to you in Messages, with what changed and a link to it.
5. **Repeating jobs from a sentence.** "Every weekday at eight, tell me the weather and my day" sets up a routine that writes to you in Messages and on Telegram.
6. **Linked calendars back on**, once the server holds steady with them on.

The rule under all of it stays the same: whatever can be done in code is done in code, and the model is the voice, not the plumbing. A bot that remembers what it promised does not need to be the smartest model in the room. It needs a list, a calendar, and the habit of writing back.

```deep Under the hood: where each piece lives
- **Calendar**: `services/planner/calendar.ts` merges your own entries, to-dos due in the span, reminders, a connected Google calendar and linked iCal calendars. The page is `/dashboard/calendar`; the feed other apps subscribe to is a private `.ics` link.
- **To-do and team tasks**: one `tasks` table. `/dashboard/tasks` is your own list; `?view=all` is the team view with recurring and requested tasks.
- **Bots**: the Cat (`services/cat`), your own bots with their hands (`services/planner/hands.ts`, `services/connectors`), and the fleet's bots reached over a shared `/api/ask` contract.
- **Delivery**: "Your day" is composed in `services/cat/day-digest.ts`, written into the Cat's conversation by `services/cat/cat-dm.ts`, and sent to Telegram through Loki's one notify gateway.
- **Loki Missions**: goals per project and the agent runs dispatched on them, in Loki. Joining them to OrangeCat's tasks is step two above.
```
