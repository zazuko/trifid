import { strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

import { assertRejection, startTestInstance } from 'trifid-core/test';

import trifidPluginFactory from '../index.ts';

import type { ConfigRecord } from 'trifid-core';

/**
 * Start a Trifid instance with the Graph Explorer plugin.
 *
 * @param config Plugin configuration.
 * @param subpath The subpath to serve the instance under.
 * @returns The started instance.
 */
const startInstance = (config: ConfigRecord = {}, subpath?: string) =>
  startTestInstance({ graphExplorer: { module: trifidPluginFactory, config } }, { subpath });

describe('trifid-plugin-graph-explorer', () => {
  it('can serve Graph Explorer', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/graph-explorer');
    strictEqual(res.status, 200);
  });

  it('should redirect if trailing slash is missing', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/graph-explorer');
    strictEqual(res.status, 200); // The redirection should lead to a correct page
    strictEqual(res.redirected, true); // Check the redirection
  });

  it('can serve static CSS style', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/graph-explorer/static/style.css');
    strictEqual(res.status, 200);
  });

  it('can serve static JavaScript script', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/graph-explorer/static/app.js');
    strictEqual(res.status, 200);
  });
});

describe('trifid-plugin-graph-explorer settings preset', () => {
  it('should use OWLStatsSettings by default', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/graph-explorer/');
    strictEqual(res.body.includes('"settingsPreset":"OWLStatsSettings"'), true);
  });

  it('should forward the configured preset to the client', async () => {
    await using instance = await startInstance({ settingsPreset: 'QLeverSettings' });
    const res = await instance.fetch('/graph-explorer/');
    strictEqual(res.body.includes('"settingsPreset":"QLeverSettings"'), true);
  });

  it('should reject an unsupported preset', async () => {
    await assertRejection(
      startInstance({ settingsPreset: 'QLever' }),
      /Unsupported settings preset 'QLever'/,
    );
  });
});

describe('trifid-plugin-graph-explorer served under a subpath', () => {
  const startUnderSubpath = () => startInstance({}, '/SUBPATH');

  it('should serve Graph Explorer under the subpath', async () => {
    await using instance = await startUnderSubpath();
    const res = await instance.fetch('/SUBPATH/graph-explorer/');
    strictEqual(res.status, 200);
  });

  it('should not serve Graph Explorer at the root anymore', async () => {
    await using instance = await startUnderSubpath();
    const res = await instance.fetch('/graph-explorer/');
    strictEqual(res.status, 404);
  });

  it('should serve the static assets under the subpath', async () => {
    await using instance = await startUnderSubpath();
    const res = await instance.fetch('/SUBPATH/graph-explorer/static/app.js');
    strictEqual(res.status, 200);
  });

  it('should reference the assets with the subpath in the page', async () => {
    await using instance = await startUnderSubpath();
    const res = await instance.fetch('/SUBPATH/graph-explorer/');
    strictEqual(res.body.includes('/SUBPATH/graph-explorer/static/app.js'), true);
    strictEqual(res.body.includes('"/graph-explorer/static/app.js"'), false);
  });

  it('should resolve the default endpoint under the subpath', async () => {
    await using instance = await startUnderSubpath();
    const res = await instance.fetch('/SUBPATH/graph-explorer/');
    strictEqual(res.body.includes(`"endpointUrl":"${instance.url}/SUBPATH/query"`), true);
  });
});
