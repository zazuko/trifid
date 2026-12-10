import { strictEqual } from 'node:assert';
import { get as httpGet } from 'node:http';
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
    const { port } = new URL(instance.url);
    const getPage = (host: string) =>
      new Promise<string>((resolve, reject) => {
        // `fetch` does not allow to override the `Host` header
        httpGet({ host: '127.0.0.1', port, path: '/spex/', headers: { host } }, (res) => {
          let body = '';
          res.on('data', (chunk) => (body += chunk));
          res.on('end', () => resolve(body));
        }).on('error', reject);
      });

    const firstBody = await getPage('first.example');
    const secondBody = await getPage('second.example');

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
