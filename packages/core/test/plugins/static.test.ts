import { describe, it } from 'node:test';
import { strictEqual } from 'node:assert';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  assertRejection,
  createPluginArgument,
  startTestInstance,
} from '../../lib/testing/index.ts';

import staticPlugin from '../../plugins/static.ts';

import type { ConfigRecord } from '../../index.ts';

const directory = join(dirname(fileURLToPath(import.meta.url)), '..', 'support');

const startInstance = (config: ConfigRecord, paths: string[] = []) =>
  startTestInstance({ static: { module: staticPlugin, paths, config } });

describe('static plugin', () => {
  it('should throw if the directory parameter is not set', async () => {
    await assertRejection(
      staticPlugin(createPluginArgument()),
      "configuration is missing 'directory' field",
    );
  });

  it('should throw if the dotfiles parameter is not supported', async () => {
    await assertRejection(
      staticPlugin(createPluginArgument({ config: { directory, dotfiles: 'yes' } })),
      /^'dotfiles' must be one of /,
    );
  });

  it('should serve the specified resource (no path configured)', async () => {
    await using instance = await startInstance({ directory });
    const response = await instance.fetch('/test.txt');

    strictEqual(response.status, 200);
    strictEqual(response.contentType, 'text/plain');
    strictEqual(response.body.trim(), 'some text');
  });

  it('should serve the specified resource (custom path configured)', async () => {
    await using instance = await startInstance({ directory }, ['/static/']);
    const response = await instance.fetch('/static/test.txt');

    strictEqual(response.status, 200);
    strictEqual(response.contentType, 'text/plain');
    strictEqual(response.body.trim(), 'some text');
  });

  it('should return a 404 on non-existant resources', async () => {
    await using instance = await startInstance({ directory }, ['/static/']);
    const response = await instance.fetch('/static/test-not-exist.txt');

    strictEqual(response.status, 404);
  });

  it('should not serve dotfiles by default', async () => {
    await using instance = await startInstance({ directory });
    const response = await instance.fetch('/.well-known/hidden.txt');

    strictEqual(response.status, 404);
  });

  it('should serve dotfiles if allowed', async () => {
    await using instance = await startInstance({ directory, dotfiles: 'allow' });
    const response = await instance.fetch('/.well-known/hidden.txt');

    strictEqual(response.status, 200);
    strictEqual(response.body.trim(), 'some hidden text');
  });
});
