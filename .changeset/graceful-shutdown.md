---
'trifid-core': patch
'trifid': patch
---

Stop the server gracefully on `SIGTERM` and `SIGINT`.

Importing `trifid-core` no longer installs signal handlers that exit the process at once, cutting the requests in progress and skipping the `close` handlers of the plugins: an application that uses it as a library now handles the signals itself.

The `trifid` and `trifid-core` commands now close the server on `SIGTERM` and `SIGINT`: they wait for the requests in progress (at most 10 seconds), run the `close` handlers, send the pending telemetry, and exit.
`trifid-core` exports the `closeOnSignals` and `shutdownTelemetry` functions, to do the same in an application.
