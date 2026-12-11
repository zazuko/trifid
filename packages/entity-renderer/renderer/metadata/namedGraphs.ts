import { shrink } from '@zazuko/prefixes';

import { safeLink } from '../../lib/safeUrl.ts';

import type { QueryResultRow, RewriteResponseOptions, TrifidQuery } from 'trifid-core';

/**
 * A named graph the resource has triples in, as shown in the page.
 */
export interface NamedGraphCount {
  /** The IRI of the graph. */
  namedGraph: string;
  /** The IRI of the graph, shortened with the known prefixes. */
  namedGraphLabel: string;
  /**
   * The IRI of the graph, if it can be a link: only the IRIs with an `http:`,
   * `https:` or `mailto:` scheme are links.
   */
  namedGraphLink?: string;
  /** The number of triples of the resource in the graph. */
  quadsCount: number;
}

/**
 * The options to load the named graphs of a resource.
 */
export interface LoadNamedGraphsOptions {
  /** The query function of Trifid. */
  query: TrifidQuery;
  /** The configured query, with `{{iri}}` in place of the IRI of the resource. */
  namedGraphsQuery: string;
  /** The IRI of the resource. */
  iri: string;
  /** Replace strings in the results, as for the description of the resource. */
  rewriteResponse?: RewriteResponseOptions[];
  /** The headers of the query. */
  headers?: Record<string, string>;
  /** The signal that aborts the query. */
  signal?: AbortSignal;
}

/**
 * Load the named graphs the resource has triples in, with the number of
 * triples in each of them.
 *
 * They are read with a query of their own, as a `DESCRIBE` returns a graph:
 * most endpoints do not tell which named graphs its triples come from, and
 * some put them all in the default graph.
 *
 * @param options The options.
 * @returns The named graphs, in the order of the query.
 */
export const loadNamedGraphs = async ({
  query,
  namedGraphsQuery,
  iri,
  rewriteResponse,
  headers,
  signal,
}: LoadNamedGraphsOptions): Promise<NamedGraphCount[]> => {
  const rows: QueryResultRow[] = await query(namedGraphsQuery.split('{{iri}}').join(iri), {
    select: true,
    rewriteResponse,
    headers,
    signal,
  });

  const namedGraphs: NamedGraphCount[] = [];
  for (const row of rows) {
    const graph = row.graph;
    const count = Number.parseInt(row.count?.value ?? '', 10);
    // Only the named graphs can be shown, with a number of triples
    if (graph?.termType !== 'NamedNode' || !Number.isSafeInteger(count)) {
      continue;
    }
    const namedGraphLink = safeLink(graph.value);
    namedGraphs.push({
      namedGraph: graph.value,
      namedGraphLabel: shrink(graph.value) || graph.value,
      ...(namedGraphLink === undefined ? {} : { namedGraphLink }),
      quadsCount: count,
    });
  }
  return namedGraphs;
};
