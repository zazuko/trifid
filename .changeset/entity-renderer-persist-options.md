---
'@zazuko/trifid-entity-renderer': minor
---

Add the `persistRenderingOptions` option (`false` by default): the rendering options given in the query string, such as `technicalCues=false` or `compactMode=false`, are remembered in a cookie, and apply to the next resources the user browses.
A value in the query string wins over the remembered one, which wins over the configured one.
The `resetRenderingOptions` query parameter forgets the remembered options.
