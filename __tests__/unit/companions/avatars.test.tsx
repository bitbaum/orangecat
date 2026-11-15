// @vitest-environment jsdom
/**
 * A bot's face is a rotorelief in the Cat's family (config/companion-avatars.ts,
 * marks/generators/bot-rotorelief.ts): owner, 2026-11-15, after the shape with
 * two eyes read as Grok's bots.
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import {
  AVATAR_HUES,
  botFace,
  botFaceSvg,
  botInitials,
  discPath,
  eyePoint,
  legacyDiscToken,
  newDiscToken,
  parseFaceUrl,
  DISC_TOKEN_RE,
} from '@/config/companion-avatars';
import { BOT_FIGURES, botDisc } from '@/config/marks/generators/bot-rotorelief';
import { ROTORELIEF_COIL, rotoreliefCoilPathD } from '@/config/marks/generators/rotorelief-coil';
import { Face } from '@/components/companions/talk/CompanionFace';

const NAMES = [
  'QA',
  'Thinker',
  'OrangeCat Guide',
  'Health & Wellness Advisor',
  'Legal Information Assistant',
  'Funes the Memorious',
  'Day Planner',
  'Pitch Coach',
];

describe('a bot’s disc', () => {
  it('is the same for the same name, every time and in any case', () => {
    expect(botFace('Funes')).toEqual(botFace('Funes'));
    expect(botFace('funes')).toEqual(botFace('Funes'));
    expect(botFace('')).toBeTruthy();
  });

  it('draws all four figures, and different names differently', () => {
    const many = Array.from({ length: 200 }, (_, i) => botDisc(`bot ${i}`).figure);
    expect(new Set(many)).toEqual(new Set(BOT_FIGURES));
    const drawn = NAMES.map(n => JSON.stringify(botFace(n)));
    expect(new Set(drawn).size).toBe(NAMES.length);
  });

  it('keeps its eye inside the tile, where the initial can be read', () => {
    for (let i = 0; i < 300; i++) {
      const [x, y] = eyePoint(botDisc(`k${i}`));
      expect(x).toBeGreaterThan(20);
      expect(x).toBeLessThan(80);
      expect(y).toBeGreaterThan(20);
      expect(y).toBeLessThan(80);
    }
  });

  it('leaves Loki’s own coil exactly as it was', () => {
    expect(rotoreliefCoilPathD()).toBe(rotoreliefCoilPathD(ROTORELIEF_COIL));
  });
});

describe('initials', () => {
  it('two words give two letters, one word one, a short all-caps name keeps two', () => {
    expect(botInitials('OrangeCat Guide')).toBe('OG');
    expect(botInitials('Health & Wellness Advisor')).toBe('HW');
    expect(botInitials('Funes the Memorious')).toBe('FM');
    expect(botInitials('Thinker')).toBe('T');
    expect(botInitials('QA')).toBe('QA');
    expect(botInitials('?')).toBe('');
    expect(botInitials('  ')).toBe('');
  });
});

describe('a picked disc, stored as a URL', () => {
  it('reads back from its path, relative or absolute', () => {
    const token = newDiscToken();
    expect(DISC_TOKEN_RE.test(token)).toBe(true);
    expect(parseFaceUrl(discPath(token))).toEqual({ disc: token });
    expect(parseFaceUrl(`https://orangecat.ch${discPath(token)}`)).toEqual({ disc: token });
    expect(parseFaceUrl('https://example.com/cat.jpg')).toBeNull();
    expect(parseFaceUrl(null)).toBeNull();
  });

  it('keeps a face from before the discs, and two old faces apart', () => {
    const a = parseFaceUrl('/api/ai-assistants/avatar?shape=hex&hue=pink');
    const b = parseFaceUrl('/api/ai-assistants/avatar?shape=star&hue=pink');
    expect(a).toEqual({ disc: legacyDiscToken('hex', 'pink') });
    expect(a).not.toEqual(b);
  });
});

describe('no bot wears orange (one-orange rule, agents#14)', () => {
  it('has no orange, amber or brown pigment', () => {
    for (const { ground, ink } of AVATAR_HUES) {
      for (const hex of [ground, ink]) {
        const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
        // Orange family: red high, green between, blue low.
        const orangeish = r > 150 && g > 60 && g < 200 && b < 90 && r - b > 120;
        expect(orangeish, hex).toBe(false);
      }
    }
    expect(new Set(AVATAR_HUES.map(h => h.id)).size).toBe(AVATAR_HUES.length);
  });
});

describe('the avatar route', () => {
  it('serves the disc its address names (it was static once, and drew every face alike)', async () => {
    const route = await import('@/app/api/ai-assistants/avatar/route');
    expect((route as { dynamic?: string }).dynamic).not.toBe('force-static');
    const a = await route.GET(new Request(`https://orangecat.ch${discPath('v-one')}`)).text();
    const b = await route.GET(new Request(`https://orangecat.ch${discPath('v-two')}`)).text();
    expect(a.startsWith('<svg')).toBe(true);
    expect(a).toContain(botFace('v-one').hue.ground);
    expect(a).not.toBe(b);
  });

  it('draws an old shape-and-colour address as a disc, never a broken picture', async () => {
    const route = await import('@/app/api/ai-assistants/avatar/route');
    const svg = await route
      .GET(new Request('https://orangecat.ch/api/ai-assistants/avatar?shape=star&hue=orange'))
      .text();
    expect(svg).toBe(botFaceSvg(legacyDiscToken('star', 'orange')));
    expect(svg).not.toMatch(/<rect x="38"/);
  });
});

describe('the face in the app', () => {
  it('draws the disc in a rounded square with the initial in its eye', () => {
    const { container } = render(<Face name="Day Planner" size={48} />);
    expect(container.querySelector('clipPath path')?.getAttribute('d')).toMatch(/^M50 2C88/);
    expect(container.textContent).toBe('DP');
  });

  it('drops the initial when it would be a speck, and turns while working', () => {
    const { container } = render(<Face name="Day Planner" size={24} working />);
    expect(container.textContent).toBe('');
    expect(container.querySelector('.oc-disc-turn')).not.toBeNull();
  });

  it('shows an uploaded picture in the same rounded square', () => {
    const { container } = render(
      <Face name="Day Planner" avatarUrl="https://cdn.test/me.jpg" size={48} />
    );
    expect(container.querySelector('img')?.className).toMatch(/rounded-\[30%\]/);
  });
});
