import { strictEqual } from 'node:assert';
import { get as httpGet } from 'node:http';
import { describe, it, beforeEach, afterEach } from 'node:test';

import trifidCore, { getListenerURL } from 'trifid-core';

import trifidPluginFactory from '../index.ts';

import type { FastifyInstance } from 'fastify';

describe('trifid-plugin-spex', () => {
  let trifidListener: FastifyInstance;

  beforeEach(async () => {
    const trifidServer = await trifidCore(
      {
        server: {
          listener: {
            port: 0,
          },
          logLevel: 'warn',
        },
      },
      {
        spex: {
          module: trifidPluginFactory,
          config: {
            url: '/test',
          },
        },
      },
    );
    trifidListener = await trifidServer.start();
  });

  afterEach(async () => {
    await trifidListener.close();
  });

  it('can serve SPEX', async () => {
    const res = await fetch(`${getListenerURL(trifidListener)}/spex/`);
    await res.text(); // Just make sure that the stream is consumed
    strictEqual(res.status, 200);
    strictEqual(res.redirected, false); // Should not redirect on this case
  });

  it('should redirect if trailing slash is missing', async () => {
    const res = await fetch(`${getListenerURL(trifidListener)}/spex`);
    await res.text(); // Just make sure that the stream is consumed
    strictEqual(res.status, 200); // The redirection should lead to a correct page
    strictEqual(res.redirected, true); // Check the redirection
  });

  it('should serve the static JavaScript file', async () => {
    const res = await fetch(`${getListenerURL(trifidListener)}/spex/static/spex.umd.cjs`);
    await res.text(); // Just make sure that the stream is consumed
    strictEqual(res.status, 200);
  });

  it('should serve the static CSS file', async () => {
    const res = await fetch(`${getListenerURL(trifidListener)}/spex/static/spex.css`);
    await res.text(); // Just make sure that the stream is consumed
    strictEqual(res.status, 200);
  });

  it('should resolve the configured endpoint against the URL of the page', async () => {
    const url = getListenerURL(trifidListener);
    const res = await fetch(`${url}/spex/`);
    const body = await res.text();
    strictEqual(body.includes(`"sparqlEndpoint":"${url}/test"`), true);
  });

  it('should resolve the endpoint for each request, not only for the first one', async () => {
    const { port } = new URL(getListenerURL(trifidListener));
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
  let trifidListener: FastifyInstance;

  beforeEach(async () => {
    const trifidServer = await trifidCore(
      {
        server: {
          listener: {
            port: 0,
          },
          logLevel: 'warn',
          subpath: '/SUBPATH',
        },
      },
      {
        spex: {
          module: trifidPluginFactory,
          config: {
            url: '/test',
          },
        },
      },
    );
    trifidListener = await trifidServer.start();
  });

  afterEach(async () => {
    await trifidListener.close();
  });

  it('should serve SPEX under the subpath', async () => {
    const res = await fetch(`${getListenerURL(trifidListener)}/SUBPATH/spex/`);
    await res.text();
    strictEqual(res.status, 200);
  });

  it('should not serve SPEX at the root anymore', async () => {
    const res = await fetch(`${getListenerURL(trifidListener)}/spex/`);
    await res.text();
    strictEqual(res.status, 404);
  });

  it('should serve the static assets under the subpath', async () => {
    const res = await fetch(`${getListenerURL(trifidListener)}/SUBPATH/spex/static/spex.umd.cjs`);
    await res.text();
    strictEqual(res.status, 200);
  });

  it('should resolve a root-relative endpoint under the subpath', async () => {
    const url = getListenerURL(trifidListener);
    const res = await fetch(`${url}/SUBPATH/spex/`);
    const body = await res.text();
    strictEqual(body.includes(`"sparqlEndpoint":"${url}/SUBPATH/test"`), true);
  });
});
