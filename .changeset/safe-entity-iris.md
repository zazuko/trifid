---
"@zazuko/trifid-entity-renderer": patch
---

Do not put unsafe IRIs in SPARQL queries.

The IRI of the requested resource is built from the request, and its host can come from the `Host` or `X-Forwarded-Host` header.
A forged header could change the queries sent to the endpoint: the default container queries put the IRI inside a string and a regular expression.

- A request whose IRI contains a character that cannot appear in a SPARQL IRI or string (`<`, `>`, `"`, `{`, `}`, `|`, `^`, `` ` ``, `\`, a space or a control character) now gets a `404 Not Found`, without any query.
- The default `containerExistsQuery` and `containerGraphQuery` now use `STRSTARTS` instead of `REGEX`, so the IRI is no longer read as a regular expression.
- The label loader leaves out such IRIs too.

Custom queries should put the `{{iri}}` placeholder inside `<…>` or `"…"`, and not in a regular expression.
