/**
 * The planner's tools by name, with the permission each one needs. Kept apart
 * from the tools themselves so that a page can list them without loading what
 * they run, which reaches the bots and their models. Pure.
 */

/** How many seconds a program waits between two looks at the agenda. */
export const ASK_AGAIN_AFTER = 300;

/** In the order a model is shown them. */
export const PLANNER_TOOL_LIST = [
  { name: 'orangecat_agenda', title: 'See the agenda', scope: 'planner.read' },
  { name: 'orangecat_todos', title: 'See the to-do list', scope: 'planner.read' },
  { name: 'orangecat_add_todo', title: 'Add a to-do', scope: 'planner.write' },
  { name: 'orangecat_update_todo', title: 'Change a to-do', scope: 'planner.write' },
  { name: 'orangecat_remove_todo', title: 'Take a to-do off the list', scope: 'planner.write' },
  { name: 'orangecat_add_calendar_entry', title: 'Add a calendar entry', scope: 'planner.write' },
  {
    name: 'orangecat_update_calendar_entry',
    title: 'Change a calendar entry',
    scope: 'planner.write',
  },
  {
    name: 'orangecat_remove_calendar_entry',
    title: 'Take out a calendar entry',
    scope: 'planner.write',
  },
  { name: 'orangecat_bots', title: 'See the person’s bots', scope: 'bots.read' },
  { name: 'orangecat_give_to_bot', title: 'Give work to a bot', scope: 'bots.run' },
  { name: 'orangecat_job', title: 'See how a bot’s work stands', scope: 'bots.read' },
  { name: 'orangecat_talk', title: 'Talk to the Cat or a bot', scope: 'bots.run' },
  { name: 'orangecat_conversation', title: 'Read a conversation', scope: 'bots.read' },
  { name: 'orangecat_waiting', title: 'See what waits for a yes', scope: 'approvals.read' },
  { name: 'orangecat_decide', title: 'Answer yes or no', scope: 'approvals.decide' },
] as const;

type Listed = (typeof PLANNER_TOOL_LIST)[number];

/** A tool's line in the list. A name that is not there does not compile. */
export const listed = (name: Listed['name']) =>
  PLANNER_TOOL_LIST.find(t => t.name === name) as Listed;
