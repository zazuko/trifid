/**
 * Paging of large collections: the HTML page of a resource with the configured
 * type shows one page of its members, instead of all of them.
 */

import { parsers } from '@rdfjs/formats-common';
import rdf from '@zazuko/env';

import type { NamedNode } from '@rdfjs/types';
import type { RewriteResponseOptions, TrifidQuery } from 'trifid-core';

import { fromEndpoint } from './endpoint.ts';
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
  /** Whether to count the members, to show the position of the page. */
  showCount: boolean;
  /** The format of the download button, as a value of the `format` query parameter. */
  downloadFormat: DownloadFormat;
}

/**
 * The order of the members, by IRI.
 */
export type MembersOrder = 'asc' | 'desc';

/**
 * The formats the whole description can be downloaded in: values of the
 * `format` query parameter, with their names for assistive technologies.
 */
export const DOWNLOAD_FORMATS = {
  nt: 'N-Triples',
  ttl: 'Turtle',
  jsonld: 'JSON-LD',
  xml: 'RDF/XML',
  trig: 'TriG',
} as const;

/**
 * A format the whole description can be downloaded in.
 */
export type DownloadFormat = keyof typeof DOWNLOAD_FORMATS;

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
 * Check the format of the download button.
 *
 * @param value The configured value.
 * @returns The format.
 */
const parseDownloadFormat = (value: unknown): DownloadFormat => {
  if (typeof value !== 'string' || !Object.hasOwn(DOWNLOAD_FORMATS, value)) {
    throw new Error(
      `\`collectionPaging.downloadFormat\` must be one of ${Object.keys(DOWNLOAD_FORMATS)
        .map((format) => `\`${format}\``)
        .join(', ')}`,
    );
  }
  return value as DownloadFormat;
};

/**
 * Check a boolean option.
 *
 * @param value The configured value.
 * @param name The name of the option, for the error message.
 * @returns The value.
 */
const parseBoolean = (value: unknown, name: string): boolean => {
  if (typeof value !== 'boolean') {
    throw new Error(`\`collectionPaging.${name}\` must be \`true\` or \`false\``);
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
    showCount: parseBoolean(options.showCount ?? true, 'showCount'),
    downloadFormat: parseDownloadFormat(options.downloadFormat ?? 'nt'),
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
  /** The whole description, with all the members, in the download format. */
  all: string;
  /** The first page, with the members in the other order. */
  reversed: string;
}

/**
 * The icons of the navigation, as the content of a 24×24 SVG drawn with strokes.
 */
const icons = {
  first: '<path d="M11 17l-5-5 5-5"/><path d="M18 17l-5-5 5-5"/>',
  previous: '<path d="M15 18l-6-6 6-6"/>',
  next: '<path d="M9 18l6-6-6-6"/>',
  ascending:
    '<path d="M7 20V4"/><path d="M3 8l4-4 4 4"/><path d="M14 8h3"/><path d="M14 12h5"/><path d="M14 16h7"/>',
  descending:
    '<path d="M7 4v16"/><path d="M3 16l4 4 4-4"/><path d="M14 8h7"/><path d="M14 12h5"/><path d="M14 16h3"/>',
  download: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
} as const;

/**
 * Render an icon of the navigation, hidden from assistive technologies.
 *
 * @param name The name of the icon.
 * @returns The SVG of the icon.
 */
const icon = (name: keyof typeof icons): string =>
  `<svg class="entity-pagination-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${icons[name]}</svg>`;

/**
 * Format a number without depending on a language: digits grouped by three,
 * with narrow no-break spaces (`1 234 567`).
 *
 * @param value The number.
 * @returns The formatted number.
 */
export const formatCount = (value: number): string =>
  String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');

/**
 * The position of a page among all the members.
 */
export interface PagePosition {
  /** The position of the first member of the page, from 1. */
  start: number;
  /** The position of the last member of the page. */
  end: number;
  /** The number of members of the collection. */
  total: number;
}

/**
 * Render the navigation between the pages, with icons and numbers only: the
 * labels are only given to assistive technologies.
 *
 * @param order The order of the members on the page.
 * @param links The links of the page.
 * @param position The position of the page, if the members were counted.
 * @param downloadFormat The format of the `all` link.
 * @returns The HTML of the navigation, or an empty string when all the members are on this page.
 */
