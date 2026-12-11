---
"trifid-core": patch
"trifid-plugin-spex": patch
"trifid-plugin-yasgui": patch
"trifid-plugin-graph-explorer": patch
---

Fix the paths of the static files when Trifid is installed in a directory whose path has spaces or non-ASCII characters, or on Windows: `file://` URLs are now converted with `fileURLToPath`, instead of removing their `file://` prefix, which kept the percent-encoded characters (`My%20Projects`) and gave `/C:/…` paths on Windows.

Absolute paths are also recognized on Windows (`C:\plugins\plugin.js`), in the `module` of a plugin and in the `cwd:` and `file:` configuration prefixes. An absolute path given to these prefixes is now kept as it is when it ends with a `/` or contains `..`, instead of being appended to the base directory.
