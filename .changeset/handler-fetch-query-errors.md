---
"trifid-handler-fetch": patch
---

Answer a query that cannot be executed (for example because of a syntax error) with a 400 error.
Before, the error message was sent with a 200 status code.
