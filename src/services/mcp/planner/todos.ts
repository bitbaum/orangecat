/** The person's to-do list: read it, add to it, change it, take something off. */
import { z } from 'zod';
import { PRIORITIES } from '@/config/tasks';
import type { WordsFrom } from '@/services/planner/result';
import { stopHandOver } from '@/services/planner/stop-hand-over';
import { readTodo, readTodos } from '@/services/planner/todo-read';
import {
  addTodo,
  changeTodo,
  NO_SUCH_TODO,
  removeTodo,
  type TodoChange,
  type TodoFields,
} from '@/services/planner/todo-write';
import { adminDb, toolError, type McpTool } from '../tool';
import { plannerMarker } from './marker';
import {
  answer,
  botNames,
  clockOf,
  programId,
  repeatsInput,
  textFromInput,
  todoItem,
  todoShape,
  undoOf,
  undoShape,
  WHOSE_WORDS,
  zoneInput,
} from './shapes';

const id = z.string().uuid().describe('The id of the to-do.');
const title = z.string().min(1).max(200);
const notes = z.string().max(5000).nullable().optional();
const due = z
  .string()
  .max(80)
  .nullable()
  .optional()
  .describe(
    'A day (2026-12-24), a time with offset, or the person’s own words: "tomorrow 9", "in two hours", "Friday". Words that cannot be read are an error, so do not guess.'
  );
const priority = z.enum(Object.values(PRIORITIES) as [string, ...string[]]).optional();
const reminder = z
  .boolean()
  .optional()
  .describe('True: it rings at `due`. A day with no time rings at nine.');

const changed = { todo: todoShape, undo: undoShape };

export const todosTool: McpTool = {
  name: 'orangecat_todos',
  title: 'See the to-do list',
  description:
    'Lists the person’s to-dos: the open ones, what is due soonest first, or the ones that are done, the latest first. Use it to find the id of a to-do before changing it. with_bot is set when one of their bots has it. ' +
    WHOSE_WORDS,
  scope: 'planner.read',
  inputSchema: {
    state: z.enum(['open', 'done']).default('open'),
    limit: z.number().int().min(1).max(50).default(25),
    zone: zoneInput,
  },
  outputSchema: {
    zone: z.string(),
    todos: z.array(todoShape),
    more: z.number().int().describe('How many come after these.'),
    marker: z.string().describe('The same as last time means nothing changed.'),
  },
  readOnly: true,
  async run(args, { caller }) {
    const db = adminDb();
    const now = new Date();
    const zone = await clockOf(db, caller, args.zone);
    const state = args.state === 'done' ? 'done' : 'open';
    const limit = Number(args.limit ?? 25);
    const [page, marker] = await Promise.all([
      readTodos(db, caller.userId, { zone, now, state, limit }),
      plannerMarker(db, caller.userId, {
        now,
        zone,
        asked: ['todos', state, limit],
        todos: state,
      }),
    ]);
    if (!page) {
      return toolError('The to-do list could not be read just now. Try again in a moment.');
    }
    const names = await botNames(db, caller.userId, page.todos);
    return answer(
      page.total === 1 ? `1 to-do is ${state}.` : `${page.total} to-dos are ${state}.`,
      { zone, todos: page.todos.map(t => todoItem(t, names, zone)), more: page.more, marker }
    );
  },
};

export const addTodoTool: McpTool = {
  name: 'orangecat_add_todo',
  title: 'Add a to-do',
  description:
    'Puts a to-do on the person’s list, with a day or a time when one was said. For something that happens at a time (a dentist, a call) use orangecat_add_calendar_entry instead. The to-do is marked as added by your program. The answer has "undo", the call that takes it off again.',
  scope: 'planner.write',
  inputSchema: {
    title: title.describe('What is to be done, in the person’s own words.'),
    notes,
    due,
    priority,
    reminder,
    repeats: repeatsInput,
    text_from: textFromInput,
    zone: zoneInput,
  },
  outputSchema: changed,
  readOnly: false,
  async run({ zone: named, text_from: wordsFrom, ...fields }, { caller }) {
    const db = adminDb();
    const zone = await clockOf(db, caller, named);
    const added = await addTodo(db, caller.userId, fields as TodoFields, {
      zone,
      madeBy: programId(caller),
      wordsFrom: wordsFrom as WordsFrom | undefined,
    });
    return added.ok
      ? answer(`Added "${added.todo.title}" to the list.`, {
          todo: todoItem(added.todo, new Map(), zone),
          undo: undoOf(added.undo),
        })
      : toolError(added.error);
  },
};

