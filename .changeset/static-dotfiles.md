---
"trifid-core": minor
---

Upgrade `@fastify/static` to v11, and stop serving dotfiles from the `static` plugin by default.

Files and directories whose name starts with a dot (`.env`, `.git`, `.well-known`, …) in the configured `directory` now return a 404, so that sensitive files left in it are not exposed.

The new `dotfiles` option (`ignore` by default, `allow` or `deny`) restores the previous behavior, for example to serve `/.well-known/security.txt`:

```yaml
plugins:
  static:
    module: trifid-core/plugins/static.js
    paths: /
    config:
      directory: file:public
      dotfiles: allow
```
