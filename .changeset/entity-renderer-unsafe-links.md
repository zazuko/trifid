---
"@zazuko/trifid-entity-renderer": patch
---

Do not link the IRIs with an unsafe scheme.

Any scheme is valid in an IRI: a triple whose object is `<javascript:alert(document.domain)>`, or a named graph with such an IRI, gave a link that ran the script on the origin of Trifid when it was clicked.

- The debug table (`?debug=true`) and the table of the named graphs only link the IRIs with an `http:`, `https:` or `mailto:` scheme, and show the others as text.
- The named graphs given to the template have a new `namedGraphLink` property, set only when the IRI can be a link. Custom templates should use it instead of `namedGraph` in the `href` of their links.
- `@zazuko/rdf-entity-webcomponent` is upgraded to 0.8.2, which does the same for the links it renders.
