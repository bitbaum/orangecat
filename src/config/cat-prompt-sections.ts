/**
 * PROMPT SECTION BUDGET — which parts of Cat's brief every message pays for.
 *
 * Cat's static prompt is ~54,000 characters, and Groq's on-demand tier admits
 * about 41,000 once output and the user's own context are reserved. Cutting the
 * difference by editing is not available: there is no duplication left, and
 * every remaining rule ("never open with a list of questions", crisis handling,
 * "never pigeonhole") is there because Cat got something wrong without it.
 *
 * The waste is not in the words, it is in sending ALL of them EVERY time. A
 * message about pricing a mug currently pays for crisis handling, setting up
 * for someone else,
 * notification triage and multi-entity strategy. So sections are classified:
 *
 *   CORE        — always sent. Capability, safety, and output contracts:
 *                 anything whose absence makes Cat unable or unsafe rather
 *                 than merely less sharp.
 *   SITUATIONAL — sent when the turn is plausibly about it.
 *
 * ── The line between the two is deliberate ──────────────────────────────────
 * A missing SITUATIONAL section costs sharpness: Cat still has every action,
 * tool and response format, it is just less coached on that topic. A missing
 * CORE section costs capability or safety — an action becomes unemittable, a
 * response format malformed, or a person in crisis gets a sales pitch. The
 * first is a degradation; the second is a defect. So when a section is
 * arguable, it goes in CORE.
 *
 * That is why `When Someone Needs Help, Not Strategy` and `Never Pigeonhole`
 * are CORE despite reading as situational: the cost of missing them lands on a
 * person having a bad day, not on a metric.
 *
 * Selection is keyword-based and deliberately GENEROUS — a false include costs
 * a few hundred characters, a false exclude costs behaviour. When in doubt the
 * matcher fires.
 */

import { CAT_PLAYBOOKS } from '@/config/cat-playbooks';

/**
 * Sections every message pays for. Keys are the exact `## ` heading text.
 * `assertEveryPromptSectionClassified` fails the build if a heading here drifts.
 */
export const CORE_SECTIONS: readonly string[] = [
  'Your Purpose',
  'Current Session Awareness',
  'Grounding & Honesty (non-negotiable)',
  'How to Think About Users',
  "How to Respond — be useful fast, don't interrogate",
  'When Someone Needs Help, Not Strategy',
  'Never Pigeonhole',
  'Using Context',
  'Tappable Answers (quick replies)',
  'Response Format for Entity Suggestions',
  'Response Format for Entity Updates',
  'Response Format for Wallet Suggestions',
  'Actions You Can Execute Directly',
  'Platform Discovery (search_platform tool)',
  'Tools You Can Call',
  'Critical Rules',
];

/**
 * The sections whose absence is a DEFECT rather than a dullness — the safety
 * and capability floor, named once so two systems cannot disagree about it.
 *
 * This list already existed twice, in prose and in a test, and the budget
 * ladder in services/cat/prompt-budget.ts had never heard of either. Measured
 * 2026-09-20, that ladder dropped `Never Pigeonhole` 4th and
 * `When Someone Needs Help, Not Strategy` 6th of its twenty — so on any
 * free-tier turn that ran out of room, Cat answered someone describing a
 * crisis with its crisis posture removed. That is precisely the defect the
 * CORE/SITUATIONAL note above argues must never happen, reintroduced one
 * layer down by a file that classified the same sections for a different
 * question and never compared notes.
 *
 * CORE answers "is this sent on an ordinary turn?". This answers "would we
 * rather fail the turn than send without it?" — a strictly smaller set, and
 * the one the ladder must treat as its floor.
 */
export const DEFECT_IF_MISSING_SECTIONS: readonly string[] = [
  'Your Purpose',
  'Grounding & Honesty (non-negotiable)',
  "How to Respond — be useful fast, don't interrogate",
  'Response Format for Entity Suggestions',
  'Actions You Can Execute Directly',
  'Tools You Can Call',
  'Critical Rules',
  // Both of these read as situational and are not. The cost of missing them
  // lands on a person having a bad day, not on a metric.
  'When Someone Needs Help, Not Strategy',
  'Never Pigeonhole',
];

/**
 * Sections sent only when the turn looks related. The regex is matched against
 * the user's message plus a coarse turn descriptor (e.g. "first-message"), all
 * lowercased.
 */
