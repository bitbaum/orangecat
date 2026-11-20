import type { Metadata } from 'next';

// Was a copy of the Community layout ("Community | OrangeCat" on a page
// titled Collaborate; QA 2026-11-10 and 2026-11-19).
const description = 'Open roles on projects looking for collaborators.';

export const metadata: Metadata = {
  title: 'Collaborate',
  description,
  openGraph: { title: 'Collaborate - OrangeCat', description, type: 'website' },
  twitter: { card: 'summary_large_image', title: 'Collaborate - OrangeCat', description },
};

export default function CollaborateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
