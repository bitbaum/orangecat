/** The articles of the person signed in to this browser. The table's own rules hold them to theirs. */
import supabase from '@/lib/supabase/browser';
import { timelineService } from '@/services/timeline';
import { updateEvent } from '@/services/timeline/mutations/events';
import { fetchUserProjects } from '@/services/timeline/utils/post-composer';
import type { ArticleStore } from './article-service';
import { putOnWalls } from './article-walls';
import { readStoredArticle } from './stored';
import { keepVersion } from './versions';

export const browserArticles: ArticleStore = {
  create: request => timelineService.createEventWithVisibility(request),
  change: (id, changes) => updateEvent(id, changes),
  read: id => readStoredArticle(id),
  keepVersion: (id, authorId, text) => keepVersion(id, authorId, text),
  projects: userId => fetchUserProjects(userId),
  addWalls: (id, walls) => putOnWalls(supabase, id, walls),
};
