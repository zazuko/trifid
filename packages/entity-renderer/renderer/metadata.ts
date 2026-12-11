import { getQueryParameter } from '../lib/queryParameters.ts';
import { loadNamedGraphs } from './metadata/namedGraphs.ts';

import type { RewriteResponseOptions, TrifidQuery } from 'trifid-core';

import type { NamedGraphCount } from './metadata/namedGraphs.ts';

const DEFAULTS = {
  showNamedGraphs: true,
};

function toBoolean(val: unknown) {
  if (val === 'false') {
    return false;
  }
  if (val === 'true') {
    return true;
  }
  return undefined;
}

/**
 * The resource the metadata is about.
 */
export interface MetadataContext {
  /** The IRI of the resource, as in the data. */
  iri: string;
  /** Whether the resource is a container, whose IRI is a prefix. */
  isContainer: boolean;
  /** Replace strings in the results, as for the description of the resource. */
  rewriteResponse?: RewriteResponseOptions[];
  /** The headers of the queries. */
  headers?: Record<string, string>;
  /** The signal that aborts the queries. */
  signal?: AbortSignal;
}

/**
 * The metadata shown in the page, below the resource.
 */
export interface Metadata {
  /** The named graphs the resource has triples in. */
  namedGraphs?: NamedGraphCount[];
}

/**
 * Provides a JSON object with metadata to be exposed in the UI
 */
function createMetadataProvider({
  options = {},
  query,
  logger,
}: {
  options?: Record<string, any>;
  query: TrifidQuery;
  logger?: { warn: (message: string) => void };
}) {
  return async (req: any, context: MetadataContext): Promise<Metadata> => {
    const metadataConfig: Record<string, any> = { ...DEFAULTS, ...options };

    const showNamedGraphs = getQueryParameter(req.query, 'showNamedGraphs');
    if (showNamedGraphs !== undefined) {
      metadataConfig.showNamedGraphs = toBoolean(showNamedGraphs);
    }

    const metadata: Metadata = {};

    // The named graphs of a container, whose IRI is a prefix, are not shown
    if (metadataConfig.showNamedGraphs && !context.isContainer) {
      try {
        metadata.namedGraphs = await loadNamedGraphs({
          query,
          namedGraphsQuery: metadataConfig.namedGraphsQuery,
          iri: context.iri,
          rewriteResponse: context.rewriteResponse,
          headers: context.headers,
          signal: context.signal,
        });
      } catch (error) {
        if (context.signal?.aborted) {
          throw error;
        }
        // The page is still useful without them
        logger?.warn(
          `Could not load the named graphs of <${context.iri}>: ${(error as Error).message}`,
        );
      }
    }

    return metadata;
  };
}

export { createMetadataProvider };
