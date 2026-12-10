import { describe, it } from 'node:test';
import { strictEqual } from 'node:assert';

import { startTestInstance } from '../../lib/testing/index.ts';

import throwPlugin from '../../plugins/throw.ts';

import type { ConfigRecord } from '../../index.ts';

const startInstance = (config: ConfigRecord) =>
  startTestInstance({ throw: { module: throwPlugin, paths: ['/throw'], config } });

describe('throw plugin', () => {
  it('should throw using the default configuration', async () => {
    await using instance = await startInstance({});
    const response = await instance.fetch('/throw');

    strictEqual(response.status, 500);
  });

  it('should allow a custom message', async () => {
    await using instance = await startInstance({ message: 'This is a custom error message' });
    const response = await instance.fetch('/throw');

    strictEqual(response.status, 500);
  });
});
