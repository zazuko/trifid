import { describe, it } from 'node:test';
import { strictEqual } from 'node:assert';

import { startTestInstance } from '../../lib/testing/index.ts';

import healthPlugin from '../../plugins/health.ts';

const startInstance = () => startTestInstance({ health: { module: healthPlugin } });

describe('health plugin', () => {
  it('should answer with OK', async () => {
    await using instance = await startInstance();
    const response = await instance.fetch('/healthz');

    strictEqual(response.status, 200);
    strictEqual(response.contentType, 'text/plain');
    strictEqual(response.body.trim(), 'OK');
  });

  it('should not answer on other paths', async () => {
    await using instance = await startInstance();
    const response = await instance.fetch('/non-existant-route');

    strictEqual(response.status, 404);
  });
});
