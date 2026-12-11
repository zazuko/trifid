import { describe, it } from 'node:test';
import { strictEqual, ok } from 'node:assert';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizeSubpath, joinSubpath, sparqlGetRewriteConfiguration } from '../index.ts';
import { fetchText, startTestInstance } from '../lib/testing/index.ts';

import staticPlugin from '../plugins/static.ts';
import healthPlugin from '../plugins/health.ts';

const currentDir = dirname(fileURLToPath(import.meta.url));

/**
 * Start a Trifid instance, optionally served under a subpath.
 *
 * @param subpath The subpath to serve the instance under.
 * @returns The started instance.
 */
const startInstance = (subpath?: string) =>
  startTestInstance(
    {
      health: { module: healthPlugin },
      static: { module: staticPlugin, config: { directory: `${currentDir}/support/` } },
    },
    { subpath },
  );

describe('subpath', () => {
  describe('normalizeSubpath', () => {
    it('should default to the root path', () => {
      strictEqual(normalizeSubpath(undefined), '/');
      strictEqual(normalizeSubpath(''), '/');
      strictEqual(normalizeSubpath('/'), '/');
    });

    it('should add the leading and trailing slashes', () => {
      strictEqual(normalizeSubpath('SUBPATH'), '/SUBPATH/');
      strictEqual(normalizeSubpath('/SUBPATH'), '/SUBPATH/');
      strictEqual(normalizeSubpath('/SUBPATH/'), '/SUBPATH/');
    });

    it('should collapse duplicate slashes and trim the value', () => {
      strictEqual(normalizeSubpath('//a//b//'), '/a/b/');
      strictEqual(normalizeSubpath('  /x  '), '/x/');
    });

    it('should ignore values that are not strings', () => {
      strictEqual(normalizeSubpath(42), '/');
      strictEqual(normalizeSubpath(null), '/');
    });
  });

  describe('joinSubpath', () => {
    it('should leave paths untouched for the default subpath', () => {
      strictEqual(joinSubpath('/', '/sparql'), '/sparql');
      strictEqual(joinSubpath('/', '/*'), '/*');
    });

    it('should prefix paths with the subpath', () => {
      strictEqual(joinSubpath('/SUBPATH/', '/sparql'), '/SUBPATH/sparql');
      strictEqual(joinSubpath('/SUBPATH/', '/sparql/'), '/SUBPATH/sparql/');
      strictEqual(joinSubpath('/SUBPATH/', '/*'), '/SUBPATH/*');
      strictEqual(joinSubpath('/SUBPATH/', '/'), '/SUBPATH/');
    });
  });

  describe('without a configured subpath', () => {
    it('should serve routes at the root', async () => {
      await using instance = await startInstance();
      const response = await instance.fetch('/healthz');

      strictEqual(response.status, 200);
    });

    it('should serve static files at the root', async () => {
      await using instance = await startInstance();
      const response = await instance.fetch('/test.txt');

      strictEqual(response.status, 200);
      strictEqual(response.body.trim(), 'some text');
    });

    it('should render templates with root-relative assets', async () => {
      await using instance = await startInstance();
      const response = await instance.fetch('/not-found', { headers: { accept: 'text/html' } });

      ok(response.body.includes('href="/static/core/style.css"'));
    });
  });

  describe('with a configured subpath', () => {
    it('should serve routes under the subpath', async () => {
      await using instance = await startInstance('/SUBPATH');
      const response = await instance.fetch('/SUBPATH/healthz');

      strictEqual(response.status, 200);
    });

    it('should not serve routes at the root anymore', async () => {
      await using instance = await startInstance('/SUBPATH');
      const response = await instance.fetch('/healthz');

      strictEqual(response.status, 404);
    });

    it('should serve static files under the subpath', async () => {
      await using instance = await startInstance('/SUBPATH');
      const response = await instance.fetch('/SUBPATH/test.txt');

      strictEqual(response.status, 200);
      strictEqual(response.body.trim(), 'some text');
    });

    it('should render templates with subpath-prefixed assets', async () => {
      await using instance = await startInstance('/SUBPATH');
      const response = await instance.fetch('/SUBPATH/not-found', {
        headers: { accept: 'text/html' },
      });

      ok(response.body.includes('href="/SUBPATH/static/core/style.css"'));
      ok(!response.body.includes('href="/static/core/style.css"'));
    });

    it('should serve the fonts imported by the core stylesheet under the subpath', async () => {
      await using instance = await startInstance('/SUBPATH');
      const style = await instance.fetch('/SUBPATH/static/core/style.css');
      const imports = [...style.body.matchAll(/@import url\('([^']+)'\)/g)].map(
        ([, path]) => new URL(path as string, style.url).href,
      );

      ok(imports.length > 0, 'the stylesheet should import the fonts');
      for (const importUrl of imports) {
        ok(importUrl.includes('/SUBPATH/'), `${importUrl} should be under the subpath`);
        const response = await fetchText(importUrl);
        strictEqual(response.status, 200, `${importUrl} should be served`);
      }
    });

    it('should redirect the subpath without its trailing slash to the subpath', async () => {
      await using instance = await startInstance('/a/SUBPATH');

      const response = await instance.fetch('/a/SUBPATH?x=1&y=2', { redirect: 'manual' });
      strictEqual(response.status, 302);
      strictEqual(response.headers.get('location'), './SUBPATH/?x=1&y=2');
      strictEqual(
        new URL(response.headers.get('location') ?? '', `${instance.url}/a/SUBPATH?x=1&y=2`).href,
        `${instance.url}/a/SUBPATH/?x=1&y=2`,
      );

      const head = await instance.fetch('/a/SUBPATH', { method: 'HEAD', redirect: 'manual' });
      strictEqual(head.status, 302);
      strictEqual(head.headers.get('location'), './SUBPATH/');

      const post = await instance.fetch('/a/SUBPATH', { method: 'POST', redirect: 'manual' });
      strictEqual(post.status, 404);
      strictEqual((await instance.fetch('/a/SUBPATHX', { redirect: 'manual' })).status, 404);
    });

    it('should accept a subpath configured without slashes', async () => {
      await using instance = await startInstance('SUBPATH');
      const response = await instance.fetch('/SUBPATH/healthz');

      strictEqual(response.status, 200);
    });
  });

  describe('IRI rewriting', () => {
    const datasetBaseUrl = 'http://example.org/';

    it('should map a request to the dataset IRI without a subpath', () => {
      const { replaceIri, iriOrigin } = sparqlGetRewriteConfiguration(true, datasetBaseUrl);
      const requested = 'https://example.com/path/resource';

      strictEqual(replaceIri(requested), 'http://example.org/path/resource');
      strictEqual(iriOrigin(requested), 'https://example.com/');
    });

    it('should strip the subpath when mapping a request to the dataset IRI', () => {
      const { replaceIri } = sparqlGetRewriteConfiguration(true, datasetBaseUrl, '/SUBPATH/');

      strictEqual(
        replaceIri('https://example.com/SUBPATH/path/resource'),
        'http://example.org/path/resource',
      );
    });

    it('should rewrite the responses back to the subpath', () => {
      const { iriOrigin } = sparqlGetRewriteConfiguration(true, datasetBaseUrl, '/SUBPATH/');

      // This is the replacement used to rewrite dataset IRIs in the responses
      strictEqual(
        iriOrigin('https://example.com/SUBPATH/path/resource'),
        'https://example.com/SUBPATH/',
      );
    });
  });
});
