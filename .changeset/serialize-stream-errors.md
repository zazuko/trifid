---
'trifid-core': patch
---

`sparqlSerializeQuadStream` rejects when the quad stream it serializes fails, for example with malformed data or a response that is aborted.
The Turtle, RDF/XML and TriG serializers did not listen for the errors of their input: the error was left unhandled, and the process exited.
