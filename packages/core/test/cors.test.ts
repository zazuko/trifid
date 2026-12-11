import { describe, it } from 'node:test';
import { deepStrictEqual, strictEqual, throws } from 'node:assert';

import { getCorsOptions } from '../lib/cors.ts';
import { assertRejection, startTestInstance } from '../lib/testing/index.ts';

import type { TrifidCorsConfig } from '../types/index.ts';

/**
 * Start an instance with the given `server.cors` configuration.
 *
 * @param cors The `server.cors` configuration.
 * @returns The started instance.
 */
const start = (cors?: boolean | TrifidCorsConfig) =>
  startTestInstance({}, { config: { server: cors === undefined ? {} : { cors } } });

describe('CORS', () => {
  describe('getCorsOptions', () => {
    it('should allow any origin without credentials by default', () => {
      deepStrictEqual(getCorsOptions(undefined), { origin: '*', credentials: false });
      deepStrictEqual(getCorsOptions(true), { origin: '*', credentials: false });
      deepStrictEqual(getCorsOptions({}), { origin: '*', credentials: false });
      deepStrictEqual(getCorsOptions({ origins: [] }), { origin: '*', credentials: false });
      deepStrictEqual(getCorsOptions({ origins: '*' }), { origin: '*', credentials: false });
    });

    it('should disable CORS with `false`', () => {
      strictEqual(getCorsOptions(false), false);
    });

    it('should normalize the origins', () => {
      deepStrictEqual(
        getCorsOptions({
          origins: ['https://Example.com/', 'http://localhost:3000', 'https://example.com'],
        }),
        { origin: ['https://example.com', 'http://localhost:3000'], credentials: false },
      );
    });

    it('should read several origins from a string', () => {
      deepStrictEqual(
        getCorsOptions({ origins: 'https://a.example, https://b.example', credentials: true }),
        { origin: ['https://a.example', 'https://b.example'], credentials: true },
      );
    });

    it('should reject an origin that is not one', () => {
      for (const origin of ['example.com', 'https://example.com/path', 'not a url', 'data:,x']) {
        throws(() => getCorsOptions({ origins: [origin] }), /is not a valid origin/);
      }
    });

    it('should reject credentials without a list of origins', () => {
      throws(() => getCorsOptions({ credentials: true }), /needs a list of allowed origins/);
      throws(
        () => getCorsOptions({ credentials: true, origins: [] }),
        /needs a list of allowed origins/,
      );
      throws(
        () => getCorsOptions({ credentials: true, origins: ['*', 'https://example.com'] }),
        /needs a list of allowed origins/,
      );
    });
  });

  describe('server', () => {
    it('should allow any origin, without credentials, by default', async () => {
      await using instance = await start();
      const response = await instance.fetch('/healthz', {
        headers: { origin: 'https://evil.example' },
      });
      strictEqual(response.headers.get('access-control-allow-origin'), '*');
      strictEqual(response.headers.get('access-control-allow-credentials'), null);
    });

    it('should answer preflight requests from any origin by default', async () => {
      await using instance = await start();
      const response = await instance.fetch('/healthz', {
        method: 'OPTIONS',
        headers: {
          origin: 'https://evil.example',
          'access-control-request-method': 'POST',
        },
      });
      strictEqual(response.status, 204);
      strictEqual(response.headers.get('access-control-allow-origin'), '*');
      strictEqual(response.headers.get('access-control-allow-credentials'), null);
    });

    it('should send no CORS header when CORS is disabled', async () => {
      await using instance = await start(false);
      const response = await instance.fetch('/healthz', {
        headers: { origin: 'https://example.com' },
      });
      strictEqual(response.status, 200);
      strictEqual(response.headers.get('access-control-allow-origin'), null);
    });

    it('should allow only the configured origins, with credentials', async () => {
      await using instance = await start({
        origins: ['https://app.example'],
        credentials: true,
      });

      const allowed = await instance.fetch('/healthz', {
        headers: { origin: 'https://app.example' },
      });
      strictEqual(allowed.headers.get('access-control-allow-origin'), 'https://app.example');
      strictEqual(allowed.headers.get('access-control-allow-credentials'), 'true');
      strictEqual(allowed.headers.get('vary'), 'Origin');

      const other = await instance.fetch('/healthz', {
        headers: { origin: 'https://evil.example' },
      });
      strictEqual(other.headers.get('access-control-allow-origin'), null);
    });

    it('should not start with credentials and no list of origins', async () => {
      await assertRejection(start({ credentials: true }), /needs a list of allowed origins/);
    });

    it('should not start with an unknown option', async () => {
      await assertRejection(
        start({ origin: 'https://example.com' } as TrifidCorsConfig),
        /must NOT have additional properties/,
      );
    });
  });
});
