import { strictEqual } from 'node:assert';
import { describe, it, beforeEach, afterEach } from 'node:test';
import { getListenerURL } from 'trifid-core';

import { createTrifidInstance } from '../examples/instance.ts';

import type { FastifyInstance } from 'fastify';

const trifidConfigUrl = './examples/config/trifid.yaml';

describe('@zazuko/trifid-entity-renderer', () => {
  let trifidListener: FastifyInstance;

  describe('basic tests', () => {
    beforeEach(async () => {
      const trifidInstance = await createTrifidInstance(trifidConfigUrl, 'warn', {}, { port: 0 });
      trifidListener = await trifidInstance.start();
    });

    afterEach(async () => {
      await trifidListener.close();
    });

    it('should be able to load a rendered entity', async () => {
      const entityUrl = `${getListenerURL(trifidListener)}/person/amy-farrah-fowler`;
      const res = await fetch(entityUrl);
      strictEqual(res.status, 200);
      const resText = await res.text();
      strictEqual(resText.toLocaleLowerCase().includes('amy'), true);
    });

    it('should be able to load a rendered entity using HTML', async () => {
      const entityUrl = `${getListenerURL(trifidListener)}/person/amy-farrah-fowler`;
      const res = await fetch(entityUrl, {
        headers: {
          accept: 'text/html',
        },
      });
      strictEqual(res.status, 200);
      const resText = await res.text();
      strictEqual(resText.toLocaleLowerCase().includes('<html'), true);
      strictEqual(resText.toLocaleLowerCase().includes('amy'), true);
    });

    it('should not render non-existant entity', async () => {
      const entityUrl = `${getListenerURL(trifidListener)}/person/someone-that-does-not-exist`;
      const res = await fetch(entityUrl);
      await res.text();
      strictEqual(res.status, 404);
    });
  });

  describe('enableSchemaUrlRedirect', () => {
    describe('enabled', () => {
      beforeEach(async () => {
        const trifidInstance = await createTrifidInstance(
          trifidConfigUrl,
          'warn',
          { enableSchemaUrlRedirect: true },
          { port: 0 },
        );
        trifidListener = await trifidInstance.start();
      });

      afterEach(async () => {
        await trifidListener.close();
      });

      it('should not redirect for non-html content', async () => {
        const entityUrl = `${getListenerURL(trifidListener)}/test/shouldRedirect`;
        const res = await fetch(entityUrl, { redirect: 'manual' });
        await res.text();
        strictEqual(res.status, 200);
      });

      it('should redirect for html content', async () => {
        const entityUrl = `${getListenerURL(trifidListener)}/test/shouldRedirect`;
        const res = await fetch(entityUrl, {
          headers: {
            accept: 'text/html',
          },
          redirect: 'manual',
        });
        await res.text();
        strictEqual(res.status, 302);
        const location = res.headers.get('location');
        strictEqual(location, 'http://example.com/');
      });

      it('should not redirect when disableSchemaUrlRedirect=true', async () => {
        const entityUrl = `${getListenerURL(trifidListener)}/test/shouldRedirect?disableSchemaUrlRedirect=true`;
        const res = await fetch(entityUrl, {
          headers: {
            accept: 'text/html',
          },
          redirect: 'manual',
        });
        await res.text();
        strictEqual(res.status, 200);
      });

      it('should not redirect when x-disable-schema-url-redirect=true', async () => {
        const entityUrl = `${getListenerURL(trifidListener)}/test/shouldRedirect`;
        const res = await fetch(entityUrl, {
          headers: {
            accept: 'text/html',
            'x-disable-schema-url-redirect': 'true',
          },
          redirect: 'manual',
        });
        await res.text();
        strictEqual(res.status, 200);
      });

      it('should not redirect when the value is not an xsd:anyURI', async () => {
        const entityUrl = `${getListenerURL(trifidListener)}/test/shouldNotRedirect`;
        const res = await fetch(entityUrl, {
          headers: {
            accept: 'text/html',
          },
          redirect: 'manual',
        });
        await res.text();
        strictEqual(res.status, 200);
      });
    });

    describe('disabled', () => {
      beforeEach(async () => {
        const trifidInstance = await createTrifidInstance(
          trifidConfigUrl,
          'warn',
          { enableSchemaUrlRedirect: false },
          { port: 0 },
        );
        trifidListener = await trifidInstance.start();
      });

      afterEach(async () => {
        await trifidListener.close();
      });

      it('should not redirect for non-html content', async () => {
        const entityUrl = `${getListenerURL(trifidListener)}/test/shouldRedirect`;
        const res = await fetch(entityUrl, { redirect: 'manual' });
        await res.text();
        strictEqual(res.status, 200);
      });

      it('should not redirect for html content', async () => {
        const entityUrl = `${getListenerURL(trifidListener)}/test/shouldRedirect`;
        const res = await fetch(entityUrl, {
          headers: {
            accept: 'text/html',
          },
          redirect: 'manual',
        });
        await res.text();
        strictEqual(res.status, 200);
      });

      it('should not redirect when disableSchemaUrlRedirect=true', async () => {
        const entityUrl = `${getListenerURL(trifidListener)}/test/shouldRedirect?disableSchemaUrlRedirect=true`;
        const res = await fetch(entityUrl, {
          headers: {
            accept: 'text/html',
          },
          redirect: 'manual',
        });
        await res.text();
        strictEqual(res.status, 200);
      });

      it('should not redirect when x-disable-schema-url-redirect=true', async () => {
        const entityUrl = `${getListenerURL(trifidListener)}/test/shouldRedirect`;
        const res = await fetch(entityUrl, {
          headers: {
            accept: 'text/html',
            'x-disable-schema-url-redirect': 'true',
          },
          redirect: 'manual',
        });
        await res.text();
        strictEqual(res.status, 200);
      });

      it('should not redirect when the value is not an xsd:anyURI', async () => {
        const entityUrl = `${getListenerURL(trifidListener)}/test/shouldNotRedirect`;
        const res = await fetch(entityUrl, {
          headers: {
            accept: 'text/html',
          },
          redirect: 'manual',
        });
        await res.text();
        strictEqual(res.status, 200);
      });
    });
  });
});

