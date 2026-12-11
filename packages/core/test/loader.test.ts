import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { after, before, describe, it } from 'node:test';
import { deepStrictEqual, equal, rejects, strictEqual } from 'node:assert';

import load, { isLocalModulePath, loader } from '../lib/plugins/loader.ts';
import healthPlugin from '../plugins/health.ts';
import { assertRejection } from '../lib/testing/index.ts';

import type { TrifidConfig } from '../types/index.ts';

const run = promisify(execFile);
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const loaderUrl = pathToFileURL(path.join(currentDir, '..', 'lib', 'plugins', 'loader.ts')).href;

describe('isLocalModulePath', () => {
  it('should treat relative and absolute paths as local', () => {
    equal(isLocalModulePath('./plugin.js'), true);
    equal(isLocalModulePath('../plugins/plugin.js'), true);
    equal(isLocalModulePath('/srv/plugins/plugin.js', path.posix), true);
  });

  it('should treat Windows absolute paths as local', () => {
    equal(isLocalModulePath('C:\\plugins\\plugin.js', path.win32), true);
    equal(isLocalModulePath('C:/plugins/plugin.js', path.win32), true);
    equal(isLocalModulePath('\\\\server\\share\\plugin.js', path.win32), true);
    equal(isLocalModulePath('.\\plugin.js', path.win32), true);
  });

  it('should not treat packages and URLs as local', () => {
    for (const paths of [path.posix, path.win32]) {
      equal(isLocalModulePath('trifid-core/plugins/health.js', paths), false);
      equal(isLocalModulePath('@zazuko/trifid-entity-renderer', paths), false);
      equal(isLocalModulePath('file:///srv/plugins/plugin.js', paths), false);
    }
  });
});

/**
 * An application, in a temporary directory, with:
 *
 * - `node_modules/trifid-test-app-plugin`: a plugin that only the application
 *   depends on, which exports `custom.js` with the `trifid-test` condition,
 *   and `default.js` otherwise;
 * - `plugins/local.js`: a local plugin;
 * - `main.mjs`: loads the plugin named by its first argument with the loader,
 *   calls it, and prints what it returns.
 */
describe('plugin loader', () => {
  let appDir = '';

  before(async () => {
    appDir = await mkdtemp(path.join(tmpdir(), 'trifid-loader-'));
    const packageDir = path.join(appDir, 'node_modules', 'trifid-test-app-plugin');
    await mkdir(packageDir, { recursive: true });
    await mkdir(path.join(appDir, 'plugins'));
    await writeFile(
      path.join(packageDir, 'package.json'),
      JSON.stringify({
        name: 'trifid-test-app-plugin',
        type: 'module',
        exports: { '.': { 'trifid-test': './custom.js', default: './default.js' } },
      }),
    );
    await writeFile(path.join(packageDir, 'custom.js'), "export default () => 'custom';\n");
    await writeFile(path.join(packageDir, 'default.js'), "export default () => 'default';\n");
    await writeFile(path.join(appDir, 'plugins', 'local.js'), "export default () => 'local';\n");
    await writeFile(
      path.join(appDir, 'main.mjs'),
      [
        `import { loader } from ${JSON.stringify(loaderUrl)};`,
        'const plugin = await loader(process.argv[2]);',
        'console.log(await plugin());',
        '',
      ].join('\n'),
    );
  });

  after(async () => {
    await rm(appDir, { recursive: true, force: true });
  });

  /**
   * Load a plugin from the application, in a new Node process.
   *
   * @param modulePath The module of the plugin.
   * @param nodeArgs The options given to Node.
   * @param nodeOptions The value of the `NODE_OPTIONS` environment variable.
   * @returns What the plugin returns.
   */
  const loadFromApp = async (
    modulePath: string,
    nodeArgs: string[] = [],
    nodeOptions = '',
  ): Promise<string> => {
    const { stdout } = await run(
      process.execPath,
      [...nodeArgs, path.join(appDir, 'main.mjs'), modulePath],
      { cwd: appDir, env: { ...process.env, NODE_OPTIONS: nodeOptions } },
    );
    return stdout.trim();
  };

  describe('in the application', () => {
    it('should load a plugin that only the application depends on', async () => {
      strictEqual(await loadFromApp('trifid-test-app-plugin'), 'default');
    });

    it('should load a local plugin relative to the working directory', async () => {
      strictEqual(await loadFromApp('./plugins/local.js'), 'local');
    });

    it('should use the conditions given with --conditions=', async () => {
      strictEqual(
        await loadFromApp('trifid-test-app-plugin', ['--conditions=trifid-test']),
        'custom',
      );
    });

    it('should use the conditions given with --conditions or -C and a separate value', async () => {
      strictEqual(
        await loadFromApp('trifid-test-app-plugin', ['--conditions', 'trifid-test']),
        'custom',
      );
      strictEqual(await loadFromApp('trifid-test-app-plugin', ['-C', 'trifid-test']), 'custom');
    });

    it('should use the conditions given in NODE_OPTIONS', async () => {
      strictEqual(
        await loadFromApp('trifid-test-app-plugin', [], '--conditions=trifid-test'),
        'custom',
      );
      strictEqual(
        await loadFromApp('trifid-test-app-plugin', [], '--no-warnings -C trifid-test'),
        'custom',
      );
    });

    it('should fail for a plugin that cannot be found', async () => {
      await rejects(loadFromApp('trifid-test-missing-plugin'), /trifid-test-missing-plugin/);
    });
  });

  describe('in trifid-core', () => {
    it('should load trifid-core plugins by their package name', async () => {
      strictEqual(await loader('trifid-core/plugins/health.js'), healthPlugin);
    });

    it('should load a plugin from an absolute path', async () => {
      const plugin = await loader(path.join(appDir, 'plugins', 'local.js'));

      strictEqual(await plugin({} as Parameters<typeof plugin>[0]), 'local');
    });

    it('should fail for a plugin that cannot be found', async () => {
      await rejects(loader('trifid-test-missing-plugin'), { code: 'ERR_MODULE_NOT_FOUND' });
    });
  });

  describe('load', () => {
    it('should load the configured plugins, and skip the empty ones', async () => {
      const config = {
        plugins: {
          health: { module: 'trifid-core/plugins/health.js', order: 3, config: { a: 1 } },
          disabled: null,
        },
      } as unknown as TrifidConfig;

      const plugins = await load(config);

      deepStrictEqual(Object.keys(plugins), ['health']);
      deepStrictEqual(plugins.health, { module: healthPlugin, order: 3, config: { a: 1 } });
      // The configuration is not changed
      strictEqual(
        (config.plugins as Record<string, { module: unknown }>).health?.module,
        'trifid-core/plugins/health.js',
      );
    });

    it('should load nothing without plugins', async () => {
      deepStrictEqual(await load({}), {});
    });

    it('should fail for a plugin without a module', async () => {
      await assertRejection(
        load({ plugins: { broken: { order: 1 } } } as unknown as TrifidConfig),
        "plugin 'broken' has no module configured",
      );
    });
  });
});
