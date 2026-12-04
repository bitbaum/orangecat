/**
 * The composer names who ANSWERED, not the key that is configured. With an xAI
 * key kept on Loki and a Groq fallback answering, it used to read
 * "Auto · your xAI (Grok) key" over a reply Groq had written.
 */
import { autoTriggerLabel } from '@/components/ai-chat/ModernChatPanel/components/ModelSelector';

const XAI = { provider: 'xai', providerName: 'xAI (Grok)' };

describe('autoTriggerLabel', () => {
  it('is the free pool with no key', () => {
    expect(autoTriggerLabel(undefined, { provider: 'groq' })).toBe('Auto (Best Free)');
  });

  it('names the key before any reply, and while the key answers', () => {
    expect(autoTriggerLabel(XAI, null)).toBe('Auto · your xAI (Grok) key');
    expect(autoTriggerLabel(XAI, { provider: 'xai', model: 'grok-4' })).toBe(
      'Auto · your xAI (Grok) key'
    );
  });

  it('names the provider that actually answered after a fallback, never the key', () => {
    const label = autoTriggerLabel(XAI, { provider: 'groq', model: 'llama-3.3-70b-versatile' });
    expect(label).toContain('answered on Groq');
    expect(label).not.toContain('your xAI');
  });
});
