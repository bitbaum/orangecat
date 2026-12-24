/**
 * One person's articles, for code that runs on the server.
 *
 * The Cat sometimes acts through a client no access rule holds back (an answer
 * to a mention is written after the person has gone). So whose article it is
 * gets checked here, on every read and every write, and never assumed.
 */
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { changePost, writePost } from '@/services/timeline/post-writer';
import { readUserProjects } from '@/services/timeline/utils/user-projects';
import { readArticleRow } from './article-row';
import type { ArticleStore } from './article-service';
import { putOnWalls } from './article-walls';
import { keepArticleVersion } from './version-keep';

export function serverArticles(client: AnySupabaseClient, userId: string): ArticleStore {
  return {
    create: request => writePost(client, { ...request, actorId: userId }),
    change: (id, changes) => changePost(client, id, changes, userId),
    read: async id => {
      const found = await readArticleRow(client, id);
      return 'article' in found && found.article?.actorId !== userId ? { article: null } : found;
    },
    keepVersion: (id, _authorId, text) => keepArticleVersion(client, id, userId, text),
    projects: () => readUserProjects(client, userId),
    addWalls: (id, walls) => putOnWalls(client, id, walls),
  };
}
