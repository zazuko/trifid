/**
 * Turn the quads of a manifest into a IIIF Presentation 3 manifest, in JSON-LD.
 */

import jsonld from 'jsonld';

import type rdf from '@zazuko/env-node';

type RemoteDocument = { contextUrl: null; documentUrl: string; document: unknown };

// Framing loads the IIIF context and the contexts it references: they are
// fetched once, then kept here
const cachedDocuments = new Map<string, Promise<RemoteDocument>>();
// `documentLoaders` is provided by jsonld at runtime but missing from the typings
const nodeDocumentLoader = (jsonld as any).documentLoaders.node() as (
  url: string,
) => Promise<RemoteDocument>;

/**
 * Load a remote document, from the cache when possible. A failed load is not
 * cached, so that it is tried again for the next request.
 *
 * @param url The URL of the document.
 * @returns The document.
 */
const documentLoader = (url: string): Promise<RemoteDocument> => {
  let document = cachedDocuments.get(url);
  if (!document) {
    document = nodeDocumentLoader(url);
    cachedDocuments.set(url, document);
    document.catch(() => cachedDocuments.delete(url));
  }
  return document;
};

/**
 * Add a document to the cache, so that it is not fetched: framing loads the
 * IIIF context and the contexts it references, such as the W3C annotation
 * context. This lets the plugin work without reaching them, for example in
 * tests.
 *
 * @param url The URL of the document.
 * @param document The document, parsed.
 */
export const preloadDocument = (url: string, document: unknown): void => {
  cachedDocuments.set(url, Promise.resolve({ contextUrl: null, documentUrl: url, document }));
};

const iiifFrame = {
  '@context': [
    'https://iiif.io/api/presentation/3/context.json',
    // The parts of the annotation context (https://www.w3.org/ns/anno.jsonld)
    // that the IIIF context does not get from it
    {
      body: {
        '@type': '@id',
        '@id': 'oa:hasBody',
      },
      target: {
        '@type': '@id',
        '@id': 'oa:hasTarget',
      },
      motivation: {
        '@type': '@vocab',
        '@id': 'oa:motivatedBy',
      },
      partOf: {
        '@type': '@id',
        '@id': 'as:partOf',
      },
    },
  ],
  type: 'Manifest',
};

/**
 * The properties that are numbers in IIIF manifests, and how to read them.
 */
const numberProperties: Record<string, (value: string) => number> = {
  height: (value) => Number.parseInt(value, 10),
  width: (value) => Number.parseInt(value, 10),
  duration: (value) => Number.parseFloat(value),
};

/**
 * Write the numbers of a framed manifest as JSON numbers: JSON-LD keeps the
 * literals of RDF as strings (`"1080"`, or `{ "@value": "12.5", "type": … }`
 * without a type in the context).
 *
 * @param value A value of the framed manifest.
 * @returns The value, with its numbers.
 */
const writeNumbers = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(writeNumbers);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    const read = numberProperties[key];
    const literal =
      child !== null && typeof child === 'object' && '@value' in child
        ? (child as { '@value': unknown })['@value']
        : child;
    const number = read && typeof literal === 'string' ? read(literal) : Number.NaN;
    result[key] = Number.isFinite(number) ? number : writeNumbers(child);
  }
  return result;
};

/**
 * Turn the quads of a manifest into a IIIF Presentation 3 manifest: from a
 * list of resources to a tree, with the IIIF context.
 *
 * @param dataset The quads of the manifest.
 * @returns The manifest.
 */
export const toManifest = async (
  dataset: ReturnType<typeof rdf.dataset>,
): Promise<Record<string, unknown>> => {
  const nquads = await dataset.serialize({ format: 'application/n-quads' });
  const doc = await jsonld.fromRDF(nquads, { format: 'application/n-quads' });
  // The `documentLoader` option is supported at runtime but missing from the typings
  const framed = (await (jsonld.frame as any)(doc, iiifFrame, {
    documentLoader,
  })) as Record<string, unknown>;
  framed['@context'] = 'http://iiif.io/api/presentation/3/context.json';
  return writeNumbers(framed) as Record<string, unknown>;
};