describe('@zazuko/trifid-entity-renderer served under a subpath', () => {
  let trifidListener: FastifyInstance;

  beforeEach(async () => {
    const trifidInstance = await createTrifidInstance(
      trifidConfigUrl,
      'warn',
      {},
      {
        subpath: '/SUBPATH',
        port: 0,
      },
    );
    trifidListener = await trifidInstance.start();
  });

  afterEach(async () => {
    await trifidListener.close();
  });

  it('should render an entity under the subpath', async () => {
    const entityUrl = `${getListenerURL(trifidListener)}/SUBPATH/person/amy-farrah-fowler`;
    const res = await fetch(entityUrl);
    strictEqual(res.status, 200);
    const resText = await res.text();
    strictEqual(resText.toLocaleLowerCase().includes('amy'), true);
  });

  it('should not render the entity at the root anymore', async () => {
    const entityUrl = `${getListenerURL(trifidListener)}/person/amy-farrah-fowler`;
    const res = await fetch(entityUrl);
    await res.text();
    strictEqual(res.status, 404);
  });

  it('should rewrite the IRIs of the response with the subpath', async () => {
    const origin = getListenerURL(trifidListener);
    const res = await fetch(`${origin}/SUBPATH/person/amy-farrah-fowler`, {
      headers: {
        accept: 'text/turtle',
      },
    });
    strictEqual(res.status, 200);
    const resText = await res.text();

    // The dataset IRIs are served back under the subpath…
    strictEqual(resText.includes(`${origin}/SUBPATH/person/amy-farrah-fowler`), true);
    // …and never at the root
    strictEqual(resText.includes(`${origin}/person/amy-farrah-fowler`), false);
  });

  it('should render the HTML page with subpath-prefixed assets', async () => {
    const entityUrl = `${getListenerURL(trifidListener)}/SUBPATH/person/amy-farrah-fowler`;
    const res = await fetch(entityUrl, {
      headers: {
        accept: 'text/html',
      },
    });
    strictEqual(res.status, 200);
    const resText = await res.text();
    strictEqual(resText.includes('href="/SUBPATH/static/core/style.css"'), true);
  });
});
