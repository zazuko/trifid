# trifid-plugin-graph-explorer

## 3.4.0

### Minor Changes

- d18371a: Add options to change what the Graph Explorer workspace displays: `hidePanels`, `hideToolbar`, `hideScrollBars`, `hideHalo`, `hideNavigator`, `collapseNavigator`, `hideTutorial`, `leftPanelInitiallyOpen` and `rightPanelInitiallyOpen`.
  They are booleans, given to the workspace as they are; an option that is not set keeps the default of Graph Explorer, and any value that is not a boolean is rejected at startup.

### Patch Changes

- 12f1161: Fix the paths of the static files when Trifid is installed in a directory whose path has spaces or non-ASCII characters, or on Windows: `file://` URLs are now converted with `fileURLToPath`, instead of removing their `file://` prefix, which kept the percent-encoded characters (`My%20Projects`) and gave `/C:/…` paths on Windows.
  
  Absolute paths are also recognized on Windows (`C:\plugins\plugin.js`), in the `module` of a plugin and in the `cwd:` and `file:` configuration prefixes. An absolute path given to these prefixes is now kept as it is when it ends with a `/` or contains `..`, instead of being appended to the base directory.
- 5221dd6: Ignore `globals.languages`, which is merged into the configuration of the plugin: it is not a list of languages for Graph Explorer, which got `{ default, supported }` instead of its default list of languages.
  Without `language`, the language selected by default to display the labels is now the language that Trifid selected for the request, when it is in `languages`, instead of always `en`.
- c1c5391: Keep the query string when redirecting to the URL with a trailing slash: `/graph-explorer?resources=…` now redirects to `/graph-explorer/?resources=…`, instead of `/graph-explorer/`, which lost the resources to show.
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
- Updated dependencies:
  - trifid-core@6.4.0

## 3.3.2

### Patch Changes

- 27c4fd1: Use the `getRequestUrl` helper and the improved types of `trifid-core`, instead of local casts.
- 9be6b63: Declare `trifid-core` as a dependency: the plugin imports `joinSubpath` from it at runtime, which could fail to resolve when it was only a development dependency.
- 50af4c9: Resolve a root-relative endpoint URL (such as the default `/query`) under the subpath of the instance (`server.subpath`), like the endpoints configured in `globals.endpoints`.
  Before, these plugins used the endpoint at the root of the host, outside of the instance.
- Updated dependencies:
  - trifid-core@6.3.0

## 3.3.1

### Patch Changes

- 7407730: Upgrade `@fastify/static` to v11.
  
  The bundled assets do not contain any dotfile, so they are served as before.

## 3.3.0

### Minor Changes

- ae47ffc: Serve the static assets and the page under the subpath configured with
  `server.subpath`, instead of always at the root of the domain.
  
  Nothing changes for instances that do not configure a subpath.

### Patch Changes

- aec9547: Resolve the Graph Explorer assets without a trailing slash.
  
  `graph-explorer` ships no `exports` field, so this specifier did not trigger the
  `DEP0155` deprecation warning yet, but it would as soon as the package adds one.
  
  The resolved directory, and therefore the files being served, are unchanged.

## 3.2.0

### Minor Changes

- 680bc63: Add a `settingsPreset` option to select the SPARQL dialect preset, and update
  `graph-explorer` to `^2.1.0`.
  
  Graph Explorer tunes the queries its data provider issues through a settings preset.
  That preset was previously hard-coded to `OWLStatsSettings`, so endpoints that need a
  different dialect could not be used without overriding the whole template. It is now
  configurable:
  
  ```yaml
  config:
    endpointUrl: https://example.com/query
    settingsPreset: QLeverSettings
  ```
  
  Supported values are `OWLStatsSettings` (the default, so existing configurations are
  unaffected), `OWLRDFSSettings`, `RDFSettings`, `DBPediaSettings`, `WikidataSettings`,
  and `QLeverSettings` — the last one added by `graph-explorer` 2.1.0. Any other value is
  rejected when Trifid starts, so a typo surfaces immediately instead of silently falling
  back to the default.

## 3.1.0

### Minor Changes

- 94215c3: Support Graph Explorer 2.0, which is built with React 19 and bundles its own copy of React.

  The page used to load React 16 from a CDN and mount the workspace with the `ReactDOM.render` API, which was removed in React 18. Since the `graph-explorer-full.min.js` bundle now ships React 19 itself, the CDN scripts are gone and the workspace is mounted with the `renderTo` helper exposed by the library.

  The explorer now also fills the whole viewport between the Trifid header and footer instead of being constrained to a fixed 750px height inside the centered content column.

## 3.0.0

### Major Changes

- 3c9ceba: Convert the whole codebase into TypeScript.

  This is is marked as a major change, as some imports may need to be updated.

## 2.2.0

### Minor Changes

- 65a2625: Make the title configurable.

## 2.1.2

### Patch Changes

- f0e3b13: Fix and improve types references

## 2.1.1

### Patch Changes

- 724f2ed: Fix `requestPort` value, to handle `null` cases and simplify the logic

## 2.1.0

### Minor Changes

- 007e201: Upgrade Fastify to v5.

### Patch Changes

- 080f5d8: Harmonize author and keywords fields
- a97a6a0: Use Apache 2.0 license

## 2.0.4

### Patch Changes

- 4e21e24: Add integrity hash to external resources

## 2.0.3

### Patch Changes

- 1cafa55: Return `reply` in the `routeHandler`, in order to be compatible with the support for compression.

## 2.0.2

### Patch Changes

- e8faa76: Internally use the new `render` function, that takes the `request` as first argument.

## 2.0.1

### Patch Changes

- 195cb7b: Bump import-meta-resolve from 2.2.2 to 4.0.0

## 2.0.0

### Major Changes

- 6583c86: The plugin is now using the new Trifid factory, which is a breaking change.

  Assets are served under `/graph-explorer/assets/` and `/graph-explorer/static/` instead of `/graph-explorer-assets/` and `/graph-explorer-static/`.

- 4b515f8: Use 'plugins' instead of 'middlewares'
