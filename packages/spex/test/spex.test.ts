import { strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

import { startTestInstance } from 'trifid-core/test';

import trifidPluginFactory from '../index.ts';

/**
 * Start a Trifid instance with the SPEX plugin, using a relative endpoint.
 *
 * @param subpath The subpath to serve the instance under.
 * @returns The started instance.
 */
const startInstance = (subpath?: string) =>
  startTestInstance(
    { spex: { module: trifidPluginFactory, config: { url: '/test' } } },
    { subpath },
  );

describe('trifid-plugin-spex', () => {
  it('can serve SPEX', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/spex/');
    strictEqual(res.status, 200);
    strictEqual(res.redirected, false); // Should not redirect on this case
  });

  it('should redirect if trailing slash is missing', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/spex');
    strictEqual(res.status, 200); // The redirection should lead to a correct page
    strictEqual(res.redirected, true); // Check the redirection
  });

  it('should serve the static JavaScript file', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/spex/static/spex.umd.cjs');
    strictEqual(res.status, 200);
  });

  it('should serve the static CSS file', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/spex/static/spex.css');
    strictEqual(res.status, 200);
  });

  it('should resolve the configured endpoint against the URL of the page', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/spex/');
    strictEqual(res.body.includes(`"sparqlEndpoint":"${instance.url}/test"`), true);
  });

  it('should resolve the endpoint for each request, not only for the first one', async () => {
    await using instance = await startInstance();
    const { body: firstBody } = await instance.fetch('/spex/', { host: 'first.example' });
    const { body: secondBody } = await instance.fetch('/spex/', { host: 'second.example' });

    strictEqual(firstBody.includes('"sparqlEndpoint":"http://first.example/test"'), true);
    strictEqual(secondBody.includes('"sparqlEndpoint":"http://second.example/test"'), true);
  });
});

describe('trifid-plugin-spex served under a subpath', () => {
  it('should serve SPEX under the subpath', async () => {
    await using instance = await startInstance('/SUBPATH');
    const res = await instance.fetch('/SUBPATH/spex/');
    strictEqual(res.status, 200);
  });

  it('should not serve SPEX at the root anymore', async () => {
    await using instance = await startInstance('/SUBPATH');
    const res = await instance.fetch('/spex/');
    strictEqual(res.status, 404);
  });

  it('should serve the static assets under the subpath', async () => {
    await using instance = await startInstance('/SUBPATH');
    const res = await instance.fetch('/SUBPATH/spex/static/spex.umd.cjs');
    strictEqual(res.status, 200);
  });

  it('should resolve a root-relative endpoint under the subpath', async () => {
    await using instance = await startInstance('/SUBPATH');
    const res = await instance.fetch('/SUBPATH/spex/');
    strictEqual(res.body.includes(`"sparqlEndpoint":"${instance.url}/SUBPATH/test"`), true);
  });
});
