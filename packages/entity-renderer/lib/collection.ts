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
  /** The order of the members, by IRI. */
  order: MembersOrder;
}

/**
 * The order of the members, by IRI.
 */
export type MembersOrder = 'asc' | 'desc';

/**
 * The query parameter that changes the order of the members.
 */
export const ORDER_PARAMETER = 'membersOrder';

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
 * Check an order of the members.
 *
 * @param value The value.
 * @param name The name of the option or parameter, for the error message.
 * @returns The order.
 */
const parseOrder = (value: unknown, name: string): MembersOrder => {
  if (value !== 'asc' && value !== 'desc') {
    throw new Error(`${name} must be \`asc\` or \`desc\``);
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
    order: parseOrder(options.order ?? 'asc', '`collectionPaging.order`'),
  };
};

/**
 * Read the page parameters of a request.
 *
 * @param searchParams The query parameters of the request.
 * @returns The member IRI the page starts after or ends before, if any.
 */
export const readPageParameters = (
  searchParams: URLSearchParams,
  defaultOrder: MembersOrder = 'asc',
): { after?: string; before?: string; order: MembersOrder } => {
  const [after, before] = PAGE_PARAMETERS.map((name) => {
    const values = searchParams.getAll(name);
    if (values.length === 0) {
      return undefined;
    }
    const [value] = values;
    // The value is put in a string literal of the query
    if (values.length > 1 || !value || !isSafeIri(value)) {
      throw new InvalidPageError(`Invalid \`${name}\` parameter`);
    }
    return value;
  });
  if (after !== undefined && before !== undefined) {
    throw new InvalidPageError('`membersAfter` and `membersBefore` cannot be used together');
  }

  const orders = searchParams.getAll(ORDER_PARAMETER);
  if (orders.length > 1) {
    throw new InvalidPageError(`Invalid \`${ORDER_PARAMETER}\` parameter`);
  }
  let order = defaultOrder;
  if (orders[0] !== undefined) {
    try {
      order = parseOrder(orders[0], `\`${ORDER_PARAMETER}\``);
    } catch (error) {
      throw new InvalidPageError((error as Error).message);
    }
  }
  return { after, before, order };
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
 * Build a link to the same resource, keeping the other query parameters as
 * they were sent, repeated ones included.
 *
 * @param searchParams The query parameters of the request.
 * @param parameters The parameters to set, replacing the page parameters.
 * @returns The relative link (`?membersAfter=…`).
 */
const linkWith = (
  searchParams: URLSearchParams,
  parameters: Record<string, string> = {},
): string => {
  const params = new URLSearchParams(searchParams);
  for (const name of [...PAGE_PARAMETERS, ...Object.keys(parameters)]) {
    params.delete(name);
  }
  for (const [name, value] of Object.entries(parameters)) {
    params.append(name, value);
  }
  const search = params.toString();
  return search ? `?${search}` : '?';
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
  /** The first page, with the members in the other order. */
  reversed: string;
}

/**
 * Render the navigation between the pages, with symbols only: the labels are
 * only given to assistive technologies.
 *
 * @param order The order of the members on the page.
 * @param links The links of the page.
 * @returns The HTML of the navigation, or an empty string when all the members are on this page.
 */
export const renderPageNavigation = (order: MembersOrder, links: PageLinks): string => {
  if (links.previous === undefined && links.next === undefined) {
    return '';
  }

  // A page that does not exist is shown as a disabled button
  const button = (href: string | undefined, symbol: string, label: string, rel?: string) =>
    href === undefined
      ? `<span class="entity-pagination-button" aria-disabled="true" aria-label="${label}">${symbol}</span>`
      : `<a class="entity-pagination-button" href="${escapeHtml(href)}"${rel ? ` rel="${rel}"` : ''} aria-label="${label}">${symbol}</a>`;
  const ascending = order === 'asc';
  return [
    '<nav class="entity-pagination" aria-label="Pages of the members">',
    button(links.previous === undefined ? undefined : links.first, '&laquo;', 'First page'),
    button(links.previous, '&lsaquo;', 'Previous page', 'prev'),
    button(links.next, '&rsaquo;', 'Next page', 'next'),
    // The symbol shows the current order; the link reverses it
    button(
      links.reversed,
      ascending ? '&#9650;' : '&#9660;',
      ascending
        ? 'Ordered by IRI, ascending: sort descending'
        : 'Ordered by IRI, descending: sort ascending',
    ),
    `<a class="entity-pagination-download" href="${escapeHtml(links.all)}" aria-label="All members, as N-Triples">&#10515; N-Triples</a>`,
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
  /** The order of the members on the page. */
  order: MembersOrder;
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
  /** The query parameters of the request, as they were sent. */
  searchParams: URLSearchParams;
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
  searchParams,
  rewriteResponse,
  headers,
  signal,
}: LoadCollectionPageOptions): Promise<CollectionPage | undefined> => {
  const { type, membershipPredicate, pageSize } = config;
  const { after, before, order } = readPageParameters(searchParams, config.order);

  const isCollection = await query(`ASK { <${iri}> a <${type}> }`, {
    ask: true,
    headers,
    signal,
  });
  if (!isCollection) {
    return undefined;
  }

  // The members keep the IRIs of the data: they are the values of the page parameters.
  // The members before a page are read in the other order, then reversed.
  const cursor = after ?? before;
  const forward = before === undefined;
  const ascending = forward === (order === 'asc');
  const rows = await query(
    `SELECT ?member WHERE {
  <${iri}> <${membershipPredicate}> ?member .
  FILTER(isIRI(?member))
  ${cursor === undefined ? '' : `FILTER(STR(?member) ${ascending ? '>' : '<'} "${cursor}")`}
}
ORDER BY ${ascending ? 'ASC' : 'DESC'}(STR(?member))
LIMIT ${pageSize + 1}`,
    { select: true, headers, signal },
  );
  const hasMore = rows.length > pageSize;
  const members = rows
    .slice(0, pageSize)
    .map((row) => row.member?.value)
    .filter((member): member is string => typeof member === 'string');
  if (!forward) {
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
  return {
    dataset,
    count: members.length,
    order,
    links: {
      first: linkWith(searchParams),
      previous:
        hasPrevious && first !== undefined
          ? linkWith(searchParams, { membersBefore: first })
          : undefined,
      next:
        hasNext && last !== undefined ? linkWith(searchParams, { membersAfter: last }) : undefined,
      all: linkWith(searchParams, { format: 'nt' }),
      reversed: linkWith(searchParams, { [ORDER_PARAMETER]: order === 'asc' ? 'desc' : 'asc' }),
    },
  };
};
