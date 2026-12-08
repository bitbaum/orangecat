import robots from '@/app/robots';

describe('robots.txt share-card rules', () => {
  it('allows /api/og/ for general crawlers and Twitterbot while keeping /api/ disallowed', () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];

    const wildcard = rules.find(r => r.userAgent === '*');
    const twitterbot = rules.find(r => r.userAgent === 'Twitterbot');

    for (const rule of [wildcard, twitterbot]) {
      expect(rule).toBeDefined();
      const allow = Array.isArray(rule?.allow) ? rule.allow : rule?.allow ? [rule.allow] : [];
      const disallow = Array.isArray(rule?.disallow)
        ? rule.disallow
        : rule?.disallow
          ? [rule.disallow]
          : [];
      expect(allow).toContain('/api/og/');
      expect(disallow).toContain('/api/');
      expect(disallow).toContain('/admin/');
      expect(disallow).toContain('/messages/');
    }
  });
});
