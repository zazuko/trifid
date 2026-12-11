import { Readable, pipeline } from 'node:stream';
import { performance } from 'node:perf_hooks';

import { metrics } from '@opentelemetry/api';
import { getRequestSignal, getRequestUrl } from 'trifid-core';

import type { ReadableStream } from 'node:stream/web';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { TrifidPlugin } from 'trifid-core';

import ReplaceStream from './lib/ReplaceStream.ts';
import { getProxyContentType } from './lib/contentType.ts';
import { createQueryLogger, getOptions } from './lib/config.ts';
import {
  DEFAULT_ENDPOINT_NAME,
  createEndpoints,
  getEndpointCookieAction,
  getRequestRewriteConfiguration,
  selectEndpointName,
} from './lib/endpoints.ts';
import { getQuery, readQueryParameters } from './lib/query.ts';
import { fetchServiceDescription, sendServiceDescription } from './lib/serviceDescription.ts';

const oneMonthSeconds = 60 * 60 * 24 * 30; // `maxAge` of cookies is in seconds

const meter = metrics.getMeter('sparql-proxy');
const sparqlQueryCounter = meter.createCounter('sparql_queries_total', {
  description: 'Number of SPARQL queries received',
});

/**
 * A request, with the OpenTelemetry decoration, which is only there when
 * OpenTelemetry is enabled.
 */
type InstrumentedRequest = FastifyRequest & {
  opentelemetry?: () => {
    span: {
      setAttribute: (key: string, value: unknown) => void;
      addEvent: (name: string, attributes?: Record<string, unknown>) => void;
    };
  };
};

