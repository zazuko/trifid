/// <reference types="@fastify/accepts" preserve="true" />
/// <reference types="@fastify/cookie" preserve="true" />

/**
 * @module trifid-core/types/index.ts
 */

import type { EventEmitter } from 'node:events';

import type { Term } from '@rdfjs/types';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Logger } from 'pino';
import type { HelperDelegate } from 'handlebars';

// Trifid Core decorates every request with a per-request session map and the
// server instance with shared locals. It also registers `@fastify/cookie` and
// `@fastify/accepts`, whose types are referenced above, so that
// `request.cookies` and `request.accepts()` are typed too. Declaring all of
// this here, in a module that is part of the emitted declarations, makes it
// apply automatically to every package that imports `trifid-core`, so plugins
// do not need their own copy or casts.
declare module 'fastify' {
  interface FastifyRequest {
    session: Map<string, unknown>;
  }
  interface FastifyInstance {
    locals: Map<string, unknown>;
  }
}

/**
 * A bag of user-provided configuration values.
 *
 * Values come from YAML/JSON config files (after resolver expansion) and are
 * therefore not statically known: consumers must narrow them before use.
 */
export type ConfigRecord = Record<string, unknown>;

/**
 * Per-request session store, decorated on the Fastify request by the core.
 */
export type SessionData = Map<string, unknown>;

/**
 * A Fastify request that carries the Trifid session.
 *
 * @deprecated Every `FastifyRequest` has the `session`: use `FastifyRequest`.
 */
export type RequestWithSession = FastifyRequest;

/**
 * The supported log levels.
 */
export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';

/**
 * The supported log formats.
 */
export type LogFormat = 'pretty' | 'json';

/**
 * Trifid Plugin Configuration.
 */
export interface TrifidPluginConfig {
  /** The order of the plugin (for loading them). */
  order?: number;
  /** The NPM module of the plugin. */
  module?: string;
  /** The paths to apply the plugin to. */
  paths?: string | string[];
  /** The HTTP methods to apply the plugin to. */
  methods?: string | string[];
  /** The hosts to apply the plugin to. */
  hosts?: string | string[];
  /** The plugin configuration. */
  config?: ConfigRecord;
}

/**
 * Cross-Origin Resource Sharing (CORS) configuration of the server.
 */
export interface TrifidCorsConfig {
  /**
   * The origins (such as `https://example.com`) whose pages can read the
   * responses; a string can hold several origins, separated by commas.
   * Without origins, or with `*`, any origin can read them.
   */
  origins?: string | string[];
  /**
   * Allow the browsers to send cookies and authorization with the requests of
   * the allowed origins (`Access-Control-Allow-Credentials: true`). It needs
   * a list of origins, without `*`. Defaults to `false`.
   */
  credentials?: boolean;
}

/**
 * Trifid server configuration.
 */
export interface TrifidServerConfig {
  /** Fastify server listener. */
  listener?: {
    /** The host to listen on. */
    host?: string;
    /** The port to listen on. */
    port?: number | string;
  };
  /**
   * Serve the instance under a subpath instead of the root of the domain
   * (e.g. `/SUBPATH`). Defaults to `/`.
   */
  subpath?: string;
  /** The log level. */
  logLevel?: LogLevel;
  /** The log format. */
  logFormat?: LogFormat;
  /**
   * Cross-Origin Resource Sharing: `false` disables it, and an object
   * restricts it to some origins. By default, any origin can read the
   * responses, without credentials.
   */
  cors?: boolean | TrifidCorsConfig;
  /** Server options. */
  options?: ConfigRecord;
}

/**
 * Trifid configuration.
 */
export interface TrifidConfig {
  /** Fastify server. */
  server?: TrifidServerConfig;
  /** Global settings. */
  globals?: ConfigRecord;
  /** Template settings. */
  template?: ConfigRecord;
  /**
   * Plugins, by name. A plugin set to `null` is disabled: it removes the
   * plugin of the same name of an extended configuration, or a built-in one.
   */
  plugins?: Record<string, TrifidPluginConfig | null>;
}

/**
 * Object that have an optional `extends` field.
 */
export interface ObjectWithExtends {
  /** The configuration to extend. */
  extends?: string[];
}

/**
 * Trifid configuration with `extends` field.
 */
export type TrifidConfigWithExtends = TrifidConfig & ObjectWithExtends;

/**
 * Fastify route handler.
 */
export type FastifyRouteHandler = (
  request: FastifyRequest,
  reply: FastifyReply,
) => void | Promise<void>;

/**
 * Render a view to an HTML string.
 */
export type RenderFunction = (
  request: FastifyRequest,
  templatePath: string,
  context: ConfigRecord,
  options?: ConfigRecord,
) => Promise<string>;

/**
 * Register a template helper, that can be used by the template engine.
 */
export type RegisterTemplateHelper = (name: string, fn: HelperDelegate) => void;

/**
 * A ready-to-use template engine instance.
 */
export interface TemplateEngineInstance {
  /** Render a view to an HTML string. */
  render: RenderFunction;
  /** Register a template helper. */
  registerHelper: RegisterTemplateHelper;
}

