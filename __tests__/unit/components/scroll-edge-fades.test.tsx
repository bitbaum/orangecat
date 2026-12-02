// @vitest-environment jsdom
/**
 * A scrolling strip paints a fade only on an edge with more beyond it, so a
 * tab at the screen edge is an invitation to swipe, never a clipped word
 * (QA 2026-11-19: settings and profile tabs read as clipped at 390).
 */
import { act, render } from '@testing-library/react';
import { useScrollEdgeFades } from '@/hooks/useScrollEdgeFades';

function Strip() {
  const { ref, onScroll, left, right } = useScrollEdgeFades<HTMLUListElement>();
  return (
    <div>
      <ul ref={ref} onScroll={onScroll} data-testid="strip" />
      <span data-testid="left">{String(left)}</span>
      <span data-testid="right">{String(right)}</span>
    </div>
  );
}

function size(el: HTMLElement, scrollWidth: number, clientWidth: number) {
  Object.defineProperty(el, 'scrollWidth', { configurable: true, value: scrollWidth });
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: clientWidth });
}

describe('useScrollEdgeFades', () => {
  it('shows the right fade at the start, both mid-way, only the left at the end', () => {
    const { getByTestId } = render(<Strip />);
    const strip = getByTestId('strip');
    size(strip, 600, 390);

    const scrollTo = (x: number) =>
      act(() => {
        strip.scrollLeft = x;
        strip.dispatchEvent(new Event('scroll'));
      });

    scrollTo(0);
    expect([getByTestId('left').textContent, getByTestId('right').textContent]).toEqual([
      'false',
      'true',
    ]);
    scrollTo(100);
    expect([getByTestId('left').textContent, getByTestId('right').textContent]).toEqual([
      'true',
      'true',
    ]);
    scrollTo(210);
    expect([getByTestId('left').textContent, getByTestId('right').textContent]).toEqual([
      'true',
      'false',
    ]);
  });

  it('shows no fade when everything fits', () => {
    const { getByTestId } = render(<Strip />);
    const strip = getByTestId('strip');
    size(strip, 300, 390);
    act(() => {
      strip.dispatchEvent(new Event('scroll'));
    });
    expect(getByTestId('left').textContent).toBe('false');
    expect(getByTestId('right').textContent).toBe('false');
  });
});
