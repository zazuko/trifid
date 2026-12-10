import type { Store } from 'oxigraph';

// What can come before the query form: whitespace, comments, and the
// `BASE <iri>`, `PREFIX prefix: <iri>` and (SPARQL 1.2) `VERSION "1.2"`
// declarations of the prologue
const prologueItem = new RegExp(
  [
    String.raw`\s+`,
    String.raw`#[^\n\r]*`,
    String.raw`BASE\s*<[^>]*>`,
    String.raw`PREFIX\s+[^\s:]*:\s*<[^>]*>`,
    String.raw`VERSION\s*(?:"(?:[^"\\\n\r]|\\.)*"|'(?:[^'\\\n\r]|\\.)*')`,
  ]
    .map((item) => `^(?:${item})`)
    .join('|'),
  'i',
);

/**
 * Tell whether a query returns a graph (CONSTRUCT and DESCRIBE queries)
 * instead of solutions or a boolean (SELECT and ASK queries).
 *
 * The query form is the first keyword after the prologue, so that a keyword
 * that only appears in an IRI, a literal or a comment is not taken into account.
 *
 * @param query The SPARQL query.
 * @returns `true` for CONSTRUCT and DESCRIBE queries.
 */
export const isGraphQuery = (query: string): boolean => {
  let rest = query;
  let match = prologueItem.exec(rest);
  while (match && match[0].length > 0) {
    rest = rest.slice(match[0].length);
    match = prologueItem.exec(rest);
  }
  return /^(?:CONSTRUCT|DESCRIBE)\b/i.test(rest);
};

/**
 * Perform a SPARQL query using Oxigraph.
 *
 * @param store Oxigraph store
 * @param query The query to perform
 * @returns SPARQL response.
 */
export const performOxigraphQuery = async (
  store: Store,
  query: string,
): Promise<{ response: string; contentType: string }> => {
  // Errors are thrown to the caller, so that it can answer with an error status code
  const isConstructQuery = isGraphQuery(query);

  let contentType: string;
  let results: string;
  if (isConstructQuery) {
    const queryResults = store.query(query, {
      use_default_graph_as_union: true,
    });
    if (!Array.isArray(queryResults)) {
      throw new Error('Something went wrong while getting the query results (expected array).');
    }
    contentType = 'application/n-quads';
    results = queryResults.map((quad) => quad.toString()).join('.\n');
    if (results) {
      results = `${results}.\n`;
    }
  } else {
    const queryResults = store.query(query, {
      use_default_graph_as_union: true,
      results_format: 'json',
    });
    if (typeof queryResults !== 'string') {
      throw new Error('Something went wrong while getting the query results (expected string).');
    }
    contentType = 'application/sparql-results+json';
    results = queryResults;
  }

  return {
    response: results,
    contentType,
  };
};
