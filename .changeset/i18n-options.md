---
'trifid-plugin-i18n': minor
---

The i18n package no longer writes to the locale files while Trifid runs: `updateFiles` and `syncFiles` are now `false` by default; set `updateFiles: true` to add the missing keys to the files.
Only the options of the i18n package are given to it, not the other fields of the configuration, such as the globals of Trifid (`endpoints`, `languages`…).
