import type { Metadata } from 'next';
import { CreativeStudio } from '@/components/studio/CreativeStudio';

// The Studio is its own app: its own manifest (scope /studio), name and icon,
// so it installs beside OrangeCat on a home screen rather than as OrangeCat.
export const metadata: Metadata = {
  title: 'The Studio — start with a feeling',
  description:
    'Turn a memory, feeling or scene into music, writing or artistic direction. Create and revise together.',
  manifest: '/studio.webmanifest',
  icons: { apple: '/icons/studio-apple.png' },
  appleWebApp: { capable: true, title: 'Studio', statusBarStyle: 'black-translucent' },
};

export default function StudioPage() {
  return <CreativeStudio />;
}
