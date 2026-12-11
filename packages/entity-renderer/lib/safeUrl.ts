/**
 * The URL schemes that can be links in the page.
 */
const LINK_PROTOCOLS = ['http:', 'https:', 'mailto:'];

/**
 * Get the IRI to put in the `href` of a link, if it can be a link.
 *
 * The IRIs come from the data, and any scheme is valid in an IRI: a link to
 * `javascript:alert(1)` would run the script on the origin of Trifid when it is
 * clicked. Escaping the attribute does not prevent it, so only the IRIs with an
 * `http:`, `https:` or `mailto:` scheme are links, and the others are text.
 *
 * The scheme is read by the URL parser, as a browser does, so that its case and
 * the spaces and control characters around it or inside it are handled the
 * same way.
 *
 * @param iri The IRI.
 * @returns The IRI if it can be a link, or `undefined`.
 */
export const safeLink = (iri: string | undefined): string | undefined => {
  if (!iri) {
    return undefined;
  }
  let url: URL;
  try {
    url = new URL(iri);
  } catch {
    return undefined;
  }
  return LINK_PROTOCOLS.includes(url.protocol) ? iri : undefined;
};
