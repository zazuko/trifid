import { describe, it } from 'node:test';
import { rejects, strictEqual } from 'node:assert';

import trifidCore, { getListenerURL } from '../../index.ts';

import redirectPlugin from '../../plugins/redirect.ts';

import type { ConfigRecord } from '../../index.ts';

const createTrifidInstance = async (config: ConfigRecord) => {
  return await trifidCore(
    {
      server: {
        listener: {
          port: 0,
        },
        logLevel: 'warn',
      },
    },
    {
      redirect: {
        module: redirectPlugin,
        paths: ['/redirect'],
        config,
      },
    },
  );
};

describe('redirect plugin', () => {
  it('should throw if the target parameter is not set', async () => {
    await rejects(
      // @ts-expect-error -- only the fields used by the plugin are given
      redirectPlugin({ config: {}, logger: { debug: () => {} } }),
      { message: "configuration is missing 'target' field" },
    );
  });

  it('should redirect request', async () => {
    const trifidInstance = await createTrifidInstance({ target: '/' });
    const trifidListener = await trifidInstance.start();
    const pluginUrl = `${getListenerURL(trifidListener)}/redirect`;
    const response = await fetch(pluginUrl, { redirect: 'manual' });
    await response.text();
    await trifidListener.close();

    strictEqual(response.status, 302);
  });

  it('should not redirect request', async () => {
    const trifidInstance = await createTrifidInstance({ target: '/' });
    const trifidListener = await trifidInstance.start();
    const pluginUrl = `${getListenerURL(trifidListener)}/non-existant-route`;
    const response = await fetch(pluginUrl, { redirect: 'manual' });
    await response.text();
    await trifidListener.close();

    strictEqual(response.status, 404);
  });
});
