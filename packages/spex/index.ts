import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolve } from 'import-meta-resolve';
import fastifyStatic from '@fastify/static';
import { getRequestUrl, joinSubpath, serializeForScript } from 'trifid-core';

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ConfigRecord, RenderFunction, TrifidPlugin } from 'trifid-core';

const __dirname = dirname(fileURLToPath(import.meta.url));

const defaults = {
  template: join(__dirname, 'views/index.hbs'),
};

/**
 * User-provided options for the SPEX plugin.
 */
interface SpexUserOptions {
  url: string | null;
  user: string | null;
  password: string | null;
  graph: string | null;
  prefixes: string[];
  forceIntrospection: boolean;
}

const defaultOptions: SpexUserOptions = {
  url: null,
  user: null,
  password: null,
  graph: null,
  prefixes: [],
  forceIntrospection: false,
};

/**
 * Create Plugin.
 *
 * @param server Fastify server instance.
 * @param config Plugin configuration.
 * @param render Trifid render function.
 * @param subpath Subpath the instance is served under.
 */
const createPlugin = async (
  server: FastifyInstance,
  config: ConfigRecord,
  render: RenderFunction,
  subpath: string,
) => {
  const options = { ...defaultOptions, ...(config as Partial<SpexUserOptions>) };
  const spexOptions = {
    sparqlEndpoint: options.url,
    username: options.user,
    password: options.password,
    forceIntrospection: options.forceIntrospection,
    namedGraph: options.graph,
    prefixes: options.prefixes,
  };

  const template = typeof config.template === 'string' ? config.template : defaults.template;

  // Serve static files from SPEX dist folder
  const distPath = dirname(fileURLToPath(resolve('@zazuko/spex', import.meta.url)));
  server.register(fastifyStatic, {
    root: distPath,
    prefix: joinSubpath(subpath, '/spex/static/'),
    decorateReply: false,
    // The bundle is a `.cjs` file, which would be served as `application/node`:
    // browsers refuse to run it as a script with `X-Content-Type-Options: nosniff`
    setHeaders: (reply, path) => {
      if (path.endsWith('.cjs')) {
        reply.header('content-type', 'text/javascript; charset=utf-8');
      }
    },
  });

  /**
   * Route handler.
   *
   * @param request Request.
   * @param reply Reply.
   */
  const handler = async (request: FastifyRequest, reply: FastifyReply) => {
    const fullUrl = getRequestUrl(request);
    const fullUrlObject = new URL(fullUrl);
    const fullUrlPathname = fullUrlObject.pathname;

    // Enforce trailing slash. The redirect is a path on this instance: a single
    // leading slash, as a Location starting with `//` would lead to another host.
    if (fullUrlPathname.slice(-1) !== '/') {
      reply.redirect(`/${fullUrlPathname.replace(/^\/+/, '')}/`);
      return reply;
    }

    // A root-relative path (such as `/query`) points at this instance, so it is resolved under the subpath.
    // A relative endpoint is resolved by the browser, against the URL of the page: resolving it here would
    // use the `Host` header, which the client controls.
    const configuredEndpoint = spexOptions.sparqlEndpoint || '/query';
    const sparqlEndpoint =
      configuredEndpoint.startsWith('/') && !configuredEndpoint.startsWith('//')
        ? joinSubpath(subpath, configuredEndpoint)
        : configuredEndpoint;

    const content = await render(
      request,
      template,
      {
        options: serializeForScript({ ...spexOptions, sparqlEndpoint }),
      },
      { title: 'SPEX' },
    );

    reply.type('text/html').send(content);
    return reply;
  };
  return handler;
};

const trifidFactory: TrifidPlugin = async (trifid) => {
  const { server, config, render, subpath } = trifid;

  return {
    defaultConfiguration: async () => {
      return {
        methods: ['GET'],
        paths: ['/spex', '/spex/'],
      };
    },
    routeHandler: async () => createPlugin(server, config, render, subpath),
  };
};

export default trifidFactory;
export { createPlugin };
