---
'trifid-core': minor
---

Add the `parseJson` template helper, which parses a JSON string so that a template can read its values, such as the `jsonld` variable of the entity renderer: `{{#with (parseJson jsonld)}}{{this.[http://purl.org/dc/terms/title]}}{{/with}}`.
A missing or empty value gives nothing, and invalid JSON is an error.
