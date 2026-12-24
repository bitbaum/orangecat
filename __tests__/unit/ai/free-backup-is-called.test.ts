import { callableModel, isModelFree } from '@/config/ai-models';
import { OpenRouterService } from '@/services/ai/openrouter';

// Live, 2026-12-24: the pool found new free models and this app refused each
// one as "Unknown model" before a request was made.
describe('a free model the registry has never heard of', () => {
  const found = 'some-lab/new-model-9:free';

  afterEach(() => vi.unstubAllGlobals());

  it('is called, and costs nothing', async () => {
    const fetched = vi.fn(async () =>
      Response.json({
        model: found,
        choices: [{ message: { content: 'Hello' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      })
    );
    vi.stubGlobal('fetch', fetched);
    const answer = await new OpenRouterService('k').chatCompletion({
      model: found,
      messages: [{ role: 'user', content: 'Hi' }],
    });
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(answer).toMatchObject({ content: 'Hello', isFreeModel: true, costBtc: 0 });
  });

  it('and an unknown model that is not free is still refused', async () => {
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    expect(callableModel('some-lab/new-model-9')).toBeUndefined();
    expect(isModelFree('some-lab/new-model-9')).toBe(false);
    await expect(
      new OpenRouterService('k').chatCompletion({ model: 'some-lab/new-model-9', messages: [] })
    ).rejects.toThrow('Unknown model');
    expect(fetched).not.toHaveBeenCalled();
  });
});
