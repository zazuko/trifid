import { describe, it } from 'node:test';
import { strictEqual } from 'node:assert';

import { getRequestUrl } from '../index.ts';
import { startTestInstance } from '../lib/testing/index.ts';

import type { TrifidPlugin } from '../types/index.ts';

/**
 * A plugin that answers with the URL of the request.
 */
const urlPlugin: TrifidPlugin = async () => ({
  routeHandler: async () => async (request, reply) => {
    reply.send(getRequestUrl(request));
  },
});

describe('getRequestUrl', () => {
  /**
   * Get the URL of a request, as the plugin sees it.
   *
   * @param host The `Host` header.
   * @param options The server options.
   * @param headers Additional headers.
   * @returns The URL computed by `getRequestUrl`.
   */
  const requestUrl = async (
    host: string,
    options: Record<string, unknown> = {},
    headers: Record<string, string> = {},
  ) => {
    await using instance = await startTestInstance(
      { url: { module: urlPlugin, paths: ['/path'], methods: ['GET'] } },
      { config: { server: { options } } },
    );
    const response = await instance.server.inject({
      url: '/path?a=1&b=2',
      headers: { host, ...headers },
    });
    return response.body;
  };

  it('should include the port of the Host header', async () => {
    strictEqual(await requestUrl('example.com:8080'), 'http://example.com:8080/path?a=1&b=2');
  });

  it('should not add a port when the Host header has none', async () => {
    strictEqual(await requestUrl('example.com'), 'http://example.com/path?a=1&b=2');
  });

  it('should support IPv6 hosts', async () => {
    strictEqual(await requestUrl('[::1]:3000'), 'http://[::1]:3000/path?a=1&b=2');
  });

  it('should use the forwarded protocol and host behind a trusted proxy', async () => {
    strictEqual(
      await requestUrl(
        'internal:3000',
        { trustProxy: true },
        { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'example.com' },
      ),
      'https://example.com/path?a=1&b=2',
    );
  });
});
