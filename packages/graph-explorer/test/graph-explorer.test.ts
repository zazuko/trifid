import { deepStrictEqual, ok, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';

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

/**
 * Run the inline script of the page that sets the Graph Explorer configuration,
 * as a browser on the given page would.
 *
 * @param body The HTML of the page.
 * @param pageUrl The URL of the page in the browser.
 * @returns The configuration, and the global variables of the script.
 */
const readConfig = (body: string, pageUrl: string) => {
  const script = body.match(
    /const graphExplorerConfig = .*;\n.*graphExplorerConfig\.endpointUrl = .*;\n/,
  )?.[0];
  ok(script, 'the page should set the configuration');
  const context: Record<string, unknown> = { URL, window: { location: { href: pageUrl } } };
  const config = runInNewContext(
    `${script}; JSON.stringify(graphExplorerConfig)`,
    context,
  ) as string;
  return { config: JSON.parse(config) as Record<string, unknown>, context };
};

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

  it('should redirect to a path on the instance, whatever the Host header', async () => {
    await using instance = await startInstance();
    const forwardedHeaders: Record<string, string>[] = [
      {},
      { 'x-forwarded-host': 'x//evil.example' },
      { 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'javascript:alert(1)//' },
    ];
    for (const headers of forwardedHeaders) {
      const res = await instance.fetch('/graph-explorer', { host: 'x//evil.example', headers });
      strictEqual(res.status, 302);
      strictEqual(res.headers.get('location'), '/graph-explorer/');
    }
  });

  it('should keep the query string when it adds the trailing slash', async () => {
    await using instance = await startInstance();
    const resources = 'resources=http%3A%2F%2Fexample.org%2Falice;http%3A%2F%2Fexample.org%2Fbob';
    const res = await instance.fetch(`/graph-explorer?${resources}`, { redirect: 'manual' });
    strictEqual(res.status, 302);
    strictEqual(res.headers.get('location'), `/graph-explorer/?${resources}`);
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

describe('trifid-plugin-graph-explorer configuration', () => {
  it('should resolve the default endpoint against the URL of the page', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/graph-explorer/');
    const { config } = readConfig(res.body, 'https://example.org/graph-explorer/');
    strictEqual(config.endpointUrl, 'https://example.org/query');
  });

  it('should not use the Host header for the endpoint', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/graph-explorer/', { host: 'attacker.example' });
    strictEqual(res.body.includes('attacker.example'), false);
  });

  it('should keep the configured values as they are', async () => {
    const languages = [{ code: 'en', label: "it's </script><script>alert(1)</script>" }];
    await using instance = await startInstance({ languages });
    const res = await instance.fetch('/graph-explorer/');
    strictEqual(res.body.includes('</script><script>alert(1)'), false);
    const { config } = readConfig(res.body, 'https://example.org/graph-explorer/');
    strictEqual(JSON.stringify(config.languages), JSON.stringify(languages));
  });

  it('should not use `globals.languages` as its list of languages', async () => {
    await using instance = await startTestInstance(
      { graphExplorer: { module: trifidPluginFactory } },
      { config: { globals: { languages: { default: 'fr', supported: ['fr', 'de'] } } } },
    );
    const res = await instance.fetch('/graph-explorer/');
    const { config } = readConfig(res.body, 'https://example.org/graph-explorer/');
    deepStrictEqual(
      (config.languages as { code: string }[]).map(({ code }) => code),
      ['en', 'de', 'fr', 'it'],
    );
  });

  it('should select the language of the request by default', async () => {
    await using instance = await startInstance();
    const select = async (url: string) => {
      const res = await instance.fetch(url);
      return readConfig(res.body, 'https://example.org/graph-explorer/').config.language;
    };
    strictEqual(await select('/graph-explorer/'), 'en');
    strictEqual(await select('/graph-explorer/?lang=de'), 'de');
  });

  it('should select `en` when the language of the request is not in the list', async () => {
    await using instance = await startInstance({ languages: [{ code: 'en', label: 'English' }] });
    const res = await instance.fetch('/graph-explorer/?lang=de');
    strictEqual(readConfig(res.body, 'https://example.org/').config.language, 'en');
  });

  it('should select the configured language', async () => {
    await using instance = await startInstance({ language: 'it' });
    const res = await instance.fetch('/graph-explorer/?lang=de');
    strictEqual(readConfig(res.body, 'https://example.org/').config.language, 'it');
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

describe('trifid-plugin-graph-explorer display options', () => {
  it('should not set any display option by default', async () => {
    await using instance = await startInstance();
    const res = await instance.fetch('/graph-explorer/');
    deepStrictEqual(readConfig(res.body, 'https://example.org/').config.displayOptions, {});
  });

  it('should forward the configured display options to the client', async () => {
    await using instance = await startInstance({
      hidePanels: true,
      hideToolbar: false,
      hideScrollBars: true,
      hideHalo: true,
      hideNavigator: false,
      collapseNavigator: true,
      hideTutorial: false,
      leftPanelInitiallyOpen: false,
      rightPanelInitiallyOpen: true,
    });
    const res = await instance.fetch('/graph-explorer/');
    deepStrictEqual(readConfig(res.body, 'https://example.org/').config.displayOptions, {
      hidePanels: true,
      hideToolbar: false,
      hideScrollBars: true,
      hideHalo: true,
      hideNavigator: false,
      collapseNavigator: true,
      hideTutorial: false,
      leftPanelInitiallyOpen: false,
      rightPanelInitiallyOpen: true,
    });
  });

  it('should accept `true` and `false` as strings, as given by `env:` values', async () => {
    await using instance = await startInstance({ hidePanels: 'true', hideHalo: 'false' });
    const res = await instance.fetch('/graph-explorer/');
    deepStrictEqual(readConfig(res.body, 'https://example.org/').config.displayOptions, {
      hidePanels: true,
      hideHalo: false,
    });
  });

  it('should reject a display option that is not a boolean', async () => {
    await assertRejection(
      startInstance({ hidePanels: 'yes' }),
      /The `hidePanels` option must be a boolean, got: "yes"/,
    );
  });

  it('should give the display options to the workspace', async () => {
    await using instance = await startInstance({ hidePanels: true });
    const script = (await instance.fetch('/graph-explorer/static/app.js')).body;
    let props: Record<string, unknown> | undefined;
    runInNewContext(script, {
      graphExplorerConfig: { displayOptions: { hidePanels: true }, languages: [], language: 'en' },
      document: { getElementById: () => ({}) },
      GraphExplorer: {
        Workspace: {},
        renderTo: (_component: unknown, _element: unknown, workspaceProps: typeof props) => {
          props = workspaceProps;
        },
      },
    });
    strictEqual(props?.hidePanels, true);
    strictEqual(props?.language, 'en');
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
    const { config } = readConfig(res.body, 'https://example.org/SUBPATH/graph-explorer/');
    strictEqual(config.endpointUrl, 'https://example.org/SUBPATH/query');
  });
});
