/**
 * What an app with the owner's permission may write in a project: the words,
 * links and pictures of its page. PATCH /api/v1/projects/[id], its MCP tool and
 * the OpenAPI document all read this one list.
 *
 * Left out on purpose, though the form has them: where money goes
 * (bitcoin_address, lightning_address), how much is asked (goal_amount,
 * currency), whose it is (actor_id) and whether it stands on the profile
 * (show_on_profile). An app could name them when it CREATES a project, as a
 * draft its owner reads before publishing. On a page people already pay to, a
 * changed address would send their money elsewhere without anybody looking.
 */

import { z } from 'zod';
import { projectSchema } from '@/lib/validation/projects';

const { shape } = projectSchema;

export const projectContentSchema = z.strictObject({
  title: shape.title.optional(),
  description: shape.description.optional(),
  work_status: shape.work_status,
  funding_purpose: shape.funding_purpose,
  website_url: shape.website_url,
  source_url: shape.source_url,
  logo_url: shape.logo_url,
  cover_image_url: shape.cover_image_url,
  category: shape.category,
  // Without the form's `[]` default: a request that leaves the tags out keeps them.
  tags: shape.tags.unwrap(),
  start_date: shape.start_date,
  target_completion: shape.target_completion,
});

export const PROJECT_CONTENT_FIELDS = Object.keys(projectContentSchema.shape) as Array<
  keyof typeof projectContentSchema.shape
>;

/** The names in a request that are not content fields, so they can be refused by name. */
export function notContentFields(body: Record<string, unknown>): string[] {
  return Object.keys(body).filter(key => !Object.hasOwn(projectContentSchema.shape, key));
}
