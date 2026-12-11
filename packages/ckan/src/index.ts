import rdf from '@zazuko/env';

import type { FastifyReply, FastifyRequest } from 'fastify';
import { isSafeIri, joinSubpath } from 'trifid-core';
import type { TrifidPlugin } from 'trifid-core';

import { createAPI } from './ckan.ts';

const factory: TrifidPlugin = async (trifid) => {
  const { config, logger, subpath, getInstanceUrl } = trifid;

  const { endpointUrl, user, password } = config;
  const configuredEndpoint =
    typeof endpointUrl === 'string' && endpointUrl ? endpointUrl : '/query';
  // A root-relative path (such as `/query`) points at this instance, so it is resolved under the subpath
  const endpointPath =
    configuredEndpoint.startsWith('/') && !configuredEndpoint.startsWith('//')
      ? joinSubpath(subpath, configuredEndpoint)
      : configuredEndpoint;

  return {
    defaultConfiguration: async () => {
      return {
        methods: ['GET'],
        paths: ['/ckan'],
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
        const organization = (request.query as { organization?: unknown })?.organization;
        if (!organization) {
          reply.status(400).send('Missing `organization` query param');
          return reply;
        }

        // The organization is put in the query, between `<` and `>`
        if (typeof organization !== 'string' || !isSafeIri(organization)) {
          reply.status(400).send('The `organization` query param must be a single absolute IRI');
          return reply;
        }

        logger.debug(`Asked for the '${organization}' organization`);

        // A relative endpoint URL is resolved against the instance, not against the URL of the
        // request: its host comes from the `Host` or `X-Forwarded-Host` header, which the client
        // controls, and the query would be sent there, with the credentials.
        // It is resolved for each request, since the port is only known once the instance listens.
        const endpoint = new URL(endpointPath, getInstanceUrl());
        const { fetchDatasets, toXML } = createAPI({
          endpointUrl: endpoint.toString(),
          user: typeof user === 'string' ? user : undefined,
          password: typeof password === 'string' ? password : undefined,
        });

        try {
          const uri = rdf.namedNode(organization);

          const dataset = await fetchDatasets(uri);
          const xml = toXML(dataset);

          const format = 'application/rdf+xml';

          reply.type(format).send(xml.toString());
        } catch (e) {
          logger.error(e);
          reply.status(500).send('Error');
        }

        return reply;
      };
      return handler;
    },
  };
};

export default factory;
