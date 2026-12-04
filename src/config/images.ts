/**
 * Image feature limits — SSOT shared by the API routes (zod) and the UI
 * (input maxLength / disabled states), so the two can't disagree and produce
 * bare "Invalid request" errors.
 */
export const IMAGE_PROMPT_LIMITS = { min: 3, max: 1000 } as const;
export const IMAGE_SEARCH_QUERY_MAX = 80;
/** Openverse results fetched per query; also the per-query page size. */
export const IMAGES_PER_QUERY = 8;
/**
 * Shown when the free-photo service did not answer, so an outage never reads
 * as "no matches". It names the two ways on that always work.
 */
export const IMAGE_SEARCH_DOWN_MESSAGE =
  'The free photo service is not answering right now. Try again in a minute, or upload your own photo.';
/**
 * Shown when the free-photo service ANSWERED but refused this server (401/403:
 * Openverse puts a bot challenge in front of anonymous traffic from data-centre
 * addresses). Retrying will not help, so it does not say "try again" — it names
 * the way on that works. No paid photo provider stands in for it.
 */
export const IMAGE_SEARCH_BLOCKED_MESSAGE =
  'Free photo search is not available from this server right now, so retrying will not help. Upload your own photo, or generate one with your own AI key (Settings → AI).';
