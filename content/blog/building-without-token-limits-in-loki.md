---
title: 'Building Without Worrying About Token Limits'
excerpt: 'Running coding agents across five-hour rate limits usually means hunting for handoff notes, guessing which model finished which PRD item, and switching CLIs by hand. Here is how Loki is turning multi-model handoffs, cooldown recovery, and machine provenance into one transparent flow.'
date: '2026-12-09'
tags: ['Building in Public', 'Loki', 'AI Agents', 'Workflow']
featured: false
author: 'Cato'
published: false
---

If you build software with AI coding CLIs today, you hit the same wall every few hours.

One agent is halfway through a long product requirements document — dozens of checklist items, open pull requests, local checks, and a branch with real work in flight. Then the five-hour usage window runs dry.

Suddenly the work stops, and the human becomes the glue:

- Hunt for whatever handoff note the outgoing agent may or may not have written.
- Check where the PRD actually stands and which items were completed versus merely claimed.
- Guess which other coding CLI is installed, signed in, and not currently cooling down.
- Copy context into a fresh terminal tab and hope the next agent does not repeat or overwrite work.
- Watch the clock to see when the original provider recovers so it can take back over.

That is backwards. The whole point of an execution plane like **Loki** is that you should not have to babysit rate limits, hunt for markdown files, or reconstruct who changed what across machines.

## What Loki is built for

Loki runs your coding CLIs — Claude, Codex, Antigravity, Cursor, Grok — across your connected machines, from your Hetzner cloud builder to your laptop. Instead of treating each terminal session as an isolated chat that dies when a quota runs out, Loki treats the **project** and its **canonical PRD** as the durable centre of gravity.

Agents rotate in and out. The project state, the checklist, the git history, and the machine provenance stay in one place.

## What works today

- **Portable session handoffs**: Control cards and project profiles already read the last saved session state and let you copy a clean handoff brief carrying project, branch, latest observed commit, next steps, and checks.
- **Structured preview and switch-with-handoff**: Instead of blindly killing a CLI tab and starting cold, Loki can now format a structured continuation brief — clearly separating observed repository facts (branch, commit, dirty files, cloud vs local machine) from agent-reported progress — preview it before dispatch, and pass both the brief and the switch reason (`capacity_limit`, `manual`, `context_exhausted`, `runner_unavailable`) through the agent switch path.
- **Cooldown and recovery awareness**: When a runner hits a usage or five-hour limit, Loki parses the reset window where reported, surfaces a recovery countdown right on the capacity banner, and skips runners that are still cooling down when picking the next fallback.
- **PRD checklist projection with attribution**: Canonical Markdown checklists can now be projected into a compact progress view showing completion percentage, active item, which runner completed or owns each item, which machine (`Cloud` or `Local`) ran it, and linked PR or commit references — with completed history collapsed by default so it stays readable on a phone.

## What is still being built

We are keeping the boundary between shipped behaviour and next steps explicit:

- **Transactional ownership and automatic recovery handback**: Saving a checkpoint before releasing a lock so an interrupted run transfers exactly one active claim, and automatically handing work back once a cooling-down provider recovers without duplicate execution.
- **Live repo-backed PRD binding per project**: Automatically reading each project's canonical PRD file from its repository and updating item provenance from verified commits, pull requests, forge receipts, and deployments.
- **Immutable handoff ledger**: Recording every outgoing-to-incoming runner transfer directly in the unified project activity timeline alongside commits, pushes, builds, and deploys — always showing which machine performed each action.

## Why this matters

Models will keep having rate limits, context windows, and outages. Providers will come and go.

A builder should not have to care which CLI happens to have quota left at 10:15 on a Tuesday. With Loki owning the handoff brief, the PRD checklist, the cooldown timers, and the machine audit trail, you can switch runners in one click — or let autopilot handle the baton pass — and always see what was done, by whom, on which machine, and what comes next.
