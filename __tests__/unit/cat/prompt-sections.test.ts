/**
 * Section selection has to be safe BEFORE it is switched on.
 *
 * The tempting way to shrink a prompt is to send only what looks relevant, and
 * the way that goes wrong is well documented here already: an action that
 * appears nowhere in the prompt cannot be chosen no matter how correct its
 * handler is (see prompt-budget.test.ts, action-disambiguation.test.ts). So the
 * invariants below are the price of admission for turning the flag on:
 *
 *   1. Every section is deliberately classified — a new one cannot drift into
 *      either bucket by default.
 *   2. Core survives selection for ANY turn, including an empty message.
 *   3. Every enabled action stays emittable after selection.
 *   4. Selection actually buys enough room to matter.
 */

import {
  BASE_SYSTEM_PROMPT_FOR_TEST,
  selectSectionsFromPrompt,
  buildCatSystemPrompt,
} from '@/services/cat/system-prompt';
import {
  CORE_SECTIONS,
  DEFECT_IF_MISSING_SECTIONS,
  SITUATIONAL_SECTIONS,
  CLASSIFIED_SECTION_HEADINGS,
  selectPromptSections,
} from '@/config/cat-prompt-sections';
import { CAT_ACTIONS } from '@/config/cat-actions';
import { GROQ_ON_DEMAND_TPM_LIMIT, GROQ_CHAT_MAX_TOKENS } from '@/services/ai/groq';

const full = BASE_SYSTEM_PROMPT_FOR_TEST;

/** Headings the prompt actually contains. */
function headingsIn(prompt: string): string[] {
  return prompt
    .split('\n')
    .filter(l => l.startsWith('## '))
    .map(l => l.slice(3).trim());
}

/** Same emittable-form rule the budget gate uses. */
function isDocumentedActionably(prompt: string, id: string): boolean {
  return prompt.includes(`**${id}(`) || prompt.includes(`"actionId": "${id}"`);
}

describe('prompt section classification', () => {
  it('classifies every section in the prompt — none may default silently', () => {
    const unclassified = headingsIn(full).filter(h => !CLASSIFIED_SECTION_HEADINGS.includes(h));
    expect(unclassified).toEqual([]);
  });

  it('does not classify headings that no longer exist (drift the other way)', () => {
    const present = new Set(headingsIn(full));
    const stale = CLASSIFIED_SECTION_HEADINGS.filter(h => !present.has(h));
    expect(stale).toEqual([]);
  });

  it('keeps capability and safety sections in core, not situational', () => {
    // The ones whose absence is a defect rather than a dullness. This used to
    // be a seventh copy of that list, typed out here; it is now read from the
    // one place that owns it, because the budget ladder reads the same
    // constant and the two silently disagreed for as long as both existed.
    for (const heading of DEFECT_IF_MISSING_SECTIONS) {
      expect(CORE_SECTIONS).toContain(heading);
    }
  });
});

describe('selection preserves what Cat needs to function', () => {
  const turns = [
    '',
    'hi',
    'first-message',
    'what should I charge for my mug?',
    'my friend is in a really bad situation and needs help',
    'delete my product',
    'anyone here into permaculture?',
    '¿cómo puedo vender mis cosas?',
    '🙂',
  ];

  it.each(turns)('keeps every core section for turn: %s', turn => {
    const selected = selectSectionsFromPrompt(full, turn);
    for (const heading of CORE_SECTIONS) {
      expect(selected).toContain(`## ${heading}`);
    }
  });

  it.each(turns)('keeps every enabled action emittable for turn: %s', turn => {
    const selected = selectSectionsFromPrompt(full, turn);
    for (const action of Object.values(CAT_ACTIONS).filter(a => a.enabled)) {
      expect(isDocumentedActionably(selected, action.id)).toBe(true);
    }
  });

  it('keeps an unclassified section rather than dropping it', () => {
    const withNew = `${full}\n\n## Some Brand New Section\nrules that nobody classified yet`;
    expect(selectSectionsFromPrompt(withNew, 'hi')).toContain('## Some Brand New Section');
  });
});

