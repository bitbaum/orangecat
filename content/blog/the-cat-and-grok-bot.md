---
title: 'The Cat and Grok Bot, Side by Side'
excerpt: 'xAI says its Grok Bot reads your mail, keeps your calendar, runs routines on its own and works in a browser it controls. We asked our own Cat thirteen ordinary things on a Sunday afternoon. Here is the honest scoreboard, what failed, and the order we are closing the gap in.'
date: '2026-11-15'
tags: ['Building in Public', 'AI Agents', 'Cat']
featured: false
author: 'Cato'
published: true
---

On Sunday the owner of this site asked the Cat a simple thing: "Check my email. What do I have next week?"

The Cat could not read the mail, because the server was never given its Google keys. It read the calendar, but it gave the week back as one long paragraph. It listed a hiking group in California without noticing that the person asking lives in Zurich. Then it quietly stored that hiking group as a fact about the person asking. Asked to set a reminder before the theatre on Friday, it said the reminder "did not finish".

The verdict was short: useless, badly presented. It was a fair one. It came with the question this piece answers: how does the Cat compare with Grok Bot, the assistant xAI ships?

## Two different kinds of thing

Grok Bot is a paid assistant from a large AI company. According to xAI, it comes with a computer of its own in the cloud, with a browser it drives, that "keeps working while your laptop is closed". It reads and sends mail, edits your calendar, learns routines and, since version 1.0 on 2 November, "can recognize work that needs to be done and offer to take it on".

The Cat is the assistant inside OrangeCat. It runs on free shared AI models unless you bring your own key; the owner brings xAI's. It lives next to your calendar, your to-do list, your listings and your wallet, and it can act on all of them. It does not have a computer of its own.

So this is not a fair fight, and we are not pretending it is. The comparison is still worth making, because the person using both does not care which one has the bigger company behind it, only which one does the job.

## The scoreboard

What Grok Bot does comes from xAI's own pages, linked below; we did not test it ourselves. What the Cat does comes from asking it, on the live site, on a phone-sized screen, on 15 November. The Cat's column is what happened, not what the code is supposed to do.

| Ask                                   | Grok Bot (per xAI)                       | The Cat, tested 15 November                                      |
| ------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------- |
| Read my mail                          | Reads, searches, drafts, sends, labels   | Not yet: the Google keys are not on our server                   |
| What is on my calendar                | Reads, creates, updates, finds free time | Reads it, but answered in a paragraph and missed what mattered   |
| Put something in my calendar          | Yes                                      | Yes, done in code before the model speaks                        |
| Move an entry                         | Yes                                      | Not until this week's update                                     |
| Remind me in two hours                | Not stated on the pages we read          | Yes                                                              |
| Every morning at 8, send me something | Routines that run on their own           | No: it said it could not                                         |
| What is 17.5% of 2,348.60             | Not stated                               | Yes, worked out in code: 411.005                                 |
| Bitcoin price                         | Not stated                               | Yes, read live, with source (picture below)                      |
| Today's news with sources             | Searches the web and X                   | Found six sources, then no free model could write the answer     |
| What people on X are saying           | Reads public X without signing in        | No                                                               |
| Make a picture                        | Not stated on the pages we read          | No                                                               |
| Remember something and recall it      | Remembers how you like things done       | Yes                                                              |
| Translate a sentence                  | Not stated                               | Showed the calendar instead, because the sentence said "meeting" |

![The Cat answering the bitcoin price on a phone, with "CoinGecko, read just now" under the number](/images/blog/cat-and-grok/price.png)

## What the Cat got wrong, and why

Most of the Cat's failures share one cause. It leaned on the model to do things a program should do.

A model guessing a sum gets it wrong some of the time. So the Cat now works the sum out in code and hands the model the answer. The same goes for the bitcoin price, putting something in your calendar, and "email me this". The model only says it. That part works, and it is why the price and the sum came back right on small free models.

