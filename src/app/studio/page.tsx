import type { Metadata } from 'next';
import { CreativeStudio } from '@/components/studio/CreativeStudio';
import { ownAppMetadata } from '@/config/own-apps';

// The Studio is its own app (config/own-apps.ts): it installs as Studio,
// beside OrangeCat on a home screen.
export const metadata: Metadata = {
  title: 'The Studio — start with a feeling',
  description:
    'Turn a memory, feeling or scene into music, writing or artistic direction. Create and revise together.',
  ...ownAppMetadata('studio'),
};

export default function StudioPage() {
  return <CreativeStudio />;
}
