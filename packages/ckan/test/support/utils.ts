import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import handlerFetch from 'trifid-handler-fetch';
import { startTestInstance } from 'trifid-core/test';
import ckanTrifidPlugin from '../../src/index.ts';

const currentDir = dirname(fileURLToPath(import.meta.url));

/**
 * Start an instance with a local store (`/query`) and the CKAN plugin (`/ckan`).
 *
 * @param subpath The subpath to serve the instance under.
 * @param ckanConfig The configuration of the CKAN plugin.
 * @returns The started instance.
 */
export const startInstance = (
  subpath?: string,
  ckanConfig: Record<string, unknown> = { endpointUrl: '/query' },
) =>
  startTestInstance(
    {
      store: {
        module: handlerFetch,
        paths: ['/query'],
        methods: ['GET', 'POST'],
        config: {
          contentType: 'text/turtle',
          url: join(currentDir, 'data.ttl'),
          baseIri: 'http://example.com/',
          unionDefaultGraph: true,
        },
      },
      ckan: {
        module: ckanTrifidPlugin,
        paths: ['/ckan'],
        methods: ['GET'],
        config: ckanConfig,
      },
    },
    { subpath },
  );
