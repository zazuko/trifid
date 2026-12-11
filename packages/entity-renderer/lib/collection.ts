/**
 * Paging of large collections: the HTML page of a resource with the configured
 * type shows one page of its members, instead of all of them.
 */

import { parsers } from '@rdfjs/formats-common';
import rdf from '@zazuko/env';

import type { NamedNode } from '@rdfjs/types';
import type { RewriteResponseOptions, TrifidQuery } from 'trifid-core';

import { isSafeIri } from './iri.ts';

/**
 * The paging configuration, once validated.
 */
export interface CollectionPagingConfig {
  /** The type of the resources whose members are paged. */
  type: string;
  /** The predicate that links a collection to its members. */
  membershipPredicate: string;
  /** The number of members on a page. */
  pageSize: number;
}

/**
 * The default number of members on a page.
 */
export const DEFAULT_PAGE_SIZE = 100;

/**
 * The largest number of members on a page.
 */
export const MAX_PAGE_SIZE = 10000;

/**
 * The query parameters that select a page.
 */
export const PAGE_PARAMETERS = ['membersAfter', 'membersBefore'] as const;

/**
 * An error caused by an invalid page parameter, answered with a `400 Bad Request`.
 */
export class InvalidPageError extends Error {
  override name = 'InvalidPageError';
}

/**
 * Check that a configured value is an IRI that can be put in a query.
 *
 * @param value The configured value.
 * @param name The name of the option, for the error message.
 * @returns The IRI.
 */
const parseIri = (value: unknown, name: string): string => {
  if (typeof value !== 'string' || !isSafeIri(value) || !URL.canParse(value)) {
    throw new Error(`\`collectionPaging.${name}\` must be an absolute IRI`);
  }
  return value;
};

/**
 * Validate the `collectionPaging` option.
 *
 * @param value The configured value.
 * @returns The configuration, or `undefined` when paging is disabled.
 */
export const parseCollectionPaging = (value: unknown): CollectionPagingConfig | undefined => {
  if (value === undefined || value === null || value === false) {
    return undefined;
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('`collectionPaging` must be an object');
  }

  const options = value as Record<string, unknown>;
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  if (
    !Number.isInteger(pageSize) ||
    (pageSize as number) < 1 ||
    (pageSize as number) > MAX_PAGE_SIZE
  ) {
    throw new Error(`\`collectionPaging.pageSize\` must be an integer from 1 to ${MAX_PAGE_SIZE}`);
  }

  return {
    type: parseIri(options.type, 'type'),
    membershipPredicate: parseIri(options.membershipPredicate, 'membershipPredicate'),
    pageSize: pageSize as number,
  };
};

/**
 * Read the page parameters of a request.
 *
 * @param query The query parameters of the request.
 * @returns The member IRI the page starts after or ends before, if any.
 */
export const readPageParameters = (
  query: Record<string, unknown>,
): { after?: string; before?: string } => {
  const [after, before] = PAGE_PARAMETERS.map((name) => {
    const value = query[name];
    if (value === undefined) {
      return undefined;
    }
    // The value is put in a string literal of the query
    if (typeof value !== 'string' || !value || !isSafeIri(value)) {
      throw new InvalidPageError(`Invalid \`${name}\` parameter`);
    }
    return value;
  });
  if (after !== undefined && before !== undefined) {
    throw new InvalidPageError('`membersAfter` and `membersBefore` cannot be used together');
  }
  return { after, before };
};

/**
 * Apply the response rewriting to an IRI, as it is applied to the query results.
 *
 * @param value The IRI.
 * @param rewriteResponse The replacements.
 * @returns The rewritten IRI.
 */
const rewrite = (value: string, rewriteResponse: RewriteResponseOptions[]): string =>
  rewriteResponse.reduce(
    (result, { find, replace }) => (find ? result.split(find).join(replace) : result),
    value,
  );

/**
 * Build the link to another page, keeping the other query parameters.
 *
 * @param query The query parameters of the request.
 * @param parameter The page parameter to set, if any.
 * @param value Its value.
 * @returns The relative link (`?membersAfter=…`).
 */
const pageLink = (
  query: Record<string, unknown>,
  parameter?: (typeof PAGE_PARAMETERS)[number],
  value?: string,
): string => {
  const params = new URLSearchParams();
  for (const [key, current] of Object.entries(query)) {
    if (typeof current === 'string' && !(PAGE_PARAMETERS as readonly string[]).includes(key)) {
      params.set(key, current);
    }
  }
  if (parameter && value !== undefined) {
    params.set(parameter, value);
  }
  return `?${params}`;
};

/**
 * Escape a value for an HTML attribute or text.
 *
 * @param value The value.
 * @returns The escaped value.
 */
const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

/**
 * The links of a page.
 */
export interface PageLinks {
  /** The first page. */
  first: string;
  /** The previous page, if any. */
  previous?: string;
  /** The next page, if any. */
  next?: string;
  /** The whole description, with all the members, as N-Triples. */
  all: string;
}

/**
 * Render the navigation between the pages.
 *
 * @param count The number of members on the page.
 * @param links The links of the page.
 * @returns The HTML of the navigation.
 */
