/**
 * Read a IIIF manifest from the endpoint, as RDF.
 */

import rdf from '@zazuko/env-node';

import type { NamedNode } from '@rdfjs/types';

import { isSafeIri } from './iri.ts';
import ns from './ns.ts';
import queries from './queries.ts';

import type { GraphResponse, SparqlRunner } from './sparql.ts';

/**
 * The types of the resources of a manifest, which are described.
 */
const describedTypes = [
  ns.iiifPrezi('Manifest'),
  ns.iiifPrezi('Canvas'),
  ns.as('OrderedCollectionPage'),
  ns.oa('Annotation'),
  ns.dctypes('StillImage'),
  ns.dctypes('MovingImage'),
  ns.dctypes('Sound'),
];

const asItems = ns.as('items');

/**
 * Parse the answer of a `CONSTRUCT` or `DESCRIBE` query into a dataset.
 *
 * @param graph The answer.
 * @returns The quads.
 */
const parseGraph = async ({ response, contentType }: GraphResponse) => {
  // The media type, without parameters such as `charset`
  const mediaType = (contentType.split(';')[0] ?? '').trim().toLowerCase();
  const quads = rdf.formats.parsers.import(mediaType, response as never);
  if (!quads) {
    throw new Error(`Unsupported content type of the SPARQL endpoint: ${contentType}`);
  }
  return rdf.dataset().import(quads);
};

/**
 * Tell whether the resource is a IIIF manifest.
 *
 * @param sparql The query runner.
 * @param iri The IRI of the resource.
 * @returns Whether it is a manifest.
 */
export const isManifest = (sparql: SparqlRunner, iri: NamedNode): Promise<boolean> =>
  sparql.ask(queries.manifestExists(iri));

/**
 * Load a manifest: its structure (canvases, pages, annotations, bodies and
 * services, with their lists), then the description of these resources.
 *
 * @param sparql The query runner.
 * @param iri The IRI of the manifest.
 * @returns The quads of the manifest.
 */
export const loadManifest = async (
  sparql: SparqlRunner,
  iri: NamedNode,
): Promise<ReturnType<typeof rdf.dataset>> => {
  const dataset = await parseGraph(await sparql.graph(queries.discoverManifest(iri)));

  // Only IRIs can be described: a blank node in a query is a new one. They come
  // from the endpoint, so they are checked before being put in the query.
  const resources = rdf
    .clownface({ dataset })
    .has(rdf.ns.rdf.type, describedTypes)
    .terms.filter(
      (term): term is NamedNode => term.termType === 'NamedNode' && isSafeIri(term.value),
    );
  // A `DESCRIBE` without any resource is not a valid query
  if (resources.length === 0) {
    return dataset;
  }

  const description = await parseGraph(await sparql.graph(queries.describeNodes(resources)));
  for (const quad of description) {
    // The lists of items come from the structure, in their order
    if (!quad.predicate.equals(asItems)) {
      dataset.add(quad);
    }
  }
  return dataset;
};