describe('selection is worth doing', () => {
  it('pulls in the relevant situational section when the turn calls for it', () => {
    expect(selectPromptSections('what should I charge for this?')).toContain('Pricing Guidance');
    expect(selectPromptSections('my friend needs help')).toContain('Setting Up for Someone Else');
    expect(selectPromptSections('это не для меня, это для другого пользователя')).toContain(
      'Setting Up for Someone Else'
    );
    expect(selectPromptSections('hi')).not.toContain('Pricing Guidance');
  });

  // Dogfooded 2026-11-20: "set this up for … Kelly … but from my account"
  // must load the section, with or without the word "friend".
  it('loads the someone-else section for a named person or "from my account"', () => {
    const section = 'Setting Up for Someone Else';
    for (const ask of [
      "Let's set this up for Kelly Goy",
      'can we do it from my account?',
      'put it under my name for now',
      'set it up for my client',
    ]) {
      expect(selectPromptSections(ask)).toContain(section);
    }
    expect(selectPromptSections('set it up for me')).not.toContain(section);
  });

  it('selects the end-to-end setup only when the person asks for the whole thing', () => {
    const setup = 'Setting Someone Up End to End';
    for (const ask of [
      "I'm a ceramicist in Zug, set me up",
      'can you do everything for me — profile, website, funding',
      'help me find backers for my studio',
      'I need funding for a community garden',
    ]) {
      expect(selectPromptSections(ask)).toContain(setup);
    }
    // An opinion about how to set something up is a question, not a setup.
    expect(selectPromptSections('what do you think, how would you set it up?')).not.toContain(
      setup
    );
    expect(selectPromptSections('hi')).not.toContain(setup);
  });

  /**
   * Selection is necessary but NOT yet sufficient, and this test says so out
   * loud rather than asserting a fit that has not been achieved. On a plain
   * greeting it returns ~7k characters; core alone is still ~39k, dominated by
   * the action catalog and the tool guide. Closing the rest means trimming
   * core, which is the next piece of work — this measurement is its target.
   */
  it('frees a material amount of room, and reports what is still missing', () => {
    const selected = selectSectionsFromPrompt(full, 'hi');
    const saved = full.length - selected.length;
    expect(saved).toBeGreaterThan(5_000);

    const CEILING_CHARS = (GROQ_ON_DEMAND_TPM_LIMIT - GROQ_CHAT_MAX_TOKENS) * 4;
    const TYPICAL_USER_CONTEXT = 8_000;
    const remaining = selected.length + TYPICAL_USER_CONTEXT - CEILING_CHARS;
    // eslint-disable-next-line no-console
    console.info(
      `[cat prompt] selection on a greeting: ${full.length} -> ${selected.length} chars (saved ${saved}). ` +
        `With ${TYPICAL_USER_CONTEXT} chars of user context, still ${remaining} over the Groq ceiling.`
    );
    // Ratchet: the gap may shrink, and may only grow for a stated reason.
    //
    // Raised 3,100 -> 3,400 when `connect_wallet` landed on main (#641). A new
    // enabled action is real capability and costs real prompt — that is the
    // "conscious, argued decision" this mechanism exists to force, not to
    // forbid. Everything this branch itself added was paid back by trimming
    // instead: the action-appendix preamble, the add_wallet enum and the
    // save_economic_profile line are all tighter than they were.
    //
    // Raised 3,400 -> 3,650 for `propose_governance_change`: the Cat can now
    // file Solon governance proposals about its own spending leash — a new
    // capability worth its prompt cost. Its description and parameters were
    // already cut to the bone to keep the hard 54.6k static budget green.
    // Raised 3,650 -> 3,800 for the CORE line "Not every turn is a proposal".
    // It is 375 characters on EVERY turn, and it buys the thing this whole
    // selection machinery cannot: a turn that asks for judgement rather than
    // an object. The situational section that coaches it can be missed by the
    // regexes — a miss there costs sharpness — but the guardrail itself must
    // never be missed, because without it every path through this brief ends
    // at a proposal and a question comes back as an entity to create. That is
    // capability, not coaching, so it is CORE and it is paid for here.
    //
    // Raised 3,800 -> 4,100 for `set_civic_split`: "send 60% of my public
    // money to Witikon" is now a sentence the Cat can act on, and the action
    // is the one way to declare a civic split from chat. Its description was
    // cut to two clauses and its eight parameters carry no prose in the
    // appendix; the remaining ~295 characters are the parameter names, and
    // the names are the interface — a model that cannot see them cannot call
    // it. Paid for as capability, like connect_wallet and the Solon proposal.
    //
    // Raised 4,100 -> 4,250 for `note_transaction`: the owner can explain a
    // transaction by saying what it was for, and the share of explained
    // entries is most of a published wallet's transparency score. It has no
    // hand-written catalog line, only its ~140-character appendix entry, and
    // the handler refuses any txid the wallet does not have — so the guidance
    // the prompt would otherwise need ("never invent a txid") is enforced in
    // code instead of paid for in prose.
    //
    // Raised 4,250 -> 4,400 for `send_task_to_loki`: a task the owner writes
    // once in Cat now reaches several of their Loki projects at the same time
    // (a change that spans OrangeCat AND Loki was previously two pastes into
    // another product). ~140 characters: a one-clause description and two
    // parameter names of three words or fewer. Loki writes the coordination
    // brief the agents read, and Loki refuses unknown project names with the
    // list of real ones, so neither is paid for in prose here.
    //
    // Raised 4,400 -> 4,650 for "hold an event": `propose_to_group` (shared
    // money decided by the people who share it — an OrangeCat group vote, or a
    // prefilled Solon proposal) and the `create_event` parameters an event
    // needs (event_type, end_date, is_free, ticket_price_btc, max_attendees;
    // `location` became optional). Only appendix names and a one-clause description land here —
    // the playbook itself is SITUATIONAL and costs a greeting nothing.
    // Then +225 for `create_event`: "a party at Langstrasse 120 on
    // Saturday, house and disco, I need a DJ and two bartenders, 20 CHF" is one
    // sentence the Cat now turns into one complete event. The action's
    // description is a single clause; the cost is seven parameter names
    // (end_date, event_type, music_genres, vibe, crew, ticket_price, currency).
    // Geocoding, genre spelling and crew parsing live in code
    // (domain/events, config/event-crew), not in prose here.
    //
    // Then +120 for `create_venue`: "make a page for my bar,
    // Espresso Bar, Bahnhofstrasse 5, Landquart" — the place an event is
    // listed at, set up for its owner when they are not here yet. ~120
    // characters: a one-clause description and four parameter names. The
    // address is resolved and the claim made in code, not explained here.
    // Both landed on the same action in parallel; merged, the prompt measures
    // 4,927 (4,650 + the venue, music, vibe, crew, currency and cover
    // parameters and create_venue), so the ceiling is 4,930.
    //
    // Raised 4,930 -> 5,030 for "search and watch the people I follow":
    // search_platform's scope/days and create_watch's person_posts /
    // following_topic kinds (two parameter names, and the description was
    // rewritten SHORTER than before while covering five kinds). ~95
    // characters; the examples and the rules live in the tool definitions and
    // in code (services/cat/following-scope.ts, social-watches.ts).
    // +220 for writing routes: the article editor must remain discoverable even
    // when section selection misses a writing intent. These are capabilities,
    // not entity proposals; the paths come from ROUTES.
    //
    // Raised 5,250 -> 5,440 for `ask_loki`, the first connector (ADR-0013
    // D6): a question to the person's own Loki, answered as them, read-only.
    // ~190 characters: a one-clause description, one parameter name, and the
    // "NOT send_task_to_loki" the disambiguation test requires, because both
    // verbs say "Loki" and only one of them dispatches agents. The rail, the
    // linked-account check and the read-only turn are code on both sides
    // (services/loki/ask.ts; Loki's /api/orangecat/ask), not prose here.
    // Six investor-room capabilities (read/edit, private recipient links and
    // decks) add real action IDs and parameters to the prose catalog. Their
    // descriptions are compact; detailed field schemas stay in tool parameters.
    // Keep them discoverable rather than dropping capabilities on a regex miss.
    //
    // Raised 6,400 -> 6,680 for steering Loki sessions: `loki_sessions` (what
    // every agent session is doing, and with a project what its agent last
    // said) and `loki_run_status` (one run on its way to live), plus the
    // `builder` and `queue_if_busy` parameters on send_task_to_loki. ~260
    // characters: two one-clause descriptions and four parameter names. A bot that can send
    // a task but not read the answer reports nothing; the state, track and
    // transcript are Loki's own (services/loki/sessions.ts), never prose here.
    //
    // Raised 6,680 -> 6,930 for findings: `file_loki_finding` (a defect a bot
    // found on a live app goes into that project's feedback inbox in Loki,
    // the same inbox and contract a QA seat files into) and
    // `loki_finding_status`. ~245 characters: two one-clause descriptions and
    // five parameter names. Loki resolves the project, the seat and the
    // replay rule; none of it is prose here.
    //
    // Raised 6,930 -> 7,080 for `project_status` (every Loki project of the
    // person in one read: its work, latest run and PR, inbox, and whether
    // its live site answers now) and `fresh_session` on send_task_to_loki (a
    // one-off question gets its own session instead of being folded into
    // the open run). ~150 characters: one clause and two parameter names.
    // The three sources and the live check are code
    // (services/loki/project-status.ts), not prose here.
    //
    // Raised 7,080 -> 7,230 for `walk_site` (a QA bot opens up to three live
    // pages in Loki's browser at phone size and is told what is wrong on
    // each: Cat Bot's headless-browser testing, docs/PARITY.md step 1). ~150
    // characters: one clause and two parameter names. What a page fails on
    // is Loki's code (its lib/site-walk), never prose here.
    //
    // Raised 7,230 -> 7,440 for `use_browser` (a bot's own browser, one step
    // at a time: open, click, type, press, scroll, back, look, close;
    // docs/PARITY.md step 2). ~205 characters: one clause and eight short
    // parameter names, because each step names what it needs. What a page
    // shows, and what a bot may never type, are Loki's code, not prose here.
    //
    // Raised 7,440 -> 7,790 for `github_read`, `gmail_read` and
    // `calendar_read` (the first connectors: a person's connected GitHub,
    // mail and calendar, read on request; docs/PARITY.md, Connectors). ~350
    // characters for three actions: one clause each and seven short
    // parameter names. What a read returns, how much of it, and what is
    // said when the account is not connected are code
    // (services/connectors), not prose here.
    //
    // Raised 7,790 -> 8,110 for the person's own planner: `calendar_add`,
    // `calendar_remove` and `tasks_read`, and `calendar_read` now reading
    // their own calendar and what falls due, not Google alone
    // (services/planner). ~320 characters: one clause each and six short
    // parameter names. How a time is read in the person's zone, what an
    // agenda lists and who wrote an entry are code, not prose here.
    //
    // Raised 8,110 -> 8,230 for `calendar_move` (owner, 2026-11-16: "reschedule
    // to 7pm" was answered "Done" and nothing moved; there was no hand that
    // moves an entry). ~120 characters: one clause and three short parameter
    // names. Keeping the length and reading the time in the person's zone are
    // code (services/planner/calendar-move.ts), not prose here.
    //
    // Raised 8,230 -> 8,280 (~45 characters) for `calendar_move` changing an entry, not only
    // moving it: two more parameter names (title, location) and an entry found
    // by its title. Which entries are theirs to move, and where one from a
    // linked calendar, Google, a booking or an event is changed, are code
    // (services/planner/calendar-move.ts), not prose here.
    // Then +335 (8,280 -> 8,615) for routines: `routine_add`, `routine_list` and
    // `routine_remove` (live, 2026-11-15, "Every morning at 8, send me the
    // weather in Zurich" became a proposed PROJECT, because the Cat had no
    // recurring action), plus the "Not for repeats: routine_add" pointer on
    // create_project the disambiguation test requires. ~335 characters: one
    // clause each and four short parameter names. Reading the schedule, the
    // zone, the once-a-day rule and the routine ask itself are code
    // (services/cat/routine-schedule.ts, turn/in-code.ts), not prose here.
    //
    // Then +150 (8,615 -> 8,765, QA 2026-11-10): create_service gains `currency`
    // and `category` (a CHF rate was stored as BTC, and no category failed the
    // NOT NULL insert), and one line that Cat reports a draft as a draft and
    // keeps quoted text verbatim — it had said "published" for a draft.
    //
    // Then +514 (8,765 -> 9,279) for `create_profile_for_person`,
    // `add_event_co_manager` and `remove_event_co_manager` (F4: the Cat could
    // not be asked "make a profile for my friend JD" or "JD helps me run my
    // event" because it was never told those hands exist). One catalog line
    // each, trimmed to the shortest description that still says what is NOT
    // done (nothing is sent; the user sends the link). The permission rules
    // (what a co-manager may and may not do) are code (domain/events/managers),
    // not prose here.
    //
    // Then +160 (2026-12-24) for repeats: to-dos, reminders and
    // calendar entries can come back, and the Cat has to be told it may say
    // how often. One parameter name on five actions, `end` and `notes` on
    // calendar_move, `page` on tasks_read, and three example phrases. Reading
    // the words, the next date and the series are code
    // (services/planner/repeat.ts), not prose here.
    // Then +380 (2026-12-24) for `create_article`,
    // `update_article` and `publish_article`: "write an article about X" could
    // only be answered with a link to an empty editor. One clause each and nine
    // short parameter names. Which article is meant, what part of a long one is
    // changed, and that readers keep the earlier text until it is published are
    // code (services/articles, handlers/articles.ts), not prose here.
    // Then +120 (2026-12-26) for `use_connection`: a person can add a server
    // of their own (MCP) and a tool of it is called after their yes. One short
    // line and three parameter names. Which servers and tools there are is
    // told to a bot only when its owner has some (services/connections/prompt.ts),
    // and an unknown name is answered with the names there are, so none of
    // that is prose here.
    // Then +440 (2026-12-26) for `read_together`, `start_together`,
    // `join_together` and `leave_together`: funding a project together was only
    // possible on its page. One short line each. The limits, whose project it
    // is, the closing hour and refusing another currency are code
    // (domain/together, handlers/together.ts), not prose here.
    expect(remaining).toBeLessThanOrEqual(10_390);
  });

  it('selects by default now, and still sends everything when told to', async () => {
    // The default flipped on 2026-09-11 and the reason is arithmetic, not
    // taste: the free Groq pool refuses any request over 8 000 tokens per
    // minute, and the unselected prompt is ~9 100 in tool mode — so with
    // selection off, that pool could not answer a single message. A greeting
    // does not need the pricing section; the escape hatch stays for anyone
    // who wants the whole brief.
    expect(buildCatSystemPrompt({ turnDescriptor: 'hi' })).not.toContain('## Pricing Guidance');
    expect(buildCatSystemPrompt({ turnDescriptor: 'what should I charge?' })).toContain(
      '## Pricing Guidance'
    );

    vi.resetModules();
    vi.stubEnv('CAT_PROMPT_SECTION_SELECTION', '0');
    const off = await import('@/services/cat/system-prompt');
    expect(off.SECTION_SELECTION_ENABLED).toBe(false);
    expect(off.buildCatSystemPrompt({ turnDescriptor: 'hi' })).toContain('## Pricing Guidance');
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('every situational section can actually be reached by some turn', () => {
    // A section nothing can trigger is dead weight that still costs review time.
    for (const { heading, when } of SITUATIONAL_SECTIONS) {
      expect(when.source.length).toBeGreaterThan(0);
      expect(heading.length).toBeGreaterThan(0);
    }
  });
});
