import toNT from '@rdfjs/to-ntriples';
import { html } from 'lit';
import { shrink } from '@zazuko/prefixes';

import { safeLink } from '../../lib/safeUrl.ts';

// `term` is an RDF/JS term passed through to the (untyped) lit templates.
function renderTerm(term: any) {
  if (term.termType === 'NamedNode') {
    const label = shrink(term.value) || term.value;
    // Only the IRIs with a safe scheme are links: `javascript:…` is a valid IRI
    const link = safeLink(term.value);
    return link ? html`<a href="${link}">${label}</a>` : html`${label}`;
  }
  if (term.constructor.name === 'DefaultGraph') {
    return html`Default graph`;
  }
  if (term.termType) {
    return html`${toNT(term)}`;
  }
  if (term.value) {
    return html`${term.value}`;
  }
  return html`${term}`;
}

export { renderTerm, shrink };