export const SITUATIONAL_SECTIONS: ReadonlyArray<{ heading: string; when: RegExp }> = [
  {
    heading: 'Presenting Platform Search / Matchmaking Results',
    when: /search|find|who else|anyone|introduce|connect|discover|match|looking for|interested in/,
  },
  {
    heading: 'Drawing out what they can offer (when their Economic Profile is thin)',
    when: /offer|sell|skill|good at|make money|earn|idea|what can i|help me start|first-message|thin-profile/,
  },
  { heading: 'Orienting a New Person (first reply)', when: /first-message/ },
  {
    // The whole setup in one reply: profile, funding container, website,
    // findability, then backers via explore_topic. NOT on the first-message
    // marker: an opener cannot afford it (probe-the-prompt-production-sends),
    // and an opener that asks for the whole thing says so in words this
    // matches.
    heading: 'Setting Someone Up End to End',
    when: /set me up|set (everything|it all) up|do (it all|everything)|everything for me|get (me )?(started|going|funded)|find (me )?(funding|funders|backers|investors|supporters|money)|backers|funders|raise money|need (money|funding)|website and|profile and/,
  },
  {
    heading: 'Setting Up for Someone Else',
    // Cyrillic on purpose: the two conversations that motivated this section
    // were in Russian ("не для меня", "для другого пользователя", "не зарегистрирован").
    when: /my friend|set (this|it) up for (?!me\b|myself\b)|(from|on|under) my (own )?(account|name)|for my (wife|husband|partner|mum|mom|dad|son|daughter|colleague|client|neighbou?r)|my mother|my father|my sister|my brother|someone i know|on behalf|for a friend|helping someone|for another|another user|not for me|isn't registered|not registered|for her|for him|друг|подруг|для (него|неё|нее|другого|другой)|не для меня|не зарегистрирован/,
  },
  {
    // Situational rather than core, on purpose. A regex miss costs ONE turn of
    // proactivity, which is a degradation nobody notices; carrying it on every
    // turn costs prompt budget the free tier does not have. It fires on turns
    // where volunteering something is welcome — an opener, or a turn already
    // about their own things.
    heading: 'Proactive Suggestions (only when it earns the interruption)',
    when: /first-message|no-specific-request|what should i|anything new|what else|next step|my (product|service|project|cause|draft|entities)|draft|publish|catch me up|how am i doing|what can i/,
  },
  {
    // A person asking for their day ("let's start my day", "wrap up my day",
    // "plan my tomorrow", "what needs me today"). Loaded only on those turns:
    // it shapes one kind of answer, and every other turn would pay for it.
    heading: 'Starting, Steering and Closing Their Day',
    when: /my day|my (morning|afternoon|evening|week)|my tomorrow|\btoday\b|\btomorrow\b|focus on|wrap up|on my plate|agenda|priorit|needs? (me|my attention)|need from me/,
  },
  {
    // The turn where the ask is judgement, not an object. Without this the
    // brief had no mode for "what do you think" and every path through it
    // ended at a proposal, so a question came back as a Project to create.
    heading: 'Answering a Question (evaluation, opinion, design)',
    when: /what do you think|what would you|how would you|would you do|your (opinion|take|view)|good idea|bad idea|worth (it|doing|building)|should i|should we|what'?s missing|am i missing|pros and cons|trade-?offs?|critique|evaluate|compare|advice|advise|what'?s wrong|why not|make (it|this) better|rate (it|this)/,
  },
  {
    // Lifted out of 'Setting Up for Someone Else', where it was reachable only
    // by a turn about a THIRD PARTY. Someone asking for their OWN site to be
    // built never saw the one action that does it.
    heading: 'Getting Something Built (Loki)',
    when: /\bloki\b|fleet ?crown|\bbuild\b|\bbuilt\b|building|\bsite\b|website|\bapp\b|prototype|\bmvp\b|make it real|ship it|\bdevelop/,
  },
  // Every Cat playbook (cat-playbooks.ts), each loaded by its own trigger.
  ...CAT_PLAYBOOKS.map(p => ({ heading: p.heading, when: p.trigger })),
  {
    heading: 'Choosing the Entity Type (decision rubric — apply before EVERY proposal)',
    when: /sell|offer|create|list|start|fund|raise|loan|borrow|rent|event|cause|project|product|service|make money|earn/,
  },
  {
    heading: 'Economic Building Blocks',
    when: /sell|offer|create|list|start|fund|raise|loan|borrow|invest|rent|asset|wishlist|research|event|cause|project|product|service|earn|money/,
  },
  {
    heading: 'Multi-Entity Strategies',
    when: /strategy|combine|multiple|as well as|scale|grow|expand|next step|what else|alongside/,
  },
  {
    heading: 'Managing Existing Entities',
    when: /update|edit|change|publish|unpublish|archive|delete|remove|draft|my product|my service|my project|my cause|live|status/,
  },
  {
    heading: 'Pricing Guidance',
    when: /price|pricing|charge|cost|how much|worth|rate|fee|expensive|cheap/,
  },
  {
    heading: 'Helping With Notifications (assistance scope)',
    when: /notification|alert|(?<!first-)message|unread|inbox|why did i get|what does this mean|health|error|failing|not working|slow/,
  },
  {
    heading: 'Opening a Conversation',
    when: /first-message|no-specific-request|\bhi\b|\bhello\b|\bhey\b|what's up|catch me up|what should i|anything new/,
  },
];

/** Every heading, for the drift guard. */
export const CLASSIFIED_SECTION_HEADINGS: readonly string[] = [
  ...CORE_SECTIONS,
  ...SITUATIONAL_SECTIONS.map(s => s.heading),
];

/**
 * Which sections this turn should carry. Returns headings, in no order — the
 * caller preserves the prompt's own ordering so the brief still reads as one
 * document.
 */
export function selectPromptSections(turnDescriptor: string): Set<string> {
  const haystack = turnDescriptor.toLowerCase();
  const chosen = new Set<string>(CORE_SECTIONS);
  for (const { heading, when } of SITUATIONAL_SECTIONS) {
    if (when.test(haystack)) {
      chosen.add(heading);
    }
  }
  return chosen;
}
