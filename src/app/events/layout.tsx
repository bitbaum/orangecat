import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Events',
  description:
    'Find events near you or host your own on OrangeCat: Bitcoin tickets, free seats, a door list, and no platform fee.',
};

export default function EventsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
