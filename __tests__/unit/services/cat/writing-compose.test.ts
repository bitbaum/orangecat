/**
 * AI-first writing: a pile (pasted chat, a link, a picture) becomes one cited,
 * illustrated article through writingkit's composeArticle and OrangeCat's
 * adapters. The model, reader, vision and photo search are faked.
 */
import type { ComposeDeps } from '@bitbaum/writingkit';
import { composeFromPile } from '@/services/cat/writing-compose';

vi.mock('@/services/cat/writing-context', () => ({
  buildVoiceContext: vi.fn(async () => ({ recentBlob: 'Short sentences. No hedging.' })),
}));

const BODY = 'Open models change who gets to build, and who decides. '.repeat(5);

function deps(answer: string | null): ComposeDeps & { prompts: string[] } {
  const prompts: string[] = [];
  return {
    prompts,
    read: async url =>
      url.includes('blocked')
        ? { ok: false, url, reason: 'the site needs a login' }
        : { ok: true, url, title: 'The post', text: 'Open weights were released today.' },
    complete: async messages => {
      prompts.push(messages[1]!.content);
      return answer;
    },
    describe: async () => 'A rocket booster landing on a tower',
    illustrate: async slot => ({
      src: 'https://images.example/1.jpg',
      alt: slot.query,
      license: 'CC0',
    }),
  };
}

const supabase = {} as never;

describe('composeFromPile', () => {
  it('writes a cited, illustrated article from a pasted chat, links and a picture', async () => {
    const d = deps(
      JSON.stringify({
        title: 'Open models are out of the bottle',
        excerpt: 'Why it matters.',
        body: `${BODY} Weights shipped [S1].\n\n[[I1]] The booster comes home.\n\n[[FIND: data centre in orbit | Compute off world]]`,
      })
    );
    const outcome = await composeFromPile(
      supabase,
      'u1',
      [
        {
          kind: 'text',
          text: '[11:24, 15.11.2026] g: a pasted chat\nhttps://example.com/post\nhttps://blocked.example/x',
        },
        { kind: 'image', src: 'https://storage.example/u1/launch.jpg' },
      ],
      d
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const { article } = outcome;
    expect(article.title).toBe('Open models are out of the bottle');
    expect(article.body).toContain(
      '![A rocket booster landing on a tower](https://storage.example/u1/launch.jpg "The booster comes home.")'
    );
    expect(article.body).toContain(
      '![data centre in orbit](https://images.example/1.jpg "Compute off world — CC0")'
    );
    expect(article.body).toMatch(
      /## Sources\n\n- \[S1\] \[The post\]\(https:\/\/example\.com\/post\)$/
    );
    expect(article.failed).toEqual([
      { url: 'https://blocked.example/x', reason: 'the site needs a login' },
    ]);
    expect(article.illustrations).toEqual([]);
    expect(d.prompts[0]).toContain(
      "THE WRITER'S VOICE (style only, not facts):\nShort sentences. No hedging."
    );
  });

  it('says what to do when no model answers, and keeps the failed links', async () => {
    const outcome = await composeFromPile(
      supabase,
      'u1',
      [{ kind: 'text', text: 'some real thoughts about a topic https://blocked.example/y' }],
      deps(null)
    );
    expect(outcome).toEqual({
      ok: false,
      problem:
        'The article could not be written this time. Your material is unchanged: try again in a moment.',
      failed: [{ url: 'https://blocked.example/y', reason: 'the site needs a login' }],
    });
  });
});
