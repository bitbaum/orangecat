/**
 * What a yes does, in a sentence for the person who is asked, and whether it
 * reaches other people. Written here from the stored action and what it was
 * given, never by a model: a bot must not be able to describe its own request
 * as something harmless. What it was given is quoted, so it reads as the
 * bot's words and not as ours.
 *
 * "Reaches others" is true for whatever sends, publishes or pays. When it is
 * not sure, it is true: a warning too many costs a second look, one too few
 * costs a message nobody wanted sent.
 *
 * Every action has its line here; a test fails when one is added without.
 */
import { cleanDisplayText } from '@/lib/oauth/displayText';
import { classifyWalletInput } from '@/types/wallet';

type Params = Record<string, unknown>;

interface YesLine {
  does: (p: Params) => string;
  reaches: boolean | ((p: Params) => boolean);
  /** What comes back was written by other people or other programs. */
  bringsOutsideWords?: true;
}

const NAME_MAX = 80;
/** A message is shown whole up to here: the person says yes to these very words. */
const WORDS_MAX = 600;

const said = (v: unknown, max: number): string => {
  const raw = typeof v === 'number' ? String(v) : v;
  const all = cleanDisplayText(raw, max + 1, '');
  return Array.from(all).length > max ? `${Array.from(all).slice(0, max).join('')}…` : all;
};
/** The product "Soap", or only "the product" when it has no name. */
const named = (what: string, v: unknown) =>
  said(v, NAME_MAX) ? `${what} "${said(v, NAME_MAX)}"` : what;
const words = (v: unknown) => (said(v, WORDS_MAX) ? `: "${said(v, WORDS_MAX)}"` : '.');
const plain = (v: unknown, unsaid: string) => said(v, NAME_MAX) || unsaid;
const list = (v: unknown, unsaid: string) =>
  Array.isArray(v) ? plain(v.join(', '), unsaid) : plain(v, unsaid);
const isOn = (v: unknown) => v === true || v === 'true';
const who = (v: unknown, unsaid: string) => {
  const name = said(v, NAME_MAX);
  return name ? `"${name}"` : unsaid;
};

/** "CHF 50", or that it was not said. */
const sum = (p: Params) =>
  said(p.amount, NAME_MAX)
    ? `${said(p.currency, 8)} ${said(p.amount, NAME_MAX)}`.trim()
    : 'an amount that is not said';

/** Something of the person's own that is made as a draft or put online at once. */
const made = (what: string): YesLine => ({
  does: p =>
    isOn(p.publish)
      ? `Makes the ${named(what, p.title)} and puts it on your page. Anyone can see it.`
      : `Makes the ${named(what, p.title)} as a draft. Nobody else sees it.`,
  reaches: p => isOn(p.publish),
});
/** Something that stays with the person. */
const own = (does: YesLine['does']): YesLine => ({ does, reaches: false });
const open = (does: YesLine['does']): YesLine => ({ does, reaches: true });
/** A look at something. Nothing changes; what comes back is not ours. */
const look = (does: YesLine['does']): YesLine => ({
  does,
  reaches: false,
  bringsOutsideWords: true,
});

