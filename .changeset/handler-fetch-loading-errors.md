---
"trifid-handler-fetch": patch
---

Report the errors that happen while loading the data, and fail at startup right away.
Before, an error while parsing the data (for example a wrong `contentType`, or relative IRIs without `baseIri`) was not logged, and the startup only failed after waiting for 30 seconds.
