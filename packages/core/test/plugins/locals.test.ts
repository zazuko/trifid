import { describe, it } from 'node:test';
import { strictEqual, match } from 'node:assert';

import { startTestInstance } from '../../lib/testing/index.ts';

const oneMonthSeconds = 60 * 60 * 24 * 30;

// The `locals` plugin is one of the default plugins, so it is loaded in every instance
describe('locals plugin', () => {
  it('should remember a supported language from the `lang` query parameter for a month', async () => {
    await using instance = await startTestInstance();
    const response = await instance.fetch('/healthz?lang=fr');

    const cookies = response.headers.getSetCookie();
    strictEqual(cookies.length, 1);
    match(cookies[0] ?? '', /^i18n=fr;/);
    match(cookies[0] ?? '', new RegExp(`Max-Age=${oneMonthSeconds}(;|$)`));
    match(cookies[0] ?? '', /Path=\//);
  });

  it('should ignore an unsupported language', async () => {
    await using instance = await startTestInstance();
    const response = await instance.fetch('/healthz?lang=xx');

    strictEqual(response.headers.getSetCookie().length, 0);
  });
});
