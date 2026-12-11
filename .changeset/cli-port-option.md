---
'trifid-core': patch
'trifid': patch
---

The `-p` (`--port`) option of the `trifid` and `trifid-core` commands accepts `0`, to listen on a free port, instead of ignoring it, and refuses a value that is not a port number, instead of ignoring it.
