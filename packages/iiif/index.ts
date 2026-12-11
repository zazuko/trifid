import rdf from '@zazuko/env-node';
import { getRequestSignal, getRequestUrl } from 'trifid-core';

import type { FastifyReply, FastifyRequest } from 'fastify';
import type { TrifidPlugin } from 'trifid-core';

import { toManifest } from './src/frame.ts';
import { isManifest, loadManifest } from './src/iiif.ts';
import { isSafeIri } from './src/iri.ts';
import { trifidRunner, urlRunner } from './src/sparql.ts';

export { preloadDocument } from './src/frame.ts';

/**
 * The media type of IIIF Presentation 3 manifests.
 */
const MANIFEST_MEDIA_TYPE =
  'application/ld+json;profile="http://iiif.io/api/presentation/3/context.json"';

/**
 * Read an optional string option.
 *
 * @param value The configured value.
 * @param name The name of the option, for the error message.
 * @returns The value, or `undefined` if it is not set.
 */
const optionalString = (value: unknown, name: string): string | undefined => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new Error(`The \`${name}\` option of the IIIF plugin must be a string`);
  }
  return value;
};

const trifidFactory: TrifidPlugin = async (trifid) => {
  const { config, logger, notFound, query } = trifid;

  const endpointUrl = optionalString(config.endpointUrl, 'endpointUrl');
  const endpointOptions = endpointUrl && {
    endpointUrl,
    user: optionalString(config.endpointUser, 'endpointUser'),
    password: optionalString(config.endpointPassword, 'endpointPassword'),
  };
  // Without an `endpointUrl`, the plugin queries an endpoint configured in Trifid
  const endpoint = optionalString(config.endpoint, 'endpoint') ?? 'default';
  const endpoints = (config.endpoints ?? {}) as Record<string, unknown>;
  if (!endpointOptions && !endpoints[endpoint]) {
    throw new Error(
      `The IIIF plugin needs an \`endpointUrl\`, or a SPARQL endpoint named '${endpoint}' in \`globals.endpoints\``,
    );
  }
  const uriPrefix = optionalString(config.uriPrefix, 'uriPrefix') ?? '';

  return {
    defaultConfiguration: async () => {
      return {
        methods: ['GET'],
        paths: ['/iiif/'],
      };
    },
    routeHandler: async () => {
      /**
       * Route handler.
       *
       * @param request Request.
       * @param reply Reply.
       */
      const handler = async (request: FastifyRequest, reply: FastifyReply) => {
        // The IRI of the manifest: the prefix followed by the path, or the `uri` query parameter
        const { uri } = request.query as { uri?: unknown };
        const value = uriPrefix ? `${uriPrefix}${new URL(getRequestUrl(request)).pathname}` : uri;
        if (typeof value !== 'string' || !value) {
          logger.debug('No uri query parameter');
          await notFound(request, reply);
          return;
        }
        // The IRI is put in queries
        if (!isSafeIri(value)) {
          logger.debug(`The IRI cannot be used in a query: ${value}`);
          await notFound(request, reply);
          return;
        }
        const iri = rdf.namedNode(value);

        const signal = getRequestSignal(request);
        const sparql = endpointOptions
          ? urlRunner(endpointOptions, signal)
          : trifidRunner(query, endpoint, signal);
        try {
          if (!(await isManifest(sparql, iri))) {
            logger.debug(`${iri.value} is not a manifest`);
            await notFound(request, reply);
            return;
          }
          logger.debug(`Loading the manifest ${iri.value}`);
          const manifest = await toManifest(await loadManifest(sparql, iri));
          reply.type(MANIFEST_MEDIA_TYPE).send(JSON.stringify(manifest));
          return reply;
        } catch (error) {
          if (signal.aborted) {
            // The client went away, so there is no one to answer
            logger.debug('The client went away before the manifest was loaded');
            return reply;
          }
          throw error;
        }
      };
      return handler;
    },
  };
};

export default trifidFactory;
