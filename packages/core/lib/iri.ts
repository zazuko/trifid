/**
 * Tell whether a value is an IRI that can be put in a SPARQL query between `<`
 * and `>`: it is absolute, and it has none of the characters that IRIs cannot
 * contain (`<`, `>`, `"`, `{`, `}`, `|`, `^`, `` ` ``, `\`, a space or a
 * control character), which would end the IRI and let the rest of the value be
 * read as SPARQL.
 *
 * Check the IRIs that come from a request (a query parameter, or a URL built
 * from the `Host` header) before putting them in a query: the templates of
 * `@tpluscode/rdf-string` and RDF/JS named nodes do not escape them.
 *
 * @param value The value to check.
 * @returns Whether it is an absolute IRI that is safe to use in a query.
 */
export const isSafeIri = (value: string): boolean =>
  // oxlint-disable-next-line no-control-regex -- control characters are what this rejects
  !/[\u0000- <>"{}|^`\\]/.test(value) && URL.canParse(value);
