---
"trifid-core": patch
---

Internal cleanup of the core, with two fixes:

- Each instance now has its own Handlebars environment: the template helpers and partials of an instance no longer leak into the other instances of the same process. Helpers must be registered with `registerTemplateHelper` (given to the plugins), as the built-in plugins do: helpers registered directly on the global `Handlebars` object are not available in the templates anymore.
- The default routing of a plugin (`defaultConfiguration`) can now give its `paths`, `methods` and `hosts` as a single string, as in the configuration.
