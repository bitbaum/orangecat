'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { ROUTES } from '@/config/routes';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import { PageLayout, PageHeader, PageSection } from '@/components/layout/PageLayout';
import {
  Bitcoin,
  Zap,
  Users,
  Globe,
  ArrowRight,
  Check,
  CalendarCheck,
  Ticket,
  QrCode,
  HandCoins,
  PartyPopper,
  Palette,
  Tent,
  Music,
} from 'lucide-react';
import { BADGE_COLORS } from '@/config/badge-colors';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { FEE_CLAIMS } from '@/config/landing-page';
import EventsNearYou from '@/components/events/EventsNearYou';

export default function EventsPage() {
  const _router = useRouter();
  const { session } = useAuth();

  const features = [
    {
      icon: Ticket,
      title: 'Bitcoin Ticketing',
      description:
        'Sell tickets in Bitcoin, paid to your own wallet, with no fee taken by OrangeCat',
    },
    {
      icon: QrCode,
      title: 'QR Check-in',
      description:
        'Every ticket carries a QR code: scan it at the door, or check guests in from the door list',
    },
    {
      icon: Users,
      title: 'RSVP Management',
      description:
        'Set a capacity and let guests claim free seats; a guest needs no account to come',
    },
    {
      icon: Globe,
      title: 'Public Event Page',
      description: 'Your event gets its own page and appears on Discover, where anyone can find it',
    },
    {
      icon: HandCoins,
      title: 'Crew & Payouts',
      description:
        'Put your crew on the event and record what each was paid, from your wallet or another way',
    },
    {
      icon: CalendarCheck,
      title: 'Refunds & Calendar',
      description:
        'Refund a paid ticket from your own wallet, and give guests the date and place for their calendar',
    },
  ];

  const eventTypes = [
    {
      category: 'Social Events',
      icon: PartyPopper,
      examples: [
        'Birthday Parties',
        'Anniversary Celebrations',
        'Graduation Parties',
        'Holiday Gatherings',
      ],
      color: BADGE_COLORS.pink,
    },
    {
      category: 'Art & Culture',
      icon: Palette,
      examples: ['Art Exhibits', 'Gallery Openings', 'Photography Shows', 'Cultural Festivals'],
      color: BADGE_COLORS.tiffany,
    },
    {
      category: 'Adventure & Travel',
      icon: Tent,
      examples: [
        'Weekend Getaways',
        'Group Hiking Trips',
        'Camping Adventures',
        'City Explorations',
      ],
      color: BADGE_COLORS.success,
    },
    {
      category: 'Community & Business',
      icon: Music,
      examples: ['Local Festivals', 'Professional Meetups', 'Workshops', 'Networking Events'],
      color: BADGE_COLORS.info,
    },
  ];

  const handleGetStarted = () => {
    if (session) {
      _router.push(ENTITY_REGISTRY.event.createPath);
    } else {
      _router.push(
        `${ROUTES.AUTH_LOGIN}&from=${encodeURIComponent(ENTITY_REGISTRY.event.createPath)}`
      );
    }
  };

  return (
    <PageLayout>
      {/* Hero Section */}
      <PageHeader
        title="Events"
        description="Find what is on, or host your own. Sell tickets in Bitcoin or give seats away; payments go straight to your own wallet."
      />

      <PageSection>
        <h2 className="text-2xl font-semibold mb-6">What&apos;s on near you</h2>
        <EventsNearYou />
      </PageSection>
      {/* Key Features */}
      <PageSection>
        <h2 className="text-2xl font-semibold text-center mb-12">What you get as a host</h2>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {features.map((feature, index) => (
            <Card key={index} className="p-6 text-center">
              <feature.icon className="w-12 h-12 text-fg-primary mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-3">{feature.title}</h3>
              <p className="text-fg-secondary">{feature.description}</p>
            </Card>
          ))}
        </div>
      </PageSection>

      {/* Event Types */}
      <PageSection background="tiffany">
        <h2 className="text-2xl font-semibold text-center mb-12">Events you can host</h2>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
          {eventTypes.map((type, index) => (
            <Card key={index} className="p-6">
              <type.icon className={`w-12 h-12 mx-auto mb-4 ${type.color}`} />
              <h3 className="text-lg font-semibold mb-4 text-center">{type.category}</h3>
              <ul className="text-fg-secondary space-y-2">
                {type.examples.map((example, i) => (
                  <li key={i} className="flex items-center text-sm">
                    <Check className="w-4 h-4 text-fg-primary mr-2 flex-shrink-0" />
                    {example}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </PageSection>

      {/* Payments and the door */}
      <PageSection>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card className="p-6">
            <Bitcoin className="w-8 h-8 text-fg-primary mb-3" />
            <h3 className="font-semibold mb-1">
              {FEE_CLAIMS.feeBadgeLabel.replace('fees', 'platform fees')}
            </h3>
            <p className="text-sm text-fg-secondary">
              Ticket sales go directly to your Bitcoin or Lightning wallet — we never sit between
              you and the buyer.
            </p>
          </Card>
          <Card className="p-6">
            <Zap className="w-8 h-8 text-fg-primary mb-3" />
            <h3 className="font-semibold mb-1">Lightning-Native</h3>
            <p className="text-sm text-fg-secondary">
              Accept micropayments and full-price tickets over Lightning with no special
              integration.
            </p>
          </Card>
          <Card className="p-6">
            <Users className="w-8 h-8 text-fg-primary mb-3" />
            <h3 className="font-semibold mb-1">No Geographic Limits</h3>
            <p className="text-sm text-fg-secondary">
              Bitcoin works the same in every country. Anyone with a wallet can buy a ticket.
            </p>
          </Card>
          <Card className="p-6">
            <QrCode className="w-8 h-8 text-fg-primary mb-3" />
            <h3 className="font-semibold mb-1">QR Check-In</h3>
            <p className="text-sm text-fg-secondary">
              Each ticket gets a unique code attendees show at the door — no printing, no apps to
              install.
            </p>
          </Card>
        </div>
      </PageSection>

      {/* How It Works */}
      <PageSection background="gray">
        <h2 className="text-2xl font-semibold text-center mb-12">How it works</h2>
        <div className="grid md:grid-cols-4 gap-6">
          <div className="text-center">
            <div className="w-16 h-16 bg-surface-raised rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-2xl font-bold text-fg-primary">1</span>
            </div>
            <h3 className="text-lg font-semibold mb-3">Create Your Event</h3>
            <p className="text-fg-secondary">
              Set up your event details, ticket pricing, and Bitcoin payment address
            </p>
          </div>
          <div className="text-center">
            <div className="w-16 h-16 bg-surface-raised rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-2xl font-bold text-fg-primary">2</span>
            </div>
            <h3 className="text-lg font-semibold mb-3">Promote & Sell</h3>
            <p className="text-fg-secondary">Share your event page and sell tickets in Bitcoin</p>
          </div>
          <div className="text-center">
            <div className="w-16 h-16 bg-surface-raised rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-2xl font-bold text-fg-primary">3</span>
            </div>
            <h3 className="text-lg font-semibold mb-3">Manage Attendees</h3>
            <p className="text-fg-secondary">
              See who is coming and keep your door list in one place
            </p>
          </div>
          <div className="text-center">
            <div className="w-16 h-16 bg-surface-raised rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-2xl font-bold text-fg-primary">4</span>
            </div>
            <h3 className="text-lg font-semibold mb-3">Run the Event</h3>
            <p className="text-fg-secondary">Scan tickets at the door and see who has arrived</p>
          </div>
        </div>
      </PageSection>

      {/* CTA Section */}
      <PageSection>
        <div className="text-center">
          <h2 className="text-2xl font-semibold mb-6">Host your event</h2>
          <p className="text-xl text-fg-secondary mb-8 max-w-2xl mx-auto">
            Host your event on OrangeCat: tickets, a door list and Bitcoin payments straight to your
            own wallet.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button onClick={handleGetStarted} variant="primary" size="lg">
              Create Your Event
              <ArrowRight className="ml-2 h-5 w-5" />
            </Button>
          </div>
        </div>
      </PageSection>
    </PageLayout>
  );
}
