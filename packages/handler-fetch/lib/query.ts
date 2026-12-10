import type { Store } from 'oxigraph';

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
  const queryUpper = query.toUpperCase();
  const isConstructQuery = queryUpper.includes('CONSTRUCT') || queryUpper.includes('DESCRIBE');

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
