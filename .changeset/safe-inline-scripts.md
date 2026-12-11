---
"trifid-core": minor
---

Add the `serializeForScript` helper, to put values in an inline script of a template.

It serializes a value as JSON, and escapes the characters that could end the script or a single-quoted string (`<`, `>`, `&`, `'`, and the U+2028 and U+2029 line separators).
The result is safe as a JavaScript value (`const options = {{{ options }}};`), and also in the older `JSON.parse('{{{ options }}}')` form.
