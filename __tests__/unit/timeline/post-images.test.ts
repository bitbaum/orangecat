import { getPostImages, MAX_POST_IMAGES, type PostImageMeta } from '@/types/timeline';

const img = (n: number): PostImageMeta => ({
  url: `https://orangecat.ch/photo-${n}.jpg`,
  alt: `Photo ${n}`,
  credit: null,
  license: null,
  source_url: null,
});

describe('getPostImages', () => {
  it('reads up to MAX_POST_IMAGES from metadata.images', () => {
    const result = getPostImages({
      image: img(1),
      images: [img(1), img(2), img(3), img(4), img(5)],
    });
    expect(result).toHaveLength(MAX_POST_IMAGES);
    expect(result.map(i => i.url)).toEqual([
      'https://orangecat.ch/photo-1.jpg',
      'https://orangecat.ch/photo-2.jpg',
      'https://orangecat.ch/photo-3.jpg',
      'https://orangecat.ch/photo-4.jpg',
    ]);
  });

  it('falls back to legacy single metadata.image', () => {
    expect(getPostImages({ image: img(1) })).toEqual([img(1)]);
  });

  it('ignores malformed entries and returns empty when none are valid', () => {
    expect(getPostImages({ images: [{ url: '' }, null, 'bad'] })).toEqual([]);
    expect(getPostImages(undefined)).toEqual([]);
  });
});
