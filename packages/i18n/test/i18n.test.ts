import { deepStrictEqual, strictEqual } from 'node:assert';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

import { assertRejection, createPluginArgument, startTestInstance } from 'trifid-core/test';

import trifidPluginFactory from '../index.ts';

import type { FastifyReply, FastifyRequest } from 'fastify';

import type { TrifidPlugin } from 'trifid-core';

const currentDir = dirname(fileURLToPath(import.meta.url));

/**
 * A page that sends the translation of the `test` key.
 */
const testPage: TrifidPlugin = async () => ({
  defaultConfiguration: async () => ({ methods: ['GET'], paths: ['/'] }),
  routeHandler: async () => async (request: FastifyRequest, reply: FastifyReply) => {
    // The i18n plugin stores the translation function in the session
    const t = request.session.get('t') as (key: string) => string;
    reply.send(t('test'));
  },
});

/**
 * Start a Trifid instance with the i18n plugin and the test page.
 *
 * @param defaultLocale The default locale.
 * @returns The started instance.
 */
const startInstance = (defaultLocale: string) =>
  startTestInstance({
    i18n: {
      module: trifidPluginFactory,
      config: {
        locales: ['en', 'fr', 'de'],
        defaultLocale,
        directory: resolve(currentDir, 'support/locales'),
      },
    },
    testPage: { module: testPage },
  });

describe('trifid-plugin-i18n', () => {
  it('should throw if no directory is defined', async () => {
    await assertRejection(
      trifidPluginFactory(createPluginArgument()),
      "The 'directory' configuration field should be a non-empty string.",
    );
  });

  it('should work with EN as default locale', async () => {
    await using instance = await startInstance('en');
    const res = await instance.fetch('/');
    strictEqual(res.status, 200);
    strictEqual(res.body, 'test-en');
  });

  it('should work with DE as default locale (should return EN)', async () => {
    await using instance = await startInstance('de');
    const res = await instance.fetch('/');
    strictEqual(res.status, 200);
    strictEqual(res.body, 'test-en');
  });

  it('should set a cookie in case the language changed', async () => {
    await using instance = await startInstance('en');
    const res = await instance.fetch('/?lang=fr');
    deepStrictEqual(
      res.setCookies.map((cookie) => cookie.split(';')[0]),
      ['i18n=fr'],
    );
    strictEqual(res.status, 200);
    strictEqual(res.body, 'test-fr');
  });

  it('should use the language from the cookie', async () => {
    await using instance = await startInstance('en');
    const res = await instance.fetch('/', { headers: { cookie: 'i18n=fr' } });
    strictEqual(res.status, 200);
    strictEqual(res.body, 'test-fr');
  });

  it('should override cookie value if language is specified in query parameter', async () => {
    await using instance = await startInstance('en');
    const res = await instance.fetch('/?lang=fr', { headers: { cookie: 'i18n=de' } });
    deepStrictEqual(
      res.setCookies.map((cookie) => cookie.split(';')[0]),
      ['i18n=fr'],
    );
    strictEqual(res.status, 200);
    strictEqual(res.body, 'test-fr');
  });

  it('should use the language of the browser', async () => {
    await using instance = await startInstance('en');
    const res = await instance.fetch('/', { headers: { 'accept-language': 'fr-CH, de;q=0.5' } });
    strictEqual(res.body, 'test-fr');
    strictEqual(res.setCookies.length, 0);
  });

  it('should use the default language of `globals.languages` as the default locale', async () => {
    await using instance = await startTestInstance(
      {
        i18n: {
          module: trifidPluginFactory,
          // Without `defaultLocale`, and without writing the missing locale files
          config: { directory: resolve(currentDir, 'support/locales'), updateFiles: false },
        },
        testPage: { module: testPage },
      },
      { config: { globals: { languages: { default: 'de', supported: ['de', 'rm'] } } } },
    );

    strictEqual((await instance.fetch('/')).body, 'test-de');
    // There is no translation in `rm`: the default locale is used instead
    strictEqual((await instance.fetch('/?lang=rm')).body, 'test-de');
  });
});
