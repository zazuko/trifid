import { describe, it } from 'node:test';
import { strictEqual, match } from 'node:assert';

import trifidCore, { getListenerURL } from '../../index.ts';

// The `locals` plugin is one of the default plugins, so it is loaded in every instance
const createTrifidInstance = async () => {
  return await trifidCore(
    {
      server: {
        listener: {
          port: 0,
        },
        logLevel: 'warn',
      },
    },
    {},
  );
};

const oneMonthSeconds = 60 * 60 * 24 * 30;

describe('locals plugin', () => {
  it('should remember a supported language from the `lang` query parameter for a month', async () => {
    const trifidInstance = await createTrifidInstance();
    const trifidListener = await trifidInstance.start();
    const response = await fetch(`${getListenerURL(trifidListener)}/healthz?lang=fr`);
    await response.text();
    await trifidListener.close();

    const cookies = response.headers.getSetCookie();
    strictEqual(cookies.length, 1);
    match(cookies[0] ?? '', /^i18n=fr;/);
    match(cookies[0] ?? '', new RegExp(`Max-Age=${oneMonthSeconds}(;|$)`));
    match(cookies[0] ?? '', /Path=\//);
  });

  it('should ignore an unsupported language', async () => {
    const trifidInstance = await createTrifidInstance();
    const trifidListener = await trifidInstance.start();
    const response = await fetch(`${getListenerURL(trifidListener)}/healthz?lang=xx`);
    await response.text();
    await trifidListener.close();

    strictEqual(response.headers.getSetCookie().length, 0);
  });
});
