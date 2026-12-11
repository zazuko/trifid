import { describe, it } from 'node:test';
import { deepStrictEqual, strictEqual, match, throws } from 'node:assert';

import { startTestInstance } from '../../lib/testing/index.ts';
import { parseLanguages } from '../../plugins/locals.ts';

import type { ConfigRecord, TrifidPlugin } from '../../types/index.ts';

/**
 * A plugin that sends the language values of the session, and a translation
 * of the `key` query parameter.
 */
const sessionPlugin: TrifidPlugin = async () => ({
  routeHandler: async () => async (request, reply) => {
    const t = request.session.get('t') as (key: string) => string;
    reply.send({
      defaultLanguage: request.session.get('defaultLanguage'),
      currentLanguage: request.session.get('currentLanguage'),
      languageSource: request.session.get('languageSource'),
      translation: t((request.query as { key?: string }).key ?? ''),
    });
    return reply;
  },
});

/**
 * A plugin that sends an HTML page.
 */
const pagePlugin: TrifidPlugin = async () => ({
  routeHandler: async () => async (_request, reply) => {
    reply.type('text/html').send('<p>Page</p>');
    return reply;
  },
});

/**
 * Start an instance with the session plugin on `/session`, and the page plugin
 * on `/page`.
 *
 * @param languages The `globals.languages` configuration.
 * @returns The started instance.
 */
const startWithSession = (languages?: ConfigRecord) =>
  startTestInstance(
    {
      session: { module: sessionPlugin, paths: ['/session'], methods: ['GET'] },
      page: { module: pagePlugin, paths: ['/page'], methods: ['GET'] },
    },
    languages ? { config: { globals: { languages } } } : {},
  );

/**
 * Get the language of a request to `/session`, and where it comes from.
 *
 * @param instance The instance.
 * @param instance.fetch Send a request to the instance.
 * @param path The path and query string.
 * @param headers The headers of the request.
 * @returns The language, and its source.
 */
const languageOf = async (
  instance: Awaited<ReturnType<typeof startWithSession>>,
  path: string,
  headers: Record<string, string> = {},
) => {
  const { currentLanguage, languageSource } = (await instance.fetch(path, { headers })).json<{
    currentLanguage: string;
    languageSource: string;
  }>();
  return [currentLanguage, languageSource];
};

const oneMonthSeconds = 60 * 60 * 24 * 30;

