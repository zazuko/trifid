import { describe, it } from 'node:test';
import { strictEqual, match } from 'node:assert';

import { startTestInstance } from '../../lib/testing/index.ts';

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
});
