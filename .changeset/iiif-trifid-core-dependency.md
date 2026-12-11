---
'@zazuko/trifid-plugin-iiif': patch
---

`trifid-core` is now a dependency of the plugin, instead of a development dependency: the plugin uses helpers of `trifid-core` when it runs, such as `getRequestSignal`, which only exist in recent versions.
The installed version of `trifid-core` therefore matches the one the plugin needs.
