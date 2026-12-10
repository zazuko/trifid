# @zazuko/trifid-markdown-content

## 3.0.3

### Patch Changes

- 24528e7: Mount the content pages under the subpath of the instance, when `server.subpath` is configured.
- 9be6b63: Declare `trifid-core` as a dependency: the plugin imports `joinSubpath` from it at runtime, which could fail to resolve when it was only a development dependency.
- Updated dependencies:
  - trifid-core@6.3.0

## 3.0.2

### Patch Changes

- 79c1e15: Upgrade `hast-util-select` to v7.
  
  Selectors configured in `classes` that use a namespace (`svg|a`) or a column combinator (`col || td`) are now rejected with an error, instead of silently matching nothing.

## 3.0.1

### Patch Changes

- 967c329: Fix configured `classes` corrupting elements that already had two or more classes.
  
  The class name was appended by interpolating the existing value into a template
  string, but hast represents `className` as an array, so interpolation fell back to
  `Array.prototype.toString()` and joined the existing classes with commas. An element
  carrying `intro` and `lead` was rendered as `class="intro,lead h1-class"` instead of
  `class="intro lead h1-class"`, which silently broke the affected CSS selectors.
  
  Class names are now appended to the array directly. Elements with zero or one existing
  class are unaffected, so most output is unchanged.

## 3.0.0

### Major Changes

- 3c9ceba: Convert the whole codebase into TypeScript.

  This is is marked as a major change, as some imports may need to be updated.

## 2.0.5

### Patch Changes

- f0e3b13: Fix and improve types references

## 2.0.4

### Patch Changes

- 080f5d8: Harmonize author and keywords fields
- a97a6a0: Use Apache 2.0 license

## 2.0.3

### Patch Changes

- 1cafa55: Return `reply` in the `routeHandler`, in order to be compatible with the support for compression.

## 2.0.2

### Patch Changes

- e816fd3: Add support for trailing slashes (and redirect to it, to avoid duplicate content issues)
- e8faa76: Internally use the new `render` function, that takes the `request` as first argument.
- 71dc4ee: Use session to store content

## 2.0.1

### Patch Changes

- 777bc01: Force the `text/html` content-type

## 2.0.0

### Major Changes

- 0281f85: The plugin is now using the new Trifid factory, which is a breaking change.
- 4b515f8: Use 'plugins' instead of 'middlewares'

### Patch Changes

- 69d6ad0: Improve included TypeScript types.

## 1.0.1

### Patch Changes

- 20681d2: Change default value for `idPrefix` from `markdown-content-` to `content-`.

## 1.0.0

### Major Changes

- 7090728: **BREAKING CHANGE:**
  The plugin configuration changed in order to support multiple namespaces directly.

  The following configuration:

  ```yaml
  middlewares:
    # […] your other middlewares
    markdown-content:
      module: "@zazuko/trifid-markdown-content"
      order: 80
      config:
        namespace: root-content
        directory: file:content
        mountPath: /
  ```

  Can be migrated in an easy way by moving all configuration entries (except the namespace) into the config.entries[namespaceValue] key, like this:

  ```yaml
  middlewares:
    # […] your other middlewares
    markdown-content:
      module: "@zazuko/trifid-markdown-content"
      order: 80
      config:
        entries:
          root-content:
            directory: file:content
            mountPath: /
  ```

  See more details and options in the `README.md` file of the plugin.

## 0.2.0

### Minor Changes

- b45cc1b: Configure idPrefix and classes.
- 2b308df: Custom templates can be used using `template` configuration option
- b703951: Add support for `autoLink` configuration.
  If set to `true`, which is the default value, this will add links to headings.

### Patch Changes

- 7babef1: Use 'markdown-content-' as id prefix, instead of 'content-'.

## 0.1.0

### Minor Changes

- ab6fae4: Initial release.
