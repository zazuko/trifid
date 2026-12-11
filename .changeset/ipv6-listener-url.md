---
'trifid-core': patch
---

Put IPv6 addresses in brackets in the URL given by `getListenerURL` and in the startup log (`http://[::1]:8080`).
`startTestInstance` listens on `127.0.0.1` by default, instead of all the interfaces, and accepts a `host` option.
