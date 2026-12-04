// @vitest-environment jsdom
import { render, cleanup } from '@testing-library/react';
import { CatAnswerFooter } from '@/components/ai-chat/ModernChatPanel/components/CatAnswerFooter';
import type { CatMessage } from '@/lib/chat/cat-messages';

vi.mock('@/components/ai-chat/CatStatusNote', () => ({ CatStatusButton: () => null }));

afterEach(cleanup);

// "View partial reply" printed raw markdown (**, #, -) in a <p>.
it('renders a partial reply through the markdown renderer', () => {
  const message = {
    id: 'm',
    role: 'assistant',
    content: '**Kelly** gets:\n\n- a profile\n- a claim link',
    failed: true,
    failure: { kind: 'STREAM_ERROR', message: 'The reply stopped partway.' },
  } as unknown as CatMessage;
  const { container } = render(
    <CatAnswerFooter message={message} isLatest onAction={() => {}} answered={{}} />
  );
  const details = container.querySelector('details')!;
  expect(details.querySelector('strong')?.textContent).toBe('Kelly');
  expect(details.querySelectorAll('li')).toHaveLength(2);
  expect(details.textContent).not.toContain('**');
});
