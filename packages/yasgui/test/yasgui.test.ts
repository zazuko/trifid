import { ok, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';

import { assertRejection, createPluginArgument, startTestInstance } from 'trifid-core/test';

import trifidPluginFactory from '../index.ts';

/**
 * Run the inline script of the page that sets the endpoints and the default
 * query, as a browser on the given page would.
 *
 * @param body The HTML of the page.
 * @param pageUrl The URL of the page in the browser.
 * @returns The values set by the script, as JSON, and its global variables.
 */
const readSettings = (body: string, pageUrl: string) => {
  const script = body.match(
    /const defaultQuery = [\s\S]*?requestConfig\.endpoint = endpoint\n/,
  )?.[0];
  ok(script, 'the page should set the endpoint');
  const context: Record<string, unknown> = {
    URL,
    window: { location: { href: pageUrl } },
    Yasgui: { defaults: { requestConfig: {} } },
  };
  const settings = runInNewContext(
    `${script}; JSON.stringify({ endpoint: Yasgui.defaults.requestConfig.endpoint, catalogueEndpoints, defaultQuery })`,
    context,
  ) as string;
  return {
    settings: JSON.parse(settings) as {
      endpoint: string;
      catalogueEndpoints: string[];
      defaultQuery: string;
    },
    context,
  };
};

describe('trifid-plugin-yasgui', () => {
  describe('trifidPluginFactory', () => {
    it('should throw if the catalog option is not an array', async () => {
      await assertRejection(
        trifidPluginFactory(createPluginArgument({ config: { catalog: 'not an array' } })),
        '"catalog" option must be an array',
      );
    });
  });

  describe('instance', () => {
    const startInstance = () => startTestInstance({ yasgui: { module: trifidPluginFactory } });

    it('can serve YASGUI', async () => {
      await using instance = await startInstance();
      const res = await instance.fetch('/sparql/');
      strictEqual(res.status, 200);
    });

    it('should redirect if trailing slash is missing', async () => {
      await using instance = await startInstance();
      const res = await instance.fetch('/sparql');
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
        const res = await instance.fetch('/sparql', { host: 'x//evil.example', headers });
        strictEqual(res.status, 302);
        strictEqual(res.headers.get('location'), '/sparql/');
      }
    });

    it('should keep the query string when it adds the trailing slash', async () => {
      await using instance = await startInstance();
      const res = await instance.fetch('/sparql?endpoint=%2Fquery&a=b', { redirect: 'manual' });
      strictEqual(res.status, 302);
      strictEqual(res.headers.get('location'), '/sparql/?endpoint=%2Fquery&a=b');
    });

    const staticFiles = [
      ['static CSS style', '/yasgui-dist/yasgui.min.css'],
      ['static JavaScript script', '/yasgui-dist/yasgui.min.js'],
      ['static Map plugin script', '/yasgui-plugins/map.js'],
      ['static Map plugin style', '/yasgui-plugins/map.css'],
      ['static Pivot plugin script', '/yasgui-plugins/pivot.js'],
      ['the Trifid style', '/yasgui-public/yasgui.css'],
      ['marker icon SVG', '/yasgui-public/marker-icon.svg'],
    ];
    for (const [name, path] of staticFiles) {
      it(`can serve ${name}`, async () => {
        await using instance = await startInstance();
        const res = await instance.fetch(path as string);
        strictEqual(res.status, 200);
      });
    }

    it('should resolve the default endpoint against the URL of the page', async () => {
      await using instance = await startInstance();
      const res = await instance.fetch('/sparql/');
      const { settings } = readSettings(res.body, 'https://example.org/sparql/');
      strictEqual(settings.endpoint, 'https://example.org/query');
      strictEqual(JSON.stringify(settings.catalogueEndpoints), '["https://example.org/query"]');
    });

    it('should not use the Host header for the endpoint', async () => {
      await using instance = await startInstance();
      const res = await instance.fetch('/sparql/', { host: 'attacker.example' });
      strictEqual(res.body.includes('attacker.example'), false);
    });

    it('should not run code given in the Host header', async () => {
      await using instance = await startInstance();
      const res = await instance.fetch('/sparql/', { host: "a'+(pwned=1)+'b.example" });
      const { settings, context } = readSettings(res.body, 'https://example.org/sparql/');
      strictEqual(context.pwned, undefined);
      strictEqual(settings.endpoint, 'https://example.org/query');
    });

    it('should keep the configured values as they are', async () => {
      const catalog = ["https://example.com/it's", 'https://example.com/query'];
      const defaultQuery = "SELECT * WHERE { ?s ?p '</script><script>alert(1)</script>' }";
      await using instance = await startTestInstance({
        yasgui: {
          module: trifidPluginFactory,
          config: { endpointUrl: 'https://example.com/query', catalog, defaultQuery },
        },
      });
      const res = await instance.fetch('/sparql/');
      strictEqual(res.body.includes('</script><script>alert(1)'), false);
      const { settings } = readSettings(res.body, 'https://example.org/sparql/');
      strictEqual(settings.endpoint, 'https://example.com/query');
      strictEqual(JSON.stringify(settings.catalogueEndpoints), JSON.stringify(catalog));
      strictEqual(settings.defaultQuery, defaultQuery);
    });
  });
});

describe('trifid-plugin-yasgui served under a subpath', () => {
  const startInstance = () =>
    startTestInstance(
      { yasgui: { module: trifidPluginFactory, paths: ['/sparql', '/sparql/'] } },
      { subpath: '/SUBPATH' },
    );

  it('should serve YASGUI under the subpath', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/SUBPATH/sparql/');
    strictEqual(res.status, 200);
  });

  it('should not serve YASGUI at the root anymore', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/sparql/');
    strictEqual(res.status, 404);
  });

  it('should serve the static assets under the subpath', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/SUBPATH/yasgui-dist/yasgui.min.css');
    strictEqual(res.status, 200);
  });

  it('should reference the assets with the subpath in the page', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/SUBPATH/sparql/');
    strictEqual(res.body.includes('/SUBPATH/yasgui-dist/yasgui.min.js'), true);
    strictEqual(res.body.includes('"/yasgui-dist/yasgui.min.js"'), false);
  });

  it('should resolve the default endpoint under the subpath', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/SUBPATH/sparql/');
    const { settings } = readSettings(res.body, 'https://example.org/SUBPATH/sparql/');
    strictEqual(settings.endpoint, 'https://example.org/SUBPATH/query');
  });
});
