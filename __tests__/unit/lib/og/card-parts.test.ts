// The real icons: the suite-wide lucide mock draws nothing.
vi.unmock('lucide-react');

import { Package } from 'lucide-react';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ENTITY_CARD_TYPES } from '@/lib/og/entity-card-data';
import { firstImage, iconNodeOf, loadCardImage, makerName, readCapped } from '@/lib/og/card-parts';
import { firstWords } from '@/lib/og/post-card-data';

describe('makerName', () => {
  it('prints a chosen name, else a chosen handle', () => {
    expect(makerName({ name: 'Cato', username: 'cato' })).toBe('Cato');
    expect(makerName({ name: '  ', username: 'cato' })).toBe('@cato');
  });

  it('never prints a handle the platform minted', () => {
    expect(makerName({ name: null, username: 'user_df091395b2ca' })).toBeNull();
    expect(makerName({ name: 'user_df091395b2ca', username: 'user_df091395b2ca' })).toBeNull();
    expect(makerName(null)).toBeNull();
  });
});

describe('iconNodeOf', () => {
  it('reads the shapes of a lucide icon without rendering it', () => {
    const node = iconNodeOf(Package);
    expect(node?.length).toBeGreaterThan(0);
    expect(node?.[0]?.[0]).toBe('path');
  });

  it('draws every kind that has a card', () => {
    for (const type of ENTITY_CARD_TYPES) {
      expect(iconNodeOf(ENTITY_REGISTRY[type].icon), type).not.toBeNull();
    }
  });

  it('is null for something that is not an icon', () => {
    expect(iconNodeOf(null)).toBeNull();
  });
});

describe('loadCardImage', () => {
  const JPEG = [0xff, 0xd8, 0xff, 0xe0];
  const PNG = [0x89, 0x50, 0x4e, 0x47];
  const respond = (type: string, status = 200, bytes: number[] = JPEG) =>
    vi.fn(
      async () => new Response(new Uint8Array(bytes), { status, headers: { 'content-type': type } })
    );

  it('turns a drawable image into a data URI', async () => {
    expect(await loadCardImage('https://x.test/a.jpg', respond('image/jpeg'))).toBe(
      'data:image/jpeg;base64,/9j/4A=='
    );
  });

  it('reads the format from the bytes when the header is generic (our storage’s GET)', async () => {
    expect(
      await loadCardImage('https://x.test/avatar.jpg', respond('application/octet-stream'))
    ).toBe('data:image/jpeg;base64,/9j/4A==');
    expect(await loadCardImage('https://x.test/a', respond('', 200, PNG))).toBe(
      'data:image/png;base64,iVBORw=='
    );
    // Bytes that are no image we can draw stay out, whatever the header says.
    expect(
      await loadCardImage('https://x.test/a.png', respond('image/png', 200, [1, 2, 3]))
    ).toBeNull();
  });

  it('refuses what the renderer cannot draw or cannot reach', async () => {
    expect(await loadCardImage('https://x.test/a.webp', respond('image/webp'))).toBeNull();
    expect(await loadCardImage('https://x.test/a.png', respond('image/png', 404))).toBeNull();
    expect(await loadCardImage('http://x.test/a.png', respond('image/png'))).toBeNull();
    expect(await loadCardImage(null, respond('image/png'))).toBeNull();
    const failing = vi.fn(async () => {
      throw new Error('timeout');
    });
    expect(await loadCardImage('https://x.test/a.png', failing)).toBeNull();
  });
});

describe('firstImage', () => {
  it('takes the first https URL among arrays and strings', () => {
    expect(firstImage([], null, ['', 'https://a.test/1.png'], 'https://b.test/2.png')).toBe(
      'https://a.test/1.png'
    );
    expect(firstImage('/relative.png', undefined)).toBeNull();
  });
});

describe('firstWords', () => {
  it('is the first line, cut on a word', () => {
    expect(firstWords('Hello there\nsecond')).toBe('Hello there');
    const cut = firstWords('word '.repeat(60));
    expect(cut.length).toBeLessThanOrEqual(110);
    expect(cut.endsWith('word…')).toBe(true);
  });
});

describe('readCapped', () => {
  const streamOf = (sizes: number[]) => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const size = sizes[pulled++];
        if (size === undefined) {
          controller.close();
        } else {
          controller.enqueue(new Uint8Array(size));
        }
      },
    });
    return { body, pulled: () => pulled };
  };

  it('returns the whole body under the cap', async () => {
    const { body } = streamOf([3, 4]);
    expect((await readCapped(new Response(body), 10))?.length).toBe(7);
  });

  it('stops reading once the body passes the cap', async () => {
    const { body, pulled } = streamOf([6, 6, 6, 6, 6, 6]);
    expect(await readCapped(new Response(body), 10)).toBeNull();
    expect(pulled()).toBeLessThan(6);
  });

  it('skips a body whose declared length is over the cap, unread', async () => {
    const { body, pulled } = streamOf([1]);
    const res = new Response(body, { headers: { 'content-length': '999999999' } });
    expect(await readCapped(res, 10)).toBeNull();
    expect(pulled()).toBeLessThanOrEqual(1);
  });

  it('keeps a card image off when the file is too large', async () => {
    const big = vi.fn(
      async () =>
        new Response(new Uint8Array(5 * 1024 * 1024), { headers: { 'content-type': 'image/jpeg' } })
    );
    expect(await loadCardImage('https://x.test/huge.jpg', big)).toBeNull();
  });
});
