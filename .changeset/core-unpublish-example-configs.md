---
"trifid-core": patch
---

Stop publishing the `config.yaml` and `config2.json` development examples: they load plugins from `.ts` files and directories that are not part of the package, so they could not be used from it.
