/**
 * The projects a person can also put a post or an article on: owned by them,
 * and not a draft. One list, read with whichever client the caller has, so the
 * composer, the article editor and the Cat offer and accept the same ones.
 */
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { STORAGE_BUCKETS } from '@/config/database-tables';
import { ENTITY_STATUS } from '@/config/database-constants';
import { getTableName } from '@/config/entity-registry';
import { getUserActorId } from '@/domain/actors';
import { storagePublicUrl } from '@/lib/media/public-url';
import { logger } from '@/utils/logger';

export interface UserProject {
  id: string;
  title: string;
  description?: string;
  status: string;
  contributor_count?: number;
  thumbnail_url: string | null;
}

interface ProjectRow {
  id: string;
  title: string | null;
  description: string | null;
  status: string | null;
  contributor_count: number | null;
  project_media: { id: string; storage_path: string | null; position: number }[] | null;
}

/**
 * Fetches user projects with thumbnails for the project selector.
 * Returns processed project list or empty array on failure.
 */
export async function readUserProjects(
  client: AnySupabaseClient,
  userId: string
): Promise<UserProject[]> {
  try {
    // Resolve user to actor for ownership filtering

    const actorId = await getUserActorId(client, userId);
    const actor = actorId ? { id: actorId } : null;

    if (!actor) {
      return [];
    }

    const { data, error } = await client
      .from(getTableName('project'))
      .select(
        `
        id,
        title,
        description,
        status,
        contributor_count,
        project_media(id, storage_path, position)
      `
      )
      .eq('actor_id', actor.id)
      .neq('status', ENTITY_STATUS.DRAFT)
      .order('updated_at', { ascending: false })
      .limit(50);

    if (error) {
      throw error;
    }

    return ((data ?? []) as unknown as ProjectRow[]).map((project): UserProject => {
      let thumbnail_url: string | null = null;
      if (project.project_media && project.project_media.length > 0) {
        const firstMedia = project.project_media.sort((a, b) => a.position - b.position)[0];
        if (firstMedia?.storage_path) {
          thumbnail_url = storagePublicUrl(
            client,
            STORAGE_BUCKETS.PROJECT_MEDIA,
            firstMedia.storage_path
          );
        }
      }
      const { project_media: _pm, description, contributor_count, ...rest } = project;
      return {
        ...rest,
        title: rest.title ?? '',
        status: rest.status ?? '',
        description: description ?? undefined,
        contributor_count: contributor_count ?? undefined,
        thumbnail_url,
      };
    });
  } catch (err) {
    logger.warn('Failed to load user projects (non-blocking)', err, 'Timeline');
    return [];
  }
}
