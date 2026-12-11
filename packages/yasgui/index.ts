import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

import { resolve } from 'import-meta-resolve';
import fastifyStatic from '@fastify/static';
import { getRequestUrl, joinSubpath, serializeForScript } from 'trifid-core';

import type { FastifyReply, FastifyRequest } from 'fastify';
import type { TrifidPlugin } from 'trifid-core';

const currentDir = dirname(fileURLToPath(import.meta.url));

const trifidFactory: TrifidPlugin = async (trifid) => {
  const { config, render, server, subpath } = trifid;
  const { template, endpointUrl, urlShortener, catalog, defaultQuery, mapKind } = config;

  const endpoint = typeof endpointUrl === 'string' && endpointUrl ? endpointUrl : '/query';
  const view =
    typeof template === 'string' && template ? template : `${currentDir}/views/yasgui.hbs`;

  const catalogOption = catalog || [];
  if (!Array.isArray(catalogOption)) {
    throw new Error('"catalog" option must be an array');
  }

  const defaultQueryOption = defaultQuery || '';
  const mapKindOption = typeof mapKind === 'string' ? mapKind : 'default';
  if (!['default', 'swisstopo'].includes(mapKindOption)) {
    throw new Error('Unsupported map kind');
  }

  // Serve static files for YASGUI
  const yasguiPath = fileURLToPath(resolve('@zazuko/yasgui/build', import.meta.url));
  server.register(fastifyStatic, {
    root: yasguiPath,
    prefix: joinSubpath(subpath, '/yasgui-dist/'),
    decorateReply: false,
  });

  // Serve files from the public directory
  const publicDirectory = new URL('public/', import.meta.url);
  const publicPath = fileURLToPath(publicDirectory);
  server.register(fastifyStatic, {
    root: publicPath,
    prefix: joinSubpath(subpath, '/yasgui-public/'),
    decorateReply: false,
  });

  // Serve static files for custom plugins
  const pluginsUrl = new URL('build/', import.meta.url);
  const pluginsPath = fileURLToPath(pluginsUrl);
  server.register(fastifyStatic, {
    root: pluginsPath,
    prefix: joinSubpath(subpath, '/yasgui-plugins/'),
    decorateReply: false,
  });

  return {
    defaultConfiguration: async () => {
      return {
        methods: ['GET'],
        paths: ['/sparql', '/sparql/'],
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
        const endpointPath =
          endpoint.startsWith('/') && !endpoint.startsWith('//')
            ? joinSubpath(subpath, endpoint)
            : endpoint;

        // The values used in the inline script are serialized with `serializeForScript`
        const content = await render(
          request,
          view,
          {
            endpoint: serializeForScript(endpointPath),
            catalog: serializeForScript(catalogOption),
            defaultQuery: serializeForScript(defaultQueryOption),
            urlShortener,
            mapKind: mapKindOption,
            // Kept for custom templates
            endpointUrl: endpointPath,
            catalogueEndpoints: serializeForScript([...catalogOption, endpointPath]),
          },
          { title: 'YASGUI' },
        );

        reply.type('text/html').send(content);
        return reply;
      };
      return handler;
    },
  };
};

export default trifidFactory;
