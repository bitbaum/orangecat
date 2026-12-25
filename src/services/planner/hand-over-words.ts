/**
 * What a bot is told about how to work on a to-do, and the same line as the
 * person reads it in the chat. They handed over a to-do; the working
 * instructions around it are ours, not something they said. Pure.
 */
import { FINISHED_MARK, STUCK_MARK, withoutTaskMarks } from './hand-over-shape';
import { NEWS_BY_OTHERS_NOTE, TASK_BY_OTHERS_NOTE } from './others-words';

/** How the bot is asked to end a turn, so the task never says "reported" for work half done. */
export const HOW_TO_END = `End your answer with ${FINISHED_MARK} when nothing is left for you to do, or with ${STUCK_MARK} when you cannot go on without me. Write neither while you still have a step to take.`;

/** A proposal is a question, not a result: said, because bots reported what they had only proposed. */
export const NOT_DONE_YET =
  'When you propose something, end your answer with the proposal and write neither. It waits for my yes: nothing you proposed has happened until you are given its result, so never tell me it is done before that.';

export const HOW_TO_WORK =
  'Do as much of it as you can now with what you are allowed to use. Then tell me, briefly: what you did, what the result is, and exactly what is left for me to do. If you cannot do any of it, say what you would need.';

export const LAST_TURN =
  'This is your last turn on this task. Do not start anything new: say what you did, and exactly what is left for me to do.';

const TELL_ME = 'If nothing is left for you to do, tell me briefly what came of it.';

/** What the bot is told when it neither finished nor said that it cannot go on. */
export const GO_ON = `Go on with the task. ${TELL_ME} ${HOW_TO_END} ${NOT_DONE_YET}`;

const OURS = [
  HOW_TO_END,
  NOT_DONE_YET,
  HOW_TO_WORK,
  LAST_TURN,
  TELL_ME,
  TASK_BY_OTHERS_NOTE,
  NEWS_BY_OTHERS_NOTE,
];

/** A line to a bot without our working instructions, marks and ids. */
export function shownToPerson(line: string): string {
  const words = OURS.reduce((left, ours) => left.replaceAll(ours, ''), line);
  return withoutTaskMarks(words)
    .replace(/[ \t]+$/gm, '')
    .trimEnd();
}
