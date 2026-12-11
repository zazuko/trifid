# trifid-plugin-spex

[SPEX](https://github.com/zazuko/spex) for Trifid.

This plugin does the static file hosting for all SPEX files and renders a view page that points to the configured endpoint URL.

## Quick start

Install this Trifid plugin using:

```sh
npm install trifid-plugin-spex
```

And then add in the `config.yaml` file the following part:

```yaml
plugins:
  # […] your other plugins
  spex:
    module: trifid-plugin-spex
    paths: # by default
      - /spex
      - /spex/
    config:
      prefixes:
        - prefix: ex
          namespace: http://example.org/
```

## Configuration

The following options are supported (all of them optional):

- `url`: URL to the SPARQL endpoint which will be used in the SPEX interface.
  A path is resolved against the URL of the instance, including its subpath (default: `/query`)
- `user`: User to connect to the SPARQL endpoint (default: none)
- `password`: Password to connect to the SPARQL endpoint (default: none)
- `graph`: Default graph to display (default: none)
- `prefixes`: List of custom prefixes (e.g. `[{ prefix: 'ex', namespace: 'http://example.org' }]`; default: empty list)
- `forceIntrospection`: force introspection (default: `false`)
- `template`: Path to an alternative template (default: `views/index.hbs` of this package)

The static files of SPEX are served at `/spex/static/` (under the subpath of the instance), whatever the `paths` of the plugin.
An alternative template loads them from `{{subpath}}spex/static/`, such as `{{subpath}}spex/static/spex.umd.cjs`, so that they are found from any page.

SPEX queries the SPARQL endpoint from the browser, so the `user` and `password` values are embedded in the HTML page sent to every visitor.
Only use them for credentials that may be public, such as those of a read-only account.
