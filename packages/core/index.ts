import './otel.ts';

import EventEmitter from 'node:events';

import pino from 'pino';
import fastify from 'fastify';
import fastifyCompress from '@fastify/compress';
import fastifyCors from '@fastify/cors';
import fastifyCookie from '@fastify/cookie';
import fastifyAccepts from '@fastify/accepts';
import fastifyFormBody from '@fastify/formbody';

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { LoggerOptions } from 'pino';

import handler from './lib/config/handler.ts';
import {
  defaultHost,
  defaultLogLevel,
  defaultLogFormat,
  defaultPort,
  defaultSubpath,
} from './lib/config/default.ts';
import { normalizeSubpath } from './lib/subpath.ts';
import { trackRequestSignal } from './lib/request.ts';
import { closeConnectionsWhenClosing } from './lib/shutdown.ts';
import { getCorsOptions } from './lib/cors.ts';
import pluginsAssembler from './lib/plugins/assembler.ts';
import applyPlugins from './lib/plugins/apply.ts';
import templateEngine from './lib/templateEngine.ts';
import { getAddressURL } from './lib/testing/listener.ts';
import { errorsHandler, isResponseDone, notFoundHandler } from './lib/handlers/index.ts';

import type {
  ConfigRecord,
  TrifidConfig,
  TrifidConfigWithExtends,
  TrifidPlugin,
} from './types/index.ts';

// Export some useful functions to work with SPARQL
export {
  supportedTypes as sparqlSupportedTypes,
  serializeFormattedStream as sparqlSerializeFormattedStream,
  serializeQuadStream as sparqlSerializeQuadStream,
  getRewriteConfiguration as sparqlGetRewriteConfiguration,
} from './lib/sparql/index.ts';

// Export the subpath helpers so that plugins can mount their own static
// files and build URLs under the configured subpath
export { normalizeSubpath, joinSubpath } from './lib/subpath.ts';

// Export the request helpers, to get the URL the client requested, and a signal
// that aborts when the client goes away
export { getRequestSignal, getRequestUrl } from './lib/request.ts';

// Export the shutdown helpers: the command-line tools close the server on
// SIGTERM and SIGINT; an application that embeds Trifid can do the same
export { shutdownTelemetry } from './otel.ts';
export { closeOnSignals } from './lib/shutdown.ts';
export type { CloseOnSignalsOptions } from './lib/shutdown.ts';

// Export the helper to put values in an inline script of a template
export { serializeForScript } from './lib/script.ts';

// Export the helper to check an IRI before putting it in a SPARQL query
export { isSafeIri } from './lib/iri.ts';

// Kept for backward compatibility: the test helpers are available from `trifid-core/test`
export { assertRejection } from './lib/testing/assert.ts';
export { getListenerURL } from './lib/testing/listener.ts';

// Re-export the public types so that plugins can consume them from the package
// entry (`import type { TrifidPlugin } from 'trifid-core'`).
export type {
  AnyQueryResult,
  ConfigRecord,
  FastifyRouteHandler,
  LogFormat,
  LogLevel,
  ObjectWithExtends,
  QueryOperation,
  QueryOptions,
  QueryResult,
  QueryResultRow,
  RegisterTemplateHelper,
  RenderFunction,
  RequestWithSession,
  RewriteResponseOptions,
  SessionData,
  TemplateEngineInstance,
  TrifidConfig,
  TrifidConfigWithExtends,
  TrifidCorsConfig,
  TrifidPlugin,
  TrifidPluginArgument,
  TrifidPluginConfig,
  TrifidPluginSetup,
  TrifidQuery,
  TrifidQueryOptions,
  TrifidServer,
  TrifidServerConfig,
} from './types/index.ts';

/**
 * The largest request body, in bytes, unless `server.options.bodyLimit` is
 * set: 25 MiB, so that large SPARQL queries are accepted.
 */
const DEFAULT_BODY_LIMIT = 25 * 1024 * 1024;

/**
 * Create a new Trifid instance.
 *
 * @param config Trifid configuration.
 * @param additionalPlugins Add additional plugins.
 * @returns Trifid instance.
 */
