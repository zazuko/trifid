import { describe, it } from 'node:test';
import { strictEqual } from 'node:assert';

import { startTestInstance } from '../lib/testing/index.ts';

import type { TrifidPlugin, TrifidPluginConfig } from '../types/index.ts';

/**
 * Create a plugin that answers with `ok`, with the given default routing.
 *
 * @param defaults The default routing of the plugin.
 * @returns The plugin.
 */
const okPlugin =
  (defaults: TrifidPluginConfig): TrifidPlugin =>
  async () => ({
    defaultConfiguration: async () => defaults,
    routeHandler: async () => async (_request, reply) => {
      reply.send('ok');
    },
  });

describe('plugins routing', () => {
  it('should accept a default path and method given as strings', async () => {
    await using instance = await startTestInstance({
      single: { module: okPlugin({ paths: '/single', methods: 'GET' }) },
    });

    strictEqual((await instance.fetch('/single')).body, 'ok');
    strictEqual((await instance.fetch('/s')).status, 404);
  });

  it('should prefer the configured routing over the default one', async () => {
    await using instance = await startTestInstance({
      plugin: {
        module: okPlugin({ paths: ['/default'], methods: ['GET'] }),
        paths: ['/configured'],
      },
    });

    strictEqual((await instance.fetch('/configured')).body, 'ok');
    strictEqual((await instance.fetch('/default')).status, 404);
  });

  it('should only answer on the configured hosts', async () => {
    await using instance = await startTestInstance({
      plugin: {
        module: okPlugin({ paths: ['/hosted'], methods: ['GET'] }),
        hosts: ['first.example', 'second.example'],
      },
    });

    const inject = (host: string) => instance.server.inject({ url: '/hosted', headers: { host } });
    strictEqual((await inject('first.example')).body, 'ok');
    strictEqual((await inject('second.example')).body, 'ok');
    strictEqual((await inject('other.example')).statusCode, 404);
  });
});

describe('plugin argument', () => {
  /**
   * A plugin that answers with the URL of the instance.
   */
  const instanceUrlPlugin: TrifidPlugin = async ({ getInstanceUrl }) => ({
    defaultConfiguration: async () => ({ paths: ['/instance-url'], methods: ['GET'] }),
    routeHandler: async () => async (_request, reply) => {
      reply.send(getInstanceUrl());
    },
  });

  it('should give the URL of the instance, with the port it listens on, whatever the Host header', async () => {
    await using instance = await startTestInstance({ plugin: { module: instanceUrlPlugin } });

    const response = await instance.fetch('/instance-url', { host: 'attacker.example' });
    strictEqual(response.body, `${instance.url}/`);
  });

  it('should give the URL of the instance under its subpath', async () => {
    await using instance = await startTestInstance(
      { plugin: { module: instanceUrlPlugin } },
      { subpath: '/SUBPATH' },
    );

    const response = await instance.fetch('/SUBPATH/instance-url');
    strictEqual(response.body, `${instance.url}/SUBPATH/`);
  });
});