export const renderPageNavigation = (count: number, links: PageLinks): string => {
  const link = (href: string, text: string, rel?: string) =>
    `<a href="${escapeHtml(href)}"${rel ? ` rel="${rel}"` : ''}>${text}</a>`;
  return [
    '<nav class="entity-pagination" aria-label="Members of the collection">',
    `<p>${count} ${count === 1 ? 'member' : 'members'} on this page, ordered by IRI.</p>`,
    '<p>',
    link(links.first, 'First page'),
    links.previous ? link(links.previous, 'Previous page', 'prev') : '',
    links.next ? link(links.next, 'Next page', 'next') : '',
    link(links.all, 'All members (N-Triples)'),
    '</p>',
    '</nav>',
  ].join('\n');
};

/**
 * A page of a collection.
 */
export interface CollectionPage {
  /** The description of the collection, with the members of the page only. */
  dataset: ReturnType<typeof rdf.dataset>;
  /** The number of members on the page. */
  count: number;
  /** The links to the other pages. */
  links: PageLinks;
}

/**
 * The options to load a page.
 */
export interface LoadCollectionPageOptions {
  /** The query function. */
  query: TrifidQuery;
  /** The paging configuration. */
  config: CollectionPagingConfig;
  /** The IRI of the resource, as it appears in the data. */
  iri: string;
  /** The query parameters of the request. */
  requestQuery: Record<string, unknown>;
  /** The rewriting of the query results. */
  rewriteResponse: RewriteResponseOptions[];
  /** The headers to send with the queries. */
  headers: Record<string, string>;
  /** The signal that aborts the queries. */
  signal?: AbortSignal;
}

/**
 * Load a page of a collection, if the resource has the configured type.
 *
 * The members are read with a keyset query: ordered by IRI, after (or before)
 * the member given in the request, with one member more than the page size to
 * know whether there is a next page. The other properties of the collection
 * are read with one level of blank nodes.
 *
 * @param options The options.
 * @returns The page, or `undefined` if the resource is not a collection.
 */
export const loadCollectionPage = async ({
  query,
  config,
  iri,
  requestQuery,
  rewriteResponse,
  headers,
  signal,
}: LoadCollectionPageOptions): Promise<CollectionPage | undefined> => {
  const { type, membershipPredicate, pageSize } = config;
  const { after, before } = readPageParameters(requestQuery);

  const isCollection = await query(`ASK { <${iri}> a <${type}> }`, {
    ask: true,
    headers,
    signal,
  });
  if (!isCollection) {
    return undefined;
  }

  // The members keep the IRIs of the data: they are the values of the page parameters
  const cursor = after ?? before;
  const rows = await query(
    `SELECT ?member WHERE {
  <${iri}> <${membershipPredicate}> ?member .
  FILTER(isIRI(?member))
  ${cursor === undefined ? '' : `FILTER(STR(?member) ${before === undefined ? '>' : '<'} "${cursor}")`}
}
ORDER BY ${before === undefined ? 'ASC' : 'DESC'}(STR(?member))
LIMIT ${pageSize + 1}`,
    { select: true, headers, signal },
  );
  const hasMore = rows.length > pageSize;
  const members = rows
    .slice(0, pageSize)
    .map((row) => row.member?.value)
    .filter((member): member is string => typeof member === 'string');
  if (before !== undefined) {
    members.reverse();
  }

  // The other properties of the collection, without its members
  const description = await query(
    `CONSTRUCT {
  <${iri}> ?p ?o .
  ?o ?nestedP ?nestedO .
} WHERE {
  <${iri}> ?p ?o .
  FILTER(?p != <${membershipPredicate}>)
  OPTIONAL {
    ?o ?nestedP ?nestedO .
    FILTER(isBlank(?o))
  }
}`,
    { rewriteResponse, headers: { ...headers, accept: 'application/n-triples' }, signal },
  );
  const contentType = (description.contentType.split(';')[0] ?? '').trim().toLowerCase();
  const quads = parsers.import(contentType || 'application/n-triples', description.response);
  const dataset = await rdf.dataset().import(quads as never);

  const subject = rdf.namedNode(rewrite(iri, rewriteResponse));
  const predicate: NamedNode = rdf.namedNode(rewrite(membershipPredicate, rewriteResponse));
  for (const member of members) {
    dataset.add(rdf.quad(subject, predicate, rdf.namedNode(rewrite(member, rewriteResponse))));
  }

  const first = members[0];
  const last = members[members.length - 1];
  const hasPrevious = before === undefined ? after !== undefined : hasMore;
  const hasNext = before === undefined ? hasMore : true;
  const allParams = new URLSearchParams({ format: 'nt' });
  return {
    dataset,
    count: members.length,
    links: {
      first: pageLink(requestQuery),
      previous:
        hasPrevious && first !== undefined
          ? pageLink(requestQuery, 'membersBefore', first)
          : undefined,
      next:
        hasNext && last !== undefined ? pageLink(requestQuery, 'membersAfter', last) : undefined,
      all: `?${allParams}`,
    },
  };
};