const trifid = async (
  config?: TrifidConfigWithExtends | null,
  additionalPlugins: Record<
    string,
    {
      order?: number;
      module: TrifidPlugin;
      paths?: string | string[];
      methods?: string | string[];
      hosts?: string | string[];
      config?: ConfigRecord;
    }
  > = {},
): Promise<{
  start: () => Promise<FastifyInstance>;
  server: FastifyInstance;
  config: TrifidConfig;
}> => {
  const trifidEvents = new EventEmitter();
  const fullConfig = await handler(config ?? {});

  const serverOptions = fullConfig?.server?.options || {};

  // Read the CORS configuration first, so that a wrong one stops the start
  const corsOptions = getCorsOptions(fullConfig?.server?.cors);

  // Template configuration
  const template = fullConfig?.template || {};

  // Dynamic server configuration
  const portFromConfig = fullConfig?.server?.listener?.port;
  const port = portFromConfig === 0 || portFromConfig === '0' ? 0 : portFromConfig || defaultPort;
  const host = fullConfig?.server?.listener?.host || defaultHost;

  // Subpath the instance is served under; `/` keeps the historical behaviour
  const subpath = normalizeSubpath(fullConfig?.server?.subpath ?? defaultSubpath);
  const portNumber = typeof port === 'string' ? parseInt(port, 10) : port;

  // Logger configuration
  const logLevel = fullConfig?.server?.logLevel || defaultLogLevel;
  const logFormat = fullConfig?.server?.logFormat || defaultLogFormat;
  const loggerConfig: LoggerOptions = {
    name: 'trifid-core',
    level: logLevel,
  };
  if (logFormat === 'pretty') {
    loggerConfig.transport = {
      target: 'pino-pretty',
    };
  }

  // Custom logger instance
  const logger = pino(loggerConfig);

  const server = await fastify({
    logger: false,
    trustProxy: true,
    bodyLimit: DEFAULT_BODY_LIMIT,
    ...serverOptions,
  });

  // Register fastifyCompress and add custom compressible mime-types (in addition to mime-db).
  // Only the responses are compressed: the request bodies are not decompressed, as a small
  // compressed body could inflate to a large one, bypassing the body limit.
  await server.register(fastifyCompress, {
    customTypes: /(turtle|n-triples|n-quads|trig|json)(;.+)?$/,
    globalDecompression: false,
  });

  // Add support for `application/sparql-query` content type. Fastify reads the
  // body, so that the `bodyLimit` applies to it, as to the other bodies.
  server.addContentTypeParser(
    'application/sparql-query',
    { parseAs: 'string' },
    (_request, body, done) => done(null, body),
  );

  // This can be used to pass data from multiple plugins
  const trifidLocals = new Map<string, unknown>();
  server.decorate('locals', trifidLocals);

  /**
   * Handler to add a session to the request.
   *
   * @param request Request.
   * @param _reply Reply.
   * @param done Done.
   */
  const addSessionHandler = (
    request: FastifyRequest,
    _reply: FastifyReply,
    done: (err?: Error) => void,
  ) => {
    request.session = new Map();
    done();
  };
  server.addHook('onRequest', addSessionHandler);

  // Add the CORS headers, unless CORS is disabled
  if (corsOptions) {
    server.register(fastifyCors, corsOptions);
  }

  // Track each request, so that `getRequestSignal` can tell when its client goes away
  server.addHook('onRequest', async (request, reply) => {
    trackRequestSignal(request, reply);
  });

  // Let the server close once the responses in progress are sent
  closeConnectionsWhenClosing(server);

  // Add support for cookies
  server.register(fastifyCookie);

  // Add support for Accept header parser
  server.register(fastifyAccepts);

  // Add support for `application/x-www-form-urlencoded` content type
  server.register(fastifyFormBody);

  // Template engine configuration
  const templateEngineInstance = await templateEngine(template, trifidLocals, subpath);
  const { render } = templateEngineInstance;

  // Add error and not found handlers (requires template engine to be ready)
  // The errors are logged with the logger of the instance, as the one of Fastify is disabled
  server.setErrorHandler(errorsHandler({ logger }));
  const notFoundHandlerFn = await notFoundHandler({ render, subpath });
  server.setNotFoundHandler(notFoundHandlerFn);

  // Wrapper exposed to plugins: uses reply.callNotFound() (which switches the
  // route context to the 404 context, bypassing per-route onSend hooks such as
  // compression) and waits for the raw response to be fully written before
  // resolving.  This lets async plugin handlers return safely without
  // wrapThenable racing and sending a second, empty response.
  // It resolves at once when the response is already sent, or when the client
  // is gone: `finish` and `close` will not be emitted anymore.
  const notFound = (_request: FastifyRequest, reply: FastifyReply): Promise<void> =>
    new Promise<void>((resolve) => {
      if (isResponseDone(reply)) {
        resolve();
        return;
      }
      const onDone = () => {
        reply.raw.off('finish', onDone);
        reply.raw.off('close', onDone);
        resolve();
      };
      reply.raw.once('finish', onDone);
      reply.raw.once('close', onDone);
      reply.callNotFound();
    });

  // Relative endpoint URLs resolve against the instance, which lives under the
  // subpath. The port is read once the server listens, so that a random port
  // (`0`) works too.
  const getInstanceUrl = () => {
    const address = server.server.address();
    const listeningPort =
      address !== null && typeof address === 'object' ? address.port : portNumber;
    const urlHost = host.includes(':') ? `[${host}]` : host;
    return `http://${urlHost}:${listeningPort}${subpath}`;
  };

  const plugins = await pluginsAssembler(fullConfig, additionalPlugins);
  await applyPlugins(
    {
      server,
      globals: fullConfig.globals ?? {},
      logger,
      templateEngine: templateEngineInstance,
      getInstanceUrl,
      trifidEvents,
      notFound,
      subpath,
    },
    plugins,
  );

  const start = async () => {
    // Forward server events to the Trifid plugins
    server.addHook('onListen', () => {
      trifidEvents.emit('listen');
    });

    server.addHook('onClose', () => {
      trifidEvents.emit('close');
    });

    server.addHook('onReady', () => {
      trifidEvents.emit('ready');
    });

    // Start server
    await server.listen({
      port: portNumber,
      host,
    });

    // Log server address
    const fastifyAddresses = server.addresses().map(getAddressURL);
    logger.info(`Server listening on ${fastifyAddresses.join(', ')}`);

    return server;
  };

  return {
    start,
    server,
    config: fullConfig,
  };
};

export default trifid;
