import type { Metadata } from 'next';
import { StudioMoved } from './StudioMoved';

export const metadata: Metadata = {
  title: 'The Studio has moved',
  description:
    'Turn a memory, feeling or scene into music, writing or artistic direction. The Studio now has its own site.',
  robots: { index: false },
};

export default function StudioPage() {
  return <StudioMoved />;
}
