import { strictEqual } from 'node:assert';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

import { startTestInstance } from 'trifid-core/test';

import entityRendererTrifidPlugin from '../index.ts';

import type { ConfigRecord } from 'trifid-core';

const trifidConfigPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'examples',
  'config',
  'trifid.yaml',
);

/**
 * Start the example instance with the entity renderer.
 *
 * @param config Additional configuration of the entity renderer.
 * @param subpath The subpath to serve the instance under.
 * @returns The started instance.
 */
const startInstance = (config: ConfigRecord = {}, subpath?: string) =>
  startTestInstance(
    {
      entityRenderer: {
        module: entityRendererTrifidPlugin,
        config: { followRedirects: true, ...config },
      },
    },
    { subpath, config: { extends: [trifidConfigPath] } },
  );

describe('@zazuko/trifid-entity-renderer', () => {
  describe('basic tests', () => {
    it('should be able to load a rendered entity', async () => {
      await using instance = await startInstance();
      const res = await instance.fetch('/person/amy-farrah-fowler');
      strictEqual(res.status, 200);
      strictEqual(res.body.toLocaleLowerCase().includes('amy'), true);
    });

    it('should be able to load a rendered entity using HTML', async () => {
      await using instance = await startInstance();
      const res = await instance.fetch('/person/amy-farrah-fowler', {
        headers: { accept: 'text/html' },
      });
      strictEqual(res.status, 200);
      strictEqual(res.body.toLocaleLowerCase().includes('<html'), true);
      strictEqual(res.body.toLocaleLowerCase().includes('amy'), true);
    });

    it('should not render non-existant entity', async () => {
      await using instance = await startInstance();
      const res = await instance.fetch('/person/someone-that-does-not-exist');
      strictEqual(res.status, 404);
    });
  });

  describe('enableSchemaUrlRedirect', () => {
    const html = { accept: 'text/html' };

    /**
     * Request the given path without following the redirects.
     *
     * @param enableSchemaUrlRedirect Value of the option.
     * @param path The requested path.
     * @param headers The request headers.
     * @returns The response.
     */
    const request = async (
      enableSchemaUrlRedirect: boolean,
      path: string,
      headers: Record<string, string> = {},
    ) => {
      await using instance = await startInstance({ enableSchemaUrlRedirect });
      return await instance.fetch(path, { headers, redirect: 'manual' });
    };

    describe('enabled', () => {
      it('should not redirect for non-html content', async () => {
        const res = await request(true, '/test/shouldRedirect');
        strictEqual(res.status, 200);
      });

      it('should redirect for html content', async () => {
        const res = await request(true, '/test/shouldRedirect', html);
        strictEqual(res.status, 302);
        strictEqual(res.headers.get('location'), 'http://example.com/');
      });

      it('should not redirect when disableSchemaUrlRedirect=true', async () => {
        const res = await request(true, '/test/shouldRedirect?disableSchemaUrlRedirect=true', html);
        strictEqual(res.status, 200);
      });

      it('should not redirect when x-disable-schema-url-redirect=true', async () => {
        const res = await request(true, '/test/shouldRedirect', {
          ...html,
          'x-disable-schema-url-redirect': 'true',
        });
        strictEqual(res.status, 200);
      });

      it('should not redirect when the value is not an xsd:anyURI', async () => {
        const res = await request(true, '/test/shouldNotRedirect', html);
        strictEqual(res.status, 200);
      });
    });

    describe('disabled', () => {
      it('should not redirect for non-html content', async () => {
        const res = await request(false, '/test/shouldRedirect');
        strictEqual(res.status, 200);
      });

      it('should not redirect for html content', async () => {
        const res = await request(false, '/test/shouldRedirect', html);
        strictEqual(res.status, 200);
      });

      it('should not redirect when disableSchemaUrlRedirect=true', async () => {
        const res = await request(
          false,
          '/test/shouldRedirect?disableSchemaUrlRedirect=true',
          html,
        );
        strictEqual(res.status, 200);
      });

      it('should not redirect when x-disable-schema-url-redirect=true', async () => {
        const res = await request(false, '/test/shouldRedirect', {
          ...html,
          'x-disable-schema-url-redirect': 'true',
        });
        strictEqual(res.status, 200);
      });

      it('should not redirect when the value is not an xsd:anyURI', async () => {
        const res = await request(false, '/test/shouldNotRedirect', html);
        strictEqual(res.status, 200);
      });
    });
  });
});

describe('@zazuko/trifid-entity-renderer served under a subpath', () => {
  const startUnderSubpath = () => startInstance({}, '/SUBPATH');

  it('should render an entity under the subpath', async () => {
    await using instance = await startUnderSubpath();
    const res = await instance.fetch('/SUBPATH/person/amy-farrah-fowler');
    strictEqual(res.status, 200);
    strictEqual(res.body.toLocaleLowerCase().includes('amy'), true);
  });

  it('should not render the entity at the root anymore', async () => {
    await using instance = await startUnderSubpath();
    const res = await instance.fetch('/person/amy-farrah-fowler');
    strictEqual(res.status, 404);
  });

  it('should rewrite the IRIs of the response with the subpath', async () => {
    await using instance = await startUnderSubpath();
    const res = await instance.fetch('/SUBPATH/person/amy-farrah-fowler', {
      headers: { accept: 'text/turtle' },
    });
    strictEqual(res.status, 200);

    // The dataset IRIs are served back under the subpath…
    strictEqual(res.body.includes(`${instance.url}/SUBPATH/person/amy-farrah-fowler`), true);
    // …and never at the root
    strictEqual(res.body.includes(`${instance.url}/person/amy-farrah-fowler`), false);
  });

  it('should render the HTML page with subpath-prefixed assets', async () => {
    await using instance = await startUnderSubpath();
    const res = await instance.fetch('/SUBPATH/person/amy-farrah-fowler', {
      headers: { accept: 'text/html' },
    });
    strictEqual(res.status, 200);
    strictEqual(res.body.includes('href="/SUBPATH/static/core/style.css"'), true);
  });
});
