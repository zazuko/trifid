import { describe, it } from 'node:test';
import { strictEqual } from 'node:assert';

import {
  assertRejection,
  createPluginArgument,
  startTestInstance,
} from '../../lib/testing/index.ts';

import redirectPlugin from '../../plugins/redirect.ts';

import type { ConfigRecord } from '../../index.ts';

const startInstance = (config: ConfigRecord) =>
  startTestInstance({ redirect: { module: redirectPlugin, paths: ['/redirect'], config } });

describe('redirect plugin', () => {
  it('should throw if the target parameter is not set', async () => {
    await assertRejection(
      redirectPlugin(createPluginArgument()),
      "configuration is missing 'target' field",
    );
  });

  it('should redirect request', async () => {
    await using instance = await startInstance({ target: '/' });
    const response = await instance.fetch('/redirect', { redirect: 'manual' });

    strictEqual(response.status, 302);
  });

  it('should not redirect request', async () => {
    await using instance = await startInstance({ target: '/' });
    const response = await instance.fetch('/non-existant-route', { redirect: 'manual' });

    strictEqual(response.status, 404);
  });
});