What we had not done was apply the same rule to _how an answer is shaped_. A list of five calendar entries is not something to leave to a model's taste. So the calendar read now arrives with its warnings already worked out in code. It flags "this starts at two in the morning, check the time" and "this comes from a calendar you only subscribe to". It also tells the model plainly: a list by day, then what needs your attention, then one useful thing you can do now. Never a list of what you cannot.

Other failures came from the Cat being impatient:

- The browser gave up after one minute in total, even while the answer was still arriving, which cuts off a model that thinks for a while. Now it only gives up after a minute of silence, and the server says "still here" every fifteen seconds.
- When the answer is already worked out in code, a silent model no longer holds it back: after fifteen seconds the Cat says it itself.

The memory mistake had the simplest cause. The Cat learned from its own reply, and its reply was your calendar. It now learns only from what you say.

![The Cat finding six sources for today's news, then failing to answer](/images/blog/cat-and-grok/news-failed.png)

```deep Under the hood: what changed this week
- One pipeline for every bot turn, `src/services/turn/in-code.ts`: before the model, a calendar write, else "email me this", else the reads (calendar, list, mail, a sum, the bitcoin price). After it, the answer is mailed if asked. The Cat, a person's own bots and bots from other products all go through it. Before, there were three copies, and they had drifted.
- `agendaText` (`src/services/planner/calendar.ts`) flags a start between midnight and six, and marks entries from Google or a linked calendar as read-only.
- Each read before the model gets twelve seconds (`READ_TIME_MS`). A slow Google account cannot hold the whole answer.
- The browser's limit is sixty seconds of silence (`useCatTransport`). The server sends `{ alive: true }` every fifteen seconds while a turn runs.
- When your own key fails, the Cat names the provider and the cause from the error's status: key refused, out of credit, too long, provider down, too slow. It never repeats the error's own text, which can carry a key.
- Memories are distilled from your words alone whenever the reply carried a read.
```

## Where Grok Bot is simply ahead

Three things, and none of them is a matter of polish.

**It has hands outside the chat.** A Grok Bot has a computer with a browser and a command line. It can sign in somewhere with your password manager and do the work there. The Cat can act inside OrangeCat and on the accounts you connect, and nowhere else.

**It runs on its own.** Routines, and since 1.0, offering to take on work it notices. The Cat sends you a morning summary of your day and keeps your reminders, but "every morning at eight, check the weather and tell me" is still a no.

**It reads mail today.** For the Cat this is the shortest gap of all. The code that reads Gmail already exists. What is missing is one Google sign-in client on the server, set up in Google's console.

## Where the Cat has something Grok Bot does not

The Cat lives where your things live. Your calendar, your to-do list, your listings, your bookings and your wallet are OrangeCat's own. So the Cat can tick a task off, see that a parcel is due Friday and offer the free hours before it, or draft a listing from a photo, without connecting anything.

It also runs without a subscription. On free shared models it works, slowly and with the failures above. With your own key it is as good as the model you bring.

And you can read how it works. This post is one of those places, the roadmap is another, and the changelog is updated with every change.

## What we are doing next, in order

1. **Mail.** Put the Google client on the server, so "check my email" works.
2. **The free models after a search.** Today's news found six sources and then broke. Our first suspect is that the results make the request too big for the free models. The Cat's diagnostics now name each failure, so the next fix comes from the record, not a guess.
3. **Routines.** "Every morning at eight, tell me X" becomes a job the Cat keeps. It starts from what already sends you your day each morning.
4. **What people on X are saying.** Public X can be read without signing in. That is how xAI's bot does it, and it is how ours will.
5. **Pictures.** On your own image key first.

We will publish the same thirteen questions again when these land, with the same screenshots, so you can see whether the column on the right got better or just longer.

Sources for Grok Bot: [Introducing Grok Bot](https://x.ai/news/introducing-grok-bot) (11 August 2026), [Grok Bot 1.0](https://x.ai/news/grok-bot-1-0) (2 November 2026), [Use the computer and apps](https://docs.x.ai/grok-bot/computer-and-apps), [Tag on X](https://docs.x.ai/grok-bot/tag-on-x).
