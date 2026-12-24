import { FileText } from 'lucide-react';
import type { CatAction } from './cat-actions';

const article = {
  name: 'article',
  type: 'string',
  required: true,
  description: 'Its id, link or title',
} as const;

/** Writing an article with the Cat: it is drafted, changed as often as asked, then published. */
export const ARTICLE_ACTIONS: Record<string, CatAction> = {
  create_article: {
    id: 'create_article',
    name: 'Write Article',
    description: 'Write an article and save it as their private draft.',
    summary: 'Write an article and keep it as a draft only you can read.',
    category: 'communication',
    icon: FileText,
    riskLevel: 'low',
    // A draft only its writer can read: nothing to undo, and nobody to surprise.
    requiresConfirmation: false,
    parameters: [
      {
        name: 'about',
        type: 'string',
        required: true,
        description: 'Subject, angle and anything they said it must contain',
      },
      { name: 'title', type: 'string', required: false, description: 'Only if they gave one' },
      {
        name: 'text',
        type: 'string',
        required: false,
        description:
          'Markdown, only when they gave the full text; otherwise it is written for them',
      },
    ],
    examples: ['Write an article about why I repair bikes', 'Turn this into an article'],
    enabled: true,
  },
  update_article: {
    id: 'update_article',
    name: 'Update Article',
    description: 'Change one of their articles. Readers see it after publish_article.',
    summary: 'Change one of your articles. Readers see it once you publish it.',
    category: 'communication',
    icon: FileText,
    riskLevel: 'low',
    // What it replaces stays with the earlier versions, and readers of a
    // published article see nothing until it is published again.
    requiresConfirmation: false,
    parameters: [
      article,
      {
        name: 'change',
        type: 'string',
        required: false,
        description: 'What to change in the text, in their words',
      },
      {
        name: 'where',
        type: 'string',
        required: false,
        description: 'start, end, or words from the passage; needed for a long article',
      },
      { name: 'title', type: 'string', required: false, description: 'A new title' },
      { name: 'summary', type: 'string', required: false, description: 'A new one-line summary' },
    ],
    examples: ['Change the ending of my article', 'Make the introduction shorter'],
    enabled: true,
  },
  publish_article: {
    id: 'publish_article',
    name: 'Publish Article',
    description: 'Publish an article draft or its waiting changes (NOT publish_entity).',
    summary: 'Publish one of your articles.',
    category: 'communication',
    icon: FileText,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      article,
      {
        name: 'visibility',
        type: 'string',
        required: false,
        description: 'public (default) or followers',
      },
      {
        name: 'project_ids',
        type: 'array',
        required: false,
        description: 'Their projects whose walls it also goes on',
      },
    ],
    examples: ['Publish my article', 'Publish it for my followers'],
    enabled: true,
  },
};
