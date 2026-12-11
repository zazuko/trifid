---
'@zazuko/trifid-entity-renderer': patch
---

Fix a crash of the whole process when a resource is asked for in Turtle, RDF/XML or TriG and the client goes away while the description is read, or the endpoint sends a description that cannot be read.
The description is now read before it is serialized: a description that cannot be read is answered with a `502 Bad Gateway`, as for the HTML page, and a client that goes away is not an error anymore.
In N-Triples, a description that fails before its first triple is also answered with a `502 Bad Gateway` instead of a `500 Internal Server Error`; the triples are still streamed.
