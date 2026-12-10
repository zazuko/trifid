---
"@zazuko/trifid-plugin-sparql-proxy": patch
---

Fix the rewriting of the results:

- A non-ASCII character that the endpoint sent across two chunks was corrupted (for example `"Zürich"` became `"Z��rich"`).
- The end of the response was processed as a regular expression, so characters like `.` in the dataset base URL matched any character.
- The results are now streamed: only the last characters of each chunk, which could start an IRI to rewrite, are held back. Before, everything after the last rewritten IRI was held back until the end of the response.
