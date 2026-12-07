/**
 * Free-image search: Openverse first, Wikimedia Commons when Openverse will not
 * answer. Both return only public-domain / CC0 images. The search is "down"
 * only when BOTH refuse — one provider blocking the server must not leave the
 * writer with "try again in a minute" that can never succeed.
 */

import type { StockImage } from './types';
import { ImageSearchUnavailableError, searchOpenverse } from './openverse';
import { searchWikimediaCommons } from './wikimedia-commons';

export async function searchFreeImages(query: string, count = 8): Promise<StockImage[]> {
  try {
    return await searchOpenverse(query, count);
  } catch (err) {
    if (!(err instanceof ImageSearchUnavailableError)) {
      throw err;
    }
    return searchWikimediaCommons(query, count);
  }
}
