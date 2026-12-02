// @vitest-environment jsdom
/**
 * The location field shows the place and the country (owner's phone,
 * 2026-11-15: "Zurich, District Zurich, Zurich, Switz…" ran under the pin),
 * with room for the pin, and stored rows are shown short, not rewritten.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LocationInput } from '@/components/ui/LocationInput';

describe('LocationInput', () => {
  it('shows a stored long place short, with room for the pin', () => {
    const onChange = vi.fn();
    render(
      <LocationInput value="Zurich, District Zurich, Zurich, Switzerland" onChange={onChange} />
    );
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input.value).toBe('Zurich, Switzerland');
    expect(input.className).toContain('pr-10');
    // Showing it short wrote nothing.
    expect(onChange).not.toHaveBeenCalled();
  });
});
