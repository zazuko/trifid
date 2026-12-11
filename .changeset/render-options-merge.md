---
'trifid-core': patch
---

Fix the merge of the layout options of a page with the `template` configuration:

- the `styles` and `scripts` of a page are added after the configured ones, instead of replacing them item by item (`['a.js', 'b.js']` and `['c.js']` gave `['c.js', 'b.js']`); other lists replace the configured ones;
- rendering a page no longer changes the values of `server.locals` and of the session shared between requests, such as the list of supported languages, when the context sets `locals` or `session`.
