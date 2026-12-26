import { classifyWalletInput } from '@/types/wallet';
import type { CatAction } from '@/config/cat-actions';
import { ENTITY_REGISTRY, isValidEntityType } from '@/config/entity-registry';
import { askedAmount } from './action-money';

type Params = Record<string, unknown>;

const thenPublish = (parameters: Params) => (parameters.publish === true ? ' and publish it' : '');

const kindOf = ({ entity_type: type }: Params) =>
  typeof type === 'string' && isValidEntityType(type)
    ? ENTITY_REGISTRY[type].name.toLowerCase()
    : 'listing';

/** "price to 25, currency to CHF": the person approves the values, not the field names. */
function updatesInWords(updates: unknown): string {
  let fields = updates;
  if (typeof updates === 'string') {
    try {
      fields = JSON.parse(updates);
    } catch {
      fields = null;
    }
  }
  if (!fields || typeof fields !== 'object') {
    return 'something';
  }
  const words = Object.entries(fields).map(([field, value]) => {
    const text = typeof value === 'object' && value !== null ? JSON.stringify(value) : value;
    const shown = value === null || value === '' ? 'empty' : String(text).slice(0, 80);
    return `${field.replace(/_/g, ' ')} to ${shown}`;
  });
  return words.join(', ') || 'something';
}

