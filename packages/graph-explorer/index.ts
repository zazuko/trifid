import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolve } from 'import-meta-resolve';
import fastifyStatic from '@fastify/static';
import { joinSubpath, serializeForScript } from 'trifid-core';

import type { FastifyReply, FastifyRequest } from 'fastify';
import type { TrifidPlugin } from 'trifid-core';

const currentDir = dirname(fileURLToPath(import.meta.url));

// SPARQL dialect presets exported by graph-explorer. They tune the queries the
// data provider issues, so the right one depends on the endpoint software.
// Keep in sync with the `*Settings` exports of the `graph-explorer` package.
const settingsPresets = [
  'RDFSettings',
  'OWLRDFSSettings',
  'OWLStatsSettings',
  'DBPediaSettings',
  'WikidataSettings',
  'QLeverSettings',
];

// Options of the Graph Explorer workspace that change what it displays. They
// are booleans, and are given to the `Workspace` component as they are; an
// option that is not configured keeps the default of graph-explorer.
const displayOptionNames = [
  'hidePanels',
  'hideToolbar',
  'hideScrollBars',
  'hideHalo',
  'hideNavigator',
  'collapseNavigator',
  'hideTutorial',
  'leftPanelInitiallyOpen',
  'rightPanelInitiallyOpen',
] as const;

/**
 * Read the display options of the workspace from the configuration.
 *
 * A value can be a boolean, or the string `true` or `false`, as given by an
 * `env:` value; any other value fails, so that a typo surfaces at startup.
 *
 * @param config The configuration of the plugin.
 * @returns The configured display options.
 */
const readDisplayOptions = (config: Record<string, unknown>): Record<string, boolean> => {
  const displayOptions: Record<string, boolean> = {};
  for (const name of displayOptionNames) {
    const value = config[name];
    if (value === undefined || value === null) {
      continue;
    }
    if (typeof value === 'boolean') {
      displayOptions[name] = value;
    } else if (value === 'true' || value === 'false') {
      displayOptions[name] = value === 'true';
    } else {
      throw new Error(`The \`${name}\` option must be a boolean, got: ${JSON.stringify(value)}`);
    }
  }
  return displayOptions;
};

const factory: TrifidPlugin = async (trifid) => {
  const { config, server, render, subpath } = trifid;
  const {
    template,
    endpointUrl,
    acceptBlankNodes: acceptBlankNodesConfig,
    dataLabelProperty: dataLabelPropertyConfig,
    schemaLabelProperty: schemaLabelPropertyConfig,
    language: languageConfig,
    languages: languagesConfig,
    settingsPreset: settingsPresetConfig,
    title: titleConfig,
  } = config;

  const view =
    typeof template === 'string' && template ? template : `${currentDir}/views/graph-explorer.hbs`;

  // Serve static files for graph-explorer
  const distPath = fileURLToPath(resolve('graph-explorer/dist', import.meta.url));
  server.register(fastifyStatic, {
    root: distPath,
    prefix: joinSubpath(subpath, '/graph-explorer/assets/'),
    decorateReply: false,
  });
  server.register(fastifyStatic, {
    root: `${currentDir}/static/`,
    prefix: joinSubpath(subpath, '/graph-explorer/static/'),
    decorateReply: false,
  });

  const endpoint = typeof endpointUrl === 'string' && endpointUrl ? endpointUrl : '/query';
  const acceptBlankNodes = !!acceptBlankNodesConfig;
  const dataLabelProperty = dataLabelPropertyConfig || 'rdfs:label';
  const schemaLabelProperty = schemaLabelPropertyConfig || 'rdfs:label';
  // The globals are merged into the configuration of every plugin: with
  // `globals.languages`, `languages` is the `default` and `supported` languages
  // of the instance, not a list of languages for Graph Explorer
  const languages = Array.isArray(languagesConfig)
    ? (languagesConfig as unknown[])
    : [
        { code: 'en', label: 'English' },
        { code: 'de', label: 'German' },
        { code: 'fr', label: 'French' },
        { code: 'it', label: 'Italian' },
      ];
  const languageCodes = languages.map((item) => (item as { code?: unknown } | null)?.code);

  /**
   * Get the language selected by default to display the labels: the
   * configured one, or else the language of the request, when it is in the
   * list of languages, or else `en`.
   *
   * @param request The request.
   * @returns The language.
   */
  const getLanguage = (request: FastifyRequest): unknown => {
    if (languageConfig) {
      return languageConfig;
    }
    const currentLanguage = request.session.get('currentLanguage');
    return languageCodes.includes(currentLanguage) ? currentLanguage : 'en';
  };
  const title = titleConfig || 'Graph Explorer';

  const settingsPreset =
    typeof settingsPresetConfig === 'string' && settingsPresetConfig
      ? settingsPresetConfig
      : 'OWLStatsSettings';
  if (!settingsPresets.includes(settingsPreset)) {
    throw new Error(
      `Unsupported settings preset '${settingsPreset}', expected one of: ${settingsPresets.join(', ')}`,
    );
  }

  const displayOptions = readDisplayOptions(config);

  return {
    defaultConfiguration: async () => {
      return {
        methods: ['GET'],
        paths: ['/graph-explorer', '/graph-explorer/'],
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
        // Enforce trailing slash, and keep the query string (such as `resources`)
        const queryIndex = request.url.indexOf('?');
        const path = queryIndex === -1 ? request.url : request.url.slice(0, queryIndex);
        if (!path.endsWith('/')) {
          const query = queryIndex === -1 ? '' : request.url.slice(queryIndex);
          // A location starting with `//` would point at another host
          reply.redirect(`/${path.replace(/^\/+/, '')}/${query}`);
          return reply;
        }

        // A root-relative path (such as `/query`) points at this instance, so it is resolved under the subpath
        const endpointPath =
          endpoint.startsWith('/') && !endpoint.startsWith('//')
            ? joinSubpath(subpath, endpoint)
            : endpoint;

        const content = await render(
          request,
          view,
          {
            // Forward all the config, serialized for the inline script
            graphExplorerConfig: serializeForScript({
              // A relative endpoint is resolved by the browser, against the URL of the page:
              // resolving it here would use the `Host` header, which the client controls
              endpointUrl: endpointPath,

              // All other configured options
              acceptBlankNodes,
              dataLabelProperty,
              schemaLabelProperty,
              language: getLanguage(request),
              languages,
              settingsPreset,
              displayOptions,
            }),
          },
          { title },
        );

        reply.type('text/html').send(content);
        return reply;
      };
      return handler;
    },
  };
};

export default factory;
