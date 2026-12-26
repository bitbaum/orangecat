/** The planner's tools, in the order a model is shown them. */
import type { McpTool } from '../tool';
import { agendaTool } from './agenda';
import { decideTool, waitingTool } from './approvals';
import { botsTool, giveToBotTool, jobTool } from './bots';
import { addEntryTool, removeEntryTool, updateEntryTool } from './calendar';
import { talkTool } from './talk';
import { addTodoTool, removeTodoTool, todosTool, updateTodoTool } from './todos';

export const PLANNER_TOOLS: readonly McpTool[] = [
  agendaTool,
  todosTool,
  addTodoTool,
  updateTodoTool,
  removeTodoTool,
  addEntryTool,
  updateEntryTool,
  removeEntryTool,
  botsTool,
  giveToBotTool,
  jobTool,
  talkTool,
  waitingTool,
  decideTool,
];
