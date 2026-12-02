import { planArticleMedia } from '@/services/cat/writing-media';
import { callPlatformJson } from '@/services/cat/platform-llm';

vi.mock('@/services/cat/platform-llm', async () => {
  const real = await vi.importActual<typeof import('@/services/cat/platform-llm')>(
    '@/services/cat/platform-llm'
  );
  return { ...real, callPlatformJson: vi.fn() };
});

const supabase = {} as never;
const DATA =
  'Our year.\n\nWe sold 120 boxes in spring, 340 in summer and 95 in winter.\n\nThe end.';

afterEach(() => vi.clearAllMocks());

describe('planArticleMedia', () => {
  it('proposes a chart beside the paragraph that holds the numbers', async () => {
    vi.mocked(callPlatformJson).mockResolvedValue(
      JSON.stringify({
        searchTerms: ['cardboard boxes', 'market stall'],
        prompt: 'A stack of boxes in four seasons',
        chart: {
          kind: 'bar',
          title: 'Boxes sold by season',
          series: [
            {
              name: 'Boxes',
              points: [
                ['Spring', 120],
                ['Summer', 340],
                ['Winter', 95],
              ],
            },
          ],
        },
      })
    );
    const plan = await planArticleMedia(supabase, 'u', { title: 'Boxes', body: DATA });
    expect(plan?.kind).toBe('chart');
    expect(plan?.chart?.series[0].points).toHaveLength(3);
    expect(DATA.slice(0, plan!.at!)).toMatch(/95 in winter\.$/);
    expect(plan?.searchTerms).toEqual(['cardboard boxes', 'market stall']);
  });

  it('drops a chart that draws a number the writer never wrote', async () => {
    vi.mocked(callPlatformJson).mockResolvedValue(
      JSON.stringify({
        searchTerms: ['boxes'],
        prompt: 'Boxes',
        chart: {
          kind: 'bar',
          title: 'Boxes',
          series: [
            {
              name: 'Boxes',
              points: [
                ['Spring', 120],
                ['Autumn', 200],
              ],
            },
          ],
        },
      })
    );
    const plan = await planArticleMedia(supabase, 'u', { body: DATA });
    expect(plan?.chart).toBeNull();
    expect(plan?.kind).toBe('illustration');
  });

  it('asks for no chart where the text has no figures, and is null when the model is down', async () => {
    vi.mocked(callPlatformJson).mockResolvedValue(
      JSON.stringify({ searchTerms: ['river'], prompt: 'A quiet river' })
    );
    const plan = await planArticleMedia(supabase, 'u', { body: 'A river.\n\nIt was quiet.' });
    expect(plan).toMatchObject({ kind: 'illustration', chart: null, prompt: 'A quiet river' });
    expect(vi.mocked(callPlatformJson).mock.calls[0][0]).not.toMatch(/"chart"/);

    vi.mocked(callPlatformJson).mockResolvedValue(null);
    expect(await planArticleMedia(supabase, 'u', { body: DATA })).toBeNull();
  });
});
