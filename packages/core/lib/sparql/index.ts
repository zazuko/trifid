/**
 * SPARQL support: the clients and the `query` function given to the plugins,
 * the IRI rewriting, and the serialization of the results.
 */

export type { QueryOptions, QueryResult, RewriteResponseOptions } from '../../types/index.ts';
export { generateClient } from './client.ts';
export type { SPARQLClient } from './client.ts';
export { initQuery } from './query.ts';
export type { SPARQLEndpointConfig } from './query.ts';
export { getRewriteConfiguration } from './rewrite.ts';
export type { RewriteConfiguration } from './rewrite.ts';
export { serializeFormattedStream, serializeQuadStream, supportedTypes } from './serialize.ts';
