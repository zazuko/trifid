import { strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

import { createPluginArgument } from 'trifid-core/test';

import entityRendererTrifidPlugin from '../index.ts';

import type { FastifyReply, FastifyRequest } from 'fastify';

describe('ignorePaths', () => {
  /**
   * Request a path from the plugin, and tell whether it was ignored.
   *
   * @param subpath The subpath of the instance.
   * @param url The requested path.
   * @returns `true` if the plugin answered with a 404 without querying the endpoint.
   */
  const isIgnored = async (subpath: string, url: string) => {
    let queried = false;
    let notFound = false;
    const plugin = await entityRendererTrifidPlugin(
      createPluginArgument({
        subpath,
        query: async () => {
          queried = true;
          return false;
        },
        notFound: async () => {
          notFound = true;
        },
      }),
    );
    const handler = await plugin!.routeHandler!();

    await handler(
      {
        url,
        query: {},
        cookies: {},
        headers: {},
        protocol: 'http',
        hostname: 'localhost',
        session: { get: () => undefined },
      } as unknown as FastifyRequest,
      {} as FastifyReply,
    );

    return notFound && !queried;
  };

  it('should ignore `/query` by default', async () => {
    strictEqual(await isIgnored('/', '/query'), true);
  });

  it('should ignore `/query` under the subpath by default', async () => {
    strictEqual(await isIgnored('/SUBPATH/', '/SUBPATH/query'), true);
  });
});
