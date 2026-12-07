// @vitest-environment jsdom
/**
 * The picture picker hydrates without a mismatch.
 *
 * It sits in the New bot sheet, which the talk home renders (closed) on the
 * server. Its seven "Generated" variations were drawn with Math.random during
 * the first render, so the server and the browser drew different discs, and
 * /companions/talk threw React #418 for every signed-in visit (live, 390px,
 * 2026-12-07). The test renders the server pass, then hydrates, as Next.js does.
 */
import { act } from 'react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { PicturePicker } from '@/components/companions/talk/PicturePicker';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/services/images/generate-client', () => ({
  fetchImageGenCapability: async () => ({ canGenerate: false }),
  generateImage: vi.fn(),
}));
vi.mock('@/services/images/upload', () => ({
  IMAGE_UPLOAD_ACCEPT: 'image/*',
  IMAGE_UPLOAD_FORMATS_LABEL: 'JPG or PNG',
  uploadUserImage: vi.fn(),
}));

describe('PicturePicker', () => {
  it('hydrates what the server drew (no random discs in the first render)', async () => {
    const page = <PicturePicker name="Ada" value={null} onChange={() => undefined} />;
    const container = document.createElement('div');
    container.innerHTML = renderToString(page);
    document.body.appendChild(container);

    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, page, {
        onRecoverableError: error => errors.push(error),
      });
    });
    expect(errors).toEqual([]);

    // Once mounted, the variations are there to choose from.
    expect(container.querySelectorAll('[role="radio"]').length).toBeGreaterThan(1);
    container.remove();
  });
});
