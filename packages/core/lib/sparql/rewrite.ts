/**
 * Rewrite the IRIs of the dataset to the IRIs of the instance, and back.
 */

/**
 * Compute the value for the `rewrite` option.
 *
 * @param value The value from the configuration (ideally: true, false or auto ; default="auto").
 * @param datasetBaseUrl The dataset base URL to use in case rewriting is enabled.
 * @returns The computed value of the `rewrite` option.
 */
const getRewriteOptionValue = (value: unknown, datasetBaseUrl?: string): boolean => {
  const jsonValue = JSON.stringify(String(value).toLocaleLowerCase());

  if (jsonValue === '"false"') {
    return false;
  }

  if (jsonValue === '"true"') {
    // Check if `datasetBaseUrl` is a valid URL if present
    if (datasetBaseUrl) {
      try {
        new URL(datasetBaseUrl);
      } catch (error) {
        throw new Error(
          `The current value you have for 'datasetBaseUrl' is '${datasetBaseUrl}', which is not a valid URL.`,
          { cause: error },
        );
      }
    } else {
      throw new Error('Rewriting is enabled but no datasetBaseUrl is configured.');
    }

    return true;
  }

  // Let's assume that we are in "auto" mode.

  // Check if `datasetBaseUrl` is a valid URL if present
  if (datasetBaseUrl) {
    try {
      new URL(datasetBaseUrl);
      return true;
    } catch (_e) {
      // Don't throw in case of an invalid URL
      return false;
    }
  }

  return false;
};

/**
 * The computed rewrite configuration.
 */
export interface RewriteConfiguration {
  /** Whether IRI rewriting is enabled. */
  rewrite: boolean;
  /** The normalized dataset base URL (or `null` when rewriting is disabled). */
  datasetBaseUrl: string | null;
  /** Rewrite an IRI to the dataset base URL. */
  replaceIri: (iri: string) => string;
  /** Compute the origin of an IRI. */
  iriOrigin: (iri: string) => string;
}

/**
 * Compute the value for the `rewrite` option and the `datasetBaseUrl`.
 *
 * @param value The value from the configuration (ideally: true, false or auto ; default="auto").
 * @param datasetBaseUrl The dataset base URL to use in case rewriting is enabled.
 * @param subpath The subpath the instance is served under (defaults to `/`).
 * @returns The computed value of the `rewrite` option.
 */
export const getRewriteConfiguration = (
  value: unknown,
  datasetBaseUrl?: string,
  subpath: string = '/',
): RewriteConfiguration => {
  // The origin of the instance includes the subpath it is served under, so that
  // `https://example.com/SUBPATH/path/resource` maps to the dataset IRI
  // `http://example.org/path/resource` and back again.
  const iriOrigin = (iri: string) => {
    const parts = new URL(iri);
    parts.pathname = subpath;
    parts.search = '';
    parts.hash = '';
    parts.username = '';
    parts.password = '';

    return parts.toString();
  };

  const rewriteValue = getRewriteOptionValue(value, datasetBaseUrl);
  if (!rewriteValue) {
    return {
      rewrite: false,
      datasetBaseUrl: null,
      replaceIri: (iri) => iri,
      iriOrigin,
    };
  }

  if (datasetBaseUrl === undefined) {
    throw new Error('Rewriting is enabled but no datasetBaseUrl is configured.');
  }

  const datasetBaseUrlValue = new URL(datasetBaseUrl);
  datasetBaseUrlValue.search = '';
  datasetBaseUrlValue.hash = '';
  const datasetBaseUrlString = datasetBaseUrlValue.toString();

  return {
    rewrite: rewriteValue,
    datasetBaseUrl: datasetBaseUrlString,
    // A replacement function, so that a `$` of the base URL is not read as a pattern
    replaceIri: (iri) => iri.replace(iriOrigin(iri), () => datasetBaseUrlString),
    iriOrigin,
  };
};