const LINES: Readonly<Record<string, YesLine>> = {
  // Things on the person's page
  create_product: made('product'),
  create_service: made('service'),
  create_project: made('project'),
  create_cause: made('cause'),
  create_event: made('event'),
  create_asset: made('asset'),
  create_investment: made('investment'),
  create_ai_assistant: made('bot'),
  create_circle: made('circle'),
  create_venue: open(p =>
    said(p.owner_name, NAME_MAX)
      ? `Makes a public page for ${named('the place', p.name)} and a link for ${who(p.owner_name, 'its owner')} to take it over. Nothing is sent to them.`
      : `Makes a public page for ${named('the place', p.name)}. Anyone can see it.`
  ),
  create_loan: open(
    p =>
      `Asks for a loan: ${named('the request', p.title)}, ${plain(p.amount_btc, 'no amount said')} BTC. It is put up at once and others can see it.`
  ),
  create_research: open(p => `Adds ${named('the research', p.title)} to your page as a draft.`),
  create_wishlist: {
    does: p =>
      (p.visibility ?? 'public') === 'public'
        ? `Makes ${named('the wishlist', p.title)} on your page. Anyone can see it.`
        : `Makes ${named('the wishlist', p.title)}. Only those it is meant for see it.`,
    reaches: p => (p.visibility ?? 'public') !== 'private',
  },
  review_research: open(
    p => `Posts your review of a research project in public${words(p.body)} It cannot be edited.`
  ),
  create_article: own(
    p => `Writes ${named('the article', p.title)} as a draft. Nobody else sees it.`
  ),
  update_article: own(
    p =>
      `Changes ${named('your article', p.article)}${words(p.change)} If it is published, readers keep the earlier text until you publish the change.`
  ),
  publish_article: open(
    p =>
      `Publishes ${named('your article', p.article)}, with any changes that wait. ${
        p.visibility === 'followers' ? 'Your followers' : 'Others'
      } can read it.`
  ),
  update_entity: open(
    p =>
      `Changes one of your things (${plain(p.entity_type, 'kind not said')}): ${plain(
        typeof p.updates === 'object' && p.updates ? Object.keys(p.updates).join(', ') : null,
        'what changes is not said'
      )}. If it is public, everyone sees the change.`
  ),
  publish_entity: open(
    p =>
      `Makes one of your drafts (${plain(p.entity_type, 'kind not said')}) public on your page. Anyone can see it.`
  ),
  archive_entity: open(
    p =>
      `Archives one of your things (${plain(p.entity_type, 'kind not said')}). Others do not see it any more.`
  ),
  create_project_for_person: open(
    p =>
      `Makes a public page for ${named('the project', p.title)} that belongs to ${who(p.person_name, 'somebody else')}, and a link for you to send them. Nothing is sent to them.`
  ),
  create_profile_for_person: open(
    p =>
      `Makes a profile for ${who(p.person_name, 'somebody else')} and a link for you to send them. Nothing is sent to them.`
  ),
  add_event_co_manager: open(
    p =>
      `Lets ${who(p.username ?? p.person_name, 'somebody')} help run ${named('your event', p.event_title)}: they can edit it and work the door.`
  ),
  remove_event_co_manager: open(
    p =>
      `Takes ${who(p.who, 'somebody')} off the people who help run ${named('your event', p.event_title)}.`
  ),
  update_profile: open(p =>
    said(p.username, NAME_MAX)
      ? `Changes your public name in addresses to ${who(p.username, 'a new one')}, and whatever else it was given for your profile. The old address keeps working.`
      : 'Changes your profile. Everyone sees the change.'
  ),

  // Reaching people
  post_to_timeline: {
    does: p =>
      p.visibility === 'private'
        ? `Posts this where only you see it${words(p.content)}`
        : `Posts this in your name for others to read${words(p.content)}`,
    reaches: p => p.visibility !== 'private',
  },
  send_message: open(
    p => `Sends this message to ${who(p.recipient, 'another person')}${words(p.content)}`
  ),
  reply_to_message: open(p => `Sends this answer in one of your conversations${words(p.content)}`),
  comment_on_post: open(p => `Writes this comment under a post, in your name${words(p.content)}`),
  request_introduction: open(
    p => `Sends this to somebody you have not talked to yet${words(p.message)}`
  ),
  follow_user: open(p => `Follows ${who(p.username, 'a person')} in your name. They are told.`),
  unfollow_user: open(p => `Stops following ${who(p.username, 'a person')}.`),
  like_post: open(() => 'Likes a post in your name.'),
  publish_interest: open(
    p => `Shows on your profile that ${named('the topic', p.topic)} interests you.`
  ),
  unpublish_interest: open(p => `Takes ${named('the topic', p.topic)} off your profile.`),
  book_service: open(
    p =>
      `Asks for a booking on ${plain(p.starts_at, 'a time that is not said')}. Whoever offers it is told and has to accept.`
  ),
  accept_booking: open(() => 'Accepts a booking. Whoever booked is told.'),
  decline_booking: open(() => 'Turns a booking down. Whoever booked is told.'),
  create_organization: open(p => `Makes ${named('the group', p.name)} with you as its founder.`),
  propose_governance_change: open(
    p =>
      `Files a public proposal to let the Cat spend up to ${plain(p.max_cat_daily_spend_btc, '?')} BTC a day. Nothing changes unless the vote says yes.`
  ),
  propose_to_group: open(p =>
    p.decide_on === 'solon'
      ? `Writes ${named('the proposal', p.title)} for your group. A member files and signs it.`
      : `Files ${named('the proposal', p.title)} as a draft in your group. The members vote before anything is spent.`
  ),
  invite_to_organization: open(
    p =>
      `Invites ${who(p.username, 'a person')} to one of your groups${p.role === 'admin' ? ' as an admin' : ''}. They are told.`
  ),

  // Money
  send_payment: open(
    p =>
      `Pays ${plain(p.amount_btc, 'an amount that is not said:')} BTC to ${who(p.recipient, 'somebody')} from your wallet. It cannot be taken back.`
  ),
  fund_project: open(
    p =>
      `Pays ${plain(p.amount_btc, 'an amount that is not said:')} BTC to a project from your wallet. It cannot be taken back.`
  ),
  read_together: look(() => 'Reads how much has been promised to a project. Nothing changes.'),
  start_together: open(
    p =>
      `Asks people on your project's page to promise ${sum(p)} in all by ${plain(p.closes_on, 'a day that is not said')}. If they do not, nobody pays.`
  ),
  join_together: open(
    p =>
      `Promises ${sum(p)} to a project in your name. You are asked to pay only if enough people join.`
  ),
  leave_together: open(() => 'Takes back your promise to a project. You owe nothing.'),
  connect_wallet: open(p => {
    // The string itself can be a key to the wallet, so only its kind is named.
    const kind = classifyWalletInput(typeof p.wallet_string === 'string' ? p.wallet_string : '');
    return kind === 'nwc'
      ? 'Connects a wallet to your account. It may be used for paying as well as for being paid.'
      : 'Sets the address where people pay you. Money sent to you goes there from now on.';
  }),
  add_wallet: open(p => `Adds ${named('the wallet', p.label)} to your page.`),
  note_transaction: own(p => `Writes a note on one of your payments${words(p.note)}`),
  set_civic_split: {
    does: p =>
      `Sets how your civic share is split between your town, region and country${isOn(p.is_public) ? ', and shows it on your profile' : ''}.`,
    reaches: p => isOn(p.is_public),
  },

  // Investor rooms
  get_investor_room: look(() => "Reads one of your projects' investor room."),
  save_investor_room: open(
    () => "Changes one of your projects' investor room. Everyone with a link to it sees the change."
  ),
  create_investor_room_link: open(
    p =>
      `Makes a private link to an investor room for ${who(p.label, 'somebody')}. Nothing is sent to them.`
  ),
  revoke_investor_room_link: open(
    () => 'Switches off a link to an investor room. Whoever has it cannot open the room any more.'
  ),
  generate_investor_deck: open(p =>
    isOn(p.replace_existing)
      ? 'Writes a new investor deck over the one you have.'
      : 'Writes a first investor deck for one of your projects.'
  ),
  save_investor_deck: open(
    () => 'Changes your investor deck. Everyone with a link to the room sees the change.'
  ),

  // Loki
  build_site: open(
    p => `Starts building ${named('the website', p.title)}. It goes online in a few minutes.`
  ),
  send_task_to_loki: open(
    p =>
      `Sends this work to Loki for ${list(p.projects, 'a project')}, where an agent starts on it when the project is free${words(p.task)}`
  ),
  file_loki_finding: open(
    p =>
      `Puts this report in the inbox of ${named('the project', p.project)} in Loki${words(p.finding)}`
  ),
  send_to_loki: own(
    p =>
      `Makes a link that hands ${named('one of your things', p.title)} to Loki to build. It works for ten minutes.`
  ),
  ask_loki: look(p => `Asks your own Loki${words(p.question)}`),
  loki_sessions: look(() => 'Reads what your sessions in Loki are doing.'),
  project_status: look(() => 'Reads how your projects in Loki are doing.'),
  loki_run_status: look(() => 'Reads how one piece of work in Loki stands.'),
  loki_finding_status: look(() => 'Reads how one report in Loki stands.'),
  walk_site: look(
    p => `Opens ${list(p.urls, 'a website')} in Loki's browser and says what is wrong with it.`
  ),
  use_browser: {
    does: p => {
      switch (p.do) {
        case 'open':
          return `Opens ${plain(p.url, 'a page')} in the bot's own browser.`;
        case 'type':
          return `Types this in the bot's own browser${isOn(p.submit) ? ' and sends it off' : ''}${words(p.text)}`;
        case 'click':
          return `Clicks ${named('a button or a link', p.label)} in the bot's own browser. That can send a form.`;
        case 'press':
          return `Presses ${plain(p.key, 'a key')} in the bot's own browser. That can send a form.`;
        default:
          return "Looks around in the bot's own browser.";
      }
    },
    reaches: p => !['open', 'look', 'scroll', 'back', 'close'].includes(String(p.do)),
    bringsOutsideWords: true,
  },

  // A server the person connected: what a tool does there is that server's to say.
  use_connection: {
    does: p =>
      `Calls ${plain(p.tool, 'a tool')} on your connection ${plain(p.connection, '')}${words(p.arguments)}`,
    reaches: true,
    bringsOutsideWords: true,
  },

  // Reading what the person keeps elsewhere
  github_read: look(() => 'Reads from your GitHub.'),
  gmail_read: look(() => 'Reads from your Gmail.'),
  calendar_read: look(() => 'Reads your calendar.'),
  tasks_read: look(() => 'Reads your to-do list.'),
  routine_list: own(() => 'Reads your routines.'),

  // The person's own lists
  calendar_add: own(
    p =>
      `Puts ${named('the entry', p.title)} in your calendar for ${plain(p.start, 'a time that is not said')}.`
  ),
  calendar_move: own(p =>
    said(p.start, NAME_MAX)
      ? `Moves an entry in your calendar to ${plain(p.start, '')}.`
      : 'Changes an entry in your calendar.'
  ),
  calendar_remove: own(p =>
    said(p.day, NAME_MAX)
      ? `Leaves out ${plain(p.day, '')} of an entry that repeats.`
      : 'Takes an entry out of your calendar.'
  ),
  create_task: own(p => `Puts ${named('the to-do', p.title)} on your list.`),
  update_task: own(() => 'Changes a to-do on your list.'),
  complete_task: own(() => 'Ticks off a to-do on your list.'),
  set_reminder: own(
    p =>
      `Reminds you of ${named('the to-do', p.title ?? p.message)} at ${plain(p.due_date ?? p.when, 'a time that is not said')}.`
  ),
  take_todos: own(p => {
    const n = Array.isArray(p.task_ids) ? p.task_ids.length : 0;
    return `Gives your bot ${n === 1 ? 'one to-do' : `${n} to-dos`}. It takes them one by one, and still asks before anything that reaches other people or costs money.`;
  }),
  routine_add: own(
    p =>
      `Does this again and again (${plain(p.days, 'every day')}, ${plain(p.time, 'no time said')}) and sends you the answer in Messages${words(p.instruction)}`
  ),
  routine_remove: own(() => 'Stops one of your routines.'),
  create_watch: own(p => `Keeps an eye on ${named('this', p.label)} and tells you.`),
  cancel_watch: own(() => 'Stops keeping an eye on something for you.'),
  watch_topic: own(p => `Keeps an eye on ${named('the topic', p.topic)} and tells you.`),
  mark_notifications_read: own(() => 'Marks your notifications as read.'),
  draft_promotion: own(p => `Writes drafts about ${named('this', p.subject)}. Nothing is posted.`),

  // What the Cat knows
  save_economic_profile: own(() => 'Writes down what you can do, have and want, for your Cat.'),
  remember_fact: own(p => `Your Cat remembers: ${list(p.facts, 'something about you')}.`),
  forget_memories: own(p => `Your Cat forgets: ${list(p.facts, 'something about you')}.`),
  edit_memory: own(p => `Your Cat remembers this instead${words(p.new_content)}`),
  add_context: own(p => `Keeps ${named('the document', p.title)} for your Cat to read.`),
};

