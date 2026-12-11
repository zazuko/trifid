import { deepStrictEqual, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

import { startFakeSparqlEndpoint, startTestInstance } from 'trifid-core/test';

import entityRendererTrifidPlugin from '../index.ts';
import { pickRenderingOptions, RENDERING_OPTIONS_COOKIE } from '../lib/renderingOptions.ts';

import type { FakeSparqlRequest, FakeSparqlResponse } from 'trifid-core/test';

describe('pickRenderingOptions', () => {
  it('should keep the boolean options with `true` or `false`, and a number for `maxLevel`', () => {
    deepStrictEqual(
      pickRenderingOptions({
        technicalCues: 'false',
        compactMode: 'true',
        simplifiedMode: 'true',
        embedBlankNodes: 'false',
        embedNamedNodes: 'true',
        embedLists: 'false',
        debug: 'true',
        showNamedGraphs: 'false',
        maxLevel: '2',
      }),
      {
        technicalCues: 'false',
        compactMode: 'true',
        simplifiedMode: 'true',
        embedBlankNodes: 'false',
        embedNamedNodes: 'true',
        embedLists: 'false',
        debug: 'true',
        showNamedGraphs: 'false',
        maxLevel: '2',
      },
    );
  });

  it('should drop the invalid values and the other parameters', () => {
    deepStrictEqual(
      pickRenderingOptions({
        debug: 'yes',
        technicalCues: ['true', 'false'],
        maxLevel: '-1',
        compactMode: '',
        format: 'ttl',
        lang: 'fr',
        highlightLanguage: 'de',
      }),
      {},
    );
    deepStrictEqual(pickRenderingOptions({ maxLevel: '1000' }), {});
  });
});

const amy = '<http://example.org/amy> <http://schema.org/name> "Amy" .';

/**
 * Answer the queries of the entity renderer: Amy exists, and has a name.
 *
 * @param request The request of the entity renderer.
 * @returns The answer.
 */
const answer = (request: FakeSparqlRequest): FakeSparqlResponse => {
  if (request.query.startsWith('ASK')) {
    return {
      contentType: 'application/sparql-results+json',
      body: JSON.stringify({ head: {}, boolean: true }),
    };
  }
  if (request.query.includes('SELECT')) {
    return {
      contentType: 'application/sparql-results+json',
      body: JSON.stringify({ head: { vars: [] }, results: { bindings: [] } }),
    };
  }
  return { contentType: 'application/n-triples', body: amy };
};

/**
 * Start an instance with the entity renderer.
 *
 * @param config The configuration of the entity renderer.
 * @returns The instance, and a function to get the page of Amy.
 */
const start = async (config: Record<string, unknown> = {}) => {
  const endpoint = await startFakeSparqlEndpoint(answer);
  const instance = await startTestInstance(
    { entityRenderer: { module: entityRendererTrifidPlugin, config } },
    { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
  );

  /**
   * Get the page of Amy.
   *
   * @param query The query string.
   * @param cookie The cookie header to send.
   * @returns The response.
   */
  const page = (query = '', cookie?: string) =>
    instance.fetch(`/amy${query}`, {
      host: 'example.org',
      headers: { accept: 'text/html', ...(cookie ? { cookie } : {}) },
    });

  return {
    page,
    [Symbol.asyncDispose]: async () => {
      await instance.close();
      await endpoint.close();
    },
  };
};

/**
 * Get the rendering options stored by a response.
 *
 * @param setCookies The `Set-Cookie` headers of the response.
 * @returns The stored options, or `undefined` without a cookie.
 */
const storedOptions = (setCookies: string[]) => {
  const cookie = setCookies.find((value) => value.startsWith(`${RENDERING_OPTIONS_COOKIE}=`));
  if (!cookie) {
    return undefined;
  }
  const value = decodeURIComponent(cookie.split(';')[0]?.split('=').slice(1).join('=') ?? '');
  return Object.fromEntries(new URLSearchParams(value));
};

/**
 * Build the cookie header that stores the given rendering options.
 *
 * @param options The rendering options.
 * @returns The cookie header.
 */
const cookieWith = (options: Record<string, string>) =>
  `${RENDERING_OPTIONS_COOKIE}=${encodeURIComponent(new URLSearchParams(options).toString())}`;

const hasDebugTable = (body: string) => body.includes('<table class="debug">');

describe('persistRenderingOptions', () => {
  it('should not remember anything by default', async () => {
    await using instance = await start();

    const res = await instance.page('?debug=true');
    strictEqual(hasDebugTable(res.body), true);
    strictEqual(storedOptions(res.setCookies), undefined);
    strictEqual(res.headers.get('vary')?.includes('Cookie') ?? false, false);

    // A cookie is ignored
    strictEqual(
      hasDebugTable((await instance.page('', cookieWith({ debug: 'true' }))).body),
      false,
    );
  });

  describe('enabled', () => {
    const config = { persistRenderingOptions: true };

    it('should remember the rendering options of the query string', async () => {
      await using instance = await start(config);

      const res = await instance.page('?debug=true&maxLevel=2&format=html&lang=fr');
      strictEqual(hasDebugTable(res.body), true);
      deepStrictEqual(storedOptions(res.setCookies), { debug: 'true', maxLevel: '2' });
      const cookie = res.setCookies.find((value) =>
        value.startsWith(`${RENDERING_OPTIONS_COOKIE}=`),
      );
      strictEqual(/; HttpOnly/i.test(cookie ?? ''), true);
      strictEqual(/; SameSite=Lax/i.test(cookie ?? ''), true);
      strictEqual(/; Path=\//.test(cookie ?? ''), true);
    });

    it('should apply the remembered options to the next pages', async () => {
      await using instance = await start(config);

      const res = await instance.page('', cookieWith({ debug: 'true' }));
      strictEqual(hasDebugTable(res.body), true);
      // Nothing new to remember
      strictEqual(storedOptions(res.setCookies), undefined);
    });

    it('should prefer the query string to the remembered options, and remember it', async () => {
      await using instance = await start(config);

      const res = await instance.page(
        '?debug=false&technicalCues=false',
        cookieWith({ debug: 'true', maxLevel: '1' }),
      );
      strictEqual(hasDebugTable(res.body), false);
      deepStrictEqual(storedOptions(res.setCookies), {
        debug: 'false',
        maxLevel: '1',
        technicalCues: 'false',
      });
    });

    it('should prefer the remembered options to the configured ones', async () => {
      await using instance = await start({ ...config, debug: true });

      strictEqual(hasDebugTable((await instance.page()).body), true);
      strictEqual(
        hasDebugTable((await instance.page('', cookieWith({ debug: 'false' }))).body),
        false,
      );
    });

    it('should ignore the invalid values', async () => {
      await using instance = await start(config);

      const res = await instance.page('?debug=maybe', `${RENDERING_OPTIONS_COOKIE}=debug%3Dmaybe`);
      strictEqual(hasDebugTable(res.body), false);
      strictEqual(storedOptions(res.setCookies), undefined);
    });

    describe('resetRenderingOptions', () => {
      /**
       * Tell whether a response removes the cookie of the rendering options.
       *
       * @param setCookies The `Set-Cookie` headers of the response.
       * @returns Whether the cookie is removed.
       */
      const clearsCookie = (setCookies: string[]) =>
        setCookies.some(
          (value) =>
            value.startsWith(`${RENDERING_OPTIONS_COOKIE}=;`) &&
            /Expires=Thu, 01 Jan 1970|Max-Age=0/i.test(value) &&
            /Path=\//.test(value),
        );

      for (const query of ['?resetRenderingOptions', '?resetRenderingOptions=true']) {
        it(`should forget the remembered options with \`${query}\``, async () => {
          await using instance = await start(config);

          const res = await instance.page(query, cookieWith({ debug: 'true' }));
          strictEqual(hasDebugTable(res.body), false);
          strictEqual(clearsCookie(res.setCookies), true);
        });
      }

      it('should only remember the options given with it', async () => {
        await using instance = await start(config);

        const res = await instance.page(
          '?resetRenderingOptions&technicalCues=false',
          cookieWith({ debug: 'true', maxLevel: '1' }),
        );
        strictEqual(hasDebugTable(res.body), false);
        deepStrictEqual(storedOptions(res.setCookies), { technicalCues: 'false' });
      });

      it('should not set a cookie when there is none to remove', async () => {
        await using instance = await start(config);

        const res = await instance.page('?resetRenderingOptions');
        strictEqual(res.setCookies.length, 0);
      });

      it('should keep the remembered options with another value', async () => {
        await using instance = await start(config);

        const res = await instance.page(
          '?resetRenderingOptions=false',
          cookieWith({ debug: 'true' }),
        );
        strictEqual(hasDebugTable(res.body), true);
        strictEqual(clearsCookie(res.setCookies), false);
      });
    });

    it('should tell caches that the pages depend on the cookie', async () => {
      await using instance = await start(config);

      const vary = (await instance.page()).headers.get('vary') ?? '';
      strictEqual(
        vary
          .split(',')
          .map((value) => value.trim())
          .includes('Cookie'),
        true,
      );
    });
  });
});
