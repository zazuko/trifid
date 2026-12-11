import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { metrics } from '@opentelemetry/api';
import { parsers } from '@rdfjs/formats-common';
import rdf from '@zazuko/env';
import {
  getRequestSignal,
  getRequestUrl,
  joinSubpath,
  sparqlGetRewriteConfiguration,
  sparqlSerializeQuadStream,
  sparqlSupportedTypes,
} from 'trifid-core';

import type { FastifyReply, FastifyRequest } from 'fastify';
import type { TrifidPlugin } from 'trifid-core';

import { defaultConfiguration } from './lib/config.ts';
import { getAcceptHeader } from './lib/headers.ts';
import { checkDatasetBaseUrl } from './lib/base.ts';
import { isSafeIri } from './lib/iri.ts';
import {
  InvalidPageError,
  loadCollectionPage,
  parseCollectionPaging,
  renderPageNavigation,
} from './lib/collection.ts';
import { streamNTriples } from './lib/ntriples.ts';
import { EndpointError, fromEndpoint } from './lib/endpoint.ts';
import { getQueryParameter } from './lib/queryParameters.ts';
import { persistRenderingOptions } from './lib/renderingOptions.ts';

import { createEntityRenderer } from './renderer/entity.ts';
import { createMetadataProvider } from './renderer/metadata.ts';

const meter = metrics.getMeter('entity-renderer');
const dereferencedCounter = meter.createCounter('sparql_entities_dereferenced_total', {
  description: 'Number of entities dereferenced in total',
});
const redirectedCounter = meter.createCounter('sparql_entities_redirected_total', {
  description: 'Number of entities redirected in total',
});

const currentDir = dirname(fileURLToPath(import.meta.url));

const DEFAULT_ENDPOINT_NAME = 'default';

const replaceIriInQuery = (query: string, iri: string) => {
  return query.split('{{iri}}').join(iri);
};

const fixContentTypeHeader = (contentType: string) => {
  return (contentType.split(';')[0] ?? '').trim().toLocaleLowerCase();
};

