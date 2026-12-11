import { ok, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';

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

/**
 * Run the inline script of the page that reads the SPEX options, as a browser
 * on the given page would.
 *
 * @param body The HTML of the page.
 * @param pageUrl The URL of the page in the browser.
 * @returns The options given to SPEX, as JSON, and the global variables of the script.
 */
const readOptions = (body: string, pageUrl: string) => {
  const script = body.match(/const options = .*;\n.*options\.sparqlEndpoint = .*;\n/)?.[0];
  ok(script, 'the page should set the SPEX options');
  const context: Record<string, unknown> = { URL, window: { location: { href: pageUrl } } };
  const options = runInNewContext(`${script}; options`, context) as Record<string, unknown>;
  return { options, context };
};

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

  it('should redirect to a path on the instance, whatever the Host header', async () => {
    await using instance = await startInstance();
    const forwardedHeaders: Record<string, string>[] = [
      {},
      { 'x-forwarded-host': 'x//evil.example' },
      { 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'javascript:alert(1)//' },
    ];
    for (const headers of forwardedHeaders) {
      const res = await instance.fetch('/spex', { host: 'x//evil.example', headers });
      strictEqual(res.status, 302);
      strictEqual(res.headers.get('location'), '/spex/');
    }
  });

  it('should keep the query string when it adds the trailing slash', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/spex?a=b&c=%2F', { redirect: 'manual' });
    strictEqual(res.status, 302);
    strictEqual(res.headers.get('location'), '/spex/?a=b&c=%2F');
  });

  it('should keep the subpath when it adds the trailing slash', async () => {
    await using instance = await startInstance('/SUBPATH');
    const res = await instance.fetch('/SUBPATH/spex?a=b', { redirect: 'manual' });
    strictEqual(res.status, 302);
    strictEqual(res.headers.get('location'), '/SUBPATH/spex/?a=b');
  });

  it('should serve the static JavaScript file as JavaScript', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/spex/static/spex.umd.cjs');
    strictEqual(res.status, 200);
    strictEqual(res.contentType, 'text/javascript');
  });

  it('should serve the static CSS file', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/spex/static/spex.css');
    strictEqual(res.status, 200);
  });

  it('should resolve the configured endpoint against the URL of the page', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/spex/');
    const { options } = readOptions(res.body, 'https://example.org/spex/');
    strictEqual(options.sparqlEndpoint, 'https://example.org/test');
  });

  it('should not use the Host header for the endpoint', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/spex/', { host: 'attacker.example' });
    strictEqual(res.body.includes('attacker.example'), false);
  });

  it('should not run code given in the Host header', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/spex/', { host: "a'+(pwned=1)+'b.example" });
    const { options, context } = readOptions(res.body, 'https://example.org/spex/');
    strictEqual(context.pwned, undefined);
    strictEqual(options.sparqlEndpoint, 'https://example.org/test');
  });

  it('should keep the configured values as they are', async () => {
    const prefixes = ["it's", '</script><script>alert(1)</script>'];
    await using instance = await startTestInstance({
      spex: { module: trifidPluginFactory, config: { url: 'https://example.com/query', prefixes } },
    });
    const res = await instance.fetch('/spex/');
    strictEqual(res.body.includes('</script><script>alert(1)'), false);
    const { options } = readOptions(res.body, 'https://example.org/spex/');
    strictEqual(options.sparqlEndpoint, 'https://example.com/query');
    strictEqual(JSON.stringify(options.prefixes), JSON.stringify(prefixes));
  });
});

describe('trifid-plugin-spex served at other paths', () => {
  /**
   * Fetch the static files that a page of SPEX loads, resolved against the
   * URL of the page, as a browser would.
   *
   * @param subpath The subpath to serve the instance under.
   * @param page The path of the page.
   */
  const assertStaticFiles = async (subpath: string | undefined, page: string) => {
    await using instance = await startTestInstance(
      {
        spex: {
          module: trifidPluginFactory,
          paths: ['/explorer', '/explorer/'],
          config: { url: '/test' },
        },
      },
      { subpath },
    );
    const res = await instance.fetch(page);
    strictEqual(res.status, 200);
    const script = res.body.match(/<script type="text\/javascript" src="([^"]+)"/)?.[1];
    const style = res.body.match(/@import url\('([^']+)'\)/)?.[1];
    ok(script && style, 'the page should load the SPEX script and style');
    for (const [file, contentType] of [
      [script, 'text/javascript'],
      [style, 'text/css'],
    ]) {
      const { pathname } = new URL(file as string, `http://localhost${page}`);
      const asset = await instance.fetch(pathname);
      strictEqual(asset.status, 200, `${pathname} should be served`);
      strictEqual(asset.contentType, contentType);
    }
  };

  it('should load the static files', async () => {
    await assertStaticFiles(undefined, '/explorer/');
  });

  it('should load the static files under a subpath', async () => {
    await assertStaticFiles('/SUBPATH', '/SUBPATH/explorer/');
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
    const { options } = readOptions(res.body, 'https://example.org/SUBPATH/spex/');
    strictEqual(options.sparqlEndpoint, 'https://example.org/SUBPATH/test');
  });
});
