# Trifid

Trifid is a Linked Data server that provides a web interface to browse and query RDF data.

One of its main features is the ability to dereference URIs and to provide a human-readable representation of the data.

It uses content-negotiation to serialize entities in a file or from a SPARQL endpoint in various formats, including HTML based on customizable templates.

## Usage

The default configuration serves the data of a SPARQL endpoint.
Its URL is required, given either with `--sparql-endpoint-url` or with the `SPARQL_ENDPOINT_URL` environment variable:

```sh
npx trifid --sparql-endpoint-url=http://localhost:3030/sparql
```

At startup, the default configuration prints three warnings, for the optional environment variables that are not set: `SPARQL_ENDPOINT_USERNAME`, `SPARQL_ENDPOINT_PASSWORD` and `DATASET_BASE_URL`.
They are expected, and can be ignored if you don't need these variables.

To use your own configuration file, pass it with `--config` (or `-c`), or set the `TRIFID_CONFIG` environment variable to its path.
To listen on another port than the one of the configuration (`8080` by default), use `--port` (or `-p`):

```sh
npx trifid --config config.yaml --port 3000
```

## Documentation

- [GitHub repository](https://github.com/zazuko/trifid?tab=readme-ov-file#readme)
- [Documentation](https://github.com/zazuko/trifid?tab=readme-ov-file#documentation)

## Support

Issues & feature requests should be reported on [GitHub](https://github.com/zazuko/trifid).

Pull requests are very welcome.

## License

Copyright Zazuko GmbH.

Trifid is licensed under the [Apache License, Version 2.0](./LICENSE).
