import { describe, it } from 'node:test';
import { deepStrictEqual, strictEqual, match } from 'node:assert';

import { startTestInstance } from '../../lib/testing/index.ts';

import type { TrifidPlugin } from '../../types/index.ts';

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
      translation: t((request.query as { key?: string }).key ?? ''),
    });
  },
});

/**
 * Start an instance with the session plugin on `/session`.
 *
 * @returns The started instance.
 */
const startWithSession = () =>
  startTestInstance({
    session: { module: sessionPlugin, paths: ['/session'], methods: ['GET'] },
  });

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
});