/**
 * The Fastify server instance, decorated with the Trifid locals.
 *
 * @deprecated Every `FastifyInstance` has the `locals`: use `FastifyInstance`.
 */
export type TrifidServer = FastifyInstance;

/**
 * Trifid Plugin Argument.
 */
export interface TrifidPluginArgument {
  /** The paths to apply the plugin to. */
  paths?: string[];
  /** The HTTP methods to apply the plugin to. */
  methods?: string[];
  /** The hosts to apply the plugin to. */
  hosts?: string[];
  /** The logger instance. */
  logger: Logger;
  /** The Fastify server instance. */
  server: FastifyInstance;
  /** The Trifid configuration. */
  config: ConfigRecord;
  /**
   * The subpath the instance is served under, normalized so that it always
   * starts and ends with a slash (`/` by default).
   */
  subpath: string;
  /**
   * Get the URL of the instance, including its subpath (such as
   * `http://0.0.0.0:8080/SUBPATH/`), built from the listener configuration and
   * the port the instance listens on; call it once the instance has started.
   *
   * Resolve relative endpoint URLs against it rather than against the URL of
   * the request, whose host comes from the `Host` or `X-Forwarded-Host`
   * header, which the client controls.
   */
  getInstanceUrl: () => string;
  /** The render function. */
  render: RenderFunction;
  /** The SPARQL query function. */
  query: TrifidQuery;
  /** The Trifid events emitter. */
  trifidEvents: EventEmitter;
  /** Send a 404 Not Found response using the core's registered handler. */
  notFound: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  /** Register a template helper, that can be used by the template engine. */
  registerTemplateHelper: RegisterTemplateHelper;
}

/**
 * Trifid Plugin Setup.
 */
export interface TrifidPluginSetup {
  /** Default configurations for this plugin. */
  defaultConfiguration?: () => Promise<TrifidPluginConfig>;
  /** Route handler. */
  routeHandler?: () => Promise<FastifyRouteHandler>;
}

/**
 * Trifid Plugin.
 */
export type TrifidPlugin = (trifid: TrifidPluginArgument) => Promise<TrifidPluginSetup | void>;

/**
 * A string to replace in the results of a SPARQL query.
 */
export interface RewriteResponseOptions {
  /** The string to find. */
  find: string;
  /** The string to replace it with. */
  replace: string;
}

/**
 * How a query is sent to the endpoint, as in the SPARQL protocol:
 *
 * - `get`: in the query string of a `GET` request;
 * - `postUrlencoded`: in a `POST` request, as an `application/x-www-form-urlencoded` form;
 * - `postDirect`: in a `POST` request, as an `application/sparql-query` body.
 */
export type QueryOperation = 'get' | 'postUrlencoded' | 'postDirect';

/**
 * Options of a SPARQL query, sent to a given endpoint.
 */
export interface QueryOptions {
  /** Is it an ASK query? */
  ask?: boolean;
  /** Is it a SELECT query? */
  select?: boolean;
  /** Headers to use in the request. */
  headers?: Record<string, string>;
  /** Replace strings in the response. */
  rewriteResponse?: RewriteResponseOptions[];
  /**
   * A signal to abort the query, such as `getRequestSignal(request)`, which is
   * aborted when the client goes away before the response is complete. The
   * query then rejects with an `AbortError`, or its response stream fails with
   * it. Prefer it to `request.signal`, which Fastify aborts as soon as the body
   * of a `POST` request has been read.
   */
  signal?: AbortSignal;
  /**
   * How the query is sent: `get` by default, or the one configured for the
   * endpoint. A `POST` keeps long queries out of the URL, which servers and
   * proxies limit in length, but HTTP caches usually only cache `GET` requests.
   */
  operation?: QueryOperation;
}

/**
 * Options accepted by a Trifid SPARQL query.
 */
export interface TrifidQueryOptions extends QueryOptions {
  /** The configured endpoint to query (defaults to `default`). */
  endpoint?: string;
}

/**
 * A row of the results of a SELECT query: the bound variables, by name.
 */
export type QueryResultRow = Record<string, Term>;

/**
 * The result of a CONSTRUCT or DESCRIBE query: the response, as a stream.
 */
export interface QueryResult {
  /** The response body, with the `rewriteResponse` replacements applied. */
  response: NodeJS.ReadableStream;
  /** The content type of the response, as sent by the endpoint. */
  contentType: string;
}

/**
 * The result of a SPARQL query, depending on its kind.
 */
export type AnyQueryResult = boolean | QueryResultRow[] | QueryResult;

/**
 * Trifid Query: run a SPARQL query against a configured endpoint.
 *
 * - with `ask: true`, it resolves to the boolean result;
 * - with `select: true`, it resolves to the result rows;
 * - otherwise, it resolves to the response stream and its content type.
 */
export interface TrifidQuery {
  (query: string, options: TrifidQueryOptions & { ask: true }): Promise<boolean>;
  (
    query: string,
    options: TrifidQueryOptions & { ask?: false; select: true },
  ): Promise<QueryResultRow[]>;
  (
    query: string,
    options?: TrifidQueryOptions & { ask?: false; select?: false },
  ): Promise<QueryResult>;
  (query: string, options?: TrifidQueryOptions): Promise<AnyQueryResult>;
}
