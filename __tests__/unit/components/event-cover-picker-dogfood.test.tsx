// @vitest-environment jsdom
/**
 * Live dogfood 2026-12-03, the event cover picker:
 *  - free photo search 503: Openverse challenges anonymous data-centre traffic
 *    (403), so "try again in a minute" was a lie — say what works instead;
 *  - Generate asked for "your own key" while Cat's footer says "your xAI
 *    (Grok) key" — say why they differ and where to fix it;
 *  - the Upload tab sat under the fixed header and needed a forced click.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ImageSuggestPicker from '@/components/images/ImageSuggestPicker';
import ImageGeneratePanel from '@/components/images/ImageGeneratePanel';
import { ROUTES } from '@/config/routes';

vi.mock('@/services/images/suggest-client', () => ({
  suggestImages: () => new Promise(() => undefined),
}));
vi.mock('@/services/images/generate-client', () => ({
  fetchImageGenCapability: async () => ({ canGenerate: false, provider: null }),
  generateImage: vi.fn(),
}));
vi.mock('@/components/images/ImageUploadPanel', () => ({
  __esModule: true,
  default: () => <div>upload panel</div>,
}));

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe('Generate without an image key', () => {
  it('explains the difference from the key Cat chats on and links Settings → AI', async () => {
    render(<ImageGeneratePanel onPick={vi.fn()} />);
    const link = await screen.findByRole('link', { name: /settings → ai/i });
    expect(link).toHaveAttribute('href', ROUTES.SETTINGS_AI);
    const text = document.body.textContent ?? '';
    expect(text).toMatch(/key Cat chats on/i);
    expect(text).toMatch(/does not pay for image generation/i);
    expect(text).not.toMatch(/free OrangeCat pool is text-only/i);
  });
});

describe('the picker tabs under the fixed header', () => {
  it('scrolls its tabs and itself in below the header', () => {
    render(<ImageSuggestPicker title="t" body="" onPick={vi.fn()} onClose={vi.fn()} />);
    const tablist = screen.getByRole('tablist', { name: /image source/i });
    expect(tablist.className).toContain('scroll-clear-header');
    expect(within(tablist).getByRole('tab', { name: /upload/i }).className).toContain(
      'scroll-clear-header'
    );
  });

  it('defines that class against the header height', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    expect(css).toMatch(/\.scroll-clear-header\s*\{[^}]*--app-header-height/);
  });
});
