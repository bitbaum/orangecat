import { OrangeCatClient } from '../../../packages/sdk/src';

describe('sdk: projects.update', () => {
  it('sends a PATCH with only the changes', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { id: 'p1', changed: true, changed_fields: ['title'] },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
    );
    const client = new OrangeCatClient({
      apiKey: 'ock_test',
      fetch: fetchImpl as unknown as typeof fetch,
    });
    const project = await client.projects.update('p1', { title: 'New' });
    expect(project.changed_fields).toEqual(['title']);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toMatch(/\/api\/v1\/projects\/p1$/);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({ title: 'New' });
  });
});
