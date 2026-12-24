// @vitest-environment jsdom
/**
 * A listing with no photo is drawn a cover in a tone its title picks. Most
 * listings have no photo (27 of 39 on orangecat.ch, 2026-12-24), and a shelf
 * of them was a row of identical grey plates.
 */
import { render } from '@testing-library/react';
import {
  COVER_TONES,
  coverTone,
  EntityCoverPlaceholder,
} from '@/components/entity/EntityCoverPlaceholder';

describe('coverTone', () => {
  it('gives a title the same tone every time, whatever its case or padding', () => {
    expect(coverTone('The school roof')).toBe(coverTone('  the school roof '));
  });

  it('stays inside the tones the stylesheet defines', () => {
    for (const title of ['a', 'Solon', 'Opening Flux Bar in Zürich', '李小龍', '']) {
      const tone = coverTone(title);
      expect(tone).toBeGreaterThanOrEqual(1);
      expect(tone).toBeLessThanOrEqual(COVER_TONES);
    }
  });

  it('spreads a shelf of titles over more than half the tones', () => {
    const titles = ['Solon', 'Farmhouse', 'Honey', 'Roof repair', 'Meditative Album', 'bitbaum'];
    const more = ['Translator Max', 'Flux Bar', 'Portrait painting', 'Bike', 'Witikon fund'];
    expect(new Set([...titles, ...more].map(coverTone)).size).toBeGreaterThan(COVER_TONES / 2);
  });
});

describe('EntityCoverPlaceholder', () => {
  it('wears the tone of its title and the icon of its kind', () => {
    const { container } = render(<EntityCoverPlaceholder type="project" seed="Solon" />);
    const cover = container.firstElementChild as HTMLElement;
    expect(cover.className).toContain(`oc-cover-${coverTone('Solon')}`);
    expect(cover.querySelector('.oc-cover-mark svg')).toBeTruthy();
  });

  it('has a stylesheet rule for every tone', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/app/globals.css', 'utf8');
    for (let tone = 1; tone <= COVER_TONES; tone++) {
      expect(css).toContain(`.oc-cover-${tone} {`);
    }
    expect(css).not.toContain(`.oc-cover-${COVER_TONES + 1} {`);
  });
});