export const renderPageNavigation = (
  order: MembersOrder,
  links: PageLinks,
  position?: PagePosition,
  downloadFormat: DownloadFormat = 'nt',
): string => {
  if (links.previous === undefined && links.next === undefined) {
    return '';
  }

  // A page that does not exist is shown as a disabled button
  const button = (
    href: string | undefined,
    content: string,
    label: string,
    rel?: string,
    className = 'entity-pagination-button',
  ) =>
    href === undefined
      ? `<span class="${className}" aria-disabled="true" aria-label="${label}">${content}</span>`
      : `<a class="${className}" href="${escapeHtml(href)}"${rel ? ` rel="${rel}"` : ''} aria-label="${label}">${content}</a>`;
  const ascending = order === 'asc';
  const count = position
    ? `<span class="entity-pagination-count" aria-label="Members ${position.start} to ${position.end} of ${position.total}">${
        position.end >= position.start
          ? `${formatCount(position.start)}\u2013${formatCount(position.end)}`
          : '0'
      } / ${formatCount(position.total)}</span>`
    : '';
  return [
    '<nav class="entity-pagination" aria-label="Pages of the members">',
    count,
    '<span class="entity-pagination-buttons">',
    button(links.previous === undefined ? undefined : links.first, icon('first'), 'First page'),
    button(links.previous, icon('previous'), 'Previous page', 'prev'),
    button(links.next, icon('next'), 'Next page', 'next'),
    // The icon shows the current order; the link reverses it
    button(
      links.reversed,
      icon(ascending ? 'ascending' : 'descending'),
      ascending
        ? 'Ordered by IRI, ascending: sort descending'
        : 'Ordered by IRI, descending: sort ascending',
    ),
    button(links.all, icon('download'), `All members, as ${DOWNLOAD_FORMATS[downloadFormat]}`),
    '</span>',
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
  /** The position of the page, if the members were counted. */
  position?: PagePosition;
  /** The format of the `all` link. */
  downloadFormat: DownloadFormat;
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
  /** The logger, for the counts that fail. */
  logger?: { warn: (message: string) => void };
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
  logger,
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
  // The response is read here, after the query: its failure is also one of the endpoint
  const dataset = await fromEndpoint(rdf.dataset().import(quads as never));

  const subject = rdf.namedNode(rewrite(iri, rewriteResponse));
  const predicate: NamedNode = rdf.namedNode(rewrite(membershipPredicate, rewriteResponse));
  for (const member of members) {
    dataset.add(rdf.quad(subject, predicate, rdf.namedNode(rewrite(member, rewriteResponse))));
  }

  const first = members[0];
  const last = members[members.length - 1];

  // Count the members, and the ones before the page, in one pass. The first
  // member comes from the endpoint: it is only put in the query when it is safe.
  let position: PagePosition | undefined;
  if (config.showCount && (first === undefined || isSafeIri(first))) {
    try {
      const [counts] = await query(
        `SELECT (COUNT(?member) AS ?total) ${
          first === undefined
            ? ''
            : `(SUM(IF(STR(?member) ${order === 'asc' ? '<' : '>'} "${first}", 1, 0)) AS ?before)`
        } WHERE {
  <${iri}> <${membershipPredicate}> ?member .
  FILTER(isIRI(?member))
}`,
        { select: true, headers, signal },
      );
      const total = Number.parseInt(counts?.total?.value ?? '', 10);
      const preceding = Number.parseInt(counts?.before?.value ?? '0', 10);
      if (Number.isSafeInteger(total) && Number.isSafeInteger(preceding)) {
        position = { start: preceding + 1, end: preceding + members.length, total };
      }
    } catch (error) {
      if (signal?.aborted) {
        throw error;
      }
      // The page is still useful without the count
      logger?.warn(`Could not count the members of <${iri}>: ${(error as Error).message}`);
    }
  }

  const hasPrevious = before === undefined ? after !== undefined : hasMore;
  const hasNext = before === undefined ? hasMore : true;
  return {
    dataset,
    count: members.length,
    order,
    position,
    downloadFormat: config.downloadFormat,
    links: {
      first: linkWith(searchParams),
      previous:
        hasPrevious && first !== undefined
          ? linkWith(searchParams, { membersBefore: first })
          : undefined,
      next:
        hasNext && last !== undefined ? linkWith(searchParams, { membersAfter: last }) : undefined,
      all: linkWith(searchParams, { format: config.downloadFormat }),
      reversed: linkWith(searchParams, { [ORDER_PARAMETER]: order === 'asc' ? 'desc' : 'asc' }),
    },
  };
};