const factory: TrifidPlugin = async (trifid) => {
  const { render, logger, query, notFound, subpath } = trifid;
  // The entity-renderer configuration is highly dynamic; values are narrowed
  // where it matters and otherwise treated as opaque.
  const config = trifid.config as Record<string, any>;
  const mergedConfig: Record<string, any> = { ...defaultConfiguration, ...config };
  const rememberRenderingOptions = [true, 'true'].includes(mergedConfig.persistRenderingOptions);
  const entityRenderer = createEntityRenderer({ options: config, logger, query });
  const metadataProvider = createMetadataProvider({
    options: mergedConfig,
    query,
    logger,
  });

  const {
    path,
    ignorePaths,
    rewrite: rewriteConfigValue,
    datasetBaseUrl: datasetBaseUrlValue,
    allowEndpointSwitch: allowEndpointSwitchConfigValue,
  } = config;
  const allowEndpointSwitch = `${allowEndpointSwitchConfigValue}` === 'true';
  const entityTemplatePath = path || `${currentDir}/views/render.hbs`;
  const collectionPaging = parseCollectionPaging(config.collectionPaging);
  const datasetBaseUrls = checkDatasetBaseUrl(logger, datasetBaseUrlValue);

  // Map of dataset base URLs with their rewrite configuration.
  const dbu = new Map<
    string,
    {
      rewrite: boolean;
      replaceIri: (iri: string) => string;
      iriOrigin: (iri: string) => string;
      datasetBaseUrl: string;
    }
  >();
  if (datasetBaseUrls.length === 0) {
    // Without a dataset base URL, there is nothing to rewrite: `auto` disables
    // the rewriting, and `true` fails, as there is no value to replace
    sparqlGetRewriteConfiguration(rewriteConfigValue, undefined, subpath);
    dbu.set('default', {
      rewrite: false,
      replaceIri: (iri) => iri,
      iriOrigin: (iri) => iri,
      datasetBaseUrl: '',
    });
    logger.debug('No datasetBaseUrl provided, no rewriting will be done');
  }
  datasetBaseUrls.forEach((value) => {
    const rewriteConfig = sparqlGetRewriteConfiguration(rewriteConfigValue, value, subpath);
    // Just to have all the fields explicitly defined
    const { rewrite: rewriteValue, replaceIri, iriOrigin, datasetBaseUrl } = rewriteConfig;
    dbu.set(value, {
      rewrite: rewriteValue,
      replaceIri,
      iriOrigin,
      datasetBaseUrl: datasetBaseUrl ?? '',
    });

    logger.debug(
      `Rewriting is ${rewriteValue ? 'enabled' : 'disabled'} for '${value}' dataset base URL`,
    );
  });

  const additionalRewritesConfig = config.additionalRewrites || [];
  if (!Array.isArray(additionalRewritesConfig)) {
    throw new Error('The `additionalRewrites` configuration must be an array');
  }
  const additionalRewrites = additionalRewritesConfig.map((value: any) => {
    if (typeof value === 'string') {
      return { find: value };
    }
    if (!value || !value.find) {
      throw new Error('Each additional rewrite must have a `find` value');
    }
    return value;
  });

  // If `ignorePaths` is not provided or invalid, we configure some defaults values;
  // the paths are compared with the full path of the request, which includes the subpath
  let ignoredPaths = ignorePaths;
  if (!ignorePaths || !Array.isArray(ignorePaths)) {
    ignoredPaths = [joinSubpath(subpath, '/query')];
  }

  // The queries of the handler itself: their failures are failures of the endpoint
  const endpointQuery = ((...args: Parameters<typeof query>) =>
    fromEndpoint(query(...args))) as typeof query;

  return {
    defaultConfiguration: async () => {
      return {
        methods: ['GET'],
        paths: ['/*'],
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
        /**
         * Answer an error: a failure of the endpoint with a `502 Bad Gateway`,
         * and not with a `404 Not Found` that a cache could keep. The other
         * errors are given to the errors handler of Trifid.
         *
         * @param e The error.
         * @returns The reply.
         */
        const answerError = (e: unknown) => {
          if (e instanceof InvalidPageError) {
            reply.code(400).type('text/plain').send(e.message);
            return reply;
          }
          if (getRequestSignal(request).aborted) {
            // The client went away, which aborted the queries: there is no one to answer
            logger.debug('The client went away before the entity was rendered');
            return reply;
          }
          if (e instanceof EndpointError) {
            logger.error(e);
            reply.code(502).type('text/plain').send('Bad Gateway');
            return reply;
          }
          throw e;
        };

        const currentPath = request.url.split('?')[0];
        // Check if it is a path that needs to be ignored (check of type is already done at the load of the plugin)
        if (ignoredPaths.includes(currentPath)) {
          await notFound(request, reply);
          return;
        }

        // The rendering options given earlier by the user apply, unless the
        // request gives them again
        if (rememberRenderingOptions) {
          persistRenderingOptions(request, reply);
        }
        // Get the endpoint name from the query parameter or from the cookie (if allowed)
        const savedEndpointName = request.cookies.endpointName || DEFAULT_ENDPOINT_NAME;
        const endpointName = (
          getQueryParameter(request.query, 'endpoint') || savedEndpointName
        ).replace(/[^a-z0-9-]/gi, '');

        const i18nValue = `${request.session.get('currentLanguage') || 'en'}`.replace(
          /[^a-z0-9-]/gi,
          '',
        );

        // To avoid any languge issues, we will forward the i18n cookie to the SPARQL endpoint + add the endpointName cookie
        const queryHeaders = {
          cookie: `i18n=${i18nValue}${allowEndpointSwitch && endpointName !== DEFAULT_ENDPOINT_NAME ? `; endpointName=${endpointName}` : ''}`,
        };

        // Get the expected format from the Accept header or from the `format` query parameter
        const acceptHeader = getAcceptHeader(
          request as { query?: Record<string, unknown>; headers?: Record<string, unknown> },
        );

        // Generate the IRI we expect
        const fullUrl = getRequestUrl(request);
        const iriUrl = new URL(fullUrl);
        iriUrl.search = '';
        iriUrl.searchParams.forEach((_value, key) => iriUrl.searchParams.delete(key));
        const iriUrlString = iriUrl.toString();

        let iri: string | undefined;
        let iriOrigin: ((iri: string) => string) | undefined;
        let replaceIri: ((iri: string) => string) | undefined;
        let rewriteValue: boolean | undefined;
        let datasetBaseUrl: string | undefined;
        let isContainer: boolean | undefined;
        for (const [_key, value] of dbu) {
          if (iri !== undefined) {
            break;
          }

          const tmpIri = value.replaceIri(iriUrlString);
          if (!isSafeIri(tmpIri)) {
            logger.debug(`IRI value cannot be used in a query: ${tmpIri}`);
            continue;
          }
          const tmpIsContainer = mergedConfig.resourceNoSlash && tmpIri.endsWith('/');
          logger.debug(
            `IRI value: ${tmpIri}${value.rewrite ? ' (rewritten)' : ''} - is container: ${tmpIsContainer ? 'true' : 'false'}`,
          );

          // Check if the IRI exists in the dataset ; if so, use it for the rest of the process
          const askQuery = tmpIsContainer
            ? mergedConfig.containerExistsQuery
            : mergedConfig.resourceExistsQuery;
          let exists;
          try {
            exists = await endpointQuery(replaceIriInQuery(askQuery, tmpIri), {
              ask: true,
              headers: queryHeaders,
              signal: getRequestSignal(request),
            });
          } catch (e) {
            return answerError(e);
          }
          if (exists) {
            iriOrigin = value.iriOrigin;
            replaceIri = value.replaceIri;
            rewriteValue = value.rewrite;
            datasetBaseUrl = value.datasetBaseUrl;
            isContainer = tmpIsContainer;
            iri = tmpIri;
            logger.debug(`IRI found: ${iri}`);
            break;
          }
        }

        const rewriteResponse = rewriteValue
          ? [
              ...additionalRewrites.map(({ find, replace }: any) => {
                if (!replace) {
                  return { find, replace: iriOrigin!(iriUrlString) };
                } else {
                  return { find, replace };
                }
              }),
              { find: datasetBaseUrl, replace: iriOrigin!(iriUrlString) },
            ]
          : [];

        // If the IRI is not found, we return a 404
        if (!iri) {
          await notFound(request, reply);
          return;
        }

        try {
          // Check if there is a redirect for the IRI
          if (mergedConfig.followRedirects) {
            const redirect = await endpointQuery(
              replaceIriInQuery(mergedConfig.redirectQuery, iri),
              {
                ask: false,
                select: true, // Force the parsing of the response
                rewriteResponse,
                headers: queryHeaders,
                signal: getRequestSignal(request),
              },
            );
            const entityRedirect = redirect[0];
            if (entityRedirect) {
              const { responseCode, location } = entityRedirect;
              if (responseCode && location && responseCode.value && location.value) {
                logger.debug(
                  `Redirecting <${iri}> to <${location.value}> (HTTP ${responseCode.value})`,
                );
                redirectedCounter.add(1, {
                  response_code: responseCode.value,
                  endpoint_name: endpointName,
                  kind: 'sparql',
                });
                reply.status(parseInt(responseCode.value, 10)).redirect(location.value);
                return reply;
              } else {
                logger.warn('Redirect query did not return the expected results');
              }
            }
          }

          // The HTML page of a collection shows one page of its members
          const page =
            collectionPaging && !isContainer && !sparqlSupportedTypes.includes(acceptHeader)
              ? await loadCollectionPage({
                  query: endpointQuery,
                  config: collectionPaging,
                  iri,
                  searchParams: new URL(request.url, 'http://localhost').searchParams,
                  rewriteResponse,
                  headers: queryHeaders,
                  signal: getRequestSignal(request),
                  logger,
                })
              : undefined;

          let dataset;
          if (page) {
            dataset = page.dataset;
          } else {
            // Get the entity from the dataset
            const describeQuery = isContainer
              ? mergedConfig.containerGraphQuery
              : mergedConfig.resourceGraphQuery;
            const describeQueryAcceptHeader = isContainer
              ? mergedConfig.containerGraphQueryAcceptHeader
              : mergedConfig.resourceGraphQueryAcceptHeader;
            const entity = await endpointQuery(replaceIriInQuery(describeQuery, iri), {
              ask: false,
              rewriteResponse,
              headers: {
                ...queryHeaders,
                accept: describeQueryAcceptHeader || 'application/n-quads',
              },
              signal: getRequestSignal(request),
            });
            const entityContentType = entity.contentType || 'application/n-triples';
            const entityStream = entity.response;
            if (!entityStream) {
              await notFound(request, reply);
              return;
            }

            // Make sure the Content-Type is lower case and without parameters (e.g. charset)
            const fixedContentType = fixContentTypeHeader(entityContentType);
            const quadStream = parsers.import(fixedContentType, entityStream);

            // N-Triples is streamed: large descriptions are not loaded in memory
            if (acceptHeader === 'application/n-triples') {
              const output = await fromEndpoint(streamNTriples(quadStream, entityStream));
              dereferencedCounter.add(1, { format: acceptHeader, endpoint_name: endpointName });
              reply.type(acceptHeader).send(output);
              return reply;
            }

            // The description is read before it is serialized: a failure of the
            // endpoint is then answered with a `502 Bad Gateway`, and the
            // serializers only read quads that cannot fail
            dataset = await fromEndpoint(rdf.dataset().import(quadStream as never));

            if (sparqlSupportedTypes.includes(acceptHeader)) {
              const serialized = await sparqlSerializeQuadStream(
                dataset.toStream() as never,
                acceptHeader,
              );
              dereferencedCounter.add(1, { format: acceptHeader, endpoint_name: endpointName });
              reply.type(acceptHeader).send(serialized);
              return reply;
            }
          }
          if (mergedConfig.enableSchemaUrlRedirect && acceptHeader === 'text/html') {
            const disabledSchemaUrlRedirect =
              request.headers['x-disable-schema-url-redirect'] === 'true' ||
              getQueryParameter(request.query, 'disableSchemaUrlRedirect') === 'true';

            // Get all triples that have a schema:URL property with value of type xsd:anyURI
            const urls: string[] = [];
            (dataset.match(rdf.namedNode(iriUrlString), rdf.ns.schema.URL) as any)
              .filter(({ object }: any) =>
                ['xsd:anyURI', rdf.ns.xsd.anyURI.value].includes(object?.datatype?.value),
              )
              .map(({ object }: any) => urls.push(object.value));
            if (!disabledSchemaUrlRedirect && urls.length > 0) {
              const redirectUrl = urls[0] as string;
              logger.debug(`Redirecting to ${redirectUrl}`);
              redirectedCounter.add(1, {
                response_code: 302,
                endpoint_name: endpointName,
                kind: 'schema_url',
              });
              reply.redirect(redirectUrl);
              return reply;
            }
          }

          const {
            entityHtml: renderedEntityHtml,
            entityLabel,
            entityUrl,
          } = await entityRenderer(request, {
            dataset,
            rewriteResponse,
            replaceIri,
            headers: queryHeaders,
            signal: getRequestSignal(request),
            entityRoot: rewriteValue
              ? iri.replace(datasetBaseUrl ?? '', iriOrigin!(iriUrlString))
              : iri,
          });
          // The navigation is shown before and after the members of a collection with several pages
          const pageNavigation = page
            ? renderPageNavigation(page.order, page.links, page.position, page.downloadFormat)
            : '';
          const entityHtml = pageNavigation
            ? `${pageNavigation}\n${renderedEntityHtml}\n${pageNavigation}`
            : renderedEntityHtml;
          const metadata = await metadataProvider(request, {
            iri,
            isContainer: Boolean(isContainer),
            rewriteResponse,
            headers: queryHeaders,
            signal: getRequestSignal(request),
          });
          const jsonldSerialized = await sparqlSerializeQuadStream(
            dataset.toStream() as never,
            'application/ld+json',
          );

          dereferencedCounter.add(1, { format: 'text/html', endpoint_name: endpointName });
          reply.type('text/html').send(
            await render(request, entityTemplatePath, {
              dataset: entityHtml,
              entityLabel,
              entityUrl,
              metadata,
              jsonld: jsonldSerialized,
              config,
            }),
          );
        } catch (e) {
          return answerError(e);
        }

        return reply;
      };
      return handler;
    },
  };
};

export default factory;
