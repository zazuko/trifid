/**
 * Characters that cannot appear in an IRI written in a SPARQL query, either as
 * `<…>` (see the `IRIREF` production) or inside a `"…"` string literal.
 * Spaces and control characters are checked separately.
 */
const forbiddenCharacters = new Set(['<', '>', '"', '{', '}', '|', '^', '`', '\\']);

/**
 * Check whether an IRI can be inserted into a SPARQL query, in place of the
 * `{{iri}}` placeholder.
 *
 * The IRI of the requested resource comes from the request: its host can come
 * from the `Host` or `X-Forwarded-Host` header, which the URL parser keeps
 * mostly as is. Such an IRI could change the query, or end it early; it cannot
 * be the IRI of a resource anyway.
 *
 * @param iri The IRI to check.
 * @returns `true` if the IRI can be inserted into a query.
 */
export const isSafeIri = (iri: string): boolean => {
  for (const character of iri) {
    if ((character.codePointAt(0) ?? 0) <= 0x20 || forbiddenCharacters.has(character)) {
      return false;
    }
  }
  return true;
};