export function generateActionDescription(action: CatAction, parameters: Params): string {
  switch (action.id) {
    case 'create_product': {
      const price = askedAmount('product', parameters);
      return `Create product "${parameters.title}"${price ? ` for ${price}` : ''}${thenPublish(parameters)}`;
    }
    case 'create_service': {
      const rate = askedAmount('service', parameters);
      return `Create service "${parameters.title}"${rate ? ` at ${rate}` : ''}${thenPublish(parameters)}`;
    }
    case 'create_project': {
      const goal = askedAmount('project', parameters);
      return `Create project "${parameters.title}"${goal ? ` with a goal of ${goal}` : ''}${thenPublish(parameters)}`;
    }
    case 'create_cause': {
      const goal = askedAmount('cause', parameters);
      return `Create cause "${parameters.title}"${goal ? ` with a goal of ${goal}` : ''}${thenPublish(parameters)}`;
    }
    case 'create_project_for_person': {
      const who = String(parameters.person_name ?? 'them');
      return `Set up "${parameters.title}" for ${who} as a public page, owned by ${who} — you get a link to send; ${who} takes it over by signing up, and nothing can receive money until then`;
    }
    case 'create_profile_for_person': {
      const who = String(parameters.person_name ?? 'them');
      return `Make a profile for ${who} — you get a link to send; ${who} takes it over by signing up. Nothing is sent to ${who} from here`;
    }
    case 'add_event_co_manager': {
      const who = String(parameters.username ?? parameters.person_name ?? 'them');
      return `Let ${who} help run "${String(parameters.event_title ?? 'your event')}": edit it, change its status, work the crew and the door. Not delete, refunds or payouts`;
    }
    case 'remove_event_co_manager':
      return `Take ${String(parameters.who ?? 'them')} off the people who help run "${String(parameters.event_title ?? 'your event')}"`;
    case 'save_investor_room':
      return `Update investor room for project ${parameters.project_id}: ${Object.keys((parameters.content ?? {}) as object).join(', ')}`;
    case 'create_investor_room_link':
      return `Create a private investor-room link for ${parameters.label} on project ${parameters.project_id}`;
    case 'revoke_investor_room_link':
      return `Switch off investor-room link ${parameters.link_id} on project ${parameters.project_id}`;
    case 'generate_investor_deck':
      return `${parameters.replace_existing === true ? 'Replace the existing' : 'Generate a first'} investor deck for project ${parameters.project_id}, from its room and product records`;
    case 'save_investor_deck':
      return `Save the edited investor deck for project ${parameters.project_id}`;
    case 'ask_loki':
      return `Ask Loki: “${parameters.question ?? ''}”`;
    case 'loki_sessions':
      return parameters.project
        ? `Read what the agent on ${parameters.project} is doing in Loki, and what it last said`
        : 'Read what your Loki sessions are doing';
    case 'file_loki_finding':
      return `File this finding in ${parameters.project}'s feedback inbox in Loki: “${String(parameters.finding ?? '').slice(0, 300)}”`;
    case 'use_connection':
      return `Call ${String(parameters.tool ?? 'a tool').slice(0, 80)} on your connection ${String(parameters.connection ?? '').slice(0, 40)}`;
    case 'use_browser': {
      const step = String(parameters.do ?? '');
      if (step === 'open') {
        return `Open ${String(parameters.url ?? '').slice(0, 300)} in the bot's own browser`;
      }
      if (step === 'type') {
        return `Type “${String(parameters.text ?? '').slice(0, 200)}” in the bot's browser${parameters.submit ? ' and press Enter' : ''}`;
      }
      if (step === 'click') {
        return `Click ${parameters.label ? `“${String(parameters.label).slice(0, 80)}”` : `element ${parameters.n ?? ''}`} in the bot's browser`;
      }
      return `In the bot's browser: ${step}${parameters.key ? ` ${parameters.key}` : ''}`;
    }
    case 'walk_site':
      return `Open ${String(parameters.urls ?? '').slice(0, 300)} in Loki's browser at phone size and report what is wrong`;
    case 'loki_finding_status':
      return `Read where Loki report ${String(parameters.report_id ?? '').slice(0, 8)} is`;
    case 'project_status':
      return parameters.project
        ? `Read how ${parameters.project} is doing: its work, latest run, and whether its live site answers`
        : 'Read how all your projects are doing, and whether each live site answers';
    case 'github_read': {
      const repo = parameters.repo ? ` in ${String(parameters.repo).slice(0, 100)}` : '';
      return parameters.what === 'file'
        ? `Read ${String(parameters.path ?? 'the top folder').slice(0, 200)}${repo} on your GitHub`
        : `Read your GitHub ${String(parameters.what ?? 'repos').slice(0, 20)}${repo}`;
    }
    case 'gmail_read':
      return parameters.message_id
        ? 'Read one message in your Gmail'
        : `Search your Gmail for "${String(parameters.query ?? 'this week’s inbox').slice(0, 200)}"`;
    case 'calendar_read':
      return `Read your calendar for the next ${Number(parameters.days) > 0 ? Math.min(Number(parameters.days), 62) : 7} days`;
    case 'calendar_add':
      return `Put "${String(parameters.title ?? '').slice(0, 120)}" in your calendar for ${String(parameters.start ?? 'a time to be set').slice(0, 40)}`;
    case 'calendar_remove':
      return parameters.day
        ? `Leave out ${String(parameters.day).slice(0, 10)} of an entry that repeats`
        : 'Take an entry out of your calendar';
    case 'calendar_move':
      return parameters.start
        ? `Move an entry in your calendar to ${String(parameters.start).slice(0, 40)}`
        : 'Change an entry in your calendar';
    case 'tasks_read':
      return 'Read what is open on your to-do list';
    case 'routine_add': {
      const days = String(parameters.days ?? 'every day').slice(0, 40);
      return `Every time (${days}, at ${String(parameters.time ?? 'a time to be set').slice(0, 10)} your time): "${String(parameters.instruction ?? '').slice(0, 200)}", sent to you in Messages`;
    }
    case 'routine_list':
      return 'Read your routines';
    case 'routine_remove':
      return 'Stop one of your routines';
    case 'loki_run_status':
      return `Read where Loki run ${String(parameters.run_id ?? '').slice(0, 8)} is`;
    case 'send_task_to_loki': {
      const projects = Array.isArray(parameters.projects)
        ? parameters.projects.join(', ')
        : String(parameters.projects ?? '');
      const where = parameters.builder === 'cloud' ? ' on the cloud runner' : '';
      return `Send this task to the agents on ${projects} in Loki${where}: “${String(parameters.task ?? '').slice(0, 300)}”`;
    }
    case 'send_to_loki':
      return `Create a Loki handoff link for "${parameters.title ?? parameters.entity_id}" (valid 10 minutes) so AI agents can build it`;
    case 'create_investment': {
      const target = askedAmount('investment', parameters);
      const type = String(parameters.investment_type || 'revenue_share').replace(/_/g, ' ');
      return `Create ${type} investment "${parameters.title}"${target ? ` for ${target}` : ''}${thenPublish(parameters)}`;
    }
    case 'create_loan': {
      const amount = askedAmount('loan', parameters);
      const rate = parameters.interest_rate ? ` at ${parameters.interest_rate}% interest` : '';
      return `Create loan request "${parameters.title}"${amount ? ` for ${amount}` : ''}${rate}${thenPublish(parameters)}`;
    }
    case 'create_research': {
      const goal = askedAmount('research', parameters);
      return `Create research "${parameters.title}"${goal ? ` with a goal of ${goal}` : ''}${thenPublish(parameters)}`;
    }
    case 'review_research':
      return `Post a permanent public review (${parameters.verdict}) — it cannot be edited`;
    case 'create_circle':
      return `Create circle "${parameters.title}"${thenPublish(parameters)}`;
    case 'create_ai_assistant':
      return `Create bot "${parameters.title}"${thenPublish(parameters)}`;
    case 'create_wishlist': {
      const type = parameters.type ? ` (${parameters.type})` : '';
      return `Create wishlist "${parameters.title}"${type}${thenPublish(parameters)}`;
    }
    case 'create_event': {
      const kind = parameters.event_type ? `${parameters.event_type} ` : 'event ';
      const where = parameters.location ? ` at ${parameters.location}` : '';
      const price = parameters.ticket_price
        ? `, tickets ${parameters.ticket_price} ${parameters.currency ?? ''}`.trimEnd()
        : '';
      const crew =
        Array.isArray(parameters.crew) && parameters.crew.length > 0
          ? ` — crew: ${parameters.crew.join(', ')}`
          : '';
      const live = parameters.publish ? ' and post it' : '';
      return `Create ${kind}"${parameters.title}" on ${parameters.start_date}${where}${price}${live}${crew}`;
    }
    case 'create_venue':
      return parameters.owner_name
        ? `Set up a page for ${parameters.name} (${parameters.address}) for ${parameters.owner_name} to take over`
        : `Create a page for ${parameters.name} at ${parameters.address}`;
    case 'create_asset':
      return `Register asset "${parameters.title}"${parameters.location ? ` at ${parameters.location}` : ''}${thenPublish(parameters)}`;
    case 'update_entity':
      return `Change ${updatesInWords(parameters.updates)} on your ${kindOf(parameters)}`;
    case 'publish_entity':
      return `Publish your ${kindOf(parameters)}, so other people can see it`;
    case 'archive_entity':
      return `Take your ${kindOf(parameters)} out of public view. It is kept, and you can publish it again`;
    case 'publish_article': {
      const name = String(parameters.article ?? '');
      // An id or a link says nothing to a person; a title does.
      const which = /^[0-9a-f-]{36}$|\//i.test(name) ? 'your article' : `your article "${name}"`;
      return `Publish ${which} for ${parameters.visibility === 'followers' ? 'your followers' : 'everyone'}`;
    }
    case 'post_to_timeline':
      return `Post to timeline: "${String(parameters.content).slice(0, 50)}..."`;
    case 'send_message':
      return `Send message to user`;
    case 'reply_to_message':
      return `Reply in conversation: "${String(parameters.content).slice(0, 50)}"`;
    case 'propose_to_group':
      return parameters.decide_on === 'solon'
        ? `Prepare "${parameters.title}" as a Solon proposal for the group to file and vote on`
        : `File "${parameters.title}" as a draft proposal in the group — members vote before anything is spent`;
    case 'invite_to_organization':
      return `Invite user to organization (role: ${parameters.role || 'member'})`;
    case 'send_payment': {
      const amount = parameters.amount_btc;
      return `Send ${amount} BTC to ${parameters.recipient}`;
    }
    case 'fund_project': {
      const amount = parameters.amount_btc;
      return `Fund project with ${amount} BTC`;
    }
    case 'start_together':
      return `Ask people to promise ${parameters.currency} ${parameters.amount} together by ${parameters.closes_on}, or nobody pays`;
    case 'join_together':
      return `Promise ${parameters.currency} ${parameters.amount}, paid only if enough people join`;
    case 'leave_together':
      return 'Take back your promise to this project';
    case 'add_context':
      return `Add context document: "${parameters.title}"`;
    case 'save_economic_profile':
      return 'Update your economic profile';
    case 'set_civic_split': {
      const shares = ['locality', 'region', 'nation']
        .map(level => {
          const v = parameters[`${level}_share`];
          return v === undefined || v === null || v === '' ? null : `${v}% ${level}`;
        })
        .filter(Boolean)
        .join(', ');
      return `Set your civic split${shares ? `: ${shares}` : ''}`;
    }
    case 'create_task': {
      const priority = parameters.priority ? ` [${parameters.priority}]` : '';
      const due = parameters.due_date ? ` due ${parameters.due_date}` : '';
      return `Create task: "${parameters.title}"${priority}${due}`;
    }
    case 'set_reminder': {
      const reminderTitle =
        (parameters.title as string | undefined) ||
        (parameters.message as string | undefined) ||
        'reminder';
      const reminderWhen =
        (parameters.due_date as string | undefined) ||
        (parameters.when as string | undefined) ||
        'no date';
      return `Set reminder: "${reminderTitle}" — ${reminderWhen}`;
    }
    case 'complete_task':
      return `Mark task as completed (id: ${parameters.task_id})`;
    case 'update_task': {
      const parts: string[] = [];
      if (parameters.title) {
        parts.push(`rename to "${parameters.title}"`);
      }
      if (parameters.due_date) {
        parts.push(`reschedule to ${parameters.due_date}`);
      }
      if (parameters.priority) {
        parts.push(`priority → ${parameters.priority}`);
      }
      if (parameters.repeats !== undefined) {
        parts.push(parameters.repeats ? `repeat ${parameters.repeats}` : 'do not repeat it');
      }
      return `Update task (id: ${parameters.task_id})${parts.length ? ': ' + parts.join(', ') : ''}`;
    }
    case 'create_organization':
      return `Create organization "${parameters.name}"`;
    case 'update_profile': {
      // A handle change is named on its own, and names what happens to the old
      // one: "update profile: username" would hide the only part of this write
      // that changes a public URL and a payment address.
      if (typeof parameters.username === 'string' && parameters.username) {
        const handle = parameters.username.replace(/^@/, '');
        return `Change your handle to @${handle} (your old handle keeps working)`;
      }
      const fields = ['name', 'bio', 'background', 'website', 'location_city', 'location_country']
        .filter(f => parameters[f] !== undefined)
        .join(', ');
      return `Update profile${fields ? ': ' + fields : ''}`;
    }
    case 'connect_wallet': {
      // Show the KIND, never the string itself. This confirmation is what the
      // user reads before approving where their money lands, and an NWC URI is a
      // spending credential that must not be echoed back into the transcript.
      const kind = classifyWalletInput((parameters.wallet_string as string | undefined) ?? '');
      const kindLabel: Record<string, string> = {
        lightning: 'Lightning address',
        onchain: 'Bitcoin address',
        xpub: 'extended public key',
        nwc: 'wallet connection',
        unknown: 'wallet details',
      };
      return `Connect wallet: set your ${kindLabel[kind]} as where you get paid`;
    }
    case 'note_transaction': {
      const txid = String(parameters.txid ?? '').slice(0, 8);
      const note = String(parameters.note ?? '');
      return `Explain transaction ${txid}…: "${note}"`;
    }
    case 'add_wallet': {
      const walletLabel = parameters.label as string | undefined;
      const btype = parameters.behavior_type as string | undefined;
      const typeLabel =
        btype === 'one_time_goal' ? ' (goal)' : btype === 'recurring_budget' ? ' (budget)' : '';
      return `Create wallet: "${walletLabel ?? 'unnamed'}"${typeLabel}`;
    }
    default:
      return `Execute ${action.name}`;
  }
}
