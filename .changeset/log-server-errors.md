---
'trifid-core': patch
---

Log the errors of the requests with the logger of the instance.
They were logged with the logger of Fastify, which Trifid disables, so that the server errors were never logged.
A server error (answered with a `500`) is now logged at the `error` level, with the method, the URL and the error; a client error, such as a body that is too large, at the `debug` level.