// The `locals` plugin is one of the default plugins, so it is loaded in every instance
describe('locals plugin', () => {
  it('should remember a supported language from the `lang` query parameter for a month', async () => {
    await using instance = await startTestInstance();
    const response = await instance.fetch('/healthz?lang=fr');

    const [cookie = '', ...otherCookies] = response.setCookies;
    strictEqual(otherCookies.length, 0);
    match(cookie, /^i18n=fr;/);
    match(cookie, new RegExp(`Max-Age=${oneMonthSeconds}(;|$)`));
    match(cookie, /Path=\//);
  });

  it('should ignore an unsupported language', async () => {
    await using instance = await startTestInstance();
    const response = await instance.fetch('/healthz?lang=xx');

    strictEqual(response.setCookies.length, 0);
  });

  it('should use English by default', async () => {
    await using instance = await startWithSession();
    const response = await instance.fetch('/session');

    deepStrictEqual(response.json(), {
      defaultLanguage: 'en',
      currentLanguage: 'en',
      languageSource: 'default',
      translation: '',
    });
  });

  it('should use the language of the cookie', async () => {
    await using instance = await startWithSession();
    const response = await instance.fetch('/session', { headers: { cookie: 'i18n=de' } });

    strictEqual(response.json<{ currentLanguage: string }>().currentLanguage, 'de');
    strictEqual(response.setCookies.length, 0);
  });

  it('should prefer the language of the `lang` query parameter to the cookie', async () => {
    await using instance = await startWithSession();
    const response = await instance.fetch('/session?lang=it', { headers: { cookie: 'i18n=de' } });

    strictEqual(response.json<{ currentLanguage: string }>().currentLanguage, 'it');
  });

  it('should give a translation function that drops the namespace of the key', async () => {
    await using instance = await startWithSession();

    strictEqual(
      (await instance.fetch('/session?key=ns:some.key')).json<{ translation: string }>()
        .translation,
      'some.key',
    );
    strictEqual(
      (await instance.fetch('/session?key=plain')).json<{ translation: string }>().translation,
      'plain',
    );
  });

  it('should match the `lang` query parameter and the cookie whatever their case', async () => {
    await using instance = await startWithSession();

    deepStrictEqual(await languageOf(instance, '/session?lang=FR'), ['fr', 'query']);
    deepStrictEqual(await languageOf(instance, '/session', { cookie: 'i18n=DE' }), [
      'de',
      'cookie',
    ]);
  });

  it('should ignore a cookie with an unsupported language', async () => {
    await using instance = await startWithSession();

    deepStrictEqual(await languageOf(instance, '/session', { cookie: 'i18n=xx' }), [
      'en',
      'default',
    ]);
  });

  describe('Accept-Language', () => {
    it('should use the best supported language of the header', async () => {
      await using instance = await startWithSession();

      deepStrictEqual(
        await languageOf(instance, '/session', { 'accept-language': 'es, fr-CH;q=0.9, en;q=0.5' }),
        ['fr', 'header'],
      );
    });

    it('should not remember the language of the header in a cookie', async () => {
      await using instance = await startWithSession();
      const response = await instance.fetch('/session', { headers: { 'accept-language': 'de' } });

      strictEqual(response.setCookies.length, 0);
    });

    it('should prefer the cookie and the `lang` query parameter to the header', async () => {
      await using instance = await startWithSession();
      const header = { 'accept-language': 'de' };

      deepStrictEqual(await languageOf(instance, '/session', { ...header, cookie: 'i18n=it' }), [
        'it',
        'cookie',
      ]);
      deepStrictEqual(await languageOf(instance, '/session?lang=fr', header), ['fr', 'query']);
    });

    it('should use the default language when the header has no supported language', async () => {
      await using instance = await startWithSession();

      deepStrictEqual(await languageOf(instance, '/session', { 'accept-language': 'es, pt' }), [
        'en',
        'default',
      ]);
    });

    it('should use the default language for any language (`*`)', async () => {
      await using instance = await startWithSession({ default: 'de', supported: ['en', 'de'] });

      deepStrictEqual(await languageOf(instance, '/session', { 'accept-language': 'es, *' }), [
        'de',
        'default',
      ]);
      deepStrictEqual(await languageOf(instance, '/session', { 'accept-language': '*' }), [
        'de',
        'default',
      ]);
    });

    it('should tell caches that the pages depend on the header', async () => {
      await using instance = await startWithSession();

      const page = await instance.fetch('/page', { headers: { 'accept-encoding': 'gzip' } });
      strictEqual(page.headers.get('vary')?.toLowerCase().includes('accept-language'), true);

      const json = await instance.fetch('/session');
      strictEqual(
        json.headers.get('vary')?.toLowerCase().includes('accept-language') ?? false,
        false,
      );
    });
  });

  describe('configured languages', () => {
    it('should only select the configured languages', async () => {
      await using instance = await startWithSession({ default: 'de', supported: ['de', 'rm'] });

      deepStrictEqual(await languageOf(instance, '/session?lang=rm'), ['rm', 'query']);
      deepStrictEqual(await languageOf(instance, '/session?lang=fr'), ['de', 'default']);
      deepStrictEqual(await languageOf(instance, '/session', { 'accept-language': 'rm-CH' }), [
        'rm',
        'header',
      ]);
    });

    it('should use the first supported language by default', async () => {
      await using instance = await startWithSession({ supported: ['it', 'fr'] });

      deepStrictEqual(await languageOf(instance, '/session'), ['it', 'default']);
    });

    it('should reject an invalid configuration', () => {
      throws(() => parseLanguages('en'), /`globals.languages` should be an object/);
      throws(() => parseLanguages({ supported: [] }), /non-empty list of language codes/);
      throws(() => parseLanguages({ supported: ['en', ''] }), /non-empty list of language codes/);
      throws(
        () => parseLanguages({ default: 'fr', supported: ['en', 'de'] }),
        /should be one of the supported languages \(en, de\)/,
      );
    });

    it('should list the default language first', () => {
      deepStrictEqual(parseLanguages({ default: 'de', supported: ['en', 'de', 'it'] }), {
        defaultLanguage: 'de',
        supportedLanguages: ['de', 'en', 'it'],
      });
      deepStrictEqual(parseLanguages(undefined), {
        defaultLanguage: 'en',
        supportedLanguages: ['en', 'fr', 'de', 'it'],
      });
    });
  });
});
