/**
 * A bot's hands as rows for its owner to switch: what each one does, in
 * words, and its setting. Pure; the route adds what the owner holds.
 */
import { CAT_ACTIONS, type ActionCategory } from '@/config/cat-actions';
import { COMPANION_HANDS, handsActions } from './hands';
import { isConnectorHand } from '@/services/connectors/hands';
import { isLokiHand } from '@/services/loki/hands';
import { isPlannerHand } from '@/services/planner/hands';
import { canRunOnItsOwn, handMode, type HandGrants, type HandMode } from './hand-grants';

export interface HandRow {
  id: string;
  name: string;
  /** One sentence, the action's own. */
  description: string;
  mode: HandMode;
  /** It only reads: nothing is made, sent or changed. */
  readOnly: boolean;
  /** It starts work or files something outside OrangeCat. */
  acts: boolean;
  /** It can ever run on its own (hand-grants.ts, canRunOnItsOwn). */
  canAuto: boolean;
  /** The owner can switch it to "on its own" now (they hold, or a tap would grant, the permission). */
  available: boolean;
  /** The Cat permission it rides on, for the link when it is not available. */
  category: ActionCategory;
}

/** Hands that only read. Named, not guessed from a description. */
const READS: ReadonlySet<string> = new Set([
  'ask_loki',
  'project_status',
  'loki_sessions',
  'loki_run_status',
  'loki_finding_status',
  'walk_site',
  'github_read',
  'gmail_read',
  'calendar_read',
  'tasks_read',
]);

export function handRows(grants: HandGrants, held?: ReadonlySet<string>): HandRow[] {
  return handsActions(COMPANION_HANDS).map(action => ({
    id: action.id,
    name: action.name,
    description: action.description,
    mode: handMode(grants, action.id),
    readOnly: READS.has(action.id),
    acts: action.riskLevel !== 'low' && !READS.has(action.id),
    canAuto: canRunOnItsOwn(action.id),
    available: canRunOnItsOwn(action.id) && (held ? held.has(action.id) : true),
    category: CAT_ACTIONS[action.id].category,
  }));
}

/**
 * What a bot does alone and what it asks about, in one line, from the switches
 * as they are stored. Pure.
 */
export function mayDoLine(rows: ReadonlyArray<Pick<HandRow, 'id' | 'mode' | 'readOnly'>>): string {
  const own = rows.filter(r => r.mode === 'auto');
  const planner = own.filter(r => isPlannerHand(r.id));
  const loki = own.filter(r => isLokiHand(r.id));
  const alone = [
    planner.some(r => !r.readOnly)
      ? 'change your to-dos and calendar'
      : planner.length
        ? 'read your to-dos and calendar'
        : null,
    own.some(r => isConnectorHand(r.id)) ? 'read the accounts you connected' : null,
    loki.some(r => !r.readOnly) ? 'start work in your Loki' : loki.length ? 'read your Loki' : null,
  ].filter((part): part is string => part !== null);
  const list =
    alone.length > 1 ? `${alone.slice(0, -1).join(', ')} and ${alone.at(-1)}` : (alone[0] ?? '');
  const first = list ? `On its own it may ${list}.` : 'It does nothing on its own.';
  // Work in Loki can cost money and a page it opens can be somebody else's, so
  // the promise is only made while the owner has not switched those on.
  return loki.some(r => !r.readOnly)
    ? `${first} It asks you before everything else.`
    : `${first} It asks you before everything else, and nothing reaches other people or costs money without your yes.`;
}
