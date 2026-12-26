import { HandCoins } from 'lucide-react';
import type { CatAction } from './cat-actions';

const project: CatAction['parameters'][number] = {
  name: 'project_id',
  type: 'entity_id',
  required: true,
  description: 'The actual project ID. Resolve the project first; never invent an ID.',
};

const money = (what: string): CatAction['parameters'] => [
  { name: 'amount', type: 'number', required: true, description: what },
  {
    name: 'currency',
    type: 'string',
    required: true,
    description: 'The currency the person said. Refused unless it is the project’s own.',
  },
];

/**
 * Funding a project together or not at all. No money moves in any of these:
 * a promise is only paid by the person, on the page, once enough people are in.
 */
export const TOGETHER_ACTIONS: Record<string, CatAction> = {
  read_together: {
    id: 'read_together',
    name: 'Read Group Funding',
    category: 'context',
    icon: HandCoins,
    description: 'Read what is promised to a project funded together.',
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [project],
    examples: ['How far is my project?', 'Did enough people join?'],
    enabled: true,
  },
  start_together: {
    id: 'start_together',
    name: 'Start Group Funding',
    category: 'entities',
    icon: HandCoins,
    description: 'Own project: collect promises; paid only if the amount is reached.',
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      project,
      ...money('Total that must be promised.'),
      {
        name: 'closes_on',
        type: 'string',
        required: true,
        description: 'Last day to join, YYYY-MM-DD.',
      },
    ],
    examples: ['Collect CHF 2000 for my project by the end of March, or nobody pays'],
    enabled: true,
  },
  join_together: {
    id: 'join_together',
    name: 'Join Group Funding',
    category: 'entities',
    icon: HandCoins,
    description: 'Promise a sum. Say PROMISED, never paid.',
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [project, ...money('What the person promises. Never choose it for them.')],
    examples: ['I’m in with CHF 50'],
    enabled: true,
  },
  leave_together: {
    id: 'leave_together',
    name: 'Leave Group Funding',
    category: 'entities',
    icon: HandCoins,
    description: 'Take back their promise.',
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [project],
    examples: ['Take me out of that one again'],
    enabled: true,
  },
};
