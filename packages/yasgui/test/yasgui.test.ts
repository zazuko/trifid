import { strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

import { assertRejection, createPluginArgument, startTestInstance } from 'trifid-core/test';

import trifidPluginFactory from '../index.ts';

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
      strictEqual(res.body.includes(`endpoint = '${instance.url}/query'`), true);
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
    strictEqual(res.body.includes(`endpoint = '${instance.url}/SUBPATH/query'`), true);
  });
});
