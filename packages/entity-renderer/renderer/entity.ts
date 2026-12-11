import { render as renderWebComponent } from '@lit-labs/ssr';
import { DEFAULT_LABEL_PROPERTIES } from '@zazuko/rdf-entity-webcomponent/src/builder/entityBuilder.js';
import { getLabel } from '@zazuko/rdf-entity-webcomponent/src/builder/labels.js';
import { ns } from '@zazuko/rdf-entity-webcomponent/src/namespaces.js';
import { getBuilderOptions } from '@zazuko/rdf-entity-webcomponent/src/options.js';
import type { BuilderOptions } from '@zazuko/rdf-entity-webcomponent/src/types.js';
import rdf from '@zazuko/env';
import { getQueryParameter } from '../lib/queryParameters.ts';
import { LabelLoader } from './labels/labelLoader.ts';
import { TrifidResourceDescription } from './web-component/TrifidResourceDescription.ts';

const DEFAULTS = {
  compactMode: true,
  technicalCues: true,
  simplifiedMode: false,
  showImages: true,
  labelProperties: DEFAULT_LABEL_PROPERTIES,
  preferredLanguages: ['en', 'fr', 'de', 'it'],
  highlightLanguage: 'en',
  embedBlankNodes: true,
  embedNamedNodes: false,
  embedLists: true,
  debug: false,
  maxLevel: 3,
};

const toBoolean = (val: unknown) => {
  if (val === 'false') {
    return false;
  }
  if (val === 'true') {
    return true;
  }
  return undefined;
};

/**
 * Read the `labelProperties` option: a list of IRIs, as strings or as terms.
 *
 * @param value The value coming from the configuration.
 * @returns The label properties, as named nodes.
 */
const parseLabelProperties = (value: unknown) => {
  if (value === undefined || value === null) {
    return DEFAULT_LABEL_PROPERTIES;
  }
  const values = typeof value === 'string' ? [value] : value;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('The `labelProperties` configuration must be a non-empty list of IRIs');
  }
  return values.map((property) => {
    if (typeof property === 'string') {
      return rdf.namedNode(property);
    }
    if (property?.termType === 'NamedNode') {
      return property;
    }
    throw new Error('The `labelProperties` configuration must be a non-empty list of IRIs');
  });
};

/**
 * The options that the web component turns into terms, as configured in the
 * plugin configuration: the property order, and the options of the rich
 * literals (Markdown, HTML and XML). They have the same names as the
 * attributes of the web component.
 */
const webComponentOptionNames = {
  boolean: ['renderMarkdown', 'renderHtml', 'renderXml'],
  list: [
    'propertyOrder',
    'markdownDatatypes',
    'markdownProperties',
    'markdownFeatures',
    'htmlDatatypes',
    'htmlProperties',
    'htmlFeatures',
    'xmlDatatypes',
    'xmlProperties',
    'xmlFeatures',
  ],
} as const;

/**
 * Read the property order and the options of the rich literals (Markdown, HTML
 * and XML) from the plugin configuration, and turn them into the options of
 * the renderer: the properties and datatypes, given as IRIs or prefixed names,
 * become terms.
 *
 * The rendering of each format is disabled by default; the default datatypes
 * and features are the ones of `@zazuko/rdf-entity-webcomponent`.
 *
 * @param options The plugin configuration.
 * @returns The `propertyOrder`, `markdown`, `html` and `xml` options of the renderer.
 */
const parseWebComponentOptions = (
  options: Record<string, unknown>,
): Required<Pick<BuilderOptions, 'propertyOrder' | 'markdown' | 'html' | 'xml'>> => {
  const webComponentOptions: Record<string, unknown> = {};

  for (const name of webComponentOptionNames.boolean) {
    const value = options[name];
    if (value === undefined || value === null) {
      continue;
    }
    if (typeof value !== 'boolean') {
      throw new Error(`The \`${name}\` configuration must be a boolean`);
    }
    webComponentOptions[name] = value;
  }

  for (const name of webComponentOptionNames.list) {
    const value = options[name];
    if (value === undefined || value === null) {
      continue;
    }
    const values = typeof value === 'string' ? [value] : value;
    if (!Array.isArray(values) || !values.every((item) => typeof item === 'string')) {
      throw new Error(`The \`${name}\` configuration must be a list of strings`);
    }
    webComponentOptions[name] = values;
  }

  // `getBuilderOptions` always sets these options, but its result is typed as partial
  const { propertyOrder, markdown, html, xml } = getBuilderOptions(
    webComponentOptions,
  ) as Required<BuilderOptions>;
  return { propertyOrder, markdown, html, xml };
};

/**
 * Compute the rendering options for a request: the configured options,
 * overridden by the query parameters of the request.
 *
 * @param req The request.
 * @param options The configured options.
 * @returns The rendering options.
 */
