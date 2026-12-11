# trifid-plugin-spex

## 4.1.3

### Patch Changes

- 12f1161: Fix the paths of the static files when Trifid is installed in a directory whose path has spaces or non-ASCII characters, or on Windows: `file://` URLs are now converted with `fileURLToPath`, instead of removing their `file://` prefix, which kept the percent-encoded characters (`My%20Projects`) and gave `/C:/…` paths on Windows.
  
  Absolute paths are also recognized on Windows (`C:\plugins\plugin.js`), in the `module` of a plugin and in the `cwd:` and `file:` configuration prefixes. An absolute path given to these prefixes is now kept as it is when it ends with a `/` or contains `..`, instead of being appended to the base directory.
- 9ac9534: Do not build the endpoint URL from the `Host` header, and serialize the values of the inline scripts safely.
  
  The pages resolved a relative endpoint (such as the default `/query`) on the server, against the request URL, whose host comes from the `Host` or `X-Forwarded-Host` header.
  The URL was then put in an inline script, inside `JSON.parse('…')`: a forged header could run a script in the page, for example through a shared cache, or point the page at another endpoint, which then received the SPEX credentials.
  
  - The relative endpoint is now resolved by the browser, against the URL of the page.
  - The values of the inline scripts are serialized with `serializeForScript`, so a `'` or a `</script>` in the configuration (such as in a prefix or the default query) no longer breaks the page.
  
  Custom templates (`template` option) must be updated, as the endpoint can now be a path, to resolve in the browser:
  
  - SPEX: resolve `options.sparqlEndpoint` with `new URL(options.sparqlEndpoint, window.location.href)`.
  - YASGUI: `endpointUrl` can now be a path; the new `endpoint` and `catalog` variables hold the endpoint and the catalog as JavaScript values.
  - Graph Explorer: resolve `graphExplorerConfig.endpointUrl` with `new URL(graphExplorerConfig.endpointUrl, window.location.href)`.
- 74187e4: The redirects that add or remove the trailing slash of the page always lead to a path on the instance.
  A forged `Host` or `X-Forwarded-Host` header could make the `Location` start with `//`, which browsers follow to another site.
- 9ac9534: Serve the SPEX bundle (`spex.umd.cjs`) as `text/javascript`, instead of `application/node`: browsers refused to run it when the response had the `X-Content-Type-Options: nosniff` header.
- c1c5391: Keep the query string when redirecting to the URL with a trailing slash: `/spex?…` now redirects to `/spex/?…`, instead of `/spex/`.
- 094bce1: Load the static files of SPEX from `/spex/static/` (under the subpath of the instance) in the page, instead of from a path relative to the page: with other `paths`, such as `/explorer/`, the page did not find them.
- Updated dependencies:
  - trifid-core@6.4.0

## 4.1.2

### Patch Changes

- 27c4fd1: Use the `getRequestUrl` helper and the improved types of `trifid-core`, instead of local casts.
- 9be6b63: Declare `trifid-core` as a dependency: the plugin imports `joinSubpath` from it at runtime, which could fail to resolve when it was only a development dependency.
- ef35f7a: Resolve a relative endpoint URL for each request.
  Before, the URL resolved for the first request was kept for all the following ones, even when the instance was reached with another host name.
- 50af4c9: Resolve a root-relative endpoint URL (such as the default `/query`) under the subpath of the instance (`server.subpath`), like the endpoints configured in `globals.endpoints`.
  Before, these plugins used the endpoint at the root of the host, outside of the instance.
- Updated dependencies:
  - trifid-core@6.3.0

## 4.1.1

### Patch Changes

- 7407730: Upgrade `@fastify/static` to v11.
  
  The bundled assets do not contain any dotfile, so they are served as before.

## 4.1.0

### Minor Changes

- ae47ffc: Serve the static assets and the page under the subpath configured with
  `server.subpath`, instead of always at the root of the domain.
  
  Nothing changes for instances that do not configure a subpath.

## 4.0.0

### Major Changes

- 3c9ceba: Convert the whole codebase into TypeScript.

  This is is marked as a major change, as some imports may need to be updated.

## 3.0.0

### Major Changes

- 499601f: The path to the CSS file needs to be changed from `static/style.css` to `static/spex.css` in case you are using a custom template for the SPEX plugin.

## 2.2.3

### Patch Changes

- a8a1f21: Set `@zazuko/spex` version to be exactly equal to `0.2.1`, as `0.2.2` will include a breaking change in the generated style file name, and might break some custom templates.

## 2.2.2

### Patch Changes

- f0e3b13: Fix and improve types references

## 2.2.1

### Patch Changes

- 724f2ed: Fix `requestPort` value, to handle `null` cases and simplify the logic

## 2.2.0

### Minor Changes

- 007e201: Upgrade Fastify to v5.

### Patch Changes

- 080f5d8: Harmonize author and keywords fields
- a97a6a0: Use Apache 2.0 license

## 2.1.1

### Patch Changes

- 1cafa55: Return `reply` in the `routeHandler`, in order to be compatible with the support for compression.

## 2.1.0

### Minor Changes

- 9d02f2a: Upgrade SPEX to 0.2.1.

## 2.0.2

### Patch Changes

- e8faa76: Internally use the new `render` function, that takes the `request` as first argument.

## 2.0.1

### Patch Changes

- 195cb7b: Bump import-meta-resolve from 3.0.0 to 4.0.0

## 2.0.0

### Major Changes

- 4b515f8: Use 'plugins' instead of 'middlewares'
- e069220: The plugin is now using the new Trifid factory, which is a breaking change.

## 1.1.4

### Patch Changes

- 7940ded: Upgrade `import-meta-resolve` to v3.0.0

## 1.1.3

### Patch Changes

- be26d8a: Upgrade @zazuko/spex to 0.1.20

## 1.1.2

### Patch Changes

- bb4119c: Improve style

## 1.1.1

### Patch Changes

- 06ff521: Use new SPEX option names internally

## 1.1.0

### Minor Changes

- 17fac44: Upgrade @zazuko/spex to 0.1.19
