---
'@zazuko/trifid-plugin-ckan': patch
---

Check the `organization` parameter, and do not build the endpoint URL from the `Host` header.

- The `organization` query parameter was put in the SPARQL query as it was, so a value containing `>` could change the query. A value that is not a single absolute IRI, or that contains a character that IRIs cannot contain (`<`, `>`, `"`, `{`, `}`, `|`, `^`, `` ` ``, `\`, a space or a control character), now gets a `400 Bad Request`, without any query.
- A relative `endpointUrl` (such as the default `/query`) was resolved against the URL of the request, whose host comes from the `Host` or `X-Forwarded-Host` header. A forged header could send the query, with the configured `user` and `password`, to any server. It is now resolved against the instance, from its listener configuration, as the endpoints of `globals.endpoints` are.
