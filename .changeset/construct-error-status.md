---
'trifid-core': patch
---

A CONSTRUCT or DESCRIBE query rejects when the endpoint answers with an error status, with the status and the start of the message of the endpoint.
Its error message was read as RDF, and the plugins failed with unrelated errors, such as the entity renderer logging "Cannot read properties of null".
