/** A document has no publish step, and a new wishlist can be sent once it is published. */
import { toast } from 'sonner';
import { executeEntityFormSubmit } from '@/components/create/EntityForm/hooks/entityFormSubmitAction';
import { documentFormConfig } from '@/config/entity-configs/document-form-config';
import { wishlistConfig } from '@/config/entity-configs/wishlist-config';
import { publishPayload, sharePathFor } from '@/domain/entities/reach';
import { wishlistSchema } from '@/lib/validation';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/analytics', () => ({ entityEvents: { created: vi.fn() } }));

it('a saved document goes back to the documents with a short word, not to a publish screen', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ success: true, data: { id: 'd1', title: 'My plans' } }))
  );
  const push = vi.fn();
  const onEntityCreated = vi.fn();
  await executeEntityFormSubmit({
    config: documentFormConfig,
    formStateData: { ...documentFormConfig.defaultValues, title: 'My plans', content: 'Text' },
    mode: 'create',
    user: { id: 'me' },
    clearDraft: vi.fn(),
    setSubmitting: vi.fn(),
    setErrors: vi.fn(),
    onEntityCreated,
    router: { push },
    existingWalletLinkIdRef: { current: undefined },
  } as unknown as Parameters<typeof executeEntityFormSubmit>[0]);
  vi.unstubAllGlobals();

  expect(push).toHaveBeenCalledWith('/dashboard/documents');
  expect(onEntityCreated).not.toHaveBeenCalled();
  expect(toast.success).toHaveBeenCalledWith('Document saved', expect.anything());
});

it('a new wishlist is for whoever gets the link, from the form and from the API', () => {
  expect(wishlistConfig.defaultValues.visibility).toBe('unlisted');
  const made = wishlistSchema.parse({ title: 'Birthday' });
  expect(made.visibility).toBe('unlisted');
  const row = { id: 'w1', ...made, is_active: false };
  expect(sharePathFor('wishlist', row)).toBeNull();
  expect(sharePathFor('wishlist', { ...row, ...publishPayload('wishlist', row, 'active') })).toBe(
    '/wishlists/w1'
  );
});
