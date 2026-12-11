# trifid-plugin-i18n

## 4.1.0

### Minor Changes

- 276321d: The default locale is the default language of `globals.languages` (its `default`, or else its first `supported` language, as for Trifid core), unless `defaultLocale` is set.
  The languages that can be selected are configured with `globals.languages`, for the whole instance.
- 1990f42: The i18n package no longer writes to the locale files while Trifid runs: `updateFiles` and `syncFiles` are now `false` by default; set `updateFiles: true` to add the missing keys to the files.
  Only the options of the i18n package are given to it, not the other fields of the configuration, such as the globals of Trifid (`endpoints`, `languages`…).

### Patch Changes

- 1c36b72: Translate each page in the language of its own request: the `i18n` template helper was registered again by each request, and the template helpers are shared by the whole instance, so that a page could be translated in the language of another request that was handled at the same time.

## 4.0.0

### Major Changes

- 3c9ceba: Convert the whole codebase into TypeScript.

  This is is marked as a major change, as some imports may need to be updated.

## 3.0.3

### Patch Changes

- f0e3b13: Fix and improve types references

## 3.0.2

### Patch Changes

- 080f5d8: Harmonize author and keywords fields
- a97a6a0: Use Apache 2.0 license

## 3.0.1

### Patch Changes

- c5a7bd4: Remove some unused dev dependencies

## 3.0.0

### Major Changes

- 4b515f8: Use 'plugins' instead of 'middlewares'
- 0f21191: The plugin is now using the new Trifid factory, which is a breaking change.
