---
'trifid-core': patch
---

The CSV output keeps the values of a description with several subjects, instead of only listing the subjects: it then has a `subject` column before the `key` and `value` columns.
The CSV output of a description with a single subject is unchanged.
