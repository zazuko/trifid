---
'trifid-handler-fetch': minor
---

Stop the queries that time out, or whose client goes away.

Oxigraph runs a query without interruption, so a query that timed out kept running in the worker thread, and all the queries after it timed out as well.
A running query is now stopped by restarting the worker, which loads the dataset again; a query that waits for its turn is just dropped.
The queries waiting at that moment, and the queries received while the dataset loads again, get a `503` response with a `Retry-After` header.
When its client goes away, a running query is only stopped once it has run for 1 second (or `queryTimeout`, if it is shorter), so that a short query does not make the dataset load again: it is left to finish, and its result is dropped.

The worker is also restarted when it stops unexpectedly, instead of answering all the next queries with a `500`.
It is not restarted when the dataset cannot be loaded.

Add the `queryTimeout` option, to set the time a query has to complete, in milliseconds (`30000` by default).

The worker is listened to once, instead of once per query, which caused a `MaxListenersExceededWarning` with more than 10 concurrent queries.
