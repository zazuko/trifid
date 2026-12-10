---
"@zazuko/trifid-plugin-sparql-proxy": patch
---

An unknown endpoint name is no longer saved in the `endpointName` cookie.
Before, a single request with a wrong `endpoint` query parameter made every following request of that browser fail with a 404 error.
An unknown endpoint name found in the cookie, for example after removing that endpoint from the configuration, is now ignored and the cookie is cleared.
