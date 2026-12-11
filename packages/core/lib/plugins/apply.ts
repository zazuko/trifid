import type { EventEmitter } from 'node:events';

import type { FastifyInstance, FastifyReply, FastifyRequest, HTTPMethods } from 'fastify';
import type { Logger } from 'pino';

import { mergeConfig } from '../config/merge.ts';
import { initQuery } from '../sparql/index.ts';
import { joinSubpath } from '../subpath.ts';
import type { SPARQLEndpointConfig } from '../sparql/index.ts';
import type {
  ConfigRecord,
  FastifyRouteHandler,
  TemplateEngineInstance,
} from '../../types/index.ts';
import { toArray } from './standardize.ts';
import type { StandardizedPlugin } from './standardize.ts';

/**
 * What the plugins of an instance share.
 */
export interface ApplyContext {
  /** The Fastify server instance. */
  server: FastifyInstance;
  /** The global settings, merged into the configuration of every plugin. */
  globals: ConfigRecord;
  /** The logger of the instance. */
  logger: Logger;
  /** The template engine of the instance. */
  templateEngine: TemplateEngineInstance;
  /** Get the URL of the instance, used to resolve relative endpoint URLs. */
  getInstanceUrl: () => string;
  /** The Trifid events emitter. */
  trifidEvents: EventEmitter;
  /** Send a 404 Not Found response. */
  notFound: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  /** The subpath the instance is served under. */
  subpath: string;
}

/**
 * The routing of a plugin.
 */
interface PluginRouting {
  paths: string[];
  hosts: string[];
  methods: string[];
}

/**
 * Mount the route handler of a plugin, on each of its paths, and on each of
 * its hosts if it has some.
 *
 * @param context The context of the instance.
 * @param name The name of the plugin.
 * @param routing The routing of the plugin.
 * @param handler The route handler.
 */
const mountRoutes = (
  { server, logger, subpath }: ApplyContext,
  name: string,
  { paths, hosts, methods }: PluginRouting,
  handler: FastifyRouteHandler,
) => {
  const method = methods as HTTPMethods[];
  // Without hosts, the routes match any host
  const routeHosts = hosts.length === 0 ? [undefined] : hosts;

  for (const host of routeHosts) {
    for (const path of paths) {
      const url = joinSubpath(subpath, path);
      logger.debug(
        `mount '${name}' plugin (methods=${method}, path=${url}${host ? `, host=${host}` : ''})`,
      );
      server.route({
        method,
        url,
        handler,
        ...(host ? { constraints: { host } } : {}),
      });
    }
  }
};

/**
 * Load the plugins, and mount their route handlers.
 *
 * @param context The context of the instance.
 * @param plugins The plugins to apply, by name, in order.
 */
const apply = async (context: ApplyContext, plugins: Array<[string, StandardizedPlugin]>) => {
  const {
    server,
    globals,
    logger,
    templateEngine,
    getInstanceUrl,
    trifidEvents,
    notFound,
    subpath,
  } = context;

  const { query: querySparql } = initQuery(
    logger,
    globals.endpoints as Record<string, SPARQLEndpointConfig> | undefined,
    getInstanceUrl,
  );

  for (const [name, plugin] of plugins) {
    const { paths, hosts, methods, module, config } = plugin;

    const pluginLogger = logger.child({ name });
    const query = querySparql(logger.child({ name: `${name}:query` }));

    const pluginConfig = {
      paths,
      hosts,
      methods,
      config: mergeConfig<Record<string, unknown>>(globals, config),
    };

    const { render, registerHelper } = templateEngine;
    const loadedPlugin = await module({
      ...pluginConfig,
      server,
      logger: pluginLogger,
      render,
      query,
      notFound,
      registerTemplateHelper: registerHelper,
      trifidEvents,
      subpath,
      getInstanceUrl,
    });

    // The routing in the configuration wins over the default one of the plugin
    const defaultConfiguration = await loadedPlugin?.defaultConfiguration?.();
    for (const key of ['paths', 'hosts', 'methods'] as const) {
      if (pluginConfig[key].length === 0) {
        pluginConfig[key] = toArray(defaultConfiguration?.[key]);
      }
    }

    const routeHandler = await loadedPlugin?.routeHandler?.();
    if (routeHandler) {
      mountRoutes(context, name, pluginConfig, routeHandler);
    }
  }
};

export default apply;
