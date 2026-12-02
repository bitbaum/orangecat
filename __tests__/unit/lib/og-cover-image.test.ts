import sharp from 'sharp';
import { coverForCard } from '@/lib/og/cover-image';
import { pinnedGetBytes } from '@/lib/security/pinned-get';

vi.mock('@/lib/security/pinned-get', () => ({ pinnedGetBytes: vi.fn() }));

const SIZE = { width: 480, height: 630 };

describe('coverForCard', () => {
  it('fetches an https cover and returns it cropped to the panel, as JPEG', async () => {
    const webp = await sharp({
      create: { width: 1600, height: 900, channels: 3, background: '#336699' },
    })
      .webp()
      .toBuffer();
    vi.mocked(pinnedGetBytes).mockResolvedValue({
      status: 200,
      contentType: 'image/webp',
      body: webp,
      url: 'https://x/a.webp',
    });
    const data = await coverForCard('https://x/a.webp', SIZE);
    expect(data).toMatch(/^data:image\/jpeg;base64,/);
    const meta = await sharp(Buffer.from(data!.split(',')[1], 'base64')).metadata();
    expect([meta.width, meta.height]).toEqual([480, 630]);
  });

  it('never fetches a non-https cover and gives null for anything that fails', async () => {
    vi.mocked(pinnedGetBytes).mockClear();
    expect(await coverForCard('http://169.254.169.254/latest', SIZE)).toBeNull();
    expect(await coverForCard(undefined, SIZE)).toBeNull();
    expect(pinnedGetBytes).not.toHaveBeenCalled();
    vi.mocked(pinnedGetBytes).mockResolvedValue({
      status: 200,
      contentType: 'text/html',
      body: Buffer.from('<html>'),
      url: 'https://x',
    });
    expect(await coverForCard('https://x', SIZE)).toBeNull();
    vi.mocked(pinnedGetBytes).mockRejectedValue(new Error('EPRIVATEADDR'));
    expect(await coverForCard('https://internal.example', SIZE)).toBeNull();
  });
});
