// @vitest-environment jsdom
/** The Loki offer is made only where there is something to build, and says what comes out. */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import LokiBuildCta from '@/components/integrations/LokiBuildCta';
import { ENTITY_TYPES } from '@/config/entity-registry';
import { isLokiBuildable } from '@/config/loki-buildable';

describe('Build it with Loki', () => {
  it('is offered on exactly the kinds a website can be made for', () => {
    expect(ENTITY_TYPES.filter(isLokiBuildable)).toEqual([
      'project',
      'product',
      'service',
      'cause',
      'group',
      'event',
      'research',
    ]);
  });

  it('says what will happen', () => {
    render(<LokiBuildCta variant="card" entityType="project" entityId="p1" sourcePath="/p" />);
    expect(
      screen.getByText('Loki makes a website for it. You see it before anyone else does.')
    ).toBeInTheDocument();
  });
});
