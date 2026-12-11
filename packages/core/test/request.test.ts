import { after, before, describe, it } from 'node:test';
import { strictEqual } from 'node:assert';

import { getRequestSignal, getRequestUrl } from '../index.ts';
import { startTestInstance } from '../lib/testing/index.ts';
import type { TestInstance } from '../lib/testing/index.ts';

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
  let instance: TestInstance;

  before(async () => {
    instance = await startTestInstance({
      url: { module: urlPlugin, paths: ['/path'], methods: ['GET'] },
    });
  });

  after(async () => {
    await instance.close();
  });

  /**
   * Get the URL of a request, as the plugin sees it. The server trusts the
   * proxies, as by default.
   *
   * @param host The `Host` header.
   * @param headers Additional headers.
   * @returns The URL computed by `getRequestUrl`.
   */
  const requestUrl = async (host: string, headers: Record<string, string> = {}) => {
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
      await requestUrl('internal:3000', {
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'example.com',
      }),
      'https://example.com/path?a=1&b=2',
    );
  });

  it('should accept the forwarded protocol whatever its case', async () => {
    strictEqual(
      await requestUrl('example.com', { 'x-forwarded-proto': 'HTTPS' }),
      'https://example.com/path?a=1&b=2',
    );
  });

  it('should ignore a forwarded protocol that is not `http` or `https`', async () => {
    for (const protocol of ['javascript', 'javascript:alert(1)//', 'file', 'data']) {
      strictEqual(
        await requestUrl('example.com', { 'x-forwarded-proto': protocol }),
        'http://example.com/path?a=1&b=2',
      );
    }
  });

  it('should ignore a forwarded host that is not a host, and use the Host header', async () => {
    for (const forwardedHost of [
      'x//evil.com',
      'evil.com/x',
      'x%0aalert(document.domain)',
      'user@evil.com',
      'evil.com:99999',
      'evil.com:port',
      '[::1',
      'a b',
      'evil.com\\x',
    ]) {
      strictEqual(
        await requestUrl('example.com', { 'x-forwarded-host': forwardedHost }),
        'http://example.com/path?a=1&b=2',
        forwardedHost,
      );
    }
  });

  it('should use the address of the server when no host is valid', async () => {
    await using listening = await startTestInstance(
      { url: { module: urlPlugin, paths: ['/path'], methods: ['GET'] } },
      { config: { server: { listener: { host: '127.0.0.1' } } } },
    );
    const { port } = new URL(listening.url);
    for (const host of ['x//evil.com', 'evil.com/']) {
      const response = await listening.fetch('/path?a=1', { host });
      strictEqual(response.body, `http://127.0.0.1:${port}/path?a=1`, host);
    }

    const forwarded = await listening.fetch('/path?a=1', {
      host: 'x//evil.com',
      headers: { 'x-forwarded-host': 'y//evil.com', 'x-forwarded-proto': 'javascript' },
    });
    strictEqual(forwarded.body, `http://127.0.0.1:${port}/path?a=1`);
  });

  it('should use `localhost` when no host is valid and the socket has no address', async () => {
    // A request injected in the server has no real socket
    strictEqual(
      await requestUrl('x//evil.com', { 'x-forwarded-host': 'y//evil.com' }),
      'http://localhost/path?a=1&b=2',
    );
  });

  it('should accept DNS names, IPv4 and IPv6 addresses, with a port', async () => {
    for (const host of [
      'example.com',
      'sub.example.com:443',
      'my_service:8080',
      'localhost.',
      '192.168.1.1:3000',
      '[2001:db8::1]',
      '[::ffff:127.0.0.1]:8080',
    ]) {
      strictEqual(
        await requestUrl('fallback.example', { 'x-forwarded-host': host }),
        `http://${host}/path?a=1&b=2`,
      );
    }
  });
});

describe('getRequestSignal', () => {
  it('should not abort the signal of a request that was answered', async () => {
    const signals: AbortSignal[] = [];
    const plugin: TrifidPlugin = async () => ({
      routeHandler: async () => async (request, reply) => {
        signals.push(getRequestSignal(request));
        reply.send('ok');
      },
    });
    await using instance = await startTestInstance({
      signal: { module: plugin, paths: ['/signal'], methods: ['GET', 'POST'] },
    });

    await instance.fetch('/signal');
    await instance.fetch('/signal', { method: 'POST', body: new URLSearchParams({ a: 'b' }) });
    strictEqual(signals.length, 2);
    strictEqual(
      signals.some((signal) => signal.aborted),
      false,
    );
  });

  it('should give a signal that never aborts for a request that is not tracked', () => {
    const signal = getRequestSignal({} as Parameters<typeof getRequestSignal>[0]);
    strictEqual(signal.aborted, false);
  });
});
