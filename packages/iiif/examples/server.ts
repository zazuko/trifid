/**
 * Serve the example manifest: `pnpm run example` in this package, then open
 * http://localhost:8080/iiif/walk or http://localhost:8080/manifest?uri=https://example.org/iiif/walk
 *
 * The data of `manifest.ttl` is served as a SPARQL endpoint on `/query`, with
 * Oxigraph, and the plugin reads the manifest from it.
 */

import { fileURLToPath } from 'node:url';

import trifid from 'trifid-core';
import fetchHandler from 'trifid-handler-fetch';

import iiifPlugin from '../index.ts';

const port = Number(process.env.PORT ?? 8080);

const instance = await trifid(
  {
    server: { listener: { port } },
    globals: { endpoints: { default: { url: '/query' } } },
  },
  {
    endpoint: {
      module: fetchHandler,
      paths: ['/query'],
      methods: ['GET', 'POST'],
      config: {
        url: fileURLToPath(new URL('./manifest.ttl', import.meta.url)),
        contentType: 'text/turtle',
      },
    },
    // The IRI of the manifest is the prefix followed by the path: /iiif/walk
    // gives https://example.org/iiif/walk
    iiifByPath: {
      module: iiifPlugin,
      paths: ['/iiif/*'],
      config: { uriPrefix: 'https://example.org' },
    },
    // The IRI of the manifest is the `uri` query parameter
    iiifByParameter: {
      module: iiifPlugin,
      paths: ['/manifest'],
    },
  },
);
await instance.start();
