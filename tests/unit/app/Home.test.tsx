// @vitest-environment jsdom
/**
 * Home page composition: the promise, the Cat's first answer, how money
 * moves, what it solves, what people have listed, then the start. The
 * studio's own products are on /ecosystem; long-form sections live on
 * /how-it-works.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { HOME_COPY } from '@/config/home';
import { CTA_LABELS, FEE_CLAIMS, HERO_COPY } from '@/config/landing-page';
import { PAYMENT_METHOD_IDS } from '@/config/payment-methods';
import { ROUTES } from '@/config/routes';

vi.mock('@/components/home/sections/MakersSection', () => ({
  default: function MockMakersSection() {
    return <section data-testid="makers-section" />;
  },
}));

vi.mock('@/components/home/sections/FirstAnswerDoor', () => ({
  FirstAnswerDoor: function MockFirstAnswerDoor() {
    return <div data-testid="first-answer-door" />;
  },
}));

vi.mock('@/components/home/sections/ProblemsExplorer', () => ({
  default: function MockProblemsExplorer() {
    return <div data-testid="problems-explorer" />;
  },
}));

import HomePublic from '@/components/home/HomePublic';

describe('HomePublic', () => {
  it('has one h1, the promise, and every chapter under an h2 of its own', () => {
    render(<HomePublic />);
    const h1 = screen.getAllByRole('heading', { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]).toHaveTextContent(HERO_COPY.headline);
    // Some titles hold their last two words together with a no-break space.
    const plain = (text: string | null) => text?.replace(/\u00a0/g, ' ');
    const chapters = screen.getAllByRole('heading', { level: 2 }).map(h => plain(h.textContent));
    expect(chapters).toEqual(
      [
        HOME_COPY.cat.title.join(' '),
        HOME_COPY.direct.title.join(' '),
        HOME_COPY.together.title.join(' '),
        'What it solves',
        HOME_COPY.final.title.join(' '),
      ].map(plain)
    );
  });

  it('puts the chapters in the order of a stranger’s questions', () => {
    const { container } = render(<HomePublic />);
    const order = Array.from(container.querySelectorAll('section')).map(
      section => section.getAttribute('aria-labelledby') ?? section.getAttribute('data-testid')
    );
    expect(order).toEqual([
      'hero-heading',
      'first-answer-heading',
      'direct-heading',
      'together-heading',
      'problems-heading',
      'makers-section',
      'final-heading',
    ]);
  });

  it('opens and closes on the one start action, and the hero’s second action reaches the Cat', () => {
    const { container } = render(<HomePublic />);
    const starts = screen.getAllByRole('link', { name: CTA_LABELS.primaryAction });
    expect(starts).toHaveLength(2);
    starts.forEach(link => expect(link).toHaveAttribute('href', ROUTES.AUTH_REGISTER));

    const askFirst = screen.getByRole('link', { name: HERO_COPY.askFirst });
    const anchor = askFirst.getAttribute('href') ?? '';
    expect(anchor.startsWith('#')).toBe(true);
    const target = container.querySelector(anchor);
    expect(target).toContainElement(screen.getByTestId('first-answer-door'));
  });

  it('asks nothing of a visitor on the first screen', () => {
    const { container } = render(<HomePublic />);
    const hero = container.querySelector('section[aria-labelledby="hero-heading"]');
    expect(hero?.querySelector('input, textarea, form')).toBeNull();
  });

  it('reads its figures from the configs that make them true', () => {
    render(<HomePublic />);
    const figures = HOME_COPY.direct.figures.map(item => item.figure);
    expect(figures).toEqual([
      FEE_CLAIMS.platformFee,
      FEE_CLAIMS.creatorShare,
      String(PAYMENT_METHOD_IDS.filter(id => id !== 'other').length),
    ]);
    expect(HOME_COPY.final.title.join(' ')).toContain(FEE_CLAIMS.platformFee);
  });

  it('has a minimum height container', () => {
    const { container } = render(<HomePublic />);
    expect(container.firstChild).toHaveClass('min-h-screen');
  });
});
