/**
 * Tell whether an IRI can be put in a SPARQL query between `<` and `>`: it is
 * absolute, and it has none of the characters that IRIs cannot contain, which
 * would end the IRI and let the rest of the value be read as SPARQL.
 *
 * @param value The IRI.
 * @returns Whether it is safe to use in a query.
 */
export const isSafeIri = (value: string): boolean =>
  // oxlint-disable-next-line no-control-regex -- control characters are what this rejects
  !/[\u0000- <>"{}|^`\\]/.test(value) && URL.canParse(value);
