import rdf from '@zazuko/env-node';

/**
 * The namespaces of the IIIF context (https://iiif.io/api/presentation/3/context.json).
 * Some differ from the ones of `rdf.ns`: `https` for schema.org, and `http`
 * for ActivityStreams.
 */
// Explicit, so that the emitted declaration does not reference a deep,
// non-portable type path
type Namespace = ReturnType<typeof rdf.namespace>;

const ns: Record<
  'iiifImage' | 'iiifPrezi' | 'dctypes' | 'exif' | 'dcterms' | 'schema' | 'as' | 'oa' | 'rdf',
  Namespace
> = {
  iiifImage: rdf.namespace('http://iiif.io/api/image/3#'),
  iiifPrezi: rdf.namespace('http://iiif.io/api/presentation/3#'),
  dctypes: rdf.namespace('http://purl.org/dc/dcmitype/'),
  exif: rdf.namespace('http://www.w3.org/2003/12/exif/ns#'),
  dcterms: rdf.namespace('http://purl.org/dc/terms/'),
  schema: rdf.namespace('https://schema.org/'),
  as: rdf.namespace('http://www.w3.org/ns/activitystreams#'),
  oa: rdf.namespace('http://www.w3.org/ns/oa#'),
  rdf: rdf.namespace('http://www.w3.org/1999/02/22-rdf-syntax-ns#'),
};

export default ns;