/** True when the action has its own line. For the test that none is missing. */
export const hasYesLine = (actionId: string): boolean =>
  Object.prototype.hasOwnProperty.call(LINES, actionId);

const lineOf = (actionId: string): YesLine | null =>
  hasYesLine(actionId) ? (LINES[actionId] ?? null) : null;

export interface YesDoes {
  sentence: string;
  reachesOthers: boolean;
}

/** Pure. An action nobody described is treated as one that reaches others. */
export function yesDoes(
  actionId: string,
  parameters: unknown,
  opts: { alsoAllows?: boolean } = {}
): YesDoes {
  const line = lineOf(actionId);
  const p = (typeof parameters === 'object' && parameters !== null ? parameters : {}) as Params;
  const does = line ? line.does(p) : 'Runs what is asked for. Look at it on the site first.';
  return {
    sentence: opts.alsoAllows
      ? `${/[.…?!]$/.test(does) ? does : `${does}.`} It may also ask you for things like this from now on.`
      : does,
    reachesOthers: !line || (typeof line.reaches === 'function' ? line.reaches(p) : line.reaches),
  };
}

/** Whether what this action answers was written by other people or programs. Pure. */
export const answersInOutsideWords = (actionId: string): boolean => {
  const line = lineOf(actionId);
  return !line || line.bringsOutsideWords === true;
};
