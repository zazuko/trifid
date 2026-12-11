/**
 * The queries of the plugin. The IRIs put in them are checked with `isSafeIri`
 * first.
 */

import type { NamedNode } from '@rdfjs/types';

const prefixes = `PREFIX as: <http://www.w3.org/ns/activitystreams#>
PREFIX dcterms: <http://purl.org/dc/terms/>
PREFIX exif: <http://www.w3.org/2003/12/exif/ns#>
PREFIX iiif_image: <http://iiif.io/api/image/3#>
PREFIX iiif_prezi: <http://iiif.io/api/presentation/3#>
PREFIX oa: <http://www.w3.org/ns/oa#>
PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
PREFIX schema: <https://schema.org/>`;

/**
 * Get the structure of a manifest: its canvases, their annotation pages, their
 * annotations, the bodies of the annotations and their image services, with the
 * RDF lists that order them.
 *
 * @param iri The IRI of the manifest.
 * @returns The `CONSTRUCT` query.
 */
const discoverManifest = (iri: NamedNode): string => `${prefixes}

CONSTRUCT {
  ?m a iiif_prezi:Manifest ;
    as:items ?manifestItems .

  ?manifestRest rdf:first ?canvas ;
    rdf:rest ?manifestTail .

  ?canvas a iiif_prezi:Canvas ;
    as:items ?canvasItems .

  ?canvasRest rdf:first ?page ;
    rdf:rest ?canvasTail .

  ?page a as:OrderedCollectionPage ;
    as:items ?pageItems .

  ?pageRest rdf:first ?annotation ;
    rdf:rest ?pageTail .

  ?annotation a oa:Annotation ;
    oa:hasBody ?body .

  ?body a ?dcmiType ;
    schema:potentialAction ?service .

  ?service a iiif_image:ImageService ;
    dcterms:conformsTo ?serviceLevel ;
    dcterms:type ?serviceType ;
    exif:height ?serviceHeight ;
    exif:width ?serviceWidth .
} WHERE {
  VALUES ?m { <${iri.value}> }

  ?m a iiif_prezi:Manifest ;
    as:items ?manifestItems .

  ?manifestItems rdf:rest* ?manifestRest .
  ?manifestRest rdf:first ?canvas ;
    rdf:rest ?manifestTail .

  ?canvas a iiif_prezi:Canvas ;
    as:items ?canvasItems .

  ?canvasItems rdf:rest* ?canvasRest .
  ?canvasRest rdf:first ?page ;
    rdf:rest ?canvasTail .

  ?page a as:OrderedCollectionPage ;
    as:items ?pageItems .

  ?pageItems rdf:rest* ?pageRest .
  ?pageRest rdf:first ?annotation ;
    rdf:rest ?pageTail .

  ?annotation a oa:Annotation ;
    oa:hasBody ?body .

  ?body a ?dcmiType .

  # The image service of the body, if any: only its profile is required
  OPTIONAL {
    ?body schema:potentialAction ?service .
    ?service a iiif_image:ImageService ;
      dcterms:conformsTo ?serviceLevel .
    OPTIONAL { ?service dcterms:type ?serviceType }
    OPTIONAL { ?service exif:height ?serviceHeight }
    OPTIONAL { ?service exif:width ?serviceWidth }
  }
}`;

/**
 * Describe the resources of a manifest.
 *
 * @param nodes The IRIs of the resources.
 * @returns The `DESCRIBE` query.
 */
const describeNodes = (nodes: NamedNode[]): string =>
  `DESCRIBE ${nodes.map((node) => `<${node.value}>`).join(' ')}`;

/**
 * Tell whether a resource is a manifest.
 *
 * @param iri The IRI of the resource.
 * @returns The `ASK` query.
 */
const manifestExists = (iri: NamedNode): string =>
  `PREFIX iiif_prezi: <http://iiif.io/api/presentation/3#>
ASK { <${iri.value}> a iiif_prezi:Manifest }`;

export default { discoverManifest, describeNodes, manifestExists };