const getRendererConfig = (req: any, options: Record<string, any> = {}) => {
  const currentLanguage =
    req.session.get('currentLanguage') || req.session.get('defaultLanguage') || 'en';
  const rendererConfig: Record<string, any> = { ...DEFAULTS, ...options };
  rendererConfig.labelProperties = parseLabelProperties(options.labelProperties);
  Object.assign(rendererConfig, parseWebComponentOptions(options));

  // Honor parameters in the request
  const param = (name: string) => getQueryParameter(req.query, name);

  const technicalCues = param('technicalCues');
  if (technicalCues !== undefined) {
    rendererConfig.technicalCues = toBoolean(technicalCues);
  }

  const embedNamedNodes = param('embedNamedNodes');
  if (embedNamedNodes !== undefined) {
    rendererConfig.embedNamedNodes = toBoolean(embedNamedNodes);
  }

  const embedBlankNodes = param('embedBlankNodes');
  if (embedBlankNodes !== undefined) {
    rendererConfig.embedBlankNodes = toBoolean(embedBlankNodes);
  }

  const embedLists = param('embedLists');
  if (embedLists !== undefined) {
    rendererConfig.embedLists = toBoolean(embedLists);
  }

  // An invalid depth is ignored: it would remove the limit
  const maxLevel = param('maxLevel');
  if (maxLevel !== undefined && /^\d{1,3}$/.test(maxLevel) && parseInt(maxLevel, 10) > 0) {
    rendererConfig.maxLevel = parseInt(maxLevel, 10);
  }

  const debug = param('debug');
  if (debug !== undefined) {
    rendererConfig.debug = toBoolean(debug);
  }

  // The requested language comes first, followed by the configured ones
  const lang = param('lang');
  if (lang) {
    rendererConfig.preferredLanguages = [
      lang,
      ...rendererConfig.preferredLanguages.filter((value: string) => value !== lang),
    ];
  }

  // The language the user asked for (with the `lang` query parameter, earlier
  // with the `i18n` cookie, or with the preferences of the browser) wins over
  // the configured `highlightLanguage`, which replaces the default language
  const languageSource = req.session.get('languageSource');
  const isUserLanguage = languageSource !== undefined && languageSource !== 'default';
  rendererConfig.highlightLanguage =
    param('highlightLanguage') ||
    (isUserLanguage ? currentLanguage : options.highlightLanguage || currentLanguage);

  const compactMode = param('compactMode');
  if (compactMode !== undefined) {
    rendererConfig.compactMode = toBoolean(compactMode);
  }

  if (rendererConfig.compactMode !== undefined) {
    rendererConfig.groupValuesByProperty = rendererConfig.compactMode;
    rendererConfig.groupPropertiesByValue = rendererConfig.compactMode;
  }

  const simplifiedMode = param('simplifiedMode');
  if (simplifiedMode !== undefined) {
    rendererConfig.simplifiedMode = toBoolean(simplifiedMode);
  }

  if (rendererConfig.simplifiedMode) {
    rendererConfig.ignoreProperties = rdf.termSet([ns.rdf.type, ...rendererConfig.labelProperties]);
  }

  return rendererConfig;
};

/**
 * Render HTML.
 */
const createEntityRenderer = ({
  options = {},
  logger,
  query,
}: {
  options?: Record<string, any>;
  logger?: any;
  query?: any;
}) => {
  // Fail at startup if the label properties, the property order or the rich literal options are invalid
  parseLabelProperties(options.labelProperties);
  parseWebComponentOptions(options);

  return async (
    req: any,
    { dataset, rewriteResponse, replaceIri, entityRoot, headers, signal }: any,
  ) => {
    const rendererConfig = getRendererConfig(req, options);

    // rendererConfig.showImages = true

    const term = rdf.namedNode(entityRoot);
    logger?.debug(`Entity root: ${entityRoot}`);
    // logger?.debug(
    //   `Effective renderer config: ${JSON.stringify(rendererConfig, null, 2)}`)
    const foundQuad = [...dataset].find((quad: any) => quad.subject.equals(term));
    const cf = rdf.clownface({ dataset, term: foundQuad ? term : undefined } as any);

    rendererConfig.metadata = {};

    const externalLabels = rdf.clownface({ dataset: rdf.dataset() });
    // If a labelLoader is configured, try to fetch the labels
    if (options.labelLoader) {
      const labelLoader = new LabelLoader({
        ...options.labelLoader,
        query,
        headers,
        replaceIri,
        rewriteResponse,
        logger,
        signal,
      });
      const quadChunks = await labelLoader.tryFetchAll(cf);

      quadChunks.forEach((chunk) => {
        externalLabels.dataset.addAll(chunk);
      });
    }
    rendererConfig.externalLabels = externalLabels;

    const resourceWebComponent = TrifidResourceDescription(cf, rendererConfig);
    const stringIterator = renderWebComponent(resourceWebComponent);
    const entityHtml = Array.from(stringIterator).join('');

    const entityLabel = cf.term
      ? getLabel(rdf.clownface({ dataset, term: cf.term }), {
          labelProperties: rendererConfig.labelProperties,
          preferredLanguages: rendererConfig.preferredLanguages,
          highlightLanguage: rendererConfig.highlightLanguage,
          externalLabels: rendererConfig.externalLabels,
        })?.value
      : '';
    const entityUrl = cf.term?.value;
    logger?.debug(`Label for term: ${entityUrl}: ${entityLabel}`);

    return {
      entityHtml,
      entityLabel,
      entityUrl,
    };
  };
};

export { createEntityRenderer, getRendererConfig, parseWebComponentOptions };
