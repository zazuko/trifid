# Trifid

Trifid is a Linked Data server that provides a web interface to browse and query RDF data.

One of the main feature is the aibility to dereference URIs and to provide a human-readable representation of the data.

It uses content-negotiation to serialize entities in a file or from a SPARQL endpoint in various formats, including HTML based on customizable templates.

## Usage

The default configuration serves the data of a SPARQL endpoint.
Its URL is required, given either with `--sparql-endpoint-url` or with the `SPARQL_ENDPOINT_URL` environment variable:

```sh
npx trifid --sparql-endpoint-url=http://localhost:3030/sparql
```

To use your own configuration file, pass it with `--config`.

## Documentation

- [GitHub repository](https://github.com/zazuko/trifid?tab=readme-ov-file#readme)
- [Wiki](https://github.com/zazuko/trifid/wiki)

## Support

Issues & feature requests should be reported on [GitHub](https://github.com/zazuko/trifid).

Pull requests are very welcome.

## License

Copyright Zazuko GmbH.

Trifid is licensed under the [Apache License, Version 2.0](./LICENSE).
