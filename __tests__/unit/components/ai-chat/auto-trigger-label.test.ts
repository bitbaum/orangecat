import { autoRoutingDescription } from '@/components/ai-chat/ModernChatPanel/components/ModelSelector';

describe('Auto routing description', () => {
  it('keeps the claim neutral while access loads or when no personal key is listed', () => {
    expect(autoRoutingDescription(undefined)).toMatch(/providers available to you/i);
    expect(autoRoutingDescription(null)).toEqual(autoRoutingDescription(undefined));
    expect(autoRoutingDescription({ byokProviders: [] })).toMatch(/each reply/i);
  });

  it('explains the configured routing order for connected providers', () => {
    expect(autoRoutingDescription({ byokProviders: ['google'] })).toMatch(/provider order/i);
  });

  it('describes a Loki key as one available route without promising it will answer', () => {
    const autoOn = {
      provider: 'xai',
      providerName: 'xAI (Grok)',
      model: 'test',
      heldOn: 'loki',
    } as const;
    expect(autoRoutingDescription({ autoOn, byokProviders: [] })).toContain(
      'Can use your approved provider keys in Loki.'
    );
  });
});
