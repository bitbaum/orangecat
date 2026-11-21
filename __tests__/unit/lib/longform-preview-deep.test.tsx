// @vitest-environment jsdom
/**
 * The composer's Preview must show a ```deep section the way the published
 * page does: a closed "Under the hood" <details>, not a raw code box
 * (found 2026-11-20 while previewing an article before publishing it).
 */
import { render, screen, waitFor } from '@testing-library/react';
import LongformPreviewBody from '@/lib/longform/LongformPreviewBody';

vi.mock('@bitbaum/bip-kit/react/mermaid', () => ({ MermaidBlock: () => null }));

const MARKDOWN = [
  'Before the section.',
  '',
  '```deep Under the hood: how we counted',
  'Inside the **section**.',
  '```',
  '',
  'After the section.',
].join('\n');

describe('article composer preview', () => {
  it('renders a deep fence as a closed details section, like the published page', async () => {
    const { container } = render(<LongformPreviewBody body={MARKDOWN} />);

    await waitFor(() => expect(container.querySelector('details.bp-deep')).not.toBeNull());
    const details = container.querySelector('details.bp-deep') as HTMLDetailsElement;

    expect(details.open).toBe(false);
    expect(details.querySelector('summary')?.textContent).toBe('Under the hood: how we counted');
    expect(details.querySelector('strong')?.textContent).toBe('section');
    expect(container.querySelector('pre')).toBeNull();
    expect(screen.getByText('Before the section.')).toBeInTheDocument();
    expect(screen.getByText('After the section.')).toBeInTheDocument();
  });
});