export const updateTodoTool: McpTool = {
  name: 'orangecat_update_todo',
  title: 'Change a to-do',
  description:
    'Changes a to-do; send only what changes. done true ticks it off, done false opens it again, due null clears the date, removed false puts back one that was taken off the list. bot_id null, sent alone, takes it back from the bot that has it: the bot stops, and what it already did stays. One that repeats moves to its next day when it is ticked off. A to-do somebody else asked for can only be ticked off.',
  scope: 'planner.write',
  // Stopping a bot is the way back of handing it work, so it needs that permission.
  scopeFor: args => ('bot_id' in args ? 'bots.run' : 'planner.write'),
  inputSchema: {
    id,
    title: title.optional(),
    notes,
    due,
    priority,
    reminder,
    repeats: repeatsInput,
    done: z.boolean().optional(),
    removed: z.boolean().optional(),
    bot_id: z.null().optional().describe('Only null, and only alone: the bot stops.'),
    text_from: textFromInput,
    zone: zoneInput,
  },
  outputSchema: changed,
  readOnly: false,
  idempotent: true,
  async run(args, { caller }) {
    const db = adminDb();
    const { userId } = caller;
    const { id: todoId, zone: named, text_from: wordsFrom, bot_id: botId, ...change } = args;
    const zone = await clockOf(db, caller, named);
    if (botId === null) {
      if (Object.values(change).some(v => v !== undefined)) {
        return toolError('Take it back from the bot first, then change it: two calls.');
      }
      const back = await stopHandOver(db, userId, String(todoId));
      const todo = back.ok ? await readTodo(db, userId, String(todoId), { zone }) : null;
      if (!back.ok || !todo) {
        return toolError(back.ok ? NO_SUCH_TODO : back.error);
      }
      return answer(
        back.stopped ? `The bot stopped working on "${todo.title}".` : 'No bot was working on it.',
        {
          todo: todoItem(todo, await botNames(db, userId, [todo]), zone),
          undo: back.stopped
            ? {
                tool: 'orangecat_give_to_bot',
                arguments: { bot_id: back.stopped, todo_id: todo.id },
              }
            : null,
        }
      );
    }
    const result = await changeTodo(db, userId, String(todoId), change as TodoChange, {
      zone,
      madeBy: programId(caller),
      wordsFrom: wordsFrom as WordsFrom | undefined,
    });
    if (!result.ok) {
      return toolError(result.error);
    }
    const { todo } = result;
    return answer(
      result.already ? `"${todo.title}" was like that already.` : `Changed "${todo.title}".`,
      {
        todo: todoItem(todo, await botNames(db, userId, [todo]), zone),
        undo: result.already ? null : undoOf(result.undo),
      }
    );
  },
};

export const removeTodoTool: McpTool = {
  name: 'orangecat_remove_todo',
  title: 'Take a to-do off the list',
  description:
    'Takes a to-do off the person’s list. Use it when they say to delete it; for one that is done, tick it off with orangecat_update_todo instead. The call in "undo" puts it back.',
  scope: 'planner.write',
  inputSchema: { id },
  outputSchema: { removed: z.object({ id: z.string(), title: z.string() }), undo: undoShape },
  readOnly: false,
  destructive: true,
  idempotent: true,
  async run(args, { caller }) {
    const result = await removeTodo(adminDb(), caller.userId, String(args.id));
    return result.ok
      ? answer(`Took "${result.todo.title}" off the list.`, {
          removed: { id: result.todo.id, title: result.todo.title },
          undo: result.already ? null : undoOf(result.undo),
        })
      : toolError(result.error);
  },
};
