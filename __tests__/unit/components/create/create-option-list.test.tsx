// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CreateOptionList } from '@/components/create/CreateOptionList';
import {
  CREATE_CATEGORY_LABELS,
  CREATE_OPTIONS,
  CREATE_PAGE,
  CREATE_RAISE_ROW,
} from '@/config/create-options';
import { ENTITY_REGISTRY } from '@/config/entity-registry';

describe('the one create list (/create and the Create sheet)', () => {
  it('starts with the daily things, then offering, raising money, and a bot', () => {
    render(<CreateOptionList />);
    const rows = screen.getAllByRole('link').map(link => link.getAttribute('href'));
    expect(rows.slice(0, 4)).toEqual([
      '/timeline?compose=true',
      '/articles/new',
      '/dashboard/tasks',
      '/dashboard/calendar',
    ]);
    const headings = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent);
    expect(headings).toEqual([
      CREATE_CATEGORY_LABELS.content,
      CREATE_CATEGORY_LABELS.earn,
      CREATE_CATEGORY_LABELS.fund,
      CREATE_PAGE.bot,
      CREATE_CATEGORY_LABELS.together,
    ]);
    expect(rows.indexOf(CREATE_RAISE_ROW.href)).toBeLessThan(
      rows.indexOf(ENTITY_REGISTRY.ai_assistant.createPath)
    );
    expect(screen.getAllByRole('link').at(-1)).toHaveTextContent(CREATE_PAGE.browseAll);
  });

  it('offers every kind once, the rarer ones after "More options"', () => {
    render(<CreateOptionList />);
    fireEvent.click(screen.getByRole('button', { name: CREATE_PAGE.more }));
    const rows = screen.getAllByRole('link').map(link => link.getAttribute('href'));
    for (const option of CREATE_OPTIONS) {
      expect(
        rows.filter(href => href === option.href),
        option.href
      ).toHaveLength(1);
    }
  });

  it('a row says what you came to do, with the type name beside it', () => {
    render(<CreateOptionList />);
    const row = screen.getByRole('link', {
      name: new RegExp(ENTITY_REGISTRY.product.plain.verb),
    });
    expect(row).toHaveAttribute('href', ENTITY_REGISTRY.product.createPath);
    expect(row).toHaveTextContent(ENTITY_REGISTRY.product.name);
  });

  it('opens the small forms where it is, when it can', () => {
    const onPlan = vi.fn();
    const onNavigate = vi.fn();
    render(<CreateOptionList onPlan={onPlan} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: /^To-do/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Calendar entry/ }));
    expect(onPlan.mock.calls).toEqual([['task'], ['calendar']]);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('closes its host when a row is chosen', () => {
    const onNavigate = vi.fn();
    render(<CreateOptionList onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('link', { name: new RegExp(CREATE_RAISE_ROW.title) }));
    expect(onNavigate).toHaveBeenCalled();
  });
});