const factory: TrifidPlugin = async (trifid) => {
  const { logger, config, trifidEvents, notFound, subpath } = trifid;

  const options = getOptions(config);
  const endpoints = createEndpoints(options, subpath);
  const queryLogger = createQueryLogger(logger, options.queryLogLevel);

  const defaultEndpoint = endpoints.get(DEFAULT_ENDPOINT_NAME);
  if (!defaultEndpoint) {
    throw Error('Missing default endpoint');
  }
  const serviceDescription = fetchServiceDescription({
    workerUrl: options.serviceDescriptionWorkerUrl,
    endpointUrl: defaultEndpoint.url,
    headers: defaultEndpoint.headers,
    timeout: options.serviceDescriptionTimeout,
    format: options.serviceDescriptionFormat,
    logger,
    trifidEvents,
  });

  return {
    defaultConfiguration: async () => {
      return {
        methods: ['GET', 'POST'],
        paths: ['/query', '/query/'],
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
        // Browsers must use the media type of the responses, and not guess another one
        reply.header('X-Content-Type-Options', 'nosniff');

        const queryParams = readQueryParameters(request.query);

        // Select the endpoint, and remember it in a cookie
        const savedEndpointName = request.cookies.endpointName;
        const endpointName = selectEndpointName(endpoints, queryParams.endpoint, savedEndpointName);
        const endpoint = endpointName === undefined ? undefined : endpoints.get(endpointName);
        if (endpointName === undefined || !endpoint) {
          await notFound(request, reply);
          return;
        }
        switch (getEndpointCookieAction(savedEndpointName, endpointName)) {
          case 'set':
            reply.setCookie('endpointName', endpointName, { maxAge: oneMonthSeconds, path: '/' });
            break;
          case 'clear':
            reply.clearCookie('endpointName', { path: '/' });
            break;
        }
        logger.debug(`Using endpoint: ${endpointName}`);

        const fullUrl = getRequestUrl(request);
        const fullUrlObject = new URL(fullUrl);
        const fullUrlPathname = fullUrlObject.pathname;

        // Handle Service Description request
        if (Object.keys(request.query ?? {}).length === 0 && request.method === 'GET') {
          return sendServiceDescription(request, reply, await serviceDescription, fullUrl);
        }

        // Enforce non-trailing slash, keeping the query string; a 307 keeps the method and the body.
        // The redirect is a path on this instance: a single leading slash, as a Location starting
        // with `//` would lead to another host.
        if (fullUrlPathname.slice(-1) === '/') {
          reply.redirect(
            `/${fullUrlPathname.slice(0, -1).replace(/^\/+/, '')}${fullUrlObject.search}`,
            request.method === 'GET' ? 302 : 307,
          );
          return reply;
        }

        const rewriteConfig = getRequestRewriteConfiguration(
          endpoint,
          queryParams.rewrite,
          subpath,
        );
        if (!rewriteConfig) {
          reply
            .code(400)
            .send(
              'Rewriting cannot be enabled: no `datasetBaseUrl` is configured for this endpoint',
            );
          return reply;
        }

        // Generate the IRI we expect
        fullUrlObject.search = '';
        const iriUrlString = fullUrlObject.toString();
        const { rewrite: rewriteValue, iriOrigin } = rewriteConfig;
        const rewriteResponse = rewriteValue
          ? {
              origin: endpoint.datasetBaseUrl,
              replacement: iriOrigin(iriUrlString),
            }
          : false;

        const method = request.method;
        let query = getQuery(method, queryParams, request.body);
        if (query === undefined) {
          reply.code(405).send('Method Not Allowed');
          return reply;
        }

        if (rewriteResponse && options.rewriteQuery) {
          query = query.replaceAll(rewriteResponse.replacement, rewriteResponse.origin);
        }

        logger.debug('Got a request to the sparql proxy');
        queryLogger(`Received query${rewriteValue ? ' (rewritten)' : ''} via ${method}:\n${query}`);

        // Called as a method: the decoration reads the request context from `this`
        const instrumentedRequest = request as InstrumentedRequest;
        if (instrumentedRequest.opentelemetry) {
          const { span } = instrumentedRequest.opentelemetry();
          span.setAttribute('db.system', 'sparql');
          span.addEvent('sparql.query', { statement: query });

          sparqlQueryCounter.add(1, { endpoint_name: endpointName, method });
        }

        try {
          let acceptHeader = request.headers.accept || 'application/sparql-results+json';
          // Only the configured formats, and not the inherited properties (`constructor`)
          if (queryParams.format && Object.hasOwn(options.formats, queryParams.format)) {
            acceptHeader = options.formats[queryParams.format] || acceptHeader;
          }

          const start = performance.now();
          const response = await fetch(endpoint.url, {
            method: 'POST',
            headers: {
              ...endpoint.headers,
              'Content-Type': 'application/x-www-form-urlencoded',
              Accept: acceptHeader,
            },
            body: new URLSearchParams({ query }),
            // Stop the query when the client goes away
            signal: getRequestSignal(request),
          });
          const duration = performance.now() - start;

          let responseStream: Readable | null = response.body
            ? Readable.fromWeb(response.body as ReadableStream)
            : null;
          if (responseStream && rewriteResponse && options.rewriteResults) {
            responseStream = pipeline(
              responseStream,
              new ReplaceStream(rewriteResponse.origin, rewriteResponse.replacement),
              (error) => {
                if (error && !getRequestSignal(request).aborted) {
                  logger.warn(`Error while rewriting the results: ${error.message}`);
                }
              },
            );
          }

          reply
            .status(response.status)
            .header('Server-Timing', `sparql-proxy;dur=${duration};desc="Querying the endpoint"`);
          // Only the types of SPARQL results, RDF and plain text are passed on
          reply.header('content-type', getProxyContentType(response.headers.get('content-type')));
          reply.send(responseStream);
          return reply;
        } catch (error) {
          if (getRequestSignal(request).aborted) {
            // The client went away, so there is no one to answer
            logger.debug('The client went away before the endpoint answered');
            return reply;
          }
          logger.error('Error while querying the endpoint');
          logger.error(error);
          reply.code(500).send('Error while querying the endpoint');
          return reply;
        }
      };
      return handler;
    },
  };
};

export default factory;
