#!/usr/bin/env node

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command, InvalidArgumentError } from 'commander';
import trifid, { closeOnSignals } from 'trifid-core';

import type { TrifidConfigWithExtends } from 'trifid-core';

const program = new Command();

/**
 * Parse the value of the `--port` option: a number from 0 to 65535, where `0`
 * picks a free port.
 *
 * @param value The value of the option.
 * @returns The port.
 */
const parsePort = (value: string): number => {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port > 65535) {
    throw new InvalidArgumentError('It must be a number from 0 to 65535.');
  }
  return port;
};

const currentDir = dirname(fileURLToPath(import.meta.url));
const sparqlConfigPath = join(currentDir, 'instances', 'docker-sparql', 'config.yaml');
const defaultConfigurationFile = process.env.TRIFID_CONFIG || sparqlConfigPath;

program
  .option('-c, --config <path>', 'configuration file', defaultConfigurationFile)
  .option('-p, --port <port>', 'listener port', parsePort)
  .option('--sparql-endpoint-url <url>', 'SPARQL endpoint URL')
  .option('--dataset-base-url <url>', 'the base URL of the dataset to enable rewriting')
  .parse(process.argv);

const opts = program.opts();
const configFile =
  opts.config && !opts.config.startsWith('/') ? join(process.cwd(), opts.config) : opts.config;

// create a minimal configuration that extends the specified one
const globals: Record<string, unknown> = {};
const listener: { port?: number | string } = {};

// add optional arguments to the configuration
if (opts.port !== undefined) {
  listener.port = opts.port;
}
// The configuration reads the endpoint with `env:SPARQL_ENDPOINT_URL`
if (opts.sparqlEndpointUrl) {
  process.env.SPARQL_ENDPOINT_URL = opts.sparqlEndpointUrl;
}
if (opts.datasetBaseUrl) {
  globals.datasetBaseUrl = opts.datasetBaseUrl;
  process.env.DATASET_BASE_URL = opts.datasetBaseUrl;
}

const config: TrifidConfigWithExtends = {
  extends: [configFile],
  globals,
  server: {
    listener,
  },
};

// load the configuration and start the server
const instance = await trifid(config);
const server = await instance.start();

// close the server gracefully on SIGTERM and SIGINT
closeOnSignals(server);
