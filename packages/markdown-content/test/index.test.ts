import { doesNotMatch, match, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

import { startTestInstance } from 'trifid-core/test';
import markdownContentTrifidPlugin from '../src/index.ts';

import type { ConfigRecord } from 'trifid-core';

const contentEntry = {
  directory: './test/support/content/',
  mountPath: '/content',
};

/**
 * Start an instance with the markdown-content plugin.
 *
 * @param config The plugin configuration.
 * @param subpath The subpath to serve the instance under.
 * @returns The started instance.
 */
const startInstance = (config?: ConfigRecord, subpath?: string) =>
  startTestInstance(
    { markdownContent: { module: markdownContentTrifidPlugin, methods: ['GET'], config } },
    { subpath },
  );

/**
 * Start an instance whose only entry is the test content, with additional entry options.
 *
 * @param entryOptions Options added to the entry.
 * @returns The started instance.
 */
const startWithEntry = (entryOptions: ConfigRecord = {}) =>
  startInstance({ entries: { default: { ...contentEntry, ...entryOptions } } });

/**
 * Start an instance whose only entry is the test content, with the given defaults.
 *
 * @param defaults The defaults of all entries.
 * @returns The started instance.
 */
const startWithDefaults = (defaults: ConfigRecord) =>
  startInstance({ defaults, entries: { default: contentEntry } });

describe('@zazuko/trifid-markdown-content', () => {
  describe('bad configuration', () => {
    it('should not throw if there is no configuration', async () => {
      await using instance = await startInstance();
      strictEqual(typeof instance.url, 'string');
    });
  });

  describe('content with "fr" and "en" defined, no fallback (no "default.md" file)', () => {
    it('should display english content by default', async () => {
      await using instance = await startWithEntry();
      const response = await instance.fetch('/content/test-entry/');

      strictEqual(response.status, 200);
      match(response.body, /This is a test/);
    });

    it('should display the English version when lang=en', async () => {
      await using instance = await startWithEntry();
      const response = await instance.fetch('/content/test-entry/?lang=en');

      strictEqual(response.status, 200);
      match(response.body, /This is a test/);
    });

    it('should display the French version when lang=fr', async () => {
      await using instance = await startWithEntry();
      const response = await instance.fetch('/content/test-entry/?lang=fr');

      strictEqual(response.status, 200);
      match(response.body, /Ceci est un test/);
    });

    it('should display empty content if there is no "default.md" file when we request another language', async () => {
      await using instance = await startWithEntry();
      const response = await instance.fetch('/content/test-entry/?lang=de');

      strictEqual(response.status, 200);
      doesNotMatch(response.body, /This is a test/);
      doesNotMatch(response.body, /Ceci est un test/);
      doesNotMatch(response.body, /Das ist ein Test/);
    });
  });

  describe('content with "fr" and "en" defined, with fallback (a "default.md" file exists)', () => {
    it('should display english content by default', async () => {
      await using instance = await startWithEntry();
      const response = await instance.fetch('/content/test-entry-with-default/');

      strictEqual(response.status, 200);
      match(response.body, /This is a test/);
    });

    it('should display the English version when lang=en', async () => {
      await using instance = await startWithEntry();
      const response = await instance.fetch('/content/test-entry-with-default/?lang=en');

      strictEqual(response.status, 200);
      match(response.body, /This is a test/);
    });

    it('should display the French version when lang=fr', async () => {
      await using instance = await startWithEntry();
      const response = await instance.fetch('/content/test-entry-with-default/?lang=fr');

      strictEqual(response.status, 200);
      match(response.body, /Ceci est un test/);
    });

    it('should display default content (default.md)', async () => {
      await using instance = await startWithEntry();
      const response = await instance.fetch('/content/test-entry-with-default/?lang=de');

      strictEqual(response.status, 200);
      match(response.body, /Das ist ein Test/);
    });
  });

  // The same features, configured on the entry or in the defaults of all entries
  for (const [name, start] of [
    ['features', startWithEntry],
    ['features, using defaults', startWithDefaults],
  ] as const) {
    describe(name, () => {
      it('should use the configured classes', async () => {
        await using instance = await start({ classes: { h1: 'h1-class' } });
        const response = await instance.fetch('/content/test-entry/');

        strictEqual(response.status, 200);
        match(response.body, /h1-class/);
      });

      it('should use the configured idPrefix', async () => {
        await using instance = await start({ idPrefix: 'custom-prefix-' });
        const response = await instance.fetch('/content/test-entry/?lang=en');

        strictEqual(response.status, 200);
        match(response.body, /custom-prefix-title/);
      });

      it('should use the configured template', async () => {
        await using instance = await start({ template: './test/support/custom.hbs' });
        const response = await instance.fetch('/content/test-entry/');

        strictEqual(response.status, 200);
        match(response.body, /This is using custom template/);
      });

      it('should use autoLink', async () => {
        await using instance = await start({ autoLink: true });
        const response = await instance.fetch('/content/test-entry/?lang=en');

        strictEqual(response.status, 200);
        match(response.body, / href="#content-title"/);
      });

      it('should use autoLink and custom idPrefix', async () => {
        await using instance = await start({ autoLink: true, idPrefix: 'custom-prefix-' });
        const response = await instance.fetch('/content/test-entry/?lang=en');

        strictEqual(response.status, 200);
        match(response.body, / href="#custom-prefix-title"/);
      });

      it('should not insert links if autoLink=false', async () => {
        await using instance = await start({ autoLink: false });
        const response = await instance.fetch('/content/test-entry/?lang=en');

        strictEqual(response.status, 200);
        doesNotMatch(response.body, / href="#content-title"/);
      });
    });
  }

  describe('served under a subpath', () => {
    const config = { entries: { default: contentEntry } };

    it('should serve the content under the subpath', async () => {
      await using instance = await startInstance(config, '/SUBPATH');
      const response = await instance.fetch('/SUBPATH/content/test-entry/');

      strictEqual(response.status, 200);
      match(response.body, /This is a test/);
    });

    it('should redirect to the trailing slash under the subpath', async () => {
      await using instance = await startInstance(config, '/SUBPATH');
      const response = await instance.fetch('/SUBPATH/content/test-entry', { redirect: 'manual' });

      strictEqual(response.status, 302);
      strictEqual(response.headers.get('location'), '/SUBPATH/content/test-entry/');
    });

    it('should not serve the content at the root anymore', async () => {
      await using instance = await startInstance(config, '/SUBPATH');
      const response = await instance.fetch('/content/test-entry/');

      strictEqual(response.status, 404);
    });
  });
});
