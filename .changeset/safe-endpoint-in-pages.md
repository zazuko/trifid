---
"trifid-plugin-spex": patch
"trifid-plugin-yasgui": patch
"trifid-plugin-graph-explorer": patch
---

Do not build the endpoint URL from the `Host` header, and serialize the values of the inline scripts safely.

The pages resolved a relative endpoint (such as the default `/query`) on the server, against the request URL, whose host comes from the `Host` or `X-Forwarded-Host` header.
The URL was then put in an inline script, inside `JSON.parse('…')`: a forged header could run a script in the page, for example through a shared cache, or point the page at another endpoint, which then received the SPEX credentials.

- The relative endpoint is now resolved by the browser, against the URL of the page.
- The values of the inline scripts are serialized with `serializeForScript`, so a `'` or a `</script>` in the configuration (such as in a prefix or the default query) no longer breaks the page.

Custom templates (`template` option) must be updated, as the endpoint can now be a path, to resolve in the browser:

- SPEX: resolve `options.sparqlEndpoint` with `new URL(options.sparqlEndpoint, window.location.href)`.
- YASGUI: `endpointUrl` can now be a path; the new `endpoint` and `catalog` variables hold the endpoint and the catalog as JavaScript values.
- Graph Explorer: resolve `graphExplorerConfig.endpointUrl` with `new URL(graphExplorerConfig.endpointUrl, window.location.href)`.
